// Занесение урона цели после атаки: хиты персонажа или статиста, шок, тяжелая рана, пороги ЕЖ, падение
// (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { bus } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { ok3, roll3d6 } from './util.js';
import { Chars } from './data-io.js';
// яд на оружии срабатывает по attackLanded (coat-hit.js)
import './coat-hit.js';

// молния (M26, Lightning; spell-dmg.js stun): раненая цель — бросок ЗД с −1 за каждые 2 ЕЖ раны, иначе оглушена
// (как «Нанести» из чата, dmg-apply.js); h — данные персонажа или статист, ht — его ЗД
function lightningStun(h, ht, inj, L, who) {
  if (Conds.has(h, 'unconscious')) return;
  const pen = Math.floor(inj / 2),
    roll = roll3d6(),
    tg = ht - pen,
    ok = ok3(roll, tg);
  L.push(`${who}: молния, бросок ЗД 3d6 = ${roll} против ${tg}${pen ? ` (−${pen} за ${inj} ЕЖ)` : ''} — ${ok ? 'устоял' : 'оглушен'}.`);
  if (!ok) Conds.has(h, 'stun') || Conds.add('gurps4', h, 'stun');
}
// c — контекст атаки, st — итог броска: { dmg, track, pfCrit, dndCrit, gInj, kbFall }; rec — запись журнала (дополняется данными для отмены)
export async function applyStrikeHurt(c, st, rec) {
  const { t, g, a, gch, GE, GS, L, nm, h } = c;
  const { dmg, track, pfCrit, dndCrit, gInj, kbFall } = st;
  const { T } = h;
  // атака прошла защиту и нанесла урон (ресурсы классов АвПП; яд на оружии — coat-hit.js: a — атака, L — журнал атаки)
  bus.emit('attackLanded', { att: t, tgt: g, dmg, kind: a.kind, a, L });
  if (gch && GE && GE.hurt) {
    rec.before = JSON.stringify(gch.data);
    // единый путь урона (table-panels.js, injure; аудит 8, В10): preDamage → травма → шок → damage. По событию damage
    // идут концентрация и «без сознания» на нуле хитов D&D (ongoing.js); прежде урон писался в лист мимо событий
    const C0 = TS.sc.combat || {},
      w0 = a.kind === 'gurps' && track !== 'fp' ? GURPS4.bySex(gInj, GURPS4.sexOf(gch.data)) : null,
      out = {};
    T.injure(g, dmg, {
      noSave: true,
      out,
      track: a.kind === 'pf2' ? { crit: pfCrit } : GS.engine === 'dnd2024' ? { crit: dndCrit } : track,
      noShock: a.kind !== 'gurps',
      shockX: w0 && w0.groinX ? 2 : 1,
      acted: !!((C0.list || []).find(r => r.tid === g.id) || {}).acted,
    });
    const left = out.left;
    if (left === 'dead') L.push('Мгновенная смерть: остаток урона после 0 хитов не меньше максимума хитов (SRD 5.2).');
    if (GE.fate && left > 0)
      L.push(`Стресса не хватило на ${left}: нужно последствие (легкое 2, среднее 4, серьезное 6) или цель выбывает.`);
    // последствия раны GURPS: пороги ЕЖ, ярость берсерка, сознание и смерть (GURPS4.hurt)
    if (Array.isArray(left)) L.push(...left);
    if (a.kind === 'gurps' && track !== 'fp') {
      const w = w0;
      if (kbFall) Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
      // бросок от падения и оглушения сразу (с. 420): тяжелая рана или удар с шоком в голову и жизненно важные органы;
      // провал — оглушен и падает, провал на 5+ или критический — без сознания (под яростью берсерка броска нет)
      if (w && w.kdRoll && GE.majorWound && !Conds.has(gch.data, 'berserk')) {
        const mw = GE.majorWound(gch.data, w.kd);
        L.push(`${GURPS4.kdWhy(w)}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${GURPS4.kdWord(mw)}.`);
        GURPS4.kdApply(gch.data, mw);
      }
      if (gInj && gInj.stun) lightningStun(gch.data, (GURPS4.calc(gch.data) || {}).ht || 10, dmg, L, nm);
    }
    await Chars.save(gch);
    const d2 = GE.defOf(GS, gch.data, track);
    L.push(GE.fate ? `${nm}: свободно ячеек стресса ${d2.hp} из ${d2.hpMax}.` : `${nm}: осталось ${d2.hp} из ${d2.hpMax}.`);
  } else if (TS.netp && g._pv) {
    // игрок по сети, у цели нет данных (аудит 5, п. 2): урон — просьбой ведущему, решает он (table-panels.js netAsk)
    L.push(...T.injure(g, dmg, { noSave: true, gurps: a.kind === 'gurps' }));
  } else if (g.hp && g.hp.max) {
    rec.hpBefore = g.hp.v;
    // состояния статиста до атаки: отмена снимает и «Оглушен», и «Лежит»
    rec.condsBefore = JSON.stringify(g.conds || []);
    // бросок от падения и оглушения статиста (поле «ЗД цели», пусто — 10): тяжелая рана или удар с шоком в голову и
    // жизненно важные органы; провал — оглушен и лежит, провал на 5+ или критический — без сознания; под яростью берсерка — нет
    if (a.kind === 'gurps' && track !== 'fp' && gInj && gInj.kdRoll && !Conds.has(g, 'berserk')) {
      const mw = GURPS4.kdExtra(g, gInj.kd);
      L.push(`${GURPS4.kdWhy(gInj)}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${GURPS4.kdWord(mw)}.`);
      GURPS4.kdApply(g, mw);
    }
    // единый путь урона (table-panels.js, injure): шок, пороги ЕЖ, «повержен», число над токеном
    {
      const C = TS.sc.combat || {};
      L.push(
        ...T.injure(g, dmg, {
          noSave: true,
          gurps: a.kind === 'gurps',
          shockX: gInj && gInj.groinX ? 2 : 1,
          acted: !!((C.list || []).find(r => r.tid === g.id) || {}).acted,
        })
      );
    }
    if (a.kind === 'gurps' && track !== 'fp' && gInj && gInj.stun) lightningStun(g, Number(g.ht) || 10, dmg, L, nm);
    L.push(`${nm}: осталось ${g.hp.v} из ${g.hp.max}.`);
  } else L.push(`${nm}: хиты не заданы — урон ${dmg} запиши вручную.`);
}
