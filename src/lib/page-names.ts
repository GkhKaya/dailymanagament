/**
 * Suggested names when a page (wallet, health, company) is archived and a new one opens, from the day
 * of the switch ("YYYY-MM-DD", Türkiye time). Around New Year the pages are named after years
 * ("2026" closes, "2027" opens); otherwise after the month. Pure so it can be unit tested.
 */
export function suggestPageNames(day: string, isEn = false): { closing: string; next: string } {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const d = Number(day.slice(8, 10));
  if (m === 12 && d >= 15) return { closing: String(y), next: String(y + 1) };
  if (m === 1 && d <= 15) return { closing: String(y - 1), next: String(y) };
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString(isEn ? 'en-GB' : 'tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { closing: label, next: label };
}

/**
 * The last day a health or company page covers. Those pages end on the day the next one opens, which
 * already belongs to the new page, so the archive's last day is the one before ("YYYY-MM-DD").
 */
export function lastPageDay(endDay: string): string {
  const d = new Date(`${endDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Joins phrases into one sentence starting with a capital letter: ["kilo hedefi kalır", "program boşalır"] -> "Kilo hedefi kalır, program boşalır". */
export function sentence(parts: (string | null | undefined | false)[], locale = 'tr'): string {
  const text = parts.filter(Boolean).join(', ');
  return text ? text.charAt(0).toLocaleUpperCase(locale) + text.slice(1) : '';
}
