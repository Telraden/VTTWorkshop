// Взрыв и осколки после атаки GURPS: урон тем, кто рядом с целью, нырок «упасть на землю», разброс при промахе
// (Basic Set, с. 377, 414; вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { FRAG_COVER, PART_LOC, d6, fragOf, postOn, randPart, xr } from './combat.js';
import { hhmm, recId } from './attack-util.js';
import { ok3, roll3d6 } from './util.js';
import { Chars } from './data-io.js';

// ctx — контекст атаки, x — взрыв: { exBasic (базовый урон), exScat (разброс при промахе или null), scat, kbMove (где цель стояла) }
export async function blastStrike(ctx, x) {
  const { t, r, g, ch, a } = ctx;
  const { exBasic, exScat, scat, kbMove } = x;
  const { T, cell, tc, save, panel, draw, smPost, rangeMod } = ctx.h;
  const { chars } = TS;
  const Sys2 = qc => G$.Sys.get(qc.system);
  // центр взрыва — там, где цель стояла в момент попадания (до отбрасывания)
  const half = (g.size * cell()) / 2,
    c = cell() / (Number(TS.sc.grid.unit) || 1),
    EL = [],
    exUndo = [];
  let [gx, gy] = kbMove ? [kbMove.x + half, kbMove.y + half] : tc(g);
  if (scat) {
    // направление: 1d, 1 — куда смотрит стрелок (на цель), дальше по 60° по часовой стрелке
    const yds = Math.min(exScat, Math.ceil(r.yd / 2)),
      dir = d6(),
      [ax, ay] = tc(t),
      ang = Math.atan2(gy - ay, gx - ax) + ((dir - 1) * Math.PI) / 3;
    gx += Math.cos(ang) * yds * c;
    gy += Math.sin(ang) * yds * c;
    TS.beam = { a: tc(t), b: [gx, gy], t: Date.now(), hit: true };
    EL.push(`Разброс: ${yds} ярд. от цели (направление 1d = ${dir}), урон взрыва ${exBasic}`);
  }
  // «упасть на землю» (Basic Set, с. 377): задетые взрывом ныряют — уклонение +3; успех — на шаг дальше от центра (или в укрытие
  // рядом), в любом случае лежат
  const dive = t.texd || 'dive';
  // осколки (Basic Set, с. 414): радиус 5 ярдов на кубик; атака навыком 15 с поправками на дальность от центра, позу и размер;
  // лишний осколок за каждые 3 единицы запаса; часть тела случайная (с. 552); урон режущий, делитель брони оружия не действует
  const frag = fragOf(a.raw);
  for (const q of TS.sc.tokens) {
    const direct = !scat && q === g,
      [qx, qy] = direct ? [gx, gy] : tc(q),
      yd0 = Math.max(1, Math.round(Math.hypot(qx - gx, qy - gy) / c));
    if (!direct && Math.floor(exBasic / (3 * yd0)) < 1 && !(frag && yd0 <= frag.radius)) continue;
    const qch = q.charId && chars[q.charId],
      QS = qch && (await Sys2(qch)),
      QE = QS && G$.Sys.eng(QS),
      qd = qch && QE && QE.defOf ? QE.defOf(QS, qch.data) : {},
      // ЕЖ и СП цели — общая сборка для травмы (GURPS4.injOpts): у персонажа — с листа, у статиста — из полей токена
      qo = { E: QE || {}, hp: qch ? qd.hpMax : undefined },
      hpq = GURPS4.injOpts(q, qch ? qch.data : null, 'torso', 'cr', null, qo).hp,
      drq = (loc, type) => GURPS4.injOpts(q, qch ? qch.data : null, loc, type, null, qo).dr,
      out = [];
    let inj = 0,
      yd = yd0,
      safe = false;
    // состояние до взрыва — для отмены
    if (qch) exUndo.push({ charId: qch.id, before: JSON.stringify(qch.data) });
    exUndo.push({
      tok: q.id,
      hp: !qch && q.hp ? q.hp.v : undefined,
      x: q.x,
      y: q.y,
      conds: qch ? undefined : JSON.stringify(q.conds || []),
    });
    const dg = qch ? qd.dodge : q.def === '' || q.def == null ? null : Number(q.def),
      hold = qch ? qch.data : q,
      canDef = !/^aoa/.test(q.man || '') && !Conds.has(hold, 'stun') && !Conds.has(hold, 'mstun');
    if (!direct && dive !== 'stand' && dg != null && canDef) {
      const rd = roll3d6(),
        okD = ok3(rd, dg + 3);
      Conds.has(hold, 'prone') || Conds.add('gurps4', hold, 'prone');
      if (okD) {
        if (dive === 'cover') safe = true;
        else {
          yd = yd0 + 1;
          const ln = Math.hypot(qx - gx, qy - gy) || 1;
          q.x += ((qx - gx) / ln) * c;
          q.y += ((qy - gy) / ln) * c;
        }
      }
      out.push(`нырок 3d6 = ${rd} против ${dg + 3} — ${okD ? (safe ? 'в укрытии' : 'на шаг дальше, лежит') : 'не успел, лежит'}`);
    }
    const blast = !direct && !safe && Math.floor(exBasic / (3 * yd)) >= 1,
      inFrag = !!frag && !safe && (direct || yd <= frag.radius);
    if (blast) {
      const w = GURPS4.injury({ dmg: exBasic, type: 'cr', expl: yd, dr: drq('torso', 'cr'), loc: 'torso', hp: hpq });
      inj += w.inj;
      out.push(`взрыв: урон ${w.basic}, СП ${w.dr}, травма ${w.inj}`);
    }
    if (inFrag) {
      let n = 1,
        how = 'прямое попадание';
      // часть тела первого осколка — заранее: поза цели дает −2 только по торсу, паху и ногам (Basic Set, с. 548)
      const part0 = randPart(roll3d6());
      if (!direct) {
        const P = smPost(q),
          tgF = 15 + rangeMod(yd) + P.sm + (P.post && postOn(part0) ? P.post[1] : 0),
          rf = roll3d6(),
          okF = ok3(rf, tgF);
        n = okF ? 1 + Math.max(0, Math.floor((tgF - rf) / 3)) : 0;
        how = `3d6 = ${rf} против ${tgF}`;
      }
      const fl = [];
      for (let k = 0; k < n; k++) {
        const part = k ? randPart(roll3d6()) : part0,
          loc = PART_LOC[part] || part;
        // часть тела за укрытием токена: осколок попадает в укрытие (Basic Set, с. 414); если у укрытия задано СП,
        // оно прибавляется к СП цели, как при стрельбе сквозь укрытие (с. 408); не задано — осколок остановлен
        // за низким укрытием торс закрыт наполовину, как у стрелка за укрытием (Basic Set, с. 407): на 4–6 по 1d осколок попадает в укрытие
        const half = q.fcov === 'low' && part === 'torso' && d6() >= 4,
          behind = (FRAG_COVER[q.fcov] || []).includes(part) || half,
          cdr = behind ? Number(q.fcovdr) || 0 : 0;
        if (behind && !cdr) {
          fl.push(`${GURPS4.LOC[loc][0].toLowerCase()} — в укрытие${half ? ' (торс закрыт наполовину, 1d: 4–6)' : ''}`);
          continue;
        }
        const w = GURPS4.injury({ dmg: Math.max(0, xr(frag.expr)), type: 'cut', dr: drq(loc, 'cut') + cdr, loc, hp: hpq });
        inj += w.inj;
        fl.push(`${GURPS4.LOC[loc][0].toLowerCase()} ${w.basic} − СП ${w.dr}${cdr ? ' (с укрытием ' + cdr + ')' : ''} → ${w.inj}`);
      }
      out.push(`осколки (${how}): ${n ? fl.join(', ') : 'мимо'}`);
    }
    if (qch) {
      if (inj > 0 && QE && QE.hurt) out.push(...T.injure(q, inj, { noSave: true, gurps: true }));
      const ue = exUndo.filter(u => u.charId === qch.id).pop();
      if (ue) ue.after = JSON.stringify(qch.data);
      await Chars.save(qch);
    } else if (inj > 0 && ((q.hp && q.hp.max) || (TS.netp && q._pv))) out.push(...T.injure(q, inj, { noSave: true, gurps: true }));
    if (!out.length) continue;
    EL.push(`${q.name || 'Токен'}${direct ? '' : ` в ${yd} ярд.`} — ${out.join('; ')}`);
  }
  if (EL.length) {
    TS.sc.atkLog = [
      {
        id: recId(),
        t: hhmm(),
        who: t.name || ch.name,
        tgt: 'взрыв',
        lines: ['Взрыв: ' + EL.join('. ') + '.'],
        tok: g.id,
        dmg: 0,
        ex: exUndo,
      },
      ...(TS.sc.atkLog || []),
    ].slice(0, 12);
    save();
    panel();
    draw();
  }
}
