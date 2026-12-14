import { Inv } from './util.js';
// GURPS и АвПП: надеть и снять броню по частям тела. Общее для куклы брони в блоке «Снаряжение» (sheet-gurps-equip.js, sheet-gurps.js)
// и вида листа «Инвентарь» (sheet-gurps-inv.js). Пишет только прежние поля предмета: worn («надето или в руках»),
// equipped («с собой»), stored и inside (в каком контейнере лежит).
// VTT Workshop © Sardor Isakhodjaev

// части тела, которые закрывает предмет (СП из записи GCS или своей правки)
const locsOf = (G, x) => new Set((G.eqx(x).dr || []).flatMap(z => z.loc || []));
// закрывает ли предмет хотя бы одну из частей тела P; loc 'all' («все тело», как в движке) закрывает любую
const covers = (G, x, P) => (G.eqx(x).dr || []).some(z => (z.loc || []).includes('all') || P.some(gl => (z.loc || []).includes(gl)));
// надетая броня: с СП, с собой и надета
const wornArmor = (G, L) => L.filter(x => G.eqx(x).dr && Inv.carried(L, x, 'equipped') && Inv.worn(L, x));
// взять предмет в руки или на себя: с собой, не на хранении; из сброшенного контейнера он вынимается
function takeOut(L, x) {
  x.equipped = true;
  delete x.stored;
  const p = Inv.parent(L, x);
  if (p && !Inv.carried(L, p, 'equipped')) x.inside = '';
}
// надеть броню: снимается то, что закрывает только места нового предмета (бронекостюм поверх жилета остается)
function wear(G, L, x) {
  const mine = locsOf(G, x);
  L.filter(y => y !== x && Inv.worn(L, y) && Inv.carried(L, y, 'equipped') && G.eqx(y).dr).forEach(y => {
    const l = [...locsOf(G, y)];
    if (l.length && l.every(g => mine.has(g) || mine.has('all'))) y.worn = false;
  });
  x.worn = true;
  takeOut(L, x);
}
const Wear = { locsOf, covers, wornArmor, takeOut, wear };
export { Wear };
