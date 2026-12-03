/*
  Экран реферальной программы «🐾 Позови друга».
*/

import { api } from '../../api.js';
import { el, render, toast, escape, backLink, haptic, bridge } from '../../ui.js';

export async function screenReferral() {
  const stats = await api('/referral/stats');

  const root = el('<section class="referral-screen" style="max-width: 520px; margin: 0 auto;"></section>');
  root.append(
    backLink(),
    el(`
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="font-size: 48px; margin-bottom: 8px;">🐾</div>
        <h1 style="font-size: 24px; font-weight: 700; margin-bottom: 8px;">Позови друга в Миску</h1>
        <p class="muted" style="font-size: 15px; margin: 0; line-height: 1.45;">
          Тебе — Premium. Другу — 7 дополнительных дней к бесплатному периоду (21 день вместо 14).
        </p>
      </div>
    `),
  );

  // Карточка с бонусами
  const rewardsCard = el(`
    <div class="card" style="padding: 16px 20px; margin-bottom: 16px;">
      <h3 style="font-size: 16px; font-weight: 600; margin: 0 0 10px;">Чем дольше подписка друга, тем больше твой бонус:</h3>
      <ul style="margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.6; color: var(--text);">
        <li><b>+14 дней</b> — если друг выбрал Premium на месяц</li>
        <li><b>+30 дней</b> — на 6 месяцев</li>
        <li><b>+45 дней</b> — на год</li>
      </ul>
      <p class="muted small" style="margin: 10px 0 0; font-style: italic;">
        И ещё больше за Family (до +60 дней). Бонус начисляется после первой успешной оплаты друга.
      </p>
    </div>
  `);
  root.append(rewardsCard);

  // Карточка со ссылкой
  const isMax = bridge.isMax;
  const inviteUrl = (isMax && stats.max_bot_url) ? stats.max_bot_url : (stats.bot_url || stats.web_url);
  const shareBtnText = isMax ? '📲 Пригласить в МАКС' : '📲 Поделиться в Telegram';

  const shareText = `Привет! Дарю 21 день Premium в приложении «Миска» 🐾 — умном дневнике для заботы о питомце!\n` +
    `Переходи по ссылке и забирай бонус:\n${inviteUrl}`;

  const linkCard = el(`
    <div class="card" style="padding: 20px; margin-bottom: 16px;">
      <label class="field-label" style="font-size: 13px; font-weight: 600; display: block; margin-bottom: 8px;">
        Ваша ссылка для приглашения ${isMax ? 'в МАКС' : ''}
      </label>
      <div style="display: flex; gap: 8px; margin-bottom: 12px;">
        <input
          id="ref-link-input"
          type="text"
          readonly
          value="${escape(inviteUrl)}"
          style="flex: 1; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-surface, var(--bg)); color: var(--text); font-size: 14px;"
        >
        <button id="copy-btn" class="btn secondary" style="white-space: nowrap; padding: 10px 16px; font-weight: 500;">
          Копировать с описанием
        </button>
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        <button id="share-tg-btn" class="btn primary" style="width: 100%; padding: 12px; font-size: 15px; font-weight: 600;">
          ${shareBtnText}
        </button>
        <button id="copy-url-only-btn" class="btn-inline" style="color: var(--muted); font-size: 13px; margin-top: 2px;">
          🔗 Скопировать только ссылку
        </button>
      </div>
    </div>
  `);

  linkCard.querySelector('#copy-btn').onclick = async () => {
    haptic('medium');
    try {
      await navigator.clipboard.writeText(shareText);
      toast('Приглашение с описанием скопировано!');
    } catch (_) {
      const input = linkCard.querySelector('#ref-link-input');
      input.select();
      document.execCommand('copy');
      toast('Ссылка скопирована!');
    }
  };

  linkCard.querySelector('#copy-url-only-btn').onclick = async () => {
    haptic('light');
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast('Ссылка скопирована!');
    } catch (_) {
      toast('Ссылка: ' + inviteUrl);
    }
  };

  linkCard.querySelector('#share-tg-btn').onclick = async () => {
    haptic('light');
    if (isMax) {
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'Миска — забота о питомце',
            text: 'Дарю 21 день Premium в приложении Миска — умном дневнике для питомцев! Переходи по ссылке: ',
            url: inviteUrl,
          });
          return;
        } catch (_) {}
      }
      try {
        await navigator.clipboard.writeText(inviteUrl);
        toast('Ссылка для приглашения в МАКС скопирована!');
      } catch (_) {
        toast('Ссылка: ' + inviteUrl);
      }
    } else {
      bridge.openLink(stats.share_url);
    }
  };

  root.append(linkCard);

  // Карточка статистики
  const statsCard = el(`
    <div class="card" style="padding: 18px 20px;">
      <h3 style="font-size: 16px; font-weight: 600; margin: 0 0 14px;">Ваша статистика</h3>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; text-align: center;">
        <div style="background: var(--bg); padding: 12px; border-radius: 8px;">
          <div style="font-size: 22px; font-weight: 700; color: var(--brand);">${stats.clicks_count}</div>
          <div class="muted small" style="margin-top: 2px;">Переходов</div>
        </div>
        <div style="background: var(--bg); padding: 12px; border-radius: 8px;">
          <div style="font-size: 22px; font-weight: 700; color: var(--brand);">${stats.signups_count}</div>
          <div class="muted small" style="margin-top: 2px;">Друзей в Миске</div>
        </div>
        <div style="background: var(--bg); padding: 12px; border-radius: 8px;">
          <div style="font-size: 22px; font-weight: 700; color: var(--brand);">${stats.active_subs_count}</div>
          <div class="muted small" style="margin-top: 2px;">С подпиской</div>
        </div>
        <div style="background: var(--bg); padding: 12px; border-radius: 8px;">
          <div style="font-size: 22px; font-weight: 700; color: #10b981;">+${stats.accumulated_bonus_days} дн.</div>
          <div class="muted small" style="margin-top: 2px;">Бонусов получено</div>
        </div>
      </div>
      <p class="muted small" style="margin: 12px 0 0; text-align: center;">
        Максимальный лимит накопления бонусов: ${stats.max_bonus_days} дней (1 год).
      </p>
    </div>
  `);
  root.append(statsCard);

  render([root]);
}
