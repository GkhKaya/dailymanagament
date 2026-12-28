'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Timer, Play, Pause, SkipForward, RotateCcw, Flame, Bell, Settings2, Minus, Plus, Maximize2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { usePomodoro, pomodoroControls, onPomodoroFinish, onPomodoroRecorded } from '@/hooks/usePomodoro';
import { getPomodoroOverviewAction, savePomodoroSettingsAction, type PomodoroOverview } from '@/actions/pomodoro';
import { formatClock, remainingMs, type PomodoroPhase, type PomodoroSettings } from '@/lib/pomodoro';
import { enablePushNotifications } from '@/lib/push-client';

const WORK = 'var(--primary, #8ec13b)';
const BREAK = '#38bdf8';

function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function phaseLabel(phase: PomodoroPhase, isEn: boolean) {
  if (phase === 'work') return isEn ? 'Focus' : 'Odak';
  return phase === 'short' ? (isEn ? 'Short break' : 'Kısa mola') : (isEn ? 'Long break' : 'Uzun mola');
}

/** Loads today's pomos and the settings, and keeps them fresh as pomos get saved. */
function usePomodoroOverview() {
  const [data, setData] = useState<PomodoroOverview | null>(null);
  const appliedServerSettings = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const load = () => getPomodoroOverviewAction(localDay()).then((res) => {
      if (cancelled || !res.success || !res.data) return;
      setData(res.data);
      // The server copy wins once per visit, so settings follow the user across devices.
      if (!appliedServerSettings.current) {
        appliedServerSettings.current = true;
        pomodoroControls.applySettings(res.data.settings);
      }
    });
    void load();
    const off = onPomodoroRecorded(() => { void load(); });
    return () => { cancelled = true; off(); };
  }, []);

  return { data, setData };
}

function Controls({ size = 'sm', isEn }: { size?: 'sm' | 'lg'; isEn: boolean }) {
  const { timer } = usePomodoro();
  const running = timer.status === 'running';
  const big = size === 'lg';
  const color = timer.phase === 'work' ? WORK : BREAK;
  return (
    <div className={`flex items-center ${big ? 'gap-4 justify-center' : 'gap-2'}`}>
      {big && (
        <button type="button" onClick={pomodoroControls.reset} aria-label={isEn ? 'Reset' : 'Sıfırla'}
          className="w-11 h-11 rounded-full border border-white/10 text-white/70 hover:text-white hover:bg-white/5 flex items-center justify-center transition-colors">
          <RotateCcw size={18} />
        </button>
      )}
      <button
        type="button"
        onClick={running ? pomodoroControls.pause : pomodoroControls.start}
        aria-label={running ? (isEn ? 'Pause' : 'Duraklat') : (isEn ? 'Start' : 'Başlat')}
        className={`${big ? 'h-14 px-8 text-sm' : 'h-9 px-4 text-xs'} rounded-full font-bold text-black flex items-center gap-2 transition-transform active:scale-95`}
        style={{ backgroundColor: color }}
      >
        {running ? <Pause size={big ? 20 : 15} /> : <Play size={big ? 20 : 15} />}
        {running ? (isEn ? 'Pause' : 'Duraklat') : timer.status === 'paused' ? (isEn ? 'Resume' : 'Devam') : (isEn ? 'Start' : 'Başlat')}
      </button>
      <button type="button" onClick={pomodoroControls.skip} aria-label={isEn ? 'Skip to next' : 'Sonrakine geç'}
        className={`${big ? 'w-11 h-11' : 'w-9 h-9'} rounded-full border border-white/10 text-white/70 hover:text-white hover:bg-white/5 flex items-center justify-center transition-colors`}>
        <SkipForward size={big ? 18 : 15} />
      </button>
    </div>
  );
}

function Stepper({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-xs text-white/80">{label}</span>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label} −`}
          className="w-8 h-8 rounded-lg border border-white/10 text-white/70 flex items-center justify-center disabled:opacity-30 hover:bg-white/5">
          <Minus size={14} />
        </button>
        <span className="w-14 text-center text-sm font-bold text-white tabular-nums">{value}{unit ? ` ${unit}` : ''}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label} +`}
          className="w-8 h-8 rounded-lg border border-white/10 text-white/70 flex items-center justify-center disabled:opacity-30 hover:bg-white/5">
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="w-full flex items-center justify-between gap-3 py-2 text-left">
      <span className="text-xs text-white/80">{label}</span>
      <span className={`w-10 h-6 rounded-full p-0.5 transition-colors ${checked ? 'bg-[var(--primary,#8ec13b)]' : 'bg-white/15'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}

function WeekBars({ week, goal, isEn }: { week: { date: string; count: number }[]; goal: number; isEn: boolean }) {
  const max = Math.max(goal, ...week.map((d) => d.count), 1);
  const dayName = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(isEn ? 'en-US' : 'tr-TR', { weekday: 'short' });
  return (
    <div className="flex items-end gap-2 h-24" aria-label={isEn ? 'Pomos in the last 7 days' : 'Son 7 günün pomoları'}>
      {week.map((d, i) => (
        <div key={d.date} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
          <span className="text-[10px] font-bold text-white/70 tabular-nums">{d.count || ''}</span>
          <div className="w-full rounded-md" style={{ height: `${Math.max(4, (d.count / max) * 64)}px`, backgroundColor: d.count >= goal ? WORK : d.count > 0 ? 'rgba(142,193,59,0.45)' : 'rgba(255,255,255,0.06)' }} />
          <span className={`text-[10px] ${i === week.length - 1 ? 'text-white font-semibold' : 'text-white/45'}`}>{dayName(d.date)}</span>
        </div>
      ))}
    </div>
  );
}

function PomodoroSheet({ isOpen, onClose, isEn, overview, onSettingsSaved }: {
  isOpen: boolean; onClose: () => void; isEn: boolean; overview: PomodoroOverview | null; onSettingsSaved: (s: PomodoroSettings) => void;
}) {
  const { timer, settings, label, now } = usePomodoro();
  const [showSettings, setShowSettings] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The sheet only renders in the browser, so reading the permission here is safe.
  const canNotify = justEnabled || typeof Notification === 'undefined' || Notification.permission === 'granted';

  const left = remainingMs(timer, now);
  const progress = timer.durationMs > 0 ? 1 - left / timer.durationMs : 0;
  const color = timer.phase === 'work' ? WORK : BREAK;
  const R = 108;
  const C = 2 * Math.PI * R;

  const update = (patch: Partial<PomodoroSettings>) => {
    const next = { ...settings, ...patch };
    pomodoroControls.applySettings(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const res = await savePomodoroSettingsAction(next);
      if (res.success && res.settings) onSettingsSaved(res.settings);
      else toast.error(isEn ? 'Settings could not be saved.' : 'Ayarlar kaydedilemedi.');
    }, 600);
  };

  const askNotifications = async () => {
    const error = await enablePushNotifications(isEn);
    if (error) toast.error(error);
    else { setJustEnabled(true); toast.success(isEn ? 'You will be notified when a timer ends.' : 'Süre bitince bildirim gelecek.'); }
  };

  const today = overview?.today;
  const untilLong = settings.long_break_every - timer.cycleDone;

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Pomodoro">
      <div className="p-4 sm:p-6 flex flex-col gap-5">
        {/* Phase chips */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-black/30 rounded-2xl border border-white/5">
          {(['work', 'short', 'long'] as PomodoroPhase[]).map((p) => (
            <button key={p} type="button" onClick={() => pomodoroControls.switchPhase(p)} aria-pressed={timer.phase === p}
              className={`py-2 rounded-xl text-xs font-bold transition-colors ${timer.phase === p ? 'text-black' : 'text-[var(--on-surface-variant)] hover:text-white'}`}
              style={timer.phase === p ? { backgroundColor: p === 'work' ? WORK : BREAK } : undefined}>
              {phaseLabel(p, isEn)}
            </button>
          ))}
        </div>

        {/* Ring */}
        <div className="relative mx-auto w-[240px] h-[240px]">
          <svg viewBox="0 0 240 240" className="w-full h-full -rotate-90" aria-hidden="true">
            <circle cx="120" cy="120" r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="10" />
            <circle cx="120" cy="120" r={R} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, Math.max(0, progress)))} style={{ transition: 'stroke-dashoffset 1s linear' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color }}>{phaseLabel(timer.phase, isEn)}</span>
            <span className="text-5xl font-extrabold text-white tabular-nums" aria-live="off">{formatClock(left)}</span>
            <span className="text-[11px] text-white/50">
              {timer.phase === 'work'
                ? (isEn ? `${untilLong} until long break` : `Uzun molaya ${untilLong} pomo`)
                : timer.status === 'idle' ? (isEn ? 'Ready' : 'Hazır') : (isEn ? 'Breathe' : 'Dinlen')}
            </span>
          </div>
        </div>

        <Controls size="lg" isEn={isEn} />

        {/* Cycle dots */}
        <div className="flex justify-center gap-1.5" aria-label={isEn ? 'Pomos in this round' : 'Bu turdaki pomolar'}>
          {Array.from({ length: settings.long_break_every }, (_, i) => (
            <span key={i} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: i < timer.cycleDone ? WORK : 'rgba(255,255,255,0.12)' }} />
          ))}
        </div>

        <input
          type="text"
          value={label}
          maxLength={80}
          onChange={(e) => pomodoroControls.setLabel(e.target.value)}
          placeholder={isEn ? 'What are you working on? (optional)' : 'Ne üzerinde çalışıyorsun? (opsiyonel)'}
          className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-[var(--primary,#8ec13b)]"
        />

        {!canNotify && (
          <button type="button" onClick={askNotifications}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-white/10 text-xs font-semibold text-white/85 hover:bg-white/5">
            <Bell size={14} /> {isEn ? 'Notify me when a timer ends' : 'Süre bitince bildirim gönder'}
          </button>
        )}

        {/* Today + week */}
        <div className="flex flex-col gap-3 p-4 rounded-2xl bg-black/30 border border-white/5">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--on-surface-variant)]">{isEn ? 'Today' : 'Bugün'}</span>
            <span className="text-sm text-white">
              <strong className="text-lg tabular-nums">{today?.count ?? 0}</strong>
              <span className="text-white/50">/{settings.daily_goal} pomo · {today?.minutes ?? 0} {isEn ? 'min' : 'dk'}</span>
            </span>
          </div>
          {today && today.labels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {today.labels.map((l) => (
                <span key={l.label} className="text-[11px] px-2 py-1 rounded-full bg-white/5 border border-white/10 text-white/80">
                  {l.label} <strong className="text-white">×{l.count}</strong>
                </span>
              ))}
            </div>
          )}
          {overview && <WeekBars week={overview.week} goal={settings.daily_goal} isEn={isEn} />}
          {overview && overview.streak > 1 && (
            <span className="text-xs text-white/70 flex items-center gap-1.5"><Flame size={13} className="text-orange-400" />
              {isEn ? `${overview.streak} days in a row` : `${overview.streak} gündür üst üste`}
            </span>
          )}
        </div>

        {/* Settings */}
        <div className="rounded-2xl border border-white/5">
          <button type="button" onClick={() => setShowSettings((v) => !v)} aria-expanded={showSettings}
            className="w-full flex items-center justify-between px-4 py-3 text-xs font-bold uppercase tracking-wider text-[var(--on-surface-variant)]">
            <span className="flex items-center gap-2"><Settings2 size={14} /> {isEn ? 'Timer settings' : 'Süre ayarları'}</span>
            <span className="text-white/40 normal-case font-medium">{settings.work_minutes}/{settings.short_break_minutes}/{settings.long_break_minutes} {isEn ? 'min' : 'dk'}</span>
          </button>
          {showSettings && (
            <div className="px-4 pb-3 divide-y divide-white/5">
              <Stepper label={isEn ? 'Focus' : 'Odak süresi'} value={settings.work_minutes} min={1} max={180} unit={isEn ? 'min' : 'dk'} onChange={(v) => update({ work_minutes: v })} />
              <Stepper label={isEn ? 'Short break' : 'Kısa mola'} value={settings.short_break_minutes} min={1} max={60} unit={isEn ? 'min' : 'dk'} onChange={(v) => update({ short_break_minutes: v })} />
              <Stepper label={isEn ? 'Long break' : 'Uzun mola'} value={settings.long_break_minutes} min={1} max={90} unit={isEn ? 'min' : 'dk'} onChange={(v) => update({ long_break_minutes: v })} />
              <Stepper label={isEn ? 'Long break every' : 'Uzun mola her'} value={settings.long_break_every} min={2} max={12} unit="pomo" onChange={(v) => update({ long_break_every: v })} />
              <Stepper label={isEn ? 'Daily goal' : 'Günlük hedef'} value={settings.daily_goal} min={1} max={30} unit="pomo" onChange={(v) => update({ daily_goal: v })} />
              <Toggle label={isEn ? 'Start breaks automatically' : 'Molalar kendiliğinden başlasın'} checked={settings.auto_start_breaks} onChange={(v) => update({ auto_start_breaks: v })} />
              <Toggle label={isEn ? 'Start focus after a break automatically' : 'Moladan sonra odak kendiliğinden başlasın'} checked={settings.auto_start_work} onChange={(v) => update({ auto_start_work: v })} />
              <button type="button" onClick={() => { update({ enabled: false }); onClose(); toast(isEn ? 'Hidden. Turn it back on in Profile.' : 'Gizlendi. Profil sayfasından yeniden açabilirsin.'); }}
                className="w-full py-3 text-left text-xs text-white/55 hover:text-white">
                {isEn ? 'Hide this card from the overview' : 'Bu kartı ana sayfadan gizle'}
              </button>
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}

/** Overview card: today's pomos and the running timer; opens the full timer. */
export function PomodoroCard({ isEn = false }: { isEn?: boolean }) {
  const { timer, settings, now } = usePomodoro();
  const { data, setData } = usePomodoroOverview();
  const [open, setOpen] = useState(false);

  useEffect(() => onPomodoroFinish(({ phase, pomo }) => {
    if (document.visibilityState !== 'visible') return;
    if (phase === 'work' && pomo) {
      toast.success(isEn ? 'Pomo done! Time for a break.' : 'Bir pomo bitti! Mola zamanı.');
      // Count it right away; the saved number replaces it once the server answers.
      setData((d) => d ? { ...d, today: { ...d.today, count: d.today.count + 1, minutes: d.today.minutes + pomo.minutes } } : d);
    } else {
      toast(isEn ? 'Break is over.' : 'Mola bitti, odak zamanı.');
    }
  }), [isEn, setData]);

  // Tab title shows the time left while a timer runs.
  useEffect(() => {
    if (timer.status !== 'running') return;
    const base = document.title.replace(/^\d\d:\d\d · [^|]+\| /, '');
    document.title = `${formatClock(remainingMs(timer, now))} · ${phaseLabel(timer.phase, isEn)} | ${base}`;
    return () => { document.title = base; };
  }, [timer, now, isEn]);

  if (data && !data.settings.enabled) return null;

  const left = remainingMs(timer, now);
  const progress = timer.durationMs > 0 ? 1 - left / timer.durationMs : 0;
  const color = timer.phase === 'work' ? WORK : BREAK;
  const count = data?.today.count ?? 0;
  const goal = settings.daily_goal;

  return (
    <div data-tour="pomodoro" className="glass-card p-3.5 sm:p-4 rounded-2xl flex flex-col gap-3 border border-[rgba(255,255,255,0.06)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-[#8ec13b] shrink-0">
            <Timer size={15} />
          </div>
          <span className="text-xs font-bold tracking-wider text-white uppercase">Pomodoro</span>
        </div>
        <span className="text-xs text-white/60 tabular-nums">
          <strong className="text-white">{count}</strong>/{goal} pomo
        </span>
      </div>

      <button type="button" onClick={() => setOpen(true)} className="flex items-center justify-between gap-3 text-left group" aria-label={isEn ? 'Open the timer' : 'Zamanlayıcıyı aç'}>
        <div className="flex flex-col">
          <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color }}>{phaseLabel(timer.phase, isEn)}</span>
          <span className="text-3xl font-extrabold text-white tabular-nums leading-tight">{formatClock(left)}</span>
        </div>
        <Maximize2 size={15} className="text-white/35 group-hover:text-white/80 transition-colors" />
      </button>

      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        <div className="h-full rounded-full transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%`, backgroundColor: color }} />
      </div>

      <div className="flex items-center justify-between gap-2">
        <Controls isEn={isEn} />
        <div className="flex gap-1" aria-label={isEn ? `${count} of ${goal} pomos today` : `Bugün ${goal} pomodan ${count}`}>
          {Array.from({ length: Math.min(goal, 12) }, (_, i) => (
            <span key={i} className="w-2 h-2 rounded-full" style={{ backgroundColor: i < count ? WORK : 'rgba(255,255,255,0.12)' }} />
          ))}
        </div>
      </div>

      <PomodoroSheet isOpen={open} onClose={() => setOpen(false)} isEn={isEn} overview={data} onSettingsSaved={(s) => setData((d) => d ? { ...d, settings: s } : d)} />
    </div>
  );
}
