import { G$, reg, bus } from './reg.js';
import { TS } from './table-state.js';
import { Dice, rollAny } from './util.js';
import { actorOf } from './actor.js';
// Автоматика хода по состояниям (стол): продолжающийся урон, концентрация D&D, спасброски от смерти D&D.
// Формулу продолжающегося урона вводит ведущий в окне срока состояния (c.dmg, например «1d6», и c.dtype — вид урона):
// в правилах значений для горения, кровотечения и яда нет (они зависят от источника), поэтому без формулы остается заметка.
// Исключение из книги: GURPS, удушье — 1 ЕУ за секунду (Basic Set, с. 436), то есть 1 ЕУ в начале каждого хода.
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
// начало хода: продолжающийся урон (PF2 «продолжительный» — в конце хода)
function startOf(sc, t) {
  const A = actorOf(t);
  if (!A.h || TS.player) return;
  const out = [];
  for (const c of [...G$.Conds.get(A.h)]) {
    if (c.off || !G$.Conds.ongoing(c.id)) continue;
    if (A.eng === 'pf2e' && c.id === 'persistent') continue;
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
const Ongoing = { startOf, pf2End, deathSave };
export { Ongoing };
