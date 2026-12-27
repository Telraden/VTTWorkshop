import { bus } from './reg.js';
// Состояние стола: одна точка, откуда его читают и куда пишут table.js и его части (table-*.js, attack.js).
// Здесь только данные; функции стола живут в своих модулях.
const TS = {
  FK: 0.25,
  store: { scenes: [], active: null },
  sc: null,
  cv: undefined,
  ctx: undefined,
  root: undefined,
  player: false,
  view: { s: 1, x: 40, y: 40 },
  tool: 'select',
  sel: null,
  selLight: null,
  selDraw: null,
  drawMode: 'free',
  wallMode: 'seg',
  style: { color: '#34d6c8', width: 4, fill: false, blocks: false, gm: false, size: 42 },
  drag: null,
  measure: null,
  mShape: 'line',
  mSnap: 'center',
  mKeep: false,
  wallStart: null,
  gmFog: true,
  preview: false,
  imgs: {},
  chars: {},
  visC: undefined,
  expC: undefined,
  fogC: undefined,
  dirtyVis: true,
  saveT: undefined,
  pushT: undefined,
  spaceDown: false,
  ui: { left: false, right: true },
  roster: [],
  pingAt: null,
  // метки игроков и ведущего в сетевой игре: { x, y, sid, name, color, t } — гаснут за 2,5 с
  marks: [],
  // сетевая игра: id персонажа → цвет игрока, который им играет
  netOwners: null,
  beam: null,
  sysCache: null,
  // кисть тумана вручную: открыть или закрыть, кисть или прямоугольник, радиус в клетках
  fogBrush: { mode: 'reveal', shape: 'brush', r: 1.5 },
  manC: undefined,
};
// убрать токен со сцены: из списка токенов, из очереди боя и из текущего хода (иначе «только чей ход» запрещал бы двигать всех)
// Слушатели (зоны «пока внутри» снимают поставленные ими состояния) — через onTokenDrop, чтобы здесь остались только данные.
const dropHooks = [];
const onTokenDrop = f => dropHooks.push(f);
// уход со сцены: модули дописывают в нее то, что держат в памяти (разведанное каждого токена)
const leaveHooks = [];
const onSceneLeave = f => leaveHooks.push(f);
function dropToken(t, sc = TS.sc) {
  sc.tokens = sc.tokens.filter(q => q !== t);
  sc.combat.list = sc.combat.list.filter(c => c.tid !== t.id);
  if (sc.combat.active === t.id) sc.combat.active = null;
  // отложенные боевые встречи сцены (table-enc.js): токен уходит и из них
  for (const e of sc.encs || [])
    if (e.combat) {
      e.combat.list = (e.combat.list || []).filter(c => c.tid !== t.id);
      if (e.combat.active === t.id) e.combat.active = null;
    }
  if (TS.sel === t) TS.sel = null;
  // прокладка маршрута этого токена партии больше не идет
  if (TS.tvRoute === t.id) TS.tvRoute = null;
  for (const f of dropHooks) {
    try {
      f(t, sc);
    } catch (e) {
      console.error(e);
    }
  }
}
// перейти на сцену: разведанное старой сцены записывается, выбор, перетаскивание, линейка и начатая стена сбрасываются
// (иначе панель показывала бы рисунок прошлой сцены, а правка меняла бы его)
function enterScene(s) {
  clearTimeout(TS.visT);
  if (TS.sc !== s && s) bus.emit('sceneEnter', { sc: s });
  if (TS.sc && TS.sc !== s)
    for (const f of leaveHooks) {
      try {
        f(TS.sc);
      } catch (e) {
        console.error(e);
      }
    }
  if (TS.sc && TS.expC && TS.sc !== s && !TS.expLoad && TS.expSid === TS.sc.id) TS.sc.explored = TS.expC.toDataURL('image/png');
  // туман вручную старой сцены — тоже, если его правили после последнего сохранения
  // маска еще грузится (TS.manLoad): на полотне нет сохраненного содержимого — оставить прежнюю маску, а не затереть ее мазками
  if (TS.sc && TS.manC && TS.manDirty && !TS.manLoad && TS.sc !== s) TS.sc.fogMask = TS.manC.toDataURL('image/png');
  TS.manLoad = null;
  TS.manDirty = false;
  TS.sc = s;
  TS.store.active = s.id;
  TS.sel = TS.selLight = TS.selDraw = TS.selWall = null;
  TS.drag = TS.measure = TS.wallStart = null;
  TS.tvRoute = null;
  TS.expC = TS.visC = TS.manC = null;
  TS.dirtyVis = true;
}
// очередь хода: участники, чьи токены еще на сцене; по инициативе — по убыванию (так ее показывают трекер, лента игроков и «Следующий»)
function combatOrder(sc = TS.sc) {
  const C = sc.combat,
    L = C.list.filter(x => sc.tokens.some(t => t.id === x.tid && !t.party));
  return C.mode === 'init' ? L.sort((a, b) => (b.init ?? -99) - (a.init ?? -99)) : L;
}
// свой персонаж игрока или его спутник (pets.js: у листа спутника pet.owner — id хозяина; права хозяина — и на спутника)
const myChar = id => !!id && !!TS.netChar && (id === TS.netChar || (((TS.chars || {})[id] || {}).pet || {}).owner === TS.netChar);
// сетевая игра у игрока: свой токен (свой персонаж или спутник, если ведущий не запретил) или токен партии (если разрешил)
const netOwn = t =>
  !!t && ((t.charId && myChar(t.charId) && (TS.netPerms || {}).move !== false) || (t.party && !!(TS.netPerms || {}).party));
// свой токен вообще (без учета запрета двигать): ход, маневр, инициатива, «Ваш ход» — даже когда ведущий запретил движение
const netMine = t => !!t && ((t.charId && myChar(t.charId)) || (t.party && !!(TS.netPerms || {}).party));
// слой объекта (как в Roll20): tok — токены, gm — только ведущему, map — под токенами, fore — над токенами.
// По умолчанию токен — на слое токенов, рисунок — на слое карты (рисунок «только ведущему» — на слое ведущего)
const layerOf = (o, tok) => (o && o.layer) || (tok ? 'tok' : o && o.gm ? 'gm' : 'map');
// объект можно выбрать: у игрока — только слой токенов; у ведущего — активный слой (на слое токенов — и рисунки слоя карты)
function pickable(o, tok) {
  const L = layerOf(o, tok),
    A = TS.player ? 'tok' : TS.layer || 'tok';
  if (tok) return L === A;
  if (TS.player) return L !== 'gm';
  return L === A || (A === 'tok' && L === 'map');
}
// строка «Слой» в панели выбранного: текущий слой отмечен, щелчок по другому переносит туда
const LAY_NAMES = [
  ['tok', 'Токены'],
  ['gm', 'Ведущий'],
  ['map', 'Карта'],
  ['fore', 'Передний'],
];
const layRow = cur =>
  `<div class="tb-layrow" role="group" aria-label="Слой"><small>Слой</small>${LAY_NAMES.map(
    ([k, n]) =>
      `<button type="button" class="btn ghost sm${cur === k ? ' on' : ''}" data-tmovelay="${k}" aria-pressed="${cur === k}" data-tip="${cur === k ? 'Сейчас здесь' : 'Перенести на этот слой'}">${n}</button>`
  ).join('')}</div>`;
// пределы масштаба стола: отдалить — вчетверо мельче «весь стол» (большая карта мира целиком), приблизить — до ×12
const zoomLim = () => {
  const cv = TS.cv,
    sc = TS.sc || {},
    fit = cv && sc.w && sc.h ? Math.min(cv.clientWidth / sc.w, cv.clientHeight / sc.h) : 0.1;
  return [Math.min(0.1, fit / 4), 12];
};
const clampZoom = s => {
  const [lo, hi] = zoomLim();
  return Math.max(lo, Math.min(hi, s));
};
// поле стола по селектору: в боковой панели или в окнах у токена (мини-лист, «Настройки токена» живут в document.body) —
// первое видимое, иначе любое
const tField = sel => [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null) || document.querySelector(sel);
// ---------- права на столе: одна проверка can(действие, токен) ----------
// Ведущий может все. Окно игроков у второго экрана (TS.player без TS.netp) — только смотрит. Сетевой игрок — по таблице ACT
// и разрешениям, которые выдал ведущий (TS.netPerms, net-main.js PERMS). Чего игрок не может, то ему не рисуется:
// шаблоны, подсказки и список клавиш берут ответ отсюда. Белые списки нажатий (table-events.js NETP_OK, NETP_FIELD) и проверки
// ведущего (net.js applyPatch) остаются страховкой.
// Значения: 'all' — любой игрок; 'own' — свой токен (свой персонаж или токен партии с разрешением); 'move' — свой токен, который
// ему разрешено двигать; ключ разрешения со знаком '+' — свой токен и это разрешение; нет в таблице — только ведущий.
const ACT = {
  'tool:select': 'all',
  'tool:target': 'all',
  'tool:measure': 'all',
  'tool:ping': 'all',
  target: 'all', // клавиша T и подрежим «Цель атаки»
  zoom: 'all',
  pan: 'all',
  hotbar: 'all', // панель быстрых действий и клавиши 1…0
  mini: 'own', // мини-лист своего токена
  menu: 'own', // короткое меню своего токена по правой кнопке
  res: 'own', // полоски, состояния, маневр своего токена
  light: 'own', // свет своего предмета (факел, фонарь)
  move: 'move',
  rotate: 'move',
  look: '+look', // имя и картинка своего токена («Настройки токена»)
  // только ведущий (для ясности перечислены явно): слои, сцены, инструменты карты, пауза, занавес, окно игроков, отмена,
  // все токены по Alt, напоминания и окно после боя, сводка отряда, правка чужих токенов
  layer: '',
  pause: '',
  undo: '',
  allTok: '',
  remind: '',
  overview: '',
};
function can(act, t) {
  if (!TS.player) return true;
  if (!TS.netp) return false;
  const r = ACT[act];
  if (!r) return false;
  if (r === 'all') return true;
  if (r === 'own') return netMine(t);
  if (r === 'move') return netOwn(t);
  if (r[0] === '+') return netMine(t) && !!(TS.netPerms || {})[r.slice(1)];
  return false;
}
// клавиши и мышь стола: [клавиша, что делает, действие для can] — строка подсказки внизу карты и список «Клавиши» в настройках
const KEYS = [
  ['V', 'выбор', 'tool:select'],
  ['T', 'цель над токеном', 'target'],
  ['Alt+щелчок', 'цель; по области — все внутри, с Shift — добавить', 'target'],
  ['Alt+C', 'снять цели', 'target'],
  ['Alt', 'все токены', 'allTok'],
  ['R', 'линейка и шаблоны', 'tool:measure'],
  ['W', 'стены', 'tool:walls'],
  ['D', 'рисование', 'tool:draw'],
  ['L', 'свет', 'tool:light'],
  ['S', 'звуки на карте', 'tool:sound'],
  ['F', 'туман', 'tool:fog'],
  ['H', 'рельеф', 'tool:ter'],
  ['N', 'заметка', 'tool:note'],
  ['J', 'переходы', 'tool:link'],
  ['G', 'метка (или зажми левую кнопку на месте)', 'tool:ping'],
  ['X', 'эффекты', 'tool:vfx'],
  ['B', 'разрушение', 'tool:break'],
  ['1…0', 'ячейки панели внизу, Shift+цифра — набор ячеек', 'hotbar'],
  ['Стрелки', 'шаг выбранным токеном', 'step'],
  ['Ctrl+колесо', 'повернуть свой токен', 'rotate'],
  ['Ctrl+Z', 'отменить', 'undo'],
];
// список клавиш, которые работают у этого пользователя (для игрока — без инструментов ведущего)
const keysText = () =>
  KEYS.filter(([, , a]) => (a === 'rotate' || a === 'step' ? !TS.player || TS.netp : can(a)))
    .map(([k, n]) => `${k} — ${n}`)
    .join(', ') + '.';
// импорт поверх персонажа (мини-лист, шапка листа): ведущему и тому, кто играет без сети, — любой; игроку в сетевой
// игре — только свой персонаж
// у игрока свои — персонаж игры и любой свой файл вне игры (без netHost): импорт и правка им доступны (замечание автора 20.12.2026
// «у игрока нет всех опций того же импорта»: прежде у игрока в игре кнопка импорта была только у персонажа игры)
const charOwn = c => !!c && (!TS.netp || myChar(c.id) || !c.netHost);
// точка сцены → место на экране внутри полотна (up — над землей, точки сцены): в обычном виде и в 3D (map-3d-table.js)
const scr = (x, y, up = 0) => (TS.d3 ? TS.d3.scr(x, y, up) : [TS.view.x + x * TS.view.s, TS.view.y + y * TS.view.s]);
// точка сцены под мышью
const worldOf = e => {
  if (TS.d3) return TS.d3.world(e);
  const r = TS.cv.getBoundingClientRect();
  return [(e.clientX - r.left - TS.view.x) / TS.view.s, (e.clientY - r.top - TS.view.y) / TS.view.s];
};
// карта тянется мышью; true — кадр уже нарисован (3D)
function panView(D, e) {
  if (TS.d3) return (TS.d3.drag(D, e), true);
  TS.view.x = D.vx + e.clientX - D.sx;
  TS.view.y = D.vy + e.clientY - D.sy;
  return false;
}
export {
  scr,
  worldOf,
  panView,
  charOwn,
  myChar,
  can,
  ACT,
  KEYS,
  keysText,
  tField,
  zoomLim,
  clampZoom,
  TS,
  layerOf,
  pickable,
  layRow,
  dropToken,
  onTokenDrop,
  onSceneLeave,
  enterScene,
  combatOrder,
  netOwn,
  netMine,
};
// у стола — та же копия персонажа, что у того, кто его изменил (прежде ее подменяли руками в сумках, мини-листе и столе)
bus.on('char', ({ id, c }) => {
  if (c && TS.chars[id] && TS.chars[id] !== c) TS.chars[id] = c;
});
// ведущий поменял разрешения: на открытом столе игрока они действуют сразу, а не со следующим столом
bus.on('netPerms', p => {
  if (TS.netp) TS.netPerms = p;
});
