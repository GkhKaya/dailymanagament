import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePortion } from '../src/lib/photo-meal-units.ts';

const perGram = { calories: 1.4, protein_g: 0.06, carbs_g: 0.12, fat_g: 0.07, sugar_g: 0.02 };
const aiTotals = { calories: 520, protein_g: 22, carbs_g: 46, fat_g: 26, sugar_g: 6 };

test('2 adet stays 2 adet against a per-gram database food', () => {
  const r = resolvePortion({ amount: 2, unit: 'adet', totalGrams: 360 }, { unit: 'gram', perUnit: perGram });
  assert.equal(r.unit, 'adet');
  assert.equal(r.amount, 2);
  assert.equal(r.basis, 'database_converted');
  assert.equal(Math.round(r.perUnit.calories * r.amount), Math.round(1.4 * 360)); // 504 kcal for both pieces
});

test('same unit uses database values directly', () => {
  const r = resolvePortion({ amount: 150, unit: 'gram' }, { unit: 'gram', perUnit: perGram });
  assert.equal(r.basis, 'database');
  assert.equal(Math.round(r.perUnit.calories * 150), 210);
});

test('without a weight to convert, the AI estimate is used and the unit is kept', () => {
  const r = resolvePortion({ amount: 2, unit: 'adet', totals: aiTotals }, { unit: 'gram', perUnit: perGram });
  assert.equal(r.basis, 'ai_estimate');
  assert.equal(r.unit, 'adet');
  assert.equal(Math.round(r.perUnit.calories * 2), 520);
});

test('grams against a per-piece database food fall back to the AI estimate', () => {
  const r = resolvePortion({ amount: 200, unit: 'gram', totals: aiTotals }, { unit: 'adet', perUnit: { ...perGram, calories: 250 } });
  assert.equal(r.basis, 'ai_estimate');
  assert.equal(r.unit, 'gram');
});

test('no database food uses the AI estimate; nothing usable returns null', () => {
  assert.equal(resolvePortion({ amount: 1, unit: 'kase', totals: aiTotals }, null).basis, 'ai_estimate');
  assert.equal(resolvePortion({ amount: 1, unit: 'kase' }, null), null);
});
