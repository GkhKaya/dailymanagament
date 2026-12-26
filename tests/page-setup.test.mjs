import test from 'node:test';
import assert from 'node:assert/strict';
import { needsPageSetup } from '../src/lib/finance-period-rules.ts';

const base = { hasArchivedPage: true, accountCount: 2, setupPending: undefined, resetAccountCount: 0, resetAccountsAllZero: false, transactionCount: 0 };

test('no archived page: never asks (new users go through onboarding)', () => {
  assert.equal(needsPageSetup({ ...base, hasArchivedPage: false, accountCount: 0, setupPending: true }), false);
});

test('explicit flag wins', () => {
  assert.equal(needsPageSetup({ ...base, setupPending: true, transactionCount: 5 }), true);
  assert.equal(needsPageSetup({ ...base, setupPending: false, accountCount: 0 }), false);
});

test('older reset page: asks only while untouched', () => {
  const reset = { ...base, resetAccountCount: 2, resetAccountsAllZero: true };
  assert.equal(needsPageSetup(reset), true);
  assert.equal(needsPageSetup({ ...reset, transactionCount: 1 }), false);
  assert.equal(needsPageSetup({ ...reset, resetAccountsAllZero: false }), false);
});

test('older page that kept balances: does not ask', () => {
  assert.equal(needsPageSetup(base), false);
});

test('no accounts after a page switch: asks', () => {
  assert.equal(needsPageSetup({ ...base, accountCount: 0 }), true);
  assert.equal(needsPageSetup({ ...base, accountCount: 0, transactionCount: 3 }), false);
});
