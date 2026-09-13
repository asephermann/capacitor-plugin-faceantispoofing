import type { PhotoStats } from './models';
import { BRIGHTNESS, TEST_PLANS, conditionText, evaluateCondition, findPlan, findStep, totalPhotos } from './test-plans';

const stats = (overrides: Partial<PhotoStats>): PhotoStats => ({
  faceBrightness: 120,
  overallBrightness: 120,
  borderBrightness: 120,
  contrast: 60,
  darkRatio: 0.1,
  warmth: 0,
  ...overrides,
});

describe('TEST_PLANS', () => {
  it('has unique plan ids and unique step ids within each plan', () => {
    const planIds = TEST_PLANS.map((p) => p.id);
    expect(new Set(planIds).size).toBe(planIds.length);
    for (const plan of TEST_PLANS) {
      const stepIds = plan.steps.map((s) => s.id);
      expect(new Set(stepIds).size, plan.id).toBe(stepIds.length);
      expect(plan.steps.length, plan.id).toBeGreaterThan(0);
      expect(plan.steps.every((s) => s.count > 0), plan.id).toBe(true);
    }
  });

  it('never asks for a live face under an attack setup or vice versa', () => {
    for (const step of TEST_PLANS.flatMap((p) => p.steps)) {
      if (step.expected === 'spoof') expect(step.setup, step.id).not.toBe('live');
      else expect(step.setup, step.id).toBe('live');
    }
  });

  it('includes a bright attack step, so a rejection cannot be blamed on darkness alone', () => {
    const brightAttacks = TEST_PLANS.flatMap((p) => p.steps).filter(
      (s) => s.expected === 'spoof' && s.condition?.kind === 'brightness' && (s.condition.min ?? 0) >= BRIGHTNESS.brightMin,
    );
    expect(brightAttacks.length).toBeGreaterThan(0);
  });

  it('looks plans and steps up by id', () => {
    const plan = findPlan('low-light');
    expect(plan?.title).toBe('Low Light Test');
    expect(findStep(plan, 'dark')?.expected).toBe('real');
    expect(findPlan('nope')).toBeUndefined();
    expect(totalPhotos(plan!)).toBe(9);
  });
});

describe('evaluateCondition', () => {
  it('returns null when there is no condition or nothing measured', () => {
    expect(evaluateCondition(undefined, stats({}))).toBeNull();
    expect(evaluateCondition({ kind: 'brightness', min: 110 }, null)).toBeNull();
  });

  it('checks brightness bands', () => {
    const dim = { kind: 'brightness', min: 60, max: 100 } as const;
    expect(evaluateCondition(dim, stats({ faceBrightness: 80 }))?.met).toBe(true);
    expect(evaluateCondition(dim, stats({ faceBrightness: 128 }))).toEqual({
      met: false,
      message: 'Wajah terlalu terang untuk step ini (brightness 128, maksimal 100).',
    });
    expect(evaluateCondition(dim, stats({ faceBrightness: 40 }))?.message).toContain('terlalu gelap');
  });

  it('checks backlight as background brighter than the face', () => {
    const condition = { kind: 'backlight', minDelta: 30 } as const;
    expect(evaluateCondition(condition, stats({ faceBrightness: 60, borderBrightness: 200 }))?.met).toBe(true);
    expect(evaluateCondition(condition, stats({ faceBrightness: 120, borderBrightness: 130 }))?.met).toBe(false);
  });

  it('describes conditions for the step card', () => {
    expect(conditionText({ kind: 'brightness', min: 110 })).toBe('Face brightness ≥ 110');
    expect(conditionText({ kind: 'brightness', min: 60, max: 100 })).toBe('Face brightness 60–100');
    expect(conditionText({ kind: 'brightness', max: 60 })).toBe('Face brightness ≤ 60');
    expect(conditionText(undefined)).toBeNull();
  });
});
