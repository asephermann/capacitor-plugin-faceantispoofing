import type { TestRecord } from './models';
import { findPlan, findStep } from './test-plans';
import { compare, expectedVerdict } from './verdict';

export const EXPORT_COLUMNS = [
  'test_id',
  'filename',
  'captured_at',
  'setup',
  'lighting',
  'scenario_note',
  'ai_verdict',
  'ai_reason',
  'ai_score',
  'ai_threshold',
  'ai_face_count',
  'ai_duration_ms',
  'ai_message',
  'laplacian_threshold',
  'reject_multiple_faces',
  'user_label',
  'user_note',
  'validated_at',
  'comparison',
  // Same meaning as `label` / `subtype` in docs/DATASET-LABELING-SPEC.md §6,
  // derived from the user's validation — never from the AI prediction.
  'dataset_label',
  'dataset_subtype',
  // Guided plan context and measured photo conditions.
  'session_id',
  'plan_id',
  'plan_title',
  'step_id',
  'step_title',
  'expected_label',
  'ai_as_expected',
  'condition_met',
  'face_brightness',
  'border_brightness',
  'contrast',
  'dark_ratio',
  'warmth',
  'source',
] as const;

type Column = (typeof EXPORT_COLUMNS)[number];

export function photoFilename(record: Pick<TestRecord, 'photoPath'>): string {
  return record.photoPath.split('/').pop() ?? record.photoPath;
}

export function datasetLabel(record: Pick<TestRecord, 'scenario' | 'validation'>): [string, string] {
  switch (record.validation?.label) {
    case 'real':
      return ['live', ''];
    case 'spoof':
      // The attack subtype comes from the recorded setup; if the photo was
      // taken as `live` but judged a spoof, the subtype is unknown.
      return ['attack', record.scenario.setup === 'live' ? '' : record.scenario.setup];
    case 'unusable':
      return ['unusable', ''];
    default:
      return ['', ''];
  }
}

export function toCsv(records: readonly TestRecord[]): string {
  const rows = records.map((r) => {
    const [label, subtype] = datasetLabel(r);
    const plan = findPlan(r.plan?.planId);
    const step = findStep(plan, r.plan?.stepId);
    const values: Record<Column, string | number | boolean | null | undefined> = {
      test_id: r.id,
      filename: photoFilename(r),
      captured_at: r.capturedAt,
      setup: r.scenario.setup,
      lighting: r.scenario.lighting,
      scenario_note: r.scenario.note,
      ai_verdict: r.prediction.verdict,
      ai_reason: r.prediction.reason,
      ai_score: r.prediction.score,
      ai_threshold: r.prediction.threshold,
      ai_face_count: r.prediction.faceCount,
      ai_duration_ms: r.prediction.durationMs,
      ai_message: r.prediction.message,
      laplacian_threshold: r.prediction.settings.laplacianThreshold,
      reject_multiple_faces: r.prediction.settings.rejectMultipleFaces,
      user_label: r.validation?.label ?? '',
      user_note: r.validation?.note ?? '',
      validated_at: r.validation?.validatedAt ?? '',
      comparison: compare(r),
      dataset_label: label,
      dataset_subtype: subtype,
      session_id: r.plan?.sessionId,
      plan_id: r.plan?.planId,
      plan_title: plan?.title,
      step_id: r.plan?.stepId,
      step_title: step?.title,
      expected_label: r.plan?.expected,
      ai_as_expected: r.plan ? r.prediction.verdict === expectedVerdict(r.plan.expected) : null,
      condition_met: r.conditionMet,
      face_brightness: r.stats?.faceBrightness,
      border_brightness: r.stats?.borderBrightness,
      contrast: r.stats?.contrast,
      dark_ratio: r.stats?.darkRatio,
      warmth: r.stats?.warmth,
      source: r.source ?? 'camera',
    };
    return EXPORT_COLUMNS.map((c) => quote(values[c])).join(',');
  });
  return [EXPORT_COLUMNS.join(','), ...rows].join('\r\n') + '\r\n';
}

function quote(value: string | number | boolean | null | undefined): string {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
