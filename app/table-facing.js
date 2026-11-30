import { TS } from './table-state.js';
// Стол: направление взгляда токена (все системы) и его правила в GURPS и АвПП.
// Направление t.face — градусы, 0 — вверх, по часовой стрелке; нет поля — направление не задано (правила не действуют).
// Basic Set: токен смотрит на грань своего гекса (с. 385); передние гексы — куда он видит; атака из бокового гекса —
// защита −2, из заднего — защиты нет (с. 390–391; Peripheral Vision, с. 74, и 360° Vision, с. 34, это смягчают);
// атака вбок или назад — Wild Swing (с. 388–389), выстрел вне дуги зрения — стрельба вслепую (с. 389).
// Деление на стороны одно для гексов и квадратов (по углам гекса): перед — до 60° от направления, бока — до 120°, тыл — дальше.
// VTT Workshop © Sardor Isakhodjaev
const FRONT = 60,
  SIDE = 120,
  EPS = 1;
// цвета секторов: перед, бока, тыл (холодная палитра)
const COL = { front: [52, 214, 200], side: [91, 140, 255], back: [143, 123, 255] };
const norm = a => ((((a + 180) % 360) + 360) % 360) - 180;
const Facing = {
  COL,
  // направление задано и правила направления на сцене включены
  has: t => !!t && Number.isFinite(Number(t.face)),
  // зрение по направлению: «gurps» (по умолчанию) — только у GURPS и АвПП, «all» — у всех систем, false — выключено
  visOn(t, sc = TS.sc) {
    const m = sc && sc.faceVis;
    if (m === false || m === 'off') return false;
    if (m === true || m === 'all') return true;
    const ch = t && t.charId && TS.chars[t.charId],
      sys = String((ch && ch.system) || (sc && sc.csys) || '');
    return /gurps|avpp/.test(sys);
  },
  on: (sc = TS.sc) => !!sc && sc.facing !== false,
  // шаг поворота: грань гекса — 60°, на квадратах и без сетки — 45°
  step: (sc = TS.sc) => (sc && sc.grid && sc.grid.type === 'hex' ? 60 : 45),
  // направление на точку из центра (cx, cy): 0 — вверх, по часовой
  dir: (cx, cy, x, y) => (Math.atan2(x - cx, cy - y) * 180) / Math.PI,
  // угол точки относительно направления токена: от −180 до 180 (плюс — справа)
  rel: (t, cx, cy, x, y) => norm(Facing.dir(cx, cy, x, y) - Number(t.face)),
  // сторона, с которой точка относительно токена: front, side, back (нет направления — null)
  arc(t, cx, cy, x, y) {
    if (!Facing.has(t)) return null;
    const a = Math.abs(Facing.rel(t, cx, cy, x, y));
    return a <= FRONT + EPS ? 'front' : a <= SIDE + EPS ? 'side' : 'back';
  },
  // правая или левая сторона (для щита и одноручного оружия)
  hand: (t, cx, cy, x, y) => (Facing.rel(t, cx, cy, x, y) >= 0 ? 'right' : 'left'),
  // особенности зрения у персонажа: Peripheral Vision, 360° Vision (английское имя черты или русский перевод)
  sight(t) {
    const ch = t && t.charId && TS.chars[t.charId],
      L = (ch && ch.data && ch.data.traits) || [],
      has = re => L.some(x => re.test(`${x.en || ''} ${x.name || ''}`)) || false;
    return {
      pv: !!(t && t.pv) || has(/peripheral vision|периферийн|боковое зрение/i),
      v360: !!(t && t.v360) || has(/360\s*°?\s*vision|зрение 360|круговое зрение/i),
    };
  },
  // половина дуги зрения в градусах: обычная — 60 (передние гексы), Peripheral — 120, 360° — 180
  half(t) {
    const s = Facing.sight(t);
    return s.v360 ? 180 : s.pv ? SIDE : FRONT;
  },
  // повернуть на k шагов (знак — направление); без направления — от «вверх»
  turn(t, k, sc = TS.sc) {
    const f = Facing.has(t) ? Number(t.face) : 0;
    t.face = (((f + k * Facing.step(sc)) % 360) + 360) % 360;
    return t.face;
  },
  // повернуть по ходу движения (из старой точки в новую), с привязкой к шагу
  toward(t, ox, oy, nx, ny, sc = TS.sc) {
    if (Math.hypot(nx - ox, ny - oy) < 1) return false;
    const s = Facing.step(sc),
      a = Facing.dir(ox, oy, nx, ny);
    t.face = (((Math.round(a / s) * s) % 360) + 360) % 360;
    return true;
  },
  // путь сектора: центр, радиус, середина и половина угла (градусы)
  wedge(c, x, y, r, mid, half) {
    const a0 = ((mid - half - 90) * Math.PI) / 180,
      a1 = ((mid + half - 90) * Math.PI) / 180;
    c.moveTo(x, y);
    c.arc(x, y, r, a0, a1);
    c.closePath();
  },
  // правила GURPS для защиты цели g от атакующего в точке (ax, ay): поправки и запреты (Basic Set, с. 390–391)
  // возвращает { arc, all, parry, noBlock, none, note } — all ко всем защитам, parry — дополнительно к парированию
  defense(g, gx, gy, ax, ay) {
    const arc = Facing.arc(g, gx, gy, ax, ay);
    if (!arc || arc === 'front') return { arc, all: 0, parry: 0, noBlock: false, none: false, note: '' };
    const s = Facing.sight(g);
    if (arc === 'side')
      return s.pv || s.v360
        ? {
            arc,
            all: 0,
            parry: 0,
            noBlock: false,
            none: false,
            note: 'Атака сбоку: штрафа нет — у цели ' + (s.v360 ? '360° Vision' : 'Peripheral Vision') + ' (Basic Set, с. 390).',
          }
        : { arc, all: -2, parry: 0, noBlock: false, none: false, note: 'Атака сбоку: защита цели −2 (Basic Set, с. 390).' };
    if (s.v360)
      return {
        arc,
        all: 0,
        parry: -2,
        noBlock: true,
        none: false,
        note: 'Атака сзади: у цели 360° Vision — защита без штрафа, но парирование −2 и блок невозможен (Basic Set, с. 391).',
      };
    if (s.pv)
      return {
        arc,
        all: -2,
        parry: -2,
        noBlock: true,
        none: false,
        note: 'Атака сзади: у цели Peripheral Vision — защита −2, парирование еще −2, блок невозможен (Basic Set, с. 391).',
      };
    return { arc, all: 0, parry: 0, noBlock: true, none: true, note: 'Атака сзади: цель не может защищаться (Basic Set, с. 391).' };
  },
  // атакующий бьет цель в своем боку или тылу: Wild Swing в ближнем бою, стрельба вслепую вне дуги зрения (с. 388–389)
  offense(t, tx, ty, gx, gy, ranged) {
    const arc = Facing.arc(t, tx, ty, gx, gy);
    if (!arc || arc === 'front') return { arc, mod: 0, cap: null, note: '' };
    const s = Facing.sight(t);
    if (ranged) {
      const seen = s.v360 || (s.pv && arc === 'side');
      return seen
        ? { arc, mod: 0, cap: null, note: '' }
        : { arc, mod: -10, cap: 9, note: 'Цель вне дуги зрения: стрельба вслепую −10, навык не выше 9 (Basic Set, с. 389).' };
    }
    if (s.v360)
      return arc === 'back'
        ? { arc, mod: -2, cap: null, note: 'Удар назад при 360° Vision: −2 за неудобный угол (Basic Set, с. 389).' }
        : { arc, mod: 0, cap: null, note: '' };
    if (s.pv && arc === 'side')
      return {
        arc,
        mod: 0,
        cap: null,
        note: 'Удар вбок при Peripheral Vision — не Wild Swing (одноручным — только в свою сторону; Basic Set, с. 389).',
      };
    return {
      arc,
      mod: -5,
      cap: 9,
      note: `Цель ${arc === 'back' ? 'сзади' : 'сбоку'}: Wild Swing −5, навык не выше 9, место попадания случайное (Basic Set, с. 388–389).`,
    };
  },
};
export { Facing };
