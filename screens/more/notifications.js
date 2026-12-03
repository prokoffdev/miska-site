import { api } from '../../api.js';
import { el, render, toast, haptic, backLink } from '../../ui.js';
import { bridge } from '../../bridge.js';
import { getPushStatus, subscribeToPush, unsubscribeFromPush, sendTestPush, isIOS } from '../../push.js';
import { openInstallGuideSheet } from '../../install-prompt.js';

export const MODE_TITLES = { calm: 'Спокойный', normal: 'Обычный', detailed: 'Подробный' };

export async function screenNotifications(me) {
  const root = el('<section></section>');
  root.append(backLink(), el('<h1>Уведомления</h1>'));

  // Уведомления: сколько Миска пишет в Telegram. Режим решает, какие
  // сообщения приходят; переключатели — сводка и действия семьи; тихие часы —
  // когда инициативные сообщения ждут утра. Списки ниже повторяют таблицу
  // _MODE_KINDS в app/services/notification_policy.py — меняются вместе.
  const MESSAGES = {
    feeding_due: 'Напоминание в момент каждого кормления',
    feeding_missed: 'Кормление пропущено или отложено и не отмечено',
    care_high: 'Тревожные сигналы: вес меняется слишком быстро',
    care_normal: 'Наблюдения: кормления часто пропускаются, режим сбился, воды стало меньше',
    feeding_time: 'Подсказка: время кормлений расходится с расписанием',
    weight_analysis: 'Разбор динамики веса раз в две недели',
    weight_prompt: 'Просьба взвесить, если давно не взвешивали',
    weekly_digest: 'Недельный дайджест: как прошла неделя',
  };
  const MODES = [
    {
      value: 'calm', label: '🌿 Спокойный', who: 'Если сами открываете приложение и хотите только тревожные сообщения.',
      kinds: ['feeding_missed', 'care_high'],
    },
    {
      value: 'normal', label: '🔔 Обычный', who: 'Для большинства: Миска напоминает о кормлениях и замечает важное.',
      kinds: ['feeding_due', 'feeding_missed', 'care_high', 'care_normal', 'weight_analysis'],
    },
    {
      value: 'detailed', label: '📣 Подробный', who: 'Если хотите следить за всем: плюс просьбы взвесить и итоги недели.',
      kinds: Object.keys(MESSAGES),
    },
  ];
  const notifications = me.notifications;
  const notify = el(`
    <div>
      <p class="group-title">📲 Уведомления на этом устройстве</p>
      <div class="card" id="web-push-box">
        <p class="small muted" style="margin:0;">Проверяю настройки уведомлений…</p>
      </div>

      <p class="group-title">Режим рассылки</p>
      <div class="card">
        <p class="field-hint" style="margin-top:0">Сколько сообщений Миска присылает в Telegram и Web Push. Можно менять когда угодно.</p>
        <div class="choice-group" data-choice="mode">
          ${MODES.map((m) => `<button type="button" class="choice" data-value="${m.value}">${m.label}</button>`).join('')}
        </div>
        <p class="small" id="mode-who" style="margin:12px 0 6px"></p>
        <ul class="notify-kinds" id="mode-kinds"></ul>
      </div>

      <p class="group-title">Дополнительно</p>
      <div class="card">
        <label class="row notify-toggle">
          <span>☀️ Утренняя сводка<br><span class="muted small">Одно сообщение утром: сколько кормлений сегодня, когда следующее и как прошёл вчерашний день. Не зависит от режима.</span></span>
          <input type="checkbox" id="summary-toggle">
        </label>
        <label class="row notify-toggle">
          <span>🌙 Вечерняя сводка<br><span class="muted small">Итог дня примерно через час-полтора после последнего кормления, если оно не позже 20:30: сколько кормлений отмечено и как с водой. Не зависит от режима.</span></span>
          <input type="checkbox" id="evening-toggle">
        </label>
        <label class="row notify-toggle">
          <span>⏰ Напоминание до кормления<br><span class="muted small">Лёгкое предупреждение перед началом кормления.</span></span>
          <input type="checkbox" id="pre-reminder-toggle">
        </label>
        <div id="pre-reminder-box" style="margin: 6px 0 10px 0;">
          <div class="choice-group" data-choice="pre-reminder-lead">
            <button type="button" class="choice" data-value="5">за 5 мин</button>
            <button type="button" class="choice" data-value="10">за 10 мин</button>
            <button type="button" class="choice" data-value="15">за 15 мин</button>
          </div>
        </div>
        <label class="row notify-toggle" id="household-row" hidden>
          <span>👨‍👩 Действия семьи<br><span class="muted small">Короткая заметка, когда близкий покормил, отметил пропуск, записал вес или воду, дал лакомство.</span></span>
          <input type="checkbox" id="household-toggle">
        </label>
      </div>

      <p class="group-title">🌙 Тихие часы</p>
      <div class="card">
        <div class="notify-quiet">
          <label><span class="label-text">С (24h)</span><select id="quiet-start">${timeOptions24h()}</select></label>
          <label><span class="label-text">До (24h)</span><select id="quiet-end">${timeOptions24h()}</select></label>
        </div>
        <div id="quiet-summary" style="margin-top: 8px; font-weight: 600; font-size: 13.5px; color: var(--brand);"></div>
        <p class="field-hint">В это время Миска не пишет первой: сообщения, которые могут подождать, придут утром, а заметки о действиях семьи за ночь не присылаются.</p>
        <button type="button" class="btn-inline btn-secondary" id="quiet-reset" hidden style="margin-top: 8px;">Сбросить по умолчанию</button>
      </div>
    </div>
  `);

  function timeOptions24h() {
    const opts = [];
    for (let h = 0; h < 24; h++) {
      for (let m of [0, 30]) {
        const val = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        opts.push(`<option value="${val}">${val}</option>`);
      }
    }
    return opts.join('');
  }

  function ensureTimeOption(selectEl, timeVal) {
    if (!timeVal) return;
    const exists = Array.from(selectEl.options).some((o) => o.value === timeVal);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = timeVal;
      opt.textContent = timeVal;
      selectEl.append(opt);
    }
  }

  const modeGroup = notify.querySelector('[data-choice="mode"]');
  const summaryToggle = notify.querySelector('#summary-toggle');
  const eveningToggle = notify.querySelector('#evening-toggle');
  const preReminderToggle = notify.querySelector('#pre-reminder-toggle');
  const preReminderBox = notify.querySelector('#pre-reminder-box');
  const preReminderGroup = notify.querySelector('[data-choice="pre-reminder-lead"]');
  const householdToggle = notify.querySelector('#household-toggle');
  const quietStart = notify.querySelector('#quiet-start');
  const quietEnd = notify.querySelector('#quiet-end');
  const quietReset = notify.querySelector('#quiet-reset');

  function paintNotifications() {
    for (const item of modeGroup.querySelectorAll('.choice')) {
      item.setAttribute('aria-pressed', String(item.dataset.value === notifications.mode));
    }
    const current = MODES.find((m) => m.value === notifications.mode) || MODES[1];
    notify.querySelector('#mode-who').textContent = current.who;
    // Полный список, где недоступное в режиме зачёркнуто: разницу между
    // режимами видно сразу, без чтения трёх описаний подряд.
    notify.querySelector('#mode-kinds').replaceChildren(...Object.entries(MESSAGES).map(([kind, text]) => {
      const on = current.kinds.includes(kind);
      const item = el(`<li class="notify-kinds__item${on ? '' : ' notify-kinds__item--off'}"><span>${on ? '✓' : '—'}</span></li>`);
      item.append(text);
      return item;
    }));
    summaryToggle.checked = notifications.morning_summary;
    eveningToggle.checked = notifications.evening_summary;
    preReminderToggle.checked = Boolean(notifications.pre_reminders_enabled);
    preReminderBox.style.display = notifications.pre_reminders_enabled ? 'block' : 'none';
    const currentLead = String(notifications.pre_reminder_minutes || 10);
    for (const item of preReminderGroup.querySelectorAll('.choice')) {
      item.setAttribute('aria-pressed', String(item.dataset.value === currentLead));
    }
    householdToggle.checked = notifications.household_notices;
    notify.querySelector('#household-row').hidden = !notifications.has_partner;
    ensureTimeOption(quietStart, notifications.quiet_hours_start);
    ensureTimeOption(quietEnd, notifications.quiet_hours_end);
    quietStart.value = notifications.quiet_hours_start || '22:00';
    quietEnd.value = notifications.quiet_hours_end || '08:00';
    const summaryEl = notify.querySelector('#quiet-summary');
    if (summaryEl) {
      summaryEl.textContent = `Тихие часы (24h): ${quietStart.value} – ${quietEnd.value}`;
    }
    quietReset.hidden = !notifications.quiet_hours_custom;
  }

  const pushBox = notify.querySelector('#web-push-box');

  async function paintWebPushCard() {
    if (bridge.isMax) {
      pushBox.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <span style="font-size:24px;">💬</span>
          <p class="small muted" style="margin:0;">
            В МАКС напоминания о кормлении приходят прямо в чат с ботом.
          </p>
        </div>
      `;
      return;
    }

    if (bridge.isTelegram) {
      pushBox.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <span style="font-size:24px;">💬</span>
          <p class="small muted" style="margin:0;">
            В Telegram уведомления приходят прямо в чат с ботом <b>@miska_polna_bot</b>
          </p>
        </div>
      `;
      return;
    }

    const status = await getPushStatus();

    if (!status.supported && status.isIOS && status.needsInstall) {
      pushBox.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <p class="small" style="margin:0;">
            ⚠️ На iPhone пуш-уведомления с сайтов работают только при добавлении на экран <b>«Домой»</b>.
          </p>
          <button type="button" class="btn-inline btn-primary" id="btn-show-install" style="align-self:flex-start;">
            📲 Как добавить на экран «Домой»
          </button>
        </div>
      `;
      pushBox.querySelector('#btn-show-install').onclick = () => openInstallGuideSheet();
      return;
    }

    if (!status.supported) {
      pushBox.innerHTML = `
        <p class="small muted" style="margin:0;">
          Уведомления не поддерживаются в этом браузере.
        </p>
      `;
      return;
    }

    if (status.permission === 'denied') {
      pushBox.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:6px;">
          <strong style="color:var(--danger);">🚫 Уведомления заблокированы</strong>
          <span class="small muted">
            Разрешите отправку уведомлений в настройках вашего браузера или устройства (Safari ➔ Уведомления).
          </span>
        </div>
      `;
      return;
    }

    if (status.permission === 'granted' && status.isSubscribed) {
      pushBox.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <div class="row">
            <span>
              <strong style="color:var(--brand);">✅ Уведомления включены</strong>
              <span class="muted small" style="display:block; margin-top:2px;">
                Миска присылает пуши о кормлениях и сводки прямо на этот экран
              </span>
            </span>
          </div>
          <div class="row" style="margin-top:2px;">
            <button type="button" class="btn-inline btn-primary" id="btn-test-push">🚀 Отправить тест</button>
            <button type="button" class="btn-inline btn-secondary" id="btn-unsub-push">Отключить</button>
          </div>
        </div>
      `;

      pushBox.querySelector('#btn-test-push').onclick = async () => {
        haptic();
        try {
          const res = await sendTestPush();
          toast(`🚀 Пуш отправлен (${res.sent} устр.)! Если вы в приложении, сверните его для появления баннера.`);
        } catch (err) {
          toast(err.message || 'Ошибка отправки теста');
        }
      };

      pushBox.querySelector('#btn-unsub-push').onclick = async () => {
        haptic();
        await unsubscribeFromPush();
        toast('Уведомления отключены');
        await paintWebPushCard();
      };
      return;
    }

    // Статус: default или не подписан
    pushBox.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <p class="small" style="margin:0;">
          Включите уведомления, чтобы получать напоминания о кормлениях и утреннюю сводку на телефон, даже когда приложение закрыто.
        </p>
        <button type="button" class="btn-inline btn-primary" id="btn-sub-push" style="align-self:flex-start;">
          🔔 Включить уведомления на телефоне
        </button>
      </div>
    `;

    pushBox.querySelector('#btn-sub-push').onclick = async () => {
      haptic();
      try {
        await subscribeToPush();
        toast('🔔 Уведомления успешно включены!');
        await paintWebPushCard();
      } catch (err) {
        toast(err.message || 'Не удалось включить уведомления');
        await paintWebPushCard();
      }
    };
  }

  async function saveNotifications(changes, successText) {
    try {
      const result = await api('/me/notifications', { method: 'PUT', body: JSON.stringify(changes) });
      Object.assign(notifications, result);
      toast(successText);
    } catch (error) {
      toast(error.message);
    } finally {
      // и при ошибке возвращаем отображение к тому, что сохранено на сервере
      paintNotifications();
    }
  }

  modeGroup.onclick = (event) => {
    const button = event.target.closest('.choice');
    if (!button || button.dataset.value === notifications.mode) return;
    haptic('soft');
    const chosen = MODES.find((m) => m.value === button.dataset.value);
    saveNotifications({ mode: button.dataset.value }, `Режим: ${chosen.label}`);
  };
  summaryToggle.onchange = () => {
    haptic('soft');
    saveNotifications(
      { morning_summary: summaryToggle.checked },
      summaryToggle.checked ? 'Утренняя сводка включена' : 'Утренняя сводка выключена'
    );
  };
  eveningToggle.onchange = () => {
    haptic('soft');
    saveNotifications(
      { evening_summary: eveningToggle.checked },
      eveningToggle.checked ? 'Вечерняя сводка включена' : 'Вечерняя сводка выключена'
    );
  };
  preReminderToggle.onchange = () => {
    haptic('soft');
    saveNotifications(
      { pre_reminders_enabled: preReminderToggle.checked },
      preReminderToggle.checked ? 'Напоминание перед кормлением включено' : 'Напоминание перед кормлением выключено'
    );
  };
  preReminderGroup.onclick = (event) => {
    const button = event.target.closest('.choice');
    if (!button) return;
    const minutes = Number(button.dataset.value);
    if (minutes === notifications.pre_reminder_minutes) return;
    haptic('soft');
    saveNotifications(
      { pre_reminder_minutes: minutes },
      `Напоминание за ${minutes} мин до кормления`
    );
  };
  householdToggle.onchange = () => {
    haptic('soft');
    saveNotifications(
      { household_notices: householdToggle.checked },
      householdToggle.checked ? 'Уведомления о действиях семьи включены' : 'Уведомления о действиях семьи выключены'
    );
  };
  const saveQuiet = () => {
    if (!quietStart.value || !quietEnd.value) {
      paintNotifications();
      return;
    }
    const summaryEl = notify.querySelector('#quiet-summary');
    if (summaryEl) {
      summaryEl.textContent = `Тихие часы (24h): ${quietStart.value} – ${quietEnd.value}`;
    }
    saveNotifications(
      { quiet_hours_start: quietStart.value, quiet_hours_end: quietEnd.value },
      `Тихие часы: ${quietStart.value}–${quietEnd.value}`
    );
  };
  quietStart.onchange = saveQuiet;
  quietEnd.onchange = saveQuiet;
  quietReset.onclick = () => saveNotifications(
    { quiet_hours_start: null, quiet_hours_end: null },
    'Тихие часы как у всех'
  );

  paintNotifications();
  paintWebPushCard();

  root.append(notify);
  root.append(el('<p class="note">ⓘ МИСКА старается не беспокоить вас без необходимости.</p>'));
  render([root]);
}
