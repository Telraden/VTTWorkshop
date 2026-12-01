// Сторона токена на столе: союзник, нейтрал, враг или скрытый. По стороне выбирается цвет кольца.
// Палитра холодная: союзник — лазурь, нейтрал — серо-синий, враг — сине-фиолетовый, скрытый — бледное серебро.
// VTT Workshop © Sardor Isakhodjaev
const SIDES = [
  ['ally', 'Союзник', '#3fb8ff'],
  ['neutral', 'Нейтральный', '#7f95ad'],
  ['enemy', 'Враг', '#6a4cff'],
  ['secret', 'Скрытый', '#b4c2d6'],
];
// без явной стороны: персонаж и токен «видит как игрок» — союзник, остальные — враг
const sideDef = t => (t && (t.charId || t.pc) ? 'ally' : 'enemy');
const sideOf = t => (t && SIDES.some(s => s[0] === t.side) ? t.side : sideDef(t));
// игрокам скрытая сторона видна как нейтрал: так не выдается, кто это на самом деле
function sideColor(t, player = false) {
  const k = sideOf(t);
  return SIDES.find(s => s[0] === (player && k === 'secret' ? 'neutral' : k))[2];
}
const sideName = k => (SIDES.find(s => s[0] === k) || [])[1] || '';
// группа в трекере боя: по стороне токена (кольцо на карте), а не по тому, есть ли у него лист
const combatSide = t => (['ally', 'neutral'].includes(sideOf(t)) ? 'Игроки' : 'Противники');
// враг, созданный персонажем (конструктор врагов, метка «Враг»), ставится на стол врагом
const charSide = c => (c && c.npc && (c.tags || []).includes('Враг') ? { side: 'enemy' } : {});
export { SIDES, sideDef, sideOf, sideColor, sideName, combatSide, charSide };
