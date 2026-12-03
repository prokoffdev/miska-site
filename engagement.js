// Точка-уведомление на вкладке «Питомец»: лёгкий пинг «загляни и погладь»,
// если человек давно не нажимал «Играть/Погладить/Вычесать» на карточке
// питомца. Данные только клиентские (localStorage) — это приглашение
// вернуться в приложение, а не история ухода, которую нужно сверять между
// устройствами семьи.

import { state } from './state.js';
import { paintTabs } from './nav.js';

const INTERACTION_GAP_MS = 4 * 60 * 60 * 1000; // 4 часа без касания — пора напомнить
const CHECK_INTERVAL_MS = 5 * 60 * 1000;

function storageKey(petId) {
  return `miska:last-interaction:${petId}`;
}

/** Пересчитывает и перерисовывает точку для текущего активного питомца. */
export function refreshPetBadge() {
  const petId = state.activePetId;
  if (!petId) {
    state.petBadge = false;
    paintTabs();
    return;
  }

  const key = storageKey(petId);
  const stored = localStorage.getItem(key);

  if (stored === null) {
    // Первая проверка для этого питомца — отсчёт стартует с сейчас, а не
    // сразу считается просроченным: иначе точка загоралась бы для только
    // что заведённого питомца, с которым ещё не успели ничего сделать.
    localStorage.setItem(key, String(Date.now()));
    state.petBadge = false;
  } else {
    state.petBadge = Date.now() - Number(stored) >= INTERACTION_GAP_MS;
  }

  paintTabs();
}

/** Отметить заботу о питомце: сбрасывает таймер и сразу гасит точку. */
export function markInteraction(petId) {
  localStorage.setItem(storageKey(petId), String(Date.now()));
  refreshPetBadge();
}

/** Проверяет, скучает ли питомец (нужно ли внимание). */
export function isAttentionNeeded(petId) {
  if (!petId) return false;
  const key = storageKey(petId);
  const stored = localStorage.getItem(key);
  if (stored === null) return false;
  return Date.now() - Number(stored) >= INTERACTION_GAP_MS;
}

/** Запускается один раз при старте приложения. */
export function startEngagementLoop() {
  refreshPetBadge();
  setInterval(refreshPetBadge, CHECK_INTERVAL_MS);
}
