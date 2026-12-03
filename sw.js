/*
  Service Worker «Миска» — поддержка PWA и Web Push уведомлений.
*/

const CACHE_NAME = 'miska-v56';
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './tokens.css',
  './main.js',
  './theme.js',
  './api.js',
  './state.js',
  './ui.js',
  './offline.js',
  './bridge.js',
  './nav.js',
  './active-pet.js',
  './tab-roots.js',
  './icons.js',
  './vendor/telegram-web-app.js',
  './logo.png',
  './logo-192.png',
  './apple-touch-icon.png',
  './favicon-32x32.png',
  './favicon.ico',
  './manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API и динамические запросы всегда идут прямо в сеть (кэшируются на уровне api.js/offline.js)
  if (url.pathname.startsWith('/api') || event.request.method !== 'GET') {
    return;
  }

  // Network-First стратегия для всех статических файлов (HTML, CSS, JS, картинки, манифест)
  // При наличии сети — всегда загружаем свежую версию и обновляем кэш
  // При отсутствии сети — мгновенно отдаём сохранённую версию из кэша
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        // Для навигационных запросов при оффлайне отдаём index.html (SPA fallback)
        if (event.request.mode === 'navigate') {
          return (await caches.match('./index.html')) || (await caches.match('./'));
        }
        return null;
      })
  );
});

// Обработка входящих Web Push уведомлений с интерактивными кнопками
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { text: event.data.text() };
    }
  }

  const title = data.title || 'Миска 🐾';
  const pushData = {
    url: data.url || '/',
    ...(data.data || {}),
  };

  const options = {
    body: data.body || data.text || 'Время проверить питомца 🐾',
    icon: '/logo.png',
    badge: '/logo.png',
    tag: data.tag || (pushData.logId ? `feeding-${pushData.logId}` : 'miska-reminder'),
    renotify: true,
    data: pushData,
    actions: data.actions || [],
  };

  event.waitUntil(
    self.registration.showNotification(title, options).catch((err) => {
      console.warn('showNotification error:', err);
    })
  );
});

// Выполнение действия («Покормил» / «Отложить») в фоне
async function handlePushAction(action, notifData) {
  if (!notifData.actionToken) {
    // Если токена нет, открываем приложение
    if (self.clients.openWindow) {
      return self.clients.openWindow(notifData.url || '/');
    }
    return;
  }

  try {
    const response = await fetch('/api/notifications/web-push-action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: notifData.actionToken,
        action: action,
      }),
    });

    const result = await response.json().catch(() => ({}));
    let confirmMsg = 'Действие выполнено 🐾';
    if (result.message) {
      confirmMsg = result.message;
    } else if (action === 'fed') {
      confirmMsg = 'Покормлено! ✅';
    } else if (action === 'snooze') {
      confirmMsg = 'Напомним позже ⏰';
    }

    // Если сервер предложил сдвинуть график остатка дня
    if (result.shift_offer) {
      const dir = result.shift_offer.direction === 'earlier' ? 'раньше' : 'позже';
      const count = result.shift_offer.affected_count;
      const mins = result.shift_offer.delta_minutes;
      const text = `Сдвинуть оставшиеся ${count} кормления на ${mins} мин ${dir}?`;

      await self.registration.showNotification('Миска 🐾', {
        body: text,
        icon: '/logo.png',
        badge: '/logo.png',
        tag: `shift-${notifData.logId}`,
        renotify: true,
        data: {
          url: `/?pet=${notifData.petId}&log=${notifData.logId}`,
          actionToken: notifData.actionToken,
          logId: notifData.logId,
          petId: notifData.petId,
        },
        actions: [
          { action: 'shift_yes', title: '✅ Да, сдвинуть' },
          { action: 'shift_no', title: 'Оставить как есть' },
        ],
      });
    } else {
      // Показываем короткое системное подтверждение в шторке
      await self.registration.showNotification('Миска 🐾', {
        body: confirmMsg,
        icon: '/logo.png',
        badge: '/logo.png',
        tag: `ack-${Date.now()}`,
      });
    }

    // Оповещаем открытые вкладки о том, что кормление обновлено
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientList) {
      client.postMessage({
        type: 'MISKA_FEEDING_ACTION_DONE',
        action: action,
        petId: notifData.petId,
        logId: notifData.logId,
        result: result,
      });
    }
  } catch (err) {
    console.warn('Ошибка отправки web-push-action:', err);
  }
}

// Клик по уведомлению или интерактивным кнопкам
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const action = event.action; // 'fed' | 'snooze' | 'shift_yes' | 'shift_no' | '' (клик по телу)

  if (action === 'fed' || action === 'snooze' || action === 'shift_yes' || action === 'shift_no') {
    event.waitUntil(handlePushAction(action, notifData));
    return;
  }

  // Обычный клик по уведомлению — открываем/фокусируем приложение
  const targetUrl = notifData.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (notifData.petId && notifData.logId) {
            client.postMessage({
              type: 'MISKA_OPEN_FEEDING',
              petId: notifData.petId,
              logId: notifData.logId,
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
