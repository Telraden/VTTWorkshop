import { TS } from './table-state.js';
// Двери как в Foundry: значок посередине двери — открыта или закрыта, замок у запертой. Щелчок открывает и закрывает,
// у ведущего правый щелчок запирает и отпирает. Створка поворачивается на петле (первый конец стены) за 0,35 с.
// Игрок в сетевой игре щелкает по значку — просьба уходит ведущему (запертую и тайную дверь игрок не откроет).
// Окно у телевизора значки показывает, но не нажимает. Тайную дверь игроки не видят, пока ее не откроют.
// VTT Workshop © Sardor Isakhodjaev
const OPEN = 1.35; // угол открытой створки, радиан (около 77°: створка не ложится на стену)
const DUR = 350;
const last = new Map(), // id двери → была открыта (чтобы заметить смену и у игроков)
  anim = new Map(); // id → { t0, from, to }
const ease = u => 1 - (1 - u) * (1 - u) * (1 - u);
// угол створки сейчас; заодно запускает анимацию, если дверь сменила положение
function angle(w) {
  const to = w.open ? OPEN : 0,
    k = w.id || `${w.x1},${w.y1}`;
  if (!last.has(k)) last.set(k, !!w.open);
  else if (last.get(k) !== !!w.open) {
    const A = anim.get(k),
      cur = A ? A.from + (A.to - A.from) * ease(Math.min(1, (performance.now() - A.t0) / DUR)) : w.open ? 0 : OPEN;
    anim.set(k, { t0: performance.now(), from: cur, to });
    last.set(k, !!w.open);
  }
  const A = anim.get(k);
  if (!A) return to;
  const u = (performance.now() - A.t0) / DUR;
  if (u >= 1) {
    anim.delete(k);
    return to;
  }
  return A.from + (A.to - A.from) * ease(u);
}
const busy = () => anim.size > 0;
// створка: от петли (x1, y1) поворачивается в сторону w.swing (1 или −1)
// w.mv: пусто — на петле; slide — уходит вдоль стены; up — поднимается (решетка), down — опускается: на плоской карте
// поднятая и опущенная дверь убирается к краю проема, в 3D едет по высоте (map-3d-table.js, share)
const MV = [
  ['', 'на петлях'],
  ['back', 'на петлях, в другую сторону'],
  ['slide', 'сдвигается вбок'],
  ['up', 'поднимается'],
  ['down', 'опускается'],
];
const share = w => angle(w) / OPEN;
function setMv(w, v) {
  delete w.mv;
  delete w.swing;
  if (v === 'back') w.swing = -1;
  else if (v) w.mv = v;
}
const mvHtml = w =>
  `<label class="f">Открывается<select data-twmv="1">${MV.map(([k, n]) => `<option value="${k}"${(w.mv || (w.swing === -1 ? 'back' : '')) === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
function leaf(w) {
  if (w.mv) {
    const u = share(w) * 0.92,
      q = w.mv === 'slide' ? u : 0,
      dx = w.x2 - w.x1,
      dy = w.y2 - w.y1;
    return [w.x1 - dx * q, w.y1 - dy * q, w.x2 - dx * u, w.y2 - dy * u];
  }
  const a = angle(w) * (w.swing === -1 ? -1 : 1),
    dx = w.x2 - w.x1,
    dy = w.y2 - w.y1,
    co = Math.cos(a),
    si = Math.sin(a);
  return [w.x1, w.y1, w.x1 + dx * co - dy * si, w.y1 + dx * si + dy * co];
}
// какие значки видны: ведущему — все двери (тайные тоже, пунктиром); игроку — видимые, не тайные
function list(seesPoint, fogOn) {
  if (!TS.sc) return [];
  return TS.sc.walls.filter(
    w => w.door && (!TS.player || (!w.secret && TS.sc.doorMarks !== false && (!fogOn || seesPoint((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2))))
  );
}
const R = 11; // половина значка в точках экрана
function at(x, y, seesPoint, fogOn) {
  const k = 1 / TS.view.s;
  return list(seesPoint, fogOn).find(w => Math.abs((w.x1 + w.x2) / 2 - x) <= R * k && Math.abs((w.y1 + w.y2) / 2 - y) <= R * k) || null;
}
function draw(c, seesPoint, fogOn) {
  const k = 1 / TS.view.s,
    r = R * k;
  c.save();
  for (const w of list(seesPoint, fogOn)) {
    const x = (w.x1 + w.x2) / 2,
      y = (w.y1 + w.y2) / 2,
      col = w.locked ? '#8fb6ff' : w.open ? '#5ee8dc' : '#dbeef6';
    c.setLineDash(w.secret ? [3 * k, 2 * k] : []);
    c.fillStyle = 'rgba(6,14,20,.9)';
    c.strokeStyle = col;
    c.lineWidth = 1.5 * k;
    c.beginPath();
    c.roundRect ? c.roundRect(x - r, y - r, 2 * r, 2 * r, 4 * k) : c.rect(x - r, y - r, 2 * r, 2 * r);
    c.fill();
    c.stroke();
    c.setLineDash([]);
    // дверной проем и створка: закрытая — заполнена, открытая — приоткрыта
    const fw = r * 0.95,
      fh = r * 1.3,
      fx = x - fw / 2,
      fy = y - fh / 2;
    c.strokeStyle = col;
    c.lineWidth = 1.4 * k;
    c.strokeRect(fx, fy, fw, fh);
    c.fillStyle = col;
    if (w.open) {
      c.beginPath();
      c.moveTo(fx, fy);
      c.lineTo(fx + fw * 0.55, fy + fh * 0.12);
      c.lineTo(fx + fw * 0.55, fy + fh * 1.02);
      c.lineTo(fx, fy + fh);
      c.closePath();
      c.globalAlpha = 0.85;
      c.fill();
      c.globalAlpha = 1;
    } else {
      c.fillRect(fx + 1.2 * k, fy + 1.2 * k, fw - 2.4 * k, fh - 2.4 * k);
      c.fillStyle = 'rgba(6,14,20,.9)';
      c.beginPath();
      c.arc(fx + fw * 0.75, fy + fh * 0.55, 1.2 * k, 0, 7);
      c.fill();
    }
    // замок у запертой
    if (w.locked) {
      const lx = x + r * 0.55,
        ly = y + r * 0.5,
        s = r * 0.5;
      c.fillStyle = 'rgba(6,14,20,.95)';
      c.beginPath();
      c.arc(lx, ly, s * 1.05, 0, 7);
      c.fill();
      c.strokeStyle = '#8fb6ff';
      c.lineWidth = 1.2 * k;
      c.beginPath();
      c.arc(lx, ly - s * 0.25, s * 0.32, Math.PI, 0);
      c.stroke();
      c.fillStyle = '#8fb6ff';
      c.fillRect(lx - s * 0.48, ly - s * 0.25, s * 0.96, s * 0.7);
    }
  }
  c.restore();
}
const Doors = { angle, leaf, share, setMv, mvHtml, busy, list, at, draw, OPEN };
export { Doors };
