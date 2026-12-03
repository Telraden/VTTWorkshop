import { reg } from './reg.js';
// Свет и темнота в расчете атаки на столе. Освещенность цели и зрение атакующего считает стол (table-vision.js, lookAt);
// здесь — что из этого следует в каждой системе. Все числа из книг и данных проекта:
//  GURPS (Basic Set Revised): две схемы на выбор в сцене (gurps-light.js). Простая («Visibility», с. 394): в полной темноте штраф 10,
//   свет в пределах видимости (факел, фонарь) снижает его до 3, при ярком свете 0. По таблице («Illumination Levels», с. 574): штраф —
//   лучший из общего освещения сцены и видимых источников, каждый слабеет с расстоянием (look.pen). Адаптация к темноте (Night Vision) уровня N
//   снимает N единиц штрафа при неполной темноте и не действует на 10 (с. 71); Зрение в темноте (Dark Vision) — без штрафа за темноту (с. 47);
//   Инфразрение (Infravision) — без штрафа против теплой цели даже в полной темноте (с. 60); Куриная слепота (Night Blindness): штраф 1–4
//   удваивается, но не меньше 3, а при 5 и больше — как слепой, то есть 10 (с. 144).
//  D&D 5.5e (SRD 5.2.1, Blinded и «Heavily Obscured»): атакующий, который цель не видит (темная область без темного зрения), бросает
//   атаку с помехой; слабое освещение (Lightly Obscured) на атаку не влияет.
//  PF2e (Player Core, Concealed / Hidden): цель в слабом свете без сумеречного/темного зрения скрыта «Concealed» (плоская проверка КС 5),
//   цель в темноте без темного зрения — «Hidden» в лучшем случае (плоская проверка КС 11), иначе атака не удается.
// Освещение — настройка сцены «Освещение влияет на броски атаки» (по умолчанию да): без темноты на сцене ничего не меняется.
// VTT Workshop © Sardor Isakhodjaev
const FLAT = { concealed: 5, hidden: 11 };
// GURPS: штраф к попаданию (отрицательное число) и пояснение
function gurps(look) {
  if (!look || !look.on || look.dv) return { mod: 0, note: '' };
  const tbl = look.pen != null;
  if (!tbl && look.level === 'bright') return { mod: 0, note: '' };
  // штраф без черт: по таблице — из расчета стола, иначе 3 в сумраке и 10 в темноте
  let base = tbl ? Math.min(10, Math.max(0, -look.pen)) : look.level === 'dim' ? 3 : 10;
  if (!base) return { mod: 0, note: '' };
  if (look.ir) return { mod: 0, note: `темнота −${base}: инфразрение видит теплую цель` };
  const full = base >= 10;
  let n = base,
    why = '';
  if (look.nb) {
    n = n >= 5 ? 10 : Math.max(2 * n, 3);
    if (n !== base) why = `куриная слепота: −${base} → −${n}`;
  }
  const nv = !full && !look.nb ? Math.min(n, Number(look.nv) || 0) : 0;
  if (nv) {
    why = `адаптация к темноте ${look.nv}: −${n} → −${n - nv}`;
    n -= nv;
  }
  if (!n) return { mod: 0, note: look.nv ? `темнота: адаптация к темноте ${look.nv} снимает штраф ${base}` : '' };
  const where = full ? 'цель в полной темноте' : tbl ? 'темнота у цели' : 'цель в сумраке';
  return { mod: -n, note: `${where}: −${n}${why ? ` (${why})` : ''}`, full: n >= 10 };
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
    : `Свет у цели: ${look.pen != null ? (look.pen ? '−' + -look.pen + ' (с. 574)' : 'светло') : LEVEL[look.level] || ''}${
        look.dv ? ' · атакующий видит в темноте' : look.ir ? ' · инфразрение' : look.nv ? ' · адаптация к темноте ' + look.nv : ''
      }`;
const LightFx = { gurps, dnd, pf2, line, FLAT };
reg({ LightFx: () => LightFx });
export { LightFx, gurps, dnd, pf2, line };
