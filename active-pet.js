import { state } from './state.js';

const KEY = 'miska.activePetId';

/*
  Основной питомец помнится на устройстве: это личное удобство, серверу оно
  не нужно. Хранилище может быть недоступно (приватный режим, запрет
  сохранения данных) — тогда просто первый питомец, как раньше.
*/
export function restoreActivePet() {
  let saved = null;
  try {
    saved = Number(localStorage.getItem(KEY)) || null;
  } catch (_) {
    saved = null;
  }
  const exists = state.pets.some((pet) => pet.id === saved);
  state.activePetId = exists ? saved : (state.pets[0]?.id ?? null);
}

export function setActivePet(id) {
  state.activePetId = id;
  try {
    if (id == null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(id));
  } catch (_) {
    // без хранилища выбор живёт до перезапуска — этого достаточно
  }
}
