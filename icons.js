// Общий набор line-иконок (SVG, currentColor) — единый источник и для
// нижнего таб-бара (nav.js), и для заголовков карточек на экранах. Один
// стиль обводки на все иконки, чтобы вкладки и заголовки читались как одна
// система, а не разные наборы, случайно оказавшиеся рядом.

const ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" '
  + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

export const ICONS = {
  today: `<svg ${ATTRS}><rect x="3.5" y="5" width="17" height="15" rx="3"/>`
    + '<path d="M3.5 9.5h17M8 3v3M16 3v3"/></svg>',
  // Лапа — как маскот питомца на карточке (см. .pet-hero): подушечка снизу
  // и три пальца сверху, без анатомической точности четвёртого.
  pet: `<svg ${ATTRS}><ellipse cx="12" cy="15.5" rx="5" ry="4"/>`
    + '<ellipse cx="6.5" cy="8.5" rx="2" ry="2.6"/>'
    + '<ellipse cx="12" cy="6" rx="2" ry="2.6"/>'
    + '<ellipse cx="17.5" cy="8.5" rx="2" ry="2.6"/></svg>',
  stats: `<svg ${ATTRS}><path d="M5 20V11M12 20V4M19 20v-7"/></svg>`,
  // «Ещё» — три точки: нейтрально, раздел служебный, а не «человек».
  more: `<svg ${ATTRS}><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/></svg>`,
  // Миска корма: рант сверху, чаша снизу — узнаваемее абстрактной тарелки.
  ration: `<svg ${ATTRS}><path d="M3.5 11h17"/>`
    + '<path d="M3.5 11c0 4.7 3.8 8.5 8.5 8.5s8.5-3.8 8.5-8.5"/></svg>',
  schedule: `<svg ${ATTRS}><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`,
  weight: `<svg ${ATTRS}><path d="M7 12h10"/>`
    + '<rect x="3.5" y="9" width="3" height="6" rx="1"/>'
    + '<rect x="17.5" y="9" width="3" height="6" rx="1"/></svg>',
  timezone: `<svg ${ATTRS}><circle cx="12" cy="12" r="8.5"/>`
    + '<path d="M3.5 12h17M12 3.5c2.8 2.3 2.8 15.7 0 17M12 3.5c-2.8 2.3-2.8 15.7 0 17"/></svg>',
  bell: `<svg ${ATTRS}><path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 14 6 10Z"/>`
    + '<path d="M10 18.5a2 2 0 0 0 4 0"/></svg>',
  family: `<svg ${ATTRS}><circle cx="8.5" cy="8" r="3"/><circle cx="16" cy="9.3" r="2.6"/>`
    + '<path d="M3 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/>'
    + '<path d="M14.5 19c0-2.2 1.6-4 4-4.3"/></svg>',
  // Статусы плиток кормления на экране «Сегодня».
  check: `<svg ${ATTRS}><path d="M5 12.5l4.5 4.5L19 7"/></svg>`,
  xmark: `<svg ${ATTRS}><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  // Строки-списки (см. .list-row в styles.css).
  edit: `<svg ${ATTRS}><path d="M4 20l1-4L16 5l3 3L8 19l-4 1Z"/><path d="M14 7l3 3"/></svg>`,
  trash: `<svg ${ATTRS}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
  chevron: `<svg ${ATTRS}><path d="M9 5l7 7-7 7"/></svg>`,
  plus: `<svg ${ATTRS}><path d="M12 5v14M5 12h14"/></svg>`,
  // Меню действий на плитке кормления («···»): три точки крупнее обычного
  // troubleshoot-эллипсиса — палец должен уверенно попадать по маленькой
  // плитке.
  dots: `<svg ${ATTRS}><circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/>`
    + '<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>'
    + '<circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>',
};

/** Иконка перед текстом заголовка карточки (<h2>иконка Текст</h2>). */
export function titleIcon(name) {
  return `<span class="card-icon">${ICONS[name]}</span>`;
}
