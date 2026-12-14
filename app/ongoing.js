import { G$, reg, bus } from './reg.js';
import { TS } from './table-state.js';
import { Dice, rollAny, roll3d6, ok3, crit3, cfail3 } from './util.js';
import { actorOf } from './actor.js';
// Автоматика хода по состояниям (стол): продолжающийся урон, концентрация D&D, спасброски от смерти D&D.
// Формулу продолжающегося урона вводит ведущий в окне срока состояния (c.dmg, например «1d6», и c.dtype — вид урона):
// без формулы остается заметка. Из книги GURPS: горение 1d−4 и 1d−1 (Basic Set, с. 434), удушье — 1 ЕУ за секунду (с. 436),
// то есть в начале каждого хода; кровотечение (с. 420) и яд с циклом (с. 437–439) — по часам сцены, см. gurpsClock.
// PF2: продолжительный урон — в конце хода, затем чистая проверка КС 15 (turn.js). D&D: концентрация — SRD 5.2,
// спасбросок Телосложения при уроне, КС — 10 или половина урона (что больше), не выше 30; нулевые хиты и недееспособность
// ее прерывают; на нуле хитов — спасбросок от смерти в начале хода, урон на нуле — провал (крит — два, считает движок).
// VTT Workshop © Sardor Isakhodjaev
reg({ Ongoing: () => Ongoing });
const kit = () => (G$.Table && G$.Table.kit) || null;
const say = (t, who, text) => {
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who, text, vis: t.charId && !t.hidden ? 'open' : 'gm' });
};
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
// бросок урона состояния по формуле; 0 — формулы нет или она не бросилась
function rollDmg(t, c, title) {
  const ex = String(c.dmg || '').trim();
  if (!ex) return 0;
  let v = 0;
  try {
    v = num(rollAny({ kind: 'expr', expr: ex.replace(/[кК]/g, 'd'), title, who: t.name || '' }));
  } catch (e) {
    v = 0;
  }
  return Math.max(0, Math.round(v));
}
// урон по состоянию через единый путь; возвращает строку для чата или ''
function applyOne(t, c, opt = {}) {
  const K = kit();
  if (!K || !K.injure) return '';
  const A = actorOf(t),
    nm = G$.Conds.def(A.eng, c.id).name;
  // формулы урона в ход из книги (горение GURPS: 1d−4 и 1d−1, Basic Set, с. 434), если ведущий своей не вписал
  if (!c.dmg && A.eng === 'gurps4') {
    const f = G$.Conds.def(A.eng, c.id).fx || {};
    if (f.dmg) c = { ...c, dmg: f.dmg, dtype: c.dtype || f.dtype || '' };
  }
  let n = rollDmg(t, c, `${nm}: ${t.name || 'Токен'}`),
    o = { gurps: A.eng === 'gurps4' };
  if (!n && opt.fp1 && A.eng === 'gurps4' && c.id === 'suffocating') {
    // удушье GURPS: 1 ЕУ за секунду; у статиста ЕУ нет — только напоминание
    if (!A.ch) return `${nm}: теряет 1 ЕУ (у статиста ЕУ не ведутся)`;
    n = 1;
    o = { track: 'fp', noShock: true };
  }
  if (!n) return '';
  const L = K.injure(t, n, o),
    ty = c.dtype ? ` (${c.dtype})` : '';
  return `${nm}: ${o.track === 'fp' ? 'потеря ' + n + ' ЕУ' : 'урон ' + n + ty}${L.length ? '\n' + L.join('\n') : ''}`;
}
// GURPS: кровотечение без своей формулы и яд с заданным циклом идут по часам сцены (gurpsClock ниже), а не каждый ход
const byClock = (A, c) => A.eng === 'gurps4' && ((c.id === 'bleeding' && !c.dmg) || (c.id === 'poisoned' && Number(c.pint) > 0));
// начало хода: продолжающийся урон (PF2 «продолжительный» — в конце хода)
function startOf(sc, t) {
  const A = actorOf(t);
  if (!A.h || TS.player) return;
  const out = [];
  for (const c of [...G$.Conds.get(A.h)]) {
    if (c.off || !G$.Conds.ongoing(c.id)) continue;
    if (A.eng === 'pf2e' && c.id === 'persistent') continue;
    if (byClock(A, c)) continue;
    const s = applyOne(t, c, { fp1: true });
    if (s) out.push(s);
  }
  if (out.length) say(t, 'Начало хода: ' + (t.name || 'Токен'), out.join('\n'));
  deathSave(sc, t);
}
// конец хода PF2: урон продолжительного состояния; потом turn.js делает чистую проверку КС 15. Возвращает строку для чата
function pf2End(t) {
  const A = actorOf(t),
    c = G$.Conds.get(A.h).find(x => x.id === 'persistent' && !x.off);
  if (!c || !c.dmg) return '';
  return applyOne(t, c);
}
// ---------- GURPS: кровотечение и яд по часам сцены (как продолжительный урон PF2 в Foundry: данные урона на состоянии,
// бросок в свой срок, сообщение в чат от носителя, проверка, снимающая состояние) ----------
// Часы — минуты сцены sc.wmin: раунд GURPS — 1 секунда (turn.js), пропуск времени двигает их сразу на много минут.
// Кровотечение (Basic Set, с. 420, необязательное правило): в конце каждой минуты после раны бросок ЗД, −1 за каждые 5 потерянных ЕЖ;
// провал — −1 ЕЖ, критический провал — −3 ЕЖ, критический успех — кровь остановилась, обычный успех — в эту минуту без потерь;
// три минуты подряд без потерь — остановилась. Иначе — Первая помощь (с. 424), состояние снимается вручную.
// Яд (с. 437–439): у каждого яда свои задержка, бросок ЗД на сопротивление, урон и циклы — их вписывает ведущий в окне срока:
// c.pdel — задержка, c.pint — интервал цикла (минуты сцены), c.pcyc — циклов осталось (пусто — пока не снимут), c.pres — поправка
// броска ЗД (пусто — яд без броска), c.dmg и c.dtype — урон цикла (вид «ЕУ» — усталость). СП против яда не действует.
// Каждый цикл: бросок ЗД с поправкой (успех — яд сброшен), провал или яд без броска — урон цикла; после последнего цикла яд кончился.
const EPS = 1e-6;
const isFP = s => /ЕУ|fatigue|^fp$|усталост/i.test(String(s || ''));
// ЗД носителя: у персонажа — по листу, у статиста — поле «ЗД цели» (ht), по умолчанию 10
const htOf = A => {
  if (A.ch && G$.GURPS4)
    try {
      return G$.GURPS4.calc(A.ch.data).ht;
    } catch (e) {
      /* лист не посчитался: ниже — по умолчанию */
    }
  return num(A.t && A.t.ht) || 10;
};
function bleedMinute(t, A, c) {
  const hp = A.hp(),
    lost = hp ? Math.max(0, hp.max - hp.cur) : 0,
    pen = Math.floor(lost / 5),
    tg = htOf(A) - pen,
    r = roll3d6(),
    head = `Кровотечение: ЗД ${tg}${pen ? ` (−${pen} за ${lost} потерянных ЕЖ)` : ''}, 3d6 = ${r}`;
  if (crit3(r, tg)) {
    G$.Conds.remove(A.h, 'bleeding');
    return { s: `${head} — критический успех, кровь остановилась`, end: true };
  }
  if (ok3(r, tg)) {
    c.dry = (Number(c.dry) || 0) + 1;
    if (c.dry >= 3) {
      G$.Conds.remove(A.h, 'bleeding');
      return { s: `${head} — без потерь третью минуту подряд, кровь остановилась`, end: true };
    }
    return { s: `${head} — в эту минуту без потерь (подряд: ${c.dry} из 3)` };
  }
  c.dry = 0;
  const n = cfail3(r, tg) ? 3 : 1,
    K = kit(),
    L = K && K.injure ? K.injure(t, n, { gurps: true, noSave: true }) : [];
  return { s: `${head} — ${n === 3 ? 'критический провал, ' : 'провал, '}−${n} ЕЖ${L.length ? '\n' + L.join('\n') : ''}`, hurt: true };
}
function poisonCycle(t, A, c) {
  const res = c.pres !== undefined && c.pres !== null && String(c.pres).trim() !== '',
    out = [];
  if (res) {
    const tg = htOf(A) + num(c.pres),
      r = roll3d6();
    // pkeep — яд АвПП «каждый раз бросок ЗД, успех — урона нет» (coat-hit.js): успех только отменяет урон этого цикла
    if (ok3(r, tg) && c.pkeep) {
      out.push(`Яд: ЗД ${tg}, 3d6 = ${r} — устоял, в этот раз урона нет`);
      const end = cycleLeft(A, c, out);
      return { s: out.join(', '), end };
    }
    if (ok3(r, tg)) {
      G$.Conds.remove(A.h, 'poisoned');
      return {
        s: `Яд: ЗД${num(c.pres) ? (num(c.pres) > 0 ? '+' : '') + num(c.pres) : ''} = ${tg}, 3d6 = ${r} — сопротивился, яд сброшен`,
        end: true,
      };
    }
    out.push(`Яд: ЗД ${tg}, 3d6 = ${r} — не сопротивился`);
  } else out.push('Яд: цикл без броска сопротивления');
  let hurt = false;
  if (String(c.dmg || '').trim()) {
    const fp = isFP(c.dtype),
      n = rollDmg(t, c, `Яд: ${t.name || 'Токен'}`),
      K = kit();
    if (n && K && K.injure) {
      if (fp && !A.ch) out.push(`теряет ${n} ЕУ (у статиста ЕУ не ведутся)`);
      else {
        const L = K.injure(t, n, fp ? { track: 'fp', noShock: true, noSave: true } : { gurps: true, noSave: true });
        out.push(
          `${fp ? 'потеря ' + n + ' ЕУ' : 'урон ' + n + (c.dtype ? ' (' + c.dtype + ')' : '')}${L.length ? '\n' + L.join('\n') : ''}`
        );
        hurt = true;
      }
    }
  } else out.push('урона в цикле не вписано — симптомы по описанию яда');
  const end = cycleLeft(A, c, out);
  return { s: out.join(', '), hurt, end };
}
// цикл яда прошел: счетчик циклов вниз, последний — состояние снимается; true — яд кончился
function cycleLeft(A, c, out) {
  if (!(Number(c.pcyc) > 0)) return false;
  c.pcyc = Number(c.pcyc) - 1;
  if (c.pcyc) {
    out.push(`осталось циклов: ${c.pcyc}`);
    return false;
  }
  G$.Conds.remove(A.h, 'poisoned');
  out.push('последний цикл — действие яда закончилось');
  return true;
}
// одна проверка сейчас (команды /bleed и /poison): не ждет часов сцены
// проверки по кнопке из чата или команде /bleed и /poison: все накопленные (c.due) или одна сейчас; skip — пропустить накопленные
const CN = { bleeding: ['Кровотечение', 'bleed'], poisoned: ['Яд', 'poison'] };
function gurpsNow(t, id, skip) {
  const A = actorOf(t);
  if (!A.h || A.eng !== 'gurps4') return '';
  const c = G$.Conds.get(A.h).find(x => x.id === id && !x.off);
  if (!c) return '';
  const n = Math.max(1, Math.min(1440, Number(c.due) || 0));
  c.due = 0;
  if (skip) {
    const s = `${CN[id][0]}: проверка пропущена ведущим`;
    finish(t, A, [s]);
    return s;
  }
  const lines = [];
  for (let k = 0; k < n; k++) {
    const r = id === 'bleeding' ? bleedMinute(t, A, c) : poisonCycle(t, A, c);
    // много минут подряд: без потерь не перечисляются, только первая, раны и итог
    if (r.hurt || r.end || k === 0 || n <= 3) lines.push(r.s);
    if (r.end) break;
  }
  finish(t, A, lines);
  return lines.join('\n');
}
function finish(t, A, lines, btns) {
  if (!lines.length) return;
  A.save();
  if (G$.Chat)
    G$.Chat.add({
      kind: 'sys',
      who: A.name,
      text: lines.join('\n'),
      vis: t.charId && !t.hidden ? 'open' : 'gm',
      ...(btns ? { btns } : {}),
    });
  const K = kit();
  if (K) {
    if (K.save) K.save();
    if (K.panel) K.panel();
    if (K.draw) K.draw();
  }
}
// часы сцены сдвинулись (turn.js, timePassAll): подошедшие минуты кровотечения и циклы яда копятся (c.due, не больше суток),
// в чат — запись от носителя с кнопками «Бросок ЗД» и «Пропустить» (как продолжительный урон PF2 в Foundry)
function gurpsClock(sc, now) {
  if (!sc || TS.player || TS.netp) return;
  const seen = new Set();
  for (const t of sc.tokens) {
    const A = actorOf(t);
    if (!A.h || A.eng !== 'gurps4' || seen.has(A.h)) continue;
    seen.add(A.h);
    const lines = [],
      btns = [];
    for (const c of G$.Conds.get(A.h)) {
      if (c.off || !byClock(A, c)) continue;
      let add = 0;
      if (c.id === 'bleeding') {
        if (!Number.isFinite(c.at)) c.at = now;
        while (now - c.at >= 1 - EPS && add < 1440) ((c.at += 1), add++);
      } else {
        const step = Number(c.pint);
        if (!Number.isFinite(c.pnext)) c.pnext = now + step;
        while (now - c.pnext >= -EPS && add < 1440) ((c.pnext += step), add++);
      }
      if (!add) continue;
      c.due = Math.min(1440, (Number(c.due) || 0) + add);
      const [nm, cmd] = CN[c.id];
      lines.push(
        c.id === 'bleeding'
          ? `Кровотечение: прошла минута — бросок ЗД (с. 420)${c.due > 1 ? `, проверок накопилось: ${c.due}` : ''}`
          : `Яд: подошел цикл — ${c.pres !== undefined && c.pres !== null && String(c.pres).trim() !== '' ? 'бросок ЗД на сопротивление' : 'урон цикла'} (с. 438)${c.due > 1 ? `, циклов накопилось: ${c.due}` : ''}`
      );
      btns.push({ label: `${nm}: бросок ЗД`, cmd: `/${cmd} id:${t.id}` }, { label: `${nm}: пропустить`, cmd: `/${cmd} skip id:${t.id}` });
    }
    if (lines.length) finish(t, A, lines, btns);
  }
}
// новое состояние: часы кровотечения и яда идут с этой минуты сцены
bus.on('condAdd', e => {
  if (!e || !e.h || !['bleeding', 'poisoned'].includes(e.id) || e.eng !== 'gurps4') return;
  const c = G$.Conds.get(e.h).find(x => x.id === e.id),
    now = num(TS.sc && TS.sc.wmin);
  if (!c) return;
  if (e.id === 'bleeding' && !Number.isFinite(c.at)) c.at = now;
});
// ---------- D&D: нулевые хиты и спасброски от смерти ----------
const ensure = (A, id) => {
  if (!A.has(id)) G$.Conds.add(A.eng, A.h, id);
};
function deathSave(sc, t) {
  const A = actorOf(t);
  if (!A.ch || A.ch.system !== 'dnd2024') return;
  const hp = A.hp();
  if (!hp || hp.cur > 0) return;
  const D = A.ch.data,
    dd = (D.death = D.death || { s: 0, f: 0 });
  if ((dd.f || 0) >= 3) return markDead(A);
  if ((dd.s || 0) >= 3) return; // стабилен: больше не бросает, пока не вылечат
  ensure(A, 'unconscious');
  const f = G$.Conds.dnd(D, 'save', ''),
    name = A.name;
  const tot = num(
    rollAny({
      kind: 'd20',
      title: 'Спасбросок от смерти: ' + name,
      who: name,
      mod: f.mod,
      adv: f.adv,
      detail: '10 и выше — успех, ниже — провал; 1 — два провала; 20 — 1 хит. ' + (f.why.length ? 'Состояния: ' + f.why.join(', ') : ''),
      tags: ['save'],
      sys: 'dnd2024',
    })
  );
  let nat = 0;
  try {
    const p0 = Dice.cur.res.parts[0];
    nat = p0.keep.map(i => p0.r[i])[0];
  } catch (e) {
    nat = 0;
  }
  let msg;
  if (nat === 20) {
    const S = G$.Sys.now(A.ch.system),
      E = S && G$.Sys.eng(S);
    if (E && E.hurt) E.hurt(S, D, -1);
    G$.Conds.remove(D, 'unconscious');
    msg = 'Натуральная 20: 1 хит, приходит в себя';
  } else {
    if (nat === 1) dd.f = Math.min(3, (dd.f || 0) + 2);
    else if (tot >= 10) dd.s = Math.min(3, (dd.s || 0) + 1);
    else dd.f = Math.min(3, (dd.f || 0) + 1);
    msg = `${nat === 1 ? 'Натуральная 1: два провала' : tot >= 10 ? 'Успех' : 'Провал'} (${tot}); успехов ${dd.s || 0}, провалов ${dd.f || 0}`;
    if (dd.f >= 3) {
      markDead(A);
      msg += ' — погибает';
    } else if (dd.s >= 3) msg += ' — стабилен';
  }
  A.save();
  say(t, 'Спасбросок от смерти: ' + name, msg);
  const K = kit();
  if (K) {
    if (K.save) K.save();
    if (K.draw) K.draw();
  }
}
function markDead(A) {
  if (!A.has('dead')) G$.Conds.add(A.eng, A.h, 'dead');
  ensure(A, 'unconscious');
  A.save();
}
// ---------- события урона ----------
const before = new WeakMap();
bus.on('preDamage', ev => {
  const t = ev && ev.t,
    A = t ? actorOf(t) : null;
  if (A && A.ch && A.ch.system === 'dnd2024')
    before.set(t, { f: (A.ch.data.death || {}).f || 0, s: (A.ch.data.death || {}).s || 0, hp: (A.hp() || {}).cur });
});
bus.on('damage', ev => {
  if (!ev || !ev.t || TS.player || TS.netp) return;
  const t = ev.t,
    A = actorOf(t);
  if (!A.h || A.eng !== 'dnd2024') return;
  const hp = A.hp();
  // 0 хитов: без сознания; урон на нуле — провал спасброска от смерти (считает движок), здесь — состояние и сообщение
  if (A.ch && hp && hp.cur <= 0) {
    const b = before.get(t) || {},
      dd = A.ch.data.death || {};
    ensure(A, 'unconscious');
    // был стабилен — урон снимает стабильность, спасброски от смерти заново (счет начат сначала)
    if (b.hp != null && b.hp <= 0 && ((dd.f || 0) > (b.f || 0) || ((b.s || 0) >= 3 && (dd.s || 0) < 3)))
      say(t, t.name || 'Токен', `Урон на нуле хитов — провал спасброска от смерти: провалов ${dd.f} из 3${dd.f >= 3 ? ' — погибает' : ''}`);
    if ((dd.f || 0) >= 3) markDead(A);
    else A.save();
  }
  if (!A.has('concentration')) return;
  // концентрация: на нуле хитов или при недееспособности она прерывается без броска
  if (hp && hp.cur <= 0) return breakConc(t, A, 'хиты на нуле — концентрация прервана');
  // SRD 5.2.1: недееспособность входит в Paralyzed, Petrified, Stunned и Unconscious
  if (['incapacitated', 'unconscious', 'paralyzed', 'petrified', 'stunned'].some(id => A.has(id)))
    return breakConc(t, A, 'недееспособен — концентрация прервана');
  const dc = Math.min(30, Math.max(10, Math.floor(num(ev.inj) / 2))),
    f = G$.Conds.dnd(A.h, 'save', 'con');
  let mod = 0,
    note = '';
  if (A.ch) {
    try {
      const S = G$.Sys.now(A.ch.system),
        E = S && G$.Sys.eng(S),
        r = E && E.checks ? E.checks(S, A.ch.data).find(x => /Телосложение|Constitution/i.test(x.name) && /Спас|Save/i.test(x.name)) : null;
      mod = r ? num(r.v) : 0;
    } catch (e) {
      mod = 0;
    }
  } else note = ' (у статиста нет Телосложения — без модификатора)';
  if (f.fail) return breakConc(t, A, `автоматически проваливает спасбросок Телосложения (КС ${dc}) — концентрация потеряна`);
  const tot = num(
    rollAny({
      kind: 'd20',
      title: `Концентрация (КС ${dc}): ${A.name}`,
      who: A.name,
      mod: mod + f.mod,
      adv: f.adv,
      detail: `Спасбросок Телосложения, КС ${dc} (10 или половина урона ${ev.inj}, что больше, не выше 30).${note}`,
      tags: ['save'],
      sys: 'dnd2024',
    })
  );
  if (tot >= dc) say(t, A.name, `Концентрация удержана: ${tot} против КС ${dc}`);
  else breakConc(t, A, `концентрация потеряна: ${tot} против КС ${dc}`);
});
function breakConc(t, A, why) {
  G$.Conds.remove(A.h, 'concentration');
  A.save();
  say(t, A.name, why.charAt(0).toUpperCase() + why.slice(1));
  const K = kit();
  if (K) {
    if (K.save) K.save();
    if (K.draw) K.draw();
  }
}
const Ongoing = { startOf, pf2End, deathSave, gurpsClock, gurpsNow };
export { Ongoing };
