/**
 * Finance "pages" (periods). Opening a new page archives everything before it: the wallet then
 * shows only transactions dated after the newest page's start, and account balances restart at 0.
 * Old transactions are never deleted; an archived page shows them again.
 */

export type ClosingAccount = {
  account_id: string;
  name: string;
  type: string;
  balance: number;
  current_debt: number | null;
};

/** The current page starts where the newest archived page ended; null means no page was ever closed. */
export function currentPeriodStart(archivedEnds: Date[]): Date | null {
  if (archivedEnds.length === 0) return null;
  return new Date(Math.max(...archivedEnds.map((d) => d.getTime())));
}

/** Lower bound for the "this month" totals: the later of the month start and the page start. */
export function statsWindowStart(monthStart: Date, periodStart: Date | null): Date {
  if (!periodStart) return monthStart;
  return periodStart > monthStart ? periodStart : monthStart;
}

/** Default name for a new archived page, e.g. "2026" in late December, "Aralık 2026" otherwise. */
export function defaultPeriodName(endedAt: Date, isEn: boolean): string {
  const month = endedAt.getMonth();
  const year = endedAt.getFullYear();
  if (month === 11 && endedAt.getDate() >= 15) return String(year);
  if (month === 0 && endedAt.getDate() <= 15) return String(year - 1);
  return endedAt.toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { month: 'long', year: 'numeric' });
}

/** Income/expense totals of an archived page. Debt payments and transfers are not income or expense. */
export function summarizeTransactions(rows: { type: string; amount: number }[]): { income: number; expense: number; count: number } {
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.type === 'income') income += r.amount;
    else if (r.type === 'expense') expense += r.amount;
  }
  return { income: Math.round(income * 100) / 100, expense: Math.round(expense * 100) / 100, count: rows.length };
}

/**
 * Where a transaction dated `date` (picked as the day `day`, YYYY-MM-DD) lands relative to the current page.
 * - Before the page's start day: rejected (null), because it would change balances that were reset but stay hidden.
 * - On the start day but before the exact start time: moved to the start so it shows on the new page.
 */
export function placeInCurrentPeriod(date: Date, day: string, periodStart: Date | null): Date | null {
  if (!periodStart || date >= periodStart) return date;
  const startDay = periodStart.toISOString().slice(0, 10);
  return day >= startDay ? periodStart : null;
}

/**
 * Whether the wallet should ask the user to set up the current page before showing the dashboard: the page
 * was opened with accounts reset to 0, or there are no accounts at all after a page switch.
 * Pages opened before setup_pending existed (undefined) count as waiting only while nothing has happened on
 * them yet: every reset account still at 0 and no transactions.
 */
export function needsPageSetup(input: {
  hasArchivedPage: boolean;
  accountCount: number;
  setupPending: boolean | null | undefined;
  resetAccountCount: number;
  resetAccountsAllZero: boolean;
  transactionCount: number;
}): boolean {
  if (!input.hasArchivedPage) return false;
  if (input.setupPending === false) return false;
  if (input.setupPending === true) return true;
  if (input.accountCount === 0 && input.transactionCount === 0) return true;
  return input.resetAccountCount > 0 && input.resetAccountsAllZero && input.transactionCount === 0;
}
