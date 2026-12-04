// Занесение урона цели после атаки: хиты персонажа или статиста, шок, тяжелая рана, пороги ЕЖ, падение
// (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { bus } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { d6 } from './combat.js';

// c — контекст атаки, st — итог броска: { dmg, track, pfCrit, dndCrit, gInj, kbFall }; rec — запись журнала (дополняется данными для отмены)
export async function applyHurt(c, st, rec) {
  const { t, g, a, gch, GE, GS, L, nm, h } = c;
  const { dmg, track, pfCrit, dndCrit, gInj, kbFall } = st;
  const { T } = h;
  // атака прошла защиту и нанесла урон (ресурсы классов АвПП)
  bus.emit('attackLanded', { att: t, tgt: g, dmg, kind: a.kind });
  if (gch && GE && GE.hurt) {
    rec.before = JSON.stringify(gch.data);
    const left =
      a.kind === 'pf2'
        ? GE.hurt(GS, gch.data, dmg, { crit: pfCrit })
        : GS.engine === 'dnd2024'
          ? GE.hurt(GS, gch.data, dmg, { crit: dndCrit })
          : GE.hurt(GS, gch.data, dmg, track);
    if (left === 'dead') L.push('Мгновенная смерть: остаток урона после 0 хитов не меньше максимума хитов (SRD 5.2).');
    if (GE.fate && left > 0)
      L.push(`Стресса не хватило на ${left}: нужно последствие (легкое 2, среднее 4, серьезное 6) или цель выбывает.`);
    // последствия раны GURPS: пороги ЕЖ, ярость берсерка, сознание и смерть (GURPS4.hurt)
    if (Array.isArray(left)) L.push(...left);
    if (a.kind === 'gurps' && track !== 'fp') {
      const C = TS.sc.combat || {},
        acted = !!((C.list || []).find(r => r.tid === g.id) || {}).acted;
      // шок (Basic Set, с. 419): Высокий болевой порог — без шока, Низкий — вдвое; под яростью — нет
      GURPS4.shock(gch.data, dmg, (GURPS4.calc(gch.data) || {}).hp || 10, gch.data.traits, acted);
      if (kbFall) Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
      // тяжелая рана: бросок ЗД сразу; провал — оглушен и падает (под яростью оглушения нет)
      if (gInj && gInj.major && GE.majorWound && !Conds.has(gch.data, 'berserk')) {
        const mw = GE.majorWound(gch.data, gInj.kd);
        L.push(
          `Тяжелая рана${gInj.crip ? ', конечность искалечена' : ''}: бросок ЗД 3d6 = ${mw.roll} против ${mw.tg} — ${mw.ok ? 'устоял' : 'оглушен и падает'}.`
        );
        if (!mw.ok) {
          Conds.has(gch.data, 'stun') || Conds.add('gurps4', gch.data, 'stun');
          Conds.has(gch.data, 'prone') || Conds.add('gurps4', gch.data, 'prone');
        }
      }
    }
    await api.charSave(gch);
    const d2 = GE.defOf(GS, gch.data, track);
    L.push(GE.fate ? `${nm}: свободно ячеек стресса ${d2.hp} из ${d2.hpMax}.` : `${nm}: осталось ${d2.hp} из ${d2.hpMax}.`);
  } else if (g.hp && g.hp.max) {
    rec.hpBefore = g.hp.v;
    // состояния статиста до атаки: отмена снимает и «Оглушен», и «Лежит»
    rec.condsBefore = JSON.stringify(g.conds || []);
    // тяжелая рана статиста: бросок ЗД (поле «ЗД цели», пусто — 10); провал — оглушен и лежит
    if (gInj && gInj.major) {
      const tgH = (Number(g.ht) || 10) + gInj.kd,
        rh = d6() + d6() + d6(),
        okH = rh <= 4 || (rh <= tgH && rh < 17);
      L.push(
        `Тяжелая рана${gInj.crip ? ', конечность искалечена' : ''}: бросок ЗД 3d6 = ${rh} против ${tgH} — ${okH ? 'устоял' : 'оглушен и падает'}.`
      );
      if (!okH) {
        Conds.has(g, 'stun') || Conds.add('gurps4', g, 'stun');
        Conds.has(g, 'prone') || Conds.add('gurps4', g, 'prone');
      }
    }
    // единый путь урона (table-panels.js, injure): шок, пороги ЕЖ, «повержен», число над токеном
    {
      const C = TS.sc.combat || {};
      L.push(
        ...T.injure(g, dmg, {
          noSave: true,
          gurps: a.kind === 'gurps',
          acted: !!((C.list || []).find(r => r.tid === g.id) || {}).acted,
        })
      );
    }
    L.push(`${nm}: осталось ${g.hp.v} из ${g.hp.max}.`);
  } else L.push(`${nm}: хиты не заданы — урон ${dmg} запиши вручную.`);
}
