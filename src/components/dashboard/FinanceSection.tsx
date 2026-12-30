import React, { useState } from "react";
import { trSinceDay } from '@/lib/tr-suffix';
import { trDay } from '@/lib/weekly-summary';
import { CashflowForecastCard } from '@/components/dashboard/CashflowForecastCard';
import { accountTypeLabel } from '@/lib/account-labels';
import { FinanceDataDTO } from "@/models/DashboardTypes";
import { Plus, Home, ShoppingCart, DollarSign, Wifi, CreditCard, Wallet, Activity, Tag, Repeat, Download, ArrowRightLeft, CalendarClock, BookOpen, Coins } from "lucide-react";
import { ExportPdfModal } from "@/components/ui/ExportPdfModal";
import { useTranslation } from "@/hooks/useTranslation";
import { formatCurrency } from "@/lib/i18n";
import { localizeCategoryName } from "@/lib/category-helpers";
import { getCategoryIcon } from "@/lib/category-icons";

interface FinanceSectionProps {
  data: FinanceDataDTO;
  isOverview?: boolean;
  onOpenSheet?: (type: string, payload?: unknown) => void;
  onShowAnalysis?: () => void;
  currentDate?: Date;
}

const TxnIcon = ({ title }: { title: string }) => {
  const tLow = title.toLowerCase();
  if (tLow.includes("kira") || tLow.includes("konut") || tLow.includes("rent")) return <Home size={18} />;
  if (tLow.includes("market") || tLow.includes("gıda") || tLow.includes("grocery") || tLow.includes("food")) return <ShoppingCart size={18} />;
  if (tLow.includes("maaş") || tLow.includes("gelir") || tLow.includes("salary") || tLow.includes("income")) return <DollarSign size={18} />;
  if (tLow.includes("fatura") || tLow.includes("internet") || tLow.includes("bill")) return <Wifi size={18} />;
  return <CreditCard size={18} />;
};

export function FinanceSection({ data, isOverview = true, onOpenSheet, onShowAnalysis, currentDate }: FinanceSectionProps) {
  const { locale, isAbroad: userAbroad } = useTranslation();
  const isEn = userAbroad || locale === 'en';
  const fmt = (val: number) => formatCurrency(val);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);

  // Filter transactions for Overview mode: only selected day and up to 2 previous days within the SAME month
  const displayedTransactions = React.useMemo(() => {
    let list = data.recentTransactions;
    if (isOverview) {
      const refDate = currentDate || new Date();
      const refYear = refDate.getFullYear();
      const refMonth = refDate.getMonth();
      const refDay = refDate.getDate();

      // Start from at most 2 days before the reference date, but never cross into the previous month (day >= 1)
      const startDay = Math.max(1, refDay - 2);
      const startDate = new Date(refYear, refMonth, startDay, 0, 0, 0, 0);
      const endDate = new Date(refYear, refMonth, refDay, 23, 59, 59, 999);

      list = data.recentTransactions.filter((txn) => {
        if (!txn.rawDate) return false;
        const txDate = new Date(txn.rawDate);
        return txDate >= startDate && txDate <= endDate;
      });
    }

    // Strictly sort newest first (latest transaction of the day first, down to oldest)
    return [...list].sort((a, b) => {
      const timeA = new Date(a.rawDate || a.date).getTime();
      const timeB = new Date(b.rawDate || b.date).getTime();
      if (!isNaN(timeA) && !isNaN(timeB) && timeB !== timeA) {
        return timeB - timeA;
      }
      const createA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const createB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (createA !== createB) {
        return createB - createA;
      }
      return b.id.localeCompare(a.id);
    });
  }, [data.recentTransactions, isOverview, currentDate]);

  // Group transactions by date
  const grouped = React.useMemo(() => {
    return displayedTransactions.reduce((acc, txn) => {
      const datePart = txn.date.split(',')[0].toUpperCase();
      if (!acc[datePart]) acc[datePart] = { txns: [], net: 0 };
      acc[datePart].txns.push(txn);
      if (txn.type === 'income' || txn.type === 'expense') {
        acc[datePart].net += txn.type === 'income' ? txn.amount : -txn.amount;
      }
      return acc;
    }, {} as Record<string, { txns: typeof data.recentTransactions, net: number }>);
  }, [displayedTransactions]);

  return (
    <div className={`flex flex-col gap-[var(--space-6)] w-full ${isOverview ? 'w-full' : 'max-w-[1600px]'} mx-auto animate-slide-up`}>
      
      {/* Title */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          <h2 className="text-hero text-white tracking-tight">{isEn ? "Financial Overview" : "Finansal Durum"}</h2>
          <button
            type="button"
            data-tour="finance-current-page"
            onClick={() => onOpenSheet && onOpenSheet('financePeriods')}
            aria-label={isEn ? "Current finance page, open pages" : "Güncel finans sayfası, sayfaları aç"}
            className="flex items-center gap-1.5 min-h-8 px-3 rounded-full border border-[var(--primary)]/30 bg-[var(--primary)]/10 text-xs font-semibold text-white hover:bg-[var(--primary)]/20 transition-colors cursor-pointer"
          >
            <BookOpen size={13} className="text-[var(--primary)]" />
            <span className="truncate max-w-[180px]">{data.currentPeriodName || (isEn ? "Current page" : "Güncel sayfa")}</span>
            {data.currentPeriodStartedAt && (
              <span className="font-normal text-[var(--on-surface-variant)] whitespace-nowrap">
                · {isEn ? `since ${new Date(data.currentPeriodStartedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : trSinceDay(trDay(new Date(data.currentPeriodStartedAt)))}
              </span>
            )}
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" data-tour="finance-pdf-btn" onClick={() => setIsPdfModalOpen(true)} aria-label={isEn ? "Download finance report as PDF" : "Finans raporunu PDF olarak indir"} title={isEn ? "Download PDF Report" : "PDF Raporu İndir"} className="min-h-11 min-w-11 flex items-center justify-center rounded-full bg-[#8ec13b]/15 border border-[#8ec13b]/20 text-white transition-colors hover:bg-[#8ec13b]/25">
            <Download size={17} className="text-white" />
          </button>
          {!isOverview && (
            <button type="button" data-tour="finance-analysis-btn" onClick={onShowAnalysis} aria-label={isEn ? "Detailed finance analysis" : "Detaylı finans analizi"} className="min-h-11 min-w-11 flex items-center justify-center rounded-full hover:bg-[rgba(255,255,255,0.1)] transition-colors text-[var(--primary)]">
              <Activity size={18} />
            </button>
          )}
        </div>
      </div>

      <div className={isOverview ? "flex flex-col gap-[var(--space-4)]" : "grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"}>
        {/* Left Side: Metrics, Management & Accounts */}
        <div className={isOverview ? "w-full flex flex-col gap-[var(--space-2)]" : "lg:col-span-5 xl:col-span-4 flex flex-col gap-4"}>
          {/* TOPLAM BAKIYE */}
          <div className="glass-card p-[var(--space-4)] flex flex-col justify-center">
            <div className="flex items-center justify-between">
              <span className="text-caption text-[var(--primary)]">{isEn ? "TOTAL BALANCE" : "TOPLAM BAKİYE"}</span>
              <div className="flex items-baseline gap-1">
                <span className="text-metric text-white">{fmt(data.totalBalance)}</span>
              </div>
            </div>
          </div>

          {/* GELIR / GIDER */}
          <div className="grid grid-cols-2 gap-[var(--space-2)]">
            <div className="glass-card p-[var(--space-3)] flex flex-col gap-1 min-w-0">
              <span className="text-caption text-[var(--on-surface-variant)]">{isEn ? "INCOME" : "GELİR"}</span>
              <span className="text-headline text-[var(--color-income)] whitespace-nowrap truncate">+{fmt(data.monthlyIncome)}</span>
            </div>
            <div className="glass-card p-[var(--space-3)] flex flex-col gap-1 min-w-0">
              <span className="text-caption text-[var(--on-surface-variant)]">{isEn ? "EXPENSE" : "GİDER"}</span>
              <span className="text-headline text-[var(--color-expense)] whitespace-nowrap truncate">-{fmt(data.monthlyExpense)}</span>
            </div>
          </div>

          {/* Management Buttons */}
          <div data-tour="finance-manage" className="grid w-full grid-cols-2 gap-2">
            <button onClick={() => onOpenSheet && onOpenSheet('manageAccounts')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              {isEn ? "Accounts" : "Hesaplar"} <Wallet size={16} className="text-[var(--on-surface-variant)]" />
            </button>
            <button onClick={() => onOpenSheet && onOpenSheet('transferAccounts')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-cyan-500/10 border border-cyan-500/20 transition-colors text-xs sm:text-sm font-medium text-cyan-300">
              {isEn ? "Transfer" : "Para Transferi"} <ArrowRightLeft size={16} className="text-cyan-400" />
            </button>
            <button onClick={() => onOpenSheet && onOpenSheet('categories')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              {isEn ? "Categories" : "Kategoriler"} <Tag size={16} className="text-[var(--on-surface-variant)]" />
            </button>
            <button data-tour="finance-debts" onClick={() => onOpenSheet && onOpenSheet('debts')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              {isEn ? "Debts" : "Borçlar"} <CreditCard size={16} className="text-[var(--on-surface-variant)]" />
            </button>
            <button onClick={() => onOpenSheet && onOpenSheet('subscriptions')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              {isEn ? "Subscriptions" : "Abonelikler"} <Repeat size={16} className="text-[var(--on-surface-variant)]" />
            </button>
            <button data-tour="finance-installments" onClick={() => onOpenSheet && onOpenSheet('installments')} className="glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              {isEn ? "Installments" : "Taksitler"} <CalendarClock size={16} className="text-[var(--on-surface-variant)]" />
            </button>
            <button data-tour="finance-pages" onClick={() => onOpenSheet && onOpenSheet('financePeriods')} className="col-span-2 glass-card min-h-11 px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 transition-colors text-xs sm:text-sm font-medium text-white">
              <span className="text-left">
                {isEn ? "Pages · Archive" : "Sayfalar · Arşiv"}
                {data.currentPeriodStartedAt && (
                  <span className="block text-[10px] font-normal text-[var(--on-surface-variant)]">
                    {isEn ? "Current page since " : "Güncel sayfa: "}{new Date(data.currentPeriodStartedAt).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                )}
              </span>
              <BookOpen size={16} className="text-[var(--on-surface-variant)]" />
            </button>
          </div>

          {/* Cash-flow forecast: warning on the overview, full 60-day list on the finance tab */}
          <CashflowForecastCard isEn={isEn} compact={isOverview} refreshKey={data} />

          {/* Accounts List on Desktop (when full view) */}
          {!isOverview && data.accounts && data.accounts.length > 0 && (
            <div className="glass-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-caption text-[var(--on-surface-variant)] uppercase tracking-wider">{isEn ? "MY ACCOUNTS" : "HESAPLARIM"} ({data.accounts.length})</span>
                <div className="flex items-center gap-3">
                  <button 
                    type="button"
                    onClick={() => onOpenSheet && onOpenSheet('transferAccounts')} 
                    className="text-xs text-cyan-400 hover:text-cyan-300 hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowRightLeft size={12} />
                    {isEn ? "Transfer" : "Transfer"}
                  </button>
                  <button 
                    type="button"
                    onClick={() => onOpenSheet && onOpenSheet('manageAccounts')} 
                    className="text-xs text-[var(--primary)] hover:underline font-semibold cursor-pointer"
                  >
                    {isEn ? "Manage" : "Yönet"}
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {data.accounts.map(acc => (
                  <button
                    type="button"
                    key={acc.id}
                    onClick={() => onOpenSheet && onOpenSheet('editAccount', acc)}
                    aria-label={isEn ? `Edit ${acc.name}` : `${acc.name} hesabını düzenle`}
                    className="w-full text-left flex items-center justify-between p-2.5 bg-white/[0.02] rounded-xl border border-white/5 hover:bg-white/[0.06] active:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0">
                        {acc.type === 'credit_card' ? <CreditCard size={15} /> : acc.type === 'gold' ? <Coins size={15} /> : <Wallet size={15} />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{acc.name}</p>
                        <p className="text-[10px] text-[var(--on-surface-variant)] truncate">
                          {accountTypeLabel(acc.type, isEn)}
                          {acc.gold && ` · ${acc.gold.grams.toLocaleString(isEn ? 'en-US' : 'tr-TR', { maximumFractionDigits: 3 })} g`}
                          {acc.include_in_total_balance === false && ` · ${isEn ? 'not in total' : 'toplamda yok'}`}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-white shrink-0 ml-2 whitespace-nowrap">{fmt(acc.balance)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Side: Transactions List */}
        <div className={isOverview ? "w-full mt-[var(--space-2)]" : "lg:col-span-7 xl:col-span-8 flex flex-col"}>
        <div className="flex items-center justify-between mb-[var(--space-3)]">
          <div className="flex items-center gap-[var(--space-2)]">
            <h3 className="text-caption text-[var(--on-surface-variant)]">{isEn ? "TRANSACTION HISTORY" : "İŞLEM GEÇMİŞİ"}</h3>
            <button 
              type="button"
              data-tour="finance-add-transaction"
              onClick={() => onOpenSheet && onOpenSheet('transaction')}
              aria-label={isEn ? "Add transaction" : "İşlem ekle"}
              title={isEn ? "Add Transaction" : "İşlem Ekle"}
              className="w-7 h-7 sm:w-6 sm:h-6 rounded-full border border-[var(--primary)] text-[var(--primary)] flex items-center justify-center hover:bg-[var(--primary)] hover:text-black transition-colors cursor-pointer"
            >
              <Plus size={14} />
            </button>
            <button 
              type="button"
              onClick={() => onOpenSheet && onOpenSheet('transferAccounts')}
              aria-label={isEn ? "Transfer between accounts" : "Hesaplar arası transfer"}
              title={isEn ? "Transfer Between Accounts" : "Hesaplar Arası Transfer"}
              className="w-7 h-7 sm:w-6 sm:h-6 rounded-full border border-cyan-500/30 text-cyan-400 flex items-center justify-center hover:bg-cyan-500/20 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <ArrowRightLeft size={12} />
            </button>
          </div>
          <span className="text-caption text-[var(--on-surface-variant)] uppercase">{new Intl.DateTimeFormat(isEn ? 'en-US' : 'tr-TR', { month: 'long', year: 'numeric' }).format(currentDate || new Date()).toLocaleUpperCase(isEn ? 'en-US' : 'tr-TR')}</span>
        </div>
        
        <div className="flex flex-col gap-[var(--space-4)]">
          {Object.entries(grouped).length === 0 ? (
            <div className="glass-card p-6 text-center text-sm text-[var(--on-surface-variant)]">
              {isOverview ? (isEn ? "No recent transactions found." : "Son günlere ait işlem kaydı bulunmuyor.") : (isEn ? "No transactions found for this period." : "Bu döneme ait işlem kaydı bulunmuyor.")}
            </div>
          ) : (
            Object.entries(grouped).map(([date, groupData]) => (
              <div key={date} className="flex flex-col gap-[var(--space-2)]">
                <div className="flex items-center justify-between px-1">
                  <span className="text-caption text-[var(--on-surface-variant)]">{date}</span>
                  <span className={`text-caption ${groupData.net > 0 ? 'text-[var(--color-income)]' : 'text-[var(--on-surface-variant)]'}`}>
                    {isEn ? "DAILY:" : "GÜNLÜK:"} {groupData.net > 0 ? '+' : ''}{fmt(groupData.net)}
                  </span>
                </div>
                <div className="flex flex-col gap-[var(--space-1)]">
                  {groupData.txns.map((txn) => {
                    const isIncome = txn.type === 'income' || (txn.type === 'debt_payment' && txn.flow === 'in');
                    const isTransfer = txn.type === 'transfer';
                    const matchedCat = data.categories?.find(c => c.id === txn.categoryId);
                    const catColor = txn.categoryColor || matchedCat?.color || (isIncome ? '#22c55e' : '#f97316');
                    const catIcon = txn.categoryIcon || matchedCat?.icon;

                    return (
                      <div 
                        key={txn.id} 
                        onClick={() => onOpenSheet && onOpenSheet('edit-transaction', txn)}
                        className="flex items-center justify-between gap-3 px-2 py-[var(--space-2)] hover:bg-[rgba(255,255,255,0.02)] rounded-[var(--radius-card)] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-[var(--space-3)] min-w-0">
                          <div 
                            className="w-12 h-12 rounded-[var(--radius-input)] flex items-center justify-center shrink-0 transition-colors"
                            style={{
                              backgroundColor: isTransfer ? 'var(--surface-container)' : `${catColor}1a`,
                              color: isTransfer ? 'var(--on-surface-variant)' : catColor,
                              border: isTransfer ? '1px solid rgba(255,255,255,0.05)' : `1px solid ${catColor}33`,
                              boxShadow: isTransfer ? undefined : `0 2px 10px ${catColor}14`
                            }}
                          >
                            {isTransfer ? <Wallet size={18} /> : getCategoryIcon(catIcon, 20, undefined, <TxnIcon title={txn.title} />)}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-body font-bold text-white break-words">{txn.title}</span>
                              {txn.source === 'voice' && (
                                <div className="flex items-center text-[var(--primary)]" title={isEn ? "Added via voice assistant" : "Sesli asistan ile eklendi"}>
                                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
                                </div>
                              )}
                            </div>
                            <span className="text-caption text-[var(--on-surface-variant)] tracking-normal mt-0.5 capitalize flex items-center gap-1">
                              {isTransfer ? `Transfer${txn.relatedAccountName ? ` → ${txn.relatedAccountName}` : ''}` : (localizeCategoryName(txn.category || '', isEn) || (isEn ? "Other" : "Diğer"))} 
                              {txn.accountName && (
                                  <>
                                    <span className="w-1 h-1 rounded-full bg-[var(--on-surface-variant)] opacity-50"></span>
                                    {txn.accountName}
                                  </>
                              )}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className={`text-headline whitespace-nowrap ${isTransfer ? 'text-[var(--on-surface-variant)]' : isIncome ? 'text-[var(--color-income)]' : 'text-[var(--color-expense)]'}`}>
                            {isTransfer ? '' : isIncome ? '+' : '-'}{fmt(txn.amount)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

      </div>
      </div>

      {!isOverview && <div className="h-24"></div>}
      <ExportPdfModal isOpen={isPdfModalOpen} onClose={() => setIsPdfModalOpen(false)} currentDate={currentDate} reportType="finance" />
    </div>
  );
}
