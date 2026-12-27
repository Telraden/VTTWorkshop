// Сетка гексов стола. Далеко отдаленная карта — это тысячи гексов: одним контуром такой кадр шел 280 мс (8000 × 5333, замечание
// автора 27.12.2026: «если далеко карту отзумить она лагает»). Сетка повторяется, поэтому рисуется ее кусочек в точках экрана,
// а карта заливается им как узором: цена кадра от числа гексов не зависит. Вблизи, где гексов мало, — прежние точные линии.
// Проверка zoom1. VTT Workshop © Sardor Isakhodjaev
const FEW = 500, // до стольких гексов на экране — линиями
  FAINT = 9, // мельче (точек экрана на гекс) сетка бледнеет: иначе линии слились бы в сплошную заливку
  GONE = 3; // и совсем мелкая не рисуется
let tile = null; // { key, cv, w, h } — кусочек сетки последнего масштаба
// ребра гексов без повторов: у каждого три своих, остальные три — у соседей
function edges(c, size, c0, c1, r0, r1) {
  const r = size / Math.sqrt(3),
    hh = r * 1.5,
    hw = size;
  c.beginPath();
  for (let row = r0; row < r1; row++)
    for (let col = c0; col < c1; col++) {
      const x = col * hw + (row & 1 ? hw / 2 : 0),
        y = row * hh;
      c.moveTo(x + hw / 2, y - r / 2);
      c.lineTo(x + hw / 2, y + r / 2);
      c.lineTo(x, y + r);
      c.lineTo(x - hw / 2, y + r / 2);
    }
  // ребро рисуется один раз, а не дважды, как прежде: чуть толще — и сетка той же заметности
  c.lineWidth *= 1.25;
  c.stroke();
}
// c — холст, уже переведенный в координаты сцены и сдвинутый на сдвиг сетки; цвет и прозрачность линий поставлены
function hexGrid(c, sc, view, cv) {
  const g = sc.grid,
    hw = g.size,
    hh = (g.size / Math.sqrt(3)) * 1.5,
    ox = Number(g.ox) || 0,
    oy = Number(g.oy) || 0,
    px = hw * view.s;
  if (px < GONE) return;
  // видимая часть сцены в клетках
  const vx = -view.x / view.s - ox,
    vy = -view.y / view.s - oy,
    c0 = Math.floor(Math.max(-ox, vx) / hw) - 1,
    r0 = Math.floor(Math.max(-oy, vy) / hh) - 1,
    c1 = Math.min(Math.ceil((sc.w - ox) / hw) + 1, Math.ceil((vx + (cv.clientWidth || sc.w) / view.s) / hw) + 1),
    r1 = Math.min(Math.ceil((sc.h - oy) / hh) + 1, Math.ceil((vy + (cv.clientHeight || sc.h) / view.s) / hh) + 1);
  if (c1 <= c0 || r1 <= r0) return;
  if (px < FAINT) c.globalAlpha *= (px - GONE) / (FAINT - GONE);
  // край сетки — край карты: половинки гексов за ней не торчат
  c.beginPath();
  c.rect(-ox, -oy, sc.w, sc.h);
  c.clip();
  if ((c1 - c0) * (r1 - r0) <= FEW) return edges(c, hw, c0, c1 + 1, r0, r1 + 1);
  // кусочек: целое число повторов (по высоте повтор — два ряда), не меньше 200 точек, чтобы округление размера не было видно
  const k = Math.abs(c.getTransform().a) || 1,
    nx = Math.max(1, Math.ceil(200 / (hw * k))),
    ny = Math.max(1, Math.ceil(200 / (2 * hh * k))),
    w = nx * hw,
    h = ny * 2 * hh,
    key = [hw, k.toFixed(5), view.s.toFixed(5), c.strokeStyle].join();
  if (!tile || tile.key !== key) {
    const t = (tile && tile.cv) || document.createElement('canvas');
    t.width = Math.round(w * k);
    t.height = Math.round(h * k);
    const q = t.getContext('2d');
    q.setTransform(t.width / w, 0, 0, t.height / h, 0, 0);
    q.strokeStyle = c.strokeStyle;
    q.lineWidth = 1 / view.s;
    edges(q, hw, -1, nx + 1, -2, ny * 2 + 1);
    tile = { key, cv: t };
  }
  const p = c.createPattern(tile.cv, 'repeat');
  p.setTransform(new DOMMatrix([w / tile.cv.width, 0, 0, h / tile.cv.height, 0, 0]));
  c.fillStyle = p;
  c.fillRect(-ox, -oy, sc.w, sc.h);
}
export { hexGrid };
