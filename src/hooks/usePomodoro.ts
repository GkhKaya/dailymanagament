'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  DEFAULT_POMODORO_SETTINGS, initialTimer, pauseTimer, resetTimer, sanitizePomodoroSettings, skipPhase,
  startTimer, switchPhase, tickTimer,
  type FinishedPomo, type PomodoroPhase, type PomodoroSettings, type TimerState,
} from '@/lib/pomodoro';
import { recordPomodorosAction, setPomodoroAlarmAction } from '@/actions/pomodoro';

/**
 * One timer for the whole app (the overview card and its sheet share it), kept in localStorage so
 * a reload, a closed tab or a locked phone picks up where it was. Finished pomos wait in a local
 * queue until the server has them.
 */

type Pending = FinishedPomo & { date: string; label: string | null };
type Snapshot = { timer: TimerState; settings: PomodoroSettings; label: string; now: number; pendingCount: number };

const TIMER_KEY = 'dailym:pomodoro:timer:v1';
const SETTINGS_KEY = 'dailym:pomodoro:settings:v1';
const LABEL_KEY = 'dailym:pomodoro:label:v1';
const PENDING_KEY = 'dailym:pomodoro:pending:v1';

type FinishEvent = { phase: PomodoroPhase; pomo: FinishedPomo | null };

const listeners = new Set<() => void>();
const finishListeners = new Set<(e: FinishEvent) => void>();
const recordedListeners = new Set<() => void>();

let snapshot: Snapshot | null = null;
let interval: ReturnType<typeof setInterval> | null = null;
let flushing = false;
let audio: AudioContext | null = null;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: the timer still works for this visit */ }
}

function localDay(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function load(): Snapshot {
  const now = Date.now();
  const settings = sanitizePomodoroSettings(read(SETTINGS_KEY, DEFAULT_POMODORO_SETTINGS));
  const stored = read<TimerState | null>(TIMER_KEY, null);
  const timer = stored && typeof stored.phaseId === 'string' && typeof stored.durationMs === 'number' ? stored : initialTimer(settings, now);
  return { timer, settings, label: read(LABEL_KEY, ''), now, pendingCount: read<Pending[]>(PENDING_KEY, []).length };
}

function get(): Snapshot {
  if (!snapshot) snapshot = load();
  return snapshot;
}

function emit(next: Partial<Snapshot>) {
  snapshot = { ...get(), ...next };
  if ('timer' in next) write(TIMER_KEY, snapshot.timer);
  listeners.forEach((l) => l());
  ensureTicking();
}

/** Tells the server when the running phase ends (for a push on a locked phone), or that nothing is running. */
function syncAlarm(timer: TimerState) {
  const endsAt = timer.status === 'running' ? timer.endsAt : null;
  setPomodoroAlarmAction(endsAt, endsAt ? timer.phase : null).catch(() => {});
}

export async function flushPendingPomodoros() {
  if (flushing) return;
  const pending = read<Pending[]>(PENDING_KEY, []);
  if (pending.length === 0) return;
  flushing = true;
  try {
    const res = await recordPomodorosAction(pending);
    if (res.success && res.saved) {
      const saved = new Set(res.saved);
      const left = read<Pending[]>(PENDING_KEY, []).filter((p) => !saved.has(p.client_id));
      write(PENDING_KEY, left);
      emit({ pendingCount: left.length });
      recordedListeners.forEach((l) => l());
    }
  } catch {
    /* offline: try again on the next finish, focus or visit */
  } finally {
    flushing = false;
  }
}

function chime(phase: PomodoroPhase) {
  try {
    if (!audio) return;
    const notes = phase === 'work' ? [880, 1175, 1568] : [660, 523];
    notes.forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      const t = audio!.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(audio!.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch { /* no sound is fine */ }
  try { navigator.vibrate?.(phase === 'work' ? [200, 100, 200, 100, 300] : [200, 100, 200]); } catch { /* ignore */ }
}

function settle() {
  const s = get();
  let timer = s.timer;
  let changed = false;
  // A phone that slept through a work phase and its auto-started break settles both, one at a time.
  for (let i = 0; i < 4; i++) {
    const r = tickTimer(timer, s.settings, Date.now());
    if (!r.phaseEnded) break;
    changed = true;
    timer = r.state;
    if (r.finished) {
      const pending = read<Pending[]>(PENDING_KEY, []);
      if (!pending.some((p) => p.client_id === r.finished!.client_id)) {
        pending.push({ ...r.finished, date: localDay(r.finished.ended_at), label: s.label.trim() || null });
        write(PENDING_KEY, pending);
      }
    }
    const visible = typeof document !== 'undefined' && document.visibilityState === 'visible';
    if (visible) chime(r.phaseEnded);
    finishListeners.forEach((l) => l({ phase: r.phaseEnded!, pomo: r.finished }));
  }
  if (changed) {
    emit({ timer, now: Date.now(), pendingCount: read<Pending[]>(PENDING_KEY, []).length });
    syncAlarm(timer);
    void flushPendingPomodoros();
  } else if (timer.status === 'running') {
    emit({ now: Date.now() });
  }
}

function ensureTicking() {
  const running = get().timer.status === 'running';
  if (running && !interval && listeners.size > 0) {
    interval = setInterval(settle, 1000);
  } else if ((!running || listeners.size === 0) && interval) {
    clearInterval(interval);
    interval = null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureTicking();
  return () => {
    listeners.delete(listener);
    ensureTicking();
  };
}

const serverSnapshot: Snapshot = {
  timer: initialTimer(DEFAULT_POMODORO_SETTINGS, 0),
  settings: DEFAULT_POMODORO_SETTINGS,
  label: '',
  now: 0,
  pendingCount: 0,
};

/** Must run inside a click: browsers only allow sound that a user gesture started. */
function unlockAudio() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!audio && Ctx) audio = new Ctx();
    if (audio?.state === 'suspended') void audio.resume();
  } catch { /* ignore */ }
}

function apply(next: TimerState) {
  emit({ timer: next, now: Date.now() });
  syncAlarm(next);
}

export const pomodoroControls = {
  start() {
    unlockAudio();
    apply(startTimer(get().timer, Date.now()));
  },
  pause() {
    apply(pauseTimer(get().timer, Date.now()));
  },
  reset() {
    apply(resetTimer(get().timer, get().settings, Date.now()));
  },
  skip() {
    unlockAudio();
    apply(skipPhase(get().timer, get().settings, Date.now()));
  },
  switchPhase(phase: PomodoroPhase) {
    apply(switchPhase(get().timer, get().settings, phase, Date.now()));
  },
  setLabel(label: string) {
    write(LABEL_KEY, label);
    emit({ label });
  },
  /** New lengths apply right away to a timer that has not started; a running one keeps its length. */
  applySettings(settings: PomodoroSettings) {
    write(SETTINGS_KEY, settings);
    const s = get();
    const timer = s.timer.status === 'idle' ? initialTimer(settings, Date.now(), s.timer.phase, s.timer.cycleDone) : s.timer;
    emit({ settings, timer });
  },
};

export function usePomodoro() {
  const snap = useSyncExternalStore(subscribe, get, () => serverSnapshot);

  useEffect(() => {
    settle();
    void flushPendingPomodoros();
    const onVisible = () => { if (document.visibilityState === 'visible') { settle(); void flushPendingPomodoros(); } };
    const onStorage = (e: StorageEvent) => {
      if (e.key === TIMER_KEY || e.key === SETTINGS_KEY || e.key === LABEL_KEY) { snapshot = load(); listeners.forEach((l) => l()); ensureTicking(); }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return snap;
}

export function onPomodoroFinish(listener: (e: FinishEvent) => void) {
  finishListeners.add(listener);
  return () => { finishListeners.delete(listener); };
}

export function onPomodoroRecorded(listener: () => void) {
  recordedListeners.add(listener);
  return () => { recordedListeners.delete(listener); };
}
