import { connectDB } from '@/lib/db';
import { sendDuePomodoroAlarms, sendDuePrayerNotifications, sendWeeklySummaries } from '@/lib/push';
import { PrayerLocation } from '@/models/PrayerLocation';
import { syncPrayerMonthForUser } from '@/lib/prayer-sync';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  await connectDB();
  const now = new Date();
  let synced = 0;
  // Monthly refresh on the first two days, once an hour (the read path also fetches a missing month).
  if (now.getDate() <= 2 && now.getMinutes() === 0) {
    const locations = await PrayerLocation.find({}, { user_id: 1 }).lean<{ user_id: string }[]>();
    for (const location of locations) {
      try {
        synced += await syncPrayerMonthForUser(location.user_id, now.getFullYear(), now.getMonth() + 1);
      } catch (error) {
        console.error('Prayer month sync failed', location.user_id, error);
      }
    }
  }
  const sent = await sendDuePrayerNotifications(now).catch((error) => { console.error('Prayer notifications failed', error); return 0; });
  const weekly = await sendWeeklySummaries(now).catch((error) => { console.error('Weekly summaries failed', error); return 0; });
  const pomodoro = await sendDuePomodoroAlarms(now).catch((error) => { console.error('Pomodoro alarms failed', error); return 0; });
  return Response.json({ success: true, synced, sent, weekly, pomodoro });
}
