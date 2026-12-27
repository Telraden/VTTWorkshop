import { TS } from './table-state.js';
import { Inv } from './util.js';
// Стол: направление взгляда токена (все системы) и его правила в GURPS и АвПП.
// Направление t.face — градусы, 0 — вверх, по часовой стрелке; нет поля — направление не задано (правила не действуют).
// Basic Set: токен смотрит на грань своего гекса (с. 385); передние гексы — куда он видит; атака из бокового гекса —
// защита −2, из заднего — защиты нет (с. 390–391; Peripheral Vision, с. 74, и 360° Vision, с. 34, это смягчают);
// атака вбок или назад — Wild Swing (с. 388–389), выстрел вне дуги зрения — стрельба вслепую (с. 389).
// Деление на стороны — по секторам гексов (Basic Set, с. 385, 151): три передних гекса — до 90° от направления (вместе 180°,
// обычная дуга зрения), два боковых — от 90° до 150°, задний гекс — дальше. «Без бокового зрения»: боковые гексы
// становятся задними; «Туннельное зрение»: передний гекс один (до 30°), боковые — до 90°, остальное — тыл.
// VTT Workshop © Sardor Isakhodjaev
const FRONT = 90,
  SIDE = 150,
  EPS = 1;
// цвета секторов: перед, бока, тыл (холодная палитра)
const COL = { front: [52, 214, 200], side: [91, 140, 255], back: [143, 123, 255] };
// цвета круга обзора по просьбе автора (исключение из холодной палитры): зеленый — видит прямо, желтый — защита со штрафом, красный — слепая зона
const RING = { see: [64, 201, 120], pen: [230, 196, 64], blind: [226, 76, 76] };
// контуры картинок токенов (по одной на картинку) и число углов в контуре
const PROF = new WeakMap(),
  N = 144;
// шлемы и маски, которые дают «Нет бокового зрения», пока надеты (Basic Set, с. 284–285, примечания [4] и [7] к таблицам доспехов):
// Barrel Helm, Greathelm; Gas Mask и шлемы скафандров до ТУ9. В данных GCS у таких предметов пометка «No peripheral vision»
const HELM_NOP = /barrel helm|greathelm|great helm|gas mask|space helmet|ведерный шлем|большой шлем|противогаз|космический шлем/i,
  NOTE_NOP = /no peripheral vision|нет бокового зрения|без бокового зрения/i;
// надетый предмет, который сужает обзор (или null)
function helmOf(ch) {
  const L = (ch && ch.data && ch.data.equip) || [];
  return (
    L.find(
      e =>
        !e.disabled &&
        !e.destroyed &&
        Inv.carried(L, e, 'equipped') &&
        Inv.worn(L, e) &&
        (NOTE_NOP.test(String(e.notes || '')) || HELM_NOP.test(`${e.en || ''} ${e.name || ''}`)) &&
        // шлемы скафандров с ТУ9 и выше бокового зрения не отнимают (примечание [7])
        !(
          /space helmet|космический шлем|helmet|шлем/i.test(`${e.en || ''} ${e.name || ''}`) &&
          Number(e.tl) >= 9 &&
          !NOTE_NOP.test(String(e.notes || ''))
        )
    ) || null
  );
}
const norm = a => ((((a + 180) % 360) + 360) % 360) - 180;
// система токена: персонаж — его система, статист — система сцены
const sysOf = (t, sc) => {
  const ch = t && t.charId && TS.chars[t.charId];
  return String((ch && ch.system) || (sc && sc.csys) || '');
};
const Facing = {
  COL,
  RING,
  // круг обзора вокруг токена: «gurps» (по умолчанию) — у GURPS и АвПП, «all» — у всех, «off» — нет
  ringOn(t, sc = TS.sc) {
    const m = sc && sc.faceRing;
    if (m === 'off' || !sc || sc.facing === false) return false;
    return m === 'all' || /gurps|avpp/.test(sysOf(t, sc));
  },
  // направление токена в градусах; не задано — «вверх»
  f: t => (Number.isFinite(Number(t && t.face)) ? Number(t.face) : 0),
  // направление задано (токен повернули рукой или движением): только тогда действуют правила направления
  has: t => !!t && Number.isFinite(Number(t.face)),
  // границы сторон по чертам зрения: [перед, бок] — половины углов в градусах (Basic Set, с. 385, 151)
  edges(t) {
    const s = Facing.sight(t);
    if (s.v360 || s.pv) return [FRONT, SIDE];
    if (s.tunnel) return [30, FRONT];
    if (s.nop) return [FRONT, FRONT];
    return [FRONT, SIDE];
  },
  // зоны круга: [середина, половина угла, цвет] по чертам (Basic Set, с. 74, 34, 151, 390–391):
  // перед — зеленый; бока — желтый (защита −2), с Peripheral Vision и 360° Vision — зеленый (штрафа нет);
  // тыл — красный (защиты нет), с Peripheral Vision — желтый (защита −2), с 360° Vision — желтый (парирование −2, блока нет)
  zones(t) {
    const s = Facing.sight(t),
      f = Facing.f(t),
      [fr, sd] = Facing.edges(t),
      back = s.v360 || s.pv ? RING.pen : RING.blind;
    if (s.v360 || s.pv)
      return [
        [f, sd, RING.see],
        [f + 180, 180 - sd, back],
      ];
    const z = [[f, fr, RING.see]];
    if (sd > fr) z.push([f + (fr + sd) / 2, (sd - fr) / 2, RING.pen], [f - (fr + sd) / 2, (sd - fr) / 2, RING.pen]);
    z.push([f + 180, 180 - sd, back]);
    return z;
  },
  // контур токена с прозрачной формой (мастерская токенов: шестиугольник, квадрат, волна…): для каждого из N углов —
  // доля половины стороны до края непрозрачной части. Портрет без прозрачности — null (токен круглый)
  profile(im) {
    if (!im || !im.width) return null;
    if (PROF.has(im)) return PROF.get(im);
    let out = null;
    try {
      const S = 96,
        cv = document.createElement('canvas');
      cv.width = cv.height = S;
      const g = cv.getContext('2d', { willReadFrequently: true }),
        k = Math.min(S / im.width, S / im.height);
      g.drawImage(im, (S - im.width * k) / 2, (S - im.height * k) / 2, im.width * k, im.height * k);
      const A = g.getImageData(0, 0, S, S).data;
      let clear = 0;
      for (let i = 3; i < A.length; i += 4) if (A[i] < 16) clear++;
      if (clear > S * S * 0.04) {
        const r = new Float32Array(N),
          h = S / 2;
        for (let j = 0; j < N; j++) {
          const a = (j / N) * Math.PI * 2 - Math.PI / 2,
            ux = Math.cos(a),
            uy = Math.sin(a),
            far = h * Math.SQRT2;
          let d = 0;
          // от края к центру: первая заметно непрозрачная точка
          for (let q = far; q > 0; q -= 0.5) {
            const x = Math.round(h + ux * q),
              y = Math.round(h + uy * q);
            if (x < 0 || y < 0 || x >= S || y >= S) continue;
            if (A[(y * S + x) * 4 + 3] > 60) {
              d = q;
              break;
            }
          }
          r[j] = Math.max(0.3, d / h);
        }
        out = r;
      }
    } catch {
      out = null;
    }
    PROF.set(im, out);
    return out;
  },
  // радиус контура под углом deg (0 — вверх, по часовой); без контура — 1
  pr(P, deg) {
    if (!P) return 1;
    const f = ((((deg % 360) + 360) % 360) / 360) * N,
      i = Math.floor(f) % N,
      j = (i + 1) % N,
      u = f - Math.floor(f);
    return P[i] * (1 - u) + P[j] * u;
  },
  // путь по контуру (или окружности) радиуса R·r(θ) + pad от a0 до a1 градусов
  arcPath(c, P, cx, cy, R, pad, a0, a1, move = true) {
    const st = Math.max(2, Math.ceil((a1 - a0) / 3));
    for (let k = 0; k <= st; k++) {
      const d = a0 + ((a1 - a0) * k) / st,
        rr = R * Facing.pr(P, d) + pad,
        a = ((d - 90) * Math.PI) / 180,
        x = cx + Math.cos(a) * rr,
        y = cy + Math.sin(a) * rr;
      if (k === 0 && move) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
  },
  // нарисовать круг обзора: тонкая линия вокруг токена; P — контур формы токена (повторяет рамку), R — половина размера
  ring(c, t, cx, cy, R, pad, w, P = null) {
    // направление не задано: ровное серое кольцо без зон (правила направления к токену пока не применяются)
    if (!Facing.has(t)) {
      c.beginPath();
      Facing.arcPath(c, P, cx, cy, R, pad, 0, 360);
      c.strokeStyle = 'rgba(150,170,185,0.75)';
      c.lineWidth = w * 0.7;
      c.stroke();
      return;
    }
    for (const [mid, half, [Rr, G, B]] of Facing.zones(t)) {
      c.beginPath();
      Facing.arcPath(c, P, cx, cy, R, pad, mid - half + 2.5, mid + half - 2.5);
      c.strokeStyle = `rgba(${Rr},${G},${B},1)`;
      c.lineWidth = w;
      c.lineJoin = 'round';
      c.stroke();
    }
  },
  // зрение по направлению: «gurps» (по умолчанию) — только у GURPS и АвПП, «all» — у всех систем, false — выключено
  visOn(t, sc = TS.sc) {
    const m = sc && sc.faceVis;
    if (m === false || m === 'off') return false;
    if (m === true || m === 'all') return true;
    return /gurps|avpp/.test(sysOf(t, sc));
  },
  on: (sc = TS.sc) => !!sc && sc.facing !== false,
  // шаг поворота: грань гекса — 60°, на квадратах и без сетки — 45°
  step: (sc = TS.sc) => (sc && sc.grid && sc.grid.type === 'hex' ? 60 : 45),
  // первая грань: гексы стола стоят острым верхом (grid-snap.js), «вверх» у них угол, а грани — 30°, 90°, 150°…
  // (до 27.12.2026 направление вставало в углы — замечание автора; Basic Set, с. 385: токен смотрит на грань гекса)
  base: (sc = TS.sc) => (Facing.step(sc) === 60 ? 30 : 0),
  // направление на точку из центра (cx, cy): 0 — вверх, по часовой
  dir: (cx, cy, x, y) => (Math.atan2(x - cx, cy - y) * 180) / Math.PI,
  // угол точки относительно направления токена: от −180 до 180 (плюс — справа)
  rel: (t, cx, cy, x, y) => norm(Facing.dir(cx, cy, x, y) - Facing.f(t)),
  // сторона, с которой точка относительно токена: front, side, back (нет направления — null)
  arc(t, cx, cy, x, y) {
    if (!Facing.has(t)) return null;
    // граница сектора относится к следующей стороне: на квадратной сетке клетка точно сбоку (90°) — бок
    const a = Math.abs(Facing.rel(t, cx, cy, x, y)),
      [fr, sd] = Facing.edges(t);
    return a < fr - EPS ? 'front' : a < sd - EPS ? 'side' : 'back';
  },
  // правая или левая сторона (для щита и одноручного оружия)
  hand: (t, cx, cy, x, y) => (Facing.rel(t, cx, cy, x, y) >= 0 ? 'right' : 'left'),
  // особенности зрения у персонажа: Peripheral Vision, 360° Vision (английское имя черты или русский перевод)
  sight(t) {
    const ch = t && t.charId && TS.chars[t.charId],
      L = (ch && ch.data && ch.data.traits) || [],
      NOP = /no peripheral vision|без бокового зрения|нет бокового зрения|без периферийного|нет периферийного/i,
      // недостаток «Без бокового зрения» тоже содержит слова «peripheral vision» — его не считать преимуществом
      has = (re, not) =>
        L.some(x => re.test(`${x.en || ''} ${x.name || ''}`) && !(not && not.test(`${x.en || ''} ${x.name || ''}`))) || false;
    // надетый шлем дает недостаток «Нет бокового зрения» (с. 284), поэтому и Peripheral Vision, пока он надет, не действует
    const helm = ch && /gurps|avpp/.test(String(ch.system || '')) ? helmOf(ch) : null;
    return {
      helm: helm ? String(helm.name || helm.en || '') : '',
      pv: !helm && (!!(t && t.pv) || has(/peripheral vision|периферийн|боковое зрение/i, NOP)),
      v360: !!(t && t.v360) || has(/360\s*°?\s*vision|зрение 360|круговое зрение/i),
      // недостатки Basic Set, с. 151: «Без бокового зрения» (дуга 120°) и «Туннельное зрение» (60°)
      nop: !!(t && t.nop) || !!helm || has(NOP),
      tunnel: !!(t && t.tunnel) || has(/tunnel vision|туннельное зрение/i),
    };
  },
  // половина передней стороны в градусах: три передних гекса — 90, «Туннельное зрение» — 30
  half(t) {
    return Facing.edges(t)[0];
  },
  // половина ДУГИ ЗРЕНИЯ для обзора и дальних атак (Basic Set, с. 74 и 151): обычный человек — 120° спереди и по 30° боковых, всего 180°
  // (половина 90); Peripheral Vision — 180° и по 30° — 240° (120); «Без бокового зрения» — 120° (60); «Туннельное зрение» — 60° (30);
  // 360° — 180. Передние гексы для ближнего боя — Facing.half (90, три передних гекса).
  visHalf(t) {
    const s = Facing.sight(t);
    return s.v360 ? 180 : s.tunnel ? 30 : s.nop ? 60 : s.pv ? 120 : 90;
  },
  // повернуть на k шагов (знак — направление); без направления — от «вверх»
  turn(t, k, sc = TS.sc) {
    const s = Facing.step(sc),
      b = Facing.base(sc),
      n = (Facing.f(t) - b) / s,
      // повернут между гранями — на ближайшую в сторону поворота
      from = k > 0 ? Math.floor(n + 1e-6) : Math.ceil(n - 1e-6);
    t.face = (((b + (from + k) * s) % 360) + 360) % 360;
    return t.face;
  },
  // повернуть на d градусов
  turnDeg(t, d) {
    t.face = (((Facing.f(t) + d) % 360) + 360) % 360;
    return t.face;
  },
  // повернуть по ходу движения (из старой точки в новую): на гексах — к грани, ближайшей к линии движения; на квадратах и
  // без сетки — точно по линии
  toward(t, ox, oy, nx, ny, sc = TS.sc) {
    if (Math.hypot(nx - ox, ny - oy) < 1) return false;
    const a = Facing.dir(ox, oy, nx, ny),
      b = Facing.base(sc);
    t.face = (((b ? Math.round((a - b) / 60) * 60 + b : Math.round(a)) % 360) + 360) % 360;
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
