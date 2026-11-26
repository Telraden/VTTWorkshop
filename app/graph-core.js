import { $, imgX } from './util.js';
// Общая основа графов на холсте: полотно под размер блока, раскладка силами, картинки узлов,
// перетаскивание узлов, сдвиг и масштаб колесом. Ею пользуются карта связей хроники и граф ссылок лора.
// VTT Workshop © Sardor Isakhodjaev

// полотно в блоке: ширина по блоку, высота — доля ширины, но не меньше minH; учитывает плотность пикселей
function stage(box, minH = 460, ratio = 0.6) {
  const cv = $('canvas', box),
    W = box.clientWidth || 800,
    H = Math.max(minH, Math.round(W * ratio)),
    dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.height = H + 'px';
  const cs = getComputedStyle(document.documentElement),
    col = k => cs.getPropertyValue(k).trim() || '#888';
  return { cv, g: cv.getContext('2d'), W, H, dpr, col };
}

// новые узлы без сохраненного места: случайно около центра
const seed = (p, W, H) => ({
  x: p && p.x != null ? p.x : W / 2 + (Math.random() - 0.5) * W * 0.6,
  y: p && p.y != null ? p.y : H / 2 + (Math.random() - 0.5) * H * 0.6,
  fixed: !!p,
});

// простая раскладка силами: узлы отталкиваются, ребра тянут к длине len, все слегка тянется к центру.
// Узлы с fixed не двигаются. E — пары [узел, узел]. pad — отступ от краев [x, y].
function layout(N, E, W, H, o = {}) {
  const rep = o.rep || 9000,
    len = o.len || 190,
    [px, py] = o.pad || [80, 30];
  if (!N.some(n => !n.fixed)) return;
  // работа растет как N²: на больших книгах итераций меньше, чтобы окно не замирало на секунды
  const iters = Math.max(20, Math.min(o.iters || 300, Math.floor(2e7 / Math.max(1, N.length * N.length))));
  for (let it = 0; it < iters; it++) {
    for (const a of N)
      for (const b of N) {
        if (a === b || a.fixed) continue;
        const dx = a.x - b.x,
          dy = a.y - b.y,
          dd = Math.max(30, Math.hypot(dx, dy)),
          k = rep / (dd * dd);
        a.x += (dx / dd) * k;
        a.y += (dy / dd) * k;
      }
    for (const [a, b] of E) {
      const dx = b.x - a.x,
        dy = b.y - a.y,
        dd = Math.hypot(dx, dy) || 1,
        k = (dd - len) * 0.02;
      if (!a.fixed) {
        a.x += (dx / dd) * k;
        a.y += (dy / dd) * k;
      }
      if (!b.fixed) {
        b.x -= (dx / dd) * k;
        b.y -= (dy / dd) * k;
      }
    }
    for (const n of N)
      if (!n.fixed) {
        n.x += (W / 2 - n.x) * 0.004;
        n.y += (H / 2 - n.y) * 0.004;
        n.x = Math.max(px, Math.min(W - px, n.x));
        n.y = Math.max(py, Math.min(H - py, n.y));
      }
  }
}

// картинки узлов: загружаются один раз, по готовности холст перерисовывается
function images(paint) {
  const imgs = {};
  return src => {
    if (!src) return null;
    if (!imgs[src]) {
      const i = imgX();
      i.onload = paint;
      i.src = src;
      imgs[src] = i;
    }
    return imgs[src].complete && imgs[src].naturalWidth ? imgs[src] : null;
  };
}

// мышь на холсте: узел тащится (по отпусканию — onMoved), щелчок без движения — onPick(узел),
// пустое место — сдвиг вида, колесо — масштаб вокруг курсора. view = { s, x, y }.
function interact(cv, view, { hit, paint, onMoved, onPick }) {
  const pt = e => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left - view.x) / view.s, (e.clientY - r.top - view.y) / view.s];
  };
  let drag = null;
  cv.onpointerdown = e => {
    const [x, y] = pt(e),
      n = hit(x, y);
    drag = n ? { n, ox: x - n.x, oy: y - n.y, moved: false } : { pan: true, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
    cv.setPointerCapture(e.pointerId);
  };
  cv.onpointermove = e => {
    if (!drag) return;
    if (drag.pan) {
      view.x = drag.vx + e.clientX - drag.sx;
      view.y = drag.vy + e.clientY - drag.sy;
      return paint();
    }
    const [x, y] = pt(e);
    drag.n.x = x - drag.ox;
    drag.n.y = y - drag.oy;
    drag.moved = true;
    paint();
  };
  cv.onpointerup = () => {
    const d = drag;
    drag = null;
    if (!d || !d.n) return;
    if (d.moved) onMoved(d.n);
    else onPick(d.n);
  };
  cv.onwheel = e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(),
      mx = e.clientX - r.left,
      my = e.clientY - r.top,
      k = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    view.x = mx - (mx - view.x) * k;
    view.y = my - (my - view.y) * k;
    view.s *= k;
    paint();
  };
}

// начало кадра: фон и текущий сдвиг с масштабом
function frame(S, view, bg) {
  const { g, W, H, dpr } = S;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.translate(view.x, view.y);
  g.scale(view.s, view.s);
}

const Graph = { stage, seed, layout, images, interact, frame };
export { Graph };
