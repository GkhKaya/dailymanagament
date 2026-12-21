// Gaga Tavuk QR menüsü: kendi veritabanında (varsayılan "gagatavuk") kategoriler, ürünler ve site ayarları.
// Bağlantı dailymanagament ile aynı MONGODB_URI üzerinden açılır; veriler ana uygulamanınkinden ayrı durur.
import { MongoClient, ObjectId, type Collection, type Db, type Document } from 'mongodb';
import { menu } from './menu-data';

type Cache = { db?: Promise<Db> };
const holder = globalThis as typeof globalThis & { __gagaTavuk?: Cache };
const cache: Cache = (holder.__gagaTavuk ??= {});

async function open(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI tanımlı değil.');
  const client = await new MongoClient(uri).connect();
  const db = client.db(process.env.GAGA_DB_NAME || 'gagatavuk');
  await db.collection('items').createIndex({ categoryId: 1, order: 1 });
  await db.collection('categories').createIndex({ order: 1 });
  await seed(db);
  // Sekme adı alanından önce kurulan veritabanında imza kategorisi kısa adını korusun
  await db.collection('categories').updateMany(
    { signature: true, tab: { $exists: false } }, { $set: { tab: 'Tavuk Çevirme' } },
  );
  return db;
}

export function getDb(): Promise<Db> {
  cache.db ??= open().catch((err) => {
    cache.db = undefined;
    throw err;
  });
  return cache.db;
}

export const oid = (id: unknown) => (typeof id === 'string' && ObjectId.isValid(id) ? new ObjectId(id) : null);

async function seed(db: Db) {
  if (await db.collection('categories').countDocuments()) return;
  const now = new Date();
  for (const [ci, cat] of menu.entries()) {
    const { items, ...rest } = cat;
    const { insertedId } = await db.collection('categories').insertOne({
      note: '', signature: false, ...rest, order: ci, updatedAt: now,
    });
    await db.collection('items').insertMany(items.map((it: Document, ii: number) => ({
      categoryId: insertedId,
      group: '', portion: '', detail: '', desc: '', kcal: null,
      ...it,
      available: true,
      order: ii,
      updatedAt: now,
    })));
  }
  await touch(db);
}

export async function touch(db: Db) {
  await db.collection<{ _id: string }>('meta').updateOne(
    { _id: 'menu' }, { $set: { updatedAt: new Date() } }, { upsert: true },
  );
}

// Sitenin panelden değişen yazıları ve iletişim bilgileri
export const defaultSettings: Record<string, string> = {
  tagline: "Meşe kömüründe tavuk çevirme · Kütahya'nın köz lezzeti",
  phone: '0274 231 10 10',
  phoneNote: 'Paket ve rezervasyon',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Gaga+Tavuk+K%C3%BCtahya',
  mapsNote: "Google Haritalar'da aç",
  instagram: 'gagatavukkutahya',
  signoff: 'Afiyet olsun!',
  signoffNote: 'Günlük ve taze malzemelerle hazırlanır.',
  slipNote: 'Bu fiş sipariş değildir. Siparişinizi garsonumuza gösterebilirsiniz.',
};

export async function fullMenu(db: Db) {
  const meta = db.collection<{ _id: string } & Document>('meta');
  const [categories, items, stamp, saved] = await Promise.all([
    db.collection('categories').find().sort({ order: 1 }).toArray(),
    db.collection('items').find().sort({ order: 1 }).toArray(),
    meta.findOne({ _id: 'menu' }),
    meta.findOne({ _id: 'settings' }),
  ]);
  const settings: Document = { ...saved };
  delete settings._id;
  return {
    updatedAt: stamp?.updatedAt ?? null,
    settings: { ...defaultSettings, ...settings },
    categories: categories.map((c) => ({
      ...c,
      items: items.filter((i) => i.categoryId.equals(c._id)),
    })),
  };
}

// Mevcut bir sekmeye katılan kategori, o sekmenin kategorilerinin hemen arkasına alınır;
// böylece menüde art arda durur ve üst çubukta tek sekme görünür
export async function joinTabGroup(categories: Collection, _id: ObjectId) {
  const list = await categories.find().sort({ order: 1 }).toArray();
  const me = list.find((c) => c._id.equals(_id));
  if (!me) return;
  const label = (c: Document) => c.tab || c.name;
  const i = list.indexOf(me);
  if ([list[i - 1], list[i + 1]].some((c) => c && label(c) === label(me))) return;
  const rest = list.filter((c) => !c._id.equals(_id));
  const lastMate = rest.findLastIndex((c) => label(c) === label(me));
  if (lastMate < 0) return;
  rest.splice(lastMate + 1, 0, me);
  await categories.bulkWrite(rest.map((c, order) => ({ updateOne: { filter: { _id: c._id }, update: { $set: { order } } } })));
}
