import { api } from '../api.js';
import { el, toast, haptic, escape } from '../ui.js';
import { bridge } from '../bridge.js';

export async function openPetCardModal(pet) {
  if (!pet || !pet.id) return;
  haptic('light');

  let shareInfo = null;
  try {
    shareInfo = await api(`/pets/${pet.id}/share`);
  } catch (err) {
    toast(err.message || 'Не удалось подготовить визитку');
    return;
  }

  const cardImgUrl = `${shareInfo.card_url}?v=${Date.now()}`;
  const canStories = Boolean(window.Telegram?.WebApp?.shareToStory);

  const sheet = el(`
    <div class="sheet">
      <div class="sheet__card sheet__card--scroll" style="max-height: 88vh; padding-bottom: 24px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 12px;">
          <h3 style="margin:0; font-size:17px; font-weight:700;">🐾 Визитка: ${escape(shareInfo.pet_name)}</h3>
          <button type="button" class="btn-inline" data-act="close" style="font-size:20px; line-height:1; padding:4px 8px; color:var(--muted); cursor:pointer;">✕</button>
        </div>

        <!-- Превью сгенерированной визитки -->
        <div style="position:relative; width:100%; text-align:center; background:#0f172a; border-radius:16px; overflow:hidden; border:1px solid rgba(255,255,255,0.08); margin-bottom:14px; min-height:220px; display:flex; align-items:center; justify-content:center;">
          <img src="${cardImgUrl}" alt="Визитка питомца" style="width:100%; max-height:400px; object-fit:contain; display:block;" loading="lazy">
        </div>

        <p class="muted small" style="margin:0 0 14px; font-size:12px; line-height:1.45; text-align:center;">
          Поделитесь карточкой с друзьями: они получат <b>21 день Premium</b>, а вы сразу увидите питомцев друг друга! 🎁
        </p>

        <!-- Кнопки действий -->
        <div style="display:flex; flex-direction:column; gap:8px;">
          <button type="button" class="btn-primary" id="btn-share-tg" style="width:100%; padding:12px; font-size:14px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:8px;">
            <span>📲</span> <span>Поделиться в Telegram</span>
          </button>

          ${canStories ? `
          <button type="button" class="btn-secondary" id="btn-share-story" style="width:100%; padding:10px; font-size:13px; font-weight:600; display:flex; align-items:center; justify-content:center; gap:8px;">
            <span>📸</span> <span>Опубликовать в Stories</span>
          </button>
          ` : ''}

          <div class="btn-grid" style="grid-template-columns: 1fr 1fr; gap:8px;">
            <button type="button" class="btn-secondary" id="btn-copy-link" style="padding:10px; font-size:12px;">
              📋 Скопировать ссылку
            </button>
            <button type="button" class="btn-secondary" id="btn-copy-code" style="padding:10px; font-size:12px;">
              🐾 Код: ${escape(shareInfo.referral_code || '')}
            </button>
          </div>
        </div>
      </div>
    </div>
  `);

  const close = () => {
    document.body.classList.remove('sheet-open');
    sheet.remove();
  };

  sheet.querySelector('[data-act="close"]').onclick = close;
  sheet.onclick = (e) => {
    if (e.target === sheet) close();
  };

  const btnShareTg = sheet.querySelector('#btn-share-tg');
  if (btnShareTg) {
    btnShareTg.onclick = () => {
      haptic('medium');
      let text = shareInfo.share_text || '';
      let cleanUrl = shareInfo.bot_url || shareInfo.share_url || '';
      if (cleanUrl && cleanUrl.startsWith('https://t.me/share/url')) {
        try {
          const parsed = new URL(cleanUrl);
          cleanUrl = parsed.searchParams.get('url') || cleanUrl;
        } catch (_) {}
      }
      if (cleanUrl && !text.includes(cleanUrl)) {
        text = `${text}\n${cleanUrl}`;
      }
      const tgUrl = `https://t.me/share/url?text=${encodeURIComponent(text)}`;
      bridge.openLink(tgUrl);
    };
  }

  const btnShareStory = sheet.querySelector('#btn-share-story');
  if (btnShareStory) {
    btnShareStory.onclick = () => {
      haptic('medium');
      try {
        const fullImgUrl = new URL(shareInfo.card_url, window.location.origin).href;
        window.Telegram.WebApp.shareToStory(fullImgUrl, {
          text: `Знакомьтесь, это ${shareInfo.pet_name}! 🐾`,
        });
      } catch (e) {
        toast('Не удалось открыть Stories');
      }
    };
  }

  const btnCopyLink = sheet.querySelector('#btn-copy-link');
  if (btnCopyLink) {
    btnCopyLink.onclick = async () => {
      haptic('success');
      let text = shareInfo.share_text || '';
      let cleanUrl = shareInfo.bot_url || shareInfo.share_url || '';
      if (cleanUrl && cleanUrl.startsWith('https://t.me/share/url')) {
        try {
          const parsed = new URL(cleanUrl);
          cleanUrl = parsed.searchParams.get('url') || cleanUrl;
        } catch (_) {}
      }
      if (cleanUrl && !text.includes(cleanUrl)) {
        text = `${text}\n${cleanUrl}`;
      }
      try {
        await navigator.clipboard.writeText(text);
        toast('Ссылка с описанием скопирована!');
      } catch (_) {
        toast('Не удалось скопировать ссылку');
      }
    };
  }

  const btnCopyCode = sheet.querySelector('#btn-copy-code');
  if (btnCopyCode) {
    btnCopyCode.onclick = async () => {
      haptic('success');
      try {
        await navigator.clipboard.writeText(shareInfo.referral_code || '');
        toast(`Код ${shareInfo.referral_code} скопирован!`);
      } catch (_) {
        toast('Не удалось скопировать код');
      }
    };
  }

  document.body.classList.add('sheet-open');
  const appContainer = document.getElementById('app') || document.body;
  appContainer.append(sheet);
}
