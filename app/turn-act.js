// Учет действий за ход (как token-actions в GURPS Game Aid): t.ta = { atk, parry, block, retreat, acro, aimed }.
// Сбрасывается в начале хода токена (событие шины turnStart, turn.js). Правила Basic Set:
// блок — один раз за ход (с. 375); каждое следующее парирование тем же оружием — −4, с фехтовальным оружием или
// «Обучен мастером» / «Мастер оружия» — −2, при обоих — −1 (с. 376); отступление — раз за ход, не сидя, не на
// коленях и не оглушенным (с. 377); акробатическое уклонение — раз за ход (с. 375).
// Прицеливание и оценка растут по ходам: в начале хода без этого маневра серия обрывается (с. 364).
// PF2e: три действия и реакция за ход, «Замедлен» и «Оглушен» отнимают действия (pf2Plan ниже).
// VTT Workshop © Sardor Isakhodjaev
import { G$, bus, reg } from './reg.js';
import { TS } from './table-state.js';
import { tokNs, tokNsSet, actorOf } from './actor.js';
import { gurpsy } from './sys-ui.js';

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
// ---------- PF2e: три действия и реакция за ход (Player Core, ORC; conditions.json) ----------
// В начале хода существо получает 3 действия (+1 «Ускорен») и реакцию. «Оглушен N»: из получаемых действий вычитается N,
// значение уменьшается на число потерянных; «Оглушен» со сроком — теряются все действия, пока срок идет; оглушенный не действует,
// значит и без реакции. «Замедлен N»: получаемых действий на N меньше; потерянные от оглушения засчитываются в замедление.
// Состояние, полученное посреди хода, действует со следующего получения действий. Учет: t.mod.turn.acts, actMax, react.
const pfVal = (h, id) => {
  const C = G$.Conds,
    c = C && C.get(h).find(x => x.id === id && !x.off);
  return c ? { n: Number(c.n) || 1, dur: !!c.dur, c } : null;
};
// сколько действий даст начало хода (без изменения состояний)
function pf2Plan(h) {
  const q = pfVal(h, 'quickened'),
    st = pfVal(h, 'stunned'),
    sl = pfVal(h, 'slowed'),
    regain = 3 + (q ? 1 : 0),
    lossS = st ? (st.dur ? regain : Math.min(st.n, regain)) : 0,
    lossSl = sl ? Math.max(0, Math.min(regain - lossS, sl.n - lossS)) : 0,
    stunLeft = st ? (st.dur ? st.n : st.n - lossS) : 0,
    acts = Math.max(0, regain - lossS - lossSl),
    why = [q && 'Ускорен +1', lossS && `Оглушен −${lossS}`, lossSl && `Замедлен −${lossSl}`].filter(Boolean);
  return { regain, acts, lossS, lossSl, stunLeft, stunDur: !!(st && st.dur), react: !(st && (st.dur || stunLeft > 0)), why };
}
// начало хода PF2e: действия по плану, «Оглушен N» уменьшается на потерянные (0 — снимается)
function pf2Start(t, h) {
  const P = pf2Plan(h),
    st = pfVal(h, 'stunned');
  if (st && !P.stunDur) {
    if (P.stunLeft > 0) st.c.n = P.stunLeft;
    else G$.Conds.remove(h, 'stunned');
  }
  const a = ta(t);
  a.acts = P.acts;
  a.actMax = P.acts;
  a.react = P.react;
  a.actWhy = P.why.join(', ');
  return P;
}
// трата действий (удар — 1) и реакции; true — получилось, false — нечего тратить (счет ведется только в бою)
function spend(t, n = 1) {
  const a = ta(t);
  if (a.acts === undefined) return true;
  if (a.acts < n) return false;
  a.acts -= n;
  return true;
}
function useReact(t) {
  const a = ta(t);
  if (a.react === undefined) return true;
  if (!a.react) return false;
  a.react = false;
  return true;
}
bus.on('turnStart', e => {
  const sc = e.sc || TS.sc;
  if (!sc || TS.player) return;
  const K = G$.Table && G$.Table.kit,
    ids = new Set([e.tid, ...((K && K.initGroup && K.initGroup(e.tid)) || []).map(x => x.tid)]),
    seen = new Map();
  for (const t of sc.tokens) {
    if (!ids.has(t.id)) continue;
    const A = actorOf(t);
    if (A.eng !== 'pf2e' || !A.h) continue;
    // у персонажа с двумя токенами состояния общие: «Оглушен» уменьшается один раз
    if (seen.has(A.h)) {
      Object.assign(ta(t), { acts: seen.get(A.h).acts, actMax: seen.get(A.h).acts, react: seen.get(A.h).react });
      continue;
    }
    const P = pf2Start(t, A.h);
    seen.set(A.h, P);
    if (P.lossS) A.save();
  }
});
// кнопки учета в панели «Ход» (attack.js, turnLine): −1/+1 действие, реакция
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-tact]');
  if (!b || !TS.sel) return;
  const a = ta(TS.sel),
    k = b.dataset.tact;
  if (k === 'react') a.react = !a.react;
  else a.acts = Math.max(0, Math.min((a.actMax || 3) + 1, (Number(a.acts) || 0) + Number(k)));
  const K = G$.Table && G$.Table.kit;
  if (K && K.save) K.save();
  if (K && K.panel) K.panel();
});
// оглушение и ошеломление (GURPS, B420): оглушенный выбирает маневр «Ничего не делать» — из любого источника (атака, панель состояний, шок)
bus.on('condAdd', e => {
  if (!['stun', 'mstun'].includes(e.id) || !gurpsy(e.eng) || !TS.sc) return;
  const t = TS.sc.tokens.find(q => q === e.h || (q.charId && TS.chars && TS.chars[q.charId] && TS.chars[q.charId].data === e.h));
  if (t && t.man !== 'nothing') t.man = 'nothing';
});
// бой окончен — учета действий PF2e больше нет (вне боя действия не считаются)
bus.on('combatEnd', e => {
  const sc = (e && e.sc) || TS.sc;
  if (sc)
    for (const q of sc.tokens) {
      const a = q.mod && q.mod.turn;
      if (a) for (const k of ['acts', 'actMax', 'react', 'actWhy']) delete a[k];
    }
});
const TurnAct = { ta, parryPen, canBlock, canRetreat, count, isMaster, feintUse, pf2Plan, pf2Start, spend, useReact };
reg({ TurnAct: () => TurnAct });
export { TurnAct };
