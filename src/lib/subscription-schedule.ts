/**
 * Subscription billing days, in Türkiye time and independent of the server's time zone.
 * A billing day past the month's end falls on its last day (31 -> 30 April, 28/29 February).
 * Pure so it can be unit tested.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** "YYYY-MM-DD" of the billing day in the given month (month0 may run past 11; it rolls into the next year). */
export function billingDayIn(year: number, month0: number, billingDay: number): string {
  const y = year + Math.floor(month0 / 12);
  const m = ((month0 % 12) + 12) % 12;
  const d = Math.min(Math.max(1, Math.trunc(billingDay)), daysInMonth(y, m));
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}

/** The next billing day strictly after today ("YYYY-MM-DD"): this month's if it is still ahead, else next month's. */
export function nextBillingDay(today: string, billingDay: number): string {
  const y = Number(today.slice(0, 4));
  const m0 = Number(today.slice(5, 7)) - 1;
  const thisMonth = billingDayIn(y, m0, billingDay);
  return thisMonth > today ? thisMonth : billingDayIn(y, m0 + 1, billingDay);
}

/** The billing day one month after the given one, keeping the subscription's own billing day (31 stays 31 when it can). */
export function followingBillingDay(day: string, billingDay: number): string {
  return billingDayIn(Number(day.slice(0, 4)), Number(day.slice(5, 7)), billingDay);
}

/** First instant of a Türkiye day, the moment a subscription is due. */
export const trDayStart = (day: string) => new Date(`${day}T00:00:00+03:00`);
