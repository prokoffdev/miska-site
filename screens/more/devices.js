/*
  Экран «Устройства и активные сеансы» (в стиле Telegram).
  Позволяет видеть все подключенные устройства и удалённо завершать сеансы.
*/

import { api } from '../../api.js';
import { bridge } from '../../bridge.js';
import { el, render, toast, escape, backLink, confirmAction, haptic } from '../../ui.js';
import { go } from '../../nav.js';
import { screenBilling } from '../billing.js';
import { groupTitle } from '../../components/rows.js';

const MONTH_NAMES = [
  'янв.', 'февр.', 'марта', 'апр.', 'мая', 'июня',
  'июля', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'
];

function formatRelativeTime(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  const now = new Date();
  const diffSec = Math.floor((now - date) / 1000);

  if (diffSec < 120) return 'в сети';
  if (diffSec < 3600) {
    const mins = Math.max(1, Math.floor(diffSec / 60));
    return `${mins} мин назад`;
  }
  if (diffSec < 86400 && date.getDate() === now.getDate()) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `сегодня в ${hh}:${mm}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth() && date.getFullYear() === yesterday.getFullYear()) {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `вчера в ${hh}:${mm}`;
  }

  const d = date.getDate();
  const m = MONTH_NAMES[date.getMonth()] || '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${m} в ${hh}:${mm}`;
}

function formatFullDate(isoStr) {
  if (!isoStr) return '';
  const date = new Date(isoStr);
  const d = date.getDate();
  const m = MONTH_NAMES[date.getMonth()] || '';
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${m} ${y}, ${hh}:${mm}`;
}

function getDeviceIcon(type, browser) {
  if (browser === 'MAX WebApp' || browser === 'MAX') return 'Ⓜ️';
  if (browser === 'Telegram WebApp') return '✈️';
  if (type === 'mobile') return '📱';
  if (type === 'tablet') return '📱';
  if (type === 'desktop') return '💻';
  return '🌐';
}

export async function screenDevices() {
  const container = el('<div class="devices-screen"></div>');

  async function loadAndRender() {
    container.innerHTML = '<div class="loader" style="padding: 40px 0;"><p class="muted">Загрузка сеансов…</p></div>';

    let data;
    try {
      data = await api(`/auth/sessions?t=${Date.now()}`);
    } catch (err) {
      container.innerHTML = '';
      container.append(
        backLink(),
        el('<h1>Устройства</h1>'),
        el(`<div class="card" style="padding: 24px; text-align: center; color: var(--danger, #ef4444);">${escape(err.message || 'Ошибка загрузки сеансов')}</div>`)
      );
      render(container);
      return;
    }

    container.innerHTML = '';
    const nodes = [
      backLink(),
      el('<h1>Устройства</h1>'),
      el('<p class="muted" style="margin: 0 0 20px; font-size: 14px; line-height: 1.4;">Все активные сеансы, подключенные к вашему аккаунту. Вы можете удаленно завершить сеанс на любом устройстве.</p>')
    ];

    // Карточка лимита устройств в зависимости от подписки
    const limit = data.device_limit || 1;
    let limitCard;
    if (limit === 1) {
      limitCard = el(`
        <div class="card" style="padding: 16px; margin-bottom: 20px; border-left: 4px solid var(--accent, #3b82f6);">
          <div style="font-weight: 600; font-size: 15px; margin-bottom: 4px;">Лимит: 1 активное устройство (Free)</div>
          <div class="muted" style="font-size: 13px; line-height: 1.4;">
            При входе на новом устройстве старый сеанс завершается для безопасности. Оформите Premium, чтобы использовать до 3 устройств одновременно.
          </div>
          <button class="btn btn-primary btn-upgrade-devices" type="button" style="margin-top: 12px; width: 100%; font-size: 13px; padding: 9px 12px; font-weight: 600;">
            Увеличить до 3 устройств ✨
          </button>
        </div>
      `);
      const upgradeBtn = limitCard.querySelector('.btn-upgrade-devices');
      if (upgradeBtn) {
        upgradeBtn.onclick = () => go(() => screenBilling({ currentTier: 'free' }));
      }
    } else if (limit === 3) {
      limitCard = el(`
        <div class="card" style="padding: 14px 16px; margin-bottom: 20px; border-left: 4px solid #10b981;">
          <div style="font-weight: 600; font-size: 15px; margin-bottom: 2px;">Лимит: до 3 устройств (Premium) 🐾</div>
          <div class="muted" style="font-size: 13px; line-height: 1.4;">
            Одновременный вход на телефоне, планшете и компьютере.
          </div>
        </div>
      `);
    } else {
      limitCard = el(`
        <div class="card" style="padding: 14px 16px; margin-bottom: 20px; border-left: 4px solid #8b5cf6;">
          <div style="font-weight: 600; font-size: 15px; margin-bottom: 2px;">Лимит: до 5 устройств (Family) 👨‍👩‍👧</div>
          <div class="muted" style="font-size: 13px; line-height: 1.4;">
            Общий доступ для всех членов семьи и подключенных гаджетов.
          </div>
        </div>
      `);
    }
    nodes.push(limitCard);

    // 1. Блок «Это устройство» (Текущий сеанс)
    nodes.push(groupTitle('ЭТО УСТРОЙСТВО'));

    const cur = data.current_session;
    let curCard;
    if (cur) {
      const icon = getDeviceIcon(cur.device_type, cur.browser);
      const title = `${cur.device_name}${cur.browser ? ` · ${cur.browser}` : ''}`;
      const meta = [cur.os, cur.ip_address].filter(Boolean).join(' · ');
      curCard = el(`
        <div class="card" style="padding: 16px; margin-bottom: 20px;">
          <div style="display: flex; align-items: flex-start; gap: 14px;">
            <div style="font-size: 32px; line-height: 1; flex-shrink: 0; padding-top: 2px;">${icon}</div>
            <div style="flex: 1; min-width: 0;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="font-weight: 600; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escape(title)}</div>
                <span style="display: inline-flex; align-items: center; gap: 5px; color: #10b981; font-weight: 600; font-size: 13px; flex-shrink: 0;">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #10b981; display: inline-block;"></span>В сети
                </span>
              </div>
              ${meta ? `<div class="muted" style="font-size: 13px; margin-top: 4px;">${escape(meta)}</div>` : ''}
              <div class="muted" style="font-size: 12px; margin-top: 4px;">Подключено: ${escape(formatFullDate(cur.created_at))}</div>
            </div>
          </div>
        </div>
      `);
    } else {
      // Пользователь в Mini App (МАКС или Telegram)
      const isMax = Boolean(data.is_max_webapp || bridge.isMax);
      const appTitle = isMax ? 'MAX Mini App' : 'Telegram Mini App';
      const appDesc = isMax ? 'Текущий сеанс в МАКС' : 'Текущий сеанс в Telegram';
      const appIcon = isMax ? 'Ⓜ️' : '✈️';

      curCard = el(`
        <div class="card" style="padding: 16px; margin-bottom: 20px;">
          <div style="display: flex; align-items: flex-start; gap: 14px;">
            <div style="font-size: 32px; line-height: 1; flex-shrink: 0; padding-top: 2px;">${appIcon}</div>
            <div style="flex: 1; min-width: 0;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="font-weight: 600; font-size: 16px;">${escape(appTitle)}</div>
                <span style="display: inline-flex; align-items: center; gap: 5px; color: #10b981; font-weight: 600; font-size: 13px; flex-shrink: 0;">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #10b981; display: inline-block;"></span>В сети
                </span>
              </div>
              <div class="muted" style="font-size: 13px; margin-top: 4px;">${escape(appDesc)}</div>
            </div>
          </div>
        </div>
      `);
    }
    nodes.push(curCard);

    // 2. Кнопка «Завершить все другие сеансы» (если есть другие сессии)
    if (data.other_sessions && data.other_sessions.length > 0) {
      const termOthersBtn = el(`
        <button class="btn" style="width: 100%; margin-bottom: 24px; padding: 12px 16px; background: transparent; border: 1.5px solid var(--danger, #ef4444); color: var(--danger, #ef4444); font-weight: 600; border-radius: 12px; cursor: pointer; transition: opacity .15s; touch-action: manipulation; -webkit-tap-highlight-color: transparent;">
          Завершить все другие сеансы
        </button>
      `);
      termOthersBtn.onclick = async (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        haptic('warning');
        const confirmed = await confirmAction('Вы действительно хотите выйти на всех устройствах, кроме этого?', {
          title: 'Завершить другие сеансы?',
          confirmText: 'Завершить все',
          cancelText: 'Отмена',
          destructive: true,
        });
        if (!confirmed) return;
        termOthersBtn.disabled = true;
        try {
          await api('/auth/sessions/terminate-others', { method: 'POST' });
          haptic('success');
          toast('Все другие сеансы завершены');
          await loadAndRender();
        } catch (err) {
          toast(err.message || 'Ошибка завершения сеансов');
          termOthersBtn.disabled = false;
        }
      };
      nodes.push(termOthersBtn);
    }

    // 3. Блок «Активные сеансы» (Другие устройства)
    const otherCount = data.other_sessions ? data.other_sessions.length : 0;
    nodes.push(groupTitle(`АКТИВНЫЕ СЕАНСЫ${otherCount > 0 ? ` (${otherCount})` : ''}`));

    if (otherCount === 0) {
      nodes.push(el(`
        <div class="card" style="padding: 24px 16px; text-align: center;">
          <p class="muted" style="margin: 0; font-size: 14px;">Нет других подключенных устройств</p>
        </div>
      `));
    } else {
      const listCard = el('<div class="card list"></div>');

      for (const s of data.other_sessions) {
        const icon = getDeviceIcon(s.device_type, s.browser);
        const title = `${s.device_name}${s.browser ? ` · ${s.browser}` : ''}`;
        const activeText = formatRelativeTime(s.last_active_at);
        const meta = [s.os, s.ip_address, activeText].filter(Boolean).join(' · ');

        const row = el(`
          <div class="list-row" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--border);">
            <div style="font-size: 26px; line-height: 1; flex-shrink: 0;">${icon}</div>
            <div style="flex: 1; min-width: 0;">
              <div style="font-weight: 600; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escape(title)}</div>
              <div class="muted" style="font-size: 13px; margin-top: 2px;">${escape(meta)}</div>
            </div>
            <button class="session-terminate-btn" type="button" style="background: none; border: 1px solid var(--border); color: var(--danger, #ef4444); padding: 6px 10px; border-radius: 8px; font-size: 12px; font-weight: 600; cursor: pointer; flex-shrink: 0; transition: background .15s; touch-action: manipulation; -webkit-tap-highlight-color: transparent;">
              Завершить
            </button>
          </div>
        `);

        const terminateBtn = row.querySelector('.session-terminate-btn');
        terminateBtn.onclick = async (e) => {
          if (e) { e.preventDefault(); e.stopPropagation(); }
          haptic('warning');
          const confirmed = await confirmAction(`Завершить сеанс на устройстве «${s.device_name}»?`, {
            title: 'Завершить сеанс?',
            confirmText: 'Завершить',
            cancelText: 'Отмена',
            destructive: true,
          });
          if (!confirmed) return;
          terminateBtn.disabled = true;
          try {
            await api(`/auth/sessions/${s.id}`, { method: 'DELETE' });
            haptic('success');
            toast(`Сеанс на ${s.device_name} завершён`);
            await loadAndRender();
          } catch (err) {
            toast(err.message || 'Ошибка завершения сеанса');
            terminateBtn.disabled = false;
          }
        };

        listCard.append(row);
      }

      nodes.push(listCard);
    }

    container.append(...nodes);
    render(container);
  }

  await loadAndRender();
}
