import { snapTok } from './grid-snap.js';
// Стол: путь токена по клеткам в обход стен (поиск A*). Используют патрули (table-patrol.js).
// Точки — середина токена. Проход между клетками закрыт, если прямую между их серединами пересекает стена или закрытая
// дверь (то же правило, что при перетаскивании персонажа); наискосок мимо угла стены не ходят.
// VTT Workshop © Sardor Isakhodjaev
const SQ = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
// соседние клетки: сдвиги в точках сцены
function near(g) {
  const s = Number(g.size) || 70;
  if (g.type !== 'hex') return SQ.map(([x, y]) => [x * s, y * s]);
  const h = (1.5 * s) / Math.sqrt(3);
  return [
    [s, 0],
    [-s, 0],
    [s / 2, h],
    [-s / 2, h],
    [s / 2, -h],
    [-s / 2, -h],
  ];
}
// середина токена размера size после привязки к сетке
function snapMid(g, size, x, y) {
  const q = ((Number(size) || 1) * (Number(g.size) || 70)) / 2,
    p = snapTok(g, size, x - q, y - q, false);
  return [p[0] + q, p[1] + q];
}
// куча по полю f: из длинного списка клеток каждый раз нужна ближайшая
function heap() {
  const a = [];
  return {
    get n() {
      return a.length;
    },
    put(x) {
      let i = a.push(x) - 1;
      for (let p; i && a[(p = (i - 1) >> 1)].f > x.f; i = p) [a[i], a[p]] = [a[p], x];
    },
    take() {
      const r = a[0],
        x = a.pop();
      if (a.length) {
        a[0] = x;
        for (let i = 0; ;) {
          let k = 2 * i + 1;
          if (k >= a.length) break;
          if (k + 1 < a.length && a[k + 1].f < a[k].f) k++;
          if (a[k].f >= x.f) break;
          [a[i], a[k]] = [a[k], x];
          i = k;
        }
      }
      return r;
    },
  };
}
// отрезок от a к b пересекает препятствие; cast — луч из table-vision.js, S — отрезки стен; ext — и стена не дальше ext за
// точкой b: на гексах стена часто идет ровно через середины клеток, и такая клетка закрыта
function hits(cast, S, a, b, ext = -1) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    q = cast(a[0], a[1], dx, dy, S);
  return !!q && Math.hypot(q[0] - a[0], q[1] - a[1]) < Math.hypot(dx, dy) + ext;
}
/* Путь [[x, y], …] без начальной точки; [] — уже на месте; null — пути нет.
   o: { sc, size, cast, S — стены, from, to, busy(x, y) — клетка занята, max — сколько клеток просмотреть } */
function findPath(o) {
  const g = o.sc.grid,
    key = p => Math.round(p[0]) + ',' + Math.round(p[1]),
    A = snapMid(g, o.size, ...o.from),
    B = snapMid(g, o.size, ...o.to),
    kb = key(B),
    N = near(g),
    diag = g.type !== 'hex',
    s = Number(g.size) || 70,
    dist = p => Math.hypot(p[0] - B[0], p[1] - B[1]),
    done = new Set(),
    best = new Map([[key(A), 0]]),
    Q = heap(),
    out = p => p[0] < 0 || p[1] < 0 || p[0] > o.sc.w || p[1] > o.sc.h;
  Q.put({ p: A, g: 0, f: dist(A), prev: null });
  for (let n = 0; Q.n && n < (o.max || 6000);) {
    const c = Q.take(),
      k = key(c.p);
    if (done.has(k)) continue;
    done.add(k);
    n++;
    if (k === kb) {
      const L = [];
      for (let x = c; x.prev; x = x.prev) L.unshift(x.p);
      return L;
    }
    for (const [dx, dy] of N) {
      const p = snapMid(g, o.size, c.p[0] + dx, c.p[1] + dy),
        kp = key(p);
      if (done.has(kp) || out(p)) continue;
      if (o.busy && kp !== kb && o.busy(p[0], p[1])) continue;
      const w = c.g + Math.hypot(dx, dy) + (diag && dx && dy ? s * 0.001 : 0);
      if (w >= (best.get(kp) ?? Infinity) - 1e-6) continue;
      if (hits(o.cast, o.S, c.p, p, 2)) continue;
      if (diag && dx && dy) {
        const u = [c.p[0] + dx, c.p[1]],
          v = [c.p[0], c.p[1] + dy];
        if (hits(o.cast, o.S, c.p, u) || hits(o.cast, o.S, u, p) || hits(o.cast, o.S, c.p, v) || hits(o.cast, o.S, v, p)) continue;
      }
      best.set(kp, w);
      Q.put({ p, g: w, f: w + dist(p), prev: c });
    }
  }
  return null;
}
export { findPath, hits, snapMid };
