import { api } from '../../api.js';
import { el, render, toast, escape, backLink, confirmAction } from '../../ui.js';
import { go } from '../../nav.js';
import { row, groupList } from '../../components/rows.js';
import { screenBilling } from '../billing.js';

const dateRu = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

export function subscriptionState(status) {
  if (!status || status.tier === 'free') return 'free';
  // Тариф без даты окончания — выданный вручную (админом): сервер считает
  // его активным бессрочно (User.is_premium), и показывать надо так же.
  if (!status.until) return 'granted';
  if (new Date(status.until) <= new Date()) return 'free';
  return status.auto_renew ? 'active' : 'ending';
}

/*
  Единый источник тарифа для всех мест, где он показывается или проверяется
  (шапка «Ещё», «Аккаунт», доступ к семье): пока /billing/status не
  загрузился (fetch ещё идёт или упал), используем me.subscription_tier из
  /me — он всегда есть; когда статус загружен, он точнее (учитывает
  активную/истекающую подписку), поэтому берёт верх.
*/
export function effectiveTier(status, me) {
  if (status) return subscriptionState(status) === 'free' ? 'free' : status.tier;
  return me.subscription_tier;
}

export function subscriptionPreview(status) {
  const state = subscriptionState(status);
  if (state === 'free') return 'Бесплатный план';
  if (state === 'active') return `${status.title} · Активна`;
  if (state === 'granted') return `${status.title} · бессрочно`;
  return `${status.title} · до ${dateRu(status.until)}`;
}

/*
  Подписка показывает то, что есть, а не продаёт. Тарифы — только на
  бесплатном плане или по явному «Изменить тариф». «Отменить подписку» —
  это отключение автопродления: доступ остаётся до конца периода, и текст
  подтверждения говорит об этом прямо.
*/
export async function screenSubscription() {
  const status = await api('/billing/status');
  const state = subscriptionState(status);

  if (state === 'free') {
    await screenBilling({ currentTier: null });
    return;
  }

  const plans = await api('/billing/plans');
  const plan = plans.plans.find((p) => p.tier === status.tier);
  const root = el('<section></section>');
  root.append(
    backLink(),
    el(`<h1>${escape(status.title)}</h1>`),
    plan ? el(`<p class="note">${escape(plan.price)} ₽ / месяц</p>`) : el('<span></span>'),
  );

  if (plan && plan.features) {
    root.append(groupList(plan.features.map((feature) => {
      const isObj = typeof feature === 'object' && feature !== null;
      return row({
        icon: '✓',
        title: isObj ? feature.title : String(feature),
        subtitle: isObj ? (feature.desc || '') : '',
      });
    })));
  }

  const dates = [
    state === 'granted'
      ? row({ title: 'Действует', value: 'бессрочно', subtitle: 'Тариф выдан без оплаты' })
      : state === 'active'
        ? row({ title: 'Следующее списание', value: dateRu(status.until) })
        : row({ title: 'Действует до', value: dateRu(status.until), subtitle: 'Автопродление отключено' }),
  ];
  if (status.email) dates.push(row({ title: 'Email для чека', value: status.email }));
  root.append(groupList(dates));

  if (status.last_renewal_error) {
    root.append(el(`<p class="note billing-error">Не удалось продлить автоматически. ${escape(status.last_renewal_error)}</p>`));
  }

  root.append(groupList([
    row({ icon: '🔁', title: 'Изменить тариф', onClick: () => go(() => screenBilling({ currentTier: status.tier })) }),
  ]));

  if (state === 'active') {
    const cancel = row({
      title: 'Отменить подписку',
      danger: true,
      chevron: false,
      onClick: async () => {
        const confirmed = await confirmAction(
          `Отменить подписку? Автопродление выключится, доступ к ${status.title} останется до ${dateRu(status.until)}.`
        );
        if (!confirmed) return;
        try {
          await api('/billing/cancel', { method: 'POST' });
          toast('Автопродление отменено');
          await screenSubscription();
        } catch (error) {
          toast(error.message);
        }
      },
    });
    const zone = el('<div class="danger-zone"></div>');
    zone.append(groupList([cancel]));
    root.append(zone);
  }

  render([root]);
}
