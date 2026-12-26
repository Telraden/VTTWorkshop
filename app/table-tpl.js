import { TS } from './table-state.js';
import { Vfx } from './table-vfx.js';
import { toast } from './util.js';
// Стол: кого задевает область (по мотивам Volumetric Templates, решение автора 26.12.2026; код свой).
//  — порог: сколько места токена должна накрыть область (середина, касание, четверть, половина, целиком);
//  — объем: область занимает и высоту — шар, конус, луч, куб вокруг точки на своей высоте; летящий над огнем не задет;
//  — «Сразу в цели»: поставил область — все, кто в ней, уже выбраны целями;
//  — вид: цвет и рисунок стихии (в 3D — map-3d-vol.js).
// Выбор помнится на этом компьютере, а у поставленной области он свой (part, vol, z, el): игроки видят тот же расчет.
// VTT Workshop © Sardor Isakhodjaev
const { ELEM } = Vfx,
  KEY = 'vtt:tpl',
  CONE = Math.atan(0.5); // как у линейки: ширина конуса равна длине
const PART = { mid: 'середина в области', touch: 'хоть краем', 25: 'на четверть', 50: 'наполовину', 100: 'целиком' };
let P = null,
  kit = null;
const pref = () => {
  if (!P)
    try {
      P = { part: 'mid', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    } catch (e) {
      P = { part: 'mid' };
    }
  return P;
};
// цвет стихии: средний из трех цветов эффекта
const elCol = k => (ELEM[k] && k !== 'magic' ? '#' + ELEM[k][1][1].split(',').map(v => Number(v).toString(16).padStart(2, '0')).join('') : ''); // prettier-ignore
const opt = (L, cur) => L.map(([v, n]) => `<option value="${v}"${String(cur || '') === v ? ' selected' : ''}>${n}</option>`).join('');

function makeTpl(T) {
  kit = T;
  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0),
    unit = () => Number(TS.sc.grid.unit) || 1;
  // высота середины области над картой, в единицах сцены: от земли под точкой
  const z0 = t => T.feet({ x: t.pts[0], y: t.pts[1], size: 0, elev: num(t.z) });
  // половина толщины области в точке (точки карты)
  function thick(t, x, y) {
    const [x1, y1, x2, y2] = t.pts,
      L = Math.hypot(x2 - x1, y2 - y1),
      d = Math.hypot(x - x1, y - y1);
    if (t.shape === 'circle') return Math.sqrt(Math.max(0, L * L - d * d));
    if (t.shape === 'cone') return d * Math.tan(CONE);
    if (t.shape === 'beam') return T.cell() / 2;
    return Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)); // куб стоит на своей высоте
  }
  function tall(t, k, x, y) {
    const c = T.cell() / unit(),
      a = z0(t) * c,
      h = thick(t, x, y),
      lo = T.feet(k) * c,
      hi = lo + T.tokH(k) * c;
    return t.shape === 'square' ? hi > a && lo < a + h : hi > a - h && lo < a + h;
  }
  // токен k задет областью t
  function hits(t, k) {
    const [cx, cy] = T.tc(k),
      part = t.part || 'mid',
      at = (x, y) => T.inTpl(t, x, y) && (!t.vol || tall(t, k, x, y));
    if (part === 'mid') return at(cx, cy);
    const r = ((Number(k.size) || 1) * T.cell()) / 2,
      n = 12;
    let all = 0,
      on = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = ((i + 0.5) / n) * 2 - 1,
          y = ((j + 0.5) / n) * 2 - 1;
        if (x * x + y * y > 1) continue;
        all++;
        if (at(cx + x * r, cy + y * r)) on++;
      }
    return part === 'touch' ? on > 0 : (on / all) * 100 >= Number(part) - 0.01;
  }
  // выбор из панели — новой области (и той, которую еще тянут)
  function props() {
    const q = pref(),
      o = { part: q.part, color: TS.style.color };
    if (q.vol) Object.assign(o, { vol: 1, z: num(q.z) });
    if (ELEM[q.el]) Object.assign(o, { el: q.el, color: elCol(q.el) || '#b06cff' });
    return o;
  }
  // область поставлена
  const placed = () => {
    TS.measure = null;
    if (pref().auto) T.targets.fromTpl();
  };
  function html() {
    const q = pref();
    return `<select data-tpo="part" data-tip="Сколько места токена должна накрыть область, чтобы его задело" aria-label="Кого задевает область">${opt(Object.entries(PART), q.part)}</select>\
<select data-tpo="el" data-tip="Цвет и рисунок области" aria-label="Стихия области">${opt([['', 'свой цвет'], ...Object.entries(ELEM).map(([k, v]) => [k, v[0]])], q.el)}</select>\
<label class="chk small" data-tip="Поставленная область сразу выбирает целями всех, кого задела"><input type="checkbox" data-tpo="auto"${q.auto ? ' checked' : ''}><span>Сразу в цели</span></label>\
<label class="chk small" data-tip="Область занимает и высоту: кто летит выше или стоит ниже, того не заденет"><input type="checkbox" data-tpo="vol"${q.vol ? ' checked' : ''}><span>Объем</span></label>\
${q.vol ? `<label class="small row gap" style="flex-wrap:nowrap">на высоте<input type="number" step="0.5" data-tpo="z" value="${num(q.z)}" style="width:4.5rem" aria-label="Высота середины области, ${TS.sc.grid.unitName || ''}"></label>` : ''}`;
  }
  return { hits, props, placed, html, z0, thick };
}
document.addEventListener('change', e => {
  const t = e.target,
    k = t && t.dataset && t.dataset.tpo;
  if (!k || !TS.root || !TS.root.contains(t)) return;
  pref()[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) || 0 : t.value;
  localStorage.setItem(KEY, JSON.stringify(P));
  if (k === 'auto' && t.checked && !TS.mKeep) toast('Цели выбираются, когда включено «Оставлять»');
  const sb = TS.root.querySelector('.tb-sub');
  if (sb && kit && k === 'vol') sb.morphHTML = kit.subBar();
  if (kit) kit.draw();
});
export { makeTpl, elCol };
