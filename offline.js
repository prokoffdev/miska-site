/*
  Оффлайн-синхронизация и локальное кэширование PWA «Миска».

  1. Сохраняет снимки прочитанных данных (кэш для оффлайн-просмотра).
  2. Складывает мутирующие запросы (отметки кормлений, вода, лакомства)
     в очередь с UUID-ключами идемпотентности при отсутствии сети.
  3. Автоматически отправляет накопившиеся действия при появлении интернета
     без дублирования и гонок.
*/

const CACHE_PREFIX = 'miska_cache_';
const QUEUE_KEY = 'miska_offline_queue';

// Генерация UUID v4 для ключей идемпотентности
export function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------------------------------------------------------------------------
// 1. Снимки данных (Cache Read)
// ---------------------------------------------------------------------------

export function saveOfflineSnapshot(path, data) {
  try {
    const key = CACHE_PREFIX + path;
    const payload = JSON.stringify({
      timestamp: Date.now(),
      data: data,
    });
    localStorage.setItem(key, payload);
  } catch (err) {
    // При превышении квоты localStorage очищаем старые снимки
    if (err && err.name === 'QuotaExceededError') {
      cleanOldSnapshots();
    }
  }
}

export function getOfflineSnapshot(path) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function cleanOldSnapshots() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    // Удаляем половину самых старых кэшей
    keysToRemove.slice(0, Math.ceil(keysToRemove.length / 2)).forEach((k) => {
      localStorage.removeItem(k);
    });
  } catch {}
}

// ---------------------------------------------------------------------------
// 2. Очередь оффлайн-действий (Offline Queue)
// ---------------------------------------------------------------------------

export function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    updateOfflineBanner();
  } catch (err) {
    console.warn('Failed to save offline queue:', err);
  }
}

export function enqueueOfflineAction({ url, method = 'POST', body = null, description = '' }) {
  const queue = getOfflineQueue();
  const idempotencyKey = generateUUID();
  const action = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    idempotencyKey,
    url,
    method,
    body: typeof body === 'object' && body !== null ? JSON.stringify(body) : body,
    description: description || `${method} ${url}`,
    createdAt: Date.now(),
  };

  queue.push(action);
  saveOfflineQueue(queue);
  console.log(`[Offline] Enqueued action: ${action.description} (key: ${idempotencyKey})`);
  return action;
}

export function removeOfflineAction(actionId) {
  const queue = getOfflineQueue().filter((item) => item.id !== actionId);
  saveOfflineQueue(queue);
}

export function clearOfflineQueue() {
  saveOfflineQueue([]);
}

// ---------------------------------------------------------------------------
// 3. Синхронизация очереди при восстановлении сети
// ---------------------------------------------------------------------------

let isSyncing = false;

export async function syncOfflineQueue(apiFn, onSynced = null) {
  if (isSyncing) return;
  const queue = getOfflineQueue();
  if (!queue || queue.length === 0) {
    updateOfflineBanner();
    return;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    updateOfflineBanner();
    return;
  }

  isSyncing = true;
  updateOfflineBanner(true);
  let syncedCount = 0;

  try {
    for (const action of [...queue]) {
      try {
        console.log(`[Offline Sync] Sending: ${action.description} with key ${action.idempotencyKey}`);
        await apiFn(action.url, {
          method: action.method,
          body: action.body,
          headers: {
            'X-Idempotency-Key': action.idempotencyKey,
          },
          _skipOfflineQueue: true,
        });

        removeOfflineAction(action.id);
        syncedCount++;
      } catch (err) {
        // Если статус 409 Conflict («уже отмечено») — действие уже применено на сервере
        if (err && err.status === 409) {
          console.log(`[Offline Sync] 409 Conflict treated as synced for ${action.description}`);
          removeOfflineAction(action.id);
          syncedCount++;
          continue;
        }

        // Если фатальная ошибка валидации (400, 404, 422) — убираем из очереди, чтобы не стопорить всё
        if (err && (err.status === 400 || err.status === 404 || err.status === 422)) {
          console.warn(`[Offline Sync] Permanent error for ${action.description}:`, err);
          removeOfflineAction(action.id);
          continue;
        }

        // Сетевая ошибка — прерываем цикл, повторим при следующем онлайне
        console.warn(`[Offline Sync] Network failed for ${action.description}, will retry later:`, err);
        break;
      }
    }
  } finally {
    isSyncing = false;
    updateOfflineBanner();
  }

  if (syncedCount > 0) {
    if (typeof onSynced === 'function') {
      onSynced(syncedCount);
    }
    window.dispatchEvent(new CustomEvent('miska:offline-synced', {
      detail: { count: syncedCount },
    }));
  }
}

// ---------------------------------------------------------------------------
// 4. Индикатор оффлайн-статуса в шапке экрана
// ---------------------------------------------------------------------------

export function updateOfflineBanner(syncing = false) {
  if (typeof document === 'undefined') return;

  let banner = document.getElementById('offline-bar');
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const queue = getOfflineQueue();
  const queueCount = queue.length;

  // Если всё онлайн и очередь пуста — скрываем плашку
  if (isOnline && queueCount === 0 && !syncing) {
    if (banner) banner.remove();
    document.body.classList.remove('has-offline-bar');
    return;
  }

  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'offline-bar';
    banner.className = 'offline-bar';
    document.body.prepend(banner);
  }
  document.body.classList.add('has-offline-bar');

  if (syncing) {
    banner.className = 'offline-bar offline-bar--syncing';
    banner.innerHTML = `🔄 <span>Синхронизация с сервером (${queueCount}…)</span>`;
  } else if (!isOnline) {
    banner.className = 'offline-bar';
    const queueText = queueCount > 0 ? ` · в очереди: ${queueCount}` : '';
    banner.innerHTML = `📶 <span>Оффлайн-режим${queueText}. Данные сохраняются локально.</span>`;
  } else if (queueCount > 0) {
    banner.className = 'offline-bar offline-bar--syncing';
    banner.style.cursor = 'pointer';
    banner.innerHTML = `⏳ <span>Ожидает отправки: ${queueCount} ${queueCount === 1 ? 'действие' : 'действия'} (нажмите для синхронизации)</span>`;
  }
}

// ---------------------------------------------------------------------------
// 5. Инициализация слушателей сети
// ---------------------------------------------------------------------------

export function initOfflineSync(apiFn, onSynced) {
  if (typeof window === 'undefined') return;

  window.addEventListener('online', () => {
    console.log('[Offline] Network restored (online)');
    updateOfflineBanner();
    syncOfflineQueue(apiFn, onSynced);
  });

  window.addEventListener('offline', () => {
    console.log('[Offline] Network lost (offline)');
    updateOfflineBanner();
  });

  document.addEventListener('click', (e) => {
    if (e.target && e.target.closest('#offline-bar')) {
      syncOfflineQueue(apiFn, onSynced);
    }
  });

  // Запуск при старте, если остались неотправленные действия
  setTimeout(() => {
    updateOfflineBanner();
    if (navigator.onLine && getOfflineQueue().length > 0) {
      syncOfflineQueue(apiFn, onSynced);
    }
  }, 1000);
}
