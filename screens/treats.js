import { api } from '../api.js';
import { el, render, backLink, escape, toast, haptic, num } from '../ui.js';
import { depth, go } from '../nav.js';
import { screenRation } from './ration.js';

export async function screenTreats(petId) {
  const [data, petData] = await Promise.all([
    api(`/pets/${petId}/treats?days=14`),
    api(`/pets/${petId}`),
  ]);
  const pet = petData.pet;
  const { summary, presets, items } = data;
  let customTreats = data.custom_treats || [];
  let favoriteTreats = data.favorite_treats || pet.favorite_treats || [];

  let catalogTreats = [];
  try {
    catalogTreats = await api(`/food-knowledge/treats?species=${encodeURIComponent(pet.species || '')}`);
  } catch (e) {
    catalogTreats = [];
  }

  const root = el(`
    <section class="treats-screen">
      <div class="pill-tabs">
        <button type="button" class="pill-tab" id="tab-ration">🥣 Рацион кормов</button>
        <button type="button" class="pill-tab pill-tab--active" id="tab-treats">🍖 Лакомства</button>
      </div>

      <div class="row treats__head">
        <div>
          <h1>Лакомства</h1>
          <p class="muted small">${escape(pet.name)} · последние 14 дней</p>
        </div>
      </div>

      <div class="card treats__summary">
        <div class="stat-grid">
          <div><div class="stat__value">${num(summary.today_kcal)}</div><div class="stat__label">ккал сегодня</div></div>
          <div><div class="stat__value">${num(summary.avg_kcal_per_day)}</div><div class="stat__label">ккал/день в среднем</div></div>
          <div><div class="stat__value">${summary.share_percent !== null ? num(summary.share_percent) + '%' : '—'}</div><div class="stat__label">от нормы сегодня</div></div>
        </div>
        ${summary.share_percent !== null && Number(summary.share_percent) > 10
          ? '<p class="field-hint warning">Выше 10\u00a0% лакомства начинают вытеснять из рациона белок и витамины.</p>'
          : ''}
      </div>

      <div class="card treats__catalog">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:8px;">
          <h2 style="margin-bottom:0;">Каталог лакомств</h2>
          <span class="muted small" id="treat-catalog-count">${catalogTreats.length + customTreats.length} позиций${customTreats.length ? ` (${customTreats.length} своих)` : ''}</span>
        </div>
        <label>
          <span class="label-text">Название или марка</span>
          <input type="text" id="treat-search" placeholder="Поиск: Dreamies, сыр, Мнямс..." autocomplete="off">
        </label>
        <div id="treat-catalog-list" class="treats__catalog-list"></div>
      </div>

      <div class="card treats__presets">
        <h2>Быстрая запись</h2>
        <div class="treats__preset-buttons"></div>
      </div>

      <div class="card treats__custom">
        <h2>Добавить своё лакомство</h2>
        <form class="treats__form" novalidate>
          <label>
            <span class="label-text">Название</span>
            <input name="name" type="text" maxlength="128" placeholder="Что это было (сыр, сушёное лёгкое...)" required>
          </label>
          <div class="treats__form-row">
            <label>
              <span class="label-text">Калорийность (ккал)</span>
              <input name="kcal" type="number" min="1" max="500" step="1" inputmode="numeric" placeholder="ккал" required>
            </label>
            <label>
              <span class="label-text">Порция / единица</span>
              <select name="unit" class="select-input" style="padding:10px; border-radius:8px; border:1px solid var(--border); background:var(--input-bg); color:var(--text); width:100%;">
                <option value="шт" selected>шт</option>
                <option value="г">г</option>
                <option value="кусочек">кусочек</option>
                <option value="палочка">палочка</option>
                <option value="подушечка">подушечка</option>
                <option value="саше">саше</option>
                <option value="пауч">пауч</option>
              </select>
            </label>
          </div>
          <div style="display:flex; flex-direction:column; gap:4px;">
            <label class="treats__checkbox-label">
              <input type="checkbox" name="save_to_catalog" checked>
              <span>Сохранить в мою базу лакомств</span>
            </label>
            <label class="treats__checkbox-label">
              <input type="checkbox" name="add_to_favorites" checked>
              <span>⭐ Добавить в быстрые кнопки на «Сегодня»</span>
            </label>
          </div>
          <button class="btn-primary" type="submit" style="width:100%; margin-top:4px;">Записать лакомство</button>
        </form>
      </div>

      <div class="card">
        <h2>Последние записи</h2>
        <div class="treats__history"></div>
      </div>
    </section>
  `);

  if (depth() > 1) root.prepend(backLink());

  // Переключение вкладок «Рацион» / «Лакомства»
  root.querySelector('#tab-ration').onclick = () => go(() => screenRation(petId));

  // Интерактивный каталог лакомств
  const catalogContainer = root.querySelector('#treat-catalog-list');
  const searchInput = root.querySelector('#treat-search');

  function updateCatalogCount() {
    const elCount = root.querySelector('#treat-catalog-count');
    if (elCount) {
      elCount.textContent = `${catalogTreats.length + customTreats.length} позиций${customTreats.length ? ` (${customTreats.length} своих)` : ''}`;
    }
  }

  function openTreatSheet(item) {
    let currentQty = item.serving_default ? Number(item.serving_default) : 1;
    let isEditing = false;
    let showActions = false;

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card sheet__card--scroll">
          <div id="treat-sheet-header"></div>
          <div id="treat-sheet-body"></div>
        </div>
      </div>
    `);

    function closeSheet() {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    }

    function renderSheet() {
      const unit = item.unit || item.unit_name || 'шт';
      const unitKcal = item.kcal_per_unit || (item.kcal_per_100g ? Math.round(Number(item.kcal_per_100g) / 10) : 0);
      const title = item.full_name || [item.brand, item.product || item.product_name || item.name].filter(Boolean).join(' · ');

      // Header
      const headerContainer = sheet.querySelector('#treat-sheet-header');
      if (isEditing) {
        headerContainer.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <div>
              <h3 style="margin:0 0 2px; font-size:16px; font-weight:700; color:var(--text);">Редактировать лакомство</h3>
              <div class="muted small">Параметры в вашей базе лакомств</div>
            </div>
            <button type="button" class="sheet__close" data-cancel style="background:var(--surface); border:1px solid var(--border); border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; color:var(--text-muted); font-size:16px; cursor:pointer; flex-shrink:0;">✕</button>
          </div>
        `;
      } else {
        headerContainer.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:8px;">
            <div style="flex:1; min-width:0;">
              <h3 style="margin:0 0 4px; font-size:16px; font-weight:700; color:var(--text); line-height:1.3;">${escape(title)}</h3>
              <div class="muted small">
                ${unitKcal ? num(unitKcal) + ' ккал/' + escape(unit) : ''}
                ${item.serving_rule ? ' · ' + escape(item.serving_rule) : ''}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              ${item.is_custom ? `<button type="button" id="sheet-btn-more" title="Опции" style="background:var(--surface); border:1px solid var(--border); border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; color:var(--text); font-size:16px; font-weight:700; cursor:pointer; line-height:1; letter-spacing:-1px;">···</button>` : ''}
              <button type="button" class="sheet__close" data-cancel style="background:var(--surface); border:1px solid var(--border); border-radius:50%; width:32px; height:32px; display:flex; align-items:center; justify-content:center; color:var(--text-muted); font-size:16px; cursor:pointer;">✕</button>
            </div>
          </div>
        `;

        if (item.is_custom) {
          const btnMore = headerContainer.querySelector('#sheet-btn-more');
          if (btnMore) {
            btnMore.onclick = () => {
              showActions = !showActions;
              renderSheet();
            };
          }
        }
      }

      // Body
      const bodyContainer = sheet.querySelector('#treat-sheet-body');

      if (isEditing) {
        const editForm = el(`
          <form id="custom-treat-edit-form" novalidate style="display:flex; flex-direction:column; gap:12px;">
            <label>
              <span class="label-text">Название</span>
              <input name="name" type="text" maxlength="128" value="${escape(item.name || item.product || '')}" required style="width:100%;">
            </label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <label>
                <span class="label-text">Калорийность (ккал)</span>
                <input name="kcal" type="number" min="0.1" max="1000" step="any" inputmode="decimal" value="${item.kcal_per_unit || ''}" required style="width:100%;">
              </label>
              <label>
                <span class="label-text">Единица</span>
                <select name="unit" class="select-input" style="padding:10px; border-radius:8px; border:1px solid var(--border); background:var(--input-bg); color:var(--text); width:100%; height:42px;">
                  ${['шт', 'г', 'кусочек', 'палочка', 'подушечка', 'саше', 'пауч'].map((u) => `<option value="${u}" ${u === unit ? 'selected' : ''}>${u}</option>`).join('')}
                </select>
              </label>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <label>
                <span class="label-text">Порция по умолч.</span>
                <input name="serving_default" type="number" min="1" max="100" step="1" inputmode="numeric" value="${item.serving_default || 1}" style="width:100%;">
              </label>
              <label>
                <span class="label-text">Макс. в день (опц.)</span>
                <input name="serving_max_per_day" type="number" min="1" max="1000" step="1" inputmode="numeric" value="${item.serving_max_per_day || ''}" placeholder="Не ограничено" style="width:100%;">
              </label>
            </div>
            <div style="display:flex; gap:10px; margin-top:6px;">
              <button type="button" id="edit-btn-cancel" class="btn-secondary" style="flex:1; padding:12px; font-weight:600; border-radius:12px;">Отмена</button>
              <button type="submit" id="edit-btn-save" class="btn-primary" style="flex:1; padding:12px; font-weight:600; border-radius:12px;">Сохранить</button>
            </div>
          </form>
        `);

        editForm.querySelector('#edit-btn-cancel').onclick = () => {
          isEditing = false;
          renderSheet();
        };

        editForm.onsubmit = async (e) => {
          e.preventDefault();
          const formData = new FormData(editForm);
          const newName = (formData.get('name') || '').trim();
          const newKcal = parseFloat(formData.get('kcal'));
          const newUnit = formData.get('unit');
          const newDef = parseInt(formData.get('serving_default'), 10) || 1;
          const rawMax = formData.get('serving_max_per_day');
          const newMax = rawMax ? parseInt(rawMax, 10) : null;

          if (!newName) {
            toast('Введите название лакомства');
            return;
          }
          if (isNaN(newKcal) || newKcal <= 0) {
            toast('Укажите калорийность больше 0');
            return;
          }

          const saveBtn = editForm.querySelector('#edit-btn-save');
          saveBtn.disabled = true;
          saveBtn.textContent = 'Сохранение...';

          try {
            const rawId = String(item.id).replace('custom_', '');
            const updated = await api(`/pets/${petId}/treats/custom/${rawId}`, {
              method: 'PATCH',
              body: JSON.stringify({
                name: newName,
                kcal_per_unit: newKcal,
                unit: newUnit,
                default_quantity: newDef,
              }),
            });

            // Update item in place
            item.name = updated.name;
            item.full_name = updated.name;
            item.kcal_per_unit = updated.kcal_per_unit;
            item.unit = updated.unit;
            item.unit_name = updated.unit;
            item.serving_default = updated.default_quantity || newDef;
            item.serving_max_per_day = newMax;

            // Sync with customTreats list
            const idx = customTreats.findIndex((c) => String(c.id) === String(rawId) || c.product_id === item.id);
            if (idx >= 0) {
              customTreats[idx] = { ...customTreats[idx], ...updated, is_custom: true, full_name: updated.name, serving_default: item.serving_default, serving_max_per_day: item.serving_max_per_day };
            }

            // Sync with favoriteTreats
            const fav = favoriteTreats.find((f) => f.product_id === item.id);
            if (fav) {
              fav.name = updated.name;
              fav.unit = updated.unit;
              fav.kcal = Math.round(fav.quantity * updated.kcal_per_unit * 10) / 10;
            }

            toast('Лакомство обновлено');
            haptic('soft');
            isEditing = false;
            currentQty = updated.default_quantity || currentQty;
            renderCatalogList(searchInput.value);
            renderSheet();
          } catch (err) {
            toast(err.message || 'Ошибка обновления');
            saveBtn.disabled = false;
            saveBtn.textContent = 'Сохранить';
          }
        };

        bodyContainer.replaceChildren(editForm);
        return;
      }

      // Normal mode (Logging)
      const isFav = favoriteTreats.some((f) => f.product_id === item.id);
      const totalKcal = Math.round(currentQty * unitKcal * 10) / 10;
      const isOverMax = item.serving_max_per_day && currentQty > item.serving_max_per_day;

      const content = el(`
        <div>
          ${showActions ? `
            <div style="display:flex; gap:8px; margin-bottom:12px; padding:6px; background:var(--bg); border:1px solid var(--border); border-radius:10px;">
              <button type="button" id="act-btn-edit" class="btn-secondary" style="flex:1; padding:7px 10px; font-size:13px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:6px;">
                ✏️ Изменить
              </button>
              <button type="button" id="act-btn-del" class="btn-secondary" style="flex:1; padding:7px 10px; font-size:13px; font-weight:600; color:var(--danger, #ff4d4f); display:flex; align-items:center; justify-content:center; gap:6px;">
                🗑️ Удалить
              </button>
            </div>
          ` : ''}

          <button type="button" class="treats__sheet-fav-btn ${isFav ? 'btn-primary' : 'btn-secondary'}" id="sheet-btn-fav">
            ${isFav ? '★ В быстрых кнопках на «Сегодня»' : '⭐ Добавить в быстрые кнопки на «Сегодня»'}
          </button>

          <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; background:var(--bg); border:1px solid var(--border); border-radius:12px; margin-bottom:10px;">
            <span style="font-weight:600; font-size:14px; color:var(--text);">Количество (${escape(unit)}):</span>
            <div class="treats__stepper">
              <button type="button" class="treats__stepper-btn" id="sheet-minus">−</button>
              <span class="treats__stepper-val" id="sheet-qty">${currentQty}</span>
              <button type="button" class="treats__stepper-btn" id="sheet-plus">+</button>
            </div>
          </div>

          <div style="font-weight:600; font-size:14px; margin-bottom:10px; color:var(--text);">
            Итого: <span style="color:var(--brand); font-size:16px;">${num(totalKcal)} ккал</span> (${currentQty} ${escape(unit)})
          </div>

          ${isOverMax ? `<div class="field-hint warning" style="margin-bottom:10px;">Рекомендуемый дневной максимум: ${item.serving_max_per_day} ${escape(unit)}</div>` : ''}

          <button class="btn-primary" type="button" id="sheet-btn-log" style="width:100%; padding:12px; font-size:15px; font-weight:600; border-radius:12px;">
            Записать ${currentQty} ${escape(unit)} (+${num(totalKcal)} ккал)
          </button>
        </div>
      `);

      if (showActions) {
        content.querySelector('#act-btn-edit').onclick = () => {
          showActions = false;
          isEditing = true;
          renderSheet();
        };

        content.querySelector('#act-btn-del').onclick = async () => {
          const rawId = String(item.id).replace('custom_', '');
          if (!confirm(`Удалить «${title}» из вашей базы лакомств?`)) return;
          try {
            await api(`/pets/${petId}/treats/custom/${rawId}`, { method: 'DELETE' });
            customTreats = customTreats.filter((c) => String(c.id) !== String(rawId) && c.product_id !== item.id);
            favoriteTreats = favoriteTreats.filter((f) => f.product_id !== item.id);
            updateCatalogCount();
            haptic('soft');
            toast('Лакомство удалено из базы');
            closeSheet();
            renderCatalogList(searchInput.value);
          } catch (err) {
            toast(err.message || 'Ошибка удаления');
          }
        };
      }

      content.querySelector('#sheet-minus').onclick = () => {
        if (currentQty > 1) {
          currentQty -= 1;
          renderSheet();
        }
      };

      content.querySelector('#sheet-plus').onclick = () => {
        currentQty += 1;
        renderSheet();
      };

      content.querySelector('#sheet-btn-fav').onclick = async () => {
        const btn = content.querySelector('#sheet-btn-fav');
        btn.disabled = true;
        try {
          const existingIdx = favoriteTreats.findIndex((f) => f.product_id === item.id);
          if (existingIdx >= 0) {
            favoriteTreats.splice(existingIdx, 1);
            toast('Удалено из быстрых кнопок');
          } else {
            if (favoriteTreats.length >= 6) {
              toast('Максимум 6 быстрых лакомств');
              btn.disabled = false;
              return;
            }
            const isLiquid = (item.category || '').includes('puree') || (item.category || '').includes('paste') || (item.unit_name || '').includes('саше');
            favoriteTreats.push({
              product_id: item.id,
              name: title,
              quantity: currentQty,
              unit: unit,
              kcal: totalKcal,
              emoji: isLiquid ? '🥫' : '🍖',
            });
            toast('⭐ Добавлено в быстрые кнопки на «Сегодня»');
          }
          await api(`/pets/${petId}/treats/favorites`, {
            method: 'PUT',
            body: JSON.stringify({ favorites: favoriteTreats }),
          });
          haptic('soft');
          renderSheet();
          renderCatalogList(searchInput.value);
        } catch (err) {
          toast(err.message || 'Ошибка обновления быстрых кнопок');
        } finally {
          btn.disabled = false;
        }
      };

      content.querySelector('#sheet-btn-log').onclick = async () => {
        const btn = content.querySelector('#sheet-btn-log');
        btn.disabled = true;
        try {
          await api(`/pets/${petId}/treats/knowledge`, {
            method: 'POST',
            body: JSON.stringify({
              product_id: item.id,
              quantity: currentQty,
              unit: unit,
            }),
          });
          haptic('soft');
          toast(`Записано: ${title} (${num(totalKcal)} ккал)`);
          closeSheet();
          await screenTreats(petId);
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
        }
      };

      bodyContainer.replaceChildren(content);
    }

    renderSheet();

    sheet.onclick = (e) => {
      if (e.target === sheet || e.target.closest('[data-cancel]')) {
        closeSheet();
      }
    };

    document.body.classList.add('sheet-open');
    document.body.append(sheet);
  }

  function renderCatalogList(filterText = '') {
    const q = (filterText || '').trim().toLowerCase();
    const allTreats = [
      ...customTreats.map((c) => ({
        ...c,
        id: c.product_id || `custom_${c.id}`,
        is_custom: true,
        full_name: c.full_name || [c.brand, c.name].filter(Boolean).join(' · '),
      })),
      ...catalogTreats,
    ];

    const filtered = allTreats.filter((item) => {
      if (!q) return true;
      const full = `${item.brand || ''} ${item.product || item.product_name || item.name || ''} ${item.full_name || ''} ${item.category || ''}`.toLowerCase();
      return full.includes(q);
    });

    catalogContainer.replaceChildren();

    if (!filtered.length) {
      catalogContainer.append(el('<p class="muted small" style="margin-top:8px">В базе нет такого лакомства. Можно добавить своё в форме ниже.</p>'));
      return;
    }

    for (const item of filtered.slice(0, 30)) {
      const title = item.full_name || [item.brand, item.product || item.product_name || item.name].filter(Boolean).join(' · ');
      const unit = item.unit || item.unit_name || 'шт';
      const isFav = favoriteTreats.some((f) => f.product_id === item.id);
      const customBadge = item.is_custom
        ? '<span style="display:inline-block; font-size:10px; font-weight:600; padding:1px 5px; border-radius:4px; background:var(--brand-muted, rgba(235,94,40,0.15)); color:var(--brand, #eb5e28); margin-left:6px; vertical-align:middle;">👤 Моё</span>'
        : '';
      const favBadge = isFav
        ? '<span style="display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:600; color:var(--brand); background:color-mix(in srgb, var(--brand) 12%, transparent); padding:2px 7px; border-radius:6px;">⭐ В быстрых</span>'
        : '';

      const btn = el(`
        <button class="pet-item" type="button" style="margin-top:8px;">
          <div style="flex:1; min-width:0; text-align:left;">
            <strong>${escape(title)}</strong>${customBadge}<br>
            <span class="muted small">
              ${item.kcal_per_unit ? num(item.kcal_per_unit) + ' ккал/' + escape(unit) : (item.kcal_per_100g ? num(item.kcal_per_100g) + ' ккал/100 г' : 'ккал уточняются')}
              ${item.serving_rule ? ' · ' + escape(item.serving_rule) : ''}
            </span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            ${favBadge}
            <span style="font-size:18px; color:var(--text-muted, #888); line-height:1;">›</span>
          </div>
        </button>
      `);
      btn.onclick = () => openTreatSheet(item);
      catalogContainer.append(btn);
    }
  }

  searchInput.oninput = () => {
    renderCatalogList(searchInput.value);
  };

  renderCatalogList('');

  // Кнопки пресетов
  const presetsContainer = root.querySelector('.treats__preset-buttons');
  presets.forEach((preset, index) => {
    const btn = el(`<button class="btn-secondary treats__preset-btn" type="button">${escape(preset.name)}<span class="muted small">${num(preset.kcal)} ккал</span></button>`);
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        await api(`/pets/${petId}/treats/preset`, {
          method: 'POST',
          body: JSON.stringify({ preset_index: index }),
        });
        haptic('soft');
        toast('Записано');
        await screenTreats(petId);
      } catch (error) {
        toast(error.message);
      } finally {
        btn.disabled = false;
      }
    };
    presetsContainer.append(btn);
  });

  // Форма своего лакомства
  const form = root.querySelector('.treats__form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    const nameInput = form.elements.name;
    const kcalInput = form.elements.kcal;
    const unitInput = form.elements.unit;
    const saveCheckbox = form.elements.save_to_catalog;
    const favCheckbox = form.elements.add_to_favorites;

    const name = nameInput.value.trim();
    const kcal = Number(kcalInput.value);
    const unit = unitInput ? unitInput.value : 'шт';
    const saveToCatalog = saveCheckbox ? saveCheckbox.checked : true;
    const addToFavorites = favCheckbox ? favCheckbox.checked : true;

    if (!name || !kcal || kcal < 1 || kcal > 500) {
      toast('Введите название и калорийность (1\u2013500)');
      return;
    }
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    try {
      if (saveToCatalog || addToFavorites) {
        await api(`/pets/${petId}/treats/custom`, {
          method: 'POST',
          body: JSON.stringify({
            name,
            kcal_per_unit: kcal,
            unit,
            default_quantity: 1,
            log_now: true,
            add_to_favorites: addToFavorites,
          }),
        });
        haptic('soft');
        toast(addToFavorites ? '⭐ Лакомство добавлено в базу и быстрые кнопки' : 'Лакомство сохранено в базу и записано');
      } else {
        await api(`/pets/${petId}/treats`, {
          method: 'POST',
          body: JSON.stringify({ name, kcal }),
        });
        haptic('soft');
        toast('Записано');
      }
      await screenTreats(petId);
    } catch (error) {
      toast(error.message);
    } finally {
      submitBtn.disabled = false;
    }
  };

  // История
  const history = root.querySelector('.treats__history');
  if (!items.length) {
    history.append(el('<p class="muted small">Записей пока нет.</p>'));
  } else {
    for (const item of items) {
      const time = new Date(item.given_at).toLocaleString('ru', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
      });
      const row = el(`
        <div class="treats__row">
          <div class="treats__row-info">
            <span>${escape(item.name)}</span>
            <span class="muted small">${escape(time)} · ${num(item.kcal)} ккал</span>
          </div>
          <button class="treats__row-delete" title="Удалить">✕</button>
        </div>
      `);
      row.querySelector('.treats__row-delete').onclick = async () => {
        try {
          await api(`/pets/${petId}/treats/${item.id}`, { method: 'DELETE' });
          haptic('soft');
          row.remove();
          if (!history.children.length) {
            history.append(el('<p class="muted small">Записей пока нет.</p>'));
          }
        } catch (error) {
          toast(error.message);
        }
      };
      history.append(row);
    }
  }

  render(root);
}
