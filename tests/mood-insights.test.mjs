import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMoodInsights, median } from '../src/lib/mood-insights.ts';

const day = (i, mood, extra = {}) => ({ date: `2026-12-${String(i).padStart(2, '0')}`, mood, ...extra });

test('good sleep days with a better mood produce a sleep insight', () => {
  const days = [
    day(1, 5, { sleepMinutes: 480 }), day(2, 4, { sleepMinutes: 450 }), day(3, 4, { sleepMinutes: 430 }),
    day(4, 2, { sleepMinutes: 300 }), day(5, 2, { sleepMinutes: 360 }), day(6, 3, { sleepMinutes: 340 }),
  ];
  const [first] = buildMoodInsights(days, false);
  assert.equal(first.key, 'sleep');
  assert.equal(first.withAvg, 4.3);
  assert.equal(first.withoutAvg, 2.3);
  assert.equal(first.diff, 2);
});

test('a factor with fewer than 3 days on a side is left out', () => {
  const days = [day(1, 5, { exerciseMinutes: 40 }), day(2, 4, { exerciseMinutes: 30 }), day(3, 2), day(4, 2), day(5, 3)];
  assert.equal(buildMoodInsights(days, false).find((i) => i.key === 'exercise'), undefined);
});

test('days without a sleep record are not counted as short nights', () => {
  const days = [day(1, 5, { sleepMinutes: 480 }), day(2, 5, { sleepMinutes: 480 }), day(3, 5, { sleepMinutes: 480 }), day(4, 1), day(5, 1), day(6, 1)];
  assert.equal(buildMoodInsights(days, false).find((i) => i.key === 'sleep'), undefined);
});

test('spending compares against the user own median', () => {
  assert.equal(median([100, 300, 200]), 200);
  const days = [
    day(1, 2, { expense: 900 }), day(2, 2, { expense: 800 }), day(3, 1, { expense: 1000 }),
    day(4, 4, { expense: 50 }), day(5, 5, { expense: 80 }), day(6, 4, { expense: 100 }),
  ];
  const spending = buildMoodInsights(days, false).find((i) => i.key === 'spending');
  assert.ok(spending.diff < 0);
});
