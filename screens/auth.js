/*
  Экран-лендинг и вход для веб-версии / внешних посетителей.
*/

import { el, toast, showError, haptic } from '../ui.js';
import { bridge } from '../bridge.js';
import { isStaticOnlyMode } from '../api.js';

export function screenWebAuth({ onSuccess }) {
  let evictedNotice = '';
  try {
    if (localStorage.getItem('miska_logout_reason') === 'evicted') {
      localStorage.removeItem('miska_logout_reason');
      evictedNotice = `
        <div class="card" style="padding: 14px 16px; margin-bottom: 20px; background: color-mix(in srgb, #f59e0b 12%, transparent); border: 1.5px solid #f59e0b; border-radius: 12px; text-align: left;">
          <div style="display: flex; gap: 10px; align-items: flex-start;">
            <span style="font-size: 20px; line-height: 1;">⚠️</span>
            <div>
              <strong style="display: block; font-size: 14px; color: var(--text);">Выполнен вход на другом устройстве</strong>
              <span style="display: block; font-size: 13px; color: var(--muted); margin-top: 3px; line-height: 1.4;">
                На бесплатном тарифе доступно 1 активное устройство. Сеанс на этом устройстве был завершён для безопасности. В Premium доступно до 3 устройств одновременно.
              </span>
            </div>
          </div>
        </div>
      `;
    }
  } catch (_) {}

  const root = el(`
    <div class="landing-wrap">
      <div class="landing-bg-glow"></div>
      ${evictedNotice}

      <!-- 1. Навбар (Sticky Header) -->
      <header class="landing-nav">
        <a href="./" class="landing-nav__brand">
          <img src="./logo.png" alt="Миска" class="landing-nav__logo">
          <span class="landing-nav__title">МИСКА</span>
          <span class="landing-nav__version">v2.4</span>
        </a>

        <nav class="landing-nav__links">
          <a href="#pet-dock" class="landing-nav__link">Кокпит питомца</a>
          <a href="#calculator" class="landing-nav__link">Калькулятор RER</a>
          <a href="#features" class="landing-nav__link">Возможности</a>
          <a href="#tech" class="landing-nav__link">Стек и надежность</a>
        </nav>

        <div class="landing-nav__actions">
          <a href="#auth-section" id="nav-btn-login" class="landing-btn-login-nav">Войти</a>
          <a href="https://t.me/miska_polna_bot?start=web" target="_blank" class="landing-btn-tg-nav">
            <span>✈️ Открыть бота</span>
          </a>
        </div>
      </header>

      <!-- 2. Hero Section -->
      <section class="landing-hero" id="hero">
        <div class="landing-hero__badge">
          <span>✨</span>
          <span>Умная экосистема заботы // Telegram Mini App & Web</span>
        </div>
        <h1>
          Забота о питомце, которую <br>
          <span class="text-accent">невозможно забыть</span>
        </h1>
        <p>
          Научный расчёт рациона по нормам WSAVA, автоконтроль запасов корма, мониторинг поилок и синхронизация всей семьи без повторных кормлений прямо в мессенджере.
        </p>

        <!-- CTA Buttons -->
        <div class="landing-cta">
          <a href="https://t.me/miska_polna_bot?start=web" target="_blank" class="landing-btn-primary">
            <span>💬 Запустить в Telegram</span>
            <span>→</span>
          </a>
          <a href="https://max.ru/se14492277_1_bot" target="_blank" class="landing-btn-secondary">
            <span>💬 Запустить в МАКС</span>
          </a>
          <a href="#auth-section" class="landing-btn-secondary">
            <span>🌐 Веб-версия</span>
          </a>
        </div>

        <div class="landing-hero__pills">
          <span>🚀 Без установки из App Store</span>
          <span>•</span>
          <span>👨‍👩‍👧 Семейный синхрон 0.1с</span>
          <span>•</span>
          <span>📦 Автопрогноз запасов</span>
          <span>•</span>
          <span>100% бесплатно для старта</span>
        </div>
      </section>

      <!-- 3. Интерактивный Pet Dock (Cockpit с видео) -->
      <section class="pet-dock" id="pet-dock">
        <div class="pet-dock__topbar">
          <div class="pet-dock__system-tag">
            <span class="pet-dock__pulse-dot"></span>
            <span>PET CARE COCKPIT // LIVE TELEMETRY</span>
          </div>
          <span class="pet-dock__mode-badge">AI РЕЖИМ: АКТИВЕН</span>
        </div>

        <div class="pet-dock__grid">
          <!-- Левая колонка: Телеметрия и вкладки -->
          <div class="pet-dock__telemetry">
            <div class="pet-dock__profile">
              <div class="pet-dock__profile-info">
                <div class="pet-dock__avatar-box">🐱</div>
                <div>
                  <span class="pet-dock__profile-name">Ваш Питомец</span>
                  <span class="pet-dock__profile-desc">Шотландский вислоухий · 4.8 кг</span>
                </div>
              </div>
              <div class="pet-dock__streak-pill">
                <span>🔥</span>
                <span>Ритм 7 дней</span>
              </div>
            </div>

            <!-- Вкладки телеметрии -->
            <div class="pet-dock__tabs">
              <button type="button" class="pet-dock__tab active" id="dock-tab-ration">🥣 Рацион</button>
              <button type="button" class="pet-dock__tab" id="dock-tab-stock">📦 Запас</button>
              <button type="button" class="pet-dock__tab" id="dock-tab-water">💧 Поилка</button>
              <button type="button" class="pet-dock__tab" id="dock-tab-health">🩺 Здоровье</button>
            </div>

            <!-- Контент 1: Рацион -->
            <div class="pet-dock__tab-content" id="dock-pane-ration">
              <div class="dock-metric-row">
                <span class="dock-metric-label">Суточная норма (RER/DER):</span>
                <span class="dock-metric-val">54 г / 225 ккал</span>
              </div>
              <div class="dock-progress-bar">
                <div class="dock-progress-fill" id="dock-ration-progress" style="width: 50%; background: linear-gradient(90deg, #3b82f6, #10b981);"></div>
              </div>
              <div class="dock-schedule-list">
                <div class="dock-schedule-item" style="background: rgba(16, 185, 129, 0.12);">
                  <span>🌅 08:30 · Завтрак (27 г)</span>
                  <span style="color: #10b981; font-weight: 700;">✓ Покормлен</span>
                </div>
                <div class="dock-schedule-item" id="dock-dinner-row" style="background: rgba(59, 130, 246, 0.12);">
                  <span>🌙 19:30 · Ужин (27 г)</span>
                  <span id="dock-dinner-status" style="color: #60a5fa; font-weight: 700;">⏳ Ждёт кормления</span>
                </div>
              </div>
            </div>

            <!-- Контент 2: Запас корма -->
            <div class="pet-dock__tab-content" id="dock-pane-stock" style="display: none;">
              <div class="dock-metric-row">
                <span class="dock-metric-label">Корм в миске:</span>
                <span class="dock-metric-val">AlphaPet Superpremium</span>
              </div>
              <div class="dock-metric-row">
                <span class="dock-metric-label">Остаток в пачке:</span>
                <span class="dock-metric-val" style="color: #10b981;">~5.6 кг из 6 кг (~14 дн.)</span>
              </div>
              <div class="dock-progress-bar">
                <div class="dock-progress-fill" style="width: 82%; background: linear-gradient(90deg, #f59e0b, #10b981);"></div>
              </div>
              <p class="muted small" style="margin: 0; font-size: 12.5px; line-height: 1.45;">
                Миска автоматически списывает порции при каждом кормлении и пришлёт уведомление с кнопкой заказа на Ozon/WB за 4 дня до окончания.
              </p>
            </div>

            <!-- Контент 3: Поилка -->
            <div class="pet-dock__tab-content" id="dock-pane-water" style="display: none;">
              <div class="dock-metric-row">
                <span class="dock-metric-label">Питьевой фонтанчик:</span>
                <span class="dock-metric-val">Xiaomi Smart Fountain (2.5 л)</span>
              </div>
              <div class="dock-metric-row">
                <span class="dock-metric-label">Суточный расход:</span>
                <span class="dock-metric-val">~215 мл / день (норма выполнена)</span>
              </div>
              <div class="dock-progress-bar">
                <div class="dock-progress-fill" id="dock-water-fill" style="width: 75%; background: linear-gradient(90deg, #3b82f6, #06b6d4);"></div>
              </div>
              <div class="dock-schedule-item" style="background: rgba(6, 182, 212, 0.1);">
                <span>Фильтр очистки воды</span>
                <span style="color: #06b6d4; font-weight: 700;">Ресурс: ещё 18 дней</span>
              </div>
            </div>

            <!-- Контент 4: Здоровье -->
            <div class="pet-dock__tab-content" id="dock-pane-health" style="display: none;">
              <div class="dock-schedule-list">
                <div class="dock-schedule-item" style="background: rgba(16, 185, 129, 0.1);">
                  <span>🛡 Обработка от клещей / капли</span>
                  <span style="color: #10b981; font-weight: 700;">✓ 12 дней назад</span>
                </div>
                <div class="dock-schedule-item" style="background: rgba(245, 158, 11, 0.1);">
                  <span>💉 Плановая вакцинация Nobivac</span>
                  <span style="color: #f59e0b; font-weight: 700;">Через 45 дней</span>
                </div>
                <div class="dock-schedule-item" style="background: rgba(139, 92, 246, 0.1);">
                  <span>💊 Омега-3 для шерсти</span>
                  <span style="color: #a78bfa; font-weight: 700;">Каждый вечер · 1 капсула</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Правая колонка: Видео и Интерактивные кнопки -->
          <div class="pet-dock__visual">
            <div class="pet-dock__video-frame">
              <video class="pet-dock__video" autoplay loop muted playsinline webkit-playsinline preload="auto" disablepictureinpicture src="./pet-dock.mp4" poster="./pet-poster.jpg"></video>
            </div>

            <!-- Реплика питомца -->
            <div class="pet-dock__bubble" id="pet-dock-bubble">
              🐾 Муррр! Жду вечернюю порцию корма. Нажми «Покормить», чтобы отметить ужин!
            </div>

            <!-- Интерактивные триггеры -->
            <div class="pet-dock__actions">
              <button type="button" class="pet-dock__action-btn" id="dock-btn-feed">
                <span class="pet-dock__action-icon">🥣</span>
                <span>Покормить</span>
              </button>
              <button type="button" class="pet-dock__action-btn" id="dock-btn-water">
                <span class="pet-dock__action-icon">💧</span>
                <span>Вода</span>
              </button>
              <button type="button" class="pet-dock__action-btn" id="dock-btn-pet">
                <span class="pet-dock__action-icon">🐾</span>
                <span>Погладить</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 4. Интерактивный калькулятор норм WSAVA -->
      <section class="landing-calc-section" id="calculator">
        <div class="landing-calc__head">
          <h2>🧮 Интерактивный калькулятор рациона</h2>
          <p>Рассчитайте точную суточную калорийность (RER/DER) по международным стандартам ветеринарной диетологии WSAVA и FEDIAF.</p>
        </div>

        <div class="landing-calc__grid">
          <!-- Левая колонка параметров -->
          <div class="landing-calc__inputs">
            <div class="calc-control-group">
              <label>Вид питомца</label>
              <div class="calc-toggle-species">
                <button type="button" class="calc-species-btn active" id="calc-species-cat">🐱 Кошка</button>
                <button type="button" class="calc-species-btn" id="calc-species-dog">🐶 Собака</button>
              </div>
            </div>

            <div class="calc-control-group">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <label style="margin:0;">Текущий вес питомца</label>
                <span class="calc-weight-badge" id="calc-weight-label">4.5 кг</span>
              </div>
              <div class="calc-slider-wrap">
                <input type="range" id="calc-weight-slider" min="1" max="40" step="0.5" value="4.5">
              </div>
            </div>

            <div class="calc-control-group">
              <label>Образ жизни и активность</label>
              <div class="calc-activity-pills" id="calc-activity-pills">
                <button type="button" class="calc-activity-btn active" data-factor="1.2">Домашний / Кастрирован</button>
                <button type="button" class="calc-activity-btn" data-factor="1.4">Активный / Молодой</button>
                <button type="button" class="calc-activity-btn" data-factor="1.0">Снижение веса</button>
                <button type="button" class="calc-activity-btn" data-factor="1.8">Растущий котёнок/щенок</button>
              </div>
            </div>
          </div>

          <!-- Правая колонка результата -->
          <div class="landing-calc__result-box">
            <div>
              <div class="calc-result-title">Научный расчёт суточной нормы</div>
              <div class="calc-calories-num" id="calc-kcal-val">228</div>
              <div class="calc-calories-unit">ккал / сутки для поддержания идеальной кондиции</div>

              <div class="calc-portions-grid">
                <div class="calc-portion-card">
                  <strong id="calc-kibble-val">~57 г</strong>
                  <span>Сухого корма (380 ккал/100г)</span>
                </div>
                <div class="calc-portion-card">
                  <strong id="calc-mixed-val">1 пауч + 29 г</strong>
                  <span>Смешанный рацион (пауч + сухой)</span>
                </div>
              </div>
            </div>

            <a href="https://t.me/miska_polna_bot?start=calc" target="_blank" class="landing-btn-primary" style="width:100%; box-sizing:border-box; text-align:center; padding:12px; font-size:14.5px;">
              <span>Зафиксировать рацион в боте</span>
              <span>→</span>
            </a>
          </div>
        </div>
      </section>

      <!-- 5. 6 Ключевых преимуществ (Glass Cards) -->
      <section class="landing-features-section" id="features">
        <h2 class="landing-section-title">Всё для долгой и счастливой жизни любимца</h2>
        <p class="landing-section-subtitle">Миска объединяет физиологические стандарты питания, рутину ухода и удобство современных мессенджеров.</p>

        <div class="landing-features-grid">
          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">⚖️</div>
            <h3>Научный баланс калорий</h3>
            <p>Расчёт индивидуальной потребности (RER/DER) с учётом возраста, породы, кастрации и BCS. Точные доли при смешанном питании.</p>
            <span class="landing-feature-card__badge">Стандарты WSAVA</span>
          </div>

          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">📦</div>
            <h3>Автопрогноз запасов корма</h3>
            <p>Система знает расход и вес пачки. Напомнит заказать корм за несколько дней до конца и предложит быстрый заказ на Ozon/WB.</p>
            <span class="landing-feature-card__badge">Zero-waste уход</span>
          </div>

          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">💧</div>
            <h3>Умная гидратация & поилки</h3>
            <p>Мониторинг выпитой воды. Поддержка автопоилок и фонтанчиков с автоматическим расчётом на нескольких питомцев в доме.</p>
            <span class="landing-feature-card__badge">Защита почек</span>
          </div>

          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">🗓</div>
            <h3>Вет-календарь и лекарства</h3>
            <p>Прививки, обработки от паразитов и курсы таблеток, встроенные прямо в чек-лист дня с фиксацией дозировок и пропусков.</p>
            <span class="landing-feature-card__badge">Экспорт врачу</span>
          </div>

          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">👨‍👩‍👧</div>
            <h3>Семейная синхронизация</h3>
            <p>Вся семья видит статус миски в реальном времени. Никаких двойных порций и споров «кто сегодня кормил собаку».</p>
            <span class="landing-feature-card__badge">Режим Pet-Sitting</span>
          </div>

          <div class="landing-feature-card">
            <div class="landing-feature-card__icon-box">🧠</div>
            <h3>Контекстный AI-ассистент</h3>
            <p>ИИ-советник по уходу и поведению, который знает историю веса, рацион и особенности здоровья конкретно вашего питомца.</p>
            <span class="landing-feature-card__badge">Offline Ready</span>
          </div>
        </div>
      </section>

      <!-- 6. Технологический стек (Для портфолио) -->
      <section class="landing-tech-section" id="tech">
        <h2 style="font-size: 22px; font-weight: 800; color: #ffffff; margin-bottom: 8px;">🛠 Инженерный стек и надёжность</h2>
        <p style="font-size: 14px; color: var(--muted, #9ba3ae); margin: 0 auto; max-width: 540px;">
          Современный сервис, спроектированный для мгновенного отклика, отказоустойчивости и автономной работы.
        </p>

        <div class="landing-tech-pills">
          <div class="landing-tech-pill"><span class="dot"></span> Python 3.12 / FastAPI (Async)</div>
          <div class="landing-tech-pill"><span class="dot"></span> PostgreSQL & SQLAlchemy 2.0</div>
          <div class="landing-tech-pill"><span class="dot"></span> Aiogram 3 Telegram Bot</div>
          <div class="landing-tech-pill"><span class="dot"></span> Telegram Mini App SDK</div>
          <div class="landing-tech-pill"><span class="dot"></span> Vanilla JS PWA (Offline-First)</div>
          <div class="landing-tech-pill"><span class="dot" style="background:#10b981;"></span> 1330+ автоматических тестов</div>
        </div>
      </section>

      <!-- 7. Auth Card (Вход и Регистрация) -->
      <section class="landing-auth-card" id="auth-section">
        <h3 style="text-align: center; margin-bottom: 16px; font-size: 18px; color: #ffffff;">Вход в веб-версию</h3>

        <!-- Tabs: Вход / Регистрация -->
        <div style="display: flex; background: rgba(0,0,0,0.3); border-radius: 12px; padding: 4px; margin-bottom: 18px; border: 1px solid rgba(255,255,255,0.08);">
          <button type="button" id="tab-btn-login" style="flex: 1; padding: 10px; font-size: 14px; font-weight: 600; border: none; border-radius: 8px; background: rgba(59,130,246,0.25); color: #ffffff; cursor: pointer; transition: all 0.15s; box-shadow: 0 1px 3px rgba(0,0,0,0.2);">
            Вход
          </button>
          <button type="button" id="tab-btn-register" style="flex: 1; padding: 10px; font-size: 14px; font-weight: 500; border: none; border-radius: 8px; background: transparent; color: var(--muted); cursor: pointer; transition: all 0.15s;">
            Регистрация
          </button>
        </div>

        <!-- 1. Панель Входа -->
        <div id="pane-login">
          <form id="login-form" style="display: flex; flex-direction: column; gap: 12px;">
            <div>
              <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: #ffffff;">Email</label>
              <input
                id="login-email"
                type="email"
                placeholder="anna@example.com"
                required
                autocomplete="username"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 14px;"
              >
            </div>
            <div>
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                <label class="field-label" style="font-size: 12px; font-weight: 500; margin: 0; color: #ffffff;">Пароль</label>
                <a href="#" id="link-forgot-pwd" style="font-size: 11.5px; color: #60a5fa; text-decoration: underline;">Забыли?</a>
              </div>
              <input
                id="login-password"
                type="password"
                placeholder="Ваш пароль"
                required
                autocomplete="current-password"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 14px;"
              >
            </div>
            <button type="submit" class="landing-btn-primary" style="width: 100%; padding: 12px; font-size: 15px; font-weight: 700; margin-top: 4px; border: none; cursor: pointer;">
              Войти в профиль
            </button>
          </form>

          <!-- Дополнительные способы входа -->
          <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.08); display: flex; flex-direction: column; gap: 10px;">
            <a href="#" id="toggle-bot-code" style="color: #60a5fa; text-decoration: none; font-size: 13px; display: flex; align-items: center; justify-content: space-between;">
              <span>💬 Войти по коду из Telegram / МАКС</span>
              <span id="bot-code-arrow" style="font-size: 11px;">▼</span>
            </a>
            <div id="bot-code-box" style="display: none; padding-top: 6px;">
              <p class="field-hint" style="margin: 0 0 10px; font-size: 12.5px; color: var(--muted); line-height: 1.45;">
                Отправьте боту команду <code>/web</code> или <code>/code</code> — бот пришлёт 6-значный код:
              </p>
              <form id="code-form" style="display: flex; flex-direction: column; gap: 10px;">
                <input
                  id="auth-code"
                  type="text"
                  inputmode="numeric"
                  placeholder="123 456"
                  maxlength="7"
                  autocomplete="one-time-code"
                  style="font-size: 22px; font-weight: 700; letter-spacing: 4px; text-align: center; padding: 10px; border-radius: 10px; border: 1.5px solid rgba(59,130,246,0.3); background: rgba(0,0,0,0.3); color: #ffffff;"
                >
                <button type="submit" class="landing-btn-secondary" style="width: 100%; padding: 10px; font-size: 14px; font-weight: 600; cursor: pointer;">
                  Войти по коду
                </button>
              </form>
            </div>

            <!-- Блок восстановления по email -->
            <div id="recover-box" style="display: none; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.08);">
              <strong style="font-size: 13px; display: block; margin-bottom: 4px; color: #ffffff;">Восстановление доступа</strong>
              <p class="field-hint" style="margin: 0 0 10px; font-size: 12px; color: var(--muted); line-height: 1.4;">
                Введите email, на который зарегистрирован профиль:
              </p>
              <form id="recover-email-form" style="display: flex; flex-direction: column; gap: 10px;">
                <input
                  id="recover-email"
                  type="email"
                  placeholder="anna@example.com"
                  required
                  style="width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 13.5px;"
                >
                <button type="submit" class="landing-btn-primary" style="width: 100%; padding: 10px; font-size: 13.5px; font-weight: 600; border: none; cursor: pointer;">
                  Получить код для входа
                </button>
              </form>
              <div id="recover-code-section" style="display: none; margin-top: 12px;">
                <div id="recover-channel-info" style="display: none; font-size: 12.5px; color: #60a5fa; background: rgba(59,130,246,0.1); padding: 8px 12px; border-radius: 8px; margin-bottom: 10px; line-height: 1.4;"></div>
                <form id="recover-code-form" style="display: flex; flex-direction: column; gap: 10px;">
                  <div>
                    <label class="field-label" style="font-size: 11.5px; display: block; margin-bottom: 3px; color: var(--muted);">6-значный код подтверждения:</label>
                    <input
                      id="recover-code"
                      type="text"
                      inputmode="numeric"
                      placeholder="123 456"
                      maxlength="7"
                      style="width: 100%; box-sizing: border-box; font-size: 20px; font-weight: 700; letter-spacing: 3px; text-align: center; padding: 10px; border-radius: 8px; border: 1.5px solid rgba(59,130,246,0.3); background: rgba(0,0,0,0.25); color: #ffffff;"
                    >
                  </div>
                  <div>
                    <label class="field-label" style="font-size: 11.5px; display: block; margin-bottom: 3px; color: var(--muted);">Новый пароль (по желанию):</label>
                    <input
                      id="recover-new-password"
                      type="password"
                      placeholder="Задайте новый пароль"
                      autocomplete="new-password"
                      style="width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 13.5px;"
                    >
                  </div>
                  <button type="submit" class="landing-btn-primary" style="width: 100%; padding: 10px; font-size: 14px; font-weight: 600; border: none; cursor: pointer;">
                    Подтвердить и войти
                  </button>
                </form>
                <div id="recover-resend" style="text-align: center; margin-top: 8px; font-size: 12px; color: var(--muted);"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. Панель Регистрации -->
        <div id="pane-register" style="display: none;">
          <form id="standalone-form" style="display: flex; flex-direction: column; gap: 12px;">
            <div>
              <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: #ffffff;">Ваше имя</label>
              <input
                id="user-name"
                type="text"
                placeholder="Например, Анна"
                required
                autocomplete="name"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 14px;"
              >
            </div>
            <div>
              <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: #ffffff;">Email</label>
              <input
                id="user-email"
                type="email"
                placeholder="anna@example.com"
                required
                autocomplete="email"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 14px;"
              >
            </div>
            <div>
              <label class="field-label" style="font-size: 12px; font-weight: 500; display: block; margin-bottom: 4px; color: #ffffff;">Придумайте пароль (от 6 символов)</label>
              <input
                id="user-password"
                type="password"
                placeholder="Не менее 6 символов"
                required
                minlength="6"
                autocomplete="new-password"
                style="width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1.5px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.25); color: #ffffff; font-size: 14px;"
              >
            </div>
            <button type="submit" class="landing-btn-primary" style="width: 100%; padding: 12px; font-size: 15px; font-weight: 700; margin-top: 4px; border: none; cursor: pointer;">
              Создать профиль
            </button>
          </form>
        </div>
      </section>

      <!-- 8. Авторская подпись и юридическая информация -->
      <footer class="landing-footer">
        <div style="display: flex; justify-content: center; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 12px; font-size: 12.5px;">
          <a href="./terms.html" target="_blank">Публичная оферта</a>
          <span>·</span>
          <a href="./privacy.html" target="_blank">Конфиденциальность</a>
          <span>·</span>
          <a href="./disclaimer.html" target="_blank">Ветеринарный отказ</a>
        </div>
        <div style="font-size: 11.5px; opacity: 0.7; margin-bottom: 10px;">
          © 2026 Сервис «Миска» · Информационный сервис, не заменяет консультацию ветеринарного врача.
        </div>
        <div class="landing-footer__author">
          Crafted with care • <a href="https://prokoffdev.github.io" target="_blank" rel="noopener noreferrer" style="color: #60a5fa; font-weight: 700; text-decoration: none;">prokoffdev</a>
        </div>
      </footer>
    </div>
  `);

  // =========================================================================
  // ИНТЕРАКТИВНОСТЬ 1: Pet Dock (Табы и живые действия)
  // =========================================================================
  const dockTabs = {
    ration: { tab: root.querySelector('#dock-tab-ration'), pane: root.querySelector('#dock-pane-ration') },
    stock: { tab: root.querySelector('#dock-tab-stock'), pane: root.querySelector('#dock-pane-stock') },
    water: { tab: root.querySelector('#dock-tab-water'), pane: root.querySelector('#dock-pane-water') },
    health: { tab: root.querySelector('#dock-tab-health'), pane: root.querySelector('#dock-pane-health') },
  };

  Object.entries(dockTabs).forEach(([key, item]) => {
    if (!item.tab || !item.pane) return;
    item.tab.onclick = () => {
      Object.values(dockTabs).forEach((t) => {
        t.tab.classList.remove('active');
        t.pane.style.display = 'none';
      });
      item.tab.classList.add('active');
      item.pane.style.display = 'flex';
      haptic('light');
    };
  });

  const bubble = root.querySelector('#pet-dock-bubble');
  const btnFeed = root.querySelector('#dock-btn-feed');
  const btnWater = root.querySelector('#dock-btn-water');
  const btnPet = root.querySelector('#dock-btn-pet');
  const rationProgress = root.querySelector('#dock-ration-progress');
  const dinnerRow = root.querySelector('#dock-dinner-row');
  const dinnerStatus = root.querySelector('#dock-dinner-status');

  let fedState = false;

  btnFeed.onclick = () => {
    haptic('medium');
    fedState = true;
    if (rationProgress) rationProgress.style.width = '100%';
    if (dinnerRow) dinnerRow.style.background = 'rgba(16, 185, 129, 0.15)';
    if (dinnerStatus) {
      dinnerStatus.textContent = '✓ Покормлен только что!';
      dinnerStatus.style.color = '#10b981';
    }
    if (bubble) {
      bubble.style.borderColor = 'rgba(16, 185, 129, 0.6)';
      bubble.innerHTML = '✨ <b>Муррр, спасибо!</b> Порция 27 г учтена в рационе, норма дня выполнена на 100%! 🐾';
    }
    toast('Питомец покормлен! Норма дня выполнена 🐾');
  };

  btnWater.onclick = () => {
    haptic('light');
    const waterFill = root.querySelector('#dock-water-fill');
    if (waterFill) waterFill.style.width = '100%';
    if (bubble) {
      bubble.style.borderColor = 'rgba(6, 182, 212, 0.6)';
      bubble.innerHTML = '💦 <b>Фонтанчик полон!</b> Чистая проточная вода бережёт почки питомца и привлекает кошек пить чаще.';
    }
    toast('Фонтанчик пополнен 💧');
  };

  btnPet.onclick = () => {
    haptic('selection');
    if (bubble) {
      bubble.style.borderColor = 'rgba(245, 158, 11, 0.6)';
      bubble.innerHTML = '❤️ <i>*Громкое довольное мурчание*</i>... Ритм заботы: 7 дней без пропусков! 🔥';
    }
    toast('Питомец довольно мурлычет ✨');
  };

  // Watchdog для бесперебойного зацикливания видео в Safari iOS (устранение черного экрана)
  const dockVideo = root.querySelector('.pet-dock__video');
  if (dockVideo) {
    const safePlay = () => {
      try {
        const p = dockVideo.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    };

    // При завершении сразу перезапускаем с начала
    dockVideo.addEventListener('ended', () => {
      dockVideo.currentTime = 0;
      safePlay();
    });

    // Страховка от зависания аппаратного декодера WebKit на последнем кадре
    dockVideo.addEventListener('timeupdate', () => {
      if (dockVideo.duration && dockVideo.currentTime >= (dockVideo.duration - 0.2)) {
        dockVideo.currentTime = 0;
      }
    });

    dockVideo.addEventListener('pause', () => {
      if (!document.hidden) safePlay();
    });

    // Разблокировка политик энергосбережения / autoplay на iOS при первом касании
    const kickAutoplay = () => {
      safePlay();
      window.removeEventListener('touchstart', kickAutoplay);
      window.removeEventListener('click', kickAutoplay);
    };
    window.addEventListener('touchstart', kickAutoplay, { passive: true, once: true });
    window.addEventListener('click', kickAutoplay, { passive: true, once: true });

    safePlay();
  }

  // =========================================================================
  // ИНТЕРАКТИВНОСТЬ 2: Калькулятор WSAVA RER/DER
  // =========================================================================
  const btnSpeciesCat = root.querySelector('#calc-species-cat');
  const btnSpeciesDog = root.querySelector('#calc-species-dog');
  const weightSlider = root.querySelector('#calc-weight-slider');
  const weightLabel = root.querySelector('#calc-weight-label');
  const activityPills = root.querySelector('#calc-activity-pills');
  const kcalVal = root.querySelector('#calc-kcal-val');
  const kibbleVal = root.querySelector('#calc-kibble-val');
  const mixedVal = root.querySelector('#calc-mixed-val');

  let currentSpecies = 'cat';
  let currentFactor = 1.2;

  function updateCalc() {
    const weight = parseFloat(weightSlider.value) || 4.5;
    weightLabel.textContent = `${weight.toFixed(1)} кг`;

    // Формула WSAVA: RER = 70 * (weight ^ 0.75)
    const rer = 70 * Math.pow(weight, 0.75);
    const der = Math.round(rer * currentFactor);

    // Граммовка сухого корма (~380 ккал / 100 г)
    const dryGrams = Math.round((der / 380) * 100);

    // Смешанный рацион: 1 пауч (~70 ккал) + остаток сухого
    const remKcal = Math.max(0, der - 70);
    const mixedDryGrams = Math.round((remKcal / 380) * 100);

    if (kcalVal) kcalVal.textContent = der;
    if (kibbleVal) kibbleVal.textContent = `~${dryGrams} г`;
    if (mixedVal) mixedVal.textContent = `1 пауч + ${mixedDryGrams} г`;
  }

  btnSpeciesCat.onclick = () => {
    currentSpecies = 'cat';
    btnSpeciesCat.classList.add('active');
    btnSpeciesDog.classList.remove('active');
    weightSlider.max = '15';
    if (parseFloat(weightSlider.value) > 15) weightSlider.value = '4.5';
    updateCalc();
    haptic('light');
  };

  btnSpeciesDog.onclick = () => {
    currentSpecies = 'dog';
    btnSpeciesDog.classList.add('active');
    btnSpeciesCat.classList.remove('active');
    weightSlider.max = '60';
    if (parseFloat(weightSlider.value) < 5) weightSlider.value = '12';
    updateCalc();
    haptic('light');
  };

  weightSlider.oninput = () => updateCalc();

  activityPills.querySelectorAll('.calc-activity-btn').forEach((btn) => {
    btn.onclick = () => {
      activityPills.querySelectorAll('.calc-activity-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      currentFactor = parseFloat(btn.dataset.factor) || 1.2;
      updateCalc();
      haptic('light');
    };
  });

  updateCalc();

  // =========================================================================
  // ИНТЕРАКТИВНОСТЬ 3: Плавный скролл к секциям
  // =========================================================================
  root.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const targetId = anchor.getAttribute('href').slice(1);
      const targetEl = root.querySelector(`#${targetId}`);
      if (targetEl) {
        e.preventDefault();
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // --- Переключение табов Вход / Регистрация ---
  const tabLogin = root.querySelector('#tab-btn-login');
  const tabRegister = root.querySelector('#tab-btn-register');
  const paneLogin = root.querySelector('#pane-login');
  const paneRegister = root.querySelector('#pane-register');

  tabLogin.onclick = () => {
    tabLogin.style.background = 'var(--bg-card)';
    tabLogin.style.color = 'var(--text)';
    tabLogin.style.fontWeight = '600';
    tabLogin.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
    tabRegister.style.background = 'transparent';
    tabRegister.style.color = 'var(--muted)';
    tabRegister.style.fontWeight = '500';
    tabRegister.style.boxShadow = 'none';
    paneLogin.style.display = 'block';
    paneRegister.style.display = 'none';
  };

  tabRegister.onclick = () => {
    tabRegister.style.background = 'var(--bg-card)';
    tabRegister.style.color = 'var(--text)';
    tabRegister.style.fontWeight = '600';
    tabRegister.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
    tabLogin.style.background = 'transparent';
    tabLogin.style.color = 'var(--muted)';
    tabLogin.style.fontWeight = '500';
    tabLogin.style.boxShadow = 'none';
    paneRegister.style.display = 'block';
    paneLogin.style.display = 'none';
  };

  const isStaticDemo = () => isStaticOnlyMode();

  // --- 1. Форма входа по Email + Паролю ---
  const loginForm = root.querySelector('#login-form');
  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    if (isStaticDemo()) {
      toast('Демо-режим на GitHub Pages: серверная авторизация отключена');
      return;
    }
    const email = root.querySelector('#login-email').value.trim();
    const password = root.querySelector('#login-password').value;

    if (!email || !password) {
      toast('Заполните email и пароль');
      return;
    }

    const btn = loginForm.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Входим...';

    try {
      const res = await fetch('/api/auth/web/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Неверный email или пароль');
      }
      haptic('medium');
      bridge.setToken(data.token);
      toast(`Добро пожаловать, ${data.user.first_name || 'друг'}!`);
      onSuccess();
    } catch (err) {
      showError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Войти в профиль';
    }
  };

  // --- 2. Форма регистрации ---
  const standaloneForm = root.querySelector('#standalone-form');
  standaloneForm.onsubmit = async (e) => {
    e.preventDefault();
    if (isStaticDemo()) {
      toast('Демо-режим на GitHub Pages: регистрация требует подключения бэкенда');
      return;
    }
    const name = root.querySelector('#user-name').value.trim();
    const email = root.querySelector('#user-email').value.trim();
    const password = root.querySelector('#user-password').value;
    let refCode = null;
    try { refCode = localStorage.getItem('miska_referral_code'); } catch (_) {}

    if (!email || !email.includes('@')) {
      toast('Укажите корректный email');
      return;
    }
    if (!password || password.length < 6) {
      toast('Пароль должен быть не менее 6 символов');
      return;
    }

    const btn = standaloneForm.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Создаём...';

    try {
      const res = await fetch('/api/auth/web/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, ref_code: refCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Не удалось зарегистрироваться');
      }
      haptic('medium');
      bridge.setToken(data.token);
      toast(`Профиль создан!`);
      onSuccess();
    } catch (err) {
      showError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Создать профиль';
    }
  };

  // --- 3. Вход по коду из бота ---
  const toggleBotCode = root.querySelector('#toggle-bot-code');
  const botCodeBox = root.querySelector('#bot-code-box');
  const botCodeArrow = root.querySelector('#bot-code-arrow');
  const codeForm = root.querySelector('#code-form');
  const codeInput = root.querySelector('#auth-code');

  toggleBotCode.onclick = (e) => {
    e.preventDefault();
    const isOpen = botCodeBox.style.display !== 'none';
    botCodeBox.style.display = isOpen ? 'none' : 'block';
    botCodeArrow.textContent = isOpen ? '▼' : '▲';
    if (!isOpen) codeInput.focus();
  };

  codeInput.addEventListener('input', () => {
    let val = codeInput.value.replace(/\D/g, '').slice(0, 6);
    if (val.length > 3) val = val.slice(0, 3) + ' ' + val.slice(3);
    codeInput.value = val;
  });

  codeForm.onsubmit = async (e) => {
    e.preventDefault();
    if (isStaticDemo()) {
      toast('Демо-режим на GitHub Pages: вход по коду требует подключения бэкенда');
      return;
    }
    const raw = codeInput.value.replace(/\D/g, '');
    if (raw.length < 4) {
      toast('Введите код из бота');
      return;
    }

    try {
      const res = await fetch('/api/auth/web/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: raw }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Неверный код');
      }
      haptic('medium');
      bridge.setToken(data.token);
      toast(`Добро пожаловать, ${data.user.first_name || 'друг'}!`);
      onSuccess();
    } catch (err) {
      showError(err);
    }
  };

  // --- 4. Восстановление по email ---
  const linkForgotPwd = root.querySelector('#link-forgot-pwd');
  const recoverBox = root.querySelector('#recover-box');
  const recoverEmailForm = root.querySelector('#recover-email-form');
  const recoverEmailInput = root.querySelector('#recover-email');
  const recoverCodeSection = root.querySelector('#recover-code-section');
  const recoverCodeForm = root.querySelector('#recover-code-form');
  const recoverCodeInput = root.querySelector('#recover-code');
  const recoverResend = root.querySelector('#recover-resend');

  linkForgotPwd.onclick = (e) => {
    e.preventDefault();
    const isOpen = recoverBox.style.display !== 'none';
    recoverBox.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) {
      const currentEmail = root.querySelector('#login-email').value.trim();
      if (currentEmail) recoverEmailInput.value = currentEmail;
      recoverEmailInput.focus();
    }
  };

  let recoverEmail = '';
  let resendTimer = null;

  recoverCodeInput.addEventListener('input', () => {
    let val = recoverCodeInput.value.replace(/\D/g, '').slice(0, 6);
    if (val.length > 3) val = val.slice(0, 3) + ' ' + val.slice(3);
    recoverCodeInput.value = val;
  });

  function startResendTimer() {
    let seconds = 60;
    recoverResend.textContent = `Повторная отправка через ${seconds} сек.`;
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      seconds--;
      if (seconds <= 0) {
        clearInterval(resendTimer);
        recoverResend.innerHTML = '<a href="#" id="resend-link" style="color: var(--brand); text-decoration: underline;">Отправить код повторно</a>';
        const link = recoverResend.querySelector('#resend-link');
        if (link) {
          link.onclick = (e) => {
            e.preventDefault();
            recoverEmailForm.dispatchEvent(new Event('submit'));
          };
        }
      } else {
        recoverResend.textContent = `Повторная отправка через ${seconds} сек.`;
      }
    }, 1000);
  }

  recoverEmailForm.onsubmit = async (e) => {
    e.preventDefault();
    if (isStaticDemo()) {
      toast('Демо-режим на GitHub Pages: восстановление требует подключения бэкенда');
      return;
    }
    recoverEmail = recoverEmailInput.value.trim();
    if (!recoverEmail || !recoverEmail.includes('@')) {
      toast('Введите корректный email');
      return;
    }

    const btn = recoverEmailForm.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Отправляем...';

    try {
      const res = await fetch('/api/auth/web/recover/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoverEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Ошибка отправки');
      }
      haptic('light');
      const channelInfo = root.querySelector('#recover-channel-info');
      if (channelInfo) {
        channelInfo.textContent = data.message || 'Код отправлен в ваши привязанные мессенджеры/почту.';
        channelInfo.style.display = 'block';
      }
      toast(data.message || 'Код отправлен');
      recoverCodeSection.style.display = 'block';
      recoverCodeInput.focus();
      startResendTimer();
    } catch (err) {
      showError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Получить код для входа';
    }
  };

  recoverCodeForm.onsubmit = async (e) => {
    e.preventDefault();
    const raw = recoverCodeInput.value.replace(/\D/g, '');
    if (raw.length < 4) {
      toast('Введите проверочный код');
      return;
    }
    const newPwdInput = root.querySelector('#recover-new-password');
    const newPwd = newPwdInput ? newPwdInput.value.trim() : '';
    if (newPwd && newPwd.length < 4) {
      toast('Пароль должен содержать минимум 4 символа');
      return;
    }

    try {
      const res = await fetch('/api/auth/web/recover/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recoverEmail,
          code: raw,
          new_password: newPwd || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'Неверный код');
      }
      haptic('medium');
      bridge.setToken(data.token);
      toast(`С возвращением, ${data.user.first_name || 'друг'}!`);
      onSuccess();
    } catch (err) {
      showError(err);
    }
  };

  return root;
}

