import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { DashboardView } from "@/components/dashboard/DashboardView";
import { buildAlternateLanguages } from "@/lib/seo-helpers";

export const metadata: Metadata = {
  title: "Gösterge Paneli",
  description: "DailyM panelinde günlük kalorini, beslenmeni, harcamalarını ve alışkanlıklarını takip et.",
  alternates: buildAlternateLanguages('/dashboard'),
  robots: {
    index: true,
    follow: true,
  },
};

export default async function Dashboard() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || !session.user) {
    redirect('/');
  }

  return <DashboardView />;
}

