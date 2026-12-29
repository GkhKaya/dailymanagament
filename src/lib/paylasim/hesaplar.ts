// Paylaşım kuyruğunu birden çok Instagram hesabı kullanır. "hesap" alanı olmayan eski işler Veri Finansta'nındır.
export const VARSAYILAN_HESAP = 'verifinansta';
// Mac'teki yükleme aracı, sunucunun hesap ayrımını bildiğini bu sürümden anlar (kalp.surum).
export const PAYLASIM_SURUM = 2;

const ON_EK = 'instagram:';

/** paylasim_ayar _id'sinden hesap adı: "instagram" → verifinansta, "instagram:devosuit" → devosuit, diğerleri → null. */
export function ayarHesabi(ayarId: string): string | null {
  if (ayarId === 'instagram') return VARSAYILAN_HESAP;
  const hesap = ayarId.startsWith(ON_EK) ? ayarId.slice(ON_EK.length) : '';
  return hesap && hesap !== VARSAYILAN_HESAP ? hesap : null;
}

/** İşleri tek bir hesaba indirger. null, alanı hiç olmayan kayıtlarla da eşleşir. */
export function hesapSuzgeci(hesap: string): { hesap: string | { $in: (string | null)[] } } {
  return { hesap: hesap === VARSAYILAN_HESAP ? { $in: [VARSAYILAN_HESAP, null] } : hesap };
}
