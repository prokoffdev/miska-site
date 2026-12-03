import { api } from '../api.js';
import { state } from '../state.js';
import { el, render, backLink, escape, toast, haptic, num } from '../ui.js';
import { barChart, rangeButtons } from '../charts.js';
import { depth } from '../nav.js';

const RANGES = [
  { value: 7, label: '7 дней' },
  { value: 30, label: '30 дней' },
  { value: 90, label: '90 дней' },
];

// Подписи к основанию ориентира: владельцу важно понимать, откуда взялось
// число, иначе «160-200 мл» читается как выдумка приложения.
const NORM_BASIS = {
  ration: 'по текущему рациону',
  life_stage: 'по возрасту питомца',
  general: 'общий ориентир для вида',
};

function waterNormHint(norm, entries) {
  const counted = `Учтено записей: ${entries}.`;
  if (!norm) {
    return `${counted} Норма воды пока не вычисляется автоматически.`;
  }
  // Намеренно без знаков шкалы: в лог попадает только замеченная
  // хозяином вода, поэтому оценивать по нему нельзя — только ориентировать.
  const range = norm.ml_low === norm.ml_high
    ? `${norm.ml_low} мл`
    : `${norm.ml_low}-${norm.ml_high} мл`;
  const basis = NORM_BASIS[norm.basis] || NORM_BASIS.general;
  const notes = (norm.notes || []).join(' ');
  return `${counted} Ориентир: ${range} в сутки (${basis}). ${notes}`.trim();
}

function calculateFountainIntake(cap, days, pets) {
  const safeCap = Number(cap) || 2000;
  const safeDays = Number(days) || 5;
  const safePets = Number(pets) || 1;
  const deadVolume = safeCap >= 2500 ? 300 : (safeCap >= 1500 ? 200 : 150);
  const usable = Math.max(100, safeCap - deadVolume);
  const evap = safeDays * 30;
  const consumed = Math.max(50, usable - evap);
  return Math.max(10, Math.round((consumed / safeDays) / safePets));
}

export async function openFountainModal(petId, { onSaved } = {}) {
  document.querySelectorAll('.fountain-modal-sheet').forEach((n) => n.remove());

  let data;
  try {
    data = await api(`/pets/${petId}/water?days=7&limit=1`);
  } catch (err) {
    toast(err.message || 'Ошибка загрузки данных');
    return;
  }

  let allPets = (state.pets && state.pets.length) ? state.pets : [];
  if (!allPets.length) {
    try {
      allPets = await api('/pets');
    } catch (_) {
      allPets = [];
    }
  }
  allPets = allPets.filter((p) => !p.is_archived);

  const currentPet = allPets.find((p) => Number(p.id) === Number(petId)) || { id: petId, name: 'Питомец' };
  const isFountainInitial = data.water_mode === 'fountain';
  let activeMode = isFountainInitial ? 'fountain' : 'fountain';
  const fountain = data.fountain || {
    capacity_ml: 2000,
    refill_days: 7,
    pets_count: 1,
  };

  const selectedPetIds = new Set();
  if (data.fountain && Array.isArray(data.fountain.pet_ids) && data.fountain.pet_ids.length > 0) {
    data.fountain.pet_ids.forEach((id) => selectedPetIds.add(Number(id)));
  } else if (fountain.pets_count && fountain.pets_count > 1 && allPets.length > 1) {
    allPets.forEach((p) => selectedPetIds.add(Number(p.id)));
  } else {
    selectedPetIds.add(Number(petId));
  }

  const hasMultiplePets = allPets.length > 1;

  const sheet = el(`
    <div class="sheet fountain-modal-sheet fountain-modal-backdrop">
      <div class="sheet__card fountain-modal-card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <h2 style="font-size: 19px; font-weight: 700; margin: 0;">⛲ Поилка-фонтанчик</h2>
          <button type="button" data-close style="background: none; border: none; font-size: 22px; cursor: pointer; color: var(--muted); padding: 4px; line-height: 1;">✕</button>
        </div>
        <p class="muted small" style="margin: 0 0 16px; line-height: 1.45;">
          Авто-учёт: сервис сам считает суточное потребление и напоминает о замене воды. Вам остаётся только доливать воду раз в несколько дней!
        </p>

        <div class="water__mode-switch" style="margin-bottom: 16px;">
          <button type="button" class="water__mode-btn${activeMode === 'manual' ? ' water__mode-btn--active' : ''}" data-modal-mode="manual">🥣 Обычная миска</button>
          <button type="button" class="water__mode-btn${activeMode === 'fountain' ? ' water__mode-btn--active' : ''}" data-modal-mode="fountain">⛲ Фонтанчик</button>
        </div>

        <div id="modal-fountain-body">
          <form class="modal-fountain-form" novalidate>
            ${hasMultiplePets ? `
              <div class="fountain-pets-selector">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <label class="form-label" style="font-size: 13px; font-weight: 600; margin: 0;">Кто пьёт из этого фонтанчика</label>
                  <button type="button" class="fountain-all-toggle-btn" id="modal-toggle-all-pets">
                    ${selectedPetIds.size === allPets.length ? 'Только ' + escape(currentPet.name) : 'Все питомцы семьи'}
                  </button>
                </div>
                <div class="fountain-pets-grid" id="modal-pets-grid">
                  ${allPets.map((p) => {
                    const isChecked = selectedPetIds.has(Number(p.id));
                    return `
                      <div class="fountain-pet-chip${isChecked ? ' fountain-pet-chip--active' : ''}" data-pet-id="${p.id}">
                        <div class="fountain-pet-chip__check">${isChecked ? '✓' : ''}</div>
                        <div style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                          ${p.species === 'dog' ? '🐶' : '🐱'} ${escape(p.name)}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
                <div class="muted tiny" id="modal-pets-summary" style="margin-top: 2px;">
                  Выбрано: ${selectedPetIds.size} ${selectedPetIds.size === 1 ? 'питомец' : 'питомца'}
                </div>
              </div>
            ` : ''}

            <label class="form-label" style="font-size: 13px; font-weight: 600;">Объём бака фонтанчика, мл</label>
            <div class="fountain-chip-group" data-for="cap" style="margin-top: 4px; margin-bottom: 8px;">
              <button type="button" class="fountain-chip${fountain.capacity_ml === 1500 ? ' fountain-chip--active' : ''}" data-val="1500">1.5 л</button>
              <button type="button" class="fountain-chip${(!fountain.capacity_ml || fountain.capacity_ml === 2000) ? ' fountain-chip--active' : ''}" data-val="2000">2.0 л</button>
              <button type="button" class="fountain-chip${fountain.capacity_ml === 2500 ? ' fountain-chip--active' : ''}" data-val="2500">2.5 л</button>
              <button type="button" class="fountain-chip${fountain.capacity_ml === 3000 ? ' fountain-chip--active' : ''}" data-val="3000">3.0 л</button>
            </div>
            <input name="capacity_ml" id="modal-cap-input" type="number" min="500" max="10000" step="50" value="${fountain.capacity_ml || 2000}" required>

            <label class="form-label" style="display:block; margin-top:14px; font-size: 13px; font-weight: 600;">На сколько дней хватает полного бака</label>
            <div class="fountain-chip-group" data-for="days" style="margin-top: 4px; margin-bottom: 8px;">
              <button type="button" class="fountain-chip${fountain.refill_days === 3 ? ' fountain-chip--active' : ''}" data-val="3">3 дня</button>
              <button type="button" class="fountain-chip${fountain.refill_days === 5 ? ' fountain-chip--active' : ''}" data-val="5">5 дней</button>
              <button type="button" class="fountain-chip${(!fountain.refill_days || fountain.refill_days === 7) ? ' fountain-chip--active' : ''}" data-val="7">7 дней</button>
              <button type="button" class="fountain-chip${fountain.refill_days === 10 ? ' fountain-chip--active' : ''}" data-val="10">10 дней</button>
            </div>
            <input name="refill_days" id="modal-days-input" type="number" min="1" max="30" step="1" value="${fountain.refill_days || 7}" required>

            ${!hasMultiplePets ? `
              <label class="form-label" style="display:block; margin-top:14px; font-size: 13px; font-weight: 600;">Сколько питомцев пьют из поилки</label>
              <div class="fountain-chip-group" data-for="pets" style="margin-top: 4px; margin-bottom: 8px;">
                <button type="button" class="fountain-chip${(!fountain.pets_count || fountain.pets_count === 1) ? ' fountain-chip--active' : ''}" data-val="1">1 питомец</button>
                <button type="button" class="fountain-chip${fountain.pets_count === 2 ? ' fountain-chip--active' : ''}" data-val="2">2 питомца</button>
                <button type="button" class="fountain-chip${fountain.pets_count === 3 ? ' fountain-chip--active' : ''}" data-val="3">3 питомца</button>
              </div>
            ` : ''}
            <input name="pets_count" id="modal-pets-input" type="${hasMultiplePets ? 'hidden' : 'number'}" min="1" max="20" step="1" value="${selectedPetIds.size || fountain.pets_count || 1}" required>

            <div class="fountain-calc-preview" id="modal-preview-box" style="margin-top: 14px; padding: 12px; background: var(--bg); border-radius: 12px; border: 1px solid var(--border);"></div>

            <button class="btn-primary fountain-full-btn" type="submit" style="margin-top: 18px;">
              💾 Сохранить и включить фонтанчик
            </button>
          </form>
        </div>

        <div id="modal-manual-body" style="display: none;">
          <p class="muted small" style="margin: 0 0 16px; line-height: 1.45;">
            При переключении на обычную миску вы отмечаете каждую выпитую порцию вручную кнопками (+50, +100, +200 мл).
          </p>
          <button type="button" class="btn-primary fountain-full-btn" id="modal-save-manual-btn">
            🥣 Включить ручной учёт (миска)
          </button>
        </div>
      </div>
    </div>
  `);

  const close = () => sheet.remove();
  sheet.querySelectorAll('[data-close]').forEach((b) => { b.onclick = close; });
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const fountainBody = sheet.querySelector('#modal-fountain-body');
  const manualBody = sheet.querySelector('#modal-manual-body');
  const capInput = sheet.querySelector('#modal-cap-input');
  const daysInput = sheet.querySelector('#modal-days-input');
  const petsInput = sheet.querySelector('#modal-pets-input');
  const previewBox = sheet.querySelector('#modal-preview-box');
  const petsSummary = sheet.querySelector('#modal-pets-summary');
  const toggleAllBtn = sheet.querySelector('#modal-toggle-all-pets');

  function updateModalPreview() {
    if (!previewBox || !capInput || !daysInput || !petsInput) return;
    const c = Number(capInput.value) || 2000;
    const d = Number(daysInput.value) || 7;
    const p = Math.max(1, selectedPetIds.size || Number(petsInput.value) || 1);
    const intake = calculateFountainIntake(c, d, p);

    const names = allPets
      .filter((pet) => selectedPetIds.has(Number(pet.id)))
      .map((pet) => escape(pet.name))
      .join(', ');

    let normComparison = '';
    if (data.norm) {
      if (intake >= data.norm.ml_low && intake <= data.norm.ml_high) {
        normComparison = `✅ Потребление укладывается в вет-ориентир (${data.norm.ml_low}–${data.norm.ml_high} мл).`;
      } else if (intake < data.norm.ml_low) {
        normComparison = `ℹ️ Ниже ориентира (${data.norm.ml_low}–${data.norm.ml_high} мл) — отлично, если питомец ест влажный корм.`;
      } else {
        normComparison = `ℹ️ Выше ориентира (${data.norm.ml_low}–${data.norm.ml_high} мл).`;
      }
    }

    const shareNote = p > 1
      ? `Для ${p} питомцев (${names || 'выбранные'}): по ~${intake} мл/день на каждого.`
      : `Потребление: ~${intake} мл в день на питомца.`;

    previewBox.innerHTML = `
      <div style="font-size:14px; font-weight:600; color:var(--brand); margin-bottom:4px;">
        🌊 Расчёт: ~${intake} мл/день на питомца
      </div>
      <div class="muted small" style="line-height:1.4;">
        ${shareNote} Хватит на ~${d} дн. (с учётом испарения и несливаемого остатка).
      </div>
      ${p > 1 ? '<div class="muted tiny" style="margin-top:6px; color:var(--brand);">✨ Запас и таймер заправки будут общими для всех выбранных питомцев.</div>' : ''}
      ${normComparison ? `<div class="muted small" style="margin-top:6px; line-height:1.4;">${escape(normComparison)}</div>` : ''}
    `;
  }

  function updatePetsUi() {
    sheet.querySelectorAll('#modal-pets-grid .fountain-pet-chip').forEach((chip) => {
      const pid = Number(chip.dataset.petId);
      const isSel = selectedPetIds.has(pid);
      chip.classList.toggle('fountain-pet-chip--active', isSel);
      const checkEl = chip.querySelector('.fountain-pet-chip__check');
      if (checkEl) checkEl.textContent = isSel ? '✓' : '';
    });
    if (petsInput) petsInput.value = Math.max(1, selectedPetIds.size);
    if (petsSummary) {
      const names = allPets.filter((p) => selectedPetIds.has(Number(p.id))).map((p) => p.name).join(', ');
      petsSummary.textContent = selectedPetIds.size > 1
        ? `Выбрано: ${selectedPetIds.size} (${names})`
        : `Выбран 1 питомец (${names})`;
    }
    if (toggleAllBtn) {
      toggleAllBtn.textContent = selectedPetIds.size === allPets.length
        ? `Только ${currentPet.name}`
        : 'Все питомцы семьи';
    }
    updateModalPreview();
  }

  if (toggleAllBtn) {
    toggleAllBtn.onclick = () => {
      if (selectedPetIds.size === allPets.length) {
        selectedPetIds.clear();
        selectedPetIds.add(Number(petId));
      } else {
        allPets.forEach((p) => selectedPetIds.add(Number(p.id)));
      }
      haptic('selection');
      updatePetsUi();
    };
  }

  sheet.querySelectorAll('#modal-pets-grid .fountain-pet-chip').forEach((chip) => {
    chip.onclick = () => {
      const pid = Number(chip.dataset.petId);
      if (selectedPetIds.has(pid)) {
        if (selectedPetIds.size > 1) {
          selectedPetIds.delete(pid);
        } else {
          toast('Хотя бы один питомец должен быть выбран');
          return;
        }
      } else {
        selectedPetIds.add(pid);
      }
      haptic('selection');
      updatePetsUi();
    };
  });

  updateModalPreview();

  sheet.querySelectorAll('.fountain-chip-group').forEach((group) => {
    const target = group.dataset.for;
    const input = target === 'cap' ? capInput : (target === 'days' ? daysInput : petsInput);
    group.querySelectorAll('.fountain-chip').forEach((chip) => {
      chip.onclick = () => {
        group.querySelectorAll('.fountain-chip').forEach((c) => c.classList.remove('fountain-chip--active'));
        chip.classList.add('fountain-chip--active');
        if (input) {
          input.value = chip.dataset.val;
          updateModalPreview();
        }
      };
    });
  });

  [capInput, daysInput, petsInput].forEach((inp) => {
    if (inp) inp.oninput = updateModalPreview;
  });

  sheet.querySelectorAll('[data-modal-mode]').forEach((btn) => {
    btn.onclick = () => {
      const mode = btn.dataset.modalMode;
      sheet.querySelectorAll('[data-modal-mode]').forEach((b) => b.classList.remove('water__mode-btn--active'));
      btn.classList.add('water__mode-btn--active');
      if (mode === 'fountain') {
        fountainBody.style.display = 'block';
        manualBody.style.display = 'none';
      } else {
        fountainBody.style.display = 'none';
        manualBody.style.display = 'block';
      }
    };
  });

  sheet.querySelector('.modal-fountain-form').onsubmit = async (evt) => {
    evt.preventDefault();
    const cap = Number(capInput.value);
    const d = Number(daysInput.value);
    const p = Math.max(1, selectedPetIds.size || Number(petsInput.value) || 1);
    if (cap < 500 || cap > 10000) {
      toast('Объём должен быть от 500 до 10000 мл');
      return;
    }
    if (d < 1 || d > 30) {
      toast('Срок должен быть от 1 до 30 дней');
      return;
    }
    const chosenPetIds = Array.from(selectedPetIds);
    try {
      await api(`/pets/${petId}/water/fountain`, {
        method: 'PATCH',
        body: JSON.stringify({
          water_mode: 'fountain',
          capacity_ml: Math.round(cap),
          refill_days: Math.round(d),
          pets_count: Math.round(p),
          pet_ids: chosenPetIds,
        }),
      });
      haptic('success');
      const names = allPets
        .filter((pet) => selectedPetIds.has(Number(pet.id)))
        .map((pet) => pet.name)
        .join(', ');
      toast(chosenPetIds.length > 1 ? `⛲ Фонтанчик настроен для ${names}` : '⛲ Режим поилки-фонтанчика включён!');
      close();
      if (onSaved) await onSaved();
    } catch (err) {
      toast(err.message || 'Ошибка сохранения');
    }
  };

  sheet.querySelector('#modal-save-manual-btn').onclick = async () => {
    try {
      await api(`/pets/${petId}/water/fountain`, {
        method: 'PATCH',
        body: JSON.stringify({ water_mode: 'manual' }),
      });
      haptic('medium');
      toast('🥣 Включён ручной учёт воды (миска)');
      close();
      if (onSaved) await onSaved();
    } catch (err) {
      toast(err.message || 'Ошибка переключения');
    }
  };

  document.body.appendChild(sheet);
}


export async function screenWater(petId, { days = 7, focusDate = null } = {}) {
  const selectedDays = Number(days) || 7;
  const focusParam = /^\d{4}-\d{2}-\d{2}$/.test(String(focusDate || '')) ? `&focus_date=${encodeURIComponent(focusDate)}` : '';
  const data = await api(`/pets/${petId}/water?days=${selectedDays}&limit=100${focusParam}`);
  const petData = await api(`/pets/${petId}`);
  const pet = petData.pet;

  let allPets = (state.pets && state.pets.length) ? state.pets : [];
  if (!allPets.length) {
    try {
      allPets = await api('/pets');
    } catch (_) {
      allPets = [];
    }
  }
  allPets = allPets.filter((p) => !p.is_archived);

  const isFountain = data.water_mode === 'fountain';
  const fountain = data.fountain || {
    capacity_ml: 2000,
    refill_days: 5,
    pets_count: 1,
    daily_ml: 0,
    daily_ml_per_pet: 0,
    days_left: 5,
    last_refill_at: null,
    status_text: '',
  };

  const selectedPetIds = new Set();
  if (fountain.pet_ids && Array.isArray(fountain.pet_ids) && fountain.pet_ids.length > 0) {
    fountain.pet_ids.forEach((id) => selectedPetIds.add(Number(id)));
  } else if (fountain.pets_count && fountain.pets_count > 1 && allPets.length > 1) {
    allPets.forEach((p) => selectedPetIds.add(Number(p.id)));
  } else {
    selectedPetIds.add(Number(petId));
  }
  const hasMultiplePets = allPets.length > 1;

  const sharedPetNames = allPets
    .filter((p) => selectedPetIds.has(Number(p.id)))
    .map((p) => p.name)
    .join(', ');
  const sharedSubtitle = (isFountain && selectedPetIds.size > 1)
    ? `<p class="muted small" style="text-align:center; margin-top:8px; margin-bottom:2px;">⛲ Общая поилка для: <b>${escape(sharedPetNames)}</b></p>`
    : '';

  const refillDateText = fountain.last_refill_at
    ? `Последний полный залив: ${new Date(fountain.last_refill_at).toLocaleDateString('ru', { day: 'numeric', month: 'short' })}`
    : 'Нажмите кнопку после каждой смены или долива воды';

  let statusBadgeHtml = '';
  if (isFountain) {
    if (fountain.days_left <= 0) {
      statusBadgeHtml = '<div class="fountain-status-badge fountain-status-badge--urgent">🔴 Пора наполнить фонтанчик! Вода на исходе</div>';
    } else if (fountain.days_left === 1) {
      statusBadgeHtml = '<div class="fountain-status-badge fountain-status-badge--warning">🟡 Хватит на 1 день. Пора промыть и наполнить</div>';
    } else {
      statusBadgeHtml = `<div class="fountain-status-badge fountain-status-badge--good">🟢 Запаса хватит ещё на ~${fountain.days_left} дн.</div>`;
    }
  }

  const root = el(`
    <section class="water-screen">
      <div class="row water__head">
        <div>
          <h1>Вода</h1>
          <p class="muted small">${escape(pet.name)} · ${isFountain ? 'авто-учёт через питьевой фонтанчик' : 'зарегистрированная свободная вода'}</p>
        </div>
      </div>

      <div class="water__mode-switch">
        <button type="button" class="water__mode-btn${isFountain ? '' : ' water__mode-btn--active'}" data-mode="manual">🥣 Обычная миска</button>
        <button type="button" class="water__mode-btn${isFountain ? ' water__mode-btn--active' : ''}" data-mode="fountain">⛲ Фонтанчик</button>
      </div>

      <div class="water__range"></div>

      ${isFountain ? `
        <div class="card water__summary">
          <div class="stat-grid">
            <div><div class="stat__value">${num(fountain.daily_ml || fountain.daily_ml_per_pet || data.summary.fountain_daily_ml || data.summary.today_ml)}</div><div class="stat__label">мл в день на питомца</div></div>
            <div><div class="stat__value">${fountain.days_left > 0 ? fountain.days_left + ' дн.' : '0 дн.'}</div><div class="stat__label">запас воды</div></div>
            <div><div class="stat__value">${num(fountain.capacity_ml)}</div><div class="stat__label">мл объём бака</div></div>
          </div>
          <div style="text-align:center;">${statusBadgeHtml}</div>
          ${sharedSubtitle}
          <p class="field-hint" style="margin-top:10px;">${escape(waterNormHint(data.norm, data.summary.entries))}</p>
          <button type="button" class="btn-primary fountain-refill-btn" id="fountain-refill-act">💧 Залил полный фонтанчик</button>
          <p class="muted small" style="text-align:center; margin-top:6px; margin-bottom:0;">${escape(refillDateText)}</p>
        </div>
      ` : `
        <div class="card water__summary">
          <div class="stat-grid">
            <div><div class="stat__value">${num(data.summary.average_ml_per_day)}</div><div class="stat__label">мл в среднем/день</div></div>
            <div><div class="stat__value">${num(data.summary.today_ml)}</div><div class="stat__label">мл сегодня</div></div>
            <div><div class="stat__value">${num(data.summary.total_ml)}</div><div class="stat__label">мл за ${selectedDays} дней</div></div>
          </div>
          <p class="field-hint">${escape(waterNormHint(data.norm, data.summary.entries))}</p>
        </div>
      `}

      <div class="card">
        <h2>Динамика воды</h2>
        <div id="water-chart"></div>
        <p class="chart__selection-note" id="water-chart-note">Нажмите на столбец, чтобы увидеть объём за день.</p>
      </div>

      ${isFountain ? `
        <div class="card fountain__settings">
          <h2>Параметры фонтанчика</h2>
          <p class="muted small" style="margin-top:-4px; margin-bottom:12px;">Один раз задайте объём и дни — приложение рассчитает норму и напомнит о замене воды.</p>
          <form class="fountain__form" novalidate>
            ${hasMultiplePets ? `
              <div class="fountain-pets-selector">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <label class="form-label" style="font-size:13px; font-weight:600; margin:0;">Кто пьёт из этой поилки</label>
                  <button type="button" class="fountain-all-toggle-btn" id="fountain-toggle-all-pets">
                    ${selectedPetIds.size === allPets.length ? 'Только ' + escape(pet.name) : 'Все питомцы семьи'}
                  </button>
                </div>
                <div class="fountain-pets-grid" id="fountain-pets-grid">
                  ${allPets.map((p) => {
                    const isChecked = selectedPetIds.has(Number(p.id));
                    return `
                      <div class="fountain-pet-chip${isChecked ? ' fountain-pet-chip--active' : ''}" data-pet-id="${p.id}">
                        <div class="fountain-pet-chip__check">${isChecked ? '✓' : ''}</div>
                        <div style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                          ${p.species === 'dog' ? '🐶' : '🐱'} ${escape(p.name)}
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
                <div class="muted tiny" id="fountain-pets-summary" style="margin-top:2px;">
                  Выбрано: ${selectedPetIds.size} ${selectedPetIds.size === 1 ? 'питомец' : 'питомца'}
                </div>
              </div>
            ` : ''}

            <label class="form-label"><b>Объём фонтанчика, мл</b></label>
            <div class="fountain-chip-group" data-for="cap">
              <button type="button" class="fountain-chip${fountain.capacity_ml === 1500 ? ' fountain-chip--active' : ''}" data-val="1500">1.5 л</button>
              <button type="button" class="fountain-chip${(!fountain.capacity_ml || fountain.capacity_ml === 2000) ? ' fountain-chip--active' : ''}" data-val="2000">2.0 л</button>
              <button type="button" class="fountain-chip${fountain.capacity_ml === 2500 ? ' fountain-chip--active' : ''}" data-val="2500">2.5 л</button>
              <button type="button" class="fountain-chip${fountain.capacity_ml === 3000 ? ' fountain-chip--active' : ''}" data-val="3000">3.0 л</button>
            </div>
            <input name="capacity_ml" id="fountain-cap-input" type="number" min="500" max="10000" step="50" value="${fountain.capacity_ml || 2000}" required>

            <label class="form-label" style="display:block; margin-top:14px;"><b>На сколько дней хватает бака</b></label>
            <div class="fountain-chip-group" data-for="days">
              <button type="button" class="fountain-chip${fountain.refill_days === 3 ? ' fountain-chip--active' : ''}" data-val="3">3 дня</button>
              <button type="button" class="fountain-chip${(!fountain.refill_days || fountain.refill_days === 5) ? ' fountain-chip--active' : ''}" data-val="5">5 дней</button>
              <button type="button" class="fountain-chip${fountain.refill_days === 7 ? ' fountain-chip--active' : ''}" data-val="7">7 дней</button>
              <button type="button" class="fountain-chip${fountain.refill_days === 10 ? ' fountain-chip--active' : ''}" data-val="10">10 дней</button>
            </div>
            <input name="refill_days" id="fountain-days-input" type="number" min="1" max="30" step="1" value="${fountain.refill_days || 5}" required>

            ${!hasMultiplePets ? `
              <label class="form-label" style="display:block; margin-top:14px;"><b>Сколько питомцев пьют из него</b></label>
              <div class="fountain-chip-group" data-for="pets">
                <button type="button" class="fountain-chip${(!fountain.pets_count || fountain.pets_count === 1) ? ' fountain-chip--active' : ''}" data-val="1">1 питомец</button>
                <button type="button" class="fountain-chip${fountain.pets_count === 2 ? ' fountain-chip--active' : ''}" data-val="2">2 питомца</button>
                <button type="button" class="fountain-chip${fountain.pets_count === 3 ? ' fountain-chip--active' : ''}" data-val="3">3 питомца</button>
              </div>
            ` : ''}
            <input name="pets_count" id="fountain-pets-input" type="${hasMultiplePets ? 'hidden' : 'number'}" min="1" max="20" step="1" value="${selectedPetIds.size || fountain.pets_count || 1}" required>

            <div class="fountain-calc-preview" id="fountain-preview-box"></div>

            <button class="btn-primary" type="submit" style="margin-top:8px;">Сохранить параметры</button>
          </form>
        </div>
      ` : ''}


      ${isFountain ? `
        <details class="card water__add" style="margin-top:12px;">
          <summary class="muted small" style="cursor:pointer; font-weight:500; list-style:none; display:flex; justify-content:space-between; align-items:center;">
            <span>➕ Дополнительно: разовая запись воды вне фонтанчика</span>
            <span style="font-size:11px; opacity:0.7;">развернуть ▾</span>
          </summary>
          <p class="muted tiny" style="margin-top:10px; margin-bottom:12px; line-height:1.4;">
            Фонтанчик уже учитывается автоматически (по ~${num(fountain.daily_ml || fountain.daily_ml_per_pet || 227)} мл в день). Вводить воду вручную не требуется! Добавляйте запись здесь, только если питомец выпил воду из отдельной миски или вне дома.
          </p>
          <div class="water__quick">
            ${[50, 100, 200].map((amount) => `<button type="button" class="btn-secondary water__add-btn" data-ml="${amount}">+${amount} мл</button>`).join('')}
          </div>
          <form class="water__custom" novalidate style="margin-top:10px;">
            <input name="amount_ml" type="number" min="1" max="5000" step="1" inputmode="numeric" placeholder="Разовая порция, мл" required>
            <button class="btn-primary" type="submit">Добавить</button>
          </form>
        </details>
      ` : `
        <div class="card water__add">
          <h2>Добавить воду</h2>
          <div class="water__quick">
            ${[50, 100, 200].map((amount) => `<button type="button" class="btn-secondary water__add-btn" data-ml="${amount}">+${amount} мл</button>`).join('')}
          </div>
          <form class="water__custom" novalidate>
            <input name="amount_ml" type="number" min="1" max="5000" step="1" inputmode="numeric" placeholder="Другой объём, мл" required>
            <button class="btn-primary" type="submit">Добавить</button>
          </form>
        </div>
      `}

      <div class="card">
        <h2>Последние записи</h2>
        <div class="water__history"></div>
      </div>
    </section>
  `);

  root.querySelector('.water__range').append(
    rangeButtons(RANGES, selectedDays, (value) => { void screenWater(petId, { days: value }); }),
  );

  root.querySelectorAll('.water__mode-btn').forEach((btn) => {
    btn.onclick = async () => {
      const targetMode = btn.dataset.mode;
      if (targetMode === (isFountain ? 'fountain' : 'manual')) return;
      try {
        await api(`/pets/${petId}/water/fountain`, {
          method: 'PATCH',
          body: JSON.stringify({ water_mode: targetMode }),
        });
        haptic('medium');
        toast(targetMode === 'fountain' ? 'Включён режим фонтанчика' : 'Включён ручной учёт (миска)');
        await screenWater(petId, { days: selectedDays });
      } catch (err) {
        toast(err.message || 'Ошибка переключения режима');
      }
    };
  });

  const refillBtn = root.querySelector('#fountain-refill-act');
  if (refillBtn) {
    refillBtn.onclick = async () => {
      refillBtn.disabled = true;
      try {
        await api(`/pets/${petId}/water/fountain/refill`, { method: 'POST' });
        haptic('success');
        toast(selectedPetIds.size > 1 ? '⛲ Счётчик сброшен для всех питомцев фонтанчика!' : '⛲ Счётчик сброшен: фонтанчик полон!');
        await screenWater(petId, { days: selectedDays });
      } catch (err) {
        toast(err.message || 'Ошибка сброса счётчика');
      } finally {
        refillBtn.disabled = false;
      }
    };
  }

  const fountainForm = root.querySelector('.fountain__form');
  const previewBox = root.querySelector('#fountain-preview-box');
  const capInput = root.querySelector('#fountain-cap-input');
  const daysInput = root.querySelector('#fountain-days-input');
  const petsInput = root.querySelector('#fountain-pets-input');
  const screenPetsSummary = root.querySelector('#fountain-pets-summary');
  const screenToggleAllBtn = root.querySelector('#fountain-toggle-all-pets');

  function updatePreview() {
    if (!previewBox || !capInput || !daysInput || !petsInput) return;
    const c = Number(capInput.value) || 2000;
    const d = Number(daysInput.value) || 5;
    const p = Math.max(1, selectedPetIds.size || Number(petsInput.value) || 1);
    const intake = calculateFountainIntake(c, d, p);

    const names = allPets
      .filter((item) => selectedPetIds.has(Number(item.id)))
      .map((item) => escape(item.name))
      .join(', ');

    let normComparison = '';
    if (data.norm) {
      if (intake >= data.norm.ml_low && intake <= data.norm.ml_high) {
        normComparison = '✅ Потребление укладывается в вет-ориентир (' + data.norm.ml_low + '–' + data.norm.ml_high + ' мл).';
      } else if (intake < data.norm.ml_low) {
        normComparison = 'ℹ️ Ниже ориентира (' + data.norm.ml_low + '–' + data.norm.ml_high + ' мл) — нормально, если есть влажный корм.';
      } else {
        normComparison = 'ℹ️ Выше ориентира (' + data.norm.ml_low + '–' + data.norm.ml_high + ' мл) — проверьте число питомцев или жару.';
      }
    }

    const shareNote = p > 1
      ? 'Для ' + p + ' питомцев (' + (names || 'выбранные') + '): по ~' + num(intake) + ' мл/день на каждого.'
      : 'Расчётное потребление: ~' + num(intake) + ' мл в сутки на ' + escape(pet.name);

    previewBox.innerHTML = `
      <div style="font-size:14px; font-weight:700; margin-bottom:4px;">
        ${shareNote}
      </div>
      <div class="muted small" style="line-height:1.4;">
        Учтены испарение и несливаемый остаток на дне.
      </div>
      ${p > 1 ? '<div class="muted tiny" style="margin-top:6px; color:var(--brand);">✨ Запас и таймер заправки синхронизируются для всех выбранных питомцев.</div>' : ''}
      ${normComparison ? '<div class="muted small" style="margin-top:6px; line-height:1.4;">' + escape(normComparison) + '</div>' : ''}
    `;
  }

  function updateScreenPetsUi() {
    root.querySelectorAll('#fountain-pets-grid .fountain-pet-chip').forEach((chip) => {
      const pid = Number(chip.dataset.petId);
      const isSel = selectedPetIds.has(pid);
      chip.classList.toggle('fountain-pet-chip--active', isSel);
      const checkEl = chip.querySelector('.fountain-pet-chip__check');
      if (checkEl) checkEl.textContent = isSel ? '✓' : '';
    });
    if (petsInput) petsInput.value = Math.max(1, selectedPetIds.size);
    if (screenPetsSummary) {
      const names = allPets.filter((p) => selectedPetIds.has(Number(p.id))).map((p) => p.name).join(', ');
      screenPetsSummary.textContent = selectedPetIds.size > 1
        ? `Выбрано: ${selectedPetIds.size} (${names})`
        : `Выбран 1 питомец (${names})`;
    }
    if (screenToggleAllBtn) {
      screenToggleAllBtn.textContent = selectedPetIds.size === allPets.length
        ? `Только ${pet.name}`
        : 'Все питомцы семьи';
    }
    updatePreview();
  }

  if (screenToggleAllBtn) {
    screenToggleAllBtn.onclick = () => {
      if (selectedPetIds.size === allPets.length) {
        selectedPetIds.clear();
        selectedPetIds.add(Number(petId));
      } else {
        allPets.forEach((p) => selectedPetIds.add(Number(p.id)));
      }
      haptic('selection');
      updateScreenPetsUi();
    };
  }

  root.querySelectorAll('#fountain-pets-grid .fountain-pet-chip').forEach((chip) => {
    chip.onclick = () => {
      const pid = Number(chip.dataset.petId);
      if (selectedPetIds.has(pid)) {
        if (selectedPetIds.size > 1) {
          selectedPetIds.delete(pid);
        } else {
          toast('Хотя бы один питомец должен быть выбран');
          return;
        }
      } else {
        selectedPetIds.add(pid);
      }
      haptic('selection');
      updateScreenPetsUi();
    };
  });

  if (fountainForm) {
    updatePreview();

    root.querySelectorAll('.fountain-chip-group').forEach((group) => {
      const target = group.dataset.for;
      const input = target === 'cap' ? capInput : (target === 'days' ? daysInput : petsInput);
      group.querySelectorAll('.fountain-chip').forEach((chip) => {
        chip.onclick = () => {
          group.querySelectorAll('.fountain-chip').forEach((c) => c.classList.remove('fountain-chip--active'));
          chip.classList.add('fountain-chip--active');
          if (input) {
            input.value = chip.dataset.val;
            updatePreview();
          }
        };
      });
    });

    [capInput, daysInput, petsInput].forEach((inp) => {
      if (inp) inp.oninput = updatePreview;
    });

    fountainForm.onsubmit = async (evt) => {
      evt.preventDefault();
      const cap = Number(capInput.value);
      const d = Number(daysInput.value);
      const p = Math.max(1, selectedPetIds.size || Number(petsInput.value) || 1);
      if (cap < 500 || cap > 10000) {
        toast('Объём должен быть от 500 до 10000 мл');
        return;
      }
      if (d < 1 || d > 30) {
        toast('Срок должен быть от 1 до 30 дней');
        return;
      }
      const chosenPetIds = Array.from(selectedPetIds);
      try {
        await api(`/pets/${petId}/water/fountain`, {
          method: 'PATCH',
          body: JSON.stringify({
            water_mode: 'fountain',
            capacity_ml: Math.round(cap),
            refill_days: Math.round(d),
            pets_count: Math.round(p),
            pet_ids: chosenPetIds,
          }),
        });
        haptic('success');
        toast(chosenPetIds.length > 1 ? 'Параметры сохранены для всех выбранных питомцев' : 'Параметры фонтанчика сохранены');
        await screenWater(petId, { days: selectedDays });
      } catch (err) {
        toast(err.message || 'Ошибка сохранения');
      }
    };
  }


  const chartHost = root.querySelector('#water-chart');
  const daily = data.daily || [];
  if (daily.some((item) => Number(item.amount_ml) > 0)) {
    const chart = barChart({
      bars: daily.map((item) => ({ label: String(item.date).slice(5).replace('-', '.'), rawLabel: item.date, value: Number(item.amount_ml) })),
      unit: 'мл',
      ariaLabel: `Вода за ${selectedDays} дней`,
      onSelect: ({ rawLabel, value }) => {
        root.querySelector('#water-chart-note').textContent = `${rawLabel}: ${num(value)} мл зарегистрированной воды.`;
      },
    });
    if (chart) chartHost.append(chart);
  } else {
    chartHost.append(el('<p class="muted small">Пока нет данных для графика.</p>'));
  }

  const history = root.querySelector('.water__history');
  const custom = root.querySelector('.water__custom');
  if (focusDate) {
    const selectedDaily = daily.find((item) => String(item.date) === String(focusDate));
    root.querySelector('#water-chart-note').textContent = selectedDaily
      ? `${focusDate}: ${num(selectedDaily.amount_ml)} мл зарегистрированной воды — выбрано.`
      : `${focusDate}: данных нет в выбранном периоде.`;
  }

  function paint(items) {
    history.replaceChildren();
    if (!items.length) {
      history.append(el('<p class="muted small">Пока нет записей.</p>'));
      return;
    }
    for (const item of items) {
      history.append(el(`
        <div class="water__row${focusDate ? ' water__row--selected' : ''}">
          <strong>${num(item.amount_ml)} мл</strong>
          <span class="muted small">${new Date(item.drank_at).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      `));
    }
  }

  async function add(amount) {
    try {
      await api(`/pets/${petId}/water`, { method: 'POST', body: JSON.stringify({ amount_ml: amount }) });
      haptic('soft');
      toast(`Добавлено ${amount} мл`);
      await screenWater(petId, { days: selectedDays });
    } catch (error) {
      toast(error.message);
    }
  }

  for (const button of root.querySelectorAll('.water__add-btn')) {
    button.onclick = () => void add(Number(button.dataset.ml));
  }
  custom.onsubmit = async (event) => {
    event.preventDefault();
    const amount = Number(new FormData(custom).get('amount_ml'));
    if (!Number.isFinite(amount) || amount < 1 || amount > 5000) {
      toast('Введите объём от 1 до 5000 мл');
      return;
    }
    await add(Math.round(amount));
  };

  paint(data.items || []);
  render([depth() > 1 ? backLink() : null, root]);
  if (focusDate && data.items?.length) {
    root.querySelector('.water__history .water__row')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
