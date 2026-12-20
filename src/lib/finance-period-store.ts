import { FinancePeriod } from "@/models/FinancePeriod";
import { currentPeriodStart } from "@/lib/finance-period-rules";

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
  return latest
    ? { id: String(latest._id), startedAt: new Date(latest.ended_at), name: latest.next_name || null }
    : { id: null, startedAt: null, name: null };
}
