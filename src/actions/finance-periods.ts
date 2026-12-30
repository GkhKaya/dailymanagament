"use server";

import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { Account } from "@/models/Account";
import { Transaction } from "@/models/Transaction";
import { FinancePeriod } from "@/models/FinancePeriod";
import { AccountType } from "@/models/Enums";
import { getCreditCardDebt } from "@/lib/finance-rules";
import { summarizeTransactions } from "@/lib/finance-period-rules";
import { getCurrentPeriodForUser, getStandalonePageName, setStandalonePageName } from "@/lib/finance-period-store";
import { Subscription } from "@/models/Subscription";
import { Installment } from "@/models/Installment";
import { parsePageDeleteMode, type PageDeleteMode } from "@/lib/page-delete-rules";

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user) throw new Error("Unauthorized");
  return session.user.id;
}

export type FinancePeriodSummary = {
  id: string;
  name: string;
  startedAt: string | null;
  endedAt: string;
  totalIncome: number;
  totalExpense: number;
  transactionCount: number;
};

export type CarryOverItem = { id: string; name: string; detail: string; amount: number };
export type CarryOverOptions = {
  accounts: (CarryOverItem & { type: string; isCard: boolean })[];
  subscriptions: CarryOverItem[];
  installments: CarryOverItem[];
};

export type FinancePeriodDetail = FinancePeriodSummary & {
  nextName: string | null;
  resetAccountIds: string[];
  stoppedSubscriptionCount: number;
  stoppedInstallmentCount: number;
  closingAccounts: { accountId: string; name: string; type: string; balance: number; currentDebt: number | null }[];
  transactions: { id: string; title: string; amount: number; date: string; type: string; category: string | null; accountName: string | null; flow: 'in' | 'out' | null }[];
};

type LeanPeriod = {
  _id: mongoose.Types.ObjectId;
  name: string;
  started_at: Date | null;
  ended_at: Date;
  total_income: number;
  total_expense: number;
  transaction_count: number;
  closing_accounts?: { account_id: string; name: string; type: string; balance: number; current_debt: number | null }[];
  next_name?: string | null;
  reset_account_ids?: string[];
  stopped_subscription_ids?: string[];
  stopped_installment_ids?: string[];
};

function toSummary(p: LeanPeriod): FinancePeriodSummary {
  return {
    id: p._id.toString(),
    name: p.name,
    startedAt: p.started_at ? new Date(p.started_at).toISOString() : null,
    endedAt: new Date(p.ended_at).toISOString(),
    totalIncome: p.total_income,
    totalExpense: p.total_expense,
    transactionCount: p.transaction_count,
  };
}

export async function listFinancePeriodsAction(): Promise<{ success: boolean; currentStartedAt: string | null; currentName: string | null; periods: FinancePeriodSummary[]; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const rows = await FinancePeriod.find({ user_id: userId }, { closing_accounts: 0 }).sort({ ended_at: -1 }).lean<LeanPeriod[]>();
    const periods = rows.map(toSummary);
    const currentName = rows.length ? (rows[0].next_name ?? null) : await getStandalonePageName(userId, 'finance');
    return { success: true, currentStartedAt: periods[0]?.endedAt ?? null, currentName, periods };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, currentStartedAt: null, currentName: null, periods: [], error: (e as Error).message };
  }
}

/** What can carry over to a new page: accounts with their balance, running subscriptions and unfinished installments. */
export async function getCarryOverOptionsAction(): Promise<{ success: boolean; data?: CarryOverOptions; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const [accounts, subs, plans] = await Promise.all([
      Account.find({ user_id: userId, is_active: true }).sort({ created_at: 1 }),
      Subscription.find({ user_id: userId, is_active: true }).lean<{ _id: mongoose.Types.ObjectId; name: string; amount: mongoose.Types.Decimal128; billing_day: number }[]>(),
      Installment.find({ user_id: userId, is_active: true }).lean<{ _id: mongoose.Types.ObjectId; name: string; amounts: number[]; paid_count: number; installment_count: number }[]>(),
    ]);
    return {
      success: true,
      data: {
        accounts: accounts.filter((acc) => acc.type !== AccountType.GOLD).map((acc) => {
          const balance = parseFloat(acc.balance.toString());
          const isCard = acc.type === AccountType.CREDIT_CARD;
          const debt = isCard
            ? getCreditCardDebt({ balance, credit_card_details: { current_debt: acc.credit_card_details?.current_debt ? parseFloat(acc.credit_card_details.current_debt.toString()) : null } })
            : 0;
          return { id: acc._id.toString(), name: acc.name, type: acc.type, isCard, detail: isCard ? 'debt' : 'balance', amount: isCard ? debt : balance };
        }),
        subscriptions: subs.map((s) => ({ id: s._id.toString(), name: s.name, detail: String(s.billing_day), amount: parseFloat(s.amount.toString()) })),
        installments: plans.map((p) => ({
          id: p._id.toString(),
          name: p.name,
          detail: `${p.paid_count}/${p.installment_count}`,
          amount: Math.round((p.amounts || []).slice(p.paid_count).reduce((a, b) => a + b, 0) * 100) / 100,
        })),
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Renames an archived page, or the current page ("current"; possible once a page was archived). */
export async function renameFinancePeriodAction(id: string, name: string): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const clean = (name || '').trim().slice(0, 60);
    if (!clean) return { success: false, error: 'Sayfa adı gerekli.' };
    if (id === 'current') {
      const current = await getCurrentPeriodForUser(userId);
      if (current.id) await FinancePeriod.updateOne({ _id: current.id, user_id: userId }, { $set: { next_name: clean } });
      else await setStandalonePageName(userId, 'finance', clean);
    } else {
      if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
      const res = await FinancePeriod.updateOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId }, { $set: { name: clean } });
      if (res.matchedCount === 0) return { success: false, error: 'Sayfa bulunamadı.' };
    }
    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

export async function getFinancePeriodDetailAction(id: string): Promise<{ success: boolean; data?: FinancePeriodDetail; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
    const period = await FinancePeriod.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId }).lean<LeanPeriod | null>();
    if (!period) return { success: false, error: 'Sayfa bulunamadı.' };

    const dateFilter: Record<string, Date> = { $lt: new Date(period.ended_at) };
    if (period.started_at) dateFilter.$gte = new Date(period.started_at);

    const txRaw = await Transaction.find({ user_id: userId, date: dateFilter, is_deleted: { $ne: true } })
      .sort({ date: -1, created_at: -1 })
      .limit(2000)
      .populate("category_id")
      .populate("account_id")
      .lean<{ _id: mongoose.Types.ObjectId; description: string; amount: mongoose.Types.Decimal128; date: Date; type: string; flow?: 'in' | 'out' | null; category_id?: { name?: string } | null; account_id?: { name?: string } | null }[]>();

    return {
      success: true,
      data: {
        ...toSummary(period),
        nextName: period.next_name ?? null,
        resetAccountIds: period.reset_account_ids ?? [],
        stoppedSubscriptionCount: (period.stopped_subscription_ids ?? []).length,
        stoppedInstallmentCount: (period.stopped_installment_ids ?? []).length,
        closingAccounts: (period.closing_accounts || []).map((a) => ({ accountId: a.account_id, name: a.name, type: a.type, balance: a.balance, currentDebt: a.current_debt })),
        transactions: txRaw.map((t) => ({
          id: t._id.toString(),
          title: t.description,
          amount: parseFloat(t.amount.toString()),
          date: new Date(t.date).toISOString(),
          type: t.type,
          category: t.category_id?.name ?? null,
          accountName: t.account_id?.name ?? null,
          flow: t.flow ?? null,
        })),
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Archives the current page and opens a new one. Every account's closing balance and the page's totals are
 * saved; then only the chosen accounts restart at 0 (balance and card debt), the others carry over as they are.
 * Chosen subscriptions and installments are stopped. Transactions are never moved or deleted.
 */
export async function startNewFinancePeriodAction(data: {
  name: string;
  nextName?: string;
  resetAccountIds?: string[];
  stopSubscriptionIds?: string[];
  stopInstallmentIds?: string[];
}): Promise<{ success: boolean; resetCount?: number; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const name = (data.name || '').trim().slice(0, 60);
    if (!name) return { success: false, error: 'Sayfa adı gerekli.' };
    const nextName = (data.nextName || '').trim().slice(0, 60) || null;
    const validIds = (ids?: string[]) => [...new Set((ids || []).filter((id) => mongoose.Types.ObjectId.isValid(id)))];

    const startedAt = (await getCurrentPeriodForUser(userId)).startedAt;
    const endedAt = new Date();

    const dateFilter: Record<string, Date> = { $lt: endedAt };
    if (startedAt) dateFilter.$gte = startedAt;
    const rows = await Transaction.find({ user_id: userId, date: dateFilter, is_deleted: { $ne: true } }, { type: 1, amount: 1 })
      .lean<{ type: string; amount: mongoose.Types.Decimal128 }[]>();
    const summary = summarizeTransactions(rows.map((r) => ({ type: r.type, amount: parseFloat(r.amount.toString()) })));

    const accounts = await Account.find({ user_id: userId });
    const closingAccounts = accounts.map((acc) => {
      const balance = parseFloat(acc.balance.toString());
      const currentDebt = acc.type === AccountType.CREDIT_CARD
        ? getCreditCardDebt({ balance, credit_card_details: { current_debt: acc.credit_card_details?.current_debt ? parseFloat(acc.credit_card_details.current_debt.toString()) : null } })
        : null;
      return { account_id: acc._id.toString(), name: acc.name, type: acc.type, balance, current_debt: currentDebt };
    });

    const resetSet = new Set(validIds(data.resetAccountIds));
    const toReset = accounts.filter((acc) => resetSet.has(acc._id.toString()) && acc.type !== AccountType.GOLD);
    const stopSubs = validIds(data.stopSubscriptionIds);
    const stopPlans = validIds(data.stopInstallmentIds);
    // Only stop items that belong to this user and are running, and record exactly those.
    const [subsToStop, plansToStop] = await Promise.all([
      stopSubs.length ? Subscription.find({ _id: { $in: stopSubs }, user_id: userId, is_active: true }, { _id: 1 }).lean<{ _id: mongoose.Types.ObjectId }[]>() : [],
      stopPlans.length ? Installment.find({ _id: { $in: stopPlans }, user_id: userId, is_active: true }, { _id: 1 }).lean<{ _id: mongoose.Types.ObjectId }[]>() : [],
    ]);

    await FinancePeriod.create({
      user_id: userId,
      name,
      started_at: startedAt,
      ended_at: endedAt,
      closing_accounts: closingAccounts,
      total_income: summary.income,
      total_expense: summary.expense,
      transaction_count: summary.count,
      next_name: nextName,
      reset_account_ids: toReset.map((a) => a._id.toString()),
      stopped_subscription_ids: subsToStop.map((x) => x._id.toString()),
      stopped_installment_ids: plansToStop.map((x) => x._id.toString()),
      setup_pending: toReset.length > 0,
    });

    const zero = mongoose.Types.Decimal128.fromString('0');
    await Promise.all([
      ...toReset.map((acc) => {
        acc.balance = zero;
        // Only a credit card has a debt. Writing one onto a bank or cash account left a card record without a
        // limit, which broke loading the wallet.
        if (acc.type === AccountType.CREDIT_CARD && acc.credit_card_details) acc.credit_card_details.current_debt = zero;
        return acc.save();
      }),
      subsToStop.length ? Subscription.updateMany({ _id: { $in: subsToStop.map((x) => x._id) }, user_id: userId }, { $set: { is_active: false } }) : null,
      plansToStop.length ? Installment.updateMany({ _id: { $in: plansToStop.map((x) => x._id) }, user_id: userId }, { $set: { is_active: false } }) : null,
    ]);

    revalidatePath('/dashboard');
    return { success: true, resetCount: toReset.length };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Marks the current page as set up, so the wallet stops showing the setup screen. */
export async function completePageSetupAction(): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const latest = await FinancePeriod.findOne({ user_id: userId }, { _id: 1 }).sort({ ended_at: -1 });
    if (latest) await FinancePeriod.updateOne({ _id: latest._id, user_id: userId }, { $set: { setup_pending: false } });
    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Deletes an archived page. The page after it (archived, or the current one) takes over its dates.
 * merge: its transactions stay and now belong to that next page. purge: they are deleted with it.
 * Account balances are not touched in either case: they live on the accounts, not on the pages.
 */
export async function deleteFinancePeriodAction(id: string, modeInput: PageDeleteMode): Promise<{ success: boolean; deleted?: number; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
    const mode = parsePageDeleteMode(modeInput);
    const page = await FinancePeriod.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId })
      .lean<{ _id: mongoose.Types.ObjectId; started_at: Date | null; ended_at: Date; next_name?: string | null; setup_pending?: boolean } | null>();
    if (!page) return { success: false, error: 'Sayfa bulunamadı.' };

    const [prev, next] = await Promise.all([
      FinancePeriod.findOne({ user_id: userId, ended_at: { $lt: page.ended_at } }, { _id: 1 }).sort({ ended_at: -1 }).lean<{ _id: mongoose.Types.ObjectId } | null>(),
      FinancePeriod.findOne({ user_id: userId, ended_at: { $gt: page.ended_at } }, { _id: 1, ended_at: 1 }).sort({ ended_at: 1 }).lean<{ _id: mongoose.Types.ObjectId; ended_at: Date } | null>(),
    ]);
    // The newest archived page also carries the current page's setup state; deleting it mid-setup would lose that.
    if (!next && page.setup_pending === true) {
      return { success: false, error: 'Önce şu anki sayfanın bakiyelerini girip kurulumu bitir, sonra bu sayfayı silebilirsin.' };
    }

    let deleted = 0;
    if (mode === 'purge') {
      const window: Record<string, Date> = { $lt: new Date(page.ended_at) };
      if (page.started_at) window.$gte = new Date(page.started_at);
      deleted = (await Transaction.deleteMany({ user_id: userId, date: window })).deletedCount ?? 0;
    }

    if (next) {
      // The next archived page now starts where the deleted one started; its totals cover the wider window.
      const window: Record<string, Date> = { $lt: new Date(next.ended_at) };
      if (page.started_at) window.$gte = new Date(page.started_at);
      const rows = await Transaction.find({ user_id: userId, date: window, is_deleted: { $ne: true } }, { type: 1, amount: 1 })
        .lean<{ type: string; amount: mongoose.Types.Decimal128 }[]>();
      const summary = summarizeTransactions(rows.map((r) => ({ type: r.type, amount: parseFloat(r.amount.toString()) })));
      await FinancePeriod.updateOne({ _id: next._id, user_id: userId }, {
        $set: { started_at: page.started_at ?? null, total_income: summary.income, total_expense: summary.expense, transaction_count: summary.count },
      });
    }
    if (prev) {
      const set: Record<string, unknown> = { next_name: page.next_name ?? null };
      if (!next) set.setup_pending = false; // prev becomes the newest archived page; the current page is set up
      await FinancePeriod.updateOne({ _id: prev._id, user_id: userId }, { $set: set });
    } else if (!next) {
      // The last archived page held the current page's name; keep it on the user.
      await setStandalonePageName(userId, 'finance', page.next_name ?? null);
    }
    await FinancePeriod.deleteOne({ _id: page._id, user_id: userId });

    revalidatePath('/dashboard');
    return { success: true, deleted };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
