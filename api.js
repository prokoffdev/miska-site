import { state } from './state.js';
import { tg, bridge } from './bridge.js';
import {
  saveOfflineSnapshot,
  getOfflineSnapshot,
  enqueueOfflineAction,
  generateUUID,
} from './offline.js';

// ---------------------------------------------------------------------------
// Инфраструктура
// ---------------------------------------------------------------------------

export function authHeaders() {
  if (state.maxInitData) {
    return { 'X-Max-Init-Data': state.maxInitData };
  }
  if (state.initData) {
    return { 'X-Telegram-Init-Data': state.initData };
  }
  if (state.sessionToken) {
    return { 'Authorization': `Bearer ${state.sessionToken}` };
  }
  return {};
}

export function isStaticOnlyMode() {
  if (typeof window === 'undefined') return false;
  if (window.MISKA_API_BASE) return false;
  return Boolean(window.MISKA_STATIC_ONLY || window.location.hostname.endsWith('github.io'));
}

export async function authenticate() {
  // 1. Проверяем реферальный код в URL (?ref=code)
  const params = new URLSearchParams(window.location.search);
  const refCode = params.get('ref');
  if (refCode) {
    try {
      localStorage.setItem('miska_referral_code', refCode);
      if (!isStaticOnlyMode()) {
        fetch('/api/referral/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: refCode }),
        }).catch(() => {});
      }
    } catch (_) {}
  }

  // На статическом хостинге (GitHub Pages) без API сразу показываем витрину
  if (isStaticOnlyMode()) {
    return false;
  }

  // 2. Проверяем одноразовый auth-код в URL (?auth=123456)
  const authCode = params.get('auth');
  if (authCode) {
    try {
      const res = await fetch('/api/auth/web/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: authCode }),
      });
      if (res.ok) {
        const data = await res.json();
        bridge.setToken(data.token);
        state.sessionToken = data.token;
        state.user = data.user;
        params.delete('auth');
        const newSearch = params.toString();
        const cleanUrl = window.location.pathname + (newSearch ? `?${newSearch}` : '') + window.location.hash;
        window.history.replaceState({}, '', cleanUrl);
        return true;
      }
    } catch (e) {
      console.warn('Failed to verify URL auth code:', e);
    }
  }

  // 3. Внутри Telegram — используем Telegram.WebApp.initData
  const tgInitData = window.Telegram?.WebApp?.initData || tg?.initData;
  if (tgInitData) {
    state.initData = tgInitData;
    bridge.ready();
    return true;
  }

  // 4. Внутри МАКС — используем window.WebApp.initData
  if (!bridge.isTelegram && window.WebApp?.initData) {
    state.maxInitData = window.WebApp.initData;
    bridge.ready();
    return true;
  }

  // 3. Сохранённый токен веб-сессии (PWA / браузер)
  const savedToken = bridge.getToken();
  if (savedToken) {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { 'Authorization': `Bearer ${savedToken}` },
      });
      if (res.ok) {
        state.sessionToken = savedToken;
        state.user = await res.json();
        return true;
      }
      bridge.clearToken();
    } catch {
      state.sessionToken = savedToken;
      return true;
    }
  }

  // 4. Dev-режим (если включен на сервере; на статическом хостинге пропускаем)
  if (!isStaticOnlyMode()) {
    try {
      const response = await fetch('/api/dev/init-data');
      if (response.ok) {
        state.initData = (await response.json()).init_data;
        state.isDev = true;
        return true;
      }
    } catch {}
  }

  // 5. Не авторизован — требуется показать экран входа
  return false;
}

export async function api(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const method = (options.method || 'GET').toUpperCase();
  const isRead = method === 'GET';

  const headers = {
    ...(isForm ? {} : { 'Content-Type': 'application/json' }),
    ...authHeaders(),
    ...(options.headers || {}),
  };

  // Для мутаций гарантируем ключ идемпотентности
  if (!isRead && !headers['X-Idempotency-Key'] && !isForm) {
    headers['X-Idempotency-Key'] = generateUUID();
  }

  // Если оффлайн и это чтение — сразу пробуем отдать из кэша
  if (isRead && typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = getOfflineSnapshot(path);
    if (cached !== null) {
      return cached;
    }
  }

  // Если оффлайн и это мутация — сразу ставим в очередь (если не запрещено)
  if (!isRead && typeof navigator !== 'undefined' && !navigator.onLine && !options._skipOfflineQueue && options.allowOffline !== false) {
    const queued = enqueueOfflineAction({
      url: path,
      method: options.method || 'POST',
      body: options.body,
      description: options.description,
    });
    return { _offline: true, actionId: queued.id };
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      headers,
    });
  } catch (netErr) {
    // Сетевой сбой (пропал интернет / таймаут)
    if (isRead) {
      const cached = getOfflineSnapshot(path);
      if (cached !== null) {
        console.log(`[Offline] Network failed, serving cached snapshot: ${path}`);
        return cached;
      }
    } else if (!options._skipOfflineQueue && options.allowOffline !== false) {
      const queued = enqueueOfflineAction({
        url: path,
        method: options.method || 'POST',
        body: options.body,
        description: options.description,
      });
      return { _offline: true, actionId: queued.id };
    }
    throw netErr;
  }

  if (response.status === 204) return null;

  if (response.status === 401 && state.sessionToken && path !== '/auth/web/logout') {
    try {
      localStorage.setItem('miska_logout_reason', 'evicted');
    } catch (_) {}
    bridge.clearToken();
    state.sessionToken = null;
    window.location.reload();
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(errorMessage(body, response.status), response.status);
  }

  // Сохраняем успешный снимок для оффлайн-доступа
  if (isRead && response.status === 200) {
    saveOfflineSnapshot(path, body);
  }

  return body;
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export function errorMessage(body, status) {
  const detail = body?.detail;
  if (typeof detail === 'string') return detail;
  // ошибки валидации pydantic приходят списком объектов
  if (Array.isArray(detail) && detail.length) {
    return detail.map((item) => item.msg).join('; ');
  }
  return `Ошибка ${status}`;
}

export async function apiBlob(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...authHeaders(),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(errorMessage(body, response.status), response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  let filename = 'export';
  const match = disposition.match(/filename\*?=['"]?(?:UTF-8'')?([^;"\n]+)['"]?/i);
  if (match && match[1]) {
    try {
      filename = decodeURIComponent(match[1].trim());
    } catch (_) {
      filename = match[1].trim();
    }
  }
  return { blob, filename };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

// Потоковый POST для SSE-эндпоинтов.
export async function apiStream(path, options = {}, onEvent = () => {}) {
  const response = await fetch(`/api${path}`, {
    method: options.method || 'POST',
    body: options.body,
    signal: options.signal,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
      ...authHeaders(),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(errorMessage(body, response.status), response.status);
  }
  if (!response.body) throw new Error('Поток ответа недоступен в этом браузере');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName = 'message';
  let dataLines = [];

  function dispatch() {
    if (!dataLines.length) return;
    const raw = dataLines.join('\n');
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error('Помощник вернул некорректный поток данных');
    }
    onEvent(eventName, data);
    eventName = 'message';
    dataLines = [];
  }

  function consumeLine(line) {
    if (line === '') {
      dispatch();
      return;
    }
    if (line.startsWith(':')) return;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim() || 'message';
      return;
    }
    if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }

  while (true) {
    const { value, done } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const line of lines) consumeLine(line);
    }
    if (done) break;
  }
  if (buffer) consumeLine(buffer);
  dispatch();
}
