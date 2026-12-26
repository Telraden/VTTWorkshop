// Картограф: обстановка комнат подземелья по назначению, колонны залов, свет, следы разрушения и полы по комнатам.
// Чистая расстановка без DOM: на входе комнаты (прямоугольники в пикселях карты и форма), двери, пол (множество полуклеток),
// размеры картинок; на выходе предметы слоя («asset») и материалы клеток пола.
// Правила ориентации (вид сверху): мебель у стены стоит спиной к стене и лицом в комнату (поворот — по стороне стены, строго кратный 90°),
// стулья лицом к столу, стол — длинной стороной вдоль комнаты, колонны, надгробия и следы — без поворота или с произвольным углом.
// Мелочь (бочки, ящики, мешки, обломки) лежит с небольшим наклоном, не кратным 90° (`jit` из house-gen.js).
// VTT Workshop © Sardor Isakhodjaev
import { rnd } from './mapmaker-gen.js';
import { LEVELS, floorOf, wallSpots } from './mapmaker-levels.js';

const K = n => `kits/nature/top/${n}.webp`;
// картинки набора «Природа и обстановка (сверху)»: имя → файл
const KIT = {
  grave: 'crypt/01',
  cross: 'crypt/02',
  sarcophagus: 'crypt/03',
  statue: 'crypt/04',
  column: 'crypt/05',
  pillar: 'crypt/06',
  fallen: 'crypt/07',
  altar: 'crypt/08',
  brazier: 'crypt/10',
  circle: 'crypt/13',
  bones: 'crypt/14',
  gold: 'crypt/16',
  boulder: 'terrain/01',
  stones: 'terrain/02',
  mossrock: 'terrain/03',
  blood: 'decals/01',
  splash: 'decals/02',
  soot: 'decals/05',
  burnt: 'decals/06',
  acid: 'decals/07',
  slime: 'decals/08',
  crack: 'decals/11',
  debris: 'decals/12',
  puddle: 'decals/14',
  web: 'decals/15',
};
// следы разрушения: чем выше «заброшенность», тем больше и разнообразнее
const RUIN_SETS = [
  [],
  ['soot', 'crack'],
  ['soot', 'crack', 'debris', 'puddle', 'web', 'blood'],
  ['soot', 'crack', 'debris', 'puddle', 'web', 'blood', 'splash', 'burnt', 'slime'],
];
// крупный декор по назначению комнаты: ключ картинки, правило (rows | corner | wall | scatter | center), число или вероятность
const DECOR = {
  crypt: [
    { k: 'sarcophagus', rule: 'rows', n: 12 },
    { k: 'statue', rule: 'corner', p: 0.6 },
    { k: 'bones', rule: 'scatter', n: 2, free: true },
    { k: 'grave', rule: 'scatter', n: 2 },
  ],
  ossuary: [
    { k: 'bones', rule: 'scatter', n: 5, free: true },
    { k: 'grave', rule: 'scatter', n: 1 },
  ],
  temple: [
    { k: 'circle', rule: 'center', p: 0.7, under: true },
    { k: 'statue', rule: 'corner', p: 0.7 },
  ],
  treasury: [{ k: 'gold', rule: 'wall', n: 1 }],
  lair: [
    { k: 'boulder', rule: 'corner', p: 0.6 },
    { k: 'bones', rule: 'scatter', n: 3, free: true },
    { k: 'blood', rule: 'scatter', n: 1, free: true },
  ],
  mine: [
    { k: 'stones', rule: 'scatter', n: 3, free: true },
    { k: 'boulder', rule: 'corner', p: 0.6 },
  ],
  sewer: [
    { k: 'slime', rule: 'scatter', n: 2, free: true },
    { k: 'stones', rule: 'scatter', n: 2, free: true },
  ],
  prison: [{ k: 'bones', rule: 'scatter', n: 1, free: true }],
  cave: [
    { k: 'boulder', rule: 'corner', p: 0.5 },
    { k: 'mossrock', rule: 'scatter', n: 2, free: true },
    { k: 'stones', rule: 'scatter', n: 3, free: true },
  ],
};

// длинная сторона картинок набора на карте, клеток (сами картинки до 256 пикселей — на карте они были бы вдвое-втрое крупнее нужного)
const LONG = {
  grave: 0.95,
  cross: 0.9,
  sarcophagus: 2.1,
  statue: 1,
  column: 0.9,
  pillar: 0.9,
  altar: 2,
  circle: 4,
  bones: 1.3,
  gold: 1,
  boulder: 1.5,
  stones: 1.3,
  mossrock: 1.4,
  blood: 1.7,
  splash: 1.3,
  soot: 1.4,
  burnt: 1.7,
  acid: 1.3,
  slime: 1.4,
  crack: 1.5,
  debris: 1.3,
  puddle: 1.3,
  web: 1.2,
};
const norm = a => ((((a + 180) % 360) + 360) % 360) - 180;

// части комнаты в клетках: [x, y, w, h] — крест и Г-образная комната состоят из двух прямоугольников, круглая — вписанный
function partsOf(r) {
  const { x, y, w, h } = r;
  if (r.shape === 'cross') {
    const bw = Math.floor(Math.floor((2 * w) / 3) / 2) || 1,
      bh = Math.floor(Math.floor((2 * h) / 3) / 2) || 1;
    return [
      [x, y + bh, w, h - 2 * bh],
      [x + bw, y, w - 2 * bw, h],
    ];
  }
  if (r.shape === 'ell') {
    const hx = Math.floor(w / 2),
      hy = Math.floor(h / 2),
      right = r.cut === 1 || r.cut === 2,
      low = r.cut === 2 || r.cut === 3,
      legW = w - hx,
      // полоса во всю ширину на нерезаных строках и «нога» на строках среза
      bandY = low ? y : y + hy,
      bandH = h - hy,
      legY = low ? y + bandH : y,
      legX = right ? x : x + hx;
    return [
      [x, bandY, w, bandH],
      [legX, legY, legW, hy],
    ];
  }
  return [[x, y, w, h]];
}

// расставить обстановку уровня. ctx: { rooms: [{ meta, rect, purpose }], doors: [{ x, y }] px, cell, s (полуклетка px), floor: Set «i,j» полуклеток,
// ox, oy (сдвиг в полуклетках), seed, level, ruin 0–3, light ('' | none | few | many), style (стиль мебели), Props, HouseGen, dims(src) → [w, h] | null,
// uid, caveDecor }
async function furnishLevel(ctx) {
  const { cell: c, s, floor, Props, HouseGen, dims } = ctx,
    L = LEVELS[ctx.level] || null,
    R = rnd(ctx.seed + ':furnish'),
    items = [],
    gidOf = () => 'fg:' + ctx.uid(),
    cells = new Set(),
    px = v => v * c;
  const inFloor = (x, y) => floor.has(Math.floor(x / s) + ',' + Math.floor(y / s));
  const insideFn = (a, b, w, h) =>
    [
      [a + 1, b + 1],
      [a + w - 1, b + 1],
      [a + 1, b + h - 1],
      [a + w - 1, b + h - 1],
      [a + w / 2, b + h / 2],
    ].every(([x, y]) => inFloor(x, y));
  // клетки пола (целые) для мест на стенах: клетка — пол, если все четыре полуклетки пола
  const ox2 = ctx.ox / 2,
    oy2 = ctx.oy / 2;
  for (const key of floor) {
    const [i, j] = key.split(',').map(Number);
    if (i % 2 === 0 && j % 2 === 0 && floor.has(i + 1 + ',' + j) && floor.has(i + ',' + (j + 1)) && floor.has(i + 1 + ',' + (j + 1)))
      cells.add(i / 2 + ',' + j / 2);
  }
  const doorsC = ctx.doors.map(d => [d.x / c, d.y / c]); // в клетках карты
  const asset = (file, x, y, wCells, hCells, rot, gid, extra = {}) => {
    const size = Math.round(Math.max(wCells, hCells) * c);
    return {
      id: ctx.uid(),
      t: 'asset',
      src: file,
      x: Math.round(x),
      y: Math.round(y),
      size,
      ...(Math.abs(wCells - hCells) > 0.02 ? { ar: Math.round((wCells / hCells) * 1000) / 1000 } : {}),
      ...(rot ? { rot: Math.round(norm(rot) * 10) / 10 } : {}),
      furn: gid,
      ...extra,
    };
  };
  // размер картинки в клетках: длинная сторона по таблице LONG, пропорции — по самой картинке
  const dimOf = async k => {
    const d = await dims(K(KIT[k])),
      long = LONG[k] || 1;
    if (!d || !d[0] || !d[1]) return [long, long];
    const f = long / Math.max(d[0], d[1]);
    return [d[0] * f, d[1] * f];
  };
  const propItem = (t, gid) => {
    const src = Props.srcs(t.prop)[0].replace(/^assets\//, ''),
      w = t.prop.w || 1,
      h = t.prop.h || 1;
    return {
      id: ctx.uid(),
      t: 'asset',
      src,
      x: Math.round(t.x + (t.size * c) / 2),
      y: Math.round(t.y + (t.size * c) / 2),
      size: Math.round(Math.max(w, h) * c),
      pid: t.prop.id,
      ...(w !== h ? { ar: Math.round((w / h) * 1000) / 1000 } : {}),
      ...(t.face || t.jit ? { rot: Math.round(norm((t.face || 0) + (t.jit || 0)) * 10) / 10 } : {}),
      furn: gid,
    };
  };

  for (const room of ctx.rooms) {
    const m = room.meta,
      gid = gidOf(),
      purpose = room.purpose || (ctx.caveDecor ? 'cave' : ''),
      busy = [],
      parts = partsOf(m).map(([x, y, w, h]) => [px(x) + ctx.ox * s, px(y) + ctx.oy * s, px(x + w) + ctx.ox * s, px(y + h) + ctx.oy * s]),
      room0 = [m.x * c + ctx.ox * s, m.y * c + ctx.oy * s, (m.x + m.w) * c + ctx.ox * s, (m.y + m.h) * c + ctx.oy * s],
      busyAdd = (x, y, w, h) => busy.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
    const cellsOfRoom = new Set();
    for (const key of cells) {
      const [i, j] = key.split(',').map(Number),
        X = (i + 0.5) * c,
        Y = (j + 0.5) * c;
      if (X >= room0[0] && X < room0[2] && Y >= room0[1] && Y < room0[3]) cellsOfRoom.add(key);
    }
    // колонны зала
    for (const [pi, pj] of m.pillars || []) {
      const X = (pi + 0.5) * c + ctx.ox * s,
        Y = (pj + 0.5) * c + ctx.oy * s;
      if (!inFloor(X, Y)) continue;
      items.push(asset(K(KIT.column), X, Y, 0.9, 0.9, 0, gid));
      busyAdd(X, Y, c * 1.05, c * 1.05);
    }
    // крупный декор по назначению
    for (const D of DECOR[purpose] || []) {
      const [dw, dh] = await dimOf(D.k),
        rule = D.rule,
        place = (X, Y, rot, w = dw, h = dh) => {
          items.push(asset(K(KIT[D.k]), X, Y, w, h, rot, gid, D.under ? { under: 1 } : {}));
          if (!D.free && !D.under) busyAdd(X, Y, (Math.abs(rot) === 90 ? h : w) * c + 2, (Math.abs(rot) === 90 ? w : h) * c + 2);
        };
      const bigPart = parts.reduce((a, b) => ((b[2] - b[0]) * (b[3] - b[1]) > (a[2] - a[0]) * (a[3] - a[1]) ? b : a), parts[0]),
        [x0, y0, x1, y1] = bigPart,
        horiz = x1 - x0 >= y1 - y0;
      const free = (a, b, w, h) =>
        insideFn(a, b, w, h) &&
        !busy.some(q => a < q[2] && a + w > q[0] && b < q[3] && b + h > q[1]) &&
        !ctx.doors.some(d => Math.hypot(d.x - (a + w / 2), d.y - (b + h / 2)) < c * (0.9 + Math.max(w, h) / (2 * c)));
      if (rule === 'rows') {
        // ряды вдоль длинной стороны: длинная ось картинки вдоль нее; проходы в клетку от стен и между рядами
        const longH = dw >= dh,
          rot = longH === horiz ? 0 : 90,
          fw = (rot ? dh : dw) * c,
          fh = (rot ? dw : dh) * c,
          gx = fw + c * (horiz ? 0.9 : 1.1),
          gy = fh + c * (horiz ? 1.1 : 0.9);
        let k = 0;
        for (let b = y0 + c * 1.1; b + fh <= y1 - c * 0.9 && k < (D.n || 8); b += gy)
          for (let a = x0 + c * 1.1; a + fw <= x1 - c * 0.9 && k < (D.n || 8); a += gx)
            if (free(a, b, fw, fh)) {
              place(a + fw / 2, b + fh / 2, rot);
              k++;
            }
      } else if (rule === 'corner') {
        const corners = [
          [x0 + c * 0.1, y0 + c * 0.1],
          [x1 - dw * c - c * 0.1, y0 + c * 0.1],
          [x0 + c * 0.1, y1 - dh * c - c * 0.1],
          [x1 - dw * c - c * 0.1, y1 - dh * c - c * 0.1],
        ];
        for (const [a, b] of corners) if (R() < (D.p ?? 1) && free(a, b, dw * c, dh * c)) place(a + (dw * c) / 2, b + (dh * c) / 2, 0);
      } else if (rule === 'center') {
        if (R() < (D.p ?? 1)) {
          const a = (x0 + x1) / 2 - (dw * c) / 2,
            b = (y0 + y1) / 2 - (dh * c) / 2;
          if (insideFn(a, b, dw * c, dh * c)) place(a + (dw * c) / 2, b + (dh * c) / 2, 0);
        }
      } else if (rule === 'wall') {
        const spots = wallSpots(
          { x: Math.round((room0[0] - ctx.ox * s) / c), y: Math.round((room0[1] - ctx.oy * s) / c), w: m.w, h: m.h },
          shiftSet(cellsOfRoom, -ox2, -oy2),
          doorsC.map(([dx, dy]) => [dx - ox2, dy - oy2]),
          3,
          R
        );
        let k = 0;
        for (const sp of spots) {
          if (k >= (D.n || 1)) break;
          const cx = (sp.i + ox2 + 0.5) * c,
            cy = (sp.j + oy2 + 0.5) * c,
            fw = (sp.face % 180 ? dh : dw) * c,
            fh = (sp.face % 180 ? dw : dh) * c;
          if (free(cx - fw / 2, cy - fh / 2, fw, fh)) {
            place(cx, cy, sp.face);
            k++;
          }
        }
      } else if (rule === 'scatter') {
        for (let k = 0, tries = 0; k < (D.n || 2) && tries < 40; tries++) {
          const a = x0 + R() * (x1 - x0 - dw * c),
            b = y0 + R() * (y1 - y0 - dh * c);
          if (free(a, b, dw * c, dh * c)) {
            place(a + (dw * c) / 2, b + (dh * c) / 2, D.free ? Math.round(R() * 360 - 180) : 0);
            k++;
          }
        }
      }
    }
    // мебель по назначению: каждая часть комнаты отдельным прямоугольником, занятые места общие
    if (purpose && HouseGen.TYPES[purpose]) {
      for (let pass = 0; pass < (m.w * m.h >= 48 ? 2 : 1); pass++)
        for (let pi = 0; pi < parts.length; pi++) {
          const rect = parts[pi],
            T = HouseGen.furnishRoom(purpose, rect, c, {
              style: ctx.style,
              doors: ctx.doors,
              busy,
              inside: insideFn,
              floorAt: inFloor,
              seed: ctx.seed + ':' + purpose + ':' + m.x + ',' + m.y + ':' + pi + ':' + pass,
            });
          for (const t of T) {
            items.push(propItem(t, gid));
            const w = t.prop.w || 1,
              h = t.prop.h || 1,
              rot = (t.face || 0) % 180 !== 0;
            busy.push([
              t.x + (t.size * c - (rot ? h : w) * c) / 2,
              t.y + (t.size * c - (rot ? w : h) * c) / 2,
              t.x + (t.size * c + (rot ? h : w) * c) / 2,
              t.y + (t.size * c + (rot ? w : h) * c) / 2,
            ]);
          }
        }
    }
    // свет: факелы по стенам комнаты и жаровни в углах больших залов
    const lightMode = ctx.light || (L ? L.light : 'none'),
      stepT = lightMode === 'many' || lightMode === 'torch' ? 4 : lightMode === 'few' || lightMode === 'torch-few' ? 7 : 5;
    if (lightMode && lightMode !== 'none') {
      const spots = wallSpots(
        { x: Math.round((room0[0] - ctx.ox * s) / c), y: Math.round((room0[1] - ctx.oy * s) / c), w: m.w, h: m.h },
        shiftSet(cellsOfRoom, -ox2, -oy2),
        doorsC.map(([dx, dy]) => [dx - ox2, dy - oy2]),
        stepT,
        R
      );
      const maxN = Math.max(1, Math.round(((m.w + m.h) * 2) / stepT));
      let k = 0;
      for (const sp of spots) {
        if (k >= maxN) break;
        const cx = (sp.i + ox2 + 0.5) * c,
          cy = (sp.j + oy2 + 0.5) * c,
          dx = sp.side === 'right' ? 1 : sp.side === 'left' ? -1 : 0,
          dy = sp.side === 'bottom' ? 1 : sp.side === 'top' ? -1 : 0,
          X = cx + dx * c * 0.32,
          Y = cy + dy * c * 0.32;
        // на светильник не ставится поверх мебели
        if (busy.some(q => X > q[0] && X < q[2] && Y > q[1] && Y < q[3])) continue;
        const P = Props.propOf('light-torch-wall'),
          st = Props.make('light-torch-wall', X - (0.5 * c) / 2, Y - (0.5 * c) / 2, { mat: 'neutral', face: sp.face });
        if (!P || !st) continue;
        items.push(propItem({ ...st, prop: { id: 'light-torch-wall', mat: 'neutral', w: P[2][0], h: P[2][1] }, size: 0.5 }, gid));
        k++;
      }
      if (lightMode === 'brazier' && (m.hub || m.w * m.h >= 40)) {
        const [x0, y0, x1, y1] = parts[0];
        for (const [a, b] of [
          [x0 + c * 0.1, y0 + c * 0.1],
          [x1 - c * 0.85, y0 + c * 0.1],
          [x0 + c * 0.1, y1 - c * 0.85],
          [x1 - c * 0.85, y1 - c * 0.85],
        ]) {
          if (!insideFn(a, b, c * 0.75, c * 0.75) || busy.some(q => a < q[2] && a + c * 0.75 > q[0] && b < q[3] && b + c * 0.75 > q[1]))
            continue;
          const P = Props.propOf('light-brazier-small'),
            st = Props.make('light-brazier-small', a, b, { mat: 'neutral', face: 0 });
          if (!P || !st) continue;
          items.push(
            propItem(
              {
                ...st,
                x: a + (0.75 * c) / 2 - (0.75 * c) / 2,
                y: b,
                prop: { id: 'light-brazier-small', mat: 'neutral', w: 0.75, h: 0.75 },
                size: 0.75,
              },
              gid
            )
          );
          busy.push([a, b, a + c * 0.75, b + c * 0.75]);
        }
      }
    }
    // следы разрушения: чем выше заброшенность, тем их больше; произвольный угол
    const ruin = Math.max(0, Math.min(3, Number(ctx.ruin) || 0)),
      set = RUIN_SETS[ruin];
    for (let k = 0; set.length && k < ruin * 2; k++) {
      if (R() < 0.35) continue;
      const key = set[Math.floor(R() * set.length)],
        [dw, dh] = await dimOf(key),
        sc = 0.7 + R() * 0.5,
        cl = [...cellsOfRoom],
        pick = cl[Math.floor(R() * cl.length)];
      if (!pick) continue;
      const [i, j] = pick.split(',').map(Number),
        X = (i + 0.5) * c + (R() - 0.5) * c * 0.6,
        Y = (j + 0.5) * c + (R() - 0.5) * c * 0.6;
      if (!inFloor(X, Y)) continue;
      items.push(asset(K(KIT[key]), X, Y, dw * sc, dh * sc, Math.round(R() * 360 - 180), gid, { under: 1 }));
    }
  }
  // следы на полу, магические круги — под мебелью: идут первыми в слое
  const under = items.filter(it => it.under),
    rest = items.filter(it => !it.under);
  for (const it of under) delete it.under;
  tousle(rest, Number(ctx.mess) || 0, rnd(ctx.seed + ':mess'), c, inFloor);
  return [...under, ...rest];
}
// беспорядок 0–3: мебель сдвинута и повернута, мелочь разбросана; свет и колонны на местах. Свой счет случая: расстановка та же
const MESS = [
  [0, 0, 0],
  [6, 0.06, 25],
  [14, 0.14, 70],
  [32, 0.24, 180],
]; // поворот крупного, сдвиг в клетках, поворот мелочи
function tousle(items, mess, R, c, inFloor) {
  const [big, shift, small] = MESS[Math.max(0, Math.min(3, mess))];
  if (!shift) return;
  for (const it of items) {
    if (/^light-/.test(it.pid || '') || it.src === K(KIT.column)) continue;
    const little = it.size < c * 0.95,
      r = it.size / 2,
      go = (x, y) =>
        [
          [-r, 0],
          [r, 0],
          [0, -r],
          [0, r],
        ].every(([a, b]) => inFloor(x + a * 0.9, y + b * 0.9)),
      s = shift * c * (little ? 2 : 1),
      x = Math.round(it.x + (R() * 2 - 1) * s),
      y = Math.round(it.y + (R() * 2 - 1) * s),
      rot = (R() * 2 - 1) * (little ? small : big);
    if (go(x, y)) Object.assign(it, { x, y });
    it.rot = Math.round(norm((it.rot || 0) + rot) * 10) / 10;
  }
}
const shiftSet = (set, dx, dy) => new Set([...set].map(k => k.split(',').map(Number)).map(([i, j]) => i + dx + ',' + (j + dy)));

// материалы пола по назначению: комнаты — своим, коридоры — общим для уровня; ключи «i,j» полуклеток (со сдвигом)
function floorsOf(ctx) {
  const L = LEVELS[ctx.level];
  const out = {};
  if (!L) return out;
  const { s } = ctx;
  for (const key of ctx.floor) {
    const [i, j] = key.split(',').map(Number),
      X = (i + 0.5) * s,
      Y = (j + 0.5) * s;
    let mat = L.floor.hall;
    for (const room of ctx.rooms) {
      const r = room.rect;
      if (X >= r[0] && X < r[2] && Y >= r[1] && Y < r[3]) {
        mat = floorOf(ctx.level, room.purpose);
        break;
      }
    }
    out[key] = mat;
  }
  return out;
}

export { furnishLevel, floorsOf, partsOf, KIT, DECOR };

// обстановка одной нарисованной комнаты по назначению (инструмент «Комната»): rect — [x0, y0, x1, y1] в пикселях карты
function furnishOne(ctx) {
  const { cell: c, Props, HouseGen } = ctx,
    gid = ctx.gid,
    items = [];
  const T = HouseGen.furnishRoom(ctx.type, ctx.rect, c, { style: ctx.style, doors: ctx.doors || [], inside: ctx.inside, seed: ctx.seed });
  for (const t of T) {
    const src = Props.srcs(t.prop)[0].replace(/^assets\//, ''),
      w = t.prop.w || 1,
      h = t.prop.h || 1;
    items.push({
      id: ctx.uid(),
      t: 'asset',
      src,
      x: Math.round(t.x + (t.size * c) / 2),
      y: Math.round(t.y + (t.size * c) / 2),
      size: Math.round(Math.max(w, h) * c),
      pid: t.prop.id,
      ...(w !== h ? { ar: Math.round((w / h) * 1000) / 1000 } : {}),
      ...(t.face || t.jit ? { rot: Math.round(norm((t.face || 0) + (t.jit || 0)) * 10) / 10 } : {}),
      furn: gid,
    });
  }
  return items;
}
export { furnishOne };
