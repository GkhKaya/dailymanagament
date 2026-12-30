'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Frown, Annoyed, Meh, Smile, Laugh, HeartPulse, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getMoodOverviewAction, saveMoodAction, type MoodOverview } from '@/actions/mood';

const MOODS = [
  { value: 1, Icon: Frown, color: '#ef4444', tr: 'Çok kötü', en: 'Awful' },
  { value: 2, Icon: Annoyed, color: '#f97316', tr: 'Kötü', en: 'Bad' },
  { value: 3, Icon: Meh, color: '#eab308', tr: 'İdare eder', en: 'Okay' },
  { value: 4, Icon: Smile, color: '#84cc16', tr: 'İyi', en: 'Good' },
  { value: 5, Icon: Laugh, color: '#22c55e', tr: 'Harika', en: 'Great' },
];

const moodColor = (m: number) => MOODS.find((x) => x.value === m)?.color || '#52525b';

function localDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Daily mood check-in. After a few weeks it shows what actually moves the user's mood,
 * measured from their own sleep, exercise, spending and routines.
 */
export function MoodJournalCard({ currentDate, isEn = false }: { currentDate?: Date; isEn?: boolean }) {
  const day = useMemo(() => localDay(currentDate || new Date()), [currentDate]);
  const [data, setData] = useState<MoodOverview | null>(null);
  const [loadedDay, setLoadedDay] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMoodOverviewAction(day, isEn).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) {
        setData(res.data);
        setSelected(res.data.today?.mood ?? null);
        setNote(res.data.today?.note ?? '');
      }
      setLoadedDay(day);
    });
    return () => { cancelled = true; };
  }, [day, isEn]);

  const save = async (mood: number, noteText = note) => {
    setSelected(mood);
    setSaving(true);
    const res = await saveMoodAction({ date: day, mood, note: noteText });
    setSaving(false);
    if (!res.success) {
      toast.error(res.error || (isEn ? 'Could not save.' : 'Kaydedilemedi.'));
      return;
    }
    const refreshed = await getMoodOverviewAction(day, isEn);
    if (refreshed.success && refreshed.data) setData(refreshed.data);
  };

  const loading = loadedDay !== day;
  const now = new Date();
  const today = localDay(now);
  const yesterday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const isFuture = day > today;
  const title = day === today
    ? (isEn ? 'How was today?' : 'Bugün nasıldın?')
    : day === yesterday
      ? (isEn ? 'How was yesterday?' : 'Dün nasıldın?')
      : (isEn
        ? `How was ${new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}?`
        : `${new Date(`${day}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} nasıldı?`);
  const recentByDay = new Map((data?.recent || []).map((r) => [r.date, r.mood]));
  const last30 = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (29 - i));
    return d.toISOString().slice(0, 10);
  });
  const needed = Math.max(0, 6 - (data?.loggedDays || 0));

  return (
    <div data-tour="mood-journal" className="glass-card p-3.5 sm:p-4 rounded-2xl flex flex-col gap-3 border border-[rgba(255,255,255,0.06)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-[#8ec13b] shrink-0">
            <HeartPulse size={15} />
          </div>
          <span className="text-xs font-bold tracking-wider text-white uppercase">{title}</span>
        </div>
        {saving && <Loader2 size={14} className="animate-spin text-[var(--on-surface-variant)]" />}
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {MOODS.map(({ value, Icon, color, tr, en }) => {
          const active = selected === value;
          return (
            <button
              key={value}
              type="button"
              disabled={loading || saving || isFuture}
              onClick={() => save(value)}
              aria-label={isEn ? en : tr}
              aria-pressed={active}
              className="flex flex-col items-center gap-1 py-2 rounded-xl border transition-all cursor-pointer disabled:opacity-60"
              style={active ? { borderColor: color, backgroundColor: `${color}22` } : { borderColor: 'rgba(255,255,255,0.06)' }}
            >
              <Icon size={22} style={{ color: active ? color : 'rgba(255,255,255,0.55)' }} />
              <span className="text-[9px] leading-tight text-white/70 text-center">{isEn ? en : tr}</span>
            </button>
          );
        })}
      </div>

      {isFuture && (
        <p className="text-[11px] text-[var(--on-surface-variant)]">{isEn ? 'You can check in once the day comes.' : 'Bu gün gelince işaretleyebilirsin.'}</p>
      )}

      {selected !== null && !isFuture && (
        <input
          type="text"
          value={note}
          maxLength={280}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => { if (note !== (data?.today?.note ?? '')) void save(selected, note); }}
          placeholder={isEn ? 'One line about the day (optional)' : 'Gün hakkında tek satır (opsiyonel)'}
          className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-[#8ec13b]"
        />
      )}

      {/* Last 30 days */}
      <div className="flex gap-[3px]" aria-label={isEn ? 'Mood over the last 30 days' : 'Son 30 günün ruh hali'}>
        {last30.map((d) => {
          const m = recentByDay.get(d);
          return <span key={d} title={d} className="flex-1 h-2.5 rounded-sm" style={{ backgroundColor: m ? moodColor(m) : 'rgba(255,255,255,0.06)' }} />;
        })}
      </div>

      {/* What moves your mood */}
      {!loading && data && data.insights.length > 0 && (
        <div className="flex flex-col gap-2 pt-1">
          <span className="text-[10px] font-bold tracking-wider text-[var(--on-surface-variant)] uppercase">{isEn ? 'What moves your mood' : 'Ruh halini ne etkiliyor?'}</span>
          {data.insights.slice(0, 3).map((ins) => {
            const better = ins.diff >= 0;
            return (
              <p key={ins.key} className="text-xs leading-5 text-white/85">
                <span className="font-semibold text-white">{ins.withLabel}</span>{' '}
                {isEn ? 'you average' : 'ortalaman'}{' '}
                <span className="font-bold" style={{ color: better ? '#22c55e' : '#f97316' }}>{ins.withAvg}</span>,{' '}
                {ins.withoutLabel} <span className="font-bold text-white/70">{ins.withoutAvg}</span>
                <span className="text-white/40"> ({ins.withDays}+{ins.withoutDays} {isEn ? 'days' : 'gün'})</span>
              </p>
            );
          })}
        </div>
      )}
      {!loading && data && data.insights.length === 0 && (
        <p className="text-[11px] leading-5 text-[var(--on-surface-variant)]">
          {needed > 0
            ? (isEn ? `Check in ${needed} more days and you'll see what lifts or drops your mood: sleep, exercise, spending or routines.` : `${needed} gün daha işaretlersen ruh halini neyin yükseltip düşürdüğünü göreceksin: uyku, spor, harcama ya da rutinler.`)
            : (isEn ? 'Keep checking in; comparisons appear once each side has at least 3 days.' : 'İşaretlemeye devam et; her iki tarafta en az 3 gün olunca karşılaştırmalar çıkar.')}
        </p>
      )}
    </div>
  );
}
