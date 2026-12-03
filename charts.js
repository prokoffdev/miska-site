import { el, escape, num } from './ui.js';

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function svgNode(name, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

export function rangeButtons(options, value, onChange) {
  const root = el('<div class="chart-range" role="group" aria-label="Период"></div>');
  for (const option of options) {
    const button = el(`<button type="button" class="chart-range__btn" aria-pressed="${String(option.value === value)}">${escape(option.label)}</button>`);
    button.onclick = () => {
      if (option.value === value) return;
      root.querySelectorAll('button').forEach((item) => item.setAttribute('aria-pressed', 'false'));
      button.setAttribute('aria-pressed', 'true');
      onChange(option.value);
    };
    root.append(button);
  }
  return root;
}

export function lineChart({ points, unit = '', target = null, ariaLabel = 'График', onSelect = null }) {
  const normalized = (points || [])
    .map((point) => ({
      label: String(point.label || ''),
      rawLabel: String(point.rawLabel || point.label || ''),
      value: finite(point.value),
    }))
    .filter((point) => point.value !== null);
  if (!normalized.length) return null;
  const safePoints = normalized.slice(-90);
  const width = 360;
  const height = 180;
  const pad = { left: 24, right: 12, top: 18, bottom: 34 };
  const values = safePoints.map((point) => point.value);
  const targetValue = finite(target);
  const all = targetValue === null ? values : [...values, targetValue];
  const rawMin = Math.min(...all);
  const rawMax = Math.max(...all);
  const spread = Math.max(rawMax - rawMin, 0.1);
  const min = rawMin - spread * 0.16;
  const max = rawMax + spread * 0.16;
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const x = (i) => safePoints.length === 1
    ? pad.left + innerWidth / 2
    : pad.left + (i * innerWidth) / (safePoints.length - 1);
  const y = (value) => pad.top + ((max - value) * innerHeight) / (max - min);

  // Не класс .chart: он занят маленьким графиком на фото-карточке
  // (фиксированная высота 140px), и с ним подписи налезали на линию.
  const host = el('<div class="line-chart chart--interactive"></div>');
  const svg = svgNode('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': ariaLabel,
    preserveAspectRatio: 'none',
  });
  const title = svgNode('title');
  title.textContent = ariaLabel;
  svg.append(title);

  for (let i = 0; i < 3; i += 1) {
    const gy = pad.top + (i * innerHeight) / 2;
    svg.append(svgNode('line', {
      x1: pad.left, y1: gy, x2: width - pad.right, y2: gy,
      class: 'chart__grid-line',
    }));
  }

  if (targetValue !== null && targetValue >= min && targetValue <= max) {
    svg.append(svgNode('line', {
      x1: pad.left, y1: y(targetValue), x2: width - pad.right, y2: y(targetValue),
      class: 'chart__target-line',
    }));
  }

  const linePoints = safePoints.map((point, i) => `${x(i)},${y(point.value)}`);
  // Мягкая заливка под линией: одна тонкая линия на тёмной карточке
  // терялась и читалась как сбой, а не как динамика.
  if (safePoints.length > 1) {
    svg.append(svgNode('polygon', {
      points: `${linePoints.join(' ')} ${x(safePoints.length - 1)},${height - pad.bottom} ${x(0)},${height - pad.bottom}`,
      class: 'chart__series-area',
    }));
  }
  const polyline = svgNode('polyline', {
    points: linePoints.join(' '),
    class: 'chart__series-line',
    fill: 'none',
  });
  svg.append(polyline);
  if (safePoints.length <= 31) {
    safePoints.forEach((point, i) => {
      svg.append(svgNode('circle', { cx: x(i), cy: y(point.value), r: 3, class: 'chart__series-dot' }));
    });
  }

  const hitArea = svgNode('rect', {
    x: pad.left, y: pad.top, width: innerWidth, height: innerHeight,
    fill: 'transparent',
    class: 'chart__hit-area',
  });
  svg.append(hitArea);

  const tip = svgNode('g', { class: 'chart__tip', 'aria-hidden': 'true' });
  const tipLine = svgNode('line', { class: 'chart__tip-line' });
  const tipBg = svgNode('rect', { class: 'chart__tip-bg', width: 92, height: 38, rx: 7 });
  const tipText = svgNode('text', { class: 'chart__tip-text' });
  const tipValue = svgNode('text', { class: 'chart__tip-value' });
  const tipDot = svgNode('circle', { class: 'chart__tip-dot', r: 4.5 });
  tip.append(tipLine, tipBg, tipText, tipValue, tipDot);
  svg.append(tip);

  function show(index) {
    const safeIndex = Math.min(safePoints.length - 1, Math.max(0, index));
    const point = safePoints[safeIndex];
    const px = x(safeIndex);
    const py = y(point.value);
    tipLine.setAttribute('x1', px);
    tipLine.setAttribute('x2', px);
    tipLine.setAttribute('y1', pad.top);
    tipLine.setAttribute('y2', height - pad.bottom);
    tipDot.setAttribute('cx', px);
    tipDot.setAttribute('cy', py);
    const boxX = Math.min(Math.max(px - 46, pad.left), width - pad.right - 92);
    const boxY = Math.max(py - 50, 2);
    tipBg.setAttribute('x', boxX);
    tipBg.setAttribute('y', boxY);
    tipText.setAttribute('x', boxX + 46);
    tipText.setAttribute('y', boxY + 15);
    tipText.textContent = point.label;
    tipValue.setAttribute('x', boxX + 46);
    tipValue.setAttribute('y', boxY + 30);
    tipValue.textContent = `${num(point.value)} ${unit}`.trim();
    tip.classList.add('chart__tip--visible');
    if (onSelect) onSelect({ ...point, index: safeIndex });
  }

  function indexFromEvent(event) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return 0;
    const localX = ((event.clientX - rect.left) / rect.width) * width;
    return Math.round(((localX - pad.left) / innerWidth) * (safePoints.length - 1));
  }

  const handler = (event) => show(indexFromEvent(event));
  hitArea.addEventListener('pointerdown', handler);
  hitArea.addEventListener('pointermove', handler);
  hitArea.addEventListener('pointerleave', () => tip.classList.remove('chart__tip--visible'));
  hitArea.addEventListener('click', handler);

  const labels = el(`
    <div class="chart__labels">
      <span>${escape(safePoints[0].label)}</span>
      <strong>${num(safePoints.at(-1).value)} ${escape(unit)}</strong>
      <span>${escape(safePoints.at(-1).label)}</span>
    </div>
  `);
  host.append(svg, labels);
  return host;
}

export function barChart({ bars, unit = '', ariaLabel = 'График', onSelect = null }) {
  const normalized = (bars || [])
    .map((bar) => ({
      label: String(bar.label || ''),
      rawLabel: String(bar.rawLabel || bar.label || ''),
      value: Math.max(0, finite(bar.value) ?? 0),
    }))
    .slice(-90);
  if (!normalized.length) return null;

  const max = Math.max(...normalized.map((bar) => bar.value), 1);
  // За 30 и 90 дней все столбцы должны уместиться в ширину экрана: прокрутка
  // вбок на телефоне не работала (жест забирала страница), и было видно
  // только первые, пустые дни. Плотный график — без чисел над столбцами и с
  // подписью примерно раз в неделю; значение дня — по нажатию.
  const dense = normalized.length > 14;
  const labelEvery = dense ? Math.ceil(normalized.length / 7) : 1;
  const host = el(`<div class="chart-bars chart--interactive${dense ? ' chart-bars--dense' : ''}${normalized.length > 45 ? ' chart-bars--tight' : ''}" role="img"></div>`);
  host.setAttribute('aria-label', ariaLabel);
  const axis = [];
  for (const [index, bar] of normalized.entries()) {
    const column = el('<button type="button" class="chart-bars__column"></button>');
    column.setAttribute('aria-label', `${bar.label}: ${num(bar.value)} ${unit}`.trim());
    if (dense) {
      // Подписи дат — отдельной осью под графиком: внутри столбца шириной
      // в пару пикселей текст не даёт ему сжаться и раздвигает страницу.
      if ((normalized.length - 1 - index) % labelEvery === 0) axis.push(bar.label);
      column.innerHTML = `
        <span class="chart-bars__track"><span class="chart-bars__fill" style="height:${bar.value > 0 ? Math.max(7, (bar.value / max) * 100) : 0}%"></span></span>
      `;
    } else {
      column.innerHTML = `
        <span class="chart-bars__value">${escape(num(bar.value))}</span>
        <span class="chart-bars__track"><span class="chart-bars__fill" style="height:${bar.value > 0 ? Math.max(7, (bar.value / max) * 100) : 0}%"></span></span>
        <span class="chart-bars__label">${escape(bar.label)}</span>
      `;
    }
    column.onclick = () => onSelect?.({ ...bar, index });
    host.append(column);
  }
  if (!dense) return host;
  const wrap = el('<div class="chart-bars-wrap"></div>');
  const axisRow = el('<div class="chart-bars__axis" aria-hidden="true"></div>');
  for (const label of axis) axisRow.append(el(`<span>${escape(label)}</span>`));
  wrap.append(host, axisRow);
  return wrap;
}
