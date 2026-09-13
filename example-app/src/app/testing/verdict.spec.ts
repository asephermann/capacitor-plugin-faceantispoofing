import type { DetectionResult } from 'capacitor-plugin-faceantispoofing';

import type { AiPrediction, TestRecord, UserLabel } from './models';
import { compare, failedPrediction, newTestId, toPrediction } from './verdict';

const settings = { threshold: 0.5, laplacianThreshold: 0, rejectMultipleFaces: false };

function result(overrides: Partial<DetectionResult>): DetectionResult {
  return {
    error: false,
    liveness: false,
    score: '0',
    threshold: '0.5',
    message: '',
    scoreValue: 0,
    thresholdValue: 0.5,
    reason: 'live',
    faceCount: 1,
    ...overrides,
  };
}

function record(verdict: AiPrediction['verdict'], label: UserLabel | null): Pick<TestRecord, 'prediction' | 'validation'> {
  return {
    prediction: { ...failedPrediction('x', settings, 0), verdict },
    validation: label ? { label, note: '', validatedAt: '2026-09-13T09:14:00.000Z' } : null,
  };
}

describe('toPrediction', () => {
  it('maps a confirmed live face to real and keeps the raw score', () => {
    const p = toPrediction(result({ liveness: true, scoreValue: 0.12 }), settings, 84.6);
    expect(p.verdict).toBe('real');
    expect(p.score).toBe(0.12);
    expect(p.threshold).toBe(0.5);
    expect(p.durationMs).toBe(85);
  });

  it('maps a spoof classification to spoof', () => {
    expect(toPrediction(result({ reason: 'spoof', scoreValue: 0.91 }), settings, 1).verdict).toBe('spoof');
  });

  it('never reports real when liveness is false, even if reason says live', () => {
    expect(toPrediction(result({ reason: 'live', liveness: false }), settings, 1).verdict).toBe('undetermined');
  });

  it('drops placeholder scores for runs that never reached the classifier', () => {
    for (const reason of ['no-face', 'blurry', 'multiple-faces', 'out-of-frame', 'unavailable', 'inference-failed'] as const) {
      const p = toPrediction(result({ error: true, reason, scoreValue: 0 }), settings, 1);
      expect(p.verdict).toBe('undetermined');
      expect(p.score).toBeNull();
      expect(p.reason).toBe(reason);
    }
  });

  it('records the settings in force but not the camera direction', () => {
    const p = toPrediction(result({ liveness: true }), { ...settings, cameraDirection: 'rear' } as never, 1);
    expect(p.settings).toEqual(settings);
  });
});

describe('compare', () => {
  it('is unreviewed until the user validates', () => {
    expect(compare(record('spoof', null))).toBe('unreviewed');
  });

  it('matches when the user agrees', () => {
    expect(compare(record('real', 'real'))).toBe('match');
    expect(compare(record('spoof', 'spoof'))).toBe('match');
    expect(compare(record('undetermined', 'unusable'))).toBe('match');
  });

  it('flags a real face rejected as spoof', () => {
    expect(compare(record('spoof', 'real'))).toBe('mismatch');
  });

  it('flags a spoof accepted as real', () => {
    expect(compare(record('real', 'spoof'))).toBe('mismatch');
  });

  it('flags an unusable photo the system called spoof', () => {
    expect(compare(record('spoof', 'unusable'))).toBe('mismatch');
  });
});

describe('newTestId', () => {
  it('is sortable by capture time and carries a random suffix', () => {
    const id = newTestId(new Date(2026, 8, 13, 9, 4, 7), () => 0.5);
    expect(id).toMatch(/^T20260913-090407-[0-9a-z]{4}$/);
  });
});
