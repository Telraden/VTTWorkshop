// Привязка к сетке сцены стола: квадраты и шестиугольники «острым верхом» (как рисуют стол и Картограф:
// центр клетки (кол·s + s/2 в нечетном ряду, ряд·1.5r), r = s/√3), сдвиг сетки g.ox, g.oy под картинку карты.
// Режим привязки токенов g.snap: 'center' (по умолчанию: токен в центр клетки или гекса; токен в 2 и 4 клетки — на угол),
// 'both' (квадраты: в центр или на угол, что ближе), 'none' (без привязки). Shift при перетаскивании — без привязки.
const num = v => Number(v) || 0;
// центр ближайшей клетки
function cellCenter(g, x, y) {
  const s = num(g.size) || 70,
    ox = num(g.ox),
    oy = num(g.oy);
  x -= ox;
  y -= oy;
  if (g.type === 'hex') {
    const hh = (1.5 * s) / Math.sqrt(3),
      row0 = Math.floor(y / hh);
    let best = [0, 0],
      bd = Infinity;
    for (let row = row0 - 1; row <= row0 + 2; row++) {
      const off = Math.abs(row % 2) ? s / 2 : 0,
        cx = Math.round((x - off) / s) * s + off,
        cy = row * hh,
        d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bd) {
        bd = d;
        best = [cx, cy];
      }
    }
    return [best[0] + ox, best[1] + oy];
  }
  return [Math.floor(x / s) * s + s / 2 + ox, Math.floor(y / s) * s + s / 2 + oy];
}
// ряд гексов под точкой y нечетный (сдвинут на полклетки)
function hexOdd(g, y) {
  return Math.abs(Math.round((y - num(g.oy)) / ((1.5 * (num(g.size) || 70)) / Math.sqrt(3))) % 2) === 1;
}
// ближайший угол квадратной клетки
function cellCorner(g, x, y) {
  const s = num(g.size) || 70,
    ox = num(g.ox),
    oy = num(g.oy);
  return [Math.round((x - ox) / s) * s + ox, Math.round((y - oy) / s) * s + oy];
}
// новый левый верхний угол токена (t.x, t.y — угол, t.size — клеток) после привязки; free — без привязки
function snapTok(g, size, x, y, free) {
  if (free || !g || g.snap === 'none') return [x, y];
  const s = num(g.size) || 70,
    n = Number(size) || 1,
    h = (n * s) / 2,
    cx = x + h,
    cy = y + h;
  let p;
  if (g.type === 'hex') p = cellCenter(g, cx, cy);
  else {
    const c = cellCenter(g, cx, cy),
      k = cellCorner(g, cx, cy),
      dc = (c[0] - cx) ** 2 + (c[1] - cy) ** 2,
      dk = (k[0] - cx) ** 2 + (k[1] - cy) ** 2;
    // нечетный размер (и меньше клетки) — центр клетки, четный — угол; «центр и углы» — что ближе
    p = g.snap === 'both' ? (dk < dc ? k : c) : n < 1 || Math.round(n) % 2 ? c : k;
  }
  return [p[0] - h, p[1] - h];
}
export { cellCenter, cellCorner, hexOdd, snapTok };
