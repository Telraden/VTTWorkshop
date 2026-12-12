import { GURPS4 } from './engine-gurps.js';
import { numRu } from './util.js';
import { SysUi } from './sys-ui.js';
// Единицы веса и расстояния на листе GURPS: фунты или килограммы, ярды, метры или футы.
// Пересчет — «игровые» метрические соответствия Basic Set, с. 9: 1 фунт = 0,5 кг, 1 ярд = 1 м; 1 ярд = 3 фута.
// Внутри все расчеты идут в фунтах и ярдах, как в книге; единицы меняют только показ и ввод.
// VTT Workshop © Sardor Isakhodjaev
const WU = { lb: ['фнт.', 1], kg: ['кг', 0.5] },
  LU = { yd: ['ярд.', 1], m: ['м', 1], ft: ['фт', 3] };
const num = n => numRu(n);
// единицы персонажа; если не выбраны — единицы сеттинга (rules.units), иначе фунты и ярды
GURPS4.unitsOf = (S, d) => {
  const r = ((((S || {}).lib || {}).setting || {}).rules || {}).units || {},
    x = d || SysUi.get('gurps4').unitsData || null, // без персонажа под рукой (компендиум) — единицы открытого листа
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
// рост и вес из полей персонажа («215 cm», «135 kg», «6' 2"», «180 lb») — показ в единицах листа; запись не меняется.
// Пересчет — «игровые» соответствия Basic Set, с. 9: 1 дюйм = 2,5 см, 1 фут = 30 см, 1 фунт = 0,5 кг.
// Строку, которую не удалось разобрать, показываем как есть.
const IN_CM = 2.5;
const heightIn = s => {
  const t = String(s || '')
    .trim()
    .replace(',', '.')
    .toLowerCase();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*(cm|см)\.?$/);
  if (m) return parseFloat(m[1]) / IN_CM;
  m = t.match(/^(\d+(?:\.\d+)?)\s*(m|м)\.?$/);
  if (m) return (parseFloat(m[1]) * 100) / IN_CM;
  m = t.match(/^(\d+(?:\.\d+)?)\s*(in|"|″|дюйм\w*)\.?$/);
  if (m) return parseFloat(m[1]);
  m = t.match(/^(\d+)\s*(?:'|′|ft|фт)\.?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|″|in|дюйм\w*)?\.?)?$/);
  if (m) return Number(m[1]) * 12 + (parseFloat(m[2]) || 0);
  return null;
};
const weightLb = s => {
  const m = String(s || '')
    .trim()
    .replace(',', '.')
    .toLowerCase()
    .match(/^(\d+(?:\.\d+)?)\s*(kg|кг|lbs?|фнт|фунт\w*)\.?$/);
  if (!m) return null;
  return /^(kg|кг)$/.test(m[2]) ? parseFloat(m[1]) * 2 : parseFloat(m[1]);
};
GURPS4.heightF = (S, d, s) => {
  const n = heightIn(s);
  if (n == null) return String(s || '');
  if (GURPS4.unitsOf(S, d).l === 'm') return `${num(Math.round(n * IN_CM))} см`;
  const r = Math.round(n),
    ft = Math.floor(r / 12),
    inch = r % 12;
  return `${ft} фт${inch ? ` ${inch} дюйм.` : ''}`;
};
GURPS4.weightF = (S, d, s) => {
  const n = weightLb(s);
  return n == null ? String(s || '') : GURPS4.wf(S, d, n);
};
// значение поля шапки для показа: рост и вес — в единицах листа, остальное как есть
GURPS4.factF = (S, d, k, v) => {
  const n = String(k || '')
    .trim()
    .toLowerCase();
  if (/^(рост|height)$/.test(n)) return GURPS4.heightF(S, d, v);
  if (/^(вес|weight)$/.test(n)) return GURPS4.weightF(S, d, v);
  return String(v ?? '');
};
