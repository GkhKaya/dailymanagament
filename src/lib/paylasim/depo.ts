import mongoose from 'mongoose';
import { connectDB } from '@/lib/db';

// Instagram paylaşım kuyruğu (Veri Finansta ve Devosuit). Kayıtları Mac'teki yükleme araçları yazar.
export const ISLER = 'paylasim_isler';
export const AYAR = 'paylasim_ayar';
export const KOVA = 'paylasim_dosyalar';

export type IgDurum = 'bekliyor' | 'gonderiliyor' | 'tamam' | 'hata';

export interface PaylasimIsi {
  _id: mongoose.Types.ObjectId;
  ad: string;
  hesap?: string | null; // yoksa verifinansta
  hedef?: string; // paylaşılacak Instagram hesabının user_id'si; uyuşmazsa paylaşılmaz
  tarih: string; // YYYY-MM-DD, Türkiye saatine göre
  saat: number; // bu saatten (TR) sonra paylaşılır
  ig: {
    durum: IgDurum;
    deneme: number;
    metin: string;
    video_id: mongoose.Types.ObjectId;
    kapak_id?: mongoose.Types.ObjectId;
    kapak_anahtar?: string;
    kapak_ms?: number;
    media_id?: string;
    permalink?: string;
    hata?: string;
    guncelleme: Date;
  };
}

export interface IgAyar {
  _id: string; // 'instagram' (verifinansta) ya da 'instagram:<hesap>'
  token: string;
  user_id: string;
  api: string;
}

export async function veritabani(): Promise<mongoose.mongo.Db> {
  const baglanti = (await connectDB()) as typeof mongoose;
  const db = baglanti.connection.db as mongoose.mongo.Db | undefined;
  if (!db) throw new Error('MongoDB bağlantısı hazır değil');
  return db;
}

export async function kova() {
  return new mongoose.mongo.GridFSBucket(await veritabani(), { bucketName: KOVA });
}

export async function dosyaOku(id: mongoose.Types.ObjectId): Promise<Buffer> {
  const k = await kova();
  const parcalar: Buffer[] = [];
  for await (const p of k.openDownloadStream(id)) parcalar.push(p as Buffer);
  return Buffer.concat(parcalar);
}
