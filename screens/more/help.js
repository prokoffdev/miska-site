import { el, render, backLink, tg, escape } from '../../ui.js';
import { go } from '../../nav.js';
import { row, groupList } from '../../components/rows.js';

function openTelegram(username) {
  const url = `https://t.me/${encodeURIComponent(username)}`;
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

function openExternal(url) {
  if (tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

export async function screenHelp(info) {
  const rows = [row({ icon: '📖', title: 'Как пользоваться МИСКА', onClick: () => go(() => screenHowTo()) })];
  if (info?.support_username) {
    rows.push(
      row({ icon: '💬', title: 'Задать вопрос', onClick: () => openTelegram(info.support_username) }),
      row({ icon: '🐞', title: 'Сообщить о проблеме', onClick: () => openTelegram(info.support_username) }),
    );
  }
  rows.push(row({ icon: 'ℹ️', title: 'О приложении', onClick: () => go(() => screenAbout(info)) }));
  render([backLink(), el('<h1>Помощь</h1>'), groupList(rows)]);
}

export async function screenHowTo() {
  const sections = [
    {
      title: '📱 Основные разделы',
      items: [
        {
          icon: '☀️',
          name: 'Сегодня',
          desc: 'Главный экран дня: ближайшие кормления с таймером, статус воды, вес и оперативные подсказки заботы.',
        },
        {
          icon: '🐾',
          name: 'Питомец',
          desc: 'Профиль любимца: суточный рацион, порции, график кормлений, отметки лакомств и AI-помощник.',
        },
        {
          icon: '📊',
          name: 'Статистика',
          desc: 'Наглядные графики за неделю или месяц: регулярность кормлений, выпитая вода и динамика веса.',
        },
      ],
    },
    {
      title: '🩺 Здоровье и контроль',
      items: [
        {
          icon: '📋',
          name: 'Анализ питомца',
          tag: '14 или 30 дней',
          desc: 'Глубокая оценка рациона, гидратации и веса с медицинскими рекомендациями. Кнопка во вкладке «Статистика» или команда /analyze в боте.',
        },
        {
          icon: '🩺',
          name: 'Отчёт для ветеринара',
          badge: 'Premium',
          desc: 'Готовый сводный PDF-отчёт с графиками и таблица CSV за 30 дней отправляются прямо в чат с ботом по кнопке или команде /export.',
        },
      ],
    },
    {
      title: '⚙️ Удобство и совместный уход',
      items: [
        {
          icon: '🔔',
          name: 'Умные уведомления',
          desc: 'Напоминания перед кормлением (за 5–15 минут), утренние и вечерние сводки, тихие часы для спокойного сна.',
        },
        {
          icon: '👨‍👩‍👧',
          name: 'Семейный доступ',
          badge: 'Family',
          desc: 'Ведите заботу вместе: кормления, вода и вес синхронизируются у всех членов семьи в реальном времени.',
        },
        {
          icon: '💬',
          name: 'Бот в Telegram',
          desc: 'Быстрые отметки кнопками прямо в чате без входа в приложение и полезные подсказки от ассистента.',
        },
      ],
    },
  ];

  const content = [];
  for (const section of sections) {
    content.push(el(`<p class="group-title">${escape(section.title)}</p>`));
    const card = el('<div class="card howto-card"></div>');
    for (const item of section.items) {
      const tagHtml = item.badge
        ? `<span class="badge ${item.badge === 'Family' ? 'badge--family' : ''}">${escape(item.badge)}</span>`
        : item.tag
        ? `<span class="badge badge--muted">${escape(item.tag)}</span>`
        : '';
      card.append(el(`
        <div class="howto-item">
          <div class="howto-item__icon">${item.icon}</div>
          <div class="howto-item__body">
            <div class="howto-item__header">
              <span class="howto-item__title">${escape(item.name)}</span>
              ${tagHtml}
            </div>
            <p class="howto-item__desc">${escape(item.desc)}</p>
          </div>
        </div>
      `));
    }
    content.push(card);
  }

  render([backLink(), el('<h1>Как пользоваться</h1>'), ...content]);
}

export async function screenAbout(info) {
  const hero = el(`
    <div class="about-hero">
      <img src="/logo.png?v=20260927_10" alt="MISKA" width="96" height="96" style="display: block; margin: 0 auto 12px; filter: drop-shadow(0 6px 16px rgba(0,0,0,0.18));">
      <div class="about-hero__name">MISKA</div>
      <div class="about-hero__desc">Умный помощник по уходу и заботе о питомцах</div>
      <span class="badge">Версия ${escape(info?.version || '1.0.0')}</span>
    </div>
  `);

  const missionCard = el(`
    <div class="card" style="line-height: 1.5; font-size: 14px;">
      <p style="margin: 0;"><strong>МИСКА</strong> помогает держать здоровье и режим питомца под контролем: рассчитывает рацион, напоминает о кормлениях, следит за водой и весом и готовит аналитику для вас и ветеринара.</p>
    </div>
  `);

  const featuresCard = el(`
    <div class="card" style="padding: 4px 16px;">
      <div class="about-feature">
        <span class="about-feature__icon">🍽️</span>
        <div class="about-feature__body">
          <div class="about-feature__title">Точный рацион и порции</div>
          <p class="about-feature__desc">Индивидуальный расчёт калорийности и граммов на основе возраста, веса и активности.</p>
        </div>
      </div>
      <div class="about-feature">
        <span class="about-feature__icon">⏰</span>
        <div class="about-feature__body">
          <div class="about-feature__title">Умные напоминания</div>
          <p class="about-feature__desc">Предупреждения перед кормлением (за 5–15 мин), утренние и вечерние сводки, тихие часы.</p>
        </div>
      </div>
      <div class="about-feature">
        <span class="about-feature__icon">💧</span>
        <div class="about-feature__body">
          <div class="about-feature__title">Контроль воды и лакомств</div>
          <p class="about-feature__desc">Учёт гидратации и калорий от лакомств, чтобы рацион оставался сбалансированным.</p>
        </div>
      </div>
      <div class="about-feature">
        <span class="about-feature__icon">🩺</span>
        <div class="about-feature__body">
          <div class="about-feature__title">Аналитика для ветеринара</div>
          <p class="about-feature__desc">Отслеживание трендов веса и готовые PDF/CSV отчёты с графиками для врача.</p>
        </div>
      </div>
      <div class="about-feature">
        <span class="about-feature__icon">👨‍👩‍👧</span>
        <div class="about-feature__body">
          <div class="about-feature__title">Забота всей семьёй</div>
          <p class="about-feature__desc">Синхронизация кормлений и отметок между всеми членами семьи в реальном времени.</p>
        </div>
      </div>
    </div>
  `);

  const links = [];
  if (info?.support_username) {
    links.push(row({
      icon: '💬',
      title: 'Поддержка и отзывы',
      value: `@${info.support_username}`,
      onClick: () => openTelegram(info.support_username),
    }));
  }
  links.push(row({
    icon: '🔒',
    title: 'Политика конфиденциальности',
    onClick: () => openExternal(info?.privacy_url || '/privacy'),
  }));
  links.push(row({
    icon: '📜',
    title: 'Публичная оферта',
    onClick: () => openExternal(info?.terms_url || '/terms'),
  }));
  links.push(row({
    icon: '🩺',
    title: 'Ветеринарный отказ (Disclaimer)',
    onClick: () => openExternal('/disclaimer'),
  }));

  const linksGroup = links.length ? groupList(links) : null;

  const footer = el(`
    <div class="about-footer">
      <p style="margin: 0 0 4px;">Сделано с любовью и заботой о питомцах 🐾</p>
      <span class="muted tiny">© 2026 MISKA</span>
    </div>
  `);

  render([
    backLink(),
    hero,
    missionCard,
    el('<p class="group-title">Ключевые возможности</p>'),
    featuresCard,
    linksGroup ? el('<p class="group-title">Ссылки и поддержка</p>') : null,
    linksGroup,
    footer,
  ].filter(Boolean));
}
