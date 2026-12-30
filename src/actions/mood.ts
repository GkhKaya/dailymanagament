"use server";

import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { MoodEntry } from "@/models/MoodEntry";
import { DailyLog } from "@/models/DailyLog";
import { DailyHabit } from "@/models/DailyHabit";
import { Transaction } from "@/models/Transaction";
import { buildMoodInsights, type DaySignals, type MoodInsight } from "@/lib/mood-insights";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOOKBACK_DAYS = 60;

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export type MoodOverview = {
  today: { mood: number; note: string | null } | null;
  recent: { date: string; mood: number }[]; // last 30 days, oldest first
  insights: MoodInsight[];
  loggedDays: number;
};

export async function saveMoodAction(input: { date: string; mood: number; note?: string }): Promise<{ success: boolean; error?: string }> {
  try {
    if (!DAY_RE.test(input.date)) return { success: false, error: "Geçersiz tarih." };
    if (input.date > shiftDay(new Date().toISOString().slice(0, 10), 1)) return { success: false, error: "Gelecek bir gün için ruh hali girilemez." };
    const mood = Math.round(Number(input.mood));
    if (!(mood >= 1 && mood <= 5)) return { success: false, error: "Ruh hali 1 ile 5 arasında olmalı." };
    await connectDB();
    const userId = await getUserId();
    await MoodEntry.findOneAndUpdate(
      { user_id: userId, date: input.date },
      { user_id: userId, date: input.date, mood, note: (input.note || "").trim().slice(0, 280) || null },
      { upsert: true }
    );
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Today's check-in, the last 30 days and what moves the user's mood, from their own sleep, exercise, spending and habits. */
export async function getMoodOverviewAction(today: string, isEn = false): Promise<{ success: boolean; data?: MoodOverview; error?: string }> {
  try {
    if (!DAY_RE.test(today)) return { success: false, error: "Geçersiz tarih." };
    await connectDB();
    const userId = await getUserId();
    const from = shiftDay(today, -(LOOKBACK_DAYS - 1));

    const [moods, logs, habits, spending] = await Promise.all([
      MoodEntry.find({ user_id: userId, date: { $gte: from, $lte: today } }).sort({ date: 1 }).lean<{ date: string; mood: number; note?: string | null }[]>(),
      DailyLog.find({ user_id: userId, date: { $gte: new Date(`${from}T00:00:00Z`), $lte: new Date(`${today}T23:59:59Z`) } }, { date: 1, sleep: 1, exercises: 1 })
        .lean<{ date: Date; sleep?: { duration_minutes?: number }; exercises?: { duration_minutes?: number }[] }[]>(),
      DailyHabit.find({ user_id: userId, is_active: true }, { completed_dates: 1 }).lean<{ completed_dates?: string[] }[]>(),
      Transaction.aggregate<{ _id: string; total: number }>([
        { $match: { user_id: userId, type: "expense", is_deleted: { $ne: true }, date: { $gte: new Date(`${shiftDay(from, -1)}T00:00:00Z`), $lte: new Date(`${shiftDay(today, 1)}T23:59:59Z`) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: "Europe/Istanbul" } }, total: { $sum: { $toDouble: "$amount" } } } },
      ]),
    ]);

    const logByDay = new Map(logs.map((l) => [new Date(l.date).toISOString().slice(0, 10), l]));
    const spendByDay = new Map(spending.map((s) => [s._id, s.total]));

    const days: DaySignals[] = moods.map((m) => {
      const log = logByDay.get(m.date);
      const exerciseMinutes = (log?.exercises || []).reduce((sum, e) => sum + (e.duration_minutes || 0), 0);
      const habitRatio = habits.length > 0 ? habits.filter((h) => (h.completed_dates || []).includes(m.date)).length / habits.length : null;
      return {
        date: m.date,
        mood: m.mood,
        sleepMinutes: log?.sleep?.duration_minutes ?? null,
        exerciseMinutes,
        expense: spendByDay.get(m.date) ?? 0,
        habitRatio,
      };
    });

    const todayEntry = moods.find((m) => m.date === today);
    const recentFrom = shiftDay(today, -29);
    return {
      success: true,
      data: {
        today: todayEntry ? { mood: todayEntry.mood, note: todayEntry.note ?? null } : null,
        recent: moods.filter((m) => m.date >= recentFrom).map((m) => ({ date: m.date, mood: m.mood })),
        insights: buildMoodInsights(days, isEn),
        loggedDays: moods.length,
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
