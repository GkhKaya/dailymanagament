import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { connectDB } from '@/lib/db';
import { FoodCache } from '@/models/FoodCache';
import { GEMINI_VISION_MODELS, mealPhotoPrompt, mealPhotoSchema } from '@/lib/gemini-vision';
import { resolvePortion } from '@/lib/photo-meal-units';
import { pickBestMatch, normalizeFoodName } from '@/lib/photo-meal-match';
import { orderPortions, portionDisplayName, sanitizePortions, titleCasePortion } from '@/lib/food-portion-data';

export const maxDuration = 60;

/** Gemini returns 503 (overloaded) or 429 (rate limit) in demand spikes; these are worth a quick retry. */
function isTransientGeminiError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /\b(503|429)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded/i.test(msg);
}

function isModelGoneError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /\b404\b|NOT_FOUND|no longer available/i.test(msg);
}

function isTimeoutError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : String(error);
  return name === 'TimeoutError' || name === 'AbortError' || /aborted|timed? ?out/i.test(msg);
}

/** Leaves room under maxDuration (60 s) for the database step and the response. */
const GEMINI_BUDGET_MS = 50_000;

const BUSY_MESSAGE = 'Yapay zeka şu an çok yoğun. Birkaç saniye sonra yeniden analiz et.';

type UnitType = 'gram' | 'adet' | 'kase' | 'bardak' | 'tabak' | 'dilim' | 'yemek kaşığı';

interface AIItem {
  food_name_tr: string;
  food_name_en: string;
  estimated_amount: number;
  unit_type: UnitType;
  description: string;
  estimated_total_grams?: number;
  estimated_calories?: number;
  estimated_protein_g?: number;
  estimated_carbs_g?: number;
  estimated_fat_g?: number;
  estimated_sugar_g?: number;
  confidence?: 'high' | 'medium' | 'low';
}

type Nutrition = { calories: number; protein_g: number; carbs_g: number; fat_g: number; sugar_g: number };

interface AnalyzedItem {
  id: string;
  food_name: string;
  food_name_en: string;
  amount: number;
  unit_type: UnitType;
  description: string;
  matched_in_db: boolean;
  food_cache_id?: string;
  /** Whole portion weight; with per_gram it lets the app switch between portions and grams. */
  grams?: number;
  per_gram?: Nutrition;
  /** Portions to pick from besides grams: the detected one first, then the food's own measures. */
  portions: Array<{ name: string; gram_weight: number }>;
  confidence: 'high' | 'medium' | 'low';
  /** Unit the stored food is saved in, so the diary row matches it. */
  db_unit?: string;
  per_unit: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    sugar_g: number;
  };
  calculated: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    sugar_g: number;
  };
}

function parseJsonResponse(text: string): Record<string, unknown> {
  let cleaned = text.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\n?/, '').replace(/\n?```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\n?/, '').replace(/\n?```$/, '');
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

const UNITS: UnitType[] = ['gram', 'adet', 'kase', 'bardak', 'tabak', 'dilim', 'yemek kaşığı'];

function scaleNutrition(n: Nutrition, factor: number): Nutrition {
  return {
    calories: n.calories * factor,
    protein_g: n.protein_g * factor,
    carbs_g: n.carbs_g * factor,
    fat_g: n.fat_g * factor,
    sugar_g: n.sugar_g * factor,
  };
}

function calculateNutrition(perUnit: { calories: number; protein_g: number; carbs_g: number; fat_g: number; sugar_g: number }, amount: number) {
  return {
    calories: Math.round(perUnit.calories * amount),
    protein_g: Math.round(perUnit.protein_g * amount * 10) / 10,
    carbs_g: Math.round(perUnit.carbs_g * amount * 10) / 10,
    fat_g: Math.round(perUnit.fat_g * amount * 10) / 10,
    sugar_g: Math.round(perUnit.sugar_g * amount * 10) / 10,
  };
}

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
    if (!session || !session.user) {
      return NextResponse.json({ error: 'Oturum açmanız gerekiyor.' }, { status: 401 });
    }

    const body = await request.json() as { imageBase64?: string; mimeType?: string; userDirective?: string };
    if (!body.imageBase64) {
      return NextResponse.json({ error: 'Fotoğraf verisi (imageBase64) gerekli.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY tanımlı değil.' }, { status: 500 });
    }

    // Clean base64 string
    let cleanBase64 = body.imageBase64;
    let detectedMimeType = body.mimeType || 'image/jpeg';
    if (cleanBase64.includes(';base64,')) {
      const parts = cleanBase64.split(';base64,');
      const header = parts[0];
      if (header.startsWith('data:')) {
        detectedMimeType = header.replace('data:', '');
      }
      cleanBase64 = parts[1];
    }

    // Prepare prompt with the user's own description of the meal
    let effectivePrompt = mealPhotoPrompt;
    if (body.userDirective && body.userDirective.trim()) {
      const directive = body.userDirective.trim().slice(0, 1000);
      effectivePrompt += `\n\nKULLANICININ NOTU: "${directive.replace(/"/g, "'")}"\nEN ÖNEMLİ KURAL: Kullanıcının açıklaması fotoğraftan önce gelir.\n- Açıklamada geçen yiyecek adlarını AYNEN kullan; fotoğrafta farklı görünse bile ismi değiştirme veya \"etli\" gibi nitelik ekleme.\n- Açıklamada miktar ve birim verilmişse (örn. \"2 adet\", \"1 kase\", \"150 gram\") estimated_amount ve unit_type alanlarına BİREBİR o miktarı ve birimi yaz. \"2 adet\" = estimated_amount 2, unit_type 'adet'; ASLA 2 gram yazma.\n- Açıklamada olmayan ama fotoğrafta açıkça görünen yiyecekleri ayrıca ekleyebilirsin.\nPişirme notları için: Kullanıcının notuna göre malzeme, porsiyon tahmini ve özellikle YAĞ (fat_g) / TEREYAĞI / SOS miktarlarını ayarla.\nÖrnekler:\n- "anne yemeği" veya "ev yemeği" ise: Geleneksel ev yapımı yağ ve lezzet oranını kullan (örn. tavuk sotede ev usulü sıvıyağ/tereyağını daha yüksek hesapla).\n- "restoran yemeği" veya "dışarıda" ise: Restoran tarzı ekstra yağ, krema veya tereyağı kullanımını dikkate al.\n- "az yağlı", "diyet" veya "fit" ise: Yağ miktarını ve kaloriyi düşük tut.\n- "bol tereyağlı" veya "ekstra soslu" ise: İlgili yağı veya sosu ayrıca ekle ve kalorisini artır.`;
    }

    // Initialize Gemini AI
    const ai = new GoogleGenAI({ apiKey });
    
    // Send image to Gemini Vision
    const generate = (model: string, timeoutMs: number) => ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: detectedMimeType,
            data: cleanBase64,
          },
        },
        {
          text: effectivePrompt,
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: mealPhotoSchema as any,
        temperature: 0.2,
        // A short look before answering: scale cues and portion sizes get noticeably better.
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        // Fallback models can take over a minute when busy; stop in time to answer with a clear message.
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });

    // Busy (503/429) or retired (404) models fall through to the next one.
    let response: Awaited<ReturnType<typeof generate>> | undefined;
    let lastError: unknown;
    const deadline = Date.now() + GEMINI_BUDGET_MS;
    for (const model of GEMINI_VISION_MODELS) {
      const remaining = deadline - Date.now();
      if (remaining < 5000) break;
      try {
        response = await generate(model, remaining);
        break;
      } catch (error) {
        if (!isTransientGeminiError(error) && !isModelGoneError(error) && !isTimeoutError(error)) throw error;
        console.warn(`Analyze Photo: ${model} unavailable, trying the next model`);
        lastError = error;
      }
    }
    if (!response) {
      console.error('Analyze Photo: every Gemini model was busy', lastError);
      return NextResponse.json({ error: BUSY_MESSAGE }, { status: 503 });
    }

    if (!response?.text) {
      throw new Error('Gemini Vision modelinden yanıt alınamadı.');
    }

    const aiResult = parseJsonResponse(response.text) as {
      meal_name?: string;
      items?: AIItem[];
    };

    const mealName = aiResult.meal_name || 'Görsel Yemek Menüsü';
    const rawItems = Array.isArray(aiResult.items) ? aiResult.items : [];

    if (rawItems.length === 0) {
      return NextResponse.json({ error: 'Fotoğrafta belirgin bir yemek tespit edilemedi.' }, { status: 422 });
    }

    await connectDB();

    const userId = session.user.id;
    const visible = { $or: [{ user_id: null }, { user_id: { $exists: false } }, { user_id: userId }] };
    const processedItems: AnalyzedItem[] = [];

    for (let i = 0; i < rawItems.length; i++) {
      const raw = rawItems[i];
      const foodNameTr = (raw.food_name_tr || 'Bilinmeyen Yemek').trim();
      const foodNameEn = (raw.food_name_en || foodNameTr).trim();
      const unit = (UNITS.includes(raw.unit_type as UnitType) ? raw.unit_type : 'gram') as UnitType;
      // Keep fractions for non-gram units (e.g. 0.5 kase); grams are whole numbers.
      const rawAmount = Number(raw.estimated_amount) || (unit === 'gram' ? normalizeNumber(raw.estimated_total_grams) || 100 : 1);
      const amount = unit === 'gram' ? Math.max(1, Math.round(rawAmount)) : Math.max(0.25, Math.round(rawAmount * 4) / 4);
      const totalGrams = unit === 'gram' ? amount : normalizeNumber(raw.estimated_total_grams);
      const description = raw.description || `${amount} ${unit}`;
      const confidence = raw.confidence === 'high' || raw.confidence === 'low' ? raw.confidence : 'medium';
      const aiTotals = {
        calories: normalizeNumber(raw.estimated_calories),
        protein_g: normalizeNumber(raw.estimated_protein_g),
        carbs_g: normalizeNumber(raw.estimated_carbs_g),
        fat_g: normalizeNumber(raw.estimated_fat_g),
        sugar_g: normalizeNumber(raw.estimated_sugar_g),
      };
      const aiPortion = { amount, unit, totalGrams, totals: aiTotals };

      // Candidates from shared foods and the user's own; other people's private foods stay out.
      // The longest word is the most telling one ("Bulgur" in "Bulgur Pilavı"); original casing keeps "I/ı" matching.
      const keyWord = escapeRegex(foodNameTr.split(/[\s(),]+/).filter(Boolean).sort((x, y) => y.length - x.length)[0] || foodNameTr);
      const base = [visible, { source: { $ne: 'gemini_vision' } }]; // old photo rows hold placeholder values
      // Exact hits are fetched on their own so a long list of partial hits can never crowd them out.
      const [exact, partial] = await Promise.all([
        FoodCache.find({
          $and: [...base, {
            $or: [
              { food_name: { $regex: `^${escapeRegex(foodNameTr)}$`, $options: 'i' } },
              { search_tags: foodNameTr.toLocaleLowerCase('tr-TR') },
              { food_name_en: { $regex: `^${escapeRegex(foodNameEn)}$`, $options: 'i' } },
            ],
          }],
        }).limit(10).lean(),
        FoodCache.find({ $and: [...base, { food_name: { $regex: keyWord, $options: 'i' } }] }).limit(40).lean(),
      ]);
      const candidates = [...exact, ...partial];

      const match = pickBestMatch(foodNameTr, foodNameEn, candidates.map((c) => ({
        ...c,
        user_id: c.user_id ? String(c.user_id) : null,
      })), userId);

      const resolved = resolvePortion(aiPortion, match ? {
        unit: match.unit_type as string,
        perUnit: {
          calories: normalizeNumber(match.per_unit.calories),
          protein_g: normalizeNumber(match.per_unit.protein_g),
          carbs_g: normalizeNumber(match.per_unit.carbs_g),
          fat_g: normalizeNumber(match.per_unit.fat_g),
          sugar_g: normalizeNumber(match.per_unit.sugar_g || 0),
        },
      } : null);

      if (!resolved) continue; // no database food and no estimate: nothing honest to show

      const fromDb = Boolean(match && resolved.basis !== 'ai_estimate');
      const perGram = totalGrams > 0 ? scaleNutrition(resolved.perUnit, resolved.amount / totalGrams) : undefined;

      // The detected portion first ("2 Adet", "1 Kase"), then the stored food's own measures.
      const portions: Array<{ name: string; gram_weight: number }> = [];
      if (unit !== 'gram' && totalGrams > 0) {
        portions.push({ name: titleCasePortion(`1 ${unit}`), gram_weight: Math.round(totalGrams / amount) });
      }
      if (fromDb && match && match.unit_type === 'gram') {
        for (const p of orderPortions(sanitizePortions(match.portions || []))) {
          const name = portionDisplayName(p.name);
          if (!portions.some((x) => normalizeFoodName(x.name) === normalizeFoodName(name))) portions.push({ name, gram_weight: p.gram_weight });
        }
      }

      processedItems.push({
        id: `item-${i}-${Date.now()}`,
        food_name: fromDb && match ? match.food_name : foodNameTr,
        food_name_en: (fromDb && match?.food_name_en) || foodNameEn,
        amount: resolved.amount,
        unit_type: resolved.unit as UnitType,
        description,
        matched_in_db: fromDb,
        food_cache_id: fromDb && match ? String(match._id) : undefined,
        db_unit: fromDb && match ? String(match.unit_type) : undefined,
        grams: totalGrams > 0 ? Math.round(totalGrams) : undefined,
        per_gram: perGram,
        portions: portions.slice(0, 6),
        confidence,
        per_unit: resolved.perUnit,
        calculated: calculateNutrition(resolved.perUnit, resolved.amount),
      });
    }

    if (processedItems.length === 0) {
      return NextResponse.json({ error: 'Fotoğraftaki yemekler için besin değeri bulunamadı. Not ekleyip yeniden dene.' }, { status: 422 });
    }

    const grandTotals = processedItems.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calculated.calories,
        protein_g: Math.round((acc.protein_g + item.calculated.protein_g) * 10) / 10,
        carbs_g: Math.round((acc.carbs_g + item.calculated.carbs_g) * 10) / 10,
        fat_g: Math.round((acc.fat_g + item.calculated.fat_g) * 10) / 10,
        sugar_g: Math.round((acc.sugar_g + item.calculated.sugar_g) * 10) / 10,
      }),
      { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, sugar_g: 0 }
    );

    return NextResponse.json({
      success: true,
      meal_name: mealName,
      items: processedItems,
      totals: grandTotals,
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error('Analyze Photo Error:', err);
    const message = isTransientGeminiError(err) || isTimeoutError(err) ? BUSY_MESSAGE : 'Fotoğraf analizi yapılamadı. Lütfen tekrar dene.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
