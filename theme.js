/*
  Управление акцентной цветовой темой приложения («второй цвет»).

  Позволяет пользователю выбрать стиль оформления интерфейса
  (кнопки, графики в «Статистике», прогресс в «Сегодня», активные вкладки).
*/

import { el, haptic, escape } from './ui.js';

export const ACCENT_PRESETS = [
  {
    id: 'blue',
    name: 'Синий',
    color: '#4B8FE0',
    darkColor: '#5B9EF0',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#2C6BB8',
    darkAccentInk: '#8CBBEE',
  },
  {
    id: 'purple',
    name: 'Фиолетовый',
    color: '#8B5CF6',
    darkColor: '#9D74FF',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#7C3AED',
    darkAccentInk: '#A78BFA',
  },
  {
    id: 'emerald',
    name: 'Изумрудный',
    color: '#10B981',
    darkColor: '#2DD4BF',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#059669',
    darkAccentInk: '#5EEAD4',
  },
  {
    id: 'coral',
    name: 'Коралл',
    color: '#F97316',
    darkColor: '#FB923C',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#EA580C',
    darkAccentInk: '#FDBA74',
  },
  {
    id: 'pink',
    name: 'Розовый',
    color: '#EC4899',
    darkColor: '#F472B6',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#DB2777',
    darkAccentInk: '#F9A8D4',
  },
  {
    id: 'cyan',
    name: 'Бирюзовый',
    color: '#06B6D4',
    darkColor: '#22D3EE',
    ink: '#ffffff',
    darkInk: '#ffffff',
    accentInk: '#0891B2',
    darkAccentInk: '#67E8F9',
  },
  {
    id: 'amber',
    name: 'Янтарный',
    color: '#F59E0B',
    darkColor: '#FBBF24',
    ink: '#14161A',
    darkInk: '#14161A',
    accentInk: '#D97706',
    darkAccentInk: '#FCD34D',
  },
];

export function getAccentThemeId() {
  try {
    return localStorage.getItem('miska_accent_theme') || 'blue';
  } catch (_) {
    return 'blue';
  }
}

export function getAccentTheme() {
  const currentId = getAccentThemeId();
  return ACCENT_PRESETS.find((p) => p.id === currentId) || ACCENT_PRESETS[0];
}

export function applyAccentTheme() {
  const theme = getAccentTheme();
  const isDark = document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const root = document.documentElement;
  root.style.setProperty('--brand', isDark ? theme.darkColor : theme.color);
  root.style.setProperty('--brand-ink', isDark ? theme.darkInk : theme.ink);
  root.style.setProperty('--accent-ink', isDark ? theme.darkAccentInk : theme.accentInk);
  root.style.setProperty('--link', isDark ? theme.darkAccentInk : theme.accentInk);
}

export function setAccentTheme(themeId) {
  try {
    localStorage.setItem('miska_accent_theme', themeId);
  } catch (_) {}
  applyAccentTheme();
}

/**
 * Шторка выбора второго (акцентного) цвета
 */
export function openAccentThemeSheet(onChanged = null) {
  haptic();
  document.querySelectorAll('.accent-theme-sheet').forEach((n) => n.remove());

  let activeId = getAccentThemeId();

  const sheet = el(`
    <div class="sheet accent-theme-sheet" style="z-index: 10000; position: fixed; inset: 0; background: rgba(0,0,0,0.65); display: flex; align-items: flex-end; justify-content: center; backdrop-filter: blur(4px);">
      <div class="sheet__card" style="position: relative; z-index: 10001; width: 100%; max-width: 480px; background: var(--bg-card, var(--surface)); border-radius: 20px 20px 0 0; padding: 22px 20px calc(24px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; text-align: left; color: var(--text); box-shadow: 0 -4px 24px rgba(0,0,0,0.35);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <h2 style="font-size: 19px; font-weight: 700; margin: 0;">🎨 Цвет оформления</h2>
          <button type="button" data-close style="background: none; border: none; font-size: 22px; cursor: pointer; color: var(--muted); padding: 4px; line-height: 1;">✕</button>
        </div>
        <p class="muted small" style="margin: 0 0 18px; line-height: 1.45;">
          Выбранный цвет применяется к кнопкам, графикам раздела «Статистика» и карточке дня.
        </p>

        <div class="accent-palette-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px;">
          ${ACCENT_PRESETS.map((p) => {
            const isSelected = p.id === activeId;
            return `
              <button
                type="button"
                data-theme-id="${p.id}"
                class="accent-palette-item"
                style="display: flex; flex-direction: column; align-items: center; gap: 6px; background: transparent; border: none; padding: 8px 4px; border-radius: 14px; cursor: pointer; transition: transform 0.15s;"
              >
                <div style="
                  width: 44px;
                  height: 44px;
                  border-radius: 50%;
                  background: ${p.color};
                  display: grid;
                  place-items: center;
                  box-shadow: 0 2px 8px ${p.color}55;
                  box-sizing: border-box;
                  border: ${isSelected ? '3px solid var(--text)' : '2px solid rgba(255,255,255,0.7)'};
                  outline: ${isSelected ? `2px solid ${p.color}` : 'none'};
                  outline-offset: 2px;
                ">
                  ${isSelected ? `<span style="color: ${p.ink}; font-size: 18px; font-weight: 700;">✓</span>` : ''}
                </div>
                <span style="font-size: 12px; font-weight: ${isSelected ? '600' : '500'}; color: ${isSelected ? 'var(--text)' : 'var(--muted)'};">${escape(p.name)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <button type="button" data-close class="btn-primary" style="width: 100%; padding: 14px; font-size: 15px; font-weight: 600; border-radius: 12px;">
          Готово
        </button>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelectorAll('[data-close]').forEach((btn) => {
    btn.onclick = () => close();
  });

  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const items = sheet.querySelectorAll('[data-theme-id]');
  items.forEach((item) => {
    item.onclick = () => {
      haptic();
      activeId = item.dataset.themeId;
      setAccentTheme(activeId);
      onChanged?.(activeId);

      // Перерисовываем выделение в шторке
      items.forEach((btn) => {
        const id = btn.dataset.themeId;
        const p = ACCENT_PRESETS.find((x) => x.id === id);
        const isSel = id === activeId;
        const circle = btn.querySelector('div');
        const label = btn.querySelector('span');
        if (circle && p) {
          circle.style.border = isSel ? '3px solid var(--text)' : '2px solid rgba(255,255,255,0.7)';
          circle.style.outline = isSel ? `2px solid ${p.color}` : 'none';
          circle.innerHTML = isSel ? `<span style="color: ${p.ink}; font-size: 18px; font-weight: 700;">✓</span>` : '';
        }
        if (label) {
          label.style.fontWeight = isSel ? '600' : '500';
          label.style.color = isSel ? 'var(--text)' : 'var(--muted)';
        }
      });
    };
  });

  document.body.classList.add('sheet-open');
  document.body.append(sheet);
}
