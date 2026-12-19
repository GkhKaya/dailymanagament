"use server";

import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { computeWeeklySummary } from "@/lib/weekly-summary-data";
import { weekToShow, type WeeklySummaryData } from "@/lib/weekly-summary";

/** The summary the overview card shows: this week on Sunday evening, last week on Monday and Tuesday, otherwise none. */
export async function getWeeklySummaryAction(): Promise<{ success: boolean; data?: WeeklySummaryData | null; error?: string }> {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const target = weekToShow(new Date());
    if (!target) return { success: true, data: null };
    await connectDB();
    return { success: true, data: await computeWeeklySummary(session.user.id, target) };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
