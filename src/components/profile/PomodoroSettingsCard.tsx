'use client';

import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import toast from 'react-hot-toast';
import { getPomodoroOverviewAction, savePomodoroSettingsAction } from '@/actions/pomodoro';
import { pomodoroControls } from '@/hooks/usePomodoro';

function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Shows or hides the Pomodoro card on the overview; the timer itself lives there. */
export function PomodoroSettingsCard({ isEn = false }: { isEn?: boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getPomodoroOverviewAction(localDay()).then((res) => {
      if (res.success && res.data) setEnabled(res.data.settings.enabled);
    });
  }, []);

  const toggle = async () => {
    if (enabled === null) return;
    const next = !enabled;
    setEnabled(next);
    setSaving(true);
    const res = await savePomodoroSettingsAction({ enabled: next });
    setSaving(false);
    if (!res.success || !res.settings) {
      setEnabled(!next);
      toast.error(isEn ? 'Could not save.' : 'Kaydedilemedi.');
      return;
    }
    pomodoroControls.applySettings(res.settings);
  };

  return (
    <div className="bg-[var(--surface-container-low)] border border-[var(--outline)] rounded-xl p-6 shadow-xl">
      <button type="button" role="switch" aria-checked={!!enabled} disabled={enabled === null || saving} onClick={toggle}
        className="w-full flex items-center justify-between gap-4 text-left disabled:opacity-60">
        <span className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center text-[#8ec13b] shrink-0">
            <Timer size={17} />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-bold text-white">Pomodoro</span>
            <span className="text-xs text-[var(--on-surface-variant)]">
              {isEn ? 'Focus timer and pomo count on the overview. Lengths are set on the card.' : 'Genel Bakış\'ta odak zamanlayıcısı ve pomo sayacı. Süreleri karttan ayarlarsın.'}
            </span>
          </span>
        </span>
        <span className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors ${enabled ? 'bg-[var(--primary,#8ec13b)]' : 'bg-white/15'}`}>
          <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
        </span>
      </button>
    </div>
  );
}
