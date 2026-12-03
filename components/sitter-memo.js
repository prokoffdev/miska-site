import { api } from '../api.js';
import { el, toast, haptic, escape, num, backLink, render } from '../ui.js';
import { bridge } from '../bridge.js';
import { formatAge } from '../plural.js?v=20261014_01';

/**
 * Генерирует форматированный текст памятки для отправки в Telegram / WhatsApp.
 */
export function formatMemoText(pet, { schedule = [], ration = [], norm = null, notes = '' }) {
  const speciesText = pet.species === 'dog' ? 'Собака' : 'Кот/кошка';
  const breedText = pet.breed ? ` · ${pet.breed}` : '';
  const ageText = pet.birth_date ? ` · ${formatAge(pet.birth_date)}` : '';
  const weightText = pet.current_weight_kg ? ` · ${num(pet.current_weight_kg)} кг` : '';

  let mealsText = '';
  if (schedule && schedule.length) {
    mealsText = schedule.map((meal) => {
      const time = (meal.feeding_time || '').slice(0, 5);
      const portionsDesc = (meal.portions && meal.portions.length)
        ? meal.portions.map((p) => `${num(p.grams)} г (${p.food_title || 'корм'})`).join(', ')
        : (norm?.der_kcal ? `порция по норме` : 'порция');
      return `  ⏰ ${time} — ${portionsDesc}`;
    }).join('\n');
  } else {
    mealsText = '  ⏰ По привычному графику владельца';
  }

  let waterText = 'чистая свежая вода в свободном доступе (менять ежедневно)';
  if (pet.current_weight_kg) {
    const wLow = Math.round(pet.species === 'dog' ? pet.current_weight_kg * 50 : pet.current_weight_kg * 40);
    const wHigh = Math.round(pet.species === 'dog' ? pet.current_weight_kg * 70 : pet.current_weight_kg * 50);
    waterText = `~${wLow}–${wHigh} мл в день (миска всегда должна быть чистой и полной)`;
  }

  const notesBlock = notes && notes.trim()
    ? `\n📝 Особые указания владельца:\n${notes.trim()}\n`
    : '';

  const botLink = (typeof window !== 'undefined' && window.bridge?.isMax)
    ? 'https://st.max.ru'
    : `https://t.me/miska_polna_bot?startapp=memo_${pet.id}`;

  return `🐾 Памятка по уходу: ${pet.name} (${speciesText}${breedText}${ageText}${weightText})\n\n`
    + `🍽 Расписание и порции кормлений:\n${mealsText}\n\n`
    + `💧 Вода:\n  • ${waterText}\n`
    + notesBlock
    + `\n📲 Интерактивная памятка и отметка кормлений в Миске:\n${botLink}`;
}

/**
 * Открывает модальное окно создания и отправки памятки для догситтера/передержки.
 */
export async function openSitterMemoModal(pet, { schedule = [], ration = [], norm = null } = {}) {
  if (!pet || !pet.id) return;
  haptic('light');

  const storageKey = `miska_sitter_note_${pet.id}`;
  let savedNote = '';
  try {
    savedNote = localStorage.getItem(storageKey) || '';
  } catch (_) {}

  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card sheet__card--scroll" style="max-height: 90vh; padding-bottom: 24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
          <h3 style="margin:0; font-size:17px; font-weight:700;">📋 Памятка ситтеру: ${escape(pet.name)}</h3>
          <button type="button" class="btn-inline" data-act="close" style="font-size:20px; line-height:1; padding:4px 8px; color:var(--muted); cursor:pointer;">✕</button>
        </div>

        <p class="muted small" style="margin:0 0 12px; font-size:12px; line-height:1.45;">
          Отправляете питомца на передержку или оставляете с догситтером/родными? Передайте им готовую инструкцию по рациону и расписанию в 1 клик.
        </p>

        <!-- Поле для свободной заметки владельца -->
        <label style="display:block; margin-bottom:12px;">
          <span class="label-text" style="font-weight:600; font-size:13px; display:block; margin-bottom:4px;">
            📝 Ваши заметки и указания:
          </span>
          <textarea id="memo-note-input" rows="3" style="width:100%; border-radius:10px; border:1px solid var(--border); padding:10px 12px; font-size:13px; background:var(--bg); color:var(--text); resize:vertical;" placeholder="Например: Таблетка в 10:00 с паштетом, ключи у консьержа, любимая игрушка в коридоре, при ЧП звонить: +7...">${escape(savedNote)}</textarea>
        </label>

        <!-- Превью расписания -->
        <div class="card" style="padding:12px 14px; background:rgba(255,255,255,0.03); border:1px solid var(--border); border-radius:12px; margin-bottom:14px;">
          <div style="font-weight:600; font-size:13px; margin-bottom:6px; color:var(--text);">
            🍽 Приёмы пищи (${schedule.length}):
          </div>
          <div style="font-size:12px; line-height:1.4; color:var(--muted);">
            ${schedule.length ? schedule.map((meal) => {
              const time = (meal.feeding_time || '').slice(0, 5);
              const pDesc = (meal.portions && meal.portions.length)
                ? meal.portions.map((p) => `${num(p.grams)} г ${p.food_title ? '· ' + escape(p.food_title) : ''}`).join(', ')
                : 'порция';
              return `<div style="margin-bottom:3px;">⏰ <strong>${time}</strong> — ${pDesc}</div>`;
            }).join('') : '<div>График не настроен</div>'}
          </div>
        </div>

        <!-- Кнопки действий -->
        <div style="display:flex; flex-direction:column; gap:8px;">
          <button type="button" class="btn-primary" id="btn-send-tg" style="width:100%; padding:12px; font-size:14px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:8px;">
            <span>📲</span> <span>Отправить ситтеру в Telegram</span>
          </button>

          <div class="btn-grid" style="grid-template-columns: 1fr 1fr; gap:8px;">
            <button type="button" class="btn-secondary" id="btn-copy-text" style="padding:10px; font-size:12px; font-weight:600;">
              📋 Скопировать текст
            </button>
            <button type="button" class="btn-secondary" id="btn-copy-link" style="padding:10px; font-size:12px; font-weight:600;">
              🔗 Ссылка на памятку
            </button>
          </div>
        </div>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelector('[data-act="close"]').onclick = close;
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const noteInput = sheet.querySelector('#memo-note-input');
  noteInput.oninput = () => {
    try {
      localStorage.setItem(storageKey, noteInput.value);
    } catch (_) {}
  };

  const getFullText = () => formatMemoText(pet, {
    schedule,
    ration,
    norm,
    notes: noteInput.value,
  });

  const getMemoUrl = () => `https://t.me/miska_polna_bot?startapp=memo_${pet.id}`;

  const btnSendTg = sheet.querySelector('#btn-send-tg');
  if (btnSendTg) {
    btnSendTg.onclick = () => {
      haptic('medium');
      const text = getFullText();
      const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(getMemoUrl())}&text=${encodeURIComponent(text)}`;
      bridge.openLink(tgUrl);
    };
  }

  const btnCopyText = sheet.querySelector('#btn-copy-text');
  if (btnCopyText) {
    btnCopyText.onclick = async () => {
      haptic('success');
      try {
        await navigator.clipboard.writeText(getFullText());
        toast('📋 Памятка скопирована! Отправьте её ситтеру в любой мессенджер.');
      } catch (_) {
        toast('Не удалось скопировать текст');
      }
    };
  }

  const btnCopyLink = sheet.querySelector('#btn-copy-link');
  if (btnCopyLink) {
    btnCopyLink.onclick = async () => {
      haptic('success');
      try {
        await navigator.clipboard.writeText(getMemoUrl());
        toast('🔗 Ссылка на интерактивную памятку скопирована!');
      } catch (_) {
        toast('Не удалось скопировать ссылку');
      }
    };
  }

  document.body.classList.add('sheet-open');
  const appContainer = document.getElementById('app') || document.body;
  appContainer.append(sheet);
}

/**
 * Интерактивный экран памятки для ситтера (при переходе по ссылке startapp=memo_{id}).
 */
export async function screenSitterMemoView(petId) {
  let petData = null;
  try {
    petData = await api(`/pets/${petId}`);
  } catch (err) {
    toast('Не удалось загрузить памятку питомца');
    return;
  }

  const { pet, schedule, ration, norm } = petData;
  const storageKey = `miska_sitter_note_${pet.id}`;
  let ownerNotes = '';
  try {
    ownerNotes = localStorage.getItem(storageKey) || '';
  } catch (_) {}

  const speciesText = pet.species === 'dog' ? '🐶 Собака' : '🐱 Кот/кошка';
  const ageStr = pet.birth_date ? formatAge(pet.birth_date) : '';
  const weightStr = pet.current_weight_kg ? `${num(pet.current_weight_kg)} кг` : '';

  const root = el(`
    <section class="sitter-memo-screen" style="padding-bottom:30px;">
      <div style="margin-bottom:14px;">
        <span class="badge" style="background:rgba(16,185,129,0.15); color:#10b981; font-size:12px; font-weight:600; padding:4px 10px; border-radius:99px;">
          📋 Памятка по уходу за питомцем
        </span>
        <h1 style="margin:8px 0 2px; font-size:24px;">${escape(pet.name)}</h1>
        <p class="muted" style="margin:0; font-size:13px;">${escape([speciesText, pet.breed, ageStr, weightStr].filter(Boolean).join(' · '))}</p>
      </div>

      <!-- Расписание кормлений -->
      <div class="card" style="margin-bottom:14px; border:1px solid var(--border);">
        <div style="font-weight:700; font-size:15px; margin-bottom:10px; display:flex; align-items:center; gap:8px;">
          <span>🍽</span> <span>Расписание кормлений</span>
        </div>
        ${schedule && schedule.length ? schedule.map((meal) => {
          const time = (meal.feeding_time || '').slice(0, 5);
          const pDesc = (meal.portions && meal.portions.length)
            ? meal.portions.map((p) => `${num(p.grams)} г ${p.food_title ? '· ' + escape(p.food_title) : ''}`).join(', ')
            : 'порция по норме';
          return `
            <div style="padding:10px 12px; margin-bottom:8px; border-radius:10px; background:var(--bg); border:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong style="font-size:15px; color:var(--text);">${time}</strong>
                <div class="muted small" style="font-size:12px;">${pDesc}</div>
              </div>
              <span class="badge" style="font-size:11px; padding:3px 8px; background:rgba(255,255,255,0.06);">Кормление</span>
            </div>
          `;
        }).join('') : '<p class="muted small">Расписание кормлений не задано</p>'}
      </div>

      <!-- Вода -->
      <div class="card" style="margin-bottom:14px; border:1px solid var(--border);">
        <div style="font-weight:700; font-size:15px; margin-bottom:6px; display:flex; align-items:center; gap:8px;">
          <span>💧</span> <span>Питьевой режим</span>
        </div>
        <p class="muted small" style="margin:0; font-size:13px; line-height:1.45;">
          Свежая вода должна быть в постоянном свободном доступе. Пожалуйста, меняйте воду каждое утро и промывайте миску.
        </p>
      </div>

      <!-- Особые указания -->
      ${ownerNotes ? `
      <div class="card" style="margin-bottom:14px; border:1px solid var(--border); background:linear-gradient(135deg, color-mix(in srgb, #f59e0b 10%, var(--surface)), var(--surface));">
        <div style="font-weight:700; font-size:15px; margin-bottom:6px; display:flex; align-items:center; gap:8px; color:#f59e0b;">
          <span>📝</span> <span>Указания владельца</span>
        </div>
        <p style="margin:0; font-size:13px; line-height:1.45; white-space:pre-wrap; color:var(--text);">${escape(ownerNotes)}</p>
      </div>
      ` : ''}

      <div style="margin-top:20px;">
        <button type="button" class="btn-primary" id="btn-open-app" style="width:100%; padding:14px; font-size:14px; font-weight:600;">
          🐾 Открыть в приложении «Миска»
        </button>
      </div>
    </section>
  `);

  root.querySelector('#btn-open-app').onclick = () => {
    window.location.href = '/';
  };

  render([backLink(), root]);
}
