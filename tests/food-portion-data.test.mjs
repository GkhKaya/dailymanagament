import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUsdaPortions, getPortionChoices, orderPortions, isUsableUsdaPortion, portionDisplayName, sanitizePortions, usdaGramsPerUnit,
} from '../src/lib/food-portion-data.ts';

test('portion names lose the weight written into them', () => {
  assert.equal(portionDisplayName('1 Porsiyon (150g)'), '1 Porsiyon');
  assert.equal(portionDisplayName('1 Su Bardağı (Çiğ 150g)'), '1 Su Bardağı (Çiğ)');
  assert.equal(portionDisplayName('1 Adet (M Boy - 50g)'), '1 Adet (M Boy)');
  assert.equal(portionDisplayName('1 Şişe / Kutu (330g)'), '1 Şişe / Kutu');
  assert.equal(portionDisplayName('1 Orta Boy'), '1 Orta Boy');
});

test('a USDA cup becomes a su bardağı and amounts are per one unit', () => {
  assert.equal(usdaGramsPerUnit({ amount: 1, modifier: 'cup slices', gramWeight: 120 }), 100);
  assert.equal(usdaGramsPerUnit({ amount: 0.5, unitName: 'cup', modifier: 'chopped', gramWeight: 60 }), 100);
  assert.equal(usdaGramsPerUnit({ amount: 2, modifier: 'large', gramWeight: 100 }), 50);
  assert.equal(usdaGramsPerUnit({ amount: 1, modifier: 'serving 1/2 cup', gramWeight: 66 }, '1 su bardağı'), 110);
  assert.equal(usdaGramsPerUnit({ amount: 1, modifier: 'serving 1/2 cup', gramWeight: 66 }, '1 porsiyon'), 66);
});

test('weights and US units are not offered as portions', () => {
  assert.equal(isUsableUsdaPortion({ modifier: 'oz', gramWeight: 28 }), false);
  assert.equal(isUsableUsdaPortion({ modifier: 'NLEA serving', gramWeight: 154 }), false);
  assert.equal(isUsableUsdaPortion({ modifier: 'medium (3" dia)', gramWeight: 182 }), true);
});

test('USDA portions take their Turkish names and drop the untranslated ones', () => {
  const p = buildUsdaPortions(
    [
      { amount: 1, modifier: 'cup slices', gramWeight: 109 },
      { amount: 1, modifier: 'oz', gramWeight: 28 },
      { amount: 1, modifier: 'medium (3" dia)', gramWeight: 182 },
      { amount: 1, modifier: 'small', gramWeight: 149 },
    ],
    ['1 su bardağı dilimlenmiş', '1 orta boy', null],
  );
  assert.deepEqual(p, [
    { name: '1 Su Bardağı Dilimlenmiş', gram_weight: 91 },
    { name: '1 Orta Boy', gram_weight: 182 },
  ]);
});

test('portions are cleaned: believable weights, an amount first, no repeats, at most six', () => {
  const p = sanitizePortions([
    { name: 'dilim', gram_weight: 30 },
    { name: '1 Dilim', gram_weight: 35 },
    { name: '1 kamyon', gram_weight: 50000 },
    { name: '1 çay kaşığı', gram_weight: 2.46 },
    { name: 'yarım ekmek', gram_weight: '120' },
    ...Array.from({ length: 8 }, (_, i) => ({ name: `${i + 2} adet`, gram_weight: 10 * (i + 2) })),
  ]);
  assert.equal(p[0].name, '1 Dilim');
  assert.equal(p[0].gram_weight, 30);
  assert.ok(!p.some((x) => x.name === '1 Kamyon'));
  assert.deepEqual(p[1], { name: '1 Çay Kaşığı', gram_weight: 2.5 });
  assert.deepEqual(p[2], { name: 'Yarım Ekmek', gram_weight: 120 });
  assert.equal(p.length, 6);
});

test('a food with its own portions shows only those, then grams', () => {
  const fallback = [{ name: '100 Gram (Standart)', gram_weight: 100, isRawGram: true }, { name: '1 Porsiyon (150g)', gram_weight: 150 }];
  const c = getPortionChoices([{ name: '1 Orta Boy', gram_weight: 182 }, { name: '1 Küçük', gram_weight: 149 }], fallback);
  assert.deepEqual(c.map((x) => x.name), ['1 Orta Boy', '1 Küçük', 'Gram']);
  assert.equal(c.at(-1).isRawGram, true);
});

test('a food without portions falls back to its kind, named without weights', () => {
  const fallback = [
    { name: '100 Gram (Standart)', gram_weight: 100, isRawGram: true },
    { name: '1 Porsiyon (150g)', gram_weight: 150 },
    { name: '1 Gram (Özel Gramaj)', gram_weight: 1, isRawGram: true },
  ];
  assert.deepEqual(getPortionChoices([], fallback).map((x) => [x.name, x.gram_weight]), [['1 Porsiyon', 150], ['Gram', 1]]);
});

test('portions are listed FatSecret style: the natural unit first, cups last', () => {
  const names = orderPortions([
    { name: '1 Su Bardağı Doğranmış' }, { name: '1 Büyük Boy' }, { name: '1 Yemek Kaşığı' }, { name: '1 Orta Boy' }, { name: '1 Paket' },
  ]).map((p) => p.name);
  assert.deepEqual(names, ['1 Orta Boy', '1 Paket', '1 Büyük Boy', '1 Yemek Kaşığı', '1 Su Bardağı Doğranmış']);
});
