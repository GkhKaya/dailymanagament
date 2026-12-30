"use client";

import React, { useState } from "react";
import { ArrowRight, BookOpen, Check, CreditCard, Plus, Trash2, Wallet, X } from "lucide-react";
import toast from "react-hot-toast";
import { AddAccountForm } from "@/components/forms/AddAccountForm";
import { ManageSubscriptionsForm } from "@/components/forms/ManageSubscriptionsForm";
import { ManageDebtsForm } from "@/components/forms/ManageDebtsForm";
import { deleteAccountAction, updateAccountAction } from "@/actions/finance";
import { completePageSetupAction } from "@/actions/finance-periods";
import { accountTypeLabel } from "@/lib/account-labels";
import { getCurrencySymbol } from "@/lib/i18n";
import type { FinanceDataDTO } from "@/models/DashboardTypes";

type Account = FinanceDataDTO["accounts"][number];

const valueOf = (acc: Account) => (acc.type === "credit_card" ? acc.credit_card_details?.current_debt ?? 0 : acc.balance);
const parseAmount = (text: string) => {
  const n = Number(text.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/**
 * Shown over the dashboard when a new wallet page was opened with accounts reset ("Baştan kur"):
 * like the first-run setup, it asks for the page's starting balances, new accounts, subscriptions and debts.
 */
export function PageSetupScreen({ data, isEn, onRefresh }: { data: FinanceDataDTO; isEn: boolean; onRefresh: () => void }) {
  // Gold accounts follow the gram price, so there is no starting balance to type for them.
  const moneyAccounts = data.accounts.filter((acc) => acc.type !== "gold");
  const [step, setStep] = useState<"accounts" | "extras">("accounts");
  const [values, setValues] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(moneyAccounts.length === 0);
  const [saving, setSaving] = useState(false);
  const currency = getCurrencySymbol(isEn ? "en" : "tr", isEn);
  const pageName = data.currentPeriodName || (isEn ? "New page" : "Yeni sayfa");

  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const textFor = (acc: Account) => values[acc.id] ?? String(valueOf(acc) || "");
  const limitOf = (acc: Account) => acc.credit_card_details?.total_limit ?? 0;
  const limitText = (acc: Account) => values[`${acc.id}:limit`] ?? String(limitOf(acc) || "");
  const limitFor = (acc: Account) => parseAmount(limitText(acc) || "0");

  const removeAccount = async (acc: Account) => {
    if (confirmRemove !== acc.id) { setConfirmRemove(acc.id); return; }
    setSaving(true);
    const res = await deleteAccountAction(acc.id);
    setSaving(false);
    setConfirmRemove(null);
    if (!res.success) { toast.error(res.error || (isEn ? "Could not remove." : "Kaldırılamadı.")); return; }
    toast.success(isEn ? `${acc.name} removed.` : `${acc.name} kaldırıldı.`);
    onRefresh();
  };

  const saveBalances = async () => {
    const changed = moneyAccounts.filter((acc) => {
      const v = parseAmount(textFor(acc) || "0");
      const limitChanged = acc.type === "credit_card" && limitFor(acc) !== limitOf(acc);
      return v !== null && (v !== valueOf(acc) || limitChanged);
    });
    if (moneyAccounts.some((acc) => parseAmount(textFor(acc) || "0") === null || (acc.type === "credit_card" && limitFor(acc) === null))) {
      toast.error(isEn ? "Check the amounts." : "Tutarları kontrol et.");
      return false;
    }
    for (const acc of changed) {
      const v = parseAmount(textFor(acc) || "0") as number;
      const card = acc.type === "credit_card" && acc.credit_card_details;
      const res = await updateAccountAction(acc.id, {
        name: acc.name,
        balance: card ? -v : v,
        credit_card_details: card ? { ...card, current_debt: v, total_limit: limitFor(acc) ?? card.total_limit } : undefined,
      });
      if (!res.success) {
        toast.error(`${acc.name}: ${res.error}`);
        return false;
      }
    }
    return true;
  };

  const next = async () => {
    setSaving(true);
    const ok = await saveBalances();
    setSaving(false);
    if (!ok) return;
    setValues({});
    onRefresh();
    setStep("extras");
    window.scrollTo({ top: 0 });
  };

  const finish = async () => {
    setSaving(true);
    const ok = step === "accounts" ? await saveBalances() : true;
    const res = ok ? await completePageSetupAction() : { success: false };
    setSaving(false);
    if (!res.success) return;
    toast.success(isEn ? `"${pageName}" is ready.` : `"${pageName}" sayfası hazır.`);
    onRefresh();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[var(--background,#0b0b0b)] overflow-y-auto">
      <div className="w-full max-w-2xl mx-auto px-4 py-8 flex flex-col gap-6 min-h-full">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 shrink-0 bg-[var(--primary)]/15 text-[var(--primary)] rounded-2xl flex items-center justify-center">
            <BookOpen size={24} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
              {isEn ? `Step ${step === "accounts" ? 1 : 2} of 2` : `Adım ${step === "accounts" ? 1 : 2} / 2`}
            </p>
            <h2 className="text-2xl font-bold text-white">
              {step === "accounts" ? (isEn ? `Set up "${pageName}"` : `"${pageName}" sayfasını kur`) : (isEn ? "Subscriptions & debts" : "Abonelik ve borçlar")}
            </h2>
            <p className="text-sm text-[var(--on-surface-variant)]">
              {step === "accounts"
                ? (isEn ? "The new page starts from zero. Enter how much is in each account today." : "Yeni sayfa sıfırdan başladı. Her hesapta bugün ne kadar olduğunu gir.")
                : (isEn ? "Add the subscriptions and debts that continue on this page." : "Bu sayfada devam eden abonelik ve borçlarını ekle.")}
            </p>
          </div>
        </div>

        {step === "accounts" && (
          <div className="flex flex-col gap-4">
            {moneyAccounts.length > 0 && (
              <div className="bg-white/5 p-4 rounded-3xl border border-white/10 flex flex-col gap-3">
                {moneyAccounts.map((acc) => {
                  const card = acc.type === "credit_card";
                  const confirming = confirmRemove === acc.id;
                  const amountField = (key: string, label: string, text: string, onText: (t: string) => void) => (
                    <label className="flex flex-col gap-1 min-w-0 flex-1">
                      <span className="text-[11px] text-[var(--on-surface-variant)]">{label}</span>
                      <span className="flex items-center gap-1 rounded-xl bg-black/30 border border-white/10 px-3 focus-within:border-[var(--primary)] focus-within:ring-1 focus-within:ring-[var(--primary)]">
                        <span className="text-sm text-[var(--on-surface-variant)]">{currency}</span>
                        <input
                          key={key}
                          inputMode="decimal"
                          aria-label={`${acc.name} ${label}`}
                          placeholder="0"
                          value={text}
                          onChange={(e) => onText(e.target.value)}
                          className="no-focus-ring w-full min-h-11 bg-transparent text-right text-sm font-bold text-white outline-none"
                        />
                      </span>
                    </label>
                  );
                  return (
                    <div key={acc.id} className="flex flex-col gap-3 p-3 bg-white/[0.03] rounded-2xl border border-white/5">
                      <div className="flex items-center gap-3">
                        <span className="w-9 h-9 shrink-0 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center">
                          {card ? <CreditCard size={17} /> : <Wallet size={17} />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-white truncate">{acc.name}</span>
                          <span className="block text-[11px] text-[var(--on-surface-variant)]">{accountTypeLabel(acc.type, isEn)}</span>
                        </span>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => removeAccount(acc)}
                          onBlur={() => confirming && setConfirmRemove(null)}
                          aria-label={isEn ? `Remove ${acc.name}` : `${acc.name} hesabını kaldır`}
                          className={`min-h-11 shrink-0 flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold cursor-pointer disabled:opacity-50 ${confirming ? "bg-red-500 text-white" : "text-[var(--on-surface-variant)] hover:bg-white/5 hover:text-red-300"}`}
                        >
                          <Trash2 size={15} />
                          {confirming ? (isEn ? "Tap to remove" : "Emin misin? Kaldır") : (isEn ? "Remove" : "Kaldır")}
                        </button>
                      </div>
                      <div className="flex gap-2">
                        {amountField(`${acc.id}-v`, card ? (isEn ? "Current debt" : "Güncel borç") : (isEn ? "Balance" : "Bakiye"), textFor(acc), (t) => setValues({ ...values, [acc.id]: t }))}
                        {card && amountField(`${acc.id}-l`, isEn ? "Limit" : "Kart limiti", limitText(acc), (t) => setValues({ ...values, [`${acc.id}:limit`]: t }))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {adding ? (
              <div className="bg-white/5 p-5 rounded-3xl border border-white/10">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-white">{isEn ? "New account" : "Yeni hesap"}</h3>
                  {moneyAccounts.length > 0 && (
                    <button type="button" aria-label={isEn ? "Close" : "Kapat"} onClick={() => setAdding(false)} className="min-h-11 min-w-11 flex items-center justify-center rounded-full hover:bg-white/10 text-white cursor-pointer">
                      <X size={18} />
                    </button>
                  )}
                </div>
                <AddAccountForm onClose={() => setAdding(false)} onSuccess={() => { setAdding(false); onRefresh(); }} />
              </div>
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="min-h-12 rounded-2xl border border-dashed border-white/15 text-sm font-semibold text-white flex items-center justify-center gap-2 hover:bg-white/5 cursor-pointer">
                <Plus size={16} /> {isEn ? "Add another account" : "Başka hesap ekle"}
              </button>
            )}
          </div>
        )}

        {step === "extras" && (
          <div className="flex flex-col gap-4">
            <div className="bg-white/5 p-5 rounded-3xl border border-white/10">
              <h3 className="text-base font-bold text-white mb-4">{isEn ? "Subscriptions" : "Abonelikler"}</h3>
              <ManageSubscriptionsForm embedded onClose={() => {}} onSuccess={onRefresh} subscriptions={data.subscriptions} categories={data.categories} accounts={data.accounts} />
            </div>
            <div className="bg-white/5 p-5 rounded-3xl border border-white/10">
              <h3 className="text-base font-bold text-white mb-4">{isEn ? "Debts & receivables" : "Borç ve alacaklar"}</h3>
              <ManageDebtsForm embedded onClose={() => {}} onSuccess={onRefresh} debts={data.debts} accounts={data.accounts} />
            </div>
          </div>
        )}

        <div className="flex gap-3 mt-auto pt-4 border-t border-white/10">
          {step === "extras" && (
            <button type="button" disabled={saving} onClick={() => setStep("accounts")} className="px-5 min-h-12 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium cursor-pointer disabled:opacity-50">
              {isEn ? "Back" : "Geri"}
            </button>
          )}
          <button
            type="button"
            disabled={saving || (step === "accounts" && moneyAccounts.length === 0)}
            onClick={step === "accounts" ? next : finish}
            className="flex-1 min-h-12 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-black font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {step === "accounts"
              ? <>{isEn ? "Save and continue" : "Kaydet ve devam et"} <ArrowRight size={18} /></>
              : <>{isEn ? "Finish" : "Bitir"} <Check size={18} /></>}
          </button>
        </div>
        <button type="button" disabled={saving} onClick={finish} className="self-center text-xs text-[var(--on-surface-variant)] underline underline-offset-4 min-h-11 px-3 cursor-pointer disabled:opacity-50">
          {isEn ? "Skip, I'll set it up later from Accounts" : "Atla, sonra Hesaplar'dan kurarım"}
        </button>
      </div>
    </div>
  );
}
