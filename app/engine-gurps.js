import { G$, reg } from './reg.js';
import { HTM, Inv, clone, esc, icoTag, icon, uid } from './util.js';
import { COL_RU, sclRu, spRu } from './spell-cols.js';
import { sysCap, chCap } from './sys-ui.js';
import * as GNames from './gurps-names.js';
import { makeArt } from './gurps-art.js';
import { makeLib } from './gurps-lib.js';
import { Limbs } from './gurps-limbs.js';
import { weaponsOf } from './gurps-throw.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GURPS4: () => GURPS4 });
// Движок GURPS 4e: атрибуты, вторичные характеристики, черты, навыки, техники, заклинания, снаряжение,
// урон по СЛ, нагрузка, защиты, проверка очков, мастер создания, обмен с GCS (.gcs для gmentor).
// Данные библиотеки — GCS master library (MPL 2.0). VTT Workshop © Sardor Isakhodjaev
const GURPS4 = (() => {
  const ATTR = { st: 10, dx: 20, iq: 20, ht: 10, hp: 2, will: 5, per: 5, fp: 3, bs: 5, bm: 5 }; // цена за единицу; bs — шаг 0.25
  const ANAME = {
    st: 'СЛ',
    dx: 'ЛВ',
    iq: 'ИН',
    ht: 'ЗД',
    hp: 'ЕЖ',
    will: 'Воля',
    per: 'Восприятие',
    fp: 'ЕУ',
    bs: 'Базовая скорость',
    bm: 'Базовый ход',
  };
  const DIFF = { e: 0, a: -1, h: -2, vh: -3, w: -3 },
    DNAME = { e: 'Л', a: 'С', h: 'Т', vh: 'ОТ', w: 'Дж' };
  const CRM = { 6: 2, 9: 1.5, 12: 1, 15: 0.5 };
  // урон по СЛ (Basic Set, таблица урона)
  const DMG = [
    [1, '1d-6', '1d-5'],
    [3, '1d-5', '1d-4'],
    [5, '1d-4', '1d-3'],
    [7, '1d-3', '1d-2'],
    [9, '1d-2', '1d-1'],
    [10, '1d-2', '1d'],
    [11, '1d-1', '1d+1'],
    [12, '1d-1', '1d+2'],
    [13, '1d', '2d-1'],
    [14, '1d', '2d'],
    [15, '1d+1', '2d+1'],
    [16, '1d+1', '2d+2'],
    [17, '1d+2', '3d-1'],
    [18, '1d+2', '3d'],
    [19, '2d-1', '3d+1'],
    [20, '2d-1', '3d+2'],
    [21, '2d', '4d-1'],
    [22, '2d', '4d'],
    [23, '2d+1', '4d+1'],
    [24, '2d+1', '4d+2'],
    [25, '2d+2', '5d-1'],
    [26, '2d+2', '5d'],
    [27, '3d-1', '5d+1'],
    [29, '3d', '5d+2'],
    [31, '3d+1', '6d-1'],
    [33, '3d+2', '6d'],
    [35, '4d-1', '6d+1'],
    [37, '4d', '6d+2'],
    [39, '4d+1', '7d-1'],
    [45, '5d', '7d+1'],
    [50, '5d+2', '8d-1'],
    [55, '6d', '8d+1'],
    [60, '7d-1', '9d'],
    [65, '7d+1', '9d+2'],
    [70, '8d', '10d'],
    [75, '8d+2', '10d+2'],
    [80, '9d', '11d'],
    [85, '9d+2', '11d+2'],
    [90, '10d', '12d'],
    [95, '10d+2', '12d+2'],
    [100, '11d', '13d'],
  ];
  // строка урона по СЛ; выше 100 — +1d к уколу и замаху за каждые полные 10 СЛ (Basic Set, с. 15)
  const stRow = st => {
    if (st > 100) {
      const k = Math.floor((st - 100) / 10);
      return [st, `${11 + k}d`, `${13 + k}d`];
    }
    return [...DMG].reverse().find(r => st >= r[0]) || DMG[0];
  };
  // Загрузка библиотеки GURPS: файлы GCS, поправки по Basic Set и Magic (gurps-bs.js), библиотека сеттинга (АвПП), указатели — в gurps-lib.js
  const $Lib = {
    get GURPS4() {
      return GURPS4;
    },
    get iaPrep() {
      return iaPrep;
    },
  };
  const { eqx, lib } = makeLib($Lib);
  // деньги сеттинга: монеты (золото = 100 серебра = 10 000 меди), цены GURPS пересчитываются по курсу сеттинга
  const mrule = S => ((((S || {}).lib || {}).setting || {}).rules || {}).money || null;
  const coins = v => {
    const raw = (Number(v) || 0) * 100;
    // дешевле 1м (младшие ткани и кожи после деления денег на 10, 0.042g): доля медяка, «0,2м» — 5 штук за 1м
    if (raw > 0 && raw < 1 - 1e-9) return String(Math.max(0.1, Math.round(raw * 10) / 10)).replace('.', ',') + 'м';
    const c = Math.round(raw),
      g = Math.floor(c / 10000),
      s2 = Math.floor((c % 10000) / 100),
      m = c % 100;
    return [g ? g + 'з' : '', s2 ? s2 + 'с' : '', m ? m + 'м' : ''].filter(Boolean).join(' ') || '0';
  };
  const priceOf = (S, e) => {
    const r = mrule(S),
      n = Number(String(e.value ?? '').replace(/[^\d.]/g, '')) || 0;
    return r ? (e.cur ? n : Math.round(n * r.perDollar * 100) / 100) : n;
  };
  const pf = (S, e) => (mrule(S) ? coins(priceOf(S, e)) : '$' + (e.value ?? 0));
  const moneyLabel = S => (mrule(S) ? 'серебро (1з = 100с, 1с = 100м)' : '$');
  // поле денег: в сеттинге с монетами — три поля (золото, серебро, медь; 1з = 100с, 1с = 100м), иначе одно число.
  // Хранится одно число в серебре (d.money), поэтому покупки и продажи пересчитывают монеты сами.
  const moneyHtml = (S, d, label) => {
    const v = Number(d.money) || 0;
    if (!mrule(S))
      return GURPS4.Purse
        ? GURPS4.Purse.html(S, d, label)
        : HTM`<label class="f g-money">${label}, $<input type="number" min="0" step="0.01" data-gmoney value="${v}"></label>`;
    const c = Math.round(v * 100),
      part = [Math.floor(c / 10000), Math.floor((c % 10000) / 100), c % 100];
    return HTM`<div class="f g-money g-coins"><span>${label}</span><div class="row gap">${[
      ['g', 'золото', 'з'],
      ['s', 'серебро', 'с'],
      ['m', 'медь', 'м'],
    ]
      .map(
        ([k, n, sh], i) =>
          `<label class="g-coin" data-tip="${n}"><span class="coin ${k}" aria-hidden="true"></span><input type="number" min="0" step="1" data-gcoin="${k}" value="${part[i]}" aria-label="${n}"><small>${sh}</small></label>`
      )
      .join('')}</div><small class="muted">1з = 100с, 1с = 100м; при покупке монеты пересчитываются сами</small></div>`;
  };
  function blank() {
    return {
      tl: 3,
      total: 150,
      dlimit: -75,
      qlimit: -5,
      attrs: { st: 0, dx: 0, iq: 0, ht: 0, hp: 0, will: 0, per: 0, fp: 0, bs: 0, bm: 0 },
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      hpLost: 0,
      fpLost: 0,
      sm: 0,
    };
  }
  // уровень черты; явные 0 (Магичность 0: только базовая цена) остаются нулем, пустое поле — 1
  const lv = t => (t.can_level || t.points_per_level ? (t.levels === 0 || t.levels === '0' ? 0 : Math.max(1, Number(t.levels) || 1)) : 1);
  // части тела листа → части тела в данных GCS; у руки и ноги, кисти и стопы берется меньшее СП
  const DRLOC = {
    torso: ['torso'],
    vitals: ['vitals'],
    skull: ['skull'],
    eye: ['eye'],
    face: ['face'],
    neck: ['neck'],
    groin: ['groin'],
    limb: ['arm', 'leg'],
    ext: ['hand', 'foot'],
    // правая и левая рука, кисть, нога, ступня — отдельные части тела (Basic Set, с. 552: правая и левая рука и нога в таблице)
    rarm: ['rarm'],
    larm: ['larm'],
    rhand: ['rhand'],
    lhand: ['lhand'],
    rleg: ['rleg'],
    lleg: ['lleg'],
    rfoot: ['rfoot'],
    lfoot: ['lfoot'],
  };
  // стороны парных частей тела (просьба автора 15.12.2026: левая и правая рука и нога — отдельные части со своей броней).
  // Запись СП на общую часть (arm — «руки», как в GCS) закрывает обе стороны; rarm или larm — только свою.
  // СП общей части без стороны — меньшее из двух сторон (как у «руки или ноги»: меньшее из рук и ног)
  const SIDE_OF = { rarm: 'arm', larm: 'arm', rhand: 'hand', lhand: 'hand', rleg: 'leg', lleg: 'leg', rfoot: 'foot', lfoot: 'foot' };
  const PAIR = { arm: ['rarm', 'larm'], hand: ['rhand', 'lhand'], leg: ['rleg', 'lleg'], foot: ['rfoot', 'lfoot'] };
  // действует ли запись СП с частями тела L на часть gl: та же часть; общая часть пары — и на правую, и на левую
  const locHit = (L, gl) => (L || []).includes(gl) || (!!SIDE_OF[gl] && (L || []).includes(SIDE_OF[gl]));
  // общая часть для записи в GCS и GMentor (там стороны нет): rarm → arm
  const locBase = l => SIDE_OF[l] || l;
  const DRSPEC = { crushing: ['cr'], 'burning or corrosion': ['burn', 'cor'] };
  // СП против отдельных видов урона: специализация свойства GCS — склеенные коды (picut — pi и cut, crimpburn — cr, imp, burn)
  // или слова из DRSPEC. Такая СП не входит в обычную ('' — против всего) и считается только против своих видов.
  const specTypes = sp =>
    DRSPEC[sp] ||
    String(sp)
      .toLowerCase()
      .match(/burn|cor|cr|cut|imp|pi|tox|fat/g) ||
    [];
  const specOk = (sp, type) => {
    if (!sp) return true;
    const T = specTypes(sp),
      t = String(type || '').replace(/^pi.*/, 'pi');
    return !!t && T.includes(t);
  };
  // броня торса защищает и жизненно важные органы: по Basic Set торс — грудь и живот (с. 282, «Location»), а органы —
  // сердце, легкие и почки внутри него (с. 399). Запись СП только на torso (вещь из GMentor, старая копия, черта) — и на vitals
  const drHit = (L, gl) => locHit(L, gl) || (gl === 'vitals' && (L || []).includes('torso'));
  // СП одной части тела по данным GCS (id части: torso, arm, leg…) против типа урона ('' — обычное)
  function drGcs(d, gl, type) {
    if (PAIR[gl]) return Math.min(...PAIR[gl].map(g => drGcs(d, g, type)));
    let n = 0;
    for (const x of d.equip || []) {
      const X = eqx(x);
      if (!X.dr || x.disabled || x.destroyed || !Inv.carried(d.equip, x, 'equipped') || !Inv.worn(d.equip, x)) continue;
      for (const q of X.dr) {
        if (!drHit(q.loc, gl)) continue;
        if (!specOk(q.spec, type)) continue;
        n += Number(q.n) || 0;
      }
    }
    // СП черт: по свойствам dr_bonus (части тела, за уровень), иначе Сопротивление вреду — на все тело по уровню
    for (const t of d.traits || []) {
      const F = (t.features || []).filter(f => f.type === 'dr_bonus');
      if (F.length) {
        for (const f of F) {
          const L = f.locations || (f.location ? [f.location] : []);
          if (!drHit(L, gl) && !L.includes('all')) continue;
          if (!specOk(f.specialization, type)) continue;
          n += (Number(f.amount) || 0) * (f.per_level ? lv(t) : 1);
        }
      } else if ((t.en || t.name) === 'Damage Resistance') n += lv(t);
    }
    return Math.max(0, n);
  }
  const drAt = (d, loc, type) => Math.min(...(DRLOC[loc] || ['torso']).map(gl => drGcs(d, gl, type)));
  // СП правой и левой стороны парной части тела: [правая, левая]; у непарной части — null
  const drSides = (d, gl, type) => (PAIR[gl] ? PAIR[gl].map(g => drGcs(d, g, type)) : null);
  // подпись, если у сторон разное СП: «правая 3, левая 1» (пусто — одинаковое или часть непарная)
  const drSidesTxt = (d, gl, type) => {
    const v = drSides(d, gl, type);
    return v && v[0] !== v[1] ? `правая ${v[0]}, левая ${v[1]}` : '';
  };
  // запись СП касается части gl хотя бы одной стороной (список «что дает» у общей части «руки»)
  const locAny = (L, gl) => drHit(L, gl) || (!!PAIR[gl] && PAIR[gl].some(g => (L || []).includes(g)));
  // у парной части: запись закрывает только одну сторону — « (правая)» или « (левая)»
  const locSideTxt = (L, gl) => {
    if (!PAIR[gl] || (L || []).includes(gl)) return '';
    const r = (L || []).includes(PAIR[gl][0]),
      l = (L || []).includes(PAIR[gl][1]);
    return r && !l ? ' (правая)' : l && !r ? ' (левая)' : '';
  };
  // множитель модификатора: «x2», «x0.5» и дроби «x2/3», «x1/3» (Reputation B27, Maintenance B143)
  const multOf = v => {
    const m = String(v).match(/^x\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/i);
    return m ? parseFloat(m[1]) / (m[2] ? parseFloat(m[2]) : 1) || 1 : 1;
  };
  function traitCost(t) {
    // атака на 1 единицу урона — это 0,25 кубика при любом уровне (B61): уровень не умножает цену
    const one = isIA(t) && (t.mods || []).some(m => m.on && m.name === IA_ONE),
      B = Number(t.base_points) || 0,
      Lp = t.can_level || t.points_per_level ? (one ? 1 : lv(t)) * (Number(t.points_per_level) || 0) : 0;
    // pct — ко всей цене; pctL — только к части «за уровень» (affects: levels_only, как ограничения Magery, B66);
    // pctB — только к базовой части (base_only). Модификатор с количеством (per) считается adj × n («−10% за каждый +1 SM»).
    // Плоская прибавка у черты «за каждую конечность» (flatLvl, Modified Arm, B53) умножается на уровень.
    let pct = 0,
      pctL = 0,
      pctB = 0,
      flat = 0,
      mult = 1;
    (t.mods || [])
      .filter(m => m.on)
      .forEach(m => {
        const v = String(m.adj || '')
            .trim()
            .replace(',', '.'),
          k = m.per ? Math.max(1, Number(m.n) || 1) : 1;
        if (/^x/i.test(v)) mult *= multOf(v);
        else if (v.endsWith('%')) {
          const p = (parseFloat(v) || 0) * k;
          if (m.affects === 'levels_only') pctL += p;
          else if (m.affects === 'base_only') pctB += p;
          else pct += p;
        } else flat += (parseFloat(v) || 0) * k * (t.flatLvl ? Math.max(1, lv(t)) : 1);
      });
    const f = p => 1 + Math.max(p, -80) / 100;
    let c = ((B + flat) * f(pct + pctB) + Lp * f(pct + pctL)) * mult;
    if (t.cr && CRM[t.cr]) c *= CRM[t.cr];
    // у Репутации дроби отбрасываются (B27); иначе дробная цена округляется вверх, к плюсу (−7,5 → −7), как в GCS и GURPS Game Aid
    if (t.roundDown) return Math.trunc(c + (c < 0 ? -1e-9 : 1e-9));
    return Math.ceil(c - 1e-9);
  }
  const kind = t => {
    const g = (t.tags || []).join(' '),
      c = traitCost(t);
    if (/Quirk/i.test(g) || (c === -1 && !/Disadvantage/i.test(g))) return 'quirk';
    if (/Perk/i.test(g) || (c === 1 && !/Advantage/i.test(g))) return 'perk';
    return c < 0 || /Disadvantage/i.test(g) ? 'dis' : 'adv';
  };
  // бонусы черт: атрибуты, защиты, навыки
  // и снаряжения с собой (компас +1 к Навигации, аптечка к Первой помощи — как считают GCS и gmentor)
  function bonuses(d) {
    const b = { attr: {}, skill: [] };
    const src = [
      ...(d.traits || []),
      ...(d.equip || []).filter(e => (e.features || []).length && !e.stored && Inv.carried(d.equip, e, 'equipped')),
    ];
    for (const t of src)
      for (const f of t.features || []) {
        const n = (Number(f.amount) || 0) * (f.per_level ? lv(t) : 1);
        // запас сил (мана и т. п.) — отдельный запас: прибавка к ЕУ из импортированной записи (gmentor, GCS) не засчитывается
        if (f.type === 'attribute_bonus' && /^fp$|fatigue/i.test(String(f.attribute || '')) && isER(t)) continue;
        if (f.type === 'attribute_bonus') {
          // Lifting ST и Striking ST (B65, B88): прибавка только к базовому грузу или только к урону, не к СЛ и ЕЖ
          const a =
            f.attribute === 'st' && f.limitation === 'lifting_only'
              ? 'st_lift'
              : f.attribute === 'st' && f.limitation === 'striking_only'
                ? 'st_strike'
                : f.attribute;
          b.attr[a] = (b.attr[a] || 0) + n;
        }
        if (f.type === 'skill_bonus' && f.selection_type === 'skills_with_name' && f.name)
          b.skill.push({ cmp: f.name.compare, q: String(f.name.qualifier || '').toLowerCase(), n, src: t.name });
      }
    // откуда прибавки к защитам — для расклада в броске
    b.why = { dodge: [], parry: [], block: [] };
    for (const t of d.traits || [])
      for (const f of t.features || [])
        if (f.type === 'attribute_bonus' && b.why[f.attribute])
          b.why[f.attribute].push([t.ru || t.name, (Number(f.amount) || 0) * (f.per_level ? lv(t) : 1)]);
    const cr = (d.traits || []).find(
      t => /^(combat reflexes|боевые рефлексы)/i.test(t.en || t.name) || /^боевые рефлексы/i.test(t.ru || '')
    );
    if (cr && !(cr.features || []).some(f => f.type === 'attribute_bonus' && ['dodge', 'parry', 'block'].includes(f.attribute)))
      ['dodge', 'parry', 'block'].forEach(a => {
        b.attr[a] = (b.attr[a] || 0) + 1;
        b.why[a].push(['Боевые рефлексы', 1]);
      });
    return b;
  }
  const qTxt = c =>
    !c || !c.compare
      ? ''
      : { is: `«${c.qualifier}»`, starts_with: `«${c.qualifier}…»`, contains: `с «${c.qualifier}» в названии` }[c.compare] ||
        `«${c.qualifier}»`;
  // Запас сил (Energy Reserve, B326): отдельный запас энергии (мана, Ярость и т. п.), не входит в общие ЕУ.
  // Размер — уровень черты («Запас сил 3 (Мана)» в шаблоне или уровень записи), название запаса — в скобках.
  // «Energy Reserve», «Запас сил», «Запас энергии», «Запас маны», «Запас магии» (gmentor и GCS, шаблоны АвПП): отдельный запас, не ЕУ
  const ER_RE = /^(?:Energy Reserve|Запас (?:сил|энерги\S*|маны|магии))/i;
  const isER = t => !!t && [t.name, t.en, t.ru, ((t.third_party || {}).gmentor || {}).loc].some(x => ER_RE.test(String(x || '')));
  // англоязычное название запаса из скобок → наше («Energy Reserve (Mana)», «(Magical)» → Мана)
  const RES_RU = {
    mana: 'Мана',
    magical: 'Мана',
    magic: 'Мана',
    'magic energy': 'Мана',
    arcane: 'Мана',
    rage: 'Ярость',
    fury: 'Ярость',
    concentration: 'Концентрация',
    focus: 'Концентрация',
    'power of light': 'Сила Света',
    light: 'Сила Света',
    holy: 'Сила Света',
    // английские имена из шаблонов АвПП (SPEC_EN в gurps-rules.js): «Energy Reserve (Holy Power)» — «Сила Света», не «Holy Power»
    'holy power': 'Сила Света',
    nature: 'Природа',
    elements: 'Стихии',
    energy: 'Кураж',
    'holy, shadow or discipline': 'Свет, Тьма или Послушание',
    whirlpool: 'Водоворот',
    maelstrom: 'Водоворот',
    'soul shards': 'Осколки души',
    'soul shard': 'Осколки души',
    'stolen mana': 'Украденная мана',
    cunning: 'Кураж',
    bravado: 'Кураж',
    spirit: 'Кураж',
  };
  const resName = raw => {
    const x = String(raw || '').trim();
    return RES_RU[x.toLowerCase()] || x;
  };
  function reservesOf(d) {
    const L = [];
    for (const t of d.traits || []) {
      if (!isER(t)) continue;
      const nm = String(t.name || ''),
        all = [nm, String(t.en || ''), String(t.ru || '')].join(' | '),
        byName = Number((all.match(/Запас (?:сил|энерги\S*|маны|магии)\s+(\d+)/i) || [])[1]),
        paren = (all.match(/\(([^)]+)\)/) || [])[1] || String(t.note || t.notes || ''),
        // «Запас маны» без скобок — запас «Мана»
        byWord = /Запас маны|Запас магии/i.test(all) ? 'Мана' : '';
      L.push({
        n: byName > 0 ? byName : Math.max(1, Number(t.levels) || 1),
        res: resName(paren) || byWord,
      });
    }
    // запас без названия пополняет первый названный (купленная черта «Запас сил» к шаблонной «Запас сил 1 (Мана)»)
    const dflt = (L.find(x => x.res) || {}).res || 'Запас сил',
      by = new Map();
    for (const x of L) by.set(x.res || dflt, (by.get(x.res || dflt) || 0) + x.n);
    return [...by].map(([name, max]) => ({ name, max }));
  }
  // счетчики запасов в d.res (с пометкой rsv): размер берется из черт, остаток сохраняется; лишние убираются
  function syncReserves(d) {
    const R = reservesOf(d);
    if (!R.length && !(d.res || []).some(r => r.rsv)) return;
    const cur = (d.res = d.res || []);
    for (const r of R) {
      // прежнее английское имя счетчика («Holy Power») — тот же счетчик под русским именем, остаток сохраняется
      const x = cur.find(q => q.rsv && q.name === r.name) || cur.find(q => q.rsv && q.name !== r.name && resName(q.name) === r.name);
      if (x) {
        x.name = r.name;
        x.max = r.max;
        x.v = Math.min(Number(x.v) || 0, r.max);
      } else cur.push({ name: r.name, v: r.max, max: r.max, rsv: 1, bar: true });
    }
    d.res = cur.filter(q => !q.rsv || R.some(r => r.name === q.name));
  }
  function calc(d) {
    // группа черты: лист и окна правки — t.group; прежний импорт GCS писал t.grp (аудит 4) — переносим
    (d.traits || []).forEach(t => {
      if (t && t.grp != null) {
        if (!t.group && t.grp) t.group = t.grp;
        delete t.grp;
      }
    });
    if (d.tplMig !== 3 && GURPS4.migrateTpl && GURPS4._S && GURPS4._S.lib) GURPS4.migrateTpl(GURPS4._S, d);
    // черты расы и класса без метки шаблона у прежних персонажей АвПП — по данным расы и класса (GURPS4.markOrigin)
    if (d.tplMark !== 1 && d.origin && GURPS4.markOrigin && sysCap(GURPS4._S, 'classes')) GURPS4.markOrigin(GURPS4._S, d);
    // навыки шаблона класса АвПП: заметка из названия — в заметку, «Рассекатель чар, одноручный» (GURPS4.fixClassSkills)
    if (d.skMig !== 1 && GURPS4.fixClassSkills && sysCap(GURPS4._S, 'classes')) GURPS4.fixClassSkills(GURPS4._S, d);
    if (d.nameMig !== 1 && GURPS4.migrateNames && GURPS4._S && GURPS4._S.lib) GURPS4.migrateNames(GURPS4._S, d);
    if (d.coinMig !== 1 && sysCap(GURPS4._S, 'coins')) GURPS4.migrateCoins(GURPS4._S, d);
    // разовая поправка веса вещей АвПП, у которых в данных был вес 0 (решение автора 14.12.2026): только нетронутый вес
    if ((d.wtMig || 0) < WT_VER && sysCap(GURPS4._S, 'classes')) GURPS4.migrateWeights(d);
    // комплекты доспехов АвПП — частями по слотам фигуры (gurps-armor-parts.js; решение автора 15.12.2026). Без флага:
    // проверка дешевая, а комплект может прийти и позже (стартовый набор, ремесло, старая копия из сети)
    if (GURPS4.Parts && GURPS4._S && GURPS4._S.lib && sysCap(GURPS4._S, 'classes')) GURPS4.Parts.splitAll(GURPS4._S, d);
    syncReserves(d);
    const A = d.attrs || {},
      B = bonuses(d),
      ab = k => Number(B.attr[k]) || 0;
    const st = 10 + (A.st || 0) + ab('st'),
      dx = 10 + (A.dx || 0) + ab('dx'),
      iq = 10 + (A.iq || 0) + ab('iq'),
      ht = 10 + (A.ht || 0) + ab('ht');
    // «Свое значение» (d.over): производная величина вносится руками, как в gmentor; на очки не влияет, помечается в листе
    const O = d.over || {},
      ov = (v, k) => (O[k] !== undefined && O[k] !== '' && O[k] !== null && Number.isFinite(Number(O[k])) ? Number(O[k]) : v),
      ovKeys = Object.keys(O).filter(k => O[k] !== undefined && O[k] !== '' && O[k] !== null && Number.isFinite(Number(O[k])));
    const hp = ov(st + (A.hp || 0) + ab('hp'), 'hp'),
      will = ov(iq + (A.will || 0) + ab('will'), 'will'),
      per = ov(iq + (A.per || 0) + ab('per'), 'per'),
      fp = ov(ht + (A.fp || 0) + ab('fp'), 'fp');
    const bs = ov((dx + ht) / 4 + (A.bs || 0) * 0.25 + ab('basic_speed'), 'bs'),
      bm0 = ov(Math.floor(bs) + (A.bm || 0) + ab('basic_move'), 'bm'),
      // хромота от черты Lame или искалеченной ноги и ступни (gurps-limbs.js; Basic Set, с. 141, 421): Базовый ход 0, 2 или
      // не больше половины Базовой скорости
      bm = Limbs.basicMove(d, bm0, bs),
      legless = bm === 0 && bm0 > 0;
    const stL = st + ab('st_lift'),
      bl = (stL * stL) / 5 >= 10 ? Math.round((stL * stL) / 5) : Math.round(((stL * stL) / 5) * 10) / 10;
    const row = stRow(st + ab('st_strike'));
    const wt =
      (d.equip || []).filter(e => !e.stored && Inv.carried(d.equip, e, 'equipped')).reduce((s, e) => s + lbs(e.weight) * Inv.qty(e), 0) +
      (GURPS4.Purse ? GURPS4.Purse.weight(d) : 0); // монеты кошелька — тоже вес
    const encL = [1, 2, 3, 6, 10].findIndex(k => wt <= bl * k);
    const enc = encL < 0 ? 4 : encL;
    // бонус защиты щита (БЗ): ко всем активным защитам, если щит в руках (Basic Set, с. 287)
    const db = Math.max(
      0,
      ...(d.equip || [])
        .filter(x => eqx(x).db && Inv.carried(d.equip, x, 'equipped') && Inv.worn(d.equip, x))
        .map(x => Number(eqx(x).db) || 0)
    );
    // нагрузка не снижает уклонение ниже 1 (Basic Set, с. 17)
    const dodge0 = Math.max(1, Math.floor(bs) + 3 + ab('dodge') - enc + db),
      move0 = legless ? 0 : Math.max(1, Math.floor(bm * [1, 0.8, 0.6, 0.4, 0.2][enc]));
    // раны и усталость (Basic Set, с. 419, 426): меньше 1/3 ЕЖ — «Шатается», ход и уклонение вдвое; меньше 1/3 ЕУ — «Вымотан»,
    // ход, уклонение и СЛ вдвое (СЛ — без влияния на урон и ЕЖ); эффекты складываются, округление вверх.
    // Действует состояние: рана ставит его сама (GURPS4.afterHurt), снять можно в меню состояний
    const hpCur = hp - (Number(d.hpLost) || 0),
      fpCur = fp - (Number(d.fpLost) || 0),
      hasC = id => (d.conds || []).some(c => c && c.id === id && !c.off),
      reeling = hasC('reeling'),
      tired = hasC('tired'),
      half = v => Math.ceil(v / 2),
      cut = v => (reeling && tired ? half(half(v)) : reeling || tired ? half(v) : v),
      // ярость берсерка: раны не снижают ход (Basic Set, с. 124)
      rage = hasC('berserk'),
      cutM = v => (rage ? (tired ? half(v) : v) : cut(v));
    const dodge = dodge0 > 0 ? Math.max(1, cut(dodge0)) : dodge0,
      // поза и состояние меняют Ход (Basic Set, с. 387, «Movement Point Costs»): пригнувшись +1/2 очка движения за гекс (Ход ×2/3),
      // на коленях и ползком +2 (Ход ×1/3), лежа — все очки на один гекс (1), сидя двигаться нельзя; оглушенный делает «Ничего не делать»
      // (с. 364, «Movement: None!»). Всегда можно пройти хотя бы один гекс, кроме сидя и оглушения
      movePost = (m => {
        if (hasC('unconscious')) return { v: 0, why: 'без сознания' };
        if (legless && !hasC('flying')) return { v: 0, why: 'ног нет: стоять и ходить нельзя (с. 141)' };
        if (hasC('stun') || hasC('mstun')) return { v: 0, why: 'оглушен: «Ничего не делать»' };
        if (hasC('sit')) return { v: 0, why: 'сидя двигаться нельзя' };
        // прижатый беспомощен и не делает маневров, требующих движения (с. 370)
        if (hasC('pinned')) return { v: 0, why: 'прижат: двигаться нельзя (с. 370)' };
        // в воздухе (с. 18, 56): с чертой «Полет» Ход в воздухе — Базовая скорость ×2, дроби отбрасываются (не Базовый ход ×2);
        // «Хождение по воздуху» — как по земле. Без этих черт (заклинание, предмет) Ход полета задает их описание
        // нагрузка снижает Ход тем же множителем, что и на земле (с. 17, дроби отбрасываются, не меньше 1). Улучшенный ход (воздух)
        // (с. 52) — только наибольшая скорость по прямой (как спринт), Ход в бою не меняет: показывается в пояснении
        if (hasC('flying') && GURPS4.hasTrait && GURPS4.hasTrait(d, 'Flight') && !GURPS4.hasTrait(d, 'Walk on Air')) {
          const air = Math.max(1, Math.floor(Math.floor(bs * 2) * [1, 0.8, 0.6, 0.4, 0.2][enc])),
            em = (d.traits || []).find(
              x =>
                x &&
                !x.disabled &&
                /enhanced move/i.test(x.en || x.name || '') &&
                /air|воздух/i.test([x.en, x.name, x.ru, x.notes].join(' '))
            ),
            lv = em ? Number(em.levels) || Number((String(em.name).match(/(\d+(?:[.,]5)?)\s*(?:\(|$)/) || [])[1]) || 1 : 0,
            mul = lv ? Math.pow(2, Math.floor(lv)) * (lv % 1 ? 1.5 : 1) : 1;
          return {
            v: air,
            why:
              'летит: Ход в воздухе — Базовая скорость ×2 (с. 18, 56)' +
              (enc ? `, нагрузка ×${[1, 0.8, 0.6, 0.4, 0.2][enc]}` : '') +
              (lv ? `; Улучшенный ход ${lv} (воздух): по прямой до ${Math.floor(air * mul)} (с. 52)` : ''),
            over: true,
            top: lv ? Math.floor(air * mul) : 0,
          };
        }
        if (hasC('prone')) return { v: 1, why: 'лежа: все очки движения на один гекс' };
        if (hasC('crawl')) return { v: Math.max(1, Math.floor(m / 3)), why: 'ползком: ход ×1/3' };
        if (hasC('kneel')) return { v: Math.max(1, Math.floor(m / 3)), why: 'на коленях: ход ×1/3' };
        if (hasC('crouch')) return { v: Math.max(1, Math.floor((m * 2) / 3)), why: 'пригнувшись: ход ×2/3' };
        // спринт (с. 354): +20% к Ходу после первой секунды бега, дроби отбрасываются, но не меньше +1 гекса; пригнувшись бежать нельзя (с. 364)
        if (hasC('sprinting')) return { v: Math.max(m + 1, Math.floor(m * 1.2)), why: 'бежит: Ход +20%, не меньше +1 (с. 354)' };
        return null;
      })(Math.max(1, cutM(move0))),
      moveFull = Math.max(1, cutM(move0)),
      move = movePost
        ? (hasC('sprinting') || movePost.over) && movePost.v > moveFull
          ? movePost.v
          : Math.min(moveFull, movePost.v)
        : moveFull,
      stE = tired ? half(st) : st;
    // СП по частям тела: надетые доспехи (данные GCS) и черта Damage Resistance; слои складываются
    const dr = Object.fromEntries(Object.keys(DRLOC).map(k => [k, drAt(d, k, '')]));
    // СЛ и ЕЖ дешевле на 10% за каждую единицу размера больше нуля, не больше чем на 80% (Basic Set, с. 15, 16);
    // дробь округляется вверх (Basic Set, с. 9: «round all fractions – however small – up»)
    const smCut = Math.min(80, Math.max(0, Number(d.sm) || 0) * 10),
      ap = Object.entries(A).reduce((s, [k, n]) => {
        const c = (ATTR[k] || 0) * (Number(n) || 0);
        return s + ((k === 'st' || k === 'hp') && smCut ? Math.ceil((c * (100 - smCut)) / 100 - 1e-9) : c);
      }, 0);
    const tr = (d.traits || []).map(t => [kind(t), traitCost(t)]);
    const sum = k => tr.filter(x => x[0] === k).reduce((s, x) => s + x[1], 0);
    const sk = (d.skills || []).filter(s => !s.tech).reduce((s, x) => s + (Number(x.points) || 0), 0),
      te = (d.skills || []).filter(s => s.tech).reduce((s, x) => s + (Number(x.points) || 0), 0),
      sp = (d.spells || []).reduce((s, x) => s + (Number(x.points) || 0), 0);
    const disRace = (d.traits || []).filter(t => t.tpl === 'race' && kind(t) === 'dis').reduce((n, t) => n + traitCost(t), 0);
    const pts = { attrs: ap, adv: sum('adv'), perk: sum('perk'), dis: sum('dis'), quirk: sum('quirk'), skills: sk, tech: te, spells: sp };
    pts.spent = Object.values(pts).reduce((a, b) => a + b, 0);
    pts.left = (Number(d.total) || 0) - pts.spent;
    pts.disRace = disRace;
    // прибавки к атрибутам от расового шаблона (d.tplAttr: { id шаблона: { kind, attrs } }): идут в цену шаблона
    const raceA = {};
    Object.values(d.tplAttr || {})
      .filter(t => t && t.kind === 'race')
      .forEach(t => Object.entries(t.attrs || {}).forEach(([k, v]) => (raceA[k] = (raceA[k] || 0) + (Number(v) || 0))));
    const raceAp = Object.entries(raceA).reduce((s, [k, n]) => {
      const c = (ATTR[k] || 0) * n;
      return s + ((k === 'st' || k === 'hp') && smCut ? Math.ceil((c * (100 - smCut)) / 100 - 1e-9) : c);
    }, 0);
    // в предел недостатков входит все с отрицательной ценой, в том числе сниженные атрибуты; расовые недостатки
    // и расовое снижение атрибутов не входят (Basic Set, с. 11)
    pts.disAttr = Object.entries(A).reduce((n, [k, v]) => n + Math.min(0, (ATTR[k] || 0) * ((Number(v) || 0) - (raceA[k] || 0))), 0);
    pts.disCount = pts.dis - disRace + pts.disAttr;
    // для показа (как в GURPS Game Aid): черты расы — своей строкой, остальное по видам без них;
    // стартовые и заработанные: d.ptsLog — выдачи очков после старта, d.total — всего
    const raceOf = k => (d.traits || []).filter(t => t.tpl === 'race' && kind(t) === k).reduce((n, t) => n + traitCost(t), 0);
    pts.quirkRace = raceOf('quirk');
    pts.view = {
      attrs: ap - raceAp,
      adv: pts.adv + pts.perk - raceOf('adv') - raceOf('perk'),
      dis: pts.dis - disRace,
      quirk: pts.quirk - pts.quirkRace,
      skills: sk + te,
      spells: sp,
      race: (d.traits || []).filter(t => t.tpl === 'race').reduce((n, t) => n + traitCost(t), 0) + raceAp,
    };
    pts.earned = (Array.isArray(d.ptsLog) ? d.ptsLog : []).reduce((s, x) => s + (Number(x.pts) || 0), 0);
    pts.start = (Number(d.total) || 0) - pts.earned;
    // Магичность или Дарованная сила (Power Investiture, B77) — прибавка к уровню заклинаний; уровень — у черты или числом в конце имени («Дарованная сила (Свет) 1»)
    // уровень — большее из поля уровня и числа в названии: у персонажа из другой программы они могут расходиться
    // («Магичность 2» с полем уровня 1); «Магичность 0» без уровней прибавки не дает
    const magery = (d.traits || [])
      .filter(t => /^(magery|power investiture|дарованная сила|магичность)/i.test(t.en || t.name))
      .reduce((m, t) => {
        const byName = Number((String(t.name).match(/(\d+)\s*$/) || [])[1]) || 0,
          byLv = t.levels != null ? lv(t) : 0;
        return Math.max(m, byName, byLv);
      }, 0);
    return {
      st,
      dx,
      iq,
      ht,
      hp,
      will,
      per,
      fp,
      bs,
      bm,
      bmLame: bm !== bm0 ? bm0 : null,
      over: ovKeys,
      bl,
      thr: row[1],
      sw: row[2],
      wt,
      enc,
      dodge,
      move,
      moveFull,
      movePost: movePost ? movePost.why : '',
      dodge0,
      move0,
      hpCur,
      fpCur,
      reeling,
      tired,
      stE,
      raceA,
      pts,
      B,
      magery,
      db,
      dr,
      parryBonus: ab('parry') + db,
      blockBonus: ab('block') + db,
    };
  }
  const lbs = w => {
    const m = String(w || '0')
      .replace(',', '.')
      .match(/([\d.]+)\s*(lb|kg|oz)?/);
    if (!m) return 0;
    const n = parseFloat(m[1]) || 0;
    // килограммы — по «игровому» соответствию Basic Set, с. 9: 1 фунт = 0,5 кг
    return m[2] === 'kg' ? n * 2 : m[2] === 'oz' ? n / 16 : n;
  };
  const attrOf = s => String(s.difficulty || 'iq/a').split('/')[0],
    diffOf = s =>
      String(s.difficulty || 'iq/a')
        .split('/')
        .pop();
  const attrVal = (C, a) => ({ st: C.st, dx: C.dx, iq: C.iq, ht: C.ht, will: C.will, per: C.per })[a] ?? 10;
  const sName = s => s.name + (s.specialization ? ` (${s.specialization})` : '');
  const sBonus = (C, s) =>
    C.B.skill
      .filter(b => {
        // навык из шаблона сеттинга назван по-русски (en — английское), из библиотеки — по-английски: проверяются оба,
        // со специализацией и без («Guns (Musket)»)
        const N = [s.name, s.en, sName(s), s.en && s.specialization ? `${s.en} (${s.specialization})` : '', s.ru]
          .filter(Boolean)
          .map(x => String(x).toLowerCase());
        return N.some(n => (b.cmp === 'starts_with' ? n.startsWith(b.q) : b.cmp === 'contains' ? n.includes(b.q) : n === b.q));
      })
      .reduce((x, b) => x + b.n, 0);
  // навыки-универсалы («Наука!», «Оружие!»), к которым привязан навык (поле covers универсала: имена навыков)
  const low = x =>
    String(x || '')
      .trim()
      .toLowerCase();
  const wildOf = (d, s) =>
    s.tech || /!\s*$/.test(String(s.name || ''))
      ? []
      : (d.skills || []).filter(
          w =>
            w !== s &&
            !w.tech &&
            /!\s*$/.test(String(w.name || '')) &&
            (w.covers || []).some(c => [sName(s), s.name, s.ru].filter(Boolean).map(low).includes(low(c)))
        );
  // уровень навыка: по очкам или по лучшему умолчанию; привязанный к универсалу — не ниже уровня универсала
  // (универсал заменяет любой навык, который он покрывает; GCS записывает это умолчанием от него без штрафа)
  function skillLevel(d, s, C = calc(d), depth = 0) {
    const r = skillLevel0(d, s, C, depth);
    if (depth > 1) return r;
    for (const w of wildOf(d, s)) {
      if (!(Number(w.points) > 0)) continue;
      const l = skillLevel0(d, w, C, depth + 1).lvl;
      if (l != null && (r.lvl == null || l > r.lvl)) {
        const base = attrVal(C, attrOf(s));
        return { lvl: l, rel: l - base, attr: attrOf(s), wild: w.name };
      }
    }
    return r;
  }
  function skillLevel0(d, s, C, depth) {
    if (s.tech) return techLevel(d, s, C, depth);
    const p = Number(s.points) || 0,
      a = attrOf(s),
      base = attrVal(C, a),
      mag = s._spell ? C.magery : 0;
    if (p > 0) {
      // универсальный навык (Дж, «Наука!») стоит втрое дороже Очень трудного, как в GCS: уровень по трети очков
      const q = diffOf(s) === 'w' ? p / 3 : p,
        step = q >= 4 ? 1 + Math.floor(q / 4) : q >= 2 ? 1 : q >= 1 ? 0 : -1;
      const lvl = base + DIFF[diffOf(s)] + step + mag + sBonus(C, s);
      return { lvl, rel: lvl - base, attr: a };
    }
    let best = null;
    for (const df of s.defaults || []) {
      let v = null;
      if (['st', 'dx', 'iq', 'ht', 'will', 'per'].includes(df.type)) v = attrVal(C, df.type) + (df.modifier || 0);
      else if (df.type === 'skill' && depth < 2) {
        const o = (d.skills || []).find(
          x =>
            x !== s && x.name === df.name && (!df.specialization || x.specialization === df.specialization) && (Number(x.points) || 0) > 0
        );
        if (o) v = skillLevel(d, o, C, depth + 1).lvl + (df.modifier || 0);
      }
      if (v != null && (best == null || v > best)) best = v;
    }
    if (best == null) return { lvl: null, rel: null, attr: a };
    best += sBonus(C, s);
    return { lvl: best, rel: best - base, attr: a, def: true };
  }
  function techLevel(d, s, C, depth) {
    const df = s.default || {},
      // техника заклинания (Plant Spells): родитель — заклинание персонажа, а не навык
      par =
        df.of === 'spell'
          ? (d.spells || []).find(x => x.name === df.name || x.en === df.name)
          : (d.skills || []).find(
              x => !x.tech && (x.name === df.name || x.en === df.name) && (!df.specialization || x.specialization === df.specialization)
            );
    const pl = par ? skillLevel(d, df.of === 'spell' ? { ...par, _spell: true } : par, C, depth + 1).lvl : null;
    if (pl == null) return { lvl: null, rel: null, attr: 'dx' };
    const p = Number(s.points) || 0,
      base = pl + (df.modifier || 0),
      up = diffOf(s) === 'h' ? Math.max(0, p - 1) : p;
    const cap = pl + (Number(s.limit) || 0);
    return { lvl: Math.min(base + up, cap), rel: Math.min(base + up, cap) - pl, attr: df.name };
  }
  // расклад парирования для подсказки и броска: база от навыка, поправка оружия, прибавки черт и щита
  const parryWhy = (C, lvl, mod, by) =>
    [
      `${by ? by + ' ' : 'навык '}${lvl}: ${lvl}/2 + 3 = ${Math.floor(lvl / 2) + 3}`,
      mod ? `оружие ${mod > 0 ? '+' : ''}${mod}` : '',
      ...((C.B && C.B.why && C.B.why.parry) || []).map(([n, v]) => `${n} ${v > 0 ? '+' : ''}${v}`),
      C.db ? `щит +${C.db}` : '',
    ]
      .filter(Boolean)
      .join('; ');
  // кубики: "sw+1" → "2d+1" с учетом СЛ
  function dice(str, C) {
    // «2к+1» (русская к, как в книгах и данных сеттинга) — те же кубы, что «2d+1»
    let s = String(str || '')
        .trim()
        .replace(/(\d)\s*[кК](?=[\d\s+-]|$)/g, '$1d'),
      m = s.match(/^(thr|sw)\s*([+-]\s*\d+)?\s*(.*)$/i);
    if (!m) return s;
    const b = (m[1].toLowerCase() === 'sw' ? C.sw : C.thr).match(/(\d+)d([+-]\d+)?/),
      n = Number(b[1]),
      k = (Number(b[2]) || 0) + (Number((m[2] || '').replace(/\s/g, '')) || 0);
    return `${n}d${k ? (k > 0 ? '+' + k : k) : ''}${m[3] ? ' ' + m[3] : ''}`;
  }
  // Луки, арбалеты и проды (Basic Set, с. 270): у оружия своя СЛ, по ней считаются урон и дальность («×15/×20» — от СЛ лука).
  // Лук не сильнее стрелка — иначе стрелять из него нельзя. Арбалет или прод сильнее стрелка можно взять, но взвод дольше:
  // на 1–2 СЛ сильнее — время перезарядки вдвое, на 3–4 — 20 секунд стоя с рычагом взвода («козьей ногой», с. 276, сноска 5), на 5+ — перезарядить нельзя.
  // Отличный лук или арбалет — дальность +20% (с. 277). bowKind: 'bow' | 'xbow' | ''.
  const bowKind = w =>
    !w || !w.ranged
      ? ''
      : (w.defaults || []).some(x => x.type === 'skill' && x.name === 'Bow')
        ? 'bow'
        : (w.defaults || []).some(x => x.type === 'skill' && x.name === 'Crossbow')
          ? 'xbow'
          : '';
  // СЛ лука задается у предмета (bowST); если ее нет — СЛ стрелка, как раньше. У прода СЛ записана в самом предмете (урон и дальность — числа).
  const bowRel = w => /^\s*(thr|sw)\b/i.test(String(w.damage || '')) || /^\s*[x×]/i.test(String(w.range || ''));
  const bowST = (e, w, C) => {
    if (!bowRel(w)) return Number(String(w.strength || '').match(/\d+/)) || C.st;
    const n = Number(e.bowST);
    return n > 0 ? Math.round(n) : C.st;
  };
  function bowProps(e, w, C) {
    const kind = bowKind(w);
    if (!kind) return null;
    const st = bowST(e, w, C),
      row = stRow(st),
      // дальность по качеству теперь запекается в запись при покупке (w.rangeK); +20% здесь — только для прежних сохранений с «отличным» луком
      fine = (e.grade || {}).q === 'fine' && !w.rangeK ? 1.2 : 1,
      over = st - C.st,
      note = [];
    const range = String(w.range || '')
      .split('/')
      .map(p => {
        const m = p.trim().match(/^([x×])?\s*(\d[\d,]*(?:\.\d+)?)/i);
        if (!m) return p;
        const v = Number(m[2].replace(/,/g, '')) * (m[1] ? st : 1) * fine;
        return String(Math.round(v));
      })
      .join('/');
    let shots = String(w.shots || ''),
      usable = true;
    if (kind === 'bow' && over > 0) {
      usable = false;
      note.push(`лук СЛ ${st} сильнее стрелка (СЛ ${C.st}): стрелять из него нельзя (B270)`);
    }
    if (kind === 'xbow' && over > 0) {
      if (over <= 2) {
        shots = shots.replace(/\((\d+)(i?)\)/, (_, n, i) => `(${Number(n) * 2}${i})`);
        note.push(`СЛ ${st} выше СЛ стрелка на ${over}: перезарядка вдвое дольше (B270)`);
      } else if (over <= 4) {
        shots = shots.replace(/\((\d+)(i?)\)/, '(20$2)');
        note.push(`СЛ ${st} выше СЛ стрелка на ${over}: взвод 20 секунд, стоя, с рычагом взвода (B270, B276)`);
      } else note.push(`СЛ ${st} выше СЛ стрелка на ${over}: перезарядить нельзя (B270)`);
    }
    if (fine !== 1) note.push('отличное: дальность +20% (B277)');
    return { kind, st, rel: bowRel(w), range, shots, usable, note, Cb: { ...C, thr: row[1], sw: row[2] } };
  }
  // Природная атака (Innate Attack, Basic Set, с. 61): доли кубика (каждые +1/−1 к урону — ±0,3 уровня, как в gmentor) и «1 единица урона»
  // (¼ цены 1к). В библиотеке GCS этих вариантов нет — добавляются при загрузке; в цене — фиксированная добавка или множитель.
  const IA_TYPE = {
    Burn: 'burn',
    Corrosion: 'cor',
    Crush: 'cr',
    Cut: 'cut',
    Fatigue: 'fat',
    'Huge Pierce': 'pi++',
    Impaling: 'imp',
    'Large Pierce': 'pi+',
    Piercing: 'pi',
    'Small Pierce': 'pi-',
    Toxic: 'tox',
  };
  const IA_ADD = /^([+\-−]\d) к урону \(доли кубика\)$/,
    IA_ONE = '1 единица урона вместо 1к';
  const isIA = t => /^Innate Attack \(/.test(String((t && (t.en || t.name)) || ''));
  const iaMods = t => {
    const p = Number(t.points_per_level) || 0,
      have = new Set((t.mods || []).map(m => m.name));
    const add = [-3, -2, -1, 1, 2, 3]
      .map(k => ({
        name: `${k > 0 ? '+' : '−'}${Math.abs(k)} к урону (доли кубика)`,
        adj: String(Math.round(p * 0.3 * k * 10) / 10),
        note: '',
        on: false,
      }))
      .concat([{ name: IA_ONE, adj: 'x0.25', note: '', on: false }]);
    return add.filter(m => !have.has(m.name));
  };
  const iaPrep = L => {
    for (const t of L || []) if (isIA(t)) t.mods = [...(t.mods || []), ...iaMods(t)];
  };
  // строка атаки черты: урон от уровня (число кубиков) и долей кубика, тип по специализации, делитель брони; ближний бой —
  // при модификаторе «Melee Attack» (досягаемость из его названия, навык Драка или ЛВ), иначе дальний: Точн. 3, Дальн. 10/100,
  // ск. 1, отдача 1, навык Природная атака или ЛВ−4 (с. 61, 201)
  const iaWeapon = t => {
    const on = (t.mods || []).filter(m => m.on),
      spec = (String(t.en || t.name).match(/\(([^)]+)\)/) || [])[1] || '',
      ty = IA_TYPE[spec] || '',
      n = Math.max(1, lv(t) || 1),
      one = on.some(m => m.name === IA_ONE),
      addM = on.map(m => (m.name.match(IA_ADD) || [])[1]).find(Boolean),
      add = addM ? Number(addM.replace('−', '-')) : 0,
      ad = on.map(m => (m.name.match(/^Armor Divisor \(([\d.]+)\)/) || [])[1]).find(Boolean),
      mel = on.find(m => /^Melee Attack/.test(m.name)),
      dmg = (one ? '1' : `${n}d${add ? (add > 0 ? '+' : '') + add : ''}`) + (ad ? ` (${ad})` : '') + (ty ? ' ' + ty : '');
    if (mel)
      return {
        usage: 'атака',
        damage: dmg,
        reach: ((mel.name.match(/Reach (.+)$/) || [])[1] || 'C').replace(/\s/g, ''),
        parry: /Cannot Parry/.test(on.map(m => m.name).join('|')) ? 'No' : '0',
        defaults: [{ type: 'skill', name: 'Brawling' }, { type: 'dx' }],
      };
    return {
      usage: 'выстрел',
      ranged: true,
      damage: dmg,
      accuracy: '3',
      range: '10/100',
      rate_of_fire: '1',
      shots: '',
      recoil: '1',
      defaults: [
        { type: 'skill', name: 'Innate Attack' },
        { type: 'dx', modifier: -4 },
      ],
    };
  };
  function weapons(d, C = calc(d)) {
    const out = [];
    // оружие предметов в руках и природные атаки черт (Клыки и когти, Природная атака)
    const src = [
      ...(d.equip || []).filter(x => !x.disabled && !x.destroyed && Inv.carried(d.equip, x, 'equipped') && Inv.worn(d.equip, x)),
      // ti — номер черты: строка атаки на листе открывает правку этой черты
      ...(d.traits || [])
        .filter(t => (t.weapons || []).length)
        .map(t => ({ name: t.ru || t.name, weapons: t.weapons, trait: true, ti: d.traits.indexOf(t) })),
      ...(d.traits || [])
        .filter(t => isIA(t) && !(t.weapons || []).length && !t.disabled)
        .map(t => ({ name: t.ru || t.name, weapons: [iaWeapon(t)], trait: true, ti: d.traits.indexOf(t) })),
    ];
    // строки оружия — свои или собранные из текста гранаты АвПП (gurps-throw.js; без штук — нет)
    for (const e of src)
      for (const [wi, w] of weaponsOf(e).entries()) {
        let best = null,
          bestName = '';
        for (const df of w.defaults || []) {
          let v = null,
            nm = '';
          if (['st', 'dx', 'iq', 'ht'].includes(df.type)) {
            v = attrVal(C, df.type) + (df.modifier || 0);
            nm = ANAME[df.type];
          } else if (df.type === 'skill') {
            const o = (d.skills || []).find(
              x =>
                !x.tech &&
                (x.name === df.name || x.en === df.name) &&
                (!df.specialization || !x.specialization || x.specialization === df.specialization)
            );
            if (o) {
              const l = skillLevel(d, o, C).lvl;
              if (l != null) {
                v = l + (df.modifier || 0);
                nm = df.name;
              }
            }
          }
          if (v != null && (best == null || v > best)) {
            best = v;
            bestName = nm;
          }
        }
        // балансировка оружия (качество): поправка к навыку этим предметом
        if (best != null) best += GURPS4.wskOf(d, e);
        const bp = bowProps(e, w, C);
        if (bp && !bp.usable) best = null;
        // Нехватка СЛ (Basic Set, с. 270): −1 к навыку за каждую недостающую единицу до минимальной СЛ оружия.
        // У луков и арбалетов своя СЛ — они разобраны выше.
        const needST = bp ? 0 : Number((String(w.strength || '').match(/\d+/) || [])[0]) || 0,
          lackST = Math.max(0, needST - C.st);
        if (lackST && best != null) best -= lackST;
        const wnote = [...(bp ? bp.note : []), ...(lackST ? [`СЛ ${C.st} ниже нужной ${needST}: −${lackST} к навыку (B270)`] : [])].join(
          '; '
        );
        const pm = String(w.parry || '').match(/[-+]?\d+/),
          bm = String(w.block || '').match(/[-+]?\d+/);
        out.push({
          item: e.name,
          usage: w.usage || '',
          ranged: !!w.ranged,
          damage: dice(w.damage, bp ? bp.Cb : C),
          skill: best,
          skillName: bestName,
          // огнестрел или луч по списку навыков оружия (Guns, Gunner, Beam Weapons) — даже если стрелок без навыка и бьет от ЛВ
          gunSk: (w.defaults || []).some(df => df.type === 'skill' && /^(Guns|Gunner|Beam Weapons)$/i.test(df.name || '')),
          reach: w.reach || '',
          range: bp ? bp.range : w.range || '',
          acc: w.accuracy || '',
          rof: w.rate_of_fire || '',
          rcl: w.recoil || '',
          shots: bp ? bp.shots : w.shots || '',
          ...(bp ? { bow: { kind: bp.kind, st: bp.st, own: bp.rel, eq: d.equip.indexOf(e) } } : {}),
          ...(e.trait ? { natural: true, ti: e.ti } : { eqi: d.equip.indexOf(e) }),
          wi,
          ...(bp || wnote ? { note: wnote } : {}),
          parry:
            w.parry && !/no/i.test(w.parry) && best != null ? Math.floor(best / 2) + 3 + (pm ? Number(pm[0]) : 0) + C.parryBonus : null,
          parryWhy: w.parry && !/no/i.test(w.parry) && best != null ? parryWhy(C, best, pm ? Number(pm[0]) : 0) : '',
          parryTag: String(w.parry || '').replace(/[-+]?\d+/, ''),
          block:
            w.block && !/no/i.test(w.block) && best != null ? Math.floor(best / 2) + 3 + (bm ? Number(bm[0]) : 0) + C.blockBonus : null,
          st: w.strength || '',
          // вес предмета (фунты): мелкое метательное до 1 фунта парируется с −2 (Basic Set, с. 376)
          lbs: GURPS4.lbs ? GURPS4.lbs(e.weight) || 0 : 0,
        });
      }
    // атаки без оружия есть у всех (Basic Set, с. 271): удар рукой — укол-1 дроб. по ЛВ, Боксу, Драке или Каратэ; удар ногой — укол дроб.
    // по ЛВ-2, Драке-2 или Каратэ-2. Надбавка к урону за кубик базового укола: Бокс (только рука) +1 при ЛВ+1 и +2 при ЛВ+2,
    // Драка +1 при ЛВ+2, Каратэ +1 при ЛВ и +2 при ЛВ+1; берется наибольшая (с. 182, 203, 231). Парирование без оружия не считается.
    const known = n => {
      const o = (d.skills || []).find(x => !x.tech && (x.name === n || x.en === n) && (Number(x.points) || 0) > 0),
        l = o ? skillLevel(d, o, C).lvl : null;
      return l == null ? null : { lvl: l, rel: l - C.dx };
    };
    const box = known('Boxing'),
      brw = known('Brawling'),
      kar = known('Karate'),
      perDie = kick =>
        Math.max(
          0,
          !kick && box ? (box.rel >= 2 ? 2 : box.rel >= 1 ? 1 : 0) : 0,
          brw && brw.rel >= 2 ? 1 : 0,
          kar ? (kar.rel >= 1 ? 2 : kar.rel >= 0 ? 1 : 0) : 0
        ),
      nDice = Number((String(C.thr).match(/(\d+)d/) || [])[1]) || 1,
      nat = (item, kick) => {
        const opts = [
          [C.dx + (kick ? -2 : 0), 'ЛВ'],
          ...(kick ? [] : [[box && box.lvl, 'Boxing']]),
          [brw && brw.lvl - (kick ? 2 : 0), 'Brawling'],
          [kar && kar.lvl - (kick ? 2 : 0), 'Karate'],
        ]
          .filter(o => o[0] != null && o[0] !== false && !Number.isNaN(o[0]))
          .sort((p, q) => q[0] - p[0]);
        const add = (kick ? 0 : -1) + perDie(kick) * nDice;
        out.push({
          item,
          natural: true,
          usage: '',
          ranged: false,
          damage: dice(`thr${add ? (add > 0 ? '+' + add : add) : ''} cr`, C),
          skill: opts[0][0],
          skillName: opts[0][1],
          reach: kick ? 'C,1' : 'C',
          range: '',
          acc: '',
          rof: '',
          rcl: '',
          shots: '',
          parry: kick ? null : Math.floor(opts[0][0] / 2) + 3 + C.parryBonus,
          parryWhy: kick ? '' : parryWhy(C, opts[0][0], 0, opts[0][1]),
          parryTag: '',
          block: null,
          st: '',
        });
      };
    nat('Punch', false);
    nat('Kick', true);
    return out;
  }
  const values = (S, c) => {
    const C = calc(c.data);
    return {
      СЛ: C.st,
      ЛВ: C.dx,
      ИН: C.iq,
      ЗД: C.ht,
      ЕЖ: C.hp,
      ЕУ: C.fp,
      Воля: C.will,
      Восприятие: C.per,
      'Базовая скорость': C.bs,
      'Базовый ход': C.bm,
      Уклонение: C.dodge,
      'Осталось очков': C.pts.left,
    };
  };

  // ---------- мастер ----------
  const nice = n => String(n || '').replace(/@([^@]*)@/g, '[$1]');
  const featTxt = f => {
    const n = (f.amount > 0 ? '+' : '') + f.amount + (f.per_level ? ' за уровень' : '');
    if (f.type === 'attribute_bonus') return `${n} к ${ANAME[f.attribute] || f.attribute}`;
    if (f.type === 'skill_bonus') return `${n} к навыку ${(f.name || {}).qualifier || ''}`;
    if (f.type === 'conditional_modifier') return `${n} ${f.situation || ''}`;
    if (f.type === 'reaction_bonus') return `реакция ${n} ${f.situation || ''}`;
    return '';
  };
  // описание записи библиотеки: что известно из данных (цена, тип, бонусы, модификаторы, заметки, страница)
  // Описание черты: по точному названию, затем по названию без уточнения в скобках; все фобии — одно общее описание.
  const descOf = (S, x) => {
    // свое описание записи персонажа (изменено пользователем или пришло из gmentor) важнее библиотечного
    if (x && typeof x === 'object' && x.desc) return x.desc;
    const D = (S.lib || {}).desc || {},
      n = String((x && x.name) || '');
    // навыки лежат под ключом «s|название» (названия черт и навыков совпадают: Flight, Mimicry), техники — «q|», заклинания — «p|»
    if (x && x.difficulty && !x.college) return D[(x.tech ? 'q|' : 's|') + n.split(' (')[0].split('/TL')[0].trim()] || '';
    if (x && x.college) return D['p|' + n.split(' (')[0]] || '';
    if (D[n]) return D[n];
    const b = n
      .replace(/@[^@]*@/g, '')
      .split(' (')[0]
      .split(':')[0]
      .split('/TL')[0]
      .trim();
    return /phobia/i.test(b) ? D.Phobia || '' : D[b] || '';
  };
  // Русское название записи библиотеки. kind: t — черта, s — навык, p — заклинание, e — предмет.
  // Переводится название без уточнения; уточнение в скобках переводится, если оно известно, иначе остается как есть.
  // Данные персонажа хранят английское название: по нему идут все связи, требования и обмен с GCS.
  const ruName = (S, kind, x) => {
    // свое русское имя записи (из gmentor или введенное вручную) важнее словаря
    if (x && typeof x === 'object' && x.ru) return x.ru;
    const N = (S.lib || {}).names || {},
      K = N[kind] || {},
      full = nice(String((typeof x === 'string' ? x : x && x.name) || '')),
      m = full.match(/^(.*?)(\/TL[^ (]*)?(?: \((.*)\))?$/) || [],
      base = (m[1] || full)
        .replace(/\[[^\]]*\]/g, '')
        .replace(/[:\s-]+$/, '')
        .trim(),
      tr = t => (N.x || {})[t] || t;
    // навык с уточнением целиком в словаре («Guns (Pistol)» — по книге у каждого навыка свое слово): как есть
    if (m[3] && (K[full] || K[base + ' (' + m[3] + ')'])) return K[full] || K[base + ' (' + m[3] + ')'];
    let ru = K[full] || K[base],
      spec = m[3] ? tr(m[3]) : tr((full.match(/\[([^\]]*)\]/) || [])[1] || '');
    if (!ru) {
      // составные названия: «Language: Orcish», «Dislikes Cats», «Military Rank»; подстановка [Limb] — уже в spec,
      // в остатке названия ее нет (иначе «Выкручивание ([Limb], Limb)»)
      const b = m[1] || full,
        c = b.indexOf(': '),
        pre = Object.keys(N.pre || {}).find(k => b.startsWith(k + ' ')),
        join = r => [...new Set([r.replace(/\[[^\]]*\]/g, '').trim(), spec].filter(Boolean))].join(', ');
      if (c > 0 && K[b.slice(0, c)]) [ru, spec] = [K[b.slice(0, c)], join(b.slice(c + 2))];
      else if (pre) [ru, spec] = [N.pre[pre], join(b.slice(pre.length + 1))];
      else if (kind === 't' && / Rank$/.test(b)) [ru, spec] = [K.Rank, join(b.slice(0, -5))];
    }
    return ru ? ru + (spec ? ` (${spec})` : '') : '';
  };
  const nameHtml = (S, kind, x, en) => {
    const e = en || nice(String((typeof x === 'string' ? x : x && x.name) || '')),
      // навык с уточнением: русское название тоже с ним — «Щит (баклер)», как в окне персонажа (уточнение — по names.json → x)
      sp =
        kind === 's' && x && typeof x === 'object' && !x.ru && x.specialization && !/@/.test(x.specialization) && !/\(/.test(x.name || ''),
      r = ruName(S, kind, sp ? sName(x) : x);
    return r ? `<span class="nm2"><span>${esc(r)}</span><small lang="en">${esc(e)}</small></span>` : esc(e);
  };
  // Значки и рисунки записей GURPS и АвПП: значок по категории, цветные рисунки предметов по названию, виду, ступени и материалу — в gurps-art.js
  const $Art = {
    get ruName() {
      return ruName;
    },
  };
  const { iconOf, artOf } = makeArt($Art);
  const about = (S, x) =>
    [
      descOf(S, x),
      x.local_notes || x.notes || '',
      (x.features || []).map(featTxt).filter(Boolean).join('; '),
      (x.mods || []).length ? 'Модификаторы: ' + x.mods.map(m => `${m.name} ${m.adj || ''}`).join(', ') : '',
      (x.defaults || []).length
        ? 'Умолчания: ' +
          x.defaults
            .map(q => (q.name || String(q.type).toUpperCase()) + (q.modifier ? (q.modifier > 0 ? '+' : '') + q.modifier : ''))
            .join(', ')
        : '',
      (x.weapons || [])
        .map(
          w =>
            HTM`${w.usage || 'Атака'}: ${w.damage || ''}${w.reach ? ', досягаемость ' + w.reach : ''}${w.parry ? ', парирование ' + w.parry : ''}${w.range ? ', дальность ' + w.range : ''}\
              ${w.strength ? ', СЛ ' + w.strength : ''}`
        )
        .join('; '),
      x.college
        ? HTM`Школа: ${(x.college || []).map(c => COL_RU[c] || c).join(', ')}. ${sclRu(x.spell_class)}. Цена ${spRu(x.casting_cost) || '—'}, время ${spRu(x.casting_time) || '—'}, длительность ${spRu(x.duration) || '—'}`
        : '',
      (x.tags || []).length ? 'Категории: ' + x.tags.map(t => (G$.Rules && G$.Rules.catRu ? G$.Rules.catRu(t) : t)).join(', ') : '',
      x.reference ? 'Страница: ' + x.reference + (x.src && x.src !== 'S' ? ' (описание — в книге)' : '') : '',
    ].filter(Boolean);
  // Богатство (Basic Set, с. 25–27): стартовые деньги по ТУ и множитель уровня богатства
  const TLW = [250, 500, 750, 1000, 2000, 5000, 10000, 15000, 20000, 30000, 50000, 75000, 100000];
  const WEALTH = [
    ['broke', 'Без гроша (Dead Broke)', -25, 0],
    ['poor', 'Бедный (Poor)', -15, 0.2],
    ['strug', 'Небогатый (Struggling)', -10, 0.5],
    ['avg', 'Средний (Average)', 0, 1],
    ['comf', 'Обеспеченный (Comfortable)', 10, 2],
    ['wealthy', 'Богатый (Wealthy)', 20, 5],
    ['vw', 'Очень богатый (Very Wealthy)', 30, 20],
    ['fr', 'Невероятно богатый (Filthy Rich)', 50, 100],
    ['mm1', 'Мультимиллионер 1', 75, 1000],
    ['mm2', 'Мультимиллионер 2', 100, 10000],
  ];
  const startMoney = (S, d) => {
    const w = WEALTH.find(x => x[0] === (d.wealth || 'avg')) || WEALTH[3],
      r = mrule(S);
    return Math.round((r ? r.start : TLW[Math.max(0, Math.min(12, Number(d.tl) || 0))]) * w[3] * 100) / 100;
  };
  // деньги считаются сами: стартовая сумма по богатству и ТУ минус потраченное
  function syncMoney(S, d) {
    const st = startMoney(S, d);
    if (d.moneyStart === undefined) {
      if (sysCap(S, 'coins')) d.coinMig = 1; // деньги считаются впервые — уже в новых ценах (0.042g)
      d.moneyStart = st;
      if (d.money === undefined || d.money === null || d.money === '' || !(d.equip || []).length) d.money = st;
      return;
    }
    if (d.moneyStart !== st) {
      d.money = Math.max(0, Math.round(((Number(d.money) || 0) + st - d.moneyStart) * 100) / 100);
      d.moneyStart = st;
    }
  }
  function setWealth(S, d, k) {
    d.wealth = k;
    d.traits = (d.traits || []).filter(t => t.tpl !== 'wealth');
    const w = WEALTH.find(x => x[0] === k);
    if (w && w[2])
      d.traits.push({
        id: uid(),
        name: 'Богатство: ' + w[1],
        base_points: w[2],
        tags: [w[2] < 0 ? 'Disadvantage' : 'Advantage', 'Social'],
        reference: 'B25',
        tpl: 'wealth',
      });
    syncMoney(S, d);
  }
  const kindName = t => ({ adv: 'Преимущество', perk: 'Перк', dis: 'Недостаток', quirk: 'Причуда' })[kind(t)];

  const nmq = n => ({ compare: 'is', qualifier: n });
  return {
    nice,
    artOf,
    isIA,
    iaMods,
    about,
    syncMoney,
    setWealth,
    startMoney,
    WEALTH,
    lbs,
    pf,
    coins,
    priceOf,
    moneyLabel,
    moneyHtml,
    mrule,
    ANAME,
    eqx,
    DNAME,
    lib,
    blank,
    calc,
    traitCost,
    kind,
    kindName,
    lv,
    skillLevel,
    weapons,
    dice,
    values,
    drAt,
    drGcs,
    drSides,
    drSidesTxt,
    locAny,
    locSideTxt,
    DRLOC,
    SIDE_OF,
    PAIR,
    locHit,
    locBase,
    sName,
    wildOf,
    attrOf,
    featTxt,
    descOf,
    iconOf,
    ruName,
    reservesOf,
    syncReserves,
    nameHtml,
    diffOf,
    explain: () => [],
    tip: () => '',
    ATTR,
    TLW,
    nmq,
    qTxt,
  };
})();
// --- общий интерфейс систем (см. systems.js): полоски токена, книга для компендиума, «взять», деньги ---
// цвета запасов сил: у каждого запаса свой, чтобы на токене и в листе они не сливались с ЕУ и друг с другом
const RES_COL = {
  Мана: '#4a8fe7',
  Ярость: '#e0603a',
  'Сила Света': '#f1c75b',
  Концентрация: '#5cc9a7',
  Кураж: '#e6c84a',
  Водоворот: '#38bdf8',
  'Осколки души': '#a98bff',
  'Украденная мана': '#b48cff',
};
GURPS4.resColor = n => RES_COL[String(n || '').trim()] || '#7aa7ff';
GURPS4.bars = (S, d) => {
  const K = GURPS4.calc(d);
  return [
    { v: K.hp - (d.hpLost || 0), max: K.hp, color: '#ef4a5f', n: 'ЕЖ', k: 'hp' },
    { v: K.fp - (d.fpLost || 0), max: K.fp, color: '#4cc98a', n: 'ЕУ', k: 'fp' },
    // запасы сил и свои ресурсы с отметкой «на токене» (лист → «Ресурсы»): отдельные полосы, не часть ЕУ
    ...(d.res || [])
      .filter(r => r.bar && Number(r.max) > 0)
      .map(r => ({ v: Number(r.v) || 0, max: Number(r.max), color: GURPS4.resColor(r.name), n: r.name, k: 'res:' + r.name })),
  ];
};
GURPS4.moneyFor = S => {
  const r = GURPS4.mrule(S);
  if (!r) return GURPS4.money;
  return {
    unit: r.unit,
    price: it => GURPS4.priceOf(S, it),
    wallet: d => GURPS4.coins(d.money),
    pay(d, cost0) {
      // платят целыми медяками: покупка дешевле 1м стоит 1м (5 льняных материалов — 1м, один — тоже 1м)
      const cost = cost0 > 0 ? Math.max(0.01, Math.ceil(cost0 * 100 - 1e-6) / 100) : 0,
        have = Number(d.money) || 0;
      if (have < cost) return { ok: false, text: `Не хватает ${GURPS4.coins(cost - have)}` };
      d.money = Math.round((have - cost) * 100) / 100;
      return { ok: true, text: GURPS4.coins(cost) };
    },
  };
};
GURPS4.money = {
  unit: '$',
  price: it => Number(String(it.value ?? '').replace(/[^\d.]/g, '')) || 0,
  wallet: d => '$' + (Number(d.money) || 0),
  pay(d, cost) {
    const have = Number(d.money) || 0;
    if (have < cost) return { ok: false, text: `Не хватает $${Math.round((cost - have) * 100) / 100}` };
    d.money = Math.round((have - cost) * 100) / 100;
    return { ok: true, text: `$${cost}` };
  },
};
GURPS4.take = (S, c, e) => {
  if (!e.raw) return false;
  const d = c.data;
  const o = clone(e.raw);
  delete o.src;
  o.id = uid();
  const k = e.type === 'trait' ? 'traits' : e.type === 'item' ? 'equip' : e.type === 'spell' ? 'spells' : 'skills';
  if (k === 'traits' && (o.can_level || o.points_per_level)) o.levels = 1;
  // та же уровневая черта уже есть (в том числе из шаблона класса): уровни складываются в одну запись, второй записи нет
  if (k === 'traits' && GURPS4.mergeLeveled && GURPS4.mergeLeveled(d, o)) return true;
  if (k === 'equip') {
    o.qty = 1;
    o.equipped = true;
  }
  if (k === 'skills' || k === 'spells') o.points = 1;
  (d[k] = d[k] || []).push(o);
  GURPS4.applyReplace(d, k, o);
  return true;
};
// Устаревшие русские названия предметов АвПП (setting.renames: id → прежние названия). По id записи — всегда; без id библиотеки — по названию,
// только если оно однозначное: не совпадает с нынешним названием другого предмета («Слабое лечебное зелье» и «Толстая кожа» без id не трогаются).
const REN_SKIP = ['Сумка'];
const renIdx = S => {
  const X = (S.lib || {}).setting,
    R = (X && X.renames) || null;
  if (!R) return null;
  if (S._renIdx && S._renIdx.R === R) return S._renIdx;
  const cur = new Map(((S.lib || {}).equipment || []).map(e => [e.id, e.name])),
    now = new Set(cur.values()),
    cnt = new Map();
  Object.values(R).forEach(L => L.forEach(n => cnt.set(n, (cnt.get(n) || 0) + 1)));
  const byName = new Map();
  for (const [id, L] of Object.entries(R))
    for (const n of L) if (cnt.get(n) === 1 && !now.has(n) && !REN_SKIP.includes(n) && cur.has(id)) byName.set(n, id);
  return (S._renIdx = { R, cur, byName });
};
// новое название для записи (или '' — менять не надо)
GURPS4.renamed = (S, it) => {
  const I = renIdx(S);
  // записи из файлов GCS и gmentor (gcs) не трогаются: их название должно совпадать с файлом
  if (!I || !it || it.gcs || typeof it.name !== 'string') return '';
  if (it.id && I.cur.has(it.id)) return (I.R[it.id] || []).includes(it.name) ? I.cur.get(it.id) : '';
  const id = I.byName.get(it.name);
  return id ? I.cur.get(id) : '';
};
GURPS4.renameList = (S, L) => {
  let n = 0;
  for (const it of L || []) {
    const nm = GURPS4.renamed(S, it);
    if (nm) {
      it.name = nm;
      n++;
    }
  }
  return n;
};
// вес вещей, исправленный в данных АвПП: английское название → [прежние значения, новое]. Вес, который правили вручную, остается
// 1 — «Камень возвращения» 0,5 кг; 2 — нитки, тотемы, кольца, подвески, перчатки, пыль и субстанция (решение автора 14.12.2026,
// вес по аналогии — notes/avpp-zero-weight.md). Номер растет — прежние персонажи проверяются еще раз
const WT_VER = 2;
const Z = ['', '0', '0 kg', '0 lb'];
const WT_FIX = {
  Hearthstone: [Z, '0.5 kg'],
  'Coarse Thread': [Z, '0.05 kg'],
  'Fine Thread': [Z, '0.05 kg'],
  'Silken Thread': [Z, '0.05 kg'],
  'Heavy Silken Thread': [Z, '0.05 kg'],
  'Rune Thread': [Z, '0.05 kg'],
  'Strange Dust': [Z, '0.1 kg'],
  'Lesser Magic Essence': [Z, '0.1 kg'],
  'Braided Copper Ring': [Z, '0.05 kg'],
  'Earth Totem': [Z, '0.5 kg'],
  'Fire Totem': [Z, '0.5 kg'],
  'Water Totem': [Z, '0.5 kg'],
  'Air Totem': [Z, '0.5 kg'],
  'Malachite Pendant': [Z, '0.1 kg'],
  'Tigerseye Band': [Z, '0.05 kg'],
  'Ring of Silver Might': [Z, '0.05 kg'],
  'Pendant of the Agate Shield': [Z, '0.1 kg'],
  'Heavy Jade Ring': [Z, '0.05 kg'],
  'Golden Dragon Ring': [Z, '0.05 kg'],
  'Engraved Truesilver Ring': [Z, '0.05 kg'],
  'Ruby Pendant of Fire': [Z, '0.1 kg'],
  'Simple Opal Ring': [Z, '0.05 kg'],
  "Hillman's Leather Gloves": [Z, '0.1 kg'],
  'Heavy Linen Gloves': [Z, '0.1 kg'],
};
GURPS4.migrateWeights = d => {
  d.wtMig = WT_VER;
  let n = 0;
  for (const it of d.equip || []) {
    const f = it && !it.gcs && WT_FIX[it.en];
    if (f && f[0].includes(it.weight == null ? '' : String(it.weight).trim())) {
      it.weight = f[1];
      n++;
    }
  }
  return n;
};
// разовая замена названий в снаряжении (контейнеры — тоже записи снаряжения) и в сохраненных рецептах персонажа
GURPS4.migrateNames = (S, d) => {
  if (!renIdx(S)) return 0;
  d.nameMig = 1;
  let n = GURPS4.renameList(S, d.equip);
  for (const r of d.recipes || []) {
    const nm = GURPS4.renamed(S, { id: r.item, name: r.name });
    if (nm) {
      r.name = nm;
      n++;
    }
    (r.ings || []).forEach(g => {
      const x = GURPS4.renamed(S, { name: g[0] });
      if (x) {
        g[0] = x;
        n++;
      }
    });
  }
  return n;
};
// Деньги АвПП разделены на 10 (0.042g): у прежнего персонажа кошелек и цены вещей в снаряжении делятся на 10 один раз,
// вещь из библиотеки берет нынешнюю цену. Новый персонаж (деньги еще не считались) только помечается.
GURPS4.coinDiv = (S, it) => {
  if (!it || !it.cur || it.gcs) return false;
  const lib = (S._coinLib && S._coinLib.L === S.lib.equipment && S._coinLib.M) || new Map((S.lib.equipment || []).map(e => [e.id, e]));
  S._coinLib = { L: S.lib.equipment, M: lib };
  const e0 = it.id && lib.get(it.id),
    g = it.grade || {},
    // вещь с качеством или материалом: нынешняя цена записи библиотеки с тем же множителем (зеленый палаш, медный клеймор)
    e = e0 && (g.q || g.m) && GURPS4.Grade ? GURPS4.Grade.make(S, e0, g.q || '', g.m || '') : e0,
    v = Number(String(it.value ?? '').replace(/[^\d.]/g, '')) || 0;
  it.value = e && e.cur ? e.value : v ? Math.max(0.01, Math.round(v * 10) / 100) : 0;
  return true;
};
GURPS4.migrateCoins = (S, d) => {
  if (!sysCap(S, 'coins') || !S.lib) return 0;
  d.coinMig = 1;
  if (d.moneyStart === undefined) return 0;
  const r = v => Math.round((Number(v) || 0) * 10) / 100;
  d.money = r(d.money);
  d.moneyStart = r(d.moneyStart);
  let n = 0;
  for (const it of d.equip || []) if (GURPS4.coinDiv(S, it)) n++;
  return n;
};
// Запись мастерской заменяет другую (поле replaces): если прежняя есть у персонажа, она убирается, очки переходят
GURPS4.applyReplace = (d, k, e) => {
  const R = (e.replaces || []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
  if (!R.length) return '';
  const L = d[k] || [],
    i = L.findIndex(x => x !== e && (R.includes(String(x.name || '').toLowerCase()) || R.includes(String(x.en || '').toLowerCase())));
  if (i < 0) return '';
  const old = L.splice(i, 1)[0];
  if ((k === 'skills' || k === 'spells') && Number(old.points) > 0) e.points = Number(old.points);
  if (k === 'equip') e.qty = old.qty ?? e.qty;
  if (k === 'traits' && old.levels != null && e.can_level) e.levels = old.levels;
  return old.name;
};
GURPS4.checks = (S, d) => {
  const K = GURPS4.calc(d);
  return [
    ['СЛ', K.st],
    ['ЛВ', K.dx],
    ['ИН', K.iq],
    ['ЗД', K.ht],
    ['Воля', K.will],
    ['Восприятие', K.per],
    ['Уклонение', K.dodge],
  ].map(([name, v]) => ({ name, kind: 'gurps', v }));
};
// предмет со стола (сундук, торговец): простая запись в снаряжение
GURPS4.addItem = (S, c, it) => {
  (c.data.equip = c.data.equip || []).push({
    id: uid(),
    name: it.name,
    qty: it.qty || 1,
    value: it.price || 0,
    weight: '0',
    equipped: true,
    ...(GURPS4.mrule(S) ? { cur: GURPS4.mrule(S).unit } : {}),
  });
};
// быстрый лист (боковая панель): возвращает разметку; кнопки обрабатывает quick.js по data-атрибутам
GURPS4.quick = (S, c, head) => {
  const D = c.data,
    G = GURPS4,
    K = G.calc(D),
    // en — английское название навыка: подсказкой, если на кнопке русское
    R = (t, n0, k = '', a = '', en = '') => {
      const n = n0 + G$.Conds.gurps(D, k, a);
      return `<button type="button" data-qg="${esc(t)}|${n}"${en && en !== t ? ` data-tip="${esc(en)}"` : ''}><span>${esc(t)}</span><b>${n}</b></button>`;
    };
  // названия навыков — по русским книгам (names.json, как в листе), без перевода — английское
  const sk = (D.skills || [])
    .map(s => {
      const r = G.skillLevel(D, s, K),
        en = G.sName(s);
      return [s.ru || (G.ruName && G.ruName(S, 's', en)) || en, r.lvl, String(r.attr || '').toLowerCase(), en];
    })
    .filter(x => x[1] != null)
    .sort((a, b) => b[1] - a[1]);
  return (
    head +
    HTM`<div class="q-body"><div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b></div>
        <h4>ЕЖ и ЕУ</h4>\
      <div class="q-tr"><span>ЕЖ</span><span class="stepper"><button type="button" data-qhp="hpLost|1">−</button><b>${K.hp - (D.hpLost || 0)}</b>\
      <small>/ ${K.hp}</small><button type="button" data-qhp="hpLost|-1">+</button></span></div><div class="q-tr"><span>ЕУ</span>\
      <span class="stepper"><button type="button" data-qhp="fpLost|1">−</button><b>${K.fp - (D.fpLost || 0)}</b><small>/ ${K.fp}</small>\
      <button type="button" data-qhp="fpLost|-1">+</button></span></div>
        <h4>Атрибуты и защита</h4><div class="q-sk">${R('СЛ', K.st, 'attr', 'st')}\
      ${R('ЛВ', K.dx, 'attr', 'dx')}${R('ИН', K.iq, 'attr', 'iq')}${R('ЗД', K.ht, 'attr', 'ht')}${R('Воля', K.will)}${R('Восприятие', K.per)}${R('Уклонение', K.dodge, 'def')}\
      </div>
        \
      <h4>Навыки</h4>\
      <div class="q-sk">${sk.map(([n, l, a, en]) => R(n, l, 'skill', a, en)).join('') || '<span class="muted">Нет</span>'}</div>
        <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`
  );
};

// названия для показа (gurps-names.js): типы урона, коды урона в тексте, режимы атаки, пол
Object.assign(GURPS4, GNames);
// режим атаки с названием навыка («Broadsword Swing» у оружия АвПП): с системой S навык тоже по-русски — «Палаш замах»
GURPS4.usageRu = (s, S) => {
  const t = GNames.usageRu(s);
  if (!S || !/[A-Za-z]{3}/.test(t)) return t;
  return t.replace(/[A-Z][A-Za-z'-]*(?: [A-Z][A-Za-z'-]*)*/g, w => GURPS4.ruName(S, 's', w) || w);
};
export { GURPS4 };
// Следующее число очков навыка при «+» и «−»: 1, 2, 4, далее +4; у универсального (Дж) — втрое: 3, 6, 12, далее +12
GURPS4.skillStep = (s, up) => {
  const k = GURPS4.diffOf(s) === 'w' ? 3 : 1,
    p = (Number(s.points) || 0) / k,
    // допустимые числа: 1, 2, 4, 8, 12…; с нестандартного (3, 6 — из файла) шаг идет к ближайшему допустимому
    n = up
      ? p < 1
        ? 1
        : p < 2
          ? 2
          : p < 4
            ? 4
            : Math.floor(p / 4) * 4 + 4
      : p > 8
        ? Math.ceil(p / 4) * 4 - 4
        : p > 4
          ? 4
          : p > 2
            ? 2
            : p > 1
              ? 1
              : 0;
  return Math.round(n * k);
};
// Подгонка одежды и доспеха по фигуре (Basic Set, с. 20, «Shopping for the Big, Tall, Thin, and Small»): при Skinny, Fat
// и Dwarfism вещь шьют на заказ за +10%, при Very Fat и Gigantism — за +20%. В большом городе на ТУ6+ готовое по фигуре
// можно найти — тогда наценку снимают, поправив цену в окне покупки. Возвращает { k, why } или null.
GURPS4.fit = (S, d, it) => {
  if (!d || !it) return null;
  const tg = (it.tags || []).join('|');
  if (!/Body Armor|Limb Armor|Clothing|Headgear|Gloves|Footwear/i.test(tg)) return null;
  const T = (d.traits || []).map(t => String(t.en || t.name || '').trim());
  const big = T.find(n => /^(Very Fat|Gigantism)$/i.test(n)),
    mid = T.find(n => /^(Skinny|Fat|Dwarfism)$/i.test(n));
  const n = big || mid;
  return n ? { k: big ? 1.2 : 1.1, why: `${big ? '+20%' : '+10%'} за подгонку по фигуре: ${n} (B20)` } : null;
};

// Прочность предмета (Basic Set, с. 483, «Damage to Objects»). ЕЖ: 4 × ∛вес (фунты) у сложных предметов (механизмы, огнестрел,
// приборы — Unliving) и 8 × ∛вес у цельных (клинки, топоры, щиты, дубины — Homogenous), округление вверх; ведущий может
// поправить. ЗД: 10 у механизмов, 12 у цельных. Свое значение у предмета (hpMax, ht) важнее расчетного.
GURPS4.objSolid = e => {
  const W = e.weapons || [],
    t = (e.tags || []).join(' ') + ' ' + (e.name || '');
  if (/shield|щит/i.test(t)) return true;
  if (W.some(w => /^(Guns|Beam|Gunner|Liquid Projector)/.test(((w.defaults || []).find(x => x.type === 'skill') || {}).name || '')))
    return false;
  return W.length > 0 && !W.some(w => w.shots && !/^T/i.test(String(w.shots)));
};
GURPS4.objHP = e => {
  if (Number(e.hpMax) > 0) return Number(e.hpMax);
  const w = GURPS4.lbs(e.weight) || 0;
  return Math.max(1, Math.ceil((GURPS4.objSolid(e) ? 8 : 4) * Math.cbrt(w) - 1e-9));
};
GURPS4.objHT = e => (Number(e.ht) > 0 ? Number(e.ht) : GURPS4.objSolid(e) ? 12 : 10);
// состояние по ЕЖ (с. 483): цел, поврежден (< 1/3), 0 и ниже — бросок ЗД при использовании, −ЕЖ — бросок на разрушение, −5×ЕЖ — уничтожен
GURPS4.objState = e => {
  const H = GURPS4.objHP(e),
    cur = H - (Number(e.hpLost) || 0);
  if (e.destroyed) return { cur, H, k: 'gone', txt: 'уничтожен' };
  if (e.disabled) return { cur, H, k: 'off', txt: 'выведен из строя' };
  if (cur <= -5 * H) return { cur, H, k: 'gone', txt: 'уничтожен' };
  if (cur <= -H) return { cur, H, k: 'crit', txt: 'на грани разрушения: бросок ЗД, при провале уничтожен' };
  if (cur <= 0) return { cur, H, k: 'bad', txt: 'сломан: бросок ЗД при каждом использовании' };
  if (cur < H / 3) return { cur, H, k: 'low', txt: 'поврежден: может работать хуже' };
  if (cur < H) return { cur, H, k: 'hurt', txt: 'поцарапан' };
  return { cur, H, k: 'ok', txt: 'цел' };
};

// Поправка к навыку от обвеса (лазерный прицел +1, B412): своя отметка attSk, модификатор gmentor («+1 к навыку»)
// или заметка («+1 to skill»). Прицел «+2 к точности только для прицельных выстрелов» навык не меняет.
GURPS4.attSk = a => {
  if (a.attSk != null) return Number(a.attSk) || 0;
  const fx = ((a.gcs || {}).fx || a.fx || []).join('; ') + '; ' + (a.notes || '');
  return [...fx.matchAll(/([+-]\d+)\s*(?:к навыку|к умению|to skill)/gi)].reduce((n, m) => n + Number(m[1]), 0);
};
// Сколько поправки из обвесов было вписано в само оружие при переносе из gmentor: в файле она стоит у вложенных
// предметов, а при переносе попадает в свойство «этому оружию». Вписанное = это свойство минус свой модификатор предмета
// (его XML хранится без вложенных предметов).
GURPS4.wskBaked = e => {
  if (e.wskAtt != null) return Number(e.wskAtt) || 0;
  const g = e.gcs || {};
  if (!g._gmx) return 0;
  const feat = (g.features || [])
      .filter(f => f.type === 'skill_bonus' && f.selection_type === 'this_weapon')
      .reduce((n, f) => n + (Number(f.amount) || 0), 0),
    own = [...String(g._gmx).matchAll(/<skill_level[^>]*>\s*([+-]?\d+)/g)].reduce((n, m) => n + Number(m[1]), 0);
  // gw — поправка качества из XML gmentor (grade.gw): она стоит в свойствах оружия, но это не обвесы
  return feat - own - (Number((e.grade || {}).gw) || 0);
};
// итог: своя поправка предмета (качество) без вписанной при переносе + обвесы, прикрепленные сейчас и не выведенные из строя
GURPS4.wskOf = (d, e) => {
  const L = d.equip || [];
  return (
    (Number(e.wsk) || 0) -
    GURPS4.wskBaked(e) +
    Inv.atts(L, e)
      .filter(a => !a.disabled && !a.destroyed)
      .reduce((n, a) => n + GURPS4.attSk(a), 0)
  );
};

// Пол персонажа ('m' | 'f' | ''): поле «Пол» в личных данных (оно же приходит из GCS и gmentor и меняется в «Текстах»),
// иначе c.gender — выбор при создании. Пол ставится при создании и меняется только в самом персонаже.
GURPS4.sexIn = c => {
  const f = ((c && c.facts) || []).find(x => /^пол$/i.test(String(x.k || '').trim()));
  return GURPS4.sexWord(f && f.v) || (c && (c.gender === 'm' || c.gender === 'f') ? c.gender : '');
};
// Кукла брони — по полу персонажа; пол не указан — мужская кукла (переключателя на кукле нет: решение автора 12.12.2026).
GURPS4.genderOf = c => GURPS4.sexIn(c) || 'm';
GURPS4.setGender = (c, g) => {
  c.gender = g === 'f' ? 'f' : 'm';
  c.facts = c.facts || [];
  let f = c.facts.find(x => /^пол$/i.test(String(x.k || '').trim()));
  if (!f) c.facts.push((f = { k: 'Пол', v: '' }));
  f.v = c.gender === 'f' ? 'женский' : 'мужской';
};
// картинка куклы: assets/doll/<раса>-<m|f>.webp; имена файлов латиницей (tools/ascii-names.js)
GURPS4.DOLL_RACE = {
  человек: 'human',
  дворф: 'dwarf',
  'ночной-эльф': 'night-elf',
  гном: 'gnome',
  дреней: 'draenei',
  'высший-эльф': 'high-elf',
  орк: 'orc',
  отрекшийся: 'forsaken',
  таурен: 'tauren',
  тролль: 'troll',
  'эльф-крови': 'blood-elf',
  гоблин: 'goblin',
  полуэльф: 'half-elf',
  'юный-дракон': 'young-dragon',
};
GURPS4.dollArt = c => {
  const d = (c && c.data) || {},
    id =
      (d.origin || {}).race ||
      String(d.raceName || '')
        .toLowerCase()
        .replace(/\s+/g, '-');
  let slug = GURPS4.DOLL_RACE[id] || 'human';
  // юный дракон ходит в облике одной из рас — кукла берется от нее
  if (slug === 'young-dragon') slug = d.dollForm || 'young-dragon';
  return `assets/doll/${slug}-${GURPS4.genderOf(c)}.webp`;
};
// облик юного дракона: в каком виде он ходит среди смертных (от этого зависит кукла брони)
GURPS4.isDragon = c => GURPS4.DOLL_RACE[(((c && c.data) || {}).origin || {}).race] === 'young-dragon';
GURPS4.DOLL_FORMS = Object.entries(GURPS4.DOLL_RACE)
  .filter(([, v]) => v !== 'young-dragon')
  .map(([k, v]) => [v, k.charAt(0).toUpperCase() + k.slice(1).replace(/-/g, ' ')]);
GURPS4.dollFormHtml = c =>
  GURPS4.isDragon(c)
    ? `<label class="f doll-form">Облик дракона<select data-gform="1" data-tip="В облике какой расы ходит дракон: от этого зависит кукла брони" aria-label="В облике какой расы ходит дракон: от этого зависит кукла брони"><option value="">— выбери облик —</option>${GURPS4.DOLL_FORMS.map(
        ([v, n]) => `<option value="${v}"${c.data.dollForm === v ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>`
    : '';

// «iq/h» → «ИН/Т»: атрибут и сложность одним языком (атрибут — сокращение листа, сложность — Л, С, Т, ОТ, Дж)
GURPS4.diffRu = s => {
  const [a, d] = String((s && s.difficulty) || s || '')
    .toLowerCase()
    .split('/');
  if (!d) return a ? GURPS4.DNAME[a] || a.toUpperCase() : '';
  return `${GURPS4.ANAME[a] || a.toUpperCase()}/${GURPS4.DNAME[d] || d.toUpperCase()}`;
};

// малый значок класса АвПП персонажа (art/classes/s0…s9, одноцветный при настройке «Иконки»): мини-лист, трекер, партия, списки.
// Порядок классов — как в app/systems/avpp/lib/avpp.json (classes[]); у других систем и без класса — пустая строка
GURPS4.AV_CLASSES = ['воин', 'паладин', 'охотник', 'разбойник', 'жрец', 'шаман', 'маг', 'чернокнижник', 'друид', 'разрушитель-чар'];
GURPS4.AV_CLASS_RU = ['Воин', 'Паладин', 'Охотник', 'Разбойник', 'Жрец', 'Шаман', 'Маг', 'Чернокнижник', 'Друид', 'Разрушитель чар'];
GURPS4.avClassIco = (c, cls = 'ico av-cls') => {
  // полный персонаж (data.origin) или строка списка (peek.acls)
  const i = chCap(c, 'classes') ? GURPS4.AV_CLASSES.indexOf(((c.data || {}).origin || {}).cls || (c.peek || {}).acls) : -1;
  return i < 0 ? '' : icoTag(`systems/avpp/art/classes/c${i}.webp`, cls, ` title="${GURPS4.AV_CLASS_RU[i]}"`);
};

// фон листа по классу и расе (АвПП): assets/sheet-bg/class-<имя>.webp, затем race-<имя>.webp; нет файла — фона нет
GURPS4.CLASS_SLUG = {
  воин: 'warrior',
  паладин: 'paladin',
  охотник: 'hunter',
  разбойник: 'rogue',
  жрец: 'priest',
  шаман: 'shaman',
  маг: 'mage',
  чернокнижник: 'warlock',
  друид: 'druid',
  'разрушитель-чар': 'spellbreaker',
};
GURPS4.sheetBgList = c => {
  const o = ((c && c.data) || {}).origin || {},
    out = [];
  if (GURPS4.CLASS_SLUG[o.cls]) out.push(`assets/sheet-bg/class-${GURPS4.CLASS_SLUG[o.cls]}.webp`);
  if (GURPS4.DOLL_RACE[o.race]) out.push(`assets/sheet-bg/race-${GURPS4.DOLL_RACE[o.race]}.webp`);
  return out;
};
// фон листа на странице ставит gurps-view.js (sheetBg): движок правил страницы не касается
