/** Pure helpers for valuing gold kept in grams. No imports, so tests can load this file directly. */

/** "5.885,29" (Turkish format) -> 5885.29. Returns null for anything that is not a positive number. */
export function parseTrNumber(text: unknown): number | null {
  if (typeof text === 'number') return Number.isFinite(text) && text > 0 ? text : null;
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/[^\d.,]/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(cleaned);
  return cleaned && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The gram gold buy price from a finans.truncgil.com today.json payload.
 * The buy ("Alış") price is what the bank pays you, so it is the honest value of gold you hold.
 */
export function gramGoldPriceFrom(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const row = (payload as Record<string, unknown>)['gram-altin'];
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  return parseTrNumber(r['Alış']) ?? parseTrNumber(r['Satış']);
}

/** Grams typed by the user ("12,5" or "12.5") -> 12.5, rounded to 0.001 g. Null when not a positive amount. */
export function parseGrams(input: unknown): number | null {
  const text = typeof input === 'number' ? String(input) : typeof input === 'string' ? input.trim().replace(',', '.') : '';
  const n = Number(text);
  if (!text || !Number.isFinite(n) || n <= 0 || n > 1_000_000) return null;
  const rounded = Math.round(n * 1000) / 1000;
  return rounded > 0 ? rounded : null;
}

/** TL value of a gold holding, rounded to kuruş. */
export function goldValue(grams: number, pricePerGram: number): number {
  return Math.round(grams * pricePerGram * 100) / 100;
}
