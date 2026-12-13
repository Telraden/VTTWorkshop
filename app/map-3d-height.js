// Высоты для 3D-вида карты (map-3d.js): из областей Картографа (вода, суша, холмы, горы) и уровней инструмента «Высота».
// Итог — маленькая сетка высот { v, w, h, d }: d — байты 0…255 в base64, по строкам сверху вниз. Ее кладет в сцену стола
// buildScene (mapmaker.js), поэтому у игрока рельеф тот же, что у ведущего, без самой карты Картографа.
// Высоты условные (не метры): море ниже суши, холмы выше равнин, горы — самые высокие, с гребнями по шуму.
// VTT Workshop © Sardor Isakhodjaev
// [основа, доля гор, доля холмов]: области рисуются по порядку слоев, верхняя перекрывает нижнюю
const KH = {
  sea: [0.03, 0, 0],
  water: [0.12, 0, 0],
  swamp: [0.24, 0, 0],
  land: [0.3, 0, 0],
  plain: [0.3, 0, 0],
  fields: [0.3, 0, 0],
  waste: [0.31, 0, 0],
  town: [0.31, 0, 0],
  floor: [0.3, 0, 0],
  forest: [0.32, 0, 0],
  pines: [0.33, 0, 0],
  snow: [0.4, 0, 1],
  hills: [0.38, 0, 1],
  mountains: [0.46, 1, 0],
};
const N_DEF = 192; // длинная сторона сетки: 192 × 120 у карты мира — около 30 КБ в сцене
const LV = 0.07; // прибавка за один уровень «Высоты»
// мир и регион без областей — море (фон карты синий), боевая карта и подземелье — ровная земля
const baseOf = m => (m.kind === 'world' || m.kind === 'region' ? 0.08 : 0.3);
// шум для гребней гор: значения в узлах решетки по зерну карты, между ними — сглаженно
function noise(seed) {
  let s = 2166136261;
  for (const ch of String(seed || 'map')) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  const h = (i, j) => {
    let x = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ s;
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  const f = t => t * t * (3 - 2 * t);
  const v = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = f(x - i),
      b = f(y - j);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  // гребни: 1 − |2n − 1| в нескольких октавах
  return (x, y) => {
    let s2 = 0,
      amp = 0.6,
      fr = 1;
    for (let o = 0; o < 4; o++) {
      s2 += amp * (1 - Math.abs(2 * v(x * fr, y * fr) - 1));
      amp *= 0.5;
      fr *= 2.1;
    }
    return s2 / 1.125;
  };
}
function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
}
// m — карта Картографа, areaD — контур области как путь SVG (Maps.areaD); null, если на карте нечего поднимать
function heightOf(m, areaD, o = {}) {
  // сбой расчета не мешает отправке карты на стол: сцена просто останется без рельефа
  try {
    return calc(m, areaD, o);
  } catch (e) {
    console.warn('map-3d-height', e);
    return null;
  }
}
function calc(m, areaD, o) {
  if (!m || !m.w || !m.h || typeof document === 'undefined') return null;
  const vis = (m.layers || []).filter(L => L.visible !== false),
    areas = vis.flatMap(L => (L.items || []).filter(it => it.t === 'area' && KH[it.kind] && it.pts && it.pts.length > 2)),
    elev = vis.filter(L => L.elev && Object.keys(L.elev).length);
  if (!areas.length && !elev.length) return null;
  const N = o.res || N_DEF,
    k = N / Math.max(m.w, m.h),
    W = Math.max(8, Math.round(m.w * k)),
    H = Math.max(8, Math.round(m.h * k));
  // красный — основа высоты, зеленый — доля гор, синий — доля холмов
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = `rgb(${Math.round(baseOf(m) * 255)},0,0)`;
  g.fillRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, 0, 0);
  for (const it of areas) {
    const [b, mt, hl] = KH[it.kind];
    let P;
    try {
      P = new Path2D(areaD(it));
    } catch (e) {
      continue;
    }
    g.fillStyle = `rgb(${Math.round(b * 255)},${mt * 255},${hl * 255})`;
    g.fill(P, it.rings ? 'evenodd' : 'nonzero');
  }
  // сглаживание: берега и подножия — склоном, а не ступенькой
  const c2 = document.createElement('canvas');
  c2.width = W;
  c2.height = H;
  const g2 = c2.getContext('2d', { willReadFrequently: true });
  g2.filter = `blur(${Math.max(1, N / 90).toFixed(1)}px)`;
  g2.drawImage(c, 0, 0);
  const px = g2.getImageData(0, 0, W, H).data;
  // доли гор и холмов — размыты сильнее: склон от подножия к вершине, а не плато
  g2.filter = `blur(${Math.max(2, N / 24).toFixed(1)}px)`;
  g2.clearRect(0, 0, W, H);
  g2.drawImage(c, 0, 0);
  const pm = g2.getImageData(0, 0, W, H).data;
  // уровни «Высоты»: клетки в полклетки карты, у каждой клетки — наибольший уровень среди видимых слоев
  const s = (m.cell || 50) / 2,
    lv = new Map();
  for (const L of elev) for (const [key, v] of Object.entries(L.elev)) lv.set(key, Math.max(lv.get(key) || 0, Number(v) || 0));
  const nz = noise(m.id),
    sc = 9 / N, // частота шума: около девяти гребней на длинную сторону
    out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let h = px[i] / 255;
      const mt = pm[i + 1] / 255,
        hl = pm[i + 2] / 255;
      if (mt > 0.01) h += Math.pow(mt, 1.3) * (0.1 + 0.5 * nz(x * sc, y * sc));
      if (hl > 0.01) h += hl * (0.04 + 0.08 * nz(x * sc * 1.7 + 31, y * sc * 1.7 + 17));
      if (lv.size) {
        const key = Math.floor((x + 0.5) / k / s) + ',' + Math.floor((y + 0.5) / k / s);
        h += (lv.get(key) || 0) * LV;
      }
      out[y * W + x] = Math.max(0, Math.min(255, Math.round(h * 255)));
    }
  return { v: 1, w: W, h: H, d: toB64(out) };
}
// сетка высот из сцены → числа 0…1 (Float32Array w × h); null, если сетки нет или она испорчена
function heightArr(hg) {
  if (!hg || !hg.d || !(hg.w > 1) || !(hg.h > 1)) return null;
  try {
    const s = atob(hg.d);
    if (s.length !== hg.w * hg.h) return null;
    const a = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) / 255;
    return a;
  } catch (e) {
    return null;
  }
}
export { heightOf, heightArr, KH };
