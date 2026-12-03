/*
  Инструкция и баннер установки PWA на экран «Домой» (iOS / Android).
*/

import { bridge } from './bridge.js';
import { el, toast, haptic } from './ui.js';
import { isIOS, isAndroid, getPushStatus, subscribeToPush } from './push.js';

let deferredInstallPrompt = null;

// Перехватываем стандартное событие Chrome / Android
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  window.dispatchEvent(new CustomEvent('miska:install-ready'));
});

/** Открывает модальное окно с подробной наглядной инструкцией. */
export function openInstallGuideSheet() {
  haptic();
  const ios = isIOS();

  const iosContent = `
    <div class="install-steps">
      <div class="install-step">
        <span class="install-step__num">1</span>
        <div class="install-step__text">
          <strong>Нажмите кнопку «Поделиться»</strong>
          <span class="muted small">В нижней панели Safari найдите иконку квадрата со стрелкой <b style="font-size:16px;">⎋</b></span>
        </div>
      </div>

      <div class="install-step">
        <span class="install-step__num">2</span>
        <div class="install-step__text">
          <strong>Выберите «На экран “Домой”»</strong>
          <span class="muted small">Прокрутите список действий вниз и нажмите <b style="font-size:16px;">⊞</b> На экран «Домой»</span>
        </div>
      </div>

      <div class="install-step">
        <span class="install-step__num">3</span>
        <div class="install-step__text">
          <strong>Подтвердите добавление</strong>
          <span class="muted small">В правом верхнем углу нажмите <b>«Добавить»</b></span>
        </div>
      </div>

      <div class="install-step">
        <span class="install-step__num">4</span>
        <div class="install-step__text">
          <strong>Откройте Миску с экрана телефона</strong>
          <span class="muted small">Запустите приложение с домашнего экрана и разрешите уведомления, чтобы вовремя получать напоминания 🐾</span>
        </div>
      </div>
    </div>
  `;

  const androidContent = `
    <div class="install-steps">
      ${deferredInstallPrompt ? `
        <button type="button" class="btn-primary install-one-click" style="margin-bottom:12px;">
          📲 Установить в один клик
        </button>
      ` : ''}

      <div class="install-step">
        <span class="install-step__num">1</span>
        <div class="install-step__text">
          <strong>Откройте меню браузера</strong>
          <span class="muted small">Нажмите значок трёх точек <b>⋮</b> в верхнем правом углу Chrome или Яндекс.Браузера</span>
        </div>
      </div>

      <div class="install-step">
        <span class="install-step__num">2</span>
        <div class="install-step__text">
          <strong>Выберите установку</strong>
          <span class="muted small">Нажмите <b>«Установить приложение»</b> или <b>«Добавить на главный экран»</b></span>
        </div>
      </div>

      <div class="install-step">
        <span class="install-step__num">3</span>
        <div class="install-step__text">
          <strong>Готово!</strong>
          <span class="muted small">Миска появится среди ваших приложений на экране. Откройте её и включите уведомления 🐾</span>
        </div>
      </div>
    </div>
  `;

  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card sheet__card--scroll">
        <div class="row" style="margin-bottom:4px;">
          <h2 style="font-size:18px; margin:0;">📲 Установить на экран «Домой»</h2>
          <button class="btn-inline" data-close style="padding:4px 8px; font-size:18px;">✕</button>
        </div>
        <p class="field-hint" style="margin:0 0 14px;">
          ${ios ? 'Для быстрого входа и пуш-уведомлений на iPhone:' : 'Для быстрого входа и пуш-уведомлений на Android:'}
        </p>

        ${ios ? iosContent : androidContent}

        <button class="btn-secondary" data-close style="margin-top:12px;">Понятно</button>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.addEventListener('touchmove', (event) => {
    if (!event.target.closest('.sheet__card--scroll')) {
      event.preventDefault();
    }
  }, { passive: false });

  sheet.onclick = (e) => {
    if (e.target === sheet || e.target.closest('[data-close]')) close();
  };

  const oneClickBtn = sheet.querySelector('.install-one-click');
  if (oneClickBtn) {
    oneClickBtn.onclick = async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          close();
          toast('Установка начата!');
        }
        deferredInstallPrompt = null;
      }
    };
  }

  document.body.classList.add('sheet-open');
  document.body.append(sheet);
}

/** Создает баннер с предложением установить приложение (для браузеров). */
export function createInstallBanner() {
  if (bridge.isStandalone || bridge.isMessenger || bridge.isMax || bridge.isTelegram) {
    return null;
  }

  const dismissedKey = 'miska_install_banner_dismissed_at';
  let dismissed = null;
  try {
    dismissed = localStorage.getItem(dismissedKey);
  } catch {}
  if (dismissed && Date.now() - Number(dismissed) < 7 * 86400 * 1000) {
    return null; // не беспокоим 7 дней после закрытия
  }

  const banner = el(`
    <div class="pwa-install-banner">
      <div class="pwa-install-banner__content">
        <span class="pwa-install-banner__icon">📲</span>
        <div class="pwa-install-banner__info">
          <strong>Установите Миску на телефон</strong>
          <span class="small muted">Быстрый доступ и пуш-уведомления</span>
        </div>
      </div>
      <div class="pwa-install-banner__actions">
        <button type="button" class="btn-inline btn-primary" data-install style="padding:6px 12px; font-size:13px;">Как установить</button>
        <button type="button" class="btn-ghost" data-dismiss style="padding:4px 8px; font-size:16px;">✕</button>
      </div>
    </div>
  `);

  banner.querySelector('[data-install]').onclick = () => {
    openInstallGuideSheet();
  };

  banner.querySelector('[data-dismiss]').onclick = () => {
    try {
      localStorage.setItem(dismissedKey, String(Date.now()));
    } catch {}
    banner.remove();
  };

  return banner;
}

/** Создает баннер с запросом разрешения уведомлений (в установленном PWA). */
export async function createPwaPushPrompt() {
  if (!bridge.isStandalone || bridge.isMessenger || bridge.isMax || bridge.isTelegram) {
    return null;
  }

  try {
    const status = await getPushStatus();
    if (!status.supported || status.permission === 'granted' || status.permission === 'denied') {
      return null;
    }
  } catch {
    return null;
  }

  const dismissedKey = 'miska_pwa_push_dismissed_at';
  let dismissed = null;
  try {
    dismissed = localStorage.getItem(dismissedKey);
  } catch {}
  if (dismissed && Date.now() - Number(dismissed) < 3 * 86400 * 1000) {
    return null;
  }

  const banner = el(`
    <div class="pwa-push-prompt">
      <div class="pwa-push-prompt__icon">🔔</div>
      <div class="pwa-push-prompt__text">
        <strong>Включите уведомления</strong>
        <span class="small muted">Миска вовремя напомнит покормить питомца и пришлёт утреннюю сводку</span>
      </div>
      <div class="pwa-push-prompt__actions">
        <button type="button" class="btn-inline btn-primary" data-allow style="padding:6px 12px; font-size:13px;">Включить</button>
        <button type="button" class="btn-inline" data-later style="padding:6px 8px; font-size:13px;">Позже</button>
      </div>
    </div>
  `);

  banner.querySelector('[data-allow]').onclick = async () => {
    try {
      banner.remove();
      await subscribeToPush();
      toast('🔔 Уведомления включены!');
    } catch (err) {
      toast(err.message || 'Не удалось включить уведомления');
    }
  };

  banner.querySelector('[data-later]').onclick = () => {
    try {
      localStorage.setItem(dismissedKey, String(Date.now()));
    } catch {}
    banner.remove();
  };

  return banner;
}
