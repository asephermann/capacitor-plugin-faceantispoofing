import type { AiPrediction, AiVerdict, Comparison, Lighting, UserLabel } from './models';

// User-facing copy convention: English for labels and technical terms,
// Bahasa Indonesia for explanations.

export const VERDICT_TEXT: Record<AiVerdict, string> = {
  real: 'Real',
  spoof: 'Spoofing',
  undetermined: 'Undetermined',
};

export const VERDICT_COLOR: Record<AiVerdict, string> = {
  real: 'success',
  spoof: 'danger',
  undetermined: 'medium',
};

export const USER_LABEL_TEXT: Record<UserLabel, string> = {
  real: 'Real Face',
  spoof: 'Spoofing',
  unusable: 'Unusable Photo',
};

export const COMPARISON_TEXT: Record<Comparison, string> = {
  unreviewed: 'Not Reviewed',
  match: 'Correct Detection',
  mismatch: 'False Detection',
};

export const COMPARISON_COLOR: Record<Comparison, string> = {
  unreviewed: 'medium',
  match: 'success',
  mismatch: 'warning',
};

/** Display names for the stored lighting values, which follow the dataset spec. */
export const LIGHTING_TEXT: Record<Lighting, string> = {
  terang: 'Bright',
  sedang: 'Dim',
  gelap: 'Dark',
  backlight: 'Backlight',
};

export const REASON_TEXT: Record<AiPrediction['reason'], string> = {
  live: 'Real face terkonfirmasi',
  spoof: 'Wajah terdeteksi sebagai Spoofing',
  'no-face': 'No face — tidak ada wajah terdeteksi',
  'multiple-faces': 'Multiple faces — lebih dari satu wajah',
  blurry: 'Blurry — wajah terlalu buram',
  'out-of-frame': 'Out of frame — wajah terpotong',
  unavailable: 'Model unavailable di platform ini',
  'inference-failed': 'Inference failed',
  'plugin-error': 'Plugin error',
};

export function formatScore(value: number | null | undefined): string {
  return value == null ? '—' : value.toFixed(4);
}

export function formatRate(value: number | null | undefined): string {
  return value == null ? '—' : `${Math.round(value * 100)}%`;
}
