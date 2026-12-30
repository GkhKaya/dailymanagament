import { DailyLog } from "@/models/DailyLog";
import { WeightLog } from "@/models/WeightLog";
import { HealthPeriod } from "@/models/HealthPeriod";
import { logDate, needsHealthSetup, trMidnight, type HealthDay, type HealthWeigh } from "@/lib/health-period-rules";
import { User } from "@/models/User";
import { getStandalonePageName } from "@/lib/finance-period-store";

/*
 * Server-only helpers that take the user id explicitly.
 * Kept out of "use server" files so clients cannot call them with someone else's id.
 */

/** The user's current health page: it starts on the day the newest archived page ended. */
export async function getCurrentHealthPeriodForUser(userId: string): Promise<{ id: string | null; startDay: string | null; name: string | null }> {
  const latest = await HealthPeriod.findOne({ user_id: userId }, { end_day: 1, next_name: 1 }).sort({ end_day: -1 })
    .lean<{ _id: unknown; end_day: string; next_name?: string | null } | null>();
  if (latest) return { id: String(latest._id), startDay: latest.end_day, name: latest.next_name || null };
  return { id: null, startDay: null, name: await getStandalonePageName(userId, 'health') };
}

/** The archived page that holds `day`, if any. */
export async function findHealthPeriodForDay(userId: string, day: string): Promise<{ id: string; name: string } | null> {
  const p = await HealthPeriod.findOne(
    { user_id: userId, end_day: { $gt: day }, $or: [{ start_day: null }, { start_day: { $lte: day } }] },
    { name: 1 },
  ).sort({ end_day: 1 }).lean<{ _id: unknown; name: string } | null>();
  return p ? { id: String(p._id), name: p.name } : null;
}

type LeanLog = {
  date: Date;
  totals?: { calories_consumed?: number; calories_burned_exercise?: number; calories_burned_bmr?: number; protein_g?: number };
  sleep?: { duration_minutes?: number };
  exercises?: { duration_minutes?: number; step_count?: number }[];
  meals?: Record<string, { food_name?: string }[]>;
};

/** Daily logs and weigh-ins in the whole days [startDay, endDay) (either bound may be open). */
export async function loadHealthWindow(userId: string, startDay: string | null, endDay: string | null): Promise<{ days: HealthDay[]; weighs: HealthWeigh[] }> {
  const logRange: Record<string, Date> = {};
  const weighRange: Record<string, Date> = {};
  if (startDay) { logRange.$gte = logDate(startDay); weighRange.$gte = trMidnight(startDay); }
  if (endDay) { logRange.$lt = logDate(endDay); weighRange.$lt = trMidnight(endDay); }

  const [logs, weights] = await Promise.all([
    DailyLog.find({ user_id: userId, ...(Object.keys(logRange).length ? { date: logRange } : {}) }, { date: 1, totals: 1, sleep: 1, exercises: 1, meals: 1 }).sort({ date: 1 }).lean<LeanLog[]>(),
    WeightLog.find({ user_id: userId, ...(Object.keys(weighRange).length ? { date: weighRange } : {}) }, { date: 1, weight_kg: 1 }).sort({ date: 1 }).lean<{ date: Date; weight_kg: number }[]>(),
  ]);

  const days: HealthDay[] = logs.map((l) => ({
    day: new Date(l.date).toISOString().slice(0, 10),
    consumed: Math.round(l.totals?.calories_consumed || 0),
    burned: Math.round((l.totals?.calories_burned_exercise || 0) + (l.totals?.calories_burned_bmr || 0)),
    protein: Math.round(l.totals?.protein_g || 0),
    sleepMinutes: l.sleep?.duration_minutes || 0,
    exerciseMinutes: (l.exercises || []).reduce((s, e) => s + (e.duration_minutes || 0), 0),
    steps: (l.exercises || []).reduce((s, e) => s + (e.step_count || 0), 0),
    foods: Object.values(l.meals || {}).flat().map((f) => f?.food_name || '').filter(Boolean),
  }));
  const weighs: HealthWeigh[] = weights.map((w) => ({
    day: new Date(new Date(w.date).getTime() + 3 * 3600000).toISOString().slice(0, 10),
    weight: w.weight_kg,
  }));
  return { days, weighs };
}

/** Whether the current health page still waits for its goals (see needsHealthSetup). */
export async function getHealthSetupPending(userId: string): Promise<boolean> {
  const [latest, user] = await Promise.all([
    HealthPeriod.findOne({ user_id: userId }, { setup_pending: 1, choices: 1 }).sort({ end_day: -1 })
      .lean<{ setup_pending?: boolean; choices?: { goals?: string; calorie_goal?: string } } | null>(),
    User.findById(userId, { target_weight_kg: 1, settings: 1 }).lean<{ target_weight_kg?: number | null; settings?: { daily_calorie_goal?: number | null } } | null>(),
  ]);
  return needsHealthSetup({
    hasArchivedPage: !!latest,
    setupPending: latest?.setup_pending,
    goalsReset: latest?.choices?.goals === 'reset',
    calorieReset: latest?.choices?.calorie_goal === 'reset',
    hasTargetWeight: !!user?.target_weight_kg,
    hasCalorieGoal: !!user?.settings?.daily_calorie_goal,
  });
}

/** The goals were entered (or the user skipped): stop asking on the current health page. */
export async function markHealthSetupDone(userId: string): Promise<void> {
  const latest = await HealthPeriod.findOne({ user_id: userId }, { _id: 1 }).sort({ end_day: -1 }).lean<{ _id: unknown } | null>();
  if (latest) await HealthPeriod.updateOne({ _id: latest._id, user_id: userId }, { $set: { setup_pending: false } });
}
