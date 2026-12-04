/**
 * Suggestions for the income/expense form: while the user types a description ("otobüs"), show the
 * closest past entries so one tap fills the description, amount, category and account.
 */

export type PastTransaction = {
  description: string;
  amount: number;
  date: string; // ISO
  category_id: string | null;
  account_id: string | null;
};

export type TransactionSuggestion = {
  description: string; // as the user last wrote it
  amount: number; // last amount used
  category_id: string | null;
  account_id: string | null;
  count: number; // how many times it was entered
  lastDate: string; // ISO
};

const GENERIC_DESCRIPTIONS = new Set(['islem', 'transaction', '']);

/** Lower-cases with Turkish rules and drops accents so "Otobüs", "otobus" and "OTOBÜS" all match. */
export function normalizeText(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Groups past transactions by description, keeping the most recent amount, category and account. */
export function buildSuggestions(rows: PastTransaction[]): TransactionSuggestion[] {
  const byKey = new Map<string, TransactionSuggestion>();
  for (const row of rows) {
    const key = normalizeText(row.description || '');
    if (GENERIC_DESCRIPTIONS.has(key)) continue;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        description: row.description.trim(),
        amount: row.amount,
        category_id: row.category_id,
        account_id: row.account_id,
        count: 1,
        lastDate: row.date,
      });
      continue;
    }
    existing.count += 1;
    if (row.date > existing.lastDate) {
      existing.description = row.description.trim();
      existing.amount = row.amount;
      existing.category_id = row.category_id;
      existing.account_id = row.account_id;
      existing.lastDate = row.date;
    }
  }
  return [...byKey.values()];
}

function matchScore(description: string, query: string): number {
  const text = normalizeText(description);
  if (text === query) return 4;
  if (text.startsWith(query)) return 3;
  if (text.split(' ').some((word) => word.startsWith(query))) return 2;
  if (text.includes(query)) return 1;
  return 0;
}

/** The closest matches for what the user typed: best match first, then most used, then most recent. */
export function rankSuggestions(suggestions: TransactionSuggestion[], query: string, limit = 5): TransactionSuggestion[] {
  const q = normalizeText(query);
  if (!q) return [];
  return suggestions
    .map((s) => ({ s, score: matchScore(s.description, q) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.s.count - a.s.count || b.s.lastDate.localeCompare(a.s.lastDate))
    .slice(0, limit)
    .map(({ s }) => s);
}
