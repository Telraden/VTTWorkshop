import { reg } from './reg.js';
// Свет и темнота в расчете атаки на столе. Освещенность цели и зрение атакующего считает стол (table-vision.js, lookAt);
// здесь — что из этого следует в каждой системе. Все числа из книг и данных проекта:
//  GURPS (Basic Set, «Visibility», с. 394, и таблица «Illumination Levels»): в полной темноте штраф 10 (бой вслепую); свет в пределах
//   видимости (факел, фонарь) снижает его до 3, при ярком свете штраф 0. Ночное зрение (Night Vision) уровня N снимает N единиц штрафа
//   при неполной темноте и не действует на 10 (B71); Темное зрение (Dark Vision) — без штрафа за темноту (B47).
//  D&D 5.5e (SRD 5.2.1, Blinded и «Heavily Obscured»): атакующий, который цель не видит (темная область без темного зрения), бросает
//   атаку с помехой; слабое освещение (Lightly Obscured) на атаку не влияет.
//  PF2e (Player Core, Concealed / Hidden): цель в слабом свете без сумеречного/темного зрения скрыта «Concealed» (плоская проверка КС 5),
//   цель в темноте без темного зрения — «Hidden» в лучшем случае (плоская проверка КС 11), иначе атака не удается.
// Освещение — настройка сцены «Освещение влияет на броски атаки» (по умолчанию да): без темноты на сцене ничего не меняется.
// VTT Workshop © Sardor Isakhodjaev
const FLAT = { concealed: 5, hidden: 11 };
// GURPS: штраф к попаданию (отрицательное число) и пояснение
function gurps(look) {
  if (!look || !look.on || look.dv || look.level === 'bright') return { mod: 0, note: '' };
  const base = look.level === 'dim' ? 3 : 10;
  const nv = base < 10 ? Math.min(base, Number(look.nv) || 0) : 0,
    n = base - nv;
  if (!n) return { mod: 0, note: look.nv ? `темнота: ночное зрение ${look.nv} снимает штраф ${base}` : '' };
  const where = look.level === 'dim' ? 'цель в сумраке' : 'цель в полной темноте';
  return {
    mod: -n,
    note: `${where}: −${n}${nv ? ` (ночное зрение ${look.nv}: −${base} → −${n})` : ''}`,
    full: base === 10,
  };
}
// D&D: помеха на атаку, если атакующий цель не видит
function dnd(look) {
  if (!look || !look.on || look.seen) return { dis: false, why: '' };
  return { dis: true, why: 'цель в темноте, атакующий ее не видит' };
}
// PF2e: цель скрыта или в лучшем случае скрыта (нужна плоская проверка d20 ≥ КС)
function pf2(look) {
  if (!look || !look.on || look.dv || look.level === 'bright') return { flat: 0, cond: '', why: '' };
  if (look.level === 'dim') {
    if (look.ll) return { flat: 0, cond: '', why: '' };
    return { flat: FLAT.concealed, cond: 'concealed', why: `цель в слабом свете — «Concealed» (плоская проверка КС ${FLAT.concealed})` };
  }
  return { flat: FLAT.hidden, cond: 'hidden', why: `цель в темноте — «Hidden» в лучшем случае (плоская проверка КС ${FLAT.hidden})` };
}
// краткая строка для панели атаки: освещенность цели
const LEVEL = { bright: 'светло', dim: 'сумерки', dark: 'темно' };
const line = look =>
  !look || !look.on
    ? ''
    : `Свет у цели: ${LEVEL[look.level] || ''}${look.dv ? ' · атакующий видит в темноте' : look.nv ? ' · ночное зрение ' + look.nv : ''}`;
const LightFx = { gurps, dnd, pf2, line, FLAT };
reg({ LightFx: () => LightFx });
export { LightFx, gurps, dnd, pf2, line };
