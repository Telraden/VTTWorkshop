import { TS, pickable } from './table-state.js';
import { cvFont, numRu } from './util.js';
import { rangeModBy } from './combat.js';
import { gurpsy } from './sys-ui.js';
import { cellCenter, cellCorner } from './grid-snap.js';
import { Terrain } from './terrain.js';
// Стол: линейка и шаблоны областей (линия, круг, квадрат, конус, луч), расстояния по сетке, привязка, поиск токена, света и стены под курсором.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeRuler(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const cell = (...a) => T.cell(...a),
    draw = (...a) => T.draw(...a),
    tc = (...a) => T.tc(...a);
  // ---------- линейка и шаблоны областей (линия, круг, квадрат, конус, луч) ----------
  const CONE = Math.atan(0.5); // ширина конуса равна длине (как в D&D)
  function tplGeom(t) {
    const [x1, y1, x2, y2] = t.pts,
      dx = x2 - x1,
      dy = y2 - y1,
      L = Math.hypot(dx, dy),
      a = Math.atan2(dy, dx),
      c = cell();
    if (t.shape === 'square') {
      const sd = Math.max(Math.abs(dx), Math.abs(dy)),
        sx = dx < 0 ? -1 : 1,
        sy = dy < 0 ? -1 : 1;
      return { L, a, side: sd, rx: Math.min(x1, x1 + sx * sd), ry: Math.min(y1, y1 + sy * sd) };
    }
    return { L, a, w: c };
  }
  function inTpl(t, px, py) {
    const [x1, y1] = t.pts,
      G = tplGeom(t),
      dx = px - x1,
      dy = py - y1,
      d = Math.hypot(dx, dy);
    if (t.shape === 'circle') return d <= G.L + 1;
    if (t.shape === 'square') return px >= G.rx && px <= G.rx + G.side && py >= G.ry && py <= G.ry + G.side;
    if (t.shape === 'cone') {
      if (d > G.L + 1) return false;
      let da = Math.atan2(dy, dx) - G.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      return Math.abs(da) <= CONE + 0.02;
    }
    if (t.shape === 'beam') {
      const u = dx * Math.cos(G.a) + dy * Math.sin(G.a),
        v = -dx * Math.sin(G.a) + dy * Math.cos(G.a);
      return u >= 0 && u <= G.L && Math.abs(v) <= G.w / 2;
    }
    return false;
  }
  function drawTpl(t, live) {
    const [x1, y1, x2, y2] = t.pts,
      G = tplGeom(t),
      c = cell(),
      col = t.color || '#34d6c8';
    const age = t.born ? (Date.now() - t.born) / 900 : 1,
      fx = age < 1 ? 1 - age : 0;
    if (fx) setTimeout(draw, 40);
    TS.ctx.save();
    TS.ctx.strokeStyle = col;
    TS.ctx.lineWidth = (3 + fx * 14) / TS.view.s;
    TS.ctx.fillStyle =
      col +
      (fx
        ? Math.round(51 + fx * 150)
            .toString(16)
            .padStart(2, '0')
        : '33');
    if (fx) {
      TS.ctx.shadowColor = col;
      TS.ctx.shadowBlur = 40 * fx;
    }
    if (t.shape === 'line') {
      TS.ctx.setLineDash([10 / TS.view.s, 6 / TS.view.s]);
      TS.ctx.beginPath();
      TS.ctx.moveTo(x1, y1);
      TS.ctx.lineTo(x2, y2);
      TS.ctx.stroke();
      TS.ctx.setLineDash([]);
    } else {
      TS.ctx.beginPath();
      if (t.shape === 'circle') TS.ctx.arc(x1, y1, G.L, 0, Math.PI * 2);
      else if (t.shape === 'square') TS.ctx.rect(G.rx, G.ry, G.side, G.side);
      else if (t.shape === 'cone') {
        TS.ctx.moveTo(x1, y1);
        TS.ctx.arc(x1, y1, G.L, G.a - CONE, G.a + CONE);
        TS.ctx.closePath();
      } else if (t.shape === 'beam') {
        const nx = (-Math.sin(G.a) * G.w) / 2,
          ny = (Math.cos(G.a) * G.w) / 2;
        TS.ctx.moveTo(x1 + nx, y1 + ny);
        TS.ctx.lineTo(x2 + nx, y2 + ny);
        TS.ctx.lineTo(x2 - nx, y2 - ny);
        TS.ctx.lineTo(x1 - nx, y1 - ny);
        TS.ctx.closePath();
      }
      TS.ctx.fill();
      TS.ctx.stroke();
      // кого задевает
      const hit = (TS.sc.tokens || []).filter(k => !(k.hidden && TS.player) && !k.prop && T.tpl.hits(t, k));
      TS.ctx.lineWidth = 4 / TS.view.s;
      TS.ctx.strokeStyle = '#8fb8ff';
      hit.forEach(k => {
        const [cx, cy] = tc(k);
        TS.ctx.beginPath();
        TS.ctx.arc(cx, cy, (k.size * c) / 2 + 3 / TS.view.s, 0, Math.PI * 2);
        TS.ctx.stroke();
      });
      t._hit = hit.length;
    }
    if (live || t.label !== false) {
      const pc = t.path && t.shape === 'line' ? pathCells(x1, y1, x2, y2) : null,
        n = pc ? pc.n : t.shape === 'line' ? cellsD(x2 - x1, y2 - y1) : t.shape === 'square' ? G.side / c : G.L / c,
        d = Math.round(n * 10) / 10,
        m = Math.round(d * TS.sc.grid.unit * 10) / 10;
      const txt =
        (t.shape === 'circle' ? 'радиус ' : t.shape === 'square' ? 'сторона ' : '') +
        `${numRu(d)} кл. · ${numRu(m)} ${TS.sc.grid.unitName}` +
        (t.shape !== 'line' && t._hit ? ` · задевает ${t._hit}` : '') +
        (pc && pc.rough ? ' · трудная местность' : '') +
        (pc && pc.slope ? ` · склон +${pc.slope}` : '') +
        (pc && pc.climb ? ` · лазание ${climbFt(pc.climb)} фт` : '') +
        (t.shape === 'line' && rangeYd(m) != null
          ? ` · дальность ${(v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v))(rangeModBy(rangeYd(m), TS.sc.rangeTable || ''))}`
          : '');
      // в 3D подпись — на экране, а не на земле
      if (TS.d3) return (TS.ctx.restore(), TS.d3.say(x2, y2, txt));
      TS.ctx.font = `${16 / TS.view.s}px ${cvFont()}`;
      TS.ctx.fillStyle = 'rgba(4,19,18,.85)';
      const tw = TS.ctx.measureText(txt).width;
      TS.ctx.fillRect(x2 + 10 / TS.view.s, y2 - 22 / TS.view.s, tw + 12 / TS.view.s, 26 / TS.view.s);
      TS.ctx.fillStyle = '#5ee8dc';
      TS.ctx.fillText(txt, x2 + 16 / TS.view.s, y2 - 4 / TS.view.s);
    }
    TS.ctx.restore();
  }
  // GURPS и АвПП: длина линейки в ярдах для штрафа за дальность (Basic Set, с. 550); метры — ×1,094, футы — ÷3
  function rangeYd(m) {
    if (!gurpsy(TS.sc.csys)) return null;
    const u = String(TS.sc.grid.unitName || '');
    return /м/i.test(u) ? m * 1.094 : /фт|ft|фут/i.test(u) ? m / 3 : m;
  }
  // счет диагоналей: cheb — каждая клетка 1 (D&D 5e), alt — 1-2-1 (Pathfinder, вариант D&D), euclid — по прямой
  function cellsD(dx, dy) {
    const c = cell(),
      a = Math.abs(dx) / c,
      b = Math.abs(dy) / c,
      m = (TS.sc.grid || {}).diag || 'cheb';
    if (m === 'euclid') return Math.hypot(a, b);
    if (m === 'alt') {
      const mx = Math.max(a, b),
        mn = Math.min(a, b);
      return mx + Math.floor(mn / 2);
    }
    return Math.max(a, b);
  }
  // GURPS и АвПП, сцена с рельефом: склон на пути токена (23.12.2026). Крутизна шага — перепад земли к длине шага по земле.
  // До 1 фута на ярд (1:3) — не в счет (Basic Set, с. 402: разницу в фут не учитывают; с. 351: пологие холмы — обычная скорость);
  // до ярда на ярд (1:1, круче лестницы не бывает: ступень 8 дюймов, с. 403) — +1 очко движения за клетку, вверх и вниз,
  // как лестница (с. 387; с. 351: крутые холмы — половина пути); круче — это лазание (с. 349), очков движения не стоит,
  // линейка пишет высоту в футах: «обычная гора» в бою — фут в секунду, Лазание+5. Пороги 1:3 и 1:1 выведены, в книге их нет.
  const SLOPE = [1 / 3, 1];
  const slopeOn = () => gurpsy(TS.sc.csys) && Terrain.on(TS.sc) && !(Terrain.grid(TS.sc) || { flat: 1 }).flat;
  // 0 — ровно, 1 — склон, иначе { climb: высота в единицах сцены }
  function slopeOf(xa, ya, xb, yb) {
    const run = (Math.hypot(xb - xa, yb - ya) / cell()) * (Number(TS.sc.grid.unit) || 1),
      dh = Math.abs(Terrain.at(TS.sc, xb, yb) - Terrain.at(TS.sc, xa, ya)),
      k = run > 0 ? dh / run : 0;
    return k <= SLOPE[0] + 1e-6 ? 0 : k <= SLOPE[1] + 1e-6 ? 1 : { climb: dh };
  }
  const climbFt = h => {
    const u = String(TS.sc.grid.unitName || '');
    return Math.round(/фт|ft|фут/i.test(u) ? h : /ярд|yd/i.test(u) ? h * 3 : h * 3.281);
  };
  // путь токена с трудной местностью: клетка внутри рисунка «Трудная местность» стоит вдвое.
  // Шаги идут по клеткам (по прямой к цели), цена шага — по правилу диагоналей сцены; «по прямой» — длина отрезков внутри клеток
  function pathCells(x1, y1, x2, y2) {
    const R = (TS.sc.drawings || []).filter(d => d.rough && d.type !== 'text'),
      SL = slopeOn();
    if (!R.length && !SL) return { n: cellsD(x2 - x1, y2 - y1), rough: 0 };
    let slope = 0,
      climb = 0;
    const sl = (xa, ya, xb, yb, len) => {
      const v = SL ? slopeOf(xa, ya, xb, yb) : 0;
      if (v === 1) return ((slope += len), len);
      if (v) climb += v.climb;
      return 0;
    };
    const c = cell(),
      m = (TS.sc.grid || {}).diag || 'cheb',
      hard = (x, y) => R.some(d => T.inShape(d, x, y)),
      dx = (x2 - x1) / c,
      dy = (y2 - y1) / c;
    let n = 0,
      rough = 0;
    if (m === 'euclid') {
      const L = Math.hypot(dx, dy),
        k = Math.max(1, Math.ceil(L * 8));
      for (let i = 0; i < k; i++) {
        const u = (i + 0.5) / k,
          h = hard(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u),
          ua = i / k,
          ub = (i + 1) / k;
        n += (L / k) * (h ? 2 : 1) + sl(x1 + (x2 - x1) * ua, y1 + (y2 - y1) * ua, x1 + (x2 - x1) * ub, y1 + (y2 - y1) * ub, L / k);
        rough += h ? 1 : 0;
      }
      return { n, rough, slope: Math.round(slope * 10) / 10, climb };
    }
    const k = Math.round(Math.max(Math.abs(dx), Math.abs(dy)));
    let px = 0,
      py = 0,
      diag = 0;
    for (let i = 1; i <= k; i++) {
      const cx = Math.round((dx * i) / k),
        cy = Math.round((dy * i) / k),
        dg = cx !== px && cy !== py,
        h = hard(x1 + cx * c, y1 + cy * c);
      if (dg) diag++;
      // 1-2-1: каждая вторая диагональ стоит 2
      const base = dg && m === 'alt' && diag % 2 === 0 ? 2 : 1;
      n += base * (h ? 2 : 1) + sl(x1 + px * c, y1 + py * c, x1 + cx * c, y1 + cy * c, 1);
      rough += h ? 1 : 0;
      px = cx;
      py = cy;
    }
    return { n, rough, slope, climb };
  }
  const mSnapPt = (x, y, e) => {
    if ((e && e.shiftKey) || TS.mSnap === 'none') return [x, y];
    if (TS.mSnap === 'corner') return cellCorner(TS.sc.grid, x, y);
    return cellCenter(TS.sc.grid, x, y);
  };
  const snap = (v, size) => Math.round(v / cell()) * cell();
  const tokenAt = (x, y) =>
    [...TS.sc.tokens].reverse().find(t => {
      const [cx, cy] = tc(t);
      if (!((!TS.player || !t.hidden) && pickable(t, true))) return false;
      // обстановка — по своему прямоугольнику с поворотом
      if (t.prop) return T.tprops.at(x, y, cell()) === t;
      return Math.hypot(x - cx, y - cy) <= (t.size * cell()) / 2;
    });
  const lightAt = (x, y) => TS.sc.lights.find(l => Math.hypot(x - l.x, y - l.y) < 14 / TS.view.s);
  const wallAt = (x, y) =>
    TS.sc.walls.find(w => {
      const dx = w.x2 - w.x1,
        dy = w.y2 - w.y1,
        L = dx * dx + dy * dy || 1,
        u = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / L));
      return Math.hypot(x - (w.x1 + u * dx), y - (w.y1 + u * dy)) < 8 / TS.view.s;
    });
  return { drawTpl, cellsD, pathCells, mSnapPt, snap, tokenAt, lightAt, wallAt, inTpl };
}
export { makeRuler };
