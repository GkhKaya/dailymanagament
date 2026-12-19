import { createHash } from 'node:crypto';
import { connectDB } from '@/lib/db';
import { HealthImportToken } from '@/models/HealthImportToken';
import { parseHealthImport } from '@/lib/health-import-rules';
import { recordExercise, recordSleep, recordWeight } from '@/lib/health-records';
import { trDay } from '@/lib/weekly-summary';

export const runtime = 'nodejs';

/**
 * Receives steps, sleep and weight from an iPhone Shortcut (Apple Health) or an Android automation (Health Connect).
 * Auth: "Authorization: Bearer <personal token>" created in Profile. Body: { date?, steps?, sleep_minutes? | sleep_hours?, weight_kg? }.
 */
export async function POST(request: Request) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token.length < 20) return Response.json({ success: false, error: 'Geçersiz anahtar.' }, { status: 401 });

  await connectDB();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const owner = await HealthImportToken.findOne({ token_hash: tokenHash }, { user_id: 1 }).lean<{ user_id: string } | null>();
  if (!owner) return Response.json({ success: false, error: 'Geçersiz anahtar.' }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ success: false, error: 'JSON gövdesi okunamadı.' }, { status: 400 }); }

  const parsed = parseHealthImport(body, trDay(new Date()));
  if (!parsed.ok) return Response.json({ success: false, error: parsed.error }, { status: 400 });
  const { date, steps, sleepMinutes, weightKg } = parsed.value;

  const saved: Record<string, unknown> = {};
  const errors: string[] = [];
  if (steps !== undefined) {
    const r = await recordExercise(owner.user_id, { date, name: 'Adım Sayısı', duration_minutes: 0, calories_burned: 0, step_count: steps }, false);
    if (r.success) saved.steps = steps; else errors.push(`Adım: ${r.error}`);
  }
  if (sleepMinutes !== undefined) {
    const r = await recordSleep(owner.user_id, { date, duration_minutes: sleepMinutes });
    if (r.success) saved.sleep_minutes = sleepMinutes; else errors.push(`Uyku: ${r.error}`);
  }
  if (weightKg !== undefined) {
    const r = await recordWeight(owner.user_id, { date, weight: weightKg, note: 'Sağlık uygulamasından' });
    if (r.success) saved.weight_kg = weightKg; else errors.push(`Kilo: ${r.error}`);
  }

  await HealthImportToken.updateOne({ token_hash: tokenHash }, { $set: { last_used_at: new Date(), last_import: { date, ...saved, errors } } });
  const ok = Object.keys(saved).length > 0;
  return Response.json({ success: ok, date, saved, errors }, { status: ok ? 200 : 422 });
}
