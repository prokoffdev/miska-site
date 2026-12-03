import { api } from '../api.js';
import { el, escape, num, render, toast, backLink, wireChoices, choiceValue, confirmAction, app } from '../ui.js';
import { go, back, depth, truncateTo, dropTop } from '../nav.js';
import { state } from '../state.js';
import { FOOD_TYPE } from '../constants.js';
import { screenTreats } from './treats.js';

// ---------------------------------------------------------------------------
// Экран: рацион
// ---------------------------------------------------------------------------

export async function screenRation(petId, draft = null) {
  const data = state.pet?.pet.id === petId ? state.pet : await api(`/pets/${petId}`);
  const species = data.pet.species;
  let stocks = await api(`/pets/${petId}/food-stocks`).catch(() => []);
  // локальная копия: пока пользователь тасует доли, на сервер ничего не летит
  //
  // draft приходит с экрана выбора корма. Он обязателен, потому что back()
  // не показывает сохранённый экран, а выполняет его функцию заново — без
  // черновика выбранный корм остался бы в выброшенном замыкании, и человек
  // возвращался бы к тому же списку, что и до выбора.
  let items = draft ?? data.ration.map((item) => ({
    food_id: item.food_id,
    title: item.food_title,
    share: Number(item.share_percent),
  }));

  const root = el('<div></div>');

  function redraw() {
    root.replaceChildren();

    const total = items.reduce((sum, item) => sum + item.share, 0);
    const card = el(`
      <div class="card">
        <h2>Рацион</h2>
        ${items.length ? '' : '<p class="muted small">Добавьте корм — из него посчитаю граммовку.</p>'}
      </div>
    `);

    items.forEach((item, index) => {
      const row = el(`
        <div style="padding:10px 0;border-bottom:1px solid var(--border)">
          <div class="row">
            <strong>${escape(item.title)}</strong>
            <button class="btn-inline btn-danger" data-remove="${index}">Убрать</button>
          </div>
          <label style="margin:8px 0 0">
            <span class="label-text">Доля калорий, %</span>
            <input type="number" min="1" max="100" step="1" value="${item.share}" data-share="${index}">
          </label>
        </div>
      `);
      card.append(row);
    });

    if (items.length) {
      card.append(el(`
        <p class="${Math.abs(total - 100) < 0.01 ? 'field-hint' : 'error'}" style="margin-top:10px">
          Сумма долей: ${num(total)}%${Math.abs(total - 100) < 0.01 ? '' : ' — должно быть 100%'}
        </p>
      `));
      card.append(el(`
        <p class="field-hint">Доли считаются по калориям, а не по граммам: влажного
          корма по весу всегда нужно заметно больше, чем сухого.</p>
      `));
    }

    card.onclick = (event) => {
      const remove = event.target.closest('[data-remove]');
      if (remove) {
        items.splice(Number(remove.dataset.remove), 1);
        if (items.length === 1) items[0].share = 100;
        redraw();
      }
    };
    card.oninput = (event) => {
      const input = event.target.closest('[data-share]');
      if (input) items[Number(input.dataset.share)].share = Number(input.value) || 0;
    };

    const addButton = el('<button class="btn-secondary">+ Добавить корм</button>');
    // глубина стека на момент показа рациона: по ней возвращаемся сюда и с
    // экрана поиска, и на шаг глубже — из формы своего корма
    const rationDepth = depth();
    addButton.onclick = () => go(() => screenFoodSearch(petId, species, (food) => {
      if (items.some((item) => item.food_id === food.id)) {
        toast('Этот корм уже в рационе');
        return;
      }
      if (items.length >= 3) {
        toast('Больше трёх кормов не поддерживается');
        return;
      }
      const next = items.length === 0
        ? [{ food_id: food.id, title: food.title, share: 100 }]
        : [...items, { food_id: food.id, title: food.title, share: 0 }];

      truncateTo(rationDepth);
      go(() => screenRation(petId, next), { replace: true });
    }));

    // Пустой список — это «убрать рацион», и сохранить его нужно уметь.
    // Кнопка гасла при пустом списке, поэтому убрать последний корм было
    // можно, а сохранить это — нет. Неактивна она только когда убирать
    // нечего: рацион пуст и на сервере тоже был пуст.
    const isEmpty = !items.length;
    const saveButton = el(`<button class="btn-primary" style="margin-top:12px">${
      isEmpty ? 'Убрать рацион' : 'Сохранить рацион'
    }</button>`);
    saveButton.disabled = isEmpty && !data.ration.length;
    saveButton.onclick = async () => {
      saveButton.disabled = true;
      try {
        await api(`/pets/${petId}/ration`, {
          method: 'PUT',
          body: JSON.stringify({
            items: items.map((item) => ({
              food_id: item.food_id,
              share_percent: item.share,
            })),
          }),
        });
        toast(isEmpty ? 'Рацион убран' : 'Рацион сохранён');
        state.pet = null;
        await back();
      } catch (error) {
        toast(error.message);
        saveButton.disabled = false;
      }
    };

    const pillTabs = el(`
      <div class="pill-tabs">
        <button type="button" class="pill-tab pill-tab--active" id="tab-ration">🥣 Рацион кормов</button>
        <button type="button" class="pill-tab" id="tab-treats">🍖 Лакомства</button>
      </div>
    `);
    pillTabs.querySelector('#tab-treats').onclick = () => go(() => screenTreats(petId));

    const stockContainer = el('<div id="stock-section" style="margin-top:20px;"></div>');
    if (stocks.length > 0) {
      const stock = stocks[0];
      const currentGrams = Math.round(stock.current_stock_g ?? stock.package_weight_g ?? 0);
      const packageGrams = Math.round(stock.package_weight_g ?? 0);
      const percentRem = Math.round(stock.percent_remaining ?? (packageGrams > 0 ? (currentGrams / packageGrams) * 100 : 0));
      const daysLeft = stock.days_left ?? 0;

      const isCritical = stock.status === 'critical' || stock.status === 'empty' || daysLeft <= 1;
      const isWarning = stock.status === 'warning' || (stock.notify_before_days && daysLeft <= stock.notify_before_days);
      const badgeBg = isCritical ? 'rgba(239, 68, 68, 0.15)' : (isWarning ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)');
      const badgeColor = isCritical ? 'var(--danger, #ef4444)' : (isWarning ? 'var(--warning, #f59e0b)' : 'var(--primary, #10b981)');

      const stockCard = el(`
        <div class="card">
          <div class="row" style="align-items:center;justify-content:space-between;margin-bottom:8px;">
            <h3 style="margin:0;font-size:16px;display:flex;align-items:center;gap:6px;">📦 Запас корма</h3>
            <span style="font-size:12px;padding:3px 8px;border-radius:12px;background:${badgeBg};color:${badgeColor};font-weight:600;">
              ${daysLeft > 0 ? `~${daysLeft} дн. запаса` : 'Закончился'}
            </span>
          </div>
          <div style="font-size:14px;color:var(--text);margin-bottom:4px;">
            <strong>${escape(stock.food_name || 'Основной корм')}</strong>
          </div>
          <div class="muted small" style="margin-bottom:10px;">
            Осталось ~${currentGrams} г из ${packageGrams} г (${percentRem}%)
            <br>Расход: ~${Math.round(stock.daily_norm_g || 0)} г/день
          </div>
          <div style="background:var(--bg-secondary, rgba(255,255,255,0.06));border-radius:6px;height:8px;overflow:hidden;margin-bottom:12px;">
            <div style="background:${badgeColor};width:${Math.min(100, Math.max(0, percentRem))}%;height:100%;transition:width 0.3s;"></div>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn-secondary btn-sm" id="btn-refill-stock" style="flex:1;">📦 Новая пачка</button>
            <button type="button" class="btn-inline btn-danger" id="btn-delete-stock" style="font-size:13px;">Удалить</button>
          </div>
        </div>
      `);

      stockCard.querySelector('#btn-refill-stock').onclick = () => {
        openFoodStockModal(petId, stock, items[0]?.title, async () => {
          stocks = await api(`/pets/${petId}/food-stocks`).catch(() => []);
          redraw();
        });
      };

      stockCard.querySelector('#btn-delete-stock').onclick = async () => {
        const ok = await confirmAction('Удалить контроль запаса пачки?');
        if (!ok) return;
        try {
          await api(`/pets/${petId}/food-stocks/${stock.id}`, { method: 'DELETE' });
          toast('Запас удалён');
          stocks = [];
          redraw();
        } catch (err) {
          toast(err.message);
        }
      };

      stockContainer.append(stockCard);
    } else if (items.length > 0) {
      const noStockCard = el(`
        <div class="card" style="border:1px dashed var(--border);background:var(--card-subtle, rgba(255,255,255,0.02));">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
            <span style="font-size:20px;">📦</span>
            <h3 style="margin:0;font-size:15px;">Контроль запаса корма</h3>
          </div>
          <p class="muted small" style="margin:0 0 12px;line-height:1.4;">
            Миска будет списывать порции при кормлениях и заранее предупредит, когда пачка начнёт заканчиваться.
          </p>
          <button type="button" class="btn-secondary btn-sm" id="btn-add-stock">+ Включить учёт пачки</button>
        </div>
      `);

      noStockCard.querySelector('#btn-add-stock').onclick = () => {
        openFoodStockModal(petId, null, items[0]?.title || 'Сухой корм', async () => {
          stocks = await api(`/pets/${petId}/food-stocks`).catch(() => []);
          redraw();
        });
      };

      stockContainer.append(noStockCard);
    }

    root.append(backLink(), pillTabs, card, addButton, saveButton, stockContainer);
  }

  redraw();
  render(root);
}

// ---------------------------------------------------------------------------
// Модалка: настройка / обновление запаса корма
// ---------------------------------------------------------------------------

export function openFoodStockModal(petId, stock = null, defaultName = 'Сухой корм', onDone = null) {
  const isRefill = Boolean(stock);
  const currentVal = stock ? Math.round(stock.package_weight_g || 2000) : 2000;
  const foodName = stock?.food_name || defaultName;

  const modal = el(`
    <div class="sheet">
      <div class="sheet__card" style="text-align:left; max-width:440px; width:100%;">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom:12px;">
          <h3 style="margin:0; font-size:16px;">${isRefill ? '📦 Открыть новую пачку' : '📦 Контроль запаса корма'}</h3>
          <button type="button" class="btn-inline" id="btn-close-modal" style="font-size:18px;">✕</button>
        </div>
        <p class="muted small" style="margin:0 0 12px; font-size:13px; line-height:1.4;">
          ${isRefill
            ? `Сбросит остаток до полной пачки для <b>${escape(foodName)}</b>.`
            : `Миска будет автоматически списывать порции при кормлениях и напомнит купить новую пачку.`}
        </p>
        <form id="stock-form" style="display:flex; flex-direction:column; gap:12px;">
          ${!isRefill ? `
            <label>
              <span class="label-text">Название корма</span>
              <input type="text" id="food_name" class="input" value="${escape(foodName)}" required>
            </label>
          ` : ''}
          <label>
            <span class="label-text">Вес пачки, грамм</span>
            <input type="number" id="package_weight" class="input" value="${currentVal}" min="100" max="50000" step="50" required>
          </label>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:-4px;">
            <button type="button" class="btn-secondary btn-sm pill-btn" data-val="1500">1.5 кг</button>
            <button type="button" class="btn-secondary btn-sm pill-btn" data-val="2000">2 кг</button>
            <button type="button" class="btn-secondary btn-sm pill-btn" data-val="3000">3 кг</button>
            <button type="button" class="btn-secondary btn-sm pill-btn" data-val="6000">6 кг</button>
            <button type="button" class="btn-secondary btn-sm pill-btn" data-val="10000">10 кг</button>
          </div>
          <div style="display:flex; gap:8px; margin-top:10px;">
            <button type="submit" class="btn-primary" style="flex:1;">${isRefill ? 'Открыть пачку' : 'Включить учёт'}</button>
            <button type="button" class="btn-secondary" id="btn-cancel-modal">Отмена</button>
          </div>
        </form>
      </div>
    </div>
  `);

  const weightInput = modal.querySelector('#package_weight');
  modal.querySelectorAll('.pill-btn').forEach((btn) => {
    btn.onclick = () => {
      weightInput.value = btn.dataset.val;
    };
  });

  const close = () => {
    modal.remove();
    document.body.classList.remove('sheet-open');
  };

  modal.querySelector('#btn-close-modal').onclick = close;
  modal.querySelector('#btn-cancel-modal').onclick = close;

  modal.querySelector('#stock-form').onsubmit = async (e) => {
    e.preventDefault();
    const weight = parseFloat(weightInput.value);
    if (isNaN(weight) || weight <= 0) {
      toast('Укажите корректный вес пачки');
      return;
    }
    const name = modal.querySelector('#food_name')?.value?.trim() || foodName;
    try {
      if (isRefill) {
        await api(`/pets/${petId}/food-stocks/${stock.id}/refill`, {
          method: 'POST',
          body: JSON.stringify({ package_weight_g: weight }),
        });
        toast('Новая пачка открыта!');
      } else {
        await api(`/pets/${petId}/food-stocks`, {
          method: 'POST',
          body: JSON.stringify({
            food_name: name,
            package_weight_g: weight,
            notify_before_days: 4,
          }),
        });
        toast('Контроль запаса включён!');
      }
      close();
      if (onDone) onDone();
    } catch (err) {
      toast(err.message);
    }
  };

  document.body.classList.add('sheet-open');
  (app || document.getElementById('app') || document.body).append(modal);
}

// ---------------------------------------------------------------------------
// Экран: поиск и добавление корма
// ---------------------------------------------------------------------------

export async function screenFoodSearch(petId, species, onPick) {
  const root = el(`
    <div>
      <div class="card">
        <h2>Выбор корма</h2>
        <label>
          <span class="label-text">Название или бренд</span>
          <input type="text" id="q" placeholder="Например: Pro Plan" autocomplete="off">
        </label>
        <div id="results"></div>
      </div>
      <button class="btn-secondary" id="custom">Моего корма нет — добавить свой</button>
    </div>
  `);

  const results = root.querySelector('#results');
  const input = root.querySelector('#q');

  let timer;
  input.oninput = () => {
    clearTimeout(timer);
    // запрос на каждое нажатие превратит поиск в DDoS собственного сервера
    timer = setTimeout(search, 300);
  };

  async function search() {
    const q = input.value.trim();

    try {
      const foods = await api(`/foods?q=${encodeURIComponent(q)}&species=${species || ''}`);
      results.replaceChildren();

      if (!q && foods.length) {
        results.append(el('<div class="muted small" style="margin: 8px 0 4px;">Корма из проверенной базы:</div>'));
      }

      if (!foods.length) {
        results.append(el('<p class="muted small" style="margin-top:10px">Ничего не нашлось — добавьте свой корм.</p>'));
        return;
      }

      for (const food of foods) {
        const title = [food.brand, food.product_name].filter(Boolean).join(' ');
        const item = el(`
          <button class="pet-item" style="margin-top:8px">
            <span>
              <strong>${food.is_verified ? '✓ ' : ''}${escape(title)}</strong><br>
              <span class="muted small">${num(food.kcal_per_100g)} ккал/100 г ·
                ${FOOD_TYPE[food.food_type]}${food.unit_weight_g ? ' · упаковка ' + num(food.unit_weight_g) + ' г' : ''}
                ${
                  !food.is_verified && food.brand && !food.is_custom
                    ? '<br><span class="food-hint">ориентировочно — сверьтесь с упаковкой</span>'
                    : ''
                }</span>
            </span>
          </button>
        `);
        item.onclick = () => onPick({ ...food, title });
        results.append(item);
      }
    } catch (err) {
      results.replaceChildren(el(`<p class="muted small" style="color:var(--danger, #e53935);margin-top:10px">${escape(err.message)}</p>`));
    }
  }

  root.querySelector('#custom').onclick = () => go(() => screenCustomFood(petId, onPick));
  render([backLink(), root]);
  search();
  // Фокус намеренно не ставим. iOS подмасштабирует вьюпорт под поле, в
  // которое увели фокус, а возврат назад удаляет это поле из DOM — вернуть
  // масштаб уже не к чему, и экран остаётся увеличенным.
  //
  // Заодно клавиатура больше не закрывает кнопку «Моего корма нет»: она
  // открывалась сразу при входе и прятала половину экрана.
}

export async function screenCustomFood(petId, onPick) {
  const form = el(`
    <form class="card" novalidate>
      <h2>Свой корм</h2>

      <label>
        <span class="label-text">Название</span>
        <input type="text" name="product_name" required maxlength="128"
          placeholder="Pro Plan Nutrisavour для котят">
      </label>

      <label>
        <span class="label-text">Тип корма</span>
        <div class="choice-group" data-choice="food_type">
          ${Object.entries(FOOD_TYPE).map(([value, title], index) => `
            <button type="button" class="choice" data-value="${value}"
              aria-pressed="${index === 0}">${title}</button>
          `).join('')}
        </div>
      </label>

      <label>
        <span class="label-text">Калорийность, ккал на 100 г</span>
        <input type="number" name="kcal_per_100g" step="1" min="10" max="900" required>
        <span class="field-hint">Есть на упаковке в разделе «энергетическая ценность».
          Если указано на килограмм — разделите на 10.</span>
        <div id="kcal-warning"></div>
      </label>

      <label>
        <span class="label-text">Вес упаковки, г (необязательно)</span>
        <input type="number" name="unit_weight_g" step="1" min="5" max="2000" placeholder="85">
        <span class="field-hint">Для паучей и банок: буду показывать порцию
          в упаковках, а не только в граммах.</span>
      </label>

      <p class="error" id="form-error" hidden></p>
      <button type="submit" class="btn-primary">Добавить корм</button>
    </form>
  `);

  wireChoices(form);

  const kcalInput = form.querySelector('[name="kcal_per_100g"]');
  const warningBox = form.querySelector('#kcal-warning');

  // Проверяем правдоподобность на уходе из поля, до сохранения: ошибка в этой
  // цифре тихо меняет порцию в разы, и увидеть её потом почти невозможно.
  const checkKcal = async () => {
    warningBox.replaceChildren();
    const value = Number(kcalInput.value);
    if (!value) return;

    const { warning } = await api(
      `/foods/check?kcal_per_100g=${value}&food_type=${choiceValue(form, 'food_type')}`
    );
    if (warning) warningBox.append(el(`<div class="warning">⚠️ ${escape(warning)}</div>`));
  };

  kcalInput.onblur = checkKcal;
  form.querySelector('[data-choice="food_type"]').addEventListener('click', () => {
    if (kcalInput.value) checkKcal();
  });

  form.onsubmit = async (event) => {
    event.preventDefault();
    const error = form.querySelector('#form-error');
    error.hidden = true;

    const data = new FormData(form);
    const payload = {
      product_name: data.get('product_name')?.trim(),
      food_type: choiceValue(form, 'food_type'),
      kcal_per_100g: data.get('kcal_per_100g'),
      unit_weight_g: data.get('unit_weight_g') || null,
    };

    try {
      const food = await api(`/pets/${petId}/foods`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const title = [food.brand, food.product_name].filter(Boolean).join(' ');
      dropTop();   // возвращаемся мимо экрана поиска, сразу в рацион
      onPick({ ...food, title });
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  };

  render([backLink(), form]);
}
