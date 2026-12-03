import { state } from './state.js';
import { back } from './nav.js';
import { tg, bridge } from './bridge.js?v=20261007_09';

export { tg, bridge };

export const app = document.getElementById('app');

export function el(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 2600);
}

export function haptic(type = 'medium') {
  try {
    bridge.haptic(type);
  } catch (err) {
    console.warn('haptic call error:', err);
  }
}

export function legalFooter({ isAuth = false } = {}) {
  const consentHtml = isAuth
    ? `<div style="font-size: 12px; margin-bottom: 6px; color: var(--text);">
        Авторизуясь или создавая профиль, вы принимаете условия:
       </div>`
    : '';

  return el(`
    <footer class="app-legal-footer" style="margin-top: 32px; padding: 18px 10px 24px; text-align: center; border-top: 1px solid var(--border); font-size: 11.5px; color: var(--muted); line-height: 1.6;">
      ${consentHtml}
      <div style="display: flex; justify-content: center; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px;">
        <a href="/terms" target="_blank" style="color: ${isAuth ? 'var(--brand)' : 'var(--muted)'}; text-decoration: underline;">Публичная оферта</a>
        <span>·</span>
        <a href="/privacy" target="_blank" style="color: ${isAuth ? 'var(--brand)' : 'var(--muted)'}; text-decoration: underline;">Конфиденциальность</a>
        <span>·</span>
        <a href="/disclaimer" target="_blank" style="color: var(--muted); text-decoration: underline;">Ветеринарный отказ</a>
      </div>
      <div>© 2026 Сервис «Миска» · Оператор информации (ст. 10 149-ФЗ, 152-ФЗ)</div>
      <div style="font-size: 11px; opacity: 0.75; margin-top: 2px;">Информационный сервис, не заменяет консультацию ветеринарного врача.</div>
    </footer>
  `);
}

export function render(nodes, { keepScroll = false, isAuth = false } = {}) {
  // По умолчанию — прежнее поведение: новый экран открывается сверху. Для
  // перерисовки того же экрана (например, отметка кормления или смена дня
  // в ленте на «Сегодня») keepScroll сохраняет позицию: пользователь не
  // должен улетать наверх длинного плана дня из-за собственного тапа.
  const scrollY = window.scrollY;
  app.replaceChildren();
  if (state.isDev) {
    app.append(el('<div class="dev-banner">DEV-режим: вход без Telegram</div>'));
  }
  for (const node of [].concat(nodes)) {
    if (node) app.append(typeof node === 'string' ? el(node) : node);
  }
  app.append(legalFooter({ isAuth }));
  if (keepScroll) window.scrollTo(0, scrollY);
  else window.scrollTo(0, 0);
}


export function showError(error) {
  console.error('showError:', error);
  const msg = error?.message || (typeof error === 'string' ? error : JSON.stringify(error)) || 'Неизвестная ошибка';
  const stack = error?.stack ? `<pre style="text-align:left;font-size:11px;background:rgba(0,0,0,0.06);padding:8px;border-radius:6px;max-height:120px;overflow:auto;margin:10px 0;word-break:break-all;">${escape(error.stack)}</pre>` : '';
  render(el(`
    <div class="empty" style="padding: 32px 16px; text-align: center;">
      <span class="empty__emoji" style="font-size: 48px;">😿</span>
      <h2 style="margin: 12px 0 8px;">Что-то пошло не так</h2>
      <p class="muted" style="margin: 0 0 16px;">${escape(msg)}</p>
      ${stack}
      <button onclick="localStorage.clear();location.href=location.pathname+'?v='+Date.now();" class="btn-secondary btn-inline">Сбросить кэш и перезагрузить</button>
    </div>
  `));
}

// --- форматирование --------------------------------------------------------

// Небольшой безопасный Markdown renderer для ответов AI. Сначала экранируем
// весь текст, поэтому модель никогда не сможет вставить произвольный HTML.
// Поддерживаем только форматирование, которое хорошо читается в Mini App.
export function markdown(value) {
  const source = String(value ?? '').replace(/\r\n/g, '\n');
  const lines = source.split('\n');
  let html = '';
  let paragraph = [];
  let listType = null;
  let listItems = [];
  let quote = [];
  let code = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html += `<p>${inlineMarkdown(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`;
    paragraph = [];
  };
  const flushList = () => {
    if (!listType) return;
    html += `<${listType}>${listItems.map((item) => `<li>${inlineMarkdown(item)}</li>`).join('')}</${listType}>`;
    listType = null;
    listItems = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    html += `<blockquote>${quote.map((line) => inlineMarkdown(line)).join('<br>')}</blockquote>`;
    quote = [];
  };

  for (const rawLine of lines) {
    if (code !== null) {
      if (/^```\s*$/.test(rawLine)) {
        html += `<pre><code>${escape(code.join('\n'))}</code></pre>`;
        code = null;
      } else {
        code.push(rawLine);
      }
      continue;
    }
    if (/^```/.test(rawLine)) {
      flushParagraph(); flushList(); flushQuote();
      code = [];
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(rawLine);
    if (heading) {
      flushParagraph(); flushList(); flushQuote();
      const level = Math.min(heading[1].length + 2, 4);
      html += `<h${level}>${inlineMarkdown(heading[2])}</h${level}>`;
      continue;
    }
    const bullet = /^[-*]\s+(.+)$/.exec(rawLine);
    if (bullet) {
      flushParagraph(); flushQuote();
      if (listType !== 'ul') { flushList(); listType = 'ul'; }
      listItems.push(bullet[1]);
      continue;
    }
    const ordered = /^\d+[.)]\s+(.+)$/.exec(rawLine);
    if (ordered) {
      flushParagraph(); flushQuote();
      if (listType !== 'ol') { flushList(); listType = 'ol'; }
      listItems.push(ordered[1]);
      continue;
    }
    const quoted = /^>\s?(.*)$/.exec(rawLine);
    if (quoted) {
      flushParagraph(); flushList();
      quote.push(quoted[1]);
      continue;
    }
    if (!rawLine.trim()) {
      flushParagraph(); flushList(); flushQuote();
      continue;
    }
    flushList();
    flushQuote();
    paragraph.push(rawLine);
  }

  flushParagraph();
  flushList();
  flushQuote();
  if (code !== null) html += `<pre><code>${escape(code.join('\n'))}</code></pre>`;
  return html || '<p></p>';
}

function inlineMarkdown(value) {
  let text = escape(value);
  text = text.replace(/\`([^\`\n]+)\`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
  return text;
}

export const num = (value) => {
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return String(value ?? '');
  return String(Number(parsed.toFixed(2)));
};

// withTitle подписывает корм — нужно только когда кормов в этом приёме
// больше одного, иначе непонятно, какой из них давать.
export function portionText(portion, withTitle = false) {
  const units = portion.units && Number(portion.units) > 0
    ? ` <span class="portion__units">≈${num(portion.units)} ${unitWord(portion)}</span>`
    : '';
  const title = withTitle ? ` <span class="portion__title">— ${escape(portion.food_title)}</span>` : '';
  return `<span class="portion__grams">${num(portion.grams)} г</span>${units}${title}`;
}

export function unitWord(portion) {
  if (portion.food_type === 'wet') return Number(portion.units) === 1 ? 'пауч' : 'пауча';
  if (portion.food_type === 'raw') return 'порции';
  return 'уп.';
}

export function formatDate(iso) {
  if (!iso) return '';
  if (iso instanceof Date) {
    const d = String(iso.getDate()).padStart(2, '0');
    const m = String(iso.getMonth() + 1).padStart(2, '0');
    const y = iso.getFullYear();
    return `${d}.${m}.${y}`;
  }
  const str = String(iso).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    return `${d}.${m}.${y}`;
  }
  const dt = new Date(str);
  if (!isNaN(dt.getTime())) {
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const y = dt.getFullYear();
    return `${d}.${m}.${y}`;
  }
  return str;
}

export function confirmAction(message, options = {}) {
  const opts = typeof options === 'string' ? { title: options } : (options || {});
  const title = opts.title || 'Подтверждение';
  const confirmText = opts.confirmText || 'Подтвердить';
  const cancelText = opts.cancelText || 'Отмена';
  const destructive = opts.destructive !== false;

  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (resolved) return;
      resolved = true;
      document.body.classList.remove('sheet-open');
      sheet.remove();
      resolve(val);
    };

    const sheet = el(`
      <div class="sheet" style="z-index: 10000; position: fixed; inset: 0;">
        <div class="sheet__card" style="position: relative; z-index: 10001;">
          <p class="sheet__title" style="font-size: 17px; font-weight: 700; margin: 0 0 6px;">${escape(title)}</p>
          <p class="muted" style="margin: 0 0 16px; font-size: 14px; line-height: 1.45;">${escape(message)}</p>
          <button type="button" class="btn ${destructive ? 'danger' : 'btn-primary'}" data-confirm style="width: 100%; padding: 13px; font-size: 15px; font-weight: 600; border-radius: 12px; margin-bottom: 8px; ${destructive ? 'background: var(--danger, #ef4444); color: #fff; border: none;' : ''}">
            ${escape(confirmText)}
          </button>
          <button type="button" class="btn btn-inline" data-cancel style="width: 100%; padding: 11px; font-size: 14px; color: var(--muted); border-radius: 10px; background: transparent; border: none; cursor: pointer;">
            ${escape(cancelText)}
          </button>
        </div>
      </div>
    `);

    sheet.addEventListener('touchmove', (event) => {
      if (!event.target.closest('.sheet__card')) {
        event.preventDefault();
      }
    }, { passive: false });

    const confirmBtn = sheet.querySelector('[data-confirm]');
    const cancelBtn = sheet.querySelector('[data-cancel]');

    if (confirmBtn) {
      confirmBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        haptic('medium');
        finish(true);
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        haptic('light');
        finish(false);
      });
    }

    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) {
        haptic('light');
        finish(false);
      }
    });

    const onKey = (e) => {
      if (e.key === 'Escape') {
        window.removeEventListener('keydown', onKey);
        finish(false);
      }
    };
    window.addEventListener('keydown', onKey);

    document.body.classList.add('sheet-open');
    (document.getElementById('app') || document.body).append(sheet);
  });
}

export function backLink() {
  const link = el('<button class="back-link">← Назад</button>');
  link.onclick = () => back();
  return link;
}

export function wireChoices(root) {
  for (const group of root.querySelectorAll('[data-choice]')) {
    group.onclick = (event) => {
      const button = event.target.closest('.choice');
      if (!button) return;
      for (const item of group.querySelectorAll('.choice')) {
        item.setAttribute('aria-pressed', String(item === button));
      }
      haptic('soft');
    };
  }
}

export function choiceValue(root, name) {
  const selected = root.querySelector(`[data-choice="${name}"] [aria-pressed="true"]`);
  return selected?.dataset.value ?? null;
}
