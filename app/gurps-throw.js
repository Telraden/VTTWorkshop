// Гранаты, бомбы и динамит инженерии АвПП — и расходник, и атака (ответ автора 14.12.2026: «расходники и атаки»).
// В данных АвПП у них нет строки оружия, только текст: «Бросок (Метание, по умолчанию ЛВ −3), фитиль 3 секунды: 5к
// раздробляющего урона взрывом» или «Бросок, взрыв через 2 секунды: 4к [1к] раздробляющего урона взрывом … Граната, B277».
// Строка атаки собирается из этого текста и книги: урон — из текста («Nк», «Nк×M», осколки «[Mк]» — режущий, B414); бросок —
// Метание или ЛВ −3 (Basic Set, с. 355–356: предмет с ладонь — навык Метание), у гранат по таблице B277 еще Сбрасывание −4;
// дальность — 3,5 × СЛ ярдов («Assume distance is 3.5×ST yards for all standard hand grenades», с. 356).
// Сама вещь — свой снаряд: бросок тратит одну штуку (util-ammo.js loose), при 0 атаки нет (engine-gurps.js weapons).
// «Гоблинский саперный заряд» («взрыв вокруг себя») не бросается — строки атаки у него нет.
// VTT Workshop © Sardor Isakhodjaev

const txt = e => `${(e && e.notes) || ''} ${(e && e.desc) || ''}`;
// вещь бросается и взрывается: в тексте «Бросок» и «… урона взрывом»
const isThrowBomb = e =>
  !!e && !(e.weapons || []).length && /(^|[\s(])Бросок(?![а-яё])/.test(txt(e)) && /\d+к[^.;]*урона взрывом/i.test(txt(e));
// строка оружия GCS для такой вещи; null — не граната
function thrownOf(e) {
  if (!isThrowBomb(e)) return null;
  const m = txt(e).match(/(\d+)к(?:\s*[×x]\s*(\d+))?\s*(?:\[(\d+)к\])?\s*раздробляющ[а-я]* урона взрывом/i);
  if (!m) return null;
  const dmg = `${m[1]}d${m[2] ? 'x' + m[2] : ''} cr ex${m[3] ? ` [${m[3]}d cut]` : ''}`,
    gren = /Граната|B277/i.test(txt(e));
  return {
    usage: 'бросок',
    ranged: true,
    damage: dmg,
    range: 'x3.5',
    rate_of_fire: '1',
    shots: '',
    defaults: [
      { type: 'skill', name: 'Throwing' },
      ...(gren ? [{ type: 'skill', name: 'Dropping', modifier: -4 }] : []),
      { type: 'dx', modifier: -3 },
    ],
    // строку собрал модуль, в предмет она не пишется
    auto: true,
  };
}
// строки оружия предмета: свои или собранные из текста; граната без штук — без атаки
function weaponsOf(e) {
  if ((e.weapons || []).length) return e.weapons;
  const w = thrownOf(e);
  if (!w) return [];
  return e.qty !== undefined && e.qty !== null && e.qty !== '' && Number(e.qty) <= 0 ? [] : [w];
}
export { isThrowBomb, thrownOf, weaponsOf };
