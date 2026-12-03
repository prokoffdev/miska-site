import { api } from '../../api.js';
import { el, render, toast, escape, backLink, bridge, confirmAction } from '../../ui.js';
import { go } from '../../nav.js';
import { row, groupList, groupTitle } from '../../components/rows.js';
import { plural } from '../../plural.js';
import { state } from '../../state.js';
import { screenSubscription, effectiveTier } from './subscription.js';
import { screenPetsAdmin } from './pets-admin.js';
import { screenDevices } from './devices.js';

export const TIER_TITLES = { free: 'Бесплатный план', premium: 'Premium', premium_family: 'Family' };

export function openLinkMessengerSheet({ channel = 'telegram', me = null, onLinked = null } = {}) {
  document.querySelectorAll('.link-messenger-sheet').forEach((n) => n.remove());

  const isTg = channel === 'telegram';
  const title = isTg ? '✈️ Связать с Telegram' : '💬 Связать с МАКС';
  const desc = isTg
    ? `<b>Как связать профиль с Telegram:</b><br>
       1. Откройте бота в Telegram: <b>@miska_polna_bot</b><br>
       2. Отправьте команду <b>/sync</b> или <b>/web</b> — бот пришлёт 6-значный код<br>
       3. Введите полученный код ниже:`
    : `<b>Как связать профиль с МАКС:</b><br>
       1. Откройте чат с ботом «Миска» в МАКС<br>
       2. Отправьте команду <b>/sync</b> или <b>/web</b> — бот пришлёт 6-значный код<br>
       3. Введите полученный код ниже:`;

  const sheet = el(`
    <div class="sheet link-messenger-sheet" style="z-index: 10000; position: fixed; inset: 0; background: rgba(0,0,0,0.65); display: flex; align-items: flex-end; justify-content: center; backdrop-filter: blur(4px);">
      <div class="sheet__card" style="position: relative; z-index: 10001; width: 100%; max-width: 480px; background: var(--bg-card, #1c1e22); border-radius: 20px 20px 0 0; padding: 24px 20px 32px; box-sizing: border-box; text-align: left; color: var(--text, #fff); box-shadow: 0 -4px 24px rgba(0,0,0,0.35);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
          <h2 style="font-size: 19px; font-weight: 700; margin: 0;">${escape(title)}</h2>
          <button type="button" data-close style="background: none; border: none; font-size: 22px; cursor: pointer; color: var(--muted, #888); padding: 4px; line-height: 1;">✕</button>
        </div>
        <p style="margin: 0 0 16px; font-size: 13.5px; line-height: 1.5; color: var(--muted, #9ca3af);">
          ${desc}
        </p>
        <form id="link-form" style="display: flex; flex-direction: column; gap: 12px;">
          <input
            type="text"
            id="sync-code-input"
            inputmode="numeric"
            placeholder="123 456"
            maxlength="7"
            autocomplete="one-time-code"
            autofocus
            style="font-size: 26px; font-weight: 700; letter-spacing: 5px; text-align: center; padding: 14px; border-radius: 12px; border: 1.5px solid var(--border, #3b82f6); background: var(--bg, #121417); color: var(--text, #fff); width: 100%; box-sizing: border-box;"
          >
          <div id="link-error" style="color: #ef4444; font-size: 13.5px; display: none; line-height: 1.4;"></div>
          <button type="submit" id="link-submit-btn" class="btn-primary" style="width: 100%; padding: 14px; font-size: 16px; font-weight: 600; border-radius: 12px; margin-top: 4px;">
            Связать аккаунты
          </button>
        </form>
        ${isTg ? `
        <div style="margin-top: 16px; text-align: center;">
          <a href="https://t.me/miska_polna_bot?start=sync" target="_blank" style="font-size: 13.5px; color: var(--brand, #3b82f6); text-decoration: underline;">
            Открыть бота в Telegram ↗
          </a>
        </div>` : `
        <div style="margin-top: 14px; text-align: center; font-size: 12.5px; color: var(--muted);">
          💡 <i>Все ваши питомцы, графики и подписка сразу объединятся.</i>
        </div>`}
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelector('[data-close]').onclick = close;
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const form = sheet.querySelector('#link-form');
  const input = sheet.querySelector('#sync-code-input');
  const errBox = sheet.querySelector('#link-error');
  const submitBtn = sheet.querySelector('#link-submit-btn');

  input.addEventListener('input', () => {
    let val = input.value.replace(/\D/g, '').slice(0, 6);
    if (val.length > 3) val = val.slice(0, 3) + ' ' + val.slice(3);
    input.value = val;
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const code = input.value.trim().replace(/\s+/g, '');
    if (!code) {
      input.focus();
      return;
    }
    errBox.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Проверяю…';

    try {
      const res = await api('/auth/link-channel', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      toast(`✅ Аккаунт привязан! Питомцев: ${res.pets_count}`);
      close();
      if (onLinked) {
        onLinked(res);
      } else {
        setTimeout(() => window.location.reload(), 400);
      }
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Связать аккаунты';
      errBox.textContent = `❌ ${err.message || 'Неверный код или срок действия истёк'}`;
      errBox.style.display = 'block';
      input.focus();
    }
  };

  document.body.classList.add('sheet-open');
  (document.getElementById('app') || document.body).append(sheet);
  setTimeout(() => input.focus(), 150);
}

export function openLinkTelegramSheet() {
  return openLinkMessengerSheet({ channel: 'telegram' });
}

export function openChannelDetailsSheet(channel, me, { onUpdated = null } = {}) {
  document.querySelectorAll('.channel-details-sheet').forEach((n) => n.remove());

  const isTg = channel === 'telegram';
  const title = isTg ? '✈️ Telegram-аккаунт' : '💬 Аккаунт МАКС';
  const identifier = isTg
    ? (me.username ? `@${me.username}` : `ID: ${me.telegram_id}`)
    : `ID: ${me.max_id}`;

  const sheet = el(`
    <div class="sheet channel-details-sheet" style="z-index: 10000; position: fixed; inset: 0; background: rgba(0,0,0,0.65); display: flex; align-items: flex-end; justify-content: center; backdrop-filter: blur(4px);">
      <div class="sheet__card" style="position: relative; z-index: 10001; width: 100%; max-width: 480px; background: var(--bg-card, #1c1e22); border-radius: 20px 20px 0 0; padding: 24px 20px 32px; box-sizing: border-box; text-align: left; color: var(--text, #fff); box-shadow: 0 -4px 24px rgba(0,0,0,0.35);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
          <h2 style="font-size: 19px; font-weight: 700; margin: 0;">${escape(title)}</h2>
          <button type="button" data-close style="background: none; border: none; font-size: 22px; cursor: pointer; color: var(--muted, #888); padding: 4px; line-height: 1;">✕</button>
        </div>

        <div style="background: var(--bg, #121417); border-radius: 12px; padding: 14px; margin-bottom: 16px; border: 1px solid var(--border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 12px; color: var(--muted);">Статус подключения:</span>
            <span style="font-size: 12.5px; font-weight: 600; color: #22c55e;">🟢 Активен</span>
          </div>
          <div style="font-size: 15px; font-weight: 600; color: var(--text);">
            ${escape(identifier)}
          </div>
        </div>

        <p style="margin: 0 0 20px; font-size: 13px; line-height: 1.45; color: var(--muted);">
          ${isTg
            ? 'Через Telegram-бота вам приходят напоминания о кормлениях, утренняя и вечерняя сводки, а также быстрые кнопки отметки порций.'
            : 'Через мессенджер МАКС вам приходят уведомления о графике питания питомцев прямо в чат бота.'}
        </p>

        <button type="button" id="btn-unlink-channel" class="btn danger" style="width: 100%; padding: 12px; font-size: 14px; font-weight: 600; background: transparent; border: 1.5px solid var(--danger, #ef4444); color: var(--danger, #ef4444); border-radius: 10px;">
          Отвязать ${isTg ? 'Telegram' : 'МАКС'}
        </button>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelector('[data-close]').onclick = close;
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const unlinkBtn = sheet.querySelector('#btn-unlink-channel');
  unlinkBtn.onclick = async () => {
    const confirmed = await confirmAction(`Вы уверены, что хотите отвязать ${isTg ? 'Telegram' : 'МАКС'} от вашего аккаунта?`);
    if (!confirmed) return;

    unlinkBtn.disabled = true;
    unlinkBtn.textContent = 'Отвязываем…';

    try {
      await api('/auth/me/unlink-channel', {
        method: 'POST',
        body: JSON.stringify({ channel }),
      });
      toast(`${isTg ? 'Telegram' : 'МАКС'} успешно отвязан`);
      if (isTg) me.telegram_id = null;
      else me.max_id = null;
      close();
      if (onUpdated) onUpdated();
    } catch (err) {
      toast(err.message || 'Ошибка отключения канала');
      unlinkBtn.disabled = false;
      unlinkBtn.textContent = `Отвязать ${isTg ? 'Telegram' : 'МАКС'}`;
    }
  };

  document.body.classList.add('sheet-open');
  (document.getElementById('app') || document.body).append(sheet);
}

export function openEditCredentialsSheet(me, { onUpdated = null, focusPassword = false } = {}) {
  document.querySelectorAll('.edit-credentials-sheet').forEach((n) => n.remove());

  const hasPassword = Boolean(me.has_password);
  const sheet = el(`
    <div class="sheet edit-credentials-sheet" style="z-index: 10000; position: fixed; inset: 0; background: rgba(0,0,0,0.65); display: flex; align-items: flex-end; justify-content: center; backdrop-filter: blur(4px);">
      <div class="sheet__card" style="position: relative; z-index: 10001; width: 100%; max-width: 480px; background: var(--bg-card, #1c1e22); border-radius: 20px 20px 0 0; padding: 24px 20px 32px; box-sizing: border-box; text-align: left; color: var(--text, #fff); box-shadow: 0 -4px 24px rgba(0,0,0,0.35); max-height: 90vh; overflow-y: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <h2 style="font-size: 19px; font-weight: 700; margin: 0;">🔐 Email и пароль</h2>
          <button type="button" data-close style="background: none; border: none; font-size: 22px; cursor: pointer; color: var(--muted, #888); padding: 4px; line-height: 1;">✕</button>
        </div>

        <form id="cred-form" style="display: flex; flex-direction: column; gap: 14px;">
          <div>
            <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: var(--muted);">Ваше имя</label>
            <input
              id="cred-name"
              type="text"
              value="${escape(me.first_name || '')}"
              placeholder="Анна"
              style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); color: var(--text); font-size: 14px;"
            >
          </div>

          <div>
            <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: var(--muted);">Email для входа и восстановления</label>
            <input
              id="cred-email"
              type="email"
              value="${escape(me.email || '')}"
              placeholder="anna@example.com"
              style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); color: var(--text); font-size: 14px;"
            >
          </div>

          <div style="border-top: 1px solid var(--border); padding-top: 14px;">
            <strong style="font-size: 13.5px; display: block; margin-bottom: 6px; color: var(--text);">
              ${hasPassword ? 'Смена пароля' : 'Установка пароля для входа'}
            </strong>
            ${!hasPassword ? `
              <p style="font-size: 12px; color: var(--muted); margin: 0 0 10px; line-height: 1.45;">
                Задайте пароль, чтобы входить на сайте с любого устройства без необходимости подтверждать вход через ботов в мессенджерах.
              </p>
            ` : ''}

            ${hasPassword ? `
              <div style="margin-bottom: 10px;">
                <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: var(--muted);">Текущий пароль</label>
                <input
                  id="cred-old-password"
                  type="password"
                  placeholder="Введите текущий пароль"
                  autocomplete="current-password"
                  style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); color: var(--text); font-size: 14px;"
                >
              </div>
            ` : ''}

            <div>
              <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: var(--muted);">
                ${hasPassword ? 'Новый пароль (оставьте пустым, если не меняете)' : 'Новый пароль'}
              </label>
              <input
                id="cred-new-password"
                type="password"
                placeholder="${hasPassword ? '••••••••' : 'Минимум 4 символа'}"
                autocomplete="new-password"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid var(--border); background: var(--bg); color: var(--text); font-size: 14px;"
              >
            </div>
          </div>

          <div id="cred-error" style="color: #ef4444; font-size: 13px; display: none; line-height: 1.4;"></div>

          <button type="submit" id="cred-submit-btn" class="btn-primary" style="width: 100%; padding: 13px; font-size: 15px; font-weight: 600; border-radius: 12px; margin-top: 6px;">
            Сохранить изменения
          </button>
        </form>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelector('[data-close]').onclick = close;
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const form = sheet.querySelector('#cred-form');
  const errBox = sheet.querySelector('#cred-error');
  const submitBtn = sheet.querySelector('#cred-submit-btn');

  form.onsubmit = async (e) => {
    e.preventDefault();
    errBox.style.display = 'none';

    const name = sheet.querySelector('#cred-name').value.trim();
    const email = sheet.querySelector('#cred-email').value.trim();
    const oldPasswordInput = sheet.querySelector('#cred-old-password');
    const oldPassword = oldPasswordInput ? oldPasswordInput.value : null;
    const newPassword = sheet.querySelector('#cred-new-password').value;

    if (newPassword && newPassword.length < 4) {
      errBox.textContent = '❌ Пароль должен содержать минимум 4 символа';
      errBox.style.display = 'block';
      return;
    }

    if (hasPassword && newPassword && !oldPassword) {
      errBox.textContent = '❌ Введите текущий пароль для подтверждения смены';
      errBox.style.display = 'block';
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Сохраняем…';

    try {
      const res = await api('/auth/me/credentials', {
        method: 'PUT',
        body: JSON.stringify({
          first_name: name || null,
          email: email || null,
          old_password: oldPassword || null,
          new_password: newPassword || null,
        }),
      });

      toast('Настройки профиля сохранены!');
      me.first_name = res.first_name;
      me.email = res.email;
      me.has_password = res.has_password;

      close();
      if (onUpdated) onUpdated();
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Сохранить изменения';
      errBox.textContent = `❌ ${err.message || 'Ошибка сохранения'}`;
      errBox.style.display = 'block';
    }
  };

  document.body.classList.add('sheet-open');
  (document.getElementById('app') || document.body).append(sheet);

  setTimeout(() => {
    if (focusPassword) {
      const pwdInput = sheet.querySelector(hasPassword ? '#cred-old-password' : '#cred-new-password');
      if (pwdInput) pwdInput.focus();
    } else {
      const emailInput = sheet.querySelector('#cred-email');
      if (emailInput) emailInput.focus();
    }
  }, 150);
}

export async function screenAccount(me) {
  async function reloadAccount() {
    try {
      const updated = await api('/me');
      Object.assign(me, updated);
      screenAccount(me);
    } catch (_) {
      screenAccount(me);
    }
  }

  const petsCount = state.pets.length;
  let status = null;
  try {
    status = await api('/billing/status');
  } catch (_) {
    status = null;
  }
  const tier = effectiveTier(status, me);

  // 1. Профиль
  const profileRows = [
    row({
      icon: '👤',
      title: 'Имя профиля',
      value: me.first_name || '—',
      onClick: () => openEditCredentialsSheet(me, { onUpdated: reloadAccount }),
    }),
    row({
      icon: '⭐',
      title: 'Тариф',
      value: TIER_TITLES[tier] || tier,
      onClick: () => go(() => screenSubscription()),
    }),
    row({
      icon: '🐾',
      title: 'Питомцы',
      value: `${petsCount} ${plural(petsCount, 'питомец', 'питомца', 'питомцев')}`,
      onClick: () => go(() => screenPetsAdmin()),
    }),
  ];

  // 2. Подключенные каналы
  const channelRows = [];

  // Telegram
  if (me.telegram_id) {
    channelRows.push(row({
      icon: '✈️',
      title: 'Telegram',
      subtitle: me.username ? `@${me.username}` : `ID: ${me.telegram_id}`,
      value: '🟢 Подключен',
      onClick: () => openChannelDetailsSheet('telegram', me, { onUpdated: reloadAccount }),
    }));
  } else {
    channelRows.push(row({
      icon: '✈️',
      title: 'Telegram',
      subtitle: 'Бот, напоминания и управление в Telegram',
      value: 'Привязать ↗',
      onClick: () => openLinkMessengerSheet({ channel: 'telegram', me, onLinked: reloadAccount }),
    }));
  }

  // МАКС
  if (me.max_id) {
    channelRows.push(row({
      icon: '💬',
      title: 'МАКС',
      subtitle: `ID: ${me.max_id}`,
      value: '🟢 Подключен',
      onClick: () => openChannelDetailsSheet('max', me, { onUpdated: reloadAccount }),
    }));
  } else {
    channelRows.push(row({
      icon: '💬',
      title: 'МАКС',
      subtitle: 'Напоминания и бот в мессенджере МАКС',
      value: 'Привязать ↗',
      onClick: () => openLinkMessengerSheet({ channel: 'max', me, onLinked: reloadAccount }),
    }));
  }

  // Выбор основного канала, если оба подключены
  if (me.telegram_id && me.max_id) {
    channelRows.push(row({
      icon: '🔔',
      title: 'Канал для напоминаний',
      subtitle: 'Куда бот отправляет уведомления по умолчанию',
      value: me.preferred_channel === 'max' ? 'МАКС' : 'Telegram',
      onClick: async () => {
        const next = me.preferred_channel === 'max' ? 'telegram' : 'max';
        try {
          await api('/auth/me/credentials', {
            method: 'PUT',
            body: JSON.stringify({ preferred_channel: next }),
          });
          me.preferred_channel = next;
          toast(`Уведомления переключены на ${next === 'max' ? 'МАКС' : 'Telegram'}`);
          reloadAccount();
        } catch (err) {
          toast(err.message || 'Ошибка переключения канала');
        }
      },
    }));
  }

  // Email
  channelRows.push(row({
    icon: '✉️',
    title: 'Email',
    subtitle: me.email || 'Для восстановления и входа с ПК',
    value: me.email ? 'Изменить' : 'Указать ↗',
    onClick: () => openEditCredentialsSheet(me, { onUpdated: reloadAccount }),
  }));

  // Пароль для входа
  channelRows.push(row({
    icon: '🔑',
    title: 'Пароль для входа',
    subtitle: me.has_password ? 'Для входа на сайте без подтверждения через ботов' : 'Не задан — вход только через код из бота',
    value: me.has_password ? 'Сменить' : 'Задать ↗',
    onClick: () => openEditCredentialsSheet(me, { onUpdated: reloadAccount, focusPassword: true }),
  }));

  // 3. Сеансы и устройства
  const deviceRows = [
    row({
      icon: '💻',
      title: 'Устройства и сеансы',
      subtitle: 'Управление подключенными браузерами и телефонами',
      onClick: () => go(() => screenDevices()),
    }),
  ];

  const nodes = [
    backLink(),
    el('<h1>Аккаунт и каналы</h1>'),
    groupList(profileRows),
    groupTitle('🔗 Подключенные каналы'),
    groupList(channelRows),
    groupTitle('📱 Сеансы и устройства'),
    groupList(deviceRows),
  ];

  if (state.sessionToken) {
    const logoutBtn = el('<button class="btn secondary" style="width: 100%; margin-top: 24px;">Выйти из веб-аккаунта</button>');
    logoutBtn.onclick = async () => {
      try {
        await api('/auth/web/logout', { method: 'POST' });
      } catch (_) {}
      bridge.clearToken();
      window.location.reload();
    };
    nodes.push(logoutBtn);
  }

  const deleteBtn = el('<button class="btn danger" style="width: 100%; margin-top: 16px; background: transparent; border: 1.5px solid var(--danger, #ef4444); color: var(--danger, #ef4444);">Удалить аккаунт и данные</button>');
  deleteBtn.onclick = async () => {
    const confirmed = await confirmAction('Вы уверены, что хотите удалить аккаунт и все персональные данные? Это действие необратимо: профиль, питомцы, журнал кормлений, вода и история сообщений будут безвозвратно удалены.');
    if (!confirmed) return;
    deleteBtn.disabled = true;
    try {
      await api('/user/me', { method: 'DELETE' });
      toast('Аккаунт и персональные данные удалены');
      bridge.clearToken();
      try { localStorage.clear(); } catch (_) {}
      try { sessionStorage.clear(); } catch (_) {}
      setTimeout(() => {
        window.location.href = '/';
      }, 700);
    } catch (err) {
      toast(err.message || 'Ошибка удаления аккаунта');
      deleteBtn.disabled = false;
    }
  };
  nodes.push(deleteBtn);

  render(nodes);
}

export async function screenTimezone(me) {
  const zones = await api('/timezones');
  const current = () => zones.find((zone) => zone.name === me.timezone);

  const root = el('<section></section>');
  const title = el('<h1>Часовой пояс</h1>');
  const summary = el('<p class="note"></p>');
  const paintSummary = () => {
    const zone = current();
    summary.textContent = zone ? `${zone.label} · сейчас ${zone.local_time}` : me.timezone;
  };

  async function save(name) {
    try {
      const result = await api('/me/timezone', { method: 'PUT', body: JSON.stringify({ timezone: name }) });
      me.timezone = name;
      toast(`Часовой пояс: ${result.description || name}`);
    } catch (error) {
      toast(error.message);
    }
    paintSummary();
    select.value = me.timezone;
  }

  const select = el('<select></select>');
  if (!current()) select.append(el(`<option value="${escape(me.timezone)}">${escape(me.timezone)}</option>`));
  for (const zone of zones) {
    select.append(el(`<option value="${escape(zone.name)}">${escape(zone.local_time)} — ${escape(zone.label)}</option>`));
  }
  select.value = me.timezone;
  select.onchange = () => save(select.value);

  const auto = row({
    icon: '📍',
    title: 'Определить автоматически',
    onClick: () => {
      let detected = '';
      try {
        detected = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch (_) {
        detected = '';
      }
      if (!zones.some((zone) => zone.name === detected)) {
        toast('Не удалось определить — выберите вручную');
        return;
      }
      if (detected === me.timezone) {
        toast('Часовой пояс уже совпадает с устройством');
        return;
      }
      save(detected);
    },
  });

  const manual = el('<label class="card" style="display:block"><span class="label-text">Выбрать вручную</span></label>');
  manual.append(select);

  paintSummary();
  root.append(
    backLink(),
    title,
    summary,
    el('<p class="note">Время кормлений и уведомлений рассчитывается по этому часовому поясу.</p>'),
    groupList([auto]),
    manual,
  );
  render([root]);
}

export async function screenLanguage() {
  render([
    backLink(),
    el('<h1>Язык</h1>'),
    groupList([row({ title: 'Русский', value: '✓' })]),
    el('<p class="note">Другие языки появятся позже.</p>'),
  ]);
}
