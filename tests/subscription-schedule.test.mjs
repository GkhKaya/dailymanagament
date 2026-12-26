import test from 'node:test';
import assert from 'node:assert/strict';
import { billingDayIn, nextBillingDay, followingBillingDay, trDayStart } from '../src/lib/subscription-schedule.ts';

test('billing day later this month stays this month', () => {
  assert.equal(nextBillingDay('2026-12-24', 28), '2026-12-28');
});

test('billing day today or earlier moves to next month, across the year', () => {
  assert.equal(nextBillingDay('2026-12-24', 24), '2027-01-24');
  assert.equal(nextBillingDay('2026-12-24', 5), '2027-01-05');
});

test('a day past the month end falls on its last day', () => {
  assert.equal(billingDayIn(2027, 1, 31), '2027-02-28');
  assert.equal(billingDayIn(2028, 1, 30), '2028-02-29');
  assert.equal(billingDayIn(2027, 3, 31), '2027-04-30');
  assert.equal(nextBillingDay('2027-02-10', 31), '2027-02-28');
});

test('the 31st comes back after a short month', () => {
  assert.equal(followingBillingDay('2027-01-31', 31), '2027-02-28');
  assert.equal(followingBillingDay('2027-02-28', 31), '2027-03-31');
  assert.equal(followingBillingDay('2026-12-15', 15), '2027-01-15');
});

test('due moment is Türkiye midnight whatever the server zone', () => {
  assert.equal(trDayStart('2026-12-28').toISOString(), '2026-12-27T21:00:00.000Z');
});
