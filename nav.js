import { state } from './state.js';
import { tg, bridge, showError, el } from './ui.js';
import { ICONS } from './icons.js';

// Не экспортируется: используется только для отрисовки панели вкладок здесь
// же, в renderTabs.
const TABS = [
  { name: 'today', title: 'Сегодня' },
  { name: 'pet', title: 'Питомец' },
  { name: 'stats', title: 'Статистика' },
  { name: 'more', title: 'Ещё' },
];

// Стек активной вкладки. Не экспортируется: наружу отдавать сам массив
// нельзя — это позволило бы экранам ломать инварианты навигации напрямую,
// в обход nav.js. Экранам, которым нужно вмешаться в стек (сброс глубины,
// пропуск экрана поиска), ниже даны узкие именованные операции.
function currentStack() {
  return state.tabs[state.activeTab];
}

// Текущая глубина стека вкладки.
export function depth() {
  return currentStack().length;
}

// Обрезает стек вкладки до указанной глубины, ничего не рендеря: экран,
// который окажется на новой вершине, к моменту вызова уже отрисован — это
// используется, чтобы вернуться мимо промежуточных экранов перед go().
export function truncateTo(n) {
  currentStack().length = n;
}

// Убирает верхний экран стека, ничего не рендеря — например, чтобы
// пропустить экран поиска и вернуться сразу туда, что вызвавший код
// отрисует сам следующим шагом.
export function dropTop() {
  currentStack().pop();
}

// Сбрасывает стек указанной вкладки, оставляя единственным корневой экран
// screen. Вкладка задаётся явно, а не берётся текущей активной: действие,
// которое меняет корень (например, из-за смены state.activePetId), не
// обязано происходить на той вкладке, которую нужно починить — экран может
// быть открыт с любой из них. Сам экран не рендерится: вызывающий код либо
// отрисует его через go(screen, { replace: true }), либо тут же откроет
// поверх него другой экран через go(другой_экран).
export function setRoot(tab, screen) {
  state.tabs[tab] = [screen];
}

export async function go(screen, { replace = false } = {}) {
  const current = currentStack();
  if (!replace) current.push(screen);
  else current[current.length - 1] = screen;

  updateBackButton();
  paintTabs();
  try {
    await screen();
  } catch (error) {
    showError(error);
  }
}

export async function back() {
  const current = currentStack();
  // Корень стека — не место для «Назад»: native BackButton прячется здесь
  // сам (см. updateBackButton), но экранные ссылки «← Назад» (backLink) от
  // глубины не зависят. Без охраны pop() уводил бы стек в пустоту, а
  // следующий goTab на эту вкладку падал бы с «нет корневого экрана»,
  // оставляя на экране чужой, ранее отрисованный контент.
  if (current.length <= 1) return;
  current.pop();
  const previous = current[current.length - 1];
  updateBackButton();
  paintTabs();
  try {
    if (previous) await previous();
  } catch (error) {
    showError(error);
  }
}

let lastRootTabClick = 0;
let isTabNavigating = false;

export async function goTab(name) {
  if (!(name in state.tabs)) return;
  bridge.haptic('medium');
  const wasActive = state.activeTab === name;
  state.activeTab = name;

  const now = Date.now();
  // Если нажали на уже активную вкладку (например «Ещё», находясь в «Уведомлениях»):
  // 1. Сбрасываем стек вкладки до её корня
  // 2. Если уже в корне — плавно скроллим страницу наверх
  if (wasActive) {
    if (state.tabs[name].length > 1) {
      state.tabs[name].length = 1;
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      // Защита от случайного двойного клика и частых повторных перезагрузок:
      // если пользователь уже на корне вкладки и нажал её повторно ранее чем через 1.5 сек —
      // только прокручиваем наверх, не вызывая повторных сетевых запросов и мигания.
      if (now - lastRootTabClick < 1500 || isTabNavigating) {
        return;
      }
      lastRootTabClick = now;
    }
  } else {
    lastRootTabClick = now;
  }

  if (isTabNavigating) return;
  isTabNavigating = true;

  const current = currentStack();
  updateBackButton();
  paintTabs();
  // Корень вкладки задаёт main.js при старте, поэтому пустого стека тут быть
  // не должно; если он пуст, показывать нечего и молчать хуже, чем упасть.
  const screen = current[current.length - 1];
  if (!screen) {
    isTabNavigating = false;
    throw new Error(`У вкладки ${name} нет корневого экрана`);
  }
  try {
    await screen();
  } catch (error) {
    showError(error);
  } finally {
    isTabNavigating = false;
  }
}

// Для перехода на экран, который совпадает с корнем чужой вкладки (карточка
// или статистика текущего питомца, открытые в обход вкладок — например, из
// профиля), вместо push поверх текущего стека. push оставлял бы нижнюю
// панель показывать вкладку, с которой начали, хотя на экране — корень
// другой: человек видит карточку питомца, а подсвечена «Сегодня». Заодно
// сворачиваем стек, который покидаем, к его корню: обходной заход исчерпан,
// и возврат на ту вкладку не должен всплывать посреди него.
export async function goToOwnTab(name) {
  const from = state.activeTab;
  if (from !== name && state.tabs[from]) state.tabs[from].length = 1;
  lastRootTabClick = 0;
  await goTab(name);
}

export function updateBackButton() {
  const visible = currentStack().length > 1;
  bridge.setBackButtonVisible(visible);

  const topbar = document.getElementById('topbar');
  if (topbar) {
    topbar.innerHTML = '';
  }
}

function renderTabs() {
  const bar = el('<nav class="tabbar"></nav>');
  for (const tab of TABS) {
    // Точка-уведомление живёт только на «Питомец» — см. engagement.js.
    const dot = tab.name === 'pet' && state.petBadge ? '<span class="tabbar__dot"></span>' : '';
    const button = el(`
      <button class="tabbar__item${tab.name === state.activeTab ? ' tabbar__item--active' : ''}">
        <span class="tabbar__icon">${ICONS[tab.name]}${dot}</span>
        <span class="tabbar__label">${tab.title}</span>
      </button>
    `);
    button.onclick = () => goTab(tab.name);
    bar.append(button);
  }
  return bar;
}

// Экспортируется отдельно от go/goTab/back: engagement.js перерисовывает
// панель при изменении state.petBadge, не выполняя переход между экранами.
export function paintTabs() {
  const host = document.getElementById('tabbar');
  if (!host) return;
  // До первого питомца вкладкам показывать нечего: «Питомец» и «Статистика»
  // ведут туда же, в добавление, а «Ещё» без питомца не нужен даже для
  // часового пояса — заводить его есть смысл только вместе с первым
  // питомцем. Панель просто не рисуется, а не показывается пустой/серой.
  if (!state.pets.length) {
    host.replaceChildren();
    return;
  }
  host.replaceChildren(renderTabs());
}
