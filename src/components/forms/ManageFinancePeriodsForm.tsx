"use client";

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, Archive, BookOpen, FilePlus2, Wallet } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import { formatCurrency } from '@/lib/i18n';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { accountTypeLabel } from '@/lib/account-labels';
import { localizeCategoryName } from '@/lib/category-helpers';
import { defaultPeriodName } from '@/lib/finance-period-rules';
import {
  listFinancePeriodsAction,
  getFinancePeriodDetailAction,
  startNewFinancePeriodAction,
  type FinancePeriodSummary,
  type FinancePeriodDetail,
} from '@/actions/finance-periods';

/**
 * Finance pages: open a new page (archive everything so far and restart balances at 0)
 * and browse archived pages read-only.
 */
export function ManageFinancePeriodsForm({
  onClose,
  onStarted,
}: {
  onClose: () => void;
  onStarted: () => void; // a new page was opened: refresh and let the user enter new balances
}) {
  const { locale, isAbroad } = useTranslation();
  const isEn = isAbroad || locale === 'en';
  const fmt = (v: number) => formatCurrency(v, locale, isAbroad);
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

  const [loaded, setLoaded] = useState(false);
  const [periods, setPeriods] = useState<FinancePeriodSummary[]>([]);
  const [currentStartedAt, setCurrentStartedAt] = useState<string | null>(null);

  const [step, setStep] = useState<'list' | 'confirm' | 'detail'>('list');
  const [name, setName] = useState(() => defaultPeriodName(new Date(), isEn));
  const [isSaving, setIsSaving] = useState(false);
  const [detail, setDetail] = useState<FinancePeriodDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listFinancePeriodsAction().then((res) => {
      if (cancelled) return;
      if (res.success) {
        setPeriods(res.periods);
        setCurrentStartedAt(res.currentStartedAt);
      } else {
        toast.error(res.error || (isEn ? 'Could not load pages.' : 'Sayfalar yüklenemedi.'));
      }
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [isEn]);

  const openDetail = async (id: string) => {
    setLoadingDetailId(id);
    const res = await getFinancePeriodDetailAction(id);
    setLoadingDetailId(null);
    if (!res.success || !res.data) {
      toast.error(res.error || (isEn ? 'Could not open the page.' : 'Sayfa açılamadı.'));
      return;
    }
    setDetail(res.data);
    setStep('detail');
  };

  const startNewPage = async () => {
    setIsSaving(true);
    const res = await startNewFinancePeriodAction({ name });
    setIsSaving(false);
    if (!res.success) {
      toast.error(res.error || (isEn ? 'Could not open a new page.' : 'Yeni sayfa açılamadı.'));
      return;
    }
    toast.success(isEn
      ? `"${name}" archived. Enter your current balances to start the new page.`
      : `"${name}" arşivlendi. Yeni sayfaya başlamak için hesaplarının güncel bakiyelerini gir.`);
    onStarted();
  };

  if (step === 'detail' && detail) {
    return (
      <div className="flex flex-col gap-5 animate-fade-in">
        <button type="button" onClick={() => { setStep('list'); setDetail(null); }} className="self-start flex items-center gap-1.5 text-sm text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
          <ArrowLeft size={16} /> {isEn ? 'All pages' : 'Tüm sayfalar'}
        </button>

        <div>
          <h3 className="text-xl font-bold text-white">{detail.name}</h3>
          <p className="text-xs text-[var(--on-surface-variant)] mt-1">
            {detail.startedAt ? fmtDate(detail.startedAt) : (isEn ? 'Beginning' : 'Başlangıç')} – {fmtDate(detail.endedAt)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="glass-card p-3 flex flex-col gap-1 min-w-0">
            <span className="text-caption text-[var(--on-surface-variant)]">{isEn ? 'INCOME' : 'GELİR'}</span>
            <span className="text-base font-bold text-[var(--color-income)] whitespace-nowrap truncate">+{fmt(detail.totalIncome)}</span>
          </div>
          <div className="glass-card p-3 flex flex-col gap-1 min-w-0">
            <span className="text-caption text-[var(--on-surface-variant)]">{isEn ? 'EXPENSE' : 'GİDER'}</span>
            <span className="text-base font-bold text-[var(--color-expense)] whitespace-nowrap truncate">-{fmt(detail.totalExpense)}</span>
          </div>
        </div>

        {detail.closingAccounts.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Closing balances' : 'Kapanış bakiyeleri'}</span>
            {detail.closingAccounts.map((a) => (
              <div key={a.accountId} className="flex items-center justify-between gap-3 p-2.5 bg-white/[0.02] rounded-xl border border-white/5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Wallet size={15} className="text-[var(--primary)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{a.name}</p>
                    <p className="text-[10px] text-[var(--on-surface-variant)]">{accountTypeLabel(a.type, isEn)}</p>
                  </div>
                </div>
                <span className="text-xs font-bold text-white whitespace-nowrap">{fmt(a.balance)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-1">
          <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider mb-1">
            {isEn ? `Transactions (${detail.transactions.length})` : `İşlemler (${detail.transactions.length})`}
          </span>
          {detail.transactions.length === 0 && (
            <p className="text-sm text-[var(--on-surface-variant)] py-4 text-center">{isEn ? 'No transactions on this page.' : 'Bu sayfada işlem yok.'}</p>
          )}
          {detail.transactions.map((t) => {
            const isIncome = t.type === 'income' || (t.type === 'debt_payment' && t.flow === 'in');
            const isTransfer = t.type === 'transfer';
            return (
              <div key={t.id} className="flex items-center justify-between gap-3 py-2 border-b border-white/5 last:border-0">
                <div className="min-w-0">
                  <p className="text-sm text-white break-words">{t.title}</p>
                  <p className="text-[11px] text-[var(--on-surface-variant)]">
                    {[new Date(t.date).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }), t.category ? localizeCategoryName(t.category, isEn) : null, t.accountName].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className={`text-sm font-bold whitespace-nowrap shrink-0 ${isTransfer ? 'text-[var(--on-surface-variant)]' : isIncome ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'}`}>
                  {isTransfer ? '' : isIncome ? '+' : '-'}{fmt(t.amount)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (step === 'confirm') {
    return (
      <div className="flex flex-col gap-5 animate-fade-in">
        <button type="button" onClick={() => setStep('list')} className="self-start flex items-center gap-1.5 text-sm text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
          <ArrowLeft size={16} /> {isEn ? 'Back' : 'Geri'}
        </button>
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">
          <p className="font-bold mb-1">{isEn ? 'What happens' : 'Ne olacak?'}</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>{isEn ? 'All income and expenses so far move to the archived page below. Nothing is deleted.' : 'Bugüne kadarki tüm gelir ve giderlerin aşağıdaki arşiv sayfasına taşınır. Hiçbir kayıt silinmez.'}</li>
            <li>{isEn ? 'All account balances and credit card debts are set to 0. Their current values are saved on the archived page.' : 'Tüm hesap bakiyeleri ve kredi kartı borçları 0 olur. Şu anki değerleri arşiv sayfasına kaydedilir.'}</li>
            <li>{isEn ? 'Debts, subscriptions and installments keep running.' : 'Borçlar, abonelikler ve taksitler aynen devam eder.'}</li>
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Name of the page to archive' : 'Arşivlenecek sayfanın adı'}</label>
          <input
            type="text"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-3 px-4 text-body text-white focus:outline-none focus:border-[var(--inverse-primary)]"
          />
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={() => setStep('list')} className="flex-1 py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium cursor-pointer">
            {isEn ? 'Cancel' : 'Vazgeç'}
          </button>
          <button type="button" disabled={isSaving || !name.trim()} onClick={startNewPage} className="flex-[2] py-3 rounded-xl bg-[var(--primary)] text-black font-bold flex items-center justify-center cursor-pointer disabled:opacity-50">
            {isSaving ? <LoadingSpinner size="sm" /> : (isEn ? 'Archive and open new page' : 'Arşivle ve yeni sayfa aç')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 animate-fade-in">
      <div className="glass-card p-4 flex items-start gap-3">
        <BookOpen size={18} className="text-[var(--primary)] shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-white">{isEn ? 'Current page' : 'Güncel sayfa'}</p>
          <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">
            {!loaded ? '…' : currentStartedAt
              ? (isEn ? `Since ${fmtDate(currentStartedAt)}` : `${fmtDate(currentStartedAt)} tarihinden beri`)
              : (isEn ? 'All records since you started using DailyM' : "DailyM'i kullanmaya başladığından beri tüm kayıtlar")}
          </p>
        </div>
      </div>

      <button type="button" onClick={() => { setName(defaultPeriodName(new Date(), isEn)); setStep('confirm'); }} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--primary)] text-black font-bold cursor-pointer hover:brightness-105">
        <FilePlus2 size={18} /> {isEn ? 'Open a new page' : 'Yeni sayfa aç'}
      </button>

      <div className="flex flex-col gap-2">
        <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Archived pages' : 'Arşivlenmiş sayfalar'}</span>
        {!loaded && <div className="py-6 flex justify-center"><LoadingSpinner /></div>}
        {loaded && periods.length === 0 && (
          <p className="text-sm text-[var(--on-surface-variant)] py-4 text-center">
            {isEn ? 'No archived pages yet. When you open a new page, your current records appear here.' : 'Henüz arşivlenmiş sayfa yok. Yeni sayfa açtığında şimdiki kayıtların burada durur.'}
          </p>
        )}
        {periods.map((p) => (
          <button key={p.id} type="button" onClick={() => openDetail(p.id)} disabled={loadingDetailId !== null} className="w-full text-left glass-item p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-60">
            <div className="flex items-center gap-3 min-w-0">
              <Archive size={18} className="text-[var(--on-surface-variant)] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{p.name}</p>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  {(p.startedAt ? fmtDate(p.startedAt) : (isEn ? 'Beginning' : 'Başlangıç'))} – {fmtDate(p.endedAt)} · {isEn ? `${p.transactionCount} records` : `${p.transactionCount} kayıt`}
                </p>
              </div>
            </div>
            {loadingDetailId === p.id ? <LoadingSpinner size="sm" /> : (
              <div className="text-right shrink-0">
                <p className="text-xs font-bold text-[var(--color-income)] whitespace-nowrap">+{fmt(p.totalIncome)}</p>
                <p className="text-xs font-bold text-[var(--color-expense)] whitespace-nowrap">-{fmt(p.totalExpense)}</p>
              </div>
            )}
          </button>
        ))}
      </div>

      <button type="button" onClick={onClose} className="w-full py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium cursor-pointer">
        {isEn ? 'Close' : 'Kapat'}
      </button>
    </div>
  );
}
