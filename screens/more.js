import { api } from '../api.js';
import { el, render, escape } from '../ui.js';
import { go } from '../nav.js';
import { state } from '../state.js';
import { row, groupList, groupTitle } from '../components/rows.js';
import { plural } from '../plural.js';
import { screenPetsAdmin, petsPreview } from './more/pets-admin.js?v=20261007_10';
import { screenNotifications, MODE_TITLES } from './more/notifications.js';
import { screenFamily } from './more/family.js?v=20261007_10';
import { screenFriends } from './friends.js?v=20261007_10';
import { screenSubscription, subscriptionPreview, effectiveTier } from './more/subscription.js';
import { screenAccount, screenTimezone, screenLanguage, TIER_TITLES } from './more/settings.js?v=20261007_10';
import { screenDevices } from './more/devices.js';
import { screenHelp, screenHowTo, screenAbout } from './more/help.js';
import { bridge } from '../bridge.js';
import { openInstallGuideSheet } from '../install-prompt.js';
import { getAccentTheme, openAccentThemeSheet } from '../theme.js';

// Необязательные данные экрана: их сбой не должен ломать весь раздел.
async function optional(path) {
  try {
    return await api(path);
  } catch (_) {
    return null;
  }
}

function familyPreview(me, tier, familyData) {
  if (familyData && familyData.members_count > 1) {
    const n = familyData.members_count;
    const p = familyData.pets?.length ?? state.pets.length;
    return `${n} ${plural(n, 'участник', 'участника', 'участников')} · ${p} ${plural(p, 'питомец', 'питомца', 'питомцев')}`;
  }
  if (familyData?.guest_households?.length) {
    const gh = familyData.guest_households[0];
    return `Помощник в семье ${gh.owner_name}`;
  }
  if (me.partner) {
    const n = state.pets.length;
    return `2 участника · ${n} ${plural(n, 'питомец', 'питомца', 'питомцев')}`;
  }
  return tier === 'premium_family' ? 'Пригласить близкого' : 'Доступна в тарифе Family';
}

function friendsPreview(friendsData) {
  const list = Array.isArray(friendsData) ? friendsData : (friendsData?.friends || []);
  const reqs = friendsData?.incoming_requests?.length || 0;
  if (reqs > 0) {
    return `🔔 ${reqs} ${plural(reqs, 'новая заявка', 'новые заявки', 'новых заявок')}`;
  }
  if (list && list.length) {
    const n = list.length;
    return `${n} ${plural(n, 'друг', 'друга', 'друзей')} · питомцы и бонусы`;
  }
  return 'Подарить Premium и дружить';
}

function notificationsPreview(me) {
  const n = me.notifications;
  if (!n) return '';
  return `${MODE_TITLES[n.mode] || MODE_TITLES.normal} режим · ${n.quiet_hours_start}–${n.quiet_hours_end}`;
}

/*
  «Ещё» — логически структурированный раздел:
  1. Питомцы и семья (основной профиль ухода)
  2. Аккаунт и подписка (пользователь, план, биллинг)
  3. Настройки (уведомления, время, язык)
  4. О сервисе (как пользоваться, о приложении, поддержка)
  5. Управление (метрики для администратора)
*/
export async function screenMore() {
  const [me, status, info, zones, familyData, friendsData] = await Promise.all([
    api('/me'),
    optional('/billing/status'),
    optional('/app-info'),
    optional('/timezones'),
    optional('/family'),
    optional('/friends'),
  ]);

  const petsCount = state.pets.length;
  const name = me.first_name || 'Без имени';
  const avatarLetter = Array.from(name)[0] || '?';

  const tier = effectiveTier(status, me);
  const tariffText = (status && tier !== 'free') ? status.title : TIER_TITLES[tier] || tier;

  const header = el(`
    <div class="more-header">
      <div class="more-header__text">
        <div class="more-header__name">
          ${escape(name)}
          ${me.username ? `<span class="muted small" style="font-size:13px; font-weight:normal; margin-left:4px;">(@${escape(me.username)})</span>` : ''}
        </div>
        <div class="more-header__meta">${escape(tariffText)} · ${petsCount} ${plural(petsCount, 'питомец', 'питомца', 'питомцев')}</div>
      </div>
      <span class="more-header__avatar">${escape(avatarLetter.toUpperCase())}</span>
    </div>
  `);

  const zoneLabel = zones?.find((zone) => zone.name === me.timezone)?.label || me.timezone;

  // 1. Питомцы и семья
  const petsGroup = groupList([
    row({ icon: '🐾', title: 'Питомцы', subtitle: petsPreview(state.pets), onClick: () => go(() => screenPetsAdmin()) }),
    row({ icon: '👨‍👩‍👧', title: 'Семья', subtitle: familyPreview(me, tier, familyData), onClick: () => go(() => screenFamily(me)) }),
    row({ icon: '🤝', title: 'Друзья и питомцы', subtitle: friendsPreview(friendsData), onClick: () => go(() => screenFriends()) }),
  ]);

  const channels = [];
  if (me.telegram_id) channels.push('Telegram');
  if (me.max_id) channels.push('МАКС');
  if (me.email) channels.push('Email');
  const channelsSubtitle = channels.length ? channels.join(' · ') : 'Каналы не привязаны';

  // 2. Аккаунт и подписка
  const accountGroup = groupList([
    row({ icon: '💳', title: 'Подписка', subtitle: subscriptionPreview(status), onClick: () => go(() => screenSubscription()) }),
    row({ icon: '📱', title: 'Устройства', subtitle: 'Подключенные сеансы', onClick: () => go(() => screenDevices()) }),
    row({ icon: '👤', title: 'Аккаунт и каналы', subtitle: channelsSubtitle, onClick: () => go(() => screenAccount(me)) }),
  ]);

  // 3. Настройки приложения
  const settingsGroup = groupList([
    row({
      icon: '🎨',
      title: 'Цвет акцента',
      value: getAccentTheme().name,
      onClick: () => openAccentThemeSheet(() => screenMore()),
    }),
    row({ icon: '🔔', title: 'Уведомления', subtitle: notificationsPreview(me), onClick: () => go(() => screenNotifications(me)) }),
    row({ icon: '🕒', title: 'Часовой пояс', value: zoneLabel, onClick: () => go(() => screenTimezone(me)) }),
    row({ icon: '🌐', title: 'Язык', value: 'Русский', onClick: () => go(() => screenLanguage()) }),
  ]);

  // 4. О сервисе и справка
  const helpRows = [];
  if (!bridge.isStandalone && !bridge.isMessenger && !bridge.isMax && !bridge.isTelegram) {
    helpRows.push(
      row({
        icon: '📲',
        title: 'Установить на телефон',
        subtitle: 'Быстрый вход и пуш-уведомления',
        onClick: () => openInstallGuideSheet(),
      })
    );
  }
  helpRows.push(
    row({ icon: '📖', title: 'Как пользоваться', onClick: () => go(() => screenHowTo()) }),
    row({ icon: 'ℹ️', title: 'О приложении', onClick: () => go(() => screenAbout(info)) })
  );
  if (info?.support_username) {
    helpRows.push(
      row({ icon: '💬', title: 'Помощь и поддержка', subtitle: `@${info.support_username}`, onClick: () => go(() => screenHelp(info)) })
    );
  }
  const helpGroup = groupList(helpRows);

  // 5. Админка (только для администраторов)
  const admin = me.is_admin
    ? groupList([row({
      icon: '📈',
      title: 'Метрики',
      subtitle: 'Пользователи и уведомления',
      onClick: () => go(async () => {
        const { screenAdminMetrics } = await import('./admin-metrics.js?v=20261007_10');
        return screenAdminMetrics();
      }),
    })])
    : null;

  render([
    el('<h1>Ещё</h1>'),
    header,
    petsGroup,
    groupTitle('👤 Аккаунт и подписка'),
    accountGroup,
    groupTitle('⚙️ Настройки'),
    settingsGroup,
    groupTitle('ℹ️ О сервисе'),
    helpGroup,
    admin ? groupTitle('🛠️ Управление') : null,
    admin,
  ].filter(Boolean));
}
