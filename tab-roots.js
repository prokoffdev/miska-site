import { state } from './state.js';
import { setRoot } from './nav.js';
import { screenToday } from './screens/today.js?v=20261027_02';
import { screenPets } from './screens/pets.js?v=20261014_02';
import { screenPet } from './screens/pet.js?v=20261027_02';
import { screenStats } from './screens/stats.js?v=20261007_09';
import { screenMore } from './screens/more.js?v=20261007_09';

/*
  Корни всех трёх вкладок в одном месте, а не только в main.js при старте.

  Владелец state.activePetId — это значение, а не какой-то один экран, и
  экраны, которые его меняют (создание питомца, архивация), должны иметь
  способ пересобрать корни всех вкладок под новое значение. Раньше это
  делалось через resetRoot() без указания вкладки — он бил по вкладке,
  случайно оказавшейся активной в момент действия, а не по той, которой
  экран предназначен, и не трогал две остальные вовсе.
*/
export function installTabRoots() {
  setRoot('today', () => screenToday());
  setRoot('pet', () => (state.activePetId ? screenPet(state.activePetId) : screenPets()));
  setRoot('stats', () => (state.activePetId ? screenStats(state.activePetId) : screenPets()));
  if (!state.tabs?.more || state.tabs.more.length === 0) {
    setRoot('more', () => screenMore());
  }
}
