/**
 * Weekly summary: one short report across money, food, exercise, sleep, mood and routines.
 * Weeks run Monday–Sunday in Türkiye time (UTC+3, no daylight saving since 2016).
 */

const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

export type WeeklySummaryData = {
  weekStart: string; // Monday, YYYY-MM-DD
  weekEnd: string; // Sunday, YYYY-MM-DD
  spent: number;
  spentPrevWeek: number;
  topCategory: { name: string; amount: number } | null;
  income: number;
  foodDaysLogged: number;
  avgCalories: number | null;
  calorieGoal: number | null;
  exerciseDays: number;
  exerciseMinutes: number;
  avgSleepMinutes: number | null;
  moodAvg: number | null;
  moodDays: number;
  routineRate: number | null; // 0..1
};

/** Türkiye-local calendar day for an instant. */
export function trDay(instant: Date): string {
  return new Date(instant.getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** Monday..Sunday of the week containing `instant`, plus the UTC instants that bound it. */
export function weekOf(instant: Date): { start: string; end: string; startAt: Date; endAt: Date } {
  const local = new Date(instant.getTime() + TR_OFFSET_MS);
  const dow = (local.getUTCDay() + 6) % 7; // 0 = Monday
  const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow));
  const nextMonday = new Date(monday.getTime() + 7 * 86400000);
  return {
    start: monday.toISOString().slice(0, 10),
    end: new Date(nextMonday.getTime() - 86400000).toISOString().slice(0, 10),
    startAt: new Date(monday.getTime() - TR_OFFSET_MS),
    endAt: new Date(nextMonday.getTime() - TR_OFFSET_MS - 1),
  };
}

/** The summary is sent on Sunday from 20:00 Türkiye time. */
export function isWeeklySummaryTime(instant: Date): boolean {
  const local = new Date(instant.getTime() + TR_OFFSET_MS);
  return local.getUTCDay() === 0 && local.getUTCHours() >= 20;
}

/** Which week the in-app card shows: this week from Sunday 18:00, last week on Monday and Tuesday, otherwise none. */
export function weekToShow(instant: Date): Date | null {
  const local = new Date(instant.getTime() + TR_OFFSET_MS);
  const day = local.getUTCDay();
  if (day === 0 && local.getUTCHours() >= 18) return instant;
  if (day === 1 || day === 2) return new Date(instant.getTime() - 3 * 86400000);
  return null;
}

const tl = (n: number) => `${Math.round(n).toLocaleString('tr-TR')} TL`;

/** Percentage change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Lines for the in-app card, most telling first. Empty areas are skipped instead of showing zeros. */
export function summaryLines(d: WeeklySummaryData, isEn: boolean): string[] {
  const lines: string[] = [];
  if (d.spent > 0) {
    const pct = percentChange(d.spent, d.spentPrevWeek);
    const cmp = pct === null ? '' : isEn
      ? ` (${pct >= 0 ? `${pct}% more` : `${-pct}% less`} than last week)`
      : ` (geçen haftadan %${Math.abs(pct)} ${pct >= 0 ? 'fazla' : 'az'})`;
    const top = d.topCategory ? (isEn ? `, mostly ${d.topCategory.name} ${tl(d.topCategory.amount)}` : `, en çok ${d.topCategory.name}: ${tl(d.topCategory.amount)}`) : '';
    lines.push(isEn ? `Spent ${tl(d.spent)}${cmp}${top}.` : `${tl(d.spent)} harcadın${cmp}${top}.`);
  }
  if (d.foodDaysLogged > 0 && d.avgCalories !== null) {
    const goal = d.calorieGoal ? (isEn ? ` (goal ${d.calorieGoal})` : ` (hedef ${d.calorieGoal})`) : '';
    lines.push(isEn ? `Logged food on ${d.foodDaysLogged}/7 days, ${d.avgCalories} kcal a day${goal}.` : `7 günün ${d.foodDaysLogged}'inde yemek girdin, günde ortalama ${d.avgCalories} kcal${goal}.`);
  }
  if (d.exerciseDays > 0) {
    lines.push(isEn ? `Exercised on ${d.exerciseDays} days, ${d.exerciseMinutes} minutes in total.` : `${d.exerciseDays} gün spor, toplam ${d.exerciseMinutes} dakika.`);
  }
  if (d.avgSleepMinutes !== null) {
    const h = Math.floor(d.avgSleepMinutes / 60);
    const m = d.avgSleepMinutes % 60;
    lines.push(isEn ? `Slept ${h}h ${m}m a night on average.` : `Gecede ortalama ${h} sa ${m} dk uyudun.`);
  }
  if (d.moodAvg !== null) {
    lines.push(isEn ? `Mood averaged ${d.moodAvg}/5 over ${d.moodDays} days.` : `Ruh halin ${d.moodDays} günde ortalama ${d.moodAvg}/5.`);
  }
  if (d.routineRate !== null) {
    lines.push(isEn ? `Kept ${Math.round(d.routineRate * 100)}% of your daily routines.` : `Günlük rutinlerinin %${Math.round(d.routineRate * 100)}'ini yaptın.`);
  }
  return lines;
}

/** Short push notification text (title + one or two short lines). */
export function pushText(d: WeeklySummaryData): { title: string; body: string } {
  const parts: string[] = [];
  if (d.spent > 0) {
    const pct = percentChange(d.spent, d.spentPrevWeek);
    parts.push(`${tl(d.spent)} harcama${pct === null ? '' : ` (%${Math.abs(pct)} ${pct >= 0 ? '↑' : '↓'})`}`);
  }
  if (d.exerciseDays > 0) parts.push(`${d.exerciseDays} gün spor`);
  if (d.avgSleepMinutes !== null) parts.push(`${(d.avgSleepMinutes / 60).toFixed(1)} sa uyku`);
  if (d.moodAvg !== null) parts.push(`ruh hali ${d.moodAvg}/5`);
  return {
    title: 'Haftalık özetin hazır',
    body: parts.length > 0 ? parts.join(' · ') : 'Bu hafta kayıt girmedin. Yeni haftaya küçük bir hedefle başla.',
  };
}
