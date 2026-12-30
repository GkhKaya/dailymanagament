"use server";

import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { User } from "@/models/User";
import { WorkoutRoutine } from "@/models/WorkoutRoutine";
import { SavedFood } from "@/models/SavedFood";
import { HealthPeriod } from "@/models/HealthPeriod";
import { trDay } from "@/lib/weekly-summary";
import { DailyLog } from "@/models/DailyLog";
import { WeightLog } from "@/models/WeightLog";
import { parsePageDeleteMode, type PageDeleteMode } from "@/lib/page-delete-rules";
import { getCurrentHealthPeriodForUser, loadHealthWindow, markHealthSetupDone } from "@/lib/health-period-store";
import { getStandalonePageName, setStandalonePageName } from "@/lib/finance-period-store";
import { logDate, monthlyBreakdown, summarizeHealth, topFoods, trMidnight, type HealthDay, type HealthMonth, type HealthPageStats } from "@/lib/health-period-rules";

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

export type HealthChoices = { goals: 'keep' | 'reset'; calorieGoal: 'keep' | 'reset'; workout: 'keep' | 'progress' | 'clear'; savedFoods: 'keep' | 'clear' };

export type HealthPeriodSummary = { id: string; name: string; startDay: string | null; endDay: string; stats: HealthPageStats };

export type HealthCarryOver = {
  currentStartDay: string | null;
  goals: { currentWeight: number | null; targetWeight: number | null; targetDate: string | null; calorieGoal: number | null };
  workout: { days: number; exercises: number; completedSets: number };
  savedFoods: number;
  stats: HealthPageStats; // the page that would be archived
};

export type HealthPeriodDetail = HealthPeriodSummary & {
  nextName: string | null;
  choices: HealthChoices;
  goals: HealthCarryOver['goals'];
  workout: { name: string; exercises: { name: string; sets: number; reps: string; weight: number }[] }[];
  savedFoods: { name: string; serving: string; calories: number }[];
  months: HealthMonth[];
  topFoods: { name: string; days: number }[];
  days: HealthDay[]; // newest first
  weighs: { day: string; weight: number }[];
};

type LeanPeriod = {
  _id: mongoose.Types.ObjectId;
  name: string;
  next_name?: string | null;
  start_day: string | null;
  end_day: string;
  stats?: HealthPageStats;
  goals_snapshot?: { current_weight_kg?: number | null; target_weight_kg?: number | null; target_weight_date?: Date | null; daily_calorie_goal?: number | null };
  workout_snapshot?: { day_name?: string; exercises?: { name?: string; sets?: number; reps?: string; weight_kg?: number }[] }[];
  saved_foods_snapshot?: { food_name?: string; serving_description?: string; calories?: number }[];
  choices?: { goals?: string; calorie_goal?: string; workout?: string; saved_foods?: string };
};

const toSummary = (p: LeanPeriod): HealthPeriodSummary => ({
  id: p._id.toString(),
  name: p.name,
  startDay: p.start_day,
  endDay: p.end_day,
  stats: (p.stats || summarizeHealth([], [])) as HealthPageStats,
});

export async function listHealthPeriodsAction(): Promise<{ success: boolean; currentStartDay: string | null; currentName: string | null; periods: HealthPeriodSummary[]; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const rows = await HealthPeriod.find({ user_id: userId }, { name: 1, next_name: 1, start_day: 1, end_day: 1, stats: 1 }).sort({ end_day: -1 }).lean<LeanPeriod[]>();
    const currentName = rows.length ? (rows[0].next_name ?? null) : await getStandalonePageName(userId, 'health');
    return { success: true, currentStartDay: rows[0]?.end_day ?? null, currentName, periods: rows.map(toSummary) };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, currentStartDay: null, currentName: null, periods: [], error: (e as Error).message };
  }
}

/** What the current page holds and what can be kept or reset when a new one opens. */
export async function getHealthCarryOverAction(): Promise<{ success: boolean; data?: HealthCarryOver; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const current = await getCurrentHealthPeriodForUser(userId);
    const [user, routine, savedFoods, window] = await Promise.all([
      User.findById(userId, { current_weight_kg: 1, target_weight_kg: 1, target_weight_date: 1, settings: 1 }).lean<{ current_weight_kg?: number; target_weight_kg?: number; target_weight_date?: Date; settings?: { daily_calorie_goal?: number | null } } | null>(),
      WorkoutRoutine.findOne({ user_id: userId }, { days: 1 }).lean<{ days?: { exercises?: { sets_detail?: { completed?: boolean }[] }[] }[] } | null>(),
      SavedFood.countDocuments({ user_id: userId }),
      loadHealthWindow(userId, current.startDay, null),
    ]);
    const days = routine?.days || [];
    const exercises = days.flatMap((d) => d.exercises || []);
    return {
      success: true,
      data: {
        currentStartDay: current.startDay,
        goals: {
          currentWeight: user?.current_weight_kg ?? null,
          targetWeight: user?.target_weight_kg ?? null,
          targetDate: user?.target_weight_date ? new Date(user.target_weight_date).toISOString() : null,
          calorieGoal: user?.settings?.daily_calorie_goal ?? null,
        },
        workout: { days: days.length, exercises: exercises.length, completedSets: exercises.flatMap((e) => e.sets_detail || []).filter((s) => s.completed).length },
        savedFoods,
        stats: summarizeHealth(window.days, window.weighs),
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Archives the current health page and opens a new one starting today. Daily logs and weigh-ins are never
 * touched; the chosen goals, workout program and saved foods are saved on the archived page, then reset.
 */
export async function startNewHealthPeriodAction(data: { name: string; nextName: string; choices: HealthChoices }): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const name = (data.name || '').trim().slice(0, 60);
    const nextName = (data.nextName || '').trim().slice(0, 60);
    if (!name || !nextName) return { success: false, error: 'Sayfa adları gerekli.' };
    const c = data.choices || ({} as HealthChoices);
    const choices: HealthChoices = {
      goals: c.goals === 'reset' ? 'reset' : 'keep',
      calorieGoal: c.calorieGoal === 'reset' ? 'reset' : 'keep',
      workout: c.workout === 'progress' || c.workout === 'clear' ? c.workout : 'keep',
      savedFoods: c.savedFoods === 'clear' ? 'clear' : 'keep',
    };

    const today = trDay(new Date());
    const current = await getCurrentHealthPeriodForUser(userId);
    if (current.startDay && current.startDay >= today) {
      return { success: false, error: 'Bugün zaten yeni bir sağlık sayfası açtın. Yarın tekrar açabilirsin.' };
    }

    const [user, routine, savedFoods, window] = await Promise.all([
      User.findById(userId, { current_weight_kg: 1, target_weight_kg: 1, target_weight_date: 1, settings: 1 }).lean<{ current_weight_kg?: number; target_weight_kg?: number; target_weight_date?: Date; settings?: { daily_calorie_goal?: number | null } } | null>(),
      WorkoutRoutine.findOne({ user_id: userId }).lean<{ days?: unknown[] } | null>(),
      SavedFood.find({ user_id: userId }).lean<Record<string, unknown>[]>(),
      loadHealthWindow(userId, current.startDay, today),
    ]);

    await HealthPeriod.create({
      user_id: userId,
      name,
      next_name: nextName,
      start_day: current.startDay,
      end_day: today,
      stats: summarizeHealth(window.days, window.weighs),
      goals_snapshot: {
        current_weight_kg: user?.current_weight_kg ?? null,
        target_weight_kg: user?.target_weight_kg ?? null,
        target_weight_date: user?.target_weight_date ?? null,
        daily_calorie_goal: user?.settings?.daily_calorie_goal ?? null,
      },
      workout_snapshot: routine?.days || [],
      saved_foods_snapshot: savedFoods.map(({ _id, user_id, ...rest }) => { void _id; void user_id; return rest; }),
      choices: { goals: choices.goals, calorie_goal: choices.calorieGoal, workout: choices.workout, saved_foods: choices.savedFoods },
      setup_pending: choices.goals === 'reset' || choices.calorieGoal === 'reset',
    });

    const userUpdate: Record<string, unknown> = {};
    if (choices.goals === 'reset') userUpdate.$unset = { target_weight_kg: 1, target_weight_date: 1 };
    if (choices.calorieGoal === 'reset') userUpdate.$set = { 'settings.daily_calorie_goal': null };
    await Promise.all([
      Object.keys(userUpdate).length ? User.updateOne({ _id: userId }, userUpdate) : null,
      choices.workout === 'clear' ? WorkoutRoutine.updateOne({ user_id: userId }, { $set: { days: [] } }) : null,
      choices.workout === 'progress' ? clearCompletedSets(userId) : null,
      choices.savedFoods === 'clear' ? SavedFood.deleteMany({ user_id: userId }) : null,
    ]);

    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Unticks every set of the program (some exercises have no sets_detail, so a positional update would fail). */
async function clearCompletedSets(userId: string) {
  const routine = await WorkoutRoutine.findOne({ user_id: userId });
  if (!routine) return;
  for (const day of routine.days || []) {
    for (const ex of day.exercises || []) {
      for (const set of ex.sets_detail || []) set.completed = false;
    }
  }
  routine.markModified('days');
  await routine.save();
}

export async function getHealthPeriodDetailAction(id: string): Promise<{ success: boolean; data?: HealthPeriodDetail; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
    const p = await HealthPeriod.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId }).lean<LeanPeriod | null>();
    if (!p) return { success: false, error: 'Sayfa bulunamadı.' };
    const { days, weighs } = await loadHealthWindow(userId, p.start_day, p.end_day);
    const g = p.goals_snapshot || {};
    const ch = p.choices || {};
    return {
      success: true,
      data: {
        ...toSummary(p),
        stats: summarizeHealth(days, weighs), // recomputed: logs added later to old days count too
        nextName: p.next_name ?? null,
        choices: {
          goals: ch.goals === 'reset' ? 'reset' : 'keep',
          calorieGoal: ch.calorie_goal === 'reset' ? 'reset' : 'keep',
          workout: ch.workout === 'progress' || ch.workout === 'clear' ? ch.workout : 'keep',
          savedFoods: ch.saved_foods === 'clear' ? 'clear' : 'keep',
        },
        goals: {
          currentWeight: g.current_weight_kg ?? null,
          targetWeight: g.target_weight_kg ?? null,
          targetDate: g.target_weight_date ? new Date(g.target_weight_date).toISOString() : null,
          calorieGoal: g.daily_calorie_goal ?? null,
        },
        workout: (p.workout_snapshot || []).map((d) => ({
          name: d.day_name || '',
          exercises: (d.exercises || []).map((e) => ({ name: e.name || '', sets: Number(e.sets) || 0, reps: String(e.reps || ''), weight: Number(e.weight_kg) || 0 })),
        })),
        savedFoods: (p.saved_foods_snapshot || []).map((f) => ({ name: f.food_name || '', serving: f.serving_description || '', calories: Math.round(f.calories || 0) })),
        months: monthlyBreakdown(days, weighs),
        topFoods: topFoods(days, 10),
        days: [...days].reverse(),
        weighs,
      },
    };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Renames an archived page, or the current one ("current", once a page was archived). */
export async function renameHealthPeriodAction(id: string, name: string): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const clean = (name || '').trim().slice(0, 60);
    if (!clean) return { success: false, error: 'Sayfa adı gerekli.' };
    if (id === 'current') {
      const current = await getCurrentHealthPeriodForUser(userId);
      if (current.id) await HealthPeriod.updateOne({ _id: current.id, user_id: userId }, { $set: { next_name: clean } });
      else await setStandalonePageName(userId, 'health', clean);
    } else {
      if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
      const res = await HealthPeriod.updateOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId }, { $set: { name: clean } });
      if (res.matchedCount === 0) return { success: false, error: 'Sayfa bulunamadı.' };
    }
    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Brings something saved on an archived page back:
 * - workout: replaces the current program with the archived one (completed sets cleared)
 * - savedFoods: adds the archived saved foods that are not already saved
 * - goals: sets the weight goal and calorie goal back to the archived values
 */
export async function restoreFromHealthPeriodAction(id: string, what: 'workout' | 'savedFoods' | 'goals'): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
    const p = await HealthPeriod.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId }).lean<LeanPeriod & { workout_snapshot?: Record<string, unknown>[]; saved_foods_snapshot?: Record<string, unknown>[] } | null>();
    if (!p) return { success: false, error: 'Sayfa bulunamadı.' };

    if (what === 'workout') {
      const strip = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(strip);
        if (v && typeof v === 'object' && !(v instanceof Date)) {
          const out: Record<string, unknown> = {};
          for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
            if (k === '_id') continue;
            out[k] = k === 'completed' ? false : strip(val);
          }
          return out;
        }
        return v;
      };
      const days = strip(p.workout_snapshot || []) as unknown[];
      if (days.length === 0) return { success: false, error: 'Bu sayfada kayıtlı antrenman programı yok.' };
      await WorkoutRoutine.updateOne({ user_id: userId }, { $set: { days } }, { upsert: true });
      revalidatePath('/dashboard');
      return { success: true, count: days.length };
    }

    if (what === 'savedFoods') {
      const snapshot = (p.saved_foods_snapshot || []) as Record<string, unknown>[];
      const existing = await SavedFood.find({ user_id: userId }, { food_name: 1 }).lean<{ food_name: string }[]>();
      const have = new Set(existing.map((f) => f.food_name.toLocaleLowerCase('tr').trim()));
      const toAdd = snapshot
        .filter((f) => typeof f.food_name === 'string' && !have.has((f.food_name as string).toLocaleLowerCase('tr').trim()))
        .map((f) => {
          const { created_at, ...rest } = f;
          void created_at;
          return { ...rest, user_id: userId };
        });
      if (toAdd.length) await SavedFood.insertMany(toAdd);
      revalidatePath('/dashboard');
      return { success: true, count: toAdd.length };
    }

    const g = p.goals_snapshot || {};
    const set: Record<string, unknown> = { 'settings.daily_calorie_goal': g.daily_calorie_goal ?? null };
    const unset: Record<string, 1> = {};
    if (g.target_weight_kg) set.target_weight_kg = g.target_weight_kg; else unset.target_weight_kg = 1;
    if (g.target_weight_date) set.target_weight_date = g.target_weight_date; else unset.target_weight_date = 1;
    await User.updateOne({ _id: userId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}

/** Marks the current health page as set up (or skipped), so the dashboard stops asking for goals. */
export async function completeHealthSetupAction(): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    await markHealthSetupDone(await getUserId());
    revalidatePath('/dashboard');
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * Deletes an archived health page. The page after it (archived, or the current one) takes over its days.
 * merge: daily logs and weigh-ins stay and now belong to that next page. purge: they are deleted with it.
 */
export async function deleteHealthPeriodAction(id: string, modeInput: PageDeleteMode): Promise<{ success: boolean; deleted?: number; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    if (!mongoose.Types.ObjectId.isValid(id)) return { success: false, error: 'Sayfa bulunamadı.' };
    const mode = parsePageDeleteMode(modeInput);
    const page = await HealthPeriod.findOne({ _id: new mongoose.Types.ObjectId(id), user_id: userId })
      .lean<{ _id: mongoose.Types.ObjectId; start_day: string | null; end_day: string; next_name?: string | null; setup_pending?: boolean } | null>();
    if (!page) return { success: false, error: 'Sayfa bulunamadı.' };

    const [prev, next] = await Promise.all([
      HealthPeriod.findOne({ user_id: userId, end_day: { $lt: page.end_day } }, { _id: 1 }).sort({ end_day: -1 }).lean<{ _id: mongoose.Types.ObjectId } | null>(),
      HealthPeriod.findOne({ user_id: userId, end_day: { $gt: page.end_day } }, { _id: 1, end_day: 1 }).sort({ end_day: 1 }).lean<{ _id: mongoose.Types.ObjectId; end_day: string } | null>(),
    ]);
    if (!next && page.setup_pending === true) {
      return { success: false, error: 'Önce şu anki sayfanın hedeflerini girip kurulumu bitir, sonra bu sayfayı silebilirsin.' };
    }

    let deleted = 0;
    if (mode === 'purge') {
      const logRange: Record<string, Date> = { $lt: logDate(page.end_day) };
      const weighRange: Record<string, Date> = { $lt: trMidnight(page.end_day) };
      if (page.start_day) { logRange.$gte = logDate(page.start_day); weighRange.$gte = trMidnight(page.start_day); }
      const [logs, weighs] = await Promise.all([
        DailyLog.deleteMany({ user_id: userId, date: logRange }),
        WeightLog.deleteMany({ user_id: userId, date: weighRange }),
      ]);
      deleted = (logs.deletedCount ?? 0) + (weighs.deletedCount ?? 0);
    }

    if (next) {
      const window = await loadHealthWindow(userId, page.start_day, next.end_day);
      await HealthPeriod.updateOne({ _id: next._id, user_id: userId }, {
        $set: { start_day: page.start_day ?? null, stats: summarizeHealth(window.days, window.weighs) },
      });
    }
    if (prev) {
      const set: Record<string, unknown> = { next_name: page.next_name ?? null };
      if (!next) set.setup_pending = false;
      await HealthPeriod.updateOne({ _id: prev._id, user_id: userId }, { $set: set });
    } else if (!next) {
      await setStandalonePageName(userId, 'health', page.next_name ?? null);
    }
    await HealthPeriod.deleteOne({ _id: page._id, user_id: userId });

    revalidatePath('/dashboard');
    return { success: true, deleted };
  } catch (e: unknown) {
    console.error(e);
    return { success: false, error: (e as Error).message };
  }
}
