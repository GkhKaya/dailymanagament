// Gaga Tavuk QR menüsünün API'si: herkese açık menü okuma + şifreyle girilen yönetim paneli.
// Panel şifresi şimdilik koda gömülü (1234); GAGA_ADMIN_PASSWORD tanımlanırsa o geçerli olur.
import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type { Document } from 'mongodb';
import { defaultSettings, fullMenu, getDb, joinTabGroup, oid, touch } from '@/lib/gagatavuk/store';

export const dynamic = 'force-dynamic';

const SESSION_HOURS = 12;
const COOKIE = 'gagaqr_session';
const fallbackSecret = crypto.randomBytes(32).toString('hex');
const secret = () => process.env.GAGA_SESSION_SECRET || process.env.BETTER_AUTH_SECRET || fallbackSecret;
// TODO: canlıda güçlü bir şifreye geçince bu varsayılanı kaldırın
const ADMIN_PASSWORD = process.env.GAGA_ADMIN_PASSWORD || '1234';
const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';

class UserError extends Error {}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const sign = (v: string) => crypto.createHmac('sha256', `gaga:${secret()}`).update(v).digest('base64url');

function isAuthed(req: NextRequest) {
  const token = req.cookies.get(COOKIE)?.value;
  if (!token) return false;
  const [exp, mac] = token.split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const expected = sign(exp);
  return mac.length === expected.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

const attempts = new Map<string, { n: number; until: number }>();

function login(req: NextRequest, body: Document) {
  const password = ADMIN_PASSWORD;
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'yerel';
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (a.until > Date.now()) return json({ error: 'Çok fazla deneme. 5 dakika sonra tekrar deneyin.' }, 429);
  const given = Buffer.from(String(body?.password ?? ''));
  const real = Buffer.from(password);
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    a.n += 1;
    if (a.n >= 5) Object.assign(a, { n: 0, until: Date.now() + 5 * 60_000 });
    attempts.set(ip, a);
    return json({ error: 'Şifre yanlış.' }, 401);
  }
  attempts.delete(ip);
  const exp = String(Date.now() + SESSION_HOURS * 3600_000);
  return json({ ok: true }, 200, {
    'Set-Cookie': `${COOKIE}=${exp}.${sign(exp)}; Path=/api/gagatavukqr; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`,
  });
}

const str = (v: unknown, max = 400) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown) => {
  if (v === null || v === '' || v === undefined) return null;
  const n = Math.round(Number(String(v).replace(',', '.')));
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? n : undefined;
};

function itemFields(body: Document) {
  const out: Document = {};
  for (const k of ['name', 'portion', 'detail', 'group']) if (k in body) out[k] = str(body[k], 120);
  if ('desc' in body) out.desc = str(body.desc, 400);
  for (const k of ['price', 'kcal']) {
    if (k in body) {
      const n = num(body[k]);
      if (n === undefined) throw new UserError(k === 'price' ? 'Fiyat geçerli bir sayı olmalı.' : 'Kalori geçerli bir sayı olmalı.');
      out[k] = n;
    }
  }
  if ('available' in body) out.available = Boolean(body.available);
  if ('name' in out && !out.name) throw new UserError('Ürün adı boş olamaz.');
  return out;
}

function categoryFields(body: Document) {
  const out: Document = {};
  if ('name' in body) out.name = str(body.name, 80);
  if ('note' in body) out.note = str(body.note, 80);
  if ('tab' in body) out.tab = str(body.tab, 30);
  if ('name' in out && !out.name) throw new UserError('Kategori adı boş olamaz.');
  return out;
}

const idList = (v: unknown) => {
  const ids = Array.isArray(v) ? v.map(oid) : [];
  if (!ids.length || ids.some((x) => !x)) throw new UserError('Sıralama okunamadı, sayfayı yenileyin.');
  return ids as NonNullable<ReturnType<typeof oid>>[];
};

async function admin(method: string, path: string[], body: Document) {
  const db = await getDb();
  const items = db.collection('items');
  const categories = db.collection('categories');
  const [res, id, extra] = path;
  const needCategory = async (v: unknown) => {
    const categoryId = oid(v);
    if (!categoryId || !(await categories.findOne({ _id: categoryId }))) throw new UserError('Kategori bulunamadı.');
    return categoryId;
  };

  if (res === 'items' && id === 'order' && method === 'POST') {
    const categoryId = await needCategory(body.categoryId);
    const ids = idList(body.ids);
    await items.bulkWrite(ids.map((_id, order) => ({
      updateOne: { filter: { _id }, update: { $set: { categoryId, order, updatedAt: new Date() } } },
    })));
    await touch(db);
    return json({ ok: true });
  }

  if (res === 'items' && !id && method === 'POST') {
    const categoryId = await needCategory(body.categoryId);
    const fields = itemFields({ name: '', ...body });
    const last = await items.find({ categoryId }).sort({ order: -1 }).limit(1).next();
    const doc: Document = {
      categoryId, group: '', portion: '', detail: '', desc: '', kcal: null, price: null, available: true,
      ...fields, order: (last?.order ?? -1) + 1, updatedAt: new Date(),
    };
    const { insertedId } = await items.insertOne(doc);
    await touch(db);
    return json({ ...doc, _id: insertedId }, 201);
  }

  if (res === 'items' && id && !extra && method === 'PATCH') {
    const _id = oid(id);
    const fields = itemFields(body);
    // Başka kategoriye taşınan ürün o kategorinin sonuna eklenir
    if (body.categoryId) {
      const categoryId = await needCategory(body.categoryId);
      const cur = await items.findOne({ _id: _id ?? undefined });
      if (cur && !cur.categoryId.equals(categoryId)) {
        const last = await items.find({ categoryId }).sort({ order: -1 }).limit(1).next();
        Object.assign(fields, { categoryId, order: (last?.order ?? -1) + 1 });
      }
    }
    const r = _id && await items.findOneAndUpdate(
      { _id }, { $set: { ...fields, updatedAt: new Date() } }, { returnDocument: 'after' },
    );
    if (!r) throw new UserError('Ürün bulunamadı.');
    await touch(db);
    return json(r);
  }

  if (res === 'items' && id && method === 'DELETE') {
    const _id = oid(id);
    if (_id) await items.deleteOne({ _id });
    await touch(db);
    return json({ ok: true });
  }

  if (res === 'categories' && id === 'order' && method === 'POST') {
    const ids = idList(body.ids);
    await categories.bulkWrite(ids.map((_id, order) => ({ updateOne: { filter: { _id }, update: { $set: { order } } } })));
    await touch(db);
    return json({ ok: true });
  }

  if (res === 'categories' && !id && method === 'POST') {
    const fields = categoryFields({ name: '', ...body });
    const last = await categories.find().sort({ order: -1 }).limit(1).next();
    const doc: Document = {
      note: '', tab: '', signature: false, ...fields,
      slug: `k-${crypto.randomBytes(3).toString('hex')}`,
      order: (last?.order ?? -1) + 1, updatedAt: new Date(),
    };
    const { insertedId } = await categories.insertOne(doc);
    await joinTabGroup(categories, insertedId);
    await touch(db);
    return json({ ...doc, _id: insertedId, items: [] }, 201);
  }

  if (res === 'categories' && id && method === 'PATCH') {
    const _id = oid(id);
    const r = _id && await categories.findOneAndUpdate(
      { _id }, { $set: { ...categoryFields(body), updatedAt: new Date() } }, { returnDocument: 'after' },
    );
    if (!r) throw new UserError('Kategori bulunamadı.');
    if ('tab' in body) await joinTabGroup(categories, r._id);
    await touch(db);
    return json(r);
  }

  if (res === 'categories' && id && method === 'DELETE') {
    const _id = oid(id);
    if (!_id) throw new UserError('Kategori bulunamadı.');
    if (await items.countDocuments({ categoryId: _id })) throw new UserError('Önce kategorideki ürünleri silin veya taşıyın.');
    await categories.deleteOne({ _id });
    await touch(db);
    return json({ ok: true });
  }

  if (res === 'settings' && method === 'PATCH') {
    const out: Record<string, string> = {};
    for (const k of Object.keys(defaultSettings)) if (k in body) out[k] = str(body[k], 200);
    if ('phone' in out && out.phone.replace(/\D/g, '').length < 10) throw new UserError('Telefon numarası eksik görünüyor.');
    if ('mapsUrl' in out && out.mapsUrl && !/^https:\/\//.test(out.mapsUrl)) throw new UserError('Yol tarifi bağlantısı https:// ile başlamalı.');
    if ('instagram' in out) out.instagram = out.instagram.replace(/^.*instagram\.com\//, '').replace(/[@/\s]/g, '');
    await db.collection<{ _id: string }>('meta').updateOne({ _id: 'settings' }, { $set: out }, { upsert: true });
    await touch(db);
    return json({ ok: true });
  }

  return json({ error: 'Bulunamadı.' }, 404);
}

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const route = path.join('/');
  const method = req.method;
  let body: Document = {};
  if (method !== 'GET' && method !== 'DELETE') {
    const text = await req.text();
    if (text.length > 50_000) return json({ error: 'İstek çok büyük.' }, 413);
    try { body = text ? JSON.parse(text) : {}; } catch { return json({ error: 'İstek okunamadı.' }, 400); }
    if (!body || typeof body !== 'object') body = {};
  }

  try {
    if (route === 'menu' && method === 'GET') return json(await fullMenu(await getDb()));
    if (route === 'session' && method === 'GET') return json({ authed: isAuthed(req) });
    if (route === 'login' && method === 'POST') return login(req, body);
    if (route === 'logout' && method === 'POST') {
      return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/api/gagatavukqr; HttpOnly; SameSite=Strict; Max-Age=0${secure}` });
    }
    if (!isAuthed(req)) return json({ error: 'Oturum süresi doldu, tekrar giriş yapın.' }, 401);
    return await admin(method, path, body);
  } catch (err) {
    if (err instanceof UserError) return json({ error: err.message }, 400);
    console.error('Gaga Tavuk API hatası:', err);
    return json({ error: 'İşlem yapılamadı, biraz sonra tekrar deneyin.' }, 500);
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
