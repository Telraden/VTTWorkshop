// Разрушение на столе (инструмент «Разрушение»): проем в стенах и разбитые объекты карты в круге.
// Стена, попавшая в круг, режется: часть внутри круга пропадает, концы остаются. Дверь в круге выбивается целиком.
// Рисунок, закрывающий обзор, в круге перестает закрывать и рисуется разбитым. На месте разрушения остаются обломки (sc.rubble).
// VTT Workshop © Sardor Isakhodjaev
// часть отрезка (u от 0 до 1) внутри круга; нет пересечения — null
function inside(w, x, y, r) {
  const dx = w.x2 - w.x1,
    dy = w.y2 - w.y1,
    fx = w.x1 - x,
    fy = w.y1 - y,
    a = dx * dx + dy * dy || 1,
    b = 2 * (fx * dx + fy * dy),
    c = fx * fx + fy * fy - r * r,
    D = b * b - 4 * a * c;
  if (D <= 0) return null;
  const q = Math.sqrt(D),
    u0 = Math.max(0, (-b - q) / (2 * a)),
    u1 = Math.min(1, (-b + q) / (2 * a));
  return u1 > u0 ? [u0, u1] : null;
}
let n = 0;
const nid = () => 'w' + Date.now().toString(36) + (n++).toString(36);
// x, y — центр, r — радиус в точках карты; возвращает { walls, doors, objs }
function breakAt(sc, x, y, r) {
  const out = { walls: 0, doors: 0, objs: 0 },
    keep = [],
    min = 4;
  for (const w of sc.walls || []) {
    // укрытие у мебели (w.prop) строится из самого предмета — его не режут, ломают сам предмет
    const I = !w.prop && inside(w, x, y, r);
    if (!I) {
      keep.push(w);
      continue;
    }
    if (w.door) {
      out.doors++;
      continue;
    }
    out.walls++;
    const at = u => [w.x1 + (w.x2 - w.x1) * u, w.y1 + (w.y2 - w.y1) * u],
      L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (I[0] * L > min) {
      const [ex, ey] = at(I[0]);
      keep.push({ ...w, id: nid(), x2: ex, y2: ey });
    }
    if ((1 - I[1]) * L > min) {
      const [sx, sy] = at(I[1]);
      keep.push({ ...w, id: nid(), x1: sx, y1: sy });
    }
  }
  sc.walls = keep;
  // объекты карты, закрывающие обзор: центр рамки или угол в круге
  for (const d of sc.drawings || []) {
    if (!d.blocks || !Array.isArray(d.pts) || !d.pts.length) continue;
    const xs = d.pts.map(p => p[0]),
      ys = d.pts.map(p => p[1]),
      cx = Math.max(Math.min(...xs), Math.min(x, Math.max(...xs))),
      cy = Math.max(Math.min(...ys), Math.min(y, Math.max(...ys)));
    if (Math.hypot(cx - x, cy - y) > r) continue;
    d.blocks = false;
    d.broken = true;
    out.objs++;
  }
  if (out.walls || out.doors || out.objs) {
    sc.rubble = (sc.rubble || []).slice(-40);
    sc.rubble.push({ x, y, r, s: Math.floor(Math.random() * 1e6) });
  }
  return out;
}
// обломки: мелкие камни вокруг места разрушения (одинаковые у всех — по зерну)
function drawRubble(c, sc) {
  for (const R of sc.rubble || []) {
    let s = R.s || 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647,
      k = Math.max(8, Math.round(R.r / 6));
    for (let i = 0; i < k; i++) {
      const a = rnd() * 6.283,
        d = Math.sqrt(rnd()) * R.r * 0.9,
        x = R.x + Math.cos(a) * d,
        y = R.y + Math.sin(a) * d,
        z = R.r * (0.04 + rnd() * 0.07);
      c.fillStyle = `rgba(${110 + rnd() * 40},${120 + rnd() * 40},${132 + rnd() * 40},0.85)`;
      c.beginPath();
      c.moveTo(x - z, y - z * 0.4);
      c.lineTo(x + z * 0.3, y - z);
      c.lineTo(x + z, y + z * 0.2);
      c.lineTo(x - z * 0.2, y + z);
      c.closePath();
      c.fill();
    }
  }
}
export { breakAt, drawRubble };
