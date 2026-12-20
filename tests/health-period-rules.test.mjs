import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeHealth, monthlyBreakdown, topFoods, laterDay, defaultHealthPageName, defaultNextHealthPageName } from '../src/lib/health-period-rules.ts';

const day = (d, extra = {}) => ({ day: d, consumed: 0, burned: 0, protein: 0, sleepMinutes: 0, exerciseMinutes: 0, steps: 0, foods: [], ...extra });

test('averages skip days without that kind of record', () => {
  const s = summarizeHealth([
    day('2026-11-01', { consumed: 2000, burned: 2400, protein: 100, sleepMinutes: 420 }),
    day('2026-11-02', { consumed: 1800, burned: 2200, protein: 80 }),
    day('2026-11-03', { exerciseMinutes: 40, steps: 6000 }),
  ], [{ day: '2026-11-03', weight: 84.2 }, { day: '2026-11-01', weight: 85 }]);
  assert.equal(s.loggedDays, 2);
  assert.equal(s.avgConsumed, 1900);
  assert.equal(s.avgSleepMinutes, 420);
  assert.equal(s.sleepDays, 1);
  assert.equal(s.exerciseDays, 1);
  assert.equal(s.totalSteps, 6000);
  assert.deepEqual([s.startWeight, s.endWeight, s.minWeight, s.maxWeight, s.weighIns], [85, 84.2, 84.2, 85, 2]);
});

test('empty page has zero averages and no weights', () => {
  const s = summarizeHealth([], []);
  assert.equal(s.avgConsumed, 0);
  assert.equal(s.startWeight, null);
});

test('monthly breakdown is newest first and includes weight-only months', () => {
  const m = monthlyBreakdown(
    [day('2026-10-05', { consumed: 2000 }), day('2026-11-02', { consumed: 1500, steps: 3000 })],
    [{ day: '2026-12-01', weight: 83 }, { day: '2026-11-20', weight: 84 }, { day: '2026-11-03', weight: 85 }],
  );
  assert.deepEqual(m.map((x) => [x.month, x.loggedDays, x.avgConsumed, x.endWeight]), [
    ['2026-12', 0, 0, 83],
    ['2026-11', 1, 1500, 84],
    ['2026-10', 1, 2000, null],
  ]);
});

test('top foods count each food once per day, ignoring case', () => {
  const t = topFoods([
    day('2026-11-01', { foods: ['Yumurta', 'yumurta', 'Ekmek'] }),
    day('2026-11-02', { foods: ['YUMURTA', 'Çay'] }),
    day('2026-11-03', { foods: ['Ekmek', ' '] }),
  ], 2);
  assert.deepEqual(t, [{ name: 'Ekmek', days: 2 }, { name: 'Yumurta', days: 2 }]); // ties: alphabetical
});

test('later day and default names', () => {
  assert.equal(laterDay(null, '2026-12-01'), '2026-12-01');
  assert.equal(laterDay('2027-01-01', '2026-12-01'), '2027-01-01');
  assert.equal(defaultHealthPageName('2026-12-28', false), '2026');
  assert.equal(defaultNextHealthPageName('2026-12-28', false), '2027');
  assert.equal(defaultHealthPageName('2027-01-03', false), '2026');
  assert.equal(defaultNextHealthPageName('2027-01-03', false), '2027');
});
