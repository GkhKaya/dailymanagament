/**
 * Adds basic foods from USDA FoodData Central (SR Legacy, public domain) with their measured household portions,
 * named in Turkish: "Elma (Kabuklu, Çiğ)" with "1 Orta Boy (182 g)", "1 Su Bardağı Dilimlenmiş (91 g)".
 *
 * 1. Translate (needs the USDA file and GEMINI_API_KEY; writes scripts/data/usda-foods-tr.json):
 *    node scripts/import-usda-foods.mjs translate --file /path/FoodData_Central_sr_legacy_food_json_2018-04.json
 *    Download: https://fdc.nal.usda.gov/download-datasets (SR Legacy, JSON). Re-running keeps finished batches.
 * 2. Double-check the Turkish names:  node scripts/import-usda-foods.mjs review
 * 3. Look, then write to the database in .env.local:
 *    node scripts/import-usda-foods.mjs write            (dry run: counts only)
 *    node scripts/import-usda-foods.mjs write --apply
 *
 * Writing never deletes anything: USDA foods are upserted by external_id, a name that already exists as a global
 * food is left alone (it only gets the USDA portions when it has none).
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { buildUsdaPortions, isUsableUsdaPortion, orderPortions, usdaMeasureText } from '../src/lib/food-portion-data.ts';
import { geminiJson, inBatches, openFoods } from './lib/food-script-env.mjs';

const OUT = 'scripts/data/usda-foods-tr.json';
const args = process.argv.slice(2);
const mode = args[0];
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

const CATEGORIES = new Set([
  'Vegetables and Vegetable Products', 'Fruits and Fruit Juices', 'Dairy and Egg Products', 'Legumes and Legume Products',
  'Nut and Seed Products', 'Cereal Grains and Pasta', 'Fats and Oils', 'Spices and Herbs', 'Finfish and Shellfish Products',
  'Poultry Products', 'Beef Products', 'Lamb, Veal, and Game Products', 'Beverages', 'Sweets', 'Baked Products',
  'Soups, Sauces, and Gravies',
]);
// Pork and alcohol are left out for this audience; the rest are foods nobody here logs or US-only grading terms.
const EXCLUDE = /pork|bacon|\bham\b|lard|babyfood|infant|usda commodity|formulated|alcoholic|beer|wine|liquor|whiskey|vodka|\brum\b|\bgin\b|liqueur|wild boar|\bbear\b|moose|\belk\b|squirrel|caribou|bison|\bgame\b|frog|turtle|emu|ostrich|separable fat|trimmed to 1\/8|\bselect\b|\bchoice\b|\bprime\b|imitation|school lunch|ns as to/i;
const BRAND = /\b[A-Z][A-Z'&.]{2,}\b/;

const NUTRIENT = { calories: '208', protein_g: '203', carbs_g: '205', fat_g: '204', sugar_g: '269', fiber_g: '291' };

function candidates(file) {
  const foods = JSON.parse(readFileSync(file, 'utf8')).SRLegacyFoods;
  const out = [];
  for (const f of foods) {
    const cat = f.foodCategory?.description;
    const d = f.description || '';
    if (!CATEGORIES.has(cat) || EXCLUDE.test(d) || BRAND.test(d) || d.split(',').length > 5) continue;
    const measures = (f.foodPortions || [])
      .map((p) => ({ amount: p.amount || p.value || 1, modifier: p.modifier || '', unitName: p.measureUnit?.name, gramWeight: p.gramWeight }))
      .filter(isUsableUsdaPortion);
    const byNumber = Object.fromEntries((f.foodNutrients || []).map((n) => [n.nutrient?.number, n.amount]));
    if (byNumber[NUTRIENT.calories] == null) continue;
    const per_unit = Object.fromEntries(Object.entries(NUTRIENT).map(([k, num]) => [k, Math.round(((byNumber[num] || 0) / 100) * 10000) / 10000]));
    out.push({ fdcId: f.fdcId, en: d, cat, measures, per_unit });
  }
  return out;
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          i: { type: 'integer' },
          keep: { type: 'boolean' },
          name_tr: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          measures: { type: 'array', items: { type: 'string', nullable: true } },
        },
        required: ['i', 'keep', 'name_tr', 'tags', 'measures'],
      },
    },
  },
  required: ['items'],
};

function prompt(batch) {
  const lines = batch.map((c, i) => JSON.stringify({ i, en: c.en, category: c.cat, measures: c.measures.map(usdaMeasureText) }));
  return `Bir Türk kalori takip uygulamasının besin veritabanını USDA verisinden dolduruyorsun.
Her satır bir USDA besini. Her biri için şunları ver:
- keep: SEÇİCİ ol, satırların yaklaşık dörtte birinden fazlasını tutma. true yalnızca Türkiye'de yaşayan birinin günlük kaydında gerçekten arayacağı TEMEL besinler: sebze, meyve, et (dana, kuzu, tavuk, hindi), balık ve deniz ürünü, süt, yoğurt, peynir, yumurta, baklagil, tahıl ve makarna, ekmek, kuruyemiş ve tohum, sıvı yağ ve tereyağı, baharat, yaygın içecekler (meyve suyu, süt, kahve, çay) ve Türkiye'de de yaygın birkaç tatlı (dondurma, çikolata, bal, reçel). false: Amerikan hazır ürünleri ve salata sosları, fudge/brownie/pie/muffin gibi Amerikan tatlıları, toz karışımlar, konsantre konserve çorbalar, fast food, "light/reduced/low sodium" gibi özel sürümler (normal sürümü varsa), markalı ürünler, Türkiye'de bilinmeyen besinler. Çok benzer satırlardan yalnızca en yaygın 1-2 tanesini tut.
- name_tr: Doğal Türkçe ad, uygulamadaki stil: "Ana Ad (Detay, Detay)", kelimelerin baş harfi büyük. Örnekler: "Elma (Kabuklu, Çiğ)", "Tavuk Göğsü (Derisiz, Haşlanmış)", "Nohut (Haşlanmış)", "Domates (Çiğ)", "Kuzu But (Fırında)". Amerikan terimini zorla Türk ürününe benzetme (buttermilk "ayran" değil "Yayık Altı Süt"). keep false ise kısa bir ad yeterli.
- tags: 2-4 arama etiketi, küçük harf, Türkçe eş anlamlılar (ör. "mandalina" için "mandarin").
- measures: Verilen İngilizce ölçülerin HER BİRİ için aynı sırada, BİR birimlik Türkçe porsiyon adı ya da null. Gram yazma, "çiğ/pişmiş" yazma. "cup" → "1 su bardağı" (gerekirse "1 su bardağı doğranmış", "1 su bardağı rendelenmiş"), "serving 1/2 cup" gibi porsiyonlar → "1 porsiyon", "tbsp" → "1 yemek kaşığı", "tsp" → "1 çay kaşığı", "medium" → "1 orta boy", "small" → "1 küçük boy", "large" → "1 büyük boy", "slice" → "1 dilim", "clove" → "1 diş", "leaf" → "1 yaprak", sayılabilen tekil şeyler ("fries", "breast", "fruit", "piece", "item") → "1 adet" ya da "1 adet göğüs" gibi. Sıvı yağ, sos, reçel, bal, tereyağı için su bardağı ölçülerine null ver, sadece kaşık ölçülerini çevir. Anlamsız veya Türk kullanıcıya yabancı ölçüler ("package (10 oz)", "stalk, large (11\\"-12\\" long)", "NLEA serving", "unit (yield from 1 lb ...)") için null.
Satırlar:
${lines.join('\n')}`;
}

async function translate() {
  const file = arg('--file');
  if (!file || !existsSync(file)) throw new Error('--file ile USDA SR Legacy JSON dosyasını ver.');
  const all = candidates(file);
  const done = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { decided: {}, foods: [] };
  const todo = all.filter((c) => !(c.fdcId in done.decided)).slice(0, Number(arg('--limit')) || Infinity);
  console.log(`Aday: ${all.length}, çevrilecek: ${todo.length}`);
  mkdirSync('scripts/data', { recursive: true });
  const save = () => writeFileSync(OUT, JSON.stringify(done, null, 1) + '\n');
  await inBatches(todo, 40, 1, async (batch, n, total) => {
    const res = await geminiJson(prompt(batch), SCHEMA);
    for (const item of res.items || []) {
      const c = batch[item.i];
      if (!c) continue;
      done.decided[c.fdcId] = !!item.keep;
      if (!item.keep) continue;
      const portions = buildUsdaPortions(c.measures, item.measures || []);
      done.foods.push({
        external_id: `usda:${c.fdcId}`,
        food_name: item.name_tr.trim(),
        food_name_en: c.en,
        per_unit: c.per_unit,
        portions,
        search_tags: [...new Set((item.tags || []).map((t) => t.toLocaleLowerCase('tr-TR').trim()).filter(Boolean))].slice(0, 6),
      });
    }
    save();
    console.log(`Grup ${n + 1}/${total} tamam, tutulan toplam: ${done.foods.length}`);
  });
  save();
}

async function write() {
  const apply = args.includes('--apply');
  const data = JSON.parse(readFileSync(OUT, 'utf8'));
  const { foods, close } = await openFoods();
  try {
    // Names are unique per brand across every food (users' own ones too), so any food with this name and no brand
    // blocks the USDA one; only a global one is given the USDA portions.
    const existing = await foods
      .find({ brand_name: null }, { projection: { food_name: 1, portions: 1, unit_type: 1, external_id: 1, user_id: 1 } })
      .toArray();
    const byName = new Map();
    for (const f of existing) {
      if (f.external_id?.startsWith('usda:')) continue;
      const key = f.food_name.toLocaleLowerCase('tr-TR');
      if (!byName.has(key) || !f.user_id) byName.set(key, f);
    }
    const seen = new Set();
    const ops = [];
    let skippedSameName = 0, portionsGiven = 0;
    for (const f of data.foods) {
      const key = f.food_name.toLocaleLowerCase('tr-TR');
      if (seen.has(key)) continue;
      seen.add(key);
      const same = byName.get(key);
      if (same) {
        skippedSameName++;
        if (!same.user_id && (!same.portions || same.portions.length === 0) && same.unit_type === 'gram' && f.portions.length > 0) {
          portionsGiven++;
          ops.push({ updateOne: { filter: { _id: same._id }, update: { $set: { portions: orderPortions(f.portions), updated_at: new Date() } } } });
        }
        continue;
      }
      const now = new Date();
      ops.push({
        updateOne: {
          filter: { external_id: f.external_id },
          update: {
            $set: {
              user_id: null, food_name: f.food_name, food_name_en: f.food_name_en, unit_type: 'gram', nutrition_basis: 'per_gram',
              per_unit: f.per_unit, portions: orderPortions(f.portions), brand_name: null, source: 'usda', search_tags: f.search_tags, updated_at: now,
            },
            $setOnInsert: { external_id: f.external_id, created_at: now },
          },
          upsert: true,
        },
      });
    }
    const withPortions = data.foods.filter((f) => f.portions.length > 0).length;
    console.log(`Çevrilmiş: ${data.foods.length} (porsiyonlu: ${withPortions}); eklenecek/güncellenecek: ${ops.length - portionsGiven}; aynı adlı olduğu için atlanan: ${skippedSameName} (bunlardan porsiyon alacak: ${portionsGiven})`);
    if (!apply) { console.log('Deneme modu: yazmak için --apply ekle.'); return; }
    if (ops.length) {
      const r = await foods.bulkWrite(ops, { ordered: false });
      console.log(`Yazıldı: yeni ${r.upsertedCount}, güncellenen ${r.modifiedCount}`);
    }
  } finally {
    await close();
  }
}

const REVIEW_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, name_tr: { type: 'string' } }, required: ['i', 'name_tr'] } } },
  required: ['items'],
};

/** A second look at every Turkish name against its USDA original (catches "Fesleğen" for chives, typos). */
async function review() {
  const data = JSON.parse(readFileSync(OUT, 'utf8'));
  const todo = data.foods.filter((f) => !f.reviewed);
  console.log(`Kontrol edilecek ad: ${todo.length}`);
  let changed = 0;
  await inBatches(todo, 60, 1, async (batch, n, total) => {
    const lines = batch.map((f, i) => JSON.stringify({ i, en: f.food_name_en, tr: f.food_name }));
    const res = await geminiJson(`Bir kalori uygulamasındaki USDA besinlerinin Türkçe adlarını denetliyorsun. Her satırda İngilizce asıl ad (en) ve Türkçe ad (tr) var.
Türkçe ad İngilizce besinle aynı şey değilse (yanlış sebze/ot/et, yanlış kısım, yanlış pişirme şekli), yazım hatası varsa ya da Türkiye'de o besinin yaygın adı farklıysa düzeltilmiş adı ver; doğruysa aynen geri ver.
Stil: "Ana Ad (Detay, Detay)", kelimelerin baş harfi büyük. Örnek: chives → "Frenk Soğanı (Taze)", okra → "Bamya".
${lines.join('\n')}`, REVIEW_SCHEMA);
    for (const item of res.items || []) {
      const f = batch[item.i];
      if (!f || !item.name_tr?.trim()) continue;
      const next = item.name_tr.trim();
      if (next !== f.food_name) { console.log(`  ${f.food_name} → ${next}  (${f.food_name_en})`); f.food_name = next; changed++; }
      f.reviewed = true;
    }
    writeFileSync(OUT, JSON.stringify(data, null, 1) + '\n');
    console.log(`Grup ${n + 1}/${total} tamam`);
  });
  console.log(`Düzeltilen ad: ${changed}`);
}

if (mode === 'translate') await translate();
else if (mode === 'review') await review();
else if (mode === 'write') await write();
else console.log('Kullanım: node scripts/import-usda-foods.mjs translate --file <usda.json> | review | write [--apply]');
