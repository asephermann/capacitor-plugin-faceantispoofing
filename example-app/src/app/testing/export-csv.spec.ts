import type { TestRecord } from './models';
import { EXPORT_COLUMNS, datasetLabel, toCsv } from './export-csv';
import { failedPrediction } from './verdict';

function record(overrides: Partial<TestRecord> = {}): TestRecord {
  return {
    id: 'T20260913-091400-ab12',
    capturedAt: '2026-09-13T02:14:00.000Z',
    photoPath: 'liveness-tests/photos/T20260913-091400-ab12.jpg',
    scenario: { setup: 'closeup-screen', lighting: 'gelap', note: 'layar, "ditempel"' },
    prediction: {
      ...failedPrediction('', { threshold: 0.5, laplacianThreshold: 0, rejectMultipleFaces: false }, 120),
      verdict: 'real',
      reason: 'live',
      liveness: true,
      score: 0.31,
      threshold: 0.5,
      faceCount: 1,
    },
    validation: { label: 'spoof', note: 'lolos', validatedAt: '2026-09-13T02:20:00.000Z' },
    ...overrides,
  };
}

describe('datasetLabel', () => {
  it('derives the dataset label from the user, not the AI', () => {
    expect(datasetLabel(record())).toEqual(['attack', 'closeup-screen']);
    expect(datasetLabel(record({ validation: { label: 'real', note: '', validatedAt: '' } }))).toEqual(['live', '']);
    expect(datasetLabel(record({ validation: null }))).toEqual(['', '']);
  });

  it('leaves the attack subtype empty when a live setup was judged a spoof', () => {
    const r = record({ scenario: { setup: 'live', lighting: 'terang', note: '' } });
    expect(datasetLabel(r)).toEqual(['attack', '']);
  });
});

describe('toCsv', () => {
  it('writes a header and one quoted row per record', () => {
    const lines = toCsv([record()]).trimEnd().split('\r\n');
    expect(lines[0]).toBe(EXPORT_COLUMNS.join(','));
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('T20260913-091400-ab12.jpg');
    expect(lines[1]).toContain('"layar, ""ditempel"""');
    expect(lines[1]).toContain(',real,live,0.31,0.5,');
    expect(lines[1]).toContain(',spoof,lolos,');
    expect(lines[1]).toContain(',mismatch,attack,closeup-screen');
  });

  it('records the photo source, treating old records as camera captures', () => {
    const lines = toCsv([record(), record({ id: 'T2', source: 'gallery' })]).trimEnd().split('\r\n');
    expect(lines[0].endsWith(',source')).toBe(true);
    expect(lines[1].endsWith(',camera')).toBe(true);
    expect(lines[2].endsWith(',gallery')).toBe(true);
  });

  it('keeps AI prediction and user validation in separate columns', () => {
    const header = toCsv([]).trim().split(',');
    expect(header.indexOf('ai_verdict')).toBeGreaterThan(-1);
    expect(header.indexOf('user_label')).toBeGreaterThan(header.indexOf('ai_verdict'));
  });
});
