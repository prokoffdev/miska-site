import { el, escape } from '../ui.js';
import { ICONS } from '../icons.js';

/*
  Строки раздела «Ещё» в одном месте: иконка, заголовок, приглушённый
  подзаголовок со статусом, значение справа и шеврон у переходных строк.
  Разметка — существующие .list-row, чтобы раздел выглядел как список
  настроек, а не набор отдельных карточек.
*/
export function row({ icon, title, subtitle = '', value = '', onClick = null, danger = false, chevron = !!onClick }) {
  const node = el(`
    <button type="button" class="list-row${danger ? ' list-row--danger' : ''}${onClick ? '' : ' list-row--info'}">
      ${icon ? `<span class="list-row__icon">${icon}</span>` : ''}
      <span class="list-row__text">
        <span class="list-row__label">${escape(title)}</span>
        ${subtitle ? `<span class="list-row__subtitle">${escape(subtitle)}</span>` : ''}
      </span>
      ${value ? `<span class="list-row__value">${escape(value)}</span>` : ''}
      ${chevron ? `<span class="list-row__chevron">${ICONS.chevron}</span>` : ''}
    </button>
  `);
  if (onClick) node.onclick = onClick;
  else node.disabled = true;
  return node;
}

export function groupList(rows) {
  const list = el('<div class="card list"></div>');
  list.append(...rows);
  return list;
}

export function groupTitle(text) {
  return el(`<p class="group-title">${escape(text)}</p>`);
}
