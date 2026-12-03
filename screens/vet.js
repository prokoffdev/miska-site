import { api } from '../api.js';
import { el, escape, render, toast, backLink } from '../ui.js';
import { go, back } from '../nav.js';
import { state } from '../state.js';

const EVENT_TYPE_NAMES = {
  parasite_external: '🛡️ Клещи и блохи',
  parasite_internal: '🪱 Глистогонное',
  vaccination: '💉 Вакцинация',
  checkup: '🩺 Чекап и анализы',
};

// ---------------------------------------------------------------------------
// Экран: Ветпаспорт питомца
// ---------------------------------------------------------------------------

export async function screenVetPassport(petId) {
  const [data, events, summary] = await Promise.all([
    state.pet?.pet?.id === petId ? state.pet : api(`/pets/${petId}`),
    api(`/pets/${petId}/vet-events`).catch(() => []),
    api(`/pets/${petId}/vet-summary`).catch(() => ({})),
  ]);

  const pet = data.pet;
  const root = el('<div></div>');

  function redraw() {
    root.replaceChildren();

    const summaryCard = el(`
      <div class="card" style="margin-bottom: 12px;">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom: 12px;">
          <h2 style="margin:0; font-size: 18px;">🏥 Ветпаспорт ${escape(pet.name)}</h2>
          <button type="button" class="btn-primary btn-sm" id="btn-add-event" style="padding: 6px 14px; font-size: 13px;">+ Записать</button>
        </div>
        <div class="vet-summary-grid" style="display:flex; flex-direction:column; gap:8px;">
          ${renderSummaryItem('🛡️ От клещей и блох', summary.parasite_external)}
          ${renderSummaryItem('🪱 Глистогонное', summary.parasite_internal)}
          ${renderSummaryItem('💉 Вакцинация', summary.vaccination)}
          ${renderSummaryItem('🩺 Чекап и анализы', summary.checkup)}
        </div>
      </div>
    `);

    summaryCard.querySelector('#btn-add-event').onclick = () => openAddVetEventModal(petId, async () => {
      await go(() => screenVetPassport(petId), { replace: true });
    });

    const historyCard = el(`
      <div class="card">
        <h3 style="margin:0 0 12px; font-size: 16px;">История процедур</h3>
        ${events.length ? '' : '<p class="muted small">Пока нет записей. Нажмите «+ Записать», чтобы внести обработку или прививку.</p>'}
        <div id="events-list"></div>
      </div>
    `);

    const listEl = historyCard.querySelector('#events-list');
    events.forEach((ev) => {
      const typeLabel = EVENT_TYPE_NAMES[ev.event_type] || ev.event_type;
      const dateStr = new Date(ev.performed_at).toLocaleDateString('ru', { day: 'numeric', month: 'short', year: 'numeric' });
      const nextStr = ev.next_due_date
        ? new Date(ev.next_due_date).toLocaleDateString('ru', { day: 'numeric', month: 'short', year: 'numeric' })
        : null;

      const item = el(`
        <div style="padding: 10px 0; border-bottom: 1px solid var(--border); display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
          <div>
            <div style="font-weight:600; font-size:14px; margin-bottom:2px;">
              ${escape(typeLabel)}: ${escape(ev.title)}
            </div>
            <div class="muted small" style="font-size:12px; line-height:1.4;">
              Дата: <b>${dateStr}</b>
              ${nextStr ? ` · Следующая: <b>${nextStr}</b>` : ''}
              ${ev.dosage_or_batch ? `<br>Дозировка/партия: ${escape(ev.dosage_or_batch)}` : ''}
              ${ev.notes ? `<br>Заметка: ${escape(ev.notes)}` : ''}
            </div>
          </div>
          <button type="button" class="btn-inline btn-danger" style="font-size:12px; margin-top:2px;" data-del="${ev.id}">Удалить</button>
        </div>
      `);

      item.querySelector('[data-del]').onclick = async () => {
        if (!confirm('Удалить эту запись?')) return;
        try {
          await api(`/pets/${petId}/vet-events/${ev.id}`, { method: 'DELETE' });
          toast('Запись удалена');
          await go(() => screenVetPassport(petId), { replace: true });
        } catch (e) {
          toast(e.message);
        }
      };

      listEl.append(item);
    });

    root.append(backLink(), summaryCard, historyCard);
  }

  function renderSummaryItem(label, data) {
    if (!data || !data.has_data) {
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
          <span style="font-size:13px;">${label}</span>
          <span class="muted small" style="font-size:12px;">Нет данных</span>
        </div>
      `;
    }
    const color = data.status === 'overdue' ? 'var(--danger, #ef4444)' : (data.status === 'due_soon' ? 'var(--warning, #f59e0b)' : 'var(--primary, #10b981)');
    const bg = data.status === 'overdue' ? 'rgba(239, 68, 68, 0.12)' : (data.status === 'due_soon' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)');
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
        <div style="min-width:0;">
          <div style="font-size:13px; font-weight:500;">${label}</div>
          <div class="muted small" style="font-size:11px;">${escape(data.title || '')}</div>
        </div>
        <span style="font-size:11.5px; padding:2px 8px; border-radius:10px; background:${bg}; color:${color}; font-weight:600; white-space:nowrap;">
          ${escape(data.label)}
        </span>
      </div>
    `;
  }

  redraw();
  render(root);
}

// ---------------------------------------------------------------------------
// Модалка: добавление записи ветпаспорта
// ---------------------------------------------------------------------------

export function openAddVetEventModal(petId, onDone) {
  const todayStr = new Date().toISOString().split('T')[0];
  const modal = el(`
    <div class="sheet">
      <div class="sheet__card" style="text-align:left; max-width:480px; width:100%;">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h3 style="margin:0; font-size:16px;">Записать обработку / прививку</h3>
          <button type="button" class="btn-inline" id="btn-close" style="font-size:18px;">✕</button>
        </div>
        <form id="vet-form" style="display:flex; flex-direction:column; gap:10px;">
          <label>
            <span class="label-text">Тип процедуры</span>
            <select id="event_type" class="input">
              <option value="parasite_external">🛡️ От клещей и блох (капли, Бравекто, Симпарика)</option>
              <option value="parasite_internal">🪱 Глистогонное (Мильбемакс, Дронтал)</option>
              <option value="vaccination">💉 Вакцинация (Нобивак, Мультифел)</option>
              <option value="checkup">🩺 Чекап / осмотр / анализы</option>
            </select>
          </label>
          <label>
            <span class="label-text">Препарат или название</span>
            <input type="text" id="title" class="input" placeholder="Например: Бравекто" required>
          </label>
          <label>
            <span class="label-text">Дата проведения</span>
            <input type="date" id="performed_at" class="input" value="${todayStr}" required>
          </label>
          <label>
            <span class="label-text">Повторить через (дней)</span>
            <input type="number" id="repeat_days" class="input" value="30" min="1" max="1825">
          </label>
          <label>
            <span class="label-text">Дозировка или серия (необязательно)</span>
            <input type="text" id="dosage" class="input" placeholder="Например: 1 таб. на 10-20 кг">
          </label>
          <label>
            <span class="label-text">Заметка (необязательно)</span>
            <input type="text" id="notes" class="input" placeholder="Самочувствие, вес">
          </label>
          <div style="display:flex; gap:8px; margin-top:10px;">
            <button type="submit" class="btn-primary" style="flex:1;">Сохранить</button>
            <button type="button" class="btn-secondary" id="btn-cancel">Отмена</button>
          </div>
        </form>
      </div>
    </div>
  `);

  const form = modal.querySelector('#vet-form');
  const typeSelect = modal.querySelector('#event_type');
  const repeatInput = modal.querySelector('#repeat_days');

  typeSelect.onchange = () => {
    const val = typeSelect.value;
    if (val === 'parasite_external') repeatInput.value = 30;
    else if (val === 'parasite_internal') repeatInput.value = 90;
    else if (val === 'vaccination') repeatInput.value = 365;
    else if (val === 'checkup') repeatInput.value = 365;
  };

  const close = () => {
    modal.remove();
    document.body.classList.remove('sheet-open');
  };

  modal.querySelector('#btn-close').onclick = close;
  modal.querySelector('#btn-cancel').onclick = close;

  form.onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      event_type: typeSelect.value,
      title: modal.querySelector('#title').value.trim(),
      performed_at: modal.querySelector('#performed_at').value,
      repeat_days: parseInt(repeatInput.value, 10) || null,
      dosage_or_batch: modal.querySelector('#dosage').value.trim() || null,
      notes: modal.querySelector('#notes').value.trim() || null,
    };
    try {
      await api(`/pets/${petId}/vet-events`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast('Запись сохранена!');
      close();
      if (onDone) onDone();
    } catch (err) {
      toast(err.message);
    }
  };

  document.body.classList.add('sheet-open');
  document.getElementById('app').append(modal);
}

// ---------------------------------------------------------------------------
// Модалка: добавление курса лекарств
// ---------------------------------------------------------------------------

export function openAddMedicationModal(petId, onDone) {
  const todayStr = new Date().toISOString().split('T')[0];
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const endStr = nextWeek.toISOString().split('T')[0];

  const modal = el(`
    <div class="sheet">
      <div class="sheet__card" style="text-align:left; max-width:480px; width:100%;">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h3 style="margin:0; font-size:16px;">💊 Назначить курс лекарств</h3>
          <button type="button" class="btn-inline" id="btn-close" style="font-size:18px;">✕</button>
        </div>
        <form id="med-form" style="display:flex; flex-direction:column; gap:10px;">
          <label>
            <span class="label-text">Название лекарства</span>
            <input type="text" id="name" class="input" placeholder="Например: Синулокс 50 мг" required>
          </label>
          <label>
            <span class="label-text">Дозировка</span>
            <input type="text" id="dosage" class="input" placeholder="Например: 1 таб. или 0.5 мл" required>
          </label>
          <label>
            <span class="label-text">Инструкция (необязательно)</span>
            <input type="text" id="instruction" class="input" placeholder="Например: после еды">
          </label>
          <div class="row" style="gap:8px;">
            <label style="flex:1;">
              <span class="label-text">Дата начала</span>
              <input type="date" id="start_date" class="input" value="${todayStr}" required>
            </label>
            <label style="flex:1;">
              <span class="label-text">Дата окончания</span>
              <input type="date" id="end_date" class="input" value="${endStr}" required>
            </label>
          </div>
          <label>
            <span class="label-text">Время приёма (через запятую)</span>
            <input type="text" id="times" class="input" value="09:00, 21:00" placeholder="09:00, 21:00" required>
          </label>
          <div style="display:flex; gap:8px; margin-top:10px;">
            <button type="submit" class="btn-primary" style="flex:1;">Начать курс</button>
            <button type="button" class="btn-secondary" id="btn-cancel">Отмена</button>
          </div>
        </form>
      </div>
    </div>
  `);

  const close = () => {
    modal.remove();
    document.body.classList.remove('sheet-open');
  };

  modal.querySelector('#btn-close').onclick = close;
  modal.querySelector('#btn-cancel').onclick = close;

  modal.querySelector('#med-form').onsubmit = async (e) => {
    e.preventDefault();
    const timesRaw = modal.querySelector('#times').value;
    const times = timesRaw.split(',').map((t) => t.trim()).filter(Boolean);
    const payload = {
      name: modal.querySelector('#name').value.trim(),
      dosage: modal.querySelector('#dosage').value.trim(),
      instruction: modal.querySelector('#instruction').value.trim() || null,
      start_date: modal.querySelector('#start_date').value,
      end_date: modal.querySelector('#end_date').value,
      times: times.length ? times : ['09:00'],
    };
    try {
      await api(`/pets/${petId}/medications/courses`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      toast('Курс лекарств добавлен в расписание!');
      close();
      if (onDone) onDone();
    } catch (err) {
      toast(err.message);
    }
  };

  document.body.classList.add('sheet-open');
  document.getElementById('app').append(modal);
}
