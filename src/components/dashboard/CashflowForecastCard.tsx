'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, ChevronUp } from 'lucide-react';
import { getCashflowForecastAction } from '@/actions/cashflow';
import type { Forecast, ForecastEvent } from '@/lib/cashflow-forecast';

// Turkish locative suffix after the month name: "15 Ocak'ta", "3 Nisan'da", "1 Eylül'de".
const TR_LOCATIVE = ['ta', 'ta', 'ta', 'da', 'ta', 'da', 'da', 'ta', 'de', 'de', 'da', 'ta'];
const trOn = (d: string) => `${new Date(`${d}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}'${TR_LOCATIVE[Number(d.slice(5, 7)) - 1]}`;

const KIND_LABEL: Record<ForecastEvent['kind'], [string, string]> = {
  subscription: ['Abonelik', 'Subscription'],
  installment: ['Taksit', 'Installment'],
  recurring_expense: ['Her ay', 'Monthly'],
  recurring_income: ['Düzenli gelir', 'Regular income'],
  card_payment: ['Kart son ödeme', 'Card due'],
  debt: ['Borç vadesi', 'Debt due'],
};

/**
 * Next 60 days of cash: warns before a payment the balance cannot cover and shows how much can be spent per day.
 * `compact` (overview) shows only the warning and the daily amount.
 */
export function CashflowForecastCard({ isEn = false, compact = false, refreshKey }: { isEn?: boolean; compact?: boolean; refreshKey?: unknown }) {
  const [data, setData] = useState<Forecast | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getCashflowForecastAction().then((res) => { if (!cancelled && res.success && res.data) setData(res.data); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  if (!data) return null;
  const locale = isEn ? 'en-GB' : 'tr-TR';
  const money = (n: number) => `${Math.round(n).toLocaleString(locale)} ₺`;
  const approx = (n: number) => `${(Math.ceil(n / 50) * 50).toLocaleString(locale)} ₺`;
  const day = (d: string, withWeekday = false) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(withWeekday ? { weekday: 'short' } : {}) });

  const s = data.shortfall;
  const visible = open ? data.events : data.events.slice(0, 4);

  if (compact && !s) return null; // overview: only speak up when there is a problem

  return (
    <div data-tour="finance-forecast" className={`glass-card p-[var(--space-3)] flex flex-col gap-3 ${s ? 'border border-red-400/40' : ''}`}>
      {s ? (
        <div className="flex items-start gap-2 text-red-200">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-400" />
          <p className="text-xs leading-5">
            {isEn
              ? <>On <b>{day(s.date)}</b>, at <b>{s.label}</b>, you will be about <b>{approx(s.amount)}</b> short.</>
              : <><b>{trOn(s.date)}</b> <b>{s.label}</b> sırasında yaklaşık <b>{approx(s.amount)}</b> eksiğin olacak.</>}
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays size={15} className="text-[var(--primary)] shrink-0" />
          <span className="text-caption text-[var(--primary)]">{isEn ? 'NEXT 60 DAYS' : 'ÖNÜMÜZDEKİ 60 GÜN'}</span>
        </div>
        <div className="text-right">
          <p className="text-[10px] text-[var(--on-surface-variant)]">{isEn ? 'You can spend per day' : 'Günde harcayabileceğin'}</p>
          <p className={`text-sm font-bold whitespace-nowrap ${data.dailyAllowance > 0 ? 'text-white' : 'text-red-300'}`}>{money(data.dailyAllowance)}</p>
        </div>
      </div>

      {!compact && (
        <>
          <p className="text-[10px] leading-4 text-[var(--on-surface-variant)]">
            {isEn
              ? `Cash and bank now ${money(data.startCash)}, lowest ${money(data.lowest.balance)} on ${day(data.lowest.date)}. Daily amount keeps you above zero every day; card spending is paid on its due day.`
              : `Nakit ve banka şu an ${money(data.startCash)}, en düşük ${trOn(data.lowest.date)} ${money(data.lowest.balance)}. Günlük tutar, hiçbir gün eksiye düşmeyeceğin harcamadır; kartla harcarsan ödeme gününde düşer.`}
          </p>
          {data.events.length === 0 ? (
            <p className="text-xs text-[var(--on-surface-variant)]">{isEn ? 'No known payments or income in the next 60 days.' : 'Önümüzdeki 60 günde bilinen bir ödeme ya da gelir yok.'}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-white/5">
              {visible.map((e, i) => (
                <li key={`${e.date}-${e.label}-${i}`} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0">
                    <p className="text-xs text-white truncate">{e.label}</p>
                    <p className="text-[10px] text-[var(--on-surface-variant)]">{day(e.date, true)} · {KIND_LABEL[e.kind][isEn ? 1 : 0]}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-xs font-semibold whitespace-nowrap ${e.amount >= 0 ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'}`}>{e.amount >= 0 ? '+' : '−'}{money(Math.abs(e.amount))}</p>
                    <p className={`text-[10px] whitespace-nowrap ${e.balanceAfter < 0 ? 'text-red-300' : 'text-[var(--on-surface-variant)]'}`}>{money(e.balanceAfter)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {data.events.length > 4 && (
            <button type="button" onClick={() => setOpen((v) => !v)} className="min-h-9 flex items-center justify-center gap-1 text-xs text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
              {open ? <><ChevronUp size={14} /> {isEn ? 'Show less' : 'Daha az'}</> : <><ChevronDown size={14} /> {isEn ? `All ${data.events.length}` : `Tümü (${data.events.length})`}</>}
            </button>
          )}
        </>
      )}
    </div>
  );
}
