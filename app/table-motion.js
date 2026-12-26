import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, esc, toast } from './util.js';
import { FLOORS, floorTex } from './wall-mats.js';
// Стол: движущиеся плитки (решение автора 26.12.2026 по Tile Scroll: «12 да»): покрытие рисунка плывет (вода, облака, лава,
// любое другое или своя картинка), обстановка и токен без персонажа вращаются (шестерня, мельница, портал).
// Рисунок: d.mvd — куда (градусы, 0 — вправо), d.mvs — клеток в секунду, d.patImg — своя картинка-плитка. Токен: t.spin —
// оборотов в минуту, минус — против часовой. Вращение только на вид: поворот предмета и обзор за ним не меняются.
// Кадры идут, пока движущееся есть на экране, до 25 в секунду; в 3D плитки стоят (вода там своя). Выключатель — «Движение
// плиток» (Qol tileMove), «меньше движения» в системе — тоже стоп. VTT Workshop © Sardor Isakhodjaev
const GEN = {
  'mv-water': ['вода, течет', [[14, 58, 92], [38, 110, 150], [170, 220, 240]], 255],
  'mv-cloud': ['облака, плывут', [[210, 222, 232], [232, 240, 246], [255, 255, 255]], 0],
  'mv-lava': ['лава, течет', [[60, 12, 6], [196, 60, 14], [255, 210, 90]], 255],
}; // prettier-ignore
for (const [k, v] of Object.entries(GEN)) FLOORS.push([k, v[0]]);
const N = 256,
  made = new Map();
// бесшовный узор: сумма волн с целым числом периодов на плитку — края сходятся сами
function gen(k) {
  if (made.has(k)) return made.get(k);
  const [, C, base] = GEN[k],
    c = document.createElement('canvas');
  c.width = c.height = N;
  const x = c.getContext('2d'),
    I = x.createImageData(N, N),
    w = (Math.PI * 2) / N,
    // номера волн подобраны так, чтобы повторов не было видно
    W = [[1, 2, 0.3], [2, -1, 1.7], [3, 1, 4.1], [-2, 3, 2.2], [4, -3, 5.3], [1, -5, 0.9], [5, 4, 3.4]]; // prettier-ignore
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const wx = i + 9 * Math.sin(w * (2 * j + 40)) + 5 * Math.sin(w * (3 * i - 2 * j)),
        wy = j + 9 * Math.sin(w * (2 * i + 90)) + 5 * Math.sin(w * (2 * i + 3 * j));
      let v = 0;
      W.forEach(([a, b, f], n) => (v += Math.sin(w * (a * wx + b * wy) + f) / (1 + n * 0.45)));
      v = Math.max(0, Math.min(1, 0.5 + v / 5));
      // вода и лава — тонкие светлые жилки, облака — мягкие пятна
      const s = base ? Math.pow(1 - Math.abs(v * 2 - 1), 6) : 0,
        u = base ? v * 0.8 : v,
        q = (a, b, t) => a + (b - a) * t,
        p = (j * N + i) * 4;
      for (let z = 0; z < 3; z++) I.data[p + z] = q(q(C[0][z], C[1][z], u), C[2][z], s);
      I.data[p + 3] = base || Math.max(0, Math.min(1, (v - 0.42) * 2.6)) * 225;
    }
  x.putImageData(I, 0, 0);
  made.set(k, c);
  return c;
}
const calm = () =>
  (G$.Qol && G$.Qol.get('tileMove') === false) ||
  !!TS.d3 ||
  (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const sec = () => Date.now() / 1000;
// скорость покрытия: у воды, облаков и лавы своя, пока ее не выбрали
const speed = d => (d.mvs !== undefined && d.mvs !== '' ? Number(d.mvs) || 0 : GEN[d.pat] && !d.patImg ? 0.25 : 0);
const spin = t => (t.charId ? 0 : Number(String(t.spin || 0).replace(',', '.')) || 0);
function makeMotion(T) {
  let timer = 0;
  const M = {
    // картинка покрытия рисунка
    tex: d => (d.patImg && T.img(d.patImg)) || (GEN[d.pat] ? gen(d.pat) : floorTex(d.pat)),
    // сторона плитки, клеток
    size: d => (GEN[d.pat] && !d.patImg ? 5 : 2),
    // сдвиг плитки, точек сцены; w и h — ее размер
    shift(d, w, h) {
      const v = speed(d);
      if (!v || calm()) return [0, 0];
      const a = ((Number(d.mvd) || 0) * Math.PI) / 180,
        s = v * T.cell() * sec();
      return [(Math.cos(a) * s) % w, (Math.sin(a) * s) % h];
    },
    // поворот, радиан
    turn: t => (spin(t) && !calm() ? ((((sec() / 60) * spin(t)) % 1) + 1) * Math.PI * 2 : 0),
    // картинка токена с вращением вокруг центра и переворотом при смене облика (table-faces.js)
    around(c, t, cx, cy) {
      const a = M.turn(t),
        q = T.faces.squash(t);
      if (!a && q === 1) return;
      c.translate(cx, cy);
      c.rotate(a);
      c.scale(q, 1);
      c.translate(-cx, -cy);
    },
    // после кадра: на экране есть движение — следующий кадр
    next(R) {
      if (timer || calm() || !TS.sc || document.hidden) return false;
      const g = T.cell(),
        on = (a, b, c, d) => c >= R[0] && a <= R[2] && d >= R[1] && b <= R[3],
        live =
          (TS.sc.tokens || []).some(
            t =>
              spin(t) &&
              !(t.hidden && TS.player) &&
              on(t.x - g, t.y - g, t.x + (Number(t.size) || 1) * g + g, t.y + (Number(t.size) || 1) * g + g)
          ) ||
          (TS.sc.drawings || []).some(
            d => (d.pat || d.patImg) && d.type !== 'text' && speed(d) && !(d.gm && TS.player) && on(...T.bbox(d))
          );
      if (live)
        timer = setTimeout(() => {
          timer = 0;
          T.draw();
        }, 40);
      return live;
    },
    // ---------- поля в панелях ----------
    drawHTML(d) {
      if (!d.pat && !d.patImg)
        return `<button type="button" class="btn ghost sm" data-tpatimg="1" data-tip="Картинка повторяется плиткой по всей области">Своя картинка покрытия…</button>`;
      const o = (L, v) => L.map(([k, n]) => `<option value="${k}"${String(v ?? '') === k ? ' selected' : ''}>${n}</option>`).join('');
      return HTM`<div class="grid2 small"><label class="f">Покрытие движется<select data-td="mvs">${o(
        [['', GEN[d.pat] ? 'медленно' : 'нет'], ...(GEN[d.pat] ? [['0', 'нет']] : [['0.25', 'медленно']]), ['0.5', 'спокойно'], ['1', 'быстро'], ['2.5', 'очень быстро']], // prettier-ignore
        d.mvs
      )}</select></label><label class="f">Куда<select data-td="mvd">${o(
        [['', 'вправо'], ['45', 'вправо и вниз'], ['90', 'вниз'], ['135', 'влево и вниз'], ['180', 'влево'], ['225', 'влево и вверх'], ['270', 'вверх'], ['315', 'вправо и вверх']], // prettier-ignore
        d.mvd
      )}</select></label></div><button type="button" class="btn ghost sm" data-tpatimg="${d.patImg ? '' : 1}">${d.patImg ? 'Убрать свою картинку' : 'Своя картинка покрытия…'}</button>`;
    },
    tokHTML: t =>
      t.charId
        ? ''
        : `<label class="f" data-tip="Шестерня, мельница, портал. Со знаком минус — против часовой стрелки. Обзор и направление не меняются">Вращение, оборотов в минуту<input data-tt="spin" inputmode="decimal" value="${esc(t.spin || '')}" placeholder="стоит"></label>`,
    async pick(b) {
      const d = TS.selDraw;
      if (!d) return;
      if (!b.dataset.tpatimg) delete d.patImg;
      else {
        const src = await api.imgPick({ ref: true });
        if (!src) return;
        if (!T.img(src)) toast('Картинка загружается');
        d.patImg = src;
        if (d.type === 'free' || d.type === 'line') toast('Покрытие видно у замкнутых рисунков');
      }
      T.save();
      T.panel();
      T.draw();
    },
  };
  return M;
}
export { makeMotion };
