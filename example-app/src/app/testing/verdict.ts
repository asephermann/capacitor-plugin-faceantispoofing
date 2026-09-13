import type { DetectionResult } from 'capacitor-plugin-faceantispoofing';

import type { AiPrediction, AiVerdict, Comparison, DetectionSettings, TestRecord, UserLabel } from './models';

type RunSettings = Omit<DetectionSettings, 'cameraDirection'>;

export function toPrediction(result: DetectionResult, settings: RunSettings, durationMs: number): AiPrediction {
  let verdict: AiVerdict = 'undetermined';
  if (!result.error && result.reason === 'live' && result.liveness) verdict = 'real';
  else if (!result.error && result.reason === 'spoof') verdict = 'spoof';

  // Scores from runs that never reached the classifier are placeholders.
  const classified = verdict !== 'undetermined';
  return {
    verdict,
    reason: result.reason,
    liveness: result.liveness,
    score: classified && Number.isFinite(result.scoreValue) ? result.scoreValue : null,
    threshold: classified && Number.isFinite(result.thresholdValue) ? result.thresholdValue : null,
    faceCount: result.faceCount ?? 0,
    message: result.message ?? '',
    durationMs: Math.round(durationMs),
    settings: pickRunSettings(settings),
  };
}

export function failedPrediction(error: unknown, settings: RunSettings, durationMs: number): AiPrediction {
  return {
    verdict: 'undetermined',
    reason: 'plugin-error',
    liveness: false,
    score: null,
    threshold: null,
    faceCount: 0,
    message: error instanceof Error ? error.message : String(error),
    durationMs: Math.round(durationMs),
    settings: pickRunSettings(settings),
  };
}

function pickRunSettings({ threshold, laplacianThreshold, rejectMultipleFaces }: RunSettings): RunSettings {
  return { threshold, laplacianThreshold, rejectMultipleFaces };
}

/** The verdict a correct system would have produced for a given human label. */
export function expectedVerdict(label: UserLabel): AiVerdict {
  if (label === 'real') return 'real';
  if (label === 'spoof') return 'spoof';
  return 'undetermined';
}

/**
 * A photo the user calls `unusable` but the system called `spoof` is a
 * mismatch: that is exactly the "dark = fake" failure the labeling spec warns
 * about, and it must show up in the mismatch list.
 */
export function compare(record: Pick<TestRecord, 'prediction' | 'validation'>): Comparison {
  if (!record.validation) return 'unreviewed';
  return record.prediction.verdict === expectedVerdict(record.validation.label) ? 'match' : 'mismatch';
}

export function newTestId(date: Date, random: () => number = Math.random): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  const suffix = Math.floor(random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `T${stamp}-${suffix}`;
}
