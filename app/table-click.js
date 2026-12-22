import { clickTable, NEXT } from './click-table.js';
import { sceneRules } from './table-click-scene.js';
import { tokenRules } from './table-click-token.js';
import { combatRules } from './table-click-combat.js';
// Стол: нажатия в панелях — таблица правил «ключ data-* кнопки → обработчик» (click-table.js; аудит 8, В1; прежде —
// цепочка из семи частей onClick_1…7, которую нажатие проходило сверху вниз). Правила лежат по панелям:
// table-click-scene.js (сцена и инструменты), table-click-token.js (токены и выбранное), table-click-combat.js (бой).
// Новая кнопка — одно правило on('ключ', обработчик) в файле своей панели; общий вход и права игрока — onClick
// в table-events.js. X — доступ к функциям стола.
// VTT Workshop © Sardor Isakhodjaev
function makeTClick(X) {
  const K = clickTable();
  sceneRules(X, K.on, NEXT);
  tokenRules(X, K.on, NEXT);
  combatRules(X, K.on, NEXT);
  return K;
}
export { makeTClick };
