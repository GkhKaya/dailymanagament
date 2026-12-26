/**
 * Turkish case suffixes after numbers and month names, chosen by how the last word is pronounced:
 * "2026'dan", "2027'den", "1 Ocak'ta", "3 Nisan'da". Pure so it can be unit tested.
 */

type Harmony = { back: boolean; hard: boolean }; // back vowel (a/ı/o/u) and voiceless last consonant (ç f h k p s ş t)

// Last spoken word of the units, tens and big numbers.
const UNITS: Record<number, Harmony> = {
  1: { back: false, hard: false }, // bir
  2: { back: false, hard: false }, // iki
  3: { back: false, hard: true }, // üç
  4: { back: false, hard: true }, // dört
  5: { back: false, hard: true }, // beş
  6: { back: true, hard: false }, // altı
  7: { back: false, hard: false }, // yedi
  8: { back: false, hard: false }, // sekiz
  9: { back: true, hard: false }, // dokuz
};
const TENS: Record<number, Harmony> = {
  1: { back: true, hard: false }, // on
  2: { back: false, hard: false }, // yirmi
  3: { back: true, hard: false }, // otuz
  4: { back: true, hard: true }, // kırk (k is voiceless)
  5: { back: false, hard: false }, // elli
  6: { back: true, hard: true }, // altmış
  7: { back: false, hard: true }, // yetmiş
  8: { back: false, hard: false }, // seksen
  9: { back: true, hard: false }, // doksan
};
const HUNDRED: Harmony = { back: false, hard: false }; // yüz
const THOUSAND: Harmony = { back: false, hard: false }; // bin
const MILLION: Harmony = { back: true, hard: false }; // milyon

function harmonyOfNumber(n: number): Harmony {
  const x = Math.abs(Math.trunc(n));
  if (x === 0) return { back: false, hard: false }; // sıfır
  if (x % 10) return UNITS[x % 10];
  if (x % 100) return TENS[(x % 100) / 10];
  if (x % 1000) return HUNDRED;
  if (x % 1000000) return THOUSAND;
  return MILLION;
}

/** "2026" -> "2026'dan", "2027" -> "2027'den", "3" -> "3'ten". */
export function trAblative(n: number): string {
  const h = harmonyOfNumber(n);
  return `${n}'${h.hard ? 't' : 'd'}${h.back ? 'a' : 'e'}n`;
}

/** "2026" -> "2026'da", "1" -> "1'de", "4" -> "4'te". */
export function trLocative(n: number): string {
  const h = harmonyOfNumber(n);
  return `${n}'${h.hard ? 't' : 'd'}${h.back ? 'a' : 'e'}`;
}

// Ocak Şubat Mart Nisan Mayıs Haziran Temmuz Ağustos Eylül Ekim Kasım Aralık
const MONTH_LOCATIVE = ['ta', 'ta', 'ta', 'da', 'ta', 'da', 'da', 'ta', 'de', 'de', 'da', 'ta'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

/** "2027-01-15" -> "15 Ocak'ta". */
export function trOnDay(day: string): string {
  const m = Number(day.slice(5, 7)) - 1;
  return `${Number(day.slice(8, 10))} ${MONTHS[m]}'${MONTH_LOCATIVE[m]}`;
}

/** "2026-12-21" -> "21 Ara 2026'dan beri" (short month, year with the right suffix). */
export function trSinceDay(day: string): string {
  const m = Number(day.slice(5, 7)) - 1;
  return `${Number(day.slice(8, 10))} ${MONTHS_SHORT[m]} ${trAblative(Number(day.slice(0, 4)))} beri`;
}
