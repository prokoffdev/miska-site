import { api, ApiError } from '../api.js';
import { el, render, toast, backLink, escape, haptic, bridge, confirmAction } from '../ui.js';
import { go } from '../nav.js';
import { groupTitle } from '../components/rows.js';
import { plural } from '../plural.js';
import { screenFriendPet } from './friend-pet.js?v=20261007_12';

export async function openAddFriendModal() {
  const overlay = el(`
    <div class="modal-overlay" style="position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:9999; display:flex; align-items:flex-end; justify-content:center; padding:16px;">
      <div class="modal-card" style="background:var(--surface, #1e2024); border-radius:20px; width:100%; max-width:400px; padding:24px 20px; box-shadow:0 -4px 30px rgba(0,0,0,0.3);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 style="font-size:18px; margin:0; font-weight:700;">🤝 Добавить друга по коду</h2>
          <button type="button" class="btn-inline" id="close-modal" style="font-size:20px; line-height:1; padding:4px 8px; color:var(--muted);">✕</button>
        </div>
        <p class="muted small" style="margin:0 0 16px;">
          Введите код приглашения в друзья или вставьте ссылку от владельца питомца:
        </p>
        <div style="margin-bottom:16px;">
          <input type="text" id="friend-code-input" placeholder="Например: fVraEHTR" maxlength="80" autocomplete="off" autocapitalize="off" spellcheck="false"
            style="width:100%; font-size:16px; font-weight:600; letter-spacing:1px; text-transform:uppercase; padding:12px 14px; border-radius:12px; border:1px solid var(--border, rgba(255,255,255,0.15)); background:var(--bg, #121417); color:inherit; text-align:center; box-sizing:border-box;">
        </div>
        <p class="error small" id="friend-code-error" hidden style="margin:0 0 12px;"></p>
        <button type="button" class="btn-primary" id="friend-submit-btn" style="width:100%; margin-bottom:8px;">
          Добавить в друзья
        </button>
      </div>
    </div>
  `);

  document.body.appendChild(overlay);
  const input = overlay.querySelector('#friend-code-input');
  const error = overlay.querySelector('#friend-code-error');
  const submitBtn = overlay.querySelector('#friend-submit-btn');
  const closeBtn = overlay.querySelector('#close-modal');

  setTimeout(() => input?.focus(), 100);

  const close = () => overlay.remove();
  closeBtn.onclick = close;
  overlay.onclick = (e) => {
    if (e.target === overlay) close();
  };

  submitBtn.onclick = async () => {
    let raw = (input.value || '').trim();
    if (raw.includes('friend=')) raw = raw.split('friend=').pop();
    if (raw.includes('friend_')) raw = raw.split('friend_').pop();
    if (raw.includes('ref=')) raw = raw.split('ref=').pop();
    if (raw.includes('ref_')) raw = raw.split('ref_').pop();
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
      const res = await api('/friends/accept', {
        method: 'POST',
        body: JSON.stringify({ code: raw }),
      });
      close();
      toast(`🎉 ${res.first_name} теперь в вашем клубе друзей!`);
      haptic('success');
      go(() => screenFriends());
    } catch (err) {
      error.textContent = err instanceof ApiError ? err.message : 'Код не найден или истёк';
      error.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = 'Добавить в друзья';
      haptic('error');
    }
  };
}

export function openBonusRulesModal() {
  const overlay = el(`
    <div class="modal-overlay" style="position:fixed; inset:0; background:rgba(0,0,0,0.65); z-index:9999; display:flex; align-items:flex-end; justify-content:center; padding:16px;">
      <div class="modal-card" style="background:var(--surface, #1e2024); border-radius:20px; width:100%; max-width:420px; padding:24px 20px; box-shadow:0 -4px 30px rgba(0,0,0,0.35); max-height:90vh; overflow-y:auto;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 style="font-size:18px; margin:0; font-weight:700;">🎁 Бонусная программа</h2>
          <button type="button" class="btn-inline" id="close-modal" style="font-size:20px; line-height:1; padding:4px 8px; color:var(--muted); cursor:pointer;">✕</button>
        </div>
        <p class="muted small" style="margin:0 0 14px; line-height:1.45;">
          Приглашайте друзей в «Миску»: дарите им расширенный Premium и получайте месяцы подписки в подарок!
        </p>

        <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:18px;">
          <div style="background:var(--bg, #121417); padding:12px 14px; border-radius:12px; border:1px solid var(--border, rgba(255,255,255,0.08));">
            <div style="font-weight:700; font-size:13px; margin-bottom:4px; color:var(--brand, #6366f1); display:flex; align-items:center; gap:6px;">
              <span>🎁</span> Подарок вашему другу:
            </div>
            <div style="font-size:13px; color:var(--text); line-height:1.45;">
              <b>21 день Premium</b> бесплатно (вместо стандартных 14) сразу при регистрации по вашей ссылке или коду.
            </div>
          </div>

          <div style="background:var(--bg, #121417); padding:12px 14px; border-radius:12px; border:1px solid var(--border, rgba(255,255,255,0.08));">
            <div style="font-weight:700; font-size:13px; margin-bottom:6px; color:#10b981; display:flex; align-items:center; gap:6px;">
              <span>👑</span> Ваши бонусы за подписку друга:
            </div>
            <div style="font-size:13px; color:var(--text); line-height:1.6;">
              Начисляются на ваш аккаунт после первой оплаты друга:<br>
              • <b>+14 дней</b> — если друг оплатил Premium на 1 мес.<br>
              • <b>+30 дней</b> — при оплате на 6 месяцев<br>
              • <b>+45 дней</b> — при оплате на 1 год<br>
              <span class="muted small" style="font-size:12px;">(и до +60 дней за тариф «Семья»)</span>
            </div>
          </div>

          <div style="background:var(--bg, #121417); padding:10px 12px; border-radius:10px; font-size:12px; color:var(--muted); line-height:1.45; border:1px dashed var(--border, rgba(255,255,255,0.12));">
            🤝 Друг сразу появится в вашем Клубе друзей, и вы сможете смотреть карточки питомцев друг друга. Лимит накопления: 365 дней бонусов.
          </div>
        </div>

        <button type="button" class="btn-primary" id="btn-ok" style="width:100%;">
          Понятно
        </button>
      </div>
    </div>
  `);

  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#close-modal').onclick = close;
  overlay.querySelector('#btn-ok').onclick = close;
  overlay.onclick = (e) => {
    if (e.target === overlay) close();
  };
}

export async function screenFriends() {
  const root = el('<section class="friends-screen"></section>');
  root.append(backLink(), el('<h1>Клуб друзей</h1>'));

  let friendsData = { friends: [], incoming_requests: [], outgoing_requests: [] };
  let me = null;
  const loadData = async () => {
    try {
      [friendsData, me] = await Promise.all([
        api('/friends').catch(() => ({ friends: [], incoming_requests: [], outgoing_requests: [] })),
        api('/me').catch(() => null),
      ]);
    } catch (_) {
      friendsData = { friends: [], incoming_requests: [], outgoing_requests: [] };
    }
  };
  await loadData();

  // Подсказка с собственным никнеймом для поиска
  const myUsername = me?.username;
  const myName = me?.first_name || 'Пользователь';
  const myHandleCard = el(`
    <div class="card" id="copy-my-handle" style="padding: 10px 14px; margin-bottom: 12px; display:flex; justify-content:space-between; align-items:center; background:color-mix(in srgb, var(--brand, #4f46e5) 10%, var(--surface, #1e2024)); border:1px solid color-mix(in srgb, var(--brand, #4f46e5) 25%, transparent); border-radius:12px; cursor:${myUsername ? 'pointer' : 'default'}; -webkit-tap-highlight-color:transparent;">
      <div style="display:flex; align-items:center; gap:8px; min-width:0;">
        <span style="font-size:16px; flex-shrink:0;">💡</span>
        <div style="font-size:13px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          <span class="muted">Ник для поиска: </span>
          ${myUsername
            ? `<strong style="color:var(--text); font-family:monospace; font-size:13.5px;">@${escape(myUsername)}</strong>`
            : `<strong style="color:var(--text);">${escape(myName)}</strong>`
          }
        </div>
      </div>
      ${myUsername ? `
        <span style="display:inline-flex; align-items:center; gap:4px; font-size:12px; font-weight:600; color:var(--brand, #6366f1); padding:4px 9px; border-radius:8px; background:rgba(99,102,241,0.12); border:1px solid rgba(99,102,241,0.22); flex-shrink:0; margin-left:8px; user-select:none;">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          Скопировать
        </span>
      ` : `
        <span class="muted small" style="font-size:11px;">Нет @username</span>
      `}
    </div>
  `);
  if (myUsername) {
    myHandleCard.onclick = async () => {
      try {
        await navigator.clipboard.writeText(`@${myUsername}`);
      } catch (_) {}
      haptic('light');
      toast(`Ник @${myUsername} скопирован!`);
    };
  }
  root.append(myHandleCard);

  // 1. Поисковая строка (VK / Telegram стиль)
  const searchCard = el(`
    <div style="position: relative; margin-bottom: 14px;">
      <div style="display:flex; align-items:center; background:var(--surface, #1e2024); border:1px solid var(--border, rgba(255,255,255,0.12)); border-radius:12px; padding:0 12px;">
        <span style="font-size: 16px; color: var(--muted); margin-right: 8px;">🔍</span>
        <input type="text" id="friend-search-input" placeholder="Поиск по @username или имени"
          autocomplete="off" autocapitalize="off" spellcheck="false"
          style="flex:1; border:none; background:transparent; color:inherit; font-size:15px; padding:12px 0; outline:none; box-sizing:border-box;">
        <button type="button" id="friend-search-clear" hidden
          style="background:none; border:none; color:var(--muted); font-size:16px; cursor:pointer; padding:6px; line-height:1;">✕</button>
      </div>
    </div>
  `);
  root.append(searchCard);

  // Контейнер результатов поиска
  const searchResultsBox = el('<div id="search-results-box" style="margin-bottom: 16px;" hidden></div>');
  root.append(searchResultsBox);

  // Основной контейнер контента
  const mainContentBox = el('<div id="friends-main-content"></div>');
  root.append(mainContentBox);

  const searchInput = searchCard.querySelector('#friend-search-input');
  const searchClear = searchCard.querySelector('#friend-search-clear');

  let debounceTimer = null;
  const performSearch = async (q) => {
    q = (q || '').trim();
    if (q.length < 2) {
      searchResultsBox.hidden = true;
      searchResultsBox.replaceChildren();
      mainContentBox.hidden = false;
      return;
    }
    searchResultsBox.hidden = false;
    mainContentBox.hidden = true;
    searchResultsBox.replaceChildren(el(`
      <div class="card" style="padding: 16px; text-align: center;">
        <p class="muted small" style="margin: 0;">Поиск пользователей…</p>
      </div>
    `));

    try {
      const results = await api(`/friends/search?q=${encodeURIComponent(q)}`);
      if (!results.length) {
        searchResultsBox.replaceChildren(el(`
          <div class="card" style="padding: 20px 16px; text-align: center;">
            <div style="font-size: 28px; margin-bottom: 6px;">🔍</div>
            <p class="muted small" style="margin: 0;">Пользователи не найдены.<br>Проверьте написание @username или имени.</p>
          </div>
        `));
        return;
      }

      const resCard = el(`
        <div class="card" style="padding: 12px 14px;">
          <div style="font-weight: 600; font-size: 13px; color: var(--muted); margin-bottom: 8px;">
            Результаты поиска (${results.length}):
          </div>
          <div class="stack" style="gap: 10px;"></div>
        </div>
      `);
      const stack = resCard.querySelector('.stack');

      for (const u of results) {
        const petsLabel = u.pets_count > 0
          ? `🐾 ${u.pets_count} ${plural(u.pets_count, 'питомец', 'питомца', 'питомцев')}`
          : '🐾 Нет питомцев';

        let actionHtml = '';
        if (u.status === 'none') {
          actionHtml = `<button type="button" class="btn-primary" style="padding:6px 12px; font-size:13px; border-radius:8px;" data-action="add">+ Добавить</button>`;
        } else if (u.status === 'outgoing_pending') {
          actionHtml = `
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="badge" style="font-size:11px; padding:4px 8px; background:rgba(255,255,255,0.08); color:var(--muted); border-radius:6px;">Заявка отправлена</span>
              <button type="button" class="btn-inline" style="font-size:12px; color:#ef4444;" data-action="cancel">Отменить</button>
            </div>
          `;
        } else if (u.status === 'incoming_pending') {
          actionHtml = `
            <div style="display:flex; align-items:center; gap:6px;">
              <span class="badge" style="font-size:11px; padding:4px 8px; background:rgba(59,130,246,0.15); color:#3b82f6; border-radius:6px;">Хочет дружить</span>
              <button type="button" class="btn-primary" style="padding:5px 10px; font-size:12px; border-radius:6px;" data-action="accept">Принять</button>
            </div>
          `;
        } else if (u.status === 'friends') {
          actionHtml = `<span class="badge" style="font-size:11px; padding:4px 8px; background:rgba(16,185,129,0.15); color:#10b981; border-radius:6px; font-weight:600;">✓ В друзьях</span>`;
        }

        const item = el(`
          <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid var(--border, rgba(255,255,255,0.06));">
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="more-header__avatar" style="width:34px; height:34px; font-size:15px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:var(--brand, #4f46e5); color:#fff; font-weight:bold;">${escape(u.avatar_letter)}</span>
              <div>
                <strong style="font-size:14px;">${escape(u.first_name)}</strong>
                ${u.username ? `<span class="muted small" style="margin-left:4px;">@${escape(u.username)}</span>` : ''}
                <div class="muted small" style="font-size:11px; margin-top:2px;">${petsLabel}</div>
              </div>
            </div>
            <div class="action-slot">${actionHtml}</div>
          </div>
        `);

        const actionSlot = item.querySelector('.action-slot');
        const addBtn = item.querySelector('[data-action="add"]');
        if (addBtn) {
          addBtn.onclick = async () => {
            addBtn.disabled = true;
            addBtn.textContent = '…';
            try {
              const res = await api('/friends/requests', {
                method: 'POST',
                body: JSON.stringify({ target_user_id: u.id }),
              });
              try { haptic('success'); } catch (_) {}
              toast(res.message || 'Заявка в друзья отправлена!');
              u.status = res.status;
              await performSearch(searchInput.value);
              await loadData();
              renderMain();
            } catch (err) {
              toast(err.message || 'Не удалось отправить заявку');
              addBtn.disabled = false;
              addBtn.textContent = '+ Добавить';
            }
          };
        }

        const cancelBtn = item.querySelector('[data-action="cancel"]');
        if (cancelBtn && u.request_id) {
          cancelBtn.onclick = async () => {
            cancelBtn.disabled = true;
            try {
              await api(`/friends/requests/${u.request_id}/decline`, { method: 'POST' });
              try { haptic('light'); } catch (_) {}
              toast('Заявка отменена');
              u.status = 'none';
              u.request_id = null;
              await performSearch(searchInput.value);
              await loadData();
              renderMain();
            } catch (err) {
              toast(err.message || 'Ошибка');
            }
          };
        }

        const acceptBtn = item.querySelector('[data-action="accept"]');
        if (acceptBtn && u.request_id) {
          acceptBtn.onclick = async () => {
            acceptBtn.disabled = true;
            try {
              await api(`/friends/requests/${u.request_id}/accept`, { method: 'POST' });
              try { haptic('success'); } catch (_) {}
              toast(`🎉 Вы и ${u.first_name} теперь друзья!`);
              u.status = 'friends';
              await performSearch(searchInput.value);
              await loadData();
              renderMain();
            } catch (err) {
              toast(err.message || 'Ошибка');
            }
          };
        }

        stack.append(item);
      }

      searchResultsBox.replaceChildren(resCard);
    } catch (e) {
      searchResultsBox.replaceChildren(el(`
        <div class="card" style="padding: 16px; text-align: center;">
          <p class="error small" style="margin: 0;">${escape(e.message || 'Ошибка поиска')}</p>
        </div>
      `));
    }
  };

  searchInput.oninput = () => {
    const q = searchInput.value;
    searchClear.hidden = !q;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => performSearch(q), 300);
  };

  searchClear.onclick = () => {
    searchInput.value = '';
    searchClear.hidden = true;
    searchResultsBox.hidden = true;
    searchResultsBox.replaceChildren();
    mainContentBox.hidden = false;
    searchInput.focus();
  };

  // Функция рендера основного содержимого (Заявки, Друзья, Ссылка)
  const renderMain = () => {
    const nodes = [];
    const incoming = friendsData.incoming_requests || [];
    const outgoing = friendsData.outgoing_requests || [];
    const friends = friendsData.friends || [];

    // 2. Входящие заявки
    if (incoming.length > 0) {
      nodes.push(groupTitle(`📥 Входящие заявки (${incoming.length})`));
      for (const req of incoming) {
        const petsLabel = req.pets_count > 0
          ? `🐾 ${req.pets_count} ${plural(req.pets_count, 'питомец', 'питомца', 'питомцев')}`
          : '🐾 Нет питомцев';

        const reqCard = el(`
          <div class="card" style="padding: 12px 14px; margin-bottom: 8px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px;">
              <div style="display:flex; align-items:center; gap:10px;">
                <span class="more-header__avatar" style="width:34px; height:34px; font-size:15px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:var(--brand, #4f46e5); color:#fff; font-weight:bold;">${escape(req.avatar_letter)}</span>
                <div>
                  <strong style="font-size:14px;">${escape(req.first_name)}</strong>
                  ${req.username ? `<span class="muted small" style="margin-left:4px;">@${escape(req.username)}</span>` : ''}
                  <div class="muted small" style="font-size:11px;">${petsLabel}</div>
                </div>
              </div>
            </div>
            <div style="display:flex; gap:8px;">
              <button type="button" class="btn-primary" style="flex:1; padding:7px 12px; font-size:13px;" id="accept-req-btn">
                ✓ Принять
              </button>
              <button type="button" class="btn-secondary" style="flex:1; padding:7px 12px; font-size:13px;" id="decline-req-btn">
                ✕ Отклонить
              </button>
            </div>
          </div>
        `);

        reqCard.querySelector('#accept-req-btn').onclick = async () => {
          try {
            await api(`/friends/requests/${req.id}/accept`, { method: 'POST' });
            haptic('success');
            toast(`🎉 Вы и ${req.first_name} теперь друзья!`);
            await loadData();
            renderMain();
          } catch (e) {
            toast(e.message || 'Ошибка');
          }
        };

        reqCard.querySelector('#decline-req-btn').onclick = async () => {
          try {
            await api(`/friends/requests/${req.id}/decline`, { method: 'POST' });
            haptic('light');
            toast('Заявка отклонена');
            await loadData();
            renderMain();
          } catch (e) {
            toast(e.message || 'Ошибка');
          }
        };

        nodes.push(reqCard);
      }
    }

    // 3. Исходящие заявки
    if (outgoing.length > 0) {
      nodes.push(groupTitle(`📤 Отправленные заявки (${outgoing.length})`));
      for (const req of outgoing) {
        const petsLabel = req.pets_count > 0
          ? `🐾 ${req.pets_count} ${plural(req.pets_count, 'питомец', 'питомца', 'питомцев')}`
          : '🐾 Нет питомцев';

        const outCard = el(`
          <div class="card" style="padding: 10px 14px; margin-bottom: 8px; display:flex; justify-content:space-between; align-items:center;">
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="more-header__avatar" style="width:32px; height:32px; font-size:14px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:var(--surface, #1e2024); border:1px solid var(--border);">${escape(req.avatar_letter)}</span>
              <div>
                <strong style="font-size:13px;">${escape(req.first_name)}</strong>
                ${req.username ? `<span class="muted small" style="margin-left:4px;">@${escape(req.username)}</span>` : ''}
                <div class="muted small" style="font-size:11px;">${petsLabel} · <i>Ожидает ответа</i></div>
              </div>
            </div>
            <button type="button" class="btn-inline" style="font-size:12px; color:var(--muted); padding:4px 8px;" id="cancel-req-btn">
              Отменить
            </button>
          </div>
        `);

        outCard.querySelector('#cancel-req-btn').onclick = async () => {
          try {
            await api(`/friends/requests/${req.id}/decline`, { method: 'POST' });
            haptic('light');
            toast('Заявка отменена');
            await loadData();
            renderMain();
          } catch (e) {
            toast(e.message || 'Ошибка');
          }
        };

        nodes.push(outCard);
      }
    }

    // 4. Список друзей
    nodes.push(groupTitle(`👥 Мои друзья (${friends.length})`));

    if (!friends.length) {
      const emptyBox = el(`
        <div class="card empty" style="padding: 24px 16px; text-align: center; margin-bottom: 14px;">
          <div style="font-size: 34px; margin-bottom: 6px;">🤝</div>
          <div style="font-weight: 600; font-size: 15px; margin-bottom: 4px;">У вас пока нет друзей в приложении</div>
          <p class="muted small" style="margin: 0; line-height: 1.4;">
            Введите @username или имя друга в строке поиска выше или отправьте ссылку-приглашение!
          </p>
        </div>
      `);
      nodes.push(emptyBox);
    } else {
      for (const friend of friends) {
        const friendPets = friend.pets || [];
        const friendCard = el(`
          <div class="card" style="padding: 14px 16px; margin-bottom: 10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 10px;">
              <div style="display:flex; align-items:center; gap: 10px;">
                <span class="more-header__avatar" style="width:36px; height:36px; font-size:16px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; background:var(--brand, #4f46e5); color:#fff; font-weight:bold;">${escape(friend.avatar_letter)}</span>
                <div>
                  <strong style="font-size: 15px;">${escape(friend.first_name)}</strong>
                  ${friend.username ? `<div class="muted small" style="font-size:12px;">@${escape(friend.username)}</div>` : ''}
                </div>
              </div>
              <button type="button" class="btn-inline" id="friend-options-btn" title="Действия"
                style="background:transparent; border:none; color:var(--muted); font-size:18px; padding:4px 8px; border-radius:8px; line-height:1; letter-spacing:1px; cursor:pointer;">•••</button>
            </div>
            <div class="muted small" style="margin-bottom: 8px; font-size: 12px;">
              Питомцы (${friendPets.length}):
            </div>
            <div class="pets-stack" style="display:flex; flex-direction:column; gap:6px;"></div>
          </div>
        `);

        friendCard.querySelector('#friend-options-btn').onclick = async () => {
          haptic('light');
          const confirmed = await confirmAction(
            `Удалить ${friend.first_name} из друзей? Вы больше не сможете просматривать питомцев друг друга в Клубе друзей.`,
            {
              title: 'Удалить из друзей',
              confirmText: 'Удалить друга',
              cancelText: 'Отмена',
              destructive: true,
            }
          );
          if (!confirmed) return;
          try {
            await api(`/friends/${friend.id}`, { method: 'DELETE' });
            haptic('success');
            toast(`${friend.first_name} удалён(а) из друзей`);
            await loadData();
            renderMain();
          } catch (e) {
            toast(e.message || 'Ошибка');
          }
        };

        const petsStack = friendCard.querySelector('.pets-stack');
        if (!friendPets.length) {
          petsStack.append(el('<p class="muted small" style="margin: 0; font-size: 12px;">Питомцы пока не добавлены</p>'));
        } else {
          for (const p of friendPets) {
            const petBtn = el(`
              <button type="button" class="btn-inline" style="display:flex; justify-content:space-between; align-items:center; width:100%; padding:10px 12px; background:var(--bg, #121417); border-radius:10px; border:1px solid var(--border, rgba(255,255,255,0.08)); cursor:pointer; text-align:left;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span style="font-size:20px;">${p.species === 'dog' ? '🐶' : '🐱'}</span>
                  <div>
                    <strong style="font-size:14px; color:var(--text);">${escape(p.name)}</strong>
                    <div class="muted small" style="font-size:12px;">${escape(p.breed || (p.species === 'dog' ? 'Собака' : 'Кошка'))} · ${escape(p.current_weight_kg)} кг</div>
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                  ${p.sitting ? `<span class="badge" style="font-size:11px; padding:2px 7px; background:rgba(16,185,129,0.15); color:#10b981; border-radius:99px; font-weight:600;">🤝 Присмотр</span>` : ''}
                  <span style="color:var(--muted); font-size:13px;">Визитка →</span>
                </div>
              </button>
            `);
            petBtn.onclick = () => {
              haptic('light');
              go(() => screenFriendPet(p.id));
            };
            petsStack.append(petBtn);
          }
        }

        nodes.push(friendCard);
      }
    }

    // 5. Карточка приглашения с подарком 21 день Premium и бонусами
    const ref = friendsData.referral || {};
    const isMax = bridge.isMax;
    const primaryLink = isMax
      ? (ref.max_bot_url || ref.bot_url || ref.web_url)
      : (ref.bot_url || ref.web_url || window.location.origin);
    const code = ref.code || '';
    const signupsCount = ref.signups_count || 0;
    const bonusDays = ref.accumulated_bonus_days || 0;

    const shareText = `Привет! Дарю 21 день Premium в приложении «Миска» 🐾 — умном дневнике для питомцев!\n` +
      `Переходи по ссылке, чтобы дружить и смотреть визитки наших питомцев:\n${primaryLink}`;

    const inviteSection = el(`
      <div class="card" style="padding: 16px; margin-top: 14px; display:flex; flex-direction:column; gap:10px; background:linear-gradient(180deg, color-mix(in srgb, var(--brand, #4f46e5) 12%, var(--surface, #1e2024)), var(--surface, #1e2024)); border:1px solid color-mix(in srgb, var(--brand, #4f46e5) 25%, transparent);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
          <div>
            <div style="font-weight:700; font-size:15px; display:flex; align-items:center; gap:6px;">
              🎁 Пригласить друга в Миску
            </div>
            <div style="font-size:12px; color:var(--brand, #6366f1); font-weight:600; margin-top:2px;">
              Подарите другу 21 день Premium (+бонусы себе)
            </div>
          </div>
          <button type="button" class="btn-inline" id="bonus-info-pill" title="Условия бонусов"
            style="background:rgba(255,255,255,0.06); border:1px solid var(--border, rgba(255,255,255,0.12)); border-radius:99px; padding:4px 10px; font-size:11px; font-weight:600; color:var(--muted); cursor:pointer; white-space:nowrap;">
            ℹ️ Условия
          </button>
        </div>

        <p class="muted small" style="margin:0; font-size:12px; line-height:1.45;">
          Друг получает <b>21 день Premium</b> вместо 14. Вы сразу увидите питомцев друг друга, а после первой оплаты друга получите <b>до +45 дней</b> подписки в подарок.
        </p>

        <!-- Быстрые действия: Поделиться в Telegram, скопировать ссылку, ввести код -->
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:4px;">
          <button type="button" class="btn-primary" id="tg-share-friend-btn" style="width:100%; padding:10px 14px; font-size:14px; font-weight:600;">
            ${isMax ? '📲 Пригласить в МАКС' : '📲 Поделиться в Telegram'}
          </button>

          <div class="btn-grid" style="grid-template-columns: 1fr 1fr; gap:8px;">
            <button type="button" class="btn-secondary" id="copy-friend-link-btn" style="font-size:12px; padding:8px 10px;">
              📋 Скопировать ссылку
            </button>
            <button type="button" class="btn-secondary" id="open-code-modal-btn" style="font-size:12px; padding:8px 10px;">
              🐾 Ввести код
            </button>
          </div>
        </div>

        ${code ? `
        <!-- Персональный код -->
        <div style="background:var(--bg, #121417); border-radius:10px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center; margin-top:2px; border:1px solid var(--border, rgba(255,255,255,0.06));">
          <div style="min-width:0;">
            <div class="muted small" style="font-size:11px;">Ваш код приглашения:</div>
            <strong style="font-family:monospace; font-size:14px; letter-spacing:1px; color:var(--text);">${escape(code)}</strong>
          </div>
          <button type="button" class="btn-inline" id="copy-code-direct-btn" style="font-size:11px; padding:4px 8px; color:var(--muted); background:rgba(255,255,255,0.05); border-radius:6px; cursor:pointer;">
            Копировать код
          </button>
        </div>
        ` : ''}

        <!-- Статистика -->
        <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 2px; font-size:12px;">
          <span class="muted">Приглашено: <b>${signupsCount}</b> ${plural(signupsCount, 'друг', 'друга', 'друзей')}</span>
          <span style="color:#10b981; font-weight:600;">Бонусы: +${bonusDays} дн.</span>
        </div>
      </div>
    `);

    inviteSection.querySelector('#tg-share-friend-btn').onclick = () => {
      haptic('light');
      if (isMax) {
        if (navigator.share) {
          navigator.share({
            title: 'Миска — забота о питомце',
            text: 'Дарю 21 день Premium в приложении Миска 🐾! Переходи по ссылке: ',
            url: primaryLink,
          }).catch(() => {});
          return;
        }
        navigator.clipboard.writeText(shareText).then(() => {
          toast('Приглашение скопировано!');
        }).catch(() => {
          toast('Ссылка: ' + primaryLink);
        });
      } else {
        const tgText = `Дарю 21 день Premium в приложении «Миска» — умном дневнике для питомцев! 🐾\nПереходи по ссылке:\n${primaryLink}`;
        const tgShareUrl = `https://t.me/share/url?text=${encodeURIComponent(tgText)}`;
        bridge.openLink(tgShareUrl);
      }
    };

    inviteSection.querySelector('#copy-friend-link-btn').onclick = async () => {
      haptic('medium');
      try {
        await navigator.clipboard.writeText(shareText);
        toast('Ссылка с описанием скопирована!');
      } catch (_) {
        toast('Ссылка: ' + primaryLink);
      }
    };

    inviteSection.querySelector('#open-code-modal-btn').onclick = () => {
      haptic('light');
      openAddFriendModal();
    };

    const copyDirectBtn = inviteSection.querySelector('#copy-code-direct-btn');
    if (copyDirectBtn) {
      copyDirectBtn.onclick = async () => {
        haptic('light');
        try {
          await navigator.clipboard.writeText(code);
          toast(`Код ${code} скопирован!`);
        } catch (_) {
          toast(`Код: ${code}`);
        }
      };
    }

    inviteSection.querySelector('#bonus-info-pill').onclick = () => {
      haptic('light');
      openBonusRulesModal();
    };

    nodes.push(inviteSection);

    mainContentBox.replaceChildren(...nodes);
  };

  renderMain();
  render([root]);
}
