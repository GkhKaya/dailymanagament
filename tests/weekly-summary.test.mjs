import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, trDay, isWeeklySummaryTime, weekToShow, percentChange, summaryLines, pushText } from '../src/lib/weekly-summary.ts';

test('weeks run Monday to Sunday in Türkiye time', () => {
  // Sunday 2026-12-20 23:30 in Türkiye = 20:30 UTC
  const w = weekOf(new Date('2026-12-20T20:30:00Z'));
  assert.equal(w.start, '2026-12-14');
  assert.equal(w.end, '2026-12-20');
  assert.equal(w.startAt.toISOString(), '2026-12-13T21:00:00.000Z');
  // Monday 00:30 Türkiye is already the next week
  assert.equal(weekOf(new Date('2026-12-20T21:30:00Z')).start, '2026-12-21');
  assert.equal(trDay(new Date('2026-12-20T21:30:00Z')), '2026-12-21');
});

test('push goes out on Sunday from 20:00 Türkiye time', () => {
  assert.equal(isWeeklySummaryTime(new Date('2026-12-20T16:59:00Z')), false);
  assert.equal(isWeeklySummaryTime(new Date('2026-12-20T17:00:00Z')), true);
  assert.equal(isWeeklySummaryTime(new Date('2026-12-19T18:00:00Z')), false);
});

test('in-app card shows this week on Sunday evening and last week on Monday/Tuesday', () => {
  assert.equal(weekOf(weekToShow(new Date('2026-12-20T16:00:00Z'))).start, '2026-12-14');
  assert.equal(weekOf(weekToShow(new Date('2026-12-21T09:00:00Z'))).start, '2026-12-14');
  assert.equal(weekToShow(new Date('2026-12-23T09:00:00Z')), null);
});

test('summary skips empty areas and compares spending with last week', () => {
  assert.equal(percentChange(80, 100), -20);
  assert.equal(percentChange(80, 0), null);
  const d = { weekStart: '2026-12-14', weekEnd: '2026-12-20', spent: 2340, spentPrevWeek: 2860, topCategory: { name: 'Market', amount: 900 }, income: 0, foodDaysLogged: 0, avgCalories: null, calorieGoal: null, exerciseDays: 4, exerciseMinutes: 180, avgSleepMinutes: null, moodAvg: 3.8, moodDays: 5, routineRate: null };
  const lines = summaryLines(d, false);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /%18 az/);
  assert.equal(pushText(d).body, '2.340 TL harcama (%18 ↓) · 4 gün spor · ruh hali 3.8/5');
});
