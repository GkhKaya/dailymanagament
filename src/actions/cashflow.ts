"use server";

import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers, cookies } from "next/headers";
import { Account } from "@/models/Account";
import { Subscription } from "@/models/Subscription";
import { Installment } from "@/models/Installment";
import { Debt } from "@/models/Debt";
import { Transaction } from "@/models/Transaction";
import { chargeDateFor } from "@/lib/installment-rules";
import { TransactionSource, TransactionType } from "@/models/Enums";
import { trDay } from "@/lib/weekly-summary";
import {
  addDays, buildForecast, detectRecurring, monthlyDates, recurringDates,
  type Forecast, type ForecastAccount, type ForecastCharge, type ForecastIncome, type PastFlow,
} from "@/lib/cashflow-forecast";

const HORIZON_DAYS = 60;

const num = (v: unknown) => {
  const n = parseFloat(v == null ? "0" : String(v));
  return Number.isFinite(n) ? n : 0;
};

const fold = (s: string) => s.toLocaleLowerCase("tr").trim();

/** Next 60 days of cash: known charges, card payments, debts and monthly income/expenses found in past records. */
export async function getCashflowForecastAction(): Promise<{ success: boolean; data?: Forecast; error?: string }> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const userId = session.user.id;
    const cookieStore = await cookies();
    const isEn = cookieStore.get("NEXT_LOCALE")?.value === "en" || cookieStore.get("IS_ABROAD")?.value === "1";
    await connectDB();

    const start = trDay(new Date());
    const end = addDays(start, HORIZON_DAYS - 1);

    const [accountDocs, subs, plans, debts, past] = await Promise.all([
      Account.find({ user_id: userId, is_active: true }).lean(),
      Subscription.find({ user_id: userId, is_active: true }).lean(),
      Installment.find({ user_id: userId, is_active: true }).lean(),
      Debt.find({ user_id: userId, direction: "taken", status: { $ne: "closed" }, due_date: { $ne: null } }).lean(),
      Transaction.find({
        user_id: userId,
        type: { $in: [TransactionType.INCOME, TransactionType.EXPENSE] },
        source: { $in: [TransactionSource.MANUAL, TransactionSource.VOICE] },
        is_deleted: { $ne: true },
        date: { $gte: new Date(Date.now() - 105 * 86400000) },
      }, { description: 1, amount: 1, date: 1, type: 1, account_id: 1 }).lean(),
    ]);

    type Doc = Record<string, unknown> & { _id: unknown };
    const accounts: ForecastAccount[] = (accountDocs as unknown as Doc[]).map((a) => {
      const cc = a.credit_card_details as Record<string, unknown> | undefined;
      return {
        id: String(a._id),
        name: String(a.name),
        type: a.type as ForecastAccount["type"],
        balance: num(a.balance),
        includeInTotal: a.include_in_total_balance !== false,
        currency: String(a.currency || "TRY"),
        ...(a.type === "credit_card" && cc
          ? { card: { debt: num(cc.current_debt), statementDay: Number(cc.statement_day) || 1, dueDay: Number(cc.payment_due_day) || 10 } }
          : {}),
      };
    });

    const charges: ForecastCharge[] = [];
    const subNames = new Set<string>();
    for (const s of subs as Doc[]) {
      subNames.add(fold(String(s.name)));
      const first = trDay(new Date(s.next_run_date as Date));
      const day = Number(s.billing_day) || Number(first.slice(8, 10));
      const dates = first < start ? [first, ...monthlyDates(start, day, end).filter((d) => d > first)] : monthlyDates(first, day, end);
      for (const date of dates) charges.push({ name: String(s.name), amount: num(s.amount), date, accountId: String(s.account_id), kind: "subscription" });
    }

    for (const p of plans as Doc[]) {
      const amounts = (p.amounts as number[]) || [];
      for (let i = Number(p.paid_count) || 0; i < amounts.length; i++) {
        const date = trDay(chargeDateFor(new Date(p.first_charge_date as Date), Number(p.charge_day), i));
        if (date > end) break;
        charges.push({ name: `${p.name} (${i + 1}/${amounts.length})`, amount: amounts[i], date, accountId: String(p.account_id), kind: "installment" });
      }
    }

    for (const d of debts as Doc[]) {
      const date = trDay(new Date(d.due_date as Date));
      if (date > end) continue;
      charges.push({ name: isEn ? `Debt: ${d.person_name}` : `Borç: ${d.person_name}`, amount: num(d.remaining_amount), date, accountId: null, kind: "debt" });
    }

    const flows: PastFlow[] = (past as unknown as Doc[]).map((t) => ({
      description: String(t.description || ""),
      amount: num(t.amount),
      date: trDay(new Date(t.date as Date)),
      type: t.type as "income" | "expense",
      accountId: t.account_id ? String(t.account_id) : null,
    }));
    const incomes: ForecastIncome[] = [];
    for (const r of detectRecurring(flows, start)) {
      if (r.type === "expense" && subNames.has(fold(r.name))) continue; // already a subscription
      for (const date of recurringDates(r, start, end)) {
        if (r.type === "income") incomes.push({ name: r.name, amount: r.amount, date, kind: "recurring_income" });
        else charges.push({ name: r.name, amount: r.amount, date, accountId: r.accountId, kind: "recurring_expense" });
      }
    }

    return { success: true, data: buildForecast({ start, end, accounts, charges, incomes, isEn }) };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
