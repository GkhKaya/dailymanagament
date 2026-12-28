import { PushSubscription } from '@/models/PushSubscription';
import { PrayerNotification } from '@/models/PrayerNotification';

export function getVapidPublicKey() { return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''; }

export async function sendDuePrayerNotifications(now = new Date()) {
  const webpush = await import('web-push');
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; const privateKey = process.env.VAPID_PRIVATE_KEY; const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) throw new Error('VAPID ayarları eksik.');
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const due = await PrayerNotification.find({ status: 'pending', scheduled_at: { $lte: now } }).limit(200);
  let sent = 0;
  for (const notice of due) {
    const subscriptions = await PushSubscription.find({ user_id: notice.user_id, active: true });
    if (subscriptions.length === 0) continue;
    const claimed = await PrayerNotification.findOneAndUpdate({ _id: notice._id, status: 'pending' }, { $set: { status: 'sent', sent_at: now } }, { new: true });
    if (!claimed) continue;
    for (const subscription of subscriptions) {
      try { await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, JSON.stringify({ title: 'Namaz hatırlatması', body: notice.kind === 'after_15m' ? 'Namaz vaktinin üzerinden 15 dakika geçti.' : 'Namaz vaktinin üzerinden 1 saat geçti.', url: '/profile#namaz' })); sent++; }
      catch (error: unknown) { const details = error as { statusCode?: number; message?: string }; if ([404, 410].includes(details.statusCode || 0)) await PushSubscription.updateOne({ _id: subscription._id }, { $set: { active: false, last_error: 'expired' } }); else await PushSubscription.updateOne({ _id: subscription._id }, { $set: { last_error: String(details.message || error) } }); }
    }
  }
  return sent;
}

/**
 * Sends the weekly summary push to every user with an active subscription, once per week.
 * The WeeklySummary row is inserted first (unique per user and week), so overlapping cron runs send it once.
 */
export async function sendWeeklySummaries(now = new Date()) {
  const { isWeeklySummaryTime, weekOf, pushText } = await import('@/lib/weekly-summary');
  if (!isWeeklySummaryTime(now)) return 0;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; const privateKey = process.env.VAPID_PRIVATE_KEY; const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return 0;
  const webpush = await import('web-push');
  webpush.setVapidDetails(subject, publicKey, privateKey);
  const { WeeklySummary } = await import('@/models/WeeklySummary');
  const { computeWeeklySummary } = await import('@/lib/weekly-summary-data');
  const weekStart = weekOf(now).start;

  const userIds: string[] = await PushSubscription.distinct('user_id', { active: true });
  let sent = 0;
  for (const userId of userIds) {
    try {
      const already = await WeeklySummary.findOne({ user_id: userId, week_start: weekStart, sent_at: { $ne: null } }, { _id: 1 }).lean();
      if (already) continue;
      const data = await computeWeeklySummary(userId, now);
      // Claim this week's send; a second run finds sent_at set and skips.
      const claimed = await WeeklySummary.findOneAndUpdate(
        { user_id: userId, week_start: weekStart, sent_at: null },
        { $set: { data, sent_at: now } },
        { upsert: true, new: true }
      ).catch(() => null);
      if (!claimed) continue;
      const { title, body } = pushText(data);
      const subscriptions = await PushSubscription.find({ user_id: userId, active: true });
      for (const subscription of subscriptions) {
        try { await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, JSON.stringify({ title, body, url: '/dashboard#overview' })); sent++; }
        catch (error: unknown) { const details = error as { statusCode?: number; message?: string }; if ([404, 410].includes(details.statusCode || 0)) await PushSubscription.updateOne({ _id: subscription._id }, { $set: { active: false, last_error: 'expired' } }); else await PushSubscription.updateOne({ _id: subscription._id }, { $set: { last_error: String(details.message || error) } }); }
      }
    } catch (error) {
      console.error('Weekly summary failed', userId, error);
    }
  }
  return sent;
}

/** "Pomo bitti" / "Mola bitti" pushes for timers that ended while the app was in the background. */
export async function sendDuePomodoroAlarms(now = new Date()) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; const privateKey = process.env.VAPID_PRIVATE_KEY; const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return 0;
  const { PomodoroSettingsModel } = await import('@/models/Pomodoro');
  const due = await PomodoroSettingsModel.find({ alarm_at: { $ne: null, $lte: now } }, { user_id: 1 }).limit(500).lean<{ _id: unknown; user_id: string }[]>();
  if (due.length === 0) return 0;
  const webpush = await import('web-push');
  webpush.setVapidDetails(subject, publicKey, privateKey);
  let sent = 0;
  for (const row of due) {
    // Claim first so overlapping cron runs send it once.
    const claimed = await PomodoroSettingsModel.findOneAndUpdate({ _id: row._id, alarm_at: { $ne: null, $lte: now } }, { $set: { alarm_at: null } }, { new: false }).lean<{ alarm_at?: Date | null; alarm_phase?: string | null }>();
    if (!claimed?.alarm_at) continue;
    const isWork = claimed.alarm_phase === 'work';
    const payload = JSON.stringify({
      title: isWork ? 'Pomo bitti 🍅' : 'Mola bitti',
      body: isWork ? 'Bir pomo tamamlandı. Mola zamanı.' : 'Odaklanmaya dönme zamanı.',
      url: '/dashboard#overview',
      tag: 'pomodoro',
    });
    const subscriptions = await PushSubscription.find({ user_id: row.user_id, active: true });
    for (const subscription of subscriptions) {
      try { await webpush.sendNotification({ endpoint: subscription.endpoint, keys: subscription.keys }, payload); sent++; }
      catch (error: unknown) { const details = error as { statusCode?: number; message?: string }; if ([404, 410].includes(details.statusCode || 0)) await PushSubscription.updateOne({ _id: subscription._id }, { $set: { active: false, last_error: 'expired' } }); else await PushSubscription.updateOne({ _id: subscription._id }, { $set: { last_error: String(details.message || error) } }); }
    }
  }
  return sent;
}
