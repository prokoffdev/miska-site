/*
  Управление Web Push подпиской (PWA на iOS и Android).
*/

import { api } from './api.js';
import { bridge } from './bridge.js';

function urlB64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

export function isAndroid() {
  return /android/i.test(navigator.userAgent || '');
}

export async function getPushStatus() {
  if (bridge.isTelegram) {
    return { supported: false, isTelegram: true };
  }

  // На iOS (Safari) Web Push поддерживается ТОЛЬКО если сайт добавлен на экран «Домой» (standalone)
  if (isIOS() && !bridge.isStandalone) {
    return {
      supported: false,
      isIOS: true,
      needsInstall: true,
      reason: 'ios_requires_pwa',
    };
  }

  const supported = (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );

  if (!supported) {
    return { supported: false, reason: 'unsupported' };
  }

  const permission = Notification.permission;
  let isSubscribed = false;

  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    isSubscribed = Boolean(sub);
  } catch (err) {
    console.warn('Error checking push subscription:', err);
  }

  return {
    supported: true,
    permission,
    isSubscribed,
    isStandalone: bridge.isStandalone,
  };
}

export async function subscribeToPush() {
  const status = await getPushStatus();
  if (!status.supported) {
    throw new Error(
      status.isIOS
        ? 'Для получения уведомлений на iPhone сначала добавьте Миску на экран «Домой».'
        : 'Уведомления не поддерживаются в этом браузере.'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Разрешение на отправку уведомлений отклонено в браузере.');
  }

  // 1. Получаем публичный VAPID-ключ с сервера
  const { public_key: vapidKey } = await api('/push/vapid-public-key');
  if (!vapidKey) throw new Error('Сервер не предоставил VAPID-ключ');

  // 2. Подписываемся в браузере (пересоздаём с актуальным VAPID-ключом сервера)
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    try {
      await sub.unsubscribe();
    } catch (e) {
      console.warn('Old sub unsubscribe error:', e);
    }
  }

  sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlB64ToUint8Array(vapidKey),
  });

  // 3. Отправляем ключи на наш бэкенд (стандартный sub.toJSON() выдаёт готовый Base64URL)
  const subJson = sub.toJSON();
  let p256dh = subJson.keys?.p256dh;
  let auth = subJson.keys?.auth;

  if (!p256dh || !auth) {
    const rawP256dh = sub.getKey('p256dh');
    const rawAuth = sub.getKey('auth');
    if (rawP256dh && rawAuth) {
      p256dh = btoa(String.fromCharCode.apply(null, new Uint8Array(rawP256dh))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      auth = btoa(String.fromCharCode.apply(null, new Uint8Array(rawAuth))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
  }

  if (!p256dh || !auth) {
    throw new Error('Не удалось получить ключи шифрования браузера');
  }

  await api('/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: { p256dh, auth },
    }),
  });

  return { ok: true };
}

export async function unsubscribeFromPush() {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api('/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe();
    }
    return { ok: true };
  } catch (err) {
    console.warn('Unsubscribe error:', err);
    return { ok: false };
  }
}

export async function sendTestPush() {
  return await api('/push/test', { method: 'POST' });
}
