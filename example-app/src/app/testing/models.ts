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
  live: 'Real Face',
  'print-paper': 'Printed Photo — jarak normal',
  'screen-phone': 'Phone Screen — jarak normal',
  'screen-laptop': 'Laptop / Monitor Screen',
  'closeup-print': 'Printed Photo — close-up',
  'closeup-screen': 'Phone Screen — close-up',
  'video-replay': 'Video Replay',
  mirror: 'Mirror Reflection',
  mask: '3D Mask',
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

/**
 * Measured from the stored photo. Brightness values are mean luma on a 0–255
 * scale. "Face" is the central region where a selfie puts the face; the plugin
 * does not return a face box, so this is an approximation.
 */
export interface PhotoStats {
  faceBrightness: number;
  overallBrightness: number;
  /** Outer frame of the photo — brighter than the face means backlight. */
  borderBrightness: number;
  /** Standard deviation of luma over the whole photo. */
  contrast: number;
  /** Share of pixels with luma below 40, 0–1. */
  darkRatio: number;
  /** Mean red minus mean blue in the face region; negative = cool/bluish light. */
  warmth: number;
}

/** Which guided test step produced a record. */
export interface PlanContext {
  planId: string;
  stepId: string;
  sessionId: string;
  /** The truth the step was designed to produce. */
  expected: UserLabel;
}

/**
 * Where the photo came from. Gallery photos may already have been compressed,
 * resized or edited by another app, so results are kept distinguishable.
 */
export type CaptureSource = 'camera' | 'gallery';

export interface TestRecord {
  id: string;
  /** When the test ran — for uploads, not when the photo was originally taken. */
  capturedAt: string;
  /** Path relative to Directory.Data. */
  photoPath: string;
  /** Absent on records created before uploads existed; those came from the camera. */
  source?: CaptureSource;
  scenario: Scenario;
  prediction: AiPrediction;
  validation: UserValidation | null;
  /** Absent on records captured before guided plans existed. */
  plan?: PlanContext;
  stats?: PhotoStats | null;
  /** Whether the photo met the step's capture condition; null when the step has none. */
  conditionMet?: boolean | null;
}

export type Comparison = 'unreviewed' | 'match' | 'mismatch';
