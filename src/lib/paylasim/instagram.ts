import type { IgAyar, PaylasimIsi } from './depo';

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function graph(url: string, init?: RequestInit) {
  const y = await fetch(url, { ...init, signal: AbortSignal.timeout(10 * 60 * 1000) });
  const metin = await y.text();
  if (!y.ok) throw new Error(`HTTP ${y.status} ${url.split('?')[0]}: ${metin.slice(0, 800)}`);
  return metin ? JSON.parse(metin) : {};
}

function form(alan: Record<string, string>) {
  return { method: 'POST', body: new URLSearchParams(alan) } satisfies RequestInit;
}

/** Reels'i yükler ve yayınlar. kapakUrl verilirse Instagram kapağı oradan çeker. */
export async function igPaylas(is: Pick<PaylasimIsi, 'ig'>, ayar: IgAyar, video: Buffer, kapakUrl?: string, yayinla = true) {
  const alan: Record<string, string> = {
    media_type: 'REELS',
    upload_type: 'resumable',
    caption: is.ig.metin.slice(0, 2200),
    share_to_feed: 'true',
    access_token: ayar.token,
  };
  if (kapakUrl) alan.cover_url = kapakUrl;
  else if (is.ig.kapak_ms != null) alan.thumb_offset = String(Math.round(is.ig.kapak_ms));

  const kap: string = (await graph(`${ayar.api}/${ayar.user_id}/media`, form(alan))).id;
  // rupload bazen "ProcessingFailedError" ile düşüyor: aynı kaba birkaç kez dene
  for (let deneme = 1; ; deneme++) {
    await bekle(deneme === 1 ? 3000 : 15000);
    try {
      await graph(`https://rupload.facebook.com/ig-api-upload/v22.0/${kap}`, {
        method: 'POST',
        headers: { Authorization: `OAuth ${ayar.token}`, offset: '0', file_size: String(video.length), 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(video),
      });
      break;
    } catch (e) {
      if (deneme >= 4) throw e;
    }
  }

  for (let i = 0; ; i++) {
    const q = new URLSearchParams({ fields: 'status_code,status', access_token: ayar.token });
    const s = await graph(`${ayar.api}/${kap}?${q}`);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram videoyu işleyemedi: ${JSON.stringify(s)}`);
    if (i >= 120) throw new Error('Instagram işleme zaman aşımı (10 dk)');
    await bekle(5000);
  }

  if (!yayinla) return { mediaId: '', permalink: '', kap };
  const mediaId: string = (await graph(`${ayar.api}/${ayar.user_id}/media_publish`, form({ creation_id: kap, access_token: ayar.token }))).id;
  let permalink = '';
  try {
    const q = new URLSearchParams({ fields: 'permalink', access_token: ayar.token });
    permalink = (await graph(`${ayar.api}/${mediaId}?${q}`)).permalink ?? '';
  } catch {
    // bağlantı alınamazsa paylaşım yine de yapılmıştır
  }
  return { mediaId, permalink, kap };
}
