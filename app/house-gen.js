import { Props } from './props.js';
import { uid } from './util.js';
import { reg } from './reg.js';
// Генератор помещений: обстановка комнаты по правилам и дом целиком (комнаты, стены, двери, полы, мебель).
// Правила расстановки: «у стены» — спиной к стене, лицом в комнату; «в углу»; «в центре»; «вокруг» — стулья вокруг стола
// лицом к нему; «рядом» — тумба у изголовья кровати; «сетка» — столы таверны рядами. Перед каждой дверью внутри комнаты
// остается свободный проход, предметы не пересекаются и не выходят за стены.
// Соглашение картинок обстановки: верх картинки — спина предмета (изголовье, задняя стенка), низ — лицевая сторона.
// Поворот (face): 0 — лицом вниз (спиной к верхней стене), 90 — лицом влево (спиной к правой), 180 — вверх, 270 — вправо.
// VTT Workshop © Sardor Isakhodjaev
const SIDE_FACE = { top: 0, right: 90, bottom: 180, left: 270 };
// тип комнаты: [название, пол, правила: [предмет, правило, число или настройки]]
const TYPES = {
  hall: [
    'Гостиная',
    'wood',
    [
      ['fireplace', 'wall', { outer: 1 }],
      ['rug', 'center'],
      ['table', 'center'],
      ['chair', 'around', 4],
      ['armchair', 'wall'],
      ['bookshelf', 'wall'],
      ['chest', 'wall', { opt: 1 }],
    ],
  ],
  kitchen: [
    'Кухня',
    'stone',
    [
      ['stove', 'wall', { outer: 1 }],
      ['counter', 'wall'],
      ['cauldron', 'wall', { opt: 1 }],
      ['table', 'center'],
      ['stool', 'around', 2],
      ['barrel', 'corner'],
      ['sack', 'corner'],
      ['crate', 'corner', { opt: 1 }],
    ],
  ],
  bedroom: [
    'Спальня',
    'wood',
    [
      ['bed', 'wall'],
      ['nightstand', 'beside'],
      ['wardrobe', 'wall'],
      ['chest', 'wall', { opt: 1 }],
      ['rug', 'center', { opt: 1 }],
    ],
  ],
  privy: [
    'Уборная',
    'tiles',
    [
      ['privy', 'wall'],
      ['washtub', 'wall', { opt: 1 }],
    ],
  ],
  storage: [
    'Кладовая',
    'dirt',
    [
      ['crate', 'corner'],
      ['barrel', 'corner'],
      ['crate', 'corner'],
      ['barrel', 'corner'],
      ['sack', 'wall'],
      ['sack', 'wall'],
      ['crate', 'wall', { opt: 1 }],
      ['barrel', 'wall', { opt: 1 }],
    ],
  ],
  study: [
    'Кабинет',
    'wood',
    [
      ['bookshelf', 'wall'],
      ['bookshelf', 'wall'],
      ['desk', 'center'],
      ['chair', 'around', 1],
      ['armchair', 'wall', { opt: 1 }],
      ['rug', 'center', { opt: 1 }],
    ],
  ],
  library: [
    'Библиотека',
    'wood',
    [
      ['bookshelf', 'wall'],
      ['bookshelf', 'wall'],
      ['bookshelf', 'wall'],
      ['bookshelf', 'wall'],
      ['table', 'center'],
      ['chair', 'around', 4],
      ['armchair', 'corner', { opt: 1 }],
    ],
  ],
  tavern: [
    'Зал таверны',
    'wood',
    [
      ['counter', 'wall'],
      ['barrel', 'wall'],
      ['barrel', 'wall'],
      ['fireplace', 'wall', { outer: 1 }],
      ['round-table', 'grid'],
      ['stool', 'around', 3],
    ],
  ],
  barracks: [
    'Казарма',
    'wood',
    [
      ['bunk', 'wall'],
      ['bunk', 'wall'],
      ['bunk', 'wall'],
      ['bunk', 'wall'],
      ['chest', 'wall'],
      ['chest', 'wall'],
      ['rack', 'wall'],
      ['table', 'center'],
      ['bench', 'around', 2],
    ],
  ],
  smithy: [
    'Кузница',
    'stone',
    [
      ['workbench', 'wall'],
      ['rack', 'wall'],
      ['stove', 'wall', { outer: 1 }],
      ['barrel', 'corner'],
      ['anvil', 'center'],
    ],
  ],
  temple: [
    'Храм',
    'tiles',
    [
      ['altar', 'head'],
      ['bench', 'rows'],
    ],
  ],
  throne: [
    'Тронный зал',
    'ornate',
    [
      ['throne', 'head'],
      ['rug', 'center'],
      ['fireplace', 'wall', { opt: 1 }],
    ],
  ],
  // комнаты подземелья
  greathall: [
    'Большой зал',
    'stone',
    [
      ['fireplace', 'wall', { outer: 1 }],
      ['table', 'grid'],
      ['bench', 'around', 2],
      ['barrel', 'corner'],
      ['barrel', 'corner', { opt: 1 }],
      ['chest', 'wall', { opt: 1 }],
    ],
  ],
  guard: [
    'Караулка',
    'stone',
    [
      ['table', 'center'],
      ['bench', 'around', 2],
      ['rack', 'wall'],
      ['rack', 'wall', { opt: 1 }],
      ['bunk', 'wall', { opt: 1 }],
      ['chest', 'wall', { opt: 1 }],
      ['barrel', 'corner'],
    ],
  ],
  armory: [
    'Оружейная',
    'stone',
    [
      ['rack', 'wall'],
      ['rack', 'wall'],
      ['rack', 'wall'],
      ['workbench', 'wall'],
      ['chest', 'wall'],
      ['anvil', 'center', { opt: 1 }],
    ],
  ],
  prison: [
    'Темница',
    'stone',
    [
      ['bunk', 'wall'],
      ['bunk', 'wall'],
      ['bench', 'wall', { opt: 1 }],
      ['sack', 'corner'],
      ['barrel', 'corner', { opt: 1 }],
      ['rubble', 'corner', { opt: 1 }],
    ],
  ],
  treasury: [
    'Сокровищница',
    'ornate',
    [
      ['chest', 'wall'],
      ['chest', 'wall'],
      ['chest', 'wall'],
      ['chest', 'corner'],
      ['crate', 'corner', { opt: 1 }],
      ['rug', 'center'],
    ],
  ],
  lab: [
    'Лаборатория',
    'stone',
    [
      ['workbench', 'wall'],
      ['workbench', 'wall'],
      ['bookshelf', 'wall'],
      ['cauldron', 'wall', { opt: 1 }],
      ['table', 'center'],
      ['stool', 'around', 2],
      ['barrel', 'corner', { opt: 1 }],
    ],
  ],
  crypt: [
    'Склеп',
    'stone',
    [
      ['altar', 'head', { opt: 1 }],
      ['chest', 'wall', { opt: 1 }],
      ['rubble', 'corner', { opt: 1 }],
    ],
  ],
  ossuary: [
    'Костница',
    'dirt',
    [
      ['rubble', 'corner', { mat: 'bones' }],
      ['rubble', 'corner', { mat: 'bones' }],
      ['rubble', 'corner', { mat: 'bones', opt: 1 }],
      ['crate', 'wall', { opt: 1 }],
    ],
  ],
  lair: [
    'Логово',
    'dirt',
    [
      ['rubble', 'corner', { mat: 'bones' }],
      ['rubble', 'corner'],
      ['light-firepit', 'center', { opt: 1 }],
      ['sack', 'wall', { opt: 1 }],
      ['chest', 'wall', { opt: 1 }],
    ],
  ],
  mine: [
    'Выработка',
    'dirt',
    [
      ['crate', 'corner'],
      ['barrel', 'corner'],
      ['rubble', 'corner', { mat: 'mine' }],
      ['rubble', 'corner', { mat: 'mine', opt: 1 }],
      ['workbench', 'wall', { opt: 1 }],
      ['anvil', 'center', { opt: 1 }],
    ],
  ],
  sewer: [
    'Сток',
    'stone',
    [
      ['rubble', 'corner'],
      ['barrel', 'corner', { opt: 1 }],
      ['crate', 'wall', { opt: 1 }],
    ],
  ],
  bridge: [
    'Рубка',
    'metal',
    [
      ['console', 'head'],
      ['terminal', 'wall'],
      ['terminal', 'wall'],
      ['locker', 'wall'],
      ['chair', 'center'],
    ],
  ],
  quarters: [
    'Каюта',
    'metal',
    [
      ['capsule', 'wall'],
      ['locker', 'wall'],
      ['terminal', 'wall', { opt: 1 }],
    ],
  ],
};
// дома: комнаты по убыванию площади; самая маленькая — уборная
const HOUSES = {
  house: ['Дом', ['hall', 'kitchen', 'bedroom', 'bedroom', 'storage', 'study'], 'privy'],
  tavern: ['Таверна', ['tavern', 'kitchen', 'bedroom', 'bedroom', 'storage', 'bedroom'], 'privy'],
  manor: ['Усадьба', ['hall', 'library', 'kitchen', 'bedroom', 'bedroom', 'study', 'bedroom', 'storage'], 'privy'],
  barracks: ['Казарма', ['barracks', 'barracks', 'kitchen', 'storage', 'smithy'], 'privy'],
  ship: ['Корабль будущего', ['bridge', 'quarters', 'quarters', 'storage', 'quarters'], 'privy'],
};
function rng(seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  s = s || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}
// обставить комнату: rect [x0, y0, x1, y1] в точках карты, c — клетка, doors — точки дверей, outer — стороны на внешней стене
function furnishRoom(type, rect, c, opt = {}) {
  const T = TYPES[type];
  if (!T) return [];
  const R = rng(opt.seed || Math.random()),
    [x0, y0, x1, y1] = rect,
    m = c * 0.08,
    busy = [],
    out = [],
    style = opt.style || 'wood',
    outer = opt.outer || { top: 1, right: 1, bottom: 1, left: 1 };
  // проходы перед дверями
  for (const d of opt.doors || []) busy.push([d.x - c * 0.9, d.y - c * 0.9, d.x + c * 0.9, d.y + c * 0.9, 'door']);
  // занятые места снаружи: колонны, саркофаги, предметы соседних частей комнаты
  for (const q of opt.busy || []) busy.push(q);
  // мелочь (бочки, ящики, мешки, обломки, табуреты) лежит с небольшим наклоном, не кратным 90°; мебель стоит строго по стенам
  const CLUTTER = new Set(['barrel', 'crate', 'sack', 'rubble', 'stool', 'washtub', 'cauldron']);
  let curMat = '';
  const fits = (a, b, w, h) =>
    a >= x0 + m &&
    b >= y0 + m &&
    a + w <= x1 - m &&
    b + h <= y1 - m &&
    (!opt.inside || opt.inside(a, b, w, h)) &&
    !busy.some(q => a < q[2] && a + w > q[0] && b < q[3] && b + h > q[1]);
  const size = (id, face) => {
    const P = Props.propOf(id);
    if (!P) return null;
    const rot = face === 90 || face === 270;
    return [(rot ? P[2][1] : P[2][0]) * c, (rot ? P[2][0] : P[2][1]) * c];
  };
  const put = (id, a, b, face, extra = {}) => {
    const [w, h] = size(id, face);
    busy.push([a - c * 0.05, b - c * 0.05, a + w + c * 0.05, b + h + c * 0.05, id]);
    const S = Math.max(...Props.propOf(id)[2]) * c,
      t = Props.make(id, a + w / 2 - S / 2, b + h / 2 - S / 2, { mat: curMat || style, face });
    if (!t) return null;
    if (CLUTTER.has(id)) t.jit = Math.round((R() - 0.5) * (extra.side ? 14 : 30));
    Object.assign(t, extra);
    out.push(t);
    return { t, a, b, w, h, face };
  };
  const snap = v => Math.round(v / (c / 4)) * (c / 4);
  // спина предмета у стены должна упираться в настоящую стену (за краем прямоугольника — не пол): у креста, Г-образной и круглой комнаты
  // край части комнаты бывает проходом внутри комнаты
  const backWall = (s, a, b, w, h) => {
    if (!opt.floorAt) return true;
    const d = c * 0.3,
      P =
        s === 'top'
          ? [0.2, 0.5, 0.8].map(k => [a + w * k, b - d])
          : s === 'bottom'
            ? [0.2, 0.5, 0.8].map(k => [a + w * k, b + h + d])
            : s === 'left'
              ? [0.2, 0.5, 0.8].map(k => [a - d, b + h * k])
              : [0.2, 0.5, 0.8].map(k => [a + w + d, b + h * k]);
    return P.every(([x, y]) => !opt.floorAt(x, y));
  };
  let lastCenter = null,
    lastBed = null;
  const tryWall = (id, outerOnly) => {
    const sides = ['top', 'right', 'bottom', 'left'].filter(s => !outerOnly || outer[s]).sort(() => R() - 0.5);
    for (const s of sides) {
      const face = SIDE_FACE[s],
        sz = size(id, face);
      if (!sz) return null;
      const [w, h] = sz,
        along = s === 'top' || s === 'bottom' ? [x0 + m, x1 - m - w] : [y0 + m, y1 - m - h];
      if (along[1] < along[0]) continue;
      const n = Math.max(1, Math.floor((along[1] - along[0]) / (c / 4))),
        start = Math.floor(R() * (n + 1));
      for (let k = 0; k <= n; k++) {
        const v = snap(along[0] + (((start + k) % (n + 1)) * (along[1] - along[0])) / Math.max(1, n)),
          a = s === 'left' ? x0 + m : s === 'right' ? x1 - m - w : v,
          b = s === 'top' ? y0 + m : s === 'bottom' ? y1 - m - h : v;
        if (fits(a, b, w, h) && backWall(s, a, b, w, h)) return put(id, a, b, face, { side: s });
      }
    }
    return null;
  };
  for (const [id, rule, arg] of T[2]) {
    const o = typeof arg === 'object' ? arg : {},
      n = typeof arg === 'number' ? arg : 1;
    if (!Props.propOf(id)) continue;
    if (o.opt && R() < 0.4) continue;
    curMat = o.mat || '';
    if (rule === 'wall') {
      const r = (o.outer && tryWall(id, true)) || tryWall(id, false);
      if (id === 'bed' || id === 'bunk') lastBed = r;
    } else if (rule === 'corner') {
      const [w, h] = size(id, 0),
        C = [
          [x0 + m, y0 + m, 0],
          [x1 - m - w, y0 + m, 0],
          [x0 + m, y1 - m - h, 180],
          [x1 - m - w, y1 - m - h, 180],
        ].sort(() => R() - 0.5);
      for (const [a, b, f] of C)
        if (fits(a, b, w, h)) {
          put(id, a, b, f);
          break;
        }
    } else if (rule === 'center' || rule === 'head') {
      const face = rule === 'head' ? 0 : x1 - x0 >= y1 - y0 ? 0 : 90,
        [w, h] = size(id, face),
        cx = (x0 + x1) / 2,
        cy = rule === 'head' ? y0 + m + c * 0.6 + h / 2 : (y0 + y1) / 2;
      // ковер — под столом: на слое карты и без занятого места
      if (id === 'rug') {
        const a = snap(cx - w / 2),
          b = snap(cy - h / 2);
        if (a >= x0 + m && b >= y0 + m && a + w <= x1 - m && b + h <= y1 - m) {
          const S = Math.max(...Props.propOf(id)[2]) * c,
            t = Props.make(id, a + w / 2 - S / 2, b + h / 2 - S / 2, { mat: style, face });
          if (t) out.unshift(t);
        }
        continue;
      }
      if (rule === 'head' && opt.floorAt && !backWall('top', cx - w / 2, y0 + m + c * 0.6, w, h)) continue;
      for (let k = 0; k < 24; k++) {
        const dx = k ? (R() - 0.5) * (x1 - x0) * 0.5 : 0,
          dy = k ? (R() - 0.5) * (y1 - y0) * 0.5 : 0,
          a = snap(cx - w / 2 + dx),
          b = snap(cy - h / 2 + dy);
        // вокруг места в центре — запас на стулья
        const pad = c * 0.6;
        if (fits(a - pad, b - pad, w + 2 * pad, h + 2 * pad)) {
          lastCenter = put(id, a, b, face);
          break;
        }
      }
    } else if (rule === 'grid') {
      // столы рядами с проходами по 2 клетки
      const [w, h] = size(id, 0),
        stepX = w + c * 1.6,
        stepY = h + c * 1.6;
      lastCenter = [];
      for (let b = y0 + m + c * 1.2; b + h <= y1 - m - c * 0.8; b += stepY)
        for (let a = x0 + m + c * 1.2; a + w <= x1 - m - c * 0.8; a += stepX) {
          if (fits(a - c * 0.5, b - c * 0.5, w + c, h + c)) lastCenter.push(put(id, snap(a), snap(b), 0));
        }
      // сетка не поместилась — хотя бы один стол посередине
      if (!lastCenter.length) {
        const a = snap((x0 + x1) / 2 - w / 2),
          b = snap((y0 + y1) / 2 - h / 2);
        if (fits(a, b, w, h)) lastCenter.push(put(id, a, b, 0));
      }
    } else if (rule === 'rows') {
      // ряды лавок лицом к «голове» комнаты (к верхней стене)
      const [w, h] = size(id, 180);
      for (let b = y0 + m + c * 2.5; b + h <= y1 - m - c * 0.5; b += h + c * 0.9)
        for (const a of [x0 + m + c * 0.5, x1 - m - c * 0.5 - w]) if (fits(a, b, w, h)) put(id, snap(a), snap(b), 180);
    } else if (rule === 'around') {
      // стулья вокруг стола (последнего поставленного в центре или каждого стола сетки) лицом к нему
      const L = Array.isArray(lastCenter) ? lastCenter.filter(Boolean) : lastCenter ? [lastCenter] : [];
      for (const tb of L) {
        const [cw, ch] = size(id, 0),
          // место и поворот: над столом — лицом вниз (0), под столом — вверх (180), слева — вправо (270), справа — влево (90)
          spots = [
            [tb.a + tb.w / 2 - cw / 2, tb.b - ch - c * 0.05, 0],
            [tb.a + tb.w / 2 - cw / 2, tb.b + tb.h + c * 0.05, 180],
            [tb.a - cw - c * 0.05, tb.b + tb.h / 2 - ch / 2, 270],
            [tb.a + tb.w + c * 0.05, tb.b + tb.h / 2 - ch / 2, 90],
          ];
        // длинный стол: по два стула вдоль длинных сторон
        if (tb.w >= c * 1.8)
          spots.splice(
            0,
            2,
            [tb.a + tb.w * 0.25 - cw / 2, tb.b - ch - c * 0.05, 0],
            [tb.a + tb.w * 0.75 - cw / 2, tb.b + tb.h + c * 0.05, 180],
            [tb.a + tb.w * 0.75 - cw / 2, tb.b - ch - c * 0.05, 0],
            [tb.a + tb.w * 0.25 - cw / 2, tb.b + tb.h + c * 0.05, 180]
          );
        let k = 0;
        for (const [a, b, f] of spots) {
          if (k >= n) break;
          if (fits(a, b, cw, ch)) {
            put(id, a, b, f);
            k++;
          }
        }
      }
    } else if (rule === 'beside' && lastBed) {
      // тумба у изголовья кровати, у той же стены
      const B = lastBed,
        [w, h] = size(id, B.face),
        s = B.side,
        spots =
          s === 'top' || s === 'bottom'
            ? [
                [B.a - w - c * 0.05, s === 'top' ? B.b : B.b + B.h - h],
                [B.a + B.w + c * 0.05, s === 'top' ? B.b : B.b + B.h - h],
              ]
            : [
                [s === 'left' ? B.a : B.a + B.w - w, B.b - h - c * 0.05],
                [s === 'left' ? B.a : B.a + B.w - w, B.b + B.h + c * 0.05],
              ];
      for (const [a, b] of spots.sort(() => R() - 0.5))
        if (fits(a, b, w, h)) {
          put(id, a, b, B.face);
          break;
        }
    }
  }
  return out;
}
// дом: rect — внешний контур; возвращает { walls, doors, drawings, tokens, rooms }
function buildHouse(kind, rect, c, opt = {}) {
  const H = HOUSES[kind] || HOUSES.house,
    R = rng(opt.seed || Math.random()),
    q = v => Math.round(v / c) * c,
    [X0, Y0, X1, Y1] = [q(rect[0]), q(rect[1]), q(rect[2]), q(rect[3])],
    leaves = [],
    splits = [];
  const want = Math.max(2, Math.min(H[1].length + 1, Math.round(((X1 - X0) * (Y1 - Y0)) / (c * c * 16))));
  // деление прямоугольника: по длинной стороне, пока комнат меньше нужного и куски не меньше 3 клеток
  const split = (r, depth) => {
    const [a, b, cc, d] = r,
      w = (cc - a) / c,
      h = (d - b) / c;
    if (leaves.length + 1 >= want || (w < 6 && h < 6) || depth > 6) return leaves.push(r);
    const vert = w > h ? true : w < h ? false : R() < 0.5,
      len = vert ? w : h;
    if (len < 6) return leaves.push(r);
    // первый разрез отделяет главную комнату (зал, гостиную) — около 45 % площади, дальше она не делится
    const main = depth === 0 && want > 3 && len >= 8,
      at = main ? Math.max(4, Math.round(len * 0.45)) : 3 + Math.floor(R() * (len - 5)),
      p = (vert ? a : b) + at * c;
    const A = vert ? [a, b, p, d] : [a, b, cc, p],
      B = vert ? [p, b, cc, d] : [a, p, cc, d];
    splits.push({ vert, p, from: vert ? b : a, to: vert ? d : cc });
    if (main) leaves.push(A);
    else split(A, depth + 1);
    split(B, depth + 1);
  };
  split([X0, Y0, X1, Y1], 0);
  const mat = opt.wall || 'wood',
    walls = [],
    doors = [];
  const seg = (x1, y1, x2, y2, door) => walls.push({ id: uid(), x1, y1, x2, y2, mat, ...(door ? { door: true } : {}) });
  // стена с дверью шириной в клетку в точке t (по длине)
  const wallWithDoor = (vert, p, from, to, at) => {
    const dA = at,
      dB = at + c;
    if (vert) {
      if (dA > from) seg(p, from, p, dA);
      seg(p, dA, p, dB, true);
      if (dB < to) seg(p, dB, p, to);
      doors.push({ x: p, y: dA + c / 2 });
    } else {
      if (dA > from) seg(from, p, dA, p);
      seg(dA, p, dB, p, true);
      if (dB < to) seg(dB, p, to, p);
      doors.push({ x: dA + c / 2, y: p });
    }
  };
  // внутренние стены: дверь там, где по обе стороны есть комната (не у самых концов)
  for (const s of splits) {
    const len = (s.to - s.from) / c,
      at = s.from + (1 + Math.floor(R() * Math.max(1, len - 2))) * c;
    wallWithDoor(s.vert, s.p, s.from, s.to, at);
  }
  // внешние стены; входная дверь — в нижней стене, у самой большой комнаты
  const rooms = leaves.map(r => ({ rect: r, area: (r[2] - r[0]) * (r[3] - r[1]) })).sort((a, b) => b.area - a.area);
  const front = rooms.find(r => r.rect[3] === Y1) || rooms[0],
    fx = q((front.rect[0] + front.rect[2]) / 2 - c / 2);
  wallWithDoor(false, Y1, X0, X1, Math.max(X0 + c, Math.min(X1 - 2 * c, fx)));
  seg(X0, Y0, X1, Y0);
  seg(X0, Y0, X0, Y1);
  seg(X1, Y0, X1, Y1);
  // типы комнат: самая маленькая — уборная, остальные по списку дома
  const list = [...H[1]],
    types = rooms.map(() => '');
  if (rooms.length > 2) types[rooms.length - 1] = H[2];
  for (let i = 0; i < rooms.length; i++) if (!types[i]) types[i] = list.shift() || 'storage';
  const tokens = [],
    drawings = [];
  rooms.forEach((r, i) => {
    const [a, b, cc, d] = r.rect,
      near = doors.filter(p => p.x >= a - 1 && p.x <= cc + 1 && p.y >= b - 1 && p.y <= d + 1),
      outer = { top: b === Y0, bottom: d === Y1, left: a === X0, right: cc === X1 },
      T = TYPES[types[i]];
    r.type = types[i];
    drawings.push({
      id: uid(),
      type: 'rect',
      pts: [
        [a, b],
        [cc, d],
      ],
      color: '#2a3a44',
      width: 1,
      fill: true,
      pat: T ? T[1] : 'wood',
      name: T ? T[0] : '',
    });
    tokens.push(
      ...furnishRoom(types[i], [a + c * 0.12, b + c * 0.12, cc - c * 0.12, d - c * 0.12], c, {
        style: opt.style,
        doors: near,
        outer,
        seed: (opt.seed || '') + ':' + i,
      })
    );
  });
  return { walls, doors, drawings, tokens, rooms };
}
const HouseGen = { TYPES, HOUSES, furnishRoom, buildHouse };
reg({ HouseGen: () => HouseGen });
export { HouseGen };
