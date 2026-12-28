import { ISLER, dosyaOku, veritabani, type PaylasimIsi } from '@/lib/paylasim/depo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Instagram'ın kapak görselini çekebilmesi için tek, tahmin edilemez bağlantı. Paylaşım bitince kapanır.
export async function GET(_request: Request, { params }: { params: Promise<{ anahtar: string }> }) {
  const { anahtar } = await params;
  if (!/^[a-f0-9]{64}$/.test(anahtar)) return new Response('Not found', { status: 404 });
  const db = await veritabani();
  const is = await db.collection<PaylasimIsi>(ISLER).findOne({ 'ig.kapak_anahtar': anahtar, 'ig.durum': { $in: ['bekliyor', 'gonderiliyor'] } });
  if (!is?.ig.kapak_id) return new Response('Not found', { status: 404 });
  const resim = await dosyaOku(is.ig.kapak_id);
  return new Response(new Uint8Array(resim), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}
