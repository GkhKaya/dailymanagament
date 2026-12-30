import { FinancePeriod } from "@/models/FinancePeriod";
import { User } from "@/models/User";
import { currentPeriodStart, needsPageSetup } from "@/lib/finance-period-rules";

/**
 * Start of the user's current finance page, or null if no page was ever closed.
 * Kept out of the "use server" files so clients cannot call it with someone else's userId.
 */
export async function getCurrentPeriodStartForUser(userId: string): Promise<Date | null> {
  const latest = await FinancePeriod.findOne({ user_id: userId }, { ended_at: 1 }).sort({ ended_at: -1 }).lean<{ ended_at: Date } | null>();
  return currentPeriodStart(latest ? [new Date(latest.ended_at)] : []);
}

/** Start and name of the user's current page. The name is the one chosen when the previous page was archived. */
export async function getCurrentPeriodForUser(userId: string): Promise<{ id: string | null; startedAt: Date | null; name: string | null }> {
  const latest = await FinancePeriod.findOne({ user_id: userId }, { ended_at: 1, next_name: 1 }).sort({ ended_at: -1 })
    .lean<{ _id: unknown; ended_at: Date; next_name?: string | null } | null>();
  if (latest) return { id: String(latest._id), startedAt: new Date(latest.ended_at), name: latest.next_name || null };
  return { id: null, startedAt: null, name: await getStandalonePageName(userId, 'finance') };
}

/** The current page's name kept on the user while no archived page holds it. */
export async function getStandalonePageName(userId: string, kind: 'finance' | 'health'): Promise<string | null> {
  const user = await User.findById(userId, { page_names: 1 }).lean<{ page_names?: { finance?: string | null; health?: string | null } } | null>();
  return user?.page_names?.[kind] || null;
}

export async function setStandalonePageName(userId: string, kind: 'finance' | 'health', name: string | null) {
  await User.updateOne({ _id: userId }, { $set: { [`page_names.${kind}`]: name } });
}

/**
 * Whether the current page still waits for the setup screen, given what the wallet already loaded:
 * the accounts and how many transactions the current page has.
 */
export async function getPageSetupPending(
  userId: string,
  accounts: { id: string; balance: number }[],
  transactionCount: number,
): Promise<boolean> {
  const latest = await FinancePeriod.findOne({ user_id: userId }, { setup_pending: 1, reset_account_ids: 1 }).sort({ ended_at: -1 })
    .lean<{ setup_pending?: boolean; reset_account_ids?: string[] } | null>();
  const resetIds = new Set(latest?.reset_account_ids ?? []);
  const reset = accounts.filter((a) => resetIds.has(a.id));
  return needsPageSetup({
    hasArchivedPage: !!latest,
    accountCount: accounts.length,
    setupPending: latest?.setup_pending,
    resetAccountCount: reset.length,
    resetAccountsAllZero: reset.every((a) => a.balance === 0),
    transactionCount,
  });
}
