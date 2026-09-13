import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { Dataset, inDoubleSample } from '../lib/dataset.mjs';
import { validateDataset } from '../lib/validate.mjs';
import { createApp } from '../server.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const NOW = new Date(2026, 8, 13, 9, 14);

const meta = (overrides = {}) => ({
  subject_id: 'S021',
  intended_subtype: 'closeup-screen',
  capture_device: 'Samsung A54',
  attack_medium: 'iPhone 12',
  site: 'kantor-pusat-lobi',
  lighting: 'gelap',
  ...overrides,
});

async function freshDataset() {
  const dir = await mkdtemp(join(tmpdir(), 'dataset-test-'));
  const dataset = new Dataset(dir);
  await dataset.init();
  return dataset;
}

test('capture then label moves the file and keeps the manifest valid', async (t) => {
  const dataset = await freshDataset();
  t.after(() => rm(dataset.root, { recursive: true, force: true }));

  const first = await dataset.addCapture(meta(), JPEG, NOW);
  const second = await dataset.addCapture(meta({ intended_subtype: 'live', attack_medium: '' }), JPEG, NOW);
  assert.equal(first.photo_id, 'S021-0001');
  assert.equal(first.filename, 'S021_pending_closeup-screen_0001.jpg');
  assert.equal(second.photo_id, 'S021-0002');
  assert.equal(second.attack_medium, '');
  assert.deepEqual(await readdir(join(dataset.imagesDir, 'unlabeled')), [first.filename, second.filename].sort());

  // The bezel was visible after all, so the labeler overrides the scenario.
  const labeled = await dataset.applyLabel('S021-0001', { label: 'attack', subtype: 'screen-phone', labeler: 'rina' });
  assert.equal(labeled.filename, 'S021_attack_screen-phone_0001.jpg');
  assert.equal(labeled.intended_subtype, 'closeup-screen');
  assert.deepEqual(await readdir(join(dataset.imagesDir, 'attack')), [labeled.filename]);

  // Relabeling renames again rather than leaving a stale name behind.
  await dataset.applyLabel('S021-0001', { label: 'unusable', subtype: 'too-dark', labeler: 'rina' });
  assert.deepEqual(await readdir(join(dataset.imagesDir, 'attack')), []);

  const { errors } = await validateDataset(dataset);
  assert.deepEqual(errors, []);
});

test('concurrent captures for one subject get distinct numbers', async (t) => {
  const dataset = await freshDataset();
  t.after(() => rm(dataset.root, { recursive: true, force: true }));

  const records = await Promise.all(Array.from({ length: 12 }, () => dataset.addCapture(meta(), JPEG, NOW)));
  assert.equal(new Set(records.map((r) => r.photo_id)).size, 12);
  assert.equal((await dataset.loadManifest()).records.length, 12);
});

test('refuses invalid capture metadata and invalid labels', async (t) => {
  const dataset = await freshDataset();
  t.after(() => rm(dataset.root, { recursive: true, force: true }));

  assert.throws(() => dataset.addCapture(meta({ subject_id: 'Budi' }), JPEG), /bukan nama/);
  assert.throws(() => dataset.addCapture(meta({ attack_medium: '' }), JPEG), /attack_medium wajib/);
  await dataset.addCapture(meta(), JPEG, NOW);
  assert.throws(() => dataset.applyLabel('S021-0001', { label: 'live', subtype: 'mirror', labeler: 'rina' }), /tidak memakai subtipe/);
  assert.throws(() => dataset.applyLabel('S021-0001', { label: '', labeler: 'rina' }), /hanya boleh kalau ditandai review/);
});

test('a second labeler cannot overwrite a photo someone already labeled', async (t) => {
  const dataset = await freshDataset();
  t.after(() => rm(dataset.root, { recursive: true, force: true }));

  await dataset.addCapture(meta(), JPEG, NOW);
  await dataset.applyLabel('S021-0001', { label: 'attack', subtype: 'closeup-screen', labeler: 'rina', expect: 'pending' });
  await assert.rejects(
    dataset.applyLabel('S021-0001', { label: 'live', labeler: 'dodi', expect: 'pending' }),
    /sudah dikerjakan rina/,
  );
  await assert.rejects(
    dataset.applyLabel('S021-0001', { label: 'live', labeler: 'sari', expect: 'review' }),
    /sudah diselesaikan/,
  );
});

test('double label must come from a different person, once', async (t) => {
  const dataset = await freshDataset();
  t.after(() => rm(dataset.root, { recursive: true, force: true }));

  await dataset.addCapture(meta(), JPEG, NOW);
  await dataset.applyLabel('S021-0001', { label: 'attack', subtype: 'closeup-screen', labeler: 'rina' });
  await assert.rejects(dataset.addDoubleLabel('S021-0001', { label: 'attack', subtype: 'closeup-screen', labeler: 'rina' }), /orang yang berbeda/);
  await dataset.addDoubleLabel('S021-0001', { label: 'attack', subtype: 'closeup-screen', labeler: 'dodi' });
  await assert.rejects(dataset.addDoubleLabel('S021-0001', { label: 'live', labeler: 'sari' }), /sudah punya label ganda/);
});

test('server: token gate, capture, blind double-label view', async (t) => {
  const dataset = await freshDataset();
  const server = createServer(createApp(dataset, { token: 'secret-token' }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.close();
    await rm(dataset.root, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  assert.equal((await fetch(`${base}/api/schema`)).status, 401);
  assert.equal((await fetch(`${base}/?token=wrong`, { redirect: 'manual' })).status, 403);

  const login = await fetch(`${base}/capture?token=secret-token`, { redirect: 'manual' });
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), '/capture');
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = (path, init = {}) => fetch(base + path, { ...init, headers: { cookie, ...init.headers } });

  const qs = new URLSearchParams(meta()).toString();
  const notJpeg = await call(`/api/capture?${qs}`, { method: 'POST', body: Buffer.from('PNG....') });
  assert.equal(notJpeg.status, 400);

  // Capture until one photo falls into the double-label sample.
  let sampledId;
  for (let i = 0; i < 60 && !sampledId; i++) {
    const record = await (await call(`/api/capture?${qs}`, { method: 'POST', body: JPEG })).json();
    if (inDoubleSample(record.photo_id)) sampledId = record.photo_id;
  }
  assert.ok(sampledId, 'expected at least one sampled photo in 60 captures');

  const labelRes = await call(`/api/photos/${sampledId}/label`, {
    method: 'POST',
    body: JSON.stringify({ label: 'attack', subtype: 'closeup-screen', labeler: 'rina', notes: 'layar ditempel' }),
  });
  assert.equal(labelRes.status, 200);

  const image = await call(`/image/${sampledId}`);
  assert.equal(image.status, 200);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), JPEG);

  const queue = await (await call('/api/queue?mode=double&labeler=dodi')).json();
  assert.deepEqual(queue.ids, [sampledId]);
  assert.deepEqual(await (await call(`/api/photos/${sampledId}?mode=double`)).json(), { photo_id: sampledId });
  const ownQueue = await (await call('/api/queue?mode=double&labeler=rina')).json();
  assert.deepEqual(ownQueue.ids, []);
});
