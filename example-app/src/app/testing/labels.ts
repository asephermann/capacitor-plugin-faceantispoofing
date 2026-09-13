import type { AiPrediction, AiVerdict, Comparison, UserLabel } from './models';

export const VERDICT_TEXT: Record<AiVerdict, string> = {
  real: 'Real',
  spoof: 'Spoofing',
  undetermined: 'Tidak terdeteksi',
};

export const VERDICT_COLOR: Record<AiVerdict, string> = {
  real: 'success',
  spoof: 'danger',
  undetermined: 'medium',
};

export const USER_LABEL_TEXT: Record<UserLabel, string> = {
  real: 'Real',
  spoof: 'Spoofing',
  unusable: 'Foto tidak layak',
};

export const COMPARISON_TEXT: Record<Comparison, string> = {
  unreviewed: 'Belum direview',
  match: 'Sistem benar',
  mismatch: 'Salah deteksi',
};

export const COMPARISON_COLOR: Record<Comparison, string> = {
  unreviewed: 'medium',
  match: 'success',
  mismatch: 'warning',
};

export const REASON_TEXT: Record<AiPrediction['reason'], string> = {
  live: 'Wajah asli terkonfirmasi',
  spoof: 'Wajah terdeteksi sebagai spoofing',
  'no-face': 'Tidak ada wajah',
  'multiple-faces': 'Lebih dari satu wajah',
  blurry: 'Wajah terlalu buram',
  'out-of-frame': 'Wajah keluar frame',
  unavailable: 'Model tidak tersedia di platform ini',
  'inference-failed': 'Inferensi gagal',
  'plugin-error': 'Plugin error',
};

export function formatScore(value: number | null): string {
  return value == null ? '—' : value.toFixed(4);
}
