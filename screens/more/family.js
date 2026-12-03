import { api } from '../../api.js';
import { el, render, toast, escape, backLink, confirmAction, haptic, bridge } from '../../ui.js';
import { go } from '../../nav.js';
import { state } from '../../state.js';
import { installTabRoots } from '../../tab-roots.js?v=20261007_09';
import { restoreActivePet } from '../../active-pet.js';
import { row, groupList, groupTitle } from '../../components/rows.js';
import { plural } from '../../plural.js';
import { effectiveTier } from './subscription.js';
import { screenBilling } from '../billing.js';

async function openJoinModal() {
  try {
    if (typeof window !== 'undefined' && typeof window.openJoinFamilyModal === 'function') {
      return window.openJoinFamilyModal();
    }
    const mod = await import('../family-accept.js?v=20261007_09');
    return mod.openJoinFamilyModal();
  } catch (err) {
    console.error('Failed to open join family modal:', err);
    toast('Не удалось открыть окно входа');
  }
}

export async function screenFamily(me) {
  const root = el('<section class="family-screen"></section>');
  root.append(backLink(), el('<h1>Семья</h1>'));

  let familyData = null;
  try {
    familyData = await api('/family');
  } catch (_) {
    familyData = null;
  }

  let status = null;
  try {
    status = await api('/billing/status');
  } catch (_) {
    status = null;
  }
  const tier = effectiveTier(status, me);

  const hasGuestHouseholds = Boolean(familyData?.guest_households?.length);
  // Если у пользователя нет Family и он не состоит ни в какой семье
  if (tier !== 'premium_family' && (!familyData || (familyData.members_count <= 1 && !hasGuestHouseholds))) {
    const plans = await api('/billing/plans').catch(() => null);
    const familyPlan = plans?.plans.find((plan) => plan.tier === 'premium_family');
    root.append(
      el('<p class="note">Заботьтесь о любимцах всей семьёй и с друзьями — до 5 человек в одном аккаунте.</p>'),
      groupList([
        row({ icon: '👥', title: 'До 5 участников', subtitle: 'Владелец, партнёр и до 3 близких или друзей' }),
        row({ icon: '✏️', title: '2 Редактора', subtitle: 'Полный доступ к настройкам, расписанию и рациону' }),
        row({ icon: '🐾', title: 'Друзья семьи', subtitle: 'Помощь с кормлением по подтверждению владельца или просмотр профиля' }),
        row({ icon: '✅', title: 'Без двойного кормления', subtitle: 'Отметка сразу видна всей семье в реальном времени' }),
        row({ icon: '✨', title: 'Всё из Premium', subtitle: 'AI-помощник, аналитика, отчёты ветеринару для всех участников' }),
      ]),
      el('<p class="note">Платит только владелец подписки. Участники просто переходят по ссылке и присоединяются.</p>'),
    );
    const buy = el(`<button class="btn-primary" style="margin-top:12px; width:100%;">${familyPlan ? `Подключить Family за ${escape(Number(familyPlan.price).toLocaleString('ru-RU'))} ₽/мес` : 'Подключить Family'}</button>`);
    buy.onclick = () => go(() => screenBilling({ currentTier: tier === 'free' ? null : tier }));
    const joinBtn = el('<button class="btn-secondary" style="margin-top:8px; width:100%;">🐾 Ввести код приглашения в семью</button>');
    joinBtn.onclick = () => openJoinModal();
    root.append(buy, joinBtn);
    render([root]);
    return;
  }

  // Экран активной семьи
  const members = familyData?.members || [];
  const isOwner = Boolean(familyData?.is_owner);
  const petsCount = familyData?.pets?.length ?? state.pets.length;
  const membersCount = familyData?.members_count ?? members.length;
  const maxMembers = familyData?.max_members ?? 5;
  const editorsCount = familyData?.editors_count ?? 1;
  const maxEditors = familyData?.max_editors ?? 2;

  if (isOwner && familyData?.is_active === false) {
    const expiredBanner = el(`
      <div class="card" style="padding: 14px 16px; margin-bottom: 12px; border-left: 4px solid var(--warning, #f59e0b); background: rgba(245, 158, 11, 0.08);">
        <div style="font-size: 15px; font-weight: 600; color: var(--text); margin-bottom: 4px;">
          ⚠️ Семейная подписка приостановлена
        </div>
        <p class="small muted" style="margin: 0 0 10px 0; line-height: 1.4;">
          Срок действия вашей подписки Family истёк. Совместный доступ участников к питомцам и синхронизация кормлений временно отключены. Продлите подписку, чтобы участники снова могли заботиться о питомцах вместе.
        </p>
        <button type="button" class="btn-primary" style="width: 100%; font-size: 14px; padding: 8px 12px;" id="renew-family-btn">
          ✨ Продлить подписку Family
        </button>
      </div>
    `);
    expiredBanner.querySelector('#renew-family-btn').onclick = () => go(() => screenBilling({ currentTier: 'free' }));
    root.append(expiredBanner);
  }

  // Информационная карточка
  const headerCard = el(`
    <div class="card" style="padding: 14px 16px;">
      <div style="font-size: 16px; font-weight: 600; margin-bottom: 4px;">
        👥 ${membersCount} из ${maxMembers} ${plural(maxMembers, 'участника', 'участников', 'участников')}
      </div>
      <div class="muted small" style="margin-bottom: 8px;">
        Редакторов: ${editorsCount} из ${maxEditors} · Друзей семьи: ${membersCount - editorsCount}
      </div>
      <p class="field-hint" style="margin: 0;">
        Редакторы могут менять расписание и рацион. Друзья семьи могут помогать с кормлением питомцев по подтверждению или просто просматривать профиль.
      </p>
    </div>
  `);
  root.append(headerCard);

  const enterCodeBox = el(`
    <div style="margin: 0 0 12px; text-align: center;">
      <button type="button" class="btn-inline" id="enter-code-direct" style="font-size: 13.5px; padding: 6px 12px; color: var(--accent, #3b82f6); text-decoration: underline;">
        🐾 Ввести код приглашения в семью
      </button>
    </div>
  `);
  enterCodeBox.querySelector('#enter-code-direct').onclick = () => openJoinModal();
  root.append(enterCodeBox);

  // Контейнер для созданной ссылки-приглашения
  const inviteResultBox = el('<div style="margin-bottom: 12px;"></div>');

  // Блок приглашения для владельца
  if (isOwner && familyData?.can_invite) {
    const inviteCard = el(`
      <div class="card" style="padding: 14px 16px;">
        <div style="font-size: 15px; font-weight: 600; margin-bottom: 6px;">Пригласить в семью</div>
        <p class="muted small" style="margin: 0 0 12px;">Выберите, кого хотите пригласить в семью:</p>

        <div style="display:flex; flex-direction:column; gap:10px;">
          <!-- 1. Редактор -->
          <div style="background:var(--bg, #121417); border:1px solid var(--border, rgba(255,255,255,0.1)); border-radius:12px; padding:12px 14px;">
            <strong style="font-size:14.5px;">✏️ Редактор (партнёр / супруг)</strong>
            <div class="muted small" style="font-size:12px; margin-top:2px; margin-bottom:8px;">
              Полный доступ к расписанию, рационам и отметкам без подтверждений.
            </div>
            <button type="button" class="btn-primary" id="invite-editor-btn" style="width:100%; font-size:13px; padding:9px 14px;" ${!familyData.can_invite_editor ? 'disabled' : ''}>
              🔗 Пригласить редактора
            </button>
            ${!familyData.can_invite_editor ? '<p class="field-hint" style="margin: 6px 0 0; font-size:11.5px;">Лимит редакторов (2) исчерпан</p>' : ''}
          </div>

          <!-- 2. Друг семьи -->
          <div style="background:var(--bg, #121417); border:1px solid var(--border, rgba(255,255,255,0.1)); border-radius:12px; padding:12px 14px;">
            <strong style="font-size:14.5px;">🐾 Друг семьи</strong>
            <div class="muted small" style="font-size:12px; margin-top:2px; margin-bottom:10px;">
              Помощь в уходе за питомцами или просмотр профиля.
            </div>

            <label style="display:flex; align-items:center; gap:10px; background:var(--surface, #1e2024); border:1px solid var(--border, rgba(255,255,255,0.08)); border-radius:10px; padding:10px 12px; cursor:pointer; user-select:none; margin-bottom:10px;">
              <input type="checkbox" id="friend-feed-permission-cb" checked style="width:18px; height:18px; accent-color:var(--accent, #6366f1); cursor:pointer;">
              <div>
                <span style="font-size:13.5px; font-weight:600;">Разрешить кормление питомцев</span>
                <div class="muted small" style="font-size:11.5px; line-height:1.3;">
                  Отметки будут поступать вам на подтверждение
                </div>
              </div>
            </label>

            <button type="button" class="btn-primary" id="invite-friend-btn" style="width:100%; font-size:13px; padding:9px 14px;">
              🔗 Пригласить друга семьи
            </button>
          </div>
        </div>
      </div>
    `);

    async function handleInvite(role) {
      inviteResultBox.replaceChildren(el('<p class="muted small">Создаём ссылку…</p>'));
      try {
        const res = await api('/family/invite', {
          method: 'POST',
          body: JSON.stringify({ role }),
        });
        haptic('soft');
        const isMax = bridge.isMax;
        const tgBotLink = res.tg_bot_link || (res.deep_link && res.deep_link.includes('?start=') ? res.deep_link : `https://t.me/miska_polna_bot?start=family_${res.code}`);
        const maxLink = res.max_deep_link || (res.deep_link && res.deep_link.includes('max.ru') ? res.deep_link : null);
        const primaryLink = isMax ? (maxLink || tgBotLink) : (tgBotLink || maxLink || res.deep_link);
        const roleLabels = {
          editor: 'Редактор (полный доступ)',
          helper: 'Друг семьи (с кормлением по подтверждению)',
          friend: 'Друг семьи (с кормлением)',
          viewer: 'Друг семьи (только просмотр)',
        };
        const roleLabel = roleLabels[role] || 'Друг семьи';

        const shareText = `Привет! Приглашаю тебя в семью в приложении «Миска» 🐾\n` +
          `Будем вместе заботиться о питомцах: отмечать кормления, воду, вес и расписание без двойных порций!\n\n` +
          `Твоя роль: ${roleLabel}\n\n` +
          `Присоединиться по ссылке:\n${primaryLink}\n\n` +
          `Или открой Миску и введи код приглашения: ${res.code}`;

        const card = el(`
          <div class="card" style="border: 1px solid color-mix(in srgb, var(--brand) 40%, transparent); padding: 14px 16px;">
            <div style="font-weight: 600; margin-bottom: 8px;">Приглашение создано · ${escape(roleLabel)}</div>

            <div style="display:flex; justify-content:space-between; align-items:center; background:var(--surface); border:1px dashed var(--border, rgba(255,255,255,0.18)); border-radius:10px; padding:10px 14px; margin-bottom:12px;">
              <div>
                <span class="muted small">Код приглашения:</span><br>
                <strong style="font-size:18px; letter-spacing:2px; font-family:monospace;">${escape(res.code)}</strong>
              </div>
              <button type="button" class="btn-inline" id="copy-code-only-btn" style="padding:6px 12px; font-size:13px;">📋 Скопировать код</button>
            </div>

            <p class="muted small" style="margin: 0 0 6px;">Ссылка для перехода:</p>
            <p class="note" style="word-break: break-all; user-select: all; font-size: 13px; margin: 0 0 12px; padding: 8px 10px; background: var(--surface); border-radius: 8px;">
              ${escape(primaryLink)}
            </p>

            <div style="display: flex; flex-direction: column; gap: 8px;">
              <button type="button" class="btn-primary" id="copy-share-text-btn">
                📋 Скопировать с описанием
              </button>
              <button type="button" class="btn-secondary" id="share-tg-btn">
                ✈️ Отправить в Telegram
              </button>
              <button type="button" class="btn-inline" id="copy-link-only-btn" style="color:var(--muted); font-size:13px; margin-top:2px;">
                🔗 Скопировать только ссылку
              </button>
              <button type="button" class="btn-inline" id="manual-refresh-family-btn" style="color:var(--brand, #4f46e5); font-size:13.5px; font-weight:600; padding:8px 12px; margin-top:4px;">
                🔄 Обновить список участников
              </button>
            </div>
          </div>
        `);

        const pollTimer = setInterval(async () => {
          if (!document.body.contains(card)) {
            clearInterval(pollTimer);
            return;
          }
          try {
            const updated = await api('/family');
            if (updated && updated.members_count > membersCount) {
              clearInterval(pollTimer);
              toast('🎉 Новый участник присоединился!');
              haptic('success');
              await reloadFamily();
            }
          } catch (_) {}
        }, 3000);

        card.querySelector('#manual-refresh-family-btn').onclick = () => {
          clearInterval(pollTimer);
          reloadFamily();
        };

        card.querySelector('#copy-code-only-btn').onclick = async () => {
          await navigator.clipboard.writeText(res.code);
          toast(`Код ${res.code} скопирован!`);
          haptic('light');
        };
        card.querySelector('#copy-share-text-btn').onclick = async () => {
          await navigator.clipboard.writeText(shareText);
          toast('Приглашение с описанием скопировано!');
          haptic('light');
        };
        card.querySelector('#share-tg-btn').onclick = () => {
          haptic('light');
          const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(primaryLink)}&text=${encodeURIComponent(`Приглашаю в семью в приложении «Миска» 🐾 (роль: ${roleLabel})\nКод: ${res.code}`)}`;
          bridge.openLink(shareUrl);
        };
        card.querySelector('#copy-link-only-btn').onclick = async () => {
          await navigator.clipboard.writeText(primaryLink);
          toast('Ссылка скопирована!');
          haptic('light');
        };
        inviteResultBox.replaceChildren(card);
      } catch (err) {
        toast(err.message);
        inviteResultBox.replaceChildren();
      }
    }

    const btnEditor = inviteCard.querySelector('#invite-editor-btn');
    if (btnEditor) btnEditor.onclick = () => handleInvite('editor');

    const btnFriend = inviteCard.querySelector('#invite-friend-btn');
    const feedCb = inviteCard.querySelector('#friend-feed-permission-cb');
    if (btnFriend) {
      btnFriend.onclick = () => {
        const role = feedCb?.checked ? 'helper' : 'viewer';
        handleInvite(role);
      };
    }

    root.append(inviteCard, inviteResultBox);
  }

  // Контейнер управления выбранным участником
  const memberActionBox = el('<div style="margin-bottom: 12px;"></div>');

  // Список участников
  root.append(groupTitle('👥 Участники семьи'));
  const memberRows = members.map((m) => {
    const icon = m.is_owner ? '👑' : m.role === 'editor' ? '✏️' : m.role === 'viewer' ? '👁️' : '🐾';
    const youSuffix = m.is_you ? ' (Вы)' : '';
    let subtitle = '';
    if (m.is_owner) {
      subtitle = 'Владелец · полное управление';
    } else if (m.role === 'editor') {
      subtitle = 'Редактор · полное управление расписанием';
    } else if (m.role === 'viewer') {
      subtitle = 'Друг семьи · только просмотр (без кормлений)';
    } else {
      subtitle = 'Друг семьи · кормление по подтверждению';
    }

    return row({
      icon,
      title: `${m.first_name}${youSuffix}`,
      subtitle,
      chevron: isOwner && !m.is_you,
      onClick: isOwner && !m.is_you ? () => openMemberManager(m) : null,
    });
  });
  root.append(groupList(memberRows), memberActionBox);

  // Панель управления участником для владельца
  function openMemberManager(member) {
    haptic('soft');
    const isEditor = member.role === 'editor';
    const canFeed = member.role !== 'viewer';
    const canPromoteToEditor = !isEditor && editorsCount < maxEditors;

    const actionCard = el(`
      <div class="card" style="border: 1px solid var(--border); padding: 14px 16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px;">
          <div>
            <div style="font-weight: 700; font-size: 16px;">Управление: ${escape(member.first_name)}</div>
            ${member.username ? `<div class="muted small">@${escape(member.username)}</div>` : ''}
          </div>
          <span class="badge" style="font-size:12px; padding:3px 8px; border-radius:8px; background:rgba(59,130,246,0.15); color:var(--brand, #3b82f6); font-weight:600;">
            ${escape(member.role_title)}
          </span>
        </div>

        <p class="muted small" style="margin: 0 0 12px;">Настройки прав участника в семье:</p>

        <div class="stack" style="gap: 10px;">
          ${isEditor ? `
            <div style="background:var(--bg, #121417); border:1px solid var(--border); border-radius:10px; padding:12px;">
              <div style="font-size:13.5px; font-weight:600; margin-bottom:2px;">✏️ Статус: Редактор семьи</div>
              <div class="muted small" style="font-size:12px; margin-bottom:10px;">Имеет полный доступ к изменению расписания и рациона.</div>
              <button type="button" class="btn-secondary" id="demote-btn" style="width:100%; font-size:13px; padding:8px 12px;">
                🐾 Перевести в Друзья семьи
              </button>
            </div>
          ` : `
            <div style="background:var(--bg, #121417); border:1px solid var(--border); border-radius:10px; padding:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <div>
                  <div style="font-size:13.5px; font-weight:600;">Право на кормление</div>
                  <div class="muted small" style="font-size:11.5px;">${canFeed ? 'Разрешено (по подтверждению)' : 'Запрещено (только просмотр)'}</div>
                </div>
                <span class="badge" style="font-size:11px; padding:3px 8px; border-radius:6px; background:${canFeed ? 'rgba(16,185,129,0.15); color:#10b981;' : 'rgba(255,255,255,0.08); color:var(--muted);'} font-weight:600;">
                  ${canFeed ? 'Включено' : 'Выключено'}
                </span>
              </div>
              <button type="button" class="btn-secondary" id="toggle-feed-btn" style="width:100%; font-size:13px; padding:8px 12px;">
                ${canFeed ? '👁️ Запретить кормление (только просмотр)' : '🐾 Разрешить кормление (по подтверждению)'}
              </button>
            </div>

            ${canPromoteToEditor ? `
              <button type="button" class="btn-secondary" id="promote-editor-btn" style="width:100%; font-size:13px; padding:9px 12px; text-align:left;">
                ✏️ Сделать редактором семьи (дать полный доступ)
              </button>
            ` : ''}
          `}

          <button type="button" class="btn-danger" id="kick-btn" style="margin-top: 4px; width:100%;">
            Исключить из семьи
          </button>
          <button type="button" class="btn-inline" id="close-btn" style="margin-top: 2px;">
            Закрыть
          </button>
        </div>
      </div>
    `);

    actionCard.querySelector('#close-btn').onclick = () => {
      memberActionBox.replaceChildren();
    };

    async function setRole(newRole, title) {
      if (member.role === newRole) {
        memberActionBox.replaceChildren();
        return;
      }
      try {
        await api(`/family/members/${member.user_id}`, {
          method: 'PATCH',
          body: JSON.stringify({ role: newRole }),
        });
        toast(`${member.first_name}: ${title}`);
        haptic('success');
        await reloadFamily();
      } catch (e) {
        toast(e.message || 'Ошибка смены роли');
      }
    }

    const demoteBtn = actionCard.querySelector('#demote-btn');
    if (demoteBtn) demoteBtn.onclick = () => setRole('helper', 'теперь друг семьи (с кормлением)');

    const toggleFeedBtn = actionCard.querySelector('#toggle-feed-btn');
    if (toggleFeedBtn) {
      toggleFeedBtn.onclick = () => {
        if (canFeed) {
          setRole('viewer', 'только просмотр');
        } else {
          setRole('helper', 'кормление разрешено (по подтверждению)');
        }
      };
    }

    const promoteEditorBtn = actionCard.querySelector('#promote-editor-btn');
    if (promoteEditorBtn) promoteEditorBtn.onclick = () => setRole('editor', 'теперь редактор');

    actionCard.querySelector('#kick-btn').onclick = async () => {
      const ok = await confirmAction(`Исключить ${member.first_name} из семьи?`);
      if (!ok) return;
      try {
        await api(`/family/members/${member.user_id}`, { method: 'DELETE' });
        toast(`${member.first_name} исключён(а) из семьи`);
        await reloadFamily();
      } catch (e) {
        toast(e.message);
      }
    };

    memberActionBox.replaceChildren(actionCard);
  }

  async function reloadFamily() {
    state.pets = await api('/pets');
    restoreActivePet();
    installTabRoots();
    await go(() => screenFamily(me));
  }

  // Питомцы дома
  const petNames = familyData?.pets?.map((p) => p.name).join(' · ') || state.pets.map((p) => p.name).join(' · ');
  root.append(
    groupTitle('🐾 Питомцы дома'),
    groupList([
      row({
        icon: '🐾',
        title: `${petsCount} ${plural(petsCount, 'питомец', 'питомца', 'питомцев')}`,
        subtitle: petNames || 'Нет питомцев',
      }),
    ]),
  );

  // Семьи, где пользователь в гостях / помогает
  const guestHouseholds = familyData?.guest_households || [];
  if (guestHouseholds.length > 0) {
    const guestCards = [];
    for (const g of guestHouseholds) {
      const gPetNames = g.pets?.map((p) => p.name).join(' · ') || 'Нет питомцев';
      const gCard = el(`
        <div class="card" style="padding: 14px 16px; margin-bottom: 10px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap: 10px;">
            <div style="flex: 1;">
              <div style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">
                🐾 Семья: ${escape(g.owner_name)}
              </div>
              <div class="muted small" style="margin-bottom: 4px;">
                Ваша роль: <b>${escape(g.role_title)}</b>
              </div>
              <div class="small" style="color: var(--text, #333);">
                Питомцы: <b>${escape(gPetNames)}</b>
              </div>
            </div>
            <button type="button" class="btn-inline" data-leave-hh="${g.household_id}" style="color: var(--danger, #ef4444); font-size: 13px; font-weight: 500; padding: 4px 6px; white-space: nowrap;">
              Покинуть
            </button>
          </div>
        </div>
      `);
      gCard.querySelector(`[data-leave-hh="${g.household_id}"]`).onclick = async () => {
        const ok = await confirmAction(`Покинуть семью ${g.owner_name}? Доступ к питомцам этой семьи пропадёт.`);
        if (!ok) return;
        try {
          await api(`/family?household_id=${g.household_id}`, { method: 'DELETE' });
          toast(`Вы покинули семью ${g.owner_name}`);
          state.pets = await api('/pets');
          restoreActivePet();
          installTabRoots();
          await reloadFamily();
        } catch (e) {
          toast(e.message);
        }
      };
      guestCards.push(gCard);
    }
    root.append(
      groupTitle('🤝 В гостях (питомцы друзей)'),
      ...guestCards
    );
  }

  // Зона выхода / роспуска собственной семьи
  const leaveBtn = row({
    title: isOwner ? 'Распустить семью' : 'Покинуть семью',
    danger: true,
    chevron: false,
    onClick: async () => {
      const msg = isOwner
        ? 'Распустить семью? Доступ ко всем общим питомцам для других участников пропадёт.'
        : 'Покинуть семью? Доступ к питомцам семьи пропадёт.';
      const confirmed = await confirmAction(msg);
      if (!confirmed) return;
      try {
        await api('/family', { method: 'DELETE' });
        me.partner = null;
        state.pets = await api('/pets');
        restoreActivePet();
        installTabRoots();
        toast(isOwner ? 'Семья распущена' : 'Вы покинули семью');
        await go(() => screenFamily(me));
      } catch (error) {
        toast(error.message);
      }
    },
  });

  const zone = el('<div class="danger-zone"></div>');
  zone.append(groupList([leaveBtn]));
  root.append(zone);

  render([root]);
}
