import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCsv, parseCsvObjects, stringifyCsv } from '../lib/csv.mjs';

test('round-trips commas, quotes and newlines', () => {
  const records = [{ a: 'plain', b: 'kertas, agak "melengkung"\nbaris dua' }];
  const text = stringifyCsv(['a', 'b'], records);
  const { columns, records: parsed } = parseCsvObjects(text);
  assert.deepEqual(columns, ['a', 'b']);
  assert.deepEqual({ ...parsed[0] }, records[0]);
});

test('strips a UTF-8 BOM and tolerates CRLF, LF and a missing final newline', () => {
  const bom = String.fromCharCode(0xfeff);
  assert.deepEqual(parseCsv(`${bom}a,b\r\n1,2\n3,4`), [
    ['a', 'b'],
    ['1', '2'],
    ['3', '4'],
  ]);
});

test('reports 1-based file line numbers and fills short rows', () => {
  const { records } = parseCsvObjects('a,b\n1\n\n3,4\n');
  assert.equal(records[0].__line, 2);
  assert.equal(records[0].b, '');
  assert.equal(records.length, 2);
});
