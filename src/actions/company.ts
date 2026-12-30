'use server';

import mongoose from 'mongoose';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { canDeleteCompany, canManageCompanyFinance, canManageCompanyMembers, type CompanyRole } from '@/lib/company-permissions';
import { Company } from '@/models/Company';
import { CompanyAccount } from '@/models/CompanyAccount';
import { CompanyCategory } from '@/models/CompanyCategory';
import { CompanyInvitation } from '@/models/CompanyInvitation';
import { CompanyMember } from '@/models/CompanyMember';
import { CompanyTransaction } from '@/models/CompanyTransaction';
import { User } from '@/models/User';
import { CompanyPeriod } from '@/models/CompanyPeriod';
import { companyDayStart, getCurrentCompanyPage } from '@/lib/company-period-store';
import { trDay } from '@/lib/weekly-summary';
import { closePage, nextOpenings } from '@/lib/company-page-rules';
import { openingsAfterPageDelete, parsePageDeleteMode, type PageDeleteMode } from '@/lib/page-delete-rules';

export type CompanyWorkspaceData = {
  companies: Array<{ id: string; name: string; currency: string; role: CompanyRole }>;
  activeCompany: null | { id: string; name: string; currency: string; taxNumber: string; description: string; role: CompanyRole };
  accounts: Array<{ id: string; name: string; type: 'cash' | 'bank' | 'other'; openingBalance: number; balance: number }>;
  categories: Array<{ id: string; name: string; type: 'income' | 'expense'; color: string }>;
  transactions: Array<{ id: string; type: 'income' | 'expense'; amount: number; date: string; accountId: string; accountName: string; categoryId: string; categoryName: string; description: string; createdBy: string }>;
  members: Array<{ id: string; userId: string; email: string; role: CompanyRole }>;
  invitations: Array<{ id: string; companyId: string; companyName: string; inviterEmail: string; createdAt: string }>;
  currentPage: { name: string | null; startDay: string | null };
};

const DEFAULT_CATEGORIES = [
  { name: 'Satış', type: 'income', color: '#8ec13b' },
  { name: 'Hizmet Geliri', type: 'income', color: '#22c55e' },
  { name: 'Diğer Gelir', type: 'income', color: '#14b8a6' },
  { name: 'Personel', type: 'expense', color: '#ef4444' },
  { name: 'Kira', type: 'expense', color: '#f59e0b' },
  { name: 'Fatura', type: 'expense', color: '#3b82f6' },
  { name: 'Tedarik', type: 'expense', color: '#8b5cf6' },
  { name: 'Diğer Gider', type: 'expense', color: '#64748b' },
] as const;

function numberValue(value: unknown) {
  if (value && typeof value === 'object' && 'toString' in value) return Number(value.toString());
  return Number(value || 0);
}

function objectId(value: string) {
  if (!mongoose.Types.ObjectId.isValid(value)) throw new Error('Geçersiz kayıt kimliği.');
  return new mongoose.Types.ObjectId(value);
}

function cleanText(value: unknown, max: number) {
  return String(value || '').trim().slice(0, max);
}

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Oturum açmanız gerekiyor.');
  return session.user;
}

async function membershipFor(companyId: string, userId: string, roles?: CompanyRole[]) {
  const membership = await CompanyMember.findOne({ company_id: objectId(companyId), user_id: userId }).lean();
  if (!membership || (roles && !roles.includes(membership.role as CompanyRole))) throw new Error('Bu şirket için yetkiniz yok.');
  return membership;
}

export async function getCompanyWorkspaceAction(companyId?: string): Promise<{ success: true; data: CompanyWorkspaceData } | { success: false; error: string }> {
  try {
    const user = await currentUser();
    await connectDB();
    const memberships = await CompanyMember.find({ user_id: user.id }).lean();
    const companyIds = memberships.map((item) => item.company_id);
    const companyDocs = await Company.find({ _id: { $in: companyIds } }).sort({ created_at: 1 }).lean();
    const roleByCompany = new Map(memberships.map((item) => [item.company_id.toString(), item.role as CompanyRole]));
    const companies = companyDocs.map((company) => ({ id: company._id.toString(), name: company.name, currency: company.currency, role: roleByCompany.get(company._id.toString()) || 'admin' as CompanyRole }));
    const selectedId = companyId && roleByCompany.has(companyId) ? companyId : companies[0]?.id;

    const invitationDocs = await CompanyInvitation.find({ invitee_user_id: user.id, status: 'pending' }).sort({ created_at: -1 }).lean();
    const invitationCompanyIds = invitationDocs.map((item) => item.company_id);
    const inviterIds = invitationDocs.map((item) => item.inviter_user_id);
    const [invitationCompanies, inviters] = await Promise.all([
      Company.find({ _id: { $in: invitationCompanyIds } }).lean(),
      User.find({ _id: { $in: inviterIds.filter((id) => mongoose.Types.ObjectId.isValid(id)).map((id) => new mongoose.Types.ObjectId(id)) } }).lean(),
    ]);
    const invitationCompanyMap = new Map(invitationCompanies.map((item) => [item._id.toString(), item.name]));
    const inviterMap = new Map(inviters.map((item) => [item._id.toString(), item.email]));
    const invitations = invitationDocs.map((item) => ({
      id: item._id.toString(), companyId: item.company_id.toString(), companyName: invitationCompanyMap.get(item.company_id.toString()) || 'Şirket',
      inviterEmail: inviterMap.get(item.inviter_user_id) || 'Şirket sahibi', createdAt: item.created_at.toISOString(),
    }));

    if (!selectedId) return { success: true, data: { companies, activeCompany: null, accounts: [], categories: [], transactions: [], members: [], invitations, currentPage: { name: null, startDay: null } } };
    const company = companyDocs.find((item) => item._id.toString() === selectedId)!;
    // Only the current page's transactions; older ones are on archived pages.
    const page = await getCurrentCompanyPage(company._id);
    const [accountDocs, categoryDocs, transactionDocs, memberDocs] = await Promise.all([
      CompanyAccount.find({ company_id: company._id, is_active: true }).sort({ created_at: 1 }).lean(),
      CompanyCategory.find({ company_id: company._id }).sort({ type: 1, name: 1 }).lean(),
      CompanyTransaction.find({ company_id: company._id, ...(page.startDay ? { date: { $gte: companyDayStart(page.startDay) } } : {}) }).sort({ date: -1, created_at: -1 }).limit(1500).lean(),
      CompanyMember.find({ company_id: company._id }).sort({ role: 1, joined_at: 1 }).lean(),
    ]);
    const memberUserIds = memberDocs.map((item) => item.user_id).filter((id) => mongoose.Types.ObjectId.isValid(id));
    const memberUsers = await User.find({ _id: { $in: memberUserIds.map((id) => new mongoose.Types.ObjectId(id)) } }).lean();
    const emailByUser = new Map(memberUsers.map((item) => [item._id.toString(), item.email]));
    const accountNameById = new Map(accountDocs.map((item) => [item._id.toString(), item.name]));
    const categoryNameById = new Map(categoryDocs.map((item) => [item._id.toString(), item.name]));
    const movementByAccount = new Map<string, number>();
    transactionDocs.forEach((item) => movementByAccount.set(item.account_id.toString(), (movementByAccount.get(item.account_id.toString()) || 0) + (item.type === 'income' ? numberValue(item.amount) : -numberValue(item.amount))));

    return {
      success: true,
      data: {
        companies,
        activeCompany: { id: company._id.toString(), name: company.name, currency: company.currency, taxNumber: company.tax_number || '', description: company.description || '', role: roleByCompany.get(company._id.toString())! },
        accounts: accountDocs.map((item) => ({ id: item._id.toString(), name: item.name, type: item.type, openingBalance: numberValue(item.opening_balance), balance: (page.openingByAccount.get(item._id.toString()) ?? numberValue(item.opening_balance)) + (movementByAccount.get(item._id.toString()) || 0) })),
        categories: categoryDocs.map((item) => ({ id: item._id.toString(), name: item.name, type: item.type, color: item.color })),
        transactions: transactionDocs.map((item) => ({ id: item._id.toString(), type: item.type, amount: numberValue(item.amount), date: item.date.toISOString(), accountId: item.account_id.toString(), accountName: accountNameById.get(item.account_id.toString()) || 'Hesap', categoryId: item.category_id.toString(), categoryName: categoryNameById.get(item.category_id.toString()) || 'Kategori', description: item.description, createdBy: emailByUser.get(item.created_by) || item.created_by })),
        members: memberDocs.map((item) => ({ id: item._id.toString(), userId: item.user_id, email: emailByUser.get(item.user_id) || item.user_id, role: item.role as CompanyRole })),
        invitations,
        currentPage: { name: page.name, startDay: page.startDay },
      },
    };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Şirket bilgileri alınamadı.' };
  }
}

export async function createCompanyAction(input: { name: string; taxNumber?: string; description?: string; currency?: string }) {
  try {
    const user = await currentUser();
    await connectDB();
    const name = cleanText(input.name, 120);
    if (name.length < 2) return { success: false, error: 'Şirket adı en az 2 karakter olmalıdır.' };
    const company = await Company.create({ name, owner_user_id: user.id, tax_number: cleanText(input.taxNumber, 30) || null, description: cleanText(input.description, 500) || null, currency: ['TRY', 'USD', 'EUR'].includes(input.currency || '') ? input.currency : 'TRY' });
    await Promise.all([
      CompanyMember.create({ company_id: company._id, user_id: user.id, role: 'owner' }),
      CompanyAccount.create({ company_id: company._id, name: 'Ana Kasa', type: 'cash', opening_balance: 0 }),
      CompanyCategory.insertMany(DEFAULT_CATEGORIES.map((item) => ({ ...item, company_id: company._id }))),
    ]);
    revalidatePath('/company');
    return { success: true, companyId: company._id.toString() };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Şirket oluşturulamadı.' };
  }
}

export async function createCompanyAccountAction(companyId: string, input: { name: string; type: 'cash' | 'bank' | 'other'; openingBalance: number }) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const name = cleanText(input.name, 80); const openingBalance = Number(input.openingBalance || 0);
    if (!name || !Number.isFinite(openingBalance)) return { success: false, error: 'Hesap bilgileri geçersiz.' };
    await CompanyAccount.create({ company_id: objectId(companyId), name, type: ['cash', 'bank', 'other'].includes(input.type) ? input.type : 'bank', opening_balance: openingBalance });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Hesap eklenemedi.' }; }
}

export async function createCompanyCategoryAction(companyId: string, input: { name: string; type: 'income' | 'expense' }) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const name = cleanText(input.name, 80);
    if (!name || !['income', 'expense'].includes(input.type)) return { success: false, error: 'Kategori bilgileri geçersiz.' };
    await CompanyCategory.create({ company_id: objectId(companyId), name, type: input.type });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Kategori eklenemedi.' }; }
}

export async function saveCompanyTransactionAction(companyId: string, input: { id?: string; type: 'income' | 'expense'; amount: number; date: string; accountId: string; categoryId: string; description?: string }) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const amount = Number(input.amount); const companyObjectId = objectId(companyId);
    if (!Number.isFinite(amount) || amount <= 0 || !['income', 'expense'].includes(input.type)) return { success: false, error: 'Tutar ve işlem türü geçersiz.' };
    const [account, category] = await Promise.all([
      CompanyAccount.findOne({ _id: objectId(input.accountId), company_id: companyObjectId, is_active: true }).lean(),
      CompanyCategory.findOne({ _id: objectId(input.categoryId), company_id: companyObjectId, type: input.type }).lean(),
    ]);
    if (!account || !category) return { success: false, error: 'Hesap veya kategori bu şirkete ait değil.' };
    const payload = { company_id: companyObjectId, type: input.type, amount, date: new Date(`${input.date}T12:00:00.000Z`), account_id: account._id, category_id: category._id, description: cleanText(input.description, 200), updated_by: user.id };
    if (Number.isNaN(payload.date.getTime())) return { success: false, error: 'Tarih geçersiz.' };
    const { startDay } = await getCurrentCompanyPage(companyObjectId);
    if (startDay && input.date < startDay) return { success: false, error: 'Bu tarih arşivlenmiş bir sayfada. Güncel sayfanın başlangıcından önceye işlem eklenemez.' };
    if (input.id && startDay) {
      const existing = await CompanyTransaction.findOne({ _id: objectId(input.id), company_id: companyObjectId }, { date: 1 }).lean<{ date: Date } | null>();
      if (existing && existing.date < companyDayStart(startDay)) return { success: false, error: 'Arşivlenmiş sayfadaki işlemler değiştirilemez.' };
    }
    if (input.id) {
      const updated = await CompanyTransaction.findOneAndUpdate({ _id: objectId(input.id), company_id: companyObjectId }, { $set: payload }, { new: true });
      if (!updated) return { success: false, error: 'İşlem bulunamadı.' };
    } else await CompanyTransaction.create({ ...payload, created_by: user.id });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'İşlem kaydedilemedi.' }; }
}

export async function deleteCompanyTransactionAction(companyId: string, transactionId: string) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const { startDay } = await getCurrentCompanyPage(objectId(companyId));
    if (startDay) {
      const existing = await CompanyTransaction.findOne({ _id: objectId(transactionId), company_id: objectId(companyId) }, { date: 1 }).lean<{ date: Date } | null>();
      if (existing && existing.date < companyDayStart(startDay)) return { success: false, error: 'Arşivlenmiş sayfadaki işlemler silinemez.' };
    }
    await CompanyTransaction.findOneAndDelete({ _id: objectId(transactionId), company_id: objectId(companyId) });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'İşlem silinemedi.' }; }
}

export async function sendCompanyInvitationAction(companyId: string, emailInput: string) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyMembers(member.role as CompanyRole)) throw new Error('Yalnızca şirket sahibi admin davet edebilir.');
    const email = cleanText(emailInput, 180).toLocaleLowerCase('tr-TR');
    const invitee = await User.findOne({ email }).lean();
    if (!invitee) return { success: false, error: 'Bu e-posta ile kayıtlı kullanıcı bulunamadı.' };
    const inviteeId = invitee._id.toString();
    if (inviteeId === user.id) return { success: false, error: 'Kendinizi davet edemezsiniz.' };
    if (await CompanyMember.exists({ company_id: objectId(companyId), user_id: inviteeId })) return { success: false, error: 'Bu kullanıcı zaten şirket üyesi.' };
    if (await CompanyInvitation.exists({ company_id: objectId(companyId), invitee_user_id: inviteeId, status: 'pending' })) return { success: false, error: 'Bu kullanıcı için bekleyen davet var.' };
    await CompanyInvitation.create({ company_id: objectId(companyId), inviter_user_id: user.id, invitee_user_id: inviteeId, invitee_email: email });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Davet gönderilemedi.' }; }
}

export async function respondCompanyInvitationAction(invitationId: string, response: 'accepted' | 'rejected') {
  try {
    const user = await currentUser(); await connectDB();
    if (!['accepted', 'rejected'].includes(response)) return { success: false, error: 'Geçersiz davet yanıtı.' };
    const invitation = await CompanyInvitation.findOne({ _id: objectId(invitationId), invitee_user_id: user.id, status: 'pending' });
    if (!invitation) return { success: false, error: 'Bekleyen davet bulunamadı.' };
    invitation.status = response; invitation.responded_at = new Date(); await invitation.save();
    if (response === 'accepted') await CompanyMember.updateOne({ company_id: invitation.company_id, user_id: user.id }, { $setOnInsert: { role: 'admin', joined_at: new Date() } }, { upsert: true });
    revalidatePath('/company'); return { success: true, companyId: invitation.company_id.toString() };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Davet yanıtlanamadı.' }; }
}

export async function removeCompanyAdminAction(companyId: string, memberId: string) {
  try {
    const user = await currentUser(); await connectDB();
    const owner = await membershipFor(companyId, user.id);
    if (!canManageCompanyMembers(owner.role as CompanyRole)) throw new Error('Yalnızca şirket sahibi admin çıkarabilir.');
    const removed = await CompanyMember.findOneAndDelete({ _id: objectId(memberId), company_id: objectId(companyId), role: 'admin' });
    if (!removed) return { success: false, error: 'Admin bulunamadı.' };
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Admin çıkarılamadı.' }; }
}

export async function deleteCompanyAction(companyId: string) {
  try {
    const user = await currentUser(); await connectDB();
    const owner = await membershipFor(companyId, user.id);
    if (!canDeleteCompany(owner.role as CompanyRole)) throw new Error('Yalnızca şirket sahibi şirketi silebilir.');
    const id = objectId(companyId);
    await Promise.all([CompanyTransaction.deleteMany({ company_id: id }), CompanyAccount.deleteMany({ company_id: id }), CompanyCategory.deleteMany({ company_id: id }), CompanyInvitation.deleteMany({ company_id: id }), CompanyMember.deleteMany({ company_id: id }), CompanyPeriod.deleteMany({ company_id: id })]);
    await Company.deleteOne({ _id: id, owner_user_id: user.id });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Şirket silinemedi.' }; }
}

// ── Pages (archive) ──

export type CompanyPageSummary = { id: string; name: string; startDay: string | null; endDay: string; totalIncome: number; totalExpense: number; transactionCount: number };
export type CompanyPageDetail = CompanyPageSummary & {
  nextName: string | null;
  accounts: { accountId: string; name: string; closing: number; carried: number; reset: boolean }[];
  transactions: { id: string; type: 'income' | 'expense'; amount: number; date: string; accountName: string; categoryName: string; description: string }[];
};

type LeanCompanyPage = {
  _id: mongoose.Types.ObjectId; name: string; next_name?: string | null; start_day: string | null; end_day: string;
  total_income: number; total_expense: number; transaction_count: number;
  closing_accounts?: { account_id: string; name: string; balance: number }[];
  opening_balances?: { account_id: string; balance: number }[];
  reset_account_ids?: string[];
};

const pageSummary = (p: LeanCompanyPage): CompanyPageSummary => ({
  id: p._id.toString(), name: p.name, startDay: p.start_day, endDay: p.end_day,
  totalIncome: p.total_income, totalExpense: p.total_expense, transactionCount: p.transaction_count,
});

function dayWindow(startDay: string | null, endDay: string | null) {
  const range: Record<string, Date> = {};
  if (startDay) range.$gte = companyDayStart(startDay);
  if (endDay) range.$lt = companyDayStart(endDay);
  return Object.keys(range).length ? { date: range } : {};
}

export async function listCompanyPagesAction(companyId: string): Promise<{ success: boolean; current?: { name: string | null; startDay: string | null }; pages?: CompanyPageSummary[]; canManage?: boolean; error?: string }> {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    const rows = await CompanyPeriod.find({ company_id: objectId(companyId) }, { closing_accounts: 0, opening_balances: 0 }).sort({ end_day: -1 }).lean<LeanCompanyPage[]>();
    const currentName = rows.length ? (rows[0].next_name ?? null) : (await getCurrentCompanyPage(objectId(companyId))).name;
    return { success: true, current: { name: currentName, startDay: rows[0]?.end_day ?? null }, pages: rows.map(pageSummary), canManage: canManageCompanyFinance(member.role as CompanyRole) };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Sayfalar alınamadı.' }; }
}

/** Balances each account would close the current page with, for choosing what carries over. */
export async function getCompanyPageCarryOverAction(companyId: string): Promise<{ success: boolean; accounts?: { id: string; name: string; type: string; balance: number }[]; income?: number; expense?: number; count?: number; error?: string }> {
  try {
    const user = await currentUser(); await connectDB();
    await membershipFor(companyId, user.id);
    const cid = objectId(companyId);
    const page = await getCurrentCompanyPage(cid);
    const today = trDay(new Date());
    const [accounts, txs] = await Promise.all([
      CompanyAccount.find({ company_id: cid, is_active: true }).sort({ created_at: 1 }).lean(),
      CompanyTransaction.find({ company_id: cid, ...dayWindow(page.startDay, today) }, { type: 1, amount: 1, account_id: 1 }).lean(),
    ]);
    const page2 = closePage(
      accounts.map((a) => ({ id: a._id.toString(), name: a.name, openingBalance: numberValue(a.opening_balance) })),
      txs.map((t) => ({ type: t.type, amount: numberValue(t.amount), accountId: t.account_id.toString() })),
      page.openingByAccount,
    );
    const typeById = new Map(accounts.map((a) => [a._id.toString(), a.type]));
    return {
      success: true,
      accounts: page2.closing.map((c) => ({ id: c.account_id, name: c.name, type: typeById.get(c.account_id) || '', balance: c.balance })),
      income: page2.income, expense: page2.expense, count: page2.count,
    };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Hesaplar alınamadı.' }; }
}

/**
 * Archives the company's current page (up to yesterday) and opens a new one starting today.
 * Every account's closing balance is saved; chosen accounts start the new page at 0, the rest carry over.
 */
export async function startNewCompanyPageAction(companyId: string, input: { name: string; nextName: string; resetAccountIds: string[] }) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const name = cleanText(input.name, 60); const nextName = cleanText(input.nextName, 60);
    if (!name || !nextName) return { success: false, error: 'Sayfa adları gerekli.' };
    const cid = objectId(companyId);
    const page = await getCurrentCompanyPage(cid);
    const today = trDay(new Date());
    if (page.startDay && page.startDay >= today) return { success: false, error: 'Bugün zaten yeni sayfa açıldı. Yarın tekrar açabilirsin.' };

    const [accounts, txs] = await Promise.all([
      CompanyAccount.find({ company_id: cid, is_active: true }).lean(),
      CompanyTransaction.find({ company_id: cid, ...dayWindow(page.startDay, today) }, { type: 1, amount: 1, account_id: 1 }).lean(),
    ]);
    const closed = closePage(
      accounts.map((a) => ({ id: a._id.toString(), name: a.name, openingBalance: numberValue(a.opening_balance) })),
      txs.map((t) => ({ type: t.type, amount: numberValue(t.amount), accountId: t.account_id.toString() })),
      page.openingByAccount,
    );
    await CompanyPeriod.create({
      company_id: cid, name, next_name: nextName, start_day: page.startDay, end_day: today,
      closing_accounts: closed.closing,
      ...nextOpenings(closed.closing, (input.resetAccountIds || []).map(String)),
      total_income: closed.income, total_expense: closed.expense, transaction_count: closed.count,
      created_by: user.id,
    });
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Yeni sayfa açılamadı.' }; }
}

export async function getCompanyPageDetailAction(companyId: string, pageId: string): Promise<{ success: boolean; data?: CompanyPageDetail; error?: string }> {
  try {
    const user = await currentUser(); await connectDB();
    await membershipFor(companyId, user.id);
    const cid = objectId(companyId);
    const p = await CompanyPeriod.findOne({ _id: objectId(pageId), company_id: cid }).lean<LeanCompanyPage | null>();
    if (!p) return { success: false, error: 'Sayfa bulunamadı.' };
    const [txs, accounts, categories] = await Promise.all([
      CompanyTransaction.find({ company_id: cid, ...dayWindow(p.start_day, p.end_day) }).sort({ date: -1, created_at: -1 }).limit(3000).lean(),
      CompanyAccount.find({ company_id: cid }, { name: 1 }).lean(),
      CompanyCategory.find({ company_id: cid }, { name: 1 }).lean(),
    ]);
    const accName = new Map(accounts.map((a) => [a._id.toString(), a.name]));
    const catName = new Map(categories.map((c) => [c._id.toString(), c.name]));
    const carried = new Map((p.opening_balances || []).map((o) => [o.account_id, o.balance]));
    const reset = new Set(p.reset_account_ids || []);
    return {
      success: true,
      data: {
        ...pageSummary(p),
        nextName: p.next_name ?? null,
        accounts: (p.closing_accounts || []).map((a) => ({ accountId: a.account_id, name: a.name, closing: a.balance, carried: carried.get(a.account_id) ?? a.balance, reset: reset.has(a.account_id) })),
        transactions: txs.map((t) => ({ id: t._id.toString(), type: t.type, amount: numberValue(t.amount), date: t.date.toISOString(), accountName: accName.get(t.account_id.toString()) || 'Hesap', categoryName: catName.get(t.category_id.toString()) || 'Kategori', description: t.description || '' })),
      },
    };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Sayfa açılamadı.' }; }
}

export async function renameCompanyPageAction(companyId: string, pageId: string, name: string) {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const clean = cleanText(name, 60);
    if (!clean) return { success: false, error: 'Sayfa adı gerekli.' };
    const cid = objectId(companyId);
    if (pageId === 'current') {
      const page = await getCurrentCompanyPage(cid);
      if (page.id) await CompanyPeriod.updateOne({ _id: page.id, company_id: cid }, { $set: { next_name: clean } });
      else await Company.updateOne({ _id: cid }, { $set: { current_page_name: clean } });
    } else {
      const res = await CompanyPeriod.updateOne({ _id: objectId(pageId), company_id: cid }, { $set: { name: clean } });
      if (res.matchedCount === 0) return { success: false, error: 'Sayfa bulunamadı.' };
    }
    revalidatePath('/company'); return { success: true };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Ad değiştirilemedi.' }; }
}

/**
 * Deletes an archived company page; the page after it takes over its days. Balances do not move:
 * merge keeps its transactions (now in the next page) and moves the next page's opening back by their net;
 * purge deletes them and keeps the next page's opening as it was.
 */
export async function deleteCompanyPageAction(companyId: string, pageId: string, modeInput: PageDeleteMode): Promise<{ success: boolean; deleted?: number; error?: string }> {
  try {
    const user = await currentUser(); await connectDB();
    const member = await membershipFor(companyId, user.id);
    if (!canManageCompanyFinance(member.role as CompanyRole)) throw new Error('Bu işlem için yetkiniz yok.');
    const mode = parsePageDeleteMode(modeInput);
    const cid = objectId(companyId);
    const page = await CompanyPeriod.findOne({ _id: objectId(pageId), company_id: cid })
      .lean<{ _id: mongoose.Types.ObjectId; start_day: string | null; end_day: string; next_name?: string | null; opening_balances?: { account_id: string; balance: number }[] } | null>();
    if (!page) return { success: false, error: 'Sayfa bulunamadı.' };

    const [prev, next] = await Promise.all([
      CompanyPeriod.findOne({ company_id: cid, end_day: { $lt: page.end_day } }, { _id: 1 }).sort({ end_day: -1 }).lean<{ _id: mongoose.Types.ObjectId } | null>(),
      CompanyPeriod.findOne({ company_id: cid, end_day: { $gt: page.end_day } }, { _id: 1, end_day: 1 }).sort({ end_day: 1 }).lean<{ _id: mongoose.Types.ObjectId; end_day: string } | null>(),
    ]);

    const pageTxs = await CompanyTransaction.find({ company_id: cid, ...dayWindow(page.start_day, page.end_day) }, { type: 1, amount: 1, account_id: 1 }).lean();
    const openings = openingsAfterPageDelete(
      mode,
      page.opening_balances || [],
      pageTxs.map((t) => ({ type: t.type, amount: numberValue(t.amount), accountId: t.account_id.toString() })),
    );

    let deleted = 0;
    if (mode === 'purge') {
      deleted = (await CompanyTransaction.deleteMany({ company_id: cid, ...dayWindow(page.start_day, page.end_day) })).deletedCount ?? 0;
    }

    // The page that follows opens from what the previous page stores, or from the accounts when there is none.
    if (prev) {
      await CompanyPeriod.updateOne({ _id: prev._id, company_id: cid }, { $set: { opening_balances: openings, next_name: page.next_name ?? null } });
    } else {
      if (!next) await Company.updateOne({ _id: cid }, { $set: { current_page_name: page.next_name ?? null } });
      await Promise.all(openings
        .filter((o) => mongoose.Types.ObjectId.isValid(o.account_id))
        .map((o) => CompanyAccount.updateOne(
          { _id: new mongoose.Types.ObjectId(o.account_id), company_id: cid },
          { $set: { opening_balance: mongoose.Types.Decimal128.fromString(o.balance.toFixed(2)) } },
        )));
    }

    if (next) {
      const txs = await CompanyTransaction.find({ company_id: cid, ...dayWindow(page.start_day, next.end_day) }, { type: 1, amount: 1 }).lean();
      let income = 0; let expense = 0;
      for (const t of txs) { if (t.type === 'income') income += numberValue(t.amount); else expense += numberValue(t.amount); }
      await CompanyPeriod.updateOne({ _id: next._id, company_id: cid }, {
        $set: { start_day: page.start_day ?? null, total_income: Math.round(income * 100) / 100, total_expense: Math.round(expense * 100) / 100, transaction_count: txs.length },
      });
    }
    await CompanyPeriod.deleteOne({ _id: page._id, company_id: cid });

    revalidatePath('/company'); return { success: true, deleted };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Sayfa silinemedi.' }; }
}
