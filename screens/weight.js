import { api } from '../api.js';
import { el, render, toast, num, formatDate, backLink, confirmAction, escape } from '../ui.js';
import { go, back, depth } from '../nav.js';
import { state } from '../state.js';
import { pickGenericPhrase } from '../pet-phrases.js';
import { rangeButtons } from '../charts.js';

const RANGES = [
  { value: 7, label: '7 дней' },
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
];

export async function weightHistoryCard(petId, today, days = 30, focusDate = null) {
  const card = el('<div class="card"><h2>История взвешиваний</h2></div>');
  const entries = await api(`/pets/${petId}/weight?days=${days}&limit=100`);

  if (!entries.length) {
    card.append(el(`<p class="muted small">${escape(pickGenericPhrase('no_weight_history'))}</p>`));
    return card;
  }

  for (const entry of [...entries].reverse()) {
    const row = el(`
      <div class="row${focusDate && entry.measured_at === focusDate ? ' weight__row--selected' : ''}" data-weight-date="${entry.measured_at}" style="padding:10px 0;border-bottom:1px solid var(--border)">
        <span>
          <strong>${num(entry.weight_kg)} кг</strong>
          <span class="muted small"> · ${formatDate(entry.measured_at)}</span>
          ${entry.measured_at === today ? '<span class="muted small"> · сегодня</span>' : ''}
        </span>
        <button class="btn-inline btn-danger">Убрать</button>
      </div>
    `);

    const button = row.querySelector('button');
    button.onclick = async () => {
      if (!(await confirmAction(`Убрать взвешивание за ${formatDate(entry.measured_at)}?`))) return;
      button.disabled = true;
      try {
        await api(`/pets/${petId}/weight/${entry.measured_at}`, { method: 'DELETE' });
        toast('Взвешивание убрано');
        state.pet = null;
        await go(() => screenWeight(petId, { days }), { replace: true });
      } catch (error) {
        toast(error.message);
        button.disabled = false;
      }
    };

    card.append(row);
  }

  return card;
}

export async function screenWeight(petId, { days = 30, focusDate = null } = {}) {
  const selectedDays = Number(days) || 30;
  const data = state.pet?.pet.id === petId ? state.pet : await api(`/pets/${petId}`);
  const today = new Date().toLocaleDateString('sv');
  const root = el('<section class="weight-screen"></section>');

  const form = el(`
    <form class="card" novalidate>
      <h2>Записать вес</h2>
      <p class="muted small">Сейчас ${num(data.pet.current_weight_kg)} кг. Норма пересчитается автоматически.</p>
      <label>
        <span class="label-text">Вес, кг</span>
        <input type="number" name="weight_kg" step="0.01" min="0.1" max="120" required inputmode="decimal" value="${num(data.pet.current_weight_kg)}">
      </label>
      <label>
        <span class="label-text">Дата взвешивания</span>
        <input type="date" name="measured_at" max="${today}" value="${today}">
        <span class="field-hint">Повторная запись за ту же дату заменит предыдущую.</span>
      </label>
      <p class="error" id="form-error" hidden></p>
      <button type="submit" class="btn-primary">Сохранить</button>
    </form>
  `);

  form.onsubmit = async (event) => {
    event.preventDefault();
    const error = form.querySelector('#form-error');
    error.hidden = true;
    const payload = Object.fromEntries(new FormData(form));
    try {
      const updated = await api(`/pets/${petId}/weight`, { method: 'POST', body: JSON.stringify(payload) });
      toast(`Записано. Норма: ${num(updated.norm.der_kcal)} ккал/сутки`);
      state.pet = null;
      await back();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  };

  // График веса живёт во вкладке «Статистика»; здесь — только запись и
  // история, чтобы экран ввода не дублировал её и не превращался в отчёт.
  const range = rangeButtons(RANGES, selectedDays, (value) => {
    void screenWeight(petId, { days: value });
  });
  const historyCard = await weightHistoryCard(petId, today, selectedDays, focusDate);
  historyCard.querySelector('h2').after(range);
  render([
    depth() > 1 ? backLink() : null,
    form,
    historyCard,
  ]);
  if (focusDate) {
    const selectedRow = historyCard.querySelector(`[data-weight-date="${focusDate}"]`);
    selectedRow?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
