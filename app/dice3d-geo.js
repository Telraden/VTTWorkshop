// 3D-кубы: многогранники d4–d20, грани и числа на них, повороты симметрии и бросок по законам механики.
// Итог броска решает генератор приложения (util-dice.js). Здесь куб катится по своей механике (тяжесть, удары о стол и
// борта, трение), а когда он лег, модель поворачивается одним из поворотов симметрии многогранника так, чтобы сверху
// оказалось нужное число. Форма при таком повороте не меняется, поэтому каждый кадр полета остается тем же самым.
// Часть dice3d.js (ленивый модуль), без three.js: общая для 3D и запасного 2D-вида.
// VTT Workshop © Sardor Isakhodjaev
const PHI = (1 + Math.sqrt(5)) / 2;
const EPS = 1e-4;
// ---------- векторы и кватернионы (массивы [x, y, z] и [x, y, z, w]) ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qNorm = q => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
// повернуть вектор кватернионом
function qRot(q, v) {
  const [x, y, z, w] = q,
    ix = w * v[0] + y * v[2] - z * v[1],
    iy = w * v[1] + z * v[0] - x * v[2],
    iz = w * v[2] + x * v[1] - y * v[0],
    iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
// кратчайший поворот от единичного a к единичному b
function qFromTo(a, b) {
  const d = dot(a, b);
  if (d < -0.999999) {
    const ax = norm(Math.abs(a[0]) < 0.9 ? cross([1, 0, 0], a) : cross([0, 1, 0], a));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  return qNorm([c[0], c[1], c[2], 1 + d]);
}
function qSlerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) ((b = b.map(x => -x)), (d = -d));
  if (d > 0.9995) return qNorm(a.map((x, i) => x + (b[i] - x) * t));
  const th = Math.acos(d),
    s = Math.sin(th),
    ka = Math.sin((1 - t) * th) / s,
    kb = Math.sin(t * th) / s;
  return a.map((x, i) => x * ka + b[i] * kb);
}
// кватернион из матрицы поворота по столбцам c0, c1, c2
function qFromBasis(c0, c1, c2) {
  const m00 = c0[0],
    m10 = c0[1],
    m20 = c0[2],
    m01 = c1[0],
    m11 = c1[1],
    m21 = c1[2],
    m02 = c2[0],
    m12 = c2[1],
    m22 = c2[2],
    tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return qNorm(q);
}

// ---------- многогранники ----------
function rawVerts(n) {
  if (n === 4)
    return [
      [1, 1, 1],
      [-1, -1, 1],
      [-1, 1, -1],
      [1, -1, -1],
    ];
  if (n === 6) {
    const v = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    return v;
  }
  if (n === 8)
    return [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
  if (n === 10) {
    // пятиугольный трапецоэдр: вершины-полюса и кольцо из 10 вершин, через одну выше и ниже; высота полюса — из условия,
    // что каждая грань-«воздушный змей» плоская: h = e (1 + cos 36°) / (1 − cos 36°)
    const c = Math.cos(Math.PI / 5),
      e = 0.105,
      h = (e * (1 + c)) / (1 - c),
      v = [
        [0, h, 0],
        [0, -h, 0],
      ];
    for (let k = 0; k < 10; k++) v.push([Math.cos((k * Math.PI) / 5), k % 2 ? -e : e, Math.sin((k * Math.PI) / 5)]);
    return v;
  }
  if (n === 12) {
    const v = [],
      a = 1 / PHI;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) v.push([x, y, z]);
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        v.push([0, s * a, t * PHI]);
        v.push([s * a, t * PHI, 0]);
        v.push([s * PHI, 0, t * a]);
      }
    return v;
  }
  // 20
  const v = [];
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      v.push([0, s, t * PHI]);
      v.push([s, t * PHI, 0]);
      v.push([t * PHI, 0, s]);
    }
  return v;
}
// размер куба на столе: описанный радиус в долях общего (кубы на вид одной величины)
const SIZE = { 4: 1.25, 6: 0.95, 8: 1.05, 10: 1.05, 12: 1.05, 20: 1.1 };
// выпуклая оболочка перебором троек вершин: плоскость грани — та, по одну сторону которой все вершины
function hull(V) {
  const F = [];
  for (let i = 0; i < V.length; i++)
    for (let j = i + 1; j < V.length; j++)
      for (let k = j + 1; k < V.length; k++) {
        let n = cross(sub(V[j], V[i]), sub(V[k], V[i]));
        if (len(n) < EPS) continue;
        n = norm(n);
        let d = dot(n, V[i]),
          pos = 0,
          neg = 0;
        for (const p of V) {
          const s = dot(n, p) - d;
          if (s > EPS) pos++;
          else if (s < -EPS) neg++;
        }
        if (pos && neg) continue;
        if (pos) ((n = mul(n, -1)), (d = -d));
        if (F.some(f => dot(f.n, n) > 1 - EPS)) continue;
        const ids = V.map((p, q) => q).filter(q => Math.abs(dot(n, V[q]) - d) < 1e-3),
          c = mul(
            ids.reduce((s, q) => add(s, V[q]), [0, 0, 0]),
            1 / ids.length
          ),
          u = norm(sub(V[ids[0]], c)),
          w = cross(n, u);
        ids.sort((a, b) => {
          const pa = sub(V[a], c),
            pb = sub(V[b], c);
          return Math.atan2(dot(pa, w), dot(pa, u)) - Math.atan2(dot(pb, w), dot(pb, u));
        });
        F.push({ n, c, ids });
      }
  // порядок граней постоянный: сверху вниз, затем по кругу
  F.sort((a, b) => b.n[1] - a.n[1] || Math.atan2(a.n[2], a.n[0]) - Math.atan2(b.n[2], b.n[0]));
  return F;
}
// числа: у противоположных граней сумма n + 1, как у настоящих кубов; у d4 число — у вершины (читается верхняя)
function numbering(n, V, F) {
  if (n === 4) return V.map((p, i) => i + 1);
  const val = Array(F.length).fill(0);
  let v = 1;
  for (let i = 0; i < F.length; i++) {
    if (val[i]) continue;
    val[i] = v;
    const o = F.findIndex((f, j) => j !== i && dot(f.n, F[i].n) < -1 + 1e-3);
    if (o >= 0 && !val[o]) val[o] = n + 1 - v;
    v++;
  }
  return val;
}
const SOLIDS = {};
// многогранник n (4, 6, 8, 10, 12, 20): вершины V (описанный радиус SIZE), грани F, числа val, направления чисел dirs
function solid(n) {
  if (SOLIDS[n]) return SOLIDS[n];
  const raw = rawVerts(n),
    R = Math.max(...raw.map(len)),
    V = raw.map(p => mul(p, SIZE[n] / R)),
    F = hull(V),
    val = numbering(n, V, F),
    // направление «элемента» с числом: у d4 — на вершину, у остальных — нормаль грани
    dirs = n === 4 ? V.map(norm) : F.map(f => f.n);
  // радиус для столкновений кубов между собой и наименьшая высота центра над столом
  const r = SIZE[n] * (n === 4 ? 0.75 : 0.85);
  return (SOLIDS[n] = { n, V, F, val, dirs, r });
}
// поворот симметрии S: S(from) = to и множество вершин переходит само в себя (форма та же)
function symRot(S, from, to) {
  const { V } = S;
  const w0 = V.find(p => Math.abs(dot(norm(p), from)) < 0.98);
  const e2 = norm(sub(w0, mul(from, dot(w0, from)))),
    e3 = cross(from, e2),
    a0 = dot(w0, from),
    l0 = len(w0);
  // поворот как матрица: столбцы — образы осей x, y, z; базис «откуда» (from, e2, e3) переходит в (to, f2, f3)
  for (const w of V) {
    if (Math.abs(len(w) - l0) > 1e-3 || Math.abs(dot(w, to) - a0) > 1e-3) continue;
    const f2 = norm(sub(w, mul(to, dot(w, to)))),
      f3 = cross(to, f2);
    const M = v => {
      const a = v[0] * from[0] + v[1] * from[1] + v[2] * from[2],
        b = dot(v, e2),
        c = dot(v, e3);
      return add(add(mul(to, a), mul(f2, b)), mul(f3, c));
    };
    if (V.every(p => V.some(q => len(sub(M(p), q)) < 1e-3))) return qFromBasis(M([1, 0, 0]), M([0, 1, 0]), M([0, 0, 1]));
  }
  return [0, 0, 0, 1];
}

// ---------- бросок ----------
// list: [{n}], box: {W, D} — половины ширины и глубины стола (борта), rnd — случайность только для полета.
// Итог: кадры по 60 в секунду для каждого куба [x, y, z, qx, qy, qz, qw] и время, когда все легли
const G = -42,
  STEP = 1 / 120,
  MAXT = 4.2;
function simulate(list, box, rnd = Math.random) {
  const side = Math.floor(rnd() * 3), // слева, справа, снизу экрана
    W = box.W,
    D = box.D;
  const B = list.map((d, i) => {
    const S = solid(d.n),
      row = i % 6,
      col = Math.floor(i / 6),
      spread = (row - 2.5) * 2.4;
    let p, v;
    if (side === 2) {
      p = [spread + (rnd() - 0.5), 3 + rnd() * 2 + col, D * 0.9 - col * 0.5];
      v = [(rnd() - 0.5) * 8, 3 + rnd() * 4, -(11 + rnd() * 7) * Math.min(1.5, D / 8)];
    } else {
      const sg = side ? -1 : 1;
      p = [-sg * (W * 0.9 - col * 0.5), 3 + rnd() * 2 + col, spread * 0.7 + (rnd() - 0.5)];
      v = [sg * (12 + rnd() * 8) * Math.min(1.6, W / 12), 3 + rnd() * 4, (rnd() - 0.5) * 8];
    }
    return {
      S,
      p,
      v,
      q: qNorm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]),
      w: [(rnd() - 0.5) * 40, (rnd() - 0.5) * 40, (rnd() - 0.5) * 40],
      rest: 0,
      done: false,
      fr: [],
    };
  });
  const I = 0.38 * 1.0; // момент инерции шара единичной массы и радиуса ~1
  // удар вершины о плоскость (нормаль n, смещение d: точка x на плоскости при dot(n, x) = d)
  function plane(b, n, d, e, mu) {
    let deep = 0,
      hit = false;
    for (const v0 of b.S.V) {
      const r = qRot(b.q, v0),
        x = add(b.p, r),
        s = dot(n, x) - d;
      if (s >= 0) continue;
      hit = true;
      deep = Math.min(deep, s);
      const vp = add(b.v, cross(b.w, r)),
        vn = dot(vp, n);
      if (vn >= 0) continue;
      const rn = cross(r, n),
        j = (-(1 + e) * vn) / (1 + dot(rn, rn) / I);
      b.v = add(b.v, mul(n, j));
      b.w = add(b.w, mul(rn, j / I));
      // трение по касательной
      const vp2 = add(b.v, cross(b.w, r)),
        vt = sub(vp2, mul(n, dot(vp2, n))),
        lt = len(vt);
      if (lt > 1e-6) {
        const t = mul(vt, 1 / lt),
          rt = cross(r, t),
          jt = Math.min(mu * j, lt / (1 + dot(rt, rt) / I));
        b.v = sub(b.v, mul(t, jt));
        b.w = sub(b.w, mul(rt, jt / I));
      }
    }
    if (deep < 0) b.p = add(b.p, mul(n, -deep));
    return hit;
  }
  const walls = [
    [[1, 0, 0], -W],
    [[-1, 0, 0], -W],
    [[0, 0, 1], -D],
    [[0, 0, -1], -D],
  ];
  const steps = Math.round(MAXT / STEP);
  let t = 0;
  for (let s = 0; s < steps; s++) {
    for (const b of B) {
      if (b.done) continue;
      b.v[1] += G * STEP;
      b.p = add(b.p, mul(b.v, STEP));
      const wl = len(b.w);
      if (wl > 1e-6) {
        const h = 0.5 * STEP,
          dq = qMul([b.w[0] * h, b.w[1] * h, b.w[2] * h, 0], b.q);
        b.q = qNorm([b.q[0] + dq[0], b.q[1] + dq[1], b.q[2] + dq[2], b.q[3] + dq[3]]);
      }
      const floor = plane(b, [0, 1, 0], 0, 0.32, 0.45);
      for (const [n, d] of walls) plane(b, n, d, 0.45, 0.3);
      b.w = mul(b.w, floor ? 0.986 : 0.999);
      if (floor) b.v = [b.v[0] * 0.996, b.v[1], b.v[2] * 0.996];
      // лег: скорость мала долго
      b.rest = floor && len(b.v) < 0.35 && len(b.w) < 0.6 ? b.rest + 1 : 0;
      if (b.rest > 30 || s === steps - 1) b.done = true;
    }
    // кубы между собой — как шары
    for (let i = 0; i < B.length; i++)
      for (let j = i + 1; j < B.length; j++) {
        const a = B[i],
          c = B[j],
          dd = sub(a.p, c.p),
          L = len(dd),
          m = a.S.r + c.S.r;
        if (L >= m || L < 1e-6) continue;
        const n = mul(dd, 1 / L),
          ov = (m - L) / 2;
        a.p = add(a.p, mul(n, ov));
        c.p = sub(c.p, mul(n, ov));
        const vr = dot(sub(a.v, c.v), n);
        if (vr < 0) {
          const jj = (-(1 + 0.4) * vr) / 2;
          a.v = add(a.v, mul(n, jj));
          c.v = sub(c.v, mul(n, jj));
          if (a.done) ((a.done = false), (a.rest = 0));
          if (c.done) ((c.done = false), (c.rest = 0));
        }
      }
    if (s % 2 === 0) for (const b of B) b.fr.push([...b.p, ...b.q]);
    t = s;
    if (B.every(b => b.done)) break;
  }
  // уложить на грань: нижняя грань ровно вниз, куб — на стол (короткое доведение, 0,2 с)
  const SET = 12;
  for (const b of B) {
    const S = b.S;
    let low = 0,
      lowY = 2;
    S.F.forEach((f, i) => {
      const y = qRot(b.q, f.n)[1];
      if (y < lowY) ((lowY = y), (low = i));
    });
    const qf = qMul(qFromTo(qRot(b.q, S.F[low].n), [0, -1, 0]), b.q),
      yf = -Math.min(...S.V.map(v0 => qRot(qf, v0)[1])),
      p0 = b.p,
      q0 = b.q;
    for (let k = 1; k <= SET; k++) {
      const u = k / SET,
        e = u * u * (3 - 2 * u);
      b.fr.push([p0[0], p0[1] + (yf - p0[1]) * e, p0[2], ...qSlerp(q0, qf, e)]);
    }
    b.qf = qf;
  }
  const n = Math.max(...B.map(b => b.fr.length));
  for (const b of B) while (b.fr.length < n) b.fr.push(b.fr[b.fr.length - 1]);
  return { dice: B.map(b => ({ S: b.S, fr: b.fr, qf: b.qf })), frames: n, steps: t };
}
// какой элемент (грань или вершина у d4) смотрит вверх при повороте q
function upIndex(S, q) {
  let best = 0,
    by = -2;
  S.dirs.forEach((d, i) => {
    const y = qRot(q, d)[1];
    if (y > by) ((by = y), (best = i));
  });
  return best;
}
// поворот модели S, чтобы после броска сверху было число value: находит, какой элемент лег вверх, и переставляет числа
// поворотом симметрии. index — номер элемента с этим числом (у d% и dF выбор делает вызывающий)
function fixTo(S, qf, value) {
  const want = S.val.indexOf(value);
  if (want < 0) return [0, 0, 0, 1];
  const got = upIndex(S, qf);
  return got === want ? [0, 0, 0, 1] : symRot(S, S.dirs[want], S.dirs[got]);
}

export { solid, simulate, fixTo, upIndex, symRot, qMul, qRot, qSlerp, qNorm, qFromTo, dot, cross, norm, sub, add, mul, len };
