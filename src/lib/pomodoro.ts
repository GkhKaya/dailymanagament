/**
 * Pomodoro timer rules, free of React and storage so they can be tested.
 * Time is passed in (`now`, ms) so a timer that ran out while the app was closed is settled on return.
 */

export type PomodoroPhase = 'work' | 'short' | 'long';

export type PomodoroSettings = {
  work_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  long_break_every: number; // a long break after this many work sessions
  daily_goal: number; // pomos per day
  auto_start_breaks: boolean;
  auto_start_work: boolean;
  enabled: boolean; // shows the card on the overview
};

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  work_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  long_break_every: 4,
  daily_goal: 8,
  auto_start_breaks: true,
  auto_start_work: false,
  enabled: true,
};

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function sanitizePomodoroSettings(input: Partial<Record<keyof PomodoroSettings, unknown>> | null | undefined): PomodoroSettings {
  const d = DEFAULT_POMODORO_SETTINGS;
  const s = input || {};
  return {
    work_minutes: clampInt(s.work_minutes, 1, 180, d.work_minutes),
    short_break_minutes: clampInt(s.short_break_minutes, 1, 60, d.short_break_minutes),
    long_break_minutes: clampInt(s.long_break_minutes, 1, 90, d.long_break_minutes),
    long_break_every: clampInt(s.long_break_every, 2, 12, d.long_break_every),
    daily_goal: clampInt(s.daily_goal, 1, 30, d.daily_goal),
    auto_start_breaks: typeof s.auto_start_breaks === 'boolean' ? s.auto_start_breaks : d.auto_start_breaks,
    auto_start_work: typeof s.auto_start_work === 'boolean' ? s.auto_start_work : d.auto_start_work,
    enabled: typeof s.enabled === 'boolean' ? s.enabled : d.enabled,
  };
}

export function phaseMinutes(phase: PomodoroPhase, s: PomodoroSettings): number {
  return phase === 'work' ? s.work_minutes : phase === 'short' ? s.short_break_minutes : s.long_break_minutes;
}

export type TimerState = {
  phase: PomodoroPhase;
  status: 'idle' | 'running' | 'paused';
  /** When a running phase ends (ms). */
  endsAt: number | null;
  /** Time left while idle or paused (ms). */
  remainingMs: number;
  /** Full length of this phase (ms); a paused pomo still counts as its set length. */
  durationMs: number;
  /** Work sessions finished since the last long break. */
  cycleDone: number;
  /** When the current work phase first started (ms), for the record. */
  startedAt: number | null;
  /** Changes every phase, so one finished phase is recorded once. */
  phaseId: string;
};

/** A work phase that ran to the end: this is what counts as one pomo. */
export type FinishedPomo = { client_id: string; started_at: number; ended_at: number; minutes: number };

const newId = (now: number) => `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function initialTimer(s: PomodoroSettings, now: number, phase: PomodoroPhase = 'work', cycleDone = 0): TimerState {
  const durationMs = phaseMinutes(phase, s) * 60_000;
  return { phase, status: 'idle', endsAt: null, remainingMs: durationMs, durationMs, cycleDone, startedAt: null, phaseId: newId(now) };
}

export function remainingMs(t: TimerState, now: number): number {
  if (t.status === 'running' && t.endsAt !== null) return Math.max(0, t.endsAt - now);
  return Math.max(0, t.remainingMs);
}

export function startTimer(t: TimerState, now: number): TimerState {
  if (t.status === 'running') return t;
  const left = t.remainingMs > 0 ? t.remainingMs : 0;
  return { ...t, status: 'running', endsAt: now + left, startedAt: t.startedAt ?? now };
}

export function pauseTimer(t: TimerState, now: number): TimerState {
  if (t.status !== 'running') return t;
  return { ...t, status: 'paused', endsAt: null, remainingMs: remainingMs(t, now) };
}

/** Back to the start of the current phase. */
export function resetTimer(t: TimerState, s: PomodoroSettings, now: number): TimerState {
  return initialTimer(s, now, t.phase, t.cycleDone);
}

/** Pick a phase by hand (the chips). The cycle count stays. */
export function switchPhase(t: TimerState, s: PomodoroSettings, phase: PomodoroPhase, now: number): TimerState {
  return initialTimer(s, now, phase, t.cycleDone);
}

function nextAfter(t: TimerState, s: PomodoroSettings, now: number, countWork: boolean): TimerState {
  if (t.phase === 'work') {
    const done = countWork ? t.cycleDone + 1 : t.cycleDone;
    const isLong = countWork && done >= s.long_break_every;
    const next = initialTimer(s, now, isLong ? 'long' : 'short', isLong ? 0 : done);
    return s.auto_start_breaks ? startTimer(next, now) : next;
  }
  const next = initialTimer(s, now, 'work', t.cycleDone);
  return s.auto_start_work ? startTimer(next, now) : next;
}

/** Skipping a work phase does not count it as a pomo. */
export function skipPhase(t: TimerState, s: PomodoroSettings, now: number): TimerState {
  return nextAfter(t, s, now, false);
}

/**
 * Settles a running timer that reached zero. Only one phase is settled per call: an auto-started
 * break that also ran out while the app was closed is settled on the next call.
 */
export function tickTimer(t: TimerState, s: PomodoroSettings, now: number): { state: TimerState; finished: FinishedPomo | null; phaseEnded: PomodoroPhase | null } {
  if (t.status !== 'running' || t.endsAt === null || now < t.endsAt) return { state: t, finished: null, phaseEnded: null };
  const endedAt = t.endsAt;
  const finished: FinishedPomo | null = t.phase === 'work'
    ? { client_id: t.phaseId, started_at: t.startedAt ?? endedAt - t.durationMs, ended_at: endedAt, minutes: Math.max(1, Math.round(t.durationMs / 60_000)) }
    : null;
  // The next phase starts when this one ended, not when the app noticed.
  const next = nextAfter(t, s, endedAt, true);
  return { state: next, finished, phaseEnded: t.phase };
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Days with at least one pomo in a row, ending today (or yesterday when today has none yet). */
export function pomodoroStreak(countsByDay: Map<string, number>, today: string): number {
  const shift = (day: string, delta: number) => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  };
  let day = (countsByDay.get(today) || 0) > 0 ? today : shift(today, -1);
  let streak = 0;
  while ((countsByDay.get(day) || 0) > 0) {
    streak += 1;
    day = shift(day, -1);
  }
  return streak;
}
