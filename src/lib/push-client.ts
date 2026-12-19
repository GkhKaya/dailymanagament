'use client';

import { savePushSubscriptionAction } from '@/actions/prayer';

/** Asks for notification permission and registers this device for web push. Returns an error message or null. */
export async function enablePushNotifications(isEn: boolean): Promise<string | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isEn ? 'Add the app to your iPhone Home Screen to enable notifications.' : 'Bildirim için uygulamayı iPhone Ana Ekranına ekleyin.';
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return isEn ? 'Notification permission not granted.' : 'Bildirim izni verilmedi.';
    const registration = await navigator.serviceWorker.register('/sw.js');
    const key = await fetch('/api/push/vapid-public-key').then((r) => r.text());
    if (!key) return isEn ? 'Push notification setup missing on the server.' : 'Sunucuda bildirim ayarı eksik.';
    const normalizedKey = key.trim().replace(/-/g, '+').replace(/_/g, '/');
    const paddedKey = normalizedKey + '='.repeat((4 - normalizedKey.length % 4) % 4);
    const applicationServerKey = Uint8Array.from(atob(paddedKey), (c) => c.charCodeAt(0));
    const existing = await registration.pushManager.getSubscription();
    const subscription = existing || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return isEn ? 'Could not create subscription.' : 'Bildirim aboneliği oluşturulamadı.';
    const result = await savePushSubscriptionAction({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } });
    return result.success ? null : (result.error || (isEn ? 'Failed to save notification.' : 'Bildirim kaydedilemedi.'));
  } catch (error) {
    return error instanceof Error ? error.message : (isEn ? 'Could not enable notifications.' : 'Bildirim açılamadı.');
  }
}
