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
const raised = it => it.t === 'asset' && (it.op ?? 1) > 0.5 && !!kindOf(it.src);
// предметы карты для 3D: [{ id, s — картинка, x, y, w, h — место, r — поворот, f — отражение }] в точках карты × k
const MAX = 1500;
function objsOf(M, k = 1) {
  const o = [],
    R = v => Math.round(v * 10) / 10;
  for (const L of M.layers || []) {
    if (L.visible === false) continue;
    for (const it of L.items || []) {
      if (!raised(it) || o.length >= MAX) continue;
      const z = (it.size || M.cell) * k,
        ar = Number(it.ar) > 0 ? Number(it.ar) : 1;
      o.push({
        id: it.id,
        s: it.src,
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
// рисунки 3/4: на плоской картинке для 3D их нет, они стоят
const standing = it => it.t === 'asset' && (kindOf(it.src) || {}).k === 'stand' && raised(it);
const hasStanding = M => (M.layers || []).some(L => L.visible !== false && (L.items || []).some(standing));
export { kindOf, raised, objsOf, standing, hasStanding };
