import { TS } from './table-state.js';
import { G$ } from './reg.js';
// Стол: живые эффекты поверх карты — свечение и мерцание света, погода (дождь, снег, туман, облака).
// В кадре только рисуются круги и частицы: зрение и туман не пересчитываются, кадры идут не чаще 30 в секунду,
// а в скрытой вкладке останавливаются. T — доступ к состоянию и функциям стола.
// Цвета — только холодные.
const GLOW = [
  ['', 'нет'],
  ['#cfe8ff', 'холодный белый'],
  ['#5fb4ff', 'лазурный'],
  ['#3fd6c6', 'бирюзовый'],
  ['#4a7dff', 'синий'],
];
const ANIM = [
  ['', 'ровный'],
  ['flicker', 'мерцает (факел)'],
  ['pulse', 'пульсирует (магия)'],
];
const WEATHER = [
  ['', 'нет'],
  ['rain', 'дождь'],
  ['snow', 'снег'],
  ['fog', 'туман'],
  ['clouds', 'облака'],
];
// предел частиц на всю сцену при силе 1
const CAP = { rain: 420, snow: 300, fog: 14, clouds: 8 };
function makeFx(T) {
  const draw = (...a) => T.draw(...a);
  // ---------- свет ----------
  // колебание 0…1 по времени: мерцание — сумма несоразмерных синусов (выглядит случайным), пульс — один синус
  function wave(l, t) {
    const sp = Math.max(0.1, Number(l.aSpeed) || 1),
      ph = (l.x * 0.013 + l.y * 0.007) % 6.28;
    if (l.anim === 'pulse') return 0.5 + 0.5 * Math.sin(t * sp * 2.2 + ph);
    const a = t * sp * 6;
    return 0.5 + (Math.sin(a + ph) + Math.sin(a * 1.73 + ph * 2) * 0.6 + Math.sin(a * 3.1 + 1.3) * 0.4) / 4;
  }
  const lively = () => TS.sc.lights.some(l => l.anim);
  // свечение света: круг с мягким краем внутри освещенного многоугольника (из кэша), у живого света меняются яркость и радиус
  function drawGlow(now) {
    const c = TS.ctx,
      t = now / 1000;
    T.losFresh();
    for (const s of T.lightSources()) {
      const l = s.l;
      if (!l || !(l.color || l.anim) || !(s.r > 0)) continue;
      const k = l.anim ? wave(l, t) : 1,
        str = Math.max(0, Math.min(1, Number(l.aStr ?? 0.5))),
        r = s.r * (1 - str * 0.12 * (1 - k)),
        a = 0.32 * (1 - str * 0.6 * (1 - k));
      const P = T.lightPoly(s);
      c.save();
      c.beginPath();
      P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.clip();
      const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      g.addColorStop(0, l.color || GLOW[1][0]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = a;
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = g;
      c.beginPath();
      c.arc(s.x, s.y, r, 0, 7);
      c.fill();
      c.restore();
    }
  }
  // ---------- погода ----------
  let P = [],
    sig = '',
    last = 0;
  // где идет погода: выбранный рисунок (его рамка) или вся сцена
  function zone() {
    const w = TS.sc.weather || {},
      d = w.area && (TS.sc.drawings || []).find(q => q.id === w.area);
    if (!d) return { d: null, b: [0, 0, TS.sc.w, TS.sc.h] };
    // рисунок «только ведущему»: игрокам погода идет по его рамке, без точного контура (иначе он виден сквозь туман)
    if (TS.player && d.gm) return { d: null, b: T.bbox(d) };
    return { d, b: T.bbox(d) };
  }
  // частицы создаются заново только при смене вида, силы или места
  function seed() {
    const w = TS.sc.weather || {},
      { b } = zone(),
      s = `${TS.sc.id}|${w.kind}|${w.n}|${w.area}|${b.map(Math.round).join(',')}`;
    if (s === sig) return;
    sig = s;
    const n = Math.round((CAP[w.kind] || 0) * Math.max(0.1, Math.min(1, Number(w.n) || 0.5)));
    P = Array.from({ length: n }, () => spawn(w.kind, b, true));
  }
  function spawn(kind, [x0, y0, x1, y1], any) {
    const W = x1 - x0,
      H = y1 - y0,
      cl = T.cell();
    const p = { x: x0 + Math.random() * W, y: any ? y0 + Math.random() * H : y0 - 20, z: 0.5 + Math.random() * 0.5 };
    if (kind === 'fog' || kind === 'clouds') {
      p.r = cl * (kind === 'clouds' ? 4 + Math.random() * 4 : 2 + Math.random() * 3);
      p.vx = cl * (0.08 + Math.random() * 0.12) * (kind === 'clouds' ? 1.6 : 1);
      p.vy = cl * (Math.random() - 0.5) * 0.04;
    } else if (kind === 'snow') {
      p.vx = cl * (Math.random() - 0.5) * 0.4;
      p.vy = cl * (0.6 + Math.random() * 0.5);
    } else {
      p.vx = cl * 1.2;
      p.vy = cl * (9 + Math.random() * 4);
    }
    return p;
  }
  // шаг частиц: вышедшие за край появляются с другой стороны
  function step(kind, b, dt) {
    const [x0, y0, x1, y1] = b,
      W = x1 - x0,
      H = y1 - y0;
    for (const p of P) {
      p.x += p.vx * dt * p.z;
      p.y += p.vy * dt * p.z;
      if (kind === 'snow') p.x += Math.sin(p.y * 0.03 + p.z * 9) * 0.4;
      if (p.y > y1 + 20) Object.assign(p, spawn(kind, b, false));
      if (p.x > x1 + (p.r || 20)) p.x -= W + 2 * (p.r || 20);
      if (p.x < x0 - (p.r || 20)) p.x += W + 2 * (p.r || 20);
      if (p.y < y0 - H) p.y = y1;
    }
  }
  function drawWeather(now) {
    const w = TS.sc.weather;
    if (!w || !CAP[w.kind]) return;
    seed();
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0,
      { d, b } = zone(),
      c = TS.ctx;
    last = now;
    step(w.kind, b, dt);
    c.save();
    c.beginPath();
    const S = d && T.shapePts(d);
    if (S && S.closed && S.pts.length > 2) S.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    else c.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    c.closePath();
    c.clip();
    if (w.kind === 'rain') {
      c.strokeStyle = 'rgba(159,212,255,.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      for (const p of P) {
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      }
      c.stroke();
    } else if (w.kind === 'snow') {
      c.fillStyle = 'rgba(234,246,255,.85)';
      c.beginPath();
      for (const p of P) {
        c.moveTo(p.x + 3 * p.z, p.y);
        c.arc(p.x, p.y, 3 * p.z, 0, 7);
      }
      c.fill();
    } else {
      const col = w.kind === 'fog' ? '207,227,238' : '8,18,36';
      for (const p of P) {
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(${col},${w.kind === 'fog' ? 0.32 : 0.38})`);
        g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g;
        c.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
    }
    c.restore();
  }
  // ---------- кадры ----------
  let tick = 0;
  // «Без анимаций» (настройки, раздел «Удобства»): кадры живого света и погоды не идут
  const busy = () => !(G$.Qol && G$.Qol.still()) && !!TS.sc && (lively() || !!(TS.sc.weather && CAP[TS.sc.weather.kind]));
  // после каждого кадра: если на сцене есть живой свет или погода — следующий кадр через 33 мс;
  // скрытая вкладка или ушли со стола (полотно уже не на странице) — пауза
  function kick() {
    if (tick) return;
    if (document.hidden || !TS.cv || !TS.cv.isConnected || !busy()) {
      last = 0;
      return;
    }
    tick = setTimeout(() => {
      tick = 0;
      draw();
    }, 33);
  }
  document.addEventListener('visibilitychange', () => {
    last = 0;
    if (!document.hidden && TS.cv && TS.cv.isConnected) draw();
  });
  // кадр эффектов: свечение под токенами, погода поверх всего
  const under = () => drawGlow(performance.now());
  const over = () => drawWeather(performance.now());
  return { under, over, kick, busy, GLOW, ANIM, WEATHER, particles: () => P.length };
}
export { makeFx };
