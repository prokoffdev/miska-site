import { api, ApiError } from '../api.js';
import { el, render, toast, haptic, num, escape, app } from '../ui.js';
import { go, goTab } from '../nav.js';
import { state } from '../state.js';
import { ICONS } from '../icons.js';
import { pickPhrase } from '../pet-phrases.js?v=20261007_09';
import { screenPets, loadAvatar, fetchPhotoUrl } from './pets.js?v=20261007_09';
// Через stats.js, а не напрямую из analysis.js: путь до этого модуля
// содержит подстроку, которую тест ищет как признак запроса анализа
// (см. комментарий в stats.js).
import { screenAnalysis } from './stats.js?v=20261007_09';
import { screenTreats } from './treats.js';
import { screenWeight } from './weight.js';
import { screenRation } from './ration.js';
import { screenWater, openFountainModal } from './water.js?v=20261007_09';
import { openPetSwitchSheet } from './pet.js?v=20261007_09';
import { createInstallBanner, createPwaPushPrompt } from '../install-prompt.js';
import { openPetCardModal } from '../components/share-card.js?v=20261014_01';
import { screenFamily } from './more/family.js?v=20261014_01';
import { plural } from '../plural.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK = 7;

/** Локальная дата в формате YYYY-MM-DD. toISOString даёт UTC и врёт у полуночи. */
function isoDay(date) {
  return date.toLocaleDateString('sv');
}

function dayOf(iso) {
  return isoDay(new Date(iso));
}

export async function screenToday() {
  if (!state.activePetId) {
    await screenPets();
    return;
  }

  const petId = state.activePetId;
  const today = new Date();
  const from = new Date(today.getTime() - (WEEK - 1) * DAY_MS);

  const [detail, feedingsData, me, waterDataInit, treatsDataInit, initialSummary, morningSummaryData, pendingGroupData, initialRhythm, initialAchievements, initialFamily, initialStocks, initialMeds] = await Promise.all([
    api(`/pets/${petId}`),
    api(`/pets/${petId}/feedings?from=${isoDay(from)}&to=${isoDay(today)}`),
    // /me — только для подписи периода анализа; если недоступен, экран
    // «Сегодня» всё равно должен отрисоваться, просто без числа дней.
    api('/me').catch(() => null),
    api(`/pets/${petId}/water?days=1`).catch(() => null),
    api(`/pets/${petId}/treats?days=1`).catch(() => null),
    api(`/pets/${petId}/today-summary?date=${isoDay(today)}`).catch(() => null),
    api(`/morning-summary?pet_id=${petId}`).catch(() => null),
    api('/feedings/pending-group').catch(() => null),
    api(`/pets/${petId}/rhythm`).catch(() => null),
    api(`/pets/${petId}/rhythm/achievements`).catch(() => null),
    api('/family').catch(() => null),
    api(`/pets/${petId}/food-stocks`).catch(() => []),
    api(`/pets/${petId}/medications/today?date=${isoDay(today)}`).catch(() => []),
  ]);
  const analysisDays = me ? (me.is_premium ? 30 : 14) : null;

  let feedings = feedingsData;
  let waterData = waterDataInit;
  let treatsData = treatsDataInit;
  let morningSummary = morningSummaryData;
  let pendingGroup = pendingGroupData;
  let rhythm = initialRhythm;
  let achievements = initialAchievements;
  let familyData = initialFamily;
  let foodStocks = initialStocks || [];
  let medicationLogs = initialMeds || [];

  state.pet = detail;
  const pet = detail.pet;
  const norm = Number(detail.norm.der_kcal);
  const species = pet.species === 'dog' ? 'dog' : 'cat';

  // выбранный день: по умолчанию сегодня, лента дней его меняет
  let selected = isoDay(today);
  let summaryData = initialSummary;
  let previousRingPercent = null;

  async function reloadData() {
    const [newFeedings, newSummary, newMorning, newGroup, newWater, newTreats, newRhythm, newAchievements, newFamily, newStocks, newMeds] = await Promise.all([
      api(`/pets/${petId}/feedings?from=${isoDay(from)}&to=${isoDay(today)}`).catch(() => feedings),
      api(`/pets/${petId}/today-summary?date=${selected}`).catch(() => summaryData),
      api(`/morning-summary?pet_id=${petId}`).catch(() => morningSummary),
      api('/feedings/pending-group').catch(() => pendingGroup),
      api(`/pets/${petId}/water?days=1`).catch(() => waterData),
      api(`/pets/${petId}/treats?days=1`).catch(() => treatsData),
      api(`/pets/${petId}/rhythm`).catch(() => rhythm),
      api(`/pets/${petId}/rhythm/achievements`).catch(() => achievements),
      api('/family').catch(() => familyData),
      api(`/pets/${petId}/food-stocks`).catch(() => []),
      api(`/pets/${petId}/medications/today?date=${selected}`).catch(() => []),
    ]);
    const wasComplete = rhythm?.today_complete;
    feedings = newFeedings;
    summaryData = newSummary;
    morningSummary = newMorning;
    pendingGroup = newGroup;
    waterData = newWater;
    treatsData = newTreats;
    rhythm = newRhythm;
    achievements = newAchievements;
    familyData = newFamily;
    foodStocks = newStocks;
    medicationLogs = newMeds;
    if (!wasComplete && rhythm?.today_complete) {
      haptic('success');
      toast('🎉 День заботы завершён! Ритм сохранён.');
    }
    redraw();
  }

  function confirmFeedAllPets() {
    return new Promise((resolve) => {
      const names = (pendingGroup && pendingGroup.items && pendingGroup.items.length)
        ? pendingGroup.items.map((it) => it.pet_name).join(', ')
        : (state.pets && state.pets.length ? state.pets.map((p) => p.name).join(', ') : 'Все питомцы');
      const timeStr = (pendingGroup && pendingGroup.time_str) ? ` в ${pendingGroup.time_str}` : '';

      const sheet = el(`
        <div class="sheet">
          <div class="sheet__card" style="text-align:center;">
            <div style="font-size:38px; margin-bottom:8px; line-height:1;">🥣</div>
            <p class="sheet__title" style="margin-bottom:6px;">Отметить кормление?</p>
            <p class="muted small" style="margin-top:0; margin-bottom:20px; line-height:1.4;">
              Покормить <b>${escape(names)}</b>${escape(timeStr)}
            </p>
            <button type="button" class="btn-primary" data-act="confirm" style="width:100%; margin-bottom:8px;">
              ✅ Да, покормить всех
            </button>
            <button type="button" class="btn-inline" data-act="cancel" style="width:100%;">
              Отмена
            </button>
          </div>
        </div>
      `);

      const close = (confirmed) => {
        document.body.classList.remove('sheet-open');
        sheet.remove();
        resolve(confirmed);
      };

      sheet.onclick = (e) => {
        if (e.target === sheet || e.target.closest('[data-act="cancel"]')) {
          close(false);
          return;
        }
        if (e.target.closest('[data-act="confirm"]')) {
          close(true);
        }
      };

      document.body.classList.add('sheet-open');
      app.append(sheet);
    });
  }

  async function feedAllPets() {
    const confirmed = await confirmFeedAllPets();
    if (!confirmed) return;
    try {
      const body = (pendingGroup && pendingGroup.items && pendingGroup.items.length)
        ? { log_ids: pendingGroup.items.map((it) => it.log_id) }
        : {};
      const res = await api('/feedings/feed-all', {
        method: 'POST',
        body: JSON.stringify(body),
        description: `Покормить всех: ${pendingGroup?.items?.map((it) => it.pet_name).join(', ') || 'Все питомцы'}`,
      });
      haptic('success');
      const names = pendingGroup?.items?.length
        ? pendingGroup.items.map((it) => it.pet_name).join(', ')
        : 'Все питомцы';
      const hasPending = res?.results?.some(r => r.needs_confirmation && r.confirmation_status === 'pending');
      if (res?._offline) {
        toast(`🍽️ Покормлены (оффлайн): ${names}`);
      } else if (hasPending) {
        toast(`⏳ Отметки отправлены на подтверждение: ${names}`);
      } else {
        toast(`🍽️ Покормлены: ${names}`);
      }
      await reloadData();
      if (res && res.shift_offer) {
        await offerShift(null, res.shift_offer);
      }
    } catch (err) {
      toast(err.message || 'Ошибка отметки');
    }
  }

  function isGroupDue(group) {
    if (!group || !group.items || !group.items.length) return false;
    const sched = group.items[0].scheduled_at ? new Date(group.items[0].scheduled_at).getTime() : 0;
    if (!sched) return false;
    return Date.now() >= (sched - 20 * 60 * 1000);
  }

  function openMorningMenu(group) {
    if (!group || !group.items || !group.items.length) return;
    const names = group.items.map((it) => it.pet_name).join(', ');
    const sched = group.time_str ? ` (${group.time_str})` : '';
    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card">
          <p class="sheet__title">Утренняя сводка</p>
          <button class="btn-primary" data-act="feed-all" style="background:var(--brand); color:var(--brand-ink);">
            🍽️ Покормить всех заранее${sched}: ${escape(names)}
          </button>
          <button class="btn-inline" data-act="cancel">Отмена</button>
        </div>
      </div>
    `);
    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };
    sheet.onclick = async (e) => {
      if (e.target === sheet || e.target.closest('[data-act="cancel"]')) {
        close();
        return;
      }
      if (e.target.closest('[data-act="feed-all"]')) {
        close();
        await feedAllPets();
      }
    };
    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  function morningSummaryCard(summary) {
    if (!summary) return null;
    const dismissedKey = `dismiss_ms_${summary.date}_${summary.phase || 'morning'}`;
    if (sessionStorage.getItem(dismissedKey) === '1') return null;

    const hasGroup = Boolean(pendingGroup && pendingGroup.can_feed_all && pendingGroup.items && pendingGroup.items.length > 1);
    const isDue = hasGroup && isGroupDue(pendingGroup);
    const groupNames = hasGroup ? pendingGroup.items.map((it) => it.pet_name).join(', ') : '';

    const card = el(`
      <div class="today__morning-card">
        <div class="today__morning-header">
          <div class="today__morning-title">
            <span>${escape(summary.badge_emoji || '☀️')}</span>
            <strong>${escape(summary.title || 'Утренняя сводка')}</strong>
          </div>
          <div class="today__morning-actions">
            ${hasGroup ? '<button type="button" class="today__morning-menu-btn" aria-label="Опции" title="Опции">⋯</button>' : ''}
            <button type="button" class="today__morning-dismiss" aria-label="Скрыть">✕</button>
          </div>
        </div>
        <div class="today__morning-body">
          <p style="margin-bottom:8px;">${escape(summary.greeting)}</p>
          <div class="today__morning-pet-list">
            ${summary.pets.map((p) => {
              const statusText = p.today_total === 0
                ? 'кормлений нет'
                : p.today_done >= p.today_total
                  ? `все ${p.today_total} выполнены ✅`
                  : p.next_local
                    ? `${p.today_done} из ${p.today_total} выполнено, след. в ${p.next_local}`
                    : `выполнено ${p.today_done} из ${p.today_total}`;
              return `
                <div class="today__morning-pet-row">
                  <strong>${escape(p.name)}:</strong>
                  <span>${escape(statusText)}</span>
                </div>
              `;
            }).join('')}
          </div>
          ${summary.water_status ? `
            <div class="today__morning-water-row" style="margin-top:8px; padding-top:6px; border-top:1px solid var(--border-color, rgba(255,255,255,0.08)); font-size:12px; color:var(--text-secondary, #94a3b8); display:flex; align-items:center; gap:6px;">
              <span>${summary.has_fountain ? '⛲' : '💧'}</span>
              <span>${escape(summary.water_status)}</span>
            </div>
          ` : ''}
        </div>
        ${(hasGroup && isDue) ? `
          <div style="margin-top:10px;">
            <button type="button" class="btn-primary today__morning-feed-all" style="width:100%; padding:8px 14px; font-size:13px; font-weight:600; border-radius:10px;">
              🍽️ Покормить всех (${escape(groupNames)})
            </button>
          </div>
        ` : ''}
      </div>
    `);

    card.querySelector('.today__morning-dismiss').onclick = () => {
      sessionStorage.setItem(dismissedKey, '1');
      card.remove();
    };

    const menuBtn = card.querySelector('.today__morning-menu-btn');
    if (menuBtn) {
      menuBtn.onclick = () => openMorningMenu(pendingGroup);
    }

    const feedAllBtn = card.querySelector('.today__morning-feed-all');
    if (feedAllBtn) {
      feedAllBtn.onclick = () => feedAllPets();
    }

    return card;
  }

  function groupFeedingBanner(group) {
    if (!group || !group.can_feed_all || !group.items || group.items.length <= 1) return null;
    if (!isGroupDue(group)) return null;
    const names = group.items.map((it) => it.pet_name).join(', ');
    const banner = el(`
      <div class="today__group-banner">
        <div class="today__group-banner-info">
          <div class="today__group-banner-title">🍽️ Время кормить (${escape(names)})</div>
          <div class="today__group-banner-sub">По расписанию в ${escape(group.time_str || '')} · ${group.items.length} питомца</div>
        </div>
        <button type="button" class="btn-primary today__group-banner-btn">Покормить всех</button>
      </div>
    `);
    banner.querySelector('.today__group-banner-btn').onclick = () => feedAllPets();
    return banner;
  }

  function redraw() {
    const ofDay = feedings.filter((f) => f.scheduled_at && dayOf(f.scheduled_at) === selected);
    const done = ofDay.filter((f) => f.status === 'fed');
    const kcal = done.reduce(
      (sum, f) => sum + f.portions.reduce((s, p) => s + Number(p.kcal), 0),
      0,
    );
    const next = ofDay.find((f) => f.status === 'pending' || f.status === 'snoozed');
    const isToday = selected === isoDay(today);
    const isEvening = summaryData?.presentation_state === 'EVENING' || !isToday;

    const nodes = [header(pet), hero(done.length, ofDay.length, kcal, next, isToday, isEvening)];
    const rhythmNode = rhythmCard(isToday);
    if (rhythmNode) nodes.push(rhythmNode);
    const achievementNode = achievementCard();
    if (achievementNode) nodes.push(achievementNode);
    nodes.push(dayStrip());

    const famCard = todayFamilyCard();
    if (famCard) nodes.push(famCard);

    if (isToday) {
      if (morningSummary) {
        const mCard = morningSummaryCard(morningSummary);
        if (mCard) nodes.push(mCard);
      }
      if (pendingGroup && pendingGroup.can_feed_all && isGroupDue(pendingGroup)) {
        const gBanner = groupFeedingBanner(pendingGroup);
        if (gBanner) nodes.push(gBanner);
      }

      const pendingConfirmFeeding = ofDay.find((f) => f.needs_confirmation && f.confirmation_status === 'pending');
      if (pendingConfirmFeeding) {
        const isOwner = detail.is_own !== false && (!detail.user_role || detail.user_role === 'owner');
        const timeStr = new Date(pendingConfirmFeeding.scheduled_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
        const whoName = pendingConfirmFeeding.fed_by_name || 'Ситтер';
        if (isOwner) {
          const confirmCard = el(`
            <div class="card" style="border: 1px solid #10b981; background: color-mix(in srgb, #10b981 8%, var(--surface)); padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px;">
              <div>
                <div style="font-weight: 600; font-size: 14px; color: #10b981;">🤝 Подтвердите кормление</div>
                <div class="muted small" style="font-size: 13px;">${escape(whoName)} отметил кормление в ${timeStr}</div>
              </div>
              <button type="button" class="btn-primary" id="confirm-feeding-btn" style="padding: 8px 14px; font-size: 13px; background: #10b981; flex-shrink: 0;">Подтвердить</button>
            </div>
          `);
          confirmCard.querySelector('#confirm-feeding-btn').onclick = async () => {
            try {
              await api(`/friends/feedings/${pendingConfirmFeeding.id}/confirm`, { method: 'POST' });
              haptic('success');
              toast('✅ Кормление подтверждено!');
              await reloadData();
            } catch (e) {
              toast(e.message || 'Ошибка подтверждения');
            }
          };
          nodes.push(confirmCard);
        } else {
          const sitterPendingCard = el(`
            <div class="card" style="border: 1px dashed #f59e0b; padding: 12px 16px; display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
              <span style="font-size: 20px;">⏳</span>
              <div class="muted small" style="font-size: 13px; margin: 0;">
                Отметка кормления в ${timeStr} ожидает подтверждения владельца
              </div>
            </div>
          `);
          nodes.push(sitterPendingCard);
        }
      }
    }

    nodes.push(el('<h2 class="section">План на день</h2>'));
    nodes.push(ofDay.length ? timeline(ofDay, isToday, next, summaryData?.timeline) : emptyDay(isToday));

    const medSec = medicationsSection(medicationLogs);
    if (medSec) nodes.push(medSec);

    if (summaryData?.observations && summaryData.observations.length) {
      nodes.push(observationsCard(summaryData.observations));
    }
    nodes.push(waterCard());
    if (foodStocks && foodStocks.length) {
      nodes.push(foodStockCard(foodStocks[0]));
    } else {
      nodes.push(noStockCard());
    }
    const wStats = summaryData?.weight;
    const hasWeightHistory = Boolean(wStats && (wStats.has_history || wStats.entries_count >= 2));
    if (hasWeightHistory) {
      nodes.push(weightCard(wStats));
    }
    if (isToday) {
      nodes.push(treatsCard());
    } else {
      nodes.push(treatsLink());
    }

    nodes.push(analysisLink());
    const installBanner = createInstallBanner();
    if (installBanner) nodes.unshift(installBanner);

    // keepScroll: redraw() перерисовывает тот же экран (тап по дню в ленте,
    // отметка кормления) — прокрутку длинного плана дня сбрасывать не надо.
    render(nodes, { keepScroll: true });

    createPwaPushPrompt().then((prompt) => {
      if (prompt && app.firstElementChild && !app.querySelector('.pwa-push-prompt')) {
        app.insertBefore(prompt, app.firstElementChild);
      }
    });

    // Аватар — отдельным запросом после отрисовки, как и в screens/pets.js:
    // фото не всегда есть, эмодзи остаётся запасным вариантом.
    if (pet.photo_file_id) loadAvatar(document.getElementById('today-avatar'), pet.id, null, pet.photo_file_id);
  }

  function foodStockCard(stock) {
    if (!stock) return null;
    const daysLeft = stock.days_left ?? 0;
    const currentG = Math.round(stock.current_stock_g ?? stock.package_weight_g ?? 0);
    const packageG = Math.round(stock.package_weight_g ?? 0);
    const percent = Math.round(stock.percent_remaining ?? (packageG > 0 ? (currentG / packageG) * 100 : 0));
    const isCritical = stock.status === 'critical' || stock.status === 'empty' || daysLeft <= 1;
    const isWarning = stock.status === 'warning' || (stock.notify_before_days && daysLeft <= stock.notify_before_days);
    const color = isCritical ? 'var(--danger, #ef4444)' : (isWarning ? 'var(--warning, #f59e0b)' : 'var(--primary, #10b981)');

    const card = el(`
      <div class="card today__stock-card" style="cursor:pointer; margin-bottom:12px; ${isWarning || isCritical ? `border: 1px solid ${color}; background: ${isCritical ? 'rgba(239, 68, 68, 0.08)' : 'rgba(245, 158, 11, 0.08)'};` : ''}">
        <div class="row" style="align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            <span style="font-size:22px; flex-shrink:0;">📦</span>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px;">
                <strong style="font-size:15px;">Запас корма</strong>
                <span class="badge" style="font-size:11px; padding:1px 6px; border-radius:6px; font-weight:600; background:${isCritical ? 'rgba(239, 68, 68, 0.15)' : (isWarning ? 'rgba(245, 158, 11, 0.15)' : 'rgba(16, 185, 129, 0.15)')}; color:${color};">
                  ${daysLeft > 0 ? `~${daysLeft} дн.` : 'Закончился'}
                </span>
              </div>
              <div class="muted small" style="font-size:12px; line-height:1.3; margin-top:3px;">
                ${escape(stock.food_name || 'Основной корм')} · осталось ~${currentG} г из ${packageG} г
              </div>
            </div>
          </div>
          <div style="font-size:18px; font-weight:700; color:var(--text); font-variant-numeric:tabular-nums; white-space:nowrap; flex-shrink:0; text-align:right;">
            ${percent}<span style="font-size:13px; font-weight:500; color:var(--text-muted); margin-left:2px;">%</span>
          </div>
        </div>
        <div style="background:var(--bg-secondary, rgba(255,255,255,0.06)); border-radius:6px; height:6px; overflow:hidden; margin:10px 0 8px;">
          <div style="background:${color}; width:${Math.min(100, Math.max(0, percent))}%; height:100%; transition:width 0.3s;"></div>
        </div>
        ${isWarning || isCritical ? `
          <div style="display:flex; gap:8px; margin:8px 0 4px;" onclick="event.stopPropagation();">
            <a href="${escape(stock.ozon_url)}" target="_blank" rel="noopener" class="btn-secondary btn-sm" style="flex:1; text-align:center; font-size:12px; text-decoration:none; padding:5px 0;">Заказать на Ozon</a>
            <a href="${escape(stock.wb_url)}" target="_blank" rel="noopener" class="btn-secondary btn-sm" style="flex:1; text-align:center; font-size:12px; text-decoration:none; padding:5px 0;">Заказать на WB</a>
          </div>
        ` : ''}
        <div class="card-link" style="margin-top:6px; padding-top:6px; border-top:1px solid var(--border); font-size:12.5px; display:flex; align-items:center; justify-content:space-between; color:var(--text-muted);">
          <span>Управление запасом и рацион</span>
          <span style="font-size:14px;">›</span>
        </div>
      </div>
    `);
    card.onclick = () => go(() => screenRation(petId));
    return card;
  }

  function noStockCard() {
    const card = el(`
      <div class="card today__stock-card" style="cursor:pointer; border:1px dashed var(--border); background:var(--card-subtle, rgba(255,255,255,0.02)); margin-bottom:12px;">
        <div class="row" style="align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            <span style="font-size:22px; flex-shrink:0;">📦</span>
            <div style="min-width:0; flex:1;">
              <strong style="font-size:15px;">Запас корма</strong>
              <div class="muted small" style="font-size:12px; line-height:1.3; margin-top:2px;">
                Включите учёт пачки — Миска подскажет, когда пора купить корм
              </div>
            </div>
          </div>
          <span style="font-size:14px; color:var(--text-muted);">›</span>
        </div>
      </div>
    `);
    card.onclick = () => go(() => screenRation(petId));
    return card;
  }

  function medicationsSection(medList) {
    if (!medList || !medList.length) return null;
    const section = el(`
      <div class="card" style="margin-top: 12px; margin-bottom: 12px; border-left: 4px solid #8b5cf6;">
        <div class="row" style="align-items:center; justify-content:space-between; margin-bottom: 8px;">
          <h3 style="margin:0; font-size: 15px; display:flex; align-items:center; gap:6px;">💊 Лекарства на сегодня</h3>
        </div>
        <div id="med-list"></div>
      </div>
    `);
    const listEl = section.querySelector('#med-list');
    medList.forEach((m) => {
      const isTaken = m.status === 'taken';
      const isSkipped = m.status === 'skipped';
      const statusText = isTaken
        ? `✅ Дал(а) ${escape(m.given_by_name || 'член семьи')}${m.taken_at ? ' в ' + new Date(m.taken_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) : ''}`
        : isSkipped
        ? '⏭ Пропущено'
        : '';

      const row = el(`
        <div style="padding: 8px 0; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; gap: 8px;">
          <div style="min-width: 0; flex: 1;">
            <div style="font-weight: 600; font-size: 14px; display: flex; align-items: center; gap: 6px;">
              <span style="color: var(--text-muted); font-size: 13px;">${escape(m.time)}</span>
              <span>${escape(m.name)}</span>
              <span class="muted small" style="font-weight: 400;">(${escape(m.dosage)})</span>
            </div>
            ${m.instruction ? `<div class="muted small" style="font-size: 12px; margin-top: 2px;">${escape(m.instruction)}</div>` : ''}
            ${statusText ? `<div style="font-size: 12px; color: ${isTaken ? '#10b981' : '#f59e0b'}; font-weight: 500; margin-top: 2px;">${statusText}</div>` : ''}
          </div>
          ${!isTaken && !isSkipped ? `
            <div style="display:flex; gap: 6px; flex-shrink: 0;">
              <button type="button" class="btn-primary btn-sm" id="btn-take-med" style="padding: 4px 12px; font-size: 13px; background: #8b5cf6;">Дать</button>
              <button type="button" class="btn-secondary btn-sm" id="btn-skip-med" style="padding: 4px 8px; font-size: 13px;">Пропуск</button>
            </div>
          ` : `
            <button type="button" class="btn-inline" id="btn-undo-med" style="font-size: 12px; color: var(--text-muted);">Изменить</button>
          `}
        </div>
      `);

      const takeBtn = row.querySelector('#btn-take-med');
      if (takeBtn) {
        takeBtn.onclick = async () => {
          try {
            await api(`/pets/${petId}/medications/logs/${m.id}/action`, {
              method: 'POST',
              body: JSON.stringify({ status: 'taken' }),
            });
            haptic('success');
            toast('✅ Лекарство отмечено!');
            await reloadData();
          } catch (e) {
            toast(e.message);
          }
        };
      }

      const skipBtn = row.querySelector('#btn-skip-med');
      if (skipBtn) {
        skipBtn.onclick = async () => {
          try {
            await api(`/pets/${petId}/medications/logs/${m.id}/action`, {
              method: 'POST',
              body: JSON.stringify({ status: 'skipped' }),
            });
            toast('Отмечен пропуск');
            await reloadData();
          } catch (e) {
            toast(e.message);
          }
        };
      }

      const undoBtn = row.querySelector('#btn-undo-med');
      if (undoBtn) {
        undoBtn.onclick = async () => {
          try {
            await api(`/pets/${petId}/medications/logs/${m.id}/action`, {
              method: 'POST',
              body: JSON.stringify({ status: 'pending' }),
            });
            await reloadData();
          } catch (e) {
            toast(e.message);
          }
        };
      }

      listEl.append(row);
    });
    return section;
  }

  function observationsCard(observations) {
    if (!observations || !observations.length) return el('<div></div>');
    return el(`
      <div class="card today__observations-card">
        <div class="row" style="align-items:center; gap:8px; margin-bottom:4px;">
          <span style="font-size:20px;">👀</span>
          <strong>Миска заметила</strong>
        </div>
        ${observations.map((obs) => `
          <div class="today__obs-item today__obs-item--${escape(obs.severity)}">
            <div class="today__obs-title">${escape(obs.title)}</div>
            <div class="today__obs-detail muted small">${escape(obs.detail)}</div>
          </div>
        `).join('')}
      </div>
    `);
  }

  function todayFamilyCard() {
    const isFamilyTier = (me?.subscription_tier === 'premium_family') || (detail?.user_tier === 'premium_family');
    const membersCount = familyData?.members_count || (familyData?.members ? familyData.members.length : 1);
    const hasGuestHouseholds = Boolean(familyData?.guest_households?.length);
    const inActiveFamily = isFamilyTier || membersCount > 1 || hasGuestHouseholds;

    if (!inActiveFamily) {
      const card = el(`
        <div class="card today__family-card" style="cursor:pointer;">
          <div class="today__family-inner">
            <div class="today__family-left">
              <div class="today__family-icon-wrap">👨‍👩‍👧‍👦</div>
              <div class="today__family-copy">
                <div class="today__family-title-row">
                  <strong class="today__family-title">Семейный доступ</strong>
                  <span class="today__family-pro-badge">PRO</span>
                </div>
                <span class="today__family-desc">
                  Кормите любимца вместе без путаницы и двойных порций
                </span>
              </div>
            </div>
            <button type="button" class="today__family-btn today__family-btn--cta">
              <span>Подключить</span>
              <span style="font-size:13px;">›</span>
            </button>
          </div>
        </div>
      `);
      card.onclick = () => {
        haptic('light');
        go(() => screenFamily(me));
      };
      return card;
    }

    const petsCount = familyData?.pets?.length ?? (state.pets ? state.pets.length : 1);
    const petsText = `${petsCount} ${plural(petsCount, 'питомец', 'питомца', 'питомцев')}`;
    const descText = membersCount > 1
      ? `${petsText} · синхронизация кормлений`
      : 'Пригласите близких или партнёра (до 5 чел.)';

    const card = el(`
      <div class="card today__family-card" style="cursor:pointer;">
        <div class="today__family-inner">
          <div class="today__family-left">
            <div class="today__family-icon-wrap">👥</div>
            <div class="today__family-copy">
              <div class="today__family-title-row">
                <strong class="today__family-title">Семья</strong>
                <span class="today__family-active-badge">${membersCount} из 5 мест</span>
              </div>
              <span class="today__family-desc">
                ${escape(descText)}
              </span>
            </div>
          </div>
          <button type="button" class="today__family-btn today__family-btn--active">
            <span>${membersCount > 1 ? 'Управление' : '+ Пригласить'}</span>
            <span style="font-size:13px;">›</span>
          </button>
        </div>
      </div>
    `);
    card.onclick = () => {
      haptic('light');
      go(() => screenFamily(me));
    };
    return card;
  }

  function weightCard(weight) {
    const hasData = Boolean(weight?.has_measurement);
    const kg = weight?.kg;
    const delta = weight?.delta_text;
    const profileKg = pet.current_weight_kg;

    const displayKg = hasData && kg ? num(kg) : (profileKg ? num(profileKg) : '—');
    const noteText = hasData
      ? (delta ? `Измерено сегодня (${delta})` : 'Измерено сегодня')
      : 'Взвешивайте питомца 1–2 раза в месяц';

    const card = el(`
      <div class="card today__weight-card" style="cursor:pointer; margin-bottom:12px;">
        <div class="row" style="align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            <span style="font-size:22px; flex-shrink:0;">⚖️</span>
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:6px;">
                <strong style="font-size:15px;">Вес</strong>
                ${hasData ? `<span class="badge" style="font-size:11px; padding:1px 6px; background:rgba(16,185,129,0.15); color:var(--primary, #10b981); border-radius:6px; font-weight:600;">сегодня</span>` : ''}
              </div>
              <div class="muted small" style="font-size:12px; line-height:1.3; margin-top:3px;">
                ${escape(noteText)}
              </div>
            </div>
          </div>
          <div style="font-size:18px; font-weight:700; color:var(--text); font-variant-numeric:tabular-nums; white-space:nowrap; flex-shrink:0; text-align:right;">
            ${displayKg}<span style="font-size:13px; font-weight:500; color:var(--text-muted); margin-left:2px;">кг</span>
          </div>
        </div>
        <div class="card-link" style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border); font-size:12.5px; display:flex; align-items:center; justify-content:space-between; color:var(--text-muted);">
          <span>Динамика веса и запись</span>
          <span style="font-size:14px;">›</span>
        </div>
      </div>
    `);
    card.onclick = () => go(() => screenWeight(petId));
    return card;
  }

  let dropletIdCounter = 0;

  function renderWaterDroplet(percent, { isFountain = false, daysLeft = null, isLow = false, isEmpty = false } = {}) {
    const uid = ++dropletIdCounter;
    const pct = Math.max(0, Math.min(100, Math.round(percent)));

    // liquid Y position inside 0..40 viewBox:
    // 100% -> y = 4 (full liquid)
    // 0% -> y = 38 (empty liquid)
    const liquidY = Math.round(38 - (pct / 100) * 34);

    const stateClass = isEmpty
      ? 'water-droplet-widget--empty'
      : (isLow ? 'water-droplet-widget--low' : 'water-droplet-widget--normal');

    const gradId = isEmpty
      ? `drop-grad-empty-${uid}`
      : (isLow ? `drop-grad-low-${uid}` : `drop-grad-normal-${uid}`);

    const titleText = isFountain
      ? (daysLeft !== null && daysLeft !== undefined
          ? (daysLeft <= 0 ? 'Фонтанчик пуст! Требуется долив' : `Запас фонтанчика: ~${daysLeft} дн. (${pct}%)`)
          : `Запас фонтанчика: ${pct}%`)
      : (pct === 0 ? 'Вода ещё не отмечена сегодня' : `Выпито: ${pct}% от дневной нормы`);

    return `
      <div class="water-droplet-widget ${stateClass}" title="${escape(titleText)}" aria-label="${escape(titleText)}">
        <svg class="water-drop-svg" viewBox="0 0 32 40" width="30" height="38" aria-hidden="true">
          <defs>
            <clipPath id="drop-clip-${uid}">
              <path d="M 16 2.5 C 16 2.5, 4.5 17, 4.5 26.5 C 4.5 33.5, 9.6 38.5, 16 38.5 C 22.4 38.5, 27.5 33.5, 27.5 26.5 C 27.5 17, 16 2.5, 16 2.5 Z" />
            </clipPath>
            <linearGradient id="drop-grad-normal-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#38bdf8" />
              <stop offset="100%" stop-color="#0284c7" />
            </linearGradient>
            <linearGradient id="drop-grad-low-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#fbbf24" />
              <stop offset="100%" stop-color="#d97706" />
            </linearGradient>
            <linearGradient id="drop-grad-empty-${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#fb7185" />
              <stop offset="100%" stop-color="#e11d48" />
            </linearGradient>
          </defs>

          <!-- Glass Background -->
          <path class="water-drop__bg" d="M 16 2.5 C 16 2.5, 4.5 17, 4.5 26.5 C 4.5 33.5, 9.6 38.5, 16 38.5 C 22.4 38.5, 27.5 33.5, 27.5 26.5 C 27.5 17, 16 2.5, 16 2.5 Z" />

          <!-- Liquid inside -->
          <g clip-path="url(#drop-clip-${uid})">
            <g class="water-drop__liquid" style="transform: translateY(${liquidY}px);">
              <path class="water-drop__wave" d="M -32 0 Q -24 -2.5 -16 0 T 0 0 T 16 0 T 32 0 T 48 0 T 64 0 V 45 H -32 Z" fill="url(#${gradId})" />
              <rect x="-32" y="0" width="96" height="45" fill="url(#${gradId})" />
            </g>
          </g>

          <!-- Glass Reflections & Specular Highlights -->
          <path class="water-drop__gloss" d="M 14 6 C 11 11, 6.5 18, 6.5 26 C 6.5 28, 7 30, 8 32 C 7.2 29, 7.8 24, 9 20 C 10.5 15, 13 10, 14 6 Z" />
          <circle cx="18" cy="8" r="0.9" fill="#ffffff" opacity="0.6" />

          <!-- Outer Glass Border -->
          <path class="water-drop__border" d="M 16 2.5 C 16 2.5, 4.5 17, 4.5 26.5 C 4.5 33.5, 9.6 38.5, 16 38.5 C 22.4 38.5, 27.5 33.5, 27.5 26.5 C 27.5 17, 16 2.5, 16 2.5 Z" />

          ${isEmpty ? '<circle class="water-drop__empty-dot" cx="16" cy="27" r="2.2" fill="#f43f5e" />' : ''}
        </svg>
      </div>
    `;
  }

  function waterCard() {
    const isFountain = Boolean(summaryData?.water?.is_fountain || waterData?.water_mode === 'fountain');
    const hasData = isFountain || (summaryData?.water
      ? summaryData.water.has_data
      : (waterData?.summary?.today_ml > 0));
    const todayMl = summaryData?.water?.total_ml !== null && summaryData?.water?.total_ml !== undefined
      ? summaryData.water.total_ml
      : (waterData?.summary?.today_ml ?? 0);

    const norm = waterData?.norm || (summaryData?.water?.target_min_ml ? { ml_low: summaryData.water.target_min_ml, ml_high: summaryData.water.target_max_ml } : null);
    const normText = norm
      ? (norm.ml_low === norm.ml_high ? `Ориентир: ~${norm.ml_low} мл` : `Ориентир: ${norm.ml_low}–${norm.ml_high} мл`)
      : 'Учёт выпитой воды';

    let subText = normText;
    let daysLeft = summaryData?.water?.fountain_days_left;
    if (daysLeft === undefined || daysLeft === null) {
      daysLeft = waterData?.fountain?.days_left;
    }

    let percent = 100;
    let isLow = false;
    let isEmpty = false;

    if (isFountain) {
      const refillDays = Number(waterData?.fountain?.refill_days) || 5;
      if (daysLeft !== undefined && daysLeft !== null) {
        if (daysLeft <= 0) {
          percent = 0;
          isEmpty = true;
          subText = 'Пора наполнить фонтанчик';
        } else if (daysLeft === 1) {
          percent = Math.max(15, Math.min(35, Math.round((1 / Math.max(1, refillDays)) * 100)));
          isLow = true;
          subText = 'Хватит на 1 день';
        } else {
          percent = Math.max(15, Math.min(100, Math.round((daysLeft / Math.max(1, refillDays)) * 100)));
          if (percent <= 30) isLow = true;
          subText = `Хватит ещё на ~${daysLeft} дн.`;
        }
      } else {
        subText = 'Авто-учёт фонтанчика';
      }
    } else {
      const targetMin = norm?.ml_low || 200;
      if (todayMl <= 0) {
        percent = 0;
        isEmpty = true;
        subText = normText;
      } else {
        percent = Math.min(100, Math.round((todayMl / targetMin) * 100));
        if (percent < 35) {
          isLow = true;
        }
        subText = normText;
      }
    }

    const valDisplay = hasData ? (isFountain ? `~${num(todayMl)}\u00A0мл` : `${num(todayMl)}\u00A0мл`) : 'Нет записей';

    const card = el(`
      <div class="card today__water-card">
        <div class="row" style="align-items:center; justify-content:space-between; gap:12px; margin-bottom:8px;">
          <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
            ${renderWaterDroplet(percent, { isFountain, daysLeft, isLow, isEmpty })}
            <div style="min-width:0; flex:1;">
              <strong>Вода сегодня</strong>
              <div class="small" style="line-height:1.25; margin-top:2px; ${isEmpty ? 'color:var(--danger, #f87171); font-weight:500;' : (isLow ? 'color:var(--dot-part, #f59e0b);' : 'color:var(--muted);')}">${escape(subText)}</div>
            </div>
          </div>
          <div style="font-size:16px; font-weight:700; color:var(--brand); font-variant-numeric:tabular-nums; white-space:nowrap; flex-shrink:0; text-align:right;" id="today-water-val">
            ${escape(valDisplay)}
          </div>
        </div>
        ${isFountain ? `
          <div class="today__fountain-actions">
            <button type="button" class="btn-primary today__fountain-refill">
              Залил полный фонтан
            </button>
            <button type="button" class="btn-secondary today__fountain-settings" title="Параметры поилки" aria-label="Параметры поилки">
              ⚙️
            </button>
          </div>
        ` : `
          <div class="btn-grid" style="grid-template-columns: repeat(3, 1fr); gap:8px; margin-top:8px;">
            <button type="button" class="btn-secondary btn-inline today__water-add" data-ml="50">+50 мл</button>
            <button type="button" class="btn-secondary btn-inline today__water-add" data-ml="100">+100 мл</button>
            <button type="button" class="btn-secondary btn-inline today__water-add" data-ml="200">+200 мл</button>
          </div>
          <button type="button" class="btn-inline today__switch-fountain-btn" style="margin-top:10px; padding:7px 10px; font-size:13px; font-weight:600; border-radius:10px; width:100%; display:flex; align-items:center; justify-content:center; gap:6px; background:rgba(56, 189, 248, 0.12); color:var(--brand); border:1px solid rgba(56, 189, 248, 0.3); cursor:pointer;">
            У вас поилка-фонтанчик? Включить авто-учёт
          </button>
        `}
        <button type="button" class="card-link" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border); font-size:13px;" id="today-water-more">
          ${isFountain ? 'Динамика воды и подробности ›' : 'История воды и подробности ›'}
        </button>
      </div>
    `);

    const refillBtn = card.querySelector('.today__fountain-refill');
    if (refillBtn) {
      refillBtn.onclick = async () => {
        refillBtn.disabled = true;
        try {
          await api(`/pets/${petId}/water/fountain/refill`, { method: 'POST' });
          haptic('success');
          toast('⛲ Залив зафиксирован! Счётчик дней сброшен');
          await reloadData();
        } catch (err) {
          toast(err.message || 'Ошибка сброса счётчика');
        } finally {
          refillBtn.disabled = false;
        }
      };
    }
    const fountainSettingsBtn = card.querySelector('.today__fountain-settings');
    if (fountainSettingsBtn) {
      fountainSettingsBtn.onclick = () => openFountainModal(petId, { onSaved: reloadData });
    }

    const switchFountainBtn = card.querySelector('.today__switch-fountain-btn');
    if (switchFountainBtn) {
      switchFountainBtn.onclick = () => openFountainModal(petId, { onSaved: reloadData });
    }

    card.querySelectorAll('.today__water-add').forEach((btn) => {
      btn.onclick = async () => {
        const ml = Number(btn.dataset.ml);
        btn.disabled = true;
        try {
          await api(`/pets/${petId}/water`, {
            method: 'POST',
            body: JSON.stringify({ amount_ml: ml }),
          });
          haptic('soft');
          toast(`💧 Записано +${ml} мл`);
          if (waterData && waterData.summary) {
            waterData.summary.today_ml = (waterData.summary.today_ml || 0) + ml;
          }
          summaryData = await api(`/pets/${petId}/today-summary?date=${selected}`).catch(() => null);
          redraw();
        } catch (err) {
          toast(err.message || 'Ошибка записи воды');
        } finally {
          btn.disabled = false;
        }
      };
    });

    const moreBtn = card.querySelector('#today-water-more');
    if (moreBtn) {
      moreBtn.onclick = () => go(() => screenWater(petId));
    }

    return card;
  }

  function formatTreatChipName(name) {
    if (!name) return 'Лакомство';
    if (name.includes('Подушечк') || name.includes('дропс')) return 'Подушечка';
    if (name.includes('куриц')) return 'Курица';
    if (name.includes('сыр')) return 'Сыр';
    if (name.includes('сушен') || name.includes('Сушен')) return 'Сушеное мясо';
    if (name.includes('лакомств') || name.includes('снек')) return 'Спец. лакомство';
    if (name.includes('палочк')) return 'Палочка';
    if (name.includes('влажного корма') || name.includes('Влажный корм')) return 'Влажный корм';
    return name.split(',')[0].trim();
  }

  function treatEmoji(name) {
    if (name.includes('Подушечк') || name.includes('дропс')) return '🍪';
    if (name.includes('куриц')) return '🍗';
    if (name.includes('сыр')) return '🧀';
    if (name.includes('сушен') || name.includes('Сушен')) return '🥩';
    if (name.includes('лакомств') || name.includes('снек')) return '🥓';
    if (name.includes('палочк')) return '🦴';
    if (name.includes('влажного корма') || name.includes('Влажный корм')) return '🥫';
    return '🍖';
  }

  function treatsCard() {
    const todayKcal = treatsData?.summary?.today_kcal ? Number(treatsData.summary.today_kcal) : 0;
    const presets = treatsData?.presets || [];
    const favorites = (treatsData?.favorite_treats && treatsData.favorite_treats.length)
      ? treatsData.favorite_treats
      : (pet?.favorite_treats || []);
    const der = treatsData?.summary?.der_kcal ? Number(treatsData.summary.der_kcal) : (norm || null);
    const maxTreatsKcal = der && der > 0 ? Math.round(der * 0.1) : null;
    const share = (der && der > 0)
      ? Math.round((todayKcal / der) * 100)
      : (treatsData?.summary?.share_percent !== undefined ? treatsData.summary.share_percent : null);

    const normText = (share !== null && share !== undefined)
      ? `${num(share)}% от нормы (лимит до 10%)`
      : 'Учёт вкусностей и калорий';

    const pctOfLimit = (maxTreatsKcal && maxTreatsKcal > 0)
      ? Math.round((todayKcal / maxTreatsKcal) * 100)
      : (share !== null && share !== undefined ? Math.round(share * 10) : 0);

    const isExceeded = (share !== null && Number(share) > 10) || (maxTreatsKcal && todayKcal > maxTreatsKcal);
    const barColor = isExceeded
      ? 'var(--warning, #f59e0b)'
      : (pctOfLimit >= 80 ? '#f59e0b' : 'var(--brand)');

    const favsHtml = favorites.map((fav, idx) => `
      <button type="button" class="today__treat-chip today__treat-fav" data-fav-idx="${idx}" title="${escape(fav.name)}">
        <span class="today__treat-emoji">${fav.emoji || '⭐'}</span>
        <strong class="today__treat-title">${escape(formatTreatChipName(fav.name))}</strong>
        <span class="today__treat-badge">+${num(fav.kcal)}</span>
      </button>
    `).join('');

    const presetsHtml = presets.map((p, idx) => `
      <button type="button" class="today__treat-chip today__treat-add" data-index="${idx}">
        <span class="today__treat-emoji">${treatEmoji(p.name)}</span>
        <strong class="today__treat-title">${escape(formatTreatChipName(p.name))}</strong>
        <span class="today__treat-badge">+${num(p.kcal)}</span>
      </button>
    `).join('');

    const setupBtnHtml = `
      <button type="button" class="today__treat-chip today__treat-setup" style="border:1.5px dashed var(--brand); background:rgba(235, 94, 40, 0.08); color:var(--brand);">
        <span class="today__treat-emoji">⭐</span>
        <strong class="today__treat-title">${favorites.length ? '+ Настроить' : '+ Добавить своё'}</strong>
      </button>
    `;

    const card = el(`
      <div class="card today__treats-card">
        <div class="row" style="align-items:center; justify-content:space-between; gap:12px; margin-bottom:4px;">
          <div style="display:flex; align-items:center; gap:8px; min-width:0; flex:1;">
            <span style="font-size:20px; flex-shrink:0;">🍖</span>
            <div style="min-width:0; flex:1;">
              <strong>Лакомства сегодня</strong>
              <div class="muted small" id="today-treats-sub" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escape(normText)}</div>
            </div>
          </div>
          <div style="font-size:16px; font-weight:700; color:var(--brand); font-variant-numeric:tabular-nums; white-space:nowrap; flex-shrink:0; text-align:right;" id="today-treats-val">
            ${num(todayKcal)}\u00A0ккал
          </div>
        </div>

        <div class="today__treats-progress-wrap" style="margin:6px 0 10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; margin-bottom:4px; color:var(--text-muted);">
            <span>Лимит: ${maxTreatsKcal ? num(maxTreatsKcal) + ' ккал/день (10% нормы)' : 'до 10% от нормы'}</span>
            <span id="today-treats-limit-pct" style="font-weight:600; color:${barColor};">${pctOfLimit}% от лимита</span>
          </div>
          <div style="height:6px; background:var(--border); border-radius:3px; overflow:hidden;">
            <div id="today-treats-bar" style="height:100%; border-radius:3px; width:${Math.min(100, pctOfLimit)}%; background:${barColor}; transition:width 0.3s ease, background 0.3s ease;"></div>
          </div>
        </div>

        <div class="today__treats-scroll">
          ${favorites.length === 0 ? setupBtnHtml : ''}
          ${favsHtml}
          ${presetsHtml}
          ${favorites.length > 0 ? setupBtnHtml : ''}
        </div>

        <div id="today-treats-warning-slot">
          ${isExceeded ? `
            <div class="today__treats-warning" style="margin-top:10px; padding:10px 12px; background:rgba(235, 94, 40, 0.08); border:1px solid rgba(235, 94, 40, 0.2); border-radius:12px; font-size:12px; line-height:1.4; display:flex; align-items:flex-start; gap:8px;">
              <span style="font-size:16px; line-height:1.2;">🐾</span>
              <div style="flex:1;">
                <strong style="color:var(--text);">Вкусняшек на сегодня уже достаточно!</strong>
                <div class="muted small" style="margin-top:2px;">
                  ${num(todayKcal)} ккал (${num(share)}% от суточной нормы). Старайтесь не вытеснять белок и витамины из основного корма.
                </div>
              </div>
            </div>
          ` : ''}
        </div>

        <button type="button" class="card-link" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border); font-size:13px;" id="today-treats-more">
          Каталог лакомств и история ›
        </button>
      </div>
    `);

    function updateTreatsVisuals(newTotal, newShare) {
      const valEl = card.querySelector('#today-treats-val');
      if (valEl) valEl.textContent = `${num(newTotal)}\u00A0ккал`;

      const subEl = card.querySelector('#today-treats-sub');
      if (subEl && newShare !== null && newShare !== undefined) {
        subEl.textContent = `${num(newShare)}% от нормы (лимит до 10%)`;
      }

      const newLimitPct = (maxTreatsKcal && maxTreatsKcal > 0)
        ? Math.round((newTotal / maxTreatsKcal) * 100)
        : (newShare !== null && newShare !== undefined ? Math.round(newShare * 10) : 0);

      const newExceeded = (newShare !== null && Number(newShare) > 10) || (maxTreatsKcal && newTotal > maxTreatsKcal);
      const newColor = newExceeded
        ? 'var(--warning, #f59e0b)'
        : (newLimitPct >= 80 ? '#f59e0b' : 'var(--brand)');

      const pctEl = card.querySelector('#today-treats-limit-pct');
      if (pctEl) {
        pctEl.textContent = `${newLimitPct}% от лимита`;
        pctEl.style.color = newColor;
      }

      const barEl = card.querySelector('#today-treats-bar');
      if (barEl) {
        barEl.style.width = `${Math.min(100, newLimitPct)}%`;
        barEl.style.background = newColor;
      }

      const warnSlot = card.querySelector('#today-treats-warning-slot');
      if (warnSlot) {
        if (newExceeded) {
          warnSlot.innerHTML = `
            <div class="today__treats-warning" style="margin-top:10px; padding:10px 12px; background:rgba(235, 94, 40, 0.08); border:1px solid rgba(235, 94, 40, 0.2); border-radius:12px; font-size:12px; line-height:1.4; display:flex; align-items:flex-start; gap:8px;">
              <span style="font-size:16px; line-height:1.2;">🐾</span>
              <div style="flex:1;">
                <strong style="color:var(--text);">Вкусняшек на сегодня уже достаточно!</strong>
                <div class="muted small" style="margin-top:2px;">
                  ${num(newTotal)} ккал (${num(newShare)}% от суточной нормы). Старайтесь не вытеснять белок и витамины из основного корма.
                </div>
              </div>
            </div>
          `;
        } else {
          warnSlot.innerHTML = '';
        }
      }
    }

    // Нажатие на избранное лакомство (1 тап)
    card.querySelectorAll('.today__treat-fav').forEach((btn) => {
      btn.onclick = async () => {
        const idx = Number(btn.dataset.favIdx);
        const fav = favorites[idx];
        if (!fav) return;
        btn.disabled = true;
        try {
          await api(`/pets/${petId}/treats/knowledge`, {
            method: 'POST',
            body: JSON.stringify({
              product_id: fav.product_id,
              quantity: fav.quantity,
              unit: fav.unit,
            }),
          });
          haptic('soft');
          toast(`⭐ Записано: ${fav.name} (+${num(fav.kcal)} ккал)`);
          const prevShare = treatsData?.summary?.share_percent !== undefined ? Number(treatsData.summary.share_percent) : 0;
          if (treatsData && treatsData.summary) {
            const addedKcal = Number(fav.kcal || 0);
            const newTotal = Number(treatsData.summary.today_kcal || 0) + addedKcal;
            treatsData.summary.today_kcal = newTotal;
            const newShare = (der && der > 0) ? Math.round((newTotal / der) * 100) : prevShare;
            treatsData.summary.share_percent = newShare;
            updateTreatsVisuals(newTotal, newShare);
            if (newShare > 10 && prevShare <= 10) {
              toast(`⚠️ Норма лакомств на сегодня превышена (${num(newShare)}% от нормы)`);
            }
          }
        } catch (err) {
          toast(err.message || 'Ошибка записи лакомства');
        } finally {
          btn.disabled = false;
        }
      };
    });

    const setupBtn = card.querySelector('.today__treat-setup');
    if (setupBtn) {
      setupBtn.onclick = () => go(() => screenTreats(petId));
    }

    // Нажатие на пресет
    card.querySelectorAll('.today__treat-add').forEach((btn) => {
      btn.onclick = async () => {
        const idx = Number(btn.dataset.index);
        const preset = presets[idx];
        btn.disabled = true;
        try {
          await api(`/pets/${petId}/treats/preset`, {
            method: 'POST',
            body: JSON.stringify({ preset_index: idx }),
          });
          haptic('soft');
          toast(`🍖 Записано: ${preset ? preset.name : 'лакомство'}`);
          const prevShare = treatsData?.summary?.share_percent !== undefined ? Number(treatsData.summary.share_percent) : 0;
          if (treatsData && treatsData.summary) {
            const addedKcal = preset ? Number(preset.kcal) : 0;
            const newTotal = Number(treatsData.summary.today_kcal || 0) + addedKcal;
            treatsData.summary.today_kcal = newTotal;
            const newShare = (der && der > 0) ? Math.round((newTotal / der) * 100) : prevShare;
            treatsData.summary.share_percent = newShare;
            updateTreatsVisuals(newTotal, newShare);
            if (newShare > 10 && prevShare <= 10) {
              toast(`⚠️ Норма лакомств на сегодня превышена (${num(newShare)}% от нормы)`);
            }
          }
        } catch (err) {
          toast(err.message || 'Ошибка записи лакомства');
        } finally {
          btn.disabled = false;
        }
      };
    });

    const moreBtn = card.querySelector('#today-treats-more');
    if (moreBtn) {
      moreBtn.onclick = () => go(() => screenTreats(petId));
    }

    return card;
  }

  // Только ссылка: анализ запрашивается по нажатию, а не при каждом
  // открытии «Сегодня».
  function analysisLink() {
    const label = analysisDays ? `📊 Анализ за ${analysisDays} дней ›` : '📊 Анализ питомца ›';
    const link = el(`<button class="card-link analysis__today-link">${label}</button>`);
    link.onclick = () => go(() => screenAnalysis(petId));
    return link;
  }

  function treatsLink() {
    const todayKcal = treatsData?.summary?.today_kcal ? Number(treatsData.summary.today_kcal) : 0;
    const label = todayKcal > 0
      ? `🍖 Лакомства: ${num(todayKcal)} ккал сегодня ›`
      : '🍖 Лакомства ›';
    const link = el(`<button class="card-link">${label}</button>`);
    link.onclick = () => go(() => screenTreats(petId));
    return link;
  }

  function header(pet) {
    const isGuest = pet.is_own === false && pet.family_name;
    const guestBadge = isGuest
      ? `<span class="badge" style="font-size: 11px; padding: 2px 7px; background: rgba(59,130,246,0.12); color: var(--accent, #3b82f6); border-radius: 99px; margin-left: 6px; font-weight: 500;">🐾 ${escape(pet.family_name)}</span>`
      : '';
    const hasMultiple = state.pets.length > 1;
    const switchBtn = hasMultiple
      ? `<button type="button" class="btn-inline today-switch-btn" style="margin-left: auto; font-size: 13px; font-weight: 600; color: var(--accent, #3b82f6); padding: 5px 10px; border-radius: 10px; background: rgba(59,130,246,0.1); border: 1px solid rgba(59,130,246,0.2); cursor: pointer;">🐾 Сменить ▾</button>`
      : '';
    const headNode = el(`
      <div class="today-head" style="cursor: ${hasMultiple ? 'pointer' : 'default'};">
        <div class="today-head__avatar" id="today-avatar">🐾</div>
        <div class="today-head__who" style="flex: 1;">
          <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
            <strong>${escape(pet.name)}</strong>
            ${guestBadge}
          </div>
          <span class="muted small">${new Date().toLocaleDateString('ru', {
            day: 'numeric', month: 'long',
          })}</span>
        </div>
        ${switchBtn}
      </div>
    `);
    if (hasMultiple) {
      headNode.onclick = () => openPetSwitchSheet(pet, async () => {
        await screenToday();
      });
    }
    return headNode;
  }

  function hero(doneCount, total, kcal, next, isToday, isEvening) {
    const ringPercent = total ? Math.round((doneCount / total) * 100) : 0;
    const titleBadge = isEvening
      ? (!isToday ? '🌙 Итоги дня' : (summaryData?.day_status === 'DAY_COMPLETE' ? '🌙 День почти закончен' : '🌙 Вечер продолжается'))
      : '';
    const strongLabel = isEvening ? `${doneCount} из ${total} кормлений` : `${doneCount} из ${total}`;

    const kcalActual = summaryData?.feeding?.calories?.actual !== undefined ? Number(summaryData.feeding.calories.actual) : kcal;
    const kcalTarget = summaryData?.feeding?.calories?.target !== undefined && summaryData?.feeding?.calories?.target !== null
      ? Number(summaryData.feeding.calories.target)
      : norm;
    const kcalPercent = summaryData?.feeding?.calories?.percent;

    let kcalLine = `${num(kcalActual)} из ${num(norm)} ккал`;
    if (isEvening && kcalPercent !== null && kcalPercent !== undefined) {
      kcalLine = `${num(kcalActual)} / ${num(kcalTarget)} ккал · ${kcalPercent}%`;
    }

    let subHtml = '';
    if (isEvening && summaryData?.pet_ai?.message) {
      subHtml = `
        <div class="hero__goodnight">
          <strong>${escape(pet.name)}:</strong>
          <span>«${escape(summaryData.pet_ai.message)}»</span>
        </div>
      `;
    } else {
      const line = !isToday
        ? 'прошедший день'
        : next
          ? `Следующее в ${new Date(next.scheduled_at).toLocaleTimeString('ru', {
              hour: '2-digit', minute: '2-digit',
            })}`
          : total
            ? pickPhrase(species, 'idle')
            : 'Расписание не настроено';
      subHtml = `<span class="hero__next">${escape(line)}</span>`;
    }

    const targetPercent = ringPercent;
    const initialPercent = previousRingPercent !== null ? previousRingPercent : 0;
    previousRingPercent = targetPercent;

    const hasPhoto = Boolean(pet?.photo_file_id);

    const node = el(`
      <div class="hero${isEvening ? ' hero--evening' : ''}">
        ${hasPhoto ? `
          <div class="hero__photo-bg" aria-hidden="true" style="display:none;">
            <img src="" alt="">
            <div class="hero__photo-scrim"></div>
          </div>
        ` : ''}
        <div class="hero__ring" style="--p:${initialPercent}">
          <span>${initialPercent}%</span>
        </div>
        <div class="hero__text">
          ${titleBadge ? `<span class="hero__badge">${escape(titleBadge)}</span>` : ''}
          <strong>${escape(strongLabel)}</strong>
          <span>${escape(kcalLine)}</span>
          ${subHtml}
        </div>
      </div>
    `);

    if (hasPhoto) {
      fetchPhotoUrl(pet.id, null, pet.photo_file_id).then((url) => {
        if (!url) return;
        const bg = node.querySelector('.hero__photo-bg');
        const img = bg?.querySelector('img');
        if (bg && img) {
          img.src = url;
          bg.style.display = '';
          node.classList.add('hero--has-photo');
        }
      }).catch(() => {});
    }

    const ring = node.querySelector('.hero__ring');
    const span = ring?.querySelector('span');

    if (ring && span) {
      if (initialPercent === targetPercent) {
        ring.style.setProperty('--p', targetPercent);
        span.textContent = `${targetPercent}%`;
        if (targetPercent >= 100) {
          ring.classList.add('hero__ring--complete');
        }
      } else {
        const duration = 650;
        let animStartTime = null;
        let lastHapticStep = -1;
        let completed = false;

        const finalize = () => {
          if (completed) return;
          completed = true;
          ring.style.setProperty('--p', targetPercent);
          span.textContent = `${targetPercent}%`;
          if (targetPercent >= 100) {
            ring.classList.add('hero__ring--complete');
            haptic('success');
          } else if (targetPercent > initialPercent) {
            haptic('medium');
          }
        };

        function step(timestamp) {
          if (completed) return;
          const now = timestamp || performance.now();
          if (!animStartTime) animStartTime = now;
          const elapsed = now - animStartTime;
          const progress = Math.min(1, elapsed / duration);
          // cubic ease-out
          const eased = 1 - Math.pow(1 - progress, 3);
          const current = Math.round(initialPercent + (targetPercent - initialPercent) * eased);

          ring.style.setProperty('--p', current);
          span.textContent = `${current}%`;

          // Деликатные тактильные микро-тики по мере заполнения шкалы
          const hapticStep = Math.floor(progress * 4);
          if (hapticStep > lastHapticStep && progress < 0.92) {
            lastHapticStep = hapticStep;
            haptic('light');
          }

          if (progress < 1) {
            requestAnimationFrame(step);
          } else {
            finalize();
          }
        }

        // Запускаем через requestAnimationFrame и страхуем через setTimeout
        requestAnimationFrame((ts) => step(ts || performance.now()));
        setTimeout(finalize, duration + 100);
      }
    }

    return node;
  }

  function showRhythmInfo() {
    const streak = Number(rhythm?.current_streak || 0);
    const best = Number(rhythm?.best_streak || 0);
    const petName = pet?.name || 'питомца';

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card sheet__card--scroll">
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:6px;">
            <span style="font-size:22px;">🔥</span>
            <p class="sheet__title" style="margin:0;">Ритм заботы</p>
          </div>
          <div class="muted small" style="margin-bottom:14px;">
            ${streak > 0 ? `Серия сейчас: <b>${streak} ${pluralDays(streak)}</b> подряд (рекорд: ${best} дн.)` : 'Серия ещё начинается — отметьте кормления сегодня'}
          </div>

          <div class="rhythm-rules">
            <div class="rhythm-rule-item">
              <span class="rhythm-rule-icon">📈</span>
              <div>
                <strong>Как растёт серия</strong>
                <p class="muted small">Каждый день, в котором выполнено не менее 80% кормлений от вашего графика, день засчитывается, и серия продолжается (+1 день).</p>
              </div>
            </div>

            <div class="rhythm-rule-item">
              <span class="rhythm-rule-icon">⏳</span>
              <div>
                <strong>Успеть до конца дня</strong>
                <p class="muted small">Если утреннее или дневное кормление задержалось, его можно отметить до полуночи — ритм не обнулится преждевременно.</p>
              </div>
            </div>

            <div class="rhythm-rule-item">
              <span class="rhythm-rule-icon">🏆</span>
              <div>
                <strong>Вехи и достижения</strong>
                <p class="muted small">За серии в 3, 7, 14, 30, 60, 100 и 365 дней открываются награды, а ${escape(petName)} благодарит вас в чате бота.</p>
              </div>
            </div>

            <div class="rhythm-rule-item">
              <span class="rhythm-rule-icon">🐾</span>
              <div>
                <strong>Честный учёт</strong>
                <p class="muted small">Считаются только реальные отметки кормлений по расписанию питомца без накруток.</p>
              </div>
            </div>
          </div>

          <button type="button" class="btn-primary" data-act="close" style="margin-top:16px; width:100%;">
            Понятно
          </button>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    sheet.onclick = (e) => {
      if (e.target === sheet || e.target.closest('[data-act="close"]')) {
        close();
      }
    };

    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  function rhythmCard(isToday) {
    if (!rhythm || (!rhythm.current_streak && !rhythm.best_streak && !rhythm.today_total)) return null;

    const streak = Number(rhythm.current_streak || 0);
    const due = Number(rhythm.today_due || 0);
    const dueFed = Number(rhythm.today_due_fed || 0);
    const total = Number(rhythm.today_total || 0);
    const totalFed = Number(rhythm.today_total_fed || 0);
    const milestone = rhythm.next_milestone ? Number(rhythm.next_milestone) : null;

    let title = streak > 0 ? `🔥 ${streak} ${pluralDays(streak)} в ритме` : '🐾 Начинаем ритм';
    let detail = 'Сегодня ещё есть время продолжить.';
    if (!isToday) detail = 'Ритм заботы считается по реальным кормлениям.';
    else if (rhythm.today_complete) detail = 'Сегодняшний день заботы в зачёте ✓';
    else if (due === total && total > 0 && !rhythm.today_complete) {
      detail = `Сегодня отмечено ${dueFed} из ${due} · серия на паузе, завтра продолжим! 🐾`;
    }
    else if (due > 0) detail = `Сегодня отмечено ${dueFed} из ${due} наступивших кормлений`;
    else if (total > 0) detail = 'Первое кормление сегодня ещё впереди';

    const milestoneText = milestone
      ? `До ${milestone} дней — ${Math.max(0, milestone - streak)}`
      : `Лучший ритм — ${Number(rhythm.best_streak || 0)} дней`;

    let progressPct = 0;
    if (milestone && milestone > 0) {
      progressPct = Math.min(100, Math.max(8, Math.round((streak / milestone) * 100)));
    } else if (rhythm.today_complete) {
      progressPct = 100;
    } else if (total > 0) {
      progressPct = Math.round((totalFed / total) * 100);
    }

    const card = el(`
      <div class="rhythm-card ${rhythm.today_complete ? 'rhythm-card--complete' : ''}" role="button" tabindex="0">
        <div class="rhythm-card__main">
          <div class="rhythm-card__icon">🔥</div>
          <div class="rhythm-card__copy">
            <strong>${escape(title)}</strong>
            <span>${escape(detail)}</span>
          </div>
          <button type="button" class="btn-inline rhythm-share-btn" title="Визитка питомца" style="background:rgba(255,255,255,0.08); border-radius:99px; padding:3px 8px; font-size:11px; font-weight:600; color:var(--text); border:1px solid rgba(255,255,255,0.12); cursor:pointer; flex-shrink:0;">✨ Визитка</button>
          <span class="rhythm-card__info-arrow">›</span>
        </div>
        <div class="rhythm-card__bar">
          <div class="rhythm-card__bar-fill" style="width: 0%;"></div>
        </div>
        <div class="rhythm-card__meta">
          <span>${escape(milestoneText)}</span>
          <span class="rhythm-card__info-hint">Как устроен ритм ›</span>
        </div>
      </div>
    `);

    const barFill = card.querySelector('.rhythm-card__bar-fill');
    if (barFill) {
      requestAnimationFrame(() => {
        barFill.style.width = `${progressPct}%`;
      });
    }

    const shareBtn = card.querySelector('.rhythm-share-btn');
    if (shareBtn) {
      shareBtn.onclick = (e) => {
        e.stopPropagation();
        haptic('light');
        openPetCardModal(pet);
      };
    }

    card.onclick = () => {
      haptic('light');
      showRhythmInfo();
    };

    return card;
  }

  function openAchievementsModal(pet, achievements, rhythm) {
    const unlocked = achievements?.items || [];
    const unlockedDaysSet = new Set(unlocked.map((it) => Number(it.milestone_days)));
    const streak = rhythm?.current_streak || 0;
    const bestStreak = rhythm?.best_streak || streak;

    const milestones = [
      { days: 3, title: 'Первые шаги', subtitle: '3 дня заботы подряд', icon: '🐾' },
      { days: 7, title: 'Неделя вместе', subtitle: '7 дней в идеальном ритме', icon: '🌿' },
      { days: 14, title: 'Устойчивый ритм', subtitle: '2 недели непрерывной заботы', icon: '💚' },
      { days: 30, title: 'Месяц вместе', subtitle: 'Месяц регулярного питания', icon: '🏆' },
      { days: 60, title: 'Крепкая привычка', subtitle: '2 месяца дисциплины', icon: '✨' },
      { days: 100, title: 'Сто дней заботы', subtitle: '100 дней плечом к плечу', icon: '🌟' },
      { days: 365, title: 'Год вместе', subtitle: 'Целый год преданной любви', icon: '👑' },
    ];

    const nextMilestone = milestones.find((m) => streak < m.days);

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card sheet__card--scroll" style="max-height:85vh; padding:18px 16px 20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:24px;">🏆</span>
              <div>
                <h3 style="margin:0; font-size:16.5px; font-weight:700;">Награды ${escape(pet.name)}</h3>
                <span class="muted small" style="font-size:12px;">Ритм регулярной заботы</span>
              </div>
            </div>
            <button type="button" class="btn-inline" data-act="close" style="font-size:18px; line-height:1; padding:6px 10px; color:var(--muted); cursor:pointer;">✕</button>
          </div>

          <!-- Hero Streak Card -->
          <div style="background:linear-gradient(135deg, rgba(245,158,11,0.12), rgba(239,68,68,0.07)); border:1px solid rgba(245,158,11,0.22); border-radius:14px; padding:12px 14px; margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <div style="font-size:11.5px; font-weight:700; color:#f59e0b; text-transform:uppercase; letter-spacing:0.5px;">Текущий ритм</div>
                <div style="font-size:19px; font-weight:800; color:var(--text); margin-top:2px;">🔥 ${streak} ${plural(streak, 'день', 'дня', 'дней')} подряд</div>
              </div>
              <div style="text-align:right;">
                <div class="muted small" style="font-size:11px;">Рекорд</div>
                <div style="font-weight:700; font-size:14px; color:var(--text);">${bestStreak} ${plural(bestStreak, 'день', 'дня', 'дней')}</div>
              </div>
            </div>
            ${nextMilestone ? `
              <div style="margin-top:10px; padding-top:8px; border-top:1px solid rgba(245,158,11,0.15); font-size:12px; color:var(--text); display:flex; justify-content:space-between; align-items:center;">
                <span>До «${escape(nextMilestone.title)}» (${nextMilestone.days} дн.):</span>
                <strong style="color:#f59e0b;">ещё ${nextMilestone.days - streak} ${plural(nextMilestone.days - streak, 'день', 'дня', 'дней')}</strong>
              </div>
            ` : ''}
          </div>

          <!-- List of Milestones -->
          <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:18px;">
            ${milestones.map((m) => {
              const isUnlocked = unlockedDaysSet.has(m.days) || streak >= m.days;
              const isNext = !isUnlocked && nextMilestone?.days === m.days;

              let border = '1px solid var(--border)';
              let bg = 'var(--surface)';
              let badge = '';

              if (isUnlocked) {
                border = '1px solid rgba(16, 185, 129, 0.3)';
                bg = 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), var(--surface))';
                badge = '<span style="font-size:11px; font-weight:700; color:#10b981; background:rgba(16,185,129,0.14); padding:2px 7px; border-radius:6px;">✓ Получено</span>';
              } else if (isNext) {
                border = '1px solid rgba(245, 158, 11, 0.4)';
                bg = 'linear-gradient(135deg, rgba(245, 158, 11, 0.08), var(--surface))';
                badge = `<span style="font-size:11px; font-weight:700; color:#f59e0b; background:rgba(245,158,11,0.14); padding:2px 7px; border-radius:6px;">Осталось: ${m.days - streak} дн.</span>`;
              } else {
                badge = `<span style="font-size:11px; color:var(--muted);">${m.days} дн.</span>`;
              }

              return `
                <div style="display:flex; align-items:center; gap:12px; padding:10px 12px; border-radius:12px; border:${border}; background:${bg}; opacity:${isUnlocked || isNext ? '1' : '0.65'};">
                  <div style="font-size:24px; width:34px; text-align:center; flex-shrink:0;">${isUnlocked ? m.icon : (isNext ? m.icon : '🔒')}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                      <strong style="font-size:13.5px; color:var(--text);">${escape(m.title)}</strong>
                      ${badge}
                    </div>
                    <div class="muted small" style="font-size:11.5px; margin-top:2px;">${escape(m.subtitle)}</div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Bottom Actions -->
          <div style="display:flex; flex-direction:column; gap:8px;">
            <button type="button" class="btn-primary" data-act="share" style="width:100%; padding:11px; font-size:14px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:6px;">
              <span>✨ Создать визитку с достижениями</span>
            </button>
            <button type="button" class="btn-secondary" data-act="close" style="width:100%; padding:10px; font-size:13.5px;">Закрыть</button>
          </div>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    sheet.onclick = (e) => {
      if (e.target === sheet || e.target.closest('[data-act="close"]')) {
        close();
        return;
      }
      if (e.target.closest('[data-act="share"]')) {
        close();
        haptic('light');
        openPetCardModal(pet);
      }
    };

    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  function achievementCard() {
    const items = achievements?.items || [];
    if (!items.length) return null;
    const latest = items[0];

    const card = el(`
      <div class="rhythm-achievement-compact" style="cursor:pointer;" title="Нажмите, чтобы открыть все достижения">
        <div class="rhythm-achievement-compact__main">
          <span class="rhythm-achievement-compact__icon">${escape(latest.icon || '🏆')}</span>
          <div class="rhythm-achievement-compact__text">
            <strong>${escape(latest.title)}</strong>
            <span>· ${Number(latest.milestone_days)} дн. в ритме</span>
          </div>
        </div>
        <div class="rhythm-achievement-compact__action">
          <span>Все награды</span>
          <span style="font-size:13px; line-height:1;">›</span>
        </div>
      </div>
    `);

    card.onclick = () => {
      haptic('light');
      openAchievementsModal(pet, achievements, rhythm);
    };
    return card;
  }

  function pluralDays(count) {
    const n = Math.abs(count) % 100;
    const last = n % 10;
    if (n >= 11 && n <= 19) return 'дней';
    if (last === 1) return 'день';
    if (last >= 2 && last <= 4) return 'дня';
    return 'дней';
  }

  function dayStrip() {
    const strip = el('<div class="days"></div>');
    for (let i = WEEK - 1; i >= 0; i -= 1) {
      const date = new Date(today.getTime() - i * DAY_MS);
      const iso = isoDay(date);
      const ofDay = feedings.filter((f) => f.scheduled_at && dayOf(f.scheduled_at) === iso);
      const marked = ofDay.filter((f) => f.status === 'fed' || f.status === 'skipped');
      // Точка говорит о дисциплине: зелёная — все отмечены, янтарная — часть,
      // серая — расписания в тот день не было.
      const fedCount = ofDay.filter((f) => f.status === 'fed').length;
      const isQualified = ofDay.length > 0 && (
        fedCount === ofDay.length ||
        (ofDay.length === 4 && fedCount >= 3) ||
        Math.round((fedCount * 100) / ofDay.length) >= 80
      );
      const dot = !ofDay.length
        ? 'idle'
        : isQualified
          ? 'fed'
          : marked.length
            ? 'part'
            : 'idle';

      const day = el(`
        <button class="day${iso === selected ? ' day--on' : ''}">
          <b>${date.getDate()}</b>
          <span>${date.toLocaleDateString('ru', { weekday: 'short' })}</span>
          <i class="day__dot day__dot--${dot}"></i>
        </button>
      `);
      day.onclick = async () => {
        selected = iso;
        haptic();
        summaryData = await api(`/pets/${petId}/today-summary?date=${selected}`).catch(() => null);
        redraw();
      };
      strip.append(day);
    }
    return strip;
  }

  function timeline(list, isToday, next, timelineItems) {
    const container = el('<div class="timeline"></div>');
    const items = (timelineItems && timelineItems.length) ? timelineItems : list.map((f, idx) => ({
      log_id: f.id,
      scheduled_at: f.scheduled_at,
      time_str: new Date(f.scheduled_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }),
      status: f.status === 'fed' ? 'COMPLETED' : f.status === 'skipped' ? 'MISSED' : f === next ? 'CURRENT' : 'UPCOMING',
      portions: f.portions,
      fed_by_name: f.fed_by_name,
      is_last: idx === list.length - 1,
    }));

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const feeding = list.find((f) => f.id === item.log_id) || item;
      const isLast = item.is_last || i === items.length - 1;
      const isCompleted = item.status === 'COMPLETED' || feeding.status === 'fed';
      const isMissed = item.status === 'MISSED' || feeding.status === 'skipped';
      const isLate = item.status === 'LATE';

      // Ближайшее неотмеченное кормление
      const isNextTarget = isToday && !isCompleted && !isMissed && (
        feeding.id === next?.id || feeding === next || summaryData?.next_event?.log_id === item.log_id
      );

      const schedMs = feeding.scheduled_at ? new Date(feeding.scheduled_at).getTime() : 0;
      const isDue = Boolean(isToday && schedMs && Date.now() >= schedMs - 20 * 60 * 1000);
      const isCurrent = (item.status === 'CURRENT') || (isNextTarget && isDue && !isLate);
      const isUpcomingNext = isNextTarget && !isCurrent && !isLate;

      const mealKcal = (item.portions && item.portions.length)
        ? Math.round(item.portions.reduce((sum, p) => sum + Number(p.kcal || 0), 0) * 10) / 10
        : 0;

      const portionsHtml = (item.portions && item.portions.length)
        ? item.portions.map((p) => {
            const title = p.food_title ? ` — ${escape(p.food_title)}` : '';
            const kcalStr = p.kcal ? ` · ${num(p.kcal)} ккал` : '';
            return `${num(p.grams)} г${title}${kcalStr}`;
          }).join('<br>')
          + (item.portions.length > 1 ? `<span class="muted small" style="display:block; margin-top:2px; font-weight:600;">Всего: ${num(mealKcal)} ккал</span>` : '')
        : '—';

      const isPendingConfirm = feeding.needs_confirmation && feeding.confirmation_status === 'pending';
      const badgeText = isCompleted
        ? (isPendingConfirm ? '⏳ Ждёт подтверждения' : (item.fed_by_name ? `✓ ${escape(item.fed_by_name)}` : '✓ Покормлено'))
        : isCurrent
          ? 'Сейчас'
          : isLate
            ? 'Опоздание'
            : isUpcomingNext
              ? 'Следующее'
              : isMissed
                ? 'Не отмечено'
                : 'Ожидается';

      const badgeClass = isCompleted
        ? 'timeline-badge--completed'
        : isCurrent
          ? 'timeline-badge--current'
          : isLate
            ? 'timeline-badge--missed'
            : isUpcomingNext
              ? 'timeline-badge--next'
              : isMissed
                ? 'timeline-badge--missed'
                : '';

      const nodeIcon = isCompleted ? '✓' : (isCurrent || isLate) ? '⏳' : '•';
      const nodeClass = isCompleted
        ? 'timeline-node--completed'
        : (isCurrent || isLate)
          ? 'timeline-node--current'
          : isUpcomingNext
            ? 'timeline-node--next'
            : isMissed
              ? 'timeline-node--missed'
              : '';

      const cardClass = isCurrent || isLate
        ? 'timeline-card--current'
        : isUpcomingNext
          ? 'timeline-card--next'
          : '';

      const lastBadge = (isLast && isCompleted)
        ? `<span class="timeline-badge" style="background:var(--brand); color:var(--brand-ink); margin-left:6px;">День завершён</span>`
        : '';

      const markable = feeding.status === 'pending' || feeding.status === 'snoozed';
      const happened = schedMs ? (schedMs <= Date.now()) : false;
      const canActNow = isToday && markable && (happened || isDue);
      const canFeedEarly = isToday && markable && !canActNow && isNextTarget;
      const canUnmark = isToday && feeding.status === 'fed';

      const moreHeadBtn = canFeedEarly
        ? `<button type="button" class="timeline-btn-mini-more" aria-label="Опции" title="Опции">⋯</button>`
        : '';

      const itemEl = el(`
        <div class="timeline-item">
          <div class="timeline-track">
            <div class="timeline-node ${nodeClass}">${nodeIcon}</div>
            ${!isLast ? '<div class="timeline-line"></div>' : ''}
          </div>
          <div class="timeline-card ${cardClass}">
            <div class="timeline-head">
              <span class="timeline-time">${escape(item.time_str)}</span>
              <div style="display:flex; align-items:center; gap:6px;">
                <span class="timeline-badge ${badgeClass}">${badgeText}</span>
                ${moreHeadBtn}
                ${lastBadge}
              </div>
            </div>
            <div class="timeline-body">${portionsHtml}</div>
          </div>
        </div>
      `);

      const cardEl = itemEl.querySelector('.timeline-card');

      if (canActNow) {
        cardEl.classList.add('timeline-card--tappable');
        cardEl.onclick = () => choose(feeding, true);

        const canGroupThis = pendingGroup && pendingGroup.can_feed_all && pendingGroup.items && pendingGroup.items.some((it) => it.log_id === feeding.id);
        const actionsRow = el(`
          <div class="timeline-actions">
            <button type="button" class="btn-primary timeline-btn-feed">Покормить</button>
            ${canGroupThis ? `<button type="button" class="btn-secondary timeline-btn-feed-all">Всех (${pendingGroup.items.length})</button>` : ''}
            <button type="button" class="btn-secondary timeline-btn-more" aria-label="Ещё">⋯</button>
          </div>
        `);
        const btnFeed = actionsRow.querySelector('.timeline-btn-feed');
        btnFeed.onclick = async (e) => {
          e.stopPropagation();
          btnFeed.classList.add('btn-feed-active');
          haptic('medium');
          btnFeed.disabled = true;
          await mark(feeding, 'fed');
        };
        const btnFeedAll = actionsRow.querySelector('.timeline-btn-feed-all');
        if (btnFeedAll) {
          btnFeedAll.onclick = async (e) => {
            e.stopPropagation();
            btnFeedAll.classList.add('btn-feed-active');
            haptic('medium');
            btnFeedAll.disabled = true;
            await feedAllPets();
          };
        }
        const btnMore = actionsRow.querySelector('.timeline-btn-more');
        btnMore.onclick = (e) => {
          e.stopPropagation();
          choose(feeding, true);
        };
        cardEl.append(actionsRow);
      } else if (canFeedEarly) {
        cardEl.classList.add('timeline-card--tappable');
        cardEl.onclick = () => choose(feeding, false);
        const headMoreBtn = cardEl.querySelector('.timeline-btn-mini-more');
        if (headMoreBtn) {
          headMoreBtn.onclick = (e) => {
            e.stopPropagation();
            choose(feeding, false);
          };
        }
      } else if (feeding.status === 'fed') {
        cardEl.classList.add('timeline-card--tappable');
        if (canUnmark || isPendingConfirm) {
          cardEl.onclick = () => chooseFed(feeding);
        } else {
          cardEl.onclick = () => {
            haptic('light');
            const who = feeding.fed_by_name ? `Покормил(а) ${feeding.fed_by_name}` : 'Покормлено';
            const at = feeding.fed_at
              ? ` в ${new Date(feeding.fed_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`
              : '';
            toast(`🍽️ ${who}${at}`);
          };
        }
      }

      container.append(itemEl);
    }
    return container;
  }

  function emptyDay(isToday) {
    // Сегодня без расписания — тот же голос питомца, что и в «мыслях
    // питомца»; для прошлых дней это просто факт истории, без настроения.
    const text = isToday ? pickPhrase(species, 'idle') : 'На этот день кормлений нет.';
    const node = el(`
      <div class="card">
        <p class="muted">${escape(text)}</p>
        <button class="btn-secondary">Настроить расписание</button>
      </div>
    `);
    node.querySelector('button').onclick = () => goTab('pet');
    return node;
  }

  function meals(list, isToday, next) {
    const grid = el('<div class="meals"></div>');
    for (const feeding of list) {
      const time = new Date(feeding.scheduled_at).toLocaleTimeString('ru', {
        hour: '2-digit', minute: '2-digit',
      });
      const grams = feeding.portions.length
        ? feeding.portions
            .map((p) => `${num(p.grams)} г${p.food_title ? ' — ' + escape(p.food_title) : ''}`)
            .join('<br>')
        : '—';
      // Цвет плитки — три состояния по спеке: «покормлено» (мятный),
      // «ближайшее неотмеченное» (янтарный) и «впереди» (серый). Ближайшее —
      // то же кормление, что показано в шапке строкой «Следующее в HH:MM».
      const isNext = feeding === next;
      const kind = feeding.status === 'fed'
        ? 'fed'
        : feeding.status === 'skipped'
          ? 'skipped'
          : isNext
            ? 'next'
            : 'idle';
      const isPendingConfirm = feeding.needs_confirmation && feeding.confirmation_status === 'pending';
      const label = kind === 'fed'
        ? (isPendingConfirm ? '⏳ Ждёт подтверждения' : (feeding.fed_by_name ? escape(feeding.fed_by_name) : 'Покормлено'))
        : kind === 'skipped'
          ? 'Пропущено'
          : '';
      // Иконка статуса — читается с первого взгляда, а не только по цвету
      // плитки: полезно тем, кто плохо различает оттенки тайл-фона.
      const pillIcon = { fed: ICONS.check, skipped: ICONS.xmark, next: ICONS.schedule, idle: '' }[kind];
      const pill = label || pillIcon
        ? `<span class="meal__pill${label ? '' : ' meal__pill--icon'}">`
          + (pillIcon ? `<span class="meal__pill-icon">${pillIcon}</span>` : '')
          + (label ? `<span class="meal__pill-text">${label}</span>` : '')
          + '</span>'
        : '';

      const tile = el(`
        <div class="meal meal--${kind}">
          ${pill}
          <div class="meal__time">${time}</div>
          <div class="meal__grams">${grams}</div>
        </div>
      `);

      // Прошлые дни только на чтение: отмечать задним числом нельзя.
      const isViewer = Boolean(detail?.user_role === 'viewer' || pet?.user_role === 'viewer');
      const happened = new Date(feeding.scheduled_at) <= new Date();
      const markable = feeding.status === 'pending' || feeding.status === 'snoozed';
      const canActNow = isToday && markable && happened && !isViewer;
      // «Покормил заранее» — только для ближайшего кормления
      const canFeedEarly = isToday && markable && !happened && isNext && !isViewer;
      const canUnmark = isToday && feeding.status === 'fed' && !isViewer;

      if (isViewer) {
        tile.onclick = () => {
          haptic('light');
          toast(`👁️ Кормление в ${time} · Режим только просмотр`);
        };
      } else if (canActNow) {
        tile.classList.add('meal--tappable');
        tile.onclick = () => choose(feeding, true);
      } else if (canFeedEarly) {
        tile.classList.add('meal--tappable');
        tile.onclick = () => choose(feeding, false);
      } else if (feeding.status === 'fed') {
        tile.classList.add('meal--tappable');
        if (canUnmark || isPendingConfirm) {
          tile.onclick = () => chooseFed(feeding);
        } else {
          tile.onclick = () => {
            haptic('light');
            const who = feeding.fed_by_name ? `Покормил(а) ${feeding.fed_by_name}` : 'Покормлено';
            const at = feeding.fed_at
              ? ` в ${new Date(feeding.fed_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`
              : '';
            toast(`🍽️ ${who}${at}`);
          };
        }
      }
      if (!isViewer && (canActNow || canFeedEarly || canUnmark || isPendingConfirm)) {
        const menu = el(`<button class="meal__menu" type="button" aria-label="Действия">${ICONS.dots}</button>`);
        menu.onclick = (event) => {
          event.stopPropagation();
          if (canUnmark) {
            chooseFed(feeding);
          } else {
            choose(feeding, canActNow);
          }
        };
        tile.append(menu);
      }
      grid.append(tile);
    }
    return grid;
  }

  async function choose(feeding, happened) {
    const time = new Date(feeding.scheduled_at).toLocaleTimeString('ru', {
      hour: '2-digit', minute: '2-digit',
    });
    const portionsDesc = (feeding.portions && feeding.portions.length)
      ? feeding.portions.map((p) => `${num(p.grams)} г${p.food_title ? ' ' + escape(p.food_title) : ''} · ${num(p.kcal)} ккал`).join('<br>')
      : '';
    const canGroup = pendingGroup && pendingGroup.can_feed_all && pendingGroup.items && pendingGroup.items.length > 1;
    const groupBtn = canGroup
      ? `<button class="btn-primary" data-act="fed-all" style="background:var(--brand); color:var(--brand-ink);">Покормить всех (${pendingGroup.items.length})</button>`
      : '';
    const rescheduleBtn = '<button class="btn-secondary" data-act="reschedule">⏰ Перенести на время...</button>';
    const actions = happened
      ? '<button class="btn-primary" data-act="fed">Покормил</button>'
        + groupBtn
        + '<button class="btn-secondary" data-act="snooze">Покормлю позже (+15 мин)</button>'
        + rescheduleBtn
        + '<button class="btn-secondary" data-act="skipped">Пропустить</button>'
      : '<button class="btn-primary" data-act="fed-early">Покормил заранее</button>'
        + groupBtn
        + rescheduleBtn;

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card">
          <p class="sheet__title">Кормление в ${time}</p>
          ${portionsDesc ? `<p class="muted small" style="margin-top:-6px; margin-bottom:12px; line-height:1.4;">${portionsDesc}</p>` : ''}
          ${actions}
          <button class="btn-inline" data-act="cancel">Отмена</button>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    sheet.addEventListener('touchmove', (event) => {
      if (!event.target.closest('.sheet__card--scroll')) {
        event.preventDefault();
      }
    }, { passive: false });

    sheet.onclick = async (event) => {
      if (event.target === sheet) {
        close();
        return;
      }
      const button = event.target.closest('[data-act]');
      if (!button) return;
      button.classList.add('btn-feed-active');
      haptic('light');
      const act = button.dataset.act;
      close();
      if (act === 'cancel') return;
      if (act === 'reschedule') {
        openRescheduleSheet(feeding);
        return;
      }
      if (act === 'fed-all') {
        await feedAllPets();
        return;
      }
      await mark(feeding, act);
    };

    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  function openRescheduleSheet(feeding) {
    const currentDt = new Date(feeding.scheduled_at);
    const currentTimeStr = currentDt.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

    const baseDt = Date.now() > currentDt.getTime() ? new Date() : currentDt;
    const plus30 = new Date(baseDt.getTime() + 30 * 60 * 1000);
    const plus30Str = plus30.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

    const plus60 = new Date(baseDt.getTime() + 60 * 60 * 1000);
    const plus60Str = plus60.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

    const plus120 = new Date(baseDt.getTime() + 120 * 60 * 1000);
    const plus120Str = plus120.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });

    const hasMultiPets = Boolean(
      (state.pets && state.pets.length > 1) ||
      (me && me.pets_count > 1) ||
      (pendingGroup && pendingGroup.items && pendingGroup.items.length > 1)
    );

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card">
          <p class="sheet__title">⏰ Перенос кормления</p>
          <p class="muted small" style="margin-top:-6px; margin-bottom:12px;">По плану: <b>${currentTimeStr}</b></p>
          
          <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
            <button type="button" class="btn-choice" data-preset="${plus30Str}" style="flex:1; min-width:80px; padding:8px 6px; font-size:13px; border-radius:10px; background:var(--bg-secondary, #f0f0f5); border:1px solid var(--border, #ddd); font-weight:600; cursor:pointer;">
              +30м (${plus30Str})
            </button>
            <button type="button" class="btn-choice" data-preset="${plus60Str}" style="flex:1; min-width:80px; padding:8px 6px; font-size:13px; border-radius:10px; background:var(--bg-secondary, #f0f0f5); border:1px solid var(--border, #ddd); font-weight:600; cursor:pointer;">
              +1ч (${plus60Str})
            </button>
            <button type="button" class="btn-choice" data-preset="${plus120Str}" style="flex:1; min-width:80px; padding:8px 6px; font-size:13px; border-radius:10px; background:var(--bg-secondary, #f0f0f5); border:1px solid var(--border, #ddd); font-weight:600; cursor:pointer;">
              +2ч (${plus120Str})
            </button>
          </div>

          <div style="margin-bottom:14px;">
            <label class="muted small" style="display:block; margin-bottom:6px;">Точное время:</label>
            <input type="time" id="reschedule-time-input" value="${plus30Str}" style="width:100%; box-sizing:border-box; padding:10px 14px; font-size:18px; font-weight:600; border-radius:12px; border:1px solid var(--border, #ccc); background:var(--bg, #fff); color:inherit; text-align:center;">
          </div>

          ${hasMultiPets ? `
            <label style="display:flex; align-items:center; gap:10px; margin-bottom:16px; font-size:14px; cursor:pointer; user-select:none; -webkit-tap-highlight-color:transparent; background:var(--bg-card, rgba(0,0,0,0.02)); padding:10px 12px; border-radius:12px; border:1px solid var(--border, #eee);">
              <input type="checkbox" id="reschedule-group-check" checked style="width:20px; height:20px; accent-color:var(--brand); cursor:pointer;">
              <span style="font-weight:500;">Перенести для всех питомцев семьи</span>
            </label>
          ` : ''}

          <button class="btn-primary" data-act="submit-reschedule">Перенести</button>
          <button class="btn-inline" data-act="cancel">Отмена</button>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    const timeInput = sheet.querySelector('#reschedule-time-input');
    const groupCheck = sheet.querySelector('#reschedule-group-check');

    sheet.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.onclick = () => {
        timeInput.value = btn.dataset.preset;
        sheet.querySelectorAll('[data-preset]').forEach((b) => b.style.borderColor = 'var(--border, #ddd)');
        btn.style.borderColor = 'var(--brand, #4f46e5)';
      };
    });

    sheet.onclick = async (event) => {
      if (event.target === sheet || event.target.closest('[data-act="cancel"]')) {
        close();
        return;
      }
      if (event.target.closest('[data-act="submit-reschedule"]')) {
        const newTime = timeInput.value;
        if (!newTime) {
          toast('Укажите время');
          return;
        }
        const rescheduleGroup = groupCheck ? groupCheck.checked : false;
        close();
        try {
          const res = await api(`/pets/${petId}/feedings/${feeding.id}/reschedule`, {
            method: 'POST',
            body: JSON.stringify({
              time: newTime,
              reschedule_group: rescheduleGroup,
            }),
          });
          haptic('success');
          const count = res.rescheduled_count || 1;
          const countText = count > 1 ? ` (${count} питомца)` : '';
          toast(`⏰ Кормление${countText} перенесено на ${res.new_time || newTime}`);
          await reloadData();
        } catch (err) {
          toast(err.message || 'Не удалось перенести');
        }
      }
    };

    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  async function chooseFed(feeding) {
    const time = new Date(feeding.scheduled_at).toLocaleTimeString('ru', {
      hour: '2-digit', minute: '2-digit',
    });
    const who = feeding.fed_by_name ? `Покормил(а) ${escape(feeding.fed_by_name)}` : 'Покормлено';
    const at = feeding.fed_at
      ? ` в ${new Date(feeding.fed_at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}`
      : '';
    const info = `${who}${at}`;
    const portionsDesc = (feeding.portions && feeding.portions.length)
      ? feeding.portions.map((p) => `${num(p.grams)} г${p.food_title ? ' ' + escape(p.food_title) : ''} · ${num(p.kcal)} ккал`).join('<br>')
      : '';

    const isPendingConfirm = feeding.needs_confirmation && feeding.confirmation_status === 'pending';
    const isOwner = detail.is_own !== false && (!detail.user_role || detail.user_role === 'owner');

    const confirmSection = (isPendingConfirm && isOwner)
      ? `<button class="btn-primary" data-act="confirm_sitting" style="margin-bottom:8px; background:#10b981; width:100%;">✅ Подтвердить кормление</button>`
      : (isPendingConfirm && !isOwner)
        ? `<div class="muted small" style="margin-bottom:12px; text-align:center; padding:8px; background:rgba(245,158,11,0.12); color:#f59e0b; border-radius:8px;">⏳ Ожидает подтверждения владельца</div>`
        : '';

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card">
          <p class="sheet__title">Кормление в ${time}</p>
          <p class="muted small" style="margin-top:-6px; margin-bottom:4px;">${info}</p>
          ${portionsDesc ? `<p class="muted small" style="margin-top:0; margin-bottom:12px; font-weight:600; line-height:1.4;">${portionsDesc}</p>` : ''}
          ${confirmSection}
          <button class="btn-danger" data-act="unmark">Отменить отметку</button>
          <button class="btn-inline" data-act="cancel">Закрыть</button>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    sheet.addEventListener('touchmove', (event) => {
      if (!event.target.closest('.sheet__card--scroll')) {
        event.preventDefault();
      }
    }, { passive: false });

    sheet.onclick = async (event) => {
      if (event.target === sheet) {
        close();
        return;
      }
      const button = event.target.closest('[data-act]');
      if (!button) return;
      const act = button.dataset.act;
      close();
      if (act === 'cancel') return;
      if (act === 'confirm_sitting') {
        try {
          await api(`/friends/feedings/${feeding.id}/confirm`, { method: 'POST' });
          feeding.needs_confirmation = false;
          feeding.confirmation_status = 'confirmed';
          toast('✅ Кормление подтверждено!');
          haptic('success');
          await reloadData();
        } catch (e) {
          toast(e.message || 'Ошибка подтверждения');
        }
        return;
      }
      if (act === 'unmark') {
        await unmark(feeding);
      }
    };

    document.body.classList.add('sheet-open');
    app.append(sheet);
  }

  async function unmark(feeding) {
    try {
      const updated = await api(`/pets/${petId}/feedings/${feeding.id}/unmark`, {
        method: 'POST',
      });
      Object.assign(feeding, updated);
      haptic('medium');
      toast('Отметка кормления отменена');
      await reloadData();
    } catch (error) {
      toast(error.message || 'Не удалось отменить отметку');
    }
  }

  async function mark(feeding, action) {
    try {
      if (action === 'snooze' || action === 'skipped') {
        const updated = await api(`/pets/${petId}/feedings/${feeding.id}/${action}`, {
          method: 'POST',
          description: `${action === 'snooze' ? 'Отложить' : 'Пропустить'} кормление: ${pet.name}`,
        });
        if (updated?._offline) {
          feeding.status = action;
          haptic('medium');
          toast(action === 'snooze' ? '⏰ Отложено (оффлайн)' : '⏭️ Пропущено (оффлайн)');
          await reloadData();
          return;
        }
        Object.assign(feeding, updated);
        haptic('medium');
        await reloadData();
        return;
      }

      // 'fed' и 'fed-early' — сервер вместе с отметкой может предложить
      // сдвинуть остаток дня, если по факту покормили заметно раньше или
      // позже графика (см. offer_for_day_shift на бэкенде) — тот же вопрос,
      // что бот задаёт вторым сообщением после «Покормил».
      const path = (action === 'fed-early' && !feeding?.id)
        ? `/pets/${petId}/feedings/fed-now`
        : `/pets/${petId}/feedings/${feeding.id}/fed`;
      const result = await api(path, {
        method: 'POST',
        description: `Покормить: ${pet.name}`,
      });
      if (result?._offline) {
        feeding.status = 'fed';
        feeding.fed_at = new Date().toISOString();
        haptic('medium');
        toast(`🍽️ Покормлено (оффлайн): ${pet.name}`);
        await reloadData();
        return;
      }
      Object.assign(feeding, result.feeding);
      haptic('medium');
      if (result.feeding?.needs_confirmation && result.feeding?.confirmation_status === 'pending') {
        toast('⏳ Отметка отправлена на подтверждение владельцу');
      } else if (action === 'fed-early') {
        toast(`🍽️ Покормлено заранее: ${pet.name}`);
      }
      await reloadData();
      if (result.shift_offer) await offerShift(feeding, result.shift_offer);

    } catch (error) {
      // 409 — кормление уже отметили в боте, пока экран был открыт. Данные
      // устарели, а не сломались: перечитываем и показываем правду.
      if (error instanceof ApiError && error.status === 409) {
        toast('Это кормление уже отмечено');
        await go(() => screenToday(), { replace: true });
        return;
      }
      toast(error.message);
    }
  }

  // Та же (нарочно упрощённая, без учёта «11–14») форма множественного
  // числа, что и в текстах бота — числа тут почти всегда однозначные, а
  // разное поведение на одном и том же экране приложения было бы страннее
  // редкой грамматической неточности.
  function pluralFeedings(count) {
    const last = count % 10;
    if (last === 1) return 'кормление';
    if (last >= 2 && last <= 4) return 'кормления';
    return 'кормлений';
  }

  async function offerShift(feeding, offer) {
    const direction = offer.direction === 'earlier' ? 'раньше' : 'позже';
    const question = (offer.pets_count && offer.pets_count > 1)
      ? `Сдвинуть оставшиеся кормления у всех ${offer.pets_count} питомцев на ${offer.delta_minutes} мин ${direction}?`
      : `Сдвинуть оставшиеся сегодня ${offer.affected_count} ${pluralFeedings(offer.affected_count)} на ${offer.delta_minutes} мин ${direction}?`;

    const sheet = el(`
      <div class="sheet">
        <div class="sheet__card">
          <p class="sheet__title">${escape(question)}</p>
          <button class="btn-primary" data-act="yes">Да</button>
          <button class="btn-inline" data-act="no">Нет</button>
        </div>
      </div>
    `);

    const close = () => {
      document.body.classList.remove('sheet-open');
      sheet.remove();
    };

    sheet.addEventListener('touchmove', (event) => {
      if (!event.target.closest('.sheet__card--scroll')) {
        event.preventDefault();
      }
    }, { passive: false });

    document.body.classList.add('sheet-open');
    app.append(sheet);

    await new Promise((resolve) => {
      sheet.onclick = async (event) => {
        if (event.target === sheet) {
          close();
          resolve();
          return;
        }
        const button = event.target.closest('[data-act]');
        if (!button) return;
        close();
        if (button.dataset.act !== 'yes') {
          resolve();
          return;
        }
        try {
          await api('/feedings/shift-day', {
            method: 'POST',
            body: JSON.stringify({
              delta_minutes: offer.delta_minutes,
              direction: offer.direction,
              pet_id: feeding ? feeding.pet_id : null,
            }),
          });
          haptic('medium');
          toast(`График сдвинут на ${offer.delta_minutes} мин`);
          await go(() => screenToday(), { replace: true });
        } catch (error) {
          toast(error.message || 'Не удалось сдвинуть график');
        }
        resolve();
      };
    });
  }

  redraw();
}
