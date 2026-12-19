'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { PrayerLocation } from '@/models/PrayerLocation';
import { PrayerTime } from '@/models/PrayerTime';
import { PrayerNotification } from '@/models/PrayerNotification';
import { getDiyanetDistricts, resolveDiyanetDistrictId } from '@/lib/prayer-provider-diyanet';
import { syncPrayerMonthForUser } from '@/lib/prayer-sync';

async function getAuthorizedPrayerUser() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    return session?.user?.id ? session.user : null;
  } catch (error) {
    console.error('getAuthorizedPrayerUser error:', error);
    return null;
  }
}

export async function getPrayerDistrictsAction(province: string) {
  const user = await getAuthorizedPrayerUser();
  if (!user) return { success: false, error: 'Oturum açmanız gerekiyor.' };
  if (!province?.trim()) return { success: true, districts: [] };
  try { return { success: true, districts: await getDiyanetDistricts(province) }; }
  catch (error) { console.error('getPrayerDistrictsAction error:', error); return { success: false, error: 'İlçeler alınamadı.' }; }
}

export async function getPrayerDataAction(year = new Date().getFullYear(), month = new Date().getMonth() + 1) {
  const user = await getAuthorizedPrayerUser();
  if (!user) return { success: false, error: 'Oturum açmanız gerekiyor.' };
  await connectDB();
  const location = await PrayerLocation.findOne({ user_id: user.id }).lean();
  const locationKey = location ? `${location.province}/${location.district}` : null;
  const monthFilter = { user_id: user.id, location_key: locationKey || '__none__', date: { $regex: `^${year}-${String(month).padStart(2, '0')}` } };
  let times = await PrayerTime.find(monthFilter).sort({ date: 1 }).lean();
  // The month rolls over without the cron having run: fetch it now instead of showing an empty month.
  if (location && times.length === 0) {
    try {
      await syncPrayerMonthForUser(user.id, year, month);
      times = await PrayerTime.find(monthFilter).sort({ date: 1 }).lean();
    } catch (error) {
      console.error('Prayer month sync on read failed', error);
    }
  }
  return { success: true, location: location ? { province: location.province, district: location.district } : null, times: JSON.parse(JSON.stringify(times)) };
}

export async function savePrayerLocationAction(input: { province: string; district: string }) {
  const user = await getAuthorizedPrayerUser();
  if (!user) return { success: false, error: 'Oturum açmanız gerekiyor.' };
  if (!input.province?.trim() || !input.district?.trim()) return { success: false, error: 'İl ve ilçe seçin.' };
  await connectDB();
  await PrayerNotification.updateMany({ user_id: user.id, status: 'pending' }, { $set: { status: 'cancelled' } });
  const providerDistrictId = await resolveDiyanetDistrictId(input.province, input.district);
  await PrayerLocation.findOneAndUpdate({ user_id: user.id }, { user_id: user.id, country: 'Türkiye', province: input.province, district: input.district, provider_city: providerDistrictId, timezone: 'Europe/Istanbul' }, { upsert: true, new: true });
  const now = new Date(); await syncPrayerMonthForUser(user.id, now.getFullYear(), now.getMonth() + 1);
  revalidatePath('/profile'); return { success: true };
}

export async function savePushSubscriptionAction(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const user = await getAuthorizedPrayerUser();
  if (!user) return { success: false, error: 'Oturum açmanız gerekiyor.' };
  if (!subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) return { success: false, error: 'Geçersiz bildirim aboneliği.' };
  await connectDB(); const { PushSubscription } = await import('@/models/PushSubscription');
  await PushSubscription.findOneAndUpdate({ endpoint: subscription.endpoint }, { user_id: user.id, ...subscription, active: true, last_error: null }, { upsert: true });
  return { success: true };
}
