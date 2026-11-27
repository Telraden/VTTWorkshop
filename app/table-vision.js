import { TS } from './table-state.js';
import { imgX } from './util.js';
// Стол: геометрия фигур, стены как отрезки, линия видимости, зрение и свет токенов, туман войны.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeVision(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const draw = (...a) => T.draw(...a);
  // постоянные объекты стола
  const { chars } = TS;
  // ---------- геометрия: видимость лучами ----------
  // контур фигуры рисунка: для отрисовки, выбора и перекрытия обзора
  function shapePts(d) {
    if (d.type === 'rect') {
      const [[x1, y1], [x2, y2]] = d.pts;
      return {
        pts: [
          [x1, y1],
          [x2, y1],
          [x2, y2],
          [x1, y2],
        ],
        closed: true,
      };
    }
    if (d.type === 'ellipse') {
      const [[x1, y1], [x2, y2]] = d.pts,
        cx = (x1 + x2) / 2,
        cy = (y1 + y2) / 2,
        rx = Math.abs(x2 - x1) / 2,
        ry = Math.abs(y2 - y1) / 2;
      return {
        pts: Array.from({ length: 32 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 16), cy + ry * Math.sin((i * Math.PI) / 16)]),
        closed: true,
      };
    }
    if (d.type === 'text') return { pts: [], closed: false };
    return { pts: d.pts, closed: !!d.closed };
  }
  function outlineSegs(d) {
    const { pts, closed } = shapePts(d),
      S = [];
    for (let i = 1; i < pts.length; i++) S.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]);
    if (closed && pts.length > 2) S.push([pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]]);
    return S;
  }
  function simplify(P, tol) {
    // Рамер — Дуглас — Пекер
    if (P.length < 3) return P;
    let dmax = 0,
      idx = 0;
    const [ax, ay] = P[0],
      [bx, by] = P[P.length - 1],
      L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = 1; i < P.length - 1; i++) {
      const d = Math.abs((by - ay) * P[i][0] - (bx - ax) * P[i][1] + bx * ay - by * ax) / L;
      if (d > dmax) {
        dmax = d;
        idx = i;
      }
    }
    return dmax > tol ? [...simplify(P.slice(0, idx + 1), tol).slice(0, -1), ...simplify(P.slice(idx), tol)] : [P[0], P[P.length - 1]];
  }
  // высота стен и препятствий (по мотивам модуля Wall Height): низ b и верх t в единицах сцены, пусто — без предела.
  // Обзор: стена закрывает, если глаза на высоте z между ее низом и верхом; z == null — закрывают все стены.
  const num = (v, d) => (v === '' || v == null || isNaN(Number(v)) ? d : Number(v));
  const span = o => [num(o.b, -Infinity), num(o.t, Infinity)];
  const unit = () => Number(TS.sc.grid.unit) || 1;
  // рост токена: свой или по размеру (клетка в единицах сцены × размер); глаза — над полом + рост
  const tokH = t => num(t.h, (Number(t.size) || 1) * unit());
  const eyes = t => num(t.elev, 0) + tokH(t);
  function blockers(z) {
    const on = o => {
      if (z == null) return true;
      const [b, t] = span(o);
      return z >= b && z <= t;
    };
    const S = TS.sc.walls.filter(w => !(w.door && w.open) && on(w)).map(w => [w.x1, w.y1, w.x2, w.y2]);
    (TS.sc.drawings || []).filter(d => d.blocks && on(d)).forEach(d => S.push(...outlineSegs(d)));
    return S;
  }
  // проход: мешает стена, перекрывающая токен по высоте (от ног до макушки); через низкую стену
  // (не выше половины роста над ногами) можно перелезть, если сцена это разрешает
  function moveBlockers(t) {
    const f = num(t.elev, 0),
      h = tokH(t),
      vault = TS.sc.vault !== false,
      on = o => {
        const [b, top] = span(o);
        if (!(b < f + h && top > f)) return false;
        return !(vault && top - f <= h / 2);
      };
    const S = TS.sc.walls.filter(w => !(w.door && w.open) && on(w)).map(w => [w.x1, w.y1, w.x2, w.y2]);
    (TS.sc.drawings || []).filter(d => d.blocks && on(d)).forEach(d => S.push(...outlineSegs(d)));
    return S;
  }
  function segments(z) {
    const S = blockers(z);
    S.push([0, 0, TS.sc.w, 0], [TS.sc.w, 0, TS.sc.w, TS.sc.h], [TS.sc.w, TS.sc.h, 0, TS.sc.h], [0, TS.sc.h, 0, 0]);
    return S;
  }
  function cast(ox, oy, dx, dy, S) {
    let best = Infinity;
    for (const [x1, y1, x2, y2] of S) {
      const sx = x2 - x1,
        sy = y2 - y1,
        den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - ox) * sy - (y1 - oy) * sx) / den,
        u = ((x1 - ox) * dy - (y1 - oy) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best === Infinity ? null : [ox + dx * best, oy + dy * best];
  }
  // линия видимости — дорогой расчет (лучи ко всем концам стен), поэтому:
  // 1) у источника с радиусом (свет) берутся только стены в его квадрате, а границей служит сам квадрат;
  // 2) готовые многоугольники кэшируются по точке, высоте и радиусу, пока стены сцены не менялись —
  //    при перетаскивании токена пересчитывается только он, а не весь свет сцены
  const losCache = new Map();
  let losSig = '';
  function wallSig() {
    let a = 0;
    for (const w of TS.sc.walls)
      a += w.x1 * 1.31 + w.y1 * 2.71 + w.x2 * 3.17 + w.y2 * 4.39 + (w.door ? (w.open ? 5 : 7) : 0) + num(w.b, 0) * 11 + num(w.t, 0) * 13;
    for (const d of TS.sc.drawings || [])
      if (d.blocks) for (const p of d.pts || []) a += p[0] * 1.7 + p[1] * 2.3 + num(d.b, 0) * 5 + num(d.t, 0) * 9;
    return `${TS.sc.id}:${TS.sc.walls.length}:${TS.sc.w}x${TS.sc.h}:${a.toFixed(2)}`;
  }
  // кэш линии видимости сбрасывается, когда стены или двери поменялись
  function losFresh() {
    const sg = wallSig();
    if (sg !== losSig) {
      losCache.clear();
      losSig = sg;
    }
  }
  function los(ox, oy, z, r = Infinity) {
    const key = `${Math.round(ox)},${Math.round(oy)},${z},${Math.round(r)}`;
    if (losCache.has(key)) return losCache.get(key);
    if (losCache.size > 400) losCache.clear();
    let S;
    if (r < Infinity) {
      const x0 = Math.max(0, ox - r),
        y0 = Math.max(0, oy - r),
        x1 = Math.min(TS.sc.w, ox + r),
        y1 = Math.min(TS.sc.h, oy + r);
      S = blockers(z).filter(
        ([ax, ay, bx, by]) => Math.max(ax, bx) >= x0 && Math.min(ax, bx) <= x1 && Math.max(ay, by) >= y0 && Math.min(ay, by) <= y1
      );
      S.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
    } else S = segments(z);
    const P = losRays(ox, oy, S);
    losCache.set(key, P);
    return P;
  }
  function losRays(ox, oy, S) {
    const angs = [];
    for (const [x1, y1, x2, y2] of S)
      for (const [px, py] of [
        [x1, y1],
        [x2, y2],
      ]) {
        const a = Math.atan2(py - oy, px - ox);
        angs.push(a - 1e-4, a, a + 1e-4);
      }
    return angs
      .map(a => [a, cast(ox, oy, Math.cos(a), Math.sin(a), S)])
      .filter(x => x[1])
      .sort((p, q) => p[0] - q[0])
      .map(x => x[1]);
  }
  const cell = () => TS.sc.grid.size;
  const tc = t => [t.x + (t.size * cell()) / 2, t.y + (t.size * cell()) / 2];
  function polyPath(c, P, k) {
    c.beginPath();
    P.forEach(([x, y], i) => (i ? c.lineTo(x * k, y * k) : c.moveTo(x * k, y * k)));
    c.closePath();
  }
  function tokVision(t) {
    const ch = t.charId && chars[t.charId];
    const v = (ch && ch.token && ch.token.vision) || t.vision || {};
    return { bright: Number(v.bright) || 0, dim: Number(v.dim) || 0, dark: Number(v.dark) || 0 };
  }
  function tokLight(t) {
    const ch = t.charId && chars[t.charId];
    const l = (ch && ch.token && ch.token.light) || t.light || {};
    return { bright: Number(l.bright) || 0, dim: Number(l.dim) || 0 };
  }
  const seers = () => TS.sc.tokens.filter(t => (t.charId || t.pc) && !t.hidden);
  // точка внутри рисунка: замкнутая фигура — по контуру (четность пересечений), иначе — по рамке
  function inShape(d, x, y) {
    const { pts, closed } = shapePts(d);
    if (!closed || pts.length < 3) {
      const b = T.bbox(d);
      return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
    }
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i],
        [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // источники света сцены и токенов: точка, высота, радиус в px
  function lightSources() {
    return [
      ...TS.sc.lights.map(l => ({
        x: l.x,
        y: l.y,
        z: l.elev === '' || l.elev == null ? null : Number(l.elev),
        r: (Number(l.dim) || Number(l.bright) || 0) * cell(),
        l,
      })),
      // скрытый токен не светит: его свет открыл бы игрокам область (и попал бы в разведанное, которое уходит игрокам)
      ...TS.sc.tokens
        .filter(t => !t.hidden)
        .map(t => {
          const L = tokLight(t),
            [x, y] = tc(t);
          return { x, y, z: eyes(t), r: Math.max(L.dim, L.bright) * cell() };
        })
        .filter(l => l.r > 0),
    ];
  }
  // многоугольник, освещенный источником (из кэша линии видимости): для маски света и для свечения в каждом кадре
  const lightPoly = s => los(s.x, s.y, s.z, s.r + 2);
  // карта видимости в координатах канвы тумана. Зрение по стенам (sc.fog) и туман вручную (sc.fogMan) работают вместе и порознь:
  // открытое ведущим считается видимым, закрытое кистью стирается и из разведанного
  function computeVis() {
    const W = Math.ceil(TS.sc.w * TS.FK),
      H = Math.ceil(TS.sc.h * TS.FK),
      byWalls = !!TS.sc.fog;
    if (!TS.visC || TS.visC.width !== W || TS.visC.height !== H) {
      TS.visC = mk(W, H);
      TS.fogC = mk(W, H);
    }
    if (byWalls && (!TS.expC || TS.expC.width !== W || TS.expC.height !== H)) {
      const E = (TS.expC = mk(W, H)),
        sid = TS.sc.id;
      if (TS.sc.explored) {
        const i = imgX();
        // картинка грузится не сразу: рисуем только в ту канву и ту сцену, для которых начали загрузку
        i.onload = () => {
          if (TS.expC !== E || !TS.sc || TS.sc.id !== sid) return;
          E.getContext('2d').drawImage(i, 0, 0, W, H);
          draw();
        };
        i.src = TS.sc.explored;
      }
    }
    losFresh();
    const v = TS.visC.getContext('2d');
    v.clearRect(0, 0, W, H);
    const lit = scratch(0, W, H),
      lc = lit.getContext('2d');
    // освещенные области: свет сцены и свет от токенов, каждый со своей линией видимости
    for (const l of lightSources()) {
      lc.save();
      polyPath(lc, lightPoly(l), TS.FK);
      lc.clip();
      lc.fillStyle = '#fff';
      lc.beginPath();
      lc.arc(l.x * TS.FK, l.y * TS.FK, l.r * TS.FK, 0, 7);
      lc.fill();
      lc.restore();
    }
    const dark = T.sceneDark();
    if (byWalls)
      for (const t of seers()) {
        const [x, y] = tc(t),
          P = los(x, y, eyes(t)),
          V = tokVision(t),
          tmp = scratch(1, W, H),
          tt = tmp.getContext('2d');
        if (dark < 0.5) {
          tt.fillStyle = '#fff';
          tt.fillRect(0, 0, W, H);
        } else {
          tt.drawImage(lit, 0, 0);
          const r = Math.max(V.dark, V.dim, V.bright, t.size / 2 + 0.5) * cell();
          tt.fillStyle = '#fff';
          tt.beginPath();
          tt.arc(x * TS.FK, y * TS.FK, r * TS.FK, 0, 7);
          tt.fill();
        }
        tt.globalCompositeOperation = 'destination-in';
        polyPath(tt, P, TS.FK);
        tt.fill();
        v.drawImage(tmp, 0, 0);
      }
    const man = TS.sc.fogMan && T.manMask();
    if (man) v.drawImage(man, 0, 0);
    if (byWalls) TS.expC.getContext('2d').drawImage(TS.visC, 0, 0);
    // туман: неразведанное черное, разведанное темное, видимое прозрачное
    const f = TS.fogC.getContext('2d');
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, W, H);
    f.fillStyle = '#05080a';
    f.fillRect(0, 0, W, H);
    f.globalCompositeOperation = 'destination-out';
    if (byWalls) {
      f.globalAlpha = 0.45;
      f.drawImage(TS.expC, 0, 0);
      f.globalAlpha = 1;
    }
    f.drawImage(TS.visC, 0, 0);
    f.globalCompositeOperation = 'source-over';
    // темнота сцены поверх разведанного, свет ее снимает
    if (dark > 0) {
      const d = scratch(2, W, H),
        dc = d.getContext('2d');
      dc.fillStyle = `rgba(2,6,14,${dark * 0.75})`;
      dc.fillRect(0, 0, W, H);
      dc.globalCompositeOperation = 'destination-out';
      dc.drawImage(lit, 0, 0);
      f.drawImage(d, 0, 0);
    }
    // прозрачность видимого читается лениво, при первой проверке токена (seesToken): ведущему она почти не нужна
    TS.visA = null;
    // счетчик пересчетов: по нему проверки видят, что анимация света зрение не пересчитывает
    TS.visN = (TS.visN || 0) + 1;
    TS.dirtyVis = false;
  }
  // служебные канвы для computeVis: создаются один раз и очищаются, а не создаются заново в каждом кадре перетаскивания
  const SCR = [];
  const scratch = (k, w, h) => {
    let c = SCR[k];
    if (!c || c.width !== w || c.height !== h) return (SCR[k] = mk(w, h));
    const x = c.getContext('2d');
    if (x.reset) x.reset();
    else {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
      x.clearRect(0, 0, w, h);
    }
    return c;
  };
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w);
    c.height = Math.max(1, h);
    return c;
  };

  return {
    shapePts,
    outlineSegs,
    simplify,
    blockers,
    moveBlockers,
    eyes,
    tokH,
    span,
    cast,
    cell,
    tc,
    tokVision,
    tokLight,
    computeVis,
    inShape,
    lightSources,
    lightPoly,
    losFresh,
    mk,
  };
}
export { makeVision };
