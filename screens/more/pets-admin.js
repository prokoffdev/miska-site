import { api } from '../../api.js';
import { el, render, toast, backLink, haptic, num, escape, confirmAction, formatDate } from '../../ui.js';
import { go, back, goTab } from '../../nav.js';
import { state } from '../../state.js';
import { installTabRoots } from '../../tab-roots.js?v=20261007_09';
import { setActivePet } from '../../active-pet.js';
import { row, groupList, groupTitle } from '../../components/rows.js';
import { screenPetForm } from '../pet-form.js';
import { archivePet } from '../pet.js?v=20261007_09';

// Локальные подписи вида без эмодзи (в отличие от constants.js SPECIES,
// который используется в шапке карточки питомца) — здесь это часть строки
// подзаголовка, эмодзи там будет лишним. Ключи сверены с app/api/schemas.py
// (PetSpecies: cat/dog) и app/web/constants.js.
const SPECIES = { cat: 'кошка', dog: 'собака' };

export function petsPreview(pets) {
  const names = pets.map((pet) => pet.name);
  if (names.length <= 3) return names.join(' · ');
  return `${names.slice(0, 3).join(' · ')} и ещё ${names.length - 3}`;
}

function petSubtitle(pet) {
  const parts = [SPECIES[pet.species] || pet.species, `${num(pet.current_weight_kg)} кг`];
  parts.push(pet.der_kcal_per_day ? `${num(pet.der_kcal_per_day)} ккал/сутки` : 'норма не рассчитана');
  return parts.join(' · ');
}

function archivedPetSubtitle(pet) {
  const parts = [SPECIES[pet.species] || pet.species, `${num(pet.current_weight_kg)} кг`];
  if (pet.created_at) {
    parts.push(`создан ${formatDate(pet.created_at)}`);
  }
  return parts.join(' · ');
}

/*
  Администрирование всех питомцев дома — не путать с вкладкой «Питомец»,
  где живёт карточка выбранного. Здесь редкие действия: добавить, изменить,
  выбрать основного, убрать, восстановить из архива или удалить дубликаты.
*/
export async function screenPetsAdmin() {
  const [pets, archived] = await Promise.all([
    api('/pets'),
    api('/pets/archived').catch(() => []),
  ]);
  state.pets = pets;

  const rows = state.pets.map((pet) => row({
    icon: '🐾',
    title: pet.name,
    subtitle: petSubtitle(pet),
    value: pet.id === state.activePetId ? 'Основной' : '',
    onClick: () => { haptic(); go(() => screenPetActions(pet.id)); },
  }));

  const content = [
    backLink(),
    el('<h1>Питомцы</h1>'),
    groupList(rows),
    groupList([row({ icon: '＋', title: 'Добавить питомца', onClick: () => go(() => screenPetForm(null)) })]),
    el('<p class="note">Питомцы видны всем участникам семьи.</p>'),
  ];

  if (archived && archived.length > 0) {
    const archivedRows = archived.map((pet) => row({
      icon: '📦',
      title: pet.name,
      subtitle: archivedPetSubtitle(pet),
      onClick: () => { haptic(); go(() => screenArchivedPetActions(pet)); },
    }));

    const archiveActions = [];
    if (archived.length > 1) {
      archiveActions.push(row({
        title: 'Очистить весь архив питомцев',
        subtitle: `Безвозвратно удалить все архивные копии (${archived.length})`,
        danger: true,
        chevron: false,
        onClick: async () => {
          const ok = await confirmAction(
            `Удалить все ${archived.length} архивных питомцев навсегда? Это действие необратимо.`
          );
          if (!ok) return;
          try {
            for (const p of archived) {
              await api(`/pets/${p.id}/permanent`, { method: 'DELETE' });
            }
            toast('Архив питомцев очищен');
            await screenPetsAdmin();
          } catch (err) {
            toast(err.message || 'Ошибка при очистке архива', { type: 'error' });
            await screenPetsAdmin();
          }
        },
      }));
    }

    content.push(
      groupTitle('Архив питомцев'),
      groupList(archivedRows),
      ...(archiveActions.length > 0 ? [groupList(archiveActions)] : []),
      el('<p class="note">Архивные питомцы не участвуют в расписании. Нажмите на питомца, чтобы восстановить или удалить навсегда.</p>')
    );
  }

  render(content);
}

export async function screenArchivedPetActions(pet) {
  const heading = el('<h1></h1>');
  heading.textContent = pet.name;

  const actions = [
    row({
      icon: '🔄',
      title: 'Восстановить питомца',
      subtitle: 'Вернёт в список активных питомцев и возобновит напоминания',
      onClick: async () => {
        const ok = await confirmAction(`Восстановить питомца «${pet.name}» из архива?`);
        if (!ok) return;
        try {
          await api(`/pets/${pet.id}/restore`, { method: 'POST' });
          toast(`Питомец ${pet.name} восстановлен`);
          state.pets = await api('/pets');
          installTabRoots();
          await screenPetsAdmin();
        } catch (err) {
          toast(err.message || 'Не удалось восстановить питомца', { type: 'error' });
        }
      },
    }),
  ];

  const removeRow = row({
    title: 'Удалить навсегда',
    subtitle: 'Безвозвратно удалит профиль, историю кормлений и взвешиваний',
    danger: true,
    chevron: false,
    onClick: async () => {
      const ok = await confirmAction(
        `Безвозвратно удалить «${pet.name}»? Это действие нельзя отменить.`
      );
      if (!ok) return;
      try {
        await api(`/pets/${pet.id}/permanent`, { method: 'DELETE' });
        toast(`Питомец ${pet.name} удалён`);
        await screenPetsAdmin();
      } catch (err) {
        toast(err.message || 'Не удалось удалить питомца', { type: 'error' });
      }
    },
  });

  const zone = el('<div class="danger-zone"></div>');
  zone.append(groupList([removeRow]));

  render([
    backLink(),
    heading,
    el(`<p class="note">В архиве · ${escape(archivedPetSubtitle(pet))}</p>`),
    groupList(actions),
    zone,
  ]);
}

export async function screenPetActions(petId) {
  // pet-form.js после сохранения делает back(), возвращаясь сюда же — без
  // повторной загрузки state.pets тут были бы старые вес/норма.
  state.pets = await api('/pets');
  const pet = state.pets.find((p) => p.id === petId);
  if (!pet) {
    await back();
    return;
  }
  const isActive = pet.id === state.activePetId;
  const main = [];
  if (!isActive) {
    main.push(row({
      icon: '⭐',
      title: 'Сделать основным',
      subtitle: 'Будет открываться во вкладках «Сегодня», «Питомец» и «Статистика»',
      onClick: async () => {
        setActivePet(pet.id);
        installTabRoots();
        toast(`Основной питомец: ${pet.name}`);
        await screenPetActions(pet.id);
      },
    }));
  }
  main.push(row({ icon: '✏️', title: 'Изменить данные', onClick: () => go(() => screenPetForm(pet)) }));

  const remove = row({
    title: 'Удалить питомца',
    danger: true,
    chevron: false,
    // installTabRoots() внутри archivePet сбрасывает стек «Ещё» к корню —
    // возвращаемся к списку питомцев тем же путём, что и «Сделать основным»
    onClick: () => archivePet(pet, {
      onDone: async () => {
        await goTab('more');
        await go(() => screenPetsAdmin());
      },
    }),
  });
  const zone = el('<div class="danger-zone"></div>');
  zone.append(groupList([remove]));

  // Заголовок собираем через el(), а имя питомца проставляем textContent'ом
  // до render() — не document.querySelector('h1') по уже отрендеренному DOM
  // (это задело бы чужой <h1>, если он появится на экране раньше, и не
  // экранировало бы содержимое, будь оно html-строкой).
  const heading = el('<h1></h1>');
  heading.textContent = pet.name;

  render([
    backLink(),
    heading,
    el(`<p class="note">${isActive ? 'Основной питомец · ' : ''}${escape(petSubtitle(pet))}</p>`),
    groupList(main),
    zone,
  ]);
}
