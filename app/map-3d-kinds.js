// 3D карты: что из предметов Картографа поднимается над землей и насколько (решение автора 23.12.2026: дома, деревья и
// мебель — из того, что уже есть на картах, без наборов моделей). Высоты — в клетках, подобраны на глаз для вида,
// это не правила. Виды: stack — плитка картинок одна над другой (объем у любого вида сверху), roof — дом со скатом,
// tree — ствол и крона, stand — рисунок 3/4 стоит лицом к камере. Чего здесь нет, лежит на полу картинкой.
// Модуль чистый: нужен и Картографу, и столу (прежние сцены досчитывают предметы из карты).
// VTT Workshop © Sardor Isakhodjaev
const S = (k, h) => ({ k, h });
// набор «Природа и обстановка (сверху)»: раздел/номер → вид
const NATURE = {
  trees: n => (n <= 8 ? S('tree', 2.8) : n <= 12 ? S('stack', 0.8) : n <= 15 ? S('stack', 0.25) : S('tree', 1.4)),
  roofs: () => S('roof', 2.4),
  terrain: n =>
    ({ 1: S('stack', 0.9), 2: S('stack', 0.5), 3: S('stack', 0.9), 4: S('stack', 0.4), 5: S('stack', 1.2), 6: S('stack', 1) })[n] ||
    { 7: S('stack', 0.8), 11: S('stack', 0.8), 12: S('stack', 0.8), 13: S('stack', 1.6), 14: S('stack', 1.6) }[n] ||
    null,
  camp: n => ([6, 7, 8, 10].includes(n) ? S('stack', 1.4) : n === 16 ? S('stack', 1.6) : n === 9 ? S('stack', 0.2) : S('stack', 0.7)),
  crypt: n =>
    [9, 12, 13].includes(n)
      ? null
      : [4, 5, 6].includes(n)
        ? S('stack', 1.9)
        : n === 11
          ? S('stack', 1.3)
          : S('stack', n === 14 ? 0.25 : 0.7),
  decals: () => null,
};
// остальные наборы, вид сверху: раздел → вид
const TOP = {
  houses: S('roof', 2.4),
  towers: S('stack', 3.5),
  walls: S('stack', 1.4),
  furniture: S('stack', 0.6),
  sanitation: S('stack', 0.6),
  baths: S('stack', 0.5),
  buckets: S('stack', 0.4),
  household: S('stack', 0.5),
  privies: S('stack', 0.8),
  washbasins: S('stack', 0.7),
  lights: S('stack', 0.9),
  market: S('stack', 1),
  decor: S('stack', 0.9),
  misc: S('stack', 0.6),
  nature: S('stack', 0.9),
  stairs: S('stack', 0.25),
};
// модели (map-3d-models.js): { set — набор, n — имя в наборе, st — стиль (цвета) }; нет — плитка картинок или стоячий рисунок
const NO_MODEL = new Set(['terrain/08', 'terrain/09', 'terrain/10', 'terrain/15', 'terrain/16', 'crypt/09', 'crypt/12', 'crypt/13']);
const FURN = new Set(
  'table round-table desk counter chair stool bench armchair bed bunk nightstand wardrobe bookshelf chest barrel crate sack rack anvil workbench fireplace stove cauldron altar throne console locker terminal capsule privy washtub'.split(
    ' '
  )
);
const LIGHTS = new Set(
  'torch-wall torch-banner torch-stand brazier-small brazier lantern-hang lamppost-banner lamppost lantern-stand chandelier campfire-small firepit firepit-big bonfire'.split(
    ' '
  )
);
// модель предмета обстановки стола: id из props.js и материал
const propModel = (id, mat) =>
  FURN.has(id) || (id.startsWith('light-') && LIGHTS.has(id.slice(6))) ? { set: 'furniture', n: id, st: mat || '' } : null;
// значки карты (инструмент «Значок»): свои модели — набор map, деревья и камни — nature, мебель — furniture
const MARKS = new Set(
  'mountain peak snowpeak range hill volcano volcano2 caldera mesa crag cave village town city capital castle tower gate ruins temple boat ship port bridge flag obelisk portal signpost crystal hatch pass'.split(
    ' '
  )
);
const MARK_AS = {
  // «stairs» на карте — плоский значок; модель лестницы ставит переход стола (map-3d-table.js)
  tree: ['nature', 'trees/01'],
  oak: ['nature', 'trees/01'],
  birch: ['nature', 'trees/07'],
  pine: ['nature', 'trees/02'],
  fir: ['nature', 'trees/03'],
  willow: ['nature', 'trees/06'],
  palm: ['nature', 'trees/08'],
  deadtree: ['nature', 'trees/05'],
  bush: ['nature', 'trees/09'],
  reeds: ['nature', 'trees/14'],
  rock: ['nature', 'terrain/01'],
  boulders: ['nature', 'terrain/02'],
  log: ['nature', 'terrain/04'],
  well: ['nature', 'terrain/11'],
  tent: ['nature', 'camp/07'],
  camp: ['nature', 'camp/08'],
  campfire: ['nature', 'camp/09'],
  chest: ['furniture', 'chest'],
  altar: ['furniture', 'altar'],
  table: ['furniture', 'table'],
  bed: ['furniture', 'bed'],
  barrel: ['furniture', 'barrel'],
  crate: ['furniture', 'crate'],
  torch: ['furniture', 'light-torch-stand'],
};
function modelOf(src) {
  const P = String(src || '').split('/'),
    n = P[P.length - 1].replace(/\.\w+$/, '');
  if (P[0] === 'mark')
    return MARKS.has(n) ? { set: 'map', n } : Object.hasOwn(MARK_AS, n) ? { set: MARK_AS[n][0], n: MARK_AS[n][1], st: '' } : null;
  if (P[0] === 'props') return propModel(n, P[1]);
  if (P[0] === 'lights') return propModel('light-' + n, P[1]);
  if (P[0] !== 'kits' || P[1] !== 'nature' || P[2] !== 'top') return null;
  const k = P[3] + '/' + n;
  return ['trees', 'roofs', 'terrain', 'camp', 'crypt'].includes(P[3]) && !NO_MODEL.has(k) && Number(n) <= 16
    ? { set: 'nature', n: k }
    : null;
}
const ISO_FLAT = new Set(['roads', 'plazas', 'floors', 'terrain', 'stairs', 'bridges', 'docks', 'examples']);
const PROP_FLAT = new Set(['rug']);

function kindOf(src) {
  const P = String(src || '').split('/'),
    n = P[P.length - 1].replace(/\.\w+$/, '');
  if (P[0] === 'props') return PROP_FLAT.has(n) ? null : S('stand', 0);
  if (P[0] === 'lights') return S('stand', 0);
  if (P[0] === 'rubble') return S('stack', 0.35);
  if (P[0] !== 'kits' || P[1] === 'world-atlas') return null;
  if (P[1] === 'nature') return NATURE[P[3]] ? NATURE[P[3]](Number(n)) : null;
  if (P[2] === 'iso') return ISO_FLAT.has(P[3]) ? null : S('stand', 0);
  return TOP[P[3]] || null;
}
// картинка предмета или значок карты одним ключом
const srcOf = it => (it.t === 'asset' ? it.src : it.t === 'sprite' ? 'mark/' + it.s : '');
const raised = it => (it.op ?? 1) > 0.5 && !!srcOf(it) && !!(kindOf(srcOf(it)) || modelOf(srcOf(it)));
// предметы карты для 3D: [{ id, s — картинка, x, y, w, h — место, r — поворот, f — отражение }] в точках карты × k
const MAX = 1500;
function objsOf(M, k = 1) {
  const o = [],
    R = v => Math.round(v * 10) / 10;
  for (const L of M.layers || []) {
    if (L.visible === false) continue;
    for (const it of L.items || []) {
      if (!raised(it) || o.length >= MAX) continue;
      const z = (it.size || (it.t === 'sprite' ? 48 : M.cell)) * k,
        ar = Number(it.ar) > 0 ? Number(it.ar) : 1;
      o.push({
        id: it.id,
        s: srcOf(it),
        x: R(it.x * k),
        y: R(it.y * k),
        w: R(z * Math.min(1, ar)),
        h: R(z * Math.min(1, 1 / ar)),
        ...(it.rot ? { r: it.rot } : {}),
        ...(it.flip ? { f: 1 } : {}),
      });
    }
  }
  return o;
}
// рисунки 3/4 и предметы-модели: на плоской картинке для 3D их нет, они стоят
const standing = it => raised(it) && (!!modelOf(srcOf(it)) || kindOf(srcOf(it)).k === 'stand');
const hasStanding = M => (M.layers || []).some(L => L.visible !== false && (L.items || []).some(standing));
export { kindOf, modelOf, propModel, raised, objsOf, standing, hasStanding };
