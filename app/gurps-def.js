// Активные защиты цели GURPS против атаки (Basic Set, с. 374–377, 390–391, 549): один расчет для атаки со стола
// (attack-gurps.js, gurpsDefend) и для кнопок защиты в чате (dmg-apply.js, defOptions), чтобы пути не расходились.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { Facing } from './table-facing.js';

const KEYS = ['dodge', 'parry', 'block'];
const num = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
// лист GURPS (и АвПП — тот же движок) или статист с полями защит
const gurpsSys = ch => {
  const S = ch && G$.Sys && G$.Sys.now(ch.system);
  return S && S.engine === 'gurps4' ? S : null;
};

// o: { g — цель, at — атакующий (токен, необязательно), ch — персонаж цели (лист не GURPS — считается статистом),
//   def — готовый GURPS4.defOf цели (необязательно), ranged — 0, 1 (стрела и пуля), 't' (метательное), 'ts' (мелкое метательное),
//   natural — естественное оружие или укол, gun — огнестрел или луч, sp — боевое заклинание (spell-dmg.js), dec — обманная атака,
//   xy — [gx, gy, ax, ay] клетки цели и атакующего (иначе — по столу) }.
// Возвращает: D — итог каждой защиты со всеми поправками (+2 тотальной защиты, финт, обманная атака) или null;
//   why — почему защита недоступна (тексты для чата); off — недоступна совсем (блок уже был, удар сзади, огнестрел, «только
//   уклонение»); note — пояснение поправок для чата; флаги для журнала стола: out, aoa, moveAtk, noParry, bare, db, fd, pp, fe, aodK
export function gurpsDefenses(o) {
  const { g, at, ranged, natural, gun, sp } = o,
    dec = Number(o.dec) > 0 ? Number(o.dec) : 0,
    S = gurpsSys(o.ch),
    // у атаки со стола лист цели уже решен вызвавшим (def из движка ее системы)
    ch = o.ch && (o.def || S) ? o.ch : null;
  let D,
    db = 0,
    bare = false;
  if (ch) {
    const d = o.def || (S && GURPS4.defOf(S, ch.data)) || {};
    db = Number(d.db) || 0;
    // без оружия в руках — парирование рукой: против оружия −3, против естественного оружия и укола — без штрафа (с. 376)
    bare = d.parry == null && d.parryU != null;
    D = {
      dodge: num(d.dodge),
      parry: num(d.parry != null ? d.parry : natural ? d.parryU : d.parryUW != null ? d.parryUW : d.parryU),
      block: num(d.block),
    };
  } else {
    // статист: защиты с поправками его состояний (лежит, оглушен…)
    const cm = Conds.gurps(g, 'def', '') || 0,
      add = v => (num(v) == null ? null : num(v) + cm);
    D = { dodge: add(g.def), parry: add(g.par), block: add(g.blk) };
    // «Шатается» (меньше 1/3 ЕЖ): уклонение вдвое, округление вверх (Basic Set, с. 419)
    if (D.dodge != null && Conds.has(g, 'reeling')) D.dodge = Math.ceil(D.dodge / 2);
  }
  const why = { dodge: '', parry: '', block: '' },
    off = { dodge: false, parry: false, block: false },
    man = g.man || '',
    notes = [];
  if (D.parry == null) why.parry = 'нечем парировать';
  if (D.block == null) why.block = 'нет щита';
  if (D.dodge == null) why.dodge = 'нет уклонения';
  // метательное оружие парируется с −1 (мелкое — с −2), стрелу и пулю парировать нельзя (Basic Set, с. 376)
  const noParry = !!ranged && ranged !== 't' && ranged !== 'ts';
  if (ranged === 't' || ranged === 'ts') {
    if (D.parry != null) D.parry -= ranged === 'ts' ? 2 : 1;
  } else if (noParry) why.parry = why.parry || 'стрелу и пулю не парируют';
  const moveAtk = man === 'move_attack';
  if (moveAtk) why.parry = why.parry || 'после движения и атаки не парирует';
  // огнестрел и лучи (Basic Set, с. 374–375, 549): блок невозможен, бонус щита к защитам не идет
  if (gun) {
    why.block = why.block || 'пулю и луч не блокируют';
    off.block = true;
    if (db) {
      for (const k of ['dodge', 'parry']) if (D[k] != null) D[k] -= db;
      notes.push(`огнестрел: без бонуса щита (−${db})`);
    }
  }
  // боевое заклинание только с уклонением (Acid Jet, M192)
  const dodgeOnly = !!(sp && sp.dodgeOnly);
  if (dodgeOnly) {
    why.parry = why.parry || 'от этого заклинания только уклонение';
    why.block = why.block || 'от этого заклинания только уклонение';
    off.parry = off.block = true;
  }
  const aoa = /^aoa/.test(man);
  if (aoa) for (const k of KEYS) why[k] = why[k] || 'тотальная атака: защит нет';
  // без сознания или мертвый не защищается
  const out = ['unconscious', 'dead', 'down'].some(id => Conds.has(ch ? ch.data : g, id));
  if (out) for (const k of KEYS) why[k] = why[k] || 'без сознания: защит нет';
  // прижатый беспомощен (Basic Set, с. 370): движений, а значит и активных защит, нет
  if (!out && Conds.has(ch ? ch.data : g, 'pinned'))
    for (const k of KEYS) {
      why[k] = why[k] || 'прижат: беспомощен, защит нет (с. 370)';
      off[k] = true;
    }
  // направление цели: атака из ее бокового или заднего гекса (Basic Set, с. 390–391; table-facing.js)
  let fd = null;
  if (at && Facing.on()) {
    const kit = G$.Table && G$.Table.kit,
      xy = o.xy || (kit ? [...kit.tc(g), ...kit.tc(at)] : null);
    if (xy) fd = Facing.defense(g, xy[0], xy[1], xy[2], xy[3]);
  }
  if (fd && fd.arc && fd.arc !== 'front') {
    if (fd.note) notes.push(fd.note);
    for (const k of KEYS) if (D[k] != null) D[k] += fd.all + (k === 'parry' ? fd.parry : 0);
    if (fd.noBlock) {
      why.block = why.block || 'удар сзади: блок невозможен';
      off.block = true;
    }
    if (fd.none)
      for (const k of KEYS) {
        why[k] = why[k] || 'удар сзади: защиты нет';
        off[k] = true;
      }
  }
  // тотальная защита: +2 к выбранной
  const aodK = KEYS.find(k => man === 'aod_' + k) || '';
  if (aodK && D[aodK] != null) D[aodK] += 2;
  // учет за ход (turn-act.js): блок — раз за ход, повторное парирование — со штрафом (Basic Set, с. 375–376)
  const TA = G$.TurnAct;
  let pp = 0;
  if (TA) {
    if (!TA.canBlock(g)) {
      why.block = why.block || 'блок уже был в этом ходу';
      off.block = true;
    }
    pp = TA.parryPen(g, ch) || 0;
    if (pp && D.parry != null) {
      D.parry += pp;
      notes.push(`повторное парирование ${pp}`);
    }
  }
  // обманная атака (Basic Set, с. 369): −1 к защитам за каждые −2 атакующего
  if (dec) {
    for (const k of KEYS) if (D[k] != null) D[k] -= dec;
    notes.push(`обманная атака: защита −${dec}`);
  }
  // финт этого атакующего (маневр на столе): защита цели ниже на запас финта, действует на одну атаку
  const fe = at && g.feint && g.feint.by === at.id ? Number(g.feint.n) || 0 : 0;
  if (fe) {
    for (const k of KEYS) if (D[k] != null) D[k] -= fe;
    notes.push(`Финт: защита −${fe}.`);
  }
  return { D, why, off, note: notes.join(' '), out, aoa, moveAtk, noParry, bare, db, gun: !!gun, dodgeOnly, fd, pp, fe, aodK, ch };
}
GURPS4.defenses = gurpsDefenses;
