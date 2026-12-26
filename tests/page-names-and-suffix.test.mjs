import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestPageNames } from '../src/lib/page-names.ts';
import { trAblative, trLocative, trOnDay, trSinceDay } from '../src/lib/tr-suffix.ts';
import { accountTypeLabel } from '../src/lib/account-labels.ts';
import { localizeCategoryName } from '../src/lib/category-helpers.ts';

test('late December archives this year and opens the next one', () => {
  assert.deepEqual(suggestPageNames('2026-12-24'), { closing: '2026', next: '2027' });
  assert.deepEqual(suggestPageNames('2026-12-15'), { closing: '2026', next: '2027' });
  assert.deepEqual(suggestPageNames('2026-12-31'), { closing: '2026', next: '2027' });
});

test('early January still names the pages after the finished year', () => {
  assert.deepEqual(suggestPageNames('2027-01-01'), { closing: '2026', next: '2027' });
  assert.deepEqual(suggestPageNames('2027-01-15'), { closing: '2026', next: '2027' });
});

test('other days use the month and year', () => {
  const tr = suggestPageNames('2026-06-10');
  assert.equal(tr.closing, 'Haziran 2026');
  assert.equal(tr.next, 'Haziran 2026');
  assert.equal(suggestPageNames('2026-06-10', true).next, 'June 2026');
  assert.equal(suggestPageNames('2027-01-16').next, 'Ocak 2027');
  assert.equal(suggestPageNames('2026-12-14').next, 'Aralık 2026');
});

test('Turkish ablative follows the last spoken number word', () => {
  assert.equal(trAblative(2026), "2026'dan"); // altı
  assert.equal(trAblative(2027), "2027'den"); // yedi
  assert.equal(trAblative(2025), "2025'ten"); // beş
  assert.equal(trAblative(2023), "2023'ten"); // üç
  assert.equal(trAblative(2024), "2024'ten"); // dört
  assert.equal(trAblative(2029), "2029'dan"); // dokuz
  assert.equal(trAblative(2030), "2030'dan"); // otuz
  assert.equal(trAblative(2040), "2040'tan"); // kırk
  assert.equal(trAblative(2060), "2060'tan"); // altmış
  assert.equal(trAblative(2070), "2070'ten"); // yetmiş
  assert.equal(trAblative(2100), "2100'den"); // yüz
  assert.equal(trAblative(2000), "2000'den"); // bin
  assert.equal(trAblative(10), "10'dan"); // on
});

test('Turkish locative uses the same harmony', () => {
  assert.equal(trLocative(2026), "2026'da");
  assert.equal(trLocative(1), "1'de");
  assert.equal(trLocative(4), "4'te");
  assert.equal(trLocative(6), "6'da");
});

test('day phrases read naturally', () => {
  assert.equal(trOnDay('2027-01-15'), "15 Ocak'ta");
  assert.equal(trOnDay('2027-04-03'), "3 Nisan'da");
  assert.equal(trOnDay('2027-09-01'), "1 Eylül'de");
  assert.equal(trOnDay('2027-12-31'), "31 Aralık'ta");
  assert.equal(trSinceDay('2026-12-21'), "21 Ara 2026'dan beri");
  assert.equal(trSinceDay('2027-01-01'), "1 Oca 2027'den beri");
});

test('account types have Turkish and English labels', () => {
  assert.equal(accountTypeLabel('credit_card', false), 'Kredi kartı');
  assert.equal(accountTypeLabel('credit', true), 'Credit card');
  assert.equal(accountTypeLabel('bank', false), 'Banka hesabı');
  assert.equal(accountTypeLabel('debit_card', true), 'Debit card');
  assert.equal(accountTypeLabel('cash', false), 'Nakit');
  assert.equal(accountTypeLabel('other', false), 'other');
  assert.equal(accountTypeLabel(undefined, false), '');
});

test('category names translate both ways and leave unknown names alone', () => {
  assert.equal(localizeCategoryName('', true), '');
  assert.equal(localizeCategoryName('Benim kategorim', true), 'Benim kategorim');
  assert.equal(localizeCategoryName('Benim kategorim', false), 'Benim kategorim');
});

test('a day-based page ends the day before the next one opens', async () => {
  const { lastPageDay } = await import('../src/lib/page-names.ts');
  assert.equal(lastPageDay('2026-12-24'), '2026-12-23');
  assert.equal(lastPageDay('2027-01-01'), '2026-12-31');
  assert.equal(lastPageDay('2028-03-01'), '2028-02-29');
});
