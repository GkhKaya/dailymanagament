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
import { getCurrentPeriodStartForUser } from "@/lib/finance-period-store";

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

export type FinancePeriodDetail = FinancePeriodSummary & {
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

export async function listFinancePeriodsAction(): Promise<{ success: boolean; currentStartedAt: string | null; periods: FinancePeriodSummary[]; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const rows = await FinancePeriod.find({ user_id: userId }, { closing_accounts: 0 }).sort({ ended_at: -1 }).lean<LeanPeriod[]>();
    const periods = rows.map(toSummary);
    return { success: true, currentStartedAt: periods[0]?.endedAt ?? null, periods };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, currentStartedAt: null, periods: [], error: (e as Error).message };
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
 * Archives the current page and opens a new one: saves every account's closing balance and the page's
 * totals, then sets all balances (and credit card debts) to 0. Transactions are kept untouched.
 */
export async function startNewFinancePeriodAction(data: { name: string }): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const name = (data.name || '').trim().slice(0, 60);
    if (!name) return { success: false, error: 'Sayfa adı gerekli.' };

    const startedAt = await getCurrentPeriodStartForUser(userId);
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

    await FinancePeriod.create({
      user_id: userId,
      name,
      started_at: startedAt,
      ended_at: endedAt,
      closing_accounts: closingAccounts,
      total_income: summary.income,
      total_expense: summary.expense,
      transaction_count: summary.count,
    });

    const zero = mongoose.Types.Decimal128.fromString('0');
    await Promise.all(accounts.map((acc) => {
      acc.balance = zero;
      if (acc.credit_card_details) acc.credit_card_details.current_debt = zero;
      return acc.save();
    }));

    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
