import { WinFloat } from './win-float.js';
// Какие окна плавают по общему механизму (win-float.js). Экран ведущего и чат подключают свои треды.
// VTT Workshop © Sardor Isakhodjaev
const W = WinFloat.register;
// быстрый лист персонажа (quick.js)
W({ name: 'quick', sel: '.qwin[data-qcid]', head: '.qw-h', key: 'quick', min: [260, 180] });
// окно-книга: книга заклинаний и книга профессий (book-frame.js)
W({ name: 'book', sel: '.bf-win', head: '.qw-h', key: 'book', min: [420, 320] });
// окна стола: мини-лист, запись лора поверх стола, журналы (справочник мира и журнал партии) — место у каждой кампании свое
W({ name: 'mini', sel: '.mns', head: '.mns-h', key: 'mini', camp: true, min: [300, 220] });
W({ name: 'lore', sel: '.lw-win:not(.pn-win)', head: '.qw-h', key: 'lore-win', camp: true, min: [320, 220] });
W({ name: 'party-notes', sel: '.pn-win', head: '.qw-h', key: 'party-notes', camp: true, min: [320, 220] });
W({ name: 'journal', sel: '.trf-win', head: '.qw-h', key: 'journal', camp: true, min: [320, 220] });
// кубы: окно броска и «Свободный бросок»
W({ name: 'roll', sel: '#rcWin', head: '.rc-h', key: 'roll', min: [300, 200] });
W({ name: 'tray', sel: '#tray', head: el => el.firstElementChild, key: 'tray', min: [280, 200] });
// окна в затемнении: Компендиум и «Звук» (музыка); за заголовок окна
W({
  name: 'comp',
  sel: '#mdl > .mdl-b',
  match: el => !!el.querySelector('.cp'),
  head: el => el.querySelector('h2'),
  key: 'comp',
  modal: true,
  min: [480, 320],
});
W({
  name: 'music',
  sel: '#mdl > .mdl-b',
  match: el => !!el.querySelector('.snd'),
  head: el => el.querySelector('.snd h3, h2, h3'),
  key: 'music',
  modal: true,
  min: [420, 300],
});
// лавка и «Добавить» — боковая панель справа: тянется только ширина (за левый край), страница сдвигается на нее
W({
  name: 'shop',
  sel: '#cpSide',
  key: 'shop',
  dock: 'right',
  edges: 'w',
  min: [320, 200],
  onBox: el => {
    document.body.classList.add('wf-cpw');
    document.body.style.setProperty('--cpside-w', Math.round(el.getBoundingClientRect().width) + 'px');
  },
});
// шпаргалка (cheat.js) и календарь стола (table-cal.js)
W({ name: 'cheat', sel: '.cs-win', head: '.qw-h', key: 'cheat', min: [340, 280] });
W({ name: 'calendar', sel: '.tcal', head: '.tcal-h', key: 'calendar', camp: true, min: [300, 240] });
// бестиарий и настройки токена (аудит 6, 17.12.2026: раньше — свое перетаскивание без размера за края и Alt+стрелок)
W({ name: 'bestiary', sel: '.bst-win', head: '.qw-h', key: 'bestiary', min: [360, 300] });
W({ name: 'token-cfg', sel: '.tkc', head: '.tkc-h', key: 'token-cfg', camp: true, min: [300, 240] });
