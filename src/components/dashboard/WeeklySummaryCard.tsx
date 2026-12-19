'use client';

import React, { useEffect, useState } from 'react';
import { CalendarRange, Bell, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { getWeeklySummaryAction } from '@/actions/weekly-summary';
import { summaryLines, type WeeklySummaryData } from '@/lib/weekly-summary';
import { enablePushNotifications } from '@/lib/push-client';

const DISMISS_KEY = 'weeklySummaryDismissed';

/** Overview card with the week's summary (Sunday evening to Tuesday). Can be hidden for that week. */
export function WeeklySummaryCard({ isEn = false }: { isEn?: boolean }) {
  const [data, setData] = useState<WeeklySummaryData | null>(null);
  const [hidden, setHidden] = useState(false);
  const [canAskPush, setCanAskPush] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getWeeklySummaryAction().then((res) => {
      if (cancelled || !res.success || !res.data) return;
      let dismissed: string | null = null;
      try { dismissed = localStorage.getItem(DISMISS_KEY); } catch { /* storage unavailable */ }
      setHidden(dismissed === res.data.weekStart);
      setData(res.data);
      setCanAskPush(typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default');
    });
    return () => { cancelled = true; };
  }, []);

  if (!data || hidden) return null;
  const lines = summaryLines(data, isEn);
  const range = `${new Date(`${data.weekStart}T00:00:00`).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short' })} – ${new Date(`${data.weekEnd}T00:00:00`).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short' })}`;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, data.weekStart); } catch { /* storage unavailable */ }
    setHidden(true);
  };

  const askPush = async () => {
    const error = await enablePushNotifications(isEn);
    if (error) toast.error(error);
    else { toast.success(isEn ? 'You will get this every Sunday at 20:00.' : 'Her pazar 20:00\'de bu özet bildirim olarak gelecek.'); setCanAskPush(false); }
  };

  return (
    <div className="glass-card p-3.5 sm:p-4 rounded-2xl flex flex-col gap-3 border border-[#8ec13b]/25">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#8ec13b]/10 border border-[#8ec13b]/30 flex items-center justify-center text-[#8ec13b] shrink-0">
            <CalendarRange size={15} />
          </div>
          <div>
            <p className="text-xs font-bold tracking-wider text-white uppercase">{isEn ? 'Your week' : 'Haftan'}</p>
            <p className="text-[10px] text-[var(--on-surface-variant)]">{range}</p>
          </div>
        </div>
        <button type="button" onClick={dismiss} aria-label={isEn ? 'Hide this week' : 'Bu hafta için gizle'} className="min-h-9 min-w-9 flex items-center justify-center rounded-full text-[var(--on-surface-variant)] hover:bg-white/10 cursor-pointer">
          <X size={15} />
        </button>
      </div>
      {lines.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {lines.map((l) => <li key={l} className="text-xs leading-5 text-white/85">{l}</li>)}
        </ul>
      ) : (
        <p className="text-xs text-[var(--on-surface-variant)]">{isEn ? 'No records this week.' : 'Bu hafta kayıt yok.'}</p>
      )}
      {canAskPush && (
        <button type="button" onClick={askPush} className="flex items-center justify-center gap-2 py-2 rounded-xl border border-white/10 text-xs text-white hover:bg-white/5 cursor-pointer">
          <Bell size={14} /> {isEn ? 'Get it every Sunday as a notification' : 'Her pazar bildirim olarak gelsin'}
        </button>
      )}
    </div>
  );
}
