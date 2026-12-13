import { G$, reg } from './reg.js';
import { gurpsy } from './sys-ui.js';
// Свет и темнота по правилам GURPS (Basic Set, 4th Edition, Revised).
// Две схемы на выбор в настройках кампании (книга лора кампании, b.gLight; «Настройки стола»). Прежде схема лежала
// в самой сцене (sc.gLight) — она остается запасным вариантом, и в нее же копируется выбор кампании (для игроков в сетевой игре):
//  'simple' (по умолчанию) — «Visibility», с. 394: полная темнота −10, любой источник света в пределах видимости снижает штраф до −3;
//   в Forge: цель в ярком круге источника — 0, в сумраке — −3, вне света — −10;
//  'b574' — «Illumination Levels», с. 574: общий штраф сцены от 0 до −10 по таблице примеров, у каждого точечного источника — свой штраф
//   на 1 ярде (свеча −3, факел −1…), на 2 ярдах еще −1, дальше прибавляется половина штрафа за дальность (с. 550), с округлением
//   в худшую сторону; источник никогда не делает темнее общего освещения; мерцание — еще −1…−3; итог не хуже −10.
// VTT Workshop © Sardor Isakhodjaev

// штраф за дальность, Size and Speed/Range Table (с. 550): до 2 ярдов 0, 3 — −1, 5 — −2, 7 — −3, 10 — −4 и так далее
const RANGE = [3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000];
function rangePen(yd) {
  if (!(yd > 2)) return 0;
  let i = RANGE.findIndex(r => yd <= r);
  if (i < 0) i = RANGE.length;
  return -(i + 1);
}
// штраф от точечного источника на расстоянии yd ярдов (с. 574): base — штраф на 1 ярде, flk — мерцание (0…3)
function srcPen(base, yd, flk = 0) {
  const b = Number(base) || 0,
    p = yd <= 1 ? b : yd <= 2 ? b - 1 : b - 1 + Math.floor(rangePen(yd) / 2);
  return Math.max(-10, p - (Number(flk) || 0));
}
// докуда (ярдов) источник светлее общего освещения amb; дальше 1000 ярдов не считаем
function reach(base, amb, flk = 0) {
  if (srcPen(base, 0, flk) <= amb) return 0;
  let lo = 0,
    hi = 1000;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (srcPen(base, m, flk) > amb) lo = m;
    else hi = m;
  }
  return lo;
}
// общий штраф сцены: примеры таблицы с. 574 (под ясным небом; сильная облачность — еще −1)
const AMB = [
  [0, 'день, комнатный свет (0)'],
  [-1, 'восход или закат (−1)'],
  [-2, 'сумерки (−2)'],
  [-3, 'глубокие сумерки (−3)'],
  [-4, 'полная луна (−4)'],
  [-5, 'полумесяц (−5)'],
  [-6, 'четверть луны (−6)'],
  [-7, 'звезды, ночь без луны (−7)'],
  [-8, 'звезды сквозь облака (−8)'],
  [-9, 'пасмурная ночь без луны (−9)'],
  [-10, 'полная темнота (−10)'],
];
// точечные источники из таблицы с. 574: штраф на 1 ярде
const SRC = [
  ['0', 'хороший фонарик, лампа для чтения (0)'],
  ['-1', 'факел, обычный фонарик (−1)'],
  ['-2', 'газовый фонарь, экран телефона (−2)'],
  ['-3', 'свеча, ночник (−3)'],
  ['-5', 'светодиод-индикатор (−5)'],
];
// предметы GURPS, которые светят сами (названия из таблицы с. 574 и списка снаряжения, с. 288; русские — из names.json).
// Фонарь (Lantern) в таблице с. 574 не назван — его штраф задает ведущий; конус тяжелого фонаря считается точкой
const ITEMS = [
  [/(^|[^a-zа-я])(torch|факел)/i, -1],
  [/flashlight|фонарик|фонарь тяжел/i, -1],
  [/candle|свеч/i, -3],
];
function itemBase(name) {
  const s = String(name || '');
  if (/cutting torch|резак/i.test(s)) return null;
  for (const [re, b] of ITEMS) if (re.test(s)) return b;
  return null;
}
// ярдов в клетке сцены: «ярд» как есть, футы и метры переводятся; без единицы — клетка = 1 ярд (как гекс в GURPS)
function ydPerCell(grid) {
  const g = grid || {},
    u = Number(g.unit) || 1,
    n = String(g.unitName || '')
      .trim()
      .toLowerCase();
  if (/^(ярд|yd|yard)/.test(n)) return u;
  if (/^(фт|фут|ft|feet|foot)/.test(n)) return u / 3;
  if (/^(м|m)$|^метр/.test(n)) return u / 0.9144;
  return u;
}
// книга кампании сцены (у сцены без кампании — нет)
const campBook = sc => {
  const id = sc && sc.camp,
    L = G$.Lore;
  return (id && L && L.book(id)) || null;
};
// схема кампании: '' — простое правило, 'b574' — по таблице; не задана — null
const campMode = sc => {
  const B = campBook(sc);
  return B && B.gLight != null ? (B.gLight === 'b574' ? 'b574' : 'simple') : null;
};
const mode = sc => campMode(sc) || (sc && sc.gLight === 'b574' ? 'b574' : 'simple');
// GURPS или АвПП у кампании сцены (без кампании — по системе статистов сцены)
const gurpsCamp = sc => {
  const B = campBook(sc),
    id = (B && B.sys) || (sc && sc.csys) || '';
  return gurpsy(id);
};
const GLight = { rangePen, srcPen, reach, AMB, SRC, itemBase, ydPerCell, mode, campBook, campMode, gurpsCamp };
reg({ GLight: () => GLight });
export { GLight, rangePen, srcPen, reach };
