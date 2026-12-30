import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHealthImport } from '../src/lib/health-import-rules.ts';

const today = '2026-12-19';

test('accepts Shortcut-style text numbers with decimal comma', () => {
  const r = parseHealthImport({ steps: '8 412', sleep_hours: '7,5', weight_kg: '84,85' }, today);
  assert.deepEqual(r, { ok: true, value: { date: today, steps: 8412, sleepMinutes: 450, weightKg: 84.9 } });
});

test('uses today when no date is sent and rejects future dates', () => {
  assert.equal(parseHealthImport({ steps: 100 }, today).value.date, today);
  assert.equal(parseHealthImport({ steps: 100, date: '2026-12-20' }, today).ok, false);
  assert.equal(parseHealthImport({ steps: 100, date: '2026-12-18T23:00:00+03:00' }, today).value.date, '2026-12-18');
});

test('rejects out-of-range values and empty payloads', () => {
  assert.equal(parseHealthImport({ steps: -5 }, today).ok, false);
  assert.equal(parseHealthImport({ sleep_minutes: 2000 }, today).ok, false);
  assert.equal(parseHealthImport({ weight_kg: 5 }, today).ok, false);
  assert.equal(parseHealthImport({}, today).ok, false);
  assert.equal(parseHealthImport({ steps: 0 }, today).ok, false);
});

test('a zero weight from a Shortcut with no weigh-in today is ignored, steps still go through', () => {
  const today = '2026-12-30';
  assert.deepEqual(parseHealthImport({ steps: 6120, weight_kg: 0 }, today), { ok: true, value: { date: today, steps: 6120 } });
  assert.equal(parseHealthImport({ weight_kg: 0 }, today).ok, false); // nothing to save at all
});
