import { G$, reg } from './reg.js';
import { HTM, esc, Inv } from './util.js';
// GURPS и АвПП: занятые руки. В руках («надето» у предмета) считается: двуручное оружие — 2 руки, одноручное — 1, щит — 1 (рука щита может держать,
// но не использовать другое), баклер занимает руку целиком; лук и арбалет всегда в двух руках (одна держит, другая работает).
// Правила (Basic Set): с. 270 и 271, таблицы оружия: «†» — оружие требует двух рук; при СЛ не меньше 1,5 от указанной (с округлением вверх) его можно
// держать одной, но после атаки оно перестает быть готовым; при СЛ вдвое выше — одной рукой без штрафа. «‡» — две руки, после атаки не готово,
// если нет 1,5 СЛ. С. 382, «Ready Weapons»: одноручное оружие готово, если в руке; двуручное — если держишь обеими. Руки сверх двух — только Extra Arms (с. 53).
// Если рук не хватает, на листе предупреждение и подсказка: что снять; ничего не запрещается (правила предупреждают, но не мешают).
// VTT Workshop © Sardor Isakhodjaev

const TWO = /two[- ]?hand|двуруч|обеими рук/i;
const BOW = /bow|crossbow|лук|арбалет/i;
const BUCK = /buckler|баклер/i;
// «щит» в названии — только с начала слова: «Пулезащитные перчатки», «Защитный шлем» — не щиты (замечание автора 19.12.2026)
const SHIELD_NAME = /(^|[^а-яёa-z])(щит|баклер|ротунд)|shield|buckler|targe|pavis/i;
// надетый доспех (одежда, перчатки, обувь, шлем) рук не занимает, если у него нет защиты щита (DB)
const ARMOR_TAG = /Body Armor|Limb Armor|Headgear|Gloves|Footwear|Clothing/i;
const isWornArmor = e => (Array.isArray(e.dr) && e.dr.length) || e.kind === 'armor' || (e.tags || []).some(t => ARMOR_TAG.test(t));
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
// {total, arms, used:[{name, n, note}], over}
function handsOf(D, S) {
  const G = G$.GURPS4,
    C = G.calc(D),
    used = [];
  const inHands = (D.equip || []).filter(
    e => !e.disabled && !e.destroyed && !e.stored && Inv.carried(D.equip, e, 'equipped') && Inv.worn(D.equip, e)
  );
  for (const e of inHands) {
    const ws = e.weapons || [],
      isShield =
        Number(e.db) > 0 ||
        (e.tags || []).some(t => /shield/i.test(t)) ||
        (!isWornArmor(e) && SHIELD_NAME.test(`${e.name || ''} ${e.en || ''}`));
    if (isShield && !ws.length) {
      used.push({ name: nm(G, S, e), n: 1, note: BUCK.test(e.name || '') ? 'баклер занимает руку целиком' : 'рука щита' });
      continue;
    }
    // латные рукавицы, перчатки с шипами и т. п.: атака у доспеха есть, но он надет, а не в руке
    if (!ws.length || isWornArmor(e)) continue;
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
// значок и подсказка для шапки блока «Снаряжение»
function chip(D, S) {
  if (!D || !G$.GURPS4) return '';
  let h;
  try {
    h = handsOf(D, S);
  } catch (e) {
    return '';
  }
  if (!h.used.length) return '';
  const lines = h.used.map(u => `${u.name} — ${u.n} ${u.n === 1 ? 'рука' : 'руки'}${u.note ? ' (' + u.note + ')' : ''}`).join('; ');
  return HTM`<span class="hd-chip${h.over ? ' bad' : ''}" data-hands="${h.over ? 'over' : 'ok'}" data-tip="${esc(lines + '. Базовые правила: две руки; сверх — только «Дополнительные руки».')}">${h.over ? `Рук не хватает: в руках ${h.total} из ${h.arms}. Сними что-то из: ${esc(h.used.map(u => u.name).join(', '))}` : `Руки заняты: ${h.total} из ${h.arms}`}</span>`;
}
const Hands = { handsOf, chip, weaponHands };
reg({ Hands: () => Hands });
export { Hands };
