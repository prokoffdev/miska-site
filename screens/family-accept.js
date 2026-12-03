import { api, ApiError } from '../api.js';
import { el, render, toast, backLink, escape, haptic } from '../ui.js';
import { goTab } from '../nav.js';
import { state } from '../state.js';
import { installTabRoots } from '../tab-roots.js?v=20261007_09';
import { setActivePet } from '../active-pet.js';

// ---------------------------------------------------------------------------
// Экран: принятие приглашения в семью
// ---------------------------------------------------------------------------

export async function screenFamilyAccept(rawCode) {
  let code = (rawCode || '').trim();
  if (code.includes('family_')) {
    code = code.split('family_').pop();
  }
  code = code.split('?')[0].split('#')[0].trim();

  let inviteInfo = null;
  try {
    inviteInfo = await api(`/family/invite/${encodeURIComponent(code)}`);
  } catch (e) {
    console.debug('Failed to get invite info:', e);
  }

  if (inviteInfo?.is_self) {
    const card = el(`
      <div class="card center" style="padding: 24px 20px;">
        <div style="font-size: 40px; margin-bottom: 12px;">👥</div>
        <h1 style="font-size: 20px; margin-bottom: 8px;">Ваша ссылка</h1>
        <p class="muted" style="margin-bottom: 20px;">
          Это созданная вами ссылка-приглашение. Отправьте её близкому человеку, чтобы добавить его в семью.
        </p>
        <button class="btn-primary" id="go-home">Понятно</button>
      </div>
    `);
    card.querySelector('#go-home').onclick = () => goTab('today');
    render([backLink(), card]);
    return;
  }

  let roleText = 'Друг семьи (уход и отметки кормлений)';
  if (inviteInfo?.role === 'editor') {
    roleText = 'Редактор (полный доступ к питомцам и расписанию)';
  } else if (inviteInfo?.role === 'viewer') {
    roleText = 'Друг семьи (только просмотр)';
  }

  const card = el(`
    <div class="card center" style="padding: 24px 20px;">
      <div style="font-size: 40px; margin-bottom: 12px;">🐾</div>
      <h1 style="font-size: 20px; margin-bottom: 8px;">Приглашение в семью</h1>
      <p class="muted" style="margin-bottom: 12px;">
        ${inviteInfo?.inviter_name ? `<b>${escape(inviteInfo.inviter_name)}</b> приглашает вас делить заботу о питомцах в Миске.` : 'Вас пригласили делить питомцев и напоминания в Миске.'}
      </p>
      ${inviteInfo?.role ? `<p class="note" style="margin: 0 auto 16px; max-width: 320px; font-size: 13px; text-align: left; padding: 10px 12px;">Роль: <b>${escape(roleText)}</b></p>` : ''}
      <p class="error" id="family-error" hidden></p>
      <button class="btn-primary" id="accept">Принять приглашение</button>
    </div>
  `);

  const error = card.querySelector('#family-error');
  const button = card.querySelector('#accept');

  button.onclick = async () => {
    error.hidden = true;
    button.disabled = true;
    try {
      const result = await api('/family/accept', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      toast(result.partner_first_name
        ? `Вы в семье с ${result.partner_first_name}`
        : 'Приглашение принято');

      state.pets = await api('/pets');
      const ownPet = state.pets.find((p) => p.is_own !== false);
      const activeExists = state.pets.some((p) => p.id === state.activePetId);
      if (!activeExists) {
        setActivePet(ownPet ? ownPet.id : (state.pets[0]?.id ?? null));
      }
      installTabRoots();
      await goTab('today');
    } catch (err) {
      error.textContent = err instanceof ApiError ? err.message : 'Не удалось принять приглашение';
      error.hidden = false;
      button.disabled = false;
    }
  };

  render([backLink(), card]);
}

export function openJoinFamilyModal() {
  const overlay = el(`
    <div class="modal-overlay" style="position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:9999; display:flex; align-items:flex-end; justify-content:center; padding:16px;">
      <div class="modal-card" style="background:var(--surface, #1e2024); border-radius:20px; width:100%; max-width:400px; padding:24px 20px; box-shadow:0 -4px 30px rgba(0,0,0,0.3);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 style="font-size:18px; margin:0; font-weight:700;">🐾 Вход в семью</h2>
          <button type="button" class="btn-inline" id="close-modal" style="font-size:20px; line-height:1; padding:4px 8px; color:var(--muted);">✕</button>
        </div>
        <p class="muted small" style="margin:0 0 16px;">
          Введите код приглашения (или вставьте всю ссылку), который вам прислал владелец подписки Family:
        </p>
        <div style="margin-bottom:16px;">
          <input type="text" id="family-code-input" placeholder="Например: fVraEHTR" maxlength="80" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
            style="width:100%; font-size:16px; font-weight:600; letter-spacing:1px; text-transform:uppercase; padding:12px 14px; border-radius:12px; border:1px solid var(--border, rgba(255,255,255,0.15)); background:var(--bg, #121417); color:inherit; text-align:center; box-sizing:border-box;">
        </div>
        <p class="error small" id="family-code-error" hidden style="margin:0 0 12px;"></p>
        <button type="button" class="btn-primary" id="join-submit-btn" style="width:100%; margin-bottom:8px;">
          Присоединиться к семье
        </button>
      </div>
    </div>
  `);

  document.body.appendChild(overlay);
  const input = overlay.querySelector('#family-code-input');
  const error = overlay.querySelector('#family-code-error');
  const submitBtn = overlay.querySelector('#join-submit-btn');
  const closeBtn = overlay.querySelector('#close-modal');

  setTimeout(() => input?.focus(), 100);

  const close = () => {
    overlay.remove();
  };

  closeBtn.onclick = close;
  overlay.onclick = (e) => {
    if (e.target === overlay) close();
  };

  submitBtn.onclick = async () => {
    let raw = (input.value || '').trim();
    if (raw.includes('family_')) {
      raw = raw.split('family_').pop();
    }
    raw = raw.split('?')[0].split('#')[0].trim();
    if (!raw) {
      error.textContent = 'Введите код приглашения';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Проверяем…';
    try {
      const res = await api('/family/accept', {
        method: 'POST',
        body: JSON.stringify({ code: raw }),
      });
      close();
      toast(res.partner_first_name ? `🎉 Вы в семье с ${res.partner_first_name}!` : '🎉 Вы успешно вступили в семью!');
      haptic('success');
      state.pets = await api('/pets');
      const ownPet = state.pets.find((p) => p.is_own !== false);
      const activeExists = state.pets.some((p) => p.id === state.activePetId);
      if (!activeExists) {
        setActivePet(ownPet ? ownPet.id : (state.pets[0]?.id ?? null));
      }
      installTabRoots();
      await goTab('today');
    } catch (err) {
      error.textContent = err.message || 'Код не найден или истёк';
      error.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Присоединиться к семье';
      haptic('error');
    }
  };
}

if (typeof window !== 'undefined') {
  window.openJoinFamilyModal = openJoinFamilyModal;
}
