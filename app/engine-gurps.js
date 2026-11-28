import { G$, reg } from './reg.js';
import { HTM, Inv, clone, esc, icoTag, icon, uid } from './util.js';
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
  const LIBS = ['traits', 'skills', 'spells', 'equipment'];
  // СП и бонус защиты берутся из библиотеки по названию, если у предмета персонажа их нет (предмет взят в старой версии)
  let EQX = new Map();
  // из библиотеки берутся только СП и бонус защиты: остальные поля (контейнер, вложенность, количество, заметки) — свои у предмета
  const eqx = x => {
    if (x.dr || x.db) return x;
    const L = EQX.get(x.name);
    return L ? { ...x, dr: L.dr, db: L.db } : x;
  };
  async function lib(S) {
    if (S.lib) return S.lib;
    const L = {},
      from = S.libFrom || S.id;
    // файлы библиотеки грузятся параллельно
    await Promise.all(
      LIBS.map(async k => {
        try {
          L[k] = await api.assetJson(`systems/${from}/lib/${k}.json`);
        } catch (e) {
          L[k] = [];
        }
      })
    );
    // описания черт (кратко, своими словами по Basic Set; перки Martial Arts — по заметкам GCS) и значки записей (набор пользователя)
    for (const k of ['desc', 'icons', 'names']) {
      try {
        L[k] = await api.assetJson(`systems/${from}/lib/${k}.json`);
      } catch (e) {
        L[k] = {};
      }
    }
    // сеттинг поверх GURPS (например, АвПП): свои расы, классы и правила создания
    if (S.extraLib) {
      try {
        L.setting = await api.assetJson(`systems/${S.id}/lib/${S.extraLib}.json`);
      } catch (e) {
        L.setting = null;
      }
      if (L.setting) {
        const X = L.setting,
          tg = X.name || 'Сеттинг';
        if (X.items) L.equipment = [...X.items, ...L.equipment];
        // перки, классовые умения, умения оружия и техники сеттинга идут в общую библиотеку с пометкой источника
        const tr = [
          ...(X.perks || []).map((p, i) => ({
            id: 'sp-' + i,
            name: p.name,
            base_points: p.pts || 1,
            tags: ['Perk', tg],
            local_notes: p.text,
            src: 'S',
            reference: tg,
            icon: X.art && X.art.perks ? X.art.perks + i + '.svg' : undefined,
          })),
          ...(X.abilities || []).map((a, i) => ({
            id: 'sa-' + i,
            name: `${a.name} (${a.cls})`,
            base_points: 1,
            tags: ['Perk', 'Классовое умение', a.cls],
            local_notes: `Цена: ${a.cost}. Основа в GURPS: ${a.base}. ${a.text}`,
            src: 'S',
            reference: tg,
            // значок умения — свой рисунок (X.art.abilities), иначе значок его класса
            icon: X.art && X.art.abilities ? X.art.abilities + i + '.svg' : ((X.classes || []).find(k => k.name === a.cls) || {}).icon,
          })),
        ];
        const sk = [
          ...(X.wskills || []).map((w, i) => ({
            id: 'sw-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            tags: ['Combat', 'Weapon', tg],
            local_notes: w.text,
            src: 'S',
            reference: tg,
          })),
          ...(X.techs || []).map((w, i) => ({
            id: 'st-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            tech: true,
            default: { type: 'skill', name: w.skill, modifier: w.mod },
            ...(/не выше/.test(w.limitTxt || '') ? { limit: 0 } : {}),
            tags: ['Technique', tg],
            local_notes: w.text,
            src: 'S',
            reference: w.ref || tg,
          })),
        ];
        L.traits = [...tr, ...L.traits];
        L.skills = [...sk, ...L.skills];
      }
    }
    // СП и бонус защиты из библиотеки по названию предмета (для предметов персонажа без этих полей)
    EQX = new Map();
    (L.equipment || []).forEach(e => e && e.name && (e.dr || e.db) && !EQX.has(e.name) && EQX.set(e.name, e));
    S.lib = L;
    return L;
  }
  // деньги сеттинга: монеты (золото = 100 серебра = 10 000 меди), цены GURPS пересчитываются по курсу сеттинга
  const mrule = S => ((((S || {}).lib || {}).setting || {}).rules || {}).money || null;
  const coins = v => {
    const c = Math.round((Number(v) || 0) * 100),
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
      return HTM`<label class="f g-money">${label}, $<input type="number" min="0" step="0.01" data-gmoney value="${v}"></label>`;
    const c = Math.round(v * 100),
      part = [Math.floor(c / 10000), Math.floor((c % 10000) / 100), c % 100];
    return HTM`<div class="f g-money g-coins"><span>${label}</span><div class="row gap">${[
      ['g', 'золото', 'з'],
      ['s', 'серебро', 'с'],
      ['m', 'медь', 'м'],
    ]
      .map(
        ([k, n, sh], i) =>
          `<label class="g-coin" title="${n}"><span class="coin ${k}" aria-hidden="true"></span><input type="number" min="0" step="1" data-gcoin="${k}" value="${part[i]}" aria-label="${n}"><small>${sh}</small></label>`
      )
      .join('')}</div><small class="muted">1з = 100с, 1с = 100м; при покупке монеты пересчитываются сами</small></div>`;
  };
  // значение из трех полей монет рядом с измененным полем — в серебре
  const coinsRead = el => {
    const box = el.closest('.g-coins'),
      n = k => Math.max(0, Math.floor(Number((box.querySelector(`[data-gcoin="${k}"]`) || {}).value) || 0));
    return Math.round((n('g') * 100 + n('s') + n('m') / 100) * 100) / 100;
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
  const lv = t => (t.can_level || t.points_per_level ? Math.max(1, Number(t.levels) || 1) : 1);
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
  };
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
  // СП одной части тела по данным GCS (id части: torso, arm, leg…) против типа урона ('' — обычное)
  function drGcs(d, gl, type) {
    let n = 0;
    for (const x of d.equip || []) {
      const X = eqx(x);
      if (!X.dr || x.disabled || x.destroyed || !Inv.carried(d.equip, x, 'equipped') || !Inv.worn(d.equip, x)) continue;
      for (const q of X.dr) {
        if (!(q.loc || []).includes(gl)) continue;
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
          if (!L.includes(gl) && !L.includes('all')) continue;
          if (!specOk(f.specialization, type)) continue;
          n += (Number(f.amount) || 0) * (f.per_level ? lv(t) : 1);
        }
      } else if ((t.en || t.name) === 'Damage Resistance') n += lv(t);
    }
    return Math.max(0, n);
  }
  const drAt = (d, loc, type) => Math.min(...(DRLOC[loc] || ['torso']).map(gl => drGcs(d, gl, type)));
  function traitCost(t) {
    const base = (Number(t.base_points) || 0) + (t.can_level || t.points_per_level ? lv(t) * (Number(t.points_per_level) || 0) : 0);
    let pct = 0,
      flat = 0,
      mult = 1;
    (t.mods || [])
      .filter(m => m.on)
      .forEach(m => {
        const v = String(m.adj || '')
          .trim()
          .replace(',', '.');
        if (/^x/i.test(v)) mult *= parseFloat(v.slice(1)) || 1;
        else if (v.endsWith('%')) pct += parseFloat(v) || 0;
        else flat += parseFloat(v) || 0;
      });
    pct = Math.max(pct, -80);
    let c = (base + flat) * (1 + pct / 100) * mult;
    if (t.cr && CRM[t.cr]) c *= CRM[t.cr];
    // дробная цена округляется вверх, к плюсу (−7,5 → −7), как в GCS и GURPS Game Aid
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
        if (f.type === 'attribute_bonus') {
          const a = f.attribute;
          b.attr[a] = (b.attr[a] || 0) + n;
        }
        if (f.type === 'skill_bonus' && f.selection_type === 'skills_with_name' && f.name)
          b.skill.push({ cmp: f.name.compare, q: String(f.name.qualifier || '').toLowerCase(), n, src: t.name });
      }
    return b;
  }
  const qTxt = c =>
    !c || !c.compare
      ? ''
      : { is: `«${c.qualifier}»`, starts_with: `«${c.qualifier}…»`, contains: `с «${c.qualifier}» в названии` }[c.compare] ||
        `«${c.qualifier}»`;
  function calc(d) {
    const A = d.attrs || {},
      B = bonuses(d),
      ab = k => Number(B.attr[k]) || 0;
    const st = 10 + (A.st || 0) + ab('st'),
      dx = 10 + (A.dx || 0) + ab('dx'),
      iq = 10 + (A.iq || 0) + ab('iq'),
      ht = 10 + (A.ht || 0) + ab('ht');
    const hp = st + (A.hp || 0) + ab('hp'),
      will = iq + (A.will || 0) + ab('will'),
      per = iq + (A.per || 0) + ab('per'),
      fp = ht + (A.fp || 0) + ab('fp');
    const bs = (dx + ht) / 4 + (A.bs || 0) * 0.25 + ab('basic_speed'),
      bm = Math.floor(bs) + (A.bm || 0) + ab('basic_move');
    const bl = (st * st) / 5 >= 10 ? Math.round((st * st) / 5) : Math.round(((st * st) / 5) * 10) / 10;
    const row = [...DMG].reverse().find(r => st >= r[0]) || DMG[0];
    const wt = (d.equip || [])
      .filter(e => !e.stored && Inv.carried(d.equip, e, 'equipped'))
      .reduce((s, e) => s + lbs(e.weight) * (Number(e.qty) || 1), 0);
    const encL = [1, 2, 3, 6, 10].findIndex(k => wt <= bl * k);
    const enc = encL < 0 ? 4 : encL;
    // бонус защиты щита (БЗ): ко всем активным защитам, если щит в руках (Basic Set, с. 287)
    const db = Math.max(
      0,
      ...(d.equip || [])
        .filter(x => eqx(x).db && Inv.carried(d.equip, x, 'equipped') && Inv.worn(d.equip, x))
        .map(x => Number(eqx(x).db) || 0)
    );
    const dodge = Math.floor(bs) + 3 + ab('dodge') - enc + db;
    // СП по частям тела: надетые доспехи (данные GCS) и черта Damage Resistance; слои складываются
    const dr = Object.fromEntries(Object.keys(DRLOC).map(k => [k, drAt(d, k, '')]));
    // СЛ и ЕЖ дешевле на 10% за каждую единицу размера больше нуля, не больше чем на 80% (Basic Set, с. 15, 16);
    // дробь отбрасывается, как в GCS
    const smCut = Math.min(80, Math.max(0, Number(d.sm) || 0) * 10),
      ap = Object.entries(A).reduce((s, [k, n]) => {
        const c = (ATTR[k] || 0) * (Number(n) || 0);
        return s + ((k === 'st' || k === 'hp') && smCut ? Math.trunc((c * (100 - smCut)) / 100) : c);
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
    // в предел недостатков входит все с отрицательной ценой, в том числе сниженные атрибуты; расовые недостатки не входят (Basic Set, с. 11)
    pts.disAttr = Object.entries(A).reduce((n, [k, v]) => n + Math.min(0, (ATTR[k] || 0) * (Number(v) || 0)), 0);
    pts.disCount = pts.dis - disRace + pts.disAttr;
    // для показа (как в GURPS Game Aid): черты расы — своей строкой, остальное по видам без них;
    // стартовые и заработанные: d.ptsLog — выдачи очков после старта, d.total — всего
    const raceOf = k => (d.traits || []).filter(t => t.tpl === 'race' && kind(t) === k).reduce((n, t) => n + traitCost(t), 0);
    pts.quirkRace = raceOf('quirk');
    pts.view = {
      attrs: ap,
      adv: pts.adv + pts.perk - raceOf('adv') - raceOf('perk'),
      dis: pts.dis - disRace,
      quirk: pts.quirk - pts.quirkRace,
      skills: sk + te,
      spells: sp,
      race: (d.traits || []).filter(t => t.tpl === 'race').reduce((n, t) => n + traitCost(t), 0),
    };
    pts.earned = (Array.isArray(d.ptsLog) ? d.ptsLog : []).reduce((s, x) => s + (Number(x.pts) || 0), 0);
    pts.start = (Number(d.total) || 0) - pts.earned;
    const magery = (d.traits || []).filter(t => /^magery/i.test(t.name) && !/0$/.test(t.name)).reduce((m, t) => Math.max(m, lv(t)), 0);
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
      bl,
      thr: row[1],
      sw: row[2],
      wt,
      enc,
      dodge,
      move: Math.max(1, Math.floor(bm * [1, 0.8, 0.6, 0.4, 0.2][enc])),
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
        const n = s.name.toLowerCase();
        return b.cmp === 'starts_with' ? n.startsWith(b.q) : b.cmp === 'contains' ? n.includes(b.q) : n === b.q;
      })
      .reduce((x, b) => x + b.n, 0);
  // навыки-универсалы («Наука!», «Оружие!»), к которым привязан навык (поле covers универсала: имена навыков)
  const low = x =>
    String(x || '')
      .trim()
      .toLowerCase();
  const wildOf = (d, s) =>
    s.tech || /!s*$/.test(String(s.name || ''))
      ? []
      : (d.skills || []).filter(
          w =>
            w !== s &&
            !w.tech &&
            /!s*$/.test(String(w.name || '')) &&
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
      par = (d.skills || []).find(x => !x.tech && x.name === df.name && (!df.specialization || x.specialization === df.specialization));
    const pl = par ? skillLevel(d, par, C, depth + 1).lvl : null;
    if (pl == null) return { lvl: null, rel: null, attr: 'dx' };
    const p = Number(s.points) || 0,
      base = pl + (df.modifier || 0),
      up = diffOf(s) === 'h' ? Math.max(0, p - 1) : p;
    const cap = pl + (Number(s.limit) || 0);
    return { lvl: Math.min(base + up, cap), rel: Math.min(base + up, cap) - pl, attr: df.name };
  }
  // кубики: "sw+1" → "2d+1" с учетом СЛ
  function dice(str, C) {
    let s = String(str || '').trim(),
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
  const stRow = st => [...DMG].reverse().find(r => st >= r[0]) || DMG[0];
  function bowProps(e, w, C) {
    const kind = bowKind(w);
    if (!kind) return null;
    const st = bowST(e, w, C),
      row = stRow(st),
      fine = (e.grade || {}).q === 'fine' ? 1.2 : 1,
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
  function weapons(d, C = calc(d)) {
    const out = [];
    // оружие предметов в руках и природные атаки черт (Клыки и когти, Природная атака)
    const src = [
      ...(d.equip || []).filter(x => !x.disabled && !x.destroyed && Inv.carried(d.equip, x, 'equipped') && Inv.worn(d.equip, x)),
      ...(d.traits || []).filter(t => (t.weapons || []).length).map(t => ({ name: t.ru || t.name, weapons: t.weapons, trait: true })),
    ];
    for (const e of src)
      for (const w of e.weapons || []) {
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
        // балансировка оружия (качество): поправка к умению этим предметом
        if (best != null) best += Number(e.wsk) || 0;
        const bp = bowProps(e, w, C);
        if (bp && !bp.usable) best = null;
        // Нехватка СЛ (Basic Set, с. 270): −1 к умению за каждую недостающую единицу до минимальной СЛ оружия.
        // У луков и арбалетов своя СЛ — они разобраны выше.
        const needST = bp ? 0 : Number((String(w.strength || '').match(/\d+/) || [])[0]) || 0,
          lackST = Math.max(0, needST - C.st);
        if (lackST && best != null) best -= lackST;
        const wnote = [...(bp ? bp.note : []), ...(lackST ? [`СЛ ${C.st} ниже нужной ${needST}: −${lackST} к умению (B270)`] : [])].join(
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
          reach: w.reach || '',
          range: bp ? bp.range : w.range || '',
          acc: w.accuracy || '',
          rof: w.rate_of_fire || '',
          rcl: w.recoil || '',
          shots: bp ? bp.shots : w.shots || '',
          ...(bp ? { bow: { kind: bp.kind, st: bp.st, own: bp.rel, eq: d.equip.indexOf(e) } } : {}),
          ...(e.trait ? { natural: true } : { eqi: d.equip.indexOf(e) }),
          ...(bp || wnote ? { note: wnote } : {}),
          parry:
            w.parry && !/no/i.test(w.parry) && best != null ? Math.floor(best / 2) + 3 + (pm ? Number(pm[0]) : 0) + C.parryBonus : null,
          parryTag: String(w.parry || '').replace(/[-+]?\d+/, ''),
          block:
            w.block && !/no/i.test(w.block) && best != null ? Math.floor(best / 2) + 3 + (bm ? Number(bm[0]) : 0) + C.blockBonus : null,
          st: w.strength || '',
        });
      }
    // атаки без оружия есть у всех (Basic Set, с. 271): удар рукой — укол-1 дроб. по ЛВ, Боксу, Драке или Карате; удар ногой — укол дроб.
    // по ЛВ-2, Драке-2 или Карате-2. Надбавка к урону за кубик базового укола: Бокс (только рука) +1 при ЛВ+1 и +2 при ЛВ+2,
    // Драка +1 при ЛВ+2, Карате +1 при ЛВ и +2 при ЛВ+1; берется наибольшая (с. 182, 203, 231). Парирование без оружия не считается.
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
          parry: null,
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
    let ru = K[full] || K[base],
      spec = m[3] ? tr(m[3]) : (full.match(/\[([^\]]*)\]/) || [])[1] || '';
    if (!ru) {
      // составные названия: «Language: Orcish», «Dislikes Cats», «Military Rank»
      const b = m[1] || full,
        c = b.indexOf(': '),
        pre = Object.keys(N.pre || {}).find(k => b.startsWith(k + ' '));
      if (c > 0 && K[b.slice(0, c)]) [ru, spec] = [K[b.slice(0, c)], [b.slice(c + 2), spec].filter(Boolean).join(', ')];
      else if (pre) [ru, spec] = [N.pre[pre], [b.slice(pre.length + 1), spec].filter(Boolean).join(', ')];
      else if (kind === 't' && / Rank$/.test(b)) [ru, spec] = [K.Rank, [b.slice(0, -5), spec].filter(Boolean).join(', ')];
    }
    return ru ? ru + (spec ? ` (${spec})` : '') : '';
  };
  const nameHtml = (S, kind, x, en) => {
    const e = en || nice(String((typeof x === 'string' ? x : x && x.name) || '')),
      r = ruName(S, kind, x);
    return r ? `<span class="nm2"><span>${esc(r)}</span><small>${esc(e)}</small></span>` : esc(e);
  };
  // Значок записи: одноцветный рисунок красится цветом текста (маска). kind: t — черта, s — навык или техника, p — заклинание.
  const iconOf = (S, kind, x) => {
    const I = (S.lib || {}).icons || {},
      n = String((x && x.name) || ''),
      v = I[kind + '|' + n] || I[kind + '|' + n.split(' (')[0]];
    if (x && x.icon) return /\.svg$/i.test(x.icon) ? `<span class="g-ic" style="--i:url('${x.icon}')"></span>` : icoTag(x.icon);
    if (kind === 'e') return eqIcon(S, x);
    const c = v || (x ? 'c/' + catIcon(kind, x) : '');
    return c ? icFile(S, c) : '';
  };
  const icFile = (S, v) =>
    `<span class="g-ic" style="--i:url('systems/${S.libFrom || S.base || S.id}/icons/${v[0] === 'i' ? 'items' : 'categories'}/${v.slice(2)}.svg')"></span>`;
  // значок по категории: навык — по меткам, черта — по виду и знаку стоимости, заклинание — по школе
  const SKC = [
    [/Technique/, 'technique'],
    [/Melee/, 'melee'],
    [/Ranged/, 'ranged'],
    [/Vehicle/, 'vehicle'],
    [/Alchemy/, 'alchemy'],
    [/Medical/, 'medical'],
    [/Natural Science/, 'natural-science'],
    [/Social Science/, 'social-science'],
    [/Repair|Maintenance/, 'repair'],
    [/Craft/, 'craft'],
    [/Arts|Entertainment/, 'arts'],
    [/Athletic/, 'athletic'],
    [/Outdoor|Exploration/, 'outdoor'],
    [/Animal/, 'animal'],
    [/Plant/, 'plant'],
    [/Criminal|Street/, 'criminal'],
    [/Spy/, 'spy'],
    [/Police/, 'police'],
    [/Military/, 'military'],
    [/Business/, 'business'],
    [/Magical|Occult/, 'magical'],
    [/Esoteric/, 'esoteric'],
    [/Design|Invention|Engineer/, 'design'],
    [/Technical/, 'technical'],
    [/Humanities/, 'humanities'],
    [/Knowledge|Scholarly/, 'knowledge'],
    [/Social/, 'social'],
    [/Everyman/, 'everyman'],
    [/Cinematic/, 'cinematic'],
    [/Combat|Weapon/, 'melee'],
  ];
  const catIcon = (kind, x) => {
    const tg = (x.tags || []).join(' ');
    if (kind === 's') return 'skill-' + ((SKC.find(([r]) => r.test(tg)) || [])[1] || 'generic');
    if (kind === 'p') {
      const co = String((x.college || [])[0] || '')
        .toLowerCase()
        .replace(/\b(and|&)\b/g, ' ')
        .replace(/[^a-z]+/g, '-')
        .replace(/^-|-$/g, '');
      return co ? 'college-' + co : 'skill-magical';
    }
    for (const [r, f] of [
      [/Perk/, 'perk'],
      [/Quirk/, 'quirk'],
      [/Language/, 'language'],
      [/Wealth/, 'wealth'],
      [/Talent/, 'talent'],
      [/Attribute/, 'attribute'],
      [/Reputation/, 'reputation'],
    ])
      if (r.test(tg)) return 'trait-' + f;
    const dis = /Disadvantage/.test(tg) || (!/Advantage/.test(tg) && (Number(x.base_points) || 0) + (Number(x.points_per_level) || 0) < 0);
    const k = (tg.match(/Supernatural|Exotic|Social|Mental|Physical/) || ['Physical'])[0].toLowerCase();
    return `trait-${k}-${dis ? 'dis' : 'adv'}`;
  };
  // значок снаряжения: оружие — значок его умения, иначе по виду предмета (метки, название)
  const EQI = [
    [/Shield|щит/i, 'shield'],
    [/Armor|Headgear|Gloves|Footwear|Suit|брон|доспех|шлем|перчат|ботин|сапог|кольчуг/i, 'u-armor'],
    [/magazine|clip|обойм|магазин/i, 'u-magazine'],
    [/Ammunition|AmmoType|патрон|стрел|болт|\bпул/i, 'u-ammo'],
    [/quiver|колчан|кобур|holster/i, 'u-container'],
    [/backpack|рюкзак|сумк|\bbag|pouch|подсумк|разгрузк|\bvest|мешок|sack|ранец/i, 'backpack'],
    [/Potion|Ointment|Pastille|Powder|зель|мазь|эликсир/i, 'u-potion'],
    [/Money|Coin|монет|деньг|\$/i, 'u-coins'],
    [/Powerstone|камень силы/i, 'u-rune'],
    [/Medical|First Aid|аптеч|медиц|обезбол|гипс|стимул|ожог|бинт|лекар/i, 'u-heal'],
    [/scroll|свиток/i, 'u-scroll'],
    [/book|книг|справочн|grimoire|гримуар/i, 'u-spellbook'],
    [/Optics|Sensor|scope|прицел|бинокл|лазер|очки|goggles/i, 'u-target'],
    [/Communication|радио|рация|телефон|компьютер/i, 'u-chat'],
    [/watch|часы|compass|компас/i, 'u-compass-rose'],
    [/lamp|lantern|torch|flashlight|фонар|факел|ламп|свеч/i, 'u-light-source'],
    [/Clothing|одежд|плащ|куртк|костюм|рубах/i, 'u-equipment'],
    [/Camping|Survival|Food|веревк|палатк|спальн|фляг|бурдюк|паек|пайк|пищ|еда|флакон/i, 'package'],
    [/Tools|Thief|инструмент|набор|kit|лаборат|отмычк|снаряжени/i, 'u-builder-item'],
  ];
  const eqIcon = (S, x) => {
    if (!x) return '';
    const I = (S.lib || {}).icons || {},
      t = [...(x.tags || []), x.name || '', x.ru || '', x.grp || ''].join(' '),
      own = (EQI.find(([r]) => r.test(t)) || [])[1],
      W = x.weapons || [];
    if (W.length && !/u-magazine|u-ammo|shield/.test(own || '')) {
      for (const w of W)
        for (const d of (w.defaults || []).filter(q => q.type === 'skill' && !q.modifier)) {
          const v = I['s|' + d.name];
          if (v) return icFile(S, v);
        }
      return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${W.some(w => w.range || w.ranged) ? 'u-attack-ranged' : 'u-weapon'}"/></svg>`;
    }
    return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${own || 'u-equipment'}"/></svg>`;
  };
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
        ? HTM`Школа: ${(x.college || []).join(', ')}. ${x.spell_class || ''}. Цена ${x.casting_cost || '—'}, время ${x.casting_time || '—'}, длительность ${x.duration || '—'}`
        : '',
      (x.tags || []).length ? 'Метки: ' + x.tags.join(', ') : '',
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
    coinsRead,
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
    DRLOC,
    sName,
    wildOf,
    attrOf,
    featTxt,
    descOf,
    iconOf,
    ruName,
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
GURPS4.bars = (S, d) => {
  const K = GURPS4.calc(d);
  return [
    { v: K.hp - (d.hpLost || 0), max: K.hp, color: '#ef4a5f' },
    { v: K.fp - (d.fpLost || 0), max: K.fp, color: '#4cc98a' },
  ];
};
GURPS4.moneyFor = S => {
  const r = GURPS4.mrule(S);
  if (!r) return GURPS4.money;
  return {
    unit: r.unit,
    price: it => GURPS4.priceOf(S, it),
    wallet: d => GURPS4.coins(d.money),
    pay(d, cost) {
      const have = Number(d.money) || 0;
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
  if (k === 'equip') {
    o.qty = 1;
    o.equipped = true;
  }
  if (k === 'skills' || k === 'spells') o.points = 1;
  (d[k] = d[k] || []).push(o);
  return true;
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
    R = (t, n0, k = '', a = '') => {
      const n = n0 + G$.Conds.gurps(D, k, a);
      return `<button type="button" data-qg="${esc(t)}|${n}" title="3d6 под ${n}"><span>${esc(t)}</span><b>${n}</b></button>`;
    };
  const sk = (D.skills || [])
    .map(s => {
      const r = G.skillLevel(D, s, K);
      return [G.sName(s), r.lvl, String(r.attr || '').toLowerCase()];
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
      <div class="q-sk">${sk.map(([n, l, a]) => R(n, l, 'skill', a)).join('') || '<span class="muted">Нет</span>'}</div>
        <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`
  );
};

export { GURPS4 };
// Следующее число очков навыка при «+» и «−»: 1, 2, 4, далее +4; у универсального (Дж) — втрое: 3, 6, 12, далее +12
GURPS4.skillStep = (s, up) => {
  const k = GURPS4.diffOf(s) === 'w' ? 3 : 1,
    p = (Number(s.points) || 0) / k,
    n = up ? (p < 1 ? 1 : p < 2 ? 2 : p < 4 ? 4 : p + 4) : p > 4 ? p - 4 : p === 4 ? 2 : p === 2 ? 1 : 0;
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
