import { G$ } from './reg.js';
import { Ammo, clone, uid } from './util.js';
import { Conds } from './conds.js';
// Перенос вещей между персонажами и общим инвентарем партии: сумка персонажа, «достать n штук», положить в общий,
// выдать из общего. Общие функции для стола ведущего и для запросов игроков по сети.

const qtyOf = x => Math.max(1, Number(x.qty) || 1);
// сумка персонажа: у Fate предметы в ch.items, у остальных — в ch.data.equip
const bagOf = ch => {
  const S = G$.Sys.now(ch.system),
    E = S && G$.Sys.eng(S);
  ch.data = ch.data || {};
  return E && E.fate ? (ch.items = ch.items || []) : (ch.data.equip = ch.data.equip || []);
};
// достать n штук предмета из сумки: возвращает копию для нового владельца, у старого остаток или ничего
function takeOut(bag, i, want) {
  const it = bag[i],
    have = qtyOf(it),
    n = Math.max(1, Math.min(have, Number(want) || 1)),
    copy = { ...clone(it), qty: n };
  // у получателя предмет лежит «с собой», не надет и вне контейнеров
  delete copy.inside;
  if ('worn' in copy) copy.worn = false;
  if ('id' in copy && !('uid' in copy)) copy.id = uid();
  if ('uid' in copy) copy.uid = uid();
  // боезапас: отданный магазин вынимается из оружия; отданное оружие уходит незаряженным
  delete copy.loaded;
  // патроны уходят вместе с магазином его остатком: у прежнего владельца их записей не остается
  if (it.mag) {
    copy.mag.cur = Ammo.sync(bag, it).mag.cur;
    delete copy.mag.box;
  }
  const gone = it.mag && n >= have ? Ammo.rounds(bag, it) : [];
  if (it.mag && n >= have)
    bag.forEach(x => {
      if (x.loaded === Ammo.id(it)) delete x.loaded;
    });
  if (n >= have) bag.splice(i, 1);
  else it.qty = have - n;
  gone.forEach(k => bag.splice(bag.indexOf(k), 1));
  // содержимое переданного контейнера остается у владельца россыпью
  bag.forEach(x => {
    if (x.inside && x.inside === (it.uid || it.id) && n >= have) delete x.inside;
  });
  return copy;
}
// предмет в сумку другого персонажа: той же системы — целиком, другой — по названию, количеству и цене
// (если движок умеет добавлять предмет); false — не получилось
async function putTo(ch, it, sys) {
  if (Conds.eng(sys) === Conds.eng(ch.system)) {
    const copy = clone(it);
    if ('id' in copy) copy.id = uid();
    if ('uid' in copy) copy.uid = uid();
    bagOf(ch).push(copy);
    return true;
  }
  const S = await G$.Sys.get(ch.system),
    E = G$.Sys.eng(S);
  if (!E || !E.addItem) return false;
  E.addItem(S, ch, { name: it.name, qty: qtyOf(it), price: Number(it.price || it.value) || 0 });
  return true;
}
// в общий инвентарь: одинаковые простые вещи складываются в одну запись
function stashPut(L, copy, sys, by) {
  const same = L.find(
    e =>
      e.sys === sys &&
      e.it.name === copy.name &&
      !e.it.mag &&
      !copy.mag &&
      JSON.stringify({ ...e.it, qty: 0, id: 0, uid: 0 }) === JSON.stringify({ ...copy, qty: 0, id: 0, uid: 0 })
  );
  if (same) same.it.qty = qtyOf(same.it) + copy.qty;
  else L.push({ it: copy, sys, by: by || '' });
}
// номер предмета в сумке по номеру и названию из запроса: если сумка успела поменяться — первый с тем же названием
function findIn(bag, i, name) {
  if (bag[i] && (!name || bag[i].name === name)) return i;
  return name ? bag.findIndex(x => x.name === name) : -1;
}
export { bagOf, takeOut, putTo, stashPut, findIn, qtyOf };
