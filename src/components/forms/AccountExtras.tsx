'use client';

import React, { useEffect, useState } from 'react';
import { getGoldPriceAction } from '@/actions/finance';
import { goldValue, parseGrams } from '@/lib/gold-price-rules';

/** "Count this account in the total balance" switch, shared by the add and edit account forms. */
export function IncludeInTotalToggle({ checked, onChange, isEn }: { checked: boolean; onChange: (v: boolean) => void; isEn: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 rounded-2xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.03)] px-4 py-3 text-left cursor-pointer">
      <span className="flex flex-col gap-0.5 min-w-0">
        <span className="text-body text-white">{isEn ? 'Count in total balance' : 'Toplam bakiyeye dahil et'}</span>
        <span className="text-[11px] leading-4 text-[var(--on-surface-variant)]">
          {checked
            ? (isEn ? 'This account adds to TOTAL BALANCE.' : 'Bu hesap TOPLAM BAKİYE\'ye eklenir.')
            : (isEn ? 'Shown in your accounts, left out of TOTAL BALANCE.' : 'Hesaplarında görünür, TOPLAM BAKİYE\'ye eklenmez.')}
        </span>
      </span>
      <span className={`w-11 h-6 shrink-0 rounded-full p-0.5 transition-colors ${checked ? 'bg-[var(--primary)]' : 'bg-white/15'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

/** Grams input for a gold account, with its TL value at today's gram gold buy price. */
export function GoldGramsField({ grams, onChange, isEn }: { grams: string; onChange: (v: string) => void; isEn: boolean }) {
  const [price, setPrice] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    getGoldPriceAction().then((res) => { if (!cancelled) setPrice(res.success && res.price ? res.price : null); }).catch(() => { if (!cancelled) setPrice(null); });
    return () => { cancelled = true; };
  }, []);

  const parsed = parseGrams(grams);
  const tl = (n: number) => n.toLocaleString(isEn ? 'en-US' : 'tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });

  return (
    <div className="flex flex-col gap-2 animate-fade-in">
      <label className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">
        {isEn ? 'Gold held' : 'Altın miktarı'}
      </label>
      <div className="relative">
        <input
          type="text"
          inputMode="decimal"
          required
          value={grams}
          onChange={(e) => onChange(e.target.value)}
          placeholder={isEn ? 'e.g. 12.5' : 'Örn: 12,5'}
          className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-2xl py-4 pl-4 pr-14 text-[var(--font-headline)] font-semibold text-white focus:outline-none focus:border-[var(--primary)] focus:bg-[rgba(255,255,255,0.05)] transition-all"
        />
        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-body font-medium text-[var(--on-surface-variant)]">{isEn ? 'g' : 'gram'}</span>
      </div>
      <p className="text-[11px] leading-4 text-[var(--on-surface-variant)]">
        {price === undefined
          ? (isEn ? 'Getting the gram gold price…' : 'Gram altın fiyatı alınıyor…')
          : price === null
            ? (isEn ? 'Could not get the gold price right now; the value updates once it is back.' : 'Altın fiyatı şu an alınamadı; fiyat gelince değer kendiliğinden güncellenir.')
            : <>
                {isEn ? 'Gram gold buy price' : 'Gram altın alış'} {tl(price)}
                {parsed !== null && <> · <span className="font-semibold text-white">{isEn ? 'Value' : 'Değeri'} {tl(goldValue(parsed, price))}</span></>}
              </>}
      </p>
      <p className="text-[11px] leading-4 text-[var(--on-surface-variant)]">
        {isEn
          ? 'The value follows the gold price on its own. When you buy or sell gold, update the grams here; no transactions are entered on this account.'
          : 'Değer altın fiyatıyla kendiliğinden güncellenir. Altın alıp sattığında buradaki gramı değiştir; bu hesaba gelir-gider girilmez.'}
      </p>
    </div>
  );
}
