import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { vfxTex } from './wall-mats.js';
// номер эффекта — свой счетчик, а не uid(): вид не должен сдвигать случайные числа бросков (эталон сценариев)
let fxN = 0;
const fxId = () => 'fx' + Date.now().toString(36) + '-' + ++fxN;
// Визуальные эффекты на столе (по мотивам эффектов Roll20): взрыв, волна, луч, струя (конус) и брызги разных стихий.
// Ведущий ставит эффект инструментом «Эффекты»: щелчок — взрыв, волна или брызги в точке; протянуть — луч или струя.
// Эффект уходит игрокам вместе со сценой (sc._fx: последние несколько, живут несколько секунд) и проигрывается у них один раз.
// Цвета стихий выбраны по просьбе автора (огонь, кровь и святой свет — исключение из холодной палитры).
// VTT Workshop © Sardor Isakhodjaev
// как в Roll20: струя, луч и снаряд наводятся протяжкой; горение и свечение идут, пока зажата кнопка; взрыв, волна и брызги — в точке
const KINDS = [
  ['cone', 'Струя · навести'],
  ['beam', 'Луч · навести'],
  ['rocket', 'Снаряд · навести'],
  ['burn', 'Горение · держать'],
  ['glow', 'Свечение · держать'],
  ['burst', 'Взрыв · в точке'],
  ['nova', 'Волна · в точке'],
  ['splat', 'Брызги · в точке'],
];
// стихия: [название, цвета от ядра к краю, смешение]
const ELEM = {
  fire: ['Огонь', ['255,236,150', '255,138,36', '196,38,14'], 'lighter'],
  frost: ['Лед', ['240,255,255', '143,227,255', '47,143,214'], 'lighter'],
  lightning: ['Молния', ['255,255,255', '191,230,255', '106,125,255'], 'lighter'],
  acid: ['Кислота', ['230,255,154', '123,224,74', '46,139,42'], 'lighter'],
  holy: ['Святой свет', ['255,252,224', '255,230,138', '255,201,74'], 'lighter'],
  shadow: ['Тьма', ['182,156,255', '90,61,154', '20,12,40'], 'source-over'],
  arcane: ['Магия', ['255,214,255', '199,125,255', '106,43,217'], 'lighter'],
  water: ['Вода', ['224,247,255', '92,200,255', '31,111,178'], 'lighter'],
  smoke: ['Дым', ['208,214,220', '138,148,158', '58,64,72'], 'source-over'],
  blood: ['Кровь', ['255,138,138', '194,29,29', '90,9,9'], 'source-over'],
  charm: ['Чары', ['255,214,240', '236,94,190', '150,30,120'], 'lighter'],
  death: ['Смерть', ['120,120,130', '40,40,48', '5,5,8'], 'source-over'],
  slime: ['Слизь', ['200,255,170', '70,230,90', '20,120,40'], 'source-over'],
  magic: ['Магия', ['255,255,255', 'rainbow', 'rainbow'], 'lighter'],
};
// цвет точки у кнопки стихии
const DOT = {
  fire: '#e8411c',
  frost: '#5f6fd0',
  lightning: '#9fd4ff',
  acid: '#22c55e',
  holy: '#b8902c',
  shadow: '#5a3d9a',
  arcane: '#c77dff',
  water: '#1d2f9a',
  smoke: '#9aa0a6',
  blood: '#a3121a',
  charm: '#d63fa8',
  death: '#111111',
  slime: '#39e75f',
  magic: 'conic-gradient(#f55,#fd5,#5f5,#5ff,#55f,#f5f,#f55)',
};
// радуга магии: цвет по номеру частицы
const RB = ['255,90,90', '255,210,80', '90,240,110', '80,230,255', '110,120,255', '240,100,255'];
// виды и стихии, которые рисуют другие модули (table-autofx.js): вид → рисование и длительность; в списки выбора не входят
const EXTRA = {},
  TINT = {};
// игроку под туманом: чего не видно, того эффект не выдает. Цель видна, а стрелок нет — след начинается у самой цели
function seeing(A) {
  const T = G$.Table && G$.Table.kit,
    e = A.e;
  if (!TS.player || !T || !T.fogOn() || !T.seesPoint) return true;
  if (!T.seesPoint(e.x2, e.y2)) return false;
  if (!T.seesPoint(e.x, e.y)) {
    A.L = Math.min(A.L, cellPx() * 0.8);
    e.x = e.x2 - Math.cos(A.ang) * A.L;
    e.y = e.y2 - Math.sin(A.ang) * A.L;
  }
  return true;
}
const kick = () => G$.Table && G$.Table.kit && G$.Table.kit.draw && G$.Table.kit.draw();
const LIVE = 6000; // сколько миллисекунд эффект хранится в сцене для игроков
const seen = new Set(),
  act = []; // идущие эффекты: { e, t0, P }
const now = () => performance.now();
const rnd = (a, b) => a + Math.random() * (b - a);
function cellPx() {
  return (TS.sc && TS.sc.grid && TS.sc.grid.size) || 100;
}
// частицы эффекта при запуске
function build(e) {
  const c = cellPx(),
    R = (Number(e.r) || 2) * c,
    P = [],
    dx = e.x2 - e.x,
    dy = e.y2 - e.y,
    L = Math.hypot(dx, dy) || c * 4,
    ang = Math.atan2(dy, dx);
  const add = (n, f) => {
    for (let i = 0; i < n; i++) P.push(f(i));
  };
  if (EXTRA[e.k]) return { P, R, L, ang };
  if (e.k === 'burst')
    add(110, () => {
      const a = rnd(0, 6.283),
        v = rnd(0.25, 1) * R * 1.6;
      return { x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.5, 1.1), s: rnd(0.12, 0.3) * c, d: 0 };
    });
  else if (e.k === 'nova')
    add(70, () => {
      const a = rnd(0, 6.283),
        v = R / 0.7;
      return { x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.75, s: rnd(0.08, 0.18) * c, d: 0 };
    });
  else if (e.k === 'splat')
    add(55, () => {
      const a = rnd(0, 6.283),
        v = rnd(0.2, 1) * R * 2.2;
      return {
        x: e.x,
        y: e.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rnd(0.25, 0.55),
        s: rnd(0.08, 0.22) * c,
        d: 0,
        stay: rnd(1.2, 2.2),
      };
    });
  else if (e.k === 'cone')
    // струя: частицы вылетают весь первый 0,6 с в пределах ±30° и долетают до конца
    add(160, i => {
      const a = ang + rnd(-0.52, 0.52) * rnd(0.3, 1),
        v = (L / 0.55) * rnd(0.75, 1.1);
      return { x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.55, s: rnd(0.12, 0.3) * c, d: (i / 160) * 0.6 };
    });
  else if (e.k === 'rocket')
    // снаряд: голова летит от источника к цели, за ней хвост искр; в конце — взрыв
    add(70, i => {
      const a = rnd(0, 6.283);
      return {
        trail: true,
        u: i / 70,
        vx: Math.cos(a) * c * 0.5,
        vy: Math.sin(a) * c * 0.5,
        life: rnd(0.25, 0.45),
        s: rnd(0.08, 0.16) * c,
        d: 0,
      };
    });
  else if (e.k === 'burn')
    add(26, () => {
      const a = rnd(0, 6.283),
        d = rnd(0, 0.5) * c;
      return {
        x: e.x + Math.cos(a) * d,
        y: e.y + Math.sin(a) * d,
        vx: rnd(-0.3, 0.3) * c,
        vy: -rnd(0.4, 1.2) * c,
        life: rnd(0.4, 0.8),
        s: rnd(0.15, 0.32) * c,
        d: rnd(0, 0.15),
      };
    });
  else if (e.k === 'glow')
    add(10, () => {
      const a = rnd(0, 6.283);
      return { x: e.x, y: e.y, vx: Math.cos(a) * c * 0.5, vy: Math.sin(a) * c * 0.5, life: rnd(0.4, 0.7), s: rnd(0.05, 0.1) * c, d: 0 };
    });
  else if (e.k === 'beam')
    add(60, () => {
      const u = Math.random(),
        a = rnd(0, 6.283);
      return {
        x: e.x + dx * u,
        y: e.y + dy * u,
        vx: Math.cos(a) * c * 0.6,
        vy: Math.sin(a) * c * 0.6,
        life: rnd(0.3, 0.7),
        s: rnd(0.05, 0.12) * c,
        d: rnd(0, 0.5),
      };
    });
  return { P, R, L, ang };
}
function start(e) {
  if (!e || seen.has(e.id)) return;
  seen.add(e.id);
  act.push({ e, t0: now(), ...build(e) });
}
// ведущий: новый эффект — в сцену (для игроков) и сразу проиграть здесь
function fire(e) {
  if (!TS.sc) return null;
  const x = { id: fxId(), t: Date.now(), r: 2, el: 'fire', ...e };
  const L = (TS.sc._fx || []).filter(q => Date.now() - q.t < LIVE);
  L.push(x);
  TS.sc._fx = L.slice(-24);
  start(x);
  return x;
}
// у всех: новые эффекты из пришедшей сцены (старше LIVE — уже не играются)
// Часы ведущего и игрока могут расходиться, поэтому время эффекта (часы ведущего) сравнивается только у ведущего;
// у игрока при первом приходе сцены все прежние эффекты считаются увиденными, играются только пришедшие потом.
let seenSc = null;
function sync() {
  const L = (TS.sc && TS.sc._fx) || [],
    sid = TS.sc && TS.sc.id;
  if (sid !== seenSc) {
    seenSc = sid;
    seen.clear();
    if (TS.netp || TS.player) {
      for (const e of L) seen.add(e.id);
      return;
    }
  }
  for (const e of L) if (!seen.has(e.id) && (TS.netp || TS.player || Date.now() - e.t < LIVE)) start(e);
  if (seen.size > 200) for (const id of [...seen].slice(0, seen.size - 100)) seen.delete(id);
}
const DUR = { burst: 1.3, nova: 0.9, splat: 2.4, cone: 1.2, beam: 1.0, rocket: 2.2, burn: 0.95, glow: 0.8 };
// снаряд летит со скоростью 20 клеток в секунду, но не меньше 0,25 и не больше 0,9 с
const flight = A => Math.max(0.25, Math.min(0.9, A.L / (cellPx() * 20)));
// кадр: true — эффекты еще идут (нужен следующий кадр)
function draw(c) {
  sync();
  if (!act.length) return false;
  const tn = now();
  for (let i = act.length - 1; i >= 0; i--) {
    const A = act[i],
      t = (tn - A.t0) / 1000,
      e = A.e,
      [, col0, mode] = ELEM[e.el] || TINT[e.el] || ELEM.fire,
      col = col0[1] === 'rainbow' ? [col0[0], RB[Math.floor(t * 6) % 6], RB[(Math.floor(t * 6) + 2) % 6]] : col0;
    if (t > (DUR[e.k] || 1.2)) {
      act.splice(i, 1);
      continue;
    }
    c.save();
    c.globalCompositeOperation = mode;
    if (EXTRA[e.k]) {
      if (A.see === undefined) A.see = seeing(A);
      if (A.see) EXTRA[e.k](c, A, t, col);
      c.restore();
      continue;
    }
    // вспышка и волна
    if (e.k === 'burst' && t < 0.35) glow(c, e.x, e.y, A.R * (0.6 + t * 1.6), col, 1 - t / 0.35);
    if (e.k === 'nova') {
      const p = Math.min(1, t / 0.7),
        r = A.R * p,
        a = 1 - p;
      c.lineWidth = cellPx() * 0.35 * (1 - p * 0.6);
      c.strokeStyle = `rgba(${col[1]},${0.75 * a})`;
      c.beginPath();
      c.arc(e.x, e.y, Math.max(1, r), 0, 7);
      c.stroke();
      c.lineWidth *= 0.4;
      c.strokeStyle = `rgba(${col[0]},${0.9 * a})`;
      c.stroke();
    }
    if (e.k === 'beam') {
      const a = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.6) / 0.4),
        fl = 0.8 + 0.2 * Math.sin(tn / 25),
        w = cellPx() * 0.28 * fl;
      c.lineCap = 'round';
      for (const [k, ww, al] of [
        [2, w * 2.2, 0.35],
        [1, w, 0.7],
        [0, w * 0.35, 1],
      ]) {
        c.strokeStyle = `rgba(${col[k]},${al * a})`;
        c.lineWidth = ww;
        c.beginPath();
        c.moveTo(e.x, e.y);
        // молния — ломаной линией
        if (e.el === 'lightning') {
          const n = 9;
          for (let j = 1; j < n; j++) {
            const u = j / n;
            c.lineTo(e.x + (e.x2 - e.x) * u + rnd(-1, 1) * cellPx() * 0.25, e.y + (e.y2 - e.y) * u + rnd(-1, 1) * cellPx() * 0.25);
          }
        }
        c.lineTo(e.x2, e.y2);
        c.stroke();
      }
      glow(c, e.x2, e.y2, cellPx() * 0.7, col, a * 0.8);
    }
    // снаряд: голова до попадания, затем взрыв в цели (одинаково у всех — без случайного выбора момента)
    if (e.k === 'rocket') {
      const T0 = flight(A),
        u = Math.min(1, t / T0),
        hx = e.x + (e.x2 - e.x) * u,
        hy = e.y + (e.y2 - e.y) * u;
      if (u < 1) glow(c, hx, hy, cellPx() * 0.45, col, 1);
      else if (!A.boom) {
        A.boom = true;
        act.push({ e: { ...e, k: 'burst', x: e.x2, y: e.y2 }, t0: now(), ...build({ ...e, k: 'burst', x: e.x2, y: e.y2 }) });
      }
      for (const p of A.P)
        if (p.trail && p.x === undefined && u >= p.u) ((p.x = e.x + (e.x2 - e.x) * p.u), (p.y = e.y + (e.y2 - e.y) * p.u), (p.d = t));
    }
    if (e.k === 'glow') glow(c, e.x, e.y, cellPx() * 1.1, col, Math.max(0, 1 - t / 0.8) * 0.8);
    // частицы
    for (const p of A.P) {
      if (p.x === undefined) continue;
      const lt = t - p.d;
      if (lt < 0) continue;
      const k = lt / p.life;
      if (k > 1 && !p.stay) continue;
      const kk = Math.min(1, k),
        // брызги после полета остаются лужицами и тают
        al = p.stay ? (k <= 1 ? 1 : Math.max(0, 1 - (lt - p.life) / p.stay)) : 1 - kk,
        drag = e.k === 'burst' ? 1 - kk * 0.55 : 1,
        x = p.x + p.vx * Math.min(lt, p.life) * drag,
        y = p.y + p.vy * Math.min(lt, p.life) * drag,
        s = p.s * (e.k === 'splat' ? 1 : 1 - kk * 0.6),
        ci = kk < 0.3 ? 0 : kk < 0.7 ? 1 : 2,
        sp = vfxTex(e.el);
      // спрайт стихии (assets/vfx/<стихия>.webp), если есть
      if (sp) {
        c.globalAlpha = 0.9 * al;
        c.drawImage(sp, x - s * 1.8, y - s * 1.8, s * 3.6, s * 3.6);
        c.globalAlpha = 1;
        continue;
      }
      const g = c.createRadialGradient(x, y, 0, x, y, s * 1.8);
      g.addColorStop(0, `rgba(${col[ci]},${0.85 * al})`);
      g.addColorStop(1, `rgba(${col[Math.min(2, ci + 1)]},0)`);
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, s * 1.8, 0, 7);
      c.fill();
    }
    c.restore();
  }
  return act.length > 0;
}
function glow(c, x, y, r, col, a) {
  if (a <= 0 || r <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${col[0]},${0.9 * a})`);
  g.addColorStop(0.45, `rgba(${col[1]},${0.55 * a})`);
  g.addColorStop(1, `rgba(${col[2]},0)`);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}
const Vfx = {
  KINDS,
  ELEM,
  DOT,
  fire,
  draw,
  sync,
  busy: () => act.length > 0,
  ranged: k => k === 'beam' || k === 'cone' || k === 'rocket',
  hold: k => k === 'burn' || k === 'glow',
  // только здесь, без сцены: скрытый токен или эффект, пришедший меткой по сети
  local: e => (start({ id: fxId(), t: Date.now(), r: 2, ...e }), kick(), e),
  extra(draws, dur, tint) {
    Object.assign(EXTRA, draws);
    Object.assign(DUR, dur);
    Object.assign(TINT, tint);
  },
};
export { Vfx };
