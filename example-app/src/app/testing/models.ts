import type { DetectionReason } from 'capacitor-plugin-faceantispoofing';

// Test conditions. Values deliberately reuse the vocabulary of
// docs/DATASET-LABELING-SPEC.md so exported results line up with the dataset.
export const LIGHTING = ['terang', 'sedang', 'gelap', 'backlight'] as const;
export type Lighting = (typeof LIGHTING)[number];

export const SETUPS = [
  'live',
  'print-paper',
  'screen-phone',
  'screen-laptop',
  'closeup-print',
  'closeup-screen',
  'video-replay',
  'mirror',
  'mask',
] as const;
export type Setup = (typeof SETUPS)[number];

export const SETUP_TEXT: Record<Setup, string> = {
  live: 'Wajah asli',
  'print-paper': 'Kertas cetak — jarak normal',
  'screen-phone': 'Layar HP — jarak normal',
  'screen-laptop': 'Layar laptop / monitor',
  'closeup-print': 'Kertas ditempel ke kamera',
  'closeup-screen': 'Layar ditempel ke kamera',
  'video-replay': 'Video diputar',
  mirror: 'Pantulan cermin',
  mask: 'Topeng 3D',
};

export interface Scenario {
  setup: Setup;
  lighting: Lighting;
  note: string;
}

export interface DetectionSettings {
  threshold: number;
  laplacianThreshold: number;
  rejectMultipleFaces: boolean;
  cameraDirection: 'front' | 'rear';
}

export const DEFAULT_SETTINGS: DetectionSettings = {
  threshold: 0.5,
  laplacianThreshold: 0,
  rejectMultipleFaces: false,
  cameraDirection: 'front',
};

/** What the system decided. `undetermined` covers every non-classification outcome. */
export type AiVerdict = 'real' | 'spoof' | 'undetermined';

/** What a human decided after looking at the photo. */
export type UserLabel = 'real' | 'spoof' | 'unusable';

export interface AiPrediction {
  verdict: AiVerdict;
  /** Plugin reason, or `plugin-error` when `detect()` rejected outright. */
  reason: DetectionReason | 'plugin-error';
  liveness: boolean;
  /**
   * Raw anti-spoofing score (lower = more likely real). The model does not
   * produce a calibrated confidence, so this is stored as-is instead of being
   * dressed up as a percentage. Null when no classification happened.
   */
  score: number | null;
  threshold: number | null;
  faceCount: number;
  message: string;
  durationMs: number;
  /** Settings in force for this run, so results stay comparable after changes. */
  settings: Omit<DetectionSettings, 'cameraDirection'>;
}

/** Kept separate from the prediction and never overwrites it. */
export interface UserValidation {
  label: UserLabel;
  note: string;
  validatedAt: string;
}

export interface TestRecord {
  id: string;
  capturedAt: string;
  /** Path relative to Directory.Data. */
  photoPath: string;
  scenario: Scenario;
  prediction: AiPrediction;
  validation: UserValidation | null;
}

export type Comparison = 'unreviewed' | 'match' | 'mismatch';
