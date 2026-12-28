import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_POMODORO_SETTINGS, sanitizePomodoroSettings, initialTimer, startTimer, pauseTimer, resetTimer,
  skipPhase, tickTimer, remainingMs, formatClock, pomodoroStreak, switchPhase,
} from '../src/lib/pomodoro.ts';

const MIN = 60_000;
const s20 = sanitizePomodoroSettings({ ...DEFAULT_POMODORO_SETTINGS, work_minutes: 20, long_break_every: 2 });

test('settings are clamped and fall back to defaults', () => {
  const s = sanitizePomodoroSettings({ work_minutes: 0, short_break_minutes: '7', long_break_every: 99, daily_goal: 'x', enabled: 'yes' });
  assert.equal(s.work_minutes, 1);
  assert.equal(s.short_break_minutes, 7);
  assert.equal(s.long_break_every, 12);
  assert.equal(s.daily_goal, DEFAULT_POMODORO_SETTINGS.daily_goal);
  assert.equal(s.enabled, true);
});

test('a 20 minute work phase that runs out counts as one pomo of 20 minutes', () => {
  let t = startTimer(initialTimer(s20, 0), 0);
  assert.equal(tickTimer(t, s20, 19 * MIN).finished, null);
  const r = tickTimer(t, s20, 20 * MIN + 500);
  assert.equal(r.finished.minutes, 20);
  assert.equal(r.finished.started_at, 0);
  assert.equal(r.finished.ended_at, 20 * MIN);
  assert.equal(r.state.phase, 'short');
  assert.equal(r.state.status, 'running'); // breaks start on their own by default
  assert.equal(r.state.endsAt, 25 * MIN); // the break starts when work ended, not when the app noticed
});

test('pausing keeps the time left and the pomo still counts its full length', () => {
  let t = startTimer(initialTimer(s20, 0), 0);
  t = pauseTimer(t, 5 * MIN);
  assert.equal(remainingMs(t, 50 * MIN), 15 * MIN);
  t = startTimer(t, 60 * MIN);
  const r = tickTimer(t, s20, 75 * MIN);
  assert.equal(r.finished.minutes, 20);
  assert.equal(r.finished.started_at, 0);
});

test('a long break comes after the set number of pomos, then the cycle restarts', () => {
  let t = startTimer(initialTimer(s20, 0), 0);
  let r = tickTimer(t, s20, 20 * MIN);
  assert.equal(r.state.phase, 'short');
  r = tickTimer(r.state, s20, 25 * MIN); // break over
  assert.equal(r.state.phase, 'work');
  assert.equal(r.state.status, 'idle'); // work waits for the user by default
  t = startTimer(r.state, 30 * MIN);
  r = tickTimer(t, s20, 50 * MIN);
  assert.equal(r.state.phase, 'long');
  assert.equal(r.state.cycleDone, 0);
});

test('skipping work does not count a pomo; reset and phase chips keep the cycle', () => {
  const t = startTimer(initialTimer(s20, 0, 'work', 1), 0);
  const skipped = skipPhase(t, s20, 3 * MIN);
  assert.equal(skipped.phase, 'short');
  assert.equal(skipped.cycleDone, 1);
  assert.equal(resetTimer(t, s20, 4 * MIN).remainingMs, 20 * MIN);
  assert.equal(switchPhase(t, s20, 'long', 5 * MIN).cycleDone, 1);
});

test('each phase has its own id so a finished pomo is recorded once', () => {
  const t = startTimer(initialTimer(s20, 0), 0);
  const r = tickTimer(t, s20, 20 * MIN);
  assert.notEqual(r.state.phaseId, t.phaseId);
  assert.equal(r.finished.client_id, t.phaseId);
  assert.equal(tickTimer(r.state, s20, 20 * MIN).finished, null);
});

test('clock and streak', () => {
  assert.equal(formatClock(20 * MIN), '20:00');
  assert.equal(formatClock(61_001), '01:02');
  const counts = new Map([['2026-12-26', 2], ['2026-12-27', 1]]);
  assert.equal(pomodoroStreak(counts, '2026-12-28'), 2); // today has none yet
  counts.set('2026-12-28', 3);
  assert.equal(pomodoroStreak(counts, '2026-12-28'), 3);
  assert.equal(pomodoroStreak(new Map(), '2026-12-28'), 0);
});
