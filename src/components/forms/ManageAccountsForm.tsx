import React from 'react';
import { Wallet, CreditCard, Building2, Plus, Edit2, ArrowRightLeft, Coins } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import { formatCurrency } from '@/lib/i18n';
import { accountTypeLabel } from '@/lib/account-labels';

const AccountIcon = ({ type }: { type: string }) => {
  switch (type) {
    case "cash": return <Wallet size={18} />;
    case "credit":
    case "credit_card": return <CreditCard size={18} />;
    case "bank":
    case "bank_account":
    case "debit_card": return <Building2 size={18} />;
    case "gold": return <Coins size={18} />;
    default: return <Wallet size={18} />;
  }
};

export function ManageAccountsForm({ 
  onClose, 
  onOpenAdd,
  onOpenTransfer,
  onOpenEdit,
  accounts 
}: { 
  onClose: () => void,
  onOpenAdd: () => void,
  onOpenTransfer?: () => void,
  onOpenEdit: (id: string) => void,
  accounts: { id: string; name: string; balance: number; type: string; include_in_total_balance?: boolean; gold?: { grams: number; price: number | null } }[] 
}) {
  const { locale, isAbroad } = useTranslation();
  const isEn = isAbroad || locale === 'en';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div className="text-body text-[var(--on-surface-variant)]">
          {isEn ? 'Manage your existing accounts.' : 'Mevcut hesaplarınızı yönetin.'}
        </div>
        <div className="flex gap-2">
          {onOpenTransfer && <button type="button" onClick={onOpenTransfer} className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white hover:bg-white/5">
            <ArrowRightLeft size={16} /> {isEn ? 'Transfer' : 'Transfer'}
          </button>}
          <button type="button" onClick={onOpenAdd} className="flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 font-medium text-black hover:bg-[var(--primary-hover)]">
            <Plus size={16} /> {isEn ? 'Add New' : 'Yeni Ekle'}
          </button>
        </div>
      </div>
      
      <div className="flex flex-col gap-3">
        {accounts.length === 0 ? (
          <div className="text-center py-8 text-[var(--on-surface-variant)]">
            {isEn ? 'You have not added any accounts yet.' : 'Henüz hiç hesap eklemediniz.'}
          </div>
        ) : (
          accounts.map((acc) => (
            <button
              type="button"
              key={acc.id}
              onClick={() => onOpenEdit(acc.id)}
              aria-label={isEn ? `Edit ${acc.name} account` : `${acc.name} hesabını düzenle`}
              className="group relative w-full text-left flex min-h-[72px] items-center justify-between gap-3 glass-item px-3 py-3 sm:px-5 sm:py-4 hover:bg-white/[0.06] active:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                <div className="h-10 w-10 shrink-0 rounded-full bg-[rgba(255,255,255,0.08)] flex items-center justify-center text-[var(--on-surface-variant)]">
                  <AccountIcon type={acc.type} />
                </div>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium sm:text-body text-white">{acc.name}</span>
                  <span className="block truncate text-[11px] text-[var(--on-surface-variant)]">
                    {accountTypeLabel(acc.type, isEn)}
                    {acc.gold && ` · ${acc.gold.grams.toLocaleString(isEn ? 'en-US' : 'tr-TR', { maximumFractionDigits: 3 })} g`}
                    {acc.include_in_total_balance === false && ` · ${isEn ? 'not in total' : 'toplamda yok'}`}
                  </span>
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <span className="text-sm font-bold sm:text-body whitespace-nowrap">{formatCurrency(acc.balance, locale, isAbroad)}</span>
                <span aria-hidden="true" className="min-h-9 min-w-9 flex items-center justify-center rounded-full bg-[rgba(255,255,255,0.08)] group-hover:bg-[rgba(255,255,255,0.2)] transition-colors text-white">
                  <Edit2 size={14} />
                </span>
              </div>
            </button>
          ))
        )}
      </div>

      <div className="mt-2">
        <button type="button" onClick={onClose} className="w-full py-3 rounded-xl bg-[rgba(255,255,255,0.05)] hover:bg-[rgba(255,255,255,0.1)] text-white font-medium transition-colors">
          {isEn ? 'Close' : 'Kapat'}
        </button>
      </div>
    </div>
  );
}
