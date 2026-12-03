import { api, authHeaders } from '../api.js';
import { el, escape, num, formatDate, render, toast, confirmAction, haptic, unitWord, app } from '../ui.js';
import { go, goTab, goToOwnTab } from '../nav.js';
import { state } from '../state.js';
import { installTabRoots } from '../tab-roots.js?v=20261007_09';
import { SPECIES, LIFE_STAGE, GOAL } from '../constants.js';
import { pickPhrase } from '../pet-phrases.js?v=20261007_09';
import { markInteraction, isAttentionNeeded } from '../engagement.js?v=20261007_09';
import { titleIcon, ICONS } from '../icons.js';
import { loadAvatar, petRow } from './pets.js?v=20261007_09';
import { setActivePet } from '../active-pet.js';
import { screenPetForm } from './pet-form.js';
import { screenRation } from './ration.js';
import { screenSchedule } from './schedule.js';
import { screenWeight } from './weight.js';
import { screenStats } from './stats.js?v=20261007_09';
import { screenWater } from './water.js?v=20261007_09';
import { screenChat } from './chat.js';
import { screenBilling } from './billing.js';
import { screenTreats } from './treats.js';
import { formatAge } from '../plural.js?v=20261007_09';
import { openPetCardModal } from '../components/share-card.js?v=20261014_01';
import { openSitterMemoModal } from '../components/sitter-memo.js?v=20261014_02';
import { screenVetPassport, openAddVetEventModal, openAddMedicationModal } from './vet.js?v=20261027_01';

// ---------------------------------------------------------------------------
// Экран: карточка питомца
// ---------------------------------------------------------------------------

export function petHero(pet, photos) {
  // Фото хранится как file_id Telegram, поэтому «добавить» — это загрузка
  // файла на наш сервер, который отдаёт его Telegram и запоминает file_id.
  // Полноэкранный квадрат вместо круглого значка: питомец — главный герой
  // экрана, а не мелкая деталь рядом с цифрами. Несколько фото (Premium)
  // листаются свайпом; первое — главное, оно же аватарка.
  const meta = [
    SPECIES[pet.species] || pet.species,
    pet.breed ? escape(pet.breed) : '',
    pet.birth_date ? formatAge(pet.birth_date) : '',
  ].filter(Boolean).join(' · ');

  const { count } = photos;
  const slides = Array.from({ length: Math.max(count, 1) }, (_, i) => (
    `<div class="pet-hero__slide"><div class="pet-hero"${count ? ` data-photo="${i}"` : ''}>🐾</div></div>`
  )).join('');
  const canAdd = count < photos.limit;
  // На бесплатном тарифе камера при уже загруженном фото не прячется, а
  // рассказывает про Premium — иначе о галерее не узнать.
  const upsell = !canAdd && photos.limit < photos.premium_limit;

  const wrap = el(`
    <div class="pet-hero-wrap">
      <div class="pet-hero__track">${slides}</div>
      <div class="pet-hero__scrim">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
          <h1>${escape(pet.name)}</h1>
          ${(pet.is_own === false && pet.family_name) ? `<span class="badge" style="font-size:12px; padding:3px 8px; background:rgba(59,130,246,0.3); color:#fff; border-radius:99px; font-weight:500;">🐾 ${escape(pet.family_name)}</span>` : ''}
        </div>
        <p class="pet-hero__meta">${meta}</p>
        ${count > 1 ? `
          <div class="pet-hero__dots-row">
            <div class="pet-hero__dots">${'<i></i>'.repeat(count)}</div>
            <button type="button" class="pet-hero__reorder-chip" data-reorder title="Порядок фото">🔀 Порядок фото</button>
          </div>
        ` : ''}
      </div>
      <div class="pet-hero__actions">
        ${canAdd || upsell ? '<button class="pet-hero__icon-btn" data-pick title="Добавить фото">📷</button>' : ''}
        ${count
          ? '<button class="pet-hero__icon-btn pet-hero__icon-btn--danger" data-clear title="Убрать это фото">🗑️</button>'
          : ''}
      </div>
      <input type="file" accept="image/*" hidden data-file>
    </div>
  `);

  const input = wrap.querySelector('[data-file]');
  const pick = wrap.querySelector('[data-pick]');
  const reorders = wrap.querySelectorAll('[data-reorder]');
  const clear = wrap.querySelector('[data-clear]');
  const track = wrap.querySelector('.pet-hero__track');
  const dots = [...wrap.querySelectorAll('.pet-hero__dots i')];

  // Текущий слайд — по прокрутке ленты: корзина убирает именно его.
  let current = 0;
  dots[0]?.classList.add('is-on');
  track.onscroll = () => {
    const index = Math.round(track.scrollLeft / (track.clientWidth || 1));
    if (index === current) return;
    dots[current]?.classList.remove('is-on');
    current = index;
    dots[current]?.classList.add('is-on');
  };

  async function refresh() {
    state.pet = null;
    await go(() => screenPet(pet.id), { replace: true });
  }

  reorders.forEach((btn) => {
    btn.onclick = () => {
      openPhotoOrderSheet(pet, count, refresh);
    };
  });

  if (pick) {
    pick.onclick = () => {
      if (!upsell) {
        input.click();
        return;
      }
      toast(`До ${photos.premium_limit} фото — с Premium`);
      go(() => screenBilling());
    };
  }

  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;

    pick.disabled = true;
    try {
      const body = new FormData();
      body.append('file', file);
      await api(`/pets/${pet.id}/photos`, { method: 'POST', body });
      haptic();
      toast('Фото добавлено');
      await refresh();
    } catch (error) {
      toast(error.message);
      pick.disabled = false;
    }
  };

  if (clear) {
    clear.onclick = async () => {
      if (!(await confirmAction('Убрать это фото?'))) return;
      clear.disabled = true;
      try {
        await api(`/pets/${pet.id}/photos/${current}`, { method: 'DELETE' });
        toast('Фото убрано');
        await refresh();
      } catch (error) {
        toast(error.message);
        clear.disabled = false;
      }
    };
  }

  return wrap;
}

/**
 * Шторка управления порядком фотографий питомца.
 * Первое фото всегда является главным и отображается как аватарка в «Сегодня».
 */
async function openPhotoOrderSheet(pet, count, refresh) {
  haptic();
  let currentOrder = Array.from({ length: count }, (_, i) => i);

  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card sheet__card--scroll">
        <p class="sheet__title">Порядок фотографий</p>
        <p class="muted small" style="margin-top:-4px; margin-bottom:8px;">
          Первое фото — главное и отображается как аватарка в разделе «Сегодня».
        </p>
        <div class="photo-reorder-list">
          <div class="muted small" style="text-align:center; padding:16px;">Загрузка фото...</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:8px;">
          <button type="button" class="btn-primary" data-save style="width:100%;">Сохранить порядок</button>
          <button type="button" class="btn-inline" data-cancel style="width:100%;">Отмена</button>
        </div>
      </div>
    </div>
  `);

  const listEl = sheet.querySelector('.photo-reorder-list');
  const saveBtn = sheet.querySelector('[data-save]');
  const cancelBtn = sheet.querySelector('[data-cancel]');

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.addEventListener('touchmove', (event) => {
    if (!event.target.closest('.sheet__card--scroll')) {
      event.preventDefault();
    }
  }, { passive: false });

  sheet.onclick = (event) => {
    if (event.target === sheet || event.target === cancelBtn) close();
  };

  document.body.classList.add('sheet-open');
  app.append(sheet);

  // Предзагружаем превью фото
  const previews = await Promise.all(
    currentOrder.map(async (i) => {
      try {
        const res = await fetch(`/api/pets/${pet.id}/photos/${i}`, {
          headers: { ...authHeaders() },
        });
        if (res.ok) {
          return URL.createObjectURL(await res.blob());
        }
      } catch {}
      return null;
    })
  );

  function renderList() {
    listEl.innerHTML = '';
    currentOrder.forEach((origIdx, pos) => {
      const isMain = pos === 0;
      const previewSrc = previews[origIdx];
      const item = el(`
        <div class="photo-reorder-item ${isMain ? 'photo-reorder-item--main' : ''}">
          <div class="photo-reorder-thumb">
            ${previewSrc ? `<img src="${previewSrc}" alt="">` : '<span>🐾</span>'}
          </div>
          <div class="photo-reorder-info">
            <span class="photo-reorder-label">${isMain ? '⭐ Главное фото' : `Фото ${pos + 1}`}</span>
            ${isMain ? '<span class="muted small" style="font-size:11px;">Аватарка в «Сегодня»</span>' : ''}
          </div>
          <div class="photo-reorder-actions">
            ${!isMain ? '<button type="button" class="photo-reorder-btn photo-reorder-btn--star" data-act="make-main" title="Сделать главной">⭐</button>' : ''}
            <button type="button" class="photo-reorder-btn" data-act="up" ${pos === 0 ? 'disabled' : ''} title="Вверх">▲</button>
            <button type="button" class="photo-reorder-btn" data-act="down" ${pos === currentOrder.length - 1 ? 'disabled' : ''} title="Вниз">▼</button>
          </div>
        </div>
      `);

      item.querySelector('[data-act="up"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (pos === 0) return;
        haptic('selection');
        const temp = currentOrder[pos - 1];
        currentOrder[pos - 1] = currentOrder[pos];
        currentOrder[pos] = temp;
        renderList();
      });

      item.querySelector('[data-act="down"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (pos >= currentOrder.length - 1) return;
        haptic('selection');
        const temp = currentOrder[pos + 1];
        currentOrder[pos + 1] = currentOrder[pos];
        currentOrder[pos] = temp;
        renderList();
      });

      item.querySelector('[data-act="make-main"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        haptic('selection');
        const itemIdx = currentOrder.splice(pos, 1)[0];
        currentOrder.unshift(itemIdx);
        renderList();
      });

      listEl.appendChild(item);
    });
  }

  renderList();

  saveBtn.onclick = async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Сохранение...';
    try {
      await api(`/pets/${pet.id}/photos/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ order: currentOrder }),
      });
      haptic('success');
      toast('Порядок фото обновлён');
      close();
      await refresh();
    } catch (err) {
      toast(err.message || 'Не удалось сохранить порядок');
      saveBtn.disabled = false;
      saveBtn.textContent = 'Сохранить порядок';
    }
  };
}

/**
 * Кнопка смены основного питомца поверх фото — выбор прямо во вкладке
 * «Питомец», без захода в «Ещё → Питомцы». Нижний лист со списком, а не
 * ряд чипов: питомцев может быть много, а фото не должно теснить.
 */
export function openPetSwitchSheet(pet, onSelect) {
  haptic();
  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card sheet__card--scroll">
        <p class="sheet__title">Основной питомец</p>
        <button class="btn-inline" data-cancel>Отмена</button>
      </div>
    </div>
  `);
  const card = sheet.querySelector('.sheet__card');
  const cancel = sheet.querySelector('[data-cancel]');

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.addEventListener('touchmove', (event) => {
    if (!event.target.closest('.sheet__card--scroll')) {
      event.preventDefault();
    }
  }, { passive: false });

  for (const other of state.pets) {
    const item = petRow(other, { active: other.id === pet.id });
    item.onclick = async (event) => {
      event.stopPropagation();
      close();
      if (other.id === pet.id) return;
      haptic();
      setActivePet(other.id);
      installTabRoots();
      if (onSelect) {
        await onSelect(other);
      } else {
        await go(() => screenPet(other.id), { replace: true });
      }
    };
    card.insertBefore(item, cancel);
  }
  sheet.onclick = (event) => {
    if (event.target === sheet || event.target === cancel) close();
  };
  document.body.classList.add('sheet-open');
  app.append(sheet);
}

function petSwitcher(pet) {
  const button = el(`<button class="pet-hero__switch" type="button">🐾 Сменить ▾</button>`);
  button.onclick = () => openPetSwitchSheet(pet, async (other) => {
    await go(() => screenPet(other.id), { replace: true });
  });
  return button;
}

/** Минут до ближайшего кормления по расписанию (или null, если оно не задано). */
function minutesToNextFeeding(schedule) {
  if (!schedule?.length) return null;

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let closest = null;
  for (const item of schedule) {
    const [hours, minutes] = item.feeding_time.split(':').map(Number);
    let delta = hours * 60 + minutes - nowMinutes;
    if (delta < 0) delta += 24 * 60; // время уже прошло сегодня — ждём до завтра
    if (closest === null || delta < closest) closest = delta;
  }
  return closest;
}

function spawnMoodParticles(container, emojis) {
  if (!container) return;
  const count = 5 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'mood-particle';
    p.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    const tx = (Math.random() - 0.5) * 80;
    const rot = (Math.random() - 0.5) * 45;
    const left = 15 + Math.random() * 70;
    p.style.setProperty('--tx', `${tx}px`);
    p.style.setProperty('--rot', `${rot}deg`);
    p.style.left = `${left}%`;
    p.style.top = '10%';
    container.appendChild(p);
    setTimeout(() => p.remove(), 1050);
  }
}

/**
 * Карточка «мысли питомца»: реплика от первого лица + три кнопки заботы.
 * Поддерживает состояние «соскучился» (гасит точку на табе), комбо-нажатия,
 * анимацию вылетающих частиц и смену мыслей по тапу на облачко.
 */
export function petMoodCard(pet, schedule) {
  const species = pet.species === 'dog' ? 'dog' : 'cat';
  const idleMood = (minutesToNextFeeding(schedule) ?? Infinity) <= 30 ? 'hungry' : 'idle';
  const attention = isAttentionNeeded(pet.id);

  // Длительность режима кайфа: 5 минут (300 000 мс)
  const BLISS_DURATION_MS = 5 * 60 * 1000;
  const storageKey = `miska_bliss_${pet.id}`;

  let blissUntil = 0;
  try {
    blissUntil = Number(sessionStorage.getItem(storageKey) || 0);
  } catch {}

  const isInitialBliss = !attention && blissUntil > Date.now();

  const card = el(`
    <div class="card pet-mood ${attention ? 'pet-mood--attention' : ''}">
      <div class="pet-mood__header">
        <div class="pet-mood__status ${attention ? 'pet-mood__status--active' : (isInitialBliss ? 'pet-mood__status--bliss' : '')}" id="mood-status">
          ${attention 
            ? '<span class="pet-mood__status-dot"></span><span>Соскучился по вам 🐾</span>' 
            : (isInitialBliss 
                ? '<span>👑</span><span>Кайфует и излучает харизму</span>' 
                : `<span>🐾</span><span>Настроение ${escape(pet.name)}</span>`)}
        </div>
        <div id="mood-combo-wrap"></div>
      </div>
      <div class="pet-mood__bubble-wrap" id="bubble-wrap" title="Нажмите, чтобы послушать другие мысли">
        <p class="pet-mood__bubble" id="mood-text"></p>
      </div>
      <div class="pet-mood__actions">
        <button class="pet-mood__btn" data-mood="play" type="button">
          <span class="pet-mood__btn-icon">🧶</span>
          <span class="pet-mood__btn-label">Поиграть</span>
        </button>
        <button class="pet-mood__btn" data-mood="pet" type="button">
          <span class="pet-mood__btn-icon">🤍</span>
          <span class="pet-mood__btn-label">Погладить</span>
        </button>
        <button class="pet-mood__btn" data-mood="groom" type="button">
          <span class="pet-mood__btn-icon">🪮</span>
          <span class="pet-mood__btn-label">Вычесать</span>
        </button>
      </div>
    </div>
  `);

  const bubbleWrap = card.querySelector('#bubble-wrap');
  const bubble = card.querySelector('#mood-text');
  const statusEl = card.querySelector('#mood-status');
  const comboWrap = card.querySelector('#mood-combo-wrap');

  if (attention) {
    bubble.textContent = pickPhrase(species, idleMood, { isAttention: true });
  } else if (isInitialBliss) {
    bubble.textContent = pickPhrase(species, 'bliss');
  } else {
    bubble.textContent = pickPhrase(species, idleMood);
  }

  let revertTimer;
  let blissTimer;
  let comboCount = 0;
  let lastMood = null;
  let lastTapTime = 0;

  function setBliss(durationMs = BLISS_DURATION_MS) {
    blissUntil = Date.now() + durationMs;
    try {
      sessionStorage.setItem(storageKey, String(blissUntil));
    } catch {}
    scheduleBlissExpiry();
  }

  function scheduleBlissExpiry() {
    clearTimeout(blissTimer);
    const remaining = blissUntil - Date.now();
    if (remaining <= 0) return;
    blissTimer = setTimeout(() => {
      blissUntil = 0;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {}
      statusEl.className = 'pet-mood__status';
      statusEl.innerHTML = `<span>🐾</span><span>Настроение ${escape(pet.name)}</span>`;
      bubble.classList.add('is-updating');
      setTimeout(() => {
        bubble.textContent = pickPhrase(species, idleMood);
        bubble.classList.remove('is-updating');
      }, 120);
    }, remaining);
  }

  if (isInitialBliss) {
    scheduleBlissExpiry();
  }

  // Клик по самому облачку мыслей меняет реплику
  bubbleWrap.onclick = () => {
    haptic('selection');
    bubble.classList.add('is-updating');
    setTimeout(() => {
      const isCurrentlyBliss = blissUntil > Date.now();
      const moodToPick = isCurrentlyBliss ? 'bliss' : idleMood;
      bubble.textContent = pickPhrase(species, moodToPick);
      bubble.classList.remove('is-updating');
    }, 100);
  };

  const PARTICLES = {
    play: ['🧶', '⚡', '🐾', '🎾', '✨'],
    pet: ['❤️', '💖', '💕', '🤍', '🥰'],
    groom: ['✨', '🪮', '⭐', '💫', '💎'],
  };

  for (const button of card.querySelectorAll('[data-mood]')) {
    button.onclick = () => {
      const mood = button.dataset.mood;
      const now = Date.now();

      // Если быстро кликают (даже между разными кнопками заботы) — комбо растёт
      if ((now - lastTapTime) < 2200) {
        comboCount++;
      } else {
        comboCount = 1;
      }
      lastMood = mood;
      lastTapTime = now;

      haptic(comboCount > 1 ? 'medium' : 'light');
      markInteraction(pet.id);

      card.classList.remove('pet-mood--attention');
      statusEl.className = 'pet-mood__status pet-mood__status--happy';
      statusEl.innerHTML = '<span>🥰</span><span>Доволен и окружён заботой</span>';

      if (comboCount >= 2) {
        comboWrap.innerHTML = `<span class="pet-mood__combo-badge">Комбо x${comboCount}! 🔥</span>`;
        setBliss();
      } else if (blissUntil > now) {
        // Если уже кайфовал — продлеваем кайф
        setBliss();
        comboWrap.innerHTML = '';
      } else {
        comboWrap.innerHTML = '';
      }

      spawnMoodParticles(button, PARTICLES[mood] || ['✨', '🐾']);

      clearTimeout(revertTimer);

      bubble.classList.add('is-updating');
      setTimeout(() => {
        bubble.textContent = pickPhrase(species, mood, { comboCount });
        bubble.classList.remove('is-updating');
      }, 100);

      revertTimer = setTimeout(() => {
        comboCount = 0;
        comboWrap.innerHTML = '';
        bubble.classList.add('is-updating');

        if (blissUntil > Date.now()) {
          // Возвращаемся в режим кайфа и харизмы, не сбрасываемся в обычный idle!
          setTimeout(() => {
            bubble.textContent = pickPhrase(species, 'bliss');
            bubble.classList.remove('is-updating');
            statusEl.className = 'pet-mood__status pet-mood__status--bliss';
            statusEl.innerHTML = '<span>👑</span><span>Кайфует и излучает харизму</span>';
          }, 120);
        } else {
          // Обычный возврат
          setTimeout(() => {
            bubble.textContent = pickPhrase(species, idleMood);
            bubble.classList.remove('is-updating');
            statusEl.className = 'pet-mood__status';
            statusEl.innerHTML = `<span>🐾</span><span>Настроение ${escape(pet.name)}</span>`;
          }, 120);
        }
      }, 2800);
    };
  }

  return card;
}


function proactiveCareCard(petId, items) {
  if (!items?.length) return null;
  const card = el(`<div class="card care-card"><div class="row"><h2>🐾 Важно заметить</h2><span class="muted small">по данным Миски</span></div><div data-care-list></div></div>`);
  const list = card.querySelector('[data-care-list]');
  for (const item of items) {
    const icon = { alert: '🚨', info: '💡' }[item.severity] || '⚠️';
    const isSchedule = item.action_id === 'schedule';
    const openLabel = isSchedule ? 'Изменить расписание' : 'Проверить';
    const dismissLabel = isSchedule ? 'Оставить как есть' : 'Скрыть';
    const row = el(`<div class="care-alert care-alert--${escape(item.severity)}"><div class="care-alert__head"><strong>${icon} ${escape(item.title)}</strong></div><p class="small care-alert__detail">${escape(item.detail)}</p><div class="row"><button class="btn-inline btn-secondary" data-open>${openLabel}</button><button class="btn-inline" data-dismiss>${dismissLabel}</button></div></div>`);
    row.querySelector('[data-open]').onclick = () => {
      if (item.action_id === 'water') go(() => screenWater(petId));
      else if (item.action_id === 'weight') go(() => screenWeight(petId));
      else if (item.action_id === 'feeding_stats') go(() => screenStats(petId));
      else if (isSchedule) go(() => screenSchedule(petId));
      else go(() => screenChat(petId));
    };
    row.querySelector('[data-dismiss]').onclick = async () => {
      try {
        await api(`/pets/${petId}/care/${item.id}/dismiss`, { method: 'POST' });
        row.remove();
        if (!list.children.length) card.remove();
      } catch (error) { toast(error.message); }
    };
    list.append(row);
  }
  return card;
}

export async function screenPet(petId) {
  const [data, care, photos, vetSummary, medCourses] = await Promise.all([
    api(`/pets/${petId}`),
    api(`/pets/${petId}/care`),
    api(`/pets/${petId}/photos`),
    api(`/pets/${petId}/vet-summary`).catch(() => ({})),
    api(`/pets/${petId}/medications/courses`).catch(() => []),
  ]);
  state.pet = data;
  const { pet, norm, daily_portions: daily, ration, schedule } = data;
  const species = pet.species === 'dog' ? 'dog' : 'cat';

  const nodes = [];

  const hero = petHero(pet, photos);
  if (state.pets.length > 1) hero.append(petSwitcher(pet));
  nodes.push(hero);

  const needsOnboarding = !ration.length || !schedule.length;
  if (needsOnboarding) {
    const obCard = el(`
      <div class="card" style="background: color-mix(in srgb, var(--brand, #4f46e5) 10%, transparent); border: 1.5px solid var(--brand, #4f46e5); border-radius: 16px; padding: 16px 18px; margin-bottom: 12px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
          <span style="font-size: 20px;">🚀</span>
          <strong style="font-size: 15px; color: var(--text);">Осталось настроить заботу</strong>
        </div>
        <p class="muted small" style="margin: 0 0 12px; font-size: 13px; line-height: 1.45;">
          Выберите корм и время приёмов пищи, чтобы Миска рассчитала граммовку порций и вовремя напоминала о кормлениях:
        </p>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          ${!ration.length ? `
            <button type="button" class="btn-primary" id="ob-btn-ration" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; font-size: 14px; border-radius: 10px;">
              <span>1. Выбрать корм в каталоге</span>
              <span>→</span>
            </button>
          ` : `
            <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: #10b981; font-weight: 600; padding: 4px 2px;">
              <span>✓</span> <span>Корм: ${escape(ration[0]?.food_title || 'выбран')}</span>
            </div>
          `}
          ${!schedule.length ? `
            <button type="button" class="${ration.length ? 'btn-primary' : 'btn-secondary'}" id="ob-btn-schedule" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; font-size: 14px; border-radius: 10px;">
              <span>2. Задать время кормлений</span>
              <span>→</span>
            </button>
          ` : `
            <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: #10b981; font-weight: 600; padding: 4px 2px;">
              <span>✓</span> <span>Расписание: ${schedule.length} приёма пищи</span>
            </div>
          `}
        </div>
      </div>
    `);
    const btnRation = obCard.querySelector('#ob-btn-ration');
    if (btnRation) btnRation.onclick = () => { haptic('light'); go(() => screenRation(pet.id)); };
    const btnSchedule = obCard.querySelector('#ob-btn-schedule');
    if (btnSchedule) btnSchedule.onclick = () => { haptic('light'); go(() => screenSchedule(pet.id)); };
    nodes.push(obCard);
  }

  nodes.push(petMoodCard(pet, schedule));

  const actionsRow = el(`
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:12px;">
      <div class="card" id="btn-pet-card" style="padding:12px 14px; display:flex; align-items:center; gap:10px; cursor:pointer; background:linear-gradient(135deg, color-mix(in srgb, var(--brand, #4f46e5) 12%, var(--surface)), var(--surface)); border:1px solid color-mix(in srgb, var(--brand, #4f46e5) 25%, transparent);">
        <span style="font-size:22px; flex-shrink:0;">✨</span>
        <div style="min-width:0;">
          <strong style="font-size:13px; display:block; color:var(--text);">Визитка</strong>
          <span class="muted small" style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block;">Поделиться</span>
        </div>
      </div>
      <div class="card" id="btn-sitter-memo" style="padding:12px 14px; display:flex; align-items:center; gap:10px; cursor:pointer; background:linear-gradient(135deg, color-mix(in srgb, #10b981 12%, var(--surface)), var(--surface)); border:1px solid color-mix(in srgb, #10b981 25%, transparent);">
        <span style="font-size:22px; flex-shrink:0;">📋</span>
        <div style="min-width:0;">
          <strong style="font-size:13px; display:block; color:var(--text);">Оставляю ситтеру</strong>
          <span class="muted small" style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block;">Памятка по уходу</span>
        </div>
      </div>
    </div>
  `);
  actionsRow.querySelector('#btn-pet-card').onclick = () => openPetCardModal(pet);
  actionsRow.querySelector('#btn-sitter-memo').onclick = () => openSitterMemoModal(pet, { schedule, ration, norm });
  nodes.push(actionsRow);

  const careCard = proactiveCareCard(pet.id, care.items);
  if (careCard) nodes.push(careCard);

  // Норма с расшифровкой: одна цифра без объяснения вызывает недоверие,
  // а вопрос «почему так мало» — первый, который задают владельцы.
  nodes.push(el(`
    <div class="card norm">
      <div class="norm__value">${num(norm.der_kcal)}<span class="norm__unit"> ккал/сутки</span></div>
      <div class="norm__formula">RER ${num(norm.rer_kcal)} × ${num(norm.coefficient)}</div>
      <p class="tiny muted" style="margin-top:8px">
        ${LIFE_STAGE[norm.life_stage] || norm.life_stage} · ${GOAL[norm.weight_goal]}
        ${norm.weight_goal === 'loss' ? '<br>расчёт от целевого веса ' + num(norm.basis_weight_kg) + ' кг' : ''}
      </p>
      ${norm.is_manual_override ? '<p class="warning">Используется норма, заданная вручную.</p>' : ''}
      ${norm.warnings.map((w) => `<p class="warning">${escape(w)}</p>`).join('')}
    </div>
  `));

  // рацион и суточная граммовка
  const rationCard = el(`
    <div class="card">
      <div class="row"><h2>${titleIcon('ration')}Рацион</h2><button class="btn-inline btn-secondary" id="edit-ration">Изменить</button></div>
      ${ration.length ? ration.map((item, index) => `
        <div class="portion">
          <span class="portion__name">${escape(item.food_title)}<br><span class="tiny muted">${num(item.share_percent)}% калорий</span></span>
          ${daily[index] ? `<span class="portion__amount">${num(daily[index].grams)} г<span class="portion__per">в сутки</span></span>` : ''}
        </div>
      `).join('') : `<p class="muted small">${escape(pickPhrase(species, 'no_ration'))}</p>`}
    </div>
  `);
  rationCard.querySelector('#edit-ration').onclick = () => go(() => screenRation(pet.id));
  nodes.push(rationCard);

  // расписание с порцией на каждый приём
  const scheduleCard = el(`
    <div class="card">
      <div class="row"><h2>${titleIcon('schedule')}Расписание</h2><button class="btn-inline btn-secondary" id="edit-schedule">Изменить</button></div>
      ${schedule.length ? schedule.map((item) => `
        <div class="portion portion--meal">
          <span class="time-badge">${item.feeding_time.slice(0, 5)}</span>
          <div class="meal-portions">${item.portions.length
            // Граммы — ровным столбцом справа, название корма — слева: длинное
            // название больше не сдвигает цифры от строки к строке.
            ? item.portions.map((p) => `
              <span class="meal-portions__title">${item.portions.length > 1 ? escape(p.food_title) : ''}</span>
              <span class="meal-portions__grams">${num(p.grams)} г${p.units && Number(p.units) > 0
                ? ` <span class="portion__units">≈${num(p.units)} ${unitWord(p)}</span>` : ''}</span>
            `).join('')
            : '<span></span><span class="muted small">—</span>'}</div>
        </div>
      `).join('') : `<p class="muted small">${escape(pickPhrase(species, 'no_schedule'))}</p>`}
    </div>
  `);
  scheduleCard.querySelector('#edit-schedule').onclick = () => go(() => screenSchedule(pet.id));
  nodes.push(scheduleCard);

  // вес
  const weightCard = el(`
    <div class="card">
      <div class="row">
        <h2>${titleIcon('weight')}Вес</h2>
        <button class="btn-inline btn-secondary" id="add-weight">Записать</button>
      </div>
      <div class="row">
        <span class="norm__value" style="font-size:28px">${num(pet.current_weight_kg)}<span class="norm__unit"> кг</span></span>
        ${pet.target_weight_kg ? `<span class="muted small">цель ${num(pet.target_weight_kg)} кг</span>` : ''}
      </div>
      <button class="card-link" id="weight-stats">График веса — в «Статистике» ›</button>
    </div>
  `);
  weightCard.querySelector('#add-weight').onclick = () => go(() => screenWeight(pet.id));
  // Карточка питомца — профиль, а не отчёт: график веса живёт в «Статистике».
  weightCard.querySelector('#weight-stats').onclick = () => (
    pet.id === state.activePetId ? goToOwnTab('stats') : go(() => screenStats(pet.id))
  );
  nodes.push(weightCard);

  // лакомства
  const treatsCard = el(`
    <div class="card">
      <div class="row">
        <h2>🍖 Лакомства</h2>
        <button class="btn-inline btn-secondary" id="add-treat">Записать</button>
      </div>
      <button class="card-link" id="treats-link">Посмотреть все лакомства ›</button>
    </div>
  `);
  treatsCard.querySelector('#add-treat').onclick = () => go(() => screenTreats(pet.id));
  treatsCard.querySelector('#treats-link').onclick = () => go(() => screenTreats(pet.id));
  nodes.push(treatsCard);

  // Ветпаспорт и здоровье
  const vetCard = el(`
    <div class="card">
      <div class="row" style="margin-bottom: 8px;">
        <h2>🏥 Ветпаспорт</h2>
        <button class="btn-inline btn-secondary" id="btn-open-vet">Открыть ›</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; margin: 4px 0 10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px;">
          <span>🛡️ От клещей:</span>
          <b>${escape(vetSummary.parasite_external?.label || 'Нет данных')}</b>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px;">
          <span>🪱 Глистогонное:</span>
          <b>${escape(vetSummary.parasite_internal?.label || 'Нет данных')}</b>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:13px;">
          <span>💉 Прививки:</span>
          <b>${escape(vetSummary.vaccination?.label || 'Нет данных')}</b>
        </div>
      </div>
      <button class="btn-secondary btn-sm" id="btn-add-vet-event" style="width:100%;">+ Записать обработку / прививку</button>
    </div>
  `);
  vetCard.querySelector('#btn-open-vet').onclick = () => go(() => screenVetPassport(pet.id));
  vetCard.querySelector('#btn-add-vet-event').onclick = () => openAddVetEventModal(pet.id, async () => {
    await go(() => screenPet(pet.id), { replace: true });
  });
  nodes.push(vetCard);

  // Курс лекарств
  const medsCard = el(`
    <div class="card">
      <div class="row" style="margin-bottom: 8px;">
        <h2>💊 Курс лекарств</h2>
        <button class="btn-inline btn-secondary" id="btn-add-med">+ Добавить</button>
      </div>
      ${medCourses.length ? medCourses.map((c) => `
        <div style="padding: 8px 0; border-bottom: 1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
          <div>
            <b>${escape(c.name)}</b> <span class="muted small">(${escape(c.dosage)})</span>
            <div class="muted small" style="font-size:12px;">Время: ${escape(c.times.join(', '))} · до ${new Date(c.end_date).toLocaleDateString('ru', { day: 'numeric', month: 'short' })}</div>
          </div>
          <button class="btn-inline btn-danger" data-del-med="${c.id}" style="font-size:12px;">Завершить</button>
        </div>
      `).join('') : '<p class="muted small">Нет активных курсов. Назначения врача можно добавить сюда, чтобы не забывать давать лекарства вовремя.</p>'}
    </div>
  `);
  medsCard.querySelector('#btn-add-med').onclick = () => openAddMedicationModal(pet.id, async () => {
    await go(() => screenPet(pet.id), { replace: true });
  });
  medsCard.querySelectorAll('[data-del-med]').forEach((btn) => {
    btn.onclick = async () => {
      const cId = btn.dataset.delMed;
      try {
        await api(`/pets/${pet.id}/medications/courses/${cId}`, { method: 'DELETE' });
        toast('Курс завершён');
        await go(() => screenPet(pet.id), { replace: true });
      } catch (err) {
        toast(err.message);
      }
    };
  });
  nodes.push(medsCard);

  // Список-строки вместо трёх отдельных кнопок — тот же язык, что и в
  // настройках Telegram: иконка, подпись, шеврон у переходных строк;
  // опасное действие — без шеврона, красным, без «перехода» как такового.
  const canEdit = pet.can_edit !== false;
  const actions = el(`
    <div class="card list">
      <button class="list-row list-row--accent" id="chat">
        <span class="list-row__icon">💬</span>
        <span class="list-row__label">Спросить помощника</span>
        <span class="list-row__chevron">${ICONS.chevron}</span>
      </button>
      <button class="list-row" id="stats">
        <span class="list-row__icon">${ICONS.stats}</span>
        <span class="list-row__label">Статистика кормлений</span>
        <span class="list-row__chevron">${ICONS.chevron}</span>
      </button>
      ${canEdit ? `
      <button class="list-row" id="edit">
        <span class="list-row__icon">${ICONS.edit}</span>
        <span class="list-row__label">Изменить данные питомца</span>
        <span class="list-row__chevron">${ICONS.chevron}</span>
      </button>
      <button class="list-row list-row--danger" id="archive">
        <span class="list-row__icon">${ICONS.trash}</span>
        <span class="list-row__label">Удалить питомца</span>
      </button>
      ` : ''}
    </div>
  `);
  actions.querySelector('#chat').onclick = () => go(() => screenChat(pet.id));

  // Статистика текущего питомца — корень вкладки «Статистика»: переходим
  // туда напрямую (см. goToOwnTab), а не толкаем тот же экран вторым слоем
  // в стек вкладки, на которой сейчас стоим.
  actions.querySelector('#stats').onclick = () => (
    pet.id === state.activePetId ? goToOwnTab('stats') : go(() => screenStats(pet.id))
  );
  if (canEdit) {
    actions.querySelector('#edit').onclick = () => go(() => screenPetForm(pet));
    actions.querySelector('#archive').onclick = () => archivePet(pet);
  }
  nodes.push(actions);

  if (!canEdit) {
    const guestNotice = el(`
      <div class="card" style="padding: 12px 14px; margin-top: 10px; font-size: 13.5px; color: var(--muted, #666); line-height: 1.45;">
        🐾 Вы помогаете ухаживать за любимцем в гостях${pet.family_name ? ` (<b>${escape(pet.family_name)}</b>)` : ''}.
        Вам доступны отметки кормлений, воды и статистика. Изменение рациона и настроек контролирует владелец.
      </div>
    `);
    nodes.push(guestNotice);
  }

  render(nodes);

  for (const node of document.querySelectorAll('[data-photo]')) {
    loadAvatar(node, pet.id, Number(node.dataset.photo));
  }
}

// onDone — куда вести после удаления; по умолчанию корень текущей вкладки.
export async function archivePet(pet, { onDone } = {}) {
  const confirmed = await confirmAction(
    `Удалить ${pet.name}? Напоминания прекратятся, история сохранится.`
  );
  if (!confirmed) return;

  await api(`/pets/${pet.id}`, { method: 'DELETE' });
  toast('Питомец удалён');

  // Если активным был именно этот питомец, корни «Сегодня» и «Статистики»
  // продолжали бы указывать на архивированного — сервер отдаёт на него 404
  // при первом же обращении. Переключаемся на следующего живого питомца,
  // если он есть, и пересобираем корни всех вкладок под новое значение.
  state.pets = state.pets.filter((p) => p.id !== pet.id);
  if (state.activePetId === pet.id) {
    setActivePet(state.pets[0]?.id ?? null);
  }
  installTabRoots();
  if (onDone) {
    await onDone();
  } else {
    await goTab(state.activeTab);
  }
}
