// Basılı menüden aktarılan başlangıç verisi. price: TL, tam sayı; null = fiyat girilmemiş.
/* eslint-disable */
export const menu: any[] = [
  {
    slug: 'cevirme',
    name: 'Meşe Kömüründe Tavuk Çevirme',
    note: 'Gaga imza',
    tab: 'Tavuk Çevirme',
    signature: true,
    items: [
      {
        name: 'Gaga Sini Jumbo',
        desc: 'Kızarmış tavuk (tam), bulgur pilavı, mevsim yeşillikleri, köz biber, köz soğan, 1 porsiyon köfte, 1 porsiyon tavuk şiş, 4 adet kızarmış çevirme incikli kanat ve ikramlık meze.',
        price: 1100,
      },
      {
        name: 'Gaga Sini Large',
        desc: 'Kızarmış tavuk (tam), bulgur pilavı, mevsim yeşillikleri, köz biber, köz soğan, 4 adet kızarmış çevirme incikli kanat ve ikramlık meze.',
        price: 600,
      },
      {
        name: 'Gaga Sini Small',
        desc: 'Kızarmış tavuk (yarım), bulgur pilavı, mevsim yeşillikleri, köz biber, köz soğan ve ikramlık meze.',
        price: 300,
      },
    ],
  },
  {
    slug: 'corbalar',
    name: 'Çorbalar',
    note: 'Sıcak başlangıçlar',
    items: [
      { name: 'Tavuk Suyu Çorbası', price: 100 },
      { name: 'Mercimek Çorbası', price: 100 },
      { name: 'Ezogelin Çorbası', price: 100 },
    ],
  },
  {
    slug: 'izgara-tavuk',
    name: 'Izgara Tavuk',
    items: [
      { name: 'Tavuk Kanat', portion: '1 porsiyon', detail: '8 adet · 200 gr', kcal: 300, price: 300 },
      { name: 'Tavuk Kanat', portion: '1,5 porsiyon', detail: '12 adet · 300 gr', kcal: 400, price: 450 },
      { name: 'Tavuk Pirzola', portion: '1 porsiyon', detail: '200 gr', kcal: 340, price: 300 },
      { name: 'Tavuk Pirzola', portion: '1,5 porsiyon', detail: '300 gr', kcal: 500, price: 450 },
      { name: 'Tavuk Şiş', portion: '1 porsiyon', detail: '200 gr', kcal: 340, price: 300 },
      { name: 'Tavuk Şiş', portion: '1,5 porsiyon', detail: '300 gr', kcal: 510, price: 450 },
    ],
  },
  {
    slug: 'izgara-kofte',
    name: 'Izgara Köfte',
    items: [
      { name: 'Izgara Köfte', portion: '1 porsiyon', detail: '10 adet · 150 gr', kcal: 300, price: 300 },
      { name: 'Izgara Köfte', portion: '1,5 porsiyon', detail: '15 adet · 225 gr', kcal: 450, price: 450 },
    ],
  },
  {
    slug: 'wrap',
    name: 'Tavuk Wrap',
    note: 'Her biri ort. 400 kcal',
    items: [
      { name: 'Barbekü Soslu Çıtır Tavuk Wrap', desc: '120 gr çıtır tavuk, soğan, kapya biber, çarliston biber, mantar, barbekü sos ve patates kızartması.', price: 300 },
      { name: 'Acı Soslu Çıtır Tavuk Wrap', desc: '120 gr çıtır tavuk, soğan, kapya biber, çarliston biber, mantar, marul, acı sos ve patates kızartması.', price: 300 },
      { name: 'Cheddar Soslu Çıtır Tavuk Wrap', desc: '120 gr çıtır tavuk, soğan, kapya biber, çarliston biber, mantar, marul, cheddar sos ve patates kızartması.', price: 300 },
      { name: 'Kremalı Mantarlı Tava Tavuk Wrap', desc: '120 gr sotelenmiş tavuk, soğan, kapya biber, çarliston biber, mantar, marul, krema, kaşar ve patates kızartması.', price: 300 },
      { name: 'Çıtır Tavuk Tabağı', desc: '200 gr çıtır tavuk, patates kızartması ve soslar eşliğinde.', price: 350 },
    ],
  },
  {
    slug: 'ekstralar',
    name: 'Ekstralar',
    note: 'Sofraya eşlik eder',
    items: [
      { name: 'Közlenmiş Patlıcan Salatası', desc: 'Közlenmiş patlıcan, közlenmiş kapya biber, taze soğan, sarımsak ve zeytinyağı.', kcal: 180, price: 150 },
    ],
  },
  {
    slug: 'tatlilar',
    name: 'Tatlılar',
    items: [
      { name: 'Kabak Tatlısı', price: 100 },
      { name: 'İlave Kaymak', price: 30 },
    ],
  },
  {
    slug: 'icecekler',
    name: 'İçecekler',
    items: [
      { group: 'Ayran & Su', name: 'El Yapımı Ayran', detail: 'Açık, günlük', price: 40 },
      { group: 'Ayran & Su', name: 'Kutu Ayran', price: 30 },
      { group: 'Ayran & Su', name: 'Küçük Su', price: null },
      { group: 'Sıcak', name: 'Çay', price: 20 },
      { group: 'Sıcak', name: 'Türk Kahvesi', price: 80 },
      { group: 'Soğuk', name: 'Şalgam Suyu', detail: 'Acılı · Acısız', price: 50 },
      { group: 'Soğuk', name: 'Ice Tea', detail: 'Limon · Şeftali · Mango', price: 80 },
      { group: 'Gazlı', name: 'Kutu Pepsi', price: 80 },
      { group: 'Gazlı', name: 'Şişe Pepsi', price: 80 },
      { group: 'Gazlı', name: 'Yedigün Kutu', price: 80 },
      { group: 'Gazlı', name: 'Yedigün Şişe', price: 80 },
      { group: 'Gazlı', name: 'Kutu Seven Up', price: 80 },
      { group: 'Gazlı', name: 'Şişe Seven Up', price: 80 },
    ],
  },
];
