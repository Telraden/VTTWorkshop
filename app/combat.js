import { G$ } from './reg.js';
import { HTM, esc, rollExpr } from './util.js';
// Правила боя, не зависящие от состояния стола: таблица маневров GURPS, бонус скорострельности, укрытие d20, кубы.
// Вынесено из table.js; сам расчет атаки по цели остается там (он работает со сценой и токенами).
// укрытие цели в атаке по цели. PF2e: Player Core, с. 424 (бонус обстоятельства к КД). D&D: половинное +2, три четверти +5 к КД (SRD 5.2.1,
// раздел Combat — Cover)
const D20COVER = {
  dnd: {
    ref: 'Укрытие дает бонус к КД цели: половинное +2, три четверти +5; за полным укрытием цель атаковать нельзя',
    list: [
      ['none', 'нет', 0],
      ['half', 'половинное', 2],
      ['tq', 'три четверти', 5],
    ],
  },
  pf2e: {
    ref: 'Бонус обстоятельства к КД: малое укрытие +1, обычное +2, большое +4 (Player Core, с. 424)',
    list: [
      ['none', 'нет', 0],
      ['lesser', 'малое', 1],
      ['std', 'обычное', 2],
      ['greater', 'большое', 4],
    ],
  },
};
// маневры GURPS (Basic Set, с. 363–366): что можно пройти и как маневр меняет атаку и защиту
// [название, движение, защиты, что меняет]. Движение и защиты — как в таблице маневров GURPS Game Aid; числа — Basic Set, с. 363–366.
const MAN = {
  '': ['— маневр —', '', 'any', ''],
  nothing: ['Ничего не делать', 'none', 'any', ''],
  move: ['Движение', 'full', 'any', ''],
  aim: ['Прицеливание', 'step', 'any', 'бонус точности оружия к следующему выстрелу (добавляется сам)'],
  posture: ['Смена позы', 'none', 'any', ''],
  evaluate: ['Оценка', 'step', 'any', '+1 к следующей атаке по этой цели, до +3 (добавляется сам)'],
  attack: ['Атака', 'step', 'any', ''],
  feint: ['Финт', 'step', 'any', 'быстрое состязание навыков — кнопка «Встречный бросок»'],
  aoa_det: ['Тотальная атака: решительная', 'half', 'none', '+4 к попаданию (дальний бой +1)'],
  aoa_strong: ['Тотальная атака: мощная', 'half', 'none', '+2 к урону или +1 за кубик'],
  aoa_double: ['Тотальная атака: двойная', 'half', 'none', 'две атаки по одной цели'],
  aoa_feint: ['Тотальная атака: финт', 'half', 'none', 'финт и атака'],
  // огонь на подавление занимает весь ход, больше ничего (с. 409)
  aoa_supp: ['Тотальная атака: огонь на подавление', 'none', 'none', 'очередь по зоне'],
  move_attack: ['Движение и атака', 'full', 'noparry', '−4 к попаданию, итог не выше 9 (дальний бой −2 или штраф громоздкости)'],
  aod_dodge: ['Тотальная защита: уклонение', 'half', 'any', '+2 к уклонению'],
  aod_parry: ['Тотальная защита: парирование', 'step', 'any', '+2 к парированию'],
  aod_block: ['Тотальная защита: блок', 'step', 'any', '+2 к блоку'],
  aod_double: ['Тотальная защита: двойная', 'step', 'any', 'две разные защиты от одной атаки'],
  ready: ['Подготовка', 'step', 'any', ''],
  concentrate: ['Концентрация', 'step', 'any', ''],
  wait: ['Ожидание', 'none', 'any', ''],
};
const MOVE_RU = { none: 'без движения', step: 'шаг', half: 'половина хода', full: 'полный ход', '': '' },
  DEF_RU = { any: '', none: 'без активных защит', noparry: 'без парирования' };
const manText = k => [MOVE_RU[MAN[k][1]], DEF_RU[MAN[k][2]], MAN[k][3]].filter(Boolean).join('; ');
// сколько ярдов можно пройти при маневре: шаг — десятая часть хода, не меньше ярда (Basic Set, с. 363)
const manYards = (k, mv) =>
  ({ none: 0, step: Math.max(1, Math.ceil(mv / 10)), half: Math.floor(mv / 2), full: mv })[MAN[k] ? MAN[k][1] : ''];
// бонус за число выстрелов (Basic Set, с. 373, 548): 50–99 +6, дальше +1 за каждое удвоение — 100–199 +7, 200–399 +8…
const rofBonus = n => {
  if (n < 50) return n >= 25 ? 5 : n >= 17 ? 4 : n >= 13 ? 3 : n >= 9 ? 2 : n >= 5 ? 1 : 0;
  let b = 6;
  for (let k = 100; n >= k; k *= 2) b++;
  return b;
};
const manSel = (q, attr) =>
  HTM`<select ${attr}>${Object.entries(MAN)
    .map(([k, v]) => `<option value="${k}"${(q.man || '') === k ? ' selected' : ''} data-tip="${esc(manText(k))}">${v[0]}</option>`)
    .join('')}\
    </select>`;
// маневры, при которых атаковать нельзя: приложение предупреждает, но не запрещает (как настройка «Warn» в GURPS Game Aid)
const NO_ATK = [
  'nothing',
  'move',
  'aim',
  'posture',
  'evaluate',
  'aod_dodge',
  'aod_parry',
  'aod_block',
  'aod_double',
  'ready',
  'concentrate',
  'wait',
];
G$.NO_ATK = NO_ATK;
G$.MAN = MAN;
// столкновение (Basic Set, с. 430): кубиков дробящего урона = ЕЖ × скорость / 100; меньше 1d: до 0,25 — 1d-3, до 0,5 — 1d-2, больше — 1d-1;
// иначе дробь от 0,5 округляется вверх до целого кубика
const collisionDice = (hp, v) => {
  const x = (Math.max(0, Number(hp) || 0) * Math.max(0, Number(v) || 0)) / 100;
  if (x <= 0) return '';
  if (x < 1) return x <= 0.25 ? '1d-3' : x <= 0.5 ? '1d-2' : '1d-1';
  return (x - Math.floor(x) >= 0.5 ? Math.ceil(x) : Math.floor(x)) + 'd';
};
// случайная часть тела человека (Basic Set, с. 552), в ключах GURPS4.LOC: правая и левая рука и нога — по таблице
// (6–7 правая нога, 8 правая рука, 12 левая рука, 13–14 левая нога); у кисти (15) и ступни (16) сторона в таблице не указана —
// бросается 1d: 1–3 правая, 4–6 левая (наше решение; side — готовый бросок 1d для проверок)
const sideOf = side => ((side || 1 + Math.floor(Math.random() * 6)) <= 3 ? 'r' : 'l');
const randPart = (r, side) =>
  r <= 4
    ? 'skull'
    : r === 5
      ? 'face'
      : r <= 7
        ? 'rleg'
        : r === 8
          ? 'rarm'
          : r <= 10
            ? 'torso'
            : r === 11
              ? 'groin'
              : r === 12
                ? 'larm'
                : r <= 14
                  ? 'lleg'
                  : r === 15
                    ? sideOf(side) + 'hand'
                    : r === 16
                      ? sideOf(side) + 'foot'
                      : 'neck';
// прежнее имя: та же таблица (часть тела со стороной — ключ GURPS4.LOC)
const randLoc = randPart;
// части без стороны (прежние записи) → ключи GURPS4.LOC
const PART_LOC = { leg: 'limb', arm: 'limb', hand: 'ext', foot: 'ext' };
// поза цели (лежит, на коленях, сидит): лишние −2 стрелку только по торсу, паху и ногам (Basic Set, с. 548, 551);
// выбранная часть «рука или нога» (limb) считается ногой, из случайной таблицы (randPart) — только нога
const postOn = loc => ['torso', 'vitals', 'groin', 'limb', 'leg', 'rleg', 'lleg'].includes(loc || 'torso');
// что закрывает укрытие токена: низкое — ноги, стопы и пах закрыты, торс наполовину (Basic Set, с. 407: попадание в торс на 4–6 по 1d уходит в укрытие, расчет в attack.js); по грудь — торс закрыт целиком (это деление наше)
const FRAG_COVER = {
  low: ['leg', 'foot', 'rleg', 'lleg', 'rfoot', 'lfoot', 'groin'],
  high: ['leg', 'foot', 'rleg', 'lleg', 'rfoot', 'lfoot', 'groin', 'torso'],
};
// осколки (Basic Set, с. 414): «4d cr ex [2d cut]» → кубики осколочного урона; радиус поражения — 5 ярдов на кубик
const fragOf = dmg => {
  const m = String(dmg || '').match(/\[\s*(\d+)d([+-]\d+)?[^\]]*\]/i);
  return m ? { dice: Number(m[1]), expr: m[1] + 'd6' + (m[2] || ''), radius: 5 * Number(m[1]) } : null;
};
// --- геометрия для укрытия и фланга по карте ---
// пересекаются ли отрезки ab и cd
const segSeg = (a, b, c, d) => {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
};
// фланг PF2e (Player Core, с. 425): линия между центрами двух атакующих проходит через противоположные стороны или углы клетки цели.
// rect — [x, y, w, h] пространства цели
const flankLine = (p, q, [x, y, w, h]) => {
  const A = [x, y],
    B = [x + w, y],
    C = [x + w, y + h],
    D = [x, y + h],
    near = (k, e) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return Math.abs((q[0] - p[0]) * (p[1] - k[1]) - (p[0] - k[0]) * (q[1] - p[1])) / L <= e;
    },
    e = Math.min(w, h) * 0.08;
  if (segSeg(p, q, A, D) && segSeg(p, q, B, C)) return true; // левая и правая стороны
  if (segSeg(p, q, A, B) && segSeg(p, q, D, C)) return true; // верхняя и нижняя
  return (near(A, e) && near(C, e)) || (near(B, e) && near(D, e)); // противоположные углы
};
// проходит ли отрезок pq через круг с центром k радиуса r (токен на линии)
const segCircle = (p, q, k, r) => {
  const dx = q[0] - p[0],
    dy = q[1] - p[1],
    L2 = dx * dx + dy * dy || 1,
    u = Math.max(0, Math.min(1, ((k[0] - p[0]) * dx + (k[1] - p[1]) * dy) / L2));
  return Math.hypot(p[0] + u * dx - k[0], p[1] + u * dy - k[1]) < r;
};
// укрытие D&D по доле закрытых точек цели: закрыта вся — полное, не меньше трех четвертей — три четверти, не меньше половины — половинное
const coverByShare = share => (share >= 1 ? 'total' : share >= 0.75 ? 'tq' : share >= 0.5 ? 'half' : '');
// штраф за дальность. Обычная таблица — «Размер и скорость/дальность» (Basic Set, с. 550). Два других варианта — как в настройках
// GURPS Game Aid (module/combat/ranges.ts): полосы дальности Monster Hunters 2 (до 5 ярдов 0, до 20 −3, до 100 −7, до 500 −11, дальше −15)
// и «−1 за каждые 10 ярдов» (до 10 ярдов 0, до 20 −1 и так далее)
const RNG = [2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500];
const rangeModBy = (yd, table) => {
  if (table === 'mh2') return yd <= 5 ? 0 : yd <= 20 ? -3 : yd <= 100 ? -7 : yd <= 500 ? -11 : -15;
  if (table === 'ten') return -Math.max(0, Math.ceil(yd / 10) - 1);
  const i = RNG.findIndex(x => yd <= x);
  return i < 0 ? -RNG.length : -i;
};
// кубы
const xr = ex => {
    try {
      return rollExpr(ex).total;
    } catch (e) {
      return 0;
    }
  },
  d6 = () => 1 + Math.floor(Math.random() * 6),
  d20 = () => 1 + Math.floor(Math.random() * 20);
const dF = () => [0, 0, 0, 0].map(() => Math.floor(Math.random() * 3) - 1),
  fTxt = a => a.map(x => (x > 0 ? '+' : x < 0 ? '−' : '0')).join('');

export {
  D20COVER,
  DEF_RU,
  FRAG_COVER,
  MAN,
  MOVE_RU,
  NO_ATK,
  PART_LOC,
  collisionDice,
  coverByShare,
  d20,
  d6,
  dF,
  fTxt,
  flankLine,
  fragOf,
  manSel,
  manText,
  manYards,
  postOn,
  randLoc,
  randPart,
  rangeModBy,
  rofBonus,
  segCircle,
  segSeg,
  xr,
};
