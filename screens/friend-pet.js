import { api, ApiError } from '../api.js';
import { el, render, toast, escape, haptic, bridge, formatDate, num } from '../ui.js';
import { screenFriends } from './friends.js?v=20261007_09';
import { loadAvatar } from './pets.js?v=20261007_09';
import { formatAge } from '../plural.js?v=20261007_09';

const DOG_PHRASES = [
  'Машу хвостиком и жду, когда мне передадут вкусняшку! 🐾',
  'Привет! Сегодня отличный день, чтобы побегать за мячиком! 🎾',
  'Просто лежу и излучаю харизму. 🐶',
  'Кто хороший мальчик? Я хороший мальчик!',
  'Наблюдаю за птицами за окном и мечтаю о сыре. 🧀',
  'Рад знакомству! С удовольствием подружусь с тобой. ✨',
];

const CAT_PHRASES = [
  'Просто лежу и излучаю харизму. Можно погладить, но только взглядом. 👑',
  'Мур-р-р... Кто это зашёл посмотреть на мою красоту? 🐾',
  'Контролирую порядок в доме с самой высокой полки. 😼',
  'Если у тебя есть вкусняшка — мы обязательно подружимся! 🐟',
  'Я не сплю, я медитирую над смыслом сухого корма. ✨',
  'Царственно приветствую тебя в моём фан-клубе. 🐾',
];

const DEFAULT_TREATS = {
  dog: [
    { name: 'Кусочек сыра', emoji: '🧀' },
    { name: 'Сушёное лёгкое', emoji: '🥩' },
    { name: 'Хрустящая косточка', emoji: '🦴' },
    { name: 'Мясное лакомство', emoji: '🍖' },
  ],
  cat: [
    { name: 'Нежный паштет', emoji: '🥫' },
    { name: 'Кусочек лосося', emoji: '🐟' },
    { name: 'Мясные подушечки', emoji: '🍗' },
    { name: 'Сливочный мусс', emoji: '🥛' },
  ],
};

export function friendPetHero(pet, photos, onBack) {
  const isDog = pet.species === 'dog';
  const speciesEmoji = isDog ? '🐶' : '🐱';
  const breedTitle = pet.breed ? escape(pet.breed) : (isDog ? 'Собака' : 'Кошка');

  const metaParts = [
    breedTitle,
    pet.birth_date ? formatAge(pet.birth_date) : '',
    pet.current_weight_kg ? `${num(pet.current_weight_kg)} кг` : '',
  ].filter(Boolean);
  const meta = metaParts.join(' · ');

  const count = photos?.count || (pet.photo_file_id ? 1 : 0);
  const slides = Array.from({ length: Math.max(count, 1) }, (_, i) => (
    `<div class="pet-hero__slide"><div class="pet-hero"${count ? ` data-photo="${i}"` : ''}>${speciesEmoji}</div></div>`
  )).join('');

  const wrap = el(`
    <div class="pet-hero-wrap">
      <div class="pet-hero__track">${slides}</div>
      <div class="pet-hero__scrim">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
          <h1>${escape(pet.name)}</h1>
          ${pet.sitting
            ? `<span class="badge" style="font-size:12px; padding:3px 8px; background:rgba(16,185,129,0.3); color:#fff; border-radius:99px; font-weight:500;">🤝 На присмотре</span>`
            : `<span class="badge" style="font-size:12px; padding:3px 8px; background:rgba(59,130,246,0.3); color:#fff; border-radius:99px; font-weight:500;">🐾 Питомец друга</span>`
          }
        </div>
        <p class="pet-hero__meta">${escape(meta)}</p>
        ${count > 1 ? `
          <div class="pet-hero__dots-row">
            <div class="pet-hero__dots">${'<i></i>'.repeat(count)}</div>
          </div>
        ` : ''}
      </div>
      <button type="button" class="pet-hero__switch" id="friend-hero-back" aria-label="Назад" title="Назад" style="cursor:pointer; display:flex; align-items:center; gap:6px; border:none;">
        <span style="font-size:16px; line-height:1;">←</span> <span>Назад</span>
      </button>
    </div>
  `);

  const backBtn = wrap.querySelector('#friend-hero-back');
  if (backBtn && onBack) {
    backBtn.onclick = () => {
      haptic('light');
      onBack();
    };
  }

  const track = wrap.querySelector('.pet-hero__track');
  const dots = [...wrap.querySelectorAll('.pet-hero__dots i')];
  if (dots.length > 0) {
    let current = 0;
    dots[0]?.classList.add('is-on');
    track.onscroll = () => {
      const index = Math.round(track.scrollLeft / (track.clientWidth || 1));
      if (index === current) return;
      dots[current]?.classList.remove('is-on');
      current = index;
      dots[current]?.classList.add('is-on');
    };
  }

  return wrap;
}

export async function screenFriendPet(petId) {
  let pet;
  let photos;
  let me;
  try {
    [pet, photos, me] = await Promise.all([
      api(`/friends/pets/${petId}`),
      api(`/pets/${petId}/photos`).catch(() => ({ count: 0 })),
      api('/me'),
    ]);
  } catch (err) {
    const errorCard = el(`
      <div class="empty" style="padding-top: 40px;">
        <p class="error">${err instanceof ApiError ? escape(err.message) : 'Не удалось загрузить карточку питомца'}</p>
        <button type="button" class="btn-secondary" id="back-btn">Вернуться в клуб</button>
      </div>
    `);
    errorCard.querySelector('#back-btn').onclick = () => screenFriends();
    render([errorCard]);
    return;
  }

  if ((!photos || !photos.count) && pet.photo_file_id) {
    photos = { count: 1 };
  }

  const isDog = pet.species === 'dog';
  const ageStr = formatAge(pet.birth_date);
  const isOwner = pet.owner.id === me.id;

  const phrasePool = isDog ? DOG_PHRASES : CAT_PHRASES;
  const moodPhrase = phrasePool[(pet.id + new Date().getDate()) % phrasePool.length];

  const nodes = [];

  // 1. Полноэкранное квадратное фото-герой со слайдером (в точности как в профиле питомца)
  const hero = friendPetHero(pet, photos, () => screenFriends());
  nodes.push(hero);

  // 2. Строка быстрых характеристик (Вес, Возраст, Норма ккал)
  const statsCard = el(`
    <div class="card" style="padding: 12px 14px; margin-bottom: 12px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; text-align: center;">
      <div style="padding: 4px 0;">
        <div class="muted small" style="font-size: 11px; margin-bottom: 2px;">Вес</div>
        <strong style="font-size: 14px;">⚖️ ${escape(pet.current_weight_kg)} кг</strong>
      </div>
      <div style="padding: 4px 0; border-left: 1px solid var(--border, rgba(255,255,255,0.08)); border-right: 1px solid var(--border, rgba(255,255,255,0.08));">
        <div class="muted small" style="font-size: 11px; margin-bottom: 2px;">Возраст</div>
        <strong style="font-size: 14px;">🎂 ${escape(ageStr || '—')}</strong>
      </div>
      <div style="padding: 4px 0;">
        <div class="muted small" style="font-size: 11px; margin-bottom: 2px;">Норма</div>
        <strong style="font-size: 14px;">🔥 ${pet.der_kcal_per_day ? pet.der_kcal_per_day + ' ккал' : '—'}</strong>
      </div>
    </div>
  `);
  nodes.push(statsCard);

  // 3. Карточка владельца
  const ownerName = pet.owner.first_name || pet.owner.username || 'Друг';
  const ownerCard = el(`
    <div class="card" style="padding: 12px 16px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
      <div style="display: flex; align-items: center; gap: 10px;">
        <span style="font-size: 24px;">👤</span>
        <div>
          <div class="muted small" style="font-size: 12px;">Владелец</div>
          <strong style="font-size: 14px;">${escape(ownerName)}</strong>
        </div>
      </div>
      ${pet.owner.username && !isOwner ? `
        <button type="button" class="btn-inline" id="owner-tg-link" style="padding: 6px 12px; font-size: 13px; border-radius: 8px; background: rgba(59,130,246,0.15); color: #3b82f6; font-weight: 500;">
          ✈️ Написать
        </button>
      ` : ''}
    </div>
  `);
  if (pet.owner.username && !isOwner) {
    ownerCard.querySelector('#owner-tg-link').onclick = () => {
      bridge.openLink(`https://t.me/${pet.owner.username}`);
    };
  }
  nodes.push(ownerCard);

  // 4. Мысли питомца (облачко)
  const speechBubble = el(`
    <div class="card" style="background: color-mix(in srgb, var(--brand, #4f46e5) 10%, var(--surface, #1e2024)); border: 1px solid color-mix(in srgb, var(--brand, #4f46e5) 25%, transparent); padding: 14px 16px; margin-bottom: 12px; border-radius: 16px; position: relative;">
      <div style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; color: var(--accent, #6366f1); margin-bottom: 6px;">
        💭 Мысли питомца
      </div>
      <div style="font-size: 15px; font-style: italic; line-height: 1.4;">
        «${escape(moodPhrase)}»
      </div>
    </div>
  `);
  nodes.push(speechBubble);

  // 5. Особенности здоровья / Аллергии (если указаны)
  if (pet.health_notes) {
    const healthCard = el(`
      <div class="card" style="border-left: 4px solid #f59e0b; padding: 12px 16px; margin-bottom: 12px;">
        <div style="font-weight: 600; font-size: 13px; color: #f59e0b; margin-bottom: 4px;">
          ⚠️ Здоровье и аллергии
        </div>
        <div style="font-size: 14px; line-height: 1.4;">
          ${escape(pet.health_notes)}
        </div>
      </div>
    `);
    nodes.push(healthCard);
  }

  // 6. Любимые вкусняшки
  const treatsList = (pet.favorite_treats && pet.favorite_treats.length)
    ? pet.favorite_treats
    : (isDog ? DEFAULT_TREATS.dog : DEFAULT_TREATS.cat);

  let treatsGiven = Number(pet.treats_given_today || 0);
  const maxTreats = Number(pet.max_daily_treats || 5);
  let isSendingTreat = false;

  function spawnFloatingTreatEffect(anchorEl, emoji) {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const startX = rect.left + rect.width / 2;
    const startY = rect.top + rect.height / 2;

    const particle = document.createElement('div');
    particle.className = 'floating-treat-particle';
    particle.textContent = emoji || '🍖';
    particle.style.left = `${startX}px`;
    particle.style.top = `${startY}px`;
    document.body.appendChild(particle);

    const sparkles = ['✨', '💖'];
    sparkles.forEach((char, idx) => {
      const sp = document.createElement('div');
      sp.className = 'floating-treat-sparkle';
      sp.textContent = char;
      sp.style.left = `${startX + (idx === 0 ? -16 : 16)}px`;
      sp.style.top = `${startY}px`;
      sp.style.setProperty('--dx', idx === 0 ? '-24px' : '24px');
      document.body.appendChild(sp);
      setTimeout(() => sp.remove(), 900);
    });

    setTimeout(() => particle.remove(), 1000);
  }

  const treatsCard = el(`
    <div class="card" style="padding: 14px 16px; margin-bottom: 12px; overflow: hidden; box-sizing: border-box;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
        <div style="font-weight: 600; font-size: 15px;">🍖 Любимые вкусняшки</div>
        <span class="muted small" id="friend-treat-counter" style="font-weight: 600; color: var(--brand);"></span>
      </div>
      <p class="muted small" id="friend-treat-desc" style="margin: 0 0 12px; line-height: 1.4;"></p>
      <div class="treats-grid" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; box-sizing: border-box;"></div>
    </div>
  `);

  const counterEl = treatsCard.querySelector('#friend-treat-counter');
  const descEl = treatsCard.querySelector('#friend-treat-desc');
  const grid = treatsCard.querySelector('.treats-grid');
  const treatButtons = [];

  function updateTreatsUI() {
    const isFull = treatsGiven >= maxTreats;
    if (isFull) {
      counterEl.textContent = `${treatsGiven}/${maxTreats} 🐾`;
      counterEl.style.color = '#10b981';
      descEl.innerHTML = `<span style="color: #10b981; font-weight: 500;">🐾 На сегодня питомец уже сыт и доволен (${treatsGiven} из ${maxTreats})! Спасибо за заботу.</span>`;
    } else {
      counterEl.textContent = `${treatsGiven}/${maxTreats}`;
      counterEl.style.color = 'var(--brand)';
      descEl.textContent = `Нажмите на вкусняшку, чтобы угостить ${escape(pet.name)} (осталось ${maxTreats - treatsGiven}):`;
    }

    for (const btn of treatButtons) {
      btn.disabled = isFull;
      btn.style.opacity = isFull ? '0.5' : '1';
      btn.style.cursor = isFull ? 'default' : 'pointer';
    }
  }

  for (const treat of treatsList) {
    const tName = treat.name || treat.title || 'Вкусняшка';
    const tEmoji = treat.emoji || '🍖';
    const btn = el(`
      <button type="button" class="btn-inline" style="display: flex; align-items: center; gap: 8px; padding: 10px 10px; background: var(--bg, #121417); border: 1px solid var(--border, rgba(255,255,255,0.1)); border-radius: 12px; text-align: left; cursor: pointer; min-width: 0; width: 100%; box-sizing: border-box; transition: transform 0.15s ease, opacity 0.2s ease;">
        <span style="font-size: 20px; flex-shrink: 0; line-height: 1;">${tEmoji}</span>
        <div style="min-width: 0; flex: 1; font-size: 13px; font-weight: 500; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word;">
          ${escape(tName)}
        </div>
      </button>
    `);

    btn.onclick = async () => {
      if (isSendingTreat) return;
      if (treatsGiven >= maxTreats) {
        haptic('warning');
        toast(`На сегодня питомец уже получил максимум угощений (${maxTreats} из ${maxTreats}) 🐾`);
        return;
      }
      isSendingTreat = true;
      haptic('light');

      // Анимация кнопки и вылетающего лакомства
      btn.classList.add('btn-treat-pop');
      setTimeout(() => btn.classList.remove('btn-treat-pop'), 400);
      spawnFloatingTreatEffect(btn, tEmoji);

      // Защита от спам-кликов на время отправки
      for (const b of treatButtons) b.disabled = true;

      try {
        const res = await api(`/friends/pets/${pet.id}/treat`, {
          method: 'POST',
          body: JSON.stringify({ treat_name: tName, emoji: tEmoji }),
        });
        haptic('success');
        treatsGiven = res?.treats_given_today ?? (treatsGiven + 1);
        updateTreatsUI();
        toast(`🎉 Вы угостили ${pet.name}! Владелец увидит в вечерней сводке.`);
      } catch (e) {
        haptic('error');
        toast(e.message || 'Не удалось отправить лакомство');
        updateTreatsUI();
      } finally {
        setTimeout(() => {
          isSendingTreat = false;
          updateTreatsUI();
        }, 1200);
      }
    };

    treatButtons.push(btn);
    grid.append(btn);
  }

  updateTreatsUI();
  nodes.push(treatsCard);

  // 7. Блок «Присмотр и кормление»
  const sitting = pet.sitting;
  const sittingBox = el('<div style="margin-bottom: 24px;"></div>');

  if (sitting) {
    const isSitter = sitting.is_sitter;
    const activeSittingCard = el(`
      <div class="card" style="border: 1px solid #10b981; padding: 16px;">
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <span style="font-size: 20px;">🤝</span>
          <strong style="color: #10b981; font-size: 15px;">Режим присмотра активен</strong>
        </div>
        <p class="muted small" style="margin: 0 0 10px; line-height: 1.4;">
          ${isSitter
            ? `Вы присматриваете за ${escape(pet.name)}. Питомец доступен у вас на экране «Сегодня» для отметок кормления.`
            : `Друг присматривает за вашим питомцем. Все кормления будут поступать вам на подтверждение.`}
        </p>
        <div class="muted small" style="margin-bottom: 12px; font-size: 12px;">
          Период: <b>${sitting.start_date || 'Сегодня'}</b> ${sitting.end_date ? '— <b>' + sitting.end_date + '</b>' : '(бессрочно)'}<br>
          Подтверждение кормлений: <b>${sitting.require_confirmation ? 'Обязательно' : 'Отключено'}</b>
          ${sitting.notes ? `<br>Заметки: <i>${escape(sitting.notes)}</i>` : ''}
        </div>
        <button type="button" class="btn-secondary" id="end-sitting-btn" style="width: 100%; border-color: rgba(239,68,68,0.4); color: #ef4444;">
          Завершить присмотр
        </button>
      </div>
    `);

    activeSittingCard.querySelector('#end-sitting-btn').onclick = async () => {
      if (!confirm('Завершить режим присмотра? Питомец перестанет отображаться на экране Сегодня ситтера.')) return;
      try {
        await api(`/friends/sitting/${sitting.id}/end`, { method: 'POST' });
        haptic('soft');
        toast('Режим присмотра завершён');
        screenFriendPet(petId);
      } catch (e) {
        toast(e.message || 'Не удалось завершить присмотр');
      }
    };

    sittingBox.append(activeSittingCard);
  } else {
    const sittingCard = el(`
      <div class="card" style="padding: 16px;">
        <div style="font-weight: 600; font-size: 15px; margin-bottom: 6px;">
          🤝 Помощь с кормлением и присмотр
        </div>
        <p class="muted small" style="margin: 0 0 14px; line-height: 1.4;">
          Нужно присмотреть за ${escape(pet.name)} на время поездки или покормить по просьбе друга?
          Активируйте присмотр — питомец появится на вашем экране «Сегодня», а отметки кормлений можно отправлять на подтверждение владельцу.
        </p>
        <button type="button" class="btn-primary" id="open-sitting-form-btn" style="width: 100%;">
          🤝 Взять под присмотр
        </button>
        <div id="sitting-form-container" hidden style="margin-top: 14px; border-top: 1px solid var(--border, rgba(255,255,255,0.1)); padding-top: 14px;">
          <div style="margin-bottom: 12px;">
            <label class="small muted" style="display:block; margin-bottom:4px;">Срок присмотра:</label>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn-inline active-pill" id="dur-indefinite" style="flex:1; padding:8px; border-radius:8px; background:var(--surface); border:1px solid var(--accent, #6366f1); font-size:13px; text-align:center;">Пока нужно</button>
              <button type="button" class="btn-inline" id="dur-dates" style="flex:1; padding:8px; border-radius:8px; background:var(--surface); border:1px solid var(--border, rgba(255,255,255,0.15)); font-size:13px; text-align:center;">Указать дату</button>
            </div>
            <div id="date-picker-row" hidden style="margin-top: 8px;">
              <label class="small muted" style="display:block; margin-bottom:4px;">До какого числа:</label>
              <input type="date" id="end-date-input" style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg); color:inherit; box-sizing:border-box;">
            </div>
          </div>
          <div style="margin-bottom: 12px;">
            <label class="small muted" style="display:block; margin-bottom:4px;">Заметка (необязательно):</label>
            <input type="text" id="sitting-notes" placeholder="Например: кормлю утром и вечером" maxlength="150"
              style="width:100%; padding:10px 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg); color:inherit; box-sizing:border-box; font-size:14px;">
          </div>
          <div style="margin-bottom: 14px; display:flex; align-items:center; gap:8px;">
            <input type="checkbox" id="require-conf-cb" checked style="width:18px; height:18px; accent-color:var(--accent, #6366f1); cursor:pointer;">
            <label for="require-conf-cb" class="small" style="cursor:pointer; user-select:none;">
              Подтверждение кормлений владельцем
            </label>
          </div>
          <button type="button" class="btn-primary" id="confirm-start-sitting-btn" style="width:100%;">
            Подтвердить и включить присмотр
          </button>
        </div>
      </div>
    `);

    const openBtn = sittingCard.querySelector('#open-sitting-form-btn');
    const formBox = sittingCard.querySelector('#sitting-form-container');
    const durIndefinite = sittingCard.querySelector('#dur-indefinite');
    const durDates = sittingCard.querySelector('#dur-dates');
    const datePickerRow = sittingCard.querySelector('#date-picker-row');
    const endDateInput = sittingCard.querySelector('#end-date-input');
    const notesInput = sittingCard.querySelector('#sitting-notes');
    const requireConfCb = sittingCard.querySelector('#require-conf-cb');
    const submitSittingBtn = sittingCard.querySelector('#confirm-start-sitting-btn');

    openBtn.onclick = () => {
      openBtn.hidden = true;
      formBox.hidden = false;
    };

    durIndefinite.onclick = () => {
      durIndefinite.style.borderColor = 'var(--accent, #6366f1)';
      durDates.style.borderColor = 'var(--border, rgba(255,255,255,0.15))';
      datePickerRow.hidden = true;
      endDateInput.value = '';
    };

    durDates.onclick = () => {
      durDates.style.borderColor = 'var(--accent, #6366f1)';
      durIndefinite.style.borderColor = 'var(--border, rgba(255,255,255,0.15))';
      datePickerRow.hidden = false;
      const d = new Date();
      d.setDate(d.getDate() + 3);
      endDateInput.value = d.toISOString().split('T')[0];
    };

    submitSittingBtn.onclick = async () => {
      submitSittingBtn.disabled = true;
      submitSittingBtn.textContent = 'Активируем…';
      try {
        await api(`/friends/pets/${pet.id}/sitting`, {
          method: 'POST',
          body: JSON.stringify({
            end_date: endDateInput.value || null,
            notes: (notesInput.value || '').trim() || null,
            require_confirmation: requireConfCb.checked,
          }),
        });
        haptic('success');
        toast(`🤝 Присмотр за ${pet.name} активирован!`);
        screenFriendPet(petId);
      } catch (err) {
        submitSittingBtn.disabled = false;
        submitSittingBtn.textContent = 'Подтвердить и включить присмотр';
        toast(err.message || 'Ошибка активации присмотра');
      }
    };

    sittingBox.append(sittingCard);
  }
  nodes.push(sittingBox);

  render(nodes);

  for (const node of hero.querySelectorAll('[data-photo]')) {
    loadAvatar(node, pet.id, Number(node.dataset.photo));
  }
}
