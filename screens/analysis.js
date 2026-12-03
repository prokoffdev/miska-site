import { api, apiBlob, downloadBlob } from '../api.js';
import { state } from '../state.js';
import { render, el, backLink, num, escape, toast, haptic, formatDate } from '../ui.js';
import { depth, go } from '../nav.js';
import { screenStats } from './stats.js';

const NOT_ENOUGH = 'Недостаточно данных для оценки';
const ARROWS = { up: '↑', down: '↓', flat: '→' };
const LIST_LIMIT = 3;

const kg = (value) => num(Number(value).toFixed(2));
const grams = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} г`;

/*
  Анализ за период: цифры, сравнение и формулировки целиком приходят с
  сервера. Экран ничего не пересчитывает и не решает, 14 дней или 30, —
  иначе подменой запроса Free получал бы Premium-период.
*/
export async function screenAnalysis(petId, { snapshotId = null } = {}) {
  const data = await api(snapshotId
    ? `/pets/${petId}/analysis/history/${snapshotId}`
    : `/pets/${petId}/analysis`);
  const { metrics: m, previous_metrics: p, comparison: c } = data;
  const subtitle = snapshotId
    ? `Сохранённый анализ от ${formatDate(data.created_on)} · ${data.period_days} дней`
    : `Последние ${data.period_days} дней · сравнение с предыдущими ${data.period_days}`;

  const root = el('<section class="analysis-screen"></section>');
  if (depth() > 1) root.append(backLink());
  root.append(
    el(`
      <div class="stats-screen__head">
        <h1>Анализ питомца</h1>
        <p class="muted small">${escape(subtitle)}</p>
      </div>
    `),
    el(`<div class="card analysis__status analysis__status--${escape(data.status)}"><strong>${escape(data.status_label)}</strong></div>`),
    feedingCard(m.feeding, c.feeding),
    waterCard(m.water, c.water),
    weightCard(m.weight, p.weight),
    treatsCard(m.treats, c?.treats),
    completenessCard(data.data_completeness, data.period_days, m.water),
    listCard('👀 МИСКА заметила', data.observations.slice(0, LIST_LIMIT).map((o) => o.detail)),
    listCard('🔄 Что изменилось', data.changes),
    listCard('💡 На что обратить внимание', data.recommendations.slice(0, LIST_LIMIT)),
  );

  if (data.is_premium && data.snapshot_id) {
    root.append(exportCard(petId, data.snapshot_id));
  }

  const charts = el('<button class="btn-secondary analysis__charts">📈 Графики</button>');
  charts.onclick = () => go(() => screenStats(petId, { days: data.period_days }));
  root.append(charts);

  if (data.is_premium) {
    const history = el('<div class="card analysis__history"><h2>🗂 Анализы</h2><p class="muted small">Загружаем…</p></div>');
    root.append(history);
    void fillHistory(history, petId, 10);
  } else {
    root.append(el('<p class="muted tiny analysis__premium">В Premium — анализ за 30 дней. История анализов и отчёт для ветеринара — в Premium.</p>'));
  }
  render(root);
}

function exportCard(petId, snapshotId) {
  const hasTg = Boolean(state.user?.telegram_id);
  const card = el(`
    <div class="card analysis__export">
      <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:10px;">
        <h2 style="margin:0;">🩺 Для ветеринара</h2>
        <span class="badge">Premium</span>
      </div>
      <div class="analysis__export-list">
        <button type="button" class="analysis__export-item" data-action="download-pdf">
          <div class="analysis__export-media">🩺</div>
          <div class="analysis__export-info">
            <div class="analysis__export-title">Отчёт для ветеринара</div>
            <div class="analysis__export-sub">Готовый PDF со сводкой показателей, DER и графиками</div>
          </div>
          <span class="analysis__export-tag">PDF 📥</span>
        </button>
        <button type="button" class="analysis__export-item" data-action="download-csv">
          <div class="analysis__export-media">📊</div>
          <div class="analysis__export-info">
            <div class="analysis__export-title">Таблица CSV</div>
            <div class="analysis__export-sub">Данные по дням (кормления, вода, вес, лакомства)</div>
          </div>
          <span class="analysis__export-tag">CSV 📥</span>
        </button>
        <button type="button" class="analysis__export-item" data-action="copy-text">
          <div class="analysis__export-media">📋</div>
          <div class="analysis__export-info">
            <div class="analysis__export-title">Текст для врача</div>
            <div class="analysis__export-sub">Скопировать выжимку для отправки в мессенджере</div>
          </div>
          <span class="analysis__export-tag">Копировать 📋</span>
        </button>
      </div>
      ${hasTg ? `
        <button type="button" class="btn-inline btn-secondary analysis__export-tg" style="width:100%; margin-top:4px; font-size:13px; padding:9px 12px; border-radius:var(--radius); border:1px solid var(--border); background:var(--tile-idle); cursor:pointer;">
          ✈️ Отправить PDF в чат Telegram
        </button>
      ` : ''}
      <p class="muted tiny analysis__export-hint">Файлы скачиваются прямо на устройство и готовы для врача.</p>
    </div>
  `);

  const pdfBtn = card.querySelector('[data-action="download-pdf"]');
  pdfBtn.onclick = async () => {
    pdfBtn.disabled = true;
    try {
      const { blob, filename } = await apiBlob(`/pets/${petId}/analysis/history/${snapshotId}/download?format=pdf`);
      downloadBlob(blob, filename);
      haptic('soft');
      toast('PDF-отчёт скачан');
    } catch (error) {
      toast(error.message);
    } finally {
      pdfBtn.disabled = false;
    }
  };

  const csvBtn = card.querySelector('[data-action="download-csv"]');
  csvBtn.onclick = async () => {
    csvBtn.disabled = true;
    try {
      const { blob, filename } = await apiBlob(`/pets/${petId}/analysis/history/${snapshotId}/download?format=csv`);
      downloadBlob(blob, filename);
      haptic('soft');
      toast('CSV-таблица скачана');
    } catch (error) {
      toast(error.message);
    } finally {
      csvBtn.disabled = false;
    }
  };

  const copyBtn = card.querySelector('[data-action="copy-text"]');
  copyBtn.onclick = async () => {
    copyBtn.disabled = true;
    try {
      const data = await api(`/pets/${petId}/analysis/history/${snapshotId}/text`);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(data.text);
        haptic('soft');
        toast('Текст отчёта скопирован!');
      } else {
        const { blob, filename } = await apiBlob(`/pets/${petId}/analysis/history/${snapshotId}/download?format=txt`);
        downloadBlob(blob, filename);
        haptic('soft');
        toast('Текст отчёта скачан');
      }
    } catch (error) {
      toast(error.message);
    } finally {
      copyBtn.disabled = false;
    }
  };

  const tgBtn = card.querySelector('.analysis__export-tg');
  if (tgBtn) {
    tgBtn.onclick = async () => {
      tgBtn.disabled = true;
      try {
        await api(`/pets/${petId}/analysis/history/${snapshotId}/send`, {
          method: 'POST',
          body: JSON.stringify({ format: 'pdf' }),
        });
        haptic('soft');
        toast('Отправили в чат с ботом');
      } catch (error) {
        toast(error.message);
      } finally {
        tgBtn.disabled = false;
      }
    };
  }

  return card;
}

async function fillHistory(card, petId, limit) {
  let items;
  try {
    ({ items } = await api(`/pets/${petId}/analysis/history?limit=${limit}`));
  } catch (error) {
    card.querySelector('p').textContent = error.message;
    return;
  }
  card.replaceChildren(el('<h2>🗂 Анализы</h2>'));
  if (!items.length) {
    card.append(el('<p class="muted small">Сохранённых анализов пока нет.</p>'));
    return;
  }
  for (const item of items) {
    const row = el(`
      <button class="list-row analysis__history-row">
        <span class="list-row__label">${escape(formatDate(item.created_on))}</span>
        <span class="muted small">${escape(item.status_label)}</span>
      </button>
    `);
    row.onclick = () => go(() => screenAnalysis(petId, { snapshotId: item.id }));
    card.append(row);
  }
  if (limit < 50 && items.length === limit) {
    const all = el('<button class="btn-inline btn-secondary">Все</button>');
    all.onclick = () => { void fillHistory(card, petId, 50); };
    card.append(all);
  }
}

function waterCard(w, comparison) {
  if (w.is_fountain) {
    const daysLeftText = (w.fountain_days_left !== null && w.fountain_days_left !== undefined)
      ? ` · запас ~${w.fountain_days_left} дн.`
      : '';
    return el(`
      <div class="card">
        <h2>⛲ Вода (поилка-фонтанчик)</h2>
        <div class="analysis__value">~${num(w.avg_ml || w.fountain_daily_ml)} мл/день</div>
        <p class="muted small">Автоматический расчёт из настроек поилки (${num(w.fountain_capacity_ml)} мл${daysLeftText})</p>
      </div>
    `);
  }
  if (w.enough) {
    return el(`
      <div class="card">
        <h2>💧 Вода</h2>
        <div class="analysis__value">${num(w.avg_ml)} мл/день</div>
        <p class="muted small">${w.days_with_data} из ${w.period_days} дней заполнено ·
          от ${num(w.min_ml)} до ${num(w.max_ml)} мл</p>
        ${compareLine(comparison, (v) => `${num(v)} мл`, comparison?.change_percent)}
      </div>
    `);
  }
  if (w.days_with_data > 0) {
    return el(`
      <div class="card">
        <h2>💧 Вода</h2>
        <div class="analysis__value">${num(w.avg_ml)} мл/день</div>
        <p class="muted small">${w.days_with_data} из ${w.period_days} дней заполнено ·
          от ${num(w.min_ml)} до ${num(w.max_ml)} мл</p>
        <p class="field-hint">Для расчёта динамики и тренда нужно от 4 дней за период.</p>
      </div>
    `);
  }
  return el(`
    <div class="card">
      <h2>💧 Вода</h2>
      <p class="muted small">За этот период записей воды ещё нет.</p>
    </div>
  `);
}

function feedingCard(f, comparison) {
  const total = f.completed + f.skipped;
  if (f.enough) {
    return el(`
      <div class="card">
        <h2>🍽️ Кормление</h2>
        <div class="analysis__value">${f.completion_percent}%</div>
        <p class="muted small">${f.completed} из ${total} выполнено ·
          пропущено ${f.skipped} · с опозданием ${f.late}</p>
        ${compareLine(comparison, (v) => `${v}%`)}
      </div>
    `);
  }
  if (total > 0) {
    return el(`
      <div class="card">
        <h2>🍽️ Кормление</h2>
        ${f.completion_percent !== null ? `<div class="analysis__value">${f.completion_percent}%</div>` : ''}
        <p class="muted small">${f.completed} из ${total} выполнено ·
          пропущено ${f.skipped} · с опозданием ${f.late}</p>
        <p class="field-hint">Для расчёта стабильности нужно от 4 кормлений за период.</p>
      </div>
    `);
  }
  return el(`
    <div class="card">
      <h2>🍽️ Кормление</h2>
      <p class="muted small">За этот период кормлений ещё не отмечено.</p>
      <p class="field-hint">Отмечайте кормления на экране «Сегодня».</p>
    </div>
  `);
}

function weightCard(w, prevWeight) {
  if (w.enough) {
    return el(`
      <div class="card">
        <h2>⚖️ Вес</h2>
        <div class="analysis__value">${kg(w.first_kg)} → ${kg(w.last_kg)} кг</div>
        <p class="muted small">${grams(w.delta_g)} · ${Number(w.delta_percent) > 0 ? '+' : ''}${num(w.delta_percent)}% ·
          ${w.entries} измерений</p>
        ${prevWeight && prevWeight.last_kg !== null ? `<p class="field-hint">В предыдущем периоде: ${kg(prevWeight.last_kg)} кг</p>` : ''}
      </div>
    `);
  }
  if (w.entries > 0 && w.last_kg !== null) {
    return el(`
      <div class="card">
        <h2>⚖️ Вес</h2>
        <div class="analysis__value">${kg(w.last_kg)} кг</div>
        <p class="muted small">${w.entries === 1 ? '1 измерение за период' : `${w.entries} измерений`}</p>
        <p class="field-hint">Для расчёта динамики нужно минимум 2 взвешивания за период.</p>
      </div>
    `);
  }
  return el(`
    <div class="card">
      <h2>⚖️ Вес</h2>
      <p class="muted small">За этот период вес не измерялся.</p>
      <p class="field-hint">Взвесьте питомца и запишите вес на экране питомца.</p>
    </div>
  `);
}

function metricCard(title, enough, body) {
  return el(`
    <div class="card">
      <h2>${title}</h2>
      ${enough ? body : `<p class="muted small">${NOT_ENOUGH}</p>`}
    </div>
  `);
}

function compareLine(cmp, format, changePercent = null) {
  if (!cmp || !cmp.direction) return '';
  const change = changePercent !== null && changePercent !== undefined
    ? ` (${ARROWS[cmp.direction]} ${num(Math.abs(Number(changePercent)))}%)`
    : ` ${ARROWS[cmp.direction]}`;
  return `<p class="field-hint">Было ${format(cmp.previous)} → сейчас ${format(cmp.current)}${change}</p>`;
}

function treatsCard(t, comparison) {
  if (!t || !t.total_count) {
    return el(`
      <div class="card">
        <h2>🍖 Лакомства</h2>
        <p class="muted small">За этот период лакомств не зафиксировано.</p>
      </div>
    `);
  }
  const topNames = (t.top_treats || []).map((x) => `${escape(x.name)} (${x.count} шт)`).join(' · ');
  const derStatus = t.der_share_percent !== null
    ? `${num(t.der_share_percent)}% от нормы DER ${t.exceeds_safe_share ? '<span class="warning">⚠️ выше нормы 10%</span>' : '<span style="color:var(--brand);">✓ в норме</span>'}`
    : '';

  return el(`
    <div class="card">
      <h2>🍖 Лакомства</h2>
      <div class="analysis__value">${num(t.avg_daily_kcal)} <span class="small" style="font-size:15px; font-weight:normal;">ккал/день</span></div>
      <p class="muted small">
        Всего: ${t.total_count} шт (${num(t.total_kcal)} ккал) за ${t.days_with_data} дн.<br>
        ${derStatus ? `${derStatus}<br>` : ''}
        ${topNames ? `<span class="muted tiny">Частые: ${topNames}</span>` : ''}
      </p>
      ${compareLine(comparison, (v) => `${num(v)} ккал`, comparison?.change_percent)}
    </div>
  `);
}

function completenessCard(dc, days, water) {
  const waterText = water?.is_fountain
    ? '100% (поилка-фонтанчик)'
    : `${dc.water_days} из ${days} дней`;
  return el(`
    <div class="card">
      <h2>📋 Полнота данных</h2>
      <p class="small">Кормление — ${dc.feeding_percent ?? 0}%</p>
      <p class="small">Вода — ${waterText}</p>
      <p class="small">Вес — ${dc.weight_entries} измерений</p>
      ${dc.treats_count ? `<p class="small">Лакомства — ${dc.treats_count} записей за ${dc.treats_days || 0} дней</p>` : ''}
    </div>
  `);
}

function listCard(title, items) {
  if (!items.length) return document.createDocumentFragment();
  return el(`
    <div class="card">
      <h2>${title}</h2>
      <ul class="analysis__list">${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>
    </div>
  `);
}
