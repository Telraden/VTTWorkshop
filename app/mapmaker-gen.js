// Картограф: генерация. Подземелье из комнат и коридоров, пещера клеточным автоматом, залы пещеры,
// река по высотам, путь по гексам, дрожание линии «от руки». Без DOM и без состояния редактора:
// на входе размеры и настройки, на выходе клетки сетки полуклеток (как в слое подземелья), двери и точки.
// Числа настроек подобраны на глаз для вида карты — это не правила игры.
// VTT Workshop © Sardor Isakhodjaev

// повторяемый случайный ряд по строке-зерну: одно зерно — одна и та же карта
function rnd(seed) {
  let s = 7;
  for (const ch of String(seed)) s = (Math.imul(s, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    return ((s >>> 16) & 0x7fff) / 0x7fff;
  };
}
const pick = (R, a, b) => a + Math.floor(R() * (b - a + 1)); // целое от a до b

// ---------- сетка полуклеток ----------
// floor — пол, room — номер комнаты (−1: коридор или пусто). Одна клетка карты — 2×2 полуклетки.
function grid(W, H) {
  return { W, H, floor: new Uint8Array(W * H), room: new Int16Array(W * H).fill(-1) };
}
const inside = (G, i, j) => i >= 0 && j >= 0 && i < G.W && j < G.H;
const at = (G, i, j) => j * G.W + i;
const isFloor = (G, i, j) => inside(G, i, j) && G.floor[at(G, i, j)] === 1;
const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];
// квадрат n×n полуклеток пола; номер комнаты не меняется (коридор сквозь комнату остается комнатой)
function block(G, i, j, n) {
  for (let y = j; y < j + n; y++) for (let x = i; x < i + n; x++) if (inside(G, x, y)) G.floor[at(G, x, y)] = 1;
}
function cellsOf(G) {
  const out = [];
  for (let j = 0; j < G.H; j++) for (let i = 0; i < G.W; i++) if (G.floor[at(G, i, j)]) out.push([i, j]);
  return out;
}

// ---------- подземелье: комнаты ----------
const ROOM_SIDE = { tight: [3, 5], normal: [4, 8], wide: [6, 11] }; // сторона комнаты, клеток
const ROOM_FILL = { few: 0.2, mid: 0.32, many: 0.44 }; // доля площади под комнатами
const GAP = { short: 1, normal: 3, long: 6 }; // промежуток между комнатами — от него длина коридоров
const DOOR_P = { none: 0, few: 0.3, mid: 0.6, many: 0.9 }; // доля проходов с дверью

// размеры комнат смешиваются: маленькие кельи, средние комнаты и большие залы (веса по настройке «Комнаты»)
const SIZE_MIX = { tight: [0.55, 0.38, 0.07], normal: [0.3, 0.45, 0.25], wide: [0.12, 0.38, 0.5] };
const SIZE_CLASS = [
  [3, 4],
  [5, 7],
  [8, 11],
];
const fitsShape = (shape, rw, rh) =>
  shape === 'hall' ? rw >= 7 && rh >= 5 : shape === 'cross' || shape === 'ell' ? rw >= 5 && rh >= 5 : true;
// комнаты-прямоугольники в клетках, не ближе промежутка друг к другу.
// hub — первая комната большая, ближе к середине (центральный зал), остальные вокруг нее
function placeRooms(o, w, h, R) {
  const mix = SIZE_MIX[o.rsize] || SIZE_MIX.normal,
    [a, b] = ROOM_SIDE[o.rsize] || ROOM_SIDE.normal,
    gap = GAP[o.clen] ?? GAP.normal,
    want = Math.max(2, Math.round((w * h * (ROOM_FILL[o.rooms] ?? ROOM_FILL.mid)) / ((a + b) / 2) ** 2)),
    shapes = o.shapes && o.shapes.length ? o.shapes : ['square'],
    out = [];
  const shapeFor = (rw, rh) => {
    const ok = shapes.filter(sh => fitsShape(sh, rw, rh));
    return ok.length ? ok[Math.floor(R() * ok.length)] : 'square';
  };
  const free = (x, y, rw, rh, g) => !out.some(r => x < r.x + r.w + g && r.x < x + rw + g && y < r.y + r.h + g && r.y < y + rh + g);
  const sideOf = () => {
    const t = R(),
      cls = t < mix[0] ? 0 : t < mix[0] + mix[1] ? 1 : 2;
    return pick(R, SIZE_CLASS[cls][0], SIZE_CLASS[cls][1]);
  };
  // центральный зал
  if (o.hub && w >= 22 && h >= 16) {
    const rw = Math.max(9, Math.min(15, Math.round(w * 0.3))),
      rh = Math.max(7, Math.min(11, Math.round(h * 0.32))),
      x = Math.round((w - rw) / 2) + pick(R, -2, 2),
      y = Math.round((h - rh) / 2) + pick(R, -1, 1);
    out.push({ x, y, w: rw, h: rh, shape: shapes.includes('hall') || !shapes.length ? 'hall' : shapeFor(rw, rh), hub: true });
  }
  // если места мало (малое подземелье, просторные комнаты, длинные коридоры), вторая комната ищется с промежутком в клетку
  for (const [g, n] of [
    [gap, want],
    [1, 2],
  ])
    for (let k = 0; k < want * 90 && out.length < n; k++) {
      const rw = Math.min(sideOf(), w - 3),
        rh = Math.min(sideOf(), h - 3);
      if (rw > w - 2 || rh > h - 2 || rw < 3 || rh < 3) continue;
      // слишком вытянутые комнаты (1:4 и уже) — ленты без смысла
      if (Math.max(rw, rh) > 2.6 * Math.min(rw, rh)) continue;
      const x = pick(R, 1, w - rw - 1),
        y = pick(R, 1, h - rh - 1);
      if (!free(x, y, rw, rh, g)) continue;
      out.push({ x, y, w: rw, h: rh, shape: shapeFor(rw, rh) });
    }
  // у каждой Г-образной комнаты — свой срезанный угол (0–3 по часовой с верхнего левого)
  for (const r of out) if (r.shape === 'ell') r.cut = Math.floor(R() * 4);
  return out;
}
// комната на сетке: прямоугольная, круглая (овал по полуклеткам), неровная (срезанные углы), крестом, Г-образная
// или зал с колоннами (прямоугольник; колонны — в genDungeon)
function carveRoom(G, r, id, R) {
  const x0 = r.x * 2,
    y0 = r.y * 2,
    W = r.w * 2,
    H = r.h * 2,
    cut = [0, 0, 0, 0];
  if (r.shape === 'rough')
    for (let k = 0; k < 4; k++) cut[k] = R() < 0.7 ? pick(R, 1, Math.max(1, Math.floor((Math.min(W, H) * 2) / 5))) : 0;
  const bw = Math.floor(W / 3) - (Math.floor(W / 3) % 2),
    bh = Math.floor(H / 3) - (Math.floor(H / 3) % 2);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (r.shape === 'round' && ((i + 0.5 - W / 2) / (W / 2)) ** 2 + ((j + 0.5 - H / 2) / (H / 2)) ** 2 > 1) continue;
      // крест: вырезаны четыре угла по трети стороны
      if (r.shape === 'cross' && (i < bw || i >= W - bw) && (j < bh || j >= H - bh)) continue;
      // Г-образная: срезан один угол на половину сторон (по четным полуклеткам — стена идет по линиям клеток)
      if (r.shape === 'ell') {
        const hx = W / 2 - ((W / 2) % 2),
          hy = H / 2 - ((H / 2) % 2),
          right = r.cut === 1 || r.cut === 2,
          low = r.cut === 2 || r.cut === 3;
        if ((right ? i >= W - hx : i < hx) && (low ? j >= H - hy : j < hy)) continue;
      }
      // срез угла — ступенька по диагонали: углы по часовой с верхнего левого
      const ci = i < W / 2 ? i : W - 1 - i,
        cj = j < H / 2 ? j : H - 1 - j,
        k = i < W / 2 ? (j < H / 2 ? 0 : 3) : j < H / 2 ? 1 : 2;
      if (ci + cj < cut[k]) continue;
      G.floor[at(G, x0 + i, y0 + j)] = 1;
      G.room[at(G, x0 + i, y0 + j)] = id;
    }
}
// колонны зала: ряды вдоль длинных сторон с отступом в клетку от стен, через клетку; у проходов не ставятся (убираются позже)
function pillarsOf(r) {
  if (r.shape !== 'hall') return [];
  // два ряда вдоль длинных сторон на клетку от стен: у стен остается место для мебели, середина зала свободна
  const out = [];
  for (const j of [r.y + 1, r.y + r.h - 2]) for (let i = r.x + 2; i <= r.x + r.w - 3; i += 2) out.push([i, j]);
  return out;
}

// ---------- подземелье: связи и коридоры ----------
// остов (минимальное дерево по расстоянию), затем лишние связи для развилок и петель
function links(C, o, R) {
  const n = C.length,
    d = (a, b) => Math.hypot(C[a][0] - C[b][0], C[a][1] - C[b][1]),
    E = [],
    inT = [0],
    has = (a, b) => E.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
  while (inT.length < n) {
    let best = null;
    for (const a of inT) for (let b = 0; b < n; b++) if (!inT.includes(b) && (!best || d(a, b) < best[2])) best = [a, b, d(a, b)];
    E.push([best[0], best[1]]);
    inT.push(best[1]);
  }
  const extra = Math.round(n * (o.loops !== '' && o.loops != null ? Number(o.loops) : { branch: 0.3, winding: 0.15 }[o.layout] || 0));
  for (let k = 0, tries = 0; k < extra && tries < n * 4; tries++) {
    const a = Math.floor(R() * n),
      near = [...Array(n).keys()].filter(b => b !== a && !has(a, b)).sort((p, q) => d(a, p) - d(a, q))[0];
    if (near === undefined) continue;
    E.push([a, near]);
    k++;
  }
  return E;
}
// коридор от a до b (клетки): углом или извилистый (отрезки в случайную сторону)
function carveHall(G, a, b, o, R, w, h) {
  const cw = o.cw === 2 ? 2 : 1,
    put = (x, y) => block(G, x * 2, y * 2, cw * 2),
    clampX = v => Math.max(1, Math.min(w - 1 - cw, v)),
    clampY = v => Math.max(1, Math.min(h - 1 - cw, v));
  let [x, y] = a;
  const goX = tx => {
      while (x !== tx) put((x += Math.sign(tx - x)), y);
    },
    goY = ty => {
      while (y !== ty) put(x, (y += Math.sign(ty - y)));
    };
  put(x, y);
  // извилистый: отрезки по 2–5 клеток к цели, иногда шаг в сторону
  for (let guard = 0; o.layout === 'winding' && guard < 200 && (x !== b[0] || y !== b[1]); guard++) {
    const dx = b[0] - x,
      dy = b[1] - y,
      side = R() < 0.3,
      mainX = Math.abs(dx) >= Math.abs(dy),
      byX = side ? !mainX : mainX,
      sgn = side ? (R() < 0.5 ? -1 : 1) : Math.sign(byX ? dx : dy),
      run = side ? pick(R, 1, 3) : Math.min(Math.abs(byX ? dx : dy), pick(R, 2, 5));
    for (let k = 0; k < run; k++) {
      if (byX) x = clampX(x + sgn);
      else y = clampY(y + sgn);
      put(x, y);
    }
  }
  // углом (и остаток извилистого): сначала по одной оси, потом по другой
  if (R() < 0.5) {
    goX(b[0]);
    goY(b[1]);
  } else {
    goY(b[1]);
    goX(b[0]);
  }
}
// тупики для развилок: короткий коридор из комнаты в никуда
function carveStubs(G, C, o, R, w, h) {
  const n = o.layout === 'branch' ? 1 + Math.floor(C.length / 4) : o.layout === 'winding' ? 1 : 0,
    len = (GAP[o.clen] ?? GAP.normal) + 3;
  for (let k = 0; k < n; k++) {
    const c = C[Math.floor(R() * C.length)],
      [dx, dy] = N4[Math.floor(R() * 4)];
    carveHall(
      G,
      c,
      [Math.max(1, Math.min(w - 3, c[0] + dx * len)), Math.max(1, Math.min(h - 3, c[1] + dy * len))],
      { ...o, layout: 'straight' },
      R,
      w,
      h
    );
  }
}
// неровные стены комнат: по краю добавляются и убираются полуклетки, но не у коридоров и не между комнатами
function roughRooms(G, lvl, R) {
  const nearHall = (i, j) => {
    for (let y = j - 2; y <= j + 2; y++) for (let x = i - 2; x <= i + 2; x++) if (isFloor(G, x, y) && G.room[at(G, x, y)] < 0) return true;
    return false;
  };
  for (let k = 0; k < lvl; k++) {
    const add = [],
      del = [];
    for (let j = 1; j < G.H - 1; j++)
      for (let i = 1; i < G.W - 1; i++) {
        if (nearHall(i, j)) continue;
        const ids = new Set(N8.map(([dx, dy]) => G.room[at(G, i + dx, j + dy)]).filter(v => v >= 0));
        if (!G.floor[at(G, i, j)] && ids.size === 1 && N4.some(([dx, dy]) => G.room[at(G, i + dx, j + dy)] >= 0) && R() < 0.35)
          add.push([i, j, [...ids][0]]);
        if (G.room[at(G, i, j)] >= 0 && N4.some(([dx, dy]) => !G.floor[at(G, i + dx, j + dy)]) && R() < 0.15) del.push([i, j]);
      }
    for (const [i, j, id] of add) {
      G.floor[at(G, i, j)] = 1;
      G.room[at(G, i, j)] = id;
    }
    for (const [i, j] of del) {
      G.floor[at(G, i, j)] = 0;
      G.room[at(G, i, j)] = -1;
    }
  }
}
// двери: ребра между комнатой и коридором собираются по прямым; ровный проход шириной в коридор получает дверь
// (на 2 клетки — двойную). Координаты двери — в полуклетках, на линии сетки.
function doorsOf(G, chance, cw, R) {
  const lines = new Map(),
    add = (key, pos) => (lines.get(key) || lines.set(key, []).get(key)).push(pos);
  for (let j = 0; j < G.H; j++)
    for (let i = 0; i < G.W; i++) {
      const r = G.room[at(G, i, j)];
      if (r < 0) continue;
      for (const [dx, dy] of N4) {
        const x = i + dx,
          y = j + dy;
        if (!isFloor(G, x, y) || G.room[at(G, x, y)] >= 0) continue;
        if (dx) add(`v|${dx > 0 ? i + 1 : i}|${r}`, j);
        else add(`h|${dy > 0 ? j + 1 : j}|${r}`, i);
      }
    }
  const out = [];
  for (const [key, list] of lines) {
    const [o, line] = key.split('|'),
      P = [...new Set(list)].sort((a, b) => a - b);
    for (let s = 0; s < P.length;) {
      let e = s;
      while (e + 1 < P.length && P[e + 1] === P[e] + 1) e++;
      if (e - s + 1 === cw * 2 && R() < chance)
        for (let k = 0; k < cw; k++) {
          const c = P[s] + 1 + 2 * k;
          out.push(o === 'v' ? { x: Number(line), y: c, v: true } : { x: c, y: Number(line), v: false });
        }
      s = e + 1;
    }
  }
  return out;
}
// подземелье w×h клеток. o: rooms (few|mid|many), rsize (tight|normal|wide), clen (short|normal|long), cw (1|2),
// layout (straight|branch|winding), doors (none|few|mid|many), shapes ['square','rough','round','cross','ell','hall'], rough 0–3,
// hub (центральный зал), loops (доля лишних связей: петли), seed.
// Возвращает клетки и двери в полуклетках, комнаты — в клетках (с формой, числом проходов deg, колоннами зала и якорем-клеткой пола).
function genDungeon(o) {
  const R = rnd(o.seed),
    { w, h } = o,
    G = grid(w * 2, h * 2),
    rooms = placeRooms(o, w, h, R);
  rooms.forEach((r, id) => carveRoom(G, r, id, R));
  // якорь комнаты — клетка, гарантированно лежащая на полу (у Г-образной центр может попасть в срез)
  const anchor = r => {
    let cx = Math.floor(r.x + r.w / 2),
      cy = Math.floor(r.y + r.h / 2);
    if (r.shape === 'ell') {
      cx += r.cut === 0 || r.cut === 3 ? Math.floor(r.w / 4) : -Math.floor(r.w / 4);
      cy += r.cut === 0 || r.cut === 1 ? Math.floor(r.h / 4) : -Math.floor(r.h / 4);
    }
    return [cx, cy];
  };
  const C = rooms.map(anchor);
  // связи: остов от зала (если есть) или от первой комнаты, затем петли
  const E = links(C, o, R);
  for (const [a, b] of E) carveHall(G, C[a], C[b], o, R, w, h);
  carveStubs(G, C, o, R, w, h);
  if (o.rough) roughRooms(G, Math.min(3, o.rough), R);
  joinParts(G); // неровные края могли оставить отдельные полуклетки
  const doors = doorsOf(G, DOOR_P[o.doors] ?? DOOR_P.mid, o.cw === 2 ? 2 : 1, R),
    deg = rooms.map(() => 0);
  for (const [a, b] of E) {
    deg[a]++;
    deg[b]++;
  }
  // колонны не ставятся у дверей (ближе клетки с половиной)
  const dc = doors.map(d => [d.x / 2, d.y / 2]);
  return {
    cells: cellsOf(G),
    doors,
    edges: E,
    rooms: rooms.map((r, k) => ({
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      round: r.shape === 'round',
      shape: r.shape,
      cut: r.cut,
      hub: !!r.hub,
      deg: deg[k],
      anchor: C[k],
      pillars: pillarsOf(r).filter(
        ([i, j]) => isFloor(G, i * 2, j * 2) && !dc.some(([dx, dy]) => Math.hypot(dx - (i + 0.5), dy - (j + 0.5)) < 1.6)
      ),
    })),
  };
}

// ---------- пещера ----------
// клеточный автомат по клеткам (стена, если вокруг 5 и больше стен), потом сглаживание по полуклеткам;
// остается самая большая полость, крупные отдельные соединяются с ней ходами
const OPEN = { few: 0.42, mid: 0.47, many: 0.52 };
function genCave(o) {
  const R = rnd(o.seed),
    { w, h } = o,
    rough = Math.min(3, o.rough || 0);
  let A = new Uint8Array(w * h);
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) A[j * w + i] = R() < (OPEN[o.rooms] ?? OPEN.mid) ? 1 : 0;
  for (let k = 0; k < 4; k++) A = automaton(A, w, h, 5);
  let G = grid(w * 2, h * 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (A[j * w + i]) block(G, i * 2, j * 2, 2);
  for (let k = 0; k < 2 - Math.min(2, rough); k++) G.floor = automaton(G.floor, G.W, G.H, 5);
  if (rough >= 2)
    for (let j = 1; j < G.H - 1; j++)
      for (let i = 1; i < G.W - 1; i++)
        if (N4.some(([dx, dy]) => G.floor[at(G, i + dx, j + dy)] !== G.floor[at(G, i, j)]) && R() < 0.15 * (rough - 1))
          G.floor[at(G, i, j)] ^= 1;
  joinParts(G);
  return { cells: cellsOf(G), doors: [], rooms: chambers(G.floor, G.W, G.H) };
}
// шаг автомата: клетка становится стеной, если стен в квадрате 3×3 (с ней самой) не меньше порога; край — стена
function automaton(A, w, h, lim) {
  const B = new Uint8Array(w * h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      let walls = 0;
      for (let y = j - 1; y <= j + 1; y++) for (let x = i - 1; x <= i + 1; x++) walls += A[y * w + x] ? 0 : 1;
      B[j * w + i] = walls >= lim ? 0 : 1;
    }
  return B;
}
// связные куски пола (по 4 соседям): самый большой остается, мелкие убираются, крупные соединяются с ним ходом в клетку
// (сначала уборка, потом ходы: иначе уборка могла бы разрезать уже прорытый ход)
function joinParts(G) {
  const lab = new Int32Array(G.W * G.H).fill(-1),
    parts = [];
  for (let s = 0; s < lab.length; s++) {
    if (!G.floor[s] || lab[s] >= 0) continue;
    const P = [s];
    lab[s] = parts.length;
    for (let k = 0; k < P.length; k++) {
      const i = P[k] % G.W,
        j = (P[k] - i) / G.W;
      for (const [dx, dy] of N4)
        if (isFloor(G, i + dx, j + dy) && lab[at(G, i + dx, j + dy)] < 0) {
          lab[at(G, i + dx, j + dy)] = parts.length;
          P.push(at(G, i + dx, j + dy));
        }
    }
    parts.push(P);
  }
  if (!parts.length) return;
  const main = parts.reduce((a, b) => (b.length > a.length ? b : a)),
    xy = s => [s % G.W, Math.floor(s / G.W)];
  for (const P of parts)
    if (P.length < 16 && P !== main)
      for (const s of P) {
        G.floor[s] = 0;
        G.room[s] = -1;
      }
  for (const P of parts) {
    if (P === main || P.length < 16) continue;
    const a = xy(P[Math.floor(P.length / 2)]),
      b = xy(main.reduce((best, s) => (dist2(xy(s), a) < dist2(xy(best), a) ? s : best)));
    let [x, y] = a;
    while (x !== b[0]) block(G, (x += Math.sign(b[0] - x)), y, 2);
    while (y !== b[1]) block(G, x, (y += Math.sign(b[1] - y)), 2);
  }
}
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
// залы: точки дальше всего от стен (расстояние по 8 соседям), круги залов не перекрываются
function chambers(floor, W, H, min = 3) {
  const D = new Int16Array(W * H).fill(-1),
    Q = [];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (!floor[j * W + i]) continue;
      const edge = N8.some(([dx, dy]) => {
        const x = i + dx,
          y = j + dy;
        return x < 0 || y < 0 || x >= W || y >= H || !floor[y * W + x];
      });
      if (edge) {
        D[j * W + i] = 1;
        Q.push(j * W + i);
      }
    }
  for (let k = 0; k < Q.length; k++) {
    const i = Q[k] % W,
      j = (Q[k] - i) / W;
    for (const [dx, dy] of N8) {
      const x = i + dx,
        y = j + dy;
      if (x < 0 || y < 0 || x >= W || y >= H || !floor[y * W + x] || D[y * W + x] >= 0) continue;
      D[y * W + x] = D[Q[k]] + 1;
      Q.push(y * W + x);
    }
  }
  const order = Q.filter(s => D[s] >= min).sort((a, b) => D[b] - D[a] || a - b),
    out = [];
  for (const s of order) {
    const i = s % W,
      j = (s - i) / W;
    if (out.every(p => Math.hypot(p.i - i, p.j - j) >= p.d + D[s])) out.push({ i, j, d: D[s] });
    if (out.length >= 40) break;
  }
  return out;
}

// ---------- река по высотам ----------
// lv(i, j) — уровень полуклетки (0–5). Из истока вода идет по своему уровню к ближайшему месту, где рядом ниже
// (обход в ширину по равнине), спускается и повторяет. Конец — край карты или низина, откуда ниже некуда.
function riverPath(lv, W, H, start, seed) {
  const R = rnd(seed),
    seen = new Uint8Array(W * H),
    path = [start],
    edge = ([i, j]) => i === 0 || j === 0 || i === W - 1 || j === H - 1;
  let cur = start;
  for (let guard = 0; guard < 12; guard++) {
    if (edge(cur)) return { path, end: 'edge' };
    const h = lv(...cur),
      from = new Map([[cur[1] * W + cur[0], -1]]),
      Q = [cur];
    let end = null,
      drop = null;
    for (let k = 0; k < Q.length && !end; k++) {
      const c = Q[k];
      seen[c[1] * W + c[0]] = 1;
      if (edge(c)) {
        end = c;
        break;
      }
      const nb = N8.map(d => [R(), d])
        .sort((a, b) => a[0] - b[0])
        .map(x => x[1]);
      for (const [dx, dy] of nb) {
        const n = [c[0] + dx, c[1] + dy],
          s = n[1] * W + n[0];
        if (n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H || seen[s] || from.has(s)) continue;
        const l = lv(...n);
        if (l < h) {
          end = c;
          drop = n;
          from.set(s, c[1] * W + c[0]);
          break;
        }
        if (l === h) {
          from.set(s, c[1] * W + c[0]);
          Q.push(n);
        }
      }
    }
    if (!end) return { path, end: 'basin' };
    const tail = [],
      last = drop || end;
    for (let s = last[1] * W + last[0]; s !== cur[1] * W + cur[0]; s = from.get(s)) tail.push([s % W, Math.floor(s / W)]);
    path.push(...tail.reverse());
    if (!drop) return { path, end: 'edge' };
    cur = drop;
  }
  return { path, end: 'basin' };
}

// ---------- гексы «острым верхом», как сетка карты региона: ширина гекса — клетка c ----------
// осевые координаты [q, r]; центр гекса [0, 0] — в точке (0, 0)
function hexAt(x, y, c) {
  const rad = c / Math.sqrt(3),
    q = ((Math.sqrt(3) / 3) * x - y / 3) / rad,
    r = ((2 / 3) * y) / rad;
  return hexRound(q, r);
}
function hexRound(q, r) {
  const s = -q - r;
  let rq = Math.round(q),
    rr = Math.round(r);
  const rs = Math.round(s),
    dq = Math.abs(rq - q),
    dr = Math.abs(rr - r),
    ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq + 0, rr + 0]; // + 0 убирает −0
}
const hexXY = ([q, r], c) => [c * (q + r / 2), (c / Math.sqrt(3)) * 1.5 * r];
const hexDist = (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[0] + a[1] - b[0] - b[1])) / 2;
// гексы на прямой от a до b (включая оба)
function hexLine(a, b) {
  const n = hexDist(a, b),
    out = [];
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0;
    out.push(hexRound(a[0] + (b[0] - a[0]) * t + 1e-6, a[1] + (b[1] - a[1]) * t + 1e-6));
  }
  return out;
}
// сколько гексов пройдено по ломаной (точки в пикселях карты)
function hexSteps(P, c) {
  let n = 0;
  for (let i = 1; i < P.length; i++) n += hexDist(hexAt(...P[i - 1], c), hexAt(...P[i], c));
  return n;
}

// ---------- линия «от руки» ----------
// ломаная делится на шаги около len, точки сдвигаются поперек на ±amp (повторяемо по зерну)
function wobble(P, amp, len, seed, closed) {
  if (P.length < 2 || !amp) return P;
  const R = rnd(seed),
    out = [],
    n = P.length,
    segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = P[i],
      b = P[(i + 1) % n],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = Math.hypot(dx, dy) || 1,
      k = Math.max(1, Math.round(L / len));
    for (let s = 0; s < k; s++) {
      const t = s / k,
        off = s ? (R() - 0.5) * 2 * amp : 0; // углы остаются на месте
      out.push([a[0] + dx * t - (dy / L) * off, a[1] + dy * t + (dx / L) * off]);
    }
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}

export { rnd, genDungeon, genCave, chambers, riverPath, hexAt, hexXY, hexLine, hexSteps, wobble };
