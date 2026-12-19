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
