import { api, apiStream } from '../api.js';
import { el, escape, markdown, render, toast, haptic, backLink, num, formatDate, confirmAction } from '../ui.js';
import { go } from '../nav.js';
import { state } from '../state.js';
import { screenStats } from './stats.js?v=20261007_09';
import { screenWeight } from './weight.js';
import { screenWater } from './water.js?v=20261007_09';
import { screenTreats } from './treats.js';

// Вопросы подобраны под темы, на которые автономный режим отвечает по
// записям (см. _INTENTS в app/services/ai/offline.py) — ни один не уходит
// в ответ «спроси что-нибудь другое».
const QUICK_QUESTIONS = [
  { label: '🥣 Как я питался?', text: 'Как я питался за последние 7 дней?' },
  { label: '⚖️ Что с моим весом?', text: 'Что происходит с моим весом за последний месяц?' },
  { label: '💧 Сколько я пил?', text: 'Сколько воды я выпил за последние 7 дней?' },
  { label: '🍽 Сколько мне есть?', text: 'Сколько мне есть в день?' },
  { label: '⏰ Расписание', text: 'Какое у меня расписание кормлений?' },
  { label: '🔥 Моя норма', text: 'Какая у меня норма калорий?' },
  { label: '🥫 Мой рацион', text: 'Какой у меня рацион?' },
  { label: '🦴 Лакомства', text: 'Много ли мне давали лакомств?' },
  { label: '🧀 Можно ли сыр?', text: 'Можно ли мне сыр?' },
  { label: '🥒 Можно ли огурец?', text: 'Можно ли мне огурец?' },
  { label: '🍫 Почему нельзя шоколад?', text: 'Почему нам нельзя шоколад?' },
  { label: '✅ Покормил', text: 'Я тебя покормил' },
];

const MODE_KEY = 'miska.chatMode';

function isoDate(value) {
  const text = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function petEmoji(species) {
  return species === 'dog' ? '🐶' : '🐱';
}

function finiteNumber(value, fallback = null) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function fmtValue(value, digits = 2) {
  const number = finiteNumber(value);
  return number === null ? '—' : num(number.toFixed(digits));
}

function scrollToBottom(node, smooth = false) {
  const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 140;
  if (!smooth && !nearBottom) return;
  requestAnimationFrame(() => {
    node.scrollTo({ top: node.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  });
}

const ACTIONS = {
  stats: {
    run: (petId, params) => go(() => screenStats(petId, {
      days: Number(params?.range_days) || 7,
      focusDate: isoDate(params?.focus_date),
    })),
  },
  weight: {
    run: (petId, params) => go(() => screenWeight(petId, {
      days: Number(params?.range_days) || 30,
      focusDate: isoDate(params?.focus_date),
    })),
  },
  water: {
    run: (petId, params) => go(() => screenWater(petId, {
      days: Number(params?.range_days) || 7,
      focusDate: isoDate(params?.focus_date),
    })),
  },
  treats: {
    run: (petId) => go(() => screenTreats(petId)),
  },
};

function createSvgNode(name, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function visualActionButton(visual, petId) {
  if (!visual.action_id || !ACTIONS[visual.action_id]) return null;
  const button = el(`<button class="chat__visual-action" type="button">${escape(visual.action_label || 'Открыть')}</button>`);
  button.onclick = () => {
    haptic('soft');
    void ACTIONS[visual.action_id].run(petId, visual);
  };
  return button;
}

function visualShell(visual) {
  const card = el('<section class="chat__visual card"></section>');
  const head = el(`
    <div class="chat__visual-head">
      <div>
        <h3 class="chat__visual-title">${escape(visual.title || '')}</h3>
        ${visual.subtitle ? `<p class="chat__visual-subtitle">${escape(visual.subtitle)}</p>` : ''}
      </div>
    </div>
  `);
  card.append(head);
  return card;
}

function renderMetricCard(visual, petId) {
  const card = visualShell(visual);
  const grid = el('<div class="chat__metric-grid"></div>');
  for (const item of (visual.items || []).slice(0, 3)) {
    const value = item.value === '—' ? '—' : escape(String(item.value));
    grid.append(el(`
      <div class="chat__metric">
        <strong>${value}${item.unit ? `<span class="chat__metric-unit">${escape(item.unit)}</span>` : ''}</strong>
        <span>${escape(item.label || '')}</span>
      </div>
    `));
  }
  card.append(grid);
  const action = visualActionButton(visual, petId);
  if (action) card.append(action);
  return card;
}

function formatWeightDeltaKg(deltaKg) {
  const grams = Math.round(deltaKg * 1000);
  if (grams === 0) return 'без изменений';
  return `${grams > 0 ? '+' : ''}${grams} г`;
}

function feedingStatusLabel(status) {
  return {
    fed: 'Покормлено',
    skipped: 'Пропущено',
    pending: 'Ждёт отметки',
    snoozed: 'Отложено',
  }[status] || status;
}

function feedingPortionsText(feeding) {
  if (!feeding?.portions?.length) return 'Порция не сохранена в снимке';
  return feeding.portions
    .map((portion) => `${num(portion.grams)} г${portion.food_title ? ` — ${escape(portion.food_title)}` : ''}`)
    .join('<br>');
}

function formatLocalDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ru', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function renderWaterDayEventCard(host, { petId, visual, focusDate }) {
  if (!focusDate) return;
  host.replaceChildren(el('<p class="muted small">Загружаю записи воды…</p>'));
  try {
    const rangeDays = Number(visual?.range_days) || 7;
    const data = await api(
      `/pets/${petId}/water?days=${rangeDays}&limit=100&focus_date=${encodeURIComponent(focusDate)}`,
    );
    const items = Array.isArray(data.items) ? data.items : [];
    const selectedDaily = (data.daily || []).find((item) => String(item.date) === String(focusDate));
    const selectedAmount = Number(selectedDaily?.amount_ml ?? items.reduce((sum, item) => sum + Number(item.amount_ml || 0), 0));
    const card = el(`
      <section class="chat__event-card chat__event-card--water" aria-live="polite">
        <div class="chat__event-head">
          <div>
            <span class="chat__event-kicker">💧 Вода за день</span>
            <strong class="chat__event-title">${escape(formatDate(focusDate))}</strong>
          </div>
          <span class="chat__event-value">${num(selectedAmount)} мл</span>
        </div>
        <div class="chat__event-meta">
          <span>${items.length ? `${items.length} ${items.length === 1 ? 'запись' : 'записей'}` : 'нет записей'}</span>
          <span>свободная вода</span>
        </div>
        <div class="chat__event-list"></div>
        <p class="chat__event-status" hidden></p>
      </section>
    `);
    const list = card.querySelector('.chat__event-list');
    const status = card.querySelector('.chat__event-status');
    const showStatus = (message, kind = 'success') => {
      status.textContent = message;
      status.dataset.kind = kind;
      status.hidden = !message;
    };

    if (!items.length) {
      list.append(el('<p class="muted small">В этот день вода ещё не зарегистрирована.</p>'));
    } else {
      for (const item of items) {
        const row = el(`
          <article class="chat__event-item" data-water-id="${Number(item.id)}">
            <div class="chat__event-item-main">
              <strong>${num(item.amount_ml)} мл</strong>
              <span class="muted small">${escape(formatLocalDateTime(item.drank_at))}</span>
            </div>
            <div class="chat__event-item-actions">
              <button type="button" class="btn-inline chat__water-edit">Изменить</button>
              <button type="button" class="btn-inline btn-danger chat__water-delete">Удалить</button>
            </div>
            <form class="chat__water-form" hidden novalidate>
              <label>
                <span class="label-text">Объём, мл</span>
                <input type="number" name="amount_ml" min="1" max="5000" step="1" inputmode="numeric" required value="${Number(item.amount_ml)}">
              </label>
              <p class="error chat__event-error" hidden></p>
              <div class="chat__event-form-actions">
                <button type="submit" class="btn-primary">Сохранить</button>
                <button type="button" class="btn-secondary chat__water-cancel">Отмена</button>
              </div>
            </form>
          </article>
        `);
        const edit = row.querySelector('.chat__water-edit');
        const remove = row.querySelector('.chat__water-delete');
        const form = row.querySelector('.chat__water-form');
        const error = row.querySelector('.chat__event-error');

        edit.onclick = () => {
          form.hidden = !form.hidden;
          if (!form.hidden) form.querySelector('input')?.focus();
        };
        row.querySelector('.chat__water-cancel').onclick = () => {
          form.hidden = true;
          error.hidden = true;
        };
        form.onsubmit = async (event) => {
          event.preventDefault();
          error.hidden = true;
          const amount = Number(new FormData(form).get('amount_ml'));
          if (!Number.isInteger(amount) || amount < 1 || amount > 5000) {
            error.textContent = 'Введите объём от 1 до 5000 мл';
            error.hidden = false;
            return;
          }
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            await api(`/pets/${petId}/water/${Number(item.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ amount_ml: amount }),
            });
            item.amount_ml = amount;
            await renderWaterDayEventCard(host, { petId, visual, focusDate });
            toast('Запись воды обновлена');
            haptic('soft');
          } catch (err) {
            error.textContent = err.message || 'Не удалось обновить запись';
            error.hidden = false;
          } finally {
            submit.disabled = false;
          }
        };

        remove.onclick = async () => {
          if (!(await confirmAction(`Удалить запись ${Number(item.amount_ml)} мл за ${formatLocalDateTime(item.drank_at)}?`))) return;
          remove.disabled = true;
          try {
            await api(`/pets/${petId}/water/${Number(item.id)}`, { method: 'DELETE' });
            await renderWaterDayEventCard(host, { petId, visual, focusDate });
            toast('Запись воды удалена');
            haptic('soft');
          } catch (err) {
            remove.disabled = false;
            showStatus(err.message || 'Не удалось удалить запись', 'error');
          }
        };
        list.append(row);
      }
    }
    host.replaceChildren(card);
  } catch (err) {
    host.replaceChildren(el(`<p class="error">${escape(err.message || 'Не удалось загрузить записи воды')}</p>`));
  }
}

async function renderFeedingDayEventCard(host, { petId, visual, focusDate }) {
  if (!focusDate) return;
  host.replaceChildren(el('<p class="muted small">Загружаю кормления…</p>'));
  try {
    const items = await api(
      `/pets/${petId}/feedings?from=${encodeURIComponent(focusDate)}&to=${encodeURIComponent(focusDate)}`,
    );
    const card = el(`
      <section class="chat__event-card chat__event-card--feeding" aria-live="polite">
        <div class="chat__event-head">
          <div>
            <span class="chat__event-kicker">🥣 Кормления</span>
            <strong class="chat__event-title">${escape(formatDate(focusDate))}</strong>
          </div>
          <span class="chat__event-value">${items.length}</span>
        </div>
        <div class="chat__event-list"></div>
        <p class="chat__event-status" hidden></p>
      </section>
    `);
    const list = card.querySelector('.chat__event-list');
    const status = card.querySelector('.chat__event-status');

    const reload = () => renderFeedingDayEventCard(host, { petId, visual, focusDate });

    if (!items.length) {
      list.append(el('<p class="muted small">На этот день запланированных кормлений нет.</p>'));
    } else {
      for (const feeding of items) {
        const scheduled = feeding.scheduled_at ? new Date(feeding.scheduled_at) : null;
        const canMark = Boolean(
          scheduled &&
          scheduled <= new Date() &&
          (feeding.status === 'pending' || feeding.status === 'snoozed'),
        );
        const row = el(`
          <article class="chat__event-item chat__feeding-item">
            <div class="chat__event-item-main">
              <strong>${scheduled ? escape(scheduled.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })) : '—'}</strong>
              <span class="chat__feeding-status chat__feeding-status--${escape(feeding.status)}">${escape(feedingStatusLabel(feeding.status))}</span>
            </div>
            <div class="chat__event-portions">${feedingPortionsText(feeding)}</div>
            ${canMark ? `
              <div class="chat__event-actions chat__feeding-actions">
                <button type="button" class="btn-primary" data-feed-action="fed">Покормил</button>
                <button type="button" class="btn-secondary" data-feed-action="snooze">Позже</button>
                <button type="button" class="btn-inline btn-danger" data-feed-action="skipped">Пропустить</button>
              </div>` : ''}
            ${feeding.fed_at ? `<p class="chat__event-meta">Отмечено: ${escape(formatLocalDateTime(feeding.fed_at))}</p>` : ''}
          </article>
        `);

        for (const button of row.querySelectorAll('[data-feed-action]')) {
          button.onclick = async () => {
            const action = button.dataset.feedAction;
            button.disabled = true;
            try {
              const response = await api(`/pets/${petId}/feedings/${feeding.id}/${action}`, { method: 'POST' });
              if (action === 'fed' && response?.shift_offer) {
                // Само предложение сдвига остаётся частью существующего UX
                // «Сегодня»; карточка AI не меняет расписание автоматически.
                status.textContent = `Кормление отмечено. Доступно предложение сдвинуть ${response.shift_offer.affected_count} кормлений.`;
                status.hidden = false;
              }
              haptic('medium');
              await reload();
              toast(action === 'fed' ? 'Кормление отмечено' : action === 'skipped' ? 'Кормление пропущено' : 'Кормление отложено');
            } catch (err) {
              button.disabled = false;
              status.textContent = err.message || 'Не удалось изменить кормление';
              status.dataset.kind = 'error';
              status.hidden = false;
            }
          };
        }
        list.append(row);
      }
    }
    const action = visualActionButton(visual, petId);
    if (action) card.append(action);
    host.replaceChildren(card);
  } catch (err) {
    host.replaceChildren(el(`<p class="error">${escape(err.message || 'Не удалось загрузить кормления')}</p>`));
  }
}

function renderWeightEventCard(host, { petId, points, pointIndex }) {
  const point = points[pointIndex];
  if (!point?.rawLabel) return;
  const previous = points[pointIndex - 1] || null;
  const previousValue = point.previousValue ?? previous?.value ?? null;
  const previousDate = point.previousRawLabel ?? previous?.rawLabel ?? null;
  const source = point.source === 'manual' ? 'вручную' : point.source;

  const card = el(`
    <section class="chat__event-card" aria-live="polite">
      <div class="chat__event-head">
        <div>
          <span class="chat__event-kicker">⚖️ Взвешивание</span>
          <strong class="chat__event-title">${escape(formatDate(point.rawLabel))}</strong>
        </div>
        <span class="chat__event-value">${fmtValue(point.value, 2)} кг</span>
      </div>
      <div class="chat__event-meta">
        <span>${previousValue === null ? 'первое измерение в выбранном периоде' : `${escape(formatWeightDeltaKg(point.value - previousValue))} к предыдущему${previousDate ? ` · ${escape(formatDate(previousDate))}` : ''}`}</span>
        <span>${escape(source)}</span>
      </div>
      <div class="chat__event-actions">
        <button type="button" class="btn-secondary chat__event-edit-btn">Изменить</button>
        <button type="button" class="btn-inline btn-danger chat__event-delete-btn">Удалить</button>
      </div>
      <form class="chat__event-edit-form" hidden novalidate>
        <label>
          <span class="label-text">Вес, кг</span>
          <input type="number" name="weight_kg" min="0.1" max="120" step="0.01" inputmode="decimal" required value="${escape(String(point.value))}">
        </label>
        <p class="error chat__event-error" hidden></p>
        <div class="chat__event-form-actions">
          <button type="submit" class="btn-primary">Сохранить</button>
          <button type="button" class="btn-secondary chat__event-cancel-btn">Отмена</button>
        </div>
      </form>
      <p class="chat__event-status" hidden></p>
    </section>
  `);

  const valueNode = card.querySelector('.chat__event-value');
  const deltaNode = card.querySelector('.chat__event-meta span:first-child');
  const editBtn = card.querySelector('.chat__event-edit-btn');
  const deleteBtn = card.querySelector('.chat__event-delete-btn');
  const form = card.querySelector('.chat__event-edit-form');
  const errorNode = card.querySelector('.chat__event-error');
  const statusNode = card.querySelector('.chat__event-status');

  const setStatus = (message, kind = 'success') => {
    statusNode.textContent = message;
    statusNode.dataset.kind = kind;
    statusNode.hidden = !message;
  };

  editBtn.onclick = () => {
    form.hidden = !form.hidden;
    if (!form.hidden) form.querySelector('input')?.focus();
  };

  card.querySelector('.chat__event-cancel-btn').onclick = () => {
    form.hidden = true;
    errorNode.hidden = true;
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    errorNode.hidden = true;
    const raw = Number(new FormData(form).get('weight_kg'));
    if (!Number.isFinite(raw) || raw < 0.1 || raw > 120) {
      errorNode.textContent = 'Введите вес от 0,1 до 120 кг';
      errorNode.hidden = false;
      return;
    }
    const weight = Math.round(raw * 100) / 100;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await api(`/pets/${petId}/weight`, {
        method: 'POST',
        body: JSON.stringify({ weight_kg: weight, measured_at: point.rawLabel }),
      });
      point.value = weight;
      valueNode.textContent = `${num(weight)} кг`;
      const prevValue = point.previousValue ?? points[pointIndex - 1]?.value;
      deltaNode.textContent = prevValue === undefined || prevValue === null
        ? 'первое измерение в выбранном периоде'
        : `${formatWeightDeltaKg(weight - prevValue)} к предыдущему${point.previousRawLabel ? ` · ${formatDate(point.previousRawLabel)}` : ''}`;
      form.hidden = true;
      state.pet = null;
      setStatus('Взвешивание обновлено. График в этом сообщении остаётся снимком ответа AI.', 'success');
      toast('Взвешивание обновлено');
    } catch (error) {
      errorNode.textContent = error.message || 'Не удалось обновить взвешивание';
      errorNode.hidden = false;
    } finally {
      submit.disabled = false;
    }
  };

  deleteBtn.onclick = async () => {
    if (!(await confirmAction(`Удалить взвешивание за ${formatDate(point.rawLabel)}?`))) return;
    deleteBtn.disabled = true;
    editBtn.disabled = true;
    try {
      await api(`/pets/${petId}/weight/${point.rawLabel}`, { method: 'DELETE' });
      setStatus('Взвешивание удалено. График в этом сообщении остаётся историческим снимком ответа AI.', 'success');
      deleteBtn.disabled = true;
      editBtn.disabled = true;
      form.hidden = true;
      card.classList.add('chat__event-card--deleted');
      state.pet = null;
      toast('Взвешивание удалено');
    } catch (error) {
      setStatus(error.message || 'Не удалось удалить взвешивание', 'error');
      deleteBtn.disabled = false;
      editBtn.disabled = false;
    }
  };

  host.replaceChildren(card);
}

function renderLineChart(visual, petId) {
  const card = visualShell(visual);
  const points = (visual.points || [])
    .map((point) => ({
      label: String(point.label || ''),
      rawLabel: isoDate(point.rawLabel),
      value: finiteNumber(point.value),
      source: String(point.source || 'manual'),
      previousValue: finiteNumber(point.previousValue),
      previousRawLabel: isoDate(point.previousRawLabel),
      deltaFromPrevious: finiteNumber(point.deltaFromPrevious),
    }))
    .filter((point) => point.value !== null)
    .slice(-20);
  if (!points.length) return null;

  const width = 320;
  const height = 150;
  const pad = { left: 20, right: 12, top: 16, bottom: 30 };
  const values = points.map((point) => point.value);
  const target = finiteNumber(visual.target);
  const minRaw = Math.min(...values, ...(target === null ? [] : [target]));
  const maxRaw = Math.max(...values, ...(target === null ? [] : [target]));
  const spread = Math.max(maxRaw - minRaw, 0.1);
  const min = minRaw - spread * 0.12;
  const max = maxRaw + spread * 0.12;
  const x = (index) => points.length === 1
    ? (width - pad.left - pad.right) / 2 + pad.left
    : pad.left + index * (width - pad.left - pad.right) / (points.length - 1);
  const y = (value) => pad.top + (max - value) * (height - pad.top - pad.bottom) / (max - min);

  const chart = document.createElement('div');
  chart.className = 'chat__line-chart';
  const svg = createSvgNode('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': `${visual.title}: ${fmtValue(visual.current, 2)} ${visual.unit || ''}`,
  });
  const title = createSvgNode('title');
  title.textContent = `${visual.title}: ${fmtValue(visual.current, 2)} ${visual.unit || ''}`;
  svg.append(title);

  for (let i = 0; i < 3; i += 1) {
    const gy = pad.top + i * (height - pad.top - pad.bottom) / 2;
    svg.append(createSvgNode('line', { x1: pad.left, y1: gy, x2: width - pad.right, y2: gy, class: 'chat__chart-grid' }));
  }

  if (target !== null && target >= min && target <= max) {
    const ty = y(target);
    svg.append(createSvgNode('line', {
      x1: pad.left, y1: ty, x2: width - pad.right, y2: ty,
      class: 'chat__chart-target',
    }));
  }

  const polyline = createSvgNode('polyline', {
    points: points.map((point, index) => `${x(index)},${y(point.value)}`).join(' '),
    class: 'chat__chart-line',
    fill: 'none',
  });
  svg.append(polyline);

  const eventHost = el('<div class="chat__event-host" aria-live="polite"></div>');
  let selectedCircle = null;

  points.forEach((point, index) => {
    const hit = createSvgNode('circle', {
      cx: x(index),
      cy: y(point.value),
      r: 11,
      fill: 'transparent',
      class: 'chat__chart-point-hit',
    });
    const circle = createSvgNode('circle', {
      cx: x(index), cy: y(point.value), r: index === points.length - 1 ? 4 : 3,
      class: 'chat__chart-point',
    });
    if (point.rawLabel && visual.action_id && ACTIONS[visual.action_id]) {
      circle.classList.add('chat__chart-point--interactive');
      const selectPoint = () => {
        haptic('soft');
        selectedCircle?.classList.remove('chat__chart-point--selected');
        circle.classList.add('chat__chart-point--selected');
        selectedCircle = circle;
        renderWeightEventCard(eventHost, { petId, points, pointIndex: index });
      };
      hit.addEventListener('click', selectPoint);
      hit.setAttribute('tabindex', '0');
      hit.setAttribute('role', 'button');
      hit.setAttribute('aria-label', `${point.label}: ${fmtValue(point.value, 2)} ${visual.unit || ''}. Нажмите для карточки измерения.`.trim());
      hit.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        selectPoint();
      });
    }
    svg.append(hit, circle);
  });

  if (target !== null && target >= min && target <= max) {
    const label = createSvgNode('text', {
      x: width - pad.right, y: Math.max(10, y(target) - 5), class: 'chat__chart-target-label',
      'text-anchor': 'end',
    });
    label.textContent = `цель ${fmtValue(target, 2)}`;
    svg.append(label);
  }

  chart.append(svg);
  const labels = el(`
    <div class="chat__chart-labels">
      <span>${escape(points[0].label)}</span>
      <strong>${fmtValue(visual.current, 2)} ${escape(visual.unit || '')}</strong>
      <span>${escape(points[points.length - 1].label)}</span>
    </div>
  `);
  card.append(chart, labels, eventHost);
  const delta = finiteNumber(visual.delta);
  if (delta !== null) {
    card.append(el(`<p class="chat__chart-note">Изменение за период: <strong>${delta > 0 ? '+' : ''}${fmtValue(delta, 2)} ${escape(visual.unit || '')}</strong></p>`));
  }
  const action = visualActionButton(visual, petId);
  if (action) card.append(action);
  if (visual.action_id && ACTIONS[visual.action_id] && points.some((point) => point.rawLabel)) {
    card.append(el('<p class="chat__visual-footnote">Нажмите на точку, чтобы открыть карточку измерения. Из карточки можно изменить или удалить запись.</p>'));
  }
  return card;
}

function renderBarChart(visual, petId) {
  const bars = (visual.bars || [])
    .map((bar) => ({
      label: String(bar.label || ''),
      rawLabel: isoDate(bar.rawLabel),
      value: Math.max(0, finiteNumber(bar.value, 0)),
    }))
    .slice(-14);
  if (!bars.length) return null;

  const card = visualShell(visual);
  const max = Math.max(...bars.map((bar) => bar.value), 1);
  const chart = el('<div class="chat__bar-chart"></div>');
  chart.style.gridTemplateColumns = `repeat(${bars.length}, minmax(13px, 1fr))`;
  chart.setAttribute('aria-label', `${visual.title}: среднее ${visual.average ?? 0} ${visual.unit || ''} в день`);

  for (const bar of bars) {
    const column = el('<button class="chat__bar-column" type="button"></button>');
    column.setAttribute('aria-label', `${bar.label}: ${num(bar.value)} ${visual.unit || ''}`.trim());
    const value = el(`<span class="chat__bar-value">${escape(String(bar.value))}</span>`);
    const track = el('<span class="chat__bar-track"><span class="chat__bar-fill"></span></span>');
    track.querySelector('.chat__bar-fill').style.height = `${Math.max(bar.value > 0 ? 6 : 0, (bar.value / max) * 100)}%`;
    column.append(value, track, el(`<span class="chat__bar-label">${escape(bar.label)}</span>`));
    column.onclick = () => {
      if (!bar.rawLabel) return;
      haptic('soft');
      const eventHost = card.querySelector('.chat__event-host') || el('<div class="chat__event-host" aria-live="polite"></div>');
      if (!eventHost.parentNode) card.append(eventHost);
      if (visual.action_id === 'water') {
        void renderWaterDayEventCard(eventHost, { petId, visual, focusDate: bar.rawLabel });
        return;
      }
      if (visual.action_id === 'stats' || visual.kind === 'feeding') {
        void renderFeedingDayEventCard(eventHost, { petId, visual, focusDate: bar.rawLabel });
        return;
      }
      if (visual.action_id && ACTIONS[visual.action_id]) {
        void ACTIONS[visual.action_id].run(petId, {
          range_days: visual.range_days,
          focus_date: bar.rawLabel,
        });
      }
    };
    chart.append(column);
  }
  card.append(chart, el('<div class="chat__event-host" aria-live="polite"></div>'));
  card.append(el(`
    <p class="chat__chart-note">Среднее: <strong>${escape(String(visual.average ?? 0))} ${escape(visual.unit || '')}/день</strong>
      · сегодня: <strong>${escape(String(visual.today ?? 0))} ${escape(visual.unit || '')}</strong></p>
  `));
  const scopeNote = visual.scope === 'logged_free_water_only'
    ? 'Показаны только зарегистрированные записи свободной воды.'
    : '';
  if (scopeNote) card.append(el(`<p class="chat__visual-footnote">${escape(scopeNote)}</p>`));
  const action = visualActionButton(visual, petId);
  if (action) card.append(action);
  if (visual.action_id && ACTIONS[visual.action_id] && bars.some((bar) => bar.rawLabel)) {
    card.append(el('<p class="chat__visual-footnote">Нажмите на столбец, чтобы открыть этот день.</p>'));
  }
  return card;
}

function renderVisual(visual, petId) {
  if (!visual || typeof visual !== 'object') return null;
  if (visual.type === 'metric_card') return renderMetricCard(visual, petId);
  if (visual.type === 'line_chart') return renderLineChart(visual, petId);
  if (visual.type === 'bar_chart') return renderBarChart(visual, petId);
  return null;
}

function renderVisuals(host, visuals, petId) {
  const valid = (Array.isArray(visuals) ? visuals : [])
    .map((visual) => renderVisual(visual, petId))
    .filter(Boolean)
    .slice(0, 3);
  host.replaceChildren(...valid);
  host.hidden = !valid.length;
}

function renderActions(host, actions, petId) {
  const valid = (Array.isArray(actions) ? actions : [])
    .filter((action) => ACTIONS[action.id])
    .slice(0, 3);
  if (!valid.length) {
    host.hidden = true;
    return;
  }
  host.replaceChildren();
  for (const action of valid) {
    const button = el(`<button class="chat__action-btn" type="button">${escape(action.label || action.id)}</button>`);
    button.onclick = () => {
      haptic('soft');
      void ACTIONS[action.id].run(petId, action);
    };
    host.append(button);
  }
  host.hidden = false;
}

function addFeedbackControls(bubble, petId, messageId, current = null) {
  if (!messageId) return;
  const controls = el(`<div class="chat__feedback" aria-label="Оценить ответ">
    <span class="muted small">Ответ полезен?</span>
    <button type="button" class="btn-inline chat__feedback-btn" data-value="1" aria-label="Полезно">👍</button>
    <button type="button" class="btn-inline chat__feedback-btn" data-value="-1" aria-label="Не полезно">👎</button>
  </div>`);
  for (const button of controls.querySelectorAll('.chat__feedback-btn')) {
    const value = Number(button.dataset.value);
    if (value === Number(current)) button.classList.add('is-active');
    button.onclick = async () => {
      try {
        await api(`/pets/${petId}/chat/${messageId}/feedback`, { method: 'POST', body: JSON.stringify({ value }) });
        controls.querySelectorAll('.chat__feedback-btn').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.value) === value));
      } catch (error) {
        toast(error.message || 'Не удалось сохранить оценку');
      }
    };
  }
  bubble.querySelector('.chat__bubble')?.append(controls);
}

function messageBubble(message, pet) {
  const isUser = message.role === 'user';
  const bubble = el(`
    <article class="chat__message chat__message--${isUser ? 'user' : 'assistant'}">
      ${isUser ? '' : `<div class="chat__avatar" aria-hidden="true">${petEmoji(pet.species)}</div>`}
      <div class="chat__bubble">
        <div class="chat__content">${isUser ? escape(message.content) : markdown(message.content)}</div>
        ${isUser ? '' : '<div class="chat__visuals" hidden></div><div class="chat__actions" hidden></div>'}
      </div>
    </article>
  `);
  if (!isUser) {
    const ui = message.ui || {};
    renderVisuals(bubble.querySelector('.chat__visuals'), ui.visuals, pet.id);
    if (!ui.visuals?.length) renderActions(bubble.querySelector('.chat__actions'), ui.actions, pet.id);
    addFeedbackControls(bubble, pet.id, message.id, message.feedback);
  }
  return bubble;
}

function welcomeMessage(pet) {
  const emoji = petEmoji(pet.species);
  const species = pet.species === 'dog' ? 'dog' : (pet.species === 'cat' ? 'cat' : pet.species);
  let welcomeText = `Привет! Я помогу разобраться с питанием, весом, водой и расписанием ${escape(pet.name)} 🐾`;
  if (species === 'cat') {
    welcomeText = `Привет! Это ${escape(pet.name)}. Спроси меня про еду, воду, вес или расписание — я за всем слежу 🐾`;
  } else if (species === 'dog') {
    welcomeText = `Привет! Я ${escape(pet.name)}! Рад тебя видеть! Спроси меня про кормления, расписание, воду или вес 🐾`;
  } else if (species === 'rabbit') {
    welcomeText = `Привет… Я ${escape(pet.name)} 🐾 Давай вместе спокойно посмотрим расписание или воду.`;
  } else if (species === 'parrot' || species === 'bird') {
    welcomeText = `Привет! Я ${escape(pet.name)}! 🦜 Расскажу всё про кормления, расписание и лакомства!`;
  } else if (species === 'hamster' || species === 'rodent') {
    welcomeText = `Привет, это ${escape(pet.name)} 🐹 Всё под контролем — спрашивай про расписание и еду!`;
  }
  return el(`
    <article class="chat__message chat__message--assistant">
      <div class="chat__avatar" aria-hidden="true">${emoji}</div>
      <div class="chat__bubble">
        <div class="chat__content">${welcomeText}</div>
      </div>
    </article>
  `);
}

function errorBubble(message, retry) {
  const bubble = el(`
    <article class="chat__message chat__message--assistant chat__message--error">
      <div class="chat__avatar" aria-hidden="true">😿</div>
      <div class="chat__bubble">
        <div class="chat__content">${escape(message)}</div>
        <button class="chat__retry" type="button">Повторить</button>
      </div>
    </article>
  `);
  bubble.querySelector('.chat__retry').onclick = retry;
  return bubble;
}

function streamingBubble(pet) {
  return el(`
    <article class="chat__message chat__message--assistant chat__message--streaming" aria-live="polite">
      <div class="chat__avatar" aria-hidden="true">${petEmoji(pet.species)}</div>
      <div class="chat__bubble">
        <div class="chat__typing">
          <span class="chat__typing-dot"></span>
          <span class="chat__typing-dot"></span>
          <span class="chat__typing-dot"></span>
          <span class="chat__typing-label">Смотрю данные…</span>
        </div>
        <div class="chat__content" hidden></div>
        <div class="chat__visuals" hidden></div>
        <div class="chat__actions" hidden></div>
      </div>
    </article>
  `);
}

function renderHistory(messages, list, pet) {
  list.replaceChildren();
  if (!messages.length) {
    list.append(welcomeMessage(pet));
    return;
  }
  for (const message of messages) list.append(messageBubble(message, pet));
}

export async function screenChat(petId) {
  const petData = state.pet?.pet?.id === petId ? state.pet : await api(`/pets/${petId}`);
  const pet = petData.pet;
  const species = pet.species === 'dog' ? 'dog' : 'cat';

  const shell = el(`
    <section class="chat-screen" aria-label="Чат с помощником">
      <header class="chat__header">
        <div class="chat__pet-avatar" aria-hidden="true">${petEmoji(species)}</div>
        <div class="chat__header-copy">
          <h1>Помощник Миски</h1>
          <p class="chat__subtitle">${escape(pet.name)} · ${species === 'dog' ? 'собака' : 'кошка'}</p>
        </div>
        <button class="chat__clear" type="button" aria-label="Очистить чат" title="Очистить чат">🧹</button>
      </header>

      <div class="chat__mode">
        <div class="chat__mode-switch" role="group" aria-label="Режим помощника">
          <button type="button" data-mode="offline" aria-pressed="true">Автономный</button>
          <button type="button" data-mode="ai" aria-pressed="false" disabled>AI</button>
        </div>
        <p class="chat__mode-hint field-hint" aria-live="polite"></p>
      </div>

      <div class="chat__messages" role="log" aria-live="polite" aria-relevant="additions text"></div>

      <div class="chat__quick" aria-label="Быстрые вопросы">
        ${QUICK_QUESTIONS.map((item) => `
          <button class="chat__quick-btn" type="button" data-question="${escape(item.text)}">${item.label}</button>
        `).join('')}
      </div>

      <form class="chat__composer" novalidate>
        <label class="chat__input-wrap">
          <span class="sr-only">Сообщение помощнику</span>
          <textarea class="chat__input" rows="1" maxlength="4000" placeholder="Спросить про ${escape(pet.name)}…"
                    enterkeyhint="send" autocomplete="off" spellcheck="true"></textarea>
        </label>
        <button class="chat__send" type="submit" aria-label="Отправить">➤</button>
      </form>
      <p class="chat__hint">Ответы помогают разобраться в данных приложения и не заменяют ветеринара.</p>
    </section>
  `);

  const list = shell.querySelector('.chat__messages');
  const form = shell.querySelector('.chat__composer');
  const input = shell.querySelector('.chat__input');
  const send = shell.querySelector('.chat__send');
  const quick = shell.querySelector('.chat__quick');
  const modeButtons = [...shell.querySelectorAll('[data-mode]')];
  const modeHint = shell.querySelector('.chat__mode-hint');
  const clearButton = shell.querySelector('.chat__clear');

  let sending = false;
  let plan = null;
  let quota = null;
  let mode = 'offline';
  let hasHistory = false;

  function savedMode() {
    try {
      return localStorage.getItem(MODE_KEY);
    } catch {
      return null;
    }
  }

  function paintMode() {
    const aiAvailable = Boolean(plan?.ai_available);
    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
      button.disabled = sending || (button.dataset.mode === 'ai' && !aiAvailable);
    }
    // Одна строка под переключателем: счётчик AI — только в режиме AI, где
    // он что-то значит. Без пометки об автономном режиме ответ из записей
    // выдавал бы себя за помощника.
    if (mode === 'offline') {
      modeHint.textContent = 'Автономный режим: отвечаю по вашим записям, без участия AI, и не трачу лимит.'
        + (plan && !aiAvailable ? ' AI пока не подключён.' : '');
    } else {
      modeHint.textContent = quota
        ? `AI: запросов сегодня ${quota.daily_used} из ${quota.daily_limit}.`
        : 'Отвечает AI-помощник.';
    }
    // В автономном режиме готовые вопросы — главный способ спросить, поэтому
    // они не прячутся после первого сообщения.
    quick.hidden = mode !== 'offline' && hasHistory;
  }

  async function refreshPlan() {
    try {
      // Лимит и режим берём одним заходом: на телефоне лишний круг к серверу
      // заметнее, чем второй маленький ответ.
      [quota, plan] = await Promise.all([
        api(`/pets/${pet.id}/chat/quota`),
        api(`/pets/${pet.id}/chat/plan`),
      ]);
    } catch {
      // без плана остаёмся в автономном режиме — он работает всегда
    }
    const saved = savedMode();
    mode = !plan?.ai_available
      ? 'offline'
      : (saved === 'ai' || saved === 'offline' ? saved : (plan.offline ? 'offline' : 'ai'));
    paintMode();
  }
  void refreshPlan();

  for (const button of modeButtons) {
    button.onclick = () => {
      if (button.disabled || button.dataset.mode === mode) return;
      haptic('soft');
      mode = button.dataset.mode;
      try {
        localStorage.setItem(MODE_KEY, mode);
      } catch {
        // без хранилища выбор живёт до закрытия экрана
      }
      paintMode();
    };
  }

  clearButton.onclick = async () => {
    if (sending) return;
    if (!(await confirmAction('Очистить переписку? Сообщения удалятся без возможности вернуть.'))) return;
    try {
      await api(`/pets/${pet.id}/chat/history`, { method: 'DELETE' });
      hasHistory = false;
      renderHistory([], list, pet);
      paintMode();
      haptic('soft');
      toast('Чат очищен');
    } catch (error) {
      toast(error.message || 'Не удалось очистить чат');
    }
  };

  function setSending(value) {
    sending = value;
    input.disabled = value;
    send.disabled = value;
    clearButton.disabled = value;
    for (const button of quick.querySelectorAll('button')) button.disabled = value;
    paintMode();
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
  }

  async function sendMessage(rawText, { appendUser = true } = {}) {
    const text = rawText.trim();
    if (!text || sending) return;

    hasHistory = true;
    input.value = '';
    autoGrow();

    if (appendUser) list.append(messageBubble({ role: 'user', content: text }, pet));
    const live = streamingBubble(pet);
    list.append(live);
    const typing = live.querySelector('.chat__typing');
    const content = live.querySelector('.chat__content');
    const visuals = live.querySelector('.chat__visuals');
    const actions = live.querySelector('.chat__actions');
    let answer = '';
    let gotDone = false;

    scrollToBottom(list, true);
    setSending(true);
    haptic('soft');

    try {
      await apiStream(`/pets/${pet.id}/chat/stream`, {
        method: 'POST',
        body: JSON.stringify({ text, mode }),
      }, (event, data) => {
        if (event === 'visuals') {
          renderVisuals(visuals, data?.visuals, pet.id);
          scrollToBottom(list, true);
        } else if (event === 'delta') {
          const delta = String(data?.text || '');
          if (!delta) return;
          answer += delta;
          typing.hidden = true;
          content.hidden = false;
          live.classList.add('chat__message--has-content');
          content.innerHTML = markdown(answer);
          scrollToBottom(list);
        } else if (event === 'actions') {
          renderActions(actions, data?.actions, pet.id);
          scrollToBottom(list);
        } else if (event === 'done') {
          gotDone = true;
          live.classList.remove('chat__message--streaming');
          addFeedbackControls(live, pet.id, data?.message_id);
        } else if (event === 'error') {
          throw new Error(String(data?.message || 'Не удалось получить ответ помощника'));
        }
      });

      if (!gotDone || !answer.trim()) throw new Error('Помощник не вернул содержательный ответ');
      typing.hidden = true;
      content.hidden = false;
      content.innerHTML = markdown(answer);
      scrollToBottom(list, true);
    } catch (error) {
      live.remove();
      list.append(errorBubble(
        error.message || 'Не удалось получить ответ.',
        () => sendMessage(text, { appendUser: false }),
      ));
      scrollToBottom(list, true);
      toast(error.message || 'Не удалось получить ответ');
    } finally {
      setSending(false);
      void refreshPlan();
      input.focus();
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    void sendMessage(input.value);
  };

  input.oninput = autoGrow;
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input.value);
    }
  };

  for (const button of quick.querySelectorAll('[data-question]')) {
    button.onclick = () => void sendMessage(button.dataset.question || '');
  }

  render([backLink(), shell]);

  // Высота экрана чата — от его верха до панели вкладок: так шапка и поле
  // ввода всегда на виду, а листается только переписка (см. .chat-screen).
  const fitHeight = () => {
    if (!shell.isConnected) {
      window.removeEventListener('resize', fitHeight);
      return;
    }
    const top = shell.getBoundingClientRect().top + window.scrollY;
    shell.style.setProperty('--chat-top', `${Math.round(top)}px`);
  };
  window.scrollTo(0, 0);
  fitHeight();
  window.addEventListener('resize', fitHeight);

  try {
    const history = await api(`/pets/${pet.id}/chat/history?limit=50`);
    const items = history.items || [];
    hasHistory = items.length > 0;
    paintMode();
    renderHistory(items, list, pet);
    scrollToBottom(list);
  } catch (error) {
    list.replaceChildren(errorBubble(
      error.message || 'Не удалось загрузить историю.',
      () => void screenChat(petId),
    ));
    toast(error.message || 'Не удалось загрузить историю');
  }
}
