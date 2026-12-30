import assert from 'node:assert/strict';
import test from 'node:test';
import { ayarHesabi, hedefDogrula, hesapSuzgeci } from '../src/lib/paylasim/hesaplar.ts';

test('eski ayar kaydı Veri Finansta hesabına aittir', () => {
  assert.equal(ayarHesabi('instagram'), 'verifinansta');
  assert.equal(ayarHesabi('instagram:devosuit'), 'devosuit');
});

test('tanınmayan ya da çakışan ayar kayıtları atlanır', () => {
  for (const id of ['kalp', 'instagram:', 'instagram:verifinansta', 'instagramx']) assert.equal(ayarHesabi(id), null);
});

test('hesap alanı olmayan işler yalnız Veri Finansta ile eşleşir', () => {
  assert.deepEqual(hesapSuzgeci('verifinansta'), { hesap: { $in: ['verifinansta', null] } });
  assert.deepEqual(hesapSuzgeci('devosuit'), { hesap: 'devosuit' });
});

test('hedefi uyuşmayan iş paylaşılmaz', () => {
  hedefDogrula('verifinansta', undefined, 'VF');
  hedefDogrula('devosuit', 'DV', 'DV');
  assert.throws(() => hedefDogrula('devosuit', 'DV', 'VF'), /uyuşmuyor/);
  assert.throws(() => hedefDogrula('devosuit', undefined, 'DV'), /uyuşmuyor/);
});
