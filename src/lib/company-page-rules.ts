/**
 * Company pages: what each account holds when a page closes, and what it starts the next page with.
 * Pure so it can be unit tested; the server actions feed it accounts and the page's transactions.
 */

export type PageAccount = { id: string; name: string; openingBalance: number };
export type PageTransaction = { type: 'income' | 'expense'; amount: number; accountId: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Balance of every account at the end of a page: its opening on this page (carried from the previous
 * page, else the account's own opening balance) plus the page's income minus its expenses.
 */
export function closePage(accounts: PageAccount[], txs: PageTransaction[], carried: Map<string, number>) {
  const move = new Map<string, number>();
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount; else expense += t.amount;
    move.set(t.accountId, (move.get(t.accountId) || 0) + (t.type === 'income' ? t.amount : -t.amount));
  }
  const closing = accounts.map((a) => ({
    account_id: a.id,
    name: a.name,
    balance: round2((carried.get(a.id) ?? a.openingBalance) + (move.get(a.id) || 0)),
  }));
  return { closing, income: round2(income), expense: round2(expense), count: txs.length };
}

/** Opening balances of the next page: 0 for the accounts chosen to reset, the closing balance for the rest. */
export function nextOpenings(closing: { account_id: string; balance: number }[], resetIds: Iterable<string>) {
  const reset = new Set(resetIds);
  return {
    opening_balances: closing.map((c) => ({ account_id: c.account_id, balance: reset.has(c.account_id) ? 0 : c.balance })),
    reset_account_ids: closing.filter((c) => reset.has(c.account_id)).map((c) => c.account_id),
  };
}
