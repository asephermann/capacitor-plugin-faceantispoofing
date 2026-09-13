#!/usr/bin/env node
// Checks dataset/manifest.csv against docs/DATASET-LABELING-SPEC.md.
//
//   node tools/dataset/validate.mjs [--dataset ./dataset] [--final] [--json]
//
// Exits 1 when there are errors, so it can gate a training run.

import { parseArgs } from 'node:util';

import { Dataset } from './lib/dataset.mjs';
import { validateDataset } from './lib/validate.mjs';

const { values } = parseArgs({
  options: {
    dataset: { type: 'string', default: 'dataset' },
    final: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(`Pemakaian: node tools/dataset/validate.mjs [opsi]

  --dataset <dir>  Folder dataset (default: ./dataset)
  --final          Anggap foto belum berlabel, review terbuka, dan label ganda
                   yang belum lengkap sebagai error. Pakai sebelum training.
  --json           Keluarkan hasil sebagai JSON`);
  process.exit(0);
}

const dataset = new Dataset(values.dataset);
const result = await validateDataset(dataset, { final: values.final });

if (values.json) {
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.errors.length ? 1 : 0);
}

const where = (line) => (line ? `baris ${line}: ` : '');
console.log(`Dataset: ${dataset.root}${values.final ? '  (mode --final)' : ''}\n`);

if (result.stats) {
  const s = result.stats;
  console.log(`Foto: ${s.total}  |  belum dilabel: ${s.unlabeled}  |  review: ${s.inReview}`);
  console.log(`Label: ${Object.entries(s.byLabel).map(([k, v]) => `${k}=${v}`).join('  ')}`);
  console.log(`Subtipe: ${Object.entries(s.bySubtype).map(([k, v]) => `${k}=${v}`).join('  ') || '-'}\n`);

  console.log('Target komposisi (§8)');
  for (const c of s.composition) {
    console.log(`  ${c.ok ? 'OK  ' : 'KURANG'}  ${c.name.padEnd(30)} ${String(c.value).padStart(7)}  (target ${c.target})`);
  }

  const incomplete = s.checklist.filter((subj) => subj.items.some((i) => !i.ok));
  console.log(`\nChecklist per subjek (§12): ${s.checklist.length - incomplete.length}/${s.checklist.length} lengkap`);
  for (const subj of incomplete) {
    const missing = subj.items.filter((i) => !i.ok).map((i) => `${i.subtype} ${i.count}/${i.min}`);
    console.log(`  ${subj.subject}: ${missing.join(', ')}`);
  }

  const a = s.agreement;
  console.log(`\nLabel ganda (§9): ${a.compared}/${a.sampled} foto sampel sudah dilabel dua kali`);
  if (a.compared) {
    console.log(`  Ketidakcocokan: ${(a.disagreementRate * 100).toFixed(1)}% (${a.mismatches.length} foto)`);
    for (const m of a.mismatches) console.log(`    ${m.photo_id}  ${m.first}  vs  ${m.second}`);
  }
}

if (result.warnings.length) {
  console.log(`\nPeringatan (${result.warnings.length})`);
  for (const w of result.warnings) console.log(`  ${where(w.line)}${w.message}`);
}
if (result.errors.length) {
  console.log(`\nERROR (${result.errors.length})`);
  for (const e of result.errors) console.log(`  ${where(e.line)}${e.message}`);
  process.exit(1);
}
console.log('\nTidak ada error.');
