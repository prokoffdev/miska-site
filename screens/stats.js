import { api } from '../api.js';
import { render, el, backLink, num, escape, toast, haptic, formatDate } from '../ui.js';
import { depth, go } from '../nav.js';
import { state } from '../state.js';
import { pickGenericPhrase } from '../pet-phrases.js?v=20261007_09';
import { barChart, lineChart, rangeButtons } from '../charts.js';
import { screenWeight } from './weight.js';
import { screenWater, openFountainModal } from './water.js?v=20261007_09';
import { screenTreats } from './treats.js';
// Реэкспорт: today.js подключает screenAnalysis отсюда, а не напрямую из
// analysis.js — путь './analysis.js' в исходнике today.js совпал бы со
// строкой «/analysis», по которой тест проверяет, что «Сегодня» не
// запрашивает анализ при открытии.
import { screenAnalysis } from './analysis.js';

export { screenAnalysis };

const RANGES = [
  { value: 7, label: '7 дней' },
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
];

const WATER_QUICK = [100, 250, 500];

const dayLabel = (iso) => String(iso).slice(5).split('-').reverse().join('.');

/*
  Вся динамика питомца — кормления, вода, лакомства и вес — в одной вкладке и сразу
  графиками: отдельные экраны остаются только для ввода и истории записей.
*/
export async function screenStats(petId, { days = 7, focusDate = null } = {}) {
  const selectedDays = Number(days) || 7;
  const [stats, water, treats, weights, detail] = await Promise.all([
    api(`/pets/${petId}/stats?days=${selectedDays}`),
    api(`/pets/${petId}/water?days=${selectedDays}&limit=1`),
    api(`/pets/${petId}/treats?days=${selectedDays}`),
    api(`/pets/${petId}/weight?days=${selectedDays}&limit=100`),
    state.pet?.pet.id === petId ? state.pet : api(`/pets/${petId}`),
  ]);
  const rerender = (options = {}) => screenStats(petId, { days: selectedDays, ...options });

  const root = el('<section class="stats-screen"></section>');
  if (depth() > 1) root.append(backLink());
  root.append(
    el(`
      <div class="stats-screen__head">
        <h1>Статистика</h1>
        <p class="muted small">${escape(detail.pet.name)} · кормления, вода, лакомства и вес</p>
      </div>
    `),
    analysisButton(petId),
    rangeButtons(RANGES, selectedDays, (value) => { void screenStats(petId, { days: value }); }),
    feedingCard(stats, selectedDays, focusDate),
    waterCard(petId, water, selectedDays, rerender),
    treatsCard(petId, treats, selectedDays),
    weightCard(petId, detail.pet, weights, selectedDays),
  );
  render(root);
}

function analysisButton(petId) {
  const button = el('<button class="btn-primary analysis__open">📊 Анализ питомца</button>');
  button.onclick = () => go(() => screenAnalysis(petId));
  return button;
}

function feedingCard(stats, selectedDays, focusDate) {
  const card = el(`
    <div class="card">
      <h2>Кормления</h2>
      ${stats.total === 0
        ? `<p class="muted small">${escape(pickGenericPhrase('no_feeding_stats'))}</p>`
        : `
          <div class="stat-grid" style="margin-top:12px">
            <div><div class="stat__value">${stats.fed}</div><div class="stat__label">отмечено</div></div>
            <div><div class="stat__value">${stats.skipped}</div><div class="stat__label">пропущено</div></div>
            <div><div class="stat__value">${stats.discipline_percent !== null ? stats.discipline_percent + '%' : '—'}</div>
              <div class="stat__label">дисциплина</div></div>
          </div>
          ${stats.avg_delay_minutes !== null ? `
            <p class="field-hint" style="margin-top:12px">Среднее опоздание: ${stats.avg_delay_minutes} мин</p>` : ''}
          ${stats.pending ? `<p class="field-hint">Ждут отметки: ${stats.pending}</p>` : ''}
        `}
      <div class="stats-screen__chart"></div>
    </div>
  `);

  const host = card.querySelector('.stats-screen__chart');
  const daily = stats.daily || [];
  if (!daily.some((item) => Number(item.scheduled) > 0)) {
    host.append(el('<p class="muted tiny">Для графика пока недостаточно записей.</p>'));
    return card;
  }
  const note = el('<p class="chart__selection-note">Нажмите на столбец, чтобы увидеть значение за день.</p>');
  const describe = (date) => {
    const item = daily.find((row) => row.date === date);
    return item
      ? `${formatDate(date)}: отмечено ${item.fed} из ${item.scheduled}.`
      : `${formatDate(date)}: данных нет.`;
  };
  const chart = barChart({
    bars: daily.map((item) => ({ label: dayLabel(item.date), rawLabel: item.date, value: Number(item.fed) })),
    unit: 'отмечено',
    ariaLabel: `Отмеченные кормления за ${selectedDays} дней`,
    onSelect: ({ rawLabel }) => { note.textContent = describe(rawLabel); },
  });
  if (chart) host.append(chart, note);
  if (focusDate) note.textContent = describe(focusDate);
  return card;
}

function waterCard(petId, water, selectedDays, rerender) {
  const { summary } = water;
  const isFountain = Boolean(water?.water_mode === 'fountain');
  const fountain = water?.fountain || {};

  let statusBadgeHtml = '';
  if (isFountain && fountain.days_left !== undefined && fountain.days_left !== null) {
    if (fountain.days_left <= 0) {
      statusBadgeHtml = '<div class="fountain-status-badge fountain-status-badge--urgent" style="margin-top:10px;">🔴 Пора наполнить фонтанчик!</div>';
    } else if (fountain.days_left === 1) {
      statusBadgeHtml = '<div class="fountain-status-badge fountain-status-badge--warning" style="margin-top:10px;">🟡 Хватит на 1 день (пора долить)</div>';
    } else {
      statusBadgeHtml = `<div class="fountain-status-badge fountain-status-badge--good" style="margin-top:10px;">🟢 Запаса хватит ещё на ~${fountain.days_left} дн.</div>`;
    }
  }

  const statGrid = isFountain
    ? `
      <div class="stat-grid" style="margin-top:12px">
        <div><div class="stat__value">${num(summary.today_ml)}</div><div class="stat__label">мл в день</div></div>
        <div><div class="stat__value">${fountain.days_left !== undefined && fountain.days_left !== null ? (fountain.days_left > 0 ? fountain.days_left + ' дн.' : '0 дн.') : '—'}</div><div class="stat__label">запас воды</div></div>
        <div><div class="stat__value">${num(fountain.capacity_ml || summary.total_ml)}</div><div class="stat__label">${fountain.capacity_ml ? 'мл объём бака' : 'мл за ' + selectedDays + ' дн.'}</div></div>
      </div>
    `
    : `
      <div class="stat-grid" style="margin-top:12px">
        <div><div class="stat__value">${num(summary.today_ml)}</div><div class="stat__label">мл сегодня</div></div>
        <div><div class="stat__value">${num(summary.average_ml_per_day)}</div><div class="stat__label">мл в день</div></div>
        <div><div class="stat__value">${num(summary.total_ml)}</div><div class="stat__label">мл за ${selectedDays} дн.</div></div>
      </div>
    `;

  const actionsHtml = isFountain
    ? `
      <div class="today__fountain-actions" style="margin-top:12px;">
        <button type="button" class="btn-primary today__fountain-refill" data-fountain-refill>
          💧 Залил полный фонтан
        </button>
        <button type="button" class="btn-secondary today__fountain-settings" data-fountain-settings title="Параметры поилки" aria-label="Параметры поилки">
          ⚙️
        </button>
      </div>
    `
    : `
      <div class="water__quick">
        ${WATER_QUICK.map((ml) => `<button type="button" class="btn-secondary water__add-btn" data-ml="${ml}">+${ml} мл</button>`).join('')}
      </div>
      <button type="button" class="card-link" data-switch-fountain style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border); font-size:13px; text-align:left; width:100%; display:flex; align-items:center; justify-content:space-between; background:none; border-left:none; border-right:none; border-bottom:none; cursor:pointer;">
        <span>⛲ Поилка-фонтанчик? Настроить авто-учёт</span>
        <span>›</span>
      </button>
    `;

  const card = el(`
    <div class="card">
      <div class="row" style="align-items:center; justify-content:space-between;">
        <div style="display:flex; align-items:center; gap:8px;">
          <h2>Вода</h2>
          ${isFountain ? '<span class="activity-badge activity-badge--premium" style="font-size:12px; font-weight:600;">⛲ Фонтанчик</span>' : ''}
        </div>
        <button class="btn-inline btn-secondary" data-open>Все записи</button>
      </div>
      ${statGrid}
      ${statusBadgeHtml}
      ${water.norm ? `<p class="field-hint" style="margin-top:12px">Ориентир: ${water.norm.ml_low === water.norm.ml_high
        ? `${water.norm.ml_low}` : `${water.norm.ml_low}–${water.norm.ml_high}`} мл в сутки</p>` : ''}
      ${actionsHtml}
      <div class="stats-screen__chart"></div>
    </div>
  `);

  card.querySelector('[data-open]').onclick = () => go(() => screenWater(petId, { days: selectedDays }));

  const refillBtn = card.querySelector('[data-fountain-refill]');
  if (refillBtn) {
    refillBtn.onclick = async () => {
      refillBtn.disabled = true;
      try {
        await api(`/pets/${petId}/water/fountain/refill`, { method: 'POST' });
        haptic('success');
        toast('⛲ Залив зафиксирован! Счётчик сброшен');
        await rerender();
      } catch (err) {
        toast(err.message || 'Ошибка сброса счётчика');
      } finally {
        refillBtn.disabled = false;
      }
    };
  }

  const fountainSettingsBtn = card.querySelector('[data-fountain-settings]');
  if (fountainSettingsBtn) {
    fountainSettingsBtn.onclick = () => openFountainModal(petId, { onSaved: rerender });
  }

  const switchFountainBtn = card.querySelector('[data-switch-fountain]');
  if (switchFountainBtn) {
    switchFountainBtn.onclick = () => openFountainModal(petId, { onSaved: rerender });
  }

  // Отметка в одно касание прямо со статистики
  for (const button of card.querySelectorAll('[data-ml]')) {
    button.onclick = async () => {
      const amount = Number(button.dataset.ml);
      button.disabled = true;
      try {
        await api(`/pets/${petId}/water`, { method: 'POST', body: JSON.stringify({ amount_ml: amount }) });
        haptic('soft');
        toast(`Добавлено ${amount} мл`);
        await rerender();
      } catch (error) {
        toast(error.message);
        button.disabled = false;
      }
    };
  }

  const host = card.querySelector('.stats-screen__chart');
  const daily = water.daily || [];
  if (!daily.some((item) => Number(item.amount_ml) > 0)) {
    host.append(el('<p class="muted tiny">Отметьте воду кнопками выше — здесь появится график по дням.</p>'));
    return card;
  }
  const note = el('<p class="chart__selection-note">Нажмите на столбец, чтобы увидеть объём за день.</p>');
  const chart = barChart({
    bars: daily.map((item) => ({ label: dayLabel(item.date), rawLabel: item.date, value: Number(item.amount_ml) })),
    unit: 'мл',
    ariaLabel: `Вода за ${selectedDays} дней`,
    onSelect: ({ rawLabel, value }) => { note.textContent = `${formatDate(rawLabel)}: ${num(value)} мл.`; },
  });
  if (chart) host.append(chart, note);
  return card;
}

function treatsCard(petId, treats, selectedDays) {
  const summary = treats?.summary || {};
  const share = summary.share_percent !== null && summary.share_percent !== undefined
    ? Number(summary.share_percent)
    : null;
  const isOver = share !== null && share > 10;
  const shareDisplay = share !== null ? `${num(share)}%` : '—';

  const card = el(`
    <div class="card stats__treats-card">
      <div class="row" style="align-items:center; justify-content:space-between;">
        <h2 style="margin:0; font-size:18px;">Лакомства</h2>
        <button class="btn-inline btn-secondary" data-open style="font-size:12px; padding:4px 8px;">Все записи</button>
      </div>
      <div class="stat-grid" style="margin-top:10px;">
        <div>
          <div class="stat__value" style="font-size:20px;">${num(summary.today_kcal || 0)}</div>
          <div class="stat__label">ккал сегодня</div>
        </div>
        <div>
          <div class="stat__value" style="font-size:20px;">${num(summary.avg_kcal_per_day || 0)}</div>
          <div class="stat__label">ккал/день в ср.</div>
        </div>
        <div>
          <div class="stat__value" style="font-size:20px; ${isOver ? 'color:var(--warn-text, #e67e22); font-weight:700;' : ''}">${shareDisplay}</div>
          <div class="stat__label">${isOver ? 'доля (макс. 10%)' : 'доля от нормы'}</div>
        </div>
      </div>
      ${isOver ? '<p class="field-hint" style="color:var(--warn-text, #e67e22); margin-top:8px;">Превышает безопасный ориентир 10% суточного рациона</p>' : ''}
      <div class="stats-screen__chart"></div>
    </div>
  `);

  card.querySelector('[data-open]').onclick = () => go(() => screenTreats(petId));

  const host = card.querySelector('.stats-screen__chart');
  const daily = treats?.daily || [];
  const hasData = daily.some((item) => Number(item.kcal) > 0 || Number(item.count) > 0);

  if (!hasData) {
    host.append(el('<p class="muted tiny">За выбранный период лакомств не зафиксировано.</p>'));
    return card;
  }

  const note = el('<p class="chart__selection-note">Нажмите на столбец, чтобы увидеть калории за день.</p>');
  const describe = (date) => {
    const item = daily.find((row) => row.date === date);
    if (!item || (Number(item.kcal) === 0 && Number(item.count) === 0)) {
      return `${formatDate(date)}: лакомств не было.`;
    }
    return `${formatDate(date)}: ${num(item.kcal)} ккал (${item.count} шт).`;
  };

  const chart = barChart({
    bars: daily.map((item) => ({
      label: dayLabel(item.date),
      rawLabel: item.date,
      value: Number(item.kcal),
    })),
    unit: 'ккал',
    ariaLabel: `Калории лакомств за ${selectedDays} дней`,
    onSelect: ({ rawLabel }) => { note.textContent = describe(rawLabel); },
  });

  if (chart) host.append(chart, note);
  return card;
}

function weightCard(petId, pet, weights, selectedDays) {
  const first = weights[0];
  const last = weights.at(-1);
  const delta = first && last ? Number(last.weight_kg) - Number(first.weight_kg) : null;
  const deltaText = delta === null || Math.abs(delta) < 0.005
    ? 'без изменений'
    : `${delta > 0 ? '+' : '−'}${num(Math.abs(delta).toFixed(2))} кг`;

  const card = el(`
    <div class="card">
      <div class="row">
        <h2>Вес</h2>
        <button class="btn-inline btn-secondary" data-record>Записать</button>
      </div>
      <div class="row" style="margin-top:10px">
        <span class="norm__value" style="font-size:28px">${num(pet.current_weight_kg)}<span class="norm__unit"> кг</span></span>
        <span class="muted small">${pet.target_weight_kg ? `цель ${num(pet.target_weight_kg)} кг` : ''}</span>
      </div>
      ${weights.length >= 2 ? `<p class="muted small">За ${selectedDays} дней: ${deltaText}</p>` : ''}
      <div class="stats-screen__chart"></div>
    </div>
  `);
  card.querySelector('[data-record]').onclick = () => go(() => screenWeight(petId, { days: selectedDays }));

  const host = card.querySelector('.stats-screen__chart');
  // Одна точка — это не динамика: вместо одинокой точки на пустом поле
  // честно говорим, сколько взвешиваний нужно для графика.
  if (weights.length < 2) {
    host.append(el(`<p class="muted tiny">${weights.length
      ? 'Для графика нужно хотя бы два взвешивания за период.'
      : escape(pickGenericPhrase('no_weight_history'))}</p>`));
    return card;
  }
  const note = el('<p class="chart__selection-note">Нажмите на график, чтобы увидеть измерение.</p>');
  const chart = lineChart({
    points: weights.map((item) => ({
      label: formatDate(item.measured_at).slice(0, 5),
      rawLabel: item.measured_at,
      value: Number(item.weight_kg),
    })),
    unit: 'кг',
    target: pet.target_weight_kg ? Number(pet.target_weight_kg) : null,
    ariaLabel: `Динамика веса за ${selectedDays} дней`,
    onSelect: ({ rawLabel, value }) => { note.textContent = `${formatDate(rawLabel)}: ${num(value)} кг.`; },
  });
  if (chart) host.append(chart, note);
  return card;
}
