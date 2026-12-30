'use client';

import React, { useRef } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The day the overview shows. Routines, mood and nutrition all follow it, so a forgotten day can be filled in later.
 * The overview stops at today: there is nothing to check in for tomorrow.
 */
export function OverviewDateBar({ currentDate, onPrev, onNext, onPick, isEn }: {
  currentDate: Date;
  onPrev: () => void;
  onNext: () => void;
  onPick: (date: Date) => void;
  isEn: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const day = dayKey(currentDate);
  const isToday = day === today;
  const atOrAfterToday = day >= today;

  const dateText = currentDate.toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', weekday: 'short' });
  const relative = isToday ? (isEn ? 'Today' : 'Bugün') : day === yesterday ? (isEn ? 'Yesterday' : 'Dün') : null;

  const openPicker = () => {
    const input = picker.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      try { input.showPicker(); return; } catch { /* falls back to focus below */ }
    }
    input.focus();
    input.click();
  };

  return (
    <div className="flex items-center gap-1 self-start rounded-full border border-white/[0.08] bg-white/[0.03] p-1">
      <button type="button" onClick={onPrev} aria-label={isEn ? 'Previous day' : 'Önceki gün'}
        className="min-h-10 min-w-10 flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors cursor-pointer">
        <ChevronLeft size={18} />
      </button>

      <button type="button" onClick={openPicker} aria-label={isEn ? 'Pick a day' : 'Gün seç'}
        className="relative min-h-10 flex items-center gap-2 px-3 rounded-full hover:bg-white/10 transition-colors cursor-pointer">
        <CalendarDays size={15} className="text-[var(--primary)] shrink-0" />
        <span className="text-sm text-white whitespace-nowrap">
          {relative && <span className="font-bold">{relative}</span>}
          {relative && <span className="text-white/40"> · </span>}
          <span className={relative ? 'text-white/70' : 'font-semibold'}>{dateText}</span>
        </span>
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          max={today}
          value={day}
          onChange={(e) => {
            const [y, m, d] = e.target.value.split('-').map(Number);
            if (y && m && d) onPick(new Date(y, m - 1, d, 12));
          }}
          className="absolute inset-0 opacity-0 pointer-events-none"
        />
      </button>

      <button type="button" onClick={onNext} disabled={atOrAfterToday} aria-label={isEn ? 'Next day' : 'Sonraki gün'}
        className="min-h-10 min-w-10 flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-25 disabled:cursor-default disabled:hover:bg-transparent">
        <ChevronRight size={18} />
      </button>

      {!isToday && (
        <button type="button" onClick={() => onPick(new Date())}
          className="min-h-10 px-3 rounded-full text-xs font-bold text-black bg-[var(--primary)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap">
          {isEn ? 'Today' : 'Bugüne dön'}
        </button>
      )}
    </div>
  );
}
