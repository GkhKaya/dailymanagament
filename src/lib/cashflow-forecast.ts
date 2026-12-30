/**
 * Cash-flow forecast for the next N days: subscriptions, installments, credit card payments,
 * debts the user owes and income/expenses that repeat every month.
 * Pure functions on "YYYY-MM-DD" day strings so they can be unit tested without a database.
 */

/** Same Turkish folding as transaction-suggestions, kept local so node tests can import this file directly. */
function normalizeText(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ForecastAccountType = 'cash' | 'debit_card' | 'bank_account' | 'credit_card' | 'gold';

export type ForecastAccount = {
  id: string;
  name: string;
  type: ForecastAccountType;
  balance: number;
  includeInTotal: boolean;
  currency: string;
  card?: { debt: number; statementDay: number; dueDay: number };
};

export type ForecastCharge = {
  name: string;
  amount: number; // positive
  date: string;
  accountId: string | null; // null = paid from cash/bank
  kind: 'subscription' | 'installment' | 'recurring_expense' | 'debt';
};

export type ForecastIncome = { name: string; amount: number; date: string; kind: 'recurring_income' };

export type ForecastEvent = {
  date: string;
  label: string;
  amount: number; // signed: + money in, - money out of cash/bank
  kind: ForecastCharge['kind'] | 'recurring_income' | 'card_payment';
  balanceAfter: number;
};

export type Forecast = {
  start: string;
  end: string;
  startCash: number;
  events: ForecastEvent[];
  lowest: { date: string; balance: number };
  shortfall: { date: string; label: string; amount: number } | null;
  dailyAllowance: number;
  allowanceLimitDate: string | null; // the day that limits the allowance
  endBalance: number;
};

// ── day-string helpers ──

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** The `dayOfMonth` (clamped to short months) in the month `monthsAfter` months after `day`'s month. */
export function monthDay(day: string, dayOfMonth: number, monthsAfter = 0): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7)) - 1 + monthsAfter;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(dayOfMonth, last))).toISOString().slice(0, 10);
}

/** First date on or after `from` that falls on `dayOfMonth` (clamped). */
export function nextMonthDay(from: string, dayOfMonth: number): string {
  const same = monthDay(from, dayOfMonth, 0);
  return same >= from ? same : monthDay(from, dayOfMonth, 1);
}

/** Monthly dates on `dayOfMonth` starting at `first` (inclusive) up to `end` (inclusive). */
export function monthlyDates(first: string, dayOfMonth: number, end: string): string[] {
  const out: string[] = [];
  for (let k = 0; k < 120; k++) {
    const d = monthDay(first, dayOfMonth, k);
    if (d > end) break;
    if (d >= first) out.push(d);
  }
  return out;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ── recurring income / expense detection ──

export type PastFlow = { description: string; amount: number; date: string; type: 'income' | 'expense'; accountId: string | null };
export type RecurringFlow = { name: string; amount: number; dayOfMonth: number; type: 'income' | 'expense'; accountId: string | null; lastDate: string };

const GENERIC = new Set(['', 'islem', 'gelir', 'gider', 'transaction', 'income', 'expense']);

/**
 * Finds things that happen about once a month (scholarship, salary, rent) in the last ~3 months.
 * Income counts after 2 different months, expenses after 3, so one-off and daily items are left out.
 */
export function detectRecurring(rows: PastFlow[], today: string): RecurringFlow[] {
  const since = addDays(today, -100);
  const groups = new Map<string, PastFlow[]>();
  for (const r of rows) {
    if (r.date < since || r.date > today || !(r.amount > 0)) continue;
    const key = normalizeText(r.description || '');
    if (GENERIC.has(key)) continue;
    const k = `${r.type}|${key}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }

  const out: RecurringFlow[] = [];
  for (const list of groups.values()) {
    const type = list[0].type;
    const months = new Set(list.map((r) => r.date.slice(0, 7)));
    if (months.size < (type === 'income' ? 2 : 3)) continue;
    if (list.length > months.size + 1) continue; // more than about once a month: not a monthly item
    const amounts = list.map((r) => r.amount);
    if (Math.max(...amounts) > Math.min(...amounts) * 1.5) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    if (daysBetween(last.date, today) > 45) continue; // stopped
    out.push({
      name: last.description.trim(),
      amount: Math.round(median(amounts) * 100) / 100,
      dayOfMonth: Math.round(median(list.map((r) => Number(r.date.slice(8, 10))))),
      type,
      accountId: last.accountId,
      lastDate: last.date,
    });
  }
  return out;
}

/** Expected dates of a recurring item in [start, end]. A late income that has not arrived is skipped (conservative); a late expense is moved to `start`. */
export function recurringDates(item: RecurringFlow, start: string, end: string): string[] {
  const dates = monthlyDates(monthDay(item.lastDate, item.dayOfMonth, 1), item.dayOfMonth, end);
  const out: string[] = [];
  for (const d of dates) {
    if (d >= start) out.push(d);
    else if (item.type === 'expense' && !out.includes(start)) out.push(start);
  }
  return out;
}

// ── the forecast ──

// Gold is savings, not money to pay bills with, so it never counts as cash here.
const isCash = (a: ForecastAccount) => a.type !== 'credit_card' && a.type !== 'gold' && a.includeInTotal && (a.currency || 'TRY') === 'TRY';

/**
 * Walks day by day from `start` (usually tomorrow) to `end`.
 * Charges on a credit card raise that card's debt; the card is paid from cash on its due day:
 * the debt at the last statement, or the whole current debt when the statement is already cut.
 */
export function buildForecast(input: {
  start: string;
  end: string;
  accounts: ForecastAccount[];
  charges: ForecastCharge[];
  incomes: ForecastIncome[];
  isEn?: boolean;
}): Forecast {
  const { start, end, accounts, isEn = false } = input;
  const cards = new Map(accounts.filter((a) => a.type === 'credit_card' && a.card).map((a) => [a.id, a]));
  const startCash = Math.round(accounts.filter(isCash).reduce((s, a) => s + a.balance, 0) * 100) / 100;

  const cardState = new Map<string, { debt: number; pending: number | null }>();
  for (const [id, a] of cards) {
    const nextStatement = nextMonthDay(start, a.card!.statementDay);
    const nextDue = nextMonthDay(start, a.card!.dueDay);
    cardState.set(id, { debt: Math.max(0, a.card!.debt), pending: nextDue < nextStatement ? Math.max(0, a.card!.debt) : null });
  }

  const byDay = new Map<string, { charges: ForecastCharge[]; incomes: ForecastIncome[] }>();
  const bucket = (d: string) => {
    const day = d < start ? start : d;
    if (!byDay.has(day)) byDay.set(day, { charges: [], incomes: [] });
    return byDay.get(day)!;
  };
  for (const c of input.charges) if (c.date <= end && c.amount > 0) bucket(c.date).charges.push(c);
  for (const i of input.incomes) if (i.date <= end && i.date >= start && i.amount > 0) bucket(i.date).incomes.push(i);

  const events: ForecastEvent[] = [];
  let cash = startCash;
  let lowest = { date: start, balance: startCash };
  let shortfall: Forecast['shortfall'] = null;
  // Allowance: the most that can be spent every day without the balance going below zero on any day.
  let allowance = Number.POSITIVE_INFINITY;
  let allowanceLimitDate: string | null = null;

  const push = (date: string, label: string, amount: number, kind: ForecastEvent['kind']) => {
    cash = Math.round((cash + amount) * 100) / 100;
    events.push({ date, label, amount, kind, balanceAfter: cash });
    if (cash < lowest.balance) lowest = { date, balance: cash };
    if (cash < 0 && !shortfall) shortfall = { date, label, amount: -cash };
  };

  for (let day = start; day <= end; day = addDays(day, 1)) {
    const today = byDay.get(day);
    // Money in first: a scholarship and a card payment on the same day should net out.
    for (const i of today?.incomes ?? []) push(day, i.name, i.amount, i.kind);
    for (const c of today?.charges ?? []) {
      const card = c.accountId ? cardState.get(c.accountId) : undefined;
      if (card) card.debt += c.amount;
      else push(day, c.name, -c.amount, c.kind);
    }
    for (const [id, a] of cards) {
      const st = cardState.get(id)!;
      if (day === monthDay(day, a.card!.statementDay)) st.pending = st.debt;
      if (day === monthDay(day, a.card!.dueDay) && st.pending !== null) {
        const pay = Math.round(st.pending * 100) / 100;
        st.debt = Math.max(0, st.debt - pay);
        st.pending = null;
        if (pay > 0) push(day, isEn ? `${a.name} card payment` : `${a.name} kart ödemesi`, -pay, 'card_payment');
      }
    }
    const perDay = cash / (daysBetween(start, day) + 1);
    if (perDay < allowance) { allowance = perDay; allowanceLimitDate = day; }
  }

  return {
    start,
    end,
    startCash,
    events,
    lowest,
    shortfall,
    dailyAllowance: Math.max(0, Math.floor(Number.isFinite(allowance) ? allowance : 0)),
    allowanceLimitDate,
    endBalance: cash,
  };
}
