"use client";

import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, Archive, BookOpen, CalendarClock, Check, CreditCard, FilePlus2, Pencil, Repeat, Search, Trash2, Wallet } from 'lucide-react';
import { DeletePagePanel } from '../ui/DeletePagePanel';
import type { PageDeleteMode } from '@/lib/page-delete-rules';
import { useTranslation } from '@/hooks/useTranslation';
import { formatCurrency } from '@/lib/i18n';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { accountTypeLabel } from '@/lib/account-labels';
import { localizeCategoryName } from '@/lib/category-helpers';
import { suggestPageNames } from '@/lib/page-names';
import { trDay } from '@/lib/weekly-summary';
import {
  listFinancePeriodsAction,
  getFinancePeriodDetailAction,
  getCarryOverOptionsAction,
  renameFinancePeriodAction,
  startNewFinancePeriodAction,
  deleteFinancePeriodAction,
  type CarryOverOptions,
  type FinancePeriodSummary,
  type FinancePeriodDetail,
} from '@/actions/finance-periods';

type Mode = 'keep' | 'reset' | 'custom';


const inputClass = "w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-3 px-4 text-body text-white focus:outline-none focus:border-[var(--inverse-primary)]";

/**
 * Finance pages: open a new page (archive the records so far; choose which balances, subscriptions and
 * installments carry over) and browse archived pages read-only.
 */
export function ManageFinancePeriodsForm({
  onClose,
  onStarted,
  onChanged,
}: {
  onClose: () => void;
  onStarted: (needsBalances: boolean) => void; // a new page was opened; true when some balances were reset
  onChanged?: () => void; // a page was deleted; the wallet may now show other records
}) {
  const { locale, isAbroad } = useTranslation();
  const isEn = isAbroad || locale === 'en';
  const fmt = (v: number) => formatCurrency(v, locale, isAbroad);
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

  const [loaded, setLoaded] = useState(false);
  const [periods, setPeriods] = useState<FinancePeriodSummary[]>([]);
  const [currentStartedAt, setCurrentStartedAt] = useState<string | null>(null);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);

  const [step, setStep] = useState<'list' | 'confirm' | 'detail'>('list');
  const [name, setName] = useState('');
  const [nextName, setNextName] = useState('');
  const [mode, setMode] = useState<Mode>('keep');
  const [options, setOptions] = useState<CarryOverOptions | null>(null);
  const [resetIds, setResetIds] = useState<Set<string>>(new Set());
  const [stopSubIds, setStopSubIds] = useState<Set<string>>(new Set());
  const [stopPlanIds, setStopPlanIds] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);

  const [detail, setDetail] = useState<FinancePeriodDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(false);

  const load = React.useCallback(async () => {
    const res = await listFinancePeriodsAction();
    if (res.success) {
      setPeriods(res.periods);
      setCurrentStartedAt(res.currentStartedAt);
      setCurrentName(res.currentName);
    } else {
      toast.error(res.error || (isEn ? 'Could not load pages.' : 'Sayfalar yüklenemedi.'));
    }
    setLoaded(true);
  }, [isEn]);

  useEffect(() => {
    let cancelled = false;
    listFinancePeriodsAction().then((res) => {
      if (cancelled) return;
      if (res.success) {
        setPeriods(res.periods);
        setCurrentStartedAt(res.currentStartedAt);
        setCurrentName(res.currentName);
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
    setTxFilter('all');
    setQuery('');
    setDeleting(false);
    setStep('detail');
  };

  // The page that takes over a deleted page's dates: the next archived one (list is newest first), else the current.
  const followingName = (id: string) => {
    const i = periods.findIndex((p) => p.id === id);
    return i > 0 ? periods[i - 1].name : (currentName || (isEn ? 'Current page' : 'Güncel sayfa'));
  };

  const deletePage = async (mode: PageDeleteMode) => {
    if (!detail) return false;
    const next = followingName(detail.id);
    const res = await deleteFinancePeriodAction(detail.id, mode);
    if (!res.success) {
      toast.error(res.error || (isEn ? 'Could not delete the page.' : 'Sayfa silinemedi.'));
      return false;
    }
    toast.success(mode === 'purge'
      ? (isEn ? `"${detail.name}" and ${res.deleted ?? 0} transaction(s) deleted.` : `"${detail.name}" ve ${res.deleted ?? 0} işlem silindi.`)
      : (isEn ? `"${detail.name}" deleted. Its transactions are now in "${next}".` : `"${detail.name}" silindi. İşlemleri artık "${next}" sayfasında.`));
    setDeleting(false);
    setDetail(null);
    setStep('list');
    await load();
    onChanged?.();
    return true;
  };

  const openConfirm = async () => {
    const names = suggestPageNames(trDay(new Date()), isEn);
    setName(currentName || names.closing);
    setNextName(names.next);
    setMode('keep');
    setResetIds(new Set());
    setStopSubIds(new Set());
    setStopPlanIds(new Set());
    setStep('confirm');
    const res = await getCarryOverOptionsAction();
    if (res.success && res.data) setOptions(res.data);
    else toast.error(res.error || (isEn ? 'Could not load accounts.' : 'Hesaplar yüklenemedi.'));
  };

  const saveRename = async () => {
    if (!renaming) return;
    const res = await renameFinancePeriodAction(renaming.id, renaming.value);
    if (!res.success) return toast.error(res.error || 'Hata');
    setRenaming(null);
    if (detail && renaming.id === detail.id) setDetail({ ...detail, name: renaming.value.trim() });
    await load();
  };

  // What will actually happen for each mode.
  const plan = useMemo(() => {
    const all = options?.accounts ?? [];
    if (mode === 'keep') return { reset: [] as string[], subs: [] as string[], plans: [] as string[] };
    if (mode === 'reset') return { reset: all.map((a) => a.id), subs: (options?.subscriptions ?? []).map((s) => s.id), plans: (options?.installments ?? []).map((p) => p.id) };
    return { reset: [...resetIds], subs: [...stopSubIds], plans: [...stopPlanIds] };
  }, [mode, options, resetIds, stopSubIds, stopPlanIds]);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    setter(next);
  };

  const startNewPage = async () => {
    setIsSaving(true);
    const res = await startNewFinancePeriodAction({
      name,
      nextName,
      resetAccountIds: plan.reset,
      stopSubscriptionIds: plan.subs,
      stopInstallmentIds: plan.plans,
    });
    setIsSaving(false);
    if (!res.success) {
      toast.error(res.error || (isEn ? 'Could not open a new page.' : 'Yeni sayfa açılamadı.'));
      return;
    }
    const resetCount = res.resetCount ?? 0;
    toast.success(isEn
      ? `"${name}" archived, "${nextName || 'new page'}" opened.${resetCount ? ' Enter the balances you reset.' : ''}`
      : `"${name}" arşivlendi, "${nextName || 'yeni sayfa'}" açıldı.${resetCount ? ' Sıfırlanan hesapların güncel bakiyelerini gir.' : ''}`);
    onStarted(resetCount > 0);
  };

  // ── archived page ──
  if (step === 'detail' && detail) {
    const q = query.trim().toLocaleLowerCase('tr');
    const isIncomeTx = (t: FinancePeriodDetail['transactions'][number]) => t.type === 'income' || (t.type === 'debt_payment' && t.flow === 'in');
    const txs = detail.transactions.filter((t) => {
      if (txFilter === 'income' && t.type !== 'income') return false;
      if (txFilter === 'expense' && t.type !== 'expense') return false;
      if (!q) return true;
      return [t.title, t.category, t.accountName].some((v) => (v || '').toLocaleLowerCase('tr').includes(q));
    });
    const byCategory = new Map<string, number>();
    for (const t of detail.transactions) if (t.type === 'expense') byCategory.set(t.category || (isEn ? 'Other' : 'Diğer'), (byCategory.get(t.category || (isEn ? 'Other' : 'Diğer')) || 0) + t.amount);
    const topCats = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxCat = topCats[0]?.[1] || 1;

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
          {renaming?.id === detail.id ? (
            <div className="flex gap-2">
              <input autoFocus value={renaming.value} maxLength={60} onChange={(e) => setRenaming({ id: detail.id, value: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveRename()} className={inputClass} />
              <button type="button" onClick={saveRename} aria-label={isEn ? 'Save name' : 'Adı kaydet'} className="min-w-11 rounded-xl bg-[var(--primary)] text-black flex items-center justify-center cursor-pointer"><Check size={18} /></button>
            </div>
          ) : (
            <button type="button" onClick={() => setRenaming({ id: detail.id, value: detail.name })} className="flex items-center gap-2 text-left cursor-pointer group">
              <h3 className="text-xl font-bold text-white">{detail.name}</h3>
              <Pencil size={14} className="text-[var(--on-surface-variant)] group-hover:text-white" />
            </button>
          )}
          <p className="text-xs text-[var(--on-surface-variant)] mt-1">
            {detail.startedAt ? fmtDate(detail.startedAt) : (isEn ? 'Beginning' : 'Başlangıç')} – {fmtDate(detail.endedAt)}
            {' · '}{isEn ? 'Archived, read-only' : 'Arşiv, sadece görüntüleme'}
          </p>
          {(detail.nextName || detail.resetAccountIds.length > 0 || detail.stoppedSubscriptionCount + detail.stoppedInstallmentCount > 0) && (
            <p className="text-[11px] text-[var(--on-surface-variant)] mt-1">
              {[
                detail.nextName ? (isEn ? `Followed by "${detail.nextName}"` : `Sonraki sayfa: "${detail.nextName}"`) : null,
                isEn ? `${detail.resetAccountIds.length} account(s) reset` : `${detail.resetAccountIds.length} hesap sıfırlandı`,
                detail.stoppedSubscriptionCount ? (isEn ? `${detail.stoppedSubscriptionCount} subscription(s) stopped` : `${detail.stoppedSubscriptionCount} abonelik durduruldu`) : null,
                detail.stoppedInstallmentCount ? (isEn ? `${detail.stoppedInstallmentCount} installment(s) stopped` : `${detail.stoppedInstallmentCount} taksit durduruldu`) : null,
              ].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>

        {deleting && (
          <DeletePagePanel
            isEn={isEn}
            pageName={detail.name}
            nextName={followingName(detail.id)}
            recordCount={detail.transactionCount}
            recordsLabel={isEn ? `${detail.transactionCount} transaction(s)` : `${detail.transactionCount} işlem`}
            note={isEn ? 'Account balances do not change.' : 'Hesap bakiyeleri değişmez.'}
            onCancel={() => setDeleting(false)}
            onDelete={deletePage}
          />
        )}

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

        {topCats.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Where the money went' : 'Para nereye gitti'}</span>
            {topCats.map(([cat, total]) => (
              <button key={cat} type="button" onClick={() => { setTxFilter('expense'); setQuery(cat); }} className="flex flex-col gap-1 text-left cursor-pointer">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-white truncate">{localizeCategoryName(cat, isEn)}</span>
                  <span className="text-[var(--on-surface-variant)] whitespace-nowrap">{fmt(total)} · %{Math.round((total / (detail.totalExpense || 1)) * 100)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/5 overflow-hidden"><div className="h-full rounded-full bg-[var(--color-expense)]/70" style={{ width: `${(total / maxCat) * 100}%` }} /></div>
              </button>
            ))}
          </div>
        )}

        {detail.closingAccounts.length > 0 && (
          <details className="flex flex-col gap-2">
            <summary className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider cursor-pointer">{isEn ? `Closing balances (${detail.closingAccounts.length})` : `Kapanış bakiyeleri (${detail.closingAccounts.length})`}</summary>
            <div className="flex flex-col gap-2 mt-2">
              {detail.closingAccounts.map((a) => (
                <div key={a.accountId} className="flex items-center justify-between gap-3 p-2.5 bg-white/[0.02] rounded-xl border border-white/5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Wallet size={15} className="text-[var(--primary)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{a.name}</p>
                      <p className="text-[10px] text-[var(--on-surface-variant)]">
                        {accountTypeLabel(a.type, isEn)}
                        {' · '}{detail.resetAccountIds.includes(a.accountId) ? (isEn ? 'reset' : 'sıfırlandı') : (isEn ? 'carried over' : 'devam etti')}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white whitespace-nowrap">{a.currentDebt !== null ? `-${fmt(a.currentDebt)}` : fmt(a.balance)}</span>
                </div>
              ))}
            </div>
          </details>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex gap-1.5">
            {(['all', 'income', 'expense'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setTxFilter(f)} className={`flex-1 min-h-9 rounded-lg text-xs font-medium cursor-pointer ${txFilter === f ? 'bg-[var(--primary)] text-black' : 'bg-white/5 text-white hover:bg-white/10'}`}>
                {f === 'all' ? (isEn ? 'All' : 'Tümü') : f === 'income' ? (isEn ? 'Income' : 'Gelir') : (isEn ? 'Expense' : 'Gider')}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--on-surface-variant)]" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={isEn ? 'Search description, category, account' : 'Açıklama, kategori, hesap ara'} className="w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-2.5 pl-9 pr-3 text-sm text-white focus:outline-none focus:border-[var(--inverse-primary)]" />
          </div>
          <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider mt-1">
            {isEn ? `Transactions (${txs.length})` : `İşlemler (${txs.length})`}
          </span>
          {txs.length === 0 && (
            <p className="text-sm text-[var(--on-surface-variant)] py-4 text-center">{isEn ? 'Nothing matches.' : 'Eşleşen işlem yok.'}</p>
          )}
          {txs.map((t) => {
            const isIncome = isIncomeTx(t);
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

  // ── open a new page ──
  if (step === 'confirm') {
    const modes: { id: Mode; title: string; text: string }[] = [
      { id: 'keep', title: isEn ? 'Keep balances' : 'Bakiyeler devam etsin', text: isEn ? 'Only the income/expense list starts empty. Accounts, card debts, subscriptions and installments stay as they are.' : 'Sadece gelir-gider listesi boş başlar. Hesap bakiyeleri, kart borçları, abonelik ve taksitler olduğu gibi kalır.' },
      { id: 'reset', title: isEn ? 'Start from scratch' : 'Her şeyi baştan kur', text: isEn ? 'All balances and card debts become 0; all subscriptions and installments stop. You enter everything again.' : 'Tüm bakiyeler ve kart borçları 0 olur, tüm abonelik ve taksitler durur. Her şeyi yeniden girersin.' },
      { id: 'custom', title: isEn ? 'Let me choose' : 'Kendim seçeyim', text: isEn ? 'Pick which accounts restart at 0 and which subscriptions and installments stop.' : 'Hangi hesapların sıfırlanacağını, hangi abonelik ve taksitlerin duracağını tek tek seç.' },
    ];
    const resetCount = plan.reset.length;
    const accounts = options?.accounts ?? [];

    const row = (key: string, checked: boolean, onClick: () => void, icon: React.ReactNode, title: string, sub: string, right: string, onLabel: string, offLabel: string) => (
      <button key={key} type="button" onClick={onClick} className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${checked ? 'border-amber-400/40 bg-amber-400/10' : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          {icon}
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{title}</p>
            <p className="text-[10px] text-[var(--on-surface-variant)] truncate">{sub} · {right}</p>
          </div>
        </div>
        <span className={`shrink-0 text-[10px] font-bold px-2 py-1 rounded-full ${checked ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}>{checked ? onLabel : offLabel}</span>
      </button>
    );

    return (
      <div className="flex flex-col gap-5 animate-fade-in">
        <button type="button" onClick={() => setStep('list')} className="self-start flex items-center gap-1.5 text-sm text-[var(--on-surface-variant)] hover:text-white cursor-pointer">
          <ArrowLeft size={16} /> {isEn ? 'Back' : 'Geri'}
        </button>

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
          {modes.map((m) => (
            <button key={m.id} type="button" onClick={() => setMode(m.id)} className={`w-full text-left p-3 rounded-xl border cursor-pointer transition-colors ${mode === m.id ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
              <div className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${mode === m.id ? 'border-[var(--primary)] bg-[var(--primary)]' : 'border-white/30'}`} />
                <span className="text-sm font-bold text-white">{m.title}</span>
              </div>
              <p className="text-[11px] leading-4 text-[var(--on-surface-variant)] mt-1 pl-6">{m.text}</p>
            </button>
          ))}
        </div>

        {mode === 'custom' && (
          !options ? <div className="py-4 flex justify-center"><LoadingSpinner /></div> : (
            <div className="flex flex-col gap-4">
              {accounts.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Accounts' : 'Hesaplar'}</span>
                    <button type="button" onClick={() => setResetIds(resetIds.size === accounts.length ? new Set() : new Set(accounts.map((a) => a.id)))} className="text-[11px] text-[var(--primary)] cursor-pointer">
                      {resetIds.size === accounts.length ? (isEn ? 'Keep all' : 'Hepsi devam') : (isEn ? 'Reset all' : 'Hepsini sıfırla')}
                    </button>
                  </div>
                  {accounts.map((a) => row(
                    `a-${a.id}`, resetIds.has(a.id), () => toggle(resetIds, setResetIds, a.id),
                    a.isCard ? <CreditCard size={15} className="text-[var(--primary)] shrink-0" /> : <Wallet size={15} className="text-[var(--primary)] shrink-0" />,
                    a.name, accountTypeLabel(a.type, isEn), a.isCard ? `${isEn ? 'debt' : 'borç'} ${fmt(a.amount)}` : fmt(a.amount),
                    isEn ? 'Reset to 0' : '0 olsun', isEn ? 'Keep' : 'Devam',
                  ))}
                </div>
              )}
              {options.subscriptions.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Subscriptions' : 'Abonelikler'}</span>
                  {options.subscriptions.map((s) => row(
                    `s-${s.id}`, stopSubIds.has(s.id), () => toggle(stopSubIds, setStopSubIds, s.id),
                    <Repeat size={15} className="text-[var(--primary)] shrink-0" />,
                    s.name, isEn ? `every month on day ${s.detail}` : `her ay ${s.detail}. gün`, fmt(s.amount),
                    isEn ? 'Stop' : 'Dursun', isEn ? 'Keep' : 'Devam',
                  ))}
                </div>
              )}
              {options.installments.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? 'Installments' : 'Taksitler'}</span>
                  {options.installments.map((p) => row(
                    `p-${p.id}`, stopPlanIds.has(p.id), () => toggle(stopPlanIds, setStopPlanIds, p.id),
                    <CalendarClock size={15} className="text-[var(--primary)] shrink-0" />,
                    p.name, isEn ? `${p.detail} paid` : `${p.detail} ödendi`, `${isEn ? 'left' : 'kalan'} ${fmt(p.amount)}`,
                    isEn ? 'Stop' : 'Dursun', isEn ? 'Keep' : 'Devam',
                  ))}
                </div>
              )}
            </div>
          )
        )}

        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-5 text-amber-100">
          <p className="font-bold mb-1 text-sm">{isEn ? 'Summary' : 'Özet'}</p>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>{isEn ? 'All income and expenses so far move to the archived page. Nothing is deleted; you can open it any time.' : 'Bugüne kadarki tüm gelir-giderler arşiv sayfasına geçer. Hiçbir kayıt silinmez, istediğin zaman açabilirsin.'}</li>
            <li>{resetCount === 0
              ? (isEn ? 'All balances and card debts carry over.' : 'Tüm bakiyeler ve kart borçları aynen devam eder.')
              : (isEn ? `${resetCount} account(s) restart at 0; their current values are saved on the archived page.` : `${resetCount} hesap 0'dan başlar; şimdiki değerleri arşiv sayfasına kaydedilir.`)}</li>
            {(plan.subs.length > 0 || plan.plans.length > 0) && (
              <li>{isEn ? `${plan.subs.length} subscription(s) and ${plan.plans.length} installment(s) stop.` : `${plan.subs.length} abonelik ve ${plan.plans.length} taksit durur.`}</li>
            )}
            <li>{isEn ? 'Debts stay as they are.' : 'Borç ve alacaklar aynen kalır.'}</li>
          </ul>
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={() => setStep('list')} className="flex-1 py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium cursor-pointer">
            {isEn ? 'Cancel' : 'Vazgeç'}
          </button>
          <button type="button" disabled={isSaving || !name.trim() || !nextName.trim() || (mode !== 'keep' && !options)} onClick={startNewPage} className="flex-[2] py-3 rounded-xl bg-[var(--primary)] text-black font-bold flex items-center justify-center cursor-pointer disabled:opacity-50">
            {isSaving ? <LoadingSpinner size="sm" /> : (isEn ? 'Archive and open new page' : 'Arşivle ve yeni sayfa aç')}
          </button>
        </div>
      </div>
    );
  }

  // ── list ──
  return (
    <div className="flex flex-col gap-5 animate-fade-in">
      <div className="glass-card p-4 flex items-start gap-3 border border-[var(--primary)]/30">
        <BookOpen size={18} className="text-[var(--primary)] shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-[var(--primary)] uppercase tracking-wider">{isEn ? 'You are on' : 'Şu an buradasın'}</p>
          {renaming?.id === 'current' ? (
            <div className="flex gap-2 mt-1">
              <input autoFocus value={renaming.value} maxLength={60} onChange={(e) => setRenaming({ id: 'current', value: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveRename()} className={inputClass} />
              <button type="button" onClick={saveRename} aria-label={isEn ? 'Save name' : 'Adı kaydet'} className="min-w-11 rounded-xl bg-[var(--primary)] text-black flex items-center justify-center cursor-pointer"><Check size={18} /></button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <p className="text-lg font-bold text-white truncate">{currentName || (isEn ? 'Current page' : 'Güncel sayfa')}</p>
              <button type="button" onClick={() => setRenaming({ id: 'current', value: currentName || '' })} aria-label={isEn ? 'Rename current page' : 'Güncel sayfanın adını değiştir'} className="min-h-9 min-w-9 flex items-center justify-center rounded-full text-[var(--on-surface-variant)] hover:text-white hover:bg-white/10 cursor-pointer"><Pencil size={14} /></button>
            </div>
          )}
          <p className="text-xs text-[var(--on-surface-variant)] mt-0.5">
            {!loaded ? '…' : currentStartedAt
              ? (isEn ? `Since ${fmtDate(currentStartedAt)}` : `${fmtDate(currentStartedAt)} tarihinden beri`)
              : (isEn ? 'All records since you started using DailyM' : "DailyM'i kullanmaya başladığından beri tüm kayıtlar")}
          </p>
        </div>
      </div>

      <button type="button" onClick={openConfirm} className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--primary)] text-black font-bold cursor-pointer hover:brightness-105">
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
