import test from 'node:test';
import assert from 'node:assert/strict';
import { pickBestMatch, scoreCandidate } from '../src/lib/photo-meal-match.ts';
import { isPlausibleCalories, resolvePortion } from '../src/lib/photo-meal-units.ts';

const foods = [
  { food_name: 'Ekmek Kadayıfı' },
  { food_name: 'Beyaz Ekmek' },
  { food_name: 'Ekmek' },
  { food_name: 'Ekmek Arası Köfte' },
];

test('exact name wins over longer names that start with it', () => {
  assert.equal(pickBestMatch('Ekmek', 'Bread', foods).food_name, 'Ekmek');
});

test('a dessert that merely starts with the word is not a match on its own', () => {
  const onlyDessert = [{ food_name: 'Ekmek Kadayıfı' }, { food_name: 'Ekmek Arası Köfte Menü Büyük' }];
  const best = pickBestMatch('Ekmek', 'Bread', onlyDessert);
  assert.ok(!best || scoreCandidate('Ekmek', 'Bread', best) < 50);
});

test('USDA style names with details in brackets still match', () => {
  const best = pickBestMatch('Elma', 'Apple', [{ food_name: 'Elma Suyu (Şekersiz)' }, { food_name: 'Elma (Kabuklu, Çiğ)' }]);
  assert.equal(best.food_name, 'Elma (Kabuklu, Çiğ)');
});

test('search tags and English names count; unrelated names do not', () => {
  assert.equal(pickBestMatch('Kuru Fasulye', null, [{ food_name: 'Fasulye Pilaki', search_tags: ['kuru fasulye'] }]).food_name, 'Fasulye Pilaki');
  assert.equal(pickBestMatch('Tavuk Şiş', 'Chicken Skewer', [{ food_name: 'Şiş Kebap', food_name_en: 'chicken skewer' }]).food_name, 'Şiş Kebap');
  assert.equal(pickBestMatch('Mercimek Çorbası', null, [{ food_name: 'Ezogelin Çorbası' }]), null);
});

test('Turkish casing (I/ı) does not break matching', () => {
  assert.equal(pickBestMatch('Izgara Köfte', null, [{ food_name: 'IZGARA KÖFTE' }]).food_name, 'IZGARA KÖFTE');
});

test('own foods are preferred and branded products lose ties', () => {
  const list = [{ food_name: 'Ayran', brand_name: 'Sütaş' }, { food_name: 'Ayran', user_id: 'u1' }];
  assert.equal(pickBestMatch('Ayran', null, list, 'u1').user_id, 'u1');
});

test('calorie plausibility rejects 3x gaps but ignores small items', () => {
  assert.equal(isPlausibleCalories(300, 320), true);
  assert.equal(isPlausibleCalories(900, 300), false);
  assert.equal(isPlausibleCalories(40, 10), true);
});

test('a database food far from the plate estimate falls back to the estimate', () => {
  const r = resolvePortion(
    { amount: 150, unit: 'gram', totalGrams: 150, totals: { calories: 180, protein_g: 4, carbs_g: 38, fat_g: 1, sugar_g: 0 } },
    { unit: 'gram', perUnit: { calories: 4.5, protein_g: 0.1, carbs_g: 0.6, fat_g: 0.2, sugar_g: 0.4 } },
  );
  assert.equal(r.basis, 'ai_estimate');
  assert.equal(Math.round(r.perUnit.calories * r.amount), 180);
});

test('the regular cooked version beats raw or light variants', () => {
  const list = [{ food_name: 'Tavuk Göğsü (Çiğ)' }, { food_name: 'Tavuk Göğsü (Izgara)' }];
  assert.equal(pickBestMatch('Tavuk Göğsü', null, list).food_name, 'Tavuk Göğsü (Izgara)');
  assert.equal(pickBestMatch('Yoğurt', null, [{ food_name: 'Yoğurt (Light)' }, { food_name: 'Yoğurt (Tam Yağlı)' }]).food_name, 'Yoğurt (Tam Yağlı)');
  assert.equal(pickBestMatch('Kuru Fasulye', null, [{ food_name: 'Kuru Fasulye (Etli)' }]).food_name, 'Kuru Fasulye (Etli)');
});
