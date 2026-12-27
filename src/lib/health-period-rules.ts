/**
 * Health "pages". Opening a new page archives the daily logs and weigh-ins before it: health views then
 * start at the page's first day, and old days stay readable on the archived page. Nothing is deleted.
 * Pages are whole days ("YYYY-MM-DD", Türkiye time) because daily logs are stored per day.
 * Pure functions so they can be unit tested without a database.
 */

export type HealthDay = {
  day: string; // YYYY-MM-DD
  consumed: number;
  burned: number; // exercise + BMR
  protein: number;
  sleepMinutes: number;
  exerciseMinutes: number;
  steps: number;
  foods: string[];
};

export type HealthWeigh = { day: string; weight: number };

export type HealthPageStats = {
  loggedDays: number; // days with any food
  avgConsumed: number;
  avgBurned: number;
  avgProtein: number;
  sleepDays: number;
  avgSleepMinutes: number;
  exerciseDays: number;
  totalExerciseMinutes: number;
  totalSteps: number;
  startWeight: number | null;
  endWeight: number | null;
  minWeight: number | null;
  maxWeight: number | null;
  weighIns: number;
};

export type HealthMonth = {
  month: string; // YYYY-MM
  loggedDays: number;
  avgConsumed: number;
  avgSleepMinutes: number;
  exerciseMinutes: number;
  steps: number;
  endWeight: number | null;
};

const avg = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);

/** Averages count only days that have that kind of record, so an unlogged day does not pull them down. */
export function summarizeHealth(days: HealthDay[], weighs: HealthWeigh[]): HealthPageStats {
  const food = days.filter((d) => d.consumed > 0);
  const sleep = days.filter((d) => d.sleepMinutes > 0);
  const exercise = days.filter((d) => d.exerciseMinutes > 0 || d.steps > 0);
  const w = [...weighs].sort((a, b) => a.day.localeCompare(b.day));
  const weights = w.map((x) => x.weight);
  return {
    loggedDays: food.length,
    avgConsumed: avg(food.map((d) => d.consumed)),
    avgBurned: avg(food.map((d) => d.burned)),
    avgProtein: avg(food.map((d) => d.protein)),
    sleepDays: sleep.length,
    avgSleepMinutes: avg(sleep.map((d) => d.sleepMinutes)),
    exerciseDays: exercise.length,
    totalExerciseMinutes: days.reduce((s, d) => s + d.exerciseMinutes, 0),
    totalSteps: days.reduce((s, d) => s + d.steps, 0),
    startWeight: weights.length ? weights[0] : null,
    endWeight: weights.length ? weights[weights.length - 1] : null,
    minWeight: weights.length ? Math.min(...weights) : null,
    maxWeight: weights.length ? Math.max(...weights) : null,
    weighIns: weights.length,
  };
}

/** One row per month, newest first. */
export function monthlyBreakdown(days: HealthDay[], weighs: HealthWeigh[]): HealthMonth[] {
  const months = new Set([...days.map((d) => d.day.slice(0, 7)), ...weighs.map((w) => w.day.slice(0, 7))]);
  return [...months].sort().reverse().map((month) => {
    const inMonth = days.filter((d) => d.day.startsWith(month));
    const food = inMonth.filter((d) => d.consumed > 0);
    const sleep = inMonth.filter((d) => d.sleepMinutes > 0);
    const w = weighs.filter((x) => x.day.startsWith(month)).sort((a, b) => a.day.localeCompare(b.day));
    return {
      month,
      loggedDays: food.length,
      avgConsumed: avg(food.map((d) => d.consumed)),
      avgSleepMinutes: avg(sleep.map((d) => d.sleepMinutes)),
      exerciseMinutes: inMonth.reduce((s, d) => s + d.exerciseMinutes, 0),
      steps: inMonth.reduce((s, d) => s + d.steps, 0),
      endWeight: w.length ? w[w.length - 1].weight : null,
    };
  });
}

/** Foods eaten most often (counted once per day), case and spacing ignored. */
export function topFoods(days: HealthDay[], limit = 10): { name: string; days: number }[] {
  const counts = new Map<string, { name: string; days: number }>();
  for (const d of days) {
    const seen = new Set<string>();
    for (const raw of d.foods) {
      const name = (raw || '').trim();
      const key = name.toLocaleLowerCase('tr').replace(/\s+/g, ' ');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const cur = counts.get(key);
      if (cur) cur.days += 1; else counts.set(key, { name, days: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'tr')).slice(0, limit);
}

/** The later of two day strings; null counts as "no bound". */
export function laterDay(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/** UTC midnight of a day: how DailyLog stores its date. */
export const logDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** Midnight in Türkiye: the first instant of the day, for weigh-ins stored with their time. */
export const trMidnight = (day: string) => new Date(`${day}T00:00:00+03:00`);

/**
 * Whether opening the dashboard should first ask for the health goals again: the current page was opened with
 * the weight goal or calorie goal reset. Pages from before setup_pending existed (undefined) count as waiting
 * only while the reset goal is still empty.
 */
export function needsHealthSetup(input: {
  hasArchivedPage: boolean;
  setupPending: boolean | null | undefined;
  goalsReset: boolean;
  calorieReset: boolean;
  hasTargetWeight: boolean;
  hasCalorieGoal: boolean;
}): boolean {
  if (!input.hasArchivedPage || input.setupPending === false) return false;
  if (input.setupPending === true) return true;
  return (input.goalsReset && !input.hasTargetWeight) || (input.calorieReset && !input.hasCalorieGoal);
}
