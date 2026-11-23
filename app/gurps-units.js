import { GURPS4 } from './engine-gurps.js';
// Единицы веса и расстояния на листе GURPS: фунты или килограммы, ярды, метры или футы.
// Пересчет — «игровые» метрические соответствия Basic Set, с. 9: 1 фунт = 0,5 кг, 1 ярд = 1 м; 1 ярд = 3 фута.
// Внутри все расчеты идут в фунтах и ярдах, как в книге; единицы меняют только показ и ввод.
// VTT Workshop © Sardor Isakhodjaev
const WU = { lb: ['фнт.', 1], kg: ['кг', 0.5] },
  LU = { yd: ['ярд.', 1], m: ['м', 1], ft: ['фт', 3] };
const num = n => String(Math.round(n * 100) / 100).replace('.', ',');
// единицы персонажа; если не выбраны — единицы сеттинга (rules.units), иначе фунты и ярды
GURPS4.unitsOf = (S, d) => {
  const r = ((((S || {}).lib || {}).setting || {}).rules || {}).units || {},
    x = d || GURPS4.unitsData || null, // без персонажа под рукой (компендиум) — единицы открытого листа
    w = (x && x.wunit) || r.w || 'lb',
    l = (x && x.lunit) || r.l || 'yd';
  return { w: WU[w] ? w : 'lb', l: LU[l] ? l : 'yd' };
};
GURPS4.WUNITS = [
  ['lb', 'Фунты'],
  ['kg', 'Килограммы'],
];
GURPS4.LUNITS = [
  ['yd', 'Ярды'],
  ['m', 'Метры'],
  ['ft', 'Футы'],
];
GURPS4.wName = (S, d) => WU[GURPS4.unitsOf(S, d).w][0];
GURPS4.lName = (S, d) => LU[GURPS4.unitsOf(S, d).l][0];
// вес: строка предмета («4 kg», «8 lb») или число фунтов → число в единицах персонажа
GURPS4.wVal = (S, d, w) => (typeof w === 'number' ? w : GURPS4.lbs(w)) * WU[GURPS4.unitsOf(S, d).w][1];
GURPS4.wf = (S, d, w) => `${num(GURPS4.wVal(S, d, w))} ${GURPS4.wName(S, d)}`;
// введенный вес в единицах персонажа → строка для хранения
GURPS4.wStore = (S, d, v) => `${String(v || '0').replace(',', '.')} ${GURPS4.unitsOf(S, d).w}`;
// расстояние в ярдах → в единицах персонажа
GURPS4.lf = (S, d, yd) => `${num((Number(yd) || 0) * LU[GURPS4.unitsOf(S, d).l][1])} ${GURPS4.lName(S, d)}`;
// дальность («100/1,900», «x10/x15») и досягаемость («C,1», «1,2*») из данных оружия: в футах числа умножаются на 3
GURPS4.rangeF = (S, d, s, ranged) => {
  const k = LU[GURPS4.unitsOf(S, d).l][1],
    t = String(s || '');
  if (k === 1 || !t) return t;
  const mul = x => x.replace(/\d+(\.\d+)?/g, n => num(parseFloat(n) * k));
  return ranged
    ? t
        .split('/')
        .map(p => mul(p.replace(/(\d),(\d{3})/g, '$1$2')))
        .join('/')
    : t.split(',').map(mul).join(', ');
};
