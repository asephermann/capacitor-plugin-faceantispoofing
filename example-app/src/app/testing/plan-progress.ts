import type { TestRecord } from './models';
import type { TestPlan, TestStep } from './test-plans';
import { compare, expectedVerdict } from './verdict';

export interface StepProgress {
  step: TestStep;
  /** Photos that met the step condition (or had none). */
  done: number;
  /** All photos taken for the step, including ones that missed the condition. */
  attempts: number;
  complete: boolean;
}

export function stepProgress(plan: TestPlan, records: readonly TestRecord[]): StepProgress[] {
  return plan.steps.map((step) => {
    const attempts = records.filter((r) => r.plan?.planId === plan.id && r.plan.stepId === step.id);
    const done = attempts.filter((r) => r.conditionMet !== false).length;
    return { step, done, attempts: attempts.length, complete: done >= step.count };
  });
}

export function nextIncomplete(progress: readonly StepProgress[]): StepProgress | undefined {
  return progress.find((p) => !p.complete);
}

export function progressTotals(progress: readonly StepProgress[]): { done: number; total: number } {
  return progress.reduce(
    (acc, p) => ({ done: acc.done + Math.min(p.done, p.step.count), total: acc.total + p.step.count }),
    { done: 0, total: 0 },
  );
}

export interface StepReport {
  step: TestStep;
  /** Photos that met the condition. Only these count toward the rates. */
  valid: number;
  /** AI verdict equals what the step was designed to produce. */
  asExpected: number;
  rate: number | null;
  meanScore: number | null;
  meanFaceBrightness: number | null;
  /** Records where the user's validation disagrees with the AI. */
  userMismatch: number;
}

export interface PlanReport {
  steps: StepReport[];
  valid: number;
  asExpected: number;
  rate: number | null;
  /**
   * Lowest-scoring step. Following ISO/IEC 30107-3, the worst category is what
   * matters — an average can hide one step that fails every time.
   */
  worst: StepReport | null;
}

export function planReport(plan: TestPlan, records: readonly TestRecord[]): PlanReport {
  const steps = plan.steps.map((step): StepReport => {
    const valid = records.filter(
      (r) => r.plan?.planId === plan.id && r.plan.stepId === step.id && r.conditionMet !== false,
    );
    const expected = expectedVerdict(step.expected);
    const scores = valid.map((r) => r.prediction.score).filter((s): s is number => s != null);
    const brightness = valid.map((r) => r.stats?.faceBrightness).filter((b): b is number => b != null);
    const asExpected = valid.filter((r) => r.prediction.verdict === expected).length;
    return {
      step,
      valid: valid.length,
      asExpected,
      rate: valid.length ? asExpected / valid.length : null,
      meanScore: mean(scores),
      meanFaceBrightness: mean(brightness),
      userMismatch: valid.filter((r) => compare(r) === 'mismatch').length,
    };
  });

  const valid = steps.reduce((n, s) => n + s.valid, 0);
  const asExpected = steps.reduce((n, s) => n + s.asExpected, 0);
  const measured = steps.filter((s) => s.rate != null);
  const worst = measured.length ? measured.reduce((a, b) => (b.rate! < a.rate! ? b : a)) : null;
  return { steps, valid, asExpected, rate: valid ? asExpected / valid : null, worst };
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
