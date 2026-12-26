// 3D-кубы: числа на гранях и цвет кубов. Для каждой грани — своя система координат (верх числа: у треугольника и
// пятиугольника — к вершине, у квадрата — к ребру, у грани d10 — к полюсу) и картинка с числом в цвет и материал кубов.
// d4 читается по верхней вершине: на каждой грани три числа у углов. d% — два d10 (десятки «00»–«90» и единицы «0»–«9»),
// dF (Fate) — d6 с «+», «−» и пустыми гранями. Общая часть 3D и 2D (dice3d.js).
// VTT Workshop © Sardor Isakhodjaev
import { sub, dot, cross, norm, len, add, mul } from './dice3d-geo.js';

// число элемента value у куба вида kind: 'n' — обычный, 't' — десятки d%, 'u' — единицы d%, 'F' — Fate
function labelOf(kind, n, value) {
  if (kind === 't') return String((value % 10) * 10).padStart(2, '0');
  if (kind === 'u') return String(value % 10);
  if (kind === 'F') return value <= 2 ? '+' : value >= 5 ? '−' : '';
  return String(value) + (n >= 8 && (value === 6 || value === 9) ? '.' : '');
}
// оси грани: c — центр, up — верх числа, right — вправо (смотрим на грань снаружи), R — радиус грани
const BASIS = new Map();
function faceBasis(S, fi) {
  const k = S.n + ':' + fi;
  if (BASIS.has(k)) return BASIS.get(k);
  const f = S.F[fi],
    c = f.c,
    P = f.ids.map(i => S.V[i]),
    d = P.map(p => len(sub(p, c))),
    R = Math.max(...d);
  let up;
  if (S.n === 10) up = norm(sub(P[d.indexOf(R)], c));
  else if (P.length % 2) up = norm(sub(P[0], c));
  else up = norm(sub(mul(add(P[0], P[1]), 0.5), c));
  const right = cross(up, f.n),
    b = { c, up, right, R, P };
  BASIS.set(k, b);
  return b;
}
// текстурные координаты вершин грани (в порядке f.ids): число — в середине картинки
function faceUV(S, fi) {
  const { c, up, right, R, P } = faceBasis(S, fi);
  return P.map(p => {
    const q = sub(p, c);
    return [0.5 + (dot(q, right) / (2 * R)) * 0.96, 0.5 + (dot(q, up) / (2 * R)) * 0.96];
  });
}
// наименьшее расстояние от центра грани до ее ребер (в долях картинки): по нему — размер числа
function inner(S, fi) {
  const U = faceUV(S, fi);
  let m = 1;
  for (let i = 0; i < U.length; i++) {
    const a = U[i],
      b = U[(i + 1) % U.length],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      L = Math.hypot(ex, ey) || 1;
    m = Math.min(m, Math.abs((0.5 - a[0]) * ey - (0.5 - a[1]) * ex) / L);
  }
  return m;
}
// цвет: #rrggbb → [r, g, b]; яркость для выбора цвета цифр
const rgb = h => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(h || ''));
  const v = m ? parseInt(m[1], 16) : 0x1f6fb2;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};
const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const ink = (color, own) =>
  own && own.length === 7 ? `rgb(${rgb(own).join(',')})` : lum(rgb(color)) > 0.55 ? 'rgb(16,22,28)' : 'rgb(244,248,251)';
const shade = (c, k) => `rgb(${c.map(x => Math.max(0, Math.min(255, Math.round(x * k)))).join(',')})`;
// случайность с семенем: крапины камня одинаковые у одного и того же числа
const seeded = s => {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => (
    (h = Math.imul(h ^ (h >>> 15), 2246822507)),
    (h = Math.imul(h ^ (h >>> 13), 3266489909)),
    ((h ^= h >>> 16) >>> 0) / 4294967296
  );
};
const PX = 128;
// фон грани по материалу
function paintBack(x, look, key) {
  const c = rgb(look.color);
  if (look.mat === 'metal') {
    const g = x.createLinearGradient(0, 0, PX, PX);
    g.addColorStop(0, shade(c, 1.45));
    g.addColorStop(0.45, shade(c, 1));
    g.addColorStop(1, shade(c, 0.6));
    x.fillStyle = g;
  } else if (look.mat === 'glass') {
    const g = x.createRadialGradient(PX * 0.4, PX * 0.35, 4, PX / 2, PX / 2, PX * 0.75);
    g.addColorStop(0, shade(c, 1.35));
    g.addColorStop(1, shade(c, 0.85));
    x.fillStyle = g;
  } else if (look.mat === 'gem') {
    // самоцвет: светлое ядро и косые отблески граней
    const g = x.createRadialGradient(PX * 0.42, PX * 0.38, 3, PX / 2, PX / 2, PX * 0.72);
    g.addColorStop(0, shade(c, 1.7));
    g.addColorStop(0.5, shade(c, 1));
    g.addColorStop(1, shade(c, 0.5));
    x.fillStyle = g;
  } else if (look.mat === 'glow') {
    const g = x.createRadialGradient(PX / 2, PX / 2, 4, PX / 2, PX / 2, PX * 0.6);
    g.addColorStop(0, shade(c, 0.55));
    g.addColorStop(0.6, shade(c, 0.9));
    g.addColorStop(1, shade(c, 1.7));
    x.fillStyle = g;
  } else {
    const g = x.createRadialGradient(PX / 2, PX / 2, 6, PX / 2, PX / 2, PX * 0.72);
    g.addColorStop(0, shade(c, 1.12));
    g.addColorStop(1, shade(c, 0.9));
    x.fillStyle = g;
  }
  x.fillRect(0, 0, PX, PX);
  if (look.mat === 'stone') {
    const r = seeded(key);
    for (let i = 0; i < 240; i++) {
      x.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.16)';
      const s = 0.6 + r() * 2.2;
      x.fillRect(r() * PX, r() * PX, s, s);
    }
  }
  (DECOR[look.mat] || (() => {}))(x, c, seeded(key));
}
// рисунок поверх фона: x — холст, c — цвет, r — случайность с семенем
const DECOR = {
  gem(x, c, r) {
    for (let i = 0; i < 7; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.12)';
      x.beginPath();
      x.moveTo(PX / 2, PX / 2);
      const a = r() * Math.PI * 2;
      for (const k of [0, 0.5]) x.lineTo(PX / 2 + Math.cos(a + k) * PX, PX / 2 + Math.sin(a + k) * PX);
      x.fill();
    }
  },
  marble(x, c, r) {
    for (let i = 0; i < 9; i++) {
      x.strokeStyle = r() > 0.4 ? `rgba(255,255,255,${0.12 + r() * 0.3})` : 'rgba(0,0,0,0.22)';
      x.lineWidth = 0.6 + r() * 2.4;
      x.beginPath();
      let [px, py] = [r() * PX, -4];
      x.moveTo(px, py);
      while (py < PX) x.lineTo((px += (r() - 0.45) * 30), (py += 6 + r() * 16));
      x.stroke();
    }
  },
  wood(x, c, r) {
    const cx = PX * (r() - 0.3),
      cy = PX * (0.3 + r() * 0.4);
    for (let q = 6; q < PX * 1.7; q += 3 + r() * 6) {
      x.strokeStyle = `rgba(0,0,0,${0.1 + r() * 0.24})`;
      x.lineWidth = 0.8 + r() * 1.8;
      x.beginPath();
      x.ellipse(cx, cy, q * 1.5, q * 0.75, 0.25, 0, Math.PI * 2);
      x.stroke();
    }
  },
  stars(x, c, r) {
    x.fillStyle = 'rgba(4,6,18,0.62)';
    x.fillRect(0, 0, PX, PX);
    for (let i = 0; i < 4; i++) {
      const [a, b, q] = [r() * PX, r() * PX, 24 + r() * 40],
        g = x.createRadialGradient(a, b, 1, a, b, q),
        k = c.map(v => Math.min(255, Math.round(v * (0.9 + r() * 0.7))));
      g.addColorStop(0, `rgba(${k},0.75)`);
      g.addColorStop(1, `rgba(${k},0)`);
      x.fillStyle = g;
      x.fillRect(0, 0, PX, PX);
    }
    for (let i = 0; i < 70; i++) {
      x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      const s = r() > 0.92 ? 2.4 : 0.6 + r();
      x.fillRect(r() * PX, r() * PX, s, s);
    }
  },
};
const FONT = { sans: '"Segoe UI", "Arial", sans-serif', serif: 'Georgia, "Times New Roman", serif' };
const inkOf = look => ink(['stars'].includes(look.mat) ? '#101020' : look.color, look.ink);
const BACK = new Map();
// фон грани без числа (плоская отрисовка)
function backArt(look, i) {
  const key = [i % 4, look.color, look.mat].join('|');
  if (!BACK.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = PX;
    paintBack(cv.getContext('2d'), look, key);
    BACK.set(key, cv);
  }
  return BACK.get(key);
}
function text(x, s, cx, cy, size, ang, color, font) {
  if (!s) return;
  x.save();
  x.translate(cx, cy);
  x.rotate(ang);
  x.font = `700 ${Math.round(size)}px ${FONT[font] || FONT.sans}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.lineWidth = Math.max(1.5, size * 0.07);
  x.strokeStyle = color.startsWith('rgb(16') ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)';
  x.strokeText(s, 0, size * 0.04);
  x.fillStyle = color;
  x.fillText(s, 0, size * 0.04);
  x.restore();
}
// подписи у углов грани d4: у каждой вершины ее число, верхом к вершине
function d4Corners(S, fi) {
  const U = faceUV(S, fi);
  return S.F[fi].ids.map((vi, k) => {
    const u = U[k],
      dx = u[0] - 0.5,
      dy = -(u[1] - 0.5);
    return { s: String(S.val[vi]), u: [0.5 + (u[0] - 0.5) * 0.52, 0.5 + (u[1] - 0.5) * 0.52], ang: Math.atan2(dx, -dy) };
  });
}
const ART = new Map();
// картинка грани fi куба вида kind
function faceArt(S, fi, kind, look) {
  const lab = S.n === 4 ? 'd4:' + fi : labelOf(kind, S.n, S.val[fi]),
    key = [S.n, kind, lab, look.color, look.mat, look.ink, look.font].join('|');
  if (ART.has(key)) return ART.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = PX;
  const x = cv.getContext('2d'),
    col = inkOf(look);
  paintBack(x, look, key);
  const ir = inner(S, fi) * PX;
  if (S.n === 4) for (const c of d4Corners(S, fi)) text(x, c.s, c.u[0] * PX, (1 - c.u[1]) * PX, ir * 0.95, c.ang, col, look.font);
  else {
    const one = lab.replace('.', '').length < 2;
    text(x, lab, PX / 2, PX / 2, ir * (one ? 1.35 : 1.0), 0, col, look.font);
  }
  const a = { canvas: cv, key };
  ART.set(key, a);
  return a;
}
export { labelOf, faceBasis, faceUV, faceArt, d4Corners, inner, rgb, inkOf, shade, backArt, FONT };
