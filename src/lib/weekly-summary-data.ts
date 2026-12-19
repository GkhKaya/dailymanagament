import { Transaction } from '@/models/Transaction';
import { DailyLog } from '@/models/DailyLog';
import { DailyHabit } from '@/models/DailyHabit';
import { MoodEntry } from '@/models/MoodEntry';
import { User } from '@/models/User';
import { weekOf, type WeeklySummaryData } from '@/lib/weekly-summary';

/**
 * Collects one user's week (Monday–Sunday, Türkiye time) across finance, food, exercise, sleep,
 * mood and routines. Server-only: not a server action, so it cannot be called with another user's id.
 */
export async function computeWeeklySummary(userId: string, anyInstantInWeek: Date): Promise<WeeklySummaryData> {
  const week = weekOf(anyInstantInWeek);
  const prev = weekOf(new Date(week.startAt.getTime() - 86400000));

  const [spendRows, prevSpend, incomeRows, logs, habits, moods, user] = await Promise.all([
    Transaction.aggregate<{ _id: string | null; total: number }>([
      { $match: { user_id: userId, type: 'expense', is_deleted: { $ne: true }, date: { $gte: week.startAt, $lte: week.endAt } } },
      { $group: { _id: '$category_id', total: { $sum: { $toDouble: '$amount' } } } },
      { $sort: { total: -1 } },
      { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'cat' } },
      { $project: { _id: { $ifNull: [{ $arrayElemAt: ['$cat.name', 0] }, null] }, total: 1 } },
    ]),
    Transaction.aggregate<{ total: number }>([
      { $match: { user_id: userId, type: 'expense', is_deleted: { $ne: true }, date: { $gte: prev.startAt, $lte: prev.endAt } } },
      { $group: { _id: null, total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    Transaction.aggregate<{ total: number }>([
      { $match: { user_id: userId, type: 'income', is_deleted: { $ne: true }, date: { $gte: week.startAt, $lte: week.endAt } } },
      { $group: { _id: null, total: { $sum: { $toDouble: '$amount' } } } },
    ]),
    // Daily logs are stored at UTC midnight of the local day.
    DailyLog.find({ user_id: userId, date: { $gte: new Date(`${week.start}T00:00:00Z`), $lte: new Date(`${week.end}T23:59:59Z`) } }, { totals: 1, sleep: 1, exercises: 1 })
      .lean<{ totals?: { calories_consumed?: number }; sleep?: { duration_minutes?: number }; exercises?: { duration_minutes?: number }[] }[]>(),
    DailyHabit.find({ user_id: userId, is_active: true }, { completed_dates: 1 }).lean<{ completed_dates?: string[] }[]>(),
    MoodEntry.find({ user_id: userId, date: { $gte: week.start, $lte: week.end } }, { mood: 1 }).lean<{ mood: number }[]>(),
    User.findById(userId, { 'settings.daily_calorie_goal': 1 }).lean<{ settings?: { daily_calorie_goal?: number | null } } | null>(),
  ]);

  const spent = spendRows.reduce((s, r) => s + r.total, 0);
  const top = spendRows[0];
  const foodDays = logs.filter((l) => (l.totals?.calories_consumed || 0) > 0);
  const exerciseDays = logs.filter((l) => (l.exercises || []).some((e) => (e.duration_minutes || 0) > 0));
  const exerciseMinutes = logs.reduce((s, l) => s + (l.exercises || []).reduce((a, e) => a + (e.duration_minutes || 0), 0), 0);
  const sleepDays = logs.filter((l) => (l.sleep?.duration_minutes || 0) > 0);

  const weekDays = Array.from({ length: 7 }, (_, i) => new Date(new Date(`${week.start}T00:00:00Z`).getTime() + i * 86400000).toISOString().slice(0, 10));
  const routineSlots = habits.length * 7;
  const routineDone = habits.reduce((s, h) => s + (h.completed_dates || []).filter((d) => weekDays.includes(d)).length, 0);

  return {
    weekStart: week.start,
    weekEnd: week.end,
    spent: Math.round(spent * 100) / 100,
    spentPrevWeek: Math.round((prevSpend[0]?.total || 0) * 100) / 100,
    topCategory: top && top._id ? { name: top._id, amount: Math.round(top.total) } : null,
    income: Math.round((incomeRows[0]?.total || 0) * 100) / 100,
    foodDaysLogged: foodDays.length,
    avgCalories: foodDays.length ? Math.round(foodDays.reduce((s, l) => s + (l.totals?.calories_consumed || 0), 0) / foodDays.length) : null,
    calorieGoal: user?.settings?.daily_calorie_goal || null,
    exerciseDays: exerciseDays.length,
    exerciseMinutes: Math.round(exerciseMinutes),
    avgSleepMinutes: sleepDays.length ? Math.round(sleepDays.reduce((s, l) => s + (l.sleep?.duration_minutes || 0), 0) / sleepDays.length) : null,
    moodAvg: moods.length ? Math.round((moods.reduce((s, m) => s + m.mood, 0) / moods.length) * 10) / 10 : null,
    moodDays: moods.length,
    routineRate: routineSlots > 0 ? routineDone / routineSlots : null,
  };
}
