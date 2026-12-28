/**
 * Household portions stored on a food ("1 orta boy", "1 su bardağı"), the way FatSecret lists them: each one is a
 * named amount of the food with its weight in grams. Used by the food import scripts and the meal form, so it has
 * no app imports.
 */

export interface StoredPortion {
  name: string;
  gram_weight: number;
  label?: string;
}

/** A USDA cup is 240 ml; a Turkish su bardağı is 200 ml. */
export const SU_BARDAGI_PER_CUP = 200 / 240;

const MAX_PORTIONS = 6;
const MIN_GRAMS = 1;
const MAX_GRAMS = 1500;

export interface UsdaPortion {
  amount?: number;
  modifier?: string;
  unitName?: string;
  gramWeight?: number;
}

/** The English measure of one USDA portion, as shown to the translator ("cup, chopped", "medium (3\" dia)"). */
export function usdaMeasureText(p: UsdaPortion): string {
  const unit = p.unitName && p.unitName !== 'undetermined' ? p.unitName : '';
  return [unit, p.modifier || ''].filter(Boolean).join(' ').trim();
}

/** Measures that mean nothing to a Turkish user or only restate a weight. */
export function isUsableUsdaPortion(p: UsdaPortion): boolean {
  if (!p.gramWeight || p.gramWeight <= 0) return false;
  const text = usdaMeasureText(p).toLowerCase();
  if (!text) return false;
  return !/\b(oz|ounces?|lbs?|pounds?|fl oz|nlea|serving size|kg|g|grams?)\b/.test(text);
}

/**
 * Grams in one unit of a USDA portion. When it is named as a su bardağı, the US cup (or a fraction of one, as in
 * "serving 1/2 cup") is turned into a whole su bardağı; any other name keeps the measured weight.
 */
export function usdaGramsPerUnit(p: UsdaPortion, turkishName?: string | null): number {
  const perUnit = (p.gramWeight || 0) / (p.amount && p.amount > 0 ? p.amount : 1);
  const text = usdaMeasureText(p);
  if (!/\bcups?\b/i.test(text)) return perUnit;
  if (turkishName != null && !/su bardağı/i.test(turkishName)) return perUnit;
  const fraction = text.match(/(\d+)\s*\/\s*(\d+)\s*cups?\b/i);
  const cups = fraction ? Number(fraction[1]) / Number(fraction[2]) : 1;
  return (perUnit / (cups || 1)) * SU_BARDAGI_PER_CUP;
}

/** Turns a portion name into the label the list shows: "1 orta boy" → "1 Orta Boy". Keeps Turkish casing right. */
export function titleCasePortion(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1) : w))
    .join(' ');
}

/**
 * Cleans a list of portions from any source: rounded grams, believable weights, no repeated names, at most six,
 * names that start with an amount.
 */
export function sanitizePortions(list: Array<{ name?: unknown; gram_weight?: unknown; label?: unknown }>): StoredPortion[] {
  const out: StoredPortion[] = [];
  const seen = new Set<string>();
  for (const raw of list || []) {
    if (typeof raw?.name !== 'string') continue;
    const grams = Number(raw.gram_weight);
    if (!Number.isFinite(grams) || grams < MIN_GRAMS || grams > MAX_GRAMS) continue;
    let name = portionDisplayName(raw.name);
    if (!name || name.length > 48) continue;
    if (!/^(\d|yarım|çeyrek)/i.test(name)) name = `1 ${name}`;
    name = titleCasePortion(name);
    const key = name.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    const portion: StoredPortion = { name, gram_weight: grams >= 10 ? Math.round(grams) : Math.round(grams * 10) / 10 };
    if (typeof raw.label === 'string' && raw.label.trim()) portion.label = raw.label.trim();
    out.push(portion);
    if (out.length >= MAX_PORTIONS) break;
  }
  return out;
}

/** USDA portions with their Turkish names (null = drop that measure). */
export function buildUsdaPortions(portions: UsdaPortion[], turkishNames: Array<string | null | undefined>): StoredPortion[] {
  const usable = portions.filter(isUsableUsdaPortion);
  return sanitizePortions(
    usable.map((p, i) => ({ name: turkishNames[i] ?? undefined, gram_weight: usdaGramsPerUnit(p, turkishNames[i]) })),
  );
}

/**
 * The name without the weight written into it, because the list shows grams beside it:
 * "1 Porsiyon (150g)" → "1 Porsiyon", "1 Su Bardağı (Çiğ 150g)" → "1 Su Bardağı (Çiğ)",
 * "1 Adet (M Boy - 50g)" → "1 Adet (M Boy)".
 */
export function portionDisplayName(name: string): string {
  return name
    .replace(/\s*[-–]?\s*\d+(?:[.,]\d+)?\s*(?:g|gr|gram|ml)\b\.?/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\(\s*[-–/]\s*/g, '(')
    .replace(/\s*[-–/]\s*\)/g, ')')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const PORTION_RANK: Array<[RegExp, number]> = [
  [/orta boy/i, 0], [/\badet\b|paket|kutu|şişe/i, 1], [/dilim/i, 2], [/porsiyon/i, 3], [/küçük boy/i, 4], [/büyük boy/i, 5],
  [/kase|tabak/i, 6], [/yemek kaşığı/i, 7], [/tatlı kaşığı/i, 8], [/çay kaşığı/i, 9], [/çay bardağı/i, 10], [/su bardağı/i, 11],
];
const rankOf = (name: string) => PORTION_RANK.find(([re]) => re.test(name))?.[1] ?? 12;

/** FatSecret order: the natural unit of the food first (a medium one, a piece, a slice), cup measures last. */
export function orderPortions<T extends { name: string }>(list: T[]): T[] {
  return list.map((p, i) => ({ p, i })).sort((a, b) => rankOf(a.p.name) - rankOf(b.p.name) || a.i - b.i).map((x) => x.p);
}

export interface PortionChoice {
  name: string;
  gram_weight: number;
  label?: string;
  isRawGram?: boolean;
}

/** The free grams choice: the amount typed is the weight itself. */
export const GRAM_CHOICE: PortionChoice = { name: 'Gram', gram_weight: 1, isRawGram: true };

/**
 * What the meal form offers for a food measured in grams, FatSecret style: the food's own portions when it has
 * them, otherwise the guessed ones for its kind (`fallback`), each named without its weight; grams always last.
 */
export function getPortionChoices(
  ownPortions: Array<{ name: string; gram_weight: number; label?: string }> | undefined,
  fallback: PortionChoice[],
): PortionChoice[] {
  const own = orderPortions(sanitizePortions(ownPortions || []));
  const base = own.length > 0 ? own : fallback.filter((o) => !o.isRawGram);
  const out: PortionChoice[] = [];
  const seen = new Set<string>();
  for (const o of base) {
    const name = portionDisplayName(o.name);
    const key = `${name.toLocaleLowerCase('tr-TR')}|${o.gram_weight}`;
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, gram_weight: o.gram_weight, ...(o.label ? { label: o.label } : {}) });
  }
  out.push(GRAM_CHOICE);
  return out;
}
