// Рельеф сцены (решение автора 14.12.2026): включается у каждой сцены отдельно, по умолчанию сцена плоская (2D).
// Включенный рельеф — сетка высот земли в узлах через полклетки: sc.ter = { on, w, h, s } (s — шаг узлов в px сцены),
// значения — sc.terD: base64 из Int16 (десятые доли единицы сцены, как высота токенов и стен: метры или футы).
// Отсюда берут высоту земли в точке (зрение, свет, 3D-вид), свободна ли линия над землей и что видно с точки (маска).
// Кисть «Рельеф» на столе правит сетку на месте и записывает ее в sc.terD (commit) перед сохранением и шагом истории.
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';

let VER = 0; // номер версии сетки: растет при каждом чтении и правке (по нему сбрасываются кэши зрения)
const CACHE = new Map(); // строка sc.terD → разобранная сетка (несколько последних)
const LIVE = new WeakMap(); // сцена → сетка с несохраненными правками кисти

const on = sc => !!(sc && sc.ter && sc.ter.on && sc.terD && sc.ter.w > 1 && sc.ter.h > 1);

function decode(sc) {
  const T = sc.ter,
    s = atob(sc.terD),
    n = T.w * T.h;
  if (s.length !== n * 2) return null;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8);
    if (v > 32767) v -= 65536;
    a[i] = v / 10;
  }
  return stats({ w: T.w, h: T.h, s: Number(T.s) || 35, a, v: ++VER });
}
function encode(g) {
  const n = g.w * g.h;
  let out = '';
  const ch = [];
  for (let i = 0; i < n; i++) {
    let v = Math.round(g.a[i] * 10);
    v = Math.max(-32768, Math.min(32767, v));
    if (v < 0) v += 65536;
    ch.push(v & 255, v >> 8);
    if (ch.length >= 8192) {
      out += String.fromCharCode.apply(null, ch);
      ch.length = 0;
    }
  }
  if (ch.length) out += String.fromCharCode.apply(null, ch);
  return btoa(out);
}
// наименьшая и наибольшая высота: ровная сетка зрению не мешает (маски не считаются)
function stats(g) {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < g.a.length; i++) {
    const v = g.a[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  g.lo = lo;
  g.hi = hi;
  g.flat = hi - lo < 0.05;
  return g;
}
// сетка сцены или null (рельеф выключен или запись испорчена)
function grid(sc) {
  if (!on(sc)) return null;
  const L = LIVE.get(sc);
  if (L && L.src === sc.terD) return L;
  if (L) LIVE.delete(sc);
  let g = CACHE.get(sc.terD);
  if (!g) {
    try {
      g = decode(sc);
    } catch (e) {
      g = null;
    }
    if (!g) return null;
    if (CACHE.size > 6) CACHE.delete(CACHE.keys().next().value);
    CACHE.set(sc.terD, g);
  }
  return g;
}
// подпись для кэшей: меняется при каждой правке и при смене сетки
const sig = sc => {
  const g = grid(sc);
  return g ? 't' + g.v : '';
};
// высота земли (единицы сцены) в узлах — по билинейной интерполяции
function hAt(g, x, y) {
  const fx = Math.max(0, Math.min(g.w - 1, x / g.s)),
    fy = Math.max(0, Math.min(g.h - 1, y / g.s)),
    i = Math.min(g.w - 2, Math.floor(fx)),
    j = Math.min(g.h - 2, Math.floor(fy)),
    a = fx - i,
    b = fy - j,
    A = g.a,
    k = j * g.w + i;
  return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + g.w] * (1 - a) + A[k + g.w + 1] * a) * b;
}
const at = (sc, x, y) => {
  const g = grid(sc);
  return g ? hAt(g, x, y) : 0;
};
// свободна ли прямая от (x1, y1, z1) до (x2, y2, z2) над землей; z — абсолютные высоты (земля + над землей)
// конец у цели (полшага узла) не проверяется: склон под самой целью ее не закрывает
function clearG(g, x1, y1, z1, x2, y2, z2) {
  if (g.flat || Math.min(z1, z2) >= g.hi) return true;
  const d = Math.hypot(x2 - x1, y2 - y1),
    st = g.s * 0.5,
    n = Math.ceil(d / st);
  if (n < 2) return true;
  const stop = d - g.s * 0.5;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (t * d > stop) break;
    const z = z1 + (z2 - z1) * t;
    if (z >= g.hi) continue;
    if (hAt(g, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t) > z + 0.05) return false;
  }
  return true;
}
const clear = (sc, x1, y1, z1, x2, y2, z2) => {
  const g = grid(sc);
  return !g || clearG(g, x1, y1, z1, x2, y2, z2);
};
// что видно с точки (ex, ey) на высоте ez: в каждом узле 255 — видна точка на h0 над землей, 0 — закрыта рельефом.
// r — дальность в px (дальше узлы не проверяются и считаются видимыми: их и так закрывает круг зрения).
// null — рельеф ничего не закрывает (ровная сетка или глаза выше всех холмов и целей)
function maskG(g, ex, ey, ez, h0 = 0, r = Infinity) {
  if (g.flat || ez >= g.hi) return null;
  const { w, h, s } = g,
    out = new Uint8Array(w * h).fill(255);
  const i0 = Math.max(0, Math.floor((ex - r) / s)),
    i1 = Math.min(w - 1, Math.ceil((ex + r) / s)),
    j0 = Math.max(0, Math.floor((ey - r) / s)),
    j1 = Math.min(h - 1, Math.ceil((ey + r) / s));
  let any = false;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * w + i,
        px = i * s,
        py = j * s;
      if (!clearG(g, ex, ey, ez, px, py, g.a[k] + h0)) {
        out[k] = 0;
        any = true;
      }
    }
  return any ? out : null;
}
// маска узлов → канва w × h (непрозрачное — видно); класть на канву зрения с размытием, см. drawMask
function maskCanvas(g, m) {
  const c = document.createElement('canvas');
  c.width = g.w;
  c.height = g.h;
  const x = c.getContext('2d'),
    im = x.createImageData(g.w, g.h);
  for (let i = 0; i < m.length; i++) {
    const o = i * 4;
    im.data[o] = im.data[o + 1] = im.data[o + 2] = 255;
    im.data[o + 3] = m[i];
  }
  x.putImageData(im, 0, 0);
  return c;
}
// маска на канве в масштабе k (канва зрения — TS.FK): узел i ложится в точку i·s
function drawMask(ctx, g, mc, k) {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(mc, (-g.s / 2) * k, (-g.s / 2) * k, g.w * g.s * k, g.h * g.s * k);
  ctx.restore();
}
// маски с кэшем по точке и версии сетки (зрение пересчитывает их при каждом сдвиге токена)
const MC = new Map();
function maskOf(sc, ex, ey, ez, h0 = 0, r = Infinity) {
  const g = grid(sc);
  if (!g) return null;
  const key = `${g.v}|${Math.round(ex)},${Math.round(ey)},${Math.round(ez * 10)},${h0},${Math.round(r)}`;
  if (MC.has(key)) return MC.get(key);
  if (MC.size > 200) MC.clear();
  const m = maskG(g, ex, ey, ez, h0, r),
    v = m ? { g, c: maskCanvas(g, m) } : null;
  MC.set(key, v);
  return v;
}

// ---------- создание и правка ----------
// пустая (ровная) сетка под размер сцены: узлы через полклетки, но не больше 600 по длинной стороне (карта мира)
function blank(sc, h = 0) {
  const s = Math.max(4, (Number(sc.grid && sc.grid.size) || 70) / 2, Math.max(sc.w, sc.h) / 600),
    w = Math.max(2, Math.ceil(sc.w / s) + 1),
    hh = Math.max(2, Math.ceil(sc.h / s) + 1);
  return stats({ w, h: hh, s, a: new Float32Array(w * hh).fill(h), v: ++VER });
}
// сетка из функции f(x, y) → высота (единицы сцены), например из карты Картографа
function fromFn(sc, f) {
  const g = blank(sc);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) g.a[j * g.w + i] = Math.round(f(i * g.s, j * g.s) * 10) / 10;
  return stats(g);
}
// записать сетку в сцену и включить рельеф
function put(sc, g) {
  sc.ter = { on: true, w: g.w, h: g.h, s: g.s };
  sc.terD = encode(g);
  CACHE.set(sc.terD, g);
  LIVE.delete(sc);
  return g;
}
// сетка для правки: своя копия у сцены, пока правки не записаны (commit)
function edit(sc) {
  const g0 = grid(sc);
  if (!g0) return null;
  let L = LIVE.get(sc);
  if (L && L.src === sc.terD) return L;
  L = { ...g0, a: new Float32Array(g0.a), src: sc.terD, dirty: false };
  LIVE.set(sc, L);
  return L;
}
// правки кисти → sc.terD (перед сохранением сцены и шагом истории); true — запись изменилась
function commit(sc) {
  const L = sc && LIVE.get(sc);
  if (!L || !L.dirty || L.src !== sc.terD) return false;
  const g = { w: L.w, h: L.h, s: L.s, a: L.a, v: L.v };
  stats(g);
  sc.terD = encode(g);
  CACHE.set(sc.terD, g);
  LIVE.delete(sc);
  return true;
}
// мазок кисти в точке (x, y), радиус r px. B: { mode: up|down|set|flat|smooth, step, val, base, soft }
// up и down за один мазок поднимают не выше base + step (base — высоты до начала мазка), set и flat — ровная площадка
function dab(sc, x, y, r, B) {
  const g = edit(sc);
  if (!g) return false;
  const { w, h, s, a } = g,
    i0 = Math.max(0, Math.floor((x - r) / s)),
    i1 = Math.min(w - 1, Math.ceil((x + r) / s)),
    j0 = Math.max(0, Math.floor((y - r) / s)),
    j1 = Math.min(h - 1, Math.ceil((y + r) / s)),
    base = B.base || (B.base = new Float32Array(a)),
    step = Number(B.step) || 0;
  let ch = false;
  const src = B.mode === 'smooth' ? new Float32Array(a) : null;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i * s - x, j * s - y);
      if (d > r) continue;
      const k = j * w + i,
        // мягкий край: полная сила в середине, к краю — плавно до нуля
        wt = B.soft === false ? 1 : r < s ? 1 : Math.pow(Math.cos(((d / r) * Math.PI) / 2), 2);
      let v = a[k];
      if (B.mode === 'up') v = Math.max(v, base[k] + step * wt);
      else if (B.mode === 'down') v = Math.min(v, base[k] - step * wt);
      else if (B.mode === 'set' || B.mode === 'flat') v = Number(B.val) || 0;
      else if (B.mode === 'smooth') {
        let sum = 0,
          n = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = i + di,
              jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
            sum += src[jj * w + ii];
            n++;
          }
        v = v + (sum / n - v) * 0.5 * wt;
      }
      v = Math.round(v * 10) / 10;
      if (v !== a[k]) {
        a[k] = v;
        ch = true;
      }
    }
  if (ch) {
    g.dirty = true;
    g.v = ++VER;
    stats(g);
  }
  return ch;
}

const Terrain = { on, grid, sig, at, hAt, clear, clearG, maskG, maskOf, drawMask, blank, fromFn, put, edit, commit, dab, encode };
reg({ Terrain: () => Terrain });
export { Terrain };
