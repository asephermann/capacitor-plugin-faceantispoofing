import { dirFor, expectedFilename, inDoubleSample } from './dataset.mjs';
import {
  COLUMNS,
  LABELS,
  LIGHTING,
  MAX_DISAGREEMENT,
  SCENARIOS,
  SUBJECT_CHECKLIST,
  SUBJECT_ID_PATTERN,
  SUBTYPES,
  TARGETS,
  TIMESTAMP_PATTERN,
  isPaperSubtype,
  isScreenSubtype,
} from './schema.mjs';

/**
 * Checks a manifest against spec §4–§10 and summarizes it against §8, §9 and §12.
 *
 * Pure: takes already-loaded data so it can be tested without a filesystem.
 * `final` turns "not finished yet" (unlabeled photos, open reviews) into errors;
 * use it right before handing the dataset over for training.
 */
export function validateManifest({ columns, records, files = [], doubleLabels = [] }, { final = false } = {}) {
  const errors = [];
  const warnings = [];
  const err = (line, msg) => errors.push({ line, message: msg });
  const warn = (line, msg) => warnings.push({ line, message: msg });

  const missingColumns = COLUMNS.filter((c) => !columns.includes(c));
  if (missingColumns.length) {
    err(1, `Kolom wajib tidak ada: ${missingColumns.join(', ')}`);
    return { errors, warnings, stats: null };
  }
  for (const c of columns.filter((c) => !COLUMNS.includes(c))) warn(1, `Kolom tidak dikenal diabaikan: ${c}`);

  const fileSet = new Set(files);
  const seenIds = new Map();
  const seenFiles = new Map();

  for (const r of records) {
    const line = r.__line;
    const at = r.photo_id || `baris ${line}`;

    if (!r.photo_id) err(line, 'photo_id kosong');
    else if (seenIds.has(r.photo_id)) err(line, `photo_id ${r.photo_id} duplikat (juga di baris ${seenIds.get(r.photo_id)})`);
    else seenIds.set(r.photo_id, line);

    if (!SUBJECT_ID_PATTERN.test(r.subject_id)) {
      err(line, `${at}: subject_id "${r.subject_id}" harus kode seperti S021, bukan nama`);
    } else if (r.photo_id && !r.photo_id.startsWith(`${r.subject_id}-`)) {
      err(line, `${at}: photo_id tidak cocok dengan subject_id ${r.subject_id}`);
    }

    if (!SCENARIOS.includes(r.intended_subtype)) err(line, `${at}: intended_subtype "${r.intended_subtype}" tidak dikenal`);
    for (const key of ['capture_device', 'site']) if (!r[key]) err(line, `${at}: ${key} wajib diisi`);
    if (!LIGHTING.includes(r.lighting)) err(line, `${at}: lighting "${r.lighting}" harus salah satu dari ${LIGHTING.join('/')}`);
    if (!validTimestamp(r.timestamp)) err(line, `${at}: timestamp "${r.timestamp}" harus berformat YYYY-MM-DD HH:MM`);
    if (r.review !== '' && r.review !== 'ya') err(line, `${at}: review harus "ya" atau kosong, bukan "${r.review}"`);

    if (!r.label) {
      if (r.subtype) err(line, `${at}: subtype terisi padahal label kosong`);
      if (final) err(line, `${at}: belum dilabeli`);
    } else if (!LABELS.includes(r.label)) {
      err(line, `${at}: label "${r.label}" harus live/attack/unusable`);
    } else {
      const allowed = SUBTYPES[r.label];
      if (allowed.length === 0 && r.subtype) err(line, `${at}: label ${r.label} tidak memakai subtype, isi "${r.subtype}"`);
      if (allowed.length > 0 && !allowed.includes(r.subtype)) {
        err(line, `${at}: subtype "${r.subtype}" tidak berlaku untuk ${r.label} (pilihan: ${allowed.join(', ')})`);
      }
      if (!r.labeled_by) err(line, `${at}: labeled_by kosong padahal sudah berlabel`);
    }

    if (r.label === 'live' && r.attack_medium) err(line, `${at}: attack_medium harus kosong untuk live`);
    if (r.label === 'attack' && !r.attack_medium) err(line, `${at}: attack_medium wajib untuk attack`);
    if (r.intended_subtype && r.intended_subtype !== 'live' && !r.attack_medium && r.label !== 'attack') {
      warn(line, `${at}: skenario ${r.intended_subtype} tapi attack_medium kosong`);
    }

    if (r.review === 'ya') (final ? err : warn)(line, `${at}: masih ditandai review`);

    if (r.photo_id && SUBJECT_ID_PATTERN.test(r.subject_id) && r.intended_subtype) {
      const expected = expectedFilename(r);
      if (r.filename !== expected) err(line, `${at}: nama file "${r.filename}" seharusnya "${expected}"`);
    }
    if (r.filename) {
      if (seenFiles.has(r.filename)) err(line, `${at}: filename ${r.filename} duplikat (juga di baris ${seenFiles.get(r.filename)})`);
      seenFiles.set(r.filename, line);
      const rel = `${dirFor(r)}/${r.filename}`;
      if (!fileSet.has(rel)) err(line, `${at}: file images/${rel} tidak ditemukan`);
      fileSet.delete(rel);
    } else {
      err(line, `${at}: filename kosong`);
    }
  }

  for (const orphan of fileSet) {
    err(null, `images/${orphan} ada di disk tapi tidak tercatat di manifest.csv`);
  }

  const doubleIds = new Set();
  for (const d of doubleLabels) {
    if (!seenIds.has(d.photo_id)) err(null, `double-label.csv: photo_id ${d.photo_id} tidak ada di manifest`);
    if (doubleIds.has(d.photo_id)) err(null, `double-label.csv: photo_id ${d.photo_id} duplikat`);
    doubleIds.add(d.photo_id);
  }

  const stats = summarize(records, doubleLabels);
  if (stats.agreement.compared > 0 && stats.agreement.disagreementRate > MAX_DISAGREEMENT) {
    warn(null, `Ketidakcocokan label ganda ${pct(stats.agreement.disagreementRate)} (batas ${pct(MAX_DISAGREEMENT)}). ` +
      'Spec §9: perbaiki definisi di dokumen sebelum lanjut melabeli.');
  }
  if (final && stats.agreement.sampled > stats.agreement.compared) {
    err(null, `Label ganda belum lengkap: ${stats.agreement.compared} dari ${stats.agreement.sampled} foto sampel`);
  }
  return { errors, warnings, stats };
}

function summarize(records, doubleLabels) {
  const labeled = records.filter((r) => r.label);
  const trainable = labeled.filter((r) => r.label === 'live' || r.label === 'attack');
  const attacks = labeled.filter((r) => r.label === 'attack');
  const distinct = (rows, key) => new Set(rows.map((r) => r[key]).filter(Boolean)).size;

  const byLabel = Object.fromEntries(LABELS.map((l) => [l, 0]));
  const bySubtype = {};
  for (const r of labeled) {
    byLabel[r.label] = (byLabel[r.label] ?? 0) + 1;
    const key = r.subtype || r.label;
    bySubtype[key] = (bySubtype[key] ?? 0) + 1;
  }
  const byLighting = Object.fromEntries(LIGHTING.map((l) => [l, 0]));
  for (const r of trainable) if (r.lighting in byLighting) byLighting[r.lighting]++;

  const attackRatio = trainable.length ? attacks.length / trainable.length : 0;
  const composition = [
    target('Subjek berbeda', distinct(records, 'subject_id'), TARGETS.subjects),
    target('HP pemotret berbeda', distinct(records, 'capture_device'), TARGETS.captureDevices),
    target('Media layar berbeda', distinct(attacks.filter((r) => isScreenSubtype(r.subtype)), 'attack_medium'), TARGETS.screenMedia),
    target('Jenis kertas berbeda', distinct(attacks.filter((r) => isPaperSubtype(r.subtype)), 'attack_medium'), TARGETS.paperMedia),
    target('Kondisi cahaya', Object.values(byLighting).filter((n) => n > 0).length, LIGHTING.length),
    target('Lokasi', distinct(records, 'site'), TARGETS.sites),
    { name: 'Rasio attack dari data latih', value: pct(attackRatio), target: `≥ ${pct(TARGETS.minAttackRatio)}`, ok: attackRatio >= TARGETS.minAttackRatio },
  ];

  const subjects = {};
  for (const r of records) (subjects[r.subject_id] ??= []).push(r);
  const checklist = Object.entries(subjects)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, rows]) => ({ subject, items: subjectChecklist(rows) }));

  return {
    total: records.length,
    unlabeled: records.length - labeled.length,
    inReview: records.filter((r) => r.review === 'ya').length,
    byLabel,
    bySubtype,
    byLighting,
    composition,
    checklist,
    agreement: agreement(records, doubleLabels),
  };
}

/**
 * Progress per subject. Counts by final label when there is one, otherwise by
 * the intended scenario — so the capture operator sees progress during the
 * session, before anyone has labeled the photos.
 */
export function subjectChecklist(rows) {
  const usable = rows.filter((r) => r.label !== 'unusable');
  return SUBJECT_CHECKLIST.map((item) => {
    const matching = usable.filter((r) => (r.label ? (r.subtype || r.label) : r.intended_subtype) === item.subtype);
    const count = item.distinct ? new Set(matching.map((r) => r[item.distinct]).filter(Boolean)).size : matching.length;
    return { subtype: item.subtype, text: item.text, count, min: item.min, ok: count >= item.min };
  });
}

function agreement(records, doubleLabels) {
  const primary = new Map(records.filter((r) => r.label).map((r) => [r.photo_id, r]));
  const sampled = [...primary.keys()].filter(inDoubleSample).length;
  const mismatches = [];
  let compared = 0;
  for (const d of doubleLabels) {
    const p = primary.get(d.photo_id);
    if (!p) continue;
    compared++;
    if (p.label !== d.label || p.subtype !== d.subtype) {
      mismatches.push({
        photo_id: d.photo_id,
        first: `${p.labeled_by}: ${[p.label, p.subtype].filter(Boolean).join(' / ')}`,
        second: `${d.labeler}: ${[d.label, d.subtype].filter(Boolean).join(' / ')}`,
      });
    }
  }
  return { sampled, compared, mismatches, disagreementRate: compared ? mismatches.length / compared : 0 };
}

function target(name, value, min) {
  return { name, value, target: `≥ ${min}`, ok: value >= min };
}

function validTimestamp(value) {
  const m = TIMESTAMP_PATTERN.exec(value ?? '');
  if (!m) return false;
  const [, y, mo, d, h, mi] = m.map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  return date.getMonth() === mo - 1 && date.getDate() === d && h < 24 && mi < 60;
}

function pct(x) {
  return `${(x * 100).toFixed(1)}%`;
}

export async function validateDataset(dataset, options) {
  const [{ columns, records }, files, doubleLabels] = await Promise.all([
    dataset.loadManifest(),
    dataset.listImageFiles(),
    dataset.loadDoubleLabels(),
  ]);
  return validateManifest({ columns, records, files, doubleLabels }, options);
}
