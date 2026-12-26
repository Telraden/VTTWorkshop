import { TS } from './table-state.js';
import { Props } from './props.js';
import { tex } from './wall-mats.js';
// стиль предмета → набор города с картинками сверху
const KIT_OF = {
  wood: 'humans',
  orc: 'orcs',
  undead: 'undead',
  nelf: 'nelf',
  belf: 'belf',
  draenei: 'draenei',
  goblin: 'goblins',
  stone: 'dwarves',
  human: 'humans',
};
// Обстановка на столе: рисунок предмета (картинка по материалу или заглушка), поворот по направлению токена,
// перевернутый стол — низкая стена-укрытие вдоль него (высота — половина клетки в единицах сцены).
// VTT Workshop © Sardor Isakhodjaev
// оттенки заглушки по материалу (холодные и нейтральные)
const MAT_COL = {
  wood: '#6b5a48',
  oak: '#4a3d33',
  stone: '#6f7880',
  iron: '#58606a',
  steel: '#7d8a96',
  glass: '#7fc7d9',
  cloth: '#4d5f80',
  plastic: '#8a9aa8',
  alloy: '#5fa8c8',
};
function img(p) {
  for (const s of Props.srcs(p)) {
    const i = tex(s);
    if (i) return i;
  }
  return null;
}
// размеры предмета на карте: перевернутый (столешница на ребре) — узкая полоса вдоль длинной стороны, там же стена-укрытие
const FLIP_K = 0.32;
function dims(p, cell) {
  let w = (p.w || 1) * cell,
    h = (p.h || 1) * cell;
  if (p.flip) {
    if (w >= h) h *= FLIP_K;
    else w *= FLIP_K;
  }
  return [w, h];
}
function draw(c, t, cx, cy, cell, turn = 0) {
  const p = t.prop,
    [w, h] = dims(p, cell),
    a = ((Number(t.face) || 0) * Math.PI) / 180 + turn,
    // вид: рисунок (арт сбоку) или сверху: выбранная картинка набора, иначе схема
    top = (p.view || (TS.sc && TS.sc.propView) || 'art') === 'top',
    im = top ? (p.top ? tex(p.top) : null) : img(p),
    k = 1 / TS.view.s;
  c.save();
  c.translate(cx, cy);
  c.rotate(a);
  if (!im && p.id.startsWith('light-')) {
    // огонь сверху: чаша (по материалу) и свечение
    const r = Math.min(w, h) * 0.42;
    c.fillStyle = MAT_COL[p.mat] || '#3b434c';
    c.strokeStyle = 'rgba(220,236,245,.55)';
    c.lineWidth = 1.2 * k;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.8);
    g.addColorStop(0, 'rgba(235,250,255,.95)');
    g.addColorStop(0.35, 'rgba(120,220,255,.85)');
    g.addColorStop(1, 'rgba(40,110,180,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    c.fill();
  } else if (im) {
    // перевернутый: картинка сжата поперек длинной стороны (вид сверху на опрокинутый стол)
    const W0 = (p.w || 1) * cell,
      H0 = (p.h || 1) * cell,
      k0 = Math.min(W0 / im.width, H0 / im.height) * 1.08,
      sx = p.flip && W0 < H0 ? FLIP_K : 1,
      sy = p.flip && W0 >= H0 ? FLIP_K : 1;
    if (p.flip) {
      c.save();
      c.shadowColor = 'rgba(0,0,0,.55)';
      c.shadowBlur = 6 * k;
    }
    c.drawImage(im, (-im.width * k0 * sx) / 2, (-im.height * k0 * sy) / 2, im.width * k0 * sx, im.height * k0 * sy);
    if (p.flip) c.restore();
  } else {
    // заглушка: прямоугольник цвета материала и название
    c.fillStyle = MAT_COL[p.mat] || '#5a6570';
    c.strokeStyle = 'rgba(220,236,245,.7)';
    c.lineWidth = 1.2 * k;
    c.beginPath();
    c.roundRect ? c.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.12) : c.rect(-w / 2, -h / 2, w, h);
    c.fill();
    c.stroke();
    if (p.flip) {
      c.strokeStyle = 'rgba(220,236,245,.5)';
      c.beginPath();
      for (let x = -w / 2; x < w / 2; x += cell * 0.2) {
        c.moveTo(x, -h / 2);
        c.lineTo(x + h * 0.4, h / 2);
      }
      c.stroke();
    }
    // уборная и лохань — простые фигуры вместо надписи (своих картинок пока нет)
    if (p.id === 'privy' || p.id === 'washtub') {
      const r = Math.min(w, h) * 0.32;
      c.fillStyle = p.id === 'privy' ? 'rgba(10,16,22,.85)' : 'rgba(90,170,210,.8)';
      c.beginPath();
      c.ellipse(
        0,
        p.id === 'privy' ? h * 0.06 : 0,
        r * (p.id === 'privy' ? 0.7 : 1.15),
        r * (p.id === 'privy' ? 0.9 : 1.15),
        0,
        0,
        Math.PI * 2
      );
      c.fill();
    } else {
      c.rotate(-a);
      c.fillStyle = '#eaf6ff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      // подпись ужимается по ширине предмета, чтобы не вылезать за рамку
      const label = t.name + (p.flip ? ' ⟂' : ''),
        fs = Math.max(9 * k, Math.min(w, h) * 0.22);
      c.font = `600 ${fs}px sans-serif`;
      const tw = c.measureText(label).width,
        room = Math.max(w, h) * 0.92;
      if (tw > room) c.font = `600 ${Math.max(6 * k, (fs * room) / tw)}px sans-serif`;
      c.fillText(label, 0, 0);
    }
  }
  c.restore();
  frame(c, t, cx, cy, cell);
}
// рамка выбранного предмета
function frame(c, t, cx, cy, cell) {
  const [w, h] = dims(t.prop, cell),
    a = ((Number(t.face) || 0) * Math.PI) / 180,
    k = 1 / TS.view.s;
  if (t === TS.sel) {
    c.save();
    c.strokeStyle = '#5ee8dc';
    c.lineWidth = 2 * k;
    c.setLineDash([5 * k, 4 * k]);
    c.translate(cx, cy);
    c.rotate(a);
    c.strokeRect(-w / 2 - 2 * k, -h / 2 - 2 * k, w + 4 * k, h + 4 * k);
    c.restore();
  }
}
// стены-укрытия перевернутых предметов: одна низкая стена вдоль длинной стороны; лишние убираются
function flipSync(sc, cell) {
  if (!sc) return;
  const unit = Number(sc.grid && sc.grid.unit) || 1,
    want = new Map();
  // источники света: свет на карте стоит там же, где предмет, и уходит вместе с ним
  const lights = new Map();
  for (const t of sc.tokens) {
    const P = t.prop && Props.propOf(t.prop.id);
    if (!P || !P[4].light) continue;
    lights.set('pl' + t.id, {
      id: 'pl' + t.id,
      x: t.x + (t.size * cell) / 2,
      y: t.y + (t.size * cell) / 2,
      bright: P[4].light[0],
      dim: P[4].light[1],
      anim: 'flicker',
      prop: t.id,
    });
  }
  const LL = [];
  for (const l of sc.lights || []) {
    if (!l.prop) {
      LL.push(l);
      continue;
    }
    const W = lights.get(l.id);
    if (!W) continue;
    lights.delete(l.id);
    if (l.x !== W.x || l.y !== W.y) TS.dirtyVis = true;
    l.x = W.x;
    l.y = W.y;
    LL.push(l);
  }
  for (const W of lights.values()) {
    LL.push(W);
    TS.dirtyVis = true;
  }
  if (LL.length !== (sc.lights || []).length) TS.dirtyVis = true;
  sc.lights = LL;
  for (const t of sc.tokens) {
    const P0 = t.prop && Props.propOf(t.prop.id);
    if (!t.prop || !(t.prop.flip || (P0 && P0[4].cover))) continue;
    const p = t.prop,
      L = Math.max(p.w || 1, p.h || 1) * cell * 0.95,
      along = (p.w || 1) >= (p.h || 1) ? 0 : 90,
      a = (((Number(t.face) || 0) + along) * Math.PI) / 180,
      cx = t.x + (t.size * cell) / 2,
      cy = t.y + (t.size * cell) / 2,
      dx = (Math.cos(a) * L) / 2,
      dy = (Math.sin(a) * L) / 2;
    want.set(t.id, {
      x1: cx - dx,
      y1: cy - dy,
      x2: cx + dx,
      y2: cy + dy,
      t: Math.round(unit * 0.5 * 100) / 100,
      mat: p.mat,
      prop: t.id,
      kind: 'low',
    });
  }
  const keep = [];
  for (const w of sc.walls) {
    if (!w.prop) {
      keep.push(w);
      continue;
    }
    const W = want.get(w.prop);
    if (!W) continue;
    want.delete(w.prop);
    Object.assign(w, W);
    keep.push(w);
  }
  for (const W of want.values()) keep.push({ id: 'p' + W.prop, ...W });
  if (keep.length !== sc.walls.length || want.size) TS.dirtyVis = true;
  sc.walls = keep;
}
// предмет обстановки под точкой (любой слой, кроме слоя ведущего у игрока): для окна «Открыть»
function at(x, y, cell) {
  return [...(TS.sc.tokens || [])].reverse().find(t => {
    if (!t.prop) return false;
    if (TS.player && (t.layer === 'gm' || t.hidden)) return false;
    const p = t.prop,
      cx = t.x + (t.size * cell) / 2,
      cy = t.y + (t.size * cell) / 2,
      a = (-(Number(t.face) || 0) * Math.PI) / 180,
      lx = (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a),
      ly = (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a),
      [w, h] = dims(p, cell);
    // узкую полосу перевернутого легче попасть с запасом
    return Math.abs(lx) <= Math.max(w, cell * 0.3) / 2 && Math.abs(ly) <= Math.max(h, cell * 0.3) / 2;
  });
}
// картинка предмета в нынешнем виде и какой это вид: { im, top } (3D поднимает предмет — map-3d-table.js)
const look = t => {
  const top = (t.prop.view || (TS.sc && TS.sc.propView) || 'art') === 'top';
  return { top, im: top ? (t.prop.top ? tex(t.prop.top) : null) : img(t.prop) };
};
const TableProps = { look, dims, frame, draw, flipSync, at, KIT_OF };
export { TableProps };
