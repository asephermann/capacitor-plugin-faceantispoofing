import assert from 'node:assert/strict';
import { test } from 'node:test';

import { expectedFilename, inDoubleSample } from '../lib/dataset.mjs';
import { COLUMNS } from '../lib/schema.mjs';
import { validateManifest } from '../lib/validate.mjs';

function row(overrides = {}) {
  const r = {
    photo_id: 'S021-0001',
    label: 'attack',
    subtype: 'screen-phone',
    intended_subtype: 'screen-phone',
    subject_id: 'S021',
    capture_device: 'Samsung A54',
    attack_medium: 'iPhone 12',
    site: 'kantor-pusat-lobi',
    lighting: 'terang',
    timestamp: '2026-09-13 09:14',
    notes: '',
    review: '',
    labeled_by: 'rina',
    ...overrides,
  };
  r.filename ??= expectedFilename(r);
  return r;
}

function run(records, { files, ...rest } = {}, options) {
  records.forEach((r, i) => Object.defineProperty(r, '__line', { value: i + 2 }));
  files ??= records.map((r) => `${r.label || 'unlabeled'}/${r.filename}`);
  return validateManifest({ columns: COLUMNS, records, files, ...rest }, options);
}

const messages = (list) => list.map((e) => e.message).join('\n');

test('a correct row passes', () => {
  const { errors } = run([row()]);
  assert.deepEqual(errors, []);
});

test('filenames follow spec §10, live drops the subtype segment', () => {
  assert.equal(expectedFilename(row()), 'S021_attack_screen-phone_0001.jpg');
  assert.equal(expectedFilename(row({ label: 'live', subtype: '' })), 'S021_live_0001.jpg');
  assert.equal(expectedFilename(row({ label: '', subtype: '', intended_subtype: 'closeup-print' })), 'S021_pending_closeup-print_0001.jpg');
});

test('rejects a name used as subject_id', () => {
  const { errors } = run([row({ subject_id: 'Budi', photo_id: 'Budi-0001', filename: 'x.jpg' })]);
  assert.match(messages(errors), /subject_id "Budi" harus kode/);
});

test('rejects subtypes that do not belong to the label', () => {
  const { errors } = run([row({ label: 'unusable', subtype: 'screen-phone' })]);
  assert.match(messages(errors), /tidak berlaku untuk unusable/);
});

test('live must not carry a subtype or an attack medium', () => {
  const { errors } = run([row({ label: 'live', subtype: 'print-paper', intended_subtype: 'live' })]);
  assert.match(messages(errors), /tidak memakai subtype/);
  assert.match(messages(errors), /attack_medium harus kosong untuk live/);
});

test('attack requires an attack medium', () => {
  const { errors } = run([row({ attack_medium: '' })]);
  assert.match(messages(errors), /attack_medium wajib untuk attack/);
});

test('rejects bad lighting, timestamp and review values', () => {
  const { errors } = run([row({ lighting: 'redup', timestamp: '2026-02-30 09:14', review: 'yes' })]);
  const text = messages(errors);
  assert.match(text, /lighting "redup"/);
  assert.match(text, /timestamp "2026-02-30 09:14"/);
  assert.match(text, /review harus "ya"/);
});

test('detects a filename that no longer matches the label', () => {
  const { errors } = run([row({ filename: 'S021_attack_print-paper_0001.jpg' })]);
  assert.match(messages(errors), /seharusnya "S021_attack_screen-phone_0001.jpg"/);
});

test('detects missing files, orphan files and duplicate ids', () => {
  const a = row();
  const b = row();
  const { errors } = run([a, b], { files: ['attack/stray.jpg'] });
  const text = messages(errors);
  assert.match(text, /photo_id S021-0001 duplikat/);
  assert.match(text, /tidak ditemukan/);
  assert.match(text, /stray\.jpg ada di disk tapi tidak tercatat/);
});

test('pending work is a warning normally and an error with --final', () => {
  const pending = row({ label: '', subtype: '', labeled_by: '', review: 'ya' });
  const normal = run([pending]);
  assert.deepEqual(normal.errors, []);
  assert.match(messages(normal.warnings), /masih ditandai review/);

  const final = run([row({ label: '', subtype: '', labeled_by: '', review: 'ya' })], {}, { final: true });
  assert.match(messages(final.errors), /belum dilabeli/);
  assert.match(messages(final.errors), /masih ditandai review/);
});

test('reports per-subject checklist progress from intended scenario before labeling', () => {
  const rows = ['terang', 'gelap', 'backlight'].map((lighting, i) =>
    row({ photo_id: `S021-000${i + 1}`, label: '', subtype: '', labeled_by: '', intended_subtype: 'live', attack_medium: '', lighting }),
  );
  const { stats } = run(rows);
  const live = stats.checklist[0].items.find((i) => i.subtype === 'live');
  assert.deepEqual([live.count, live.ok], [3, true]);
});

test('unusable photos do not count toward the checklist', () => {
  const { stats } = run([row({ label: 'unusable', subtype: 'too-blurry', intended_subtype: 'screen-laptop' })]);
  const laptop = stats.checklist[0].items.find((i) => i.subtype === 'screen-laptop');
  assert.equal(laptop.count, 0);
});

test('computes double-label disagreement', () => {
  const a = row();
  const b = row({ photo_id: 'S021-0002', label: 'live', subtype: '', attack_medium: '', intended_subtype: 'live' });
  const doubleLabels = [
    { photo_id: 'S021-0001', labeler: 'dodi', label: 'attack', subtype: 'closeup-screen' },
    { photo_id: 'S021-0002', labeler: 'dodi', label: 'live', subtype: '' },
  ];
  const { stats, warnings } = run([a, b], { doubleLabels });
  assert.equal(stats.agreement.compared, 2);
  assert.equal(stats.agreement.disagreementRate, 0.5);
  assert.match(messages(warnings), /Ketidakcocokan label ganda 50\.0%/);
});

test('double-label sample is deterministic and close to 10%', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => `S${String(i % 200).padStart(3, '0')}-${String(i).padStart(4, '0')}`);
  const ratio = ids.filter(inDoubleSample).length / ids.length;
  assert.ok(ratio > 0.08 && ratio < 0.12, `ratio ${ratio}`);
  assert.equal(inDoubleSample(ids[7]), inDoubleSample(ids[7]));
});
