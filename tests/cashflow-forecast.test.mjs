import test from 'node:test';
import assert from 'node:assert/strict';
import { buildForecast, detectRecurring, recurringDates, monthDay, nextMonthDay, monthlyDates } from '../src/lib/cashflow-forecast.ts';

test('month helpers clamp short months', () => {
  assert.equal(monthDay('2027-01-10', 31, 1), '2027-02-28');
  assert.equal(nextMonthDay('2026-12-20', 15), '2027-01-15');
  assert.equal(nextMonthDay('2026-12-20', 20), '2026-12-20');
  assert.deepEqual(monthlyDates('2026-12-25', 25, '2027-02-24'), ['2026-12-25', '2027-01-25']);
});

const bank = { id: 'b', name: 'Ziraat', type: 'bank_account', balance: 3000, includeInTotal: true, currency: 'TRY' };
const card = (debt, statementDay, dueDay) => ({ id: 'c', name: 'Enpara', type: 'credit_card', balance: 0, includeInTotal: true, currency: 'TRY', card: { debt, statementDay, dueDay } });

test('card charges are paid on the due day after the statement, and a shortfall is reported there', () => {
  const f = buildForecast({
    start: '2026-12-20', end: '2027-02-17',
    accounts: [bank, card(1000, 5, 15)],
    charges: [{ name: 'Taksit', amount: 4300, date: '2027-01-02', accountId: 'c', kind: 'installment' }],
    incomes: [],
  });
  // statement on Jan 5 holds 1000 + 4300; paid Jan 15 from 3000 cash
  const pay = f.events.find((e) => e.kind === 'card_payment');
  assert.equal(pay.date, '2027-01-15');
  assert.equal(pay.amount, -5300);
  assert.deepEqual(f.shortfall, { date: '2027-01-15', label: 'Enpara kart ödemesi', amount: 2300 });
  assert.equal(f.dailyAllowance, 0);
});

test('an already-cut statement is paid on the next due day', () => {
  const f = buildForecast({ start: '2026-12-20', end: '2027-01-10', accounts: [bank, card(800, 15, 25)], charges: [], incomes: [] });
  assert.deepEqual(f.events.map((e) => [e.date, e.amount]), [['2026-12-25', -800]]);
});

test('income before a payment covers it, and the allowance is limited by the tightest day', () => {
  const f = buildForecast({
    start: '2026-12-20', end: '2027-01-18',
    accounts: [{ ...bank, balance: 1000 }],
    charges: [{ name: 'Kira', amount: 900, date: '2026-12-29', accountId: null, kind: 'recurring_expense' }],
    incomes: [{ name: 'KYK', amount: 3000, date: '2026-12-29', kind: 'recurring_income' }],
  });
  assert.equal(f.shortfall, null);
  assert.equal(f.endBalance, 3100);
  // Dec 20..Dec 28 (9 days) with 1000 → 111/day is tighter than 3100 over 30 days (103)? 3100/30 = 103.3
  assert.equal(f.dailyAllowance, 103);
  assert.equal(f.allowanceLimitDate, '2027-01-18');
});

test('detects monthly income and rent, skips daily items and one-offs', () => {
  const rows = [
    ...['2026-09-28', '2026-10-28', '2026-11-28'].map((date) => ({ description: 'KYK Burs', amount: 3000, date, type: 'income', accountId: 'b' })),
    ...['2026-10-01', '2026-11-01', '2026-12-01'].map((date) => ({ description: 'Kira', amount: 5000, date, type: 'expense', accountId: 'b' })),
    ...Array.from({ length: 30 }, (_, i) => ({ description: 'Otobüs', amount: 20, date: `2026-11-${String(i + 1).padStart(2, '0')}`, type: 'expense', accountId: 'b' })),
    { description: 'Telefon', amount: 25000, date: '2026-11-10', type: 'expense', accountId: 'c' },
    ...['2026-10-05', '2026-11-05', '2026-12-05'].map((date) => ({ description: 'İşlem', amount: 100, date, type: 'expense', accountId: 'b' })),
  ];
  const found = detectRecurring(rows, '2026-12-19').map((r) => [r.type, r.name, r.amount, r.dayOfMonth]);
  assert.deepEqual(found.sort(), [['expense', 'Kira', 5000, 1], ['income', 'KYK Burs', 3000, 28]]);
});

test('a late income is skipped, a late expense moves to the start', () => {
  const income = { name: 'KYK', amount: 3000, dayOfMonth: 15, type: 'income', accountId: null, lastDate: '2026-11-15' };
  assert.deepEqual(recurringDates(income, '2026-12-20', '2027-02-17'), ['2027-01-15', '2027-02-15']);
  const rent = { ...income, name: 'Kira', type: 'expense' };
  assert.deepEqual(recurringDates(rent, '2026-12-20', '2027-02-17'), ['2026-12-20', '2027-01-15', '2027-02-15']);
});
