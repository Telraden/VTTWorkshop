// Учет действий за ход (как token-actions в GURPS Game Aid): t.ta = { atk, parry, block, retreat, acro, aimed }.
// Сбрасывается в начале хода токена (событие шины turnStart, turn.js). Правила Basic Set:
// блок — один раз за ход (с. 375); каждое следующее парирование тем же оружием — −4, с фехтовальным оружием или
// «Обучен мастером» / «Мастер оружия» — −2, при обоих — −1 (с. 376); отступление — раз за ход, не сидя, не на
// коленях и не оглушенным (с. 377); акробатическое уклонение — раз за ход (с. 375).
// Прицеливание и оценка растут по ходам: в начале хода без этого маневра серия обрывается (с. 364).
// VTT Workshop © Sardor Isakhodjaev
import { G$, bus, reg } from './reg.js';
import { TS } from './table-state.js';
import { tokNs, tokNsSet } from './actor.js';

// счетчики хода — в пространстве токена t.mod.turn (прежнее поле в корне — t.ta, переносится само)
const ta = t => tokNs(t, 'turn', { atk: 0, parry: 0, block: 0 }, 'ta');
const FENCE = /^(main-gauche|rapier|saber|smallsword)/i;
// штраф к следующему парированию
function parryPen(t, ch) {
  const n = ta(t).parry || 0;
  if (!n) return 0;
  const d = (ch && ch.data) || {},
    tr = n2 => (d.traits || []).some(x => (x.en || x.name) === n2),
    master = tr('Trained by a Master') || tr('Weapon Master'),
    fence = (d.skills || []).some(s => FENCE.test(s.en || s.name) && (Number(s.points) || 0) > 0);
  const per = master && fence ? 1 : master || fence ? 2 : 4;
  return -per * n;
}
const canBlock = t => !(ta(t).block > 0);
function canRetreat(t, h) {
  const C = G$.Conds;
  if (ta(t).retreat) return 'отступать можно раз за ход';
  if (C && ['sit', 'kneel', 'stun', 'mstun'].some(id => C.has(h || t, id))) return 'нельзя отступать сидя, на коленях или оглушенным';
  return '';
}
function count(t, k) {
  const a = ta(t);
  if (k === 'retreat' || k === 'acro' || k === 'aimed') a[k] = true;
  else a[k] = (a[k] || 0) + 1;
}
// начало хода: счетчики заново (у всей группы с общей инициативой), серия прицеливания и оценки проверяется
bus.on('turnStart', e => {
  const sc = e.sc || TS.sc;
  if (!sc) return;
  const K = G$.Table && G$.Table.kit,
    ids = new Set([e.tid, ...((K && K.initGroup && K.initGroup(e.tid)) || []).map(x => x.tid)]);
  for (const t of sc.tokens) {
    if (!ids.has(t.id)) continue;
    const was = ta(t);
    tokNsSet(t, 'turn', { atk: 0, parry: 0, block: 0 });
    if (!was.aimed) delete t.aimAt;
    if (!was.evaled) delete t.evalAt;
  }
});
// удобства хода (как monks-combat-details): цели запоминаются у токена в конце хода и возвращаются в его следующий ход;
// ходящий токен выбирается сам (свойства и атаки — справа)
bus.on('turnEnd', e => {
  const sc = e.sc || TS.sc,
    t = sc && sc.tokens.find(x => x.id === e.tid);
  if (!t || sc.keepTgt === false) return;
  tokNsSet(t, 'tgts', [...(TS.tgts || [])]);
});
bus.on('turnStart', e => {
  const sc = e.sc || TS.sc,
    t = sc && sc.tokens.find(x => x.id === e.tid);
  if (!t || TS.player) return;
  if (sc.keepTgt !== false) TS.tgts = tokNs(t, 'tgts', [], 'tgtSaved').filter(id => sc.tokens.some(q => q.id === id));
  if (sc.selTurn !== false) {
    TS.sel = t;
    TS.multi = [];
  }
  const K = G$.Table && G$.Table.kit;
  if (K && K.panel) K.panel();
  if (K && K.draw) K.draw();
});
// оглушение и ошеломление (GURPS, B420): оглушенный выбирает маневр «Ничего не делать» — из любого источника (атака, панель состояний, шок)
bus.on('condAdd', e => {
  if (!['stun', 'mstun'].includes(e.id) || !['gurps4', 'avpp'].includes(e.eng) || !TS.sc) return;
  const t = TS.sc.tokens.find(q => q === e.h || (q.charId && TS.chars && TS.chars[q.charId] && TS.chars[q.charId].data === e.h));
  if (t && t.man !== 'nothing') t.man = 'nothing';
});
const TurnAct = { ta, parryPen, canBlock, canRetreat, count };
reg({ TurnAct: () => TurnAct });
export { TurnAct };
