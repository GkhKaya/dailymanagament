export type ProductTourMode = "overview" | "health" | "finance" | "stocks" | "stocks-analysis";

export type ProductTourStep = {
  title: string;
  titleEn?: string;
  text: string;
  textEn?: string;
  target: string;
  mode: ProductTourMode;
};

export const productTourSteps: ProductTourStep[] = [
  // ── 1. ANA SAYFA / GENEL BAKIŞ ──
  {
    title: "Genel Bakış Ekranı",
    titleEn: "Overview Dashboard",
    text: "Günün sağlık, beslenme, kalori ve cüzdan özetini bu ana panelde tek bakışta görürsün. Üst menüden dilediğin zaman sekmeler arasında geçiş yapabilirsin.",
    textEn: "See your daily health, nutrition, calorie, and financial summary at a glance. Easily switch between sections using the top navigation bar.",
    target: "nav-overview",
    mode: "overview"
  },
  {
    title: "Manuel Besin Ekleme",
    titleEn: "Manual Food Logging",
    text: "Yediklerini kaydetmek için buradaki + butonuna bas. Binlerce gıdadan ara, gramaj veya porsiyonunu gir; kalori ve makroların (protein, karb, yağ) anında hesaplansın. Paketli ürünlerde besin etiketinin fotoğrafını çekip değerleri otomatik okutabilirsin.",
    textEn: "Click + to log what you ate. Search through thousands of foods, enter grams or portions, and calories and macros (protein, carbs, fat) will be calculated instantly. For packaged food, snap the nutrition label to read its values automatically.",
    target: "health-add-meal",
    mode: "overview"
  },
  {
    title: "Fotoğrafla AI Besin Analizi",
    titleEn: "AI Photo Food Analysis",
    text: "Tabağındaki yemeğin fotoğrafını kameranla çek ya da galeriden seç. Yapay zeka yiyecekleri ayırıp gramajları tahmin eder ve öğününü otomatik doldurur.",
    textEn: "Take a photo of your plate or pick one from your gallery. AI separates the foods, estimates portions and fills in your meal automatically.",
    target: "health-ai-meal",
    mode: "overview"
  },
  {
    title: "Gelir & Gider Kaydı",
    titleEn: "Income & Expense Logging",
    text: "Cüzdanına harcama veya gelir eklemek için bu butonu kullan. Tutar, kategori ve ilgili hesabını seçerek nakit akışını ve anlık net bakiyeni daima güncel tut.",
    textEn: "Record expenses or income with this button. Select amount, category, and account to keep your cash flow and net balance up to date.",
    target: "finance-add-transaction",
    mode: "overview"
  },
  {
    title: "Hızlı Ekle Menüsü (+)",
    titleEn: "Quick Add Menu (+)",
    text: "Ekranın sağ altındaki bu + butonundan, sayfadan ayrılmadan öğün, fotoğrafla öğün, egzersiz, gelir/gider, para transferi ve taksitli alışveriş ekleyebilirsin.",
    textEn: "From this + button at the bottom right, add meals, photo meals, workouts, income/expenses, transfers and installment purchases without leaving the page.",
    target: "quick-add",
    mode: "overview"
  },
  {
    title: "Yapay Zeka Sesli Asistan",
    titleEn: "AI Voice Assistant",
    text: "Ekranın sol altındaki bu mikrofona dokunarak konuşabilirsin! 'Kahvaltıda 2 yumurta ve 1 dilim ekmek yedim' veya 'Cüzdandan 150 TL market harcaması yaptım' dediğinde yapay zeka komutunu saniyeler içinde anlayıp otomatik kaydeder.",
    textEn: "Tap this microphone at the bottom left to speak! Say 'I had 2 eggs and 1 toast for breakfast' or 'Spent $50 on groceries from wallet', and AI instantly interprets and logs your entries.",
    target: "voice-assistant",
    mode: "overview"
  },
  {
    title: "Günlük Rutinler",
    titleEn: "Daily Routines",
    text: "Her gün yapmak istediğin alışkanlıkları (vitamin, 2.5L su, kitap okuma...) buraya ekle ve gün içinde tik at. Rutinlerin her gün sıfırlanır, kaç tanesini tamamladığını buradan takip edersin.",
    textEn: "Add habits you want to do every day (vitamins, 2.5L water, reading...) and tick them off. They reset daily, so you always see how many you completed today.",
    target: "habits-tracker",
    mode: "overview"
  },
  {
    title: "Ruh Hali Günlüğü",
    titleEn: "Mood Journal",
    text: "Her gün tek dokunuşla nasıl geçtiğini işaretle. Birkaç hafta sonra uyku, spor, harcama ve rutinlerinin ruh halini nasıl etkilediğini kendi verinden gösterir.",
    textEn: "Mark how your day went with one tap. After a few weeks it shows, from your own records, how sleep, exercise, spending and routines affect your mood.",
    target: "mood-journal",
    mode: "overview"
  },

  // ── 2. BESLENME & SAĞLIK SAYFASI ──
  {
    title: "Beslenme & Sağlık Takibi",
    titleEn: "Nutrition & Health Tracking",
    text: "Sağlık bölümünde günlük kalori bütçeni, bazal metabolizmanı (BMR), öğünlerini ve geçmiş günlerin beslenme kayıtlarını yönetebilirsin. Üstteki oklarla günler arasında gezinebilirsin.",
    textEn: "Manage your daily calorie budget, basal metabolic rate (BMR), meals and past days' logs in the Health section. Use the arrows at the top to move between days.",
    target: "nav-health",
    mode: "health"
  },
  {
    title: "Beslenme & Hikaye Raporu İndir",
    titleEn: "Download Nutrition & Story Report",
    text: "Günlük veya tarih aralıklı beslenme karneni resmi PDF raporu olarak indirebilir; yanındaki butonla Instagram hikaye formatında estetik bir özet görseli alabilirsin.",
    textEn: "Download comprehensive PDF nutrition reports or export an aesthetic summary image ready for Instagram stories.",
    target: "health-pdf-btn",
    mode: "health"
  },
  {
    title: "Uyku, Kilo & Egzersiz",
    titleEn: "Sleep, Weight & Exercise",
    text: "Uyku süreni ve güncel kilonu bu kartlardan gir; kilo geçmişin grafikte birikir. Egzersiz bölümünden yaptığın sporları ekleyince yakılan kalori günlük bütçene yansır.",
    textEn: "Log your sleep and current weight from these cards; your weight history builds up on a chart. Add workouts in the exercise section and burned calories flow into your daily budget.",
    target: "health-sleep-weight",
    mode: "health"
  },
  {
    title: "Detaylı Sağlık Analizi",
    titleEn: "Detailed Health Analysis",
    text: "Haftalık ve aylık kalori eğilimlerini, makro dengeni (protein/karb/yağ) ve uyku verilerini derinlemesine grafiklerle incelemek için Detaylı Analiz ikonuna tıkla.",
    textEn: "Click Detailed Analysis to explore weekly/monthly calorie trends, macro balances, and sleep metrics with rich interactive charts.",
    target: "health-analysis-btn",
    mode: "health"
  },

  // ── 3. CÜZDAN & FİNANS SAYFASI ──
  {
    title: "Cüzdan & Bütçe Yönetimi",
    titleEn: "Wallet & Budget Management",
    text: "Banka hesaplarını, nakit cüzdanlarını, kredi kartlarını, kategorilerini, borç/alacaklarını ve yinelenen aboneliklerini buradan yönet.",
    textEn: "Manage your bank accounts, cash wallets, credit cards, categories, debts, and recurring subscriptions from here.",
    target: "nav-finance",
    mode: "finance"
  },
  {
    title: "Hesaplar, Transfer & Kart Borcu",
    titleEn: "Accounts, Transfers & Card Debt",
    text: "Hesaplar'dan banka, nakit ve kredi kartlarını ekle. Bir hesabın bakiyesini veya kart borcunu güncellediğinde, aradaki farkı tek tıkla gider ya da gelir olarak kaydedebilirsin; tek tek harcama girmene gerek kalmaz. Para Transferi ile hesaplar arası aktarım yapar, kart ekranından borcunu bir hesaptan ödersin. Abonelikler ise çekim gününde otomatik düşülür.",
    textEn: "Add bank, cash and credit card accounts under Accounts. When you update a balance or card debt, record the difference as an expense or income in one tap instead of entering each purchase. Move money between accounts with Transfer, and pay card debt from an account on the card screen. Subscriptions are charged automatically on their billing day.",
    target: "finance-manage",
    mode: "finance"
  },
  {
    title: "Taksitli Alışveriş",
    titleEn: "Installment Purchases",
    text: "Taksitli bir alışveriş yaptığında toplam tutarı, taksit sayısını ve kartı gir. Örneğin 1.200 TL / 4 taksit dersen her ay çekim gününde karttan 300 TL otomatik düşülür; kaç taksit kaldığını buradan görürsün.",
    textEn: "When you buy in installments, enter the total, the number of installments and the card. For example 1,200 in 4 installments charges 300 to the card automatically each month; see how many are left here.",
    target: "finance-installments",
    mode: "finance"
  },
  {
    title: "Sayfalar & Arşiv",
    titleEn: "Pages & Archive",
    text: "Yeni yıl gibi temiz bir başlangıç istediğinde 'Yeni sayfa aç' de. O ana kadarki gelir-giderlerin silinmeden arşive geçer. Bakiyelerin devam etmesini, her şeyi baştan kurmayı ya da hangi hesap, abonelik ve taksitin kalacağını tek tek seçebilirsin. Hangi sayfada olduğun başlığın altında yazar; eski sayfaları buradan açıp arayabilirsin.",
    textEn: "When you want a fresh start, like a new year, choose 'Open a new page'. Everything so far moves to the archive without being deleted. Keep balances, start from scratch, or pick which accounts, subscriptions and installments carry over. The current page shows under the title; open and search old pages here.",
    target: "finance-pages",
    mode: "finance"
  },
  {
    title: "Önümüzdeki 60 Gün",
    titleEn: "Next 60 Days",
    text: "Abonelikler, taksitler, kart son ödeme günleri, borç vadeleri ve her ay tekrar eden gelir-giderlerinden önümüzdeki 60 günü hesaplar. Bir ödemede paran yetmeyecekse önceden uyarır ve günde ne kadar harcayabileceğini söyler.",
    textEn: "Projects the next 60 days from subscriptions, installments, card due dates, debts and monthly income and expenses. Warns before a payment you cannot cover and shows how much you can spend per day.",
    target: "finance-forecast",
    mode: "finance"
  },
  {
    title: "Borç & Alacak Takibi",
    titleEn: "Debts & Receivables",
    text: "Birine borç verdiğinde veya aldığında kaydet ve paranın hangi hesaptan çıktığını ya da hangi hesaba geldiğini seç; bakiye otomatik güncellenir. Arkadaşın parça parça ödedikçe 'Ödeme al' ile ödemeyi ve geldiği hesabı gir, kalan borç düşer.",
    textEn: "Record money you lend or borrow and pick the account it left or arrived in; the balance updates automatically. When a friend pays back in parts, use 'Record a repayment' with the receiving account and the remaining amount goes down.",
    target: "finance-debts",
    mode: "finance"
  },
  {
    title: "Finans Raporunu PDF Olarak İndir",
    titleEn: "Download Financial PDF Report",
    text: "Tüm finansal hareketlerini, gelir-gider dökümünü ve hesap bakiyelerini tarih bazlı profesyonel bir PDF raporu olarak dışa aktar.",
    textEn: "Export your transaction history, income vs expense breakdowns, and balances as a professional PDF report.",
    target: "finance-pdf-btn",
    mode: "finance"
  },
  {
    title: "Detaylı Finans Analizi",
    titleEn: "Detailed Financial Analysis",
    text: "Kategori bazlı harcama dağılımı (pasta grafiği), aylık gelir/gider dengesi ve nakit akışı eğilimlerini görmek için Detaylı Finans Analizi'ne tıkla.",
    textEn: "Click Detailed Financial Analysis to view category breakdown pie charts, monthly cash flow balances, and spending trends.",
    target: "finance-analysis-btn",
    mode: "finance"
  },

  // ── 4. BORSA & YATIRIM PORTFÖYÜ ──
  {
    title: "Borsa & Yatırım Portföyü",
    titleEn: "Stocks & Investment Portfolio",
    text: "Yatırımlarını profesyonelce takip et! Toplam portföy değerin, yatırdığın anapara, potansiyel kâr/zararın ve tamamlanan satışlardan elde edilen gerçekleşen kârın tek ekranda hesaplanır.",
    textEn: "Track your investments professionally! Total portfolio value, invested capital, unrealized P&L, and realized gains from sales are calculated in real time.",
    target: "stocks-summary",
    mode: "stocks"
  },
  {
    title: "Hisse & Fon Alış Emri Gir",
    titleEn: "Add Buy Order (Stock/Fund)",
    text: "Yeni bir hisse veya yatırım fonu aldığında Alış Emri Gir'e dokun. Kodunu, lot miktarını ve alış fiyatını yaz. Kademeli alışlarında ortalama maliyet sistem tarafından otomatik hesaplanır.",
    textEn: "Click Add Buy Order when purchasing a stock or fund. Enter symbol, lot amount, and price. Average cost basis is automatically calculated.",
    target: "stocks-buy",
    mode: "stocks"
  },
  {
    title: "Satış Emri Gir & Kâr/Zarar Hesapla",
    titleEn: "Sell Order & Realized P&L",
    text: "Portföyündeki bir varlığı sattığında Satış Yap butonunu kullan. Sattığın lot ve fiyatı girdiğinde, alış maliyetine göre net gerçekleşen kâr/zarar anında hesaplanır ve kaydedilir.",
    textEn: "Use the Sell button when selling assets. When you enter lots and price, your net realized profit or loss is calculated automatically against cost basis.",
    target: "stocks-sell",
    mode: "stocks"
  },
  {
    title: "Hisse Düzenleme & Emir Geçmişi",
    titleEn: "Stock Editing & Order History",
    text: "Portföy sekmesinde her hissenin güncel fiyatını tek tıkla güncelleyebilir, geçmiş alış/satış emirlerini inceleyip düzenleyebilir ve gerçekleşen kâr/zarar geçmişini filtreleyebilirsin.",
    textEn: "Update stock prices with one click, inspect and edit order history, and filter your realized gain/loss ledger.",
    target: "stocks-tabs",
    mode: "stocks"
  },
  {
    title: "Borsa Portföy PDF Raporu",
    titleEn: "Portfolio PDF Report",
    text: "Açık pozisyonlarını, ağırlıklarını, maliyetlerini ve tamamlanmış al-sat işlemlerini tarih aralıklı kapsamlı bir PDF portföy raporu olarak indirebilirsin.",
    textEn: "Download a comprehensive portfolio PDF report containing your open positions, asset allocations, costs, and trades.",
    target: "stocks-pdf-btn",
    mode: "stocks"
  },
  {
    title: "Detaylı Borsa Analizine Giriş",
    titleEn: "Detailed Stocks Analysis",
    text: "Portföyünün derinlemesine analizi için bu butona tıkla! Varlık dağılımı pasta grafiği, hisse bazlı k/z performansı ve al-sat başarı oranı (Win Rate) analizine geç.",
    textEn: "Click to enter in-depth stock analytics! View asset allocation charts, symbol performance, and win-rate statistics.",
    target: "stocks-analysis-btn",
    mode: "stocks"
  },
  {
    title: "Detaylı Borsa Analiz Paneli",
    titleEn: "Stocks Analysis Dashboard",
    text: "Burada portföyündeki varlıkların yüzdelik ağırlıklarını, en çok kazandıran/kaybettiren hisseleri, al-sat kazanma oranını ve gerçekleşen k/z zaman çizelgesini görsel grafiklerle takip edebilirsin.",
    textEn: "Explore asset weighting percentages, top winning and losing stocks, win rates, and your realized P&L timeline.",
    target: "stocks-analysis-view",
    mode: "stocks-analysis"
  },

  // ── 5. ŞİRKET, PROFİL & AYARLAR ──
  {
    title: "Şirketlerim",
    titleEn: "My Companies",
    text: "Bu simgeden şirket çalışma alanına geçersin. Şirketini oluştur, şirket hesaplarını ve gelir-gider kayıtlarını kişisel cüzdanından ayrı tut; e-postayla yönetici davet edip finansı birlikte yönet.",
    textEn: "Open the company workspace from this icon. Create your company, keep its accounts and income/expense records separate from your personal wallet, and invite admins by email to manage finances together.",
    target: "company",
    mode: "overview"
  },
  {
    title: "Profil & Kişisel Ayarlar",
    titleEn: "Profile & Personal Settings",
    text: "Profilinden kalori hedeflerini, boy/kilo bilgilerini ve antrenman programını (egzersizlerin nasıl yapıldığını gösteren videolarıyla birlikte) yönetebilirsin.",
    textEn: "From your profile, configure calorie goals, body measurements, and customized workout plans with exercise demo videos.",
    target: "profile",
    mode: "overview"
  }
];
