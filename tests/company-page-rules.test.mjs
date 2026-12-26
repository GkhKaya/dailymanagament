import test from 'node:test';
import assert from 'node:assert/strict';
import { closePage, nextOpenings } from '../src/lib/company-page-rules.ts';

const accounts = [
  { id: 'kasa', name: 'Kasa', openingBalance: 1000 },
  { id: 'banka', name: 'Banka', openingBalance: 5000 },
  { id: 'pos', name: 'POS', openingBalance: 0 },
];

test('first page closes from each account opening balance plus its movements', () => {
  const r = closePage(accounts, [
    { type: 'income', amount: 2500.5, accountId: 'kasa' },
    { type: 'expense', amount: 300.25, accountId: 'kasa' },
    { type: 'expense', amount: 1200, accountId: 'banka' },
  ], new Map());
  assert.deepEqual(r.closing.map((c) => c.balance), [3200.25, 3800, 0]);
  assert.equal(r.income, 2500.5);
  assert.equal(r.expense, 1500.25);
  assert.equal(r.count, 3);
});

test('a later page starts from the carried balance, not the account opening balance', () => {
  const carried = new Map([['kasa', 0], ['banka', 3800]]);
  const r = closePage(accounts, [{ type: 'income', amount: 100, accountId: 'kasa' }], carried);
  assert.deepEqual(r.closing.map((c) => c.balance), [100, 3800, 0]);
});

test('cents do not drift', () => {
  const r = closePage([{ id: 'a', name: 'A', openingBalance: 0 }], [
    { type: 'income', amount: 0.1, accountId: 'a' },
    { type: 'income', amount: 0.2, accountId: 'a' },
  ], new Map());
  assert.equal(r.closing[0].balance, 0.3);
  assert.equal(r.income, 0.3);
});

test('transactions of a deleted account do not invent an account', () => {
  const r = closePage(accounts, [{ type: 'expense', amount: 50, accountId: 'silinmis' }], new Map());
  assert.equal(r.closing.length, 3);
  assert.equal(r.expense, 50);
});

test('only chosen accounts restart at 0 on the next page', () => {
  const closing = [{ account_id: 'kasa', balance: 3200.25 }, { account_id: 'banka', balance: 3800 }, { account_id: 'pos', balance: -20 }];
  assert.deepEqual(nextOpenings(closing, ['kasa', 'pos']), {
    opening_balances: [{ account_id: 'kasa', balance: 0 }, { account_id: 'banka', balance: 3800 }, { account_id: 'pos', balance: 0 }],
    reset_account_ids: ['kasa', 'pos'],
  });
  assert.deepEqual(nextOpenings(closing, []).reset_account_ids, []);
  assert.deepEqual(nextOpenings(closing, ['yok']).reset_account_ids, []);
});
