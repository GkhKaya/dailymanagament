import type { Locale } from './i18n';
import tr from '../locales/tr.json' with { type: 'json' };
import en from '../locales/en.json' with { type: 'json' };

export function getBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://dailym.devosuit.com';
  return url.replace(/\/$/, '');
}

export function getSeoDictionary(locale: Locale) {
  return locale === 'en' ? en.seo : tr.seo;
}

export function buildAlternateLanguages(path: string) {
  const baseUrl = getBaseUrl();
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const prefix = cleanPath === '/' ? '/' : cleanPath;

  return {
    canonical: `${baseUrl}${prefix}`,
    languages: {
      'tr-TR': `${baseUrl}${prefix}${prefix.includes('?') ? '&' : '?'}lang=tr`,
      'en-US': `${baseUrl}${prefix}${prefix.includes('?') ? '&' : '?'}lang=en`,
      'x-default': `${baseUrl}${prefix}`,
    },
  };
}

export interface FaqItem {
  question: string;
  answer: string;
}

export function getFaqItems(locale: Locale): FaqItem[] {
  if (locale === 'en') {
    return [
      {
        question: "What is DailyM and how does it work?",
        answer: "DailyM is a personal tracker that puts calories and macros, income and expenses, sleep, habits and prayer times in one app, with voice logging for meals and spending."
      },
      {
        question: "How do I log meals and expenses with the AI Voice Assistant?",
        answer: "Simply tap the microphone floating button and speak naturally: e.g., 'I ate 200g grilled chicken and 1 cup of rice' or 'Spent $45 on groceries'. DailyM generates an interactive preview with exact portions and nutritional macros for one-click confirmation."
      },
      {
        question: "Can I start a new year with a clean slate?",
        answer: "Yes. Open a new page for your wallet and health: past records move to an archive you can open any time, and you choose which balances, subscriptions and goals carry over."
      },
      {
        question: "Can I install DailyM on my iPhone or Android device?",
        answer: "Yes! DailyM is a Progressive Web App (PWA). On iOS Safari, tap Share > 'Add to Home Screen'. On Android Chrome, tap 'Install App' for a fast, full-screen native app experience."
      },
      {
        question: "Is DailyM free to use?",
        answer: "Yes. Calorie tracking, the budget, habits and voice logging are free to use."
      }
    ];
  }

  return [
    {
      question: "DailyM nedir ve ne işe yarar?",
      answer: "DailyM; kalori ve makro takibini, gelir-gideri, uykuyu, alışkanlıkları ve namaz vakitlerini tek uygulamada toplayan kişisel takip uygulamasıdır. Yemek ve harcamaları sesle de kaydedebilirsin."
    },
    {
      question: "Sesli asistan ile besin ve harcama nasıl kaydedilir?",
      answer: "Mikrofon butonuna tıklayarak 'Öğle yemeğinde 200 gram tavuk göğsü ve 1 kase pirinç pilavı yedim' veya 'Markete 350 TL harcadım' demeniz yeterlidir. DailyM anında porsiyon ve makroları hesaplayarak onayınıza sunar."
    },
    {
      question: "Yeni yıla temiz bir sayfayla başlayabilir miyim?",
      answer: "Evet. Cüzdan ve sağlık için yeni sayfa açtığında eski kayıtlar istediğin zaman açabileceğin bir arşive geçer; hangi bakiye, abonelik ve hedeflerin devam edeceğini sen seçersin."
    },
    {
      question: "DailyM telefona mobil uygulama olarak nasıl yüklenir?",
      answer: "DailyM modern bir PWA'dır (Progressive Web App). iPhone Safari'de Paylaş > 'Ana Ekrana Ekle' butonuna, Android Chrome'da ise 'Uygulamayı Yükle' uyarısına tıklayarak doğrudan telefonunuza tam ekran uygulama gibi yükleyebilirsiniz."
    },
    {
      question: "DailyM kullanımı ücretsiz midir?",
      answer: "Evet. Kalori takibi, bütçe, alışkanlıklar ve sesli kayıt ücretsizdir."
    }
  ];
}

export function getWebsiteAndSoftwareJsonLd(locale: Locale) {
  const baseUrl = getBaseUrl();
  const faqItems = getFaqItems(locale);

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "DailyM",
    alternateName: ["Daily Management", "DailyM Assistant"],
    url: baseUrl,
    inLanguage: ["tr-TR", "en-US"],
    description: locale === 'en'
      ? "Calorie, budget and daily routine tracker"
      : "Kalori, bütçe ve günlük düzen takibi",
    potentialAction: {
      "@type": "RegisterAction",
      target: `${baseUrl}/register`,
      name: locale === 'en' ? "Create Free Account" : "Ücretsiz Hesap Oluştur"
    }
  };

  const softwareSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "DailyM",
    applicationCategory: "HealthApplication, FinanceApplication",
    operatingSystem: "Web, iOS, Android (Progressive Web App)",
    url: baseUrl,
    image: `${baseUrl}/assets/logo.png`,
    description: locale === 'en'
      ? "Personal tracker for calorie tracking, income and expenses, sleep, habits and prayer times, with voice logging."
      : "Kalori takibi, gelir-gider, uyku, alışkanlıklar ve namaz vakitlerini sesli kayıtla birlikte sunan kişisel takip uygulaması.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock"
    },
    featureList: [
      "AI Voice Logging for Meals & Expenses",
      "Yearly Pages with Archive for Wallet and Health",
      "Calorie, Macro & Nutrient Tracking",
      "Income, Expense & Subscription Manager",
      "PWA Offline & Mobile Home Screen Installation"
    ]
  };

  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "DailyM",
    url: baseUrl,
    logo: `${baseUrl}/assets/logo.png`,
    sameAs: []
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return [websiteSchema, softwareSchema, organizationSchema, faqSchema];
}

export function getBreadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  const baseUrl = getBaseUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${baseUrl}${item.url.startsWith('/') ? item.url : `/${item.url}`}`,
    })),
  };
}
