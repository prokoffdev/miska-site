import { api } from '../api.js';
import { el, escape, render, toast, backLink, haptic } from '../ui.js';
import { back } from '../nav.js';
import { state } from '../state.js';

// ---------------------------------------------------------------------------
// Экран: расписание
// ---------------------------------------------------------------------------

export async function screenSchedule(petId) {
  const data = state.pet?.pet.id === petId ? state.pet : await api(`/pets/${petId}`);
  let times = data.schedule.map((item) => item.feeding_time.slice(0, 5));
  if (!times.length) times = ['08:00', '20:00'];

  const ration = data.ration;
  // Расставлять корма по приёмам имеет смысл только при нескольких кормах —
  // с одним расставлять нечего, это тот же случай, что и в чате у бота.
  const canCompose = ration.length > 1;

  // assignments[i] — набор food_id для times[i]. Пусто = корм не задан,
  // в приём попадает весь рацион (поведение по умолчанию).
  let assignments = data.schedule.map((item) => new Set(item.food_ids));
  while (assignments.length < times.length) assignments.push(new Set());

  // Включаем редактор состава сразу, если он уже был настроен раньше —
  // иначе он свёрнут, чтобы не грузить лишним тех, кто им не пользуется.
  let composing = canCompose && assignments.some((set) => set.size > 0);

  const root = el('<div></div>');

  function allFoodIds() {
    return new Set(ration.map((item) => item.food_id));
  }

  function redraw() {
    root.replaceChildren();

    const card = el(`
      <div class="card">
        <h2>Расписание</h2>
        <p class="muted small">Суточная норма делится поровну между приёмами.
          Время — в вашей таймзоне.</p>
      </div>
    `);

    times.forEach((value, index) => {
      const row = el(`
        <div class="row" style="margin-top:10px">
          <input type="time" value="${value}" data-time="${index}">
          <button class="btn-inline btn-danger" data-remove="${index}"
            ${times.length === 1 ? 'disabled' : ''}>Убрать</button>
        </div>
      `);
      card.append(row);
    });

    card.onclick = (event) => {
      const remove = event.target.closest('[data-remove]');
      if (remove) {
        const index = Number(remove.dataset.remove);
        times.splice(index, 1);
        assignments.splice(index, 1);
        redraw();
      }
    };
    card.oninput = (event) => {
      const input = event.target.closest('[data-time]');
      if (input) times[Number(input.dataset.time)] = input.value;
    };

    const addButton = el(`<button class="btn-secondary" ${times.length >= 12 ? 'disabled' : ''}>+ Ещё кормление</button>`);
    addButton.onclick = () => {
      times.push('12:00');
      // Новый приём сразу со всем рационом — валиден без дополнительных
      // действий и равносилен «состав не задан».
      assignments.push(allFoodIds());
      redraw();
    };

    // Дробное кормление — обычное дело для котят: вводить двенадцать времён
    // руками никто не станет, поэтому раскладываем по окну.
    const spreadCard = el(`
      <div class="card card--tight">
        <h3>Разложить равномерно</h3>
        <div class="row">
          <label style="margin:0;flex:1"><span class="label-text">С</span>
            <input type="time" id="from" value="08:00"></label>
          <label style="margin:0;flex:1"><span class="label-text">До</span>
            <input type="time" id="to" value="22:00"></label>
          <label style="margin:0;width:88px"><span class="label-text">Раз</span>
            <input type="number" id="count" min="1" max="12" value="${Math.max(times.length, 2)}"></label>
        </div>
        <button class="btn-secondary" id="spread" style="margin-top:10px">Разложить</button>
      </div>
    `);

    spreadCard.querySelector('#spread').onclick = () => {
      const from = spreadCard.querySelector('#from').value;
      const to = spreadCard.querySelector('#to').value;
      const count = Number(spreadCard.querySelector('#count').value);
      try {
        times = spreadTimes(from, to, count);
        // Соответствие «время ↔ состав» после равномерной раскладки не
        // сохранить осмысленно — начинаем заново со всем рационом в каждом.
        assignments = times.map(() => allFoodIds());
        haptic();
        redraw();
      } catch (error) {
        toast(error.message);
      }
    };

    const nodes = [backLink(), card, addButton, spreadCard];

    if (canCompose) {
      const compositionCard = el(`
        <div class="card card--tight">
          <div class="row">
            <span>
              <h3 style="margin:0">Состав приёмов</h3>
              <span class="field-hint">Например: пауч утром и вечером, сухой днём</span>
            </span>
            <input type="checkbox" id="composition-toggle" ${composing ? 'checked' : ''}>
          </div>
          <div id="composition-body"></div>
        </div>
      `);

      const body = compositionCard.querySelector('#composition-body');

      function renderMeals() {
        body.replaceChildren();
        if (!composing) return;

        times.forEach((value, index) => {
          // Пустой набор трактуется бэкендом как «весь рацион», а не как
          // «ничего» — держим его непустым, чтобы чекбоксы не врали.
          if (!assignments[index] || assignments[index].size === 0) {
            assignments[index] = allFoodIds();
          }
          const meal = el(`
            <div style="margin-top:12px">
              <span class="time-badge">${value}</span>
              <div class="choice-group" data-meal="${index}" style="margin-top:6px">
                ${ration.map((item) => `
                  <button type="button" class="choice" data-food="${item.food_id}"
                    aria-pressed="${assignments[index].has(item.food_id)}">${escape(item.food_title)}</button>
                `).join('')}
              </div>
            </div>
          `);
          body.append(meal);
        });
      }

      renderMeals();

      compositionCard.querySelector('#composition-toggle').onchange = (event) => {
        composing = event.target.checked;
        renderMeals();
      };

      body.onclick = (event) => {
        const button = event.target.closest('[data-food]');
        if (!button) return;
        const index = Number(button.closest('[data-meal]').dataset.meal);
        const foodId = Number(button.dataset.food);
        const set = assignments[index];

        // Последний отмеченный корм в приёме снять нельзя — иначе приём
        // остался бы без единого корма, и такое расписание сервер не примет.
        if (set.has(foodId) && set.size === 1) {
          toast('Выберите хотя бы один корм для этого кормления');
          return;
        }

        if (set.has(foodId)) set.delete(foodId); else set.add(foodId);
        button.setAttribute('aria-pressed', String(set.has(foodId)));
        haptic('soft');
      };

      nodes.push(compositionCard);
    }

    const saveButton = el('<button class="btn-primary" style="margin-top:12px">Сохранить расписание</button>');
    saveButton.onclick = async () => {
      saveButton.disabled = true;
      try {
        const updated = await api(`/pets/${petId}/schedule`, {
          method: 'PUT',
          body: JSON.stringify({ times: times.map((t) => `${t}:00`) }),
        });

        if (canCompose && composing) {
          // И локальный список, и ответ сервера упорядочены одинаково
          // (sorted(set(times))), поэтому уникальные времена сопоставляются
          // с новыми schedule_id по позиции.
          const uniqueTimes = [...new Set(times)].sort();
          const payload = {};
          uniqueTimes.forEach((time, position) => {
            const scheduleId = updated.schedule[position].id;
            const localIndex = times.indexOf(time);
            payload[scheduleId] = [...assignments[localIndex]];
          });
          await api(`/pets/${petId}/schedule/assignments`, {
            method: 'PUT',
            body: JSON.stringify({ assignments: payload }),
          });
        }

        toast('Расписание сохранено');
        state.pet = null;
        await back();
      } catch (error) {
        toast(error.message);
        saveButton.disabled = false;
      }
    };
    nodes.push(saveButton);

    root.append(...nodes);
  }

  redraw();
  render(root);
}

export function spreadTimes(from, to, count) {
  if (!from || !to) throw new Error('Укажите обе границы окна');
  if (count < 1 || count > 12) throw new Error('Кормлений может быть от 1 до 12');
  if (count === 1) return [from];

  const toMinutes = (value) => {
    const [h, m] = value.split(':').map(Number);
    return h * 60 + m;
  };

  const start = toMinutes(from);
  const end = toMinutes(to);
  if (end <= start) throw new Error('Время окончания должно быть позже начала');

  const step = (end - start) / (count - 1);
  if (step < 15) throw new Error('Между кормлениями выходит меньше 15 минут');

  return Array.from({ length: count }, (_, i) => {
    const minutes = Math.round(start + step * i);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });
}
