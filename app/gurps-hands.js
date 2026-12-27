import { G$, bus, reg } from './reg.js';
import { Inv, toast } from './util.js';
import { Kind } from './item-kind.js';
import { Chars } from './data-io.js';
// GURPS и АвПП: что в руках. Решение автора 27.12.2026: носить в слотах можно и ближнее, и дальнобойное оружие — руки этому не
// мешают; что сейчас в руках, решает атака: каким оружием атаковал, то и держишь (data.inHand). Все носимое оружие (надетое и то,
// что при себе не в сумке) остается в «Атаках»; парировать и блокировать можно надетым или тем, что в руках.
// Руки считаются при атаке: двуручное оружие — 2, одноручное — 1, надетый щит — 1; лук и арбалет всегда в двух руках.
// Правила (Basic Set): с. 270 и 271, таблицы оружия: «†» — оружие требует двух рук; при СЛ не меньше 1,5 от указанной (с округлением вверх) его можно
// держать одной, но после атаки оно перестает быть готовым; при СЛ вдвое выше — одной рукой без штрафа. «‡» — две руки, после атаки не готово,
// если нет 1,5 СЛ. С. 382, «Ready Weapons»: одноручное оружие готово, если в руке; двуручное — если держишь обеими. Руки сверх двух — только Extra Arms (с. 53).
// Если рук не хватает, при атаке сообщение, что снять; ничего не запрещается (правила предупреждают, но не мешают).
// VTT Workshop © Sardor Isakhodjaev

const TWO = /two[- ]?hand|двуруч|обеими рук/i;
const BOW = /bow|crossbow|лук|арбалет/i;
const BUCK = /buckler|баклер/i;
const nm = (G, S, e) => (G.ruName && S ? G.ruName(S, 'e', e) : '') || e.name || 'предмет';

// сколько рук нужно оружию; ready=false — после атаки не готово (одной рукой при СЛ 1,5×)
function weaponHands(w, st) {
  const s = String((w && w.strength) || ''),
    n = Number((s.match(/\d+/) || [])[0]) || 0,
    two = /[†‡]/.test(s) || TWO.test(String(w.usage || '')),
    bow = BOW.test(String(w.usage || '') + ' ' + String(w.name || '') + ' ' + String((w.defaults || []).map(x => x.name).join(' ')));
  if (bow) return { n: 2, note: 'лук, арбалет: одна рука держит, другая работает' };
  if (!two) return { n: 1, note: '' };
  if (n && st >= n * 2) return { n: 1, note: 'СЛ вдвое выше: одна рука без штрафа' };
  if (n && st >= Math.ceil(n * 1.5)) return { n: 1, note: 'одной рукой, но после атаки не готово (с. 270)' };
  return { n: 2, note: '' };
}
const on = (L, e) => !e.disabled && !e.destroyed && !e.stored && Inv.carried(L, e, 'equipped'),
  isShield = e => Kind.shield(e, G$.GURPS4 && G$.GURPS4.eqx ? G$.GURPS4.eqx(e) : e),
  inHand = (d, e) => !!d.inHand && Inv.id(e) === d.inHand;
// чем можно парировать и блокировать: надето или осталось в руках после атаки
const held = (d, e) => Inv.worn(d.equip, e) || inHand(d, e);
// оружие для списка атак: надетое и носимое при себе. Не надетый щит, доспех с ударом (латные рукавицы) и то, что в сумке, —
// нет; одинаковое не надетое — одной строкой
function strikers(d) {
  const L = d.equip || [],
    A = L.filter(e => on(L, e) && (Inv.worn(L, e) || (!Inv.inBox(L, e) && !Kind.worn(e) && !isShield(e)))),
    seen = new Set(A.filter(e => Inv.worn(L, e)).map(e => e.name));
  return A.filter(e => Inv.worn(L, e) || (!seen.has(e.name) && seen.add(e.name)));
}
// {total, arms, used:[{name, n, note}], over}: оружие последней атаки и надетые щиты
function handsOf(D, S) {
  const G = G$.GURPS4,
    C = G.calc(D),
    used = [];
  const inHands = (D.equip || []).filter(e => on(D.equip, e) && (inHand(D, e) || (Inv.worn(D.equip, e) && isShield(e))));
  for (const e of inHands) {
    const ws = e.weapons || [];
    if (isShield(e) && (!ws.length || !inHand(D, e))) {
      used.push({ name: nm(G, S, e), n: 1, note: BUCK.test(e.name || '') ? 'баклер занимает руку целиком' : 'рука щита' });
      continue;
    }
    // латные рукавицы, перчатки с шипами и т. п.: атака у доспеха есть, но он надет, а не в руке
    if (!ws.length || Kind.worn(e)) continue;
    // предмет с несколькими режимами (одной или двумя руками): берется меньшее — как удобнее
    const opts = ws.map(w => weaponHands({ ...w, name: e.name }, C.st));
    const best = opts.reduce((a, b) => (b.n < a.n ? b : a), opts[0]);
    used.push({ name: nm(G, S, e), n: best.n, note: best.note });
  }
  const extra = (D.traits || [])
    .filter(t => /extra arms?|дополнительные руки/i.test(`${t.en || ''} ${t.name || ''}`) && !t.disabled)
    .reduce((s, t) => s + (Number(t.levels) || 1), 0);
  // искалеченная или отсутствующая рука или кисть не держит (Basic Set, с. 147, 421; gurps-limbs.js, вместе с чертами One Arm и One Hand)
  const arms = Math.max(0, 2 + extra - (G$.Limbs ? G$.Limbs.armsOut(D) : 0)),
    total = used.reduce((s, u) => s + u.n, 0);
  return { used, total, arms, over: total > arms, free: Math.max(0, arms - total) };
}
// атака оружием w (вещь или ее название): оно теперь в руках; рук не хватает — сказать один раз, при смене оружия
function take(ch, w) {
  const d = ch && ch.data,
    e = typeof w === 'string' ? ((d && d.equip) || []).find(x => x.name === w || x.ru === w) : w;
  if (!e || !(d.equip || []).includes(e) || inHand(d, e)) return;
  d.inHand = Inv.id(e);
  Chars.commit(ch, 'hand');
  const S = G$.Sys && G$.Sys.now ? G$.Sys.now(ch.system) : null,
    h = handsOf(d, S);
  if (h.over) toast(`Рук не хватает: ${h.used.map(u => `${u.name} — ${u.n}`).join(', ')}, а рук ${h.arms}`, 'bad');
}
// бросок атаки с листа, мини-листа и быстрых бросков; удар со стола зовет take сам (attack.js)
bus.on('preRoll', c => {
  const sp = c.spec || {};
  if (sp.kind !== 'gurps' || !sp.wpn || !sp.cid || !(sp.tags || []).some(t => /atk$/.test(t))) return;
  const st = G$.state,
    T = G$.Table && G$.Table.now ? G$.Table.now() : null,
    ch = st && st.char && st.char.id === sp.cid ? st.char : T && T.chars ? T.chars[sp.cid] : null;
  take(ch, sp.wpn);
});
const Hands = { handsOf, weaponHands, strikers, held, inHand, take };
reg({ Hands: () => Hands });
export { Hands };
