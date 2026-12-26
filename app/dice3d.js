// 3D-кубы поверх экрана (просьба автора 20.12.2026: «возможность 3д броска дайсов на столе», «как опцию, которую игрок
// себе выбирает»). Ленивый модуль (lazy.js, запись dice3d): грузится при первом броске, если у этого игрока кубы включены.
// Итог решает генератор приложения (util-dice.js), кубы только показывают его: полет считается по механике
// (dice3d-geo.js), а на какую грань лечь — подгоняется поворотом симметрии, так что сверху всегда выпавшее число.
// Кубы: d4, d6, d8, d10, d12, d20, d% (два d10) и dF; наборы любого размера (до 24 кубов за бросок, остальные — в подписи).
// Отрисовка: three.js (dice3d-gl.js) или без видеокарты — Canvas 2D (dice3d-2d.js): сам, когда WebGL нет
// или он программный, и по выбору «2D». Слой — отдельный холст поверх всего, мимо щелчков: стол и окна не перерисовываются.
// Щелчок в любом месте или Esc — сразу итог; после итога — подпись «кто: сколько» цветом исхода и плавное исчезновение.
// Настройки у каждого свои (Qol: dice3d, d3speed, d3mode; вид — dice-look.js). Откуда броски — roll-fx.js.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { parseExpr, rollExpr } from './util-dice.js';
import { simulate, fixTo, upIndex, qMul, solid } from './dice3d-geo.js';
import { labelOf } from './dice3d-art.js';
import { base, unpack } from './dice-look.js';
import { make2D } from './dice3d-2d.js';
import { makeGL } from './dice3d-gl.js';

const SPEED = { slow: 0.7, normal: 1, fast: 1.6, turbo: 2.6 };
const STD = [4, 6, 8, 10, 12, 20];
const MAX = 24,
  HOLD = 1300,
  FADE = 350;
const Q = k => (G$.Qol && G$.Qol.get ? G$.Qol.get(k) : undefined);
// вид кубов: из броска; чужой по сети — если у себя не выключен
const look = x => ((!x.net || Q('d3their') !== false) && unpack(x.dl)) || base();

// ---------- что бросили ----------
// грани из броска util-dice.js: [{f, r, keep}] → [{f, v, drop}]
function fromParts(parts) {
  const out = [];
  for (const p of parts || [])
    if (p && Array.isArray(p.r)) p.r.forEach((v, i) => out.push({ f: p.f, v, drop: Array.isArray(p.keep) && !p.keep.includes(i) }));
  return out;
}
// запись чата из сети: грани — разметкой partsHTML, размеры кубов — из выражения («3d6 против 12», «2d6+1d8», «d20»)
function fromHtml(html, expr) {
  const tp = document.createElement('template');
  tp.innerHTML = String(html || '');
  const faces = [...tp.content.querySelectorAll('span.face')].map(s =>
    s.classList.contains('num')
      ? { v: Number(s.textContent), drop: s.classList.contains('drop') }
      : { F: s.classList.contains('p') ? 1 : s.classList.contains('m') ? -1 : 0 }
  );
  const e = String(expr || '')
      .replace(/\s*против.*$/, '')
      .trim(),
    sizes = [];
  if (e === 'd20') faces.forEach(() => sizes.push(20));
  else
    try {
      for (const t of parseExpr(e)) if (t.n) for (let i = 0; i < t.n; i++) sizes.push(t.f);
    } catch (err) {
      /* выражение не разобрать — кубы по числам не показать */
    }
  const out = [];
  faces.forEach((fc, i) => {
    if ('F' in fc) out.push({ f: 'F', v: fc.F, drop: false });
    else if (sizes[i] && Number.isFinite(fc.v)) out.push({ f: sizes[i], v: fc.v, drop: fc.drop });
  });
  return out;
}
// кубы для полета: d% — два d10 (десятки и единицы), dF — d6 с «+», «−» и пустыми; d2, d3, d7… не показываются
function expand(list) {
  const out = [];
  for (const d of list) {
    if (d.f === 'F') {
      const o = d.v > 0 ? [1, 2] : d.v < 0 ? [5, 6] : [3, 4];
      out.push({ n: 6, kind: 'F', target: o[Math.floor(Math.random() * 2)] });
    } else if (d.f === 100 && d.v >= 1 && d.v <= 100) {
      const t = Math.floor((d.v % 100) / 10),
        u = d.v % 10;
      out.push({ n: 10, kind: 't', target: t || 10, dim: d.drop });
      out.push({ n: 10, kind: 'u', target: u || 10, dim: d.drop });
    } else if (STD.includes(d.f) && d.v >= 1 && d.v <= d.f) out.push({ n: d.f, kind: 'n', target: d.v, dim: d.drop });
  }
  return out;
}

// ---------- слой поверх экрана ----------
let box = null,
  cv3 = null,
  cv2 = null,
  cap = null,
  run = null,
  raf = 0;
const gl = { r: null, failed: '', slow: false };
let r2 = null;
// слой — в теневом DOM своего узла: показ, скрытие и подпись не задевают наблюдателей страницы (подгонка шапки, флаги),
// узел в документе добавляется один раз и дальше не меняется
let host = null;
function ensure() {
  if (host && host.isConnected) return;
  host = document.createElement('div');
  host.className = 'd3-host';
  host.dataset.mkeep = '1';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;inset:0;z-index:8500;pointer-events:none';
  const sh = host.attachShadow({ mode: 'open' }),
    l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'css/dice3d.css';
  box = document.createElement('div');
  box.className = 'd3-box';
  box.hidden = true;
  cv3 = document.createElement('canvas');
  cv2 = document.createElement('canvas');
  cv3.className = cv2.className = 'd3-cv';
  cap = document.createElement('div');
  cap.className = 'd3-cap';
  cap.hidden = true;
  box.append(cv3, cv2, cap);
  sh.append(l, box);
  document.body.appendChild(host);
}
async function renderer() {
  const want = ['3d', '2d'].includes(Q('d3mode')) ? Q('d3mode') : 'auto';
  if (want !== '2d' && !(want === 'auto' && gl.slow)) {
    if (gl.r && gl.r.lost()) gl.r = null;
    if (!gl.r && gl.failed !== want) {
      try {
        gl.r = await makeGL(cv3, { force: want === '3d' });
      } catch (e) {
        console.warn('3D-кубы: WebGL не запустился', e);
        gl.r = null;
      }
      if (!gl.r) gl.failed = want;
    }
    if (gl.r) {
      cv3.hidden = false;
      cv2.hidden = true;
      return gl.r;
    }
  }
  r2 = r2 || make2D(cv2);
  cv3.hidden = true;
  cv2.hidden = false;
  return r2;
}
function finish() {
  cancelAnimationFrame(raf);
  raf = 0;
  if (run) run.R.clear();
  run = null;
  if (box) {
    box.hidden = true;
    box.style.opacity = '';
    cap.hidden = true;
  }
}
// подпись итога: кто бросал и сколько, цветом исхода (roll-fx.js); рядом с упавшими кубами
function caption(r) {
  if (!r.cap) return;
  const RF = G$.RollFx,
    o = RF ? RF.outcome(r.cap.verdict, r.cap.crit) : null,
    pts = r.dice.map(d => r.R.project(d.fr[d.fr.length - 1].slice(0, 3))),
    cx = pts.reduce((s, p) => s + p[0], 0) / pts.length,
    cy = Math.min(...pts.map(p => p[1]));
  cap.textContent = '';
  const b = document.createElement('b');
  b.textContent = String(r.cap.total ?? '');
  if (o && o.k) b.style.color = o.col;
  if (r.cap.who) {
    const w = document.createElement('span');
    w.textContent = r.cap.who;
    cap.append(w);
  }
  cap.append(b);
  if (o && o.k) {
    const s = document.createElement('small');
    s.textContent = `${o.ic} ${o.w}`;
    s.style.color = o.col;
    cap.append(s);
  }
  if (r.more) {
    const m = document.createElement('small');
    m.textContent = `и еще кубов: ${r.more}`;
    cap.append(m);
  }
  cap.hidden = false;
  const W = innerWidth,
    w = cap.offsetWidth || 120,
    h = cap.offsetHeight || 40;
  cap.style.left = Math.max(8, Math.min(W - w - 8, cx - w / 2)) + 'px';
  cap.style.top = Math.max(8, Math.min(innerHeight - h - 8, cy - h - 34)) + 'px';
}
function tick(now) {
  const r = run;
  if (!r) return;
  const sp = SPEED[Q('d3speed')] || 1,
    end = r.frames - 1;
  if (r.last) {
    // медленный компьютер: в 3D — сначала меньше точек, потом следующие броски в 2D (режим «Сам»)
    const dt = now - r.last;
    r.slow = dt > 45 ? r.slow + 1 : Math.max(0, r.slow - 1);
    if (r.R.kind === '3d' && r.slow > 12) {
      if (!r.cut) ((r.cut = true), r.R.pixelRatio(1), (r.slow = 0));
      else gl.slow = true;
    }
  }
  r.last = now;
  const f = r.skip ? end : Math.max(0, Math.min(end, ((now - r.t0) / 1000) * 60 * sp));
  if (f >= end && r.end == null) {
    r.end = now;
    caption(r);
  }
  r.R.frame(f);
  if (r.end != null) {
    const held = now - r.end,
      hold = r.quick ? 250 : HOLD;
    if (held > hold) box.style.opacity = String(Math.max(0, 1 - (held - hold) / FADE));
    if (held > hold + FADE) return finish();
  }
  raf = requestAnimationFrame(tick);
}
// щелчок или Esc: летят — сразу итог; лежат — убрать. Щелчок уходит дальше (слой щелчкам не мешает)
function onSkip(e) {
  if (!run) return;
  if (e.type === 'keydown') {
    if (e.key !== 'Escape') return;
    if (run.end == null) (e.stopImmediatePropagation(), e.preventDefault());
  }
  if (run.end == null) run.skip = true;
  else run.quick = true;
}
let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  addEventListener('pointerdown', onSkip, true);
  addEventListener('keydown', onSkip, true);
  addEventListener('resize', () => run && finish());
}
let last = null;
// x: {parts} (свой бросок) или {html, expr} (запись чата из сети); who, total, verdict, crit — для подписи
async function play(x) {
  if (!x || document.hidden) return false;
  const list = x.parts ? fromParts(x.parts) : fromHtml(x.html, x.expr),
    all = expand(list);
  if (!all.length) return false;
  ensure();
  wire();
  const dice = all.slice(0, MAX),
    R = await renderer(),
    w = innerWidth,
    h = innerHeight,
    px = Math.max(46, Math.min(84, Math.min(w, h) / 10)),
    ppu = px / 2;
  finish();
  R.resize(w, h, 1.5, ppu);
  const sim = simulate(
    dice.map(d => ({ n: d.n })),
    { W: w / 2 / ppu - 1.3, D: h / 2 / ppu - 1.3 }
  );
  sim.dice.forEach((s, i) => {
    dice[i].fr = s.fr;
    dice[i].fix = fixTo(s.S, s.qf, dice[i].target);
  });
  const lk = look(x);
  R.start({ dice }, lk);
  box.hidden = false;
  box.style.opacity = '';
  cap.hidden = true;
  run = {
    R,
    dice,
    frames: sim.frames,
    t0: performance.now(),
    slow: 0,
    more: all.length - dice.length,
    cap: { who: String(x.who || '').slice(0, 60), total: x.total, verdict: x.verdict || '', crit: x.crit || '' },
  };
  // для проверок: какие числа легли сверху (по последнему кадру и повороту модели)
  last = {
    mode: R.kind,
    look: lk,
    dice: dice.map(d => {
      const S = solid(d.n),
        fr = d.fr[d.fr.length - 1],
        up = upIndex(S, qMul(fr.slice(3), d.fix)),
        val = S.val[up];
      return { n: d.n, kind: d.kind, target: d.target, up: val, label: S.n === 4 ? String(val) : labelOf(d.kind, d.n, val) };
    }),
    frames: sim.frames,
  };
  raf = requestAnimationFrame(tick);
  return true;
}
// пробный бросок из настроек: по одному кубу каждого вида
function test(dl) {
  const r = rollExpr('1d4+1d6+1d8+1d10+1d12+1d20+1d100');
  return play({ parts: r.parts, who: 'Пробный бросок', total: r.total, dl });
}
const Dice3D = {
  play,
  test,
  stop: finish,
  last: () => last,
  busy: () => !!run,
  el: sel => (host && host.shadowRoot ? host.shadowRoot.querySelector(sel) : null),
};
if (typeof window !== 'undefined') window.__vttD3 = Dice3D;
export { Dice3D, fromHtml, fromParts, expand };
