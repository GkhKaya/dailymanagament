import test from 'node:test';
import assert from 'node:assert/strict';
import { currentPeriodStart, statsWindowStart, defaultPeriodName, summarizeTransactions, placeInCurrentPeriod } from '../src/lib/finance-period-rules.ts';

test('current page starts at the newest archived end', () => {
  assert.equal(currentPeriodStart([]), null);
  const a = new Date('2025-12-31T21:00:00Z');
  const b = new Date('2026-12-31T21:00:00Z');
  assert.equal(currentPeriodStart([a, b]).getTime(), b.getTime());
});

test('monthly totals never count transactions from before the page start', () => {
  const monthStart = new Date('2026-12-01T00:00:00');
  assert.equal(statsWindowStart(monthStart, null), monthStart);
  const pageStart = new Date('2026-12-20T10:00:00');
  assert.equal(statsWindowStart(monthStart, pageStart), pageStart);
  assert.equal(statsWindowStart(monthStart, new Date('2026-11-05')), monthStart);
});

test('a page closed around new year is named after the finished year', () => {
  assert.equal(defaultPeriodName(new Date('2026-12-28T12:00:00'), false), '2026');
  assert.equal(defaultPeriodName(new Date('2027-01-03T12:00:00'), false), '2026');
  assert.match(defaultPeriodName(new Date('2026-06-10T12:00:00'), false), /2026/);
});

test('summary counts only income and expense', () => {
  const s = summarizeTransactions([
    { type: 'income', amount: 1000 },
    { type: 'expense', amount: 250.5 },
    { type: 'transfer', amount: 400 },
    { type: 'debt_payment', amount: 300 },
  ]);
  assert.deepEqual(s, { income: 1000, expense: 250.5, count: 4 });
});

test('transactions dated before the current page are rejected, same-day ones move to the start', () => {
  const start = new Date('2026-12-20T10:00:00Z');
  assert.equal(placeInCurrentPeriod(new Date('2026-12-21T00:00:00Z'), '2026-12-21', start).toISOString(), '2026-12-21T00:00:00.000Z');
  assert.equal(placeInCurrentPeriod(new Date('2026-12-20T00:00:00Z'), '2026-12-20', start).getTime(), start.getTime());
  assert.equal(placeInCurrentPeriod(new Date('2026-12-19T00:00:00Z'), '2026-12-19', start), null);
  assert.equal(placeInCurrentPeriod(new Date('2020-01-01'), '2020-01-01', null).getFullYear(), 2020);
});
