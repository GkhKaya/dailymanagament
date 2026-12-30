"use client";

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Archive, ArrowLeft, Check, Dumbbell, FilePlus2, Flame, HeartPulse, Moon, Pencil, Scale, Search, Target, Trash2, Utensils } from 'lucide-react';
import { DeletePagePanel } from '../ui/DeletePagePanel';
import type { PageDeleteMode } from '@/lib/page-delete-rules';
import { useTranslation } from '@/hooks/useTranslation';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { trDay } from '@/lib/weekly-summary';
import { type HealthPageStats } from '@/lib/health-period-rules';
import { lastPageDay, sentence, suggestPageNames } from '@/lib/page-names';
import {
  getHealthCarryOverAction,
  getHealthPeriodDetailAction,
  listHealthPeriodsAction,
  renameHealthPeriodAction,
  deleteHealthPeriodAction,
  restoreFromHealthPeriodAction,
  startNewHealthPeriodAction,
  type HealthCarryOver,
  type HealthChoices,
  type HealthPeriodDetail,
  type HealthPeriodSummary,
} from '@/actions/health-periods';

type Mode = 'keep' | 'reset' | 'custom';

const inputClass = "w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-3 px-4 text-body text-white focus:outline-none focus:border-[var(--inverse-primary)]";
const KEEP_ALL: HealthChoices = { goals: 'keep', calorieGoal: 'keep', workout: 'keep', savedFoods: 'keep' };
const RESET_ALL: HealthChoices = { goals: 'reset', calorieGoal: 'reset', workout: 'clear', savedFoods: 'clear' };

/**
 * Health pages: open a new page (archive the days so far; choose whether goals, the workout program and
 * saved foods carry over) and browse archived pages, restoring what was reset.
 */
/** openPageId: open that archived page's summary straight away (e.g. from the "this day is archived" banner). */
export function ManageHealthPeriodsForm({ onClose, onChanged, openPageId }: { onClose: () => void; onChanged: () => void; openPageId?: string }) {
  const { locale, isAbroad } = useTranslation();
  const isEn = isAbroad || locale === 'en';
  const loc = isEn ? 'en-GB' : 'tr-TR';
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(loc, { day: 'numeric', month: 'short', weekday: 'short' });
  const fmtMonth = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  const kcal = (n: number) => `${Math.round(n).toLocaleString(loc)} kcal`;
  const hours = (min: number) => `${(min / 60).toFixed(1)} ${isEn ? 'h' : 'sa'}`;
  const kg = (n: number | null) => (n == null ? '—' : `${n.toLocaleString(loc, { maximumFractionDigits: 1 })} kg`);

  const [loaded, setLoaded] = useState(false);
  const [periods, setPeriods] = useState<HealthPeriodSummary[]>([]);
  const [currentStartDay, setCurrentStartDay] = useState<string | null>(null);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);

  const [step, setStep] = useState<'list' | 'confirm' | 'detail'>('list');
  const [name, setName] = useState('');
  const [nextName, setNextName] = useState('');
  const [mode, setMode] = useState<Mode>('keep');
  const [custom, setCustom] = useState<HealthChoices>(KEEP_ALL);
  const [carry, setCarry] = useState<HealthCarryOver | null>(null);
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<HealthPeriodDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [tab, setTab] = useState<'summary' | 'days' | 'saved'>('summary');
  const [query, setQuery] = useState('');
  const [restoring, setRestoring] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const applyList = (res: Awaited<ReturnType<typeof listHealthPeriodsAction>>) => {
    if (res.success) {
      setPeriods(res.periods);
      setCurrentStartDay(res.currentStartDay);
      setCurrentName(res.currentName);
    } else toast.error(res.error || (isEn ? 'Could not load pages.' : 'Sayfalar yüklenemedi.'));
    setLoaded(true);
  };

  useEffect(() => {
    let cancelled = false;
    listHealthPeriodsAction().then((res) => { if (!cancelled) applyList(res); });
    if (openPageId) getHealthPeriodDetailAction(openPageId).then((res) => {
      if (cancelled || !res.success || !res.data) return;
      setDetail(res.data); setTab('summary'); setQuery(''); setStep('detail');
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choices: HealthChoices = mode === 'keep' ? KEEP_ALL : mode === 'reset' ? RESET_ALL : custom;
  const today = trDay(new Date());
  const openedToday = currentStartDay === today;

  const openConfirm = async () => {
    const names = suggestPageNames(today, isEn);
    setName(currentName || names.closing);
    setNextName(names.next);
    setMode('keep');
    setCustom(KEEP_ALL);
    setCarry(null);
    setStep('confirm');
    const res = await getHealthCarryOverAction();
    if (res.success && res.data) setCarry(res.data);
    else toast.error(res.error || (isEn ? 'Could not load.' : 'Yüklenemedi.'));
  };

  const start = async () => {
    setSaving(true);
    const res = await startNewHealthPeriodAction({ name, nextName, choices });
    setSaving(false);
    if (!res.success) return toast.error(res.error || (isEn ? 'Could not open a new page.' : 'Yeni sayfa açılamadı.'));
    toast.success(isEn ? `"${name}" archived, "${nextName}" opened.` : `"${name}" arşivlendi, "${nextName}" açıldı.`);
    onChanged();
    setStep('list');
    applyList(await listHealthPeriodsAction());
  };

  const openDetail = async (id: string) => {
    setLoadingId(id);
    const res = await getHealthPeriodDetailAction(id);
    setLoadingId(null);
    if (!res.success || !res.data) return toast.error(res.error || (isEn ? 'Could not open the page.' : 'Sayfa açılamadı.'));
    setDetail(res.data);
    setTab('summary');
    setQuery('');
    setDeleting(false);
    setStep('detail');
  };

  // The page that takes over a deleted page's days: the next archived one (list is newest first), else the current.
  const followingName = (id: string) => {
    const i = periods.findIndex((p) => p.id === id);
    return i > 0 ? periods[i - 1].name : (currentName || (isEn ? 'Current page' : 'Güncel sayfa'));
  };

  const deletePage = async (mode: PageDeleteMode) => {
    if (!detail) return false;
    const next = followingName(detail.id);
    const res = await deleteHealthPeriodAction(detail.id, mode);
    if (!res.success) {
      toast.error(res.error || (isEn ? 'Could not delete the page.' : 'Sayfa silinemedi.'));
      return false;
    }
    toast.success(mode === 'purge'
      ? (isEn ? `"${detail.name}" and its ${res.deleted ?? 0} record(s) deleted.` : `"${detail.name}" ve ${res.deleted ?? 0} kayıt silindi.`)
      : (isEn ? `"${detail.name}" deleted. Its records are now in "${next}".` : `"${detail.name}" silindi. Kayıtları artık "${next}" sayfasında.`));
    setDeleting(false);
    setDetail(null);
    setStep('list');
    onChanged();
    applyList(await listHealthPeriodsAction());
    return true;
  };

  const saveRename = async () => {
    if (!renaming) return;
    const res = await renameHealthPeriodAction(renaming.id, renaming.value);
    if (!res.success) return toast.error(res.error || 'Hata');
    if (detail && renaming.id === detail.id) setDetail({ ...detail, name: renaming.value.trim() });
    setRenaming(null);
    onChanged();
    applyList(await listHealthPeriodsAction());
  };

  const restore = async (what: 'workout' | 'savedFoods' | 'goals') => {
    if (!detail) return;
    const ask = what === 'workout'
      ? (isEn ? 'Replace your current workout program with this one?' : 'Şimdiki antrenman programın bununla değiştirilsin mi?')
      : what === 'goals'
        ? (isEn ? 'Set your weight and calorie goals back to these values?' : 'Kilo ve kalori hedeflerin bu değerlere geri alınsın mı?')
        : (isEn ? 'Add the saved foods from this page that you do not have now?' : 'Bu sayfadaki kayıtlı yemeklerden şu an olmayanlar eklensin mi?');
    if (!confirm(ask)) return;
    setRestoring(what);
    const res = await restoreFromHealthPeriodAction(detail.id, what);
    setRestoring(null);
    if (!res.success) return toast.error(res.error || 'Hata');
    toast.success(what === 'savedFoods'
      ? (isEn ? `${res.count ?? 0} foods added.` : `${res.count ?? 0} yemek eklendi.`)
      : (isEn ? 'Restored.' : 'Geri yüklendi.'));
    onChanged();
  };

  const statGrid = (s: HealthPageStats) => {
    const change = s.startWeight != null && s.endWeight != null ? Math.round((s.endWeight - s.startWeight) * 10) / 10 : null;
    const items: { icon: React.ReactNode; label: string; value: string; sub?: string }[] = [
      { icon: <Utensils size={14} />, label: isEn ? 'Avg. eaten' : 'Ort. alınan', value: kcal(s.avgConsumed), sub: isEn ? `${s.loggedDays} days logged` : `${s.loggedDays} gün kayıt` },
      { icon: <Flame size={14} />, label: isEn ? 'Avg. burned' : 'Ort. yakılan', value: kcal(s.avgBurned), sub: isEn ? `protein ${s.avgProtein} g` : `protein ${s.avgProtein} g` },
      { icon: <Moon size={14} />, label: isEn ? 'Avg. sleep' : 'Ort. uyku', value: s.sleepDays ? hours(s.avgSleepMinutes) : '—', sub: isEn ? `${s.sleepDays} nights` : `${s.sleepDays} gece` },
      { icon: <Dumbbell size={14} />, label: isEn ? 'Exercise' : 'Spor', value: `${s.exerciseDays} ${isEn ? 'days' : 'gün'}`, sub: `${Math.round(s.totalExerciseMinutes / 60)} ${isEn ? 'h' : 'sa'} · ${s.totalSteps.toLocaleString(loc)} ${isEn ? 'steps' : 'adım'}` },
      { icon: <Scale size={14} />, label: isEn ? 'Weight' : 'Kilo', value: `${kg(s.startWeight)} → ${kg(s.endWeight)}`, sub: change == null ? (isEn ? 'no weigh-ins' : 'tartı yok') : `${change > 0 ? '+' : ''}${change} kg · ${s.weighIns} ${isEn ? 'weigh-ins' : 'tartı'}` },
      { icon: <Target size={14} />, label: isEn ? 'Range' : 'Aralık', value: s.minWeight != null ? `${kg(s.minWeight)} – ${kg(s.maxWeight)}` : '—' },
    ];
    return (
      <div className="grid grid-cols-2 gap-2">
        {items.map((it) => (
          <div key={it.label} className="glass-card p-3 flex flex-col gap-0.5 min-w-0">
            <span className="flex items-center gap-1.5 text-caption text-[var(--on-surface-variant)]">{it.icon}{it.label}</span>
            <span className="text-sm font-bold text-white truncate">{it.value}</span>
            {it.sub && <span className="text-[10px] text-[var(--on-surface-variant)] truncate">{it.sub}</span>}
          </div>
        ))}
      </div>
    );
  };

  const renameBox = (id: string) => (
    <div className="flex gap-2">
      <input autoFocus value={renaming?.value ?? ''} maxLength={60} onChange={(e) => setRenaming({ id, value: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveRename()} className={inputClass} />
      <button type="button" onClick={saveRename} aria-label={isEn ? 'Save name' : 'Adı kaydet'} className="min-w-11 rounded-xl bg-[var(--primary)] text-black flex items-center justify-center cursor-pointer"><Check size={18} /></button>
    </div>
  );

  // ── archived page ──
  if (step === 'detail' && detail) {
    const q = query.trim().toLocaleLowerCase('tr');
    const days = q ? detail.days.filter((d) => d.foods.some((f) => f.toLocaleLowerCase('tr').includes(q)) || d.day.includes(q)) : detail.days;
    const resetNotes = [
      detail.choices.goals === 'reset' ? (isEn ? 'weight goal reset' : 'kilo hedefi sıfırlandı') : null,
      detail.choices.calorieGoal === 'reset' ? (isEn ? 'calorie goal reset' : 'kalori hedefi sıfırlandı') : null,
      detail.choices.workout === 'clear' ? (isEn ? 'workout program cleared' : 'antrenman programı boşaltıldı') : detail.choices.workout === 'progress' ? (isEn ? 'workout sets unticked' : 'tamamlanan setler sıfırlandı') : null,
      detail.choices.savedFoods === 'clear' ? (isEn ? 'saved foods cleared' : 'kayıtlı yemekler temizlendi') : null,
    ].filter(Boolean);

    return (
      <div className="flex flex-col gap-5 animate-fade-in">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => { setStep('list'); setDetail(null); setDeleting(false); }} className="flex items-center gap-1.5 text-sm text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
            <ArrowLeft size={16} /> {isEn ? 'All pages' : 'Tüm sayfalar'}
          </button>
          {!deleting && (
            <button type="button" onClick={() => setDeleting(true)} className="min-h-9 flex items-center gap-1.5 px-3 rounded-full text-xs font-semibold text-red-300 hover:text-red-200 hover:bg-red-500/10 cursor-pointer">
              <Trash2 size={14} /> {isEn ? 'Delete page' : 'Sayfayı sil'}
            </button>
          )}
        </div>

        <div>
          {renaming?.id === detail.id ? renameBox(detail.id) : (
            <button type="button" onClick={() => setRenaming({ id: detail.id, value: detail.name })} className="flex items-center gap-2 text-left cursor-pointer group">
              <h3 className="text-xl font-bold text-white">{detail.name}</h3>
              <Pencil size={14} className="text-[var(--on-surface-variant)] group-hover:text-white" />
            </button>
          )}
          <p className="text-xs text-[var(--on-surface-variant)] mt-1">
            {detail.startDay ? fmtDay(detail.startDay) : (isEn ? 'Beginning' : 'Başlangıç')} – {fmtDay(lastPageDay(detail.endDay))} · {isEn ? 'Archived' : 'Arşiv'}
          </p>
          {(detail.nextName || resetNotes.length > 0) && (
            <p className="text-[11px] text-[var(--on-surface-variant)] mt-1">
              {[detail.nextName ? (isEn ? `Followed by "${detail.nextName}"` : `Sonraki sayfa: "${detail.nextName}"`) : null, ...resetNotes].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {deleting && (() => {
          const parts = [
            detail.days.length ? (isEn ? `${detail.days.length} day log(s)` : `${detail.days.length} günlük kayıt`) : null,
            detail.weighs.length ? (isEn ? `${detail.weighs.length} weigh-in(s)` : `${detail.weighs.length} tartı`) : null,
          ].filter(Boolean);
          return (
            <DeletePagePanel
              isEn={isEn}
              pageName={detail.name}
              nextName={followingName(detail.id)}
              recordCount={detail.days.length + detail.weighs.length}
              recordsLabel={parts.join(isEn ? ' and ' : ' ve ')}
              note={isEn ? 'Your current goals, workout program and saved foods do not change.' : 'Şu anki hedeflerin, antrenman programın ve kayıtlı yemeklerin değişmez.'}
              onCancel={() => setDeleting(false)}
              onDelete={deletePage}
            />
          );
        })()}

        <div className="flex gap-1.5">
          {([['summary', isEn ? 'Summary' : 'Özet'], ['days', isEn ? `Days (${detail.days.length})` : `Günler (${detail.days.length})`], ['saved', isEn ? 'Saved' : 'Kayıtlı']] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`flex-1 min-h-9 rounded-lg text-xs font-medium cursor-pointer ${tab === id ? 'bg-[var(--primary)] text-black' : 'bg-white/5 text-white hover:bg-white/10'}`}>{label}</button>
          ))}
        </div>

        {tab === 'summary' && (
          <>
            {statGrid(detail.stats)}

            {detail.months.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Month by month' : 'Ay ay'}</span>
                {detail.months.map((m) => (
                  <div key={m.month} className="p-2.5 rounded-xl border border-white/5 bg-white/[0.02] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white">{fmtMonth(m.month)}</p>
                      <p className="text-[10px] text-[var(--on-surface-variant)]">
                        {[
                          m.loggedDays ? `${kcal(m.avgConsumed)} ${isEn ? 'avg' : 'ort.'} · ${m.loggedDays} ${isEn ? 'days' : 'gün'}` : null,
                          m.avgSleepMinutes ? `${hours(m.avgSleepMinutes)} ${isEn ? 'sleep' : 'uyku'}` : null,
                          m.exerciseMinutes ? `${m.exerciseMinutes} ${isEn ? 'min exercise' : 'dk spor'}` : null,
                          m.steps ? `${m.steps.toLocaleString(loc)} ${isEn ? 'steps' : 'adım'}` : null,
                        ].filter(Boolean).join(' · ') || (isEn ? 'weigh-ins only' : 'sadece tartı')}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-white whitespace-nowrap">{kg(m.endWeight)}</span>
                  </div>
                ))}
              </div>
            )}

            {detail.topFoods.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Eaten most often' : 'En sık yediklerin'}</span>
                <div className="flex flex-wrap gap-1.5">
                  {detail.topFoods.map((f) => (
                    <button key={f.name} type="button" onClick={() => { setTab('days'); setQuery(f.name); }} className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 text-[11px] text-white cursor-pointer">
                      {f.name} <span className="text-[var(--on-surface-variant)]">· {f.days} {isEn ? 'days' : 'gün'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {detail.weighs.length > 0 && (
              <details>
                <summary className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider cursor-pointer">{isEn ? `Weigh-ins (${detail.weighs.length})` : `Tartılar (${detail.weighs.length})`}</summary>
                <div className="flex flex-col mt-2">
                  {[...detail.weighs].reverse().map((w, i) => (
                    <div key={`${w.day}-${i}`} className="flex justify-between py-1.5 border-b border-white/5 last:border-0 text-xs">
                      <span className="text-[var(--on-surface-variant)]">{fmtShort(w.day)}</span>
                      <span className="text-white font-semibold">{kg(w.weight)}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}

        {tab === 'days' && (
          <div className="flex flex-col gap-2">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--on-surface-variant)]" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={isEn ? 'Search a food or date (2026-11)' : 'Yemek ya da tarih ara (2026-11)'} className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-2.5 pl-9 pr-3 text-sm text-white focus:outline-none focus:border-[var(--inverse-primary)]" />
            </div>
            {days.length === 0 && <p className="text-sm text-[var(--on-surface-variant)] py-4 text-center">{isEn ? 'Nothing matches.' : 'Eşleşen gün yok.'}</p>}
            {days.slice(0, 200).map((d) => (
              <details key={d.day} className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2">
                <summary className="flex items-center justify-between gap-2 cursor-pointer list-none">
                  <span className="text-xs font-bold text-white">{fmtShort(d.day)}</span>
                  <span className="text-[10px] text-[var(--on-surface-variant)] text-right">
                    {[d.consumed ? kcal(d.consumed) : null, d.sleepMinutes ? hours(d.sleepMinutes) : null, d.exerciseMinutes ? `${d.exerciseMinutes} ${isEn ? 'min' : 'dk'}` : null, d.steps ? `${d.steps.toLocaleString(loc)} ${isEn ? 'steps' : 'adım'}` : null].filter(Boolean).join(' · ') || '—'}
                  </span>
                </summary>
                {d.foods.length > 0 && <p className="text-[11px] text-white/80 mt-1.5 leading-5">{d.foods.join(', ')}</p>}
              </details>
            ))}
            {days.length > 200 && <p className="text-[11px] text-center text-[var(--on-surface-variant)]">{isEn ? 'Showing the latest 200 days; search to narrow down.' : 'Son 200 gün gösteriliyor; daraltmak için ara.'}</p>}
          </div>
        )}

        {tab === 'saved' && (
          <div className="flex flex-col gap-4">
            <div className="glass-card p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white"><Target size={14} className="text-[var(--primary)]" />{isEn ? 'Goals then' : 'O zamanki hedefler'}</span>
                <button type="button" disabled={restoring !== null} onClick={() => restore('goals')} className="text-[11px] text-[var(--primary)] cursor-pointer disabled:opacity-50">{restoring === 'goals' ? '…' : (isEn ? 'Restore' : 'Geri yükle')}</button>
              </div>
              <p className="text-[11px] text-[var(--on-surface-variant)]">
                {[
                  `${isEn ? 'weight' : 'kilo'} ${kg(detail.goals.currentWeight)}`,
                  detail.goals.targetWeight ? `${isEn ? 'target' : 'hedef'} ${kg(detail.goals.targetWeight)}${detail.goals.targetDate ? ` (${fmtDay(detail.goals.targetDate.slice(0, 10))})` : ''}` : (isEn ? 'no target' : 'hedef yok'),
                  detail.goals.calorieGoal ? `${kcal(detail.goals.calorieGoal)}/${isEn ? 'day' : 'gün'}` : (isEn ? 'auto calories' : 'otomatik kalori'),
                ].join(' · ')}
              </p>
            </div>

            <div className="glass-card p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white"><Dumbbell size={14} className="text-[var(--primary)]" />{isEn ? `Workout program (${detail.workout.length} days)` : `Antrenman programı (${detail.workout.length} gün)`}</span>
                {detail.workout.length > 0 && <button type="button" disabled={restoring !== null} onClick={() => restore('workout')} className="text-[11px] text-[var(--primary)] cursor-pointer disabled:opacity-50">{restoring === 'workout' ? '…' : (isEn ? 'Restore' : 'Geri yükle')}</button>}
              </div>
              {detail.workout.length === 0 ? <p className="text-[11px] text-[var(--on-surface-variant)]">{isEn ? 'No program on this page.' : 'Bu sayfada program yok.'}</p> : detail.workout.map((d, i) => (
                <details key={`${d.name}-${i}`}>
                  <summary className="text-[11px] text-white cursor-pointer">{d.name} · {d.exercises.length} {isEn ? 'exercises' : 'hareket'}</summary>
                  <ul className="mt-1 pl-3 flex flex-col gap-0.5">
                    {d.exercises.map((e, j) => <li key={`${e.name}-${j}`} className="text-[10px] text-[var(--on-surface-variant)]">{e.name} — {e.sets}×{e.reps}{e.weight ? ` · ${e.weight} kg` : ''}</li>)}
                  </ul>
                </details>
              ))}
            </div>

            <div className="glass-card p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-white"><Utensils size={14} className="text-[var(--primary)]" />{isEn ? `Saved foods (${detail.savedFoods.length})` : `Kayıtlı yemekler (${detail.savedFoods.length})`}</span>
                {detail.savedFoods.length > 0 && <button type="button" disabled={restoring !== null} onClick={() => restore('savedFoods')} className="text-[11px] text-[var(--primary)] cursor-pointer disabled:opacity-50">{restoring === 'savedFoods' ? '…' : (isEn ? 'Restore missing' : 'Eksikleri ekle')}</button>}
              </div>
              {detail.savedFoods.length === 0 ? <p className="text-[11px] text-[var(--on-surface-variant)]">{isEn ? 'None.' : 'Yok.'}</p> : (
                <ul className="flex flex-col gap-0.5">
                  {detail.savedFoods.map((f, i) => <li key={`${f.name}-${i}`} className="text-[10px] text-[var(--on-surface-variant)] flex justify-between gap-2"><span className="truncate">{f.name} · {f.serving}</span><span className="whitespace-nowrap">{kcal(f.calories)}</span></li>)}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── open a new page ──
  if (step === 'confirm') {
    const optionRow = <K extends keyof HealthChoices>(key: K, icon: React.ReactNode, title: string, info: string, values: { v: HealthChoices[K]; label: string }[]) => (
      <div className="p-3 rounded-xl border border-white/10 bg-white/[0.02] flex flex-col gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">{title}</p>
            <p className="text-[10px] text-[var(--on-surface-variant)] truncate">{info}</p>
          </div>
        </div>
        <div className="flex gap-1.5">
          {values.map((o) => (
            <button key={o.v} type="button" onClick={() => setCustom({ ...custom, [key]: o.v })} className={`flex-1 min-h-9 px-2 rounded-lg text-[11px] font-medium cursor-pointer ${custom[key] === o.v ? (o.v === 'keep' ? 'bg-[var(--primary)] text-black' : 'bg-amber-400 text-black') : 'bg-white/5 text-white hover:bg-white/10'}`}>{o.label}</button>
          ))}
        </div>
      </div>
    );
    const g = carry?.goals;
    const summary = [
      choices.goals === 'reset' ? (isEn ? 'weight goal is cleared' : 'kilo hedefi silinir') : (isEn ? 'weight goal stays' : 'kilo hedefi kalır'),
      choices.calorieGoal === 'reset' ? (isEn ? 'calorie goal goes back to automatic' : 'kalori hedefi otomatiğe döner') : (isEn ? 'calorie goal stays' : 'kalori hedefi kalır'),
      choices.workout === 'clear' ? (isEn ? 'workout program is emptied' : 'antrenman programı boşalır') : choices.workout === 'progress' ? (isEn ? 'program stays, ticked sets are cleared' : 'program kalır, tamamlanan setler sıfırlanır') : (isEn ? 'workout program stays' : 'antrenman programı kalır'),
      choices.savedFoods === 'clear' ? (isEn ? 'saved foods are cleared' : 'kayıtlı yemekler temizlenir') : (isEn ? 'saved foods stay' : 'kayıtlı yemekler kalır'),
    ];

    return (
      <div className="flex flex-col gap-5 animate-fade-in">
        <button type="button" onClick={() => setStep('list')} className="self-start flex items-center gap-1.5 text-sm text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
          <ArrowLeft size={16} /> {isEn ? 'Back' : 'Geri'}
        </button>

        {carry && (
          <div className="flex flex-col gap-2">
            <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">
              {isEn ? 'The page you are closing' : 'Kapatacağın sayfa'} · {carry.currentStartDay ? fmtDay(carry.currentStartDay) : (isEn ? 'beginning' : 'başlangıç')} – {fmtDay(lastPageDay(today))}
            </span>
            {statGrid(carry.stats)}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Archive the current page as' : 'Şimdiki sayfa bu adla arşivlensin'}</label>
            <input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Name of the new page' : 'Yeni sayfanın adı'}</label>
            <input type="text" value={nextName} maxLength={60} onChange={(e) => setNextName(e.target.value)} className={inputClass} />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'What carries over?' : 'Neler devam etsin?'}</span>
          {([
            ['keep', isEn ? 'Keep everything' : 'Her şey devam etsin', isEn ? 'Only the history starts fresh: charts and analysis start today. Goals, program and saved foods stay.' : 'Sadece geçmiş temizlenir: grafikler ve analiz bugünden başlar. Hedefler, program ve kayıtlı yemekler kalır.'],
            ['reset', isEn ? 'Start from scratch' : 'Her şeyi baştan kur', isEn ? 'Goals are cleared, the workout program is emptied and saved foods are removed. All of it is kept on the archived page and can be restored.' : 'Hedefler silinir, antrenman programı boşalır, kayıtlı yemekler kaldırılır. Hepsi arşiv sayfasında saklanır, geri yüklenebilir.'],
            ['custom', isEn ? 'Let me choose' : 'Kendim seçeyim', isEn ? 'Choose for goals, calorie target, workout program and saved foods one by one.' : 'Kilo hedefi, kalori hedefi, antrenman programı ve kayıtlı yemekler için tek tek seç.'],
          ] as const).map(([id, title, text]) => (
            <button key={id} type="button" onClick={() => setMode(id)} className={`w-full text-left p-3 rounded-xl border cursor-pointer transition-colors ${mode === id ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
              <div className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${mode === id ? 'border-[var(--primary)] bg-[var(--primary)]' : 'border-white/30'}`} />
                <span className="text-sm font-bold text-white">{title}</span>
              </div>
              <p className="text-[11px] leading-4 text-[var(--on-surface-variant)] mt-1 pl-6">{text}</p>
            </button>
          ))}
        </div>

        {mode === 'custom' && (
          !carry ? <div className="py-4 flex justify-center"><LoadingSpinner /></div> : (
            <div className="flex flex-col gap-2">
              {optionRow('goals', <Scale size={15} className="text-[var(--primary)] shrink-0" />, isEn ? 'Weight goal' : 'Kilo hedefi',
                g?.targetWeight ? `${kg(g.targetWeight)}${g.targetDate ? ` · ${fmtDay(g.targetDate.slice(0, 10))}` : ''}` : (isEn ? 'none set' : 'hedef yok'),
                [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'reset', label: isEn ? 'Clear' : 'Sil' }])}
              {optionRow('calorieGoal', <Flame size={15} className="text-[var(--primary)] shrink-0" />, isEn ? 'Daily calorie goal' : 'Günlük kalori hedefi',
                g?.calorieGoal ? kcal(g.calorieGoal) : (isEn ? 'automatic' : 'otomatik'),
                [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'reset', label: isEn ? 'Automatic' : 'Otomatiğe dön' }])}
              {optionRow('workout', <Dumbbell size={15} className="text-[var(--primary)] shrink-0" />, isEn ? 'Workout program' : 'Antrenman programı',
                isEn ? `${carry.workout.days} days · ${carry.workout.exercises} exercises · ${carry.workout.completedSets} sets ticked` : `${carry.workout.days} gün · ${carry.workout.exercises} hareket · ${carry.workout.completedSets} set işaretli`,
                [{ v: 'keep', label: isEn ? 'Keep' : 'Aynen' }, { v: 'progress', label: isEn ? 'Untick sets' : 'Setleri sıfırla' }, { v: 'clear', label: isEn ? 'Empty' : 'Boşalt' }])}
              {optionRow('savedFoods', <Utensils size={15} className="text-[var(--primary)] shrink-0" />, isEn ? 'Saved foods & recipes' : 'Kayıtlı yemekler ve tarifler',
                isEn ? `${carry.savedFoods} saved` : `${carry.savedFoods} kayıtlı`,
                [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'clear', label: isEn ? 'Clear' : 'Temizle' }])}
            </div>
          )
        )}

        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-5 text-amber-100">
          <p className="font-bold mb-1 text-sm">{isEn ? 'Summary' : 'Özet'}</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>{isEn ? 'Meals, exercise, sleep and weigh-ins up to yesterday move to the archived page; nothing is deleted. Today starts the new page.' : 'Düne kadarki yemek, spor, uyku ve tartı kayıtları arşiv sayfasına geçer, hiçbiri silinmez. Bugün yeni sayfanın ilk günü olur.'}</li>
            <li>{sentence(summary, isEn ? 'en' : 'tr')}.</li>
            <li>{isEn ? 'Your current weight, profile and Health connection stay.' : 'Güncel kilon, profil bilgilerin ve Sağlık bağlantın aynen kalır.'}</li>
          </ul>
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={() => setStep('list')} className="flex-1 py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium cursor-pointer">{isEn ? 'Cancel' : 'Vazgeç'}</button>
          <button type="button" disabled={saving || !name.trim() || !nextName.trim() || !carry} onClick={start} className="flex-[2] py-3 rounded-xl bg-[var(--primary)] text-black font-bold flex items-center justify-center cursor-pointer disabled:opacity-50">
            {saving ? <LoadingSpinner size="sm" /> : (isEn ? 'Archive and open new page' : 'Arşivle ve yeni sayfa aç')}
          </button>
        </div>
      </div>
    );
  }

  // ── list ──
  return (
    <div className="flex flex-col gap-5 animate-fade-in">
      <div className="glass-card p-4 flex items-start gap-3 border border-[var(--primary)]/30">
        <HeartPulse size={18} className="text-[var(--primary)] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-[var(--primary)] uppercase tracking-wider">{isEn ? 'You are on' : 'Şu an buradasın'}</p>
          {renaming?.id === 'current' ? renameBox('current') : (
            <div className="flex items-center gap-2">
              <p className="text-lg font-bold text-white truncate">{currentName || (isEn ? 'Current page' : 'Güncel sayfa')}</p>
              <button type="button" onClick={() => setRenaming({ id: 'current', value: currentName || '' })} aria-label={isEn ? 'Rename current page' : 'Güncel sayfanın adını değiştir'} className="min-h-9 min-w-9 flex items-center justify-center rounded-full text-[var(--on-surface-variant)] hover:text-white hover:bg-white/10 cursor-pointer"><Pencil size={14} /></button>
            </div>
          )}
          <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">
            {!loaded ? '…' : currentStartDay
              ? (isEn ? `Since ${fmtDay(currentStartDay)}` : `${fmtDay(currentStartDay)} tarihinden beri`)
              : (isEn ? 'All health records since you started' : 'Başladığından beri tüm sağlık kayıtları')}
          </p>
        </div>
      </div>

      <button type="button" disabled={openedToday} onClick={openConfirm} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--primary)] text-black font-bold cursor-pointer hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed">
        <FilePlus2 size={18} /> {isEn ? 'Open a new health page' : 'Yeni sağlık sayfası aç'}
      </button>
      {openedToday && <p className="-mt-3 text-[11px] text-center text-[var(--on-surface-variant)]">{isEn ? 'You opened a page today; the next one can start tomorrow.' : 'Bugün zaten sayfa açtın; bir sonraki yarın açılabilir.'}</p>}

      <div className="flex flex-col gap-2">
        <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Archived pages' : 'Arşivlenmiş sayfalar'}</span>
        {!loaded && <div className="py-6 flex justify-center"><LoadingSpinner /></div>}
        {loaded && periods.length === 0 && (
          <p className="text-sm text-[var(--on-surface-variant)] py-4 text-center">{isEn ? 'No archived pages yet.' : 'Henüz arşivlenmiş sayfa yok. Yeni sayfa açtığında şimdiki kayıtların burada durur.'}</p>
        )}
        {periods.map((p) => {
          const change = p.stats.startWeight != null && p.stats.endWeight != null ? Math.round((p.stats.endWeight - p.stats.startWeight) * 10) / 10 : null;
          return (
            <button key={p.id} type="button" onClick={() => openDetail(p.id)} disabled={loadingId !== null} className="w-full text-left glass-item p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-60">
              <div className="flex items-center gap-3 min-w-0">
                <Archive size={18} className="text-[var(--on-surface-variant)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{p.name}</p>
                  <p className="text-[11px] text-[var(--on-surface-variant)]">
                    {p.startDay ? fmtDay(p.startDay) : (isEn ? 'Beginning' : 'Başlangıç')} – {fmtDay(lastPageDay(p.endDay))} · {p.stats.loggedDays} {isEn ? 'days' : 'gün'}
                  </p>
                </div>
              </div>
              {loadingId === p.id ? <LoadingSpinner size="sm" /> : (
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-white whitespace-nowrap">{p.stats.avgConsumed ? kcal(p.stats.avgConsumed) : '—'}</p>
                  <p className="text-[11px] text-[var(--on-surface-variant)] whitespace-nowrap">{change == null ? '' : `${change > 0 ? '+' : ''}${change} kg`}</p>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <button type="button" onClick={onClose} className="w-full py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium cursor-pointer">{isEn ? 'Close' : 'Kapat'}</button>
    </div>
  );
}
