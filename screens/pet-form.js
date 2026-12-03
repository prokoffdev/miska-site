import { api, ApiError } from '../api.js';
import { el, escape, num, render, toast, backLink, wireChoices, choiceValue } from '../ui.js';
import { back, goToOwnTab } from '../nav.js';
import { state } from '../state.js';
import { installTabRoots } from '../tab-roots.js?v=20261007_09';
import { setActivePet } from '../active-pet.js';
import { BREED_CATALOG } from '../breed-catalog.js';
import { calculateNorm } from '../calc.js?v=20261014_02';

const ACTIVITY = { low: 'Малоподвижный', normal: 'Обычный', high: 'Очень активный' };
const GOAL_TITLES = { maintain: 'Поддержание', loss: 'Похудение', gain: 'Набор' };

// Порог, с которого разница веса с породным диапазоном считается всерьёз
// (не погрешностью весов): совпадает с порогом бэкенда для цели по весу.
const RANGE_MARGIN = 0.05;

// ---------------------------------------------------------------------------
// Справочник пород: подбор диапазона и подсказки цели
// ---------------------------------------------------------------------------

const OTHER_BREED = '__other__';

function breedsFor(species) {
  return BREED_CATALOG.filter((b) => b.species === species);
}

function findBreedBySlug(slug) {
  return BREED_CATALOG.find((b) => b.slug === slug) || null;
}

function findBreedByName(species, name) {
  if (!name) return null;
  const normalized = name.trim().toLowerCase();
  return breedsFor(species).find((b) => b.name.toLowerCase() === normalized) || null;
}

// Порода — за пределами диапазона => предполагаем, что цель уже назрела.
// В диапазоне или порода неизвестна => поддержание, как и раньше.
function suggestGoal(breedEntry, currentWeight) {
  if (!breedEntry || !currentWeight) return 'maintain';
  if (currentWeight > breedEntry.maxKg * (1 + RANGE_MARGIN)) return 'loss';
  if (currentWeight < breedEntry.minKg * (1 - RANGE_MARGIN)) return 'gain';
  return 'maintain';
}

// Цель уже выбрана (пользователем или подсказкой) — какой целевой вес подставить.
// Известна порода — целимся в её границу, иначе — грубая прикидка ±10%.
function suggestTarget(goal, breedEntry, currentWeight) {
  if (goal === 'maintain') return null;
  if (breedEntry) return goal === 'loss' ? breedEntry.maxKg : breedEntry.minKg;
  if (!currentWeight) return null;
  return Number((currentWeight * (goal === 'loss' ? 0.9 : 1.1)).toFixed(2));
}

// Первоначальный выбор при открытии формы:
// - уже есть осознанно заданный target_weight_kg — уважаем его (та же формула,
//   что и на бэкенде);
// - иначе, если знаем породу и текущий вес — подсказываем по диапазону.
function resolveInitialGoal(pet, breedEntry) {
  const current = pet?.current_weight_kg ? Number(pet.current_weight_kg) : null;
  const target = pet?.target_weight_kg ? Number(pet.target_weight_kg) : null;
  if (target && current) {
    const delta = (target - current) / current;
    if (delta <= -RANGE_MARGIN) return 'loss';
    if (delta >= RANGE_MARGIN) return 'gain';
    return 'maintain';
  }
  return suggestGoal(breedEntry, current);
}

// ---------------------------------------------------------------------------
// Экран: форма питомца
// ---------------------------------------------------------------------------

export async function screenPetForm(pet, options = {}) {
  const isCalcMode = Boolean(options && options.isCalculatorMode);
  const isNew = !pet;
  const species = pet?.species || 'cat';
  const initialBreedEntry = findBreedByName(species, pet?.breed);
  const initialGoal = resolveInitialGoal(pet, initialBreedEntry);
  const initialTarget = pet?.target_weight_kg ? num(pet.target_weight_kg)
    : (initialGoal === 'maintain' ? '' : num(suggestTarget(initialGoal, initialBreedEntry,
        pet?.current_weight_kg ? Number(pet.current_weight_kg) : null) ?? ''));

  const form = el(`
    <form class="card" novalidate>
      <h1>${isCalcMode ? 'Калькулятор нормы корма и воды' : (isNew ? 'Новый питомец' : 'Изменить данные')}</h1>
      ${isCalcMode ? `
        <p class="muted" style="margin-top:-6px; margin-bottom:14px; font-size:13px; line-height:1.4;">
          Мгновенный ветеринарный расчёт суточной нормы калорий и воды по стандартам FEDIAF.
        </p>
      ` : ''}

      <label>
        <span class="label-text">Кличка</span>
        <input type="text" name="name" required maxlength="64" value="${escape(pet?.name || '')}" placeholder="Например, Барсик или Арчи">
      </label>

      ${isNew ? `
      <label>
        <span class="label-text">Кто это?</span>
        <div class="choice-group" data-choice="species">
          <button type="button" class="choice" data-value="cat" aria-pressed="true">🐱 Кот/кошка</button>
          <button type="button" class="choice" data-value="dog" aria-pressed="false">🐶 Собака</button>
        </div>
      </label>` : ''}

      <label>
        <span class="label-text">Порода (необязательно)</span>
        <select name="breed_slug"></select>
      </label>

      <label data-breed-custom hidden>
        <span class="label-text">Порода — впишите сами</span>
        <input type="text" name="breed_custom" maxlength="128"
          value="${!initialBreedEntry && pet?.breed ? escape(pet.breed) : ''}">
      </label>

      <label>
        <span class="label-text">Дата рождения (ДД.ММ.ГГГГ)</span>
        <div class="date-field">
          <input type="date" name="birth_date" max="${new Date().toLocaleDateString('sv')}" value="${pet?.birth_date || ''}">
        </div>
        <span class="field-hint">Формат: ДД.ММ.ГГГГ (не позже сегодня). Определяет жизненную стадию: котёнку нужно в 2–3 раза
          больше калорий, чем взрослому.</span>
      </label>

      ${isNew ? `
      <label>
        <span class="label-text">Текущий вес, кг</span>
        <input type="number" name="current_weight_kg" step="0.01" min="0.1" max="120" required placeholder="Например, 4.2">
      </label>` : ''}

      <label>
        <span class="label-text">Стерилизован / кастрирован</span>
        <div class="choice-group" data-choice="is_neutered">
          <button type="button" class="choice" data-value="true"
            aria-pressed="${pet?.is_neutered ? 'true' : 'false'}">Да</button>
          <button type="button" class="choice" data-value="false"
            aria-pressed="${pet?.is_neutered ? 'false' : 'true'}">Нет</button>
        </div>
        <span class="field-hint">После стерилизации потребность в калориях падает
          примерно на 20–25%.</span>
      </label>

      <label>
        <span class="label-text">Активность</span>
        <div class="choice-group" data-choice="activity_level">
          ${Object.entries(ACTIVITY).map(([value, title]) => `
            <button type="button" class="choice" data-value="${value}"
              aria-pressed="${(pet?.activity_level || 'normal') === value}">${title}</button>
          `).join('')}
        </div>
      </label>

      <label>
        <span class="label-text">Цель по весу</span>
        <div class="choice-group" data-choice="weight_goal">
          ${Object.entries(GOAL_TITLES).map(([value, title]) => `
            <button type="button" class="choice" data-value="${value}"
              aria-pressed="${initialGoal === value}">${title}</button>
          `).join('')}
        </div>
        <span class="field-hint" data-goal-hint></span>
      </label>

      <label data-target-weight ${initialGoal === 'maintain' ? 'hidden' : ''}>
        <span class="label-text">Целевой вес, кг</span>
        <input type="number" name="target_weight_kg" step="0.01" min="0.1" max="120" value="${initialTarget}">
        <span class="field-hint">Норма будет считаться от этого веса, а не от текущего.</span>
      </label>

      <div id="calc-preview-container" style="margin: 14px 0 10px 0;"></div>

      <p class="error" id="form-error" hidden></p>
      <button type="submit" class="btn-primary">${isCalcMode ? '🐾 Сохранить питомца и график' : (isNew ? 'Добавить' : 'Сохранить')}</button>
    </form>
  `);

  wireChoices(form);
  wireBreedAndGoal(form, pet, species, initialBreedEntry);
  wireCalcPreview(form, pet);

  form.onsubmit = (event) => {
    event.preventDefault();
    submitPetForm(form, pet);
  };

  render([backLink(), form]);
}

// Порода и цель по весу влияют друг на друга (порода даёт диапазон, из
// которого считается подсказка цели), поэтому обе живут в одном обработчике.
function wireBreedAndGoal(form, pet, initialSpecies, initialBreedEntry) {
  const breedSelect = form.querySelector('select[name="breed_slug"]');
  const breedCustomField = form.querySelector('[data-breed-custom]');
  const breedCustomInput = breedCustomField.querySelector('input');
  const goalGroup = form.querySelector('[data-choice="weight_goal"]');
  const goalHint = form.querySelector('[data-goal-hint]');
  const targetField = form.querySelector('[data-target-weight]');
  const targetInput = targetField.querySelector('input[name="target_weight_kg"]');
  const currentWeightInput = form.querySelector('input[name="current_weight_kg"]');
  const speciesGroup = form.querySelector('[data-choice="species"]');

  // Пользователь, явно нажавший кнопку цели, важнее любых наших подсказок —
  // дальше подсказка перестаёт её менять, чтобы не сбрасывать осознанный выбор.
  let goalTouched = Boolean(pet?.target_weight_kg);

  function currentSpecies() {
    return speciesGroup ? choiceValue(form, 'species') : initialSpecies;
  }

  function currentWeightValue() {
    if (currentWeightInput) return parseFloat(currentWeightInput.value) || null;
    return pet?.current_weight_kg ? Number(pet.current_weight_kg) : null;
  }

  function selectedBreedEntry() {
    const slug = breedSelect.value;
    if (!slug || slug === OTHER_BREED) return null;
    return findBreedBySlug(slug);
  }

  function renderBreedOptions(species, selectedSlug) {
    const options = breedsFor(species).map((b) => (
      `<option value="${b.slug}">${escape(b.name)}</option>`
    )).join('');
    breedSelect.innerHTML = `
      <option value="">Не указана</option>
      ${options}
      <option value="${OTHER_BREED}">Другое / не в списке</option>
    `;
    breedSelect.value = selectedSlug || '';
  }

  function updateGoalHint() {
    const entry = selectedBreedEntry();
    const growthNote = 'Растущим котятам и щенкам норма считается по возрасту, эта цель на них не влияет.';
    goalHint.textContent = entry
      ? `${entry.name}: обычно ${num(entry.minKg)}–${num(entry.maxKg)} кг. ${growthNote}`
      : growthNote;
  }

  function applySuggestion() {
    if (goalTouched) return;
    const entry = selectedBreedEntry();
    const weight = currentWeightValue();
    const goal = suggestGoal(entry, weight);
    for (const button of goalGroup.querySelectorAll('.choice')) {
      button.setAttribute('aria-pressed', String(button.dataset.value === goal));
    }
    applyGoalVisibility(goal, entry, weight);
  }

  function applyGoalVisibility(goal, entry, weight) {
    if (goal === 'maintain') {
      targetField.hidden = true;
      targetInput.value = '';
      return;
    }
    targetField.hidden = false;
    const suggestion = suggestTarget(goal, entry, weight);
    targetInput.value = suggestion == null ? '' : num(suggestion);
  }

  // Начальное состояние подсказки/диапазона под уже выбранной породой.
  renderBreedOptions(initialSpecies, initialBreedEntry ? initialBreedEntry.slug
    : (pet?.breed ? OTHER_BREED : ''));
  breedCustomField.hidden = breedSelect.value !== OTHER_BREED;
  updateGoalHint();

  if (speciesGroup) {
    speciesGroup.addEventListener('click', () => {
      renderBreedOptions(currentSpecies(), '');
      breedCustomField.hidden = true;
      breedCustomInput.value = '';
      updateGoalHint();
      applySuggestion();
    });
  }

  breedSelect.onchange = () => {
    breedCustomField.hidden = breedSelect.value !== OTHER_BREED;
    updateGoalHint();
    applySuggestion();
  };

  if (currentWeightInput) {
    currentWeightInput.addEventListener('input', applySuggestion);
  }

  goalGroup.addEventListener('click', (event) => {
    if (!event.target.closest('.choice')) return;
    goalTouched = true;
    const goal = choiceValue(form, 'weight_goal');
    applyGoalVisibility(goal, selectedBreedEntry(), currentWeightValue());
  });
}

function wireCalcPreview(form, pet) {
  const container = form.querySelector('#calc-preview-container');
  if (!container) return;

  const currentWeightInput = form.querySelector('input[name="current_weight_kg"]');
  const targetInput = form.querySelector('input[name="target_weight_kg"]');
  const birthInput = form.querySelector('input[name="birth_date"]');
  const speciesGroup = form.querySelector('[data-choice="species"]');

  function updateCalcPreview() {
    const currentSpecies = speciesGroup ? (choiceValue(form, 'species') || 'cat') : (pet?.species || 'cat');
    const weightVal = currentWeightInput ? parseFloat(currentWeightInput.value) : (pet?.current_weight_kg ? Number(pet.current_weight_kg) : null);
    const birthVal = birthInput?.value || pet?.birth_date || null;
    const neuteredVal = choiceValue(form, 'is_neutered') === 'true';
    const actVal = choiceValue(form, 'activity_level') || pet?.activity_level || 'normal';
    const goalVal = choiceValue(form, 'weight_goal') || 'maintain';
    const targetVal = targetInput ? parseFloat(targetInput.value) : (pet?.target_weight_kg ? Number(pet.target_weight_kg) : null);

    if (!weightVal || weightVal <= 0) {
      container.innerHTML = `
        <div class="card" style="padding:12px 14px; background:rgba(255,255,255,0.03); border:1px dashed var(--border); border-radius:12px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:22px;">📊</span>
            <div class="muted small" style="font-size:12px; line-height:1.4;">
              Укажите вес, чтобы увидеть точный ветеринарный расчёт суточной нормы калорий и воды по стандартам FEDIAF.
            </div>
          </div>
        </div>
      `;
      return;
    }

    const norm = calculateNorm({
      species: currentSpecies,
      weightKg: weightVal,
      birthDate: birthVal,
      isNeutered: neuteredVal,
      activityLevel: actVal,
      weightGoal: goalVal,
      targetWeightKg: targetVal,
    });

    if (!norm) {
      container.innerHTML = '';
      return;
    }

    const feedingsWord = norm.recommendedFeedings === 1 ? 'кормление' : (norm.recommendedFeedings >= 5 ? 'кормлений' : 'кормления');

    container.innerHTML = `
      <div class="card" style="padding:14px 16px; background:linear-gradient(135deg, color-mix(in srgb, var(--brand, #4f46e5) 12%, var(--surface)), var(--surface)); border:1px solid color-mix(in srgb, var(--brand, #4f46e5) 30%, transparent); border-radius:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <div style="font-weight:700; font-size:13px; color:var(--brand, #6366f1); display:flex; align-items:center; gap:6px;">
            ✨ Расчёт нормы (FEDIAF)
          </div>
          <span style="font-size:11px; background:rgba(255,255,255,0.08); padding:2px 7px; border-radius:6px; color:var(--muted); font-weight:600;">k = ${norm.coefficient}</span>
        </div>

        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:10px;">
          <div style="background:var(--bg, #121417); padding:10px 12px; border-radius:10px; border:1px solid var(--border);">
            <div class="muted small" style="font-size:11px;">🔥 Калории в сутки</div>
            <div style="font-size:18px; font-weight:800; color:var(--text); margin-top:2px;">
              ${num(norm.derKcal)} <small style="font-size:12px; font-weight:500;">ккал</small>
            </div>
          </div>
          <div style="background:var(--bg, #121417); padding:10px 12px; border-radius:10px; border:1px solid var(--border);">
            <div class="muted small" style="font-size:11px;">💧 Вода в сутки</div>
            <div style="font-size:18px; font-weight:800; color:var(--text); margin-top:2px;">
              ${norm.waterMinMl}–${norm.waterMaxMl} <small style="font-size:12px; font-weight:500;">мл</small>
            </div>
          </div>
        </div>

        <div style="font-size:12px; line-height:1.45; color:var(--muted); display:flex; flex-direction:column; gap:4px;">
          <div>🥣 <strong>Ориентир корма:</strong> ~${num(norm.dryGrams)} г сухого или ~${num(norm.wetGrams)} г влажного</div>
          <div>🍽 <strong>Режим:</strong> ${norm.recommendedFeedings} ${feedingsWord} в день</div>
          ${norm.statusNote ? `<div style="margin-top:2px; color:var(--text); font-size:11px;">💡 ${escape(norm.statusNote)}</div>` : ''}
        </div>
      </div>
    `;
  }

  form.addEventListener('input', updateCalcPreview);
  form.addEventListener('change', updateCalcPreview);
  form.addEventListener('click', (event) => {
    if (event.target.closest('.choice')) {
      setTimeout(updateCalcPreview, 0);
    }
  });

  updateCalcPreview();
}

export async function submitPetForm(form, pet) {
  const error = form.querySelector('#form-error');
  error.hidden = true;

  const data = new FormData(form);
  const breedSlug = data.get('breed_slug');
  const breedEntry = breedSlug ? findBreedBySlug(breedSlug) : null;
  const breed = breedSlug === OTHER_BREED
    ? (data.get('breed_custom')?.trim() || null)
    : (breedEntry ? breedEntry.name : null);
  const weightGoal = choiceValue(form, 'weight_goal');

  const payload = {
    name: data.get('name')?.trim(),
    breed,
    birth_date: data.get('birth_date') || null,
    is_neutered: choiceValue(form, 'is_neutered') === 'true',
    activity_level: choiceValue(form, 'activity_level'),
    target_weight_kg: weightGoal === 'maintain' ? null : (data.get('target_weight_kg') || null),
  };

  if (!payload.name) {
    error.textContent = 'Укажите кличку';
    error.hidden = false;
    return;
  }

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;

  try {
    if (pet) {
      await api(`/pets/${pet.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      toast('Сохранено');
      await back();
    } else {
      payload.species = choiceValue(form, 'species');
      payload.current_weight_kg = data.get('current_weight_kg');
      if (!payload.current_weight_kg) {
        throw new ApiError('Укажите текущий вес', 400);
      }
      const created = await api('/pets', { method: 'POST', body: JSON.stringify(payload) });
      toast('Питомец добавлен');
      // Новый питомец становится активным — иначе корни всех вкладок
      // по-прежнему указывали бы в никуда (activePetId остался бы null),
      // и после этого экрана приложение осталось бы сломанным до перезапуска.
      setActivePet(created.pet.id);
      // Нижняя панель вкладок появляется только после первого питомца
      // (см. paintTabs в nav.js) — без этого обновления она осталась бы
      // скрытой сразу после добавления, до следующей перезагрузки списка.
      state.pets = [...state.pets, created.pet];
      installTabRoots();
      // Карточка нового (теперь основного) питомца — корень вкладки
      // «Питомец»: переходим туда, а не кладём её в стек вкладки, откуда
      // добавляли (иначе она застревала бы в «Ещё» до нажатия «Назад»).
      await goToOwnTab('pet');
    }
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}
