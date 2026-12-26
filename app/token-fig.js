import { TS } from './table-state.js';
import { Chars } from './data-io.js';
// Фигурка для 3D-стола (решение автора 26.12.2026: «несколько базовых моделек, которые, как и токены, можно на 3д карте
// привязать к персам»). У персонажа — ch.token.fig: одна на всех сценах; у статиста — t.fig. Пусто — картонная карточка
// с картинкой токена. Модели — map-3d-models.js, картинки выбора — assets/models/fig-<ключ>.webp (tools/blender/build.py).
// Выбор стоит в «Настройках токена» (token-cfg.js) и в настройках токена персонажа (export-tab.js).
// VTT Workshop © Sardor Isakhodjaev
const FIGS = [
  ['warrior', 'Воин'],
  ['knight', 'Рыцарь'],
  ['archer', 'Лучник'],
  ['rogue', 'Плут'],
  ['mage', 'Маг'],
  ['priest', 'Жрец'],
  ['barbarian', 'Варвар'],
  ['dwarf', 'Дварф'],
  ['orc', 'Орк'],
  ['elf', 'Эльф'],
  ['skeleton', 'Скелет'],
  ['wolf', 'Волк'],
];
const isFig = k => FIGS.some(([q]) => q === k);
// фигурка токена: ключ или ''. Игроку по сети чужая фигурка приходит полем токена (net-main.js playerView)
function figOf(t) {
  const ch = t.charId && TS.chars[t.charId],
    k = ch ? (ch.token && ch.token.fig) || '' : t.fig || '';
  return isFig(k) ? k : '';
}
const figHtml = cur =>
  `<div class="tkf" role="group" aria-label="Фигурка на 3D-столе">${[['', 'Картинка'], ...FIGS]
    .map(
      ([k, n]) =>
        `<button type="button" class="tkf-b${k === (cur || '') ? ' on' : ''}" data-tkfig="${k}" aria-pressed="${k === (cur || '')}">${
          k ? `<img src="assets/models/fig-${k}.webp" alt="" loading="lazy">` : '<i class="tkf-0" aria-hidden="true"></i>'
        }<span>${n}</span></button>`
    )
    .join('')}</div>`;
// выбрать фигурку токену; true — поменялась у персонажа, false — у самого токена
function setFig(t, k) {
  const ch = t.charId && TS.chars[t.charId],
    v = isFig(k) ? k : '';
  if (!ch) {
    if (v) t.fig = v;
    else delete t.fig;
    return false;
  }
  ch.token = { ...(ch.token || {}), fig: v };
  // у игрока на столе урезанная копия листа: пишется полный лист (его примет или отклонит ведущий)
  if (!ch._netSlim) Chars.commit(ch, 'фигурка');
  else
    api.charLoad(ch.id).then(c => {
      if (!c) return;
      c.token = { ...(c.token || {}), fig: v };
      return Chars.commit(c, 'фигурка');
    });
  return true;
}
export { FIGS, isFig, figOf, figHtml, setFig };
