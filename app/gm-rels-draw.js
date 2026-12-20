import { cvFont } from './util.js';
import { Graph } from './graph-core.js';
// Доска связей экрана ведущего (gm-rels.js): отрисовка на холсте и попадание мышью в узел и связь.
// Узел — плашка с цветной полосой вида (персонаж игрока, НИП, враг, фракция, место, команда, запись лора);
// связь — линия цвета типа из хроники (Chron.RT), стрелка у направленных, подпись с отношением (−3…+3).
// Выбранный узел и его соседи — ярко, остальное приглушено; так же фильтр вида и поиск.
// VTT Workshop © Sardor Isakhodjaev

// виды узлов: подпись и переменная цвета (палитра холодная; враг — красный по смыслу)
const KN = {
  pc: ['Персонаж игрока', '--c-turquoise'],
  npc: ['НИП', '--c-sea'],
  foe: ['Враг', '--c-crimson'],
  faction: ['Фракция', '--c-mana'],
  place: ['Место', '--c-success'],
  crew: ['Команда', '--c-sea-strong'],
  other: ['Запись', '--c-silver'],
};
const NW = 156,
  NH = 42;
// враждебные типы — пунктиром (как в карте связей хроники)
const HOSTILE = ['enemy', 'distrust', 'rival', 'fear'];
const attTxt = a => (a > 0 ? '+' + a : a < 0 ? '−' + Math.abs(a) : '');

// узел под точкой (мир, не экран); сверху — последний нарисованный
function hitNode(I, x, y) {
  const N = [...I.nodes.values()];
  for (let i = N.length - 1; i >= 0; i--) if (Math.abs(N[i].x - x) <= NW / 2 && Math.abs(N[i].y - y) <= NH / 2) return N[i];
  return null;
}
// связь под точкой: подпись или сама линия (допуск в точках экрана)
function hitRel(I, x, y) {
  const tol = 6 / I.view.s;
  let best = null,
    bd = Infinity;
  for (const r of I.rels()) {
    const a = I.nodes.get(r.a),
      b = I.nodes.get(r.b);
    if (!a || !b) continue;
    const L = I.lb && I.lb.get(r.id);
    if (L && x >= L.x && x <= L.x + L.w && y >= L.y && y <= L.y + L.h) return r;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      l2 = dx * dx + dy * dy || 1,
      t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)),
      d = Math.hypot(a.x + t * dx - x, a.y + t * dy - y);
    if (d < tol && d < bd) ((bd = d), (best = r));
  }
  return best;
}
// где линия выходит из плашки узла (по направлению ang)
function edgeOut(n, ang) {
  const c = Math.abs(Math.cos(ang)) || 1e-6,
    s = Math.abs(Math.sin(ang)) || 1e-6;
  return Math.min(NW / 2 / c, NH / 2 / s);
}
const cut = (g, t, w) => {
  if (g.measureText(t).width <= w) return t;
  let s = t;
  while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1);
  return s + '…';
};

// I — состояние доски: { g, W, H, dpr, view, nodes: Map, rels(), RT, sel, kf, q, link, rub, im(src) }
function paint(I) {
  const { g } = I;
  if (!g) return;
  const cs = getComputedStyle(I.cv),
    col = k => cs.getPropertyValue(k).trim() || '#888',
    F = cvFont();
  Graph.frame(I, I.view, col('--c-bg'));
  // кто в фокусе: выбранный узел и соседи или концы выбранной связи
  const R = I.rels(),
    sel = I.sel;
  let focus = null;
  if (sel && sel.n) {
    focus = new Set([sel.n]);
    for (const r of R) if (r.a === sel.n || r.b === sel.n) (focus.add(r.a), focus.add(r.b));
  } else if (sel && sel.r) {
    const r = R.find(x => x.id === sel.r);
    if (r) focus = new Set([r.a, r.b]);
  }
  const q = (I.q || '').toLowerCase(),
    match = n => !!q && n.e.name.toLowerCase().includes(q),
    off = n => (focus && !focus.has(n.ref)) || (I.kf && n.e.kind !== I.kf) || (q && !match(n));
  g.textBaseline = 'middle';
  const taken = [];
  // связи
  for (const r of R) {
    const a = I.nodes.get(r.a),
      b = I.nodes.get(r.b);
    if (!a || !b) continue;
    const T = I.RT[r.type] || I.RT.knows,
      on = sel && sel.r === r.id,
      mine = sel && sel.n && (r.a === sel.n || r.b === sel.n),
      dim = sel ? !(on || mine) : off(a) && off(b);
    g.globalAlpha = dim ? 0.16 : 1;
    g.strokeStyle = T[2];
    g.lineWidth = on ? 4 : r.style === 'bold' ? 3.5 : 2;
    g.setLineDash(
      r.style === 'dash'
        ? [7, 5]
        : r.style === 'dot'
          ? [2, 4]
          : r.style === 'solid' || r.style === 'bold'
            ? []
            : HOSTILE.includes(r.type)
              ? [7, 5]
              : []
    );
    const ang = Math.atan2(b.y - a.y, b.x - a.x),
      ea = edgeOut(a, ang),
      eb = edgeOut(b, ang);
    g.beginPath();
    g.moveTo(a.x + Math.cos(ang) * ea, a.y + Math.sin(ang) * ea);
    g.lineTo(b.x - Math.cos(ang) * eb, b.y - Math.sin(ang) * eb);
    g.stroke();
    g.setLineDash([]);
    if (T[3]) {
      const ex = b.x - Math.cos(ang) * (eb + 2),
        ey = b.y - Math.sin(ang) * (eb + 2);
      g.fillStyle = T[2];
      g.beginPath();
      g.moveTo(ex, ey);
      g.lineTo(ex - Math.cos(ang - 0.4) * 11, ey - Math.sin(ang - 0.4) * 11);
      g.lineTo(ex - Math.cos(ang + 0.4) * 11, ey - Math.sin(ang + 0.4) * 11);
      g.closePath();
      g.fill();
    }
    // подпись посередине: своя или тип, отношение числом; скрытая от игроков — пунктирной рамкой
    g.font = `600 10.5px ${F}`;
    const at = attTxt(Number(r.att) || 0),
      t = cut(g, (r.label || T[1]).toUpperCase(), 150) + (at ? '  ' + at : ''),
      tw = g.measureText(t).width + 12,
      nx = -Math.sin(ang),
      ny = Math.cos(ang);
    // подписи не наезжают друг на друга: сдвиг поперек линии
    let mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    for (let k = 1; k < 6 && taken.some(L => Math.abs(L[0] - mx) < (L[2] + tw) / 2 && Math.abs(L[1] - my) < 19); k++) {
      const st = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 20;
      mx = (a.x + b.x) / 2 + nx * st;
      my = (a.y + b.y) / 2 + ny * st;
    }
    taken.push([mx, my, tw]);
    // место подписи — для попадания мышью; в данные связи не пишется
    (I.lb = I.lb || new Map()).set(r.id, { x: mx - tw / 2, y: my - 9, w: tw, h: 18 });
    g.fillStyle = col('--c-panel-1');
    g.fillRect(mx - tw / 2, my - 9, tw, 18);
    g.strokeStyle = on ? col('--c-focus') : T[2];
    g.lineWidth = on ? 2 : 1;
    if (r.gm) g.setLineDash([3, 3]);
    g.strokeRect(mx - tw / 2, my - 9, tw, 18);
    g.setLineDash([]);
    g.fillStyle = T[2];
    g.textAlign = 'center';
    g.fillText(t, mx, my + 0.5);
  }
  g.globalAlpha = 1;
  // линия новой связи за мышью
  if (I.link && I.rub) {
    const a = I.nodes.get(I.link);
    if (a) {
      g.strokeStyle = col('--c-focus');
      g.lineWidth = 2;
      g.setLineDash([6, 4]);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(I.rub[0], I.rub[1]);
      g.stroke();
      g.setLineDash([]);
    }
  }
  // узлы
  for (const n of I.nodes.values()) {
    const k = KN[n.e.kind] || KN.other,
      kc = col(k[1]),
      x = n.x - NW / 2,
      y = n.y - NH / 2,
      on = sel && sel.n === n.ref,
      lk = I.link === n.ref;
    g.globalAlpha = off(n) && !on ? 0.28 : 1;
    g.fillStyle = col('--c-panel-2');
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, NW, NH, 6);
    else g.rect(x, y, NW, NH);
    g.fill();
    g.strokeStyle = on || lk ? col('--c-focus') : match(n) ? col('--c-turquoise-strong') : kc;
    g.lineWidth = on || lk ? 3 : n.e.kind === 'pc' ? 2 : 1.2;
    if (n.e.gm && !on) g.setLineDash([4, 3]);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = kc;
    g.fillRect(x + 1, y + 4, 4, NH - 8);
    const I0 = I.im(n.e.img);
    if (I0) {
      const s = Math.max(30 / I0.naturalWidth, 30 / I0.naturalHeight);
      g.save();
      g.beginPath();
      g.rect(x + 9, y + 6, 30, 30);
      g.clip();
      g.drawImage(I0, x + 24 - (I0.naturalWidth * s) / 2, y + 21 - (I0.naturalHeight * s) / 2, I0.naturalWidth * s, I0.naturalHeight * s);
      g.restore();
    } else {
      g.fillStyle = col('--c-panel-3');
      g.fillRect(x + 9, y + 6, 30, 30);
      g.fillStyle = kc;
      g.font = `700 15px ${F}`;
      g.textAlign = 'center';
      g.fillText((n.e.name || '?').slice(0, 1).toUpperCase(), x + 24, y + 21.5);
    }
    g.textAlign = 'left';
    g.fillStyle = col('--c-text');
    g.font = `600 12px ${F}`;
    g.fillText(cut(g, n.e.name, NW - 52), x + 45, y + 15);
    g.fillStyle = col('--c-text-2');
    g.font = `500 10px ${F}`;
    g.fillText(cut(g, k[0] + (n.e.gm ? ' · скрыт' : '') + (n.e.sub && n.e.sub !== k[0] ? ' · ' + n.e.sub : ''), NW - 52), x + 45, y + 30);
  }
  g.globalAlpha = 1;
  if (!I.nodes.size) {
    g.setTransform(I.dpr, 0, 0, I.dpr, 0, 0);
    g.fillStyle = col('--c-text-2');
    g.font = `500 13px ${F}`;
    g.textAlign = 'center';
    // строки по ширине холста: на узком экране текст не уходит за края доски
    const L = [];
    for (const w of 'На доске пока никого. Поставь узлы списком «Поставить на доску» или кнопкой «Новый».'.split(' ')) {
      const t = L.length ? L[L.length - 1] + ' ' + w : w;
      if (L.length && g.measureText(t).width <= Math.max(120, I.W - 32)) L[L.length - 1] = t;
      else L.push(w);
    }
    L.forEach((t, i) => g.fillText(t, I.W / 2, I.H / 2 + (i - (L.length - 1) / 2) * 18));
  }
}

export { KN, NW, NH, paint, hitNode, hitRel, attTxt };
