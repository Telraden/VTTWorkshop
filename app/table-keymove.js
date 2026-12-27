import { TS, netOwn } from './table-state.js';
import { toast } from './util.js';
import { Facing } from './table-facing.js';
import { Net } from './data-io.js';
import { snapTok, hexOdd } from './grid-snap.js';
// Стол: стрелки двигают выбранные токены на клетку, с Shift — на полклетки. У ведущего — любые незакрепленные,
// у игрока в сетевой игре — свой токен (замечание автора 27.12.2026: «игроки не могут двигаться клавишами»): тот же ход,
// что перетаскиванием, — к сетке, не сквозь стены, просьбой ведущему. T — доступ к состоянию и функциям стола.
const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
// ходы игрока, на которые ведущий еще не ответил: id токена → { x, y, face, t }. Стол, присланный между двумя
// быстрыми нажатиями, показал бы токен на шаг позади, и следующий шаг ушел бы от старого места
const WAIT = 500,
  sent = new Map();
let last = 0;
// присланная ведущим сцена: недавно ушедшие ходы остаются на экране; место от ведущего — когда ответ точно пришел
function keepMoves(sc, redraw) {
  for (const [id, m] of sent) {
    const t = sc.tokens.find(q => q.id === id);
    if (!t || Date.now() - m.t > WAIT) {
      sent.delete(id);
      continue;
    }
    m.srv = [t.x, t.y];
    [t.x, t.y] = [m.x, m.y];
    if (m.face !== undefined) t.face = m.face;
    clearTimeout(m.h);
    m.h = setTimeout(
      () => {
        if (sent.get(id) !== m) return;
        sent.delete(id);
        const q = TS.sc && TS.sc.tokens.find(z => z.id === id);
        if (!q || TS.drag || (q.x === m.srv[0] && q.y === m.srv[1])) return;
        [q.x, q.y] = m.srv;
        TS.dirtyVis = true;
        redraw();
      },
      WAIT - (Date.now() - m.t)
    );
  }
}
// чем ходит игрок: выбранный свой токен, иначе — токен своего персонажа
const mine = () =>
  [TS.sel, ...TS.sc.tokens.filter(t => t.charId && t.charId === TS.netChar)].find(t => t && TS.sc.tokens.includes(t) && netOwn(t));
// шаг токена к соседней клетке по сетке; false — двигаться некуда
function step(T, t, dx, dy, half) {
  const sc = TS.sc,
    [sx, sy] = [t.x, t.y],
    h = (t.size * T.cell()) / 2,
    fit = (v, max) => Math.max(-h, Math.min(max - h, v));
  // вверх и вниз на гексах — зигзагом по столбцу: из четного ряда вправо, из нечетного влево; иначе токен уползал вбок
  if (!dx && !t.free && sc.grid.type === 'hex') dx = hexOdd(sc.grid, sy + h) ? -0.02 : 0.02;
  // на гексах соседний центр может быть дальше клетки: берется первый шаг, после которого токен сменил место
  for (const k of t.free ? [half ? 0.5 : 1] : [1, 1.25, 1.6]) {
    const st = T.cell() * k;
    [t.x, t.y] = snapTok(sc.grid, t.size, fit(sx + dx * st, sc.w), fit(sy + dy * st, sc.h), t.free);
    if (Math.hypot(t.x - sx, t.y - sy) > 1) return true;
  }
  [t.x, t.y] = [sx, sy];
  return false;
}
const turn = (t, sx, sy) => TS.sc.faceMove !== false && Facing.toward(t, sx, sy, t.x, t.y);
// подсказка под мышью осталась бы на прежнем месте токена
const dropTip = () => TS.root && TS.root.querySelectorAll('.tb-tip').forEach(x => x.remove());
function playerStep(T, e, [dx, dy]) {
  const t = mine(),
    sc = TS.sc,
    C = sc.combat || {};
  if (!t || TS.drag) return false;
  e.preventDefault();
  // удержание клавиши: не чаще шага в 0,11 с (сервер ведущего принимает не больше 40 сообщений в секунду)
  if (e.repeat && Date.now() - last < 110) return true;
  const no = s => (e.repeat || toast(s), true);
  if (t.locked) return no('Токен закреплен ведущим');
  if (sc.paused) return no('Пауза: ведущий остановил игру');
  if (sc.moveRule === 'none') return no('Ведущий остановил движение');
  if (sc.moveRule === 'turn' && C.on && C.active && C.active !== t.id) return no('Сейчас не твой ход');
  const [sx, sy] = [t.x, t.y];
  if (!step(T, t, dx, dy, e.shiftKey)) return true;
  if (T.wallHit(t, sx, sy)) {
    [t.x, t.y] = [sx, sy];
    return no('Стена мешает пройти');
  }
  turn(t, sx, sy);
  dropTip();
  const face = Facing.has(t) ? t.face : undefined;
  last = Date.now();
  sent.set(t.id, { x: t.x, y: t.y, face, t: last });
  if (Net.has('move')) Net.send('move', { tokenId: t.id, x: t.x, y: t.y, face });
  if (TS.sel !== t) {
    TS.sel = t;
    T.panel();
  }
  TS.dirtyVis = true;
  T.draw();
  return true;
}
// true — нажатие разобрано
function keyMove(T, e) {
  const D = DIR[e.key];
  if (!D || e.altKey || e.ctrlKey || e.metaKey || TS.tool !== 'select' || !TS.sc) return false;
  if (TS.netp) return playerStep(T, e, D);
  if (TS.player) return false;
  const G = T.multi.group().filter(q => !q.locked);
  if (!G.length) return false;
  e.preventDefault();
  const st = T.cell() * (e.shiftKey ? 0.5 : 1);
  for (const q of G) {
    const h = (q.size * T.cell()) / 2,
      [sx, sy] = [q.x, q.y];
    // целый шаг — к соседней клетке сетки, как у игрока; с Shift — на полклетки мимо сетки
    if (!e.shiftKey) {
      if (step(T, q, D[0], D[1])) turn(q, sx, sy);
      continue;
    }
    q.x = Math.max(-h, Math.min(TS.sc.w - h, q.x + D[0] * st));
    q.y = Math.max(-h, Math.min(TS.sc.h - h, q.y + D[1] * st));
  }
  dropTip();
  TS.dirtyVis = true;
  T.save();
  T.draw();
  return true;
}
export { keyMove, keepMoves };
