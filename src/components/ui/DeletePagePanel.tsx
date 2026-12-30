"use client";

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { PageDeleteMode } from '@/lib/page-delete-rules';

/**
 * Confirms deleting an archived page and asks what happens to its records: move them into the page that
 * follows (nothing is lost) or delete them with the page (typing the page name confirms that).
 */
export function DeletePagePanel({ isEn, pageName, nextName, recordCount, recordsLabel, note, onCancel, onDelete }: {
  isEn: boolean;
  pageName: string;
  nextName: string; // the page that takes over the deleted page's dates
  recordCount: number;
  recordsLabel: string; // e.g. "142 işlem"
  note?: string; // e.g. "Hesap bakiyeleri değişmez."
  onCancel: () => void;
  onDelete: (mode: PageDeleteMode) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<PageDeleteMode>('merge');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const hasRecords = recordCount > 0;
  const nameOk = typed.trim().toLocaleLowerCase('tr') === pageName.trim().toLocaleLowerCase('tr');
  const canDelete = !busy && (mode === 'merge' || !hasRecords || nameOk);

  const submit = async () => {
    if (!canDelete) return;
    setBusy(true);
    const ok = await onDelete(hasRecords ? mode : 'merge');
    if (!ok) setBusy(false);
  };

  const option = (value: PageDeleteMode, title: string, body: string) => (
    <label className={`flex gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${mode === value ? 'border-white/25 bg-white/[0.05]' : 'border-white/[0.08] hover:bg-white/[0.03]'}`}>
      <input type="radio" name="page-delete-mode" value={value} checked={mode === value} onChange={() => { setMode(value); setTyped(''); }} className="mt-1 accent-[var(--primary)]" />
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="text-sm font-semibold text-white">{title}</span>
        <span className="text-xs text-[var(--on-surface-variant)] leading-relaxed">{body}</span>
      </span>
    </label>
  );

  return (
    <section aria-label={isEn ? 'Delete page' : 'Sayfayı sil'} className="flex flex-col gap-3 p-4 rounded-2xl border border-red-500/25 bg-red-500/[0.06] animate-fade-in">
      <div className="flex items-center gap-2">
        <Trash2 size={16} className="text-red-400 shrink-0" />
        <h4 className="text-sm font-bold text-white break-words">{isEn ? `Delete "${pageName}"` : `"${pageName}" sayfasını sil`}</h4>
      </div>

      {hasRecords ? (
        <div role="radiogroup" className="flex flex-col gap-2">
          {option('merge',
            isEn ? `Move its records to "${nextName}"` : `Kayıtları "${nextName}" sayfasına taşı`,
            isEn ? `Nothing is deleted. The ${recordsLabel} will show in "${nextName}".` : `Hiçbir kayıt silinmez. ${recordsLabel} "${nextName}" sayfasında görünür.`)}
          {option('purge',
            isEn ? 'Delete it with its records' : 'Kayıtlarıyla birlikte kalıcı sil',
            isEn ? `The ${recordsLabel} are deleted for good. This cannot be undone.` : `${recordsLabel} kalıcı olarak silinir. Geri alınamaz.`)}
        </div>
      ) : (
        <p className="text-xs text-[var(--on-surface-variant)]">
          {isEn ? `This page has no records. Its dates join "${nextName}".` : `Bu sayfada kayıt yok. Tarihleri "${nextName}" sayfasına katılır.`}
        </p>
      )}

      {note && <p className="text-xs text-[var(--on-surface-variant)]">{note}</p>}

      {hasRecords && mode === 'purge' && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-white/80">{isEn ? `Type "${pageName}" to confirm` : `Onaylamak için sayfa adını yaz: "${pageName}"`}</span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            autoComplete="off"
            className="w-full bg-black/25 border border-white/10 rounded-xl py-2.5 px-3 text-sm text-white focus:outline-none focus:border-red-400"
          />
        </label>
      )}

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={onCancel} disabled={busy} className="flex-1 min-h-11 rounded-xl bg-white/5 text-sm font-semibold text-white hover:bg-white/10 cursor-pointer disabled:opacity-50">
          {isEn ? 'Cancel' : 'Vazgeç'}
        </button>
        <button type="button" onClick={submit} disabled={!canDelete} className="flex-1 min-h-11 rounded-xl bg-red-500 text-sm font-bold text-white hover:bg-red-500/90 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
          {busy ? (isEn ? 'Deleting…' : 'Siliniyor…') : (isEn ? 'Delete page' : 'Sayfayı sil')}
        </button>
      </div>
    </section>
  );
}
