import { reg } from './reg.js';
import { HTM, clone, esc, icon, numRu, sign, toast, uid, askOk } from './util.js';
import { Rules } from './rules.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Mass: () => Mass });
// Массовый бой по GURPS Mass Combat: армии из элементов, сила отряда (СО), превосходство классов,
// раунды боя (стратегия, бросок, потери, бонус позиции), превратности войны, итог.
// Таблицы и правила: GURPS Mass Combat — гл. 1–3 (элементы, качество), гл. 4 (бой), приложение Б (таблицы).
// Страницы в комментариях («с. N») — по копии книги пользователя (перевод AntiFriz); сверено 27.11.2026.
// VTT Workshop © Sardor Isakhodjaev
const Mass = (() => {
  let root,
    db,
    EL = [];
  // классы, по которым считается превосходство в наземном бою (Mass Combat, с. 7–9, 46)
  const CL = {
    Воз: 'в воздухе',
    Брн: 'брони',
    Арт: 'артиллерийское',
    УВ: 'управления войсками',
    Кав: 'кавалерии',
    Стр: 'стрелковое',
    Инж: 'инженерное',
    Вод: 'на воде',
    Разв: 'разведки',
  };
  const CLN = {
    Воз: 'Воздух',
    Брн: 'Броня',
    Арт: 'Артиллерия',
    УВ: 'Управление войсками',
    Кав: 'Кавалерия',
    Стр: 'Стрелки',
    Инж: 'Инженеры',
    Вод: 'Водные',
    Разв: 'Разведка',
  };
  // качество снаряжения и солдат: [название, СО, создание, содержание] (с. 16, 69); проценты складываются между собой
  // и с особенностями, сумма для цены не ниже −80% (с. 10)
  const QE = {
    fine3: ['Превосходное', 1.5, 2, 1.5],
    fine2: ['Отличное', 1, 1, 1],
    good: ['Хорошее', 0.5, 0.5, 0.5],
    basic: ['Базовое', 0, 0, 0],
    poor: ['Плохое', -0.25, -0.25, -0.25],
  };
  const QT = {
    elite: ['Элитные', 1, 2, 0.4],
    good: ['Хорошие', 0.5, 1, 0.2],
    avg: ['Средние', 0, 0, 0],
    inf: ['Плохие', -0.5, -0.5, -0.5],
  };
  const TERR = [
    'Равнинный',
    'Холмистый',
    'Горный',
    'Лесной',
    'Джунгли',
    'Болотистый',
    'Пустынный',
    'Арктический',
    'Застроенные районы',
    'Сельский',
    'Побережье',
  ];
  // плохая местность для кавалерии с ездовой и моторизованной мобильностью (с. 46)
  const BADT = ['Арктический', 'Джунгли', 'Горный', 'Болотистый'];
  // особенность «Приспособленность» бывает только к этим ландшафтам (с. 14)
  const ADT = ['Арктический', 'Пустынный', 'Джунгли', 'Горный', 'Болотистый', 'Лесной'];
  // надбавки особенностей к цене: [создание, содержание] (с. 10–14, 69). Приспособленность: +20% к обоим по тексту с. 14
  // (в таблице на с. 69 у содержания +0%)
  const FEAT = { amph: [0.2, 0.2], allw: [0.2, 0.2], night: [0.2, 0.2], herm: [0.2, 0.2], super: [2, 2], nightc: [0, 0] };
  const adapted = f => !!(f && f.terr && ADT.includes(f.terr));
  const costMul = (u, i) => {
    const f = u.f || {};
    let m = 1 + QE[u.qe || 'basic'][i] + QT[u.qt || 'avg'][i];
    Object.keys(FEAT).forEach(k => f[k] && (m += FEAT[k][i - 2]));
    if (adapted(f)) m += 0.2;
    return Math.max(0.2, m);
  };
  // стратегии (с. 51–53, 71: «Таблица боевых стратегий»)
  const ST = {
    aoa: ['Тотальная атака', 'attack', 2, '+5% потерь врагу при победе; свои потери удваиваются, если они не 0%'],
    atk: ['Атака', 'attack', 0, 'без особых правил'],
    datk: [
      'Взвешенная атака',
      'attack',
      1,
      'бонус защиты врага вдвое меньше; +1 при артиллерийском превосходстве; не во встречном бою и не для начавших бой врасплох',
    ],
    ind: ['Непрямая атака', 'attack', -3, 'степень успеха ×2 при победе (повторно ×1,5); −2 при превосходстве УВ вместо −3'],
    aod: ['Тотальная защита', 'defense', 2, 'проигрывая, теряет на 1 БП меньше; БП не получает; свои потери удваиваются, если они не 0%'],
    def: ['Защита', 'defense', 1, 'без особых правил'],
    ddef: [
      'Взвешенная защита',
      'defense',
      1,
      '+5% потерь врагу при победе или ничьей; +2 при стрелковом превосходстве; вне осады — только первый раунд спланированного боя и только с бонусом защиты',
    ],
    mdef: [
      'Мобильная защита',
      'defense',
      0,
      '+1 при превосходстве кавалерии или на воде; при поражении или ничьей враг +1 БП, а свои потери −5%',
    ],
    parl: ['Переговоры', 'defense', 0, 'если обе стороны выбрали Переговоры — пауза на раунд; если отклонены — как Защита, но с −1'],
    rally: [
      'Восстановление строя',
      'defense',
      -2,
      'только для застигнутых врасплох; после раунда бросок Лидерства−2, чтобы собрать войска',
    ],
    fw: ['Отступление с боем', 'retreat', 3, 'выход из боя при победе или ничьей; иначе враг +1 БП; потери врага вдвое меньше'],
    fr: ['Полное отступление', 'retreat', 8, 'бой проигран, войска уходят; свои потери −10%; врагу потерь нет; застигнутым врасплох −2'],
    raid: ['Рейд', 'raid', 0, '+1 за каждое превосходство: воздух, кавалерия, вода, разведка; только снижает БП врага'],
    skir: [
      'Перестрелка',
      'raid',
      2,
      '+1 при превосходстве воздуха, артиллерии или стрелков; степень успеха вдвое меньше; свои потери −5%; БП не дает',
    ],
  };
  const blankArmy = n => ({ id: uid(), name: n, skill: 12, units: [] });
  const blankBattle = () => ({
    a: '',
    b: '',
    terrain: 'Равнинный',
    night: false,
    weather: false,
    meet: false,
    eng: false,
    naval: false,
    river: false,
    surp: '',
    surp0: '',
    ambush: '',
    round: 0,
    cas: { a: 0, b: 0 },
    pb: 0,
    pbSide: '',
    indirect: { a: 0, b: 0 },
    lastInd: { a: false, b: false },
    over: '',
    side: {
      a: { st: 'atk', risk: 0, hero: 0, db: 0, spec: 0, desp: false },
      b: { st: 'def', risk: 0, hero: 0, db: 0, spec: 0, desp: false },
    },
    log: [],
  });
  async function load() {
    db = (await api.kvGet('mass', null)) || { armies: [], battle: blankBattle() };
    db.battle = db.battle || blankBattle();
    try {
      EL = await api.assetJson('data/masscombat.json');
    } catch (e) {
      EL = [];
    }
  }
  const save = () => api.kvSet('mass', db);
  const army = id => db.armies.find(a => a.id === id);
  const money = n => (n >= 1e6 ? fmt(n / 1e6) + 'М' : n >= 1e3 ? fmt(n / 1e3) + 'К' : fmt(n));
  const fmt = n => numRu(n);
  // СО одного элемента с учетом ТУ, качества и условий боя
  function unitTS(u, B) {
    if (u.tsOwn !== '' && u.tsOwn != null) {
      let t = Number(u.tsOwn) || 0;
      return cond(u, t, B);
    }
    let t = Number(u.ts) || 0;
    // удвоение СО за каждый ТУ после появления: у ТУ0–5 — вплоть до ТУ5 (с. 24), у ТУ6+ — пока ведущий считает тип годным (с. 30, 33, 36)
    const up = Math.max(0, (Number(u.tlNow) || u.tl) - u.tl);
    if (u.dbl && up) t *= Math.pow(2, u.tl < 6 ? Math.min(up, 5 - u.tl) : up);
    // суперсолдаты: базовая СО ×2, качество применяется уже к удвоенной (с. 14)
    if ((u.f || {}).super) t *= 2;
    // модификаторы качества складываются: рыцари СО 15, Хорошие солдаты и Отличное снаряжение — 15 × 2,5 = 37,5 (с. 65)
    t *= Math.max(0, 1 + QE[u.qe || 'basic'][1] + QT[u.qt || 'avg'][1]);
    return cond(u, t, B);
  }
  // осада, где штурм против глухой обороны: раунд в 24 раза дольше, ночь и погода не учитываются (с. 61).
  // Считается из текущих стратегий, а не запоминается: иначе после смены стратегии цифры на экране были бы от прошлого раунда
  const slowSiege = B => {
    if (!B || (B.kind || 'field') !== 'siege' || !B.side) return false;
    const def = B.besieged || 'b',
      atk = def === 'a' ? 'b' : 'a';
    return (B.side[atk] || {}).st === 'datk' && (B.side[def] || {}).st === 'ddef';
  };
  // переправа через реку, брод или мост (с. 46): одна сторона в защите, другая атакует — вернуть атакующего.
  // Защитник, застигнутый врасплох, брод или мост не удерживает
  const riverSide = B => {
    if (!B || !B.river || !B.side) return '';
    const c = k => (ST[(B.side[k] || {}).st] || [])[1],
      def = ['a', 'b'].find(k => c(k) === 'defense'),
      atk = def && ['a', 'b'].find(k => k !== def && c(k) === 'attack');
    if (!atk || (B.surp || '').includes(def)) return '';
    return atk;
  };
  function cond(u, t, B) {
    if (!B) return t;
    const f = u.f || {},
      air = /МВ|СВ/.test(u.mob || ''),
      water = /Море|Побережье/.test(u.mob || ''),
      K = B.kind || 'field',
      slow = slowSiege(B),
      wx = !!B.weather && !slow,
      // в плохую погоду десант без «всепогодных» своей особенностью не пользуется (с. 10, 46)
      amph = !!f.amph && !(wx && !f.allw);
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
    // водный десант: у высаживающегося наземные элементы без особенности десанта — с половиной СО (с. 61)
    if (K === 'amph' && B._side && B._side !== (B.besieged || 'b')) {
      if (!(air || water)) {
        if (!amph) t /= 2;
      }
    }
    // переправа: наземные атакующие без инженерного класса и без десанта — СО вдвое меньше (с. 46)
    if (B._side && B._side === riverSide(B) && !(air || water) && !(u.cls || []).includes('Инж') && !amph) t /= 2;
    if (!slow) {
      if (wx && (air || water) && !f.allw) t /= 2;
      // ночные существа видят ночь как день и наоборот; с особенностью «Ночной» штрафа нет вовсе (с. 13–14, 46)
      const dark = f.nightc ? !B.night : !!B.night;
      if (dark && !f.night) t /= 2;
    }
    if (adapted(f) && f.terr === B.terrain) t *= 2;
    return t;
  }
  // сводка армии: общая СО (поддержка — 10%, только УВ — 0), СО по классам, нейтрализаторы, цена
  const low = A => !!(A && A.ready && A.ready !== 'full');
  // сторона боя: армия или две союзные армии как одна (с. 62): Стратегия — среднее вниз и −1
  const bArmy = (B, k) => {
    const A = army(B[k]),
      L = army(B[k + '2']);
    if (!A || !L || L === A) return A;
    const h = X => (low(X) ? X.units.map(u => ({ ...u, _h: 1 })) : X.units);
    return {
      id: A.id,
      name: A.name + ' + ' + L.name,
      skill: Math.floor(((Number(A.skill) || 0) + (Number(L.skill) || 0)) / 2) - 1,
      units: [...h(A), ...h(L)],
      allied: [A, L],
      big: (sum(A, null).ts >= sum(L, null).ts ? A : L).name,
    };
  };
  function sum(A, B, side) {
    if (B) B._side = side || '';
    const o = { ts: 0, cls: {}, neu: {}, dual: [], n: 0, raise: 0, maint: 0, days: 0 };
    // высаживающийся при водном десанте (с. 61)
    const atkAmph = !!B && B.kind === 'amph' && !!B._side && B._side !== (B.besieged || 'b');
    (A ? A.units : []).forEach(u => {
      // сниженная боеготовность (с. 19): СО вдвое меньше
      const q = Math.max(0, Number(u.qty) || 0),
        t = unitTS(u, B) * q * (low(A) || u._h ? 0.5 : 1);
      o.n += q;
      // СО поддержки (в скобках) идет в общую СО на 10%, только УВ — 0 (с. 7, 38, 45); в осаде артиллерия — полностью (с. 60)
      const onlyC3 = (u.cls || []).length === 1 && u.cls[0] === 'УВ';
      o.ts += u.sup ? (onlyC3 ? 0 : B && B.kind === 'siege' && (u.cls || []).includes('Арт') ? t : t * 0.1) : t;
      const badCav = B && BADT.includes(B.terrain) && /Кон|Мотор/.test(u.mob || '');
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
      const r1 = (u.raise || 0) * costMul(u, 2);
      o.raise += r1 * q;
      o.maint += (u.maint || 0) * costMul(u, 3) * q;
      // время создания: неделя на каждые $10К цены элемента, не меньше 10 дней; элементы создаются одновременно (с. 17)
      if (q && r1) o.days = Math.max(o.days, Math.max(10, (r1 / 10000) * 7));
    });
    return o;
  }
  // таблица относительной СО (с. 45, 70)
  const relBonus = r =>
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
  function basics(B) {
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
  function stratMod(k, st, sup, B) {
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
  const lossRow = m =>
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
  const d6 = () => 1 + Math.floor(Math.random() * 6),
    r3 = () => d6() + d6() + d6();
  // базовый шанс превратностей войны по потерям стороны за раунд (с. 56, 73)
  const misf = p => (p >= 40 ? 9 : p >= 30 ? 8 : p >= 20 ? 7 : p >= 10 ? 6 : p >= 5 ? 5 : 0);
  // потери победителя после боя: вдвое меньше, до ближайших 5%; ровно посередине — вниз: 35% → 17,5% → 15% (с. 58)
  const halfWin = p => Math.max(0, Math.ceil((Number(p) || 0) / 2 / 5 - 0.5) * 5);
  // ограничения выбора стратегии (с. 50–54, 60–61); пустая строка — выбор допустим
  function stratErr(B) {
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
    }
    return '';
  }
  // один раунд боя (этапы — с. 48–57, 71)
  function round() {
    const B = db.battle,
      A = bArmy(B, 'a'),
      E = bArmy(B, 'b');
    if (!A || !E) return toast('Выбери обе армии', 'bad');
    if (B.over) return toast('Бой окончен. Начни новый.', 'bad');
    const K = B.kind || 'field',
      def = B.besieged || 'b',
      atkS = def === 'a' ? 'b' : 'a',
      err = stratErr(B);
    if (err) return toast(err, 'bad');
    const slow = slowSiege(B),
      first = !B.round,
      sp = B.surp || '';
    const bs = basics(B),
      S = { a: { ...B.side.a }, b: { ...B.side.b } },
      L = [],
      nm = { a: A.name, b: E.name },
      cat = k => ST[S[k].st][1];
    if (K === 'siege')
      L.push(`Осада: раунд длится ${slow ? 'в 24 раза' : 'в 4 раза'} дольше обычного${slow ? '; ночь и погода не учитываются' : ''}.`);
    // особые случаи (с. 53): обе стороны на переговорах — пауза на раунд, бонус позиции сохраняется
    if (S.a.st === 'parl' && S.b.st === 'parl') {
      B.round++;
      B.log.unshift({
        r: B.round,
        lines: [
          ...L,
          'Обе стороны выбрали Переговоры: бой приостановлен на раунд, бросков нет, позиции и бонус позиции сохраняются. Если переговоры сорвутся, выберите стратегии заново.',
        ],
      });
      save();
      return draw();
    }
    // тупик: обе стороны в обороне (отклоненные Переговоры считаются Защитой) — обе стратегии заменяются Перестрелкой
    if (cat('a') === 'defense' && cat('b') === 'defense') {
      S.a.st = S.b.st = 'skir';
      L.push('Обе стороны в обороне — тупик: обе стратегии заменены на Перестрелку.');
    }
    const ret = k => cat(k) === 'retreat',
      o = k => (k === 'a' ? 'b' : 'a');
    if ((ret('a') && ret('b')) || (ret('a') && cat('b') === 'defense') || (ret('b') && cat('a') === 'defense')) {
      B.round++;
      B.over = 'Бой прекращен: отступающие разорвали контакт без потерь в этом раунде.';
      B.log.unshift({ r: B.round, lines: [B.over] });
      save();
      return draw();
    }
    const R = {};
    ['a', 'b'].forEach(k => {
      const s = S[k],
        sk = Number((k === 'a' ? A : E).skill) || 10,
        // каждые 5% потерь — −1 к базовому модификатору (с. 45, 55)
        casMod = -Math.floor(B.cas[k] / 5),
        sm = stratMod(k, s.st, bs[k].sup, B);
      // бонус защиты — только при защитной стратегии; у устроившего засаду — в первом раунде при любой (с. 48, 51)
      let dbn = cat(k) === 'defense' || (first && B.ambush === k) ? Number(s.db) || 0 : 0;
      if (dbn && S[o(k)].st === 'datk') dbn = Math.floor(dbn / 2);
      const pb = B.pbSide === k ? B.pb : 0,
        desp = s.desp ? 4 : 0,
        // отступление с плацдарма при десанте −4 (с. 61); полное отступление застигнутых врасплох −2 (с. 53)
        frS = (K === 'amph' && k === atkS && cat(k) === 'retreat' ? -4 : 0) + (s.st === 'fr' && sp.includes(k) ? -2 : 0);
      const eff =
          sk +
          bs[k].total +
          casMod +
          sm +
          dbn +
          (Number(s.risk) || 0) +
          (Number(s.hero) || 0) +
          (Number(s.spec) || 0) +
          pb +
          desp +
          frS -
          Math.abs(Number(s.split) || 0) -
          (B.chem && B.chem[k] ? 2 : 0),
        roll = r3();
      R[k] = {
        eff,
        roll,
        mos: eff - roll,
        parts: HTM`навык ${sk}, базовый ${sign(bs[k].total)}, потери ${sign(casMod)}, стратегия ${sign(sm)}${dbn ? ', защита ' + sign(dbn) : ''}${s.risk ? ', риск ' + sign(Number(s.risk)) : ''}\
          ${s.hero ? ', действия героев ' + sign(Number(s.hero)) : ''}${s.spec ? ', особое ' + sign(Number(s.spec)) : ''}${pb ? ', БП ' + sign(pb) : ''}${desp ? ', отчаянная +4' : ''}\
          ${frS ? ', трудный отход ' + sign(frS) : ''}`,
      };
      L.push(
        `${nm[k]}: ${ST[s.st][0]}${s.desp ? ' (отчаянная)' : ''} — цель ${eff} (${R[k].parts}); бросок ${roll}, ${
          R[k].mos >= 0 ? 'успех на ' + R[k].mos : 'провал на ' + -R[k].mos
        }.`
      );
    });
    let w = R.a.mos > R.b.mos ? 'a' : R.b.mos > R.a.mos ? 'b' : '',
      margin = Math.abs(R.a.mos - R.b.mos);
    if (w && S[w].st === 'ind') {
      margin = B.indirect[w] ? Math.ceil(margin * 1.5) : margin * 2;
      L.push(`Непрямая атака: степень успеха ${B.indirect[w] ? '×1,5' : '×2'} = ${margin}.`);
    }
    if (w && S[w].st === 'skir') {
      margin = Math.floor(margin / 2);
      L.push(`Перестрелка: степень успеха вдвое меньше = ${margin}.`);
    }
    const row = lossRow(w ? Math.max(margin, 0) : 0),
      tie = !w || margin === 0;
    if (tie) w = '';
    const loss = { a: 0, b: 0 };
    if (tie) {
      loss.a = loss.b = 10;
    } else {
      loss[o(w)] = row[0];
      loss[w] = row[1];
    }
    // поправки стратегий к потерям (с. 51–53)
    ['a', 'b'].forEach(k => {
      const s = S[k].st,
        e = o(k),
        won = w === k;
      if (s === 'aoa' && won) loss[e] += 5;
      if (s === 'ddef' && (won || tie)) loss[e] += 5;
    });
    ['a', 'b'].forEach(k => {
      const s = S[k].st,
        e = o(k);
      if (s === 'fw') loss[e] = Math.floor(loss[e] / 2);
      if (s === 'fr') loss[e] = 0;
    });
    ['a', 'b'].forEach(k => {
      const s = S[k].st;
      // мобильная защита: −5% только при поражении или ничьей; перестрелка — всегда (с. 52–53)
      if ((s === 'mdef' && w !== k) || s === 'skir') loss[k] = Math.max(0, loss[k] - 5);
      if (s === 'fr') loss[k] = Math.max(0, loss[k] - 10);
      if ((s === 'aoa' || s === 'aod') && loss[k] > 0) loss[k] *= 2;
      if (S[k].desp) loss[k] += 10;
    });
    // бонус позиции (с. 55–56): у него только одна сторона; сначала снимается БП проигравшего, остаток идет победителю
    let dpb = tie ? 0 : row[2];
    const gain = (k, n, canGain) => {
      if (!n) return;
      const e = o(k);
      if (B.pbSide === e && B.pb > 0) {
        // Тотальная защита: проигравший теряет на 1 БП меньше (с. 52)
        const cut = S[e].st === 'aod' ? Math.max(0, n - 1) : n,
          left = B.pb - cut;
        if (left >= 0) {
          B.pb = left;
          if (!left) B.pbSide = '';
          n = 0;
        } else {
          B.pb = 0;
          B.pbSide = '';
          n = -left;
        }
      }
      if (n > 0 && canGain) {
        B.pb = (B.pbSide === k ? B.pb : 0) + n;
        B.pbSide = k;
      }
    };
    if (w) {
      const s = S[w].st,
        e = o(w);
      if (ST[s][1] === 'attack') gain(w, dpb, true);
      else if (s === 'raid') gain(w, dpb, false);
      if (S[e].st === 'mdef' || S[e].st === 'fw') gain(w, 1, true);
    }
    if (tie)
      ['a', 'b'].forEach(k => {
        if (S[k].st === 'mdef') gain(o(k), 1, true);
      });
    // потери тыла: при отступлении и от рейда по тылам (с. 53)
    B.rear = B.rear || { a: 0, b: 0 };
    ['a', 'b'].forEach(k => {
      const s = S[k].st,
        e = o(k);
      if ((s === 'fr' || (s === 'fw' && w === e)) && loss[k]) {
        B.rear[k] = Math.min(100, B.rear[k] + loss[k]);
        L.push(`Тыл ${nm[k]}: потери ${loss[k]}% (отступление) — всего ${B.rear[k]}%.`);
      }
      if (s === 'raid' && w === k && loss[e] && S[k].rear) {
        B.rear[e] = Math.min(100, B.rear[e] + loss[e]);
        L.push(`Рейд по тылам: потери ${loss[e]}% нанесены тылу ${nm[e]} (всего ${B.rear[e]}%), а не боевым частям.`);
        loss[e] = 0;
      }
    });
    B.cas.a = Math.min(100, B.cas.a + loss.a);
    B.cas.b = Math.min(100, B.cas.b + loss.b);
    B.round++;
    ['a', 'b'].forEach(k => {
      if (S[k].st === 'ind') B.indirect[k]++;
      B.lastInd[k] = S[k].st === 'ind';
    });
    L.push(tie ? 'Ничья.' : `Раунд выиграл: ${nm[w]}, степень успеха ${margin}.`);
    L.push(`Потери за раунд: ${nm.a} ${loss.a}%, ${nm.b} ${loss.b}%. Всего: ${nm.a} ${B.cas.a}%, ${nm.b} ${B.cas.b}%.`);
    L.push(B.pb ? `Бонус позиции: ${nm[B.pbSide]} ${sign(B.pb)}.` : 'Бонуса позиции нет.');
    ['a', 'b'].forEach(k => {
      if (S[k].st === 'rally' && sp.includes(k) && B.cas[k] < 100)
        L.push(`${nm[k]}: бросок Лидерства−2 командира. При успехе войска собраны — сними отметку «застигнута врасплох» (с. 52).`);
    });
    // превратности войны (с. 56–57)
    ['a', 'b'].forEach(k => {
      const base = misf(loss[k]);
      if (base)
        L.push(
          HTM`Превратности войны, ${nm[k]}: бросок 3d6 за командира и каждого героя; ранен при результате не больше ${base}${S[k].desp ? ' +1 (отчаянная стратегия)' : ''} \
            + его модификатор риска (командир: ${base + (Number(S[k].risk) || 0) + (S[k].desp ? 1 : 0)}); +1 с Фанатичным или Несдержанным элементом, −1 с элементом поддержки \
            или в тылу. Ранение 2d−1 ЕЖ; критический успех — 6d или сдаться. Новый командир сразу бросает Лидерство: провал — войска застигнуты врасплох.`
        );
    });
    // исход (с. 57)
    const frK = ['a', 'b'].find(k => S[k].st === 'fr'),
      fwK = ['a', 'b'].find(k => S[k].st === 'fw' && (w === k || tie));
    ['a', 'b'].forEach(k => {
      // уничтоженная армия теряет и тыл (с. 59)
      if (B.cas[k] >= 100 && B.rear[k] < 100) {
        B.rear[k] = 100;
        L.push(`${nm[k]}: армия уничтожена — силы тылового обеспечения тоже.`);
      }
    });
    if (B.cas.a >= 100 || B.cas.b >= 100)
      B.over =
        B.cas.a >= 100 && B.cas.b >= 100
          ? 'Взаимное уничтожение: обе армии дошли до 100% потерь.'
          : `Победа: ${nm[B.cas.a >= 100 ? 'b' : 'a']} — противник дошел до 100% потерь.`;
    else if (frK) B.over = `Победа: ${nm[o(frK)]} — ${nm[frK]} полностью отступает.`;
    else if (fwK) B.over = `Победа: ${nm[o(fwK)]} — ${nm[fwK]} вышел из боя, отступив с боем.`;
    if (B.over) {
      const win = /Победа: (.+?) —/.exec(B.over),
        wk = win ? (win[1] === nm.a ? 'a' : 'b') : '';
      L.push(B.over);
      if (wk) {
        const half = halfWin(B.cas[wk]),
          lk = o(wk);
        L.push(
          HTM`После боя: потери победителя (${nm[wk]}) уменьшаются вдвое с округлением до 5% — ${half}%; СО после боя ${fmt(bs['s' + wk].ts * (1 - half / 100))}. Проигравший \
            потерь не возвращает: ${B.cas[lk]}%, СО ${fmt(bs['s' + lk].ts * (1 - B.cas[lk] / 100))}; половина потерь — убитые, остальные бежали или сдались. Если победитель \
            преследует или остается на поле, потери пересчитываются.`
        );
        B.after = { [wk]: half, [lk]: B.cas[lk] };
        B.afterRaw = B.cas[wk];
      } else {
        // взаимное уничтожение: обе стороны считаются как победитель (с. 58)
        B.after = { a: halfWin(B.cas.a), b: halfWin(B.cas.b) };
        B.afterRaw = 0;
        L.push(`После боя обе армии собирают уцелевших: потери ${nm.a} ${B.after.a}%, ${nm.b} ${B.after.b}%.`);
      }
      L.push(lootLine(B, bs, wk, nm));
    }
    B.log.unshift({ r: B.round, lines: L });
    save();
    draw();
  }
  // добыча (с. 59): 1/5 цены создания проигравшего × его итоговый процент потерь; грабить поле 30 минут при 1–9 элементах,
  // вдвое дольше за каждый десятикратный рост числа элементов
  function lootLine(B, bs, wk, nm) {
    const n = bs.sa.n + bs.sb.n,
      mins = 30 * Math.pow(2, Math.max(0, String(Math.max(1, Math.floor(n))).length - 1)),
      time = mins < 60 ? mins + ' мин' : fmt(mins / 60) + ' ч',
      part = k => (bs['s' + k].raise * (B.cas[k] || 0)) / 100 / 5;
    if (!wk) return `Добыча на поле: ${nm.a} оставляет снаряжения примерно на $${money(part('a'))}, ${nm.b} — на $${money(part('b'))}.`;
    const lk = wk === 'a' ? 'b' : 'a';
    return `Добыча (если ${nm[wk]} держит поле): снаряжение примерно на $${money(part(lk))} (продать можно около 20% от этого), на сбор нужно ${time}.`;
  }
  // состязание разведки перед боем (с. 41–43, 70: «Состязание разведки», «Таблица ландшафта и неожиданности»)
  const TR = {
    Арктический: 6,
    'Застроенные районы': 6,
    Пустынный: 7,
    Холмистый: 6,
    Побережье: 6,
    Джунгли: 3,
    Горный: 4,
    Равнинный: 8,
    Сельский: 6,
    Болотистый: 4,
    Лесной: 5,
  };
  // критический провал по Basic Set: 18; 17 при навыке до 15; на 10 и больше хуже навыка
  const critFail = (r, sk) => r === 18 || (r === 17 && sk <= 15) || r - sk >= 10;
  function recon() {
    const B = db.battle,
      A = bArmy(B, 'a'),
      E = bArmy(B, 'b');
    if (!A || !E) return toast('Выбери обе армии', 'bad');
    const rc = (B.recon = B.recon || { a: { sk: 12, mod: 0 }, b: { sk: 12, mod: 0 } }),
      K = B.kind || 'field';
    // открытый океан — 8, остров, пляж, побережье — 6 (с. 70)
    let rate = K === 'ocean' ? 8 : K === 'coast' ? 6 : TR[B.terrain] || 6;
    if (B.night) rate = Math.ceil(rate / 2);
    if (B.weather) rate -= 1;
    rate = Math.max(1, rate);
    // бонусы превосходства разведки и в воздухе добавляются сами (с. 42, 70); до боя он считается спланированным
    const bs = basics({ ...B, meet: false }),
      supB = k => (bs[k].sup['Разв'] || 0) + (bs[k].sup['Воз'] || 0);
    const R = {};
    ['a', 'b'].forEach(k => {
      const eff = (Number(rc[k].sk) || 0) + (Number(rc[k].mod) || 0) + supB(k),
        roll = r3();
      R[k] = { eff, roll, mos: eff - roll, cf: critFail(roll, eff) };
    });
    const nm = { a: A.name, b: E.name },
      sb = k => (supB(k) ? `, превосходство ${sign(supB(k))}` : ''),
      L = [
        `Разведка. Рейтинг ландшафта ${rate}. ${nm.a}: цель ${R.a.eff}${sb('a')}, бросок ${R.a.roll}. ${nm.b}: цель ${R.b.eff}${sb('b')}, бросок ${R.b.roll}.`,
      ];
    const w = R.a.mos > R.b.mos ? 'a' : R.b.mos > R.a.mos ? 'b' : '',
      m = Math.abs(R.a.mos - R.b.mos);
    B.surp = B.surp0 = B.ambush = '';
    if (R.a.cf && R.b.cf) {
      // обе стороны провалились критически: встречный бой, обе застигнуты врасплох (с. 43)
      B.meet = true;
      B.surp = B.surp0 = 'ab';
      L.push('Обе стороны провалились критически: встречный бой, обе армии застигнуты врасплох (отметки поставлены).');
    } else if (w) {
      const lk = w === 'a' ? 'b' : 'a';
      if (m >= rate + 5) {
        B.ambush = w;
        B.surp = B.surp0 = lk;
        L.push(
          `${nm[w]} выигрывает на ${m} и устраивает засаду: в первом раунде ему доступна любая стратегия, кроме защитной, и бонус защиты при ней; ${nm[lk]} застигнут врасплох (отметки поставлены).`
        );
      } else if (m >= rate)
        L.push(
          `${nm[w]} выигрывает на ${m} и застает противника врасплох: если он начнет встречный бой, отметь «застигнута врасплох» у ${nm[lk]}; в спланированном бою — как инициатива.`
        );
      else
        L.push(
          `${nm[w]} выигрывает на ${m} и получает инициативу: выбирает спланированный или встречный бой; в спланированном бонус защиты у него.`
        );
      B.meet = false;
    } else {
      const d = d6();
      const pitched = d <= rate;
      B.meet = !pitched;
      L.push(`Ничья. Бросок 1d: ${d} — ${pitched ? 'спланированный бой' : 'встречный бой (отметка поставлена)'}.`);
    }
    B.log.unshift({ r: 0, lines: L });
    save();
    draw();
  }
  // преследование отступающих (с. 57–58): бросок 1d, если командир не удержал войска броском Лидерства.
  // Преследование и стоянка меняют потери до того, как потери победителя уменьшаются вдвое (с. 58)
  function pursuit(force) {
    const B = db.battle,
      win = /Победа: (.+?) —/.exec(B.over || '');
    if (!win || !B.after || B.pursued) return;
    const A = bArmy(B, 'a'),
      wk = win[1] === A.name ? 'a' : 'b',
      lk = wk === 'a' ? 'b' : 'a',
      bs = basics(B),
      d = force || d6(),
      L = [];
    if (d <= 3) {
      const add = 5 + (bs[wk].sup['Кав'] ? 5 : 0) + (bs[wk].sup['Воз'] ? 5 : 0);
      B.after[lk] = Math.min(100, B.after[lk] + add);
      const rl = d6() * 5;
      B.rear = B.rear || { a: 0, b: 0 };
      B.rear[lk] = Math.min(100, B.rear[lk] + rl);
      L.push(
        `Преследование (1d: ${d}): потери проигравшего +${add}% — всего ${B.after[lk]}%. Его тыл теряет ${rl}% (всего ${B.rear[lk]}%).`
      );
    } else {
      const raw = Math.max(0, (B.afterRaw != null ? Number(B.afterRaw) : B.after[wk] * 2) - 5);
      B.afterRaw = raw;
      B.after[wk] = halfWin(raw);
      L.push(`Остались на поле (1d: ${d}): потери победителя −5% до уменьшения вдвое — ${raw}%, после боя ${B.after[wk]}%.`);
    }
    B.pursued = true;
    B.log.unshift({ r: B.round, lines: L });
    save();
    draw();
  }
  // ---------- экран ----------
  const unitRow = (A, u, i) =>
    HTM`<tr><td>${
      u.own
        ? HTM`<input data-mu="${A.id}|${i}|n" value="${esc(u.n)}" title="Название"><input data-mu="${A.id}|${i}|ts" type="number" step="0.5" value="${u.ts}" style="width:5rem" \
          title="СО одного элемента">\
          <input data-mu="${A.id}|${i}|clsTxt" value="${esc((u.cls || []).join(', '))}" placeholder="Классы: Кав, Стр…" title="Воз, Брн, Арт, УВ, Кав, Стр, Инж, \
          Вод, Разв">\
          <label class="chk small"><input type="checkbox" data-mf="${A.id}|${i}|supf"${u.sup ? ' checked' : ''}><span>поддержка (СО в скобках)</span>\
          </label>`
        : `<b>${esc(u.n)}</b>`
    }\
      <br>\
      <small class="muted">${[
        ...(u.cls || []).map(c => CLN[c] || c),
        ...(u.neu || []).map(c => 'против: ' + (CLN[c] || c)),
        u.tr ? 'транспорт ' + u.tr : '',
        u.sup ? 'поддержка' : '',
        u.mob === '0' ? 'перевозится' : u.mob,
      ]
        .filter(Boolean)
        .join(' · ')}</small>\
      </td>
    <td><input type="number" min="0" data-mu="${A.id}|${i}|qty" value="${u.qty}" style="width:4.5rem"></td>
    <td>\
      <input type="number" min="0" max="12" data-mu="${A.id}|${i}|tlNow" value="${u.tlNow ?? u.tl}" style="width:4rem" title="ТУ войска. У отмеченных элементов \
      СО удваивается за каждый ТУ после появления (ТУ ${u.tl})"${u.dbl ? '' : ' disabled'}>\
      </td>
    <td><select data-mu="${A.id}|${i}|qe">${Object.entries(QE)
      .map(([k, v]) => `<option value="${k}"${(u.qe || 'basic') === k ? ' selected' : ''}>${v[0]}</option>`)
      .join('')}</select>\
      </td>
    <td><select data-mu="${A.id}|${i}|qt">${Object.entries(QT)
      .map(([k, v]) => `<option value="${k}"${(u.qt || 'avg') === k ? ' selected' : ''}>${v[0]}</option>`)
      .join('')}</select>\
      </td>
    <td><label class="chk small"><input type="checkbox" data-mf="${A.id}|${i}|night"${(u.f || {}).night ? ' checked' : ''}>\
      <span>ночные</span></label><label class="chk small" title="Водный или воздушный десант"><input type="checkbox" data-mf="${A.id}|${i}|amph"${(u.f || {}).amph ? ' checked' : ''}\
      >\
      <span>десант</span></label><label class="chk small" title="Герметичный: защищен от химического оружия, при ядерном ударе теряет 40%">\
      <input type="checkbox" data-mf="${A.id}|${i}|herm"${(u.f || {}).herm ? ' checked' : ''}><span>герметичный</span>\
      </label><label class="chk small"><input type="checkbox" data-mf="${A.id}|${i}|allw"${(u.f || {}).allw ? ' checked' : ''}>\
      <span>всепогодные</span></label><label class="chk small" title="Ночные существа: ночь для них как день, а день как ночь; вместе с «ночными» — без \
      штрафа в любое время (с. 14)"><input type="checkbox" data-mf="${A.id}|${i}|nightc"${(u.f || {}).nightc ? ' checked' : ''}><span>ночные существа</span>\
      </label><label class="chk small" title="Суперсолдаты: базовая СО ×2, цена +200% (с. 14)"><input type="checkbox" data-mf="${A.id}|${i}|super"${
        (u.f || {}).super ? ' checked' : ''
      }><span>суперсолдаты</span></label><select data-mft="${A.id}|${i}" title="Приспособлены к ландшафту: СО ×2 в нем, цена +20% (с. 14)">\
      <option value="">ландшафт —</option>${ADT.map(t => `<option${(u.f || {}).terr === t ? ' selected' : ''}>${t}</option>`).join(
        ''
      )}</select>\
      </td>
    <td><input type="number" step="0.5" data-mu="${A.id}|${i}|tsOwn" value="${u.tsOwn ?? ''}" placeholder="${fmt(unitTS(u, null))}" style="width:5rem" \
      title="Своя СО одного элемента вместо расчетной">\
      </td>
    <td><b>${fmt(unitTS(u, null) * (Number(u.qty) || 0))}</b></td><td><button type="button" class="x" data-mudel="${A.id}|${i}" title="Убрать">×</button>\
      </td></tr>`;
  function armyHTML(A) {
    const s = sum(A, null),
      groups = [...new Set(EL.map(e => e.g))];
    return HTM`<section class="blk"><div class="row gap between"><input class="ms-n" data-ma="${A.id}|name" value="${esc(A.name)}">\
      <span class="row gap"><label class="f">Стратегия командира<input type="number" data-ma="${A.id}|skill" value="${A.skill}" style="width:5rem">\
      </label><button type="button" class="btn ghost sm" data-madup="${A.id}">Копировать</button><button type="button" class="btn danger sm" data-madel="${A.id}\
      ">Удалить</button>\
      </span></div>
      ${
        A.units.length
          ? HTM`<div class="ms-tw"><table class="g-sk ms-t"><tr><th>Элемент</th><th title="Количество">Кол.</th><th title="Технологический уровень">ТУ</th><th>Снаряжение</th><th>Солдаты</th>\
            <th title="Десант, всепогодные, ночные, герметичные, приспособленные: +20% к цене; суперсолдаты +200% (с. 69)">Особенности</th><th title="Своя сила отряда одного элемента вместо расчетной">Своя СО</th><th title="Сила отряда (Troop Strength)">СО</th><th></th></tr>${A.units.map((u, i) => unitRow(A, u, i)).join('')}</table>\
            </div>`
          : '<p class="muted">Элементов нет. Добавь из списка ниже.</p>'
      }\
      
      \
      <div class="row gap">\
      <select data-maadd="${A.id}"><option value="">+ элемент из книги…</option>${groups
        .map(
          g =>
            HTM`<optgroup label="${esc(g)}">${EL.filter(e => e.g === g)
              .map(e => `<option value="${EL.indexOf(e)}">${esc(e.n)} — СО ${e.sup ? '(' + e.ts + ')' : e.ts}, ТУ${e.tl}</option>`)
              .join('')}\
              </optgroup>`
        )
        .join('')}\
      </select>\
      <button type="button" class="btn ghost sm" data-maown="${A.id}">+ свой элемент</button></div>
      <p><b>Элементов: ${s.n} · СО ${fmt(s.ts)}</b> <span class="muted">· ${
        Object.entries(s.cls)
          .map(([c, v]) => `${CLN[c] || c} ${fmt(v)}`)
          .join(' · ') || 'без особых классов'
      }${
        Object.keys(s.neu).length
          ? ' · нейтрализует: ' +
            Object.entries(s.neu)
              .map(([c, v]) => `${CLN[c] || c} ${fmt(v)}`)
              .join(', ')
          : ''
      }</span>\
      <br><small class="muted">Создание $${money(s.raise)}${
        s.days ? ` (не меньше ${fmt(Math.ceil(s.days))} дн.; за двойную цену — 75% срока, за четверную — 50%)` : ''
      } · содержание $${money(s.maint)} в месяц</small></p>
      ${
        A.units.length
          ? `<div class="row gap"><button type="button" class="btn ghost sm" data-madet="${A.id}">Выделить отряд</button></div>${logiHTML(A)}`
          : ''
      }\
      </section>`;
  }
  function sideHTML(k, A, bs, B) {
    const s = B.side[k],
      sm = stratMod(k, s.st, bs[k].sup, B);
    return HTM`<section class="blk ms-side"><h3>${esc(A ? A.name : '—')}</h3>
      <p class="small">Базовый модификатор: <b>${sign(bs[k].total)}</b> <span class="muted">(относительная \
      СО ${sign(bs[k].rel)}${Object.entries(bs[k].sup)
        .map(([c, v]) => `, превосходство ${CL[c]} ${sign(v)}${c === 'Разв' ? ' (только рейд и разведка)' : ''}`)
        .join('')})</span> \
      · потери ${B.cas[k]}% (${sign(-Math.floor(B.cas[k] / 5))})${B.pbSide === k && B.pb ? ` · БП ${sign(B.pb)}` : ''}${
        (B.surp || '').includes(k) ? ' · <b class="bad">застигнута врасплох</b>' : ''
      }${B.ambush === k && !B.round ? ' · устроила засаду' : ''}</p>
      <label class="f">Стратегия<select \
      data-ms="${k}|st">${Object.entries({
        attack: 'Атака',
        defense: 'Защита',
        retreat: 'Отступление',
        raid: 'Рейды и перестрелки',
      })
        .map(
          ([c, n]) =>
            HTM`<optgroup label="${n}">${Object.entries(ST)
              .filter(([, v]) => v[1] === c)
              .map(([id, v]) => `<option value="${id}"${s.st === id ? ' selected' : ''}>${v[0]} (${sign(v[2])})</option>`)
              .join('')}\
              </optgroup>`
        )
        .join('')}\
      </select>\
      </label>
      <p class="small muted">${ST[s.st][3]}. Модификатор сейчас: ${sign(sm)}.</p>
      <div class="row gap ms-f">\
      <label class="f">Риск −3…+3<input type="number" min="-3" max="3" data-ms="${k}|risk" value="${s.risk}"></label>\
      <label class="f">Действия героев<input type="number" data-ms="${k}|hero" value="${s.hero}" title="Бросок Героизма 3d против 5 + риск героя, +1 за навык 15+ или полезную способность, \
      +1 если командует элементом, +1 с Фанатичным или Несдержанным элементом, −1 с элементом поддержки или в тылу (с. 49). Успех +1 (+2 при критическом), \
      критический провал −1">\
      </label><label class="f">Бонус защиты<input type="number" min="0" data-ms="${k}|db" value="${s.db}" title="Действует только при защитной стратегии. В \
      спланированном бою — у стороны с инициативой, во встречном — только у укрепленного лагеря. Обычно +1 на равнине или 1d/2 (вверх) в другой местности; еще +1 \
      в холмах, +2 в горах и застроенных районах (с. 48)">\
      </label><label class="f">Особое −3…+3<input type="number" min="-3" max="3" data-ms="${k}|spec" value="${s.spec}">\
      </label></div>
      ${
        s.st === 'raid'
          ? HTM`<label class="chk small"><input type="checkbox" data-msr="${k}"${s.rear ? ' checked' : ''}><span>Рейд по тылам: при победе потери идут тылу врага</span>\
            </label>`
          : ''
      }\
      ${(B.rear || {})[k] ? `<p class="small bad">Потери тыла: ${B.rear[k]}%</p>` : ''}
      \
      <label class="f">Раздел командования (три враждебные стороны), штраф 0…4<input type="number" min="0" max="4" data-ms="${k}|split" value="${Math.abs(Number(s.split) || 0)}\
      " \
      title="Командир, ведущий два сражения сразу, делит штраф −4 между ними: 0 и −4, −1 и −3 или −2 и −2">\
      </label>${B.chem && B.chem[k] ? '<p class="small bad">Войска в защитных костюмах: −2 к Стратегии.</p>' : ''}${
        A && A.allied
          ? HTM`<p class="small muted">Союзники как одна армия: Стратегия ${A.skill} (среднее, вниз, −1). При разных стратегиях действует стратегия большей армии — «${esc(A.big)}\
            ».</p>`
          : ''
      }\
      
      \
      <label class="chk small">\
      <input type="checkbox" data-msd="${k}"${s.desp ? ' checked' : ''}><span>Отчаянная стратегия (+4, свои потери +10%; доступна при потерях на 25% больше, \
      чем у врага; не с Взвешенными стратегиями и Перестрелкой)</span>\
      </label></section>`;
  }
  // ---------- выделение отряда: раздел сил между сражениями и подчиненная команда (с. 62) ----------
  function detach(A, pct, picks) {
    const N = blankArmy(A.name + (picks ? ' — отряд' : ` — часть ${pct}%`));
    N.skill = A.skill;
    A.units.forEach((u, i) => {
      const q = Math.max(0, Number(u.qty) || 0),
        n = Math.min(q, picks ? Math.max(0, Number(picks[i]) || 0) : Math.round((q * pct) / 100));
      if (!n) return;
      N.units.push({ ...clone(u), qty: n });
      u.qty = q - n;
    });
    if (!N.units.length) return null;
    A.units = A.units.filter(u => (Number(u.qty) || 0) > 0);
    db.armies.push(N);
    return N;
  }
  function detachDialog(A) {
    const box = Rules.modal(
      HTM`<h2>Выделить отряд из «${esc(A.name)}»</h2>
      <p class="small muted">Отряд станет отдельной армией. Так делят силы между двумя сражениями (три враждебные \
        стороны) и отделяют подчиненную команду персонажа. Против подчиненной команды ведущий выставляет ту же долю войск противника (по числу элементов).</p>
      \
        <div class="row gap">\
        <label class="f">Доля от каждого элемента, %<input type="number" min="1" max="99" id="mdPct" value="50"></label>\
        <button type="button" class="btn" id="mdGoP">Выделить долю</button></div>
      <h3>Или поштучно</h3><table class="g-sk">${A.units
        .map(
          (u, i) =>
            HTM`<tr><td>${esc(u.n)}</td><td class="muted">из ${u.qty}</td><td><input type="number" min="0" max="${u.qty}" data-mdq="${i}" value="0" style="width:5rem">\
              </td></tr>`
        )
        .join('')}\
        </table>
      \
        <div class="row gap">\
        <button type="button" class="btn" id="mdGoQ">Выделить выбранное</button></div>`
    );
    const done = N => {
      if (!N) return toast('Нечего выделять', 'bad');
      const all = sum(A, null).n + sum(N, null).n;
      (box.closest('#mdl') || box).remove();
      save();
      draw();
      toast(`Создана армия «${N.name}»: ${sum(N, null).n} из ${all} элементов (${all ? Math.round((sum(N, null).n / all) * 100) : 0}%)`);
    };
    box.querySelector('#mdGoP').onclick = () => done(detach(A, Math.max(1, Math.min(99, Number(box.querySelector('#mdPct').value) || 0))));
    box.querySelector('#mdGoQ').onclick = () =>
      done(
        detach(
          A,
          0,
          [...box.querySelectorAll('[data-mdq]')].map(x => x.value)
        )
      );
  }
  // ---------- оружие массового поражения (с. 63) ----------
  // химическое: элементы с плохим снаряжением и все с ТУ ниже, чем у атакующего, кроме герметичных, сразу теряют 40%; остальные в костюмах
  // — их командир −2 к Стратегии
  // ядерное: уничтожено 90% войск, герметичных — 40%
  function wmd(kind, k, tlAtk) {
    const B = db.battle,
      T = [army(B[k]), army(B[k + '2'])].filter(Boolean);
    if (!T.length) return toast('Выбери армии', 'bad');
    db.undoWmd = JSON.stringify(db.armies);
    let hit = 0,
      n = 0;
    T.forEach(A =>
      A.units.forEach(u => {
        const q = Math.max(0, Number(u.qty) || 0),
          herm = !!(u.f || {}).herm;
        let p = 0;
        if (kind === 'nuke') p = herm ? 40 : 90;
        else if (!herm && ((u.qe || 'basic') === 'poor' || (Number(u.tlNow) || u.tl) < tlAtk)) p = 40;
        n += q;
        if (!p) return;
        const lost = Math.ceil((q * p) / 100);
        u.qty = q - lost;
        hit += lost;
      })
    );
    const nm = T.map(A => A.name).join(' + ');
    let line;
    if (kind === 'nuke')
      line = `Ядерный удар по «${nm}»: уничтожено элементов ${hit} из ${n} (90%, герметичные 40%). Силы тылового обеспечения уничтожены.`;
    else {
      B.chem = B.chem || {};
      const o = k === 'a' ? 'b' : 'a';
      if (B.chem[k + 'Used']) {
        // обе стороны применили химическое оружие: штрафы к Стратегии отменяются, потери остаются
        B.chem = { aUsed: true, bUsed: true };
      } else {
        B.chem[k] = true;
        B.chem[o + 'Used'] = true;
      }
      line = HTM`Химическая атака по «${nm}» (ТУ атакующего ${tlAtk}): потеряно элементов ${hit} из ${n} (40% у плохо снаряженных и у тех, чей ТУ ниже; герметичные не \
        страдают). ${
          B.chem[k]
            ? 'Остальные в защитных костюмах: командир −2 к Стратегии.'
            : 'Обе стороны применили химическое оружие: штрафы к Стратегии отменены.'
        }`;
    }
    B.log.unshift({ r: 0, lines: [line] });
    save();
    draw();
  }
  // ---------- тыл и содержание (с. 17–20); бросок Администрации квартирмейстера: −15…+15% (с. 19) ----------
  const ADM = [
    ['cs', 'Критический успех', -15],
    ['s5', 'Успех на 5+', -10],
    ['s0', 'Успех на 0–4', 0],
    ['f', 'Провал', 10],
    ['cf', 'Критический провал', 15],
  ];
  const LINES = { land: 'по земле', water: 'по воде (флот, порт)', landwater: 'по земле и воде', air: 'по воздуху' };
  function logi(A) {
    const L = (A.logi = A.logi || { line: 'land', terr: 1, adapted: false, season: false, adm: 's0', sk: 12, repl: 0 }),
      s = sum({ ...A, ready: 'full' }, null),
      old = A.units.length > 0 && A.units.every(u => (Number(u.tlNow) || u.tl) <= 5),
      // плохая местность (с. 19): ×2, леса ×1,5 — только для наземных элементов; приспособленные −0,5
      tm = Math.max(1, (Number(L.terr) || 1) - (L.adapted ? 0.5 : 0)),
      rd = A.ready === 'low' || A.ready === 'none' ? (A.ready === 'none' ? 0 : 0.5) : 1,
      isAir = u => /МВ|СВ/.test(u.mob || ''),
      isWater = u => /Море|Побережье/.test(u.mob || '') && !/Пешком|Кон|Мех|Мотор/.test(u.mob || ''),
      // сезон кампаний (с. 20): наземным и воздушным элементам ТУ0–5 и их тылу содержание вдвое дешевле; водным — нет
      need = A.units.reduce((n, u) => {
        const q = Math.max(0, Number(u.qty) || 0),
          m = (u.maint || 0) * costMul(u, 3) * q,
          ground = !isAir(u) && !isWater(u),
          ss = L.season && (Number(u.tlNow) || u.tl) <= 5 && !isWater(u) ? 0.5 : 1;
        return n + m * (ground ? tm : 1) * ss;
      }, 0),
      lsf = need / 1000,
      // СТО: создание $5К × СТО, водные ×2, воздушные ×4; содержание — 10% от создания (с. 18)
      mult = { land: [1, 0, 0], water: [0, 2, 0], landwater: [1, 2, 0], air: [0, 0, 4] }[L.line] || [1, 0, 0],
      lsRaise = 5000 * lsf * (mult[0] + mult[1] + mult[2]),
      sl = L.season && old ? 0.5 : 1,
      lsMaint = 0.1 * 5000 * lsf * (mult[0] * sl + mult[1] + mult[2] * sl),
      adm = (ADM.find(x => x[0] === L.adm) || ADM[2])[2],
      troops = need * rd,
      repl = (s.raise * (Number(L.repl) || 0)) / 100,
      total = (lsMaint + troops) * (1 + adm / 100);
    return { L, s, need, lsf, lsRaise, lsMaint, adm, troops, repl, total, old, tm };
  }
  function logiHTML(A) {
    const g = logi(A),
      L = g.L;
    return HTM`<details class="ms-logi"${A.logiOpen ? ' open' : ''} data-mlopen="${A.id}"><summary>Тыл и содержание · в месяц $${money(g.total)}${
      A.ready && A.ready !== 'full' ? ' · боеготовность снижена, СО вдвое меньше' : ''
    }\
      </summary>
      \
      <div class="row gap ms-f">\
      <label class="f">Линия снабжения<select data-ml="${A.id}|line">${Object.entries(LINES)
        .map(([k, n]) => `<option value="${k}"${L.line === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      </label>
      <label class="f">Местность месяца<select data-ml="${A.id}|terr"><option value="1"${Number(L.terr) === 1 ? ' selected' : ''}>обычная ×1</option>\
      <option value="1.5"${Number(L.terr) === 1.5 ? ' selected' : ''}>леса ×1,5</option><option value="2"${Number(L.terr) === 2 ? ' selected' : ''}>арктика, \
      пустыня, джунгли, горы, болота ×2</option>\
      </select></label>
      <label class="chk small"><input type="checkbox" data-mlc="${A.id}|adapted"${L.adapted ? ' checked' : ''}>\
      <span>Приспособленные (множитель −0,5)</span></label>
      <label class="chk small"><input type="checkbox" data-mlc="${A.id}|season"${L.season ? ' checked' : ''}\
      >\
      <span>Сезон кампаний (ТУ0–5: содержание вдвое меньше)</span></label></div>
      <div class="row gap ms-f"><label class="f">Боеготовность<select data-ma="${A.id}|ready">\
      <option value="full"${!A.ready || A.ready === 'full' ? ' selected' : ''}>полная</option><option value="low"${A.ready === 'low' ? ' selected' : ''}>низкая: \
      половина содержания, СО вдвое меньше</option>\
      <option value="none"${A.ready === 'none' ? ' selected' : ''}>нулевая: без снабжения, СО вдвое меньше и 5% потерь</option>\
      <option value="rec"${A.ready === 'rec' ? ' selected' : ''}>восстановление: месяц после полного снабжения СО вдвое меньше</option>\
      </select></label>
      <label class="f">Администрация квартирмейстера<input type="number" data-ml="${A.id}|sk" value="${L.sk}" style="width:5rem">\
      </label><button type="button" class="btn ghost sm" data-mladm="${A.id}">Бросок</button>
      <label class="f">Итог броска<select data-ml="${A.id}|adm">${ADM.map(
        x => `<option value="${x[0]}"${L.adm === x[0] ? ' selected' : ''}>${x[1]} (${x[2] > 0 ? '+' : ''}${x[2]}%)</option>`
      ).join('')}\
      </select>\
      </label>
      <label class="f">Пополнение, % войска<input type="number" min="0" max="100" data-ml="${A.id}|repl" value="${L.repl || 0}" style="width:5rem">\
      </label>${
        A.ready === 'none' ? `<button type="button" class="btn ghost sm" data-mlloss="${A.id}">Применить 5% потерь</button>` : ''
      }</div>
      \
      <table class="g-sk">\
      <tr><td>Содержание боевых сил${g.tm !== 1 ? ` (местность ×${fmt(g.tm)})` : ''}${L.season && g.old ? ' (сезон ×0,5)' : ''}</td>\
      <td>$${money(g.need)}</td></tr>
      <tr><td>Нужна сила тылового обеспечения (СТО)</td><td>${fmt(g.lsf)}${
        L.line === 'landwater' ? ' наземная и столько же водная' : ''
      }</td>\
      </tr>
      <tr><td>Создание сил тылового обеспечения ($5К × СТО; вода ×2, воздух ×4)</td><td>$${money(g.lsRaise)}</td>\
      </tr>
      <tr><td>Содержание тыла (10% от создания)</td><td>$${money(g.lsMaint)}</td></tr>
      <tr><td>Выплата боевым силам при выбранной боеготовности</td>\
      <td>$${money(g.troops)}</td></tr>
      <tr><td>Поправка Администрации</td><td>${g.adm > 0 ? '+' : ''}${g.adm}%</td>\
      </tr>
      <tr><td><b>Итого в месяц</b></td><td><b>$${money(g.total)}</b></td></tr>
      ${
        g.repl
          ? HTM`<tr><td>Пополнение ${L.repl}% (доля от цены создания; время — та же доля от времени создания)</td><td>$${money(g.repl)}</td>\
            </tr>`
          : ''
      }\
      </table>
      \
      <p class="small muted">Сначала оплачивается тыл, остаток идет боевым силам. Сезон кампаний не действует в пустошах.</p>\
      </details>`;
  }
  function wmdHTML(B, A, E) {
    return HTM`<details class="ms-logi"><summary>Оружие массового поражения</summary><p class="small muted">Применяется вне раунда: потери сразу вычитаются из армий, \
      СО пересчитывается. В книге это сюжетный прием, а не обычное оружие боя.</p>
      <div class="row gap ms-f">\
      <label class="f">ТУ атакующего<input type="number" id="mwTl" value="7" min="0" max="12" style="width:5rem"></label>
      <button type="button" class="btn \
      ghost sm" data-mwmd="chem|a">Химическая атака по «${esc(A.name)}»</button>\
      <button type="button" class="btn ghost sm" data-mwmd="chem|b">Химическая атака по «${esc(E.name)}»</button>
      <button type="button" class="btn ghost \
      sm" data-mwmd="nuke|a">Ядерный удар по «${esc(A.name)}»</button>\
      <button type="button" class="btn ghost sm" data-mwmd="nuke|b">Ядерный удар по «${esc(E.name)}»</button>
      ${db.undoWmd ? '<button type="button" class="btn ghost sm" data-mwundo="1">Отменить последний удар</button>' : ''}\
      ${B.chem ? '<button type="button" class="btn ghost sm" data-mwclr="1">Снять штраф костюмов</button>' : ''}</div>
      \
      <p class="small muted">Отметка «герметичный» ставится у элемента в армии. Боевые наноустройства: как химическое оружие ТУ10+ или как ядерное — на выбор \
      ведущего.</p>\
      </details>`;
  }
  function draw() {
    const B = db.battle,
      A = bArmy(B, 'a'),
      E = bArmy(B, 'b'),
      bs = basics(B),
      opt = sel =>
        `<option value="">— армия —</option>${db.armies
          .map(a => `<option value="${a.id}"${sel === a.id ? ' selected' : ''}>${esc(a.name)}</option>`)
          .join('')}`;
    root.classList.add('ms-page');
    root.innerHTML = HTM`<h1>Массовый бой</h1><p class="muted">По правилам GURPS Mass Combat: собери армии из элементов, выбери условия и стратегии — приложение посчитает силу \
      отрядов, превосходство классов, бросит раунд и запишет потери. Решения остаются за ведущим: бонус защиты, действия героев и особые обстоятельства вводятся \
      вручную.</p>
      <h2>Армии</h2>${db.armies.map(armyHTML).join('') || '<p class="muted">Армий нет.</p>'}<div class="row gap">\
      <button type="button" class="btn" data-manew="1">${icon('plus')}Новая армия</button></div>
      <h2>Бой</h2><section class="blk">\
      <div class="row gap ms-f"><label class="f">Сторона А<select data-mb="a">${opt(B.a)}</select></label><label class="f">Сторона Б<select data-mb="b">${opt(B.b)}\
      </select>\
      </label><label class="f">Союзник А<select data-mb="a2">${opt(B.a2)}</select></label><label class="f">Союзник Б<select data-mb="b2">${opt(B.b2)}</select>\
      </label><label class="f">Вид боя<select data-mb="kind">${[
        ['field', 'Полевое сражение'],
        ['siege', 'Осада'],
        ['amph', 'Водный десант'],
        ['coast', 'Водный бой у берега'],
        ['ocean', 'Водный бой в океане'],
      ]
        .map(([k, n]) => `<option value="${k}"${(B.kind || 'field') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      </label>${
        ['siege', 'amph'].includes(B.kind)
          ? HTM`<label class="f">${B.kind === 'siege' ? 'В крепости' : 'Обороняет берег'}<select data-mb="besieged"><option value="b"${(B.besieged || 'b') === 'b' ? ' selected' : ''}\
            >сторона \
            Б</option>\
            <option value="a"${B.besieged === 'a' ? ' selected' : ''}>сторона А</option></select></label>`
          : ''
      }\
      <label \
      class="f">Ландшафт<select data-mb="terrain">${TERR.map(t => `<option${B.terrain === t ? ' selected' : ''}>${t}</option>`).join('')}\
      </select>\
      </label></div>
        <div class="row gap ms-f">${[
          ['night', 'Ночь (СО вдвое меньше без «ночных»)'],
          ['weather', 'Плохая погода (воздух и вода вдвое слабее)'],
          ['meet', 'Встречный бой'],
          ['eng', 'Считать инженерное превосходство (лагерь, город, осада)'],
          ['naval', 'Считать превосходство на воде'],
          ['river', 'Переправа через реку, брод или мост (у атакующих наземных без инженеров и десанта СО вдвое меньше)'],
        ]
          .map(
            ([k, n]) => `<label class="chk small"><input type="checkbox" data-mbc="${k}"${B[k] ? ' checked' : ''}><span>${n}</span></label>`
          )
          .join('')}\
      
        \
      ${[
        [
          'surp',
          'Застигнута врасплох',
          [
            ['a', 'сторона А'],
            ['b', 'сторона Б'],
            ['ab', 'обе'],
          ],
        ],
        [
          'ambush',
          'Засаду устроила',
          [
            ['a', 'сторона А'],
            ['b', 'сторона Б'],
          ],
        ],
      ]
        .map(
          ([f, n, v]) =>
            HTM`<label class="f">${n}<select data-mb="${f}"><option value="">нет</option>${v
              .map(([x, t]) => `<option value="${x}"${(B[f] || '') === x ? ' selected' : ''}>${t}</option>`)
              .join('')}</select></label>`
        )
        .join('')}</div>
        ${
          B.river
            ? '<p class="small muted">Переправа (с. 46): правило действует, когда одна сторона защищается, а другая атакует. Атакующий может провести без штрафа ' +
              'столько элементов, сколько составляет 5 × СО его инженеров (впиши их СО вручную как «Свою СО»). Брод или мост не удержать защитнику, застигнутому врасплох.</p>'
            : ''
        }\
      ${
        B.meet
          ? '<p class="small muted">Встречный бой (с. 50): Взвешенные стратегии недоступны; мобильные силы в первом раунде не выбирают отступление и защиту, ' +
            'кроме Мобильной защиты. Бонус защиты — только у укрепленного лагеря.</p>'
          : ''
      }\
      ${
        B.kind === 'siege'
          ? '<p class="small muted">Осада: бонус защиты крепости впиши у осажденных. Импровизированные укрепления +4 (до +5 с каменными постройками и туннелями); ' +
            'постоянные — ТУ постройки + 4; +1 за холм или остров, +2 за вершину горы; −1, если крепость переполнена. Артиллерия поддержки идет в СО полностью, кавалерийское ' +
            'превосходство не считается, инженерное считается.</p>'
          : ''
      }\
      ${
        B.kind === 'amph'
          ? '<p class="small muted">Десант: бонус защиты обороняющегося обычно +3 для небольшой реки, +4 для крупной реки или пляжа, +5 для скалистого берега; +1 ' +
            'за импровизированную оборону, +2 за постоянные опорные пункты. У высаживающегося СО наземных элементов без отметки «десант» вдвое меньше, а его ' +
            'кавалерия дает превосходство только с отметкой «десант» (с. 61).</p>'
          : ''
      }\
      ${
        ['coast', 'ocean'].includes(B.kind)
          ? '<p class="small muted">Водный бой: считаются элементы с водной или воздушной мобильностью (в океане — только «Море» и скоростные воздушные); наземные ' +
            'с отметкой «десант» — с половиной СО. Превосходство: только воздух, артиллерия, вода и управление войсками.</p>'
          : ''
      }\
      
        \
      ${
        A && E
          ? HTM`<div class="row gap ms-f">${['a', 'b']
              .map(k => {
                const rc = (B.recon || {})[k] || { sk: 12, mod: 0 };
                return HTM`<label class="f">Разведка, ${esc((k === 'a' ? A : E).name)}<input type="number" data-mrc="${k}|sk" value="${rc.sk}" title="Среднее из Анализа разведданных \
                  главы разведки и Стратегии командира, округление вниз">\
                  </label><label class="f">модификаторы<input type="number" data-mrc="${k}|mod" value="${rc.mod}" title="Сумма модификаторов из книги (с. 41–42, 70): \
                  полет −1; провал марш-броска −1 или −2; нет безопасности −5; нет разведки −1, вся армия — разведка +2; местные жители ±1 (в лагере ±2); дороги −1 или −3; \
                  быстрее врага в 1,5 раза +1; приспособленные к ландшафту +1 (все +4); укрепленный лагерь +3, но победа считается ничьей. Превосходство разведки и в \
                  воздухе приложение добавит само">\
                  </label>`;
              })
              .join('')}\
            <button \
            type="button" class="btn ghost sm" data-mrecon="1">Состязание разведки</button>\
            </div>`
          : ''
      }\
      
        \
      ${
        A && E
          ? HTM`<p>СО: <b>${esc(A.name)} ${fmt(bs.sa.ts)}</b> против <b>${esc(E.name)} ${fmt(bs.sb.ts)}</b>${
              bs.ratio && isFinite(bs.ratio) ? ` · соотношение ${fmt(bs.ratio)}:1` : ''
            } \
            · раунд ${B.round + 1} · длина раунда: ${(n =>
              n >= 10000 ? '4 часа' : n >= 1000 ? '2 часа' : n >= 100 ? '1 час' : n >= 10 ? '30 минут' : '15 минут')(
              Math.min(bs.sa.n, bs.sb.n)
            )}\
            </p>`
          : '<p class="muted">Выбери две армии.</p>'
      }\
      </section>
      \
      ${
        A && E
          ? HTM`<div class="grid2 ms-sides">${sideHTML('a', A, bs, B)}${sideHTML('b', E, bs, B)}</div>${wmdHTML(B, A, E)}
        <div class="row gap">${
          B.over ? `<b>${esc(B.over)}</b>` : `<button type="button" class="btn" data-mround="1">${icon('dice')}Бросить раунд</button>`
        }\
            <button \
            type="button" class="btn ghost" data-mreset="1">Новый бой</button>${
              B.after && !B.pursued && /Победа/.test(B.over || '')
                ? HTM`<button type="button" class="btn ghost" data-mpurs="0" title="Командир не удержал войска: бросок 1d">Преследование: бросок 1d</button>\
                  <button type="button" class="btn ghost" data-mpurs="1">Преследовать</button><button type="button" class="btn ghost" data-mpurs="4">Остаться на поле</button>`
                : ''
            }\
            ${
              B.after
                ? HTM`<button type="button" class="btn ghost" data-mapply="1" title="Уменьшить количество элементов в армиях на итоговый процент потерь (округление потерь \
                  вверх)">Применить потери к армиям</button>`
                : ''
            }\
            </div>
        \
            <h3>Журнал боя</h3>${
              B.log.length
                ? B.log
                    .map(
                      x =>
                        `<div class="ms-log"><b>${x.r ? 'Раунд ' + x.r : 'Перед боем'}</b>${x.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`
                    )
                    .join('')
                : '<p class="muted">Раундов еще не было.</p>'
            }`
          : ''
      }\
      
      \
      <p class="small muted">Источник правил и таблиц: GURPS Mass Combat — гл. 1 (сила отряда, классы, качество, тыл; с. 4–20), гл. 2–3 (элементы; с. 21–36), \
      гл. 4 (бой; с. 37–64), приложение Б (таблицы; с. 69–73). Осада, водный десант и водный бой считаются по особым правилам (с. 60–62); у тыла ведется только \
      процент потерь. Трехсторонние битвы, цепочка командования и оружие массового поражения — на усмотрение ведущего (с. 62–63). Командир войска из 1–4 \
      элементов может бросать Тактику вместо Стратегии (с. 54).</p>`;
  }
  function bind() {
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const ds = b.dataset;
      if (ds.madet) return detachDialog(army(ds.madet));
      if (ds.mwmd) {
        const [kind, k] = ds.mwmd.split('|');
        if (
          !(await askOk(
            kind === 'nuke'
              ? 'Ядерный удар: уничтожить 90% войск стороны (40% герметичных)?'
              : 'Химическая атака: вычесть потери из армий стороны?'
          ))
        )
          return;
        return wmd(kind, k, Number((root.querySelector('#mwTl') || {}).value) || 0);
      }
      if (ds.mwundo && db.undoWmd) {
        db.armies = JSON.parse(db.undoWmd);
        db.undoWmd = '';
        db.battle.chem = null;
        save();
        toast('Удар отменен');
        return draw();
      }
      if (ds.mwclr) {
        db.battle.chem = null;
        save();
        return draw();
      }
      if (ds.mladm) {
        const A = army(ds.mladm),
          L = logi(A).L,
          sk = Number(L.sk) || 0,
          r = r3(),
          crit = r <= 4 || (r === 5 && sk >= 15) || (r === 6 && sk >= 16),
          fail = r > sk || r >= 17,
          cf = r === 18 || (r === 17 && sk <= 15) || r - sk >= 10;
        L.adm = crit ? 'cs' : cf ? 'cf' : fail ? 'f' : sk - r >= 5 ? 's5' : 's0';
        save();
        toast(`Администрация: 3d6 = ${r} против ${sk} — ${ADM.find(x => x[0] === L.adm)[1].toLowerCase()}`);
        return draw();
      }
      if (ds.mlloss) {
        const A = army(ds.mlloss);
        if (!(await askOk('Вычесть 5% элементов (аварии и дезертирство без снабжения)?'))) return;
        A.units.forEach(u => (u.qty = Math.max(0, (Number(u.qty) || 0) - Math.ceil(((Number(u.qty) || 0) * 5) / 100))));
        save();
        return draw();
      }
      if (ds.manew) {
        const nA = blankArmy('Армия ' + (db.armies.length + 1));
        db.armies.push(nA);
        // новая армия сразу встает на свободную сторону боя (А, затем Б) — не нужно выбирать ее в списке
        const live = k => db.battle[k] && db.armies.some(x => x.id === db.battle[k]);
        if (!live('a')) db.battle.a = nA.id;
        else if (!live('b')) db.battle.b = nA.id;
        save();
        return draw();
      }
      if (ds.madel) {
        const A = army(ds.madel);
        if (!(await askOk(`Удалить армию «${A.name}»?`))) return;
        db.armies = db.armies.filter(a => a !== A);
        save();
        return draw();
      }
      if (ds.madup) {
        const A = clone(army(ds.madup));
        A.id = uid();
        A.name += ' (копия)';
        db.armies.push(A);
        save();
        return draw();
      }
      if (ds.maown) {
        army(ds.maown).units.push({
          n: 'Свой элемент',
          ts: 1,
          sup: false,
          cls: [],
          neu: [],
          tr: 0,
          wt: '1',
          mob: 'Пешком',
          raise: 0,
          maint: 0,
          tl: 0,
          dbl: false,
          qty: 1,
          own: true,
        });
        save();
        return draw();
      }
      if (ds.mudel) {
        const [a, i] = ds.mudel.split('|');
        army(a).units.splice(Number(i), 1);
        save();
        return draw();
      }
      if (ds.mround) return round();
      if (ds.mrecon) return recon();
      if (ds.mpurs !== undefined) return pursuit(Number(ds.mpurs) || 0);
      if (ds.mreset) {
        const B = db.battle,
          n = blankBattle();
        ['a', 'b', 'terrain', 'night', 'weather', 'meet', 'eng', 'naval', 'river', 'kind', 'besieged'].forEach(k => (n[k] = B[k]));
        db.battle = n;
        save();
        return draw();
      }
      if (ds.mapply) {
        const B = db.battle;
        if (!(await askOk('Уменьшить количество элементов в обеих армиях на итоговые потери?'))) return;
        ['a', 'b'].forEach(k => {
          const p = (B.after || {})[k] || 0;
          [army(B[k]), army(B[k + '2'])].forEach(A => {
            if (A) A.units.forEach(u => (u.qty = Math.max(0, (Number(u.qty) || 0) - Math.ceil(((Number(u.qty) || 0) * p) / 100))));
          });
        });
        B.after = null;
        save();
        toast('Потери применены к армиям');
        return draw();
      }
    };
    root.onchange = e => {
      const t = e.target,
        ds = t.dataset,
        B = db.battle;
      if (ds.ml) {
        const [a, k] = ds.ml.split('|'),
          A = army(a);
        logi(A).L[k] = ['line', 'adm'].includes(k) ? t.value : Number(t.value) || 0;
        A.logiOpen = true;
        save();
        return draw();
      }
      if (ds.mlc) {
        const [a, k] = ds.mlc.split('|'),
          A = army(a);
        logi(A).L[k] = t.checked;
        A.logiOpen = true;
        save();
        return draw();
      }
      if (ds.ma) {
        const [a, k] = ds.ma.split('|');
        if (k === 'ready') army(a).logiOpen = true;
        army(a)[k] = k === 'skill' ? Number(t.value) || 0 : t.value;
        save();
        return draw();
      }
      if (ds.maadd && t.value !== '') {
        const el = clone(EL[Number(t.value)]);
        el.qty = 1;
        el.tlNow = el.tl;
        army(ds.maadd).units.push(el);
        save();
        return draw();
      }
      if (ds.mu) {
        const [a, i, k] = ds.mu.split('|'),
          u = army(a).units[i];
        if (k === 'clsTxt')
          u.cls = t.value
            .split(',')
            .map(x => x.trim())
            .filter(x => CL[x]);
        else u[k] = ['qe', 'qt', 'n'].includes(k) ? t.value : k === 'tsOwn' ? t.value : Number(t.value) || 0;
        save();
        return draw();
      }
      if (ds.mf) {
        const [a, i, k] = ds.mf.split('|'),
          u = army(a).units[i];
        if (k === 'supf') u.sup = t.checked;
        else (u.f = u.f || {})[k] = t.checked;
        save();
        return draw();
      }
      if (ds.mft) {
        const [a, i] = ds.mft.split('|'),
          u = army(a).units[i];
        (u.f = u.f || {}).terr = t.value;
        save();
        return draw();
      }
      if (ds.mrc) {
        const [k, f] = ds.mrc.split('|');
        B.recon = B.recon || { a: { sk: 12, mod: 0 }, b: { sk: 12, mod: 0 } };
        B.recon[k][f] = Number(t.value) || 0;
        return save();
      }
      if (ds.mb) {
        B[ds.mb] = t.value;
        // кто застигнут врасплох до первого раунда, тому и потом недоступны взвешенные стратегии (с. 51–52)
        if (ds.mb === 'surp' && !B.round) B.surp0 = t.value;
        save();
        return draw();
      }
      if (ds.mbc) {
        B[ds.mbc] = t.checked;
        save();
        return draw();
      }
      if (ds.ms) {
        const [k, f] = ds.ms.split('|');
        B.side[k][f] = f === 'st' ? t.value : Number(t.value) || 0;
        save();
        return draw();
      }
      if (ds.msd) {
        B.side[ds.msd].desp = t.checked;
        save();
        return draw();
      }
      if (ds.msr) {
        B.side[ds.msr].rear = t.checked;
        save();
        return draw();
      }
    };
  }
  async function open(el) {
    root = el;
    await load();
    bind();
    draw();
  }
  return { open, basics, sum, unitTS, relBonus, lossRow, halfWin, stratErr, _db: () => db };
})();

export { Mass };
