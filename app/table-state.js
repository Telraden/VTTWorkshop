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
  if (TS.sc && TS.expC && TS.sc !== s) TS.sc.explored = TS.expC.toDataURL('image/png');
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
// сетевая игра у игрока: свой токен (свой персонаж, если ведущий не запретил) или токен партии (если разрешил)
const netOwn = t =>
  !!t && ((t.charId && t.charId === TS.netChar && (TS.netPerms || {}).move !== false) || (t.party && !!(TS.netPerms || {}).party));
// свой токен вообще (без учета запрета двигать): ход, маневр, инициатива, «Ваш ход» — даже когда ведущий запретил движение
const netMine = t => !!t && ((t.charId && t.charId === TS.netChar) || (t.party && !!(TS.netPerms || {}).party));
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
      `<button type="button" class="btn ghost sm${cur === k ? ' on' : ''}" data-tmovelay="${k}" aria-pressed="${cur === k}" title="${cur === k ? 'Сейчас здесь' : 'Перенести на этот слой'}">${n}</button>`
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
export {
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
