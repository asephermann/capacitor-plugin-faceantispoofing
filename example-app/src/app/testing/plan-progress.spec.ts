import type { AiVerdict, TestRecord, UserLabel } from './models';
import { nextIncomplete, planReport, progressTotals, stepProgress } from './plan-progress';
import { findPlan } from './test-plans';
import { failedPrediction } from './verdict';

const plan = findPlan('low-light')!;
let seq = 0;

function record(
  stepId: string,
  verdict: AiVerdict,
  opts: { conditionMet?: boolean | null; score?: number; brightness?: number; user?: UserLabel; planId?: string } = {},
): TestRecord {
  seq++;
  return {
    id: `T${seq}`,
    capturedAt: `2026-09-13T02:00:${String(seq).padStart(2, '0')}.000Z`,
    photoPath: `liveness-tests/photos/T${seq}.jpg`,
    scenario: { setup: 'live', lighting: 'gelap', note: '' },
    prediction: {
      ...failedPrediction('', { threshold: 0.5, laplacianThreshold: 0, rejectMultipleFaces: false }, 1),
      verdict,
      score: opts.score ?? null,
    },
    validation: opts.user ? { label: opts.user, note: '', validatedAt: '' } : null,
    plan: { planId: opts.planId ?? plan.id, stepId, sessionId: 'S1', expected: 'real' },
    stats: opts.brightness == null ? null : { faceBrightness: opts.brightness, overallBrightness: 0, borderBrightness: 0, contrast: 0, darkRatio: 0, warmth: 0 },
    conditionMet: opts.conditionMet ?? true,
  };
}

describe('stepProgress', () => {
  it('counts only photos that met the condition toward completion', () => {
    const records = [
      record('dim-warm', 'real'),
      record('dim-warm', 'real', { conditionMet: false }),
      record('dim-warm', 'spoof', { conditionMet: null }),
      record('dim-warm', 'real'),
      record('dark', 'spoof'),
      record('dark', 'spoof', { planId: 'baseline' }),
    ];
    const progress = stepProgress(plan, records);
    expect(progress.map((p) => [p.step.id, p.done, p.attempts, p.complete])).toEqual([
      ['dim-warm', 3, 4, true],
      ['dim-cool', 0, 0, false],
      ['dark', 1, 1, false],
    ]);
    expect(nextIncomplete(progress)?.step.id).toBe('dim-cool');
    expect(progressTotals(progress)).toEqual({ done: 4, total: 9 });
  });

  it('caps a step at its required count in the totals', () => {
    const records = Array.from({ length: 5 }, () => record('dim-warm', 'real'));
    expect(progressTotals(stepProgress(plan, records)).done).toBe(3);
  });
});

describe('planReport', () => {
  it('rates each step against its expected outcome and picks the worst step', () => {
    const records = [
      record('dim-warm', 'real', { score: 0.01, brightness: 90 }),
      record('dim-warm', 'real', { score: 0.03, brightness: 80 }),
      record('dim-cool', 'spoof', { score: 0.99, brightness: 85, user: 'real' }),
      record('dim-cool', 'real', { score: 0.2, brightness: 95 }),
      record('dark', 'spoof', { score: 0.98, conditionMet: false }),
    ];
    const report = planReport(plan, records);
    const [warm, cool, dark] = report.steps;
    expect([warm.valid, warm.asExpected, warm.rate]).toEqual([2, 2, 1]);
    expect(warm.meanScore).toBeCloseTo(0.02);
    expect(warm.meanFaceBrightness).toBe(85);
    expect([cool.valid, cool.asExpected, cool.rate, cool.userMismatch]).toEqual([2, 1, 0.5, 1]);
    expect([dark.valid, dark.rate]).toEqual([0, null]);
    expect(report.valid).toBe(4);
    expect(report.rate).toBe(0.75);
    expect(report.worst?.step.id).toBe('dim-cool');
  });

  it('has no worst step before anything was measured', () => {
    expect(planReport(plan, []).worst).toBeNull();
  });
});
