// Карта Кабестана (Ratchet): большой гоблинский город-порт на восточном берегу Северных Степей.
// Собирает карту Картографа (тот же формат, что сохраняет mapmaker.js): слои, области с текстурами, предметы-картинки наборов,
// невидимые стены домов с дверями (для стола), подписи. Расстановка повторяемая (зерно).
// Запуск: node tools/ratchet-map.js [файл.json] — по умолчанию design/maps/kabestan/kabestan.json.
// Что подтверждает источник и что добавлено по логике — design/maps/kabestan/README.md.
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');

const OUT = process.argv[2] || path.join(__dirname, '..', 'design', 'maps', 'kabestan', 'kabestan.json');
const C = 40; // пикселей в клетке карты; клетка — 1,5 м
const W = 240,
  H = 160; // клеток: 360 × 240 м

// ---------- случайность с зерном ----------
function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = mulberry(20261211);
const rr = (a, b) => a + R() * (b - a);
const pick = a => a[Math.floor(R() * a.length)];
let idn = 0;
const uid = () => 'k' + (idn++).toString(36).padStart(5, '0') + Math.floor(R() * 36 ** 2).toString(36);

// ---------- картинки ----------
const NT = n => `kits/nature/top/${n}.webp`;
const GT = n => `kits/goblins/top/${n}.webp`;
// размеры картинок (ширина, высота) — для коробки без искажения; после tools/roof-clean.py (без рамок и теней)
const DIM = {
  'roofs/01': [254, 193],
  'roofs/02': [241, 243],
  'roofs/03': [253, 239],
  'roofs/07': [255, 186],
  'roofs/09': [254, 188],
  'roofs/11': [256, 200],
  'roofs/12': [235, 245],
  'roofs/13': [253, 202],
  'roofs/14': [231, 241],
  'roofs/15': [255, 171],
  'roofs/16': [231, 184],
  'g/houses/02': [63, 70],
  'g/houses/03': [87, 83],
  'g/houses/04': [85, 70],
  'g/houses/05': [81, 77],
  'g/houses/06': [81, 66],
};
const srcOf = k => (k.startsWith('g/') ? GT(k.slice(2)) : NT(k));
const arOf = k => (DIM[k] ? DIM[k][0] / DIM[k][1] : 1);

// ---------- карта ----------
const layer = (name, role) => ({
  id: uid(),
  name,
  role,
  visible: true,
  locked: false,
  opacity: 1,
  items: [],
  cells: [],
  mat: {},
  elev: {},
});
const LT = layer('Земля', 'terrain'),
  LO = layer('Постройки и обстановка', 'icons'),
  LW = layer('Стены домов (для стола)', 'lines'),
  LL = layer('Подписи', 'labels');
const map = {
  id: 'kabestan0',
  name: 'Кабестан — гоблинский порт',
  kind: 'battle',
  w: W * C,
  h: H * C,
  cell: C,
  grid: { type: 'square', show: true, alpha: 0.12 },
  bg: '#c79a63',
  tex: 0,
  dstyle: 'paper',
  unit: 1.5,
  unitName: 'м',
  layers: [LT, LO, LW, LL],
  active: LO.id,
  updated: new Date().toISOString(),
};
const P = (x, y) => [Math.round(x * C * 10) / 10, Math.round(y * C * 10) / 10];
const area = (pts, o) => LT.items.push({ id: uid(), t: 'area', pts: pts.map(p => P(p[0], p[1])), ...o });

// ---------- берег ----------
// x береговой линии на высоте y (суша западнее): бухта гавани посередине, мыс маяка на севере
const coastX = y =>
  196 - 26 * Math.exp(-(((y - 84) / 30) ** 2)) + 13 * Math.exp(-(((y - 26) / 7) ** 2)) + 3 * Math.sin(y / 7.3) + 2 * Math.sin(y / 3.1 + 1);
const coast = [];
for (let y = -1; y <= H + 1; y += 2) coast.push([coastX(y), y]);

// ---------- дороги ----------
const ROADS = [];
// полоса вдоль ломаной: многоугольник со сглаживанием (точки по обе стороны)
function ribbon(pts, w) {
  const L = [],
    Rr = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      n = Math.hypot(dx, dy) || 1,
      nx = -dy / n,
      ny = dx / n,
      hw = (Array.isArray(w) ? w[i] : w) / 2;
    L.push([pts[i][0] + nx * hw, pts[i][1] + ny * hw]);
    Rr.push([pts[i][0] - nx * hw, pts[i][1] - ny * hw]);
  }
  return [...L, ...Rr.reverse()];
}
function road(pts, w, tex, o = {}) {
  ROADS.push({ pts, w });
  area(ribbon(pts, w), {
    kind: 'floor',
    fill: o.fill || '#9c7a55',
    stroke: 'none',
    sw: 0,
    op: o.op ?? 1,
    pat: tex,
    ...(o.rough ? { rough: o.rough } : {}),
  });
}
const segDist = (p, a, b) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    L = dx * dx + dy * dy || 1,
    t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
// расстояние от точки до ближайшей дороги за вычетом половины ширины
const roadGap = p => {
  let d = Infinity;
  for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) d = Math.min(d, segDist(p, r.pts[i - 1], r.pts[i]) - r.w / 2);
  return d;
};

// ---------- занятые места ----------
const BUSY = []; // [x1, y1, x2, y2] в клетках
const hit = (q, pad) => BUSY.some(r => q[0] < r[2] + pad && q[2] > r[0] - pad && q[1] < r[3] + pad && q[3] > r[1] - pad);
const onLand = (q, m = 2) => q[0] > 1 && q[1] > 1 && q[3] < H - 1 && [q[1], (q[1] + q[3]) / 2, q[3]].every(y => q[2] < coastX(y) - m);
const clearOfRoads = (q, pad = 0.7) => {
  const pts = [
    [q[0], q[1]],
    [q[2], q[1]],
    [q[0], q[3]],
    [q[2], q[3]],
    [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2],
    [(q[0] + q[2]) / 2, q[1]],
    [(q[0] + q[2]) / 2, q[3]],
    [q[0], (q[1] + q[3]) / 2],
    [q[2], (q[1] + q[3]) / 2],
  ];
  return pts.every(p => roadGap(p) > pad);
};
// ---------- предметы ----------
function asset(src, x, y, size, o = {}) {
  const it = { id: uid(), t: 'asset', src, x: Math.round(x * C), y: Math.round(y * C), size: Math.round(size * C * 10) / 10 };
  if (o.ar && Math.abs(o.ar - 1) > 0.01) it.ar = Math.round(o.ar * 1000) / 1000;
  if (o.rot) it.rot = Math.round(o.rot);
  if (o.flip) it.flip = true;
  if (o.op) it.op = o.op;
  if (o.pid) it.pid = o.pid;
  (o.layer || LO).items.push(it);
  return it;
}
function label(text, x, y, kind = 'note', o = {}) {
  LL.items.push({ id: uid(), t: 'label', text, kind, x: Math.round(x * C), y: Math.round(y * C), ...o });
}
// стены дома на столе: замкнутый невидимый контур и дверь со стороны улицы. По умолчанию не ставятся (стены и свет
// автор расставляет сам, решение 11.12.2026); WALLS=1 — поставить
const WALLS = process.env.WALLS === '1';
function walls(q, doorSide) {
  if (!WALLS) return;
  const k = 0.06,
    iw = (q[2] - q[0]) * k,
    ih = (q[3] - q[1]) * k,
    x1 = q[0] + iw,
    y1 = q[1] + ih,
    x2 = q[2] - iw,
    y2 = q[3] - ih;
  LW.items.push({
    id: uid(),
    t: 'line',
    kind: 'wall',
    pts: [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)],
    closed: true,
    smooth: false,
    op: 0,
  });
  const cx = (x1 + x2) / 2,
    cy = (y1 + y2) / 2,
    D = { n: [cx, y1, false], s: [cx, y2, false], w: [x1, cy, true], e: [x2, cy, true] }[doorSide];
  if (D) LW.items.push({ id: uid(), t: 'door', x: Math.round(D[0] * C), y: Math.round(D[1] * C), v: D[2] });
}
// сторона, обращенная к ближайшей дороге
function faceOf(q) {
  const c = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2],
    S = { n: [c[0], q[1] - 1.5], s: [c[0], q[3] + 1.5], w: [q[0] - 1.5, c[1]], e: [q[2] + 1.5, c[1]] };
  return Object.entries(S).sort((a, b) => roadGap(a[1]) - roadGap(b[1]))[0][0];
}
// дом: крыша (картинка) в прямоугольнике; long — длинная сторона в клетках, horiz — конек вдоль x
const BUILT = [];
function house(roof, cx, cy, long, horiz, o = {}) {
  const ar = arOf(roof),
    a = ar >= 1 ? ar : 1 / ar,
    bw = horiz ? long : long / a,
    bh = horiz ? long / a : long;
  const q = [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2];
  if (!o.force && (hit(q, o.pad ?? 1) || !onLand(q) || !clearOfRoads(q))) return null;
  BUSY.push(q);
  // картинка лежит длинной стороной по своей ширине (ar ≥ 1) — для вертикального дома поворот 90°
  const rot = ar >= 1 === horiz ? 0 : 90;
  asset(srcOf(roof), cx, cy, long, { ar, rot: rot + (o.turn ? 180 : 0) + (o.jit || 0) });
  if (o.walls !== false) walls(q, o.door || faceOf(q));
  BUILT.push({ q, roof, name: o.name });
  return q;
}

// ======================= ЗЕМЛЯ =======================
// песчаная основа и сухая глина пятнами
area(
  [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ],
  { kind: 'floor', fill: '#c99c62', stroke: 'none', sw: 0, pat: 'tx_gnd_sand', smooth: false }
);
const blob = (cx, cy, rx, ry, n = 14, j = 0.25) => {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      k = 1 + (R() - 0.5) * 2 * j;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
};
// пятна сухой глины убраны: полупрозрачная текстура поверх холма давала прямоугольные светлые заплаты; вызовы ГСЧ
// оставлены, чтобы не сдвинуть раскладку города
for (let i = 0; i < 26; i++) {
  const x = rr(5, 175),
    y = rr(5, 155);
  if (x > coastX(y) - 8) continue;
  blob(x, y, rr(5, 12), rr(4, 9));
}
// холмы: гряда на севере и юге, холмы на западе и внутри города; объем — тень у края и блик
const HILL = { kind: 'mountains', fill: '#b07f4f', stroke: '#6e4a2b', sw: 2, pat: 'tx_atlas_03', elev: 1 }; // сухая глина (край плитки сделан бесшовным: tools/tex-seamless.py)
const HILL2 = { kind: 'mountains', fill: '#8a6440', stroke: '#5f3f25', sw: 2, pat: 'tx_atlas_10', elev: 2 }; // темная земля на гребнях
function ridge(x0, x1, yf, depth, top, o = HILL) {
  const pts = [];
  for (let x = x0; x <= x1; x += 6) pts.push([x, yf(x) + (R() - 0.5) * 3]);
  const edge = top ? -3 : H + 3;
  area([[x1, edge], ...pts.reverse(), [x0, edge]], o);
  void depth;
}
// северная гряда (за ней Степи); проход к птичнику и маяку оставлен
ridge(-3, 168, x => 22 + 8 * Math.sin(x / 17) + (x > 110 && x < 140 ? -8 : 0), 0, true);
ridge(-3, 150, x => 10 + 5 * Math.sin(x / 11 + 2) + (x > 112 && x < 140 ? -6 : 0), 0, true, HILL2);
// южная гряда
ridge(-3, 176, x => 140 - 7 * Math.sin(x / 15 + 1) + (x > 95 && x < 115 ? 9 : 0), 0, false);
ridge(-3, 160, x => 151 - 4 * Math.sin(x / 9) + (x > 95 && x < 115 ? 6 : 0), 0, false, HILL2);
// запад: холмы с проходом главной дороги
area(blob(8, 48, 14, 22, 16, 0.18), HILL);
area(blob(9, 118, 14, 22, 16, 0.18), HILL);
area(blob(4, 44, 8, 14, 12, 0.2), HILL2);
// холмы в городе: Верхний город (север), холм Газлоу у гавани, южный холм мастеровых
area(blob(66, 44, 22, 13, 18, 0.15), HILL);
area(blob(64, 42, 12, 7, 14, 0.15), HILL2);
area(blob(150, 40, 14, 10, 16, 0.15), HILL);
area(blob(58, 122, 20, 11, 16, 0.15), HILL);
area(blob(30, 24, 11, 9, 14, 0.12), HILL2); // холм башни чернокнижников

// ======================= ВОДА =======================
const seaPts = [[W + 2, -2], ...coast.map(p => [p[0] + 0.5, p[1]]), [W + 2, H + 2]];
// пляж: светлый песок вдоль берега
area([[W + 2, -2], ...coast.map(p => [p[0] - 5 - 1.5 * Math.sin(p[1] / 5), p[1]]), [W + 2, H + 2]], {
  kind: 'floor',
  fill: '#dcc08f',
  stroke: 'none',
  sw: 0,
  pat: 'tx_gnd_sand',
});
area([[W + 2, -2], ...coast.map(p => [p[0] - 0.8, p[1]]), [W + 2, H + 2]], {
  kind: 'water',
  fill: '#3e8fa0',
  pat: 'tx_water_04',
  stroke: '#e6d3a8',
  sw: 2,
});
area([[W + 2, -2], ...coast.map(p => [p[0] + 7 + 2 * Math.sin(p[1] / 6), p[1]]), [W + 2, H + 2]], {
  kind: 'water',
  fill: '#2a6f86',
  pat: 'tx_water_01',
  stroke: 'none',
  sw: 0,
});
area([[W + 2, -2], ...coast.map(p => [p[0] + 20 + 3 * Math.sin(p[1] / 9), p[1]]), [W + 2, H + 2]], {
  kind: 'sea',
  fill: '#1d5470',
  pat: 'tx_water_03',
  stroke: 'none',
  sw: 0,
});
void seaPts;

// ======================= ДОРОГИ И ПЛОЩАДИ =======================
const plaza = [116, 82];
// набережная: деревянный настил вдоль бухты
const quay = [];
for (let y = 52; y <= 114; y += 3) quay.push([coastX(y) - 2.2, y]);
road(quay, 7, 'tx_gnd_planks', { fill: '#8a6542', op: 1 });
// главная дорога: западный выезд (к Перекресткам) → площадь → набережная
road(
  [
    [-2, 84],
    [14, 82],
    [32, 85],
    [52, 81],
    [74, 83],
    [96, 81],
    [108, 82],
  ],
  5,
  'tx_gnd_dirt'
);
road(
  [
    [124, 83],
    [140, 85],
    [156, 84],
    [coastX(84) - 5, 84],
  ],
  6,
  'tx_gnd_cobble',
  { fill: '#8d7b68', op: 1 }
);
// площадь
ROADS.push({
  pts: [
    [103, 82],
    [129, 82],
  ],
  w: 18,
});
ROADS.push({
  pts: [
    [110, 74],
    [122, 74],
  ],
  w: 6,
});
ROADS.push({
  pts: [
    [110, 90],
    [122, 90],
  ],
  w: 6,
});
// на север: к Верхнему городу, холму Газлоу и птичнику
road(
  [
    [118, 72],
    [121, 60],
    [124, 46],
    [127, 32],
    [126, 18],
    [124, 6],
  ],
  4,
  'tx_gnd_dirt'
);
// на юг: к мастерским и южному выезду вдоль берега
road(
  [
    [116, 92],
    [114, 104],
    [112, 118],
    [114, 132],
    [122, 146],
    [130, 162],
  ],
  4.5,
  'tx_gnd_dirt'
);
// береговые дороги: к маяку на север и вдоль берега на юг
road(
  [
    [coastX(52) - 3, 52],
    [coastX(44) - 6, 44],
    [coastX(34) - 8, 34],
    [coastX(27) - 7, 27],
  ],
  4,
  'tx_gnd_dirt'
);
road(
  [
    [coastX(114) - 3, 114],
    [coastX(124) - 7, 124],
    [coastX(136) - 8, 136],
    [coastX(150) - 9, 150],
    [coastX(162) - 9, 162],
  ],
  4,
  'tx_gnd_dirt'
);
// переулки жилых кварталов
const LANES = [
  [
    [96, 81],
    [92, 68],
    [84, 56],
    [74, 48],
    [60, 44],
    [46, 40],
  ],
  [
    [74, 83],
    [70, 70],
    [62, 60],
    [50, 56],
    [36, 58],
  ],
  [
    [52, 81],
    [44, 70],
    [34, 66],
    [22, 66],
  ],
  [
    [74, 83],
    [72, 96],
    [66, 108],
    [56, 116],
    [44, 120],
  ],
  [
    [52, 81],
    [48, 94],
    [40, 104],
    [30, 110],
  ],
  [
    [112, 108],
    [126, 110],
    [140, 112],
    [154, 110],
  ],
  [
    [112, 120],
    [98, 124],
    [86, 128],
  ],
  [
    [121, 60],
    [134, 58],
    [146, 54],
    [154, 48],
  ],
  [
    [124, 46],
    [110, 44],
    [98, 40],
    [86, 34],
  ],
  [
    [96, 81],
    [98, 96],
    [100, 110],
  ],
  // южный проулок: мастерские и свалка
  [
    [104, 132],
    [122, 134],
    [146, 131],
    [170, 133],
  ],
];
for (const L of LANES) road(L, 3, 'tx_gnd_dirt', { fill: '#a0805c' });
// площадь — поверх дорог: ровный овал, дороги под ней не видны
area(blob(plaza[0], plaza[1], 14, 10, 32, 0), { kind: 'floor', fill: '#9b8a76', stroke: '#5e4d3c', sw: 1.5, pat: 'tx_gnd_pave' });
// причалы: деревянные, от набережной в море; главный — с площадкой на конце
const PIERS = [
  [60, 26, 3],
  [71, 32, 3],
  [84, 44, 5],
  [97, 32, 3],
  [108, 24, 3],
];
for (const [y, len, w] of PIERS) {
  const x0 = coastX(y) - 2;
  area(
    [
      [x0, y - w / 2],
      [x0 + len, y - w / 2],
      [x0 + len, y + w / 2],
      [x0, y + w / 2],
    ],
    { kind: 'floor', fill: '#7d5a3a', stroke: '#3e2a19', sw: 2, pat: 'tx_gnd_planks', smooth: false, elev: 1 }
  );
}
{
  // Т-образный конец главного причала
  const x = coastX(84) - 2 + 44;
  area(
    [
      [x - 4, 77],
      [x + 2, 77],
      [x + 2, 91],
      [x - 4, 91],
    ],
    { kind: 'floor', fill: '#7d5a3a', stroke: '#3e2a19', sw: 2, pat: 'tx_gnd_planks', smooth: false, elev: 1 }
  );
}
// корабли: корпус, палуба, мачты (набора с кораблями нет — нарисованы областями)
function ship(x, y, len, wid, name) {
  const h = wid / 2;
  area(
    [
      [x, y - h * 0.8],
      [x + len * 0.72, y - h],
      [x + len, y],
      [x + len * 0.72, y + h],
      [x, y + h * 0.8],
      [x - 1, y],
    ],
    { kind: 'floor', fill: '#5a3a22', stroke: '#24160c', sw: 3, pat: 'tx_floor_wood', elev: 2 }
  );
  area(
    [
      [x + 1.2, y - h * 0.55],
      [x + len * 0.7, y - h * 0.72],
      [x + len - 2.4, y],
      [x + len * 0.7, y + h * 0.72],
      [x + 1.2, y + h * 0.55],
    ],
    { kind: 'floor', fill: '#9a7146', stroke: '#3e2a19', sw: 1.5, pat: 'tx_gnd_planks' }
  );
  for (const k of [0.3, 0.62]) area(blob(x + len * k, y, 0.7, 0.7, 10, 0), { kind: 'floor', fill: '#3b2616', stroke: '#1a0f07', sw: 1 });
  if (name) label(name, x + len / 2, y + h + 1.8, 'note', { size: 30 });
}
ship(coastX(80) + 9, 79, 24, 7, '«The Maiden’s Fancy» — рейс в Пиратскую Бухту');
ship(coastX(66) + 8, 66.2, 18, 5.5, 'Шхуна у причала');
ship(coastX(103) + 9, 102.8, 16, 5, null);

// ======================= ПОСТРОЙКИ С НАЗВАНИЯМИ =======================
// { крыша, центр, длинная сторона, вдоль x, подпись }
const NAMED = [];
const TAGS = []; // подписи зданий: { text, q, size, below } — раскладываются в конце, когда все дома стоят
function named(text, roof, cx, cy, long, horiz, o = {}) {
  const q = house(roof, cx, cy, long, horiz, { force: true, ...o });
  NAMED.push(text);
  TAGS.push({ text, q, size: o.size || 36, below: !!o.labelBelow });
  return q;
}
// центр у площади
named('Таверна «Сломанный киль» (Broken Keel)', 'roofs/01', 133, 72.5, 16, true, { door: 's' });
house('roofs/16', 144.5, 72, 7, false, { force: true, walls: true, door: 'w' }); // конюшня при таверне
TAGS.push({ text: 'Конюшня', q: [141.5, 68.5, 147.5, 75.5], size: 24 });
named('Банк', 'roofs/02', 100, 72, 10, true, { door: 's' });
named('Кузница и наковальня', 'roofs/09', 89, 73, 8, true, { door: 's' });
named('Оружие Айронзара (Ironzar)', 'roofs/09', 106.5, 97, 9, true, { door: 'n', labelBelow: true });
named('Аукцион', 'roofs/03', 133, 93.5, 12, true, { door: 'n', labelBelow: true });
named('Товары Джаззика (General Goods)', 'roofs/01', 145, 93, 8, true, { door: 'n', labelBelow: true });
named('«Пластины и кольца» (Plate-n-Chain)', 'roofs/09', 87, 92, 8, true, { door: 'n', labelBelow: true });
named('Инженерные товары (Gagsprocket)', 'g/houses/05', 158, 119, 6.5, true, { door: 'n', labelBelow: true });
named('Торговые товары (Ranik)', 'roofs/01', 151, 74, 7, true, { door: 's', labelBelow: true });
// гавань
named('Рыболовные снасти (Zizzek)', 'roofs/16', coastX(60) - 10, 61, 7, true, { door: 'e' });
named('Контора пристани (Wharfmaster Dizzywig)', 'roofs/16', coastX(92) - 11, 93, 8, true, { door: 'e', labelBelow: true });
for (const [y, n] of [
  [100, 'Склад'],
  [108, 'Склад'],
  [72, 'Склад'],
]) {
  named(n, 'roofs/15', coastX(y) - 13, y, 11, true, { door: 'e', size: 30 });
}
// мастерские на юге
named('Мастерская Wrenix (лаборатория)', 'g/houses/04', 124, 118, 8, true, { door: 'n', labelBelow: true });
named('Инженер-наставник (Tinkerwiz)', 'g/houses/03', 136, 119, 7, true, { door: 'n', labelBelow: true });
named('Гоблинская инженерия (Vazario)', 'g/houses/06', 147, 118, 7, true, { door: 'n', labelBelow: true });
// холмы
named('Башня чернокнижников', 'roofs/14', 30, 23, 9, false, { door: 's', labelBelow: true });
named('Птичник (Bragok)', 'roofs/12', 128, 13, 7, false, { door: 's', labelBelow: true });
named('Дом смотрителя Газлоу', 'roofs/03', 150, 38, 12, true, { door: 's' });
named('Казарма громил', 'roofs/15', 22, 95, 12, true, { door: 'n', labelBelow: true });
named('Контора «Торговой компании» (Venture Co.)', 'roofs/09', 96, 128, 9, true, { door: 'n', labelBelow: true });
// таверны сверх «Сломанного киля» (по логике порта)
named('Портовый кабак', 'roofs/01', coastX(118) - 12, 119, 10, true, { door: 'e', labelBelow: true });
named('Трактир мастеровых', 'roofs/03', 131, 104.3, 8, true, { door: 's', labelBelow: true });
named('Харчевня у западных ворот', 'roofs/01', 36, 74, 9, true, { door: 's' });
// маяк на мысу
{
  const x = coastX(26) - 4.5;
  named('Маяк', 'roofs/14', x, 26, 5, false, { door: 'w' });
  asset('lights/goblin/brazier.webp', x, 26, 2.2, { pid: 'light-brazier' });
}
// верфь: стапель и лодки на берегу юга бухты
{
  const y = 128,
    x = coastX(y) - 6;
  area(
    [
      [x - 4, y - 4],
      [x + 8, y - 4],
      [x + 8, y + 4],
      [x - 4, y + 4],
    ],
    { kind: 'floor', fill: '#7d5a3a', stroke: '#3e2a19', sw: 2, pat: 'tx_gnd_planks', smooth: false }
  );
  BUSY.push([x - 4, y - 4, x + 8, y + 4]);
  ship(x - 3, y, 12, 4.2, null);
  TAGS.push({ text: 'Верфь', q: [x - 4, y - 4, x + 8, y + 4], size: 30 });
  NAMED.push('Верфь');
}
// кладбище у западного выезда (к Перекресткам): ограда, надгробия
{
  const q = [8, 63, 22, 75];
  BUSY.push(q);
  area(
    [
      [q[0], q[1]],
      [q[2], q[1]],
      [q[2], q[3]],
      [q[0], q[3]],
    ],
    { kind: 'floor', fill: '#8b7656', stroke: 'none', sw: 0, pat: 'tx_gnd_dirt', smooth: false }
  );
  LW.items.push({
    id: uid(),
    t: 'line',
    kind: 'fence',
    pts: [P(q[0], q[1]), P(q[2], q[1]), P(q[2], q[3]), P(q[0] + 6, q[3])],
    smooth: false,
  });
  LW.items.push({ id: uid(), t: 'line', kind: 'fence', pts: [P(q[0] + 4, q[3]), P(q[0], q[3]), P(q[0], q[1])], smooth: false });
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++)
      asset(NT(pick(['crypt/01', 'crypt/02', 'crypt/01'])), q[0] + 2 + i * 3.2 + rr(-0.3, 0.3), q[1] + 2.5 + j * 3.4, 1.4, {
        ar: 0.7,
        rot: rr(-8, 8),
      });
  TAGS.push({ text: 'Кладбище', q, size: 30 });
  NAMED.push('Кладбище');
}

// место под свалку металлолома (восточнее южной дороги) — дома его обходят
const YARD = [127, 139, 153, 151];
BUSY.push(YARD);
// ======================= ЖИЛЫЕ КВАРТАЛЫ =======================
// жилые дома: красная черепица (как в Кабестане на скриншоте), дощатые сараи и склады; гоблинские мастерские-машины
// (картинки набора «Гоблины» малы — 60–90 пикселей, поэтому ставятся небольшими, до 4,5 клетки)
const RES = ['roofs/01', 'roofs/01', 'roofs/01', 'roofs/02', 'roofs/03', 'roofs/03', 'roofs/16', 'roofs/16', 'roofs/15', 'roofs/09'];
const HUTS = ['g/houses/02', 'g/houses/03', 'g/houses/04', 'g/houses/05', 'g/houses/06'];
let homes = 0;
function rowAlong(pts, side, every = 1) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy),
      ux = dx / L,
      uy = dy / L,
      nx = -uy * side,
      ny = ux * side,
      horiz = Math.abs(dx) >= Math.abs(dy);
    for (let t = 1.5; t < L - 1.5; t += rr(6, 8.5) * every) {
      const hut = R() < 0.14,
        roof = hut ? pick(HUTS) : pick(RES),
        long = hut ? rr(3.6, 4.5) : roof === 'roofs/15' ? rr(7, 9) : rr(5, 7.5),
        off = 1.5 + (horiz ? long / arOf(roof) / 2 : long / 2 / (arOf(roof) >= 1 ? arOf(roof) : 1)) + rr(0.6, 1.6),
        cx = a[0] + ux * t + nx * (off + 0.8),
        cy = a[1] + uy * t + ny * (off + 0.8);
      if (house(roof, cx, cy, long, horiz, { pad: 0.6, jit: rr(-4, 4) })) homes++;
    }
  }
}
for (const L of LANES) {
  rowAlong(L, 1);
  rowAlong(L, -1);
}
// вдоль главной дороги и дорог на север и юг
for (const r of ROADS.slice()) {
  if (r.w >= 4 && r.w <= 6 && r.pts.length > 3) {
    rowAlong(r.pts, 1, 0.9);
    rowAlong(r.pts, -1, 0.9);
  }
}
// второй ряд домов за первым: россыпь по склонам
for (let k = 0, tries = 0; k < 170 && tries < 9000; tries++) {
  const x = rr(16, 165),
    y = rr(26, 136),
    g = roadGap([x, y]);
  if (g < 3 || g > 13) continue;
  const hut = R() < 0.18,
    roof = hut ? pick(HUTS) : pick(RES),
    long = hut ? rr(3.6, 4.5) : rr(4.8, 7);
  if (house(roof, x, y, long, R() < 0.6, { pad: 0.7, jit: rr(-6, 6) })) {
    homes++;
    k++;
  }
}

// ======================= ОБСТАНОВКА =======================
// площадь: рынок, гоблинская шестерня, статуя, громкоговорители
// шестерня: картинка набора — левые 72/99 круга; правая половина — та же картинка, отраженная (круг целиком)
{
  const D = 7,
    dx = (13.5 / 99) * D;
  asset(GT('plazas/01'), plaza[0] - dx, plaza[1], D, { ar: 72 / 99 });
  asset(GT('plazas/01'), plaza[0] + dx, plaza[1], D, { ar: 72 / 99, flip: true });
}
asset(GT('nature/07'), plaza[0], plaza[1], 2.6, { ar: 57 / 75 }); // статуя гоблина
BUSY.push([plaza[0] - 3.5, plaza[1] - 3.5, plaza[0] + 3.5, plaza[1] + 3.5]);
const stalls = [
  [106, 77, 0],
  [106, 87, 180],
  [126, 77, 0],
  [126, 87, 180],
  [111, 89, 180],
  [121, 75, 0],
];
for (const [x, y, rot] of stalls) {
  asset(NT('camp/10'), x, y, 3, { ar: 253 / 256, rot });
  BUSY.push([x - 1.5, y - 1.5, x + 1.5, y + 1.5]);
}
for (const [x, y] of [
  [110, 79],
  [122, 85],
  [113, 86],
]) {
  asset(NT(pick(['camp/04', 'camp/02', 'camp/03'])), x, y, 1.6, { rot: rr(-30, 30) });
}
asset(NT('camp/07'), 104.5, 82, 4, { ar: 238 / 256 });
asset(NT('camp/08'), 128, 82, 4, { ar: 256 / 237, rot: 90 });
asset(GT('nature/09'), 109, 75, 1.6, { ar: 59 / 70 });
asset(GT('nature/09'), 123, 89, 1.6, { ar: 59 / 70, flip: true });
asset(NT('camp/16'), 136, 80, 1.6, { ar: 218 / 256 }); // вывеска таверны
asset(NT('camp/13'), 130, 79.5, 2.4, { ar: 256 / 246 });
asset(NT('camp/13'), 137, 79.5, 2.4, { ar: 256 / 246 });
// конюшня: сено, тележка
asset(NT('camp/11'), 148.6, 69.5, 1.8, { ar: 256 / 193, rot: 90 });
asset(NT('camp/12'), 148.8, 74.5, 1.8);
asset(NT('camp/05'), 141, 79.5, 2.6, { ar: 256 / 219, rot: 20 });
// кузница: верстак
asset(NT('camp/15'), 84, 79, 2.2, { ar: 256 / 247 });
// гавань: ящики, бочки, тележки, повозки у складов и на причалах
for (let k = 0, tries = 0; k < 60 && tries < 2000; tries++) {
  const y = rr(54, 114),
    x = coastX(y) - rr(1, 13);
  if (BUSY.some(r => x > r[0] - 0.6 && x < r[2] + 0.6 && y > r[1] - 0.6 && y < r[3] + 0.6)) continue;
  const f = pick(['camp/01', 'camp/02', 'camp/03', 'camp/04', 'camp/04', 'camp/03']);
  const s = f === 'camp/02' || f === 'camp/04' ? 1.8 : 1;
  asset(NT(f), x, y, s, { rot: rr(-40, 40) });
  BUSY.push([x - s / 2, y - s / 2, x + s / 2, y + s / 2]);
  k++;
}
for (const [y, len] of PIERS.map(p => [p[0], p[1]])) {
  const x0 = coastX(y) - 2;
  for (let t = 4; t < len - 2; t += rr(5, 9))
    asset(NT(pick(['camp/01', 'camp/03', 'camp/02'])), x0 + t, y + (R() < 0.5 ? -0.8 : 0.8), 1, { rot: rr(-30, 30) });
  // лодки у причала
  asset(NT('camp/14'), x0 + len * 0.5, y + 3.2, 3, { ar: 256 / 229, rot: rr(-10, 10) });
  if (len > 28) asset(NT('camp/14'), x0 + len * 0.75, y - 3.2, 3, { ar: 256 / 229, rot: 180 + rr(-10, 10) });
}
asset(NT('camp/06'), coastX(76) - 9, 77, 3.4, { ar: 256 / 194 });
asset(NT('camp/06'), 160, 80.5, 3.4, { ar: 256 / 194, rot: 180 });
// «кран» у главного причала: в наборе нет — место отмечено гоблинской машиной
asset(GT('roads/03'), coastX(84) + 2, 80.5, 3.2, { ar: 53 / 48 });
TAGS.push({ text: 'Кран', q: [coastX(84) + 0.4, 79, coastX(84) + 3.6, 82], size: 30 });
// фонари вдоль главной дороги, набережной и на площади
const lamp = (x, y) => asset('lights/goblin/lamppost.webp', x, y, 1, { pid: 'light-lamppost' });
for (const [x, y] of [
  [20, 80],
  [40, 81.5],
  [60, 78.5],
  [82, 79.5],
  [104, 74],
  [128, 74],
  [104, 90],
  [128, 90],
  [146, 82],
  [160, 87],
])
  lamp(x, y);
for (let y = 56; y <= 112; y += 9) lamp(coastX(y) - 6, y);
// растительность: пальмы (у берега и в городе), сухие кусты, трава, валуны на склонах
const free = (x, y, r) =>
  x > 1 &&
  y > 1 &&
  x < W - 1 &&
  y < H - 1 &&
  x < coastX(y) - 0.5 &&
  roadGap([x, y]) > r * 0.6 &&
  !BUSY.some(q => x + r > q[0] && x - r < q[2] && y + r > q[1] && y - r < q[3]);
function scatter(list, n, size, zone) {
  for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
    const [x, y] = zone(),
      s = size * rr(0.8, 1.25);
    if (!free(x, y, s * 0.35)) continue;
    asset(NT(pick(list)), x, y, s, { rot: rr(-180, 180) });
    BUSY.push([x - s * 0.3, y - s * 0.3, x + s * 0.3, y + s * 0.3]);
    k++;
  }
}
// гоблинский хлам: у мастерских-машин — бочки, ящики, генераторы, верстаки; по улицам — бочки и ящики; свалка на юге
const GP = {
  altar: [370, 376],
  anvil: [348, 376],
  barrel: [270, 370],
  crate: [306, 378],
  chest: [344, 284],
  workbench: [362, 372],
  console: [402, 364],
  stove: [356, 356],
  cauldron: [320, 364],
  capsule: [296, 374],
  sack: [296, 336],
};
function junk(name, x, y, size) {
  const [w, h] = GP[name];
  if (!free(x, y, size * 0.45)) return false;
  asset(`props/goblin/${name}.webp`, x, y, size, { ar: w / h, rot: rr(-25, 25) });
  BUSY.push([x - size * 0.4, y - size * 0.4, x + size * 0.4, y + size * 0.4]);
  return true;
}
const JUNK = ['barrel', 'barrel', 'crate', 'crate', 'altar', 'workbench', 'anvil', 'stove', 'cauldron', 'capsule', 'sack', 'chest'];
let junkN = 0;
for (const B of BUILT.filter(B => B.roof.startsWith('g/'))) {
  const [x1, y1, x2, y2] = B.q;
  for (let k = 0, t = 0; k < 3 && t < 30; t++) {
    const side = Math.floor(R() * 4),
      x = side < 2 ? rr(x1, x2) : side === 2 ? x1 - rr(0.8, 1.6) : x2 + rr(0.8, 1.6),
      y = side >= 2 ? rr(y1, y2) : side === 0 ? y1 - rr(0.8, 1.6) : y2 + rr(0.8, 1.6);
    if (junk(pick(JUNK), x, y, rr(1, 1.5))) (k++, junkN++);
  }
}
for (let k = 0, t = 0; k < 70 && t < 3000; t++) {
  const x = rr(20, 175),
    y = rr(20, 150),
    g = roadGap([x, y]);
  if (g < 2 || g > 3.2) continue;
  if (junk(pick(['barrel', 'barrel', 'crate', 'crate', 'sack', 'chest']), x, y, rr(0.9, 1.2))) (k++, junkN++);
}
// свалка металлолома (по логике города инженеров): утоптанная площадка, кучи хлама, частокол
{
  const q = YARD;
  BUSY.splice(BUSY.indexOf(YARD), 1);
  area(blob((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, 12.5, 5.6, 16, 0.12), {
    kind: 'floor',
    fill: '#8a6a48',
    stroke: 'none',
    sw: 0,
    pat: 'tx_gnd_dirt',
    op: 0.9,
  });
  for (let k = 0, t = 0; k < 40 && t < 900; t++) {
    const a = R() * Math.PI * 2,
      r = Math.sqrt(R()),
      x = (q[0] + q[2]) / 2 + Math.cos(a) * r * 11,
      y = (q[1] + q[3]) / 2 + Math.sin(a) * r * 5.2;
    if (junk(pick(JUNK), x, y, rr(1.4, 2.2))) (k++, junkN++);
  }
  TAGS.push({ text: 'Свалка металлолома', q, size: 36 });
  NAMED.push('Свалка металлолома');
}
const anywhere = () => [rr(2, 200), rr(2, 158)];
const nearCoast = () => {
  const y = rr(2, 158);
  return [coastX(y) - rr(1, 16), y];
};
scatter(['trees/08'], 110, 3.6, nearCoast);
scatter(['trees/08'], 120, 3.4, anywhere);
scatter(['trees/11', 'trees/11', 'trees/09', 'trees/14'], 220, 1.3, anywhere);
scatter(['terrain/01', 'terrain/02', 'terrain/02'], 60, 1.6, () => (R() < 0.5 ? [rr(2, 170), rr(2, 22)] : [rr(2, 170), rr(140, 158)]));

// ======================= ПОДПИСИ =======================
// подписи зданий: место рядом со зданием (под ним, над ним, справа, слева, дальше), где надпись не ложится на другие надписи
// и как можно меньше закрывает крыши соседей
const LBOX = [];
const tw = (text, size) => (text.length * size * 0.55) / C + 0.6,
  th = size => (size * 1.3) / C;
const inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
function placeTag(t) {
  const { text, q, size } = t,
    w = tw(text, size),
    h = th(size),
    cx = (q[0] + q[2]) / 2,
    cy = (q[1] + q[3]) / 2,
    C0 = [
      [cx, q[3] + h / 2 + 0.25],
      [cx, q[1] - h / 2 - 0.25],
      [q[2] + w / 2 + 0.4, cy],
      [q[0] - w / 2 - 0.4, cy],
      [cx, q[3] + h * 1.6],
      [cx, q[1] - h * 1.6],
      [cx + w / 3, q[3] + h / 2 + 0.25],
      [cx - w / 3, q[3] + h / 2 + 0.25],
      [cx + w / 3, q[1] - h / 2 - 0.25],
      [cx - w / 3, q[1] - h / 2 - 0.25],
      [cx, cy],
    ];
  if (!t.below) C0.unshift(C0.splice(1, 1)[0]);
  let best = null;
  C0.forEach(([x, y], i) => {
    const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    if (b[0] < 0.5 || b[1] < 0.5 || b[2] > W - 0.5 || b[3] > H - 0.5) return;
    const lab = LBOX.reduce((s, r) => s + inter(b, [r[0] - 0.3, r[1] - 0.2, r[2] + 0.3, r[3] + 0.2]), 0),
      bld = BUILT.reduce((s, B) => s + (B.q === q ? 0 : inter(b, B.q)), 0),
      own = inter(b, q),
      score = lab * 100 + bld * 4 + own * 2 + i * 0.3;
    if (!best || score < best.score) best = { x, y, b, score };
  });
  LBOX.push(best.b);
  label(text, best.x, best.y, 'note', { size });
}
for (const t of TAGS.sort((a, b) => b.size - a.size)) placeTag(t);
label('Кабестан', 60, 6, 'title', { size: 96 });
label('Гавань', coastX(84) + 40, 96, 'water', { size: 44 });
label('Великое море', 225, 30, 'water', { size: 40, rot: 90 });
label('Площадь', plaza[0], plaza[1] + 13.5, 'place', { size: 30 });
label('К Перекресткам', 8, 88.5, 'place', { size: 28 });
// районы: подписи — ссылки на подробные карты районов (вложенные карты: «+» на столе)
const DISTRICTS = [
  { id: 'kabestan-port', name: 'Кабестан: площадь и гавань', tag: 'Порт', at: [176, 118], box: [96, 50, 200, 116] },
  { id: 'kabestan-up', name: 'Кабестан: Верхний город', tag: 'Верхний город', at: [68, 33], box: [10, 6, 114, 72] },
  { id: 'kabestan-low', name: 'Кабестан: Нижний город и западные ворота', tag: 'Нижний город', at: [52, 112], box: [0, 60, 104, 126] },
  { id: 'kabestan-work', name: 'Кабестан: мастерские и южный берег', tag: 'Мастерские', at: [136, 128], box: [96, 94, 200, 160] },
];
for (const d of DISTRICTS) label(d.tag, d.at[0], d.at[1], 'region', { size: 40, child: d.id });
// линейка масштаба и роза ветров
LL.items.push({ id: uid(), t: 'scale', x: 12 * C, y: 155 * C, cells: 20 });
LL.items.push({ id: uid(), t: 'compass', x: 228 * C, y: 145 * C, size: 260, style: 'star', rot: 0 });

// ======================= КАРТЫ РАЙОНОВ =======================
// стол берет картинку не больше 8000 px: весь город — 33 px на клетку; район 104 × 66 клеток — 70 px на клетку (как у обычной
// боевой карты), поэтому районы — отдельные карты с той же застройкой, вложенные в карту города
const shiftPts = (pts, dx, dy) => pts.map(p => [Math.round((p[0] - dx) * 10) / 10, Math.round((p[1] - dy) * 10) / 10]);
function district(d) {
  const [x0, y0, x1, y1] = d.box,
    dx = x0 * C,
    dy = y0 * C,
    w = (x1 - x0) * C,
    h = (y1 - y0) * C,
    inBox = it => {
      if (it.pts) {
        const xs = it.pts.map(p => p[0] - dx),
          ys = it.pts.map(p => p[1] - dy);
        return Math.max(...xs) > 0 && Math.min(...xs) < w && Math.max(...ys) > 0 && Math.min(...ys) < h;
      }
      const r = (it.size || C) * 0.7 + (it.t === 'label' ? String(it.text).length * (it.size || 20) * 0.3 : 0);
      return it.x - dx > -r && it.x - dx < w + r && it.y - dy > -r && it.y - dy < h + r;
    };
  const layers = map.layers.map(L => ({
    ...L,
    id: L.id + '-' + d.id.slice(9),
    items: L.items
      .filter(it => !['scale', 'compass'].includes(it.t) && !(it.t === 'label' && (it.kind === 'title' || it.child)))
      .filter(inBox)
      .map(it => {
        const n = { ...it, id: it.id + d.id.slice(9) };
        if (n.pts) n.pts = shiftPts(n.pts, dx, dy);
        else {
          n.x = Math.round(n.x - dx);
          n.y = Math.round(n.y - dy);
        }
        return n;
      }),
  }));
  const L = layers[layers.length - 1];
  L.items.push({ id: uid(), t: 'label', text: d.name, kind: 'region', x: Math.round(w / 2), y: Math.round(C * 2), size: 44 });
  L.items.push({ id: uid(), t: 'scale', x: Math.round(C * 3), y: Math.round(h - C * 2.5), cells: 10 });
  return { ...map, id: d.id, name: d.name, w, h, parent: map.id, layers, active: layers[1].id };
}
const MAPS = [map, ...DISTRICTS.map(district)];

// ---------- выход ----------
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ maps: MAPS }));
const cnt = t => map.layers.flatMap(L => L.items).filter(x => x.t === t).length;
console.log(
  `${OUT}\n${W}×${H} клеток (${W * 1.5}×${H * 1.5} м), домов всего ${BUILT.length} (жилых ${homes}), с названиями ${NAMED.length}, картинок ${cnt('asset')}, областей ${cnt('area')}, дверей ${cnt('door')}; карт районов ${DISTRICTS.length}, ${(fs.statSync(OUT).size / 1024).toFixed(0)} КБ`
);
