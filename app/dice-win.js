import { G$ } from './reg.js';
import { HTM, $, esc, icon } from './util.js';
import { Chars } from './data-io.js';
import { MATS, FONTS, norm, base, pack } from './dice-look.js';
import { solid, fixTo, qMul, qFromTo } from './dice3d-geo.js';
import { make2D } from './dice3d-2d.js';
import { makeGL } from './dice3d-gl.js';
import { Dice3D } from './dice3d.js';
// Окно «Вид кубов»: материал, цвет, цвет цифр и шрифт с живым образцом. Без персонажа — общий вид (Qol), с персонажем —
// его собственный (c.dice, выключатель «Свои кубы»). Модуль ленивый (lazy.js, diceWin), вид — dice-look.js.
// VTT Workshop © Sardor Isakhodjaev
const COLORS = [
  ['#1f6fb2', 'Синий'],
  ['#16857e', 'Бирюзовый'],
  ['#9fd4ee', 'Ледяной'],
  ['#e8eef2', 'Белый'],
  ['#22272b', 'Черный'],
  ['#5b3d8f', 'Фиолетовый'],
  ['#8a1c2b', 'Красный'],
  ['#c9a227', 'Золотой'],
  ['#7a4a26', 'Коричневый'],
  ['#2f6b35', 'Зеленый'],
];
const INKS = [
  ['', 'Сам'],
  ['#ffffff', 'Белые'],
  ['#14181c', 'Черные'],
  ['#e9c65a', 'Золотые'],
  ['#7fe3ff', 'Голубые'],
];
const SHOW = [20, 12, 10, 8, 6, 4];
const sw = (k, L, v) =>
  `<div class="row gap wrap dwn-sw" role="group">${L.map(
    ([c, n]) =>
      `<button type="button" class="qol-d3sw${c === v ? ' on' : ''}${c ? '' : ' auto'}" data-dw="${k}" data-v="${c}"${c ? ` style="background:${c}"` : ''} aria-label="${n}" aria-pressed="${c === v}" data-tip="${n}">${c ? '' : 'A'}</button>`
  ).join(
    ''
  )}<label class="qol-d3own" data-tip="Свой цвет"><input type="color" data-dwc="${k}" value="${v || '#ffffff'}" aria-label="Свой цвет"></label></div>`;

async function open(c = null) {
  const Q = G$.Qol;
  let on = !c || !!(c.dice && c.dice.on),
    l = c && c.dice ? norm(c.dice) : base();
  const box = G$.Modal.open(
      HTM`<h2>${c ? 'Кубы: ' + esc(c.name || 'персонаж') : 'Вид кубов'}</h2>${
        c
          ? `<label class="chk"><input type="checkbox" data-dwon="1"${on ? ' checked' : ''}><span>Свои кубы у этого персонажа</span></label>`
          : ''
      }<div class="dwn-cv"><canvas aria-label="Образец кубов"></canvas></div><div data-dwb></div>`,
      'dwn'
    ),
    B = $('[data-dwb]', box),
    cv = $('.dwn-cv canvas', box);
  const html = () => {
    B.toggleAttribute('inert', !on);
    B.classList.toggle('off', !on);
    B.morphHTML = HTM`<div class="f"><span class="qch-l">Материал</span><div class="dwn-m">${Object.entries(MATS)
      .map(
        ([k, [n, d]]) =>
          `<button type="button" class="btn ghost sm${k === l.mat ? ' on' : ''}" data-dw="mat" data-v="${k}" aria-pressed="${k === l.mat}" data-tip="${d}">${n}</button>`
      )
      .join('')}</div></div>\
      <div class="f"><span class="qch-l">Цвет</span>${sw('color', COLORS, l.color)}</div>\
      <div class="f"><span class="qch-l">Цифры</span>${sw('ink', INKS, l.ink)}</div>\
      <div class="f"><span class="qch-l">Шрифт цифр</span><div class="row gap">${Object.entries(FONTS)
        .map(
          ([k, n]) =>
            `<button type="button" class="btn ghost sm${k === l.font ? ' on' : ''}" data-dw="font" data-v="${k}" aria-pressed="${k === l.font}">${n}</button>`
        )
        .join('')}</div></div>\
      <button type="button" class="btn ghost sm" data-dwtry="1">${icon('dice')}Бросить для пробы</button>`;
  };
  // образец: шесть кубов качаются при смене вида; без анимации — стоят
  const mode = Q.get('d3mode'),
    gl = mode === '2d' ? null : await makeGL(cv, { force: mode === '3d' }).catch(() => null),
    R = gl || make2D(cv);
  if (!R || !box.isConnected) return;
  const w = Math.min(520, cv.clientWidth || 480),
    // холст выше полосы (лишнее срезано): камера дальше, кубы у краев не искажены
    h = 276,
    step = w / SHOW.length;
  R.resize(w, h, 2, 25);
  const tilt = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)],
    dice = SHOW.map((n, i) => {
      const S = solid(n),
        up = qFromTo(S.dirs[S.val.indexOf(n)], [0, 1, 0]),
        x = ((i + 0.5) * step - w / 2) / 25,
        fr = Array.from({ length: 121 }, (_, k) => [x, 0.9, 0, ...qMul(tilt(0.28 * Math.sin((k / 120) * Math.PI * 2 + i)), up)]);
      return { n, kind: 'n', fr, fix: fixTo(S, up, n) };
    });
  // после смены вида кубы один раз качнутся и встанут: постоянная анимация за размытым фоном грузила бы слабый компьютер
  const still = Q.still && Q.still();
  let t0 = 0,
    going = false;
  const loop = now => {
    if (!box.isConnected) return;
    const k = Math.min(1, Math.max(0, now - t0) / 1500);
    R.frame(k * 120);
    going = k < 1;
    if (going) requestAnimationFrame(loop);
  };
  const paint = () => {
    R.start({ dice }, l);
    R.frame(0);
    t0 = performance.now();
    if (still || going) return;
    going = true;
    requestAnimationFrame(loop);
  };
  // окно закрыли — отдать видеокарте память
  const gone = setInterval(() => {
    if (box.isConnected) return;
    clearInterval(gone);
    if (R.dispose) R.dispose();
  }, 1000);
  html();
  paint();
  const save = () => {
    if (c) {
      c.dice = { on, ...l };
      Chars.commit(c, 'кубы');
    } else for (const [k, v] of Object.entries(l)) if (Q.get('d3' + k) !== v) Q.set('d3' + k, v);
  };
  const put = (k, v) => {
    l = norm({ ...l, [k]: v });
    html();
    paint();
    save();
  };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-dw]');
    if (b) return put(b.dataset.dw, b.dataset.v);
    if (e.target.closest('[data-dwtry]')) Dice3D.test(pack(l));
  });
  box.addEventListener('change', e => {
    if (e.target.dataset.dwc) return put(e.target.dataset.dwc, e.target.value);
    if (!e.target.dataset.dwon) return;
    on = e.target.checked;
    html();
    save();
  });
}
const DiceWin = { open };
export { DiceWin };
