/*
  Mini App «Миска».

  Без сборщика и фреймворка: приложение состоит из восьми экранов и одного
  источника данных, а npm-пайплайн ради этого добавил бы шаг сборки к каждому
  деплою. Один FastAPI-процесс отдаёт и API, и эти файлы — значит нет ни CORS,
  ни второго хостинга.

  Разделение с чатом остаётся тем, что заложено в проекте: сюда человек
  приходит сам, чтобы заполнить данные и посмотреть динамику; напоминания и
  реакция на них в одно касание остаются сообщениями бота.
*/

import { authenticate, api } from './api.js';
import { tg, bridge, showError, render, toast } from './ui.js';
import { initOfflineSync } from './offline.js';
import { restoreActivePet, setActivePet } from './active-pet.js';
import { go, back, goTab } from './nav.js';
import { state } from './state.js';
import { installTabRoots } from './tab-roots.js?v=20261027_02';
import { applyAccentTheme } from './theme.js';
import { startEngagementLoop } from './engagement.js?v=20261007_09';
import { screenWebAuth } from './screens/auth.js';
import { screenWeight } from './screens/weight.js';
import { screenStats } from './screens/stats.js?v=20261007_09';
import { screenAnalysis } from './screens/analysis.js';
import { screenChat } from './screens/chat.js';
import { screenWater } from './screens/water.js?v=20261007_09';
import { screenSchedule } from './screens/schedule.js';
import { screenTreats } from './screens/treats.js';
import { screenFamilyAccept } from './screens/family-accept.js?v=20261007_10';
import { screenBillingResult, screenBillingWaiting } from './screens/billing.js';
import { screenSubscription } from './screens/more/subscription.js';

// ---------------------------------------------------------------------------
// Старт
// ---------------------------------------------------------------------------

function applyTheme() {
  const scheme = bridge.getColorScheme();
  document.documentElement.dataset.theme = scheme;
  const bg = scheme === 'dark' ? '#121417' : '#F4F6FA';
  if (typeof tg?.setHeaderColor === 'function') tg.setHeaderColor(bg);
  if (typeof tg?.setBackgroundColor === 'function') tg.setBackgroundColor(bg);
  if (typeof tg?.setBottomBarColor === 'function') tg.setBottomBarColor(bg);
  applyAccentTheme();
}

function extractStartParam() {
  const tgUnsafe = window.Telegram?.WebApp?.initDataUnsafe || tg?.initDataUnsafe;
  if (tgUnsafe?.start_param) {
    return tgUnsafe.start_param;
  }
  if (window.WebApp?.initDataUnsafe?.start_param) {
    return window.WebApp.initDataUnsafe.start_param;
  }

  try {
    const sp = new URLSearchParams(window.location.search);
    const qParam = sp.get('tgWebAppStartParam') || sp.get('startapp') || sp.get('start_param') || sp.get('start') || sp.get('screen');
    if (qParam) return qParam;
  } catch (_) {}

  try {
    const rawHash = (window.location.hash || '').replace(/^#/, '');
    if (rawHash) {
      const hp = new URLSearchParams(rawHash);
      const hParam = hp.get('tgWebAppStartParam') || hp.get('startapp') || hp.get('start_param') || hp.get('start') || hp.get('screen');
      if (hParam) return hParam;

      const tgWebAppData = hp.get('tgWebAppData');
      if (tgWebAppData) {
        try {
          const dp = new URLSearchParams(tgWebAppData);
          const dParam = dp.get('start_param') || dp.get('tgWebAppStartParam') || dp.get('startapp') || dp.get('start') || dp.get('screen');
          if (dParam) return dParam;
        } catch (_) {}
        try {
          const dp = new URLSearchParams(decodeURIComponent(tgWebAppData));
          const dParam = dp.get('start_param') || dp.get('tgWebAppStartParam') || dp.get('startapp') || dp.get('start') || dp.get('screen');
          if (dParam) return dParam;
        } catch (_) {}
      }
    }
  } catch (_) {}

  try {
    const fullHref = window.location.href || '';
    const m = /(?:startapp|start_param|tgWebAppStartParam|start)=([A-Za-z0-9_-]+)/i.exec(fullHref);
    if (m && m[1]) return m[1];
    const fam = /(family_[A-Za-z0-9_-]+)/i.exec(fullHref);
    if (fam && fam[1]) return fam[1];
  } catch (_) {}

  try {
    const saved = sessionStorage.getItem('miska_start_param');
    if (saved) return saved;
  } catch (_) {}

  return null;
}

function initKeyboardHandling() {
  const isTextInput = (target) => {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName.toLowerCase();
    if (tag === 'textarea' || target.isContentEditable) return true;
    if (tag === 'input') {
      const type = (target.type || 'text').toLowerCase();
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image'].includes(type);
    }
    return false;
  };

  let blurTimer = null;

  const setOpen = (open) => {
    if (blurTimer) clearTimeout(blurTimer);
    if (open) {
      document.body.classList.add('keyboard-open');
      document.documentElement.classList.add('keyboard-open');
    } else {
      blurTimer = setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
          document.body.classList.remove('keyboard-open');
          document.documentElement.classList.remove('keyboard-open');
        }
      }, 120);
    }
  };

  document.addEventListener('focusin', (e) => {
    if (isTextInput(e.target)) {
      setOpen(true);
      setTimeout(() => {
        try {
          e.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (_) {}
      }, 250);
    }
  }, { passive: true });

  document.addEventListener('focusout', (e) => {
    if (isTextInput(e.target)) {
      setOpen(false);
    }
  }, { passive: true });

  if (window.visualViewport) {
    const onVpChange = () => {
      const vp = window.visualViewport;
      const winH = window.innerHeight || document.documentElement.clientHeight;
      const isShrunk = (winH - vp.height) > 120;
      if (isShrunk) {
        setOpen(true);
      } else if (!isTextInput(document.activeElement)) {
        setOpen(false);
      }
    };
    window.visualViewport.addEventListener('resize', onVpChange);
  }
}

async function main() {
  initKeyboardHandling();
  const earlyParam = extractStartParam();
  if (earlyParam) {
    try { sessionStorage.setItem('miska_start_param', earlyParam); } catch (_) {}
  }

  try {
    tg?.ready();
    tg?.expand();
    if (typeof tg?.disableVerticalSwipes === 'function') {
      tg.disableVerticalSwipes();
    }
  } catch (err) {
    console.warn('Early Telegram WebApp init ignored:', err);
  }

  try {
    bridge.onBack(() => back());
    bridge.onThemeChange(applyTheme);
    applyTheme();
  } catch (err) {
    console.warn('Theme/Back bridge init ignored:', err);
  }

  let authenticated = false;
  try {
    authenticated = await authenticate();
  } catch (error) {
    showError(error);
    return;
  }

  if (!authenticated) {
    document.body.classList.add('landing-mode');
    const authView = screenWebAuth({
      onSuccess: () => {
        document.body.classList.remove('landing-mode');
        main();
      },
    });
    render([authView], { isAuth: true });
    const tabbar = document.getElementById('tabbar');
    if (tabbar) tabbar.replaceChildren();
    return;
  }

  bridge.registerServiceWorker();

  // Глобальный тактильный отклик при нажатии на любые интерактивные элементы
  let lastTapHaptic = 0;
  document.addEventListener('pointerdown', (e) => {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;
    const clickable = target.closest(
      'button, [role="button"], .tabbar__item, .btn-primary, .btn-secondary, ' +
      '.btn-inline, .choice-card, .radio-pill, .day-cell, .chip, .card-action, .quick-action'
    );
    if (clickable) {
      const now = Date.now();
      if (now - lastTapHaptic > 100) {
        lastTapHaptic = now;
        bridge.haptic('medium');
      }
    }
  }, { passive: true });

  initOfflineSync(api, (syncedCount) => {
    toast(`✅ Синхронизировано: ${syncedCount} ${syncedCount === 1 ? 'действие отправлено' : 'действия отправлено'}`);
    if (state.activeTab === 'today') {
      goTab('today');
    }
  });

  try {
    state.pets = await api('/pets');
  } catch (error) {
    showError(error);
    return;
  }
  restoreActivePet();

  // При переходе по ссылке из уведомления (?pet=123) переключаем активного питомца
  const searchParams = new URLSearchParams(location.search);
  const petParam = searchParams.get('pet');
  if (petParam && state.pets.some((p) => p.id === Number(petParam))) {
    setActivePet(Number(petParam));
  }

  // Слушаем события от Service Worker (например, когда пользователь нажал «Покормил» в уведомлении)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'MISKA_FEEDING_ACTION_DONE') {
        if (state.activeTab === 'today') {
          goTab('today').catch(() => {});
        }
      } else if (msg.type === 'MISKA_OPEN_FEEDING') {
        if (msg.petId && state.pets.some((p) => p.id === Number(msg.petId))) {
          setActivePet(Number(msg.petId));
        }
        goTab('today').catch(() => {});
      }
    });
  }

  startEngagementLoop();

  // Корень каждой вкладки. Стеки живут отдельно, поэтому заполняем все три
  // сразу: переключение вкладки не должно уметь попасть в пустоту.
  installTabRoots();

  // Открытие конкретного экрана по ссылке:
  // t.me/bot/app?startapp=weight_12    -> сразу форма веса нужного питомца
  // t.me/bot/app?startapp=chat_12      -> чат с помощником выбранного питомца
  // t.me/bot/app?startapp=water_12     -> учёт воды выбранного питомца
  // t.me/bot/app?startapp=schedule_12  -> расписание питомца
  // t.me/bot/app?startapp=analysis_12  -> анализ питомца за период
  const param = extractStartParam();
  if (param) {
    try { sessionStorage.removeItem('miska_start_param'); } catch (_) {}
  }

  // Открыли по ссылке из уведомления — отмечаем нажатие для метрик. Не ждём
  // ответа и не показываем ошибок: метрика не должна мешать открыть экран.
  const notificationKey = new URLSearchParams(location.search).get('n');
  if (notificationKey) {
    api('/notifications/opened', { method: 'POST', body: JSON.stringify({ key: notificationKey }) }).catch(() => {});
  }

  if (param === 'admin-billing') {
    const { screenAdminBilling } = await import('./screens/admin-billing.js');
    await go(() => screenAdminBilling());
    return;
  }

  if (param === 'admin-metrics') {
    const { screenAdminMetrics } = await import('./screens/admin-metrics.js?v=20261007_10');
    await go(() => screenAdminMetrics());
    return;
  }

  if (param === 'billing') {
    await go(() => screenSubscription());
    return;
  }

  if (param === 'calc' || param === 'calculator' || location.hash === '#calc') {
    const { screenPetForm } = await import('./screens/pet-form.js?v=20261014_02');
    await go(() => screenPetForm(null, { isCalculatorMode: true }));
    return;
  }

  if (param === 'referral' || param === 'ref') {
    state.activeTab = 'more';
    const { screenFriends } = await import('./screens/friends.js?v=20261007_10');
    await go(() => screenFriends());
    return;
  }

  const refCodeParam = (new URLSearchParams(location.search).get('ref')) || (/^ref_(.+)$/.exec(param || '')?.[1]);
  if (refCodeParam) {
    state.activeTab = 'more';
    try {
      const res = await api('/friends/accept', {
        method: 'POST',
        body: JSON.stringify({ code: refCodeParam }),
      });
      toast(`🎉 ${res.first_name} теперь в вашем клубе друзей! (+21 день Premium)`);
      haptic('success');
    } catch (_) {}
    const { screenFriends } = await import('./screens/friends.js?v=20261007_10');
    await go(() => screenFriends());
    return;
  }

  if (param === 'morning-summary') {
    try { sessionStorage.removeItem('dismiss_morning_summary'); } catch (_) {}
    state.activeTab = 'today';
    await goTab('today');
    return;
  }

  const screenParam = new URLSearchParams(location.search).get('screen');
  if (screenParam === 'billing-success' || screenParam === 'billing-result' || screenParam === 'billing-waiting') {
    await go(() => screenBillingWaiting());
    return;
  }
  if (screenParam === 'billing-failed') {
    await go(() => screenBillingWaiting());
    return;
  }

  if (param === 'admin-ai') {
    const { screenAdminAI } = await import('./screens/admin-ai.js');
    await go(() => screenAdminAI());
    return;
  }

  const familyMatch = /^family_(.+)$/.exec(param || '');
  if (familyMatch) {
    await go(() => screenFamilyAccept(familyMatch[1]));
    return;
  }

  const friendParam = (new URLSearchParams(location.search).get('friend')) || (/^friend_(.+)$/.exec(param || '')?.[1]);
  if (friendParam) {
    state.activeTab = 'more';
    try {
      const res = await api('/friends/accept', {
        method: 'POST',
        body: JSON.stringify({ code: friendParam }),
      });
      toast(`🎉 ${res.first_name} теперь в вашем клубе друзей!`);
      haptic('success');
    } catch (e) {
      toast(e.message || 'Ошибка добавления в друзья');
    }
    const { screenFriends } = await import('./screens/friends.js?v=20261007_10');
    await go(() => screenFriends());
    return;
  }

  if (param === 'friends') {
    state.activeTab = 'more';
    const { screenFriends } = await import('./screens/friends.js?v=20261007_10');
    await go(() => screenFriends());
    return;
  }

  const friendPetMatch = /^friend_pet_(\d+)$/.exec(param || '');
  if (friendPetMatch) {
    state.activeTab = 'more';
    const { screenFriendPet } = await import('./screens/friend-pet.js?v=20261007_12');
    await go(() => screenFriendPet(Number(friendPetMatch[1])));
    return;
  }

  const memoMatch = /^memo_(\d+)$/.exec(param || '') || /^#memo_(\d+)$/.exec(location.hash || '');
  if (memoMatch) {
    const { screenSitterMemoView } = await import('./components/sitter-memo.js?v=20261014_02');
    await go(() => screenSitterMemoView(Number(memoMatch[1])));
    return;
  }

  const match = /^(weight|stats|chat|water|schedule|analysis|treats)_(\d+)$/.exec(param || '');
  if (match) {
    const [, screen, petId] = match;
    // Экраны относятся к конкретному питомцу, поэтому уходят в стек
    // вкладки «Питомец» (статистика и анализ — «Статистика»), поверх её корня.
    state.activeTab = screen === 'stats' || screen === 'analysis' ? 'stats' : 'pet';
    await go(() => (
      screen === 'weight'
        ? screenWeight(Number(petId))
        : screen === 'stats'
          ? screenStats(Number(petId))
          : screen === 'analysis'
            ? screenAnalysis(Number(petId))
            : screen === 'water'
              ? screenWater(Number(petId))
              : screen === 'schedule'
                ? screenSchedule(Number(petId))
                : screen === 'treats'
                  ? screenTreats(Number(petId))
                  : screenChat(Number(petId))
    ));
    return;
  }

  await goTab('today');
}

main().catch((err) => {
  console.error('Fatal unhandled error in main():', err);
  showError(err);
});

