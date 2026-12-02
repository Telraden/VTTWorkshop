// Картограф: боевые карты под открытым небом — лесная поляна и улица города с домами. Чистая генерация без DOM: материалы земли по полуклеткам
// (текстуры из assets/textures: трава, земля, булыжник, мостовая) и предметы набора «Природа и обстановка (сверху)» (деревья, кусты, крыши,
// валуны, заборы, бочки) с координатами в клетках. Крыши домов лежат длинной стороной вдоль улицы (конек вдоль длинной стороны здания),
// деревья, кусты и валуны — с произвольным углом. Числа подобраны на глаз под вид карты — это не правила игры.
// VTT Workshop © Sardor Isakhodjaev
import { rnd } from './mapmaker-gen.js';

const T = n => `kits/nature/top/${n}.webp`;
const TREES = [
  ['trees/01', 3.4, 3],
  ['trees/02', 2.8, 3],
  ['trees/03', 2.6, 3],
  ['trees/04', 3.2, 2],
  ['trees/07', 3, 2],
  ['trees/06', 3.6, 1],
  ['trees/05', 2.6, 1],
];
const BUSHES = [
  ['trees/09', 1.3],
  ['trees/10', 1.2],
  ['trees/11', 1.2],
  ['trees/12', 1.1],
  ['trees/13', 1.1],
];
const SMALL = [
  ['trees/14', 0.9],
  ['trees/15', 0.8],
  ['trees/16', 0.8],
  ['terrain/02', 1.1],
  ['terrain/03', 1.2],
];
// крыши домов: файл, подпись; прямоугольные и Г-образные, башни и круглые хижины не ставятся в ряд
const ROOFS = [
  'roofs/01',
  'roofs/04',
  'roofs/09',
  'roofs/11',
  'roofs/13',
  'roofs/02',
  'roofs/05',
  'roofs/07',
  'roofs/08',
  'roofs/03',
  'roofs/06',
  'roofs/10',
];
const GRASS = ['tx_gnd_grass1', 'tx_gnd_grass2', 'tx_gnd_grass3'];

const key = (i, j) => i + ',' + j;
// заливка прямоугольника клеток материалом (в полуклетках)
function fillRect(M, x, y, w, h, mat, W2, H2) {
  for (let j = Math.max(0, Math.floor(y * 2)); j < Math.min(H2, Math.ceil((y + h) * 2)); j++)
    for (let i = Math.max(0, Math.floor(x * 2)); i < Math.min(W2, Math.ceil((x + w) * 2)); i++) M[key(i, j)] = mat;
}
function fillCircle(M, cx, cy, rx, ry, mat, W2, H2) {
  for (let j = Math.max(0, Math.floor((cy - ry) * 2)); j < Math.min(H2, Math.ceil((cy + ry) * 2)); j++)
    for (let i = Math.max(0, Math.floor((cx - rx) * 2)); i < Math.min(W2, Math.ceil((cx + rx) * 2)); i++)
      if (((i + 0.5) / 2 - cx) ** 2 / rx ** 2 + ((j + 0.5) / 2 - cy) ** 2 / ry ** 2 <= 1) M[key(i, j)] = mat;
}
// пятна травы разных оттенков: большие мягкие овалы
function grassBase(M, w, h, R) {
  const W2 = w * 2,
    H2 = h * 2;
  fillRect(M, 0, 0, w, h, GRASS[0], W2, H2);
  for (let k = 0; k < Math.round((w * h) / 90); k++)
    fillCircle(M, R() * w, R() * h, 2 + R() * 5, 2 + R() * 4, GRASS[1 + Math.floor(R() * 2)], W2, H2);
}
// свободное место: круг предмета не задевает занятые круги и прямоугольники
function mk(w, h) {
  const circles = [],
    rects = [];
  const ok = (x, y, r, pad = 0) =>
    x - r > 0.3 &&
    y - r > 0.3 &&
    x + r < w - 0.3 &&
    y + r < h - 0.3 &&
    !circles.some(c => Math.hypot(c[0] - x, c[1] - y) < c[2] + r + pad) &&
    !rects.some(q => x + r > q[0] - pad && x - r < q[2] + pad && y + r > q[1] - pad && y - r < q[3] + pad);
  return { ok, circles, rects };
}

// лесная поляна w×h клеток: тропа с края на край, поляна в середине, деревья вокруг. o: { seed, density 0.4–1.4 }
function genForest(o) {
  const R = rnd(o.seed),
    { w, h } = o,
    M = {},
    objs = [],
    S = mk(w, h),
    dens = Number(o.density) || 1;
  grassBase(M, w, h, R);
  // поляна
  const cx = w * (0.4 + R() * 0.2),
    cy = h * (0.4 + R() * 0.2),
    rx = Math.max(4, w * 0.16),
    ry = Math.max(3.5, h * 0.18);
  fillCircle(M, cx, cy, rx + 1.3, ry + 1.3, GRASS[1], w * 2, h * 2);
  fillCircle(M, cx, cy, rx, ry, 'tx_gnd_dirt', w * 2, h * 2);
  S.circles.push([cx, cy, Math.max(rx, ry) * 0.85]);
  // тропа: ломаная от левого края к правому через поляну, шириной 2 клетки
  const path = [[0, h * (0.2 + R() * 0.6)]];
  for (let x = w * 0.2; x < w; x += w * 0.2) path.push([x, x > w * 0.3 && x < w * 0.7 ? cy + (R() - 0.5) * 3 : h * (0.2 + R() * 0.6)]);
  path.push([w, h * (0.2 + R() * 0.6)]);
  const band = [];
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1],
      [x1, y1] = path[i],
      n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        px = x0 + (x1 - x0) * t,
        py = y0 + (y1 - y0) * t;
      fillCircle(M, px, py, 1.1, 1.1, 'tx_gnd_dirt', w * 2, h * 2);
      if (k % 3 === 0) band.push([px, py]);
    }
  }
  for (const [px, py] of band) S.circles.push([px, py, 1.5]);
  // деревья: случайные места с промежутком; чем гуще, тем больше; крупные — первыми, потом кусты и мелочь
  const place = (list, count, pad, rot = true, size = 1) => {
    const bag = list.flatMap(([f, sz, wgt = 1]) => Array(wgt).fill([f, sz]));
    for (let k = 0, tries = 0; k < count && tries < count * 30; tries++) {
      const [f, sz] = bag[Math.floor(R() * bag.length)],
        s = sz * size * (0.85 + R() * 0.3),
        x = R() * w,
        y = R() * h;
      if (!S.ok(x, y, s * 0.42, pad)) continue;
      S.circles.push([x, y, s * 0.42]);
      objs.push({ file: T(f), x, y, w: s, h: s, rot: rot ? Math.round(R() * 360 - 180) : 0, kind: 'tree' });
      k++;
    }
  };
  place(TREES, Math.round(w * h * 0.045 * dens), 0.25);
  place(BUSHES, Math.round(w * h * 0.03 * dens), 0.1);
  place(SMALL, Math.round(w * h * 0.025 * dens), 0.05);
  // поваленные стволы у поляны
  for (let k = 0; k < 2; k++) {
    const a = R() * Math.PI * 2,
      x = cx + Math.cos(a) * (rx + 2),
      y = cy + Math.sin(a) * (ry + 2);
    if (S.ok(x, y, 1.5, 0))
      objs.push({ file: T('terrain/04'), x, y, w: 3.2, h: 1, rot: Math.round(R() * 360 - 180), kind: 'log', fixedAr: true });
  }
  return { mats: M, objs, w, h, kind: 'forest' };
}

// улица города: главная улица вдоль длинной стороны, поперечные, площадь с колодцем, дома по обеим сторонам, кусты, бочки, фонари.
// roofs — { файл: [ширина, высота] в пикселях картинки } для подбора формы дома; o: { seed, density }
function genTown(o) {
  const R = rnd(o.seed),
    { w, h } = o,
    M = {},
    objs = [],
    dens = Number(o.density) || 1,
    W2 = w * 2,
    H2 = h * 2,
    horiz = w >= h,
    La = horiz ? w : h, // длина вдоль главной улицы
    Lb = horiz ? h : w, // поперек
    sw = 3, // ширина улицы, клеток
    main = Math.round(Lb / 2 - sw / 2 + (R() - 0.5) * 2),
    roofDims = o.roofs || {};
  grassBase(M, w, h, R);
  // канонические координаты (a вдоль улицы, b поперек) → карта
  const xy = (a, b) => (horiz ? [a, b] : [b, a]),
    box = (a, b, da, db) => {
      const [x, y] = xy(a, b),
        [rw, rh] = horiz ? [da, db] : [db, da];
      return [x, y, x + rw, y + rh];
    };
  const streets = [],
    houses = [];
  const street = (a, b, da, db, mat = 'tx_gnd_cobble') => {
    const q = box(a, b, da, db);
    fillRect(M, q[0], q[1], q[2] - q[0], q[3] - q[1], mat, W2, H2);
    streets.push(q);
  };
  street(0, main, La, sw);
  const cross = [];
  for (let a = 9; a < La - 9; a += 14 + Math.floor(R() * 5)) cross.push(Math.round(a));
  for (const a of cross) street(a, 0, sw, Lb);
  // площадь: на среднем пересечении, мостовая и колодец
  const pc = cross.length ? cross[Math.floor(cross.length / 2)] : Math.round(La / 2),
    pq = box(pc - 2, main - 2, 7, 7);
  fillRect(M, pq[0], pq[1], pq[2] - pq[0], pq[3] - pq[1], 'tx_gnd_pave', W2, H2);
  streets.push(pq);
  const [wx, wy] = xy(pc + 1.5, main + 1.5);
  objs.push({ file: T('terrain/11'), x: wx + 0.5, y: wy + 0.5, w: 1.6, h: 1.6, rot: 0, kind: 'well' });
  const hit = (q, r, pad) => q[0] < r[2] + pad && q[2] > r[0] - pad && q[1] < r[3] + pad && q[3] > r[1] - pad;
  // дом в прямоугольнике q: картинка лежит длинной осью вдоль длинной стороны здания (конек вдоль нее), поворот только 0 или 90°
  const put = (q, f, ar) => {
    if (q[0] < 0.4 || q[1] < 0.4 || q[2] > w - 0.4 || q[3] > h - 0.4) return false;
    if (streets.some(r => hit(q, r, 0.6)) || houses.some(r => hit(q, r, 0.8))) return false;
    const rw = q[2] - q[0],
      rh = q[3] - q[1],
      rot = ar >= 1 === rw >= rh ? 0 : 90;
    houses.push(q);
    objs.push({ file: T(f), x: (q[0] + q[2]) / 2, y: (q[1] + q[3]) / 2, w: rot ? rh : rw, h: rot ? rw : rh, rot, kind: 'roof' });
    return true;
  };
  const pickRoof = () => {
    const f = ROOFS[Math.floor(R() * ROOFS.length)],
      d = roofDims[T(f)] || [160, 128],
      ar = d[0] / d[1],
      longSide = 5 + Math.floor(R() * 4),
      shortSide = Math.max(4, Math.round(longSide / Math.max(1.15, ar >= 1 ? ar : 1 / ar)));
    return { f, ar, longSide, shortSide };
  };
  // ряды вдоль главной улицы: выше и ниже ее, фасад в клетке от мостовой, длинная сторона вдоль улицы
  for (const [b, dir] of [
    [main - 1, -1],
    [main + sw + 1, 1],
  ]) {
    let a = 1;
    while (a < La - 5) {
      const r = pickRoof(),
        q = box(a, dir < 0 ? b - r.shortSide : b, r.longSide, r.shortSide);
      a += put(q, r.f, r.ar) ? r.longSide + 1 + Math.floor(R() * 2) : 2;
    }
  }
  // ряды вдоль поперечных улиц: по обе стороны, длинная сторона вдоль них
  for (const c of cross)
    for (const [b, dir] of [
      [c - 1, -1],
      [c + sw + 1, 1],
    ])
      for (const [from, to] of [
        [1, main - 3],
        [main + sw + 3, Lb - 2],
      ]) {
        let a = from;
        while (a < to - 4) {
          const r = pickRoof(),
            q = box(dir < 0 ? b - r.shortSide : b, a, r.shortSide, r.longSide);
          a += put(q, r.f, r.ar) ? r.longSide + 1 + Math.floor(R() * 2) : 2;
        }
      }
  // растительность и мелочь на свободных местах
  const busy = [...streets, ...houses],
    free = (x, y, r, pad) =>
      x - r > 0.3 &&
      y - r > 0.3 &&
      x + r < w - 0.3 &&
      y + r < h - 0.3 &&
      !busy.some(q => x + r > q[0] - pad && x - r < q[2] + pad && y + r > q[1] - pad && y - r < q[3] + pad) &&
      !objs.some(v => v.kind !== 'roof' && Math.hypot(v.x - x, v.y - y) < r + Math.max(v.w, v.h) * 0.4);
  const scatter = (list, count, pad, size) => {
    const bag = list.flatMap(([f, sz, wgt = 1]) => Array(wgt).fill([f, sz]));
    for (let k = 0, tries = 0; k < count && tries < count * 30; tries++) {
      const [f, sz] = bag[Math.floor(R() * bag.length)],
        s = sz * size * (0.85 + R() * 0.3),
        x = R() * w,
        y = R() * h;
      if (!free(x, y, s * 0.42, pad)) continue;
      objs.push({ file: T(f), x, y, w: s, h: s, rot: Math.round(R() * 360 - 180), kind: 'plant' });
      k++;
    }
  };
  scatter(TREES.slice(0, 5), Math.round(w * h * 0.012 * dens), 0.4, 0.9);
  scatter(BUSHES, Math.round(w * h * 0.02 * dens), 0.15, 1);
  scatter(SMALL, Math.round(w * h * 0.012 * dens), 0.1, 1);
  // бочки на площади
  for (const [bx, by] of [
    [pq[0] + 0.9, pq[1] + 0.9],
    [pq[2] - 0.9, pq[3] - 0.9],
  ])
    objs.push({ file: T('camp/01'), x: bx, y: by, w: 0.9, h: 0.9, rot: Math.round(R() * 40 - 20), kind: 'barrel' });
  // фонари вдоль главной улицы
  const lamps = [];
  for (let a = 4; a < La - 2; a += 9) {
    const [lx, ly] = xy(a, main - 0.4);
    lamps.push({ x: lx, y: ly });
  }
  return { mats: M, objs, lamps, w, h, kind: 'town', main, horiz, streetW: sw, houses: houses.length };
}

export { genForest, genTown, ROOFS };
