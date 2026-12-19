/**
 * Mood journal insights: compares the user's mood (1-5) on days that differ in sleep, exercise,
 * spending and habits, using only their own records. A comparison needs at least
 * MIN_DAYS_PER_GROUP days on each side, otherwise it is left out.
 */

export const MIN_DAYS_PER_GROUP = 3;

export type DaySignals = {
  date: string; // YYYY-MM-DD
  mood: number; // 1..5
  sleepMinutes?: number | null;
  exerciseMinutes?: number | null;
  expense?: number | null; // money spent that day
  habitRatio?: number | null; // 0..1 of active habits completed that day
};

export type MoodInsight = {
  key: 'sleep' | 'exercise' | 'spending' | 'habits';
  withLabel: string; // e.g. "7+ saat uyuduğun günler"
  withoutLabel: string;
  withAvg: number;
  withoutAvg: number;
  withDays: number;
  withoutDays: number;
  diff: number; // withAvg - withoutAvg
};

const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function compare(
  days: DaySignals[],
  key: MoodInsight['key'],
  test: (d: DaySignals) => boolean | null,
  withLabel: string,
  withoutLabel: string,
): MoodInsight | null {
  const yes: number[] = [];
  const no: number[] = [];
  for (const d of days) {
    const r = test(d);
    if (r === null) continue;
    (r ? yes : no).push(d.mood);
  }
  if (yes.length < MIN_DAYS_PER_GROUP || no.length < MIN_DAYS_PER_GROUP) return null;
  const withAvg = avg(yes);
  const withoutAvg = avg(no);
  return { key, withLabel, withoutLabel, withAvg, withoutAvg, withDays: yes.length, withoutDays: no.length, diff: Math.round((withAvg - withoutAvg) * 10) / 10 };
}

/** Insights sorted by how strongly the factor moves the mood, strongest first. */
export function buildMoodInsights(days: DaySignals[], isEn: boolean): MoodInsight[] {
  const spentDays = days.map((d) => d.expense).filter((x): x is number => typeof x === 'number' && x > 0);
  const spendLine = median(spentDays);

  const insights = [
    compare(days, 'sleep', (d) => (d.sleepMinutes ? d.sleepMinutes >= 7 * 60 : null),
      isEn ? 'days you slept 7+ hours' : '7+ saat uyuduğun günler',
      isEn ? 'shorter nights' : 'daha az uyuduğun günler'),
    compare(days, 'exercise', (d) => (d.exerciseMinutes ?? 0) >= 20,
      isEn ? 'days you exercised' : 'spor yaptığın günler',
      isEn ? 'days without exercise' : 'spor yapmadığın günler'),
    compare(days, 'spending', (d) => (spendLine > 0 ? (d.expense ?? 0) > spendLine : null),
      isEn ? 'days you spent more than usual' : 'normalden fazla harcadığın günler',
      isEn ? 'calmer spending days' : 'az harcadığın günler'),
    compare(days, 'habits', (d) => (typeof d.habitRatio === 'number' ? d.habitRatio >= 0.5 : null),
      isEn ? 'days you did at least half your routines' : 'rutinlerinin en az yarısını yaptığın günler',
      isEn ? 'days you skipped them' : 'rutinleri atladığın günler'),
  ].filter((x): x is MoodInsight => x !== null);

  return insights.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}
