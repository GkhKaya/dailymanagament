/**
 * Picks the database food that best matches a name the photo model gave, instead of the first
 * regex hit ("Ekmek" used to land on "Ekmek Kadayıfı").
 */

export type MatchCandidate = {
  food_name: string;
  food_name_en?: string | null;
  search_tags?: string[] | null;
  brand_name?: string | null;
  user_id?: string | null;
};

export function normalizeFoodName(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/[()[\],.;:/\-–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(value: string): string[] {
  return normalizeFoodName(value).split(' ').filter(Boolean);
}

const SPECIAL_VARIANTS = ['çiğ', 'light', 'diyet', 'az yağlı', 'yağsız', 'şekersiz', 'kuru', 'toz', 'konsantre'];

/** 0 means "not this food". Higher is better; exact names beat partial ones, shorter names beat longer ones. */
export function scoreCandidate(nameTr: string, nameEn: string | null | undefined, candidate: MatchCandidate, userId?: string | null): number {
  const target = normalizeFoodName(nameTr);
  const name = normalizeFoodName(candidate.food_name);
  if (!target || !name) return 0;

  // Tags hold ingredients too ("yoğurt" on Cacık), so a tag or English-name hit ranks below a food
  // that is named after the dish.
  let score = 0;
  if (name === target) score = 100;
  else {
    const targetWords = words(nameTr);
    const nameWords = words(candidate.food_name);
    const extra = Math.max(0, nameWords.length - targetWords.length);
    if (targetWords.every((w) => nameWords.includes(w))) {
      // "Elma (Golden Delicious, Kabuklu, Çiğ)" still counts as an apple; "Ekmek Kadayıfı" does not count as bread.
      if (name.startsWith(`${target} `) && candidate.food_name.slice(nameTr.trim().length).trim().startsWith('(')) score = 70 - extra;
      else if (name.startsWith(`${target} `)) score = 45 - extra * 5;
      else score = 40 - extra * 5;
    }
    if ((candidate.search_tags || []).some((tag) => normalizeFoodName(tag) === target)) score = Math.max(score, 55);
    if (nameEn && candidate.food_name_en && normalizeFoodName(candidate.food_name_en) === normalizeFoodName(nameEn)) score = Math.max(score, 60);
    if (score === 0) return 0;
  }

  // A plate is usually the regular, cooked version: "Yoğurt" should not land on "Yoğurt (Light)".
  const special = SPECIAL_VARIANTS.filter((w) => name.includes(w) && !target.includes(w)).length;
  score -= special * 8;

  if (userId && candidate.user_id && String(candidate.user_id) === String(userId)) score += 8;
  if (candidate.brand_name) score -= 10; // a plate on a photo is rarely a branded product
  return Math.max(0, score);
}

export const MIN_MATCH_SCORE = 35;

export function pickBestMatch<T extends MatchCandidate>(nameTr: string, nameEn: string | null | undefined, candidates: T[], userId?: string | null): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = scoreCandidate(nameTr, nameEn, candidate, userId);
    if (score > bestScore || (score === bestScore && best && candidate.food_name.length < best.food_name.length)) {
      best = candidate;
      bestScore = score;
    }
  }
  return bestScore >= MIN_MATCH_SCORE ? best : null;
}
