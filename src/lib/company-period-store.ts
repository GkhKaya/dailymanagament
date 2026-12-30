import type mongoose from 'mongoose';
import { CompanyPeriod } from '@/models/CompanyPeriod';
import { Company } from '@/models/Company';

/*
 * Server-only: the company's current page. Kept out of "use server" files; callers check membership first.
 * Company transactions are stored at noon UTC of their day, so a day bound is `${day}T00:00:00Z`.
 */
export type CurrentCompanyPage = { id: string | null; name: string | null; startDay: string | null; openingByAccount: Map<string, number> };

export async function getCurrentCompanyPage(companyId: mongoose.Types.ObjectId): Promise<CurrentCompanyPage> {
  const latest = await CompanyPeriod.findOne({ company_id: companyId }, { end_day: 1, next_name: 1, opening_balances: 1 }).sort({ end_day: -1 })
    .lean<{ _id: unknown; end_day: string; next_name?: string | null; opening_balances?: { account_id: string; balance: number }[] } | null>();
  if (!latest) {
    const company = await Company.findById(companyId, { current_page_name: 1 }).lean<{ current_page_name?: string | null } | null>();
    return { id: null, name: company?.current_page_name || null, startDay: null, openingByAccount: new Map() };
  }
  return {
    id: String(latest._id),
    name: latest.next_name || null,
    startDay: latest.end_day,
    openingByAccount: new Map((latest.opening_balances || []).map((o) => [o.account_id, o.balance])),
  };
}

export const companyDayStart = (day: string) => new Date(`${day}T00:00:00.000Z`);
