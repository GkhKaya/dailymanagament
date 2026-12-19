import { PrayerLocation } from '@/models/PrayerLocation';
import { PrayerTime } from '@/models/PrayerTime';
import { PrayerNotification } from '@/models/PrayerNotification';
import { getMonthlyPrayerTimes, resolveDiyanetDistrictId } from '@/lib/prayer-provider-diyanet';
import { buildPrayerNotifications, getPrayerNotificationKey } from '@/lib/prayer-times';

/**
 * Fetches a month of Diyanet prayer times for a user and schedules their reminders.
 * Server-only: kept out of the 'use server' files so a client cannot call it with another user's id.
 */
export async function syncPrayerMonthForUser(id: string, year: number, month: number) {
  const location = await PrayerLocation.findOne({ user_id: id }).lean(); if (!location) throw new Error('Namaz konumu seçilmedi.');
  const providerDistrictId = /^\d+$/.test(location.provider_city) ? location.provider_city : await resolveDiyanetDistrictId(location.province, location.district);
  if (providerDistrictId !== location.provider_city) await PrayerLocation.updateOne({ user_id: id }, { $set: { provider_city: providerDistrictId } });
  const days = await getMonthlyPrayerTimes(providerDistrictId, year, month);
  for (const day of days) {
    const record = await PrayerTime.findOneAndUpdate({ user_id: id, date: day.date }, { user_id: id, location_key: `${location.province}/${location.district}`, date: day.date, timezone: location.timezone, times: day.times, source: 'diyanet-imsakiyem' }, { upsert: true, new: true });
    const notices = buildPrayerNotifications(day.times);
    for (const notice of notices) { const notificationKey = getPrayerNotificationKey(String(record._id), notice.prayer, notice.kind); await PrayerNotification.findOneAndUpdate({ prayer_time_id: notificationKey, kind: notice.kind }, { user_id: id, prayer_time_id: notificationKey, kind: notice.kind, scheduled_at: notice.scheduled_at, status: notice.scheduled_at > new Date() ? 'pending' : 'cancelled' }, { upsert: true }); }
  }
  return days.length;
}
