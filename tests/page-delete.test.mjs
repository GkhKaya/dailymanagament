import test from 'node:test';
import assert from 'node:assert/strict';
import { openingsAfterPageDelete, parsePageDeleteMode } from '../src/lib/page-delete-rules.ts';

test('unknown delete modes fall back to the safe merge', () => {
  assert.equal(parsePageDeleteMode('purge'), 'purge');
  assert.equal(parsePageDeleteMode('merge'), 'merge');
  assert.equal(parsePageDeleteMode(undefined), 'merge');
  assert.equal(parsePageDeleteMode('drop all'), 'merge');
});

test('purge keeps the next page opening where it was', () => {
  const openings = [{ account_id: 'a', balance: 0 }, { account_id: 'b', balance: 250.5 }];
  const txs = [{ type: 'income', amount: 1000, accountId: 'a' }];
  assert.deepEqual(openingsAfterPageDelete('purge', openings, txs), openings);
});

test('merge moves the opening back by the deleted page net, per account', () => {
  // Page closed with a=1500 (opened 1000, +700 income, -200 expense) carried over; b reset to 0 (closed 300).
  const openings = [{ account_id: 'a', balance: 1500 }, { account_id: 'b', balance: 0 }];
  const txs = [
    { type: 'income', amount: 700, accountId: 'a' },
    { type: 'expense', amount: 200, accountId: 'a' },
    { type: 'expense', amount: 50, accountId: 'b' },
  ];
  const merged = openingsAfterPageDelete('merge', openings, txs);
  assert.deepEqual(merged, [{ account_id: 'a', balance: 1000 }, { account_id: 'b', balance: 50 }]);
  // The end balance of the merged page equals what the next page ended with: opening + all moves.
  const endA = merged[0].balance + 700 - 200;
  assert.equal(endA, 1500);
  const endB = merged[1].balance - 50;
  assert.equal(endB, 0);
});

test('merge leaves accounts without records alone and rounds to cents', () => {
  const merged = openingsAfterPageDelete('merge', [{ account_id: 'x', balance: 10.1 }, { account_id: 'y', balance: 5 }], [{ type: 'income', amount: 0.2, accountId: 'x' }]);
  assert.deepEqual(merged, [{ account_id: 'x', balance: 9.9 }, { account_id: 'y', balance: 5 }]);
});
