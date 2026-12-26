import { TS } from './table-state.js';
// Стол в 2D: карта нижних этажей под открытым (галочка «ниже» у этажей; по мотивам Levels и Depth Blur, код свой). Видно ее
// там, где картинка открытого этажа прозрачна. Чем глубже этаж, тем сильнее он размыт. Только у ведущего.
// VTT Workshop © Sardor Isakhodjaev
let kept = null; // { sig, c } — готовая картинка: размытие считается один раз
function below(T) {
  if (TS.player || TS.preview || !TS.ui.below) return null;
  const L = [-1, -2, -3]
    .map(d => T.floorNext(d))
    .filter(s => s && s.map)
    .map(s => ({ s, im: T.img(s.map) }))
    .filter(q => q.im);
  if (!L.length) return null;
  const { w, h } = TS.sc,
    sig = [TS.sc.id, w, h, ...L.map(q => q.s.id + q.s.map.length + q.s.map.slice(-40))].join('|');
  if (kept && kept.sig === sig) return kept.c;
  const k = Math.min(1, 1600 / Math.max(w, h)),
    c = document.createElement('canvas'),
    g = c.getContext('2d'),
    cell = (Number(TS.sc.grid.size) || 70) * k;
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  L.forEach((q, i) => (q.d = i + 1));
  for (const q of L.reverse()) {
    g.filter = `blur(${(cell * 0.05 * q.d).toFixed(1)}px) brightness(${1 - 0.18 * q.d})`;
    g.drawImage(q.im, 0, 0, q.s.w * k, q.s.h * k);
  }
  kept = { sig, c };
  return c;
}
export { below };
