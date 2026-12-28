/**
 * Gives every gram-based food without portions its own household portions ("1 Dilim", "1 Paket", "1 Kase"), so the
 * meal form lists measures that fit the food instead of guessing from its name.
 *
 *   node scripts/fill-food-portions.mjs              (dry run: asks Gemini, prints a sample, writes nothing)
 *   node scripts/fill-food-portions.mjs --apply      (writes; only to foods that still have no portions)
 *
 * Answers are kept in scripts/data/food-portions-ai.json, so a second run (or --apply after a dry run) does not ask
 * again. Needs GEMINI_API_KEY and MONGODB_URI in .env.local.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { orderPortions, sanitizePortions } from '../src/lib/food-portion-data.ts';
import { geminiJson, inBatches, openFoods } from './lib/food-script-env.mjs';

const CACHE = 'scripts/data/food-portions-ai.json';
const apply = process.argv.includes('--apply');
const NO_PORTIONS = { unit_type: 'gram', $or: [{ portions: { $exists: false } }, { portions: { $size: 0 } }, { portions: null }] };

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          i: { type: 'integer' },
          portions: {
            type: 'array',
            items: { type: 'object', properties: { name: { type: 'string' }, grams: { type: 'number' } }, required: ['name', 'grams'] },
          },
        },
        required: ['i', 'portions'],
      },
    },
  },
  required: ['items'],
};

function prompt(batch) {
  const lines = batch.map((f, i) => JSON.stringify({ i, name: f.food_name, brand: f.brand_name || undefined, kcal_per_100g: Math.round((f.per_unit?.calories || 0) * 100) }));
  return `Bir Türk kalori takip uygulamasında her besin için FatSecret'teki gibi ev ölçüsü porsiyonları hazırlıyorsun.
Her besin için 2-5 porsiyon ver: Türkiye'de o besin nasıl ölçülüyorsa (dilim, adet, orta boy, su bardağı (200 ml), çay bardağı, kase, yemek kaşığı, tatlı kaşığı, çay kaşığı, avuç, porsiyon, paket, kutu, şişe) ve bir birimin gram ağırlığı.
Kurallar:
- Ad "1 ..." ile başlasın, gram yazma: "1 dilim", "1 orta boy", "1 su bardağı", "1 paket".
- Gramlar gerçekçi olsun (1 dilim beyaz peynir ~30, 1 su bardağı süt ~205, 1 yemek kaşığı zeytinyağı ~14, 1 kase çorba ~250, 1 porsiyon pilav ~180).
- Paketli ürünlerde adında ağırlık/hacim yazıyorsa (ör. "64 G", "500 ml", "130 Ml") "1 paket" / "1 şişe" / "1 adet" olarak tam o miktarı ver (ml için yoğunluğu düşün).
- Besine uymayan ölçü verme (ete su bardağı, ekmeğe kaşık, içeceğe dilim yok).
- En sık kullanılan ölçü ilk sırada olsun.
Besinler:
${lines.join('\n')}`;
}

const { foods, close } = await openFoods();
try {
  const list = await foods.find(NO_PORTIONS, { projection: { food_name: 1, brand_name: 1, per_unit: 1 } }).toArray();
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const todo = list.filter((f) => !cache[String(f._id)]);
  console.log(`Porsiyonu olmayan gram bazlı besin: ${list.length}, sorulacak: ${todo.length}`);
  mkdirSync('scripts/data', { recursive: true });
  await inBatches(todo, 30, 1, async (batch, n, total) => {
    const res = await geminiJson(prompt(batch), SCHEMA);
    for (const item of res.items || []) {
      const f = batch[item.i];
      if (!f) continue;
      cache[String(f._id)] = { name: f.food_name, portions: orderPortions(sanitizePortions((item.portions || []).map((p) => ({ name: p.name, gram_weight: p.grams })))) };
    }
    writeFileSync(CACHE, JSON.stringify(cache, null, 1) + '\n');
    console.log(`Grup ${n + 1}/${total} tamam`);
  });

  const ready = list.filter((f) => cache[String(f._id)]?.portions?.length);
  console.log(`Porsiyon bulunan: ${ready.length} / ${list.length}`);
  for (const f of ready.slice(0, 15)) console.log(`  ${f.food_name}${f.brand_name ? ` (${f.brand_name})` : ''}: ${cache[String(f._id)].portions.map((p) => `${p.name} ${p.gram_weight}g`).join(', ')}`);
  if (!apply) { console.log('Deneme modu: yazmak için --apply ekle.'); process.exit(0); }
  const r = await foods.bulkWrite(
    ready.map((f) => ({ updateOne: { filter: { _id: f._id, ...NO_PORTIONS }, update: { $set: { portions: orderPortions(cache[String(f._id)].portions), updated_at: new Date() } } } })),
    { ordered: false },
  );
  console.log(`Yazıldı: ${r.modifiedCount}`);
} finally {
  await close();
}
