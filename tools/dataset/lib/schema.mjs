// Single source of truth for the vocabulary in docs/DATASET-LABELING-SPEC.md.
// The validator, the capture page and the labeling page all read from here, so
// a subtype added to the spec only has to be added once.

export const LABELS = ['live', 'attack', 'unusable'];

// `live` has no subtype (spec §4.1); its subtype column stays empty.
export const SUBTYPES = {
  live: [],
  attack: [
    'print-paper',
    'screen-phone',
    'screen-laptop',
    'closeup-print',
    'closeup-screen',
    'video-replay',
    'mirror',
    'mask',
  ],
  unusable: ['no-face', 'out-of-frame', 'too-dark', 'too-blurry'],
};

// What the capture operator *intended* to record. The final label is decided
// later by a labeler, because a shot meant as `closeup-screen` can turn out to
// show the phone bezel (`screen-phone`) or be too blurry (`unusable`).
export const SCENARIOS = ['live', ...SUBTYPES.attack];

export const LIGHTING = ['terang', 'sedang', 'gelap', 'backlight'];

export const COLUMNS = [
  'photo_id',
  'filename',
  'label',
  'subtype',
  'intended_subtype',
  'subject_id',
  'capture_device',
  'attack_medium',
  'site',
  'lighting',
  'timestamp',
  'notes',
  'review',
  'labeled_by',
];

export const DOUBLE_LABEL_COLUMNS = ['photo_id', 'labeler', 'label', 'subtype', 'timestamp'];

export const SUBJECT_ID_PATTERN = /^S\d{3,}$/;
export const TIMESTAMP_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

// Pending photos live here until a labeler decides their class.
export const PENDING_DIR = 'unlabeled';

// Spec §12 — per-subject minimums. `distinct` names the column whose distinct
// values are counted instead of photos.
export const SUBJECT_CHECKLIST = [
  { subtype: 'live', min: 3, distinct: 'lighting', text: 'live — minimal 3 kondisi cahaya berbeda' },
  { subtype: 'print-paper', min: 2, distinct: 'attack_medium', text: 'print-paper — minimal 2 jenis kertas' },
  { subtype: 'screen-phone', min: 2, distinct: 'attack_medium', text: 'screen-phone — minimal 2 model HP berbeda' },
  { subtype: 'screen-laptop', min: 1, text: 'screen-laptop — minimal 1' },
  { subtype: 'closeup-print', min: 2, text: 'closeup-print — minimal 2' },
  { subtype: 'closeup-screen', min: 2, text: 'closeup-screen — minimal 2' },
];

// Spec §8.
export const TARGETS = {
  subjects: 50,
  captureDevices: 10,
  screenMedia: 5,
  paperMedia: 3,
  sites: 3,
  minAttackRatio: 0.2,
};

// Spec §9.
export const DOUBLE_LABEL_SAMPLE = 0.1;
export const MAX_DISAGREEMENT = 0.05;

export function isScreenSubtype(subtype) {
  return subtype === 'screen-phone' || subtype === 'screen-laptop' || subtype === 'closeup-screen';
}

export function isPaperSubtype(subtype) {
  return subtype === 'print-paper' || subtype === 'closeup-print';
}
