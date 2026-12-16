import { G$, bus } from './reg.js';
import { TS } from './table-state.js';
import { actorOf } from './actor.js';
import { ok3, roll3d6, rollExpr } from './util.js';
import { Chars } from './data-io.js';
// Яд на оружии срабатывает сам при ударе (ответ автора 14.12.2026: «урон яда при ударе считать автоматически»).
// Только по тексту предмета (АвПП, «Снаряжение и зелья / Зелья и эликсиры»): «Яд ложится, только если хоть 1 единица урона прошла
// сквозь СП» — удар без травмы яд не тратит, отметка на оружии остается. Виды:
// • «Каждый удар, пробивший СП, — +1к tox; хватает на 10 ударов, но не дольше одного боя» (Быстродействующий) — бросок урона tox
//   через единый путь урона стола (T.injure), счетчик ударов на оружии (coat.left); кончились — отметка снимается;
// • «1 ЕЖ урона tox каждые 5 секунд, 4 раза; каждый раз бросок ЗД, успех — урона нет» (Смертельный) — состояние «Яд» у цели
//   с циклами по часам сцены (ongoing.js: интервал, число циклов, урон, бросок ЗД; pkeep — успех только без урона в этот раз);
// • остальное («Движение цели ×½ на 10 секунд; бросок ЗД отменяет», «−2 к броскам заклинаний…», заряды Нейтрализующего) —
//   бросок ЗД цели, при провале действие яда строкой в чат (срок и поправку ведет ведущий).
// «До конца боя» и «не дольше одного боя»: после боя (combatEnd) отметка снимается у всех персонажей сцены.
// Урон яда и записи — в журнал атаки (L), отмена атаки возвращает цель как было.
// VTT Workshop © Sardor Isakhodjaev

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const dice = s =>
  String(s || '')
    .replace(/(\d)к/g, '$1d6')
    .replace(/−/g, '-');
// ЗД цели: персонаж — по листу, статист — поле «ЗД цели» (ht), без него 10
const htOf = A => {
  if (A.ch && G$.GURPS4)
    try {
      return G$.GURPS4.calc(A.ch.data).ht;
    } catch (e) {
      /* лист не посчитался */
    }
  return num(A.t && A.t.ht) || 10;
};
// разбор текста яда: { kind: 'hit' | 'cycle' | 'save', ... }
function poisonOf(rule) {
  const t = String(rule || '');
  let m = t.match(/удар, пробивший СП, — \+(\d+к(?:[+−-]\d+)?) tox/i);
  if (m) return { kind: 'hit', dmg: dice(m[1]) };
  m = t.match(/(\d+) ЕЖ урона tox каждые (\d+) секунд[а-я]*, (\d+) (раза?); каждый раз бросок ЗД/i);
  if (m) return { kind: 'cycle', dmg: m[1], sec: num(m[2]), n: num(m[3]), times: m[4] };
  m = t.match(/пробивший СП:\s*([^]*?)(?:\.\s*Яд ложится|$)/i);
  if (m && /бросок ЗД|ЗД —/i.test(m[1])) return { kind: 'save', text: m[1].trim() };
  return null;
}
// удар прошел защиту и нанес травму (attack-hurt.js: attackLanded, dmg — травма после СП)
bus.on('attackLanded', e => {
  if (!e || !e.a || e.a.kind !== 'gurps' || !(num(e.dmg) > 0) || e.a.eqi == null || !e.att || !e.tgt) return;
  const A = actorOf(e.att),
    ch = A.ch,
    w = ch && (ch.data.equip || [])[e.a.eqi],
    co = w && w.coat;
  if (!co || !co.poison) return;
  const P = poisonOf(co.rule);
  if (!P) return;
  const L = e.L || [],
    G = actorOf(e.tgt),
    K = G$.Table && G$.Table.kit,
    nm = e.tgt.name || 'Цель';
  if (P.kind === 'hit') {
    let v = 0,
      seen = '';
    try {
      const R = rollExpr(P.dmg);
      v = Math.max(0, Math.round(num(R.total)));
      seen = R.parts
        .filter(p => p.r)
        .flatMap(p => p.r)
        .join('+');
    } catch (er) {
      v = 0;
    }
    L.push(`Яд «${co.name}»: ${P.dmg.replace('d6', 'к')}${seen ? ` (${seen})` : ''} = ${v} урона ядом, СП против яда не действует.`);
    if (v && K && K.injure) L.push(...K.injure(e.tgt, v, { gurps: true, noSave: true, noShock: false }));
    if (co.left) {
      co.left -= 1;
      if (co.left <= 0) {
        delete w.coat;
        L.push(`${ch.name}: яд на «${w.name}» кончился.`);
      } else
        L.push(`${ch.name}: яда на «${w.name}» хватит еще на ${co.left} ${co.left === 1 ? 'удар' : co.left < 5 ? 'удара' : 'ударов'}.`);
    }
  } else if (P.kind === 'cycle') {
    if (G$.Conds && G.h) {
      const C = G$.Conds,
        had = C.get(G.h).find(c => c.id === 'poisoned' && !c.off);
      if (!had) C.add('gurps4', G.h, 'poisoned');
      const c = C.get(G.h).find(x => x.id === 'poisoned');
      if (c) {
        // интервал — минуты сцены (раунд GURPS — секунда); следующий цикл — через интервал от этого удара
        Object.assign(c, { pint: P.sec / 60, pcyc: P.n, pres: '0', pkeep: 1, dmg: P.dmg, dtype: 'tox', src: co.name });
        c.pnext = num(TS.sc && TS.sc.wmin) + P.sec / 60;
      }
      L.push(
        `Яд «${co.name}»: ${nm} отравлен — ${P.dmg} ЕЖ урона ядом каждые ${P.sec} секунд, ${P.n} ${P.times}; каждый раз бросок ЗД, успех — урона нет${had ? ' (яд обновлен)' : ''}.`
      );
    }
  } else {
    const tg = htOf(G),
      r = roll3d6(),
      ok = ok3(r, tg);
    L.push(
      `Яд «${co.name}»: ${nm}, бросок ЗД 3d6 = ${r} против ${tg} — ${ok ? 'устоял' : 'не устоял: ' + P.text.replace(/;?\s*бросок ЗД[^.;]*/i, '')}.`
    );
  }
  Chars.save(ch, 'coat');
});
// конец боя: яд «до конца боя» и «не дольше одного боя» стирается
bus.on('combatEnd', e => {
  const sc = (e && e.sc) || TS.sc;
  if (!sc || TS.player || TS.netp) return;
  const seen = new Set();
  for (const t of sc.tokens || []) {
    const A = actorOf(t);
    if (!A.ch || seen.has(A.ch.id)) continue;
    seen.add(A.ch.id);
    const W = (A.ch.data.equip || []).filter(w => w.coat && /боя/i.test(String(w.coat.rule || '')));
    if (!W.length) continue;
    W.forEach(w => delete w.coat);
    if (G$.Chat)
      G$.Chat.add({
        kind: 'sys',
        who: A.ch.name,
        text: `${A.ch.name}: бой окончен — яд стерся (${W.map(w => '«' + w.name + '»').join(', ')}).`,
        vis: 'open',
      });
    Chars.save(A.ch, 'coat');
  }
});
export { poisonOf };
