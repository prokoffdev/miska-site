import { api, authHeaders } from '../api.js';
import { el, escape, num, app, haptic, render, toast } from '../ui.js';
import { bridge } from '../bridge.js';
import { go, goToOwnTab } from '../nav.js';
import { state } from '../state.js';
import { ICONS } from '../icons.js';
import { screenPetForm } from './pet-form.js?v=20261014_02';
import { screenPet } from './pet.js?v=20261014_02';

/**
 * Строка питомца: аватар, имя, вес/норма — общая разметка для полного
 * списка питомцев и для компактного списка в профиле. Клик не навешивается
 * здесь: у экрана и у профиля разный смысл нажатия на активного/неактивного
 * питомца.
 */
export function petRow(pet, { active = false } = {}) {
  const isGuest = pet.is_own === false && pet.family_name;
  const guestBadge = isGuest
    ? `<span class="badge" style="font-size: 11px; padding: 2px 7px; background: rgba(59,130,246,0.12); color: var(--accent, #3b82f6); border-radius: 99px; margin-left: 6px; font-weight: 500;">🐾 ${escape(pet.family_name)}</span>`
    : '';
  const item = el(`
    <button class="pet-item${active ? ' pet-item--active' : ''}">
      <span class="pet-avatar">🐾</span>
      <span>
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
          <strong>${escape(pet.name)}</strong>
          ${guestBadge}
        </div>
        <span class="muted small">${num(pet.current_weight_kg)} кг ·
          ${pet.der_kcal_per_day ? num(pet.der_kcal_per_day) + ' ккал/сутки' : 'норма не рассчитана'}</span>
      </span>
      ${active ? `<span class="pet-item__check">${ICONS.check}</span>` : ''}
    </button>
  `);
  if (pet.photo_file_id) loadAvatar(item.querySelector('.pet-avatar'), pet.id, null, pet.photo_file_id);
  return item;
}

// ---------------------------------------------------------------------------
// Экран: список питомцев
// ---------------------------------------------------------------------------

export async function openLinkTelegramSheet(opts = {}) {
  const mod = await import('./more/settings.js?v=20261007_09');
  return mod.openLinkMessengerSheet({ channel: 'telegram', ...opts });
}

async function openJoinModal() {
  try {
    if (typeof window !== 'undefined' && typeof window.openJoinFamilyModal === 'function') {
      return window.openJoinFamilyModal();
    }
    const mod = await import('./family-accept.js?v=20261007_09');
    return mod.openJoinFamilyModal();
  } catch (err) {
    console.error('Failed to open join family modal:', err);
    toast('Не удалось открыть окно входа');
  }
}

export async function screenPets() {
  state.pets = await api('/pets');

  if (!state.pets.length) {
    const b = (typeof window !== 'undefined' && window.bridge) || (typeof bridge !== 'undefined' ? bridge : null);
    const isMessenger = Boolean(
      (b && (b.isMax || b.isTelegram || b.isMessenger))
      || state.initData || state.maxInitData
    );
    render(el(`
      <div class="empty">
        <img class="empty__mark" src="/logo.png" alt="" width="110" height="110">
        <h1>Миска</h1>
        <p class="muted">Добавьте питомца — посчитаю суточную норму корма
          и буду напоминать о кормлении.</p>
        <button class="btn-primary" id="add">Добавить питомца</button>
        <div style="margin-top: 10px; width: 100%;">
          <button class="btn-secondary" id="open-calc-btn" style="width: 100%; font-weight:600;">
            🧮 Экспресс-калькулятор нормы
          </button>
        </div>
        <div style="margin-top: 10px; width: 100%;">
          <button class="btn-secondary" id="join-family-btn" style="width: 100%;">
            🐾 Присоединиться к семье по коду
          </button>
        </div>
        ${!isMessenger ? `
        <div style="margin-top: 10px; width: 100%;">
          <button class="btn-secondary" id="link-tg" style="width: 100%;">
            🔗 Войти через Telegram (код)
          </button>
        </div>
        ` : ''}
      </div>
    `));
    app.querySelector('#add').onclick = () => go(() => screenPetForm(null));
    const calcBtn = app.querySelector('#open-calc-btn');
    if (calcBtn) calcBtn.onclick = () => go(() => screenPetForm(null, { isCalculatorMode: true }));
    app.querySelector('#join-family-btn').onclick = () => openJoinModal();
    const linkBtn = app.querySelector('#link-tg');
    if (linkBtn) linkBtn.onclick = () => openLinkTelegramSheet();
    return;
  }

  const ownPets = state.pets.filter((p) => p.is_own !== false);
  const guestPets = state.pets.filter((p) => p.is_own === false);

  const list = el('<div class="stack"></div>');

  const handlePetClick = async (pet) => {
    haptic();
    setActivePet(pet.id);
    installTabRoots();
    await goToOwnTab('pet');
  };

  if (guestPets.length === 0) {
    for (const pet of state.pets) {
      const item = petRow(pet, { active: pet.id === state.activePetId });
      item.onclick = () => handlePetClick(pet);
      list.append(item);
    }
  } else {
    if (ownPets.length > 0) {
      list.append(el('<div style="font-size: 13px; font-weight: 600; text-transform: uppercase; color: var(--muted, #888); margin: 6px 0 4px 4px; letter-spacing: 0.5px;">Мои любимцы</div>'));
      for (const pet of ownPets) {
        const item = petRow(pet, { active: pet.id === state.activePetId });
        item.onclick = () => handlePetClick(pet);
        list.append(item);
      }
    }
    list.append(el('<div style="font-size: 13px; font-weight: 600; text-transform: uppercase; color: var(--muted, #888); margin: 16px 0 4px 4px; letter-spacing: 0.5px;">🐾 Питомцы на попечении (в гостях)</div>'));
    for (const pet of guestPets) {
      const item = petRow(pet, { active: pet.id === state.activePetId });
      item.onclick = () => handlePetClick(pet);
      list.append(item);
    }
  }

  const addButton = el('<button class="btn-secondary">+ Ещё питомец</button>');
  addButton.onclick = () => go(() => screenPetForm(null));

  const joinButton = el('<button class="btn-inline" style="margin-top: 12px; width: 100%; text-align: center; font-size: 14px; color: var(--accent, #3b82f6); padding: 8px;">🐾 Ввести код приглашения в семью</button>');
  joinButton.onclick = () => openJoinModal();

  const head = el('<h1>Мои питомцы</h1>');

  render([head, list, addButton, joinButton]);
}

const photoBlobCache = new Map();

export async function fetchPhotoUrl(petId, index = null, v = null) {
  const cacheKey = `${petId}_${index ?? 'main'}_${v ?? ''}`;
  if (photoBlobCache.has(cacheKey)) {
    return photoBlobCache.get(cacheKey);
  }
  let path = index == null ? 'photo' : `photos/${index}`;
  if (v) path += `?v=${encodeURIComponent(v)}`;
  try {
    let response = await fetch(`/api/pets/${petId}/${path}`, {
      headers: { ...authHeaders() },
    });
    if (!response.ok && index === 0) {
      response = await fetch(`/api/pets/${petId}/photo${v ? `?v=${encodeURIComponent(v)}` : ''}`, {
        headers: { ...authHeaders() },
      });
    }
    if (!response.ok) return null;
    const url = URL.createObjectURL(await response.blob());
    photoBlobCache.set(cacheKey, url);
    return url;
  } catch (_) {
    return null;
  }
}

export async function loadAvatar(node, petId, index = null, v = null) {
  if (!node) return;
  const url = await fetchPhotoUrl(petId, index, v);
  if (!url) return;
  const img = el(`<img class="${node.className}" alt="">`);
  img.src = url;
  node.replaceWith(img);
}
