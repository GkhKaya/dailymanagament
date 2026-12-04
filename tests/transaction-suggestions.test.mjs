import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, buildSuggestions, rankSuggestions } from '../src/lib/transaction-suggestions.ts';

const row = (description, amount, date, category_id = 'c1', account_id = 'a1') => ({ description, amount, date, category_id, account_id });

test('Turkish letters and case do not matter', () => {
  assert.equal(normalizeText('  OTOBÜS  Bileti '), 'otobus bileti');
  assert.equal(normalizeText('Işık Faturası'), 'isik faturasi');
});

test('same description is grouped and keeps the latest amount, category and account', () => {
  const list = buildSuggestions([
    row('Otobüs', 20, '2026-11-01'),
    row('otobüs', 27, '2026-12-01', 'c2', 'a2'),
    row('Market', 450, '2026-11-20'),
  ]);
  const bus = list.find((s) => s.description === 'otobüs');
  assert.equal(list.length, 2);
  assert.equal(bus.count, 2);
  assert.equal(bus.amount, 27);
  assert.equal(bus.account_id, 'a2');
});

test('generic "İşlem" entries are not suggested', () => {
  assert.equal(buildSuggestions([row('İşlem', 10, '2026-12-01'), row('', 5, '2026-12-01')]).length, 0);
});

test('closest matches first, limited to a few', () => {
  const list = buildSuggestions([
    row('Halk otobüsü', 20, '2026-12-01'),
    row('Otobüs', 27, '2026-11-01'),
    row('Otobüs', 27, '2026-11-02'),
    row('Şehirlerarası otobüs bileti', 600, '2026-10-01'),
    row('Market', 450, '2026-11-20'),
  ]);
  const ranked = rankSuggestions(list, 'otob');
  assert.deepEqual(ranked.map((s) => s.description), ['Otobüs', 'Halk otobüsü', 'Şehirlerarası otobüs bileti']);
  assert.equal(rankSuggestions(list, 'otob', 1).length, 1);
  assert.deepEqual(rankSuggestions(list, ''), []);
  assert.deepEqual(rankSuggestions(list, 'xyz'), []);
});
