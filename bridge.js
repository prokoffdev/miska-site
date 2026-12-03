/*
  Платформенный мост (Platform Bridge).

  Обеспечивает работу приложения в любых средах:
  - Внутри Telegram (Telegram WebApp API)
  - Как установленное PWA (Standalone Web App)
  - В обычном браузере (Safari, Chrome, Яндекс.Браузер)
*/

import { state } from './state.js';

export const max = window.WebApp;
export const tg = window.Telegram?.WebApp;

export const bridge = {
  get isMax() {
    if (this._isMax !== undefined) return this._isMax;
    if (this.isTelegram) {
      this._isMax = false;
      return false;
    }
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('platform') === 'max' || sp.has('max')) {
        sessionStorage.setItem('miska_platform', 'max');
        this._isMax = true;
        return true;
      }
      if (sessionStorage.getItem('miska_platform') === 'max') {
        this._isMax = true;
        return true;
      }
    } catch {}

    const hasSdk = Boolean(
      window.WebApp?.initData ||
      state?.maxInitData
    );
    if (hasSdk) {
      try { sessionStorage.setItem('miska_platform', 'max'); } catch {}
      this._isMax = true;
      return true;
    }

    return false;
  },

  get isTelegram() {
    return Boolean(
      (typeof window !== 'undefined' && window.TelegramWebviewProxy !== undefined) ||
      (window.Telegram?.WebApp && window.Telegram.WebApp.platform && window.Telegram.WebApp.platform !== 'unknown') ||
      window.Telegram?.WebApp?.initData ||
      tg?.initData ||
      state?.initData ||
      (typeof location !== 'undefined' && (location.hash.includes('tgWebAppData') || location.search.includes('tgWebApp')))
    );
  },

  get isMessenger() {
    return Boolean(this.isMax || this.isTelegram);
  },

  get isStandalone() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  },

  get platform() {
    if (this.isMax) return 'max';
    if (this.isTelegram) return 'telegram';
    if (this.isStandalone) return 'pwa';
    return 'browser';
  },

  // Сессионный токен для авторизации вне Telegram
  getToken() {
    try {
      return localStorage.getItem('miska_session_token') || null;
    } catch {
      return null;
    }
  },

  setToken(token) {
    try {
      if (token) localStorage.setItem('miska_session_token', token);
      else localStorage.removeItem('miska_session_token');
    } catch {
      // игнорируем ошибку приватного режима
    }
  },

  clearToken() {
    this.setToken(null);
  },

  // Сигнал готовности приложения мессенджеру (скрывает скелетон загрузки)
  ready() {
    if (this.isTelegram && (tg?.ready || window.Telegram?.WebApp?.ready)) {
      try { (tg?.ready || window.Telegram?.WebApp?.ready)(); } catch {}
    } else if (window.WebApp?.ready) {
      try { window.WebApp.ready(); } catch {}
    }
    if (tg?.ready) {
      try { tg.ready(); } catch {}
    }
  },

  // Вибрация / тактильный отклик (Telegram WebApp, MAX WebApp, PWA)
  haptic(type = 'medium') {
    // 1. Telegram WebApp HapticFeedback (прямой безусловный вызов при наличии Telegram SDK)
    const tgApp = window.Telegram?.WebApp || tg;
    const tgHf = tgApp?.HapticFeedback;
    let tgDone = false;
    if (tgHf) {
      try {
        if (type === 'selection') {
          // На iOS Telegram UISelectionFeedbackGenerator практически неощутим.
          // Вызываем impactOccurred('light') или selectionChanged()
          if (typeof tgHf.impactOccurred === 'function') {
            tgHf.impactOccurred('light');
            tgDone = true;
          } else if (typeof tgHf.selectionChanged === 'function') {
            tgHf.selectionChanged();
            tgDone = true;
          }
        } else if (type === 'light' || type === 'soft') {
          // 'light'/'soft' в Telegram iOS на реальном устройстве едва заметны (особенно в чехле/беззвучном режиме).
          // 'medium' даёт отчётливый, приятный тактильный клик нативных кнопок iOS.
          if (typeof tgHf.impactOccurred === 'function') {
            tgHf.impactOccurred('medium');
            tgDone = true;
          }
        } else if (['success', 'warning', 'error'].includes(type)) {
          if (typeof tgHf.notificationOccurred === 'function') {
            tgHf.notificationOccurred(type);
            tgDone = true;
          } else if (typeof tgHf.impactOccurred === 'function') {
            tgHf.impactOccurred('medium');
            tgDone = true;
          }
        } else if (typeof tgHf.impactOccurred === 'function') {
          const valid = ['light', 'medium', 'heavy', 'rigid', 'soft'];
          const style = valid.includes(type) ? type : 'medium';
          tgHf.impactOccurred(style);
          tgDone = true;
        }
      } catch (err) {
        console.warn('Telegram HapticFeedback error:', err);
      }
    }

    // 1b. Нативный TelegramWebviewProxy при наличии
    if (!tgDone && typeof window !== 'undefined' && window.TelegramWebviewProxy?.postEvent) {
      try {
        let params;
        if (['success', 'warning', 'error'].includes(type)) {
          params = { type: 'notification', notification_type: type };
        } else {
          const valid = ['light', 'medium', 'heavy', 'rigid', 'soft'];
          const style = valid.includes(type) ? type : (type === 'heavy' ? 'heavy' : (type === 'selection' ? 'light' : 'medium'));
          params = { type: 'impact', impact_style: style };
        }
        window.TelegramWebviewProxy.postEvent('web_app_trigger_haptic_feedback', JSON.stringify(params));
        tgDone = true;
      } catch (_) {}
    }

    // 2. MAX WebApp HapticFeedback (только если мы в MAX)
    if (this.isMax && window.WebApp?.HapticFeedback && window.WebApp.HapticFeedback !== tgHf) {
      try {
        const maxHf = window.WebApp.HapticFeedback;
        if (type === 'selection' && typeof maxHf.selectionChanged === 'function') {
          maxHf.selectionChanged();
        } else if (['success', 'warning', 'error'].includes(type) && typeof maxHf.notificationOccurred === 'function') {
          maxHf.notificationOccurred(type);
        } else if (typeof maxHf.impactOccurred === 'function') {
          const valid = ['light', 'medium', 'heavy', 'rigid', 'soft'];
          const style = valid.includes(type) ? type : 'medium';
          maxHf.impactOccurred(style);
        }
      } catch (_) {}
    }

    // 3. Fallback на Web Vibration API (Android Chrome, PWA)
    if (typeof navigator?.vibrate === 'function') {
      let pattern = 20;
      if (type === 'selection') pattern = 10;
      else if (type === 'soft' || type === 'light') pattern = 15;
      else if (type === 'medium') pattern = 25;
      else if (type === 'heavy') pattern = 40;
      else if (type === 'success') pattern = [20, 50, 30];
      else if (type === 'warning') pattern = [30, 50, 30];
      else if (type === 'error') pattern = [40, 50, 40, 50, 40];
      try { navigator.vibrate(pattern); } catch (_) {}
    }
  },

  // Нативный диалог подтверждения
  confirm(message) {
    return new Promise((resolve) => {
      if (this.isTelegram && (tg?.showConfirm || window.Telegram?.WebApp?.showConfirm)) {
        (tg?.showConfirm || window.Telegram?.WebApp?.showConfirm)(message, resolve);
      } else if (window.WebApp?.showConfirm) {
        window.WebApp.showConfirm(message, resolve);
      } else if (tg?.showConfirm) {
        tg.showConfirm(message, resolve);
      } else {
        resolve(window.confirm(message));
      }
    });
  },

  // Управление кнопкой «Назад»
  _backListeners: [],
  onBack(handler) {
    this._backListeners.push(handler);
    if (window.WebApp?.BackButton) {
      window.WebApp.BackButton.onClick(handler);
    }
    if (tg?.BackButton) {
      tg.BackButton.onClick(handler);
    }
  },

  triggerBack() {
    for (const handler of this._backListeners) {
      try { handler(); } catch (err) { console.error(err); }
    }
  },

  setBackButtonVisible(visible) {
    if (window.WebApp?.BackButton) {
      if (visible) window.WebApp.BackButton.show();
      else window.WebApp.BackButton.hide();
    }
    if (tg?.BackButton) {
      if (visible) tg.BackButton.show();
      else tg.BackButton.hide();
    }
    // Оповещаем UI для отображения собственной кнопки «Назад» в браузере
    window.dispatchEvent(
      new CustomEvent('miska:back-visibility', { detail: { visible } })
    );
  },

  // Цветовая тема
  getColorScheme() {
    if (this.isMax && window.WebApp?.colorScheme) {
      return window.WebApp.colorScheme;
    }
    if (this.isTelegram && tg?.colorScheme) {
      return tg.colorScheme;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  },

  onThemeChange(callback) {
    if (this.isTelegram && tg?.onEvent) {
      tg.onEvent('themeChanged', callback);
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    if (media?.addEventListener) {
      media.addEventListener('change', callback);
    }
  },

  // Открытие внешних ссылок
  openLink(url) {
    if (this.isMax && window.WebApp?.openLink) {
      try {
        window.WebApp.openLink(url);
        return;
      } catch (err) {
        console.warn('MAX WebApp.openLink failed:', err);
      }
    }
    if (this.isTelegram && tg?.openTelegramLink && url.includes('t.me/')) {
      tg.openTelegramLink(url);
      return;
    }
    if (this.isTelegram && tg?.openLink) {
      tg.openLink(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  // Регистрация Service Worker для PWA (только вне Telegram/MAX)
  async registerServiceWorker() {
    if (this.isMessenger) {
      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            await reg.unregister();
          }
        } catch {}
      }
      return null;
    }
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js');
        return reg;
      } catch (err) {
        console.warn('ServiceWorker registration failed:', err);
      }
    }
    return null;
  },
};

if (typeof window !== 'undefined') {
  window.bridge = bridge;
}
