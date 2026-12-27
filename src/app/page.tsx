import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LoginView } from "@/components/auth/LoginView";
import { buildAlternateLanguages, getBaseUrl, getWebsiteAndSoftwareJsonLd } from "@/lib/seo-helpers";
import type { Locale } from "@/lib/i18n";

interface PageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function resolveLocale(searchParamsPromise?: Promise<{ [key: string]: string | string[] | undefined }>): Promise<Locale> {
  const searchParams = searchParamsPromise ? await searchParamsPromise : {};
  const langParam = typeof searchParams.lang === 'string' ? searchParams.lang : undefined;
  if (langParam === 'en' || langParam === 'tr') return langParam;

  try {
    const cookieStore = await cookies();
    const cookieLocale = cookieStore.get('NEXT_LOCALE')?.value;
    if (cookieLocale === 'en' || cookieLocale === 'tr') return cookieLocale;
  } catch {}

  return 'tr';
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(props.searchParams);
  const baseUrl = getBaseUrl();
  const alternates = buildAlternateLanguages('/');

  if (locale === 'en') {
    return {
      title: {
        absolute: "DailyM | Calories, Budget & Daily Routine",
      },
      description: "Track meals, spending, sleep and habits in one app: calorie goals, income and expenses, subscriptions, prayer times and voice logging.",
      alternates,
      openGraph: {
        title: "DailyM | Calories, Budget & Daily Routine",
        description: "Track meals, spending, sleep and habits in one app: calorie goals, income and expenses, subscriptions, prayer times and voice logging.",
        url: baseUrl,
        locale: "en_US",
        alternateLocale: ["tr_TR"],
      },
    };
  }

  return {
    title: {
      absolute: "DailyM | Kalori, Bütçe ve Günlük Düzen",
    },
    description: "Yediklerini, harcamalarını, uykunu ve alışkanlıklarını tek uygulamada takip et: kalori hedefi, gelir-gider, abonelikler, namaz vakitleri ve sesli kayıt.",
    alternates,
    openGraph: {
      title: "DailyM | Kalori, Bütçe ve Günlük Düzen",
      description: "Yediklerini, harcamalarını, uykunu ve alışkanlıklarını tek uygulamada takip et: kalori hedefi, gelir-gider, abonelikler, namaz vakitleri ve sesli kayıt.",
      url: baseUrl,
      locale: "tr_TR",
      alternateLocale: ["en_US"],
    },
  };
}

export default async function Home(props: PageProps) {
  const locale = await resolveLocale(props.searchParams);
  const jsonLd = getWebsiteAndSoftwareJsonLd(locale);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <LoginView />
    </>
  );
}
