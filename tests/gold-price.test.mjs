import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrNumber, gramGoldPriceFrom, parseGrams, goldValue } from '../src/lib/gold-price-rules.ts';

test('Turkish formatted prices parse', () => {
  assert.equal(parseTrNumber('5.885,29'), 5885.29);
  assert.equal(parseTrNumber('9.610,00'), 9610);
  assert.equal(parseTrNumber('$4.312,10'), 4312.1);
  assert.equal(parseTrNumber(''), null);
  assert.equal(parseTrNumber('abc'), null);
  assert.equal(parseTrNumber('0'), null);
  assert.equal(parseTrNumber(undefined), null);
});

test('gram gold uses the buy price, falls back to sell, ignores a broken payload', () => {
  const payload = { Update_Date: '2026-12-30 18:45:02', 'gram-altin': { 'Alış': '5.885,29', 'Satış': '5.886,32', 'Tür': 'Altın' } };
  assert.equal(gramGoldPriceFrom(payload), 5885.29);
  assert.equal(gramGoldPriceFrom({ 'gram-altin': { 'Satış': '5.886,32' } }), 5886.32);
  assert.equal(gramGoldPriceFrom({ 'gram-altin': {} }), null);
  assert.equal(gramGoldPriceFrom({}), null);
  assert.equal(gramGoldPriceFrom(null), null);
  assert.equal(gramGoldPriceFrom('<html>'), null);
});

test('grams accept a comma or a dot and must be positive', () => {
  assert.equal(parseGrams('12,5'), 12.5);
  assert.equal(parseGrams('12.5'), 12.5);
  assert.equal(parseGrams(3), 3);
  assert.equal(parseGrams('0.0004'), null);
  assert.equal(parseGrams('0'), null);
  assert.equal(parseGrams('-2'), null);
  assert.equal(parseGrams(''), null);
  assert.equal(parseGrams('on iki'), null);
});

test('value is grams times price, rounded to kuruş', () => {
  assert.equal(goldValue(12.5, 5885.29), 73566.13);
  assert.equal(goldValue(1, 5885.29), 5885.29);
});
