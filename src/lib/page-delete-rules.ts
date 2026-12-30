/*
 * Deleting an archived page (finance, health or company). Only archived pages can be deleted; the page that
 * follows it takes over its date window. "merge" keeps the records, which then belong to that next page;
 * "purge" deletes them with the page.
 */

export type PageDeleteMode = 'merge' | 'purge';

export function parsePageDeleteMode(value: unknown): PageDeleteMode {
  return value === 'purge' ? 'purge' : 'merge';
}

type Opening = { account_id: string; balance: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Company balances are derived: a page opens with the openings stored on the page before it. The page after a
 * deleted one must keep opening where it did, so current balances do not move.
 * - purge: the deleted page's records are gone, so the following page opens with exactly what it opened with.
 * - merge: the deleted page's records move into the following page, so its opening goes back by their net
 *   movement (income minus expense per account). Balances at its end stay the same.
 */
export function openingsAfterPageDelete(
  mode: PageDeleteMode,
  nextOpenings: Opening[],
  txs: { type: string; amount: number; accountId: string }[],
): Opening[] {
  if (mode === 'purge') return nextOpenings.map((o) => ({ account_id: o.account_id, balance: round2(o.balance) }));
  const net = new Map<string, number>();
  for (const t of txs) net.set(t.accountId, (net.get(t.accountId) || 0) + (t.type === 'income' ? t.amount : -t.amount));
  return nextOpenings.map((o) => ({ account_id: o.account_id, balance: round2(o.balance - (net.get(o.account_id) || 0)) }));
}
