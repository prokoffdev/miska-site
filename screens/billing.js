import { api } from '../api.js';
import { el, render, toast, escape, backLink, tg, bridge, haptic } from '../ui.js';
import { state } from '../state.js';
import { go } from '../nav.js';
import { screenSubscription } from './more/subscription.js';
import { screenFriends } from './friends.js?v=20261007_10';

export async function screenBilling({ currentTier = null, initialMonths = 12 } = {}) {
  const plans = await api('/billing/plans');
  let selectedMonths = initialMonths;

  const root = el('<section class="billing-screen"></section>');

  function renderView() {
    root.replaceChildren();
    root.append(
      backLink(),
      el(`
        <div class="billing-hero">
          <div class="billing-hero__emoji">🐾</div>
          <h1>Миска Premium</h1>
          <p>Больше заботы, умных подсказок и спокойствия каждый день.</p>
        </div>
      `),
    );

    // Переключатель периодов
    const periodChoice = el(`
      <div style="margin-bottom: 20px;">
        <div class="choice-group">
          <button type="button" class="choice" data-months="1" aria-pressed="${selectedMonths === 1}">1 месяц</button>
          <button type="button" class="choice" data-months="6" aria-pressed="${selectedMonths === 6}">6 месяцев</button>
          <button type="button" class="choice" data-months="12" aria-pressed="${selectedMonths === 12}">1 год · -16.7%</button>
        </div>
      </div>
    `);

    for (const btn of periodChoice.querySelectorAll('.choice')) {
      btn.onclick = () => {
        haptic('light');
        selectedMonths = Number(btn.dataset.months);
        renderView();
      };
    }
    root.append(periodChoice);

    // Оффер на экране покупки годового тарифа
    if (selectedMonths === 12) {
      root.append(el(`
        <div class="card" style="padding: 14px 16px; margin-bottom: 16px; background: color-mix(in srgb, var(--brand) 12%, transparent); border: 1.5px solid var(--brand); border-radius: 12px;">
          <strong style="display: block; font-size: 15px; color: var(--text);">🎁 Выгода при оплате на 1 год</strong>
          <span style="display: block; font-size: 13px; color: var(--muted); margin-top: 2px;">Premium — 4 990 ₽/год · Family — 9 990 ₽/год. 12 месяцев заботы + бонусы за друзей.</span>
        </div>
      `));
    }

    const grid = el('<div class="billing-plans"></div>');
    for (const plan of plans.plans) {
      const active = plan.tier === currentTier;
      const prices = plan.prices || { '1': plan.price };
      const totalPrice = prices[String(selectedMonths)] || plan.price;
      const perMonth = selectedMonths === 1 ? totalPrice : Math.round(Number(totalPrice) / selectedMonths);
      const periodLabel = selectedMonths === 1 ? '30 дней' : (selectedMonths === 6 ? '6 месяцев' : '1 год');

      const renderFeature = (x) => {
        if (typeof x === 'string') {
          return `
            <li class="billing-feature">
              <span class="billing-feature__icon">✓</span>
              <div><strong>${escape(x)}</strong></div>
            </li>
          `;
        }
        const badgeHtml = x.badge ? `<span style="display:inline-block; margin-left:6px; font-size:10px; font-weight:600; padding:1px 6px; border-radius:6px; background:rgba(255,255,255,0.12); color:var(--text); vertical-align:middle;">${escape(x.badge)}</span>` : '';
        return `
          <li class="billing-feature">
            <span class="billing-feature__icon">✓</span>
            <div>
              <strong>${escape(x.title)}</strong>${badgeHtml}
              ${x.desc ? `<span class="billing-feature__desc">— ${escape(x.desc)}</span>` : ''}
            </div>
          </li>
        `;
      };

      const card = el(`
        <article class="billing-plan ${plan.tier === 'premium_family' ? 'billing-plan--family' : ''}">
          <div class="billing-plan__top">
            <div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <h2 style="margin: 0;">${escape(plan.title)}</h2>
                <span class="billing-badge">${periodLabel}</span>
              </div>
              ${plan.subtitle ? `<span class="muted small" style="display: block; margin-top: 3px; font-size: 13px;">${escape(plan.subtitle)}</span>` : ''}
            </div>
            <div class="billing-price" style="text-align: right;">
              <div>${escape(perMonth)} ₽<small>/мес</small></div>
              ${selectedMonths > 1 ? `<span style="display: block; font-size: 12px; font-weight: 500; opacity: 0.8; margin-top: 2px;">Всего: ${escape(totalPrice)} ₽</span>` : ''}
            </div>
          </div>
          <ul>${(plan.features || []).map(renderFeature).join('')}</ul>
          <button class="btn-primary billing-buy" ${active ? 'disabled' : ''}>
            ${active ? 'Текущий тариф' : `Подключить за ${escape(totalPrice)} ₽`}
          </button>
          <span class="field-hint" style="display: block; font-size: 11px; margin-top: 6px; text-align: center; color: var(--muted);">
            Нажимая «${active ? 'Текущий тариф' : 'Подключить'}», вы принимаете условия <a href="/terms" target="_blank" style="color: var(--muted); text-decoration: underline;">Публичной оферты</a>
          </span>
        </article>
      `);

      card.querySelector('.billing-buy').onclick = () => {
        haptic('light');
        openPaymentMethodSheet(plan, selectedMonths, totalPrice);
      };
      grid.append(card);
    }
    root.append(grid);

    // Сравнение тарифов Free / Premium / Family
    const comparison = el(`
      <details class="card" style="margin-top: 18px; padding: 14px 16px; border-radius: 16px; cursor: pointer;">
        <summary style="font-weight: 600; font-size: 14px; outline: none; list-style: none; display: flex; justify-content: space-between; align-items: center;">
          <span style="display: flex; align-items: center; gap: 8px;">
            <span>⚖️</span>
            <span>Сравнить Free, Premium и Family</span>
          </span>
          <span style="opacity: 0.6; font-size: 12px;">Таблица ▼</span>
        </summary>
        <div style="margin-top: 14px; overflow-x: auto;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 1.5;">
            <thead>
              <tr style="border-bottom: 1px solid var(--border); color: var(--muted); text-align: left;">
                <th style="padding: 6px 4px;">Возможность</th>
                <th style="padding: 6px 4px; text-align: center;">Free</th>
                <th style="padding: 6px 4px; text-align: center; color: var(--brand, #6366f1); font-weight: 700;">Premium</th>
                <th style="padding: 6px 4px; text-align: center; color: #10b981; font-weight: 700;">Family</th>
              </tr>
            </thead>
            <tbody>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">Количество питомцев</td>
                <td style="padding: 8px 4px; text-align: center; color: var(--muted);">1</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">до 3</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">до 5</td>
              </tr>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">Семейный доступ (участники)</td>
                <td style="padding: 8px 4px; text-align: center; opacity: 0.35;">—</td>
                <td style="padding: 8px 4px; text-align: center; opacity: 0.35;">—</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600; color: #10b981;">до 5 чел.</td>
              </tr>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">AI-чат с питомцем и консультант</td>
                <td style="padding: 8px 4px; text-align: center; color: var(--muted);">Базовый</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">Безлимитно</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600; color: #10b981;">Пакет x2</td>
              </tr>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">История веса и графики</td>
                <td style="padding: 8px 4px; text-align: center; color: var(--muted);">14 дней</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">Вся история</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">Вся история</td>
              </tr>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">Свои корма в каталоге</td>
                <td style="padding: 8px 4px; text-align: center; color: var(--muted);">до 3</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">Без лимита</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">Без лимита</td>
              </tr>
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 8px 4px;">Фото в профиле питомца</td>
                <td style="padding: 8px 4px; text-align: center; color: var(--muted);">1 фото</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">до 3 фото</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">до 3 фото</td>
              </tr>
              <tr>
                <td style="padding: 8px 4px;">Экспорт отчёта для врача</td>
                <td style="padding: 8px 4px; text-align: center; opacity: 0.35;">—</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">✓ Есть</td>
                <td style="padding: 8px 4px; text-align: center; font-weight: 600;">✓ Есть</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    `);
    root.append(comparison);

    // Блок реферальной программы
    const refPromo = el(`
      <div class="card" style="margin-top: 18px; padding: 16px 18px; cursor: pointer; display: flex; align-items: center; justify-content: space-between; border-radius: 16px;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 28px;">🎁</span>
          <div>
            <strong style="font-size: 15px; display: block;">Позови друга в Миску</strong>
            <span class="muted small" style="display: block;">Тебе — Premium (до 45 дн.). Другу — 21 день trial.</span>
          </div>
        </div>
        <span style="font-size: 18px; opacity: 0.6;">→</span>
      </div>
    `);
    refPromo.onclick = () => {
      haptic('light');
      go(() => screenFriends());
    };
    root.append(refPromo);

    const noteText = bridge.isTelegram
      ? 'Оплата через СБП или банковской картой в Telegram.'
      : 'Безопасная оплата через СБП или банковской картой (ЮKassa).';
    root.append(el(`<p class="field-hint billing-note" style="margin-top: 16px; text-align: center;">${noteText}</p>`));
  }

  renderView();
  render([root]);
}

function openPaymentMethodSheet(plan, months = 1, totalPrice = null) {
  const finalPrice = totalPrice || (plan.prices?.[String(months)] || plan.price);
  const periodLabel = months === 1 ? '30 дней' : (months === 6 ? '6 месяцев' : '1 год');
  const savedEmail = localStorage.getItem('billing_email') || state.user?.email || '';
  const isTg = bridge.isTelegram;

  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card">
        <p class="sheet__title">Способ оплаты</p>
        <p class="field-hint" style="margin: 0 0 16px; font-size: 13px;">Тариф <b>${escape(plan.title)}</b> — ${escape(finalPrice)} ₽ на ${periodLabel}</p>

        <div style="margin: 0 0 14px; text-align: left;">
          <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 5px; color: var(--muted);">Email для электронного чека (54-ФЗ):</label>
          <input
            id="billing-receipt-email"
            type="email"
            placeholder="name@example.com"
            value="${escape(savedEmail)}"
            style="width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1.5px solid var(--border); background: var(--bg-card); color: var(--text); font-size: 14px;"
          >
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px;">
          <button type="button" class="btn-primary pay-method-sbp" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-radius: var(--radius-md, 12px); text-align: left; background: var(--brand, #4f46e5); color: #fff;">
            <span style="display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 24px; line-height: 1;">⚡</span>
              <span>
                <strong style="display: block; font-size: 15px; font-weight: 600;">Оплатить картой или через СБП</strong>
                <span style="display: block; font-size: 12px; opacity: 0.85; margin-top: 2px;">СБП, Т-Банк, Сбер, Мир, Visa, Mastercard</span>
              </span>
            </span>
            <span style="font-size: 18px; opacity: 0.8;">→</span>
          </button>

          ${isTg ? `
          <button type="button" class="btn-secondary pay-method-tg" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-radius: var(--radius-md, 12px); text-align: left;">
            <span style="display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 24px; line-height: 1;">💳</span>
              <span>
                <strong style="display: block; font-size: 15px; font-weight: 600;">Банковская карта в Telegram</strong>
                <span style="display: block; font-size: 12px; opacity: 0.75; margin-top: 2px;">Telegram Payments (SberPay, ЮMoney)</span>
              </span>
            </span>
            <span style="font-size: 18px; opacity: 0.6;">→</span>
          </button>
          ` : ''}
        </div>

        <p class="field-hint" style="margin: 14px 0 8px; font-size: 11.5px; line-height: 1.45; color: var(--muted); text-align: center;">
          Оформляя подписку, я соглашаюсь с <a href="/terms" target="_blank" style="color: var(--brand); text-decoration: underline;">Публичной офертой</a>, <a href="/privacy" target="_blank" style="color: var(--brand); text-decoration: underline;">Политикой конфиденциальности</a> и правилами автосписания средств каждые ${periodLabel}. Отменить подписку можно в любой момент в настройках профиля.
        </p>

        <button type="button" class="btn-ghost" data-cancel style="margin-top: 6px;">Отмена</button>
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

  document.body.classList.add('sheet-open');
  document.body.append(sheet);

  sheet.onclick = (e) => {
    if (e.target === sheet || e.target.closest('[data-cancel]')) {
      close();
    }
  };

  sheet.querySelector('.pay-method-sbp').onclick = async () => {
    haptic('light');
    const emailInput = sheet.querySelector('#billing-receipt-email');
    const email = (emailInput?.value || '').trim();
    if (!email || !email.includes('@') || email.length < 5) {
      toast('Укажите корректный email для чека');
      emailInput?.focus();
      return;
    }
    localStorage.setItem('billing_email', email);
    close();
    haptic('medium');
    toast('Создаём платёж...');
    try {
      const checkout = await api('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ tier: plan.tier, email, months }),
      });
      if (checkout.payment_id) {
        localStorage.setItem('last_payment_id', checkout.payment_id);
        const paymentInfo = {
          paymentId: checkout.payment_id,
          confirmationUrl: checkout.confirmation_url,
          tier: plan.tier,
          title: plan.title,
          months,
          finalPrice,
          createdAt: Date.now(),
        };
        try {
          localStorage.setItem('last_payment_info', JSON.stringify(paymentInfo));
        } catch (_) {}
      }
      if (!checkout.confirmation_url) throw new Error('ЮKassa не вернула ссылку на оплату');

      // 1. Открываем окно ожидания оплаты в приложении
      await go(() => screenBillingWaiting({
        paymentId: checkout.payment_id,
        confirmationUrl: checkout.confirmation_url,
        plan,
        months,
        finalPrice,
      }));

      // 2. Открываем защищенную страницу оплаты ЮKassa
      bridge.openLink(checkout.confirmation_url);
    } catch (err) {
      toast(err.message || 'Ошибка создания платежа');
    }
  };

  const tgBtn = sheet.querySelector('.pay-method-tg');
  if (tgBtn) {
    tgBtn.onclick = async () => {
      close();
      haptic('light');
      toast('Открываем оплату в Telegram...');
      try {
        const checkout = await api('/billing/telegram-invoice', {
          method: 'POST',
          body: JSON.stringify({ tier: plan.tier, months }),
        });
        if (checkout?.invoice_link) {
          if (typeof tg?.openInvoice === 'function') {
            tg.openInvoice(checkout.invoice_link, async (status) => {
              if (status === 'paid') {
                haptic('success');
                toast('Оплата прошла успешно!');
                await go(() => screenBillingWaiting());
              } else if (status === 'cancelled') {
                toast('Оплата отменена');
              } else if (status === 'failed') {
                toast('Платёж не удался. Попробуйте снова.');
              }
            });
            return;
          }
          bridge.openLink(checkout.invoice_link);
        }
      } catch (err) {
        toast(err.message || 'Ошибка создания счёта');
      }
    };
  }
}


export async function screenBillingWaiting({
  paymentId = null,
  confirmationUrl = null,
  plan = null,
  months = null,
  finalPrice = null,
} = {}) {
  const params = new URLSearchParams(location.search);
  const activePaymentId = paymentId || params.get('payment_id') || localStorage.getItem('last_payment_id');

  let savedInfo = null;
  try {
    const raw = localStorage.getItem('last_payment_info');
    if (raw) savedInfo = JSON.parse(raw);
  } catch (_) {}

  const activePlanTitle = plan?.title || savedInfo?.title || 'Миска Premium';
  const activeMonths = months || savedInfo?.months || 1;
  const activePrice = finalPrice || savedInfo?.finalPrice || '';
  const activeConfirmationUrl = confirmationUrl || savedInfo?.confirmationUrl || null;
  const periodLabel = activeMonths === 1 ? '1 месяц' : (activeMonths === 6 ? '6 месяцев' : '1 год');

  const root = el('<section class="billing-waiting"></section>');
  render([root]);

  let isMounted = true;
  let pollInterval = null;

  function cleanup() {
    isMounted = false;
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
  }

  function renderWaiting() {
    root.replaceChildren(
      backLink(() => {
        cleanup();
        go(() => screenBilling({ currentTier: state.user?.subscription_tier }));
      }),
      el(`
        <div class="billing-waiting__icon-wrap">
          <div class="billing-waiting__pulse"></div>
          <div class="billing-waiting__icon">⏳</div>
        </div>
      `),
      el(`
        <h1 style="margin: 0 0 8px; font-size: 22px;">Ожидаем подтверждения оплаты</h1>
        <p style="color: var(--muted); margin: 0 0 16px; font-size: 14px; max-width: 320px; line-height: 1.45;">
          Открыли страницу оплаты в ЮKassa. Завершите платёж (СБП, банковской картой или T-Pay).
        </p>
      `),
      el(`
        <div class="billing-waiting__card">
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Тариф</span>
            <strong>${escape(activePlanTitle)}</strong>
          </div>
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Период</span>
            <span>${escape(periodLabel)}</span>
          </div>
          ${activePrice ? `
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Сумма</span>
            <strong style="font-size: 15px;">${escape(activePrice)} ₽</strong>
          </div>
          ` : ''}
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Статус</span>
            <span class="billing-status-badge billing-status-badge--pending" id="waiting-status-label">
              <span class="spinner-inline" style="width:11px; height:11px; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; display:inline-block; animation:spin 1s linear infinite;"></span>
              Ожидает подтверждения
            </span>
          </div>
        </div>
      `),
      el(`
        <div class="billing-waiting__actions">
          ${activeConfirmationUrl ? `
          <button type="button" class="btn-primary" id="btn-reopen-checkout" style="display: flex; align-items: center; justify-content: center; gap: 8px;">
            <span>Открыть страницу оплаты</span>
            <span style="font-size: 16px;">↗</span>
          </button>
          <span style="font-size: 11.5px; color: var(--muted); margin-top: -4px;">
            Если окно оплаты случайно закрылось или не открылось
          </span>
          ` : ''}
          <button type="button" class="btn-secondary" id="btn-check-manual">
            Проверить статус
          </button>
          <button type="button" class="btn-ghost" id="btn-cancel-waiting" style="color: var(--muted); font-size: 13.5px;">
            Отменить и вернуться к тарифам
          </button>
        </div>
      `)
    );

    const reopenBtn = root.querySelector('#btn-reopen-checkout');
    if (reopenBtn && activeConfirmationUrl) {
      reopenBtn.onclick = () => {
        haptic('light');
        bridge.openLink(activeConfirmationUrl);
      };
    }

    const checkBtn = root.querySelector('#btn-check-manual');
    if (checkBtn) {
      checkBtn.onclick = () => {
        haptic('light');
        toast('Проверяем статус...');
        checkStatus(true);
      };
    }

    const cancelBtn = root.querySelector('#btn-cancel-waiting');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        haptic('medium');
        cleanup();
        renderCanceled('Оплата была отменена пользователем. Средства не списаны.');
      };
    }
  }

  function renderSuccess() {
    cleanup();
    haptic('success');
    try {
      localStorage.removeItem('last_payment_id');
      localStorage.removeItem('last_payment_info');
    } catch (_) {}

    api('/me').then((freshUser) => {
      if (freshUser) state.user = freshUser;
    }).catch(() => {});

    root.replaceChildren(
      el(`
        <div class="billing-waiting__icon-wrap">
          <div class="billing-waiting__icon billing-waiting__icon--success">✓</div>
        </div>
      `),
      el(`
        <h1 style="margin: 0 0 8px; font-size: 24px; color: var(--text);">🎉 Подписка оформлена!</h1>
        <p style="color: var(--muted); margin: 0 0 16px; font-size: 14px; max-width: 340px; line-height: 1.45;">
          Оплата прошла успешно. Спасибо за доверие и заботу о питомцах! Все возможности тарифа <b>${escape(activePlanTitle)}</b> уже активированы.
        </p>
      `),
      el(`
        <div class="billing-waiting__card">
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Тариф</span>
            <strong>${escape(activePlanTitle)}</strong>
          </div>
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Период</span>
            <span>${escape(periodLabel)}</span>
          </div>
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Статус</span>
            <span class="billing-status-badge billing-status-badge--succeeded">✓ Оплачено</span>
          </div>
        </div>
      `),
      el(`
        <div class="billing-waiting__actions">
          <button type="button" class="btn-primary" id="btn-to-pets">
            🐾 Отлично! Перейти к питомцам
          </button>
          <button type="button" class="btn-secondary" id="btn-to-sub">
            Управление подпиской
          </button>
        </div>
      `)
    );

    const petsBtn = root.querySelector('#btn-to-pets');
    if (petsBtn) {
      petsBtn.onclick = () => {
        haptic('light');
        state.activeTab = 'today';
        goTab('today');
      };
    }

    const subBtn = root.querySelector('#btn-to-sub');
    if (subBtn) {
      subBtn.onclick = () => {
        haptic('light');
        go(() => screenSubscription());
      };
    }
  }

  function renderCanceled(customText = '') {
    cleanup();
    haptic('warning');
    try {
      localStorage.removeItem('last_payment_id');
      localStorage.removeItem('last_payment_info');
    } catch (_) {}

    root.replaceChildren(
      el(`
        <div class="billing-waiting__icon-wrap">
          <div class="billing-waiting__icon billing-waiting__icon--canceled">✕</div>
        </div>
      `),
      el(`
        <h1 style="margin: 0 0 8px; font-size: 22px; color: var(--text);">Платёж отменён</h1>
        <p style="color: var(--muted); margin: 0 0 16px; font-size: 14px; max-width: 340px; line-height: 1.45;">
          ${escape(customText || 'Операция была отменена или не завершена в ЮKassa. Средства с карты не списывались. Вы можете повторить оплату в любой момент.')}
        </p>
      `),
      el(`
        <div class="billing-waiting__card">
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Тариф</span>
            <strong>${escape(activePlanTitle)}</strong>
          </div>
          <div class="billing-waiting__row">
            <span style="color: var(--muted);">Статус</span>
            <span class="billing-status-badge billing-status-badge--canceled">Отменено</span>
          </div>
        </div>
      `),
      el(`
        <div class="billing-waiting__actions">
          <button type="button" class="btn-primary" id="btn-retry-pay">
            Попробовать снова
          </button>
          <button type="button" class="btn-secondary" id="btn-back-plans">
            Вернуться к тарифам
          </button>
        </div>
      `)
    );

    const retryBtn = root.querySelector('#btn-retry-pay');
    if (retryBtn) {
      retryBtn.onclick = () => {
        haptic('light');
        go(() => screenBilling({ currentTier: state.user?.subscription_tier }));
      };
    }

    const backBtn = root.querySelector('#btn-back-plans');
    if (backBtn) {
      backBtn.onclick = () => {
        haptic('light');
        go(() => screenBilling({ currentTier: state.user?.subscription_tier }));
      };
    }
  }

  async function checkStatus(isManual = false) {
    if (!isMounted) return;
    try {
      const payment = activePaymentId
        ? await api(`/billing/payment/${encodeURIComponent(activePaymentId)}`)
        : await api('/billing/payment-latest');

      if (!isMounted) return;

      if (payment && (payment.paid || payment.status === 'succeeded')) {
        renderSuccess();
        return;
      }
      if (payment && payment.status === 'canceled') {
        renderCanceled();
        return;
      }
      if (isManual) {
        toast('Платёж ожидает оплаты...');
      }
    } catch (err) {
      try {
        const me = await api('/me');
        if (me && me.is_premium) {
          renderSuccess();
          return;
        }
      } catch (_) {}
      if (isManual) {
        toast('Не удалось уточнить статус');
      }
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
      checkStatus();
    }
  }

  function onFocus() {
    checkStatus();
  }

  renderWaiting();
  checkStatus();

  pollInterval = setInterval(() => {
    checkStatus();
  }, 2500);

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);
}


export async function screenBillingResult(successHint = true) {
  return screenBillingWaiting();
}
