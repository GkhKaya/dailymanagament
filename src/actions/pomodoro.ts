"use server";

import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { PomodoroSession, PomodoroSettingsModel } from "@/models/Pomodoro";
import { pomodoroStreak, sanitizePomodoroSettings, type PomodoroSettings } from "@/lib/pomodoro";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export type PomodoroOverview = {
  settings: PomodoroSettings;
  today: { count: number; minutes: number; labels: { label: string; count: number }[] };
  week: { date: string; count: number }[]; // last 7 days, oldest first
  streak: number;
};

async function loadSettings(userId: string): Promise<PomodoroSettings> {
  const row = await PomodoroSettingsModel.findOne({ user_id: userId }).lean<Partial<PomodoroSettings>>();
  return sanitizePomodoroSettings(row);
}

export async function getPomodoroOverviewAction(today: string): Promise<{ success: boolean; data?: PomodoroOverview; error?: string }> {
  try {
    if (!DAY_RE.test(today)) return { success: false, error: "Geçersiz tarih." };
    await connectDB();
    const userId = await getUserId();
    const from = shiftDay(today, -59);
    const [settings, rows] = await Promise.all([
      loadSettings(userId),
      PomodoroSession.find({ user_id: userId, date: { $gte: from, $lte: today } }, { date: 1, minutes: 1, label: 1 })
        .lean<{ date: string; minutes: number; label?: string | null }[]>(),
    ]);

    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.date, (counts.get(r.date) || 0) + 1);
    const todayRows = rows.filter((r) => r.date === today);
    const labelCounts = new Map<string, number>();
    for (const r of todayRows) if (r.label) labelCounts.set(r.label, (labelCounts.get(r.label) || 0) + 1);

    return {
      success: true,
      data: {
        settings,
        today: {
          count: todayRows.length,
          minutes: todayRows.reduce((sum, r) => sum + (r.minutes || 0), 0),
          labels: [...labelCounts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 5),
        },
        week: Array.from({ length: 7 }, (_, i) => {
          const date = shiftDay(today, i - 6);
          return { date, count: counts.get(date) || 0 };
        }),
        streak: pomodoroStreak(counts, today),
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

export async function savePomodoroSettingsAction(input: Partial<PomodoroSettings>): Promise<{ success: boolean; settings?: PomodoroSettings; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const current = await loadSettings(userId);
    const settings = sanitizePomodoroSettings({ ...current, ...input });
    await PomodoroSettingsModel.findOneAndUpdate({ user_id: userId }, { user_id: userId, ...settings }, { upsert: true });
    return { success: true, settings };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Saves finished pomos; the same client_id twice is stored once, so the app can retry freely. */
export async function recordPomodorosAction(items: { client_id: string; date: string; started_at: number; ended_at: number; minutes: number; label?: string | null }[]): Promise<{ success: boolean; saved?: string[]; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const saved: string[] = [];
    for (const item of (items || []).slice(0, 50)) {
      const clientId = String(item.client_id || "").slice(0, 64);
      const startedAt = new Date(Number(item.started_at));
      const endedAt = new Date(Number(item.ended_at));
      const minutes = Math.round(Number(item.minutes));
      if (!clientId) continue;
      const valid = DAY_RE.test(item.date) && !Number.isNaN(startedAt.getTime()) && !Number.isNaN(endedAt.getTime())
        && minutes >= 1 && minutes <= 600 && endedAt.getTime() <= Date.now() + 5 * 60_000;
      if (!valid) { saved.push(clientId); continue; } // dropped, so the app stops retrying it
      await PomodoroSession.updateOne(
        { user_id: userId, client_id: clientId },
        { $setOnInsert: { user_id: userId, client_id: clientId, date: item.date, started_at: startedAt, ended_at: endedAt, minutes, label: (item.label || "").trim().slice(0, 80) || null } },
        { upsert: true }
      );
      saved.push(clientId);
    }
    return { success: true, saved };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Remembers when the running phase ends so the server can send a push to a locked phone.
 * `endsAt` null clears it (paused, reset, skipped, or the app already showed the end).
 */
export async function setPomodoroAlarmAction(endsAt: number | null, phase: 'work' | 'short' | 'long' | null): Promise<{ success: boolean }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const at = endsAt ? new Date(Number(endsAt)) : null;
    const ok = at && !Number.isNaN(at.getTime()) && at.getTime() > Date.now() - 60_000 && at.getTime() < Date.now() + 6 * 3600_000;
    await PomodoroSettingsModel.updateOne(
      { user_id: userId },
      { $set: { alarm_at: ok ? at : null, alarm_phase: ok ? phase : null }, $setOnInsert: { user_id: userId } },
      { upsert: true }
    );
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false };
  }
}
