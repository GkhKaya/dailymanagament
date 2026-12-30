/**
 * Parses what an iPhone Shortcut (Apple Health) or Android automation (Health Connect) sends.
 * Shortcuts often send numbers as text with a decimal comma ("7,5"), so both forms are accepted.
 */

export type HealthImport = { date: string; steps?: number; sleepMinutes?: number; weightKg?: number };

function num(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.trim().replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function parseHealthImport(body: unknown, today: string): { ok: true; value: HealthImport } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'JSON gövdesi bekleniyor.' };
  const b = body as Record<string, unknown>;

  let date = today;
  if (typeof b.date === 'string' && b.date.trim()) {
    const d = b.date.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: 'date YYYY-MM-DD biçiminde olmalı.' };
    if (d > today) return { ok: false, error: 'Gelecek bir tarih gönderilemez.' };
    date = d;
  }

  const value: HealthImport = { date };
  const steps = num(b.steps);
  if (steps !== undefined) {
    if (steps < 0 || steps > 100000) return { ok: false, error: 'steps 0 ile 100000 arasında olmalı.' };
    if (steps > 0) value.steps = Math.round(steps);
  }
  const sleepMinutes = num(b.sleep_minutes) ?? (num(b.sleep_hours) !== undefined ? num(b.sleep_hours)! * 60 : undefined);
  if (sleepMinutes !== undefined) {
    if (sleepMinutes < 0 || sleepMinutes > 1440) return { ok: false, error: 'Uyku 0 ile 24 saat arasında olmalı.' };
    if (sleepMinutes > 0) value.sleepMinutes = Math.round(sleepMinutes);
  }
  const weight = num(b.weight_kg);
  // A Shortcut sends 0 when there was no weigh-in that day; treat it as "not sent", like steps and sleep.
  if (weight !== undefined && weight !== 0) {
    if (weight < 20 || weight > 400) return { ok: false, error: 'weight_kg 20 ile 400 arasında olmalı.' };
    value.weightKg = Math.round(weight * 10) / 10;
  }
  if (value.steps === undefined && value.sleepMinutes === undefined && value.weightKg === undefined) {
    return { ok: false, error: 'steps, sleep_minutes, sleep_hours veya weight_kg alanlarından en az biri gerekli.' };
  }
  return { ok: true, value };
}
