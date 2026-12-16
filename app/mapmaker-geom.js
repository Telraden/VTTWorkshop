// Геометрия Картографа без DOM и без состояния карты (вынесено из mapmaker.js 17.12.2026): кривые и сглаживание,
// рычаги узлов, изрезанность края, контуры областей, зерно случайных чисел. Нужна и столу (высоты и рельеф сцены
// по областям карты — map-3d-table.js, terrain-table.js), поэтому грузится при запуске, а сам Картограф — лениво (lazy.js).
// VTT Workshop © Sardor Isakhodjaev
// зерно случайных чисел: одинаковое зерно — одинаковая последовательность (генераторы mapmaker-gen.js)
export function rnd(seed) {
  let s = 7;
  for (const ch of String(seed)) s = (Math.imul(s, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    return ((s >>> 16) & 0x7fff) / 0x7fff;
  };
}
// ---------- геометрия ----------
// контрольные точки отрезка i → i+1: Catmull-Rom (как кубическая кривая) или рычаги узла.
// hd — рычаги узлов { номер: [вход x, вход y, выход x, выход y] } относительно самого узла
export function ctrlOf(P, closed, i, hd) {
  const n = P.length,
    at = j => (closed ? P[(j + n) % n] : P[Math.max(0, Math.min(n - 1, j))]),
    p0 = at(i - 1),
    p1 = at(i),
    p2 = at(i + 1),
    p3 = at(i + 2),
    h1 = hd && hd[closed ? (i + n) % n : i],
    h2 = hd && hd[closed ? (i + 1 + n) % n : i + 1];
  return [
    h1 ? [p1[0] + h1[2], p1[1] + h1[3]] : [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
    h2 ? [p2[0] + h2[0], p2[1] + h2[1]] : [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
  ];
}
// рычаги узла i, какие сейчас (свои или по сглаживанию): [вход, выход] относительно узла; у концов линии — один
export function handlesOf(P, closed, i, hd) {
  const n = P.length,
    q = P[i],
    out = closed || i < n - 1 ? ctrlOf(P, closed, i, hd)[0] : null,
    inn = closed || i > 0 ? ctrlOf(P, closed, i - 1, hd)[1] : null;
  return [inn && [inn[0] - q[0], inn[1] - q[1]], out && [out[0] - q[0], out[1] - q[1]]];
}
// сглаженный путь: Catmull-Rom → кубические кривые; с рычагами — по ним
export function smoothD(P, closed, hd) {
  if (P.length < 3) return P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
  const n = P.length;
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [c1, c2] = ctrlOf(P, closed, i, hd),
      p2 = P[(i + 1) % n];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + (closed ? ' Z' : '');
}
// точки кривой с рычагами (кубические кривые по ctrlOf); seg — номер отрезка каждой точки
export function sampleB(P, per = 8, closed, hd, seg) {
  const n = P.length,
    out = [];
  if (n < 2) return P.slice();
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [c1, c2] = ctrlOf(P, closed, i, hd),
      a = P[i],
      b = P[(i + 1) % n];
    for (let k = 0; k < per; k++) {
      const t = k / per,
        u = 1 - t;
      out.push([0, 1].map(j => u * u * u * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * b[j]));
      if (seg) seg.push(i);
    }
  }
  if (!closed) {
    out.push(P[n - 1]);
    if (seg) seg.push(n - 2);
  }
  return out;
}
// рычаги учитываются, пока у фигуры нет изрезанности (у нее точки другие)
export const hdOf = it => (!it.rough && it.hd && Object.keys(it.hd).length ? it.hd : null);
// номера рычагов при вставке (by = 1) и удалении (by = −1) точки at
export const hdShift = (it, at, by) => {
  if (!it.hd) return;
  const o = {};
  for (const [k, v] of Object.entries(it.hd)) {
    const i = Number(k);
    if (by < 0 && i === at) continue;
    o[i >= at ? i + by : i] = v;
  }
  it.hd = o;
};
export const polyD = (P, closed) =>
  P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
export const pathD = (it, closed) =>
  it.smooth !== false ? smoothD(ptsOf(it, closed), closed, hdOf(it)) : polyD(ptsOf(it, closed), closed);
// точки сглаженной линии (для реки с сужением и стен на столе); closed — с замыканием без излома
export function sample(P, per = 8, closed) {
  if (closed && P.length >= 3) {
    const n = P.length,
      S = sample([P[n - 1], ...P, P[0], P[1]], per);
    return S.slice(per, per * (n + 1) + 1);
  }
  if (P.length < 3) return P.slice();
  const out = [],
    n = P.length,
    at = i => P[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1].map(
          j =>
            0.5 *
            (2 * p1[j] +
              (-p0[j] + p2[j]) * t +
              (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
              (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)
        )
      );
    }
  }
  out.push(P[n - 1]);
  return out;
}

// изрезанность края: середины отрезков смещаются поперек, с каждым шагом мельче (уровни 1–3)
export function roughen(P, lvl, seed, closed) {
  if (!lvl || P.length < 2) return P;
  const R = rnd(seed);
  let Q = P;
  for (let k = 0; k < Math.min(3, lvl); k++) {
    const out = [],
      n = Q.length,
      segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = Q[i],
        b = Q[(i + 1) % n],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy);
      out.push(a);
      if (len < 8) continue;
      const off = (R() - 0.5) * len * 0.32;
      out.push([(a[0] + b[0]) / 2 - (dy / len) * off, (a[1] + b[1]) / 2 + (dx / len) * off]);
    }
    if (!closed) out.push(Q[n - 1]);
    Q = out;
  }
  return Q;
}
// точки предмета для отрисовки: с изрезанностью, если она задана
export const ptsOf = (it, closed) => (it.rough ? roughen(it.pts, it.rough, it.seed || it.id, closed) : it.pts);
// контуры области: основной и дополнительные кольца (дыры и отдельные куски после объединения и вычитания)
export const ringsOf = it => [
  it.smooth !== false ? (hdOf(it) ? sampleB(ptsOf(it, true), 6, true, hdOf(it)) : sample(ptsOf(it, true), 6, true)) : ptsOf(it, true),
  ...(it.rings || []),
];
export const areaD = it =>
  [pathD(it, true), ...(it.rings || []).map(r => (it.smooth !== false ? smoothD(r, true) : polyD(r, true)))].join(' ');
