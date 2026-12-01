import { numRu } from './util.js';
import { QE, QT, FEAT, ADT, BADT, ST, CL } from './mass-data.js';
// Массовый бой (GURPS Mass Combat): общее состояние экрана и расчеты без записи — СО элементов и армий, цены,
// превосходство классов, модификаторы стратегий, проверка выбора стратегий, особенности войск.
// Страницы в комментариях («с. N») — по копии книги пользователя (перевод AntiFriz).
// VTT Workshop © Sardor Isakhodjaev

// общее состояние: данные (армии и бой), справочник элементов, корень экрана; draw ставит mass.js
export const M = {
  db: { armies: [], battle: null },
  EL: [],
  root: null,
  draw: () => {},
  // источник случайных чисел (проверки подставляют свой)
  rand: () => Math.random(),
};
export const save = () => api.kvSet('mass', M.db);
export const army = id => M.db.armies.find(a => a.id === id);
export const fmt = n => numRu(n);
export const money = n => (n >= 1e6 ? fmt(n / 1e6) + 'М' : n >= 1e3 ? fmt(n / 1e3) + 'К' : fmt(n));
export const d6 = () => 1 + Math.floor(M.rand() * 6);
export const r3 = () => d6() + d6() + d6();
// успех и провал по Basic Set: критический успех 3–4 (5 при навыке 15+, 6 при 16+); критический провал 18,
// 17 при навыке до 15, на 10 и больше хуже навыка
export const critFail = (r, sk) => r === 18 || (r === 17 && sk <= 15) || r - sk >= 10;
export function rollVs(sk) {
  const r = r3(),
    crit = r <= 4 || (r === 5 && sk >= 15) || (r === 6 && sk >= 16),
    cf = critFail(r, sk),
    fail = !crit && (r > sk || r >= 17);
  return { r, sk, ok: !fail && !cf, crit, cf, by: sk - r };
}
export const adapted = f => !!(f && f.terr && ADT.includes(f.terr));
// цена элемента: i = 2 — создание, 3 — содержание. Фанатики создаются как Хорошие или Элитные за полцены надбавки (с. 11, 16)
export const costMul = (u, i) => {
  const f = u.f || {};
  let qt = QT[u.qt || 'avg'][i];
  if (i === 2 && f.fan && qt > 0) qt /= 2;
  let m = 1 + QE[u.qe || 'basic'][i] + qt;
  Object.keys(FEAT).forEach(k => f[k] && (m += FEAT[k][i - 2]));
  // приспособленность: +20% только к созданию, к содержанию +0% (английский оригинал, Terrain (Type), с. 8 и таблица с. 47)
  if (adapted(f) && i === 2) m += 0.2;
  return Math.max(0.2, m);
};
// наемники: создание за счет нанимателя — 0, плата — 1,5 содержания (1,25 при контракте на год и дольше) (с. 13);
// ополчение: создание как у обычного элемента, содержание бесплатно до двух месяцев в году в двух днях пути от дома,
// дальше — вполовину (с. 12)
export const raiseMul = u => ((u.f || {}).merc ? 0 : 1);
export const upkeepMul = u => {
  const f = u.f || {};
  if (f.merc) return f.merc === 'long' ? 1.25 : 1.5;
  if (f.mil === 'near') return 0;
  if (f.mil === 'far') return 0.5;
  return 1;
};
// ховеркрафт: элемент ТУ7+ с прибрежной или моторизованной мобильностью (с. 12)
export const canHover = u => (Number(u.tlNow) || u.tl) >= 7 && /Побережье|Мотор/.test(u.mob || '');
export const isWaterU = u => /Море|Побережье/.test(u.mob || '');
// СО одного элемента с учетом ТУ, качества и условий боя
export function unitTS(u, B) {
  if (u.tsOwn !== '' && u.tsOwn != null) {
    const t = Number(u.tsOwn) || 0;
    return cond(u, t, B);
  }
  let t = Number(u.ts) || 0;
  // вариант конца ТУ5 у отмеченных кораблей — половина СО (с. 34, сноска †); удвоения за ТУ у него нет
  if (u.t5 && u.late5) t /= 2;
  // удвоение СО за каждый ТУ после появления: у ТУ0–5 — вплоть до ТУ5 (с. 24), у ТУ6+ — пока ведущий считает тип годным (с. 30, 33, 36)
  const up = u.t5 && u.late5 ? 0 : Math.max(0, (Number(u.tlNow) || u.tl) - u.tl);
  if (u.dbl && up) t *= Math.pow(2, u.tl < 6 ? Math.min(up, 5 - u.tl) : up);
  // суперсолдаты: базовая СО ×2, качество применяется уже к удвоенной (с. 14)
  if ((u.f || {}).super) t *= 2;
  // модификаторы качества складываются: рыцари СО 15, Хорошие солдаты и Отличное снаряжение — 15 × 2,5 = 37,5 (с. 65)
  t *= Math.max(0, 1 + QE[u.qe || 'basic'][1] + QT[u.qt || 'avg'][1]);
  return cond(u, t, B);
}
// осада, где штурм против глухой обороны: раунд в 24 раза дольше, ночь и погода не учитываются (с. 61).
// Считается из текущих стратегий, а не запоминается: иначе после смены стратегии цифры на экране были бы от прошлого раунда
export const slowSiege = B => {
  if (!B || (B.kind || 'field') !== 'siege' || !B.side) return false;
  const def = B.besieged || 'b',
    atk = def === 'a' ? 'b' : 'a';
  return (B.side[atk] || {}).st === 'datk' && (B.side[def] || {}).st === 'ddef';
};
// переправа через реку, брод или мост (с. 46): одна сторона в защите, другая атакует — вернуть атакующего.
// Защитник, застигнутый врасплох, брод или мост не удерживает
export const riverSide = B => {
  if (!B || !B.river || !B.side) return '';
  const c = k => (ST[(B.side[k] || {}).st] || [])[1],
    def = ['a', 'b'].find(k => c(k) === 'defense'),
    atk = def && ['a', 'b'].find(k => k !== def && c(k) === 'attack');
  if (!atk || (B.surp || '').includes(def)) return '';
  return atk;
};
// подвижность элемента в бою: воздушная, водная (ховеркрафт — как прибрежный, если так выгоднее, с. 12)
const mobOf = u => ({
  air: /МВ|СВ/.test(u.mob || ''),
  water: isWaterU(u) || !!((u.f || {}).hover && canHover(u)),
});
// в плохую погоду десант без «всепогодных» своей особенностью не пользуется (с. 10, 46)
const amphOn = (u, B) => {
  const f = u.f || {};
  return !!f.amph && !(!!B.weather && !slowSiege(B) && !f.allw);
};
// у атакующего при переправе СО вдвое меньше: наземные без инженерного класса и без десанта (с. 46)
export const riverPen = (u, B) => {
  const m = mobOf(u);
  return !!B && !!B._side && B._side === riverSide(B) && !(m.air || m.water) && !(u.cls || []).includes('Инж') && !amphOn(u, B);
};
function cond(u, t, B) {
  if (!B) return t;
  const f = u.f || {},
    { air, water } = mobOf(u),
    K = B.kind || 'field',
    slow = slowSiege(B),
    wx = !!B.weather && !slow,
    amph = amphOn(u, B);
  // водный бой и десант (с. 61–62): считаются только элементы с нужной мобильностью; десант — с половиной СО в водном бою
  if (K === 'ocean') {
    if (!/Море|СВ/.test(u.mob || '')) {
      if (amph) t /= 2;
      else return 0;
    }
  }
  if (K === 'coast') {
    if (!(air || water)) {
      if (amph) t /= 2;
      else return 0;
    }
  }
  // водный десант: у высаживающегося наземные элементы без особенности десанта — с половиной СО (с. 61; полная СО
  // с особенностью — с. 12)
  if (K === 'amph' && B._side && B._side !== (B.besieged || 'b')) {
    if (!(air || water)) {
      if (!amph) t /= 2;
    }
  }
  if (riverPen(u, B)) t /= 2;
  if (!slow) {
    if (wx && (air || water) && !f.allw) t /= 2;
    // ночные существа видят ночь как день и наоборот; с особенностью «Ночной» штрафа нет вовсе (с. 13–14, 46)
    const dark = f.nightc ? !B.night : !!B.night;
    if (dark && !f.night) t /= 2;
  }
  if (adapted(f) && f.terr === B.terrain) t *= 2;
  return t;
}
// сниженная боеготовность армии (с. 19)
export const low = A => !!(A && A.ready && A.ready !== 'full');
// сторона боя без восставших: армия или две союзные армии как одна (с. 62): Стратегия — среднее вниз и −1
export const bArmy0 = (B, k) => {
  const A = army(B[k]),
    L = army(B[k + '2']);
  if (!A || !L || L === A) return A;
  const h = X => (low(X) ? X.units.map(u => ({ ...u, _h: 1 })) : X.units);
  return {
    id: A.id,
    name: A.name + ' + ' + L.name,
    skill: Math.floor(((Number(A.skill) || 0) + (Number(L.skill) || 0)) / 2) - 1,
    lead: Math.floor(((Number(A.lead) || Number(A.skill) || 0) + (Number(L.lead) || Number(L.skill) || 0)) / 2),
    units: [...h(A), ...h(L)],
    allied: [A, L],
    big: (sum(A, null).ts >= sum(L, null).ts ? A : L).name,
  };
};
// сторона боя: восставшие нелояльные элементы переходят на другую сторону (с. 11)
export const bArmy = (B, k) => {
  const base = bArmy0(B, k),
    rv = (B && B.revolt) || {},
    e = k === 'a' ? 'b' : 'a';
  if (!base || (!rv[k] && !rv[e])) return base;
  const other = bArmy0(B, e),
    wrap = (X, us) => (low(X) ? us.map(u => ({ ...u, _h: 1 })) : us),
    mine = base.units.filter(u => !(rv[k] && (u.f || {}).disl)),
    theirs = rv[e] && other ? other.units.filter(u => (u.f || {}).disl).map(u => ({ ...u, _rv: 1 })) : [];
  return { ...base, ready: 'full', units: [...wrap(base, mine), ...wrap(other, theirs)] };
};
export function sum(A, B, side) {
  if (B) B._side = side || '';
  const o = {
    ts: 0,
    cls: {},
    neu: {},
    dual: [],
    n: 0,
    raise: 0,
    maint: 0,
    days: 0,
    impN: 0,
    impTS: 0,
    fanN: 0,
    fanTS: 0,
    dislN: 0,
    dislTS: 0,
  };
  // высаживающийся при водном десанте (с. 61)
  const K = B ? B.kind || 'field' : '',
    atkAmph = !!B && K === 'amph' && !!B._side && B._side !== (B.besieged || 'b'),
    naval = ['ocean', 'coast', 'amph'].includes(K);
  let flagDone = false;
  // вклад элемента (или нескольких) с общей СО t в СО армии и классы
  const add = (u, t) => {
    const onlyC3 = (u.cls || []).length === 1 && u.cls[0] === 'УВ';
    // СО поддержки (в скобках) идет в общую СО на 10%, только УВ — 0 (с. 7, 38, 45); в осаде артиллерия — полностью (с. 60)
    const part = u.sup ? (onlyC3 ? 0 : B && K === 'siege' && (u.cls || []).includes('Арт') ? t : t * 0.1) : t;
    o.ts += part;
    const badCav = B && BADT.includes(B.terrain) && /Кон|Мотор/.test(u.mob || '') && !((u.f || {}).hover && B.terrain === 'Болотистый');
    // в превосходстве классов СО поддержки считается полностью (с. 47)
    const added = [];
    (u.cls || []).forEach(c => {
      if (c === 'Кав' && badCav) return;
      // при десанте кавалерия высаживающегося дает превосходство, только если у нее есть особенность десанта (с. 61)
      if (c === 'Кав' && atkAmph && !(u.f || {}).amph) return;
      o.cls[c] = (o.cls[c] || 0) + t;
      added.push(c);
    });
    (u.neu || []).forEach(c => {
      o.neu[c] = (o.neu[c] || 0) + t;
    });
    // нейтрализатор, который еще и принадлежит классу, не считается одновременно и тем, и другим (с. 47–48)
    if ((u.neu || []).length && added.length) o.dual.push({ neu: u.neu, cls: added, t });
    return part;
  };
  const river = [];
  (A ? A.units : []).forEach(u => {
    // сниженная боеготовность (с. 19): СО вдвое меньше
    const q = Math.max(0, Number(u.qty) || 0),
      k = low(A) || u._h ? 0.5 : 1,
      one = unitTS(u, B) * k,
      t = one * q,
      f = u.f || {};
    o.n += q;
    const part = add(u, t);
    if (f.imp || f.fan) {
      o.impN += q;
      o.impTS += part;
    }
    if (f.fan) {
      o.fanN += q;
      o.fanTS += part;
    }
    if (f.disl && !u._rv) {
      o.dislN += q;
      o.dislTS += part;
    }
    // флагман: один водный элемент с командующим — элемент УВ в водном бою и при десанте (с. 11)
    if (B && naval && f.flag && isWaterU(u) && q > 0 && !flagDone) {
      flagDone = true;
      o.cls['УВ'] = (o.cls['УВ'] || 0) + one;
    }
    if (B && riverPen(u, B) && q > 0) river.push({ u, one, q });
    const r1 = (u.raise || 0) * costMul(u, 2) * raiseMul(u);
    o.raise += r1 * q;
    o.maint += (u.maint || 0) * costMul(u, 3) * upkeepMul(u) * q;
    // время создания: неделя на каждые $10К цены элемента, не меньше 10 дней; элементы создаются одновременно (с. 17)
    if (q && r1) o.days = Math.max(o.days, Math.max(10, (r1 / 10000) * 7));
  });
  // переправа: атакующий проводит без штрафа столько элементов, сколько составляет 5 × СО его инженеров (с. 46).
  // Приложение выбирает за него самые сильные элементы
  if (river.length) {
    const eng = (A ? A.units : []).reduce(
      (s, u) => s + ((u.cls || []).includes('Инж') ? unitTS(u, B) * (low(A) || u._h ? 0.5 : 1) * Math.max(0, Number(u.qty) || 0) : 0),
      0
    );
    let free = Math.floor(5 * eng + 1e-9);
    o.riverFree = 0;
    river.sort((x, y) => y.one - x.one);
    for (const x of river) {
      if (free <= 0) break;
      const n = Math.min(free, x.q);
      free -= n;
      o.riverFree += n;
      // недостающая половина СО у освобожденных элементов
      add(x.u, x.one * n);
    }
  }
  return o;
}
// доля особенности в войске: по числу элементов и по СО, в процентах; берется большая (с. 11–12)
export const share = (s, key) => {
  const pn = s.n ? (s[key + 'N'] / s.n) * 100 : 0,
    pt = s.ts ? (s[key + 'TS'] / s.ts) * 100 : 0;
  return Math.max(pn, pt);
};
// мятеж нелояльных (с. 11): если их больше 10% СО войска — перед боем 3d против (процент СО нелояльных / 10) + 2.
// Дробь округляется вниз — наше прочтение, в книге округление не указано
export const revoltTarget = s => {
  const p = s.ts ? (s.dislTS / s.ts) * 100 : 0;
  return p > 10 ? Math.floor(p / 10 + 1e-9) + 2 : 0;
};
// таблица относительной СО (с. 45, 70)
export const relBonus = r =>
  r >= 50
    ? 20
    : r >= 30
      ? 18
      : r >= 20
        ? 16
        : r >= 15
          ? 14
          : r >= 10
            ? 12
            : r >= 7
              ? 10
              : r >= 5
                ? 8
                : r >= 3
                  ? 6
                  : r >= 2
                    ? 4
                    : r >= 1.5
                      ? 2
                      : 0;
// базовый модификатор стратегии обеих сторон (с. 45–47): относительная СО + превосходство классов (потери добавляются отдельно).
// Превосходство разведки в итог не входит: оно нужно только для рейда и состязания разведки (с. 46, 53, 70)
export function basics(B) {
  const A = bArmy(B, 'a'),
    E = bArmy(B, 'b'),
    sa = sum(A, B, 'a'),
    sb = sum(E, B, 'b'),
    K = B.kind || 'field',
    out = { a: { rel: 0, sup: {}, total: 0 }, b: { rel: 0, sup: {}, total: 0 }, sa, sb };
  if (sa.ts > 0 && sb.ts > 0) {
    const hi = sa.ts >= sb.ts ? 'a' : 'b',
      r = Math.max(sa.ts, sb.ts) / Math.min(sa.ts, sb.ts);
    out[hi].rel = relBonus(r);
    out.ratio = r;
    out.hi = hi;
  } else if (sa.ts > 0 || sb.ts > 0) {
    const hi = sa.ts > 0 ? 'a' : 'b';
    out[hi].rel = 20;
    out.hi = hi;
    out.ratio = Infinity;
  }
  // нейтрализаторы, которые пошли в дело (их сторона слабее в классе), не считаются в своих обычных классах (с. 47–48)
  const used = (S, T) => Object.keys(S.neu).filter(c => (S.neu[c] || 0) > 0 && (T.cls[c] || 0) > 0 && (S.cls[c] || 0) < (T.cls[c] || 0));
  const eff = (S, T) => {
    const u = used(S, T),
      cl = { ...S.cls };
    S.dual.forEach(d => {
      if (d.neu.some(c => u.includes(c))) d.cls.forEach(c => (cl[c] = Math.max(0, (cl[c] || 0) - d.t)));
    });
    return cl;
  };
  const ca = eff(sa, sb),
    cb = eff(sb, sa);
  Object.keys(CL).forEach(c => {
    // инженерное — в спланированном бою с лагерем, в городе, в осаде и при десанте (с. 46)
    if (c === 'Инж' && !B.eng && K !== 'siege' && K !== 'amph') return;
    // водное — обычно только в водных боях и десанте (с. 46)
    if (c === 'Вод' && !B.naval && K === 'field') return;
    if (c === 'Вод' && K === 'siege' && !B.naval) return;
    // осада: кавалерийское не считается (с. 60)
    if (K === 'siege' && c === 'Кав') return;
    // водный бой: только воздух, артиллерия, вода и УВ (с. 62)
    if ((K === 'ocean' || K === 'coast') && !['Воз', 'Арт', 'Вод', 'УВ'].includes(c)) return;
    let x = ca[c] || 0,
      y = cb[c] || 0;
    if (!x && !y) return;
    // нейтрализаторы идут в счет стороны с меньшей СО класса и не дают ей превосходства (с. 47)
    if (x < y) x = Math.min(y, x + (sa.neu[c] || 0));
    else if (y < x) y = Math.min(x, y + (sb.neu[c] || 0));
    const hi = x > y ? 'a' : y > x ? 'b' : '',
      S = hi === 'a' ? sa : sb;
    if (!hi) return;
    // класс меньше 1% общей СО превосходства не дает (с. 47)
    if (((hi === 'a' ? ca : cb)[c] || 0) < S.ts * 0.01) return;
    // соотношение округляется вниз; класс только у одной стороны — как «5:1 и больше» (с. 47, 71)
    const lo = Math.min(x, y),
      r = lo ? Math.floor(Math.max(x, y) / lo) : 5;
    let bn = r >= 5 ? 3 : r >= 3 ? 2 : r >= 2 ? 1 : 0;
    // встречный бой: −1 к превосходству в воздухе, артиллерийскому и УВ; осада всегда спланированный бой (с. 47, 61)
    if (B.meet && K !== 'siege' && ['Воз', 'Арт', 'УВ'].includes(c)) bn = Math.max(0, bn - 1);
    if (bn) out[hi].sup[c] = bn;
  });
  ['a', 'b'].forEach(
    k =>
      (out[k].total =
        out[k].rel +
        Object.entries(out[k].sup)
          .filter(([c]) => c !== 'Разв')
          .reduce((n, [, v]) => n + v, 0))
  );
  return out;
}
// модификатор выбранной стратегии с учетом превосходств (с. 51–53, 71); бонусы за превосходство — если оно дает хотя бы +1 (с. 51)
export function stratMod(k, st, sup, B) {
  let m = ST[st][2];
  const has = c => !!sup[c];
  if (st === 'datk' && has('Арт')) m += 1;
  if (st === 'ind') {
    if (has('УВ')) m = -2;
    if (B.lastInd[k]) m -= 2;
  }
  if (st === 'ddef' && has('Стр')) m = 2;
  if (st === 'mdef' && (has('Кав') || has('Вод'))) m += 1;
  if (st === 'parl') m = 0;
  if (st === 'raid') m += ['Воз', 'Кав', 'Вод', 'Разв'].filter(has).length;
  if (st === 'skir' && (has('Воз') || has('Арт') || has('Стр'))) m += 1;
  return m;
}
// таблица результатов боя: [потери проигравшего, потери победителя, изменение БП] (с. 55, 72–73)
export const lossRow = m =>
  m <= 0
    ? [10, 10, 0]
    : m <= 3
      ? [15, 10, 1]
      : m <= 6
        ? [20, 10, 2]
        : m <= 9
          ? [25, 5, 2]
          : m <= 14
            ? [30, 5, 3]
            : m <= 19
              ? [35, 0, 3]
              : [40, 0, 4];
// базовый шанс превратностей войны по потерям стороны за раунд (с. 56, 73)
export const misf = p => (p >= 40 ? 9 : p >= 30 ? 8 : p >= 20 ? 7 : p >= 10 ? 6 : p >= 5 ? 5 : 0);
// потери победителя после боя: вдвое меньше, до ближайших 5%; ровно посередине — вниз: 35% → 17,5% → 15% (с. 58)
export const halfWin = p => Math.max(0, Math.ceil((Number(p) || 0) / 2 / 5 - 0.5) * 5);
// ограничения выбора стратегии (с. 50–54, 60–61); пустая строка — выбор допустим
export function stratErr(B) {
  const K = B.kind || 'field',
    def = B.besieged || 'b',
    atkS = def === 'a' ? 'b' : 'a',
    first = !B.round,
    sp = B.surp || '';
  for (const k of ['a', 'b']) {
    const s = B.side[k],
      st = s.st,
      n = k === 'a' ? 'А' : 'Б',
      cat = ST[st][1],
      e = k === 'a' ? 'b' : 'a';
    if (K === 'siege' && k === def && !['aod', 'def', 'ddef', 'fw', 'mdef', 'parl', 'raid'].includes(st))
      return 'Осажденные могут выбрать только: Тотальную защиту, Защиту, Взвешенную защиту, Отступление с боем, Мобильную защиту, Переговоры или Рейд (вылазку) (Mass Combat, с. 60)';
    if (K === 'amph' && k === atkS && cat === 'defense' && !(B.pbSide === atkS && B.pb >= 1))
      return 'Высаживающийся не может выбирать защиту, пока не получит хотя бы +1 бонуса позиции (Mass Combat, с. 61)';
    if (sp.includes(k) && !['rally', 'fr'].includes(st))
      return `Сторона ${n} застигнута врасплох: только Восстановление строя или Полное отступление (Mass Combat, с. 51)`;
    if (st === 'rally' && !sp.includes(k))
      return `Восстановление строя выбирают только застигнутые врасплох (сторона ${n}) (Mass Combat, с. 52)`;
    if (first && B.ambush === k && cat === 'defense')
      return `Сторона ${n} устроила засаду: в первом раунде защитные стратегии ей недоступны (Mass Combat, с. 51)`;
    if (st === 'datk' || st === 'ddef') {
      if (B.meet && K !== 'siege') return 'Во встречном бою Взвешенная атака и Взвешенная защита недоступны (Mass Combat, с. 50)';
      if ((B.surp0 || '').includes(k))
        return `Сторона ${n} начала бой застигнутой врасплох: взвешенные стратегии ей недоступны (Mass Combat, с. 51–52)`;
    }
    if (st === 'ddef' && K !== 'siege') {
      if (!first) return 'Взвешенная защита вне осады разрешена только в первом раунде (Mass Combat, с. 52)';
      if (!(Number(s.db) > 0)) return `Взвешенная защита — только для стороны с бонусом защиты (сторона ${n}) (Mass Combat, с. 52)`;
    }
    if (s.desp) {
      if (['datk', 'ddef', 'skir'].includes(st))
        return 'Отчаянная стратегия не сочетается с Взвешенной атакой, Взвешенной защитой и Перестрелкой (Mass Combat, с. 54)';
      if ((Number(B.cas[k]) || 0) - (Number(B.cas[e]) || 0) < 25)
        return `Отчаянная стратегия доступна, только если потери стороны ${n} хотя бы на 25% больше, чем у противника (Mass Combat, с. 54)`;
    }
    // фанатики уже не дали командиру отступить или вести переговоры в этом раунде (с. 11)
    if ((B.fanBlock || {})[k] === B.round && ['fr', 'parl'].includes(st))
      return `Фанатики стороны ${n} не дают выбрать Полное отступление или Переговоры в этом раунде (Mass Combat, с. 11)`;
  }
  return '';
}
