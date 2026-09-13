#!/usr/bin/env node
// Local web app for capturing and labeling liveness photos.
//
//   node tools/dataset/server.mjs [--dataset ./dataset] [--port 8787]
//
// Runs on a laptop; phones on the same Wi-Fi open the printed URL. Photos are
// biometric data (spec §11), so every request needs the access token printed
// at startup and nothing is ever sent anywhere but this laptop's disk.

import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { Dataset, DatasetError, inDoubleSample } from './lib/dataset.mjs';
import { LABELS, LIGHTING, SCENARIOS, SUBJECT_CHECKLIST, SUBTYPES } from './lib/schema.mjs';
import { subjectChecklist, validateDataset } from './lib/validate.mjs';

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), 'public');
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024;
const COOKIE = 'dataset_token';

const PAGES = {
  '/': 'index.html',
  '/capture': 'capture.html',
  '/label': 'label.html',
  '/report': 'report.html',
};
const STATIC = {
  '/static/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/static/common.js': ['common.js', 'text/javascript; charset=utf-8'],
};

export function createApp(dataset, { token }) {
  const tokenBuf = Buffer.from(token);
  const tokenMatches = (candidate) => {
    const buf = Buffer.from(candidate ?? '');
    return buf.length === tokenBuf.length && timingSafeEqual(buf, tokenBuf);
  };

  const routes = [
    ['GET', /^\/api\/schema$/, () => ({ LABELS, SUBTYPES, SCENARIOS, LIGHTING, SUBJECT_CHECKLIST })],

    ['GET', /^\/api\/subjects\/([^/]+)$/, async (_req, [subjectId]) => {
      const { records } = await dataset.loadManifest();
      const rows = records.filter((r) => r.subject_id === subjectId);
      const byScenario = {};
      for (const r of rows) byScenario[r.intended_subtype] = (byScenario[r.intended_subtype] ?? 0) + 1;
      return { subject_id: subjectId, total: rows.length, byScenario, checklist: subjectChecklist(rows) };
    }],

    ['POST', /^\/api\/capture$/, async (req, _params, url) => {
      const bytes = await readBody(req, MAX_IMAGE_BYTES);
      // Check the bytes, not the Content-Type header: spec §10 wants the JPEG
      // exactly as the camera produced it, and HEIC/PNG would break the pipeline.
      if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        throw new DatasetError('File bukan JPEG. Atur kamera HP ke format JPEG ("Most Compatible" di iPhone).');
      }
      const meta = Object.fromEntries(
        ['subject_id', 'intended_subtype', 'capture_device', 'attack_medium', 'site', 'lighting', 'notes']
          .map((k) => [k, (url.searchParams.get(k) ?? '').trim()]),
      );
      return dataset.addCapture(meta, bytes);
    }],

    ['GET', /^\/api\/queue$/, async (_req, _params, url) => {
      const mode = url.searchParams.get('mode') ?? 'label';
      const labeler = url.searchParams.get('labeler') ?? '';
      const { records } = await dataset.loadManifest();
      let queue;
      if (mode === 'label') queue = records.filter((r) => !r.label && r.review !== 'ya');
      else if (mode === 'review') queue = records.filter((r) => r.review === 'ya');
      else if (mode === 'double') {
        if (!labeler) throw new DatasetError('Isi nama pelabel dulu.');
        const done = new Set((await dataset.loadDoubleLabels()).map((d) => d.photo_id));
        queue = records.filter((r) => r.label && inDoubleSample(r.photo_id) && !done.has(r.photo_id) && r.labeled_by !== labeler);
      } else throw new DatasetError(`Mode tidak dikenal: ${mode}`);
      return { mode, ids: queue.map((r) => r.photo_id) };
    }],

    ['GET', /^\/api\/photos\/([^/]+)$/, async (_req, [id], url) => {
      const record = await findRecord(dataset, id);
      if (url.searchParams.get('mode') !== 'double') return record;
      // Blind: the second labeler must not see the first labeler's decision
      // or the capture scenario, otherwise the agreement number means nothing.
      return { photo_id: record.photo_id };
    }],

    ['POST', /^\/api\/photos\/([^/]+)\/label$/, async (req, [id]) => {
      const body = await readJson(req);
      return dataset.applyLabel(id, {
        label: body.label ?? '',
        subtype: body.subtype ?? '',
        review: body.review === 'ya' ? 'ya' : '',
        notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
        labeler: (body.labeler ?? '').trim(),
        expect: ['pending', 'review'].includes(body.expect) ? body.expect : undefined,
      });
    }],

    ['POST', /^\/api\/photos\/([^/]+)\/double$/, async (req, [id]) => {
      const body = await readJson(req);
      return dataset.addDoubleLabel(id, {
        label: body.label ?? '',
        subtype: body.subtype ?? '',
        labeler: (body.labeler ?? '').trim(),
      });
    }],

    ['GET', /^\/api\/report$/, () => validateDataset(dataset)],
  ];

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    try {
      // Opening the printed link trades the token for a cookie, then drops it
      // from the address bar so it does not end up in screenshots.
      if (url.searchParams.has('token')) {
        if (!tokenMatches(url.searchParams.get('token'))) return send(res, 403, 'Token salah.');
        url.searchParams.delete('token');
        res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
        res.writeHead(303, { Location: url.pathname + url.search });
        return res.end();
      }
      if (!tokenMatches(readCookie(req, COOKIE))) {
        return send(res, 401, 'Buka aplikasi ini lewat link lengkap (dengan ?token=...) yang tampil di terminal laptop.');
      }

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');

      if (req.method === 'GET' && PAGES[url.pathname]) {
        return send(res, 200, await readFile(join(PUBLIC_DIR, PAGES[url.pathname])), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && STATIC[url.pathname]) {
        const [file, type] = STATIC[url.pathname];
        return send(res, 200, await readFile(join(PUBLIC_DIR, file)), type);
      }

      const image = /^\/image\/([^/]+)$/.exec(url.pathname);
      if (req.method === 'GET' && image) {
        const record = await findRecord(dataset, decodeURIComponent(image[1]));
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        createReadStream(dataset.imagePath(record))
          .on('error', () => res.destroy())
          .pipe(res);
        return;
      }

      for (const [method, pattern, handler] of routes) {
        const match = pattern.exec(url.pathname);
        if (match && req.method === method) {
          const params = match.slice(1).map(decodeURIComponent);
          return sendJson(res, 200, await handler(req, params, url));
        }
      }
      return sendJson(res, 404, { error: 'Tidak ditemukan.' });
    } catch (err) {
      if (err instanceof DatasetError) return sendJson(res, err.status, { error: err.message });
      if (err.code === 'EEXIST') return sendJson(res, 409, { error: 'File dengan nama itu sudah ada. Coba lagi.' });
      console.error(err);
      return sendJson(res, 500, { error: 'Kesalahan server. Lihat terminal laptop.' });
    }
  };
}

async function findRecord(dataset, id) {
  const { records } = await dataset.loadManifest();
  const record = records.find((r) => r.photo_id === id);
  if (!record) throw new DatasetError(`Foto ${id} tidak ada di manifest.`, 404);
  return record;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new DatasetError('Ukuran kiriman terlalu besar.', 413));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, MAX_JSON_BYTES)).toString('utf8'));
  } catch (err) {
    if (err instanceof DatasetError) throw err;
    throw new DatasetError('Isi kiriman bukan JSON yang valid.');
  }
}

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}

function sendJson(res, status, body) {
  send(res, status, JSON.stringify(body), 'application/json; charset=utf-8');
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
}

async function main() {
  const { values } = parseArgs({
    options: {
      dataset: { type: 'string', default: 'dataset' },
      port: { type: 'string', default: '8787' },
      host: { type: 'string', default: '0.0.0.0' },
      token: { type: 'string' },
    },
  });
  const dataset = new Dataset(values.dataset);
  await dataset.init();
  const token = values.token ?? randomBytes(12).toString('hex');
  const port = Number(values.port);

  createServer(createApp(dataset, { token })).listen(port, values.host, () => {
    console.log(`Dataset: ${dataset.root}\n`);
    console.log('Buka salah satu link ini (HP harus satu Wi-Fi dengan laptop):');
    for (const host of ['localhost', ...lanAddresses()]) {
      console.log(`  http://${host}:${port}/?token=${token}`);
    }
    console.log('\nJangan bagikan link ini di luar tim — isinya data biometrik. Ctrl+C untuk berhenti.');
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
