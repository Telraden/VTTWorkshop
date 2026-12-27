import { G$, bus } from './reg.js';
import { TS } from './table-state.js';
import { Ammo } from './util-ammo.js';
import { Vfx } from './table-vfx.js';
import { Net } from './data-io.js';
// Эффекты атак сами (решение автора 26.12.2026 по Automated Animations: «1 да»): вид — по атаке, цвет — по стихии урона.
// Ближний бой: рубящий — дуга, колющий — выпад, дробящий — удар; дальний: стрела или трассы выстрелов. Попал — искры,
// промахнулся — стрела и пули идут мимо. Заклинания — прежний spell-fx.js (снаряд, луч, струя).
// Когда: атака по цели со стола — событие strike (attack.js), бросок атаки из листа или чата — событие roll (util-dice.js).
// Рисует эти виды сам модуль через Vfx.extra (table-vfx.js), поэтому они видны и в 2D, и в 3D, и у игроков.
// Скрытый токен и скрытый бросок себя не выдают: эффект только у себя. Настройка — «Эффекты атак» (Qol autoFx).
// VTT Workshop © Sardor Isakhodjaev
const STEEL = ['250,252,255', '178,206,230', '96,124,156'];
// стихия по типу урона (GURPS: burn, cor, tox; D&D и PF2e — словами)
const EL = [
  [/burn|fire|огонь|огн/i, 'fire'],
  [/\bcor\b|acid|кислот/i, 'acid'],
  [/\btox\b|poison|яд/i, 'slime'],
  [/cold|frost|холод/i, 'frost'],
  [/lightning|electric|электр|молни/i, 'lightning'],
  [/necrotic|void|negative|некрот/i, 'shadow'],
  [/radiant|vitality|positive|spirit|излуч/i, 'holy'],
  [/force|силов/i, 'arcane'],
  [/psychic|mental|психич/i, 'charm'],
];
const elemOf = type => (EL.find(([re]) => re.test(String(type || ''))) || ['', ''])[1];
// вид: a = { type, ranged, name, en, item, shots }
function kindOf(a) {
  const t = String(a.type || '');
  if (a.ranged)
    return ['revolver', 'shotgun', 'auto', 'rifle', 'pistol'].includes(Ammo.gunKind({ name: a.item || a.name, en: a.name }))
      ? 'shot'
      : 'arrow';
  if (/\bcut\b|slash|рубящ|режущ/i.test(t)) return 'slash';
  if (/\bimp\b|\bpi\b|pierc|колющ|проник|пробив/i.test(t)) return 'thrust';
  return 'blunt';
}
const on = () => !(G$.Qol && G$.Qol.get('autoFx') === false);
const tokOf = id => TS.sc && TS.sc.tokens.find(t => t.id === id);
const cell = () => (TS.sc && TS.sc.grid && TS.sc.grid.size) || 70;
const mid = t => {
  const T = G$.Table && G$.Table.kit;
  return T && T.tc ? T.tc(t) : [t.x + ((t.size || 1) * cell()) / 2, t.y + ((t.size || 1) * cell()) / 2];
};
// att, tgt — токены; a — атака; hit — попал (защита не считается: промах — это промах броска)
function strike(att, tgt, a, hit, priv = false) {
  const T = G$.Table && G$.Table.kit;
  if (!on() || !att || !tgt || att === tgt || !T || !T.vfxFire || !TS.cv) return null;
  const k = kindOf(a),
    [x, y] = mid(att);
  let [x2, y2] = mid(tgt);
  const d = Math.hypot(x2 - x, y2 - y) || 1;
  // мимо: в сторону от цели и дальше нее
  if (!hit) {
    const s = (((tgt.size || 1) * cell()) / 2 + cell() * 0.25) * (String(att.id).charCodeAt(0) % 2 ? 1 : -1),
      f = k === 'arrow' || k === 'shot' ? cell() * 1.5 : 0;
    [x2, y2] = [x2 + ((x2 - x) / d) * f - ((y2 - y) / d) * s, y2 + ((y2 - y) / d) * f + ((x2 - x) / d) * s];
  }
  const e = {
    k,
    el: elemOf(a.type) || 'steel',
    x,
    y,
    x2,
    y2,
    n: k === 'shot' ? Math.min(6, Math.max(1, Number(a.shots) || 1)) : 1,
    h: hit ? 1 : 0,
  };
  if (priv || att.hidden || tgt.hidden) return Vfx.local(e);
  T.vfxFire(e);
  // игрок в сетевой игре: у него сцена — копия, эффект остальным уходит меткой
  if (TS.netp && Net.has('mark')) Net.send('mark', { x: x2, y: y2, sid: TS.sc.id, fx: e });
  return e;
}
// чужой эффект меткой по сети: только известные виды и числа
const num = v => Math.max(-1e6, Math.min(1e6, Number(v) || 0));
function recv(m) {
  const f = m && m.fx;
  if (!f || !Object.hasOwn(DRAW, f.k) || !TS.sc || (m.sid && m.sid !== TS.sc.id)) return;
  Vfx.local({
    k: f.k,
    el: Object.hasOwn(Vfx.ELEM, f.el) ? f.el : 'steel',
    x: num(f.x),
    y: num(f.y),
    x2: num(f.x2),
    y2: num(f.y2),
    n: Math.min(6, Math.max(1, num(f.n))),
    h: f.h ? 1 : 0,
  });
}
bus.on('strike', e => void strike(e.att, e.tgt, { ...e.a, shots: e.shots }, e.hit));
// бросок атаки из листа, окна персонажа или чата по отмеченной цели
bus.on('roll', ({ spec, v }) => {
  if (
    !spec ||
    !spec.tgt ||
    spec.fx ||
    !(spec.tags || []).some(x => x === 'atk' || x === 'ratk') ||
    !TS.sc ||
    !TS.root ||
    !TS.root.isConnected
  )
    return;
  const tgt = tokOf(spec.tgt),
    mine = TS.sc.tokens.filter(t => t.charId && t.charId === spec.cid),
    att = TS.sel && mine.includes(TS.sel) ? TS.sel : mine[0];
  strike(
    att,
    tgt,
    {
      type: (spec.hurt && spec.hurt.type) || spec.dmg || '',
      ranged: spec.tags.includes('ratk'),
      name: spec.wpn || String(spec.title || '').split(':')[0],
      item: spec.item,
      shots: spec.shots,
    },
    !/провал|промах/i.test(v || ''),
    // скрытый бросок: эффект только у себя
    (spec.vis || (G$.Dice && G$.Dice.vis) || 'open') !== 'open'
  );
});

// ---------- рисование: c — холст, A — эффект (table-vfx.js), t — секунд от начала, col — цвета от ядра к краю ----------
const DUR = { summon: 1.4, slash: 0.5, thrust: 0.42, blunt: 0.5, arrow: 1.1, shot: 1.5 };
const fly = A => Math.max(0.12, Math.min(0.55, A.L / (cell() * 32)));
function sparks(c, A, t, col, x, y, n = 9) {
  if (!A.e.h || t < 0 || t > 0.3) return;
  const u = t / 0.3,
    s = cell();
  c.strokeStyle = `rgba(${col[0]},${1 - u})`;
  c.lineWidth = s * 0.035;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    // разлет — от номера, а не случайный: у всех одинаково
    const a = A.ang + Math.PI + (i / (n - 1) - 0.5) * 2.6,
      r = s * (0.16 + 0.42 * u) * (0.6 + ((i * 37) % 10) / 16);
    c.moveTo(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55);
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.stroke();
}
const DRAW = {
  // появление призванного (table-summon.js): кольцо раскрывается, вверх идут искры; (x2 − x) — размер токена
  summon(c, A, t, col) {
    const { x, y } = A.e,
      r = Math.max(cell(), A.L) * 0.62,
      u = Math.min(1, t / 0.35),
      f = Math.max(0, Math.min(1, (1.4 - t) / 0.6)),
      g = c.createRadialGradient(x, y, 0, x, y, r * u);
    g.addColorStop(0, `rgba(${col[0]},${0.55 * f})`);
    g.addColorStop(0.6, `rgba(${col[1]},${0.35 * f})`);
    g.addColorStop(1, `rgba(${col[2]},0)`);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r * u, 0, 7);
    c.fill();
    c.lineWidth = r * 0.07;
    for (let i = 0; i < 6; i++) {
      const a = t * 2.4 + (i * Math.PI) / 3;
      c.strokeStyle = `rgba(${col[i % 2]},${0.9 * f})`;
      c.beginPath();
      c.arc(x, y, r * u * (i % 2 ? 0.8 : 0.94), a, a + 0.75);
      c.stroke();
    }
    c.fillStyle = `rgba(${col[0]},${f})`;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4,
        v = (t * 1.3 + ((i * 29) % 14) / 14) % 1;
      c.beginPath();
      c.arc(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75 - v * r * 0.9, r * 0.045 * (1 - v), 0, 7);
      c.fill();
    }
  },
  slash(c, A, t, col) {
    const { x2: x, y2: y } = A.e,
      s = cell(),
      u = Math.min(1, t / 0.2),
      f = Math.max(0, 1 - (t - 0.16) / 0.34),
      a0 = A.ang - 1.25,
      a1 = a0 + 2.5 * u,
      // дуга идет со стороны нападающего
      cx = x - Math.cos(A.ang) * s * 0.5,
      cy = y - Math.sin(A.ang) * s * 0.5;
    c.lineCap = 'round';
    for (const [k, w, al] of [
      [2, 0.26, 0.35],
      [1, 0.15, 0.7],
      [0, 0.05, 1],
    ]) {
      c.strokeStyle = `rgba(${col[k]},${al * f})`;
      c.lineWidth = s * w;
      c.beginPath();
      c.arc(cx, cy, s * 0.62, Math.max(a0, a1 - 1.7), a1);
      c.stroke();
    }
    sparks(c, A, t - 0.12, col, x, y);
  },
  thrust(c, A, t, col) {
    const { x2: x, y2: y } = A.e,
      s = cell(),
      u = Math.min(1, t / 0.13),
      f = Math.max(0, 1 - (t - 0.12) / 0.3),
      L = s * 1.1,
      px = x - Math.cos(A.ang) * (L - L * u - s * 0.1),
      py = y - Math.sin(A.ang) * (L - L * u - s * 0.1);
    c.lineCap = 'round';
    for (const [k, w, al] of [
      [2, 0.18, 0.35],
      [1, 0.1, 0.7],
      [0, 0.04, 1],
    ]) {
      c.strokeStyle = `rgba(${col[k]},${al * f})`;
      c.lineWidth = s * w;
      c.beginPath();
      c.moveTo(px - Math.cos(A.ang) * s * 0.75, py - Math.sin(A.ang) * s * 0.75);
      c.lineTo(px, py);
      c.stroke();
    }
    sparks(c, A, t - 0.1, col, x, y);
  },
  blunt(c, A, t, col) {
    const { x2: x, y2: y } = A.e,
      s = cell(),
      u = Math.min(1, t / 0.4);
    c.strokeStyle = `rgba(${col[1]},${0.8 * (1 - u)})`;
    c.lineWidth = s * 0.14 * (1 - u * 0.7);
    c.beginPath();
    c.arc(x, y, s * (0.15 + 0.5 * u), 0, 7);
    c.stroke();
    sparks(c, A, t, col, x, y, 12);
  },
  arrow(c, A, t, col) {
    const e = A.e,
      s = cell(),
      T0 = fly(A),
      u = Math.min(1, t / T0),
      f = u < 1 ? 1 : Math.max(0, 1 - (t - T0) / 0.45),
      hx = e.x + (e.x2 - e.x) * u,
      hy = e.y + (e.y2 - e.y) * u,
      cs = Math.cos(A.ang),
      sn = Math.sin(A.ang),
      L = Math.min(s * 0.6, A.L * u);
    c.globalCompositeOperation = 'source-over';
    c.lineCap = 'round';
    for (const [k, w] of [
      [2, 0.09],
      [0, 0.04],
    ]) {
      c.strokeStyle = `rgba(${col[k]},${f})`;
      c.lineWidth = s * w;
      c.beginPath();
      c.moveTo(hx - cs * L, hy - sn * L);
      c.lineTo(hx, hy);
      c.stroke();
    }
    c.fillStyle = `rgba(${col[0]},${f})`;
    c.beginPath();
    c.moveTo(hx + cs * s * 0.1, hy + sn * s * 0.1);
    c.lineTo(hx - cs * s * 0.08 - sn * s * 0.07, hy - sn * s * 0.08 + cs * s * 0.07);
    c.lineTo(hx - cs * s * 0.08 + sn * s * 0.07, hy - sn * s * 0.08 - cs * s * 0.07);
    c.fill();
    if (u >= 1) sparks(c, A, t - T0, col, e.x2, e.y2, 7);
  },
  shot(c, A, t, col) {
    const e = A.e,
      s = cell(),
      cs = Math.cos(A.ang),
      sn = Math.sin(A.ang),
      T0 = Math.max(0.08, fly(A) * 0.5);
    for (let i = 0; i < e.n; i++) {
      const lt = t - i * 0.14;
      if (lt < 0) continue;
      // пули очереди ложатся чуть в стороне друг от друга
      const off = (((i * 53) % 7) / 6 - 0.5) * s * 0.35 * (e.n > 1 ? 1 : 0),
        tx = e.x2 - sn * off,
        ty = e.y2 + cs * off,
        u = Math.min(1, lt / T0);
      if (lt < 0.08) {
        const mx = e.x + cs * s * 0.45,
          my = e.y + sn * s * 0.45,
          g = c.createRadialGradient(mx, my, 0, mx, my, s * 0.3);
        g.addColorStop(0, `rgba(255,244,200,${1 - lt / 0.08})`);
        g.addColorStop(1, 'rgba(255,170,60,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(mx, my, s * 0.3, 0, 7);
        c.fill();
      }
      if (u < 1) {
        const L = Math.min(s * 1.4, A.L * u);
        c.strokeStyle = `rgba(${e.el === 'steel' ? '255,226,150' : col[0]},0.95)`;
        c.lineWidth = s * 0.035;
        c.beginPath();
        c.moveTo(e.x + (tx - e.x) * u - cs * L, e.y + (ty - e.y) * u - sn * L);
        c.lineTo(e.x + (tx - e.x) * u, e.y + (ty - e.y) * u);
        c.stroke();
      } else sparks(c, A, lt - T0, col, tx, ty, 6);
    }
  },
};
Vfx.extra(DRAW, DUR, { steel: ['Сталь', STEEL, 'lighter'] });
const AutoFx = { strike, recv, kindOf, elemOf };
export { AutoFx };
