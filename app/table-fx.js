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
  ['storm', 'гроза'],
  ['dust', 'пыльная буря'],
  ['sparks', 'искры'],
  ['flies', 'светлячки'],
  ['ghosts', 'призраки'],
  ['flock', 'стая птиц или летучих мышей'],
  ['blizzard', 'метель'],
  ['hail', 'град'],
  ['wind', 'ветер'],
  ['ash', 'пепел'],
];
// предел частиц на всю сцену при силе 1
const CAP = {
  rain: 420,
  snow: 300,
  fog: 14,
  clouds: 8,
  storm: 520,
  dust: 360,
  sparks: 160,
  flies: 70,
  ghosts: 9,
  flock: 26,
  blizzard: 460,
  hail: 300,
  wind: 110,
  ash: 260,
};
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
  // единица погоды — 40 точек экрана в координатах карты: хлопья, капли и скорость не зависят от размера клетки и масштаба карты
  const wu = () => 40 / Math.max(0.05, (TS.view && TS.view.s) || 1);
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
      cl = wu();
    const p = { x: x0 + Math.random() * W, y: any ? y0 + Math.random() * H : y0 - 20, z: 0.5 + Math.random() * 0.5 };
    if (kind === 'storm') {
      p.vx = cl * 3;
      p.vy = cl * (12 + Math.random() * 5);
    } else if (kind === 'fog' || kind === 'clouds') {
      p.r = cl * (kind === 'clouds' ? 4 + Math.random() * 4 : 2 + Math.random() * 3);
      p.vx = cl * (0.08 + Math.random() * 0.12) * (kind === 'clouds' ? 1.6 : 1);
      p.vy = cl * (Math.random() - 0.5) * 0.04;
    } else if (kind === 'dust') {
      p.vx = cl * (10 + Math.random() * 8);
      p.vy = cl * (Math.random() - 0.5) * 1.2;
      p.y = y0 + Math.random() * H;
      if (!any) p.x = x0 - 10;
    } else if (kind === 'sparks') {
      p.vx = cl * (Math.random() - 0.5) * 0.6;
      p.vy = -cl * (0.8 + Math.random() * 1.2);
      if (!any) p.y = y1 + 10;
      p.life = Math.random();
    } else if (kind === 'flies') {
      p.vx = cl * (Math.random() - 0.5) * 0.5;
      p.vy = cl * (Math.random() - 0.5) * 0.5;
      p.y = y0 + Math.random() * H;
      p.ph = Math.random() * 6.28;
    } else if (kind === 'ghosts') {
      p.r = cl * (0.8 + Math.random() * 0.8);
      p.vx = cl * (0.15 + Math.random() * 0.2) * (Math.random() < 0.5 ? -1 : 1);
      p.vy = cl * (Math.random() - 0.5) * 0.1;
      p.y = y0 + Math.random() * H;
      p.ph = Math.random() * 6.28;
    } else if (kind === 'flock') {
      p.vx = cl * (2.5 + Math.random());
      p.vy = cl * (Math.random() - 0.5) * 0.4;
      p.y = y0 + H * 0.2 + Math.random() * H * 0.2;
      if (!any) p.x = x0 - 20;
      p.ph = Math.random() * 6.28;
    } else if (kind === 'snow' || kind === 'ash') {
      p.vx = cl * (Math.random() - 0.5) * 0.4;
      p.vy = cl * (kind === 'ash' ? 0.3 + Math.random() * 0.3 : 0.6 + Math.random() * 0.5);
    } else if (kind === 'blizzard') {
      p.vx = cl * (4 + Math.random() * 3);
      p.vy = cl * (1.2 + Math.random() * 0.8);
    } else if (kind === 'hail') {
      p.vx = cl * 0.6;
      p.vy = cl * (14 + Math.random() * 4);
    } else if (kind === 'wind') {
      p.vx = cl * (9 + Math.random() * 6);
      p.vy = cl * (Math.random() - 0.5) * 0.6;
      p.y = y0 + Math.random() * H;
      p.len = cl * (0.8 + Math.random() * 1.6);
      if (!any) p.x = x0 - 10;
    } else {
      p.vx = cl * 1.2;
      p.vy = cl * (9 + Math.random() * 4);
    }
    return p;
  }
  // шаг частиц: вышедшие за край появляются с другой стороны
  function step(kind, b, dt, w = {}) {
    const [x0, y0, x1, y1] = b,
      W = x1 - x0,
      H = y1 - y0,
      // сила ветра 0…1 и порывы: чем выше частота, тем чаще ветер усиливается
      wind = Math.max(0, Math.min(1, Number(w.wind) || 0)),
      fq = Math.max(0, Math.min(1, Number(w.freq ?? 0.5))),
      gust = 1 + fq * 1.5 * Math.max(0, Math.sin(performance.now() / (2600 - fq * 1800))) ** 3,
      drift = ['fog', 'clouds', 'flies', 'ghosts', 'sparks'].includes(kind) ? 0.25 : 1,
      wx = wu() * 8 * wind * gust * drift;
    for (const p of P) {
      p.x += (p.vx * (kind === 'wind' || kind === 'blizzard' || kind === 'dust' ? gust : 1) + wx) * dt * p.z;
      p.y += p.vy * dt * p.z;
      if (kind === 'snow') p.x += Math.sin(p.y * 0.03 + p.z * 9) * 0.01 * wu();
      if (kind === 'flies' || kind === 'ghosts' || kind === 'flock') {
        p.ph += dt * (kind === 'flock' ? 9 : 1.4);
        if (kind === 'flies') {
          p.vx += Math.cos(p.ph) * 2;
          p.vy += Math.sin(p.ph * 1.3) * 2;
        }
        if (p.y > y1) p.y = y0;
        if (p.y < y0) p.y = y1;
      }
      if (kind === 'sparks' && p.y < y0 - 10) Object.assign(p, spawn(kind, b, false));
      if ((kind === 'dust' || kind === 'wind') && p.x > x1 + 10) Object.assign(p, spawn(kind, b, false));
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
    // помещения (замкнутые стены и потолки, table-vision.js): погода рисуется на отдельной канве и вырезается по их маске
    const IM = !TS.d3 && T.indoorMask && T.indoorMask(),
      dt = last ? Math.min(0.1, (now - last) / 1000) : 0,
      { d, b } = zone(),
      c = IM ? wxCanvas() : TS.ctx;
    last = now;
    step(w.kind, b, dt, w);
    c.save();
    c.beginPath();
    const S = d && T.shapePts(d);
    if (S && S.closed && S.pts.length > 2) S.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    else c.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    c.closePath();
    c.clip();
    // зоны «без погоды» (под крышей): вырезаются из области погоды
    const roof = (TS.d3 ? [] : TS.sc.drawings || []).filter(z => z.znowx && z.type !== 'text');
    if (roof.length) {
      c.beginPath();
      c.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      for (const z of roof) {
        const P = T.shapePts(z).pts;
        P.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
      }
      c.clip('evenodd');
    }
    const px = wu() / 40;
    // гроза: ливень и редкие вспышки молнии (холодный свет на всю зону)
    // частота явлений: молнии в грозе (от редких до частых)
    if (w.kind === 'storm' && Math.random() < dt * (0.05 + 0.9 * Math.max(0, Math.min(1, Number(w.freq ?? 0.3))))) TS.flashT = now;
    if (w.kind === 'storm' && TS.flashT && now - TS.flashT < 220) {
      c.fillStyle = `rgba(200,225,255,${0.35 * (1 - (now - TS.flashT) / 220)})`;
      c.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    }
    if (w.kind === 'rain' || w.kind === 'storm' || w.kind === 'hail') {
      c.strokeStyle = w.kind === 'hail' ? 'rgba(220,238,255,.8)' : 'rgba(159,212,255,.55)';
      c.lineWidth = (w.kind === 'hail' ? 2.5 : 1.5) * px;
      c.beginPath();
      const k = w.kind === 'hail' ? 0.012 : 0.03,
        wx = wu() * 8 * (Number(w.wind) || 0);
      for (const p of P) {
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - (p.vx + wx) * k, p.y - p.vy * k);
      }
      c.stroke();
    } else if (w.kind === 'wind') {
      c.strokeStyle = 'rgba(200,225,240,.22)';
      c.lineWidth = 1.5 * px;
      c.beginPath();
      for (const p of P) {
        c.moveTo(p.x, p.y);
        c.quadraticCurveTo(p.x - p.len / 2, p.y - 3 * p.z * px, p.x - p.len, p.y);
      }
      c.stroke();
    } else if (w.kind === 'dust') {
      c.strokeStyle = 'rgba(190,205,220,.35)';
      c.lineWidth = 2 * px;
      c.beginPath();
      for (const p of P) {
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
      }
      c.stroke();
    } else if (w.kind === 'sparks' || w.kind === 'flies') {
      c.globalCompositeOperation = 'lighter';
      for (const p of P) {
        const a = w.kind === 'flies' ? 0.4 + 0.6 * Math.abs(Math.sin(now / 500 + p.ph)) : 0.8,
          r = (w.kind === 'flies' ? 4 : 2.5) * p.z * px;
        c.fillStyle = w.kind === 'flies' ? `rgba(150,255,220,${a})` : `rgba(120,220,255,${a})`;
        c.beginPath();
        c.arc(p.x, p.y, r, 0, 7);
        c.fill();
      }
    } else if (w.kind === 'ghosts') {
      for (const p of P) {
        const a = 0.12 + 0.1 * Math.sin(now / 900 + p.ph),
          g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(210,230,255,${a + 0.12})`);
        g.addColorStop(1, 'rgba(210,230,255,0)');
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(p.x, p.y, p.r * 0.7, p.r, Math.sin(p.ph) * 0.3, 0, 7);
        c.fill();
      }
    } else if (w.kind === 'flock') {
      c.strokeStyle = 'rgba(10,18,30,.85)';
      c.lineWidth = 2 * px;
      c.beginPath();
      for (const p of P) {
        const s = 7 * p.z * px,
          f = Math.sin(p.ph) * s * 0.6;
        c.moveTo(p.x - s, p.y - f);
        c.lineTo(p.x, p.y);
        c.lineTo(p.x + s * 0.2, p.y - f);
      }
      c.stroke();
    } else if (w.kind === 'snow' || w.kind === 'blizzard' || w.kind === 'ash') {
      c.fillStyle = w.kind === 'ash' ? 'rgba(150,160,170,.75)' : 'rgba(234,246,255,.85)';
      c.beginPath();
      for (const p of P) {
        c.moveTo(p.x + 2.2 * p.z * px, p.y);
        c.arc(p.x, p.y, 2.2 * p.z * px, 0, 7);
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
    if (IM) {
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.drawImage(IM, 0, 0, TS.sc.w, TS.sc.h);
      c.restore();
      TS.ctx.save();
      TS.ctx.setTransform(1, 0, 0, 1, 0, 0);
      TS.ctx.drawImage(c.canvas, 0, 0);
      TS.ctx.restore();
    }
  }
  // отдельная канва погоды под размер полотна стола, с тем же видом карты
  let WXC = null;
  function wxCanvas() {
    const cv = TS.ctx.canvas;
    if (!WXC || WXC.width !== cv.width || WXC.height !== cv.height) {
      WXC = document.createElement('canvas');
      WXC.width = cv.width;
      WXC.height = cv.height;
    }
    const x = WXC.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, WXC.width, WXC.height);
    x.setTransform(TS.ctx.getTransform());
    return x;
  }
  // ---------- кадры ----------
  let tick = 0;
  // «Без анимаций» (настройки, раздел «Удобства»): кадры живого света и погоды не идут
  const busy = () =>
    !(G$.Qol && G$.Qol.still()) &&
    !!TS.sc &&
    (lively() || (!!(TS.sc.weather && CAP[TS.sc.weather.kind]) && !(TS.d3 && TS.d3.air(TS.sc.weather.kind))));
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
