import { Type } from '@google/genai';

/**
 * Tried in order. gemini-3.1-flash-lite answered 503 (high demand) on almost every call in Dec 2026,
 * so the newer lite model goes first and the others are fallbacks.
 */
export const GEMINI_VISION_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'] as const;
export const GEMINI_VISION_MODEL = GEMINI_VISION_MODELS[0];

export const nutritionVisionSchema = {
  type: Type.OBJECT,
  properties: {
    food_name: { type: Type.STRING },
    brand_name: { type: Type.STRING },
    calories_per_100g: { type: Type.NUMBER, minimum: 0 },
    protein_g_per_100g: { type: Type.NUMBER, minimum: 0 },
    carbs_g_per_100g: { type: Type.NUMBER, minimum: 0 },
    fat_g_per_100g: { type: Type.NUMBER, minimum: 0 },
    sugar_g_per_100g: { type: Type.NUMBER, minimum: 0 }
  },
  required: [
    'food_name',
    'brand_name',
    'calories_per_100g',
    'protein_g_per_100g',
    'carbs_g_per_100g',
    'fat_g_per_100g',
    'sugar_g_per_100g'
  ],
  propertyOrdering: [
    'food_name',
    'brand_name',
    'calories_per_100g',
    'protein_g_per_100g',
    'carbs_g_per_100g',
    'fat_g_per_100g',
    'sugar_g_per_100g'
  ]
} as const;

export const nutritionVisionPrompt = `Bu bir gıda ürününün besin etiketi fotoğrafıdır.
Sadece etikette açıkça yazan 100 g başına değerleri çıkar. Tahmin etme.
Kalori alanına kcal değerini yaz; kJ değerini yazma. Şekerler / toplam şeker alanını sugar_g_per_100g olarak yaz; ilave şeker alanını kullanma. Türkçe ondalık virgüllerini sayıya dönüştür.
Etikette 0 g yazıyorsa 0 döndür. Ürün veya marka okunamıyorsa boş metin döndür.`;

const MEAL_ITEM_FIELDS = [
  'food_name_tr',
  'food_name_en',
  'description',
  'confidence',
  'estimated_total_grams',
  'estimated_amount',
  'unit_type',
  'estimated_calories',
  'estimated_protein_g',
  'estimated_carbs_g',
  'estimated_fat_g',
  'estimated_sugar_g',
] as const;

export const mealPhotoSchema = {
  type: Type.OBJECT,
  properties: {
    meal_name: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          food_name_tr: { type: Type.STRING },
          food_name_en: { type: Type.STRING },
          // Written before the numbers so the model looks at size and preparation first.
          description: { type: Type.STRING },
          confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          estimated_total_grams: { type: Type.NUMBER, minimum: 0 },
          estimated_amount: { type: Type.NUMBER, minimum: 0 },
          unit_type: {
            type: Type.STRING,
            enum: ['gram', 'adet', 'kase', 'bardak', 'tabak', 'dilim', 'yemek kaşığı']
          },
          estimated_calories: { type: Type.NUMBER, minimum: 0 },
          estimated_protein_g: { type: Type.NUMBER, minimum: 0 },
          estimated_carbs_g: { type: Type.NUMBER, minimum: 0 },
          estimated_fat_g: { type: Type.NUMBER, minimum: 0 },
          estimated_sugar_g: { type: Type.NUMBER, minimum: 0 }
        },
        required: [...MEAL_ITEM_FIELDS],
        propertyOrdering: [...MEAL_ITEM_FIELDS]
      }
    }
  },
  required: ['meal_name', 'items'],
  propertyOrdering: ['meal_name', 'items']
} as const;

export const mealPhotoPrompt = `Sen Türk mutfağını iyi bilen bir diyetisyensin. Fotoğraftaki öğünü kalori takibi için analiz et.

1. BİLEŞENLERİ AYIR
- Tabaktaki her ayrı yiyeceği ayrı bileşen yaz: pilav, et, salata, ekmek, yoğurt, içecek, tatlı.
- Bir yemeği malzemelerine bölme: "Karnıyarık" tek bileşendir, patlıcan + kıyma diye ayırma. Salata, çorba, sulu yemek ve dürüm de tek bileşendir.
- Görünen ayrı sos, ketçap, mayonez, tereyağı, zeytinyağı veya bal varsa ayrı bileşen yap. Pişirme yağını ayrı yazma, yemeğin yağına dahil et.
- Aynı yiyeceği iki kez yazma. Fotoğrafta olmayan bir şey uydurma.

2. İSİM
- Türkçe yaygın adını yaz: "Mercimek Çorbası", "Bulgur Pilavı", "Tavuk Şiş", "Çoban Salata", "Beyaz Ekmek".
- Pişirme şekli kaloriyi değiştiriyorsa isme ekle: "Kızarmış Patates", "Haşlanmış Yumurta", "Izgara Köfte".
- food_name_en: aynı yiyeceğin sade İngilizce adı.

3. MİKTAR (en önemli kısım)
- Önce ölçek bul: standart yemek tabağı yaklaşık 26 cm, kase 12-14 cm, çay bardağı 100 ml, su bardağı 200 ml, çatal yaklaşık 19 cm. El, telefon veya ambalaj da ölçek olabilir.
- description alanına kısaca neyi gördüğünü ve ölçeği yaz (örn. "Tabağın yarısını kaplıyor, yaklaşık 1,5 kepçe").
- estimated_total_grams: porsiyonun pişmiş, yenecek toplam ağırlığı. Türk ev porsiyonları: 1 kepçe pilav ≈ 150 g, 1 kase çorba ≈ 250 g, 1 dilim ekmek ≈ 30 g, 1 köfte ≈ 25 g, 1 yumurta ≈ 50 g, 1 su bardağı ayran ≈ 200 g.
- Sayılabilen yiyeceklerde (köfte, dolma, sarma, yumurta, börek dilimi, meyve, ekmek dilimi) unit_type 'adet' veya 'dilim' seç ve estimated_amount'a SAYIYI yaz. Çorba için 'kase', içecek için 'bardak', pilav ve sulu yemekte 'gram' kullan.
- unit_type 'gram' ise estimated_amount = estimated_total_grams.

4. BESİN DEĞERİ
- Değerler bileşenin TAMAMI için olsun (100 g için değil).
- Restoran ve ev yemeklerinde yağ genelde göründüğünden fazladır; parlak, yağlı görünen yemeklerde yağı yüksek tut.
- Kalori, makrolarla tutarlı olsun: kcal ≈ 4×protein + 4×karbonhidrat + 9×yağ.

5. GÜVEN
- confidence: yiyeceği ve miktarı net görüyorsan 'high'; miktar belirsizse 'medium'; ne olduğu belirsizse (sos içeriği, kapalı dürüm, bulanık fotoğraf) 'low'.

Fotoğrafta yemek yoksa items boş dizi döndür.`;
