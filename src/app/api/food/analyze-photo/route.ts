import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { GoogleGenAI } from '@google/genai';
import { connectDB } from '@/lib/db';
import { FoodCache } from '@/models/FoodCache';
import { GEMINI_VISION_MODELS, mealPhotoPrompt, mealPhotoSchema } from '@/lib/gemini-vision';
import { resolvePortion } from '@/lib/photo-meal-units';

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
}

interface AnalyzedItem {
  id: string;
  food_name: string;
  food_name_en: string;
  amount: number;
  unit_type: UnitType;
  description: string;
  matched_in_db: boolean;
  food_cache_id?: string;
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
      effectivePrompt += `\n\nKULLANICININ YEDİĞİ YEMEK AÇIKLAMASI: "${directive}"\nEN ÖNEMLİ KURAL: Kullanıcının açıklaması fotoğraftan önce gelir.\n- Açıklamada geçen yiyecek adlarını AYNEN kullan; fotoğrafta farklı görünse bile ismi değiştirme veya \"etli\" gibi nitelik ekleme.\n- Açıklamada miktar ve birim verilmişse (örn. \"2 adet\", \"1 kase\", \"150 gram\") estimated_amount ve unit_type alanlarına BİREBİR o miktarı ve birimi yaz. \"2 adet\" = estimated_amount 2, unit_type 'adet'; ASLA 2 gram yazma.\n- Açıklamada olmayan ama fotoğrafta açıkça görünen yiyecekleri ayrıca ekleyebilirsin.\nPişirme notları için: Kullanıcının notuna göre malzeme, porsiyon tahmini ve özellikle YAĞ (fat_g) / TEREYAĞI / SOS miktarlarını ayarla.\nÖrnekler:\n- "anne yemeği" veya "ev yemeği" ise: Geleneksel ev yapımı yağ ve lezzet oranını kullan (örn. tavuk sotede ev usulü sıvıyağ/tereyağını daha yüksek hesapla).\n- "restoran yemeği" veya "dışarıda" ise: Restoran tarzı ekstra yağ, krema veya tereyağı kullanımını dikkate al.\n- "az yağlı", "diyet" veya "fit" ise: Yağ miktarını ve kaloriyi düşük tut.\n- "bol tereyağlı" veya "ekstra soslu" ise: İlgili yağı veya sosu ayrıca ekle ve kalorisini artır.`;
    }

    // Initialize Gemini AI
    const ai = new GoogleGenAI({ apiKey });
    
    // Send image to Gemini Vision
    const generate = (model: string) => ai.models.generateContent({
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
      },
    });

    // Busy (503/429) or retired (404) models fall through to the next one.
    let response: Awaited<ReturnType<typeof generate>> | undefined;
    let lastError: unknown;
    for (const model of GEMINI_VISION_MODELS) {
      try {
        response = await generate(model);
        break;
      } catch (error) {
        if (!isTransientGeminiError(error) && !isModelGoneError(error)) throw error;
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

    const processedItems: AnalyzedItem[] = [];

    for (let i = 0; i < rawItems.length; i++) {
      const raw = rawItems[i];
      const foodNameTr = (raw.food_name_tr || 'Bilinmeyen Yemek').trim();
      const foodNameEn = (raw.food_name_en || foodNameTr).trim();
      const unit = (raw.unit_type || 'gram') as UnitType;
      // Keep fractions for non-gram units (e.g. 0.5 kase); grams are whole numbers.
      const rawAmount = Number(raw.estimated_amount) || (unit === 'gram' ? 100 : 1);
      const amount = unit === 'gram' ? Math.max(1, Math.round(rawAmount)) : Math.max(0.25, Math.round(rawAmount * 4) / 4);
      const description = raw.description || `${amount} ${unit}`;
      const aiTotals = {
        calories: normalizeNumber(raw.estimated_calories),
        protein_g: normalizeNumber(raw.estimated_protein_g),
        carbs_g: normalizeNumber(raw.estimated_carbs_g),
        fat_g: normalizeNumber(raw.estimated_fat_g),
        sugar_g: normalizeNumber(raw.estimated_sugar_g),
      };
      const aiPortion = { amount, unit, totalGrams: normalizeNumber(raw.estimated_total_grams), totals: aiTotals };

      // Search DB
      const exactName = escapeRegex(foodNameTr);
      const existing = await FoodCache.findOne({
        $or: [
          { food_name: { $regex: `^${exactName}$`, $options: 'i' } },
          { food_name: { $regex: escapeRegex(foodNameTr), $options: 'i' } },
          { search_tags: { $in: [foodNameTr.toLowerCase()] } }
        ],
      }).lean();

      // Old photo-analysis cache rows hold placeholder values, not real nutrition; don't trust them.
      const trustedExisting = existing && (existing as { source?: string }).source !== 'gemini_vision' ? existing : null;
      const resolved = resolvePortion(aiPortion, trustedExisting ? {
        unit: trustedExisting.unit_type as string,
        perUnit: {
          calories: normalizeNumber(trustedExisting.per_unit.calories),
          protein_g: normalizeNumber(trustedExisting.per_unit.protein_g),
          carbs_g: normalizeNumber(trustedExisting.per_unit.carbs_g),
          fat_g: normalizeNumber(trustedExisting.per_unit.fat_g),
          sugar_g: normalizeNumber(trustedExisting.per_unit.sugar_g || 0),
        },
      } : null);

      if (resolved && trustedExisting && resolved.basis !== 'ai_estimate') {
        // Amount and unit always stay as the AI/user said ("2 adet" never turns into "2 gram").
        processedItems.push({
          id: `item-${i}-${Date.now()}`,
          food_name: trustedExisting.food_name,
          food_name_en: trustedExisting.food_name_en || foodNameEn,
          amount: resolved.amount,
          unit_type: resolved.unit as UnitType,
          description,
          matched_in_db: true,
          food_cache_id: trustedExisting._id.toString(),
          per_unit: resolved.perUnit,
          calculated: calculateNutrition(resolved.perUnit, resolved.amount),
        });
      } else if (resolved) {
        // The AI's own estimate for this portion; not written to the shared food cache.
        processedItems.push({
          id: `item-${i}-${Date.now()}`,
          food_name: foodNameTr,
          food_name_en: foodNameEn,
          amount: resolved.amount,
          unit_type: resolved.unit as UnitType,
          description,
          matched_in_db: false,
          per_unit: resolved.perUnit,
          calculated: calculateNutrition(resolved.perUnit, resolved.amount),
        });
      } else {
        // AI Estimate fallback per unit
        // Default standard estimations based on unit type
        const isGram = unit === 'gram';
        const fallbackPerUnit = {
          calories: isGram ? 1.5 : 180,
          protein_g: isGram ? 0.08 : 8,
          carbs_g: isGram ? 0.15 : 20,
          fat_g: isGram ? 0.06 : 6,
          sugar_g: isGram ? 0.02 : 2,
        };

        // Placeholder values are never written to the shared food cache.
        processedItems.push({
          id: `item-${i}-${Date.now()}`,
          food_name: foodNameTr,
          food_name_en: foodNameEn,
          amount,
          unit_type: unit,
          description,
          matched_in_db: false,
          per_unit: fallbackPerUnit,
          calculated: calculateNutrition(fallbackPerUnit, amount),
        });
      }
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
    const message = isTransientGeminiError(err) ? BUSY_MESSAGE : 'Fotoğraf analizi yapılamadı. Lütfen tekrar dene.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
