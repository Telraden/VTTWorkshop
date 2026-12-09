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
// «Ученик мастера» или «Мастер оружия» (Trained by a Master, Weapon Master; русские имена — names.json): быстрый удар −3, парирование −2.
// Поиск черты — общий для правил GURPS (GURPS4.hasTrait, gurps-combat.js)
const isMaster = d => {
  const G = G$.GURPS4;
  return !!(G && G.hasTrait && d && (G.hasTrait(d, 'Trained by a Master') || G.hasTrait(d, 'Weapon Master')));
};
// штраф к следующему парированию
function parryPen(t, ch) {
  const n = ta(t).parry || 0;
  if (!n) return 0;
  const d = (ch && ch.data) || {},
    master = isMaster(d),
    fence = (d.skills || []).some(s => FENCE.test(s.en || s.name) && (Number(s.points) || 0) > 0);
  const per = master && fence ? 1 : master || fence ? 2 : 4;
  return -per * n;
}
const canBlock = t => !(ta(t).block > 0);
function canRetreat(t, h) {
  const C = G$.Conds;
  if (ta(t).retreat) return 'отступать можно раз за ход';
  // после своего движения и атаки отступать нельзя (с. 366)
  if (t.man === 'move_attack') return 'после движения и атаки отступать нельзя';
  if (C && ['sit', 'kneel', 'stun', 'mstun'].some(id => C.has(h || t, id))) return 'нельзя отступать сидя, на коленях или оглушенным';
  return '';
}
function count(t, k) {
  const a = ta(t);
  if (k === 'retreat' || k === 'acro' || k === 'aimed') a[k] = true;
  else a[k] = (a[k] || 0) + 1;
}
// финт (с. 365): потрачен атакой; в бою по ходам, пока ходит сам финтовавший, действует на все его атаки этого хода
// и снимается в конце хода (turnEnd ниже), иначе — сразу
function feintUse(g) {
  const C = TS.sc && TS.sc.combat;
  if (g.feint && C && C.on && C.active && C.active === g.feint.by) g.feint.used = true;
  else delete g.feint;
}
bus.on('turnStart', e => {
  const sc = e.sc || TS.sc;
  // финт прошлого хода действует в этот ход и не дольше
  if (sc) for (const q of sc.tokens) if (q.feint && q.feint.by === e.tid) q.feint.live = true;
});
// бой окончен — финты всех снимаются (финтовавший мог выйти из боя до своего хода)
bus.on('combatEnd', e => {
  const sc = (e && e.sc) || TS.sc;
  if (sc) for (const q of sc.tokens) delete q.feint;
});
bus.on('turnEnd', e => {
  const sc = e.sc || TS.sc;
  if (sc) for (const q of sc.tokens) if (q.feint && q.feint.by === e.tid && (q.feint.used || q.feint.live)) delete q.feint;
});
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
let rq = 0;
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
  const s0 = TS.sel,
    g0 = (TS.tgts || []).join('|');
  if (sc.keepTgt !== false) TS.tgts = tokNs(t, 'tgts', [], 'tgtSaved').filter(id => sc.tokens.some(q => q.id === id));
  if (sc.selTurn !== false) {
    TS.sel = t;
    TS.multi = [];
  }
  // панели стола уже собраны тем, кто передал ход: вторая пересборка — только если сменились выбор или цели (и раз в кадр)
  if (TS.sel === s0 && (TS.tgts || []).join('|') === g0) return;
  const K = G$.Table && G$.Table.kit;
  if (rq) return;
  rq = requestAnimationFrame(() => {
    rq = 0;
    if (K && K.panel) K.panel();
    if (K && K.draw) K.draw();
  });
});
// оглушение и ошеломление (GURPS, B420): оглушенный выбирает маневр «Ничего не делать» — из любого источника (атака, панель состояний, шок)
bus.on('condAdd', e => {
  if (!['stun', 'mstun'].includes(e.id) || !['gurps4', 'avpp'].includes(e.eng) || !TS.sc) return;
  const t = TS.sc.tokens.find(q => q === e.h || (q.charId && TS.chars && TS.chars[q.charId] && TS.chars[q.charId].data === e.h));
  if (t && t.man !== 'nothing') t.man = 'nothing';
});
const TurnAct = { ta, parryPen, canBlock, canRetreat, count, isMaster, feintUse };
reg({ TurnAct: () => TurnAct });
export { TurnAct };
