import { AYAR, ISLER, dosyaOku, kova, veritabani, type IgAyar, type PaylasimIsi } from './depo';
import { PAYLASIM_SURUM, ayarHesabi, hedefDogrula, hesapSuzgeci } from './hesaplar';
import { igPaylas } from './instagram';

const ARALIK_MS = 5 * 60 * 1000;
const KILIT_MS = 30 * 60 * 1000;
const EN_FAZLA_DENEME = 3;
const SAKLAMA_MS = 3 * 24 * 60 * 60 * 1000;
const SITE = process.env.PAYLASIM_SITE_URL || 'https://dailym.devosuit.com';

const kuresel = globalThis as typeof globalThis & { __paylasimZamanlayici?: NodeJS.Timeout; __paylasimCalisiyor?: boolean };

/** Türkiye saatine göre bugünün tarihi (YYYY-MM-DD) ve saat. */
export function turkiyeSaati(simdi = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(simdi)
      .map((x) => [x.type, x.value]),
  );
  return { tarih: `${p.year}-${p.month}-${p.day}`, saat: Number(p.hour) };
}

export async function paylasimTur(simdi = new Date()) {
  if (kuresel.__paylasimCalisiyor) return;
  kuresel.__paylasimCalisiyor = true;
  try {
    const db = await veritabani();
    const isler = db.collection<PaylasimIsi>(ISLER);
    const ayarlar = db.collection<{ _id: string } & Record<string, unknown>>(AYAR);
    await ayarlar.updateOne({ _id: 'kalp' }, { $set: { son: simdi, surum: PAYLASIM_SURUM } }, { upsert: true });

    // yarıda kalan (sunucu yeniden başladı vb.) işleri serbest bırak
    await isler.updateMany(
      { 'ig.durum': 'gonderiliyor', 'ig.guncelleme': { $lt: new Date(simdi.getTime() - KILIT_MS) } },
      { $set: { 'ig.durum': 'bekliyor' }, $inc: { 'ig.deneme': 1 } },
    );

    const { tarih, saat } = turkiyeSaati(simdi);
    const igAyarlar = (await ayarlar.find({ _id: { $regex: '^instagram(:|$)' } }).sort({ _id: 1 }).toArray()) as unknown as IgAyar[];
    for (const ayar of igAyarlar) {
      const hesap = ayarHesabi(ayar._id);
      if (!hesap || !ayar.token) continue;
      for (;;) {
        const is = await isler.findOneAndUpdate(
          { ...hesapSuzgeci(hesap), tarih, saat: { $lte: saat }, 'ig.durum': 'bekliyor', 'ig.deneme': { $lt: EN_FAZLA_DENEME } },
          { $set: { 'ig.durum': 'gonderiliyor', 'ig.guncelleme': new Date() } },
          { returnDocument: 'after' },
        );
        if (!is) break;
        // ilk iki denemede kendi kapağımızı ver; son denemede kapaksız (video karesi) dene
        const kapakUrl = is.ig.kapak_anahtar && is.ig.deneme < EN_FAZLA_DENEME - 1 ? `${SITE}/api/paylasim/kapak/${is.ig.kapak_anahtar}` : undefined;
        try {
          hedefDogrula(hesap, is.hedef, ayar.user_id);
          const { mediaId, permalink } = await igPaylas(is, ayar, await dosyaOku(is.ig.video_id), kapakUrl);
          await isler.updateOne({ _id: is._id }, { $set: { 'ig.durum': 'tamam', 'ig.media_id': mediaId, 'ig.permalink': permalink, 'ig.guncelleme': new Date() }, $unset: { 'ig.hata': '' } });
        } catch (e) {
          const deneme = is.ig.deneme + 1;
          await isler.updateOne(
            { _id: is._id },
            { $set: { 'ig.durum': deneme >= EN_FAZLA_DENEME ? 'hata' : 'bekliyor', 'ig.deneme': deneme, 'ig.hata': String(e instanceof Error ? e.message : e).slice(0, 1500), 'ig.guncelleme': new Date() }, $push: { 'ig.gecmis': { zaman: new Date(), kapakli: Boolean(kapakUrl), hata: String(e instanceof Error ? e.message : e).slice(0, 1500) } } } as never,
          );
          console.error('Instagram paylaşımı başarısız', hesap, is.ad, e);
        }
      }
    }

    // paylaşılmış işlerin büyük dosyalarını 3 gün sonra sil
    const eski = await isler.find({ 'ig.durum': 'tamam', 'ig.guncelleme': { $lt: new Date(simdi.getTime() - SAKLAMA_MS) }, 'ig.video_id': { $exists: true } }).toArray();
    if (eski.length) {
      const k = await kova();
      for (const is of eski) {
        for (const id of [is.ig.video_id, is.ig.kapak_id]) if (id) await k.delete(id).catch(() => undefined);
        await isler.updateOne({ _id: is._id }, { $unset: { 'ig.video_id': '', 'ig.kapak_id': '', 'ig.kapak_anahtar': '' } });
      }
    }
  } catch (e) {
    console.error('Paylaşım zamanlayıcısı hatası', e);
  } finally {
    kuresel.__paylasimCalisiyor = false;
  }
}

export function paylasimZamanlayiciBaslat() {
  if (kuresel.__paylasimZamanlayici || !process.env.MONGODB_URI || process.env.PAYLASIM_KAPALI === '1') return;
  kuresel.__paylasimZamanlayici = setInterval(() => void paylasimTur(), ARALIK_MS);
  kuresel.__paylasimZamanlayici.unref?.();
  setTimeout(() => void paylasimTur(), 30 * 1000).unref?.();
}
