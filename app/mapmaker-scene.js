import { waterUrl } from './map-3d-water.js';
import { uid } from './util.js';
import { hdOf, sampleB, sample, ptsOf, areaD } from './mapmaker-geom.js';
import { LINES } from './mapmaker-data.js';
import { heightOf, metersOf } from './map-3d-height.js';
import { Terrain } from './terrain.js';
import { objsOf, standing, hasStanding } from './map-3d-kinds.js';
// Картограф: сцена стола из карты — картинка, сетка, стены и двери, рельеф, предметы для 3D (вынесено из mapmaker.js
// 23.12.2026). X — доступ к карте и функциям Картографа. Те же стены берет 3D-вид редактора (mapmaker-3d.js).
// VTT Workshop © Sardor Isakhodjaev
function makeMScene(X) {
  // отрезок стены без участков под дверями: дверь лежит на отрезке (близко к нему и вдоль него) — вырезается ее ширина
  function cutDoors(a, b, doors) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy);
    if (!len) return [];
    let parts = [[0, 1]];
    for (const d of doors) {
      const t = ((d.x - a[0]) * dx + (d.y - a[1]) * dy) / (len * len),
        dist = Math.abs((d.x - a[0]) * dy - (d.y - a[1]) * dx) / len,
        along = d.v ? Math.abs(dy) > Math.abs(dx) : Math.abs(dx) >= Math.abs(dy);
      if (!along || dist > X.M.cell * 0.3 || t < -0.5 || t > 1.5) continue;
      const h = X.M.cell / 2 / len,
        lo = t - h,
        hi = t + h;
      parts = parts.flatMap(([p, q]) =>
        hi <= p || lo >= q ? [[p, q]] : [lo > p ? [p, lo] : null, hi < q ? [hi, q] : null].filter(Boolean)
      );
    }
    return parts.filter(([p, q]) => (q - p) * len > 1).map(([p, q]) => [a[0] + dx * p, a[1] + dy * p, a[0] + dx * q, a[1] + dy * q]);
  }
  // стены карты в точках × k: контур подземелья, двери, линии-стены; id — предмет карты
  function wallsOf(k) {
    const M = X.M;
    const walls = [],
      // двери всех видимых слоев: разрывают и стены подземелья, и линии-стены
      doorsAll = M.layers.filter(L => L.visible !== false).flatMap(L => L.items.filter(x => x.t === 'door'));
    for (const L of M.layers) {
      if (L.visible === false) continue;
      if ((L.cells || []).length)
        for (const [x1, y1, x2, y2] of X.wallSegs(L, doorsAll)) walls.push({ x1: x1 * k, y1: y1 * k, x2: x2 * k, y2: y2 * k });
      for (const it of L.items) {
        if (it.t === 'door') {
          const h = (M.cell / 2) * k;
          walls.push(
            it.v
              ? { x1: it.x * k, y1: it.y * k - h, x2: it.x * k, y2: it.y * k + h, door: true, id: it.id }
              : { x1: it.x * k - h, y1: it.y * k, x2: it.x * k + h, y2: it.y * k, door: true, id: it.id }
          );
        }
        if (it.t === 'line' && (LINES[it.kind] || {}).wall) {
          // замкнутая стена (круглая башня, прямоугольник) — с отрезком от последней точки к первой
          const B = ptsOf(it, !!it.closed),
            P =
              it.smooth !== false
                ? hdOf(it)
                  ? sampleB(B, 4, !!it.closed, hdOf(it))
                  : sample(B, 4, !!it.closed)
                : it.closed
                  ? [...B, B[0]]
                  : B;
          for (let i = 1; i < P.length; i++)
            for (const [x1, y1, x2, y2] of cutDoors(P[i - 1], P[i], doorsAll))
              walls.push({
                x1: x1 * k,
                y1: y1 * k,
                x2: x2 * k,
                y2: y2 * k,
                id: it.id,
                ...(LINES[it.kind].tall ? { b: 0, t: LINES[it.kind].tall } : {}),
              });
        }
      }
    }
    return walls;
  }
  async function buildScene() {
    const M = X.M,
      TCELL = 70,
      scale = Math.min(TCELL / M.cell, 8000 / Math.max(M.w, M.h)),
      png = await X.toPng(scale, true, 'image/webp'),
      k = scale,
      // рисунки 3/4 в 3D стоят, поэтому на земле их быть не должно: для 3D — вторая картинка без них
      map3 = hasStanding(M) ? await X.toPng(scale, true, 'image/webp', 0.9, { skip: standing }) : null;
    const walls = wallsOf(k).map(({ id, ...w }) => w); // id предмета карты нужен только 3D-виду редактора
    const sc = {
      id: uid(),
      // связь сцены с картой (вложенные карты: стол переходит между сценами, не плодя дубли)
      mapId: M.id,
      mapK: k,
      name: M.name,
      map: png,
      ...(map3 ? { map3 } : {}),
      w: Math.round(M.w * k),
      h: Math.round(M.h * k),
      bg: '#0d1418',
      grid: {
        size: Math.round(M.cell * k),
        type: M.grid.type === 'none' ? 'none' : M.grid.type,
        color: '#9fe8e0',
        alpha: M.kind === 'dungeon' ? 0 : 0.18,
        unit: 1.5,
        unitName: 'м',
      },
      darkness: M.kind === 'dungeon' ? 0.85 : 0,
      fog: M.kind === 'dungeon' || M.kind === 'battle',
      walls,
      lights: [],
      drawings: [],
      tokens: [],
      combat: { on: false, round: 1, mode: 'pass', list: [], active: null },
      explored: null,
      // сетка высот для 3D-вида (map-3d-height.js): игрок получает рельеф вместе со сценой
      hgt: heightOf(M, areaD),
      // предметы карты, которые поднимаются в 3D (map-3d-kinds.js)
      obj3: objsOf(M, k),
      // где вода: рябь в 3D (map-3d-water.js)
      wat: waterUrl(M),
      ...(M.roof3 ? { roof3: M.roof3 } : {}),
    };
    // рельеф у сцены (флажок карты): высота земли в метрах через полклетки стола (terrain.js)
    if (M.ter3d) {
      const f = metersOf(M, areaD, M.lvM);
      Terrain.put(sc, f ? Terrain.fromFn(sc, (x, y) => f(x / k, y / k)) : Terrain.blank(sc));
    }
    return sc;
  }
  return { buildScene, wallsOf };
}
export { makeMScene };
