import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { parseCsvObjects, stringifyCsv } from './csv.mjs';
import {
  COLUMNS,
  DOUBLE_LABEL_COLUMNS,
  DOUBLE_LABEL_SAMPLE,
  LABELS,
  LIGHTING,
  PENDING_DIR,
  SCENARIOS,
  SUBJECT_ID_PATTERN,
  SUBTYPES,
} from './schema.mjs';

export class DatasetError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function formatTimestamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

export function photoNumber(photoId) {
  const match = /-(\d+)$/.exec(photoId ?? '');
  return match ? match[1] : null;
}

/** Folder under images/ where a record's file belongs. */
export function dirFor(record) {
  return record.label || PENDING_DIR;
}

/**
 * Spec §10: `<subject_id>_<label>_<subtype>_<nomor>.jpg`. `live` has no subtype,
 * so its segment is dropped. Unlabeled photos carry the intended scenario so an
 * operator browsing the folder can still tell them apart.
 */
export function expectedFilename(record) {
  const number = photoNumber(record.photo_id);
  const parts = [record.subject_id];
  if (!record.label) {
    parts.push('pending', record.intended_subtype);
  } else {
    parts.push(record.label);
    if (record.subtype) parts.push(record.subtype);
  }
  parts.push(number);
  return `${parts.join('_')}.jpg`;
}

/** Deterministic ~10% sample for blind double labeling (spec §9). */
export function inDoubleSample(photoId) {
  const byte = createHash('sha1').update(photoId).digest()[0];
  return byte < Math.round(256 * DOUBLE_LABEL_SAMPLE);
}

export function checkLabel({ label, subtype, review }) {
  if (!label) {
    if (review !== 'ya') throw new DatasetError('Label kosong hanya boleh kalau ditandai review.');
    if (subtype) throw new DatasetError('Subtipe harus kosong kalau label kosong.');
    return;
  }
  if (!LABELS.includes(label)) throw new DatasetError(`Label tidak dikenal: ${label}`);
  const allowed = SUBTYPES[label];
  if (allowed.length === 0) {
    if (subtype) throw new DatasetError(`Label ${label} tidak memakai subtipe.`);
  } else if (!allowed.includes(subtype)) {
    throw new DatasetError(`Subtipe "${subtype}" tidak berlaku untuk label ${label}.`);
  }
}

export function checkCaptureMeta(meta) {
  if (!SUBJECT_ID_PATTERN.test(meta.subject_id ?? '')) {
    throw new DatasetError('subject_id harus berupa kode seperti S021 — bukan nama.');
  }
  if (!SCENARIOS.includes(meta.intended_subtype)) {
    throw new DatasetError(`Skenario tidak dikenal: ${meta.intended_subtype}`);
  }
  for (const key of ['capture_device', 'site']) {
    if (!meta[key]) throw new DatasetError(`${key} wajib diisi.`);
  }
  if (!LIGHTING.includes(meta.lighting)) throw new DatasetError(`lighting tidak dikenal: ${meta.lighting}`);
  if (meta.intended_subtype === 'live') {
    if (meta.attack_medium) throw new DatasetError('attack_medium harus kosong untuk skenario live.');
  } else if (!meta.attack_medium) {
    throw new DatasetError('attack_medium wajib diisi untuk skenario serangan.');
  }
}

export class Dataset {
  constructor(root) {
    this.root = resolve(root);
    this.manifestPath = join(this.root, 'manifest.csv');
    this.doubleLabelPath = join(this.root, 'double-label.csv');
    this.imagesDir = join(this.root, 'images');
    this.lock = Promise.resolve();
  }

  /** Serializes every read-modify-write so concurrent requests cannot lose rows. */
  withLock(fn) {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => {});
    return run;
  }

  async init() {
    for (const dir of [...LABELS, PENDING_DIR]) {
      await mkdir(join(this.imagesDir, dir), { recursive: true });
    }
    if (!(await exists(this.manifestPath))) await this.saveManifest([]);
  }

  imagePath(record) {
    return join(this.imagesDir, dirFor(record), record.filename);
  }

  async loadManifest() {
    if (!(await exists(this.manifestPath))) return { columns: [...COLUMNS], records: [] };
    return parseCsvObjects(await readFile(this.manifestPath, 'utf8'));
  }

  async saveManifest(records) {
    await writeAtomic(this.manifestPath, stringifyCsv(COLUMNS, records));
  }

  async loadDoubleLabels() {
    if (!(await exists(this.doubleLabelPath))) return [];
    return parseCsvObjects(await readFile(this.doubleLabelPath, 'utf8')).records;
  }

  /** Relative `dir/filename` paths of every file currently under images/. */
  async listImageFiles() {
    const files = [];
    if (!(await exists(this.imagesDir))) return files;
    for (const dir of await readdir(this.imagesDir, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const file of await readdir(join(this.imagesDir, dir.name), { withFileTypes: true })) {
        if (file.isFile() && !isSystemFile(file.name)) files.push(`${dir.name}/${file.name}`);
      }
    }
    return files;
  }

  addCapture(meta, bytes, now = new Date()) {
    checkCaptureMeta(meta);
    return this.withLock(async () => {
      const { records } = await this.loadManifest();
      const prefix = `${meta.subject_id}-`;
      const highest = records
        .filter((r) => r.photo_id.startsWith(prefix))
        .reduce((max, r) => Math.max(max, Number(photoNumber(r.photo_id)) || 0), 0);

      const record = {
        photo_id: `${prefix}${String(highest + 1).padStart(4, '0')}`,
        label: '',
        subtype: '',
        intended_subtype: meta.intended_subtype,
        subject_id: meta.subject_id,
        capture_device: meta.capture_device,
        attack_medium: meta.intended_subtype === 'live' ? '' : meta.attack_medium,
        site: meta.site,
        lighting: meta.lighting,
        timestamp: formatTimestamp(now),
        notes: meta.notes ?? '',
        review: '',
        labeled_by: '',
      };
      record.filename = expectedFilename(record);

      const path = this.imagePath(record);
      await mkdir(dirname(path), { recursive: true });
      // `wx` refuses to overwrite: a photo on disk is never silently replaced.
      await writeFile(path, bytes, { flag: 'wx' });
      try {
        await this.saveManifest([...records, record]);
      } catch (err) {
        await unlink(path).catch(() => {});
        throw err;
      }
      return record;
    });
  }

  /**
   * `expect` guards against two labelers working the same queue: with
   * 'pending' the write is refused if someone labeled the photo in the
   * meantime, with 'review' if someone already resolved the review.
   */
  applyLabel(photoId, { label = '', subtype = '', review = '', notes, labeler, expect }) {
    checkLabel({ label, subtype, review });
    if (!labeler) throw new DatasetError('Nama pelabel wajib diisi.');
    return this.withLock(async () => {
      const { records } = await this.loadManifest();
      const record = records.find((r) => r.photo_id === photoId);
      if (!record) throw new DatasetError(`Foto ${photoId} tidak ada di manifest.`, 404);
      if (expect === 'pending' && (record.label || record.review === 'ya')) {
        throw new DatasetError(`Foto ${photoId} sudah dikerjakan ${record.labeled_by || 'orang lain'}.`, 409);
      }
      if (expect === 'review' && record.review !== 'ya') {
        throw new DatasetError(`Review foto ${photoId} sudah diselesaikan ${record.labeled_by || 'orang lain'}.`, 409);
      }

      const from = this.imagePath(record);
      const updated = { ...record, label, subtype, review, labeled_by: labeler };
      if (notes !== undefined) updated.notes = notes;
      updated.filename = expectedFilename(updated);
      const to = this.imagePath(updated);

      if (from !== to) {
        if (await exists(to)) throw new DatasetError(`File tujuan sudah ada: ${updated.filename}`, 409);
        await mkdir(dirname(to), { recursive: true });
        await rename(from, to);
      }
      try {
        await this.saveManifest(records.map((r) => (r === record ? updated : r)));
      } catch (err) {
        if (from !== to) await rename(to, from).catch(() => {});
        throw err;
      }
      return updated;
    });
  }

  addDoubleLabel(photoId, { label, subtype = '', labeler }, now = new Date()) {
    if (!label) throw new DatasetError('Label ganda tidak boleh kosong.');
    checkLabel({ label, subtype, review: '' });
    if (!labeler) throw new DatasetError('Nama pelabel wajib diisi.');
    return this.withLock(async () => {
      const { records } = await this.loadManifest();
      const record = records.find((r) => r.photo_id === photoId);
      if (!record) throw new DatasetError(`Foto ${photoId} tidak ada di manifest.`, 404);
      if (record.labeled_by === labeler) {
        throw new DatasetError('Label ganda harus dari orang yang berbeda dengan pelabel pertama.');
      }
      const doubles = await this.loadDoubleLabels();
      if (doubles.some((d) => d.photo_id === photoId)) {
        throw new DatasetError(`Foto ${photoId} sudah punya label ganda.`, 409);
      }
      const entry = { photo_id: photoId, labeler, label, subtype, timestamp: formatTimestamp(now) };
      await writeAtomic(this.doubleLabelPath, stringifyCsv(DOUBLE_LABEL_COLUMNS, [...doubles, entry]));
      return entry;
    });
  }
}

// Files the OS drops into folders on its own; they are not photos.
function isSystemFile(name) {
  return name.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(name);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function writeAtomic(path, content) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, path);
}
