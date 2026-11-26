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
  beam: null,
  sysCache: null,
};
// убрать токен со сцены: из списка токенов, из очереди боя и из текущего хода (иначе «только чей ход» запрещал бы двигать всех)
function dropToken(t, sc = TS.sc) {
  sc.tokens = sc.tokens.filter(q => q !== t);
  sc.combat.list = sc.combat.list.filter(c => c.tid !== t.id);
  if (sc.combat.active === t.id) sc.combat.active = null;
  if (TS.sel === t) TS.sel = null;
}
// перейти на сцену: разведанное старой сцены записывается, выбор, перетаскивание, линейка и начатая стена сбрасываются
// (иначе панель показывала бы рисунок прошлой сцены, а правка меняла бы его)
function enterScene(s) {
  clearTimeout(TS.visT);
  if (TS.sc && TS.expC && TS.sc !== s) TS.sc.explored = TS.expC.toDataURL('image/png');
  TS.sc = s;
  TS.store.active = s.id;
  TS.sel = TS.selLight = TS.selDraw = TS.selWall = null;
  TS.drag = TS.measure = TS.wallStart = null;
  TS.expC = TS.visC = null;
  TS.dirtyVis = true;
}
export { TS, dropToken, enterScene };
