import { G$, reg } from './reg.js';
import { HTM, Inv, clone, esc, icoTag, icon, uid } from './util.js';
import { bsFix, spFix } from './gurps-bs.js';
import { COL_RU, sclRu, spRu } from './spell-cols.js';
import { sysCap, chCap } from './sys-ui.js';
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
  const LIBS = ['traits', 'skills', 'spells', 'equipment'];
  // СП и бонус защиты берутся из библиотеки по названию, если у предмета персонажа их нет (предмет взят в старой версии)
  let EQX = new Map();
  // из библиотеки берутся только СП и бонус защиты: остальные поля (контейнер, вложенность, количество, заметки) — свои у предмета
  const eqx = x => {
    if (x.dr || x.db) return x;
    const L = EQX.get(x.name);
    return L ? { ...x, dr: L.dr, db: L.db } : x;
  };
  // файлы библиотеки по папке (libFrom): GURPS и АвПП берут одни и те же файлы gurps4/lib, и читаются они один раз за запуск.
  // Каждая система получает свою копию (structuredClone): поправки и сеттинг АвПП не попадают в записи GURPS и наоборот.
  // Файла нет — null (дальше подставляется то же, что и раньше при ошибке чтения)
  const RAW = new Map(),
    RAW_FILES = [...LIBS, 'spells-plant', 'skills-extra', 'traits-extra', 'desc', 'icons', 'names'];
  const rawLib = async from => {
    if (!RAW.has(from))
      RAW.set(
        from,
        (async () => {
          const R = {};
          await Promise.all(
            RAW_FILES.map(async k => {
              try {
                R[k] = await api.assetJson(`systems/${from}/lib/${k}.json`);
              } catch (e) {
                R[k] = null;
              }
            })
          );
          return R;
        })()
      );
    return structuredClone(await RAW.get(from));
  };
  async function lib(S) {
    // последняя загруженная система: нужна расчету для разовой правки шаблонных черт старых персонажей (GURPS4.migrateTpl)
    GURPS4._S = S;
    if (S.lib) return S.lib;
    const L = {},
      from = S.libFrom || S.id,
      R = await rawLib(from);
    for (const k of LIBS) L[k] = R[k] || [];
    // записи, которых нет в библиотеке GCS, дописываются, если такого имени еще нет: заклинания Plant Spells (2010),
    // навык Жезл (Wand), черта Запас сил (Energy Reserve)
    // записи мастерской GURPS (src: 'W'): такие же, как библиотека GCS, поверх нее
    try {
      const W = await api.kvGet('gurps-lib-gcs', null);
      if (W && S.base !== 'fom2')
        for (const [k, kk] of [
          ['traits', 'traits'],
          ['skills', 'skills'],
          ['spells', 'spells'],
          ['equipment', 'equipment'],
        ])
          if (Array.isArray(W[kk]) && W[kk].length) L[k] = [...W[kk], ...(L[k] || [])];
    } catch (e) {
      /* мастерской нет — остается библиотека GCS */
    }
    for (const [k, f] of [
      ['spells', 'spells-plant'],
      ['skills', 'skills-extra'],
      ['traits', 'traits-extra'],
    ]) {
      const X = R[f],
        have = new Set((L[k] || []).map(x => x.name + '|' + (x.specialization || '')));
      // дополнения нет — остается библиотека GCS
      if (X) L[k] = [...(L[k] || []), ...(X || []).filter(x => !have.has(x.name + '|' + (x.specialization || '')))];
    }
    iaPrep(L.traits);
    // поправки по Basic Set: варианты цены, частота появления, «часть силы», модификаторы с количеством (app/gurps-bs.js)
    L.traits = bsFix(L.traits);
    // требования заклинаний по GURPS Magic там, где GCS расходится с книгой (app/gurps-bs.js, SPELL_FIX)
    L.spells = spFix(L.spells);
    // у всех техник — метка Technique (у кинематографических, шуточных и алхимических ее нет): фильтр «Техники» видит все (аудит 4)
    for (const x of L.skills || []) if (x && x.tech && Array.isArray(x.tags) && !x.tags.includes('Technique')) x.tags.push('Technique');
    // описания черт (кратко, своими словами по Basic Set; перки Martial Arts — по заметкам GCS) и значки записей (набор пользователя)
    for (const k of ['desc', 'icons', 'names']) L[k] = R[k] || {};
    // словарь имен — и для поиска черт листа по русскому имени без системы под рукой (GURPS4.traitOf, gurps-combat.js)
    if (L.names.t) GURPS4.NAMES = L.names;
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
        // свои короткие описания предметов сеттинга (item-desc.json: id → текст)
        if (X.items)
          try {
            const D = await api.assetJson(`systems/${S.id}/lib/item-desc.json`);
            for (const x of X.items) if (!x.desc && D[x.id]) x.desc = D[x.id];
          } catch (e) {
            /* файла нет */
          }
        // союзники сеттинга (allies.json): шаблоны существ (бес) и черта «Союзник» к ним; файла нет — их просто нет
        try {
          const A = await api.assetJson(`systems/${S.id}/lib/allies.json`);
          X.ctraits = [...(X.ctraits || []), ...(A.ctraits || [])];
          X.allies = A.allies || [];
        } catch (e) {
          X.allies = [];
        }
        // вещи GURPS в сеттинге (АвПП, rules.gurpsEquip): только подходящие миру и с ценами сеттинга; общий список GURPS не меняется
        const GE = (X.rules || {}).gurpsEquip;
        if (GE && GE.keep)
          L.equipment = L.equipment
            .filter(e => e.id in GE.keep)
            // цена АвПП; у разновидностей — значок основы из АвПП (колющий палаш — значок палаша)
            .map(e => ({
              ...e,
              value: GE.keep[e.id],
              cur: (X.rules.money || {}).unit || 'с',
              ...(GE.icon && GE.icon[e.id] ? { icon: GE.icon[e.id] } : {}),
              // свое русское имя в сеттинге (АвПП: «Колющий клеймор», раз двуручный меч здесь — «Клеймор»)
              ...(GE.ru && GE.ru[e.id] ? { ru: GE.ru[e.id] } : {}),
            }));
        if (X.items) L.equipment = [...X.items, ...L.equipment];
        // перки, классовые умения, навыки оружия и техники сеттинга идут в общую библиотеку с пометкой источника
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
            icon:
              X.art && X.art.abilities && !a.noArt
                ? X.art.abilities + i + '.svg'
                : ((X.classes || []).find(k => k.name === a.cls) || {}).icon,
          })),
          // черты кампании (АвПП: владение доспехами, сопротивление и уязвимость к школе)
          ...(X.ctraits || []).map((c, i) => ({
            id: 'sc-' + i,
            name: c.name,
            ...(c.en ? { en: c.en } : {}),
            ...(c.base_points != null ? { base_points: c.base_points } : {}),
            ...(c.can_level ? { can_level: true, points_per_level: c.points_per_level, levels: 1 } : {}),
            ...(c.mods ? { mods: c.mods.map(m => ({ ...m })) } : {}),
            tags: [/^Уязвимость/.test(c.name) ? 'Disadvantage' : 'Advantage', 'Черта кампании', tg],
            local_notes: c.text,
            src: 'S',
            reference: tg,
          })),
        ];
        const sk = [
          ...(X.wskills || []).map((w, i) => ({
            id: 'sw-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            ...(w.defaults ? { defaults: w.defaults } : {}),
            // ближний или стрелковый — для групп навыков листа: метание и стрельба из жезла (по описанию сеттинга) — стрелковые
            tags: ['Combat', 'Weapon', /Throwing|^Wand$/.test(w.en || '') ? 'Ranged Combat' : 'Melee Combat', tg],
            local_notes: w.text,
            src: 'S',
            reference: tg,
          })),
          // профессии сеттинга (АвПП, раздел «Ремесло»): обычные навыки со ступенями и требованиями
          ...(X.profs || []).map((w, i) => ({
            id: 'spr-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            tags: ['Craft', 'Профессия', tg],
            local_notes: w.text,
            ...(w.prereqs ? { prereqs: w.prereqs } : {}),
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
        // свои заклинания сеттинга (АвПП: Цепное исцеление) — в общую библиотеку заклинаний
        L.spells = [
          ...(X.xspells || []).map((w, i) => ({
            id: 'sx-' + i,
            ...w,
            name: w.en || w.name,
            ru: w.name,
            local_notes: w.text,
            src: 'S',
            reference: tg,
          })),
          ...(L.spells || []),
        ];
        // заклинания GURPS, которых в мире сеттинга быть не может (АвПП, rules.gurpsSpells.drop: Желание, пластик, радиация…)
        const GS = (X.rules || {}).gurpsSpells;
        if (GS && GS.drop) L.spells = L.spells.filter(s => !GS.drop.includes(String(s.name || '').split(' (')[0]));
        // заклинания только с разрешения ведущего (АвПП, rules.gurpsSpells.gm: Перенестись во времени): s.gmOnly — сверх требований
        // (spellPre в gurps-rules.js, и у классов без цепочек) нужна черта «Необычное происхождение» с пометкой (B96) — ее выдает ведущий; текст пометки — rules.gurpsSpells.gmNote
        if (GS && GS.gm)
          L.spells = L.spells.map(s =>
            GS.gm.includes(String(s.name || '').split(' (')[0])
              ? {
                  ...s,
                  gmOnly: {
                    type: 'trait_prereq',
                    has: true,
                    name: { compare: 'is', qualifier: 'Unusual Background' },
                    notes: { compare: 'contains', qualifier: GS.gmNote },
                  },
                  local_notes: [
                    `${tg}: только с разрешения ведущего — нужна черта «Необычное происхождение (${GS.gmNote})», ее выдает ведущий.`,
                    s.local_notes,
                  ]
                    .filter(Boolean)
                    .join(' '),
                }
              : s
          );
        // навыки GURPS, которые сеттинг заменил своими профессиями (АвПП: Кузнец → Кузнечное дело и т. п.), в библиотеке
        // не показываются; требование к ним засчитывает профессия-замена (L.replBy: «Smith» → «Blacksmithing»)
        L.replBy = new Map();
        for (const w of X.profs || []) for (const r of w.replaces || []) L.replBy.set(r, w.en);
        const mine = new Set(sk.filter(y => y.en).map(y => y.en));
        L.skills = [
          ...sk,
          ...L.skills.filter(
            x => !L.replBy.has(x.name) && !L.replBy.has(`${x.name}|${x.specialization || ''}`) && !(x.src === 'X' && mine.has(x.name))
          ),
        ];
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
          `<label class="g-coin" title="${n}"><span class="coin ${k}" aria-hidden="true"></span><input type="number" min="0" step="1" data-gcoin="${k}" value="${part[i]}" aria-label="${n}"><small>${sh}</small></label>`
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
      bm = ov(Math.floor(bs) + (A.bm || 0) + ab('basic_move'), 'bm');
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
      move0 = Math.max(1, Math.floor(bm * [1, 0.8, 0.6, 0.4, 0.2][enc]));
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
          : (d.skills || []).find(x => !x.tech && x.name === df.name && (!df.specialization || x.specialization === df.specialization));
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
    for (const e of src)
      for (const [wi, w] of (e.weapons || []).entries()) {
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
      r = ruName(S, kind, x);
    return r ? `<span class="nm2"><span>${esc(r)}</span><small lang="en">${esc(e)}</small></span>` : esc(e);
  };
  // Значок записи: одноцветный рисунок красится цветом текста (маска). kind: t — черта, s — навык или техника, p — заклинание.
  // рисунки пакета АвПП, которые не подходят к предмету: av-19 «Бутылка молодого вина» нарисована кружкой
  const AV_ART_OFF = /^systems\/avpp\/art\/items\/(av-19)\.webp$/;
  const iconOf = (S, kind, x) => {
    const I = (S.lib || {}).icons || {},
      n = String((x && x.name) || ''),
      v = I[kind + '|' + n] || I[kind + '|' + n.split(' (')[0]];
    if (x && kind === 'e' && AV_ART_OFF.test(x.icon || '')) return eqIcon(S, x);
    // рисунок предмета АвПП из пакета v1.22b — свой, главнее общих цветных значков
    if (x && kind === 'e' && /^systems\/avpp\/art\/items\/.+\.webp$/.test(x.icon || ''))
      return `<img class="g-ic g-art" src="${x.icon}" alt="" loading="lazy">`;
    // новый цветной рисунок (расходники по виду и ступени, материалы, рецепты, наборы мастеров) главнее собственного значка предмета
    if (x && x.icon && kind === 'e' && ART_HAVE) {
      const art = itemArt([x.name || '', x.ru || ''].join(' | '));
      if (
        art &&
        /^(mat-|recipe-|blueprint-|kit-|rod-|potion-|elixir-|tincture-|ointment-|powder-|oil-|scroll-rank-|bandage-|flask-travel-)/.test(
          art
        )
      )
        return eqIcon(S, x);
    }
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
  // значок снаряжения: оружие — значок его навыка, иначе по виду предмета (метки, название)
  const EQI = [
    [/Shield|(^|[^а-яё])щит/i, 'shield'],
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
  // цветной значок предмета (app/assets/items, листы из design/icons-leonardo): по названию, от частного к общему
  const NB = '(^|[^а-яёa-z])';
  const R = (src, n) => [new RegExp(src, 'i'), n];
  // точное имя предмета целиком (англ. или рус.): для редкого оружия, у которого нет своего рисунка, — ближайший по виду из имеющихся
  const RX = (names, n) => R('(^|\\| )(' + names + ')( \\||,| \\(|$)', n);
  const ITEM_ART = [
    // поправки по обходу значков всех систем (названия, которые общие правила путали): идут первыми
    // 0.043: бурдюк — мешок из кожи, а не фляга; ведерный шлем — шлем, а не бочка; кольцо и перчатки «лазания» — кольцо и перчатки
    R('wineskin|waterskin|бурдюк', 'waterskin'),
    RX('Barrel Helm|Ведерный шлем', 'head-great'),
    R('brewer.s supplies|инструменты пивовара', 'barrel'),
    R('(^|\\| )ring of ', 'ring'),
    R('(^|\\| )gloves of ', 'gloves-leather'),
    R('(^|\\| )(wine|cheap young wine)( \\||$)|бутылка (молодого )?вина|(^|\\| )вино( \\||$)', 'wine'),
    R(NB + 'ring mail|кольчужное кольцо|' + NB + 'кольчатый доспех', 'body-ringmail'),
    R(NB + 'chain mail|elven chain|кольчуга', 'body-mail'),
    R('adamantine armor|адамантитовый доспех', 'body-plate'),
    R('(light )?scale (armor|mail|sleeves)|dragon scale mail|чешуйчатая броня|чешуйчатый доспех', 'body-scale'),
    R('scale leggings|чешуйчатые поножи', 'legs-scale'),
    R('(^|\\| )saw, 5\\.56|(^|\\| )SAW,', 'lmg-light'),
    R('dart rifle|духовое ружье со шприц|дротиковая винтовка', 'gun-rifle'),
    R('(^|\\| )sap( \\||$)|(^|\\| )sap,|кистень свинцовый', 'baton'),
    R('arrow-catching shield|щит.*ловл.* стрел', 'shield-round'),
    R('yurt|юрта', 'tent'),
    R('trident of fish command|трезубец повеления рыбами', 'pole-spear'),
    R('matchstick|спичк', 'matches'),
    R('taper of sanctification|свеча освящ', 'candle'),
    R('(^|\\| )ink( \\||$)|ghost ink|чернила', 'bottle'),
    R('(^|\\| )barrel( \\||$)|(^|\\| )бочк', 'chest'),
    R('(^|\\| )bucket( \\||$)|(^|\\| )ведро', 'cookpot'),
    R('concealed sheath|parrying scabbard|ножны', 'holster-belt'),
    R('hearing aid|brass ear|слуховой аппарат', 'headphones'),
    R('wheelchair|traveler.s chair|кресло', 'camp-chair'),
    R('(heavy )?plate arms|тяжелые пластинчатые наруч', 'bracers-steel'),
    R('goggles of night|очки ночного', 'nvg'),
    // клинки
    RX('Dao|Дао', 'blade-saber'),
    RX('Jian|Цзянь', 'blade-arming'),
    RX('Estoc|Эсток', 'blade-long'),
    RX('Mensursch(l|л)(ä|a)ger|Мензурный шлегер', 'blade-rapier'),
    RX('Dusack|Дюсак', 'blade-falchion'),
    RX('Kukri|Кукри', 'blade-machete'),
    RX('Katar|Катар', 'blade-dagger'),
    RX('Large Katar|Большой катар', 'blade-short'),
    RX('Straight Razor|Опасная бритва|Balisong|Балисонг', 'blade-knife'),
    RX('Qian Kun Ri Yue Dao|Цянь кунь жи юэ дао', 'blade-scimitar'),
    RX('Deer Antlers|Оленьи рога', 'sickle'),
    RX('Slashing Wheel|Режущее колесо', 'shuriken'),
    // древковое и гибкое
    RX('Bill|Билль|Dueling Bill|Дуэльный билль|Lajatang|Ладжатанг', 'pole-glaive'),
    RX('Heavy Horse-Cutter|Тяжелый конерез|Light Horse-Cutter|Легкий конерез', 'pole-glaive'),
    RX('Poleaxe|Полэкс|Dueling Pollaxe|Дуэльный полэкс', 'pole-halberd'),
    RX('Trident|Трезубец', 'pole-spear'),
    RX('Sodegarami|Содэгарами', 'pole-pike'),
    RX('Urumi|Уруми', 'whip'),
    RX('Weighted Scarf|Шарф с грузом', 'kusari'),
    RX('Garrote|Гаррота|Удавка', 'cable'),
    // дробящее
    RX('Tonfa|Тонфа|Stun Gun|Электрошокер', 'baton'),
    RX('Jo|Дзе|Eku|Эку', 'staff-quarter'),
    RX('Bokken|Боккен', 'blade-katana'),
    RX('Tetsubo|Тэцубо', 'club-studded'),
    RX('Gada|Гада', 'mace-flanged'),
    RX('Jutte|Дзюттэ', 'sai'),
    RX('Sap|Мешочек с песком', 'pouch'),
    // на руку
    RX('Brass Knuckles|Кастет|Kakute|Какутэ', 'gauntlets-spiked'),
    RX('Cestus|Цестус|Myrmex|Мирмекс', 'gloves-studded'),
    RX('Bladed Hand|Когти на руку|Боевые когти', 'gauntlets-clawed'),
    // метательное
    RX('Hungamunga|Хунга-мунга|Large Hungamunga|Большая хунга-мунга', 'throwing-axe'),
    RX('Discus|Диск|Chakram|Чакра', 'shuriken'),
    // бумеранг — свой рисунок (tools/icon-art.js из значка game-icons «boomerang»), не палица
    RX('Boomerang|Бумеранг', 'boomerang'),
    RX('Throwing Stick|Метательная палка', 'club-studded'),
    RX('Molotov Cocktail|Коктейль Молотова', 'bottle'),
    RX('Scorpion|Скорпион', 'crossbow-heavy'),
    // стрелковое
    RX('Derringer|Дерринджер', 'gun-pistol-1'),
    RX('Heavy Blaster|Тяжелый бластер', 'gun-pistol-5'),
    RX('ICW|Индивидуальное боевое оружие', 'rifle-assault'),
    RX('PDW|Оружие самообороны', 'smg-small'),
    RX('RPG|РПГ|SAM|ПЗРК', 'launcher'),
    // снаряжение
    RX('Lanyard, Leather|Темляк кожаный|Cord|Шнур', 'rope'),
    RX('Oil, Lantern|Масло для фонаря', 'bottle'),
    RX('Web Gear|Разгрузочная система', 'vest-tactical'),
    RX('Personal Basics|Личный базовый набор|Group Basics|Базовый набор группы', 'backpack'),
    RX('Cutting Torch|Газовый резак|Portable Tool Kit|Переносной набор инструментов', 'toolkit'),
    RX('Crash Kit|Реанимационный набор', 'medkit'),
    RX('Face Mask|Маска для лица', 'head-mask'),
    RX('Starting Wealth|Начальное богатство', 'coin-purse'),
    RX('Грубый кожаный жилет', 'body-jerkin'),
    RX('Кирбули-жилет|Комплект из дубленой кожи', 'body-leather-cuirass'),
    RX('Комплект из полированной чешуи', 'body-scale'),
    R('shoulder quiver|наплечный колчан', 'quiver-shoulder'),
    R('nunchaku|нунчак', 'nunchaku'),
    R('kusari|кусари', 'kusari'),
    R('scythe|' + NB + 'коса([^а-яё]|$)', 'scythe'),
    R(NB + 'sai([^a-z]|$)|' + NB + 'сай([^а-яё]|$)', 'sai'),
    R('wooden stake|деревянный кол', 'stake'),
    R('crowbar|' + NB + 'лом([^а-яё]|$)', 'crowbar'),
    R('chainsaw|бензопил', 'chainsaw'),
    R('baton|nightstick|blackjack|дубинка|электропогонялк|cattle prod', 'baton'),
    R('combat fan|war fan|веер', 'war-fan'),
    R(NB + 'cane([^a-z]|$)|трость', 'cane'),
    R('bolas?([^a-z]|$)|бола', 'bolas'),
    R('lasso|lariat|лассо|аркан', 'lasso'),
    R('shuriken|сюрикен', 'shuriken'),
    R(NB + 'dart([^a-z]|$)|plumbata|плюмбат', 'dart'),
    R('shoulder holster|кобура наплечная|наплечная кобура', 'holster-shoulder'),
    R('holster|кобур', 'holster-belt'),
    R('lorica|segmentata|лорика|сегментат', 'armor-segmented'),
    R('laminar|ламинарн', 'armor-laminar'),
    R('buff coat|buff leather|колет', 'coat-buff'),
    R('loincloth|набедренн', 'loincloth-fur'),
    R('mail sleeves|кольчужные рукава', 'sleeves-mail'),
    R('sleeves|рукава', 'sleeves-cloth'),
    R('leather skirt|studded skirt|юбка', 'skirt-studded'),
    R('^(?!.*(шлем|helm|забрал|visor)).*(flak|trauma plate|armor plate|противоосколочн|бронепластин)', 'vest-flak'),
    R('nbc suit|hazmat|рхб', 'suit-hazmat'),
    R(
      '^(?!.*(шлем|helm|забрал|visor)).*(combat hardsuit|battlesuit|space armor|боевой (жесткий )?скафандр|космическая броня)',
      'suit-combat'
    ),
    R('^(?!.*(шлем|helm|забрал|visor)).*(vacc suit|space suit|скафандр)', 'suit-space'),
    R('ballistic suit|tactical suit|баллистический костюм|тактический костюм', 'suit-ballistic'),
    R('parachute|парашют', 'parachute'),
    R('scuba|aqualung|акваланг', 'scuba'),
    R('suitcase|attache|чемодан', 'suitcase'),
    R('antibiotic|antitoxin|антибиотик|противояди|таблетк', 'antibiotics'),
    R('skeletal (horse|steed)|скелетный конь', 'mount-skeletal'),
    R('mechanostrider|механостраус|крылобег', 'mount-ostrich'),
    R('saber ?cat|nightsaber|саблезуб', 'mount-sabercat'),
    R('raptor|раптор', 'mount-raptor'),
    R('kodo|кодо|elekk|элекк', 'mount-kodo'),
    R('(^|\\| )(ram|баран)( \\||$)', 'mount-ram'),
    R('(^|\\| )(wolf|волк)( \\||$)', 'mount-wolf'),
    R('(^|\\| )(horse|лошадь|конь)( \\||$)' + '|боевой ездовой|warhorse|боевой конь', 'mount-horse'),
    R('copper (coin|farthing)|медн(ая|ый) (монет|фартинг)', 'coin-copper'),
    R('silver coin|серебряная монета', 'coin-silver'),
    R('gold coin|золотая монета', 'coin-gold'),
    R('powerstone|камень силы', 'powerstone'),
    // АвПП: камень возвращения и обучение верховой езде
    R('камень возвращения|hearthstone', 'rune-stone'),
    R('обучение верховой езде', 'mount-horse'),
    R('thread|' + NB + 'нить', 'thread'),
    R(NB + 'bait|наживк', 'bait-jar'),
    R('handcuff|наручник', 'handcuffs'),
    R('bug (detector|stomper|sweeper)|глушилка', 'bug-detector'),
    R(NB + 'bug([^a-z]|$)|жучок', 'bug'),
    R('disguise|маскировк', 'disguise-kit'),
    R('beacon|радиомаяк', 'beacon'),
    R('television|телевизор', 'tv'),
    R('typewriter|пишущая машинк', 'typewriter'),
    R('binocular|бинокл', 'binoculars'),
    R('night.?vision|ночного видения', 'nvg'),
    R('video ?camera|camcorder|видеокамер', 'videocam'),
    R('camera|фотоаппарат|камера', 'camera'),
    R('satellite phone|спутниковый телефон', 'satphone'),
    R('cell ?phone|mobile phone|сотовый|' + NB + 'телефон', 'phone'),
    R('recorder|диктофон', 'recorder'),
    R('batter(y|ies)|батаре', 'batteries'),
    R(NB + 'gps([^a-z]|$)', 'gps'),
    R('saddlebag|седельн', 'saddlebags'),
    R('war saddle|боевое седло', 'saddle-war'),
    R('saddle|седло', 'saddle'),
    R('bridle|уздечк|удила', 'bridle'),
    R('horseshoe|подков', 'horseshoes'),
    R(NB + 'spurs|шпоры', 'spurs'),
    R('stirrup|стремена', 'stirrups'),
    R('formal (wear|clothes|clothing)|парадная одежда', 'clothes-formal'),
    R('winter cloth|зимняя одежда', 'clothes-winter'),
    R('ordinary cloth|' + NB + 'clothes|' + NB + 'clothing|одежда', 'clothes'),
    R('cosmetic|makeup|косметик', 'cosmetics'),
    R('candle|свеч', 'candle'),
    R('match(es)?([^a-z]|$)|спичк', 'matches'),
    R('gasoline|kerosene|fuel|бензин|керосин|канистр', 'fuel-can'),
    R('life jacket|life vest|спасательный жилет', 'life-jacket'),
    R('bandage|бинт', 'bandages'),
    R(NB + 'saw([^a-z]|$)|' + NB + 'пила', 'saw'),
    R('whetstone|точильн|точило', 'whetstone'),
    // наборы мастеров АвПП и мелкие предметы со своими рисунками
    R('набор травника', 'kit-herbalist'),
    R('алхимическая лаборатория', 'kit-alchemy-lab'),
    R('набор кузнеца', 'kit-blacksmith'),
    R('набор кожевника', 'kit-leatherworker'),
    R('набор портного', 'kit-tailor'),
    R('набор инженера', 'kit-engineer'),
    R('набор ювелира', 'kit-jeweler'),
    R('copper rod|медный жезл', 'rod-copper'),
    R('wristwatch|wrist watch|наручные часы', 'watch-wrist'),
    R('pocket ?watch|карманные часы|' + NB + 'watch' + '(?!man)', 'watch-pocket'),
    R('magnifying|magnifier|' + NB + 'loupe|лупа|монокль', 'magnifier'),
    R(NB + 'mirror|зеркал', 'mirror-hand'),
    R(NB + '(barrel|keg|cask)|бочк|бочонок', 'barrel'),
    R(NB + '(bucket|pail)|ведро|ведр', 'bucket'),
    R('prosthe|peg leg|протез', 'prosthetic-leg'),
    R(NB + 'crutch|костыл', 'crutch'),
    R('bear trap|капкан', 'trap-bear'),
    R(NB + '(snare|trap)|силок|силки|ловушк', 'trap-snare'),
    R(NB + 'scythe|' + NB + 'коса', 'scythe'),
    R('war fan|боевой веер', 'war-fan'),
    R(NB + 'stake(?!s)|осиновый кол', 'stake'),
    R('flintlock pistol|кремнев\\S* пистолет', 'pistol-flint'),
    R(NB + 'musket|мушкет(?!он)', 'musket'),
    R('blunderbuss|мушкетон', 'blunderbuss'),
    R('mining hammer|горный молот', 'hammer-mining'),
    R(NB + 'anvil|наковальн', 'anvil'),
    R(NB + 'needle|игла|иголк', 'sewing-needle'),
    R(NB + 'crucible|тигель', 'crucible'),
    // сырье и ремесло АвПП (листы 4×4 из ChatGPT, mat-*, recipe-*): по названию; общие правила для других систем
    R('медная руда|copper ore', 'mat-ore-1'),
    R('оловянная руда|tin ore', 'mat-ore-2'),
    R('серебряная руда|silver ore', 'mat-ore-3'),
    R('железная руда|iron ore', 'mat-ore-4'),
    R('мифриловая руда|mithril ore', 'mat-ore-5'),
    R('золотая руда|gold ore', 'mat-ore-6'),
    R('ториевая руда|thorium ore', 'mat-ore-7'),
    R('руда истинного серебра|truesilver ore', 'mat-ore-8'),
    RX('Темное железо|Руда черного железа', 'mat-ore-9'),
    R('(слиток|ingot|\\bbar\\b).*(медн|copper)|(медн|copper).*(слиток|ingot)', 'mat-ingot-1'),
    R('(слиток|ingot|\\bbar\\b).*(олов|\\btin\\b)|(олов|\\btin\\b).*(слиток|ingot)', 'mat-ingot-2'),
    R('(слиток|ingot|\\bbar\\b).*(бронз|bronze)|(бронз|bronze).*(слиток|ingot)', 'mat-ingot-3'),
    R('(слиток|ingot|\\bbar\\b).*(желез|\\biron\\b)|(желез|\\biron\\b).*(слиток|ingot)', 'mat-ingot-4'),
    R('(слиток|ingot|\\bbar\\b).*(стал|steel)|(стал|steel).*(слиток|ingot)', 'mat-ingot-5'),
    R('(слиток|ingot|\\bbar\\b).*(мифрил|mithril)|(мифрил|mithril).*(слиток|ingot)', 'mat-ingot-6'),
    R('(слиток|ingot|\\bbar\\b).*(тори|thorium)|(тори|thorium).*(слиток|ingot)', 'mat-ingot-7'),
    R('(слиток|ingot|\\bbar\\b).*(истинн\\S* серебр|truesilver)|(истинн\\S* серебр|truesilver).*(слиток|ingot)', 'mat-ingot-8'),
    R('(слиток|ingot|\\bbar\\b).*(темн\\S* желез|dark ?iron)|(темн\\S* желез|dark ?iron).*(слиток|ingot)', 'mat-ingot-9'),
    R('(слиток|ingot|\\bbar\\b).*(арканит|arcanite)|(арканит|arcanite).*(слиток|ingot)', 'mat-ingot-10'),
    R('(слиток|ingot|\\bbar\\b).*(серебр|silver)|(серебр|silver).*(слиток|ingot)', 'mat-ingot-11'),
    R('(слиток|ingot|\\bbar\\b).*(золот|\\bgold\\b)|(золот|\\bgold\\b).*(слиток|ingot)', 'mat-ingot-12'),
    R('(слиток|ingot|\\bbar\\b).*(латун|brass)|(латун|brass).*(слиток|ingot)', 'mat-ingot-13'),
    R('мироцвет', 'mat-herb-1'),
    R('сребролист', 'mat-herb-2'),
    R('магороза', 'mat-herb-3'),
    R('королевская кровь', 'mat-herb-4'),
    R('златошип', 'mat-herb-5'),
    R('солнечник', 'mat-herb-6'),
    R('чумоцвет', 'mat-herb-7'),
    R('черный лотос', 'mat-herb-8'),
    R('грубая кожа', 'mat-leather-1'),
    R('легкая кожа|тонкая кожа', 'mat-leather-2'),
    R('средняя кожа|жесткая кожа', 'mat-leather-3'),
    R('тяжелая кожа|толстая кожа', 'mat-leather-4'),
    R('плотная кожа', 'mat-leather-5'),
    R('рунная кожа|руническая кожа', 'mat-leather-6'),
    R('сырая шкура|raw hide', 'mat-leather-7'),
    R('шкура волка|wolf pelt', 'mat-leather-8'),
    R('льняная ткань|льняной материал|linen cloth', 'mat-cloth-1'),
    R('шерстяная ткань|' + NB + 'шерсть( |$)|wool cloth', 'mat-cloth-2'),
    R('шелковая ткань|шелковый материал|silk cloth', 'mat-cloth-3'),
    R('магическая ткань', 'mat-cloth-4'),
    R('руническая ткань|рунная ткань|runecloth', 'mat-cloth-5'),
    R('луноткан', 'mat-cloth-6'),
    R('черный бархат|black velvet', 'mat-cloth-7'),
    R('странная пыль|strange dust', 'mat-reagent-1'),
    R('малая магическая сущность|простая магическая субстанция|lesser magic essence', 'mat-reagent-3'),
    R('малый мерцающий осколок|small glimmering shard', 'mat-reagent-5'),
    R('большой сияющий осколок|большой сверкающий осколок|large radiant shard', 'mat-reagent-6'),
    RX('Ruby|Рубин', 'mat-gem-1'),
    RX('Sapphire|Сапфир', 'mat-gem-2'),
    RX('Emerald|Изумруд', 'mat-gem-3'),
    RX('Topaz|Топаз', 'mat-gem-4'),
    RX('Amethyst|Аметист', 'mat-gem-5'),
    RX('Diamond|Алмаз|Бриллиант', 'mat-gem-6'),
    RX('Onyx|Оникс', 'mat-gem-7'),
    RX('Citrine|Цитрин', 'mat-gem-8'),
    RX('Rose Quartz|Розовый кварц', 'mat-gem-9'),
    RX('Moonstone|Лунный камень', 'mat-gem-13'),
    RX('Jade|Нефрит', 'mat-gem-14'),
    RX('Pearl|Жемчуг|Жемчужина', 'mat-gem-15'),
    RX('Amber|Янтарь', 'mat-gem-16'),
    R('Рецепт обычный', 'recipe-plain'),
    R('выкройка|sewing pattern', 'recipe-pattern'),
    R('blueprint|чертеж|чертёж', 'blueprint-roll'),
    R('schematic|схема', 'recipe-schematic'),
    R('(^|[^а-яёa-z])recipe|(^|[^а-яё])рецепт', 'recipe-plain'),
    R('blacksmith|smith.?s hammer|кузнечный молот', 'hammer-smith'),
    R('miner|шахтер', 'pickaxe-miner'),
    R('skinning|снятия шкур', 'knife-skinning'),
    R('fishing|fishhook|рыболов|удочк', 'fishing-rod'),
    R(NB + 'scales?([^a-z]|$)|balance and weights|весы', 'scales'),
    R('knitting|вязальн', 'knitting'),
    R('spinning wheel|прялк', 'spinning-wheel'),
    R('wheelbarrow|тачка', 'wheelbarrow'),
    R('plow|plough|плуг', 'plow'),
    R('tool ?kit|набор инструмент', 'toolkit'),
    R('climbing|альпинист', 'climbing-gear'),
    R('grappl|крюк-кошк', 'grapple'),
    R('iron spike|piton|костыль', 'spike'),
    R('cable|' + NB + 'трос', 'cable'),
    R('copper ore|медная руда', 'ore-copper'),
    R('(silver|gold|mithril|thorium|truesilver) ore|(серебряная|золотая|мифриловая|ториевая) руда|руда истинного серебра', 'ore-silver'),
    R(NB + 'ore([^a-z]|$)|руда|темное железо', 'ore-iron'),
    R('flatbread|лепешк', 'flatbread'),
    R('bread|хлеб', 'bread'),
    R(NB + 'pie([^a-z]|$)|пирог', 'pie'),
    R('apple|яблок', 'apple'),
    R('banana|банан', 'banana'),
    R('jerky|вялен', 'jerky'),
    R(NB + 'ham([^a-z]|$)|окорок', 'ham'),
    R('roast|жарен|блюдо', 'roast'),
    R('cheese|' + NB + 'сыр([^а-яё]|$)', 'cheese'),
    R(NB + 'fish([^a-z]|$)|рыба', 'fish'),
    R(NB + 'wine|' + NB + 'вино', 'wine'),
    R(NB + 'ale([^a-z]|$)|beer|' + NB + 'эль([^а-яё]|$)|пиво', 'ale'),
    R('quiver|колчан', 'quiver'),
    R('ointment|' + NB + 'мазь', 'jar-ointment'),
    R('salve|бальзам', 'tin-salve'),
    R('pastille|lozenge|пастилк', 'pastilles'),
    R('^(?!.*(grenade|гранат|порох)).*(' + NB + 'powder|порошок)', 'pouch-powder'),
    R('lead (vial|flask)|свинцовый флакон|освинцованная колба', 'vial-lead'),
    R('crystal (vial|flask)|хрустальный флакон|хрустальная колба', 'vial-crystal'),
    R('empty (vial|flask|bottle)|пустой флакон|пустая колба|' + NB + 'vial|флакон|пузырек', 'vial-empty'),
    R('mortar|ступк', 'mortar'),
    R('dropper|пипетк|капли', 'dropper'),
    R('мироцвет|сребролист|магороз|королевская кровь|златошип', 'herbs-flowers'),
    R(NB + 'herbs?([^a-z]|$)|трав[аы]', 'herbs'),
    R('arbalest|heavy crossbow|тяжелый арбалет|арбалет с воротом', 'crossbow-heavy'),
    R('harpoon|гарпун', 'harpoon'),
    R(NB + 'net([^a-z]|$)|' + NB + 'сеть', 'net'),
    R(NB + 'whip|кнут|хлыст', 'whip'),
    R('sickle|серп', 'sickle'),
    R('matchlock|handgonne|фитильн|ручниц', 'gun-matchlock'),
    R('flamethrower|огнемет', 'flamethrower'),
    R('rocket|bazooka|' + NB + 'atgm|' + NB + 'law([^a-z]|$)|базук|гранатомет|птур|ракетниц', 'launcher'),
    R('heavy machine gun|' + NB + 'hmg|крупнокалиберный пулемет|станковый пулемет', 'mg-heavy'),
    R('^(?!.*(submachine|пистолет-пулемет)).*(machine gun|' + NB + 'lmg|пулемет)', 'lmg-light'),
    R('gauss|гаусс', 'rifle-gauss'),
    R('blaster rifle|laser rifle|бластерная винтовк|лазерная винтовк', 'rifle-blaster'),
    R('lever-action|lever action|рычажн', 'rifle-lever'),
    R('semi-auto(matic)? rifle|self-loading rifle|automatic rifle|самозарядная винтовк|автоматическая винтовк', 'rifle-semi'),
    R('bolt-action|bolt action|продольно-скольз', 'rifle-bolt'),
    R('double.{0,12}shotgun|двуствол', 'shotgun-double'),
    R('auto shotgun|автоматический дробовик', 'shotgun-auto'),
    R('pump.{0,10}shotgun|помпов', 'shotgun-pump'),
    R(NB + 'tent([^a-z]|$)|палатк', 'tent'),
    R('thermos|термос', 'thermos'),
    R('camp stove|stove|горелк|плитк|примус', 'camp-stove'),
    R(NB + 'mug([^a-z]|$)|' + NB + 'cup([^a-z]|$)|кружк', 'mug'),
    R('folding chair|camp chair|складн(ой|ое) (стул|кресл)', 'camp-chair'),
    R('air mattress|inflatable|pillow|надувн|подушк|матрас', 'air-pillow'),
    R('plastic bag|ziploc|пластиков(ый|ые) (пакет|мешок)|' + NB + 'пакет', 'plastic-bag'),
    R(NB + 'bottle|бутыл', 'bottle'),
    R('blanket|одеял|плед', 'blanket'),
    R('cooler|ice chest|термоконтейнер|сумка-холодильник', 'cooler-box'),
    R('bicycle|велосипед', 'veh-bicycle'),
    R('sport ?bike|спортбайк', 'veh-sportbike'),
    R('motorcycle|мотоцикл', 'veh-motorcycle'),
    R(NB + 'atv([^a-z]|$)|квадроцикл', 'veh-atv'),
    R('jeep|' + NB + 'suv([^a-z]|$)|внедорожник|джип', 'veh-jeep'),
    R(NB + 'truck|грузовик|фургон', 'veh-truck'),
    R('sedan|automobile|' + NB + 'car([^a-z]|$)|автомобил|легков(ой|ая|ушк)', 'veh-car'),
    R('carriage|coach|карет|экипаж|дилижанс', 'veh-carriage'),
    R(NB + 'wagon|повозк', 'veh-wagon'),
    R(NB + 'cart([^a-z]|$)|телег|тележк', 'veh-cart'),
    R('laptop|notebook computer|ноутбук', 'laptop'),
    R('computer|компьютер|терминал', 'computer'),
    R('searchlight|spotlight|прожектор', 'searchlight'),
    R('shoulder bag|satchel|сумка через плечо|наплечная сумк|ягдташ', 'bag-shoulder'),
    R('motorcycle helmet|crash helmet|мотошлем|мотоциклетный шлем', 'helmet-moto'),
    R('riot helmet|шлем с забралом-сетк|противоударный шлем', 'helmet-riot'),
    R('morion|cabasset|морион|кабассет', 'head-morion'),
    R('armet|bascinet|sallet|close helm|армет|бацинет|салад|закрытый шлем', 'head-armet'),
    R('visored helm|шлем с забралом', 'head-visor-1'),
    R('headset radio|radio headset|рация-гарнитур', 'radio-headset'),
    R('silenced pistol|suppressed pistol|бесшумный пистолет', 'gun-pistol-silenced'),
    R('silenced revolver|бесшумный револьвер', 'gun-revolver-silenced'),
    R('radio|' + NB + 'рация|walkie|радиоприемник', 'radio'),
    R('blunderbuss|мушкетон', 'blunderbuss'),
    R('ammo belt|ammunition belt|патронная лента|пулеметная лента', 'ammo-belt'),
    R('crest|гербов(ый|ая) щит', 'shield-crest'),
    R('suit of armor|full plate|полный (латный )?доспех|комплект (доспех|брон)', 'armor-suit'),
    R('medic(al)? (pack|bag|backpack)|медицинск(ий|ая) (рюкзак|сумк|укладк)', 'medic-pack'),
    R('first aid|first-aid|аптечк', 'medkit'),
    R('flashlight|фонарик|тактический фонарь', 'flashlight'),
    R('ballistic gloves|tactical gloves|баллистические перчат|тактические перчат', 'gloves-tactical'),
    R('balaclava|балаклав|подшлемник-маск', 'balaclava'),
    R('headphone|headset|earmuff|hearing protect|наушник|гарнитур', 'headphones'),
    R('canteen|фляг', 'canteen'),
    R('lighter|зажигалк', 'lighter'),
    R(NB + 'flare|фальшфейер|сигнальн(ый|ая) (факел|огонь|шашк)', 'flare'),
    R('gas mask|противогаз', 'gasmask'),
    R('ballistic helmet|frag helmet|kevlar helmet|баллистический шлем|кевларов(ый|ая) (шлем|каск)|' + NB + 'каска', 'helmet-ballistic'),
    R('tactical vest|load-bearing|ballistic vest|flak|бронежилет|разгрузк|тактический жилет', 'vest-tactical'),
    R('laser sight|targeting laser|лазерн(ый|ая) (прицел|целеуказ)|целеуказател', 'laser-sight'),
    R(NB + 'scope([^a-z]|$)|telescopic sight|оптический прицел|' + NB + 'прицел', 'scope'),
    R('grenade|гранат', 'grenade'),
    R('survival knife|combat knife|bayonet|боевой нож|армейский нож|штык', 'knife-combat'),
    R('submachine|' + NB + 'smg([^a-z]|$)|machine pistol|пистолет-пулемет', 'gun-smg'),
    R('sniper|снайперск', 'gun-sniper'),
    R('shotgun|дробовик|ружье', 'gun-shotgun'),
    R('revolver|револьвер', 'gun-revolver'),
    R('assault rifle|assault carbine|battle rifle|автомат([^а-яё]|$)|штурмовая винтовк', 'gun-rifle'),
    R(NB + 'rifle|carbine|винтовк|карабин', 'gun-sniper'),
    R('pistol crossbow|пистолетный арбалет', 'crossbow'),
    R('sling stone|камень для пращи|sling bullet|пуля для пращи|lead pellet', 'pouch'),
    R('blowpipe darts|дротики для духовой', 'dart'),
    R('prodd|шнеппер', 'crossbow'),
    R('auto pistol|' + NB + 'pistol|пистолет', 'gun-pistol'),
    R(NB + 'wand([^a-z]|$)|волшебная палочк|' + NB + 'жезл', 'wand-wood'),
    R('wizard.?s staff|magic staff|mage staff|посох (мага|волшебн|чародея)|магический посох', 'staff-crystal'),
    R('rune|руна|руны|рунн', 'rune-stone'),
    R('talisman|талисман|оберег', 'talisman'),
    R('totem|тотем', 'totem'),
    R('lockpick|отмычк', 'lockpicks'),
    R('first aid|first-aid|medical kit|surgical|аптечк|сумка лекаря|набор лекаря|хирургическ', 'healing-kit'),
    R('telescope|spyglass|подзорн', 'spyglass'),
    R(NB + 'torch([^a-z]|$)|факел', 'torch'),
    R(NB + 'chest([^a-z]|$)|сундук|ларец', 'chest'),
    R(NB + 'rations?([^a-z]|$)|паек|пайк|провизи', 'rations'),
    R('^(?!.*(спальн|sleeping)).*(' + NB + 'sack([^a-z]|$)|мешок)', 'sack'),
    R('pouch|подсумок|поясная сумк', 'pouch'),
    R('spellbook|spell book|grimoire|гримуар|книга заклинан', 'spellbook'),
    R('scroll|свиток', 'scroll'),
    R('potion|elixir|зель|эликсир', 'potion-vial'),
    R('crystal ball|' + NB + 'orb([^a-z]|$)|хрустальный шар|' + NB + 'сфера', 'orb'),
    R('signet|печатк', 'ring-signet'),
    R(NB + 'ring([^a-z]|$)|' + NB + 'кольцо|перстень', 'ring'),
    R('amulet|амулет|медальон', 'amulet'),
    R('pendant|кулон|подвеск', 'pendant'),
    R('bracelet|браслет', 'bracelet'),
    R('brooch|брошь|брошк|фибул', 'brooch'),
    R('backpack|рюкзак|ранец', 'backpack'),
    R('bedroll|sleeping bag|спальн|скатк|одеяло', 'bedroll'),
    R(NB + 'rope|веревк|канат', 'rope'),
    R('lantern|фонарь', 'lantern'),
    R(NB + 'map([^a-z]|$)|' + NB + 'карта', 'map'),
    R('compass|компас', 'compass'),
    R('waterskin|canteen|wineskin|бурдюк|фляг', 'waterskin'),
    R('cooking pot|cookpot|котел|котелок', 'cookpot'),
    R('tinderbox|flint and steel|огниво', 'tinderbox'),
    R('shovel|spade|лопат', 'shovel'),
    R('pickaxe|' + NB + 'pick([^a-z]|$)|кирк', 'pickaxe'),
    R('purse|кошел', 'coin-purse'),
    R('crossbow bolt|арбалетн(ый|ые) болт|' + NB + 'болт', 'bolts'),
    R(NB + 'arrow|' + NB + 'стрел[аы]', 'arrows'),
    R('crossbow|арбалет', 'crossbow'),
    R('longbow|длинный лук', 'bow-long'),
    R('composite bow|recurve|составной лук', 'bow-recurve'),
    R(NB + 'bow([^a-z]|$)|' + NB + 'лук([^а-яё]|$)', 'bow-short'),
    R(NB + 'sling|пращ', 'sling'),
    R('blowpipe|blowgun|духов', 'blowgun'),
    R(NB + 'bolas|болас', 'bolas'),
    R('musket|мушкет', 'musket'),
    R('flintlock|кремнев', 'pistol-flint'),
    R('throwing knife|метательн(ый|ые) нож', 'throwing-knife'),
    R('throwing axe|метательн(ый|ые) топор', 'throwing-axe'),
    R('javelin|дротик|метательное копь', 'javelin'),
    R('stiletto|стилет', 'blade-stiletto'),
    R('dagger|кинжал|main-gauche', 'blade-dagger'),
    R('katana|катан', 'blade-katana'),
    R('rapier|рапир|smallsword|шпаг', 'blade-rapier'),
    R('saber|sabre|сабл|cutlass|абордаж', 'blade-saber'),
    R('scimitar|ятаган|шамшир|скимитар', 'blade-scimitar'),
    R('falchion|фальшион', 'blade-falchion'),
    R('machete|мачете', 'blade-machete'),
    R('cleaver|тесак', 'blade-cleaver'),
    R('greatsword|two-handed sword|двуручный меч|bastard sword|полуторн', 'blade-great'),
    R('shortsword|short sword|короткий меч', 'blade-short'),
    R('broadsword|широкий меч|палаш', 'blade-broad'),
    R('longsword|длинный меч', 'blade-long'),
    R(NB + 'sword|' + NB + 'меч', 'blade-arming'),
    R(NB + 'knife|' + NB + 'нож([^а-яё]|$)', 'blade-knife'),
    R('hatchet|топорик', 'axe-hatchet'),
    R('great axe|greataxe|секир|двуручный топор', 'axe-great'),
    R(NB + 'axe|топор', 'axe-battle'),
    R('morningstar|morning star|моргенштерн', 'flail-morning'),
    R(NB + 'flail|' + NB + 'цеп([^а-яё]|$)|кистен', 'flail-ball'),
    R(NB + 'maul|кувалд', 'hammer-maul'),
    R('warhammer|war hammer|' + NB + 'молот', 'hammer-war'),
    R(NB + 'mace|булав', 'mace-flanged'),
    R(NB + 'club|дубин|палиц|knobbed', 'club-studded'),
    R('quarterstaff|' + NB + 'staff|посох|' + NB + 'шест([^а-яё]|$)', 'staff-quarter'),
    R('halberd|алебард', 'pole-halberd'),
    R('glaive|глеф|naginata|нагинат', 'pole-glaive'),
    R(NB + 'pike|' + NB + 'пик[аиу]([^а-яё]|$)', 'pole-pike'),
    R(NB + 'spear|копь', 'pole-spear'),
    R('buckler|баклер', 'shield-buckler'),
    R('large shield|tower shield|большой щит|ростов', 'shield-tower'),
    R('medium shield|средний щит', 'shield-heater'),
    R('kite shield|каплевид', 'shield-kite'),
    R(NB + 'shield|' + NB + 'щит', 'shield-round'),
    R('gauntlet|латные (рукавиц|перчат)', 'gauntlets-plate'),
    R('mitten|варежк|рукавиц', 'mittens-fur'),
    R('steel bracer|стальные наруч', 'bracers-steel'),
    R('bracer|vambrace|наруч(?!ник|ные час)', 'bracers-leather'),
    R('mail gloves|кольчужные перчат', 'gloves-mail'),
    R('cloth gloves|тканевые перчат', 'gloves-cloth'),
    R('glove|перчат', 'gloves-leather'),
    R('great helm|greathelm|топфхельм|большой шлем', 'head-great'),
    R('barbute|барбют', 'head-barbute'),
    R('mail coif|кольчужный (койф|капюшон)', 'head-mail'),
    R(NB + 'coif|подшлемник', 'head-coif'),
    R(NB + 'hood([^a-z]|$)|капюшон', 'head-hood'),
    R('circlet|диадем|венец|обруч', 'head-circlet'),
    R('leather helm|leather cap|кожаный шлем', 'head-leather'),
    R('pot-helm|pot helm|' + NB + 'helm|шлем', 'head-open'),
    R(NB + 'hat([^a-z]|$)|шляп', 'head-magehat'),
    R('шапк|кепк|бандан', 'head-cap'),
    R('sabaton|sollerets|латные (ботин|сапог)', 'boots-plate'),
    R('sandal|сандал', 'boots-sandals'),
    R(NB + 'shoes|туфл|башмак', 'boots-shoes'),
    R(NB + 'boots|сапог', 'boots-leather'),
    R('greaves|понож', 'legs-greaves'),
    R('mail leggings|кольчужные (штан|чулк)', 'legs-mail'),
    R('leather (leggings|pants)|кожаные штан', 'legs-leather'),
    R('leggings|trousers|штаны|брюки', 'legs-cloth'),
    R(NB + 'kilt|килт', 'legs-kilt'),
    R('pauldron|наплеч', 'shoulders-plate'),
    R('brigandine|бригантин', 'body-brigandine'),
    R('lamellar|ламелляр', 'body-lamellar'),
    R('breastplate|нагрудник', 'body-breastplate'),
    R('corselet|cuirass|кирас|plate armor|латн(ый|ая|ые) (доспех|брон)|' + NB + 'латы', 'body-plate'),
    R('scale armor|чешуйчат', 'body-scale'),
    R('mail (shirt|hauberk|armor)|кольчуг', 'body-mail'),
    R('gambeson|cloth armor|стеган', 'body-gambeson'),
    R('leather (armor|jacket)|кожан(ый|ая) (доспех|брон|куртк)', 'body-jerkin'),
    R('fur (coat|armor)|шуба', 'body-furcoat'),
    R(NB + 'robe|мантия|ряса|балахон', 'body-robe'),
    R('hooded cloak|плащ с капюшон', 'cloak-hooded'),
    R(NB + 'cloak|' + NB + 'плащ([^а-яё]|$)', 'cloak-long'),
    R(NB + 'cape([^a-z]|$)|накидк', 'cloak-short'),
    R(NB + 'shirt|рубах|рубашк|туник', 'body-shirt'),
    R(NB + 'belt|' + NB + 'пояс([^а-яё]|$)|ремень', 'belt-leather'),
  ];
  // какие значки есть на диске (list.json пишет tools/item-icons-import.js): берется первый подходящий из имеющихся
  let ART_HAVE = null;
  if (typeof fetch === 'function')
    fetch('assets/items/list.json')
      .then(r => (r.ok ? r.json() : null))
      .then(j => (ART_HAVE = j && new Set(j)))
      .catch(() => {});
  // не предметы этих видов, хотя слово в названии есть
  const ART_NOT =
    /^(?!(molotov cocktail|коктейль молотова|oil, lantern|масло для фонаря|cutting torch \||газовый резак \||portable tool kit|переносной набор инструментов)).*(molotov|молотов|услуга|service|масло|(^|[^a-z])oil|cutting|резак|баллон|detector|металлоиск|electronic|электрон|глушител|suppressor|silencer|копьеметалк|microphone|микрофон)/i;
  // Расходники по виду и ступени: зелья (цвет жидкости и форма стекла по виду), эликсиры, настойки, мази, порошки, масла, бинты, свитки,
  // походные фляги. Файлы <вид>-<1..4>.webp; ступень — по словам названия (малое 1 … великое 4), без слов у зелья — 2, у прочих — по названию.
  const POTION_KIND = [
    ['cure', /лечение болезн|излечение|cure disease|remove disease|disease cure/i],
    ['antidote', /противояд|antidote|antivenom|antiplague|antitoxin|panacea|нейтрализатор/i],
    ['poison', /poison|venom|(^|[^а-яё])яд([^а-яё]|$)|ядовит|отрав/i],
    ['mana', /\bmana\b|(^|[^а-яё])(мана|маны|ману|маной)([^а-яё]|$)|arcane essence/i],
    ['energy', /энерги|запаса сил|energy|fatigue|stamina|vigor|бодрост/i],
    ['fire', /огнен|огнестойк|fire|flame|пламен/i],
    ['frost', /ледян|frost|\bice\b|\bcold\b|холод|мороз/i],
    ['lightning', /молни|lightning|electric|шторм/i],
    ['holy', /свят|holy|radiant|благослов|bless/i],
    ['dark', /тьм|тен[ьи]|dark|shadow|necrotic|void|мрак/i],
    ['strength', /(^|[^а-яё])сил[аыу]([^а-яё]|$)|strength|giant|bull.s|мощь/i],
    ['speed', /скорост|ловкост|speed|haste|agility|swift|ускорен|проворн/i],
    ['endurance', /выносливост|стойкост|endurance|fortitude|toughness/i],
    ['invisible', /невидим|invisib/i],
    ['nightvision', /ночн\S* зрен|night ?vision|darkvision|cat.s eye|кошачий глаз/i],
    ['health', /леч[еи]б|исцел|здоров|heal|health|vitality|regenerat|восстановлен|cure (light|moderate|serious|critical|wounds)/i],
  ];
  const consumableArt = t => {
    const T4 = /supreme|greatest|\btrue\b|major|epic|великое|великий|превосходн|мощн|совершенн|легендарн/i,
      T3 = /greater|superior|большое|большая|большой|крупное|крупная|крупный|сильн/i,
      T1 = /lesser|minor|\bleast\b|малое|малая|малый|слабое|слабая|слабый|прост|мелк/i;
    const tier = T4.test(t) ? 4 : T3.test(t) ? 3 : T1.test(t) ? 1 : 0,
      h = [...t].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7),
      any = tier || 1 + (h % 4);
    if (
      /gunpowder|порох|lamp|lantern|фонар|ламп|torch|факел|spell|заклинани|oil of vitriol|brewer|пивовар/i.test(t) &&
      !/potion|зель|эликсир/i.test(t)
    )
      return '';
    if (/potion|elixir|draught|philter|brew|зель|эликсир|настой|снадоб|отвар/i.test(t)) {
      const k = POTION_KIND.find(([, r]) => r.test(t));
      if (k) return `potion-${k[0]}-${tier || 2}`;
      if (/настой|tincture|decoction|отвар/i.test(t)) return `tincture-${any}`;
      if (/elixir|эликсир/i.test(t)) return `elixir-${any}`;
      // зелье без узнаваемого действия: один из «нейтральных» видов по названию (чтобы зелья не сливались в один флакон)
      const N = [
        'elixir',
        'tincture',
        'potion-speed',
        'potion-endurance',
        'potion-nightvision',
        'potion-energy',
        'potion-invisible',
        'potion-cure',
      ];
      return `${N[h % N.length]}-${tier || 1 + ((h >>> 5) % 4)}`;
    }
    if (/\bscroll\b|свиток/i.test(t)) return `scroll-rank-${any}`;
    if (/ointment|salve|balm|unguent|мазь|бальзам/i.test(t)) return `ointment-${any}`;
    if (/bandage|first aid|бинт|перевязк/i.test(t)) return `bandage-${any}`;
    if (/canteen|фляг/i.test(t) && !/waterskin|wineskin|бурдюк/i.test(t)) return `flask-travel-${any}`;
    if (/powder|порошок|пыль|\bdust\b/i.test(t) && !/странн\S* пыль|strange dust/i.test(t)) return `powder-${any}`;
    if (/\boil\b|масло/i.test(t)) return `oil-${any}`;
    return '';
  };
  // рисунок по названию считается перебором ~900 регулярных выражений: результат запоминается (одно и то же название в каждой
  // перерисовке списков и компендиума); память сбрасывается, когда список файлов рисунков (ART_HAVE) заменили
  let artMemo = new Map(),
    artMemoFor = null;
  const itemArt0 = t => {
    const c = consumableArt(String(t || ''));
    if (c && ART_HAVE && ART_HAVE.has(c)) return c;
    return ART_HAVE && !ART_NOT.test(t) ? (ITEM_ART.find(([r, n]) => ART_HAVE.has(n) && r.test(t)) || [])[1] : null;
  };
  const itemArt = t => {
    if (!ART_HAVE) return itemArt0(t);
    if (artMemoFor !== ART_HAVE) {
      artMemo = new Map();
      artMemoFor = ART_HAVE;
    }
    const k = String(t);
    let v = artMemo.get(k);
    if (v === undefined) {
      v = itemArt0(t);
      if (artMemo.size > 20000) artMemo.clear();
      artMemo.set(k, v == null ? null : v);
    }
    return v;
  };
  // Вариации: у похожих предметов разный рисунок — по калибру, размеру и ТУ (не случайно).
  // Калибр из названия: «9 мм», «.45», «.357 Магнум» → миллиметры.
  const calMM = t => {
    const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:mm|мм)/i);
    if (m) return parseFloat(m[1].replace(',', '.'));
    const i = t.match(/(?:^|[^\d])\.(\d{2,3})(?!\d)/);
    return i ? parseFloat('0.' + i[1]) * 25.4 : 0;
  };
  const tlOf = x => parseInt(String(x.tech_level ?? x.tl ?? '').replace(/[^\d]/g, ''), 10) || 0;
  const artVary = (pic, x, t) => {
    const has = n => ART_HAVE && ART_HAVE.has(n),
      pick = (...L) => L.find(has) || pic,
      mm = calMM(t),
      tl = tlOf(x),
      w = parseFloat(String(x.weight || '').replace(',', '.')) || 0;
    if (pic === 'gun-pistol') {
      // карманный и малый калибр — компактный; 9 мм — обычный; 10 мм — крупнее; .44–.50 — тяжелый; ТУ9+ — с прицелом
      if (tl >= 9) return pick('gun-pistol-5');
      if (/holdout|pocket|derringer|карманн|дерринджер|компактн/i.test(t) || (mm && mm < 8)) return pick('gun-pistol-1');
      if (mm >= 11) return pick('gun-pistol-4');
      if (mm >= 9.8) return pick('gun-pistol-3');
      if (tl && tl <= 6) return pick('gun-pistol-2');
      return pic;
    }
    if (pic === 'gun-revolver') {
      // короткий ствол — курносый; малый калибр — малый; .357 — средний плюс; .44 и больше — тяжелый
      if (/snub|короткоствол/i.test(t)) return pick('gun-revolver-1');
      if (mm >= 10.9) return pick('gun-revolver-5');
      if (/magnum|магнум/i.test(t)) return pick('gun-revolver-4');
      if (mm && mm < 8.5) return pick('gun-revolver-3');
      if (tl && tl <= 5) return pick('gun-revolver-2');
      return pic;
    }
    if (pic === 'lantern' && (tl >= 6 || /electric|электр|gas|газов|кемпинг/i.test(t))) return pick('camp-lantern');
    if (pic === 'cookpot' && tl >= 6) return pick('camp-pot');
    if (pic === 'backpack' && (tl >= 7 || /frame|станков|туристич/i.test(t))) return pick('backpack-hiking');
    if (pic === 'axe-hatchet' && tl >= 6) return pick('axe-wood');
    if (pic === 'gun-sniper' && !/sniper|снайпер/i.test(t)) {
      // винтовка без уточнения — по ТУ: рычажная, с продольным затвором, самозарядная, дальше гаусс
      if (tl >= 9) return pick('rifle-gauss');
      if (tl === 7) return pick('rifle-semi');
      if (tl === 6) return pick('rifle-bolt');
      if (tl && tl <= 5) return pick('rifle-lever');
      return pic;
    }
    if (pic === 'gun-rifle') return tl >= 9 ? pick('rifle-gauss') : tl === 8 ? pick('rifle-assault') : pic;
    if (pic === 'gun-smg')
      return /machine pistol|автоматический пистолет/i.test(t) || (w && w < 5) ? pick('smg-small') : tl >= 8 ? pick('smg-large') : pic;
    if (pic === 'gun-shotgun') return tl >= 8 ? pick('shotgun-pump') : tl && tl <= 5 ? pick('shotgun-double') : pic;
    if (pic === 'body-jerkin' && /armor|доспех|брон/i.test(t)) return pick('body-leather-cuirass');
    if (pic === 'head-armet') return pick('head-sallet');
    if (pic === 'radio') {
      // крохотная — малая; ранцевая или тяжелая — большая; дальше по ТУ
      if (/tiny|мини|карманн|приемник/i.test(t) || (w && w < 0.3)) return pick('radio-small');
      if (/backpack|ранцев|base|стационар/i.test(t) || w >= 8) return pick('radio-5');
      if (tl >= 9) return pick('radio-3');
      if (tl === 8) return pick('radio-2');
      if (tl && tl <= 6) return pick('radio-1');
      return pic;
    }
    if (pic === 'helmet-ballistic') {
      // ТУ6 — стальная каска; ТУ7 — без обвеса; ТУ8 — с очками; ТУ9+ — со связью; забрало — с очками
      if (/visor|забрал/i.test(t)) return pick('helmet-goggles-2');
      if (tl >= 9) return pick(tl >= 10 ? 'helmet-comm-3' : 'helmet-comm-1');
      if (tl === 8) return pick('helmet-goggles-1');
      if (tl === 7) return pic;
      if (tl && tl <= 6) return pick('helmet-open', 'helmet-ballistic-2');
      return pic;
    }
    if (pic === 'head-open') {
      // бронза и ранние ТУ — с наносником; закрытые и горшки — с забралом; скафандры — шлем со связью
      if (/vacc|space|скафандр|battlesuit/i.test(t)) return pick('helmet-comm-5', 'helmet-comm-2');
      if (/bronze|бронз/i.test(t) || (tl && tl <= 1)) return pick('head-nasal');
      if (/pot|bucket|горшок|ведерн/i.test(t)) return pick('head-visor-2');
      if (/plate|латн|закрыт/i.test(t)) return pick('head-visor-1');
      return pic;
    }
    return pic;
  };
  const ART_MAT = [
    // по самому предмету, а не по материалу из названия
    [/molotov|молотов/i, 'fire'],
    [/bokken|боккен/i, 'wood'],
    [/bronze|бронз/i, 'bronze'],
    [/copper|медн/i, 'copper'],
    [/gold|золот/i, 'gold'],
    [/truesilver|истинного серебра|mithril|мифрил/i, 'mithril'],
    [/silver|серебр/i, 'silver'],
    [/thorium|ториев/i, 'thorium'],
    [/dark iron|темное железо|темного железа|blackened|воронен|черн(ый|ая|ое|ые) /i, 'dark'],
    [/obsidian|обсидиан|stone|каменн/i, 'stone'],
    [/bone|костян|ivory|слонов/i, 'bone'],
    [/wooden|деревянн/i, 'wood'],
    [/crystal|хрустальн|кристалл/i, 'crystal'],
    [/(^|[^a-z])(fire|flame|flaming)([^a-z]|$)|огненн|пламен|огнестойк/i, 'fire'],
    [/(^|[^a-z])(frost|ice|cold)([^a-z]|$)|ледян|морозн|холод/i, 'frost'],
    [/poison|venom|ядовит|отравл/i, 'venom'],
  ];
  const artMat = t => (ART_MAT.find(([r]) => r.test(t)) || [])[1];
  const artImg0 = n => `<img class="g-ic g-art" src="assets/items/${n}.webp" alt="" loading="lazy">`;
  // рисунок с оттенком материала (класс mat-…); оттенок не ставится, если сам рисунок уже из этого материала
  const artImg = (n, t) => {
    const m = t && artMat(t),
      skip =
        m &&
        ((m === 'wood' && /club|staff|wand|bow|chest|cart|wagon|totem/.test(n)) ||
          (m === 'crystal' && /crystal|vial|orb/.test(n)) ||
          (m === 'fire' && /flamethrower|torch|lighter|flare/.test(n)));
    return m && !skip ? artImg0(n).replace('g-ic g-art', 'g-ic g-art mat-' + m) : artImg0(n);
  };
  // Рисунки для английских названий D&D 5.5e и PF2e (правила ITEM_ART писались под названия GURPS): от частного к общему.
  const W = src => '(^|[^a-z])(' + src + ')([^a-z]|$)';
  // имя руны или свойства целиком, с уровнем в скобках («Flaming (Greater)», «Weapon Potency (+1)»)
  const RN = names => '^(' + names + ')( \\(.*\\))?$';
  const ART_EN = [
    // предметы GURPS и АвПП, которым не нашлось рисунка по общим правилам
    R(W('комната|ложа'), 'bedroll'),
    R(W('дирижабль|корабль'), 'map'),
    R(W('специи|пряные травы'), 'herbs'),
    R(W('услуга: чары'), 'rune-stone'),
    R(W('выкройка'), 'scroll'),
    R(W('рассекатель'), 'blade-ornate'),
    R(W('cutting torch gas bottle'), 'fuel-can'),
    R(W('electronic .lockpicks.'), 'lockpicks'),
    R(W('laser microphone|shotgun mike'), 'recorder'),
    R(W('metal detector'), 'bug-detector'),
    R(W('silencer'), 'gun-pistol-silenced'),
    R(W('wax tablet'), 'scroll'),
    // свойства и руны оружия и доспеха
    R(
      RN(
        'weapon potency|armor potency|striking|resilient|fortification|flaming|frost|shock|thundering|corrosive|keen|vorpal|ghost touch|holy|unholy|returning|shifting|wounding|grievous|ready|winged|astral|brilliant|decaying|fearsome|invisibility|shadow|slick|antimagic|energy-resistant|size-changing|extending|animated|quickstrike|vitalizing|spell reservoir|shockwave|bane|disrupting|impactful|glamered|crushing|cunning|merciful|serrating|anchoring|speed|spell-storing|ethereal'
      ),
      'rune-stone'
    ),
    // алхимия
    R(W('mutagen|serum|bravo.s brew|brew|tonic'), 'potion-flask'),
    R(W('elixir|potion|antidote|antiplague|panacea|nectar|draught|philter|cordial|tincture'), 'potion-vial'),
    R(W('holy water|unholy water|perfume'), 'vial-crystal'),
    R(
      W(
        'alchemist.s fire|acid flask|bomb|ampoule|blasting stone|smoke ball|storm flash|crystal shards|thunderstone|tanglefoot|bottled lightning|frost vial|necklace of fireballs|bead of force|acid'
      ),
      'flask-stand'
    ),
    R(
      W(
        'poison|venom|toxin|arsenic|belladonna|hemlock|wolfsbane|black lotus|nettleweed|graveroot|spider root|king.s sleep|lethargy|leadenleg|nethershade|cytillesh|mindfog|tears of death|brimstone fumes|blightburn|murderer.s knot|fearflower|tangle root|whisper of the first lie|poisoner.s kit'
      ),
      'vial-lead'
    ),
    R(W('oil|salve|liniment|ointment|medicines|universal solvent|sovereign glue'), 'jar-ointment'),
    R(W('glue|adhesive|solvent|resin|pigments|dye|soap|chalk|lava|salts'), 'jar-sealed'),
    R(W('dust|powder|incense|ash|ashes|beans'), 'pouch-powder'),
    // ловушки
    R(W('caltrops?|spikes?|savior spike'), 'spike'),
    R(W('hunting trap|snare|net'), 'net'),
    // камни, амулеты и талисманы
    R(
      W(
        'aeon stone|ioun stone|orb|crystal ball|elemental gem|gem of brightness|gem of seeing|pearl|everlight crystal|crystal|luckstone|philosopher.s stone|potency crystal'
      ),
      'orb'
    ),
    R(W('chunk|ingot|lumber|branch|adamantine|dawnsilver|orichalcum|cold iron|duskwood'), 'ore-iron'),
    R(W('silver piece|coin'), 'coin-silver'),
    R(W('gem|opal|jade|emerald|onyx|basilisk eye|fear gem|cabochon'), 'circlet-gem'),
    R(
      W(
        'talisman|charm|token|feather|fang|tooth|claw|trophy|menuki|scarab|pin|beak|paw|bat|figurine|miniature|grasshopper|panther|cat|bauble|bulb|navette|mistletoe|sliver|cube'
      ),
      'talisman'
    ),
    R(W('ring|rings|band'), 'ring'),
    R(
      W(
        'amulet|necklace|periapt|medallion|choker|gorget|collar|pendant|holy symbol|religious symbol|symbol|emblem|reliquary|badge|wayfinder'
      ),
      'amulet'
    ),
    R(W('crown|diadem|circlet|headband|tiara|headwrap'), 'circlet-gem'),
    R(W('mask|veil|blindfold|guise'), 'head-mask'),
    R(W('goggles|lenses|eyepiece|spectacles|eyes of|third eye|periscope|magnifying glass|mirror|spyglass'), 'spyglass'),
    // книги, свитки, жезлы
    R(W('scroll|parchment|paper|letters|slates|writing set|ink pen|map|deck'), 'scroll'),
    R(W('book|tome|manual|journal|text|compendium|formula|grimoire|libram|spellbook'), 'spellbook'),
    R(W('wand|rod|glow rod|taper|candle'), 'wand-wood'),
    R(W('staff|khakkhara'), 'staff-gnarled'),
    R(W('broom|broomstick|pole|ladder|crutch'), 'staff-quarter'),
    // одежда и мелкое снаряжение
    R(W('cloak|mantle|cape|scarf|shawl|wings of flying'), 'cloak-hooded'),
    R(W('robe|vestments|raiment|clothing|clothes|costume|outfit|cincture'), 'clothes'),
    R(W('boots|slippers|shoes'), 'boots-leather'),
    R(W('handwraps'), 'wraps-mage'),
    R(W('gloves|gauntlets'), 'gloves-leather'),
    R(W('bracers|armbands|bands of force|iron bands'), 'bracers-leather'),
    R(W('belt|sash|girdle'), 'belt-leather'),
    R(W('bag|haversack|pouch|pocket|portable hole|basket|sack'), 'sack'),
    R(W('pack|yurt'), 'backpack'),
    R(W('healer.s kit|healer.s tools|herbalism kit|medical'), 'healing-kit'),
    R(W('thieves. tools|thieves. toolkit|skeleton key|sneaky key|filcher.s fork|lock'), 'lockpicks'),
    R(W('climber.s kit|climbing kit|grappling hook|block and tackle'), 'climbing-gear'),
    R(W('cook.s utensils|cookware|pot|cauldron|bowl|censer|brazier|thurible|chalice|urn'), 'cookpot'),
    R(W('alchemist.s lab|alchemist.s supplies|brewer.s supplies'), 'flask-stand'),
    R(W('lamp|lantern|everburning'), 'lantern'),
    R(W('torch'), 'torch'),
    R(W('manacles|shackles'), 'handcuffs'),
    R(W('chain'), 'kusari'),
    R(W('rope|string|twine|silk'), 'rope'),
    R(W('needles|thread|weaver.s tools|sewing'), 'thread'),
    R(W('flask|jug|bottle|vial|decanter'), 'bottle'),
    R(W('waterskin'), 'waterskin'),
    R(W('rations|food'), 'rations'),
    R(W('bedroll|blanket'), 'bedroll'),
    R(W('tent'), 'tent'),
    R(W('tack|saddle|barding'), 'saddle-war'),
    R(W('ram, portable|portable ram|battering ram'), 'hammer-maul'),
    R(W('hourglass|sundial|compass'), 'compass'),
    R(W('whistle|horn|instrument|lute|lyre|flute|drum|bagpipes|dulcimer|shawm|viol|pipes|chime|bell'), 'u-music'),
    // оружие
    R(W('greataxe'), 'axe-great'),
    R(W('battleaxe|battle axe'), 'axe-battle'),
    R(W('handaxe|hatchet|hand adze|adze'), 'axe-hatchet'),
    R(W('greatclub|club|cudgel|equalizer'), 'club-studded'),
    R(W('maul|greatmaul'), 'hammer-maul'),
    R(W('warhammer|war hammer|light hammer|hooked hammer|sky hammer|hammer'), 'hammer-war'),
    R(W('flail|flickmace|morningstar'), 'flail-morning'),
    R(W('mace'), 'mace-flanged'),
    R(W('greatpick|pick|war pick'), 'pickaxe'),
    R(W('glaive|guisarme|ranseur|spetum|horsechopper|bardiche'), 'pole-glaive'),
    R(W('halberd'), 'pole-halberd'),
    R(W('pike|longspear'), 'pole-pike'),
    R(W('lance|trident|spear|fork'), 'pole-spear'),
    R(W('greatsword|bastard sword|zweihander'), 'blade-great'),
    R(
      W(
        'longsword|long sword|elven curve blade|sun blade|luck blade|holy avenger|defender|dragon slayer|giant slayer|nine lives stealer|frost brand|flame tongue|vicious weapon|weapon of warning'
      ),
      'blade-long'
    ),
    R(W('shortsword|short sword|gladius|wakizashi'), 'blade-short'),
    R(W('scimitar|falchion|khopesh|kukri|dogslicer|necksplitter'), 'blade-scimitar'),
    R(W('rapier|main-gauche|spellguard blade'), 'blade-rapier'),
    R(W('katana|nodachi|tengu gale blade'), 'blade-katana'),
    R(W('sickle|kama|scythe'), 'sickle'),
    R(W('claw blade|bladed gauntlet|fighting claws'), 'gauntlets-clawed'),
    R(W('dagger|knife|starknife|blade'), 'blade-dagger'),
    R(W('whip|scourge'), 'whip'),
    R(W('bola|bolas'), 'bolas'),
    R(W('sling'), 'sling'),
    R(W('dart|shuriken'), 'dart'),
    R(W('javelin'), 'javelin'),
    R(W('mambele|throwing axe|dwarven thrower'), 'throwing-axe'),
    R(W('blowgun'), 'blowgun'),
    R(W('longbow|daikyu|greatbow'), 'bow-long'),
    R(W('composite'), 'bow-recurve'),
    R(W('heavy crossbow'), 'crossbow-heavy'),
    R(W('crossbow'), 'crossbow'),
    R(W('shortbow|bow'), 'bow-short'),
    R(W('musket'), 'musket'),
    R(W('pistol'), 'pistol-flint'),
    R(W('arrows?'), 'arrows'),
    R(W('bolts?'), 'bolts'),
    R(W('bullets?|stone bullet|ammunition'), 'pouch'),
    // доспехи и щиты
    R(W('full plate|plate armor|dragonplate|unholy plate|tideplate|plate'), 'body-plate'),
    R(W('half plate|breastplate'), 'body-breastplate'),
    R(W('splint'), 'body-lamellar'),
    R(W('scale'), 'body-scale'),
    R(W('ring mail|chain shirt'), 'body-ringmail'),
    R(W('chain mail|elven chain|mail|hauberk'), 'body-mail'),
    R(W('studded'), 'body-studded'),
    R(W('hide|eelskin'), 'body-hide'),
    R(W('padded'), 'body-gambeson'),
    R(W('leather armor|leather'), 'body-leather-cuirass'),
    R(W('tower shield'), 'shield-tower'),
    R(W('buckler'), 'shield-buckler'),
    R(W('spiked shield'), 'shield-spiked'),
    R(W('shield|bulwark'), 'shield-heater'),
    R(W('armor'), 'body-mail'),
    R(W('weapon|ammunition'), 'blade-short'),
  ];
  // запасной рисунок по виду предмета: группа оружия, вид доспеха, признаки и категории из данных D&D и PF2e
  const ART_KIND = [
    [/\bmutagen\b/, 'potion-flask'],
    [/\b(elixir|potion|healing)\b/, 'potion-vial'],
    [/\bbomb\b/, 'flask-stand'],
    [/\bpoison\b/, 'vial-lead'],
    [/\boil\b/, 'jar-ointment'],
    [/\b(snare|trap)\b/, 'net'],
    [/\btalisman\b/, 'talisman'],
    [/\bscroll\b/, 'scroll'],
    [/\bwand\b/, 'wand-wood'],
    [/\bstaff\b/, 'staff-gnarled'],
    [/\bprecious\b/, 'ore-iron'],
    [/\bsword\b/, 'blade-long'],
    [/\bknife\b/, 'blade-dagger'],
    [/\baxe\b/, 'axe-battle'],
    [/\bclub\b/, 'club-studded'],
    [/\bflail\b/, 'flail-morning'],
    [/\bhammer\b/, 'hammer-war'],
    [/\bpick\b/, 'pickaxe'],
    [/\bpolearm\b/, 'pole-glaive'],
    [/\bspear\b/, 'pole-spear'],
    [/\bcrossbow\b/, 'crossbow'],
    [/\bbow\b/, 'bow-short'],
    [/\bsling\b/, 'sling'],
    [/\bdart\b/, 'dart'],
    [/\bbrawling\b/, 'gloves-studded'],
    [/\bfirearm\b/, 'pistol-flint'],
    [/barding/, 'saddle-war'],
    [/\bheavy(-armor)?\b/, 'body-plate'],
    [/\bmedium(-armor)?\b/, 'body-mail'],
    [/\b(light(-armor)?|unarmored)\b/, 'body-leather-cuirass'],
    [/\bshields?\b/, 'shield-heater'],
    [/\b(ammo|ammunition)\b/, 'arrows'],
    [/\bbackpack\b/, 'backpack'],
    [/musical-instruments/, 'u-music'],
    [/gaming-sets/, 'pouch'],
    [/holy-symbols/, 'amulet'],
    [/arcane-foci/, 'orb'],
    [/druidic-foci/, 'totem'],
    [/equipment-packs/, 'backpack'],
    [/artisans-tools|other-tools|\btools\b|\bkit\b/, 'toolkit'],
    [/\binvested\b/, 'amulet'],
    [/\bweapons?\b/, 'blade-short'],
    [/\barmor\b/, 'body-leather-cuirass'],
    [/wondrous items/, 'talisman'],
    [/\brings?\b/, 'ring'],
    [/\bconsumable\b/, 'potion-vial'],
    [/\bmagical\b/, 'talisman'],
    [/adventuring-gear|\bequipment\b/, 'pouch'],
  ];
  // рисунок предмета для любой системы (D&D, PF2e, FoM2): по названию и русскому имени, затем по виду предмета
  const artPick = (x, extra = '') => {
    const t = [x.name || '', x.ru || '', extra].join(' | '),
      en = String(x.name || '').toLowerCase(),
      has = n => n.startsWith('u-') || (ART_HAVE && ART_HAVE.has(n)),
      a = itemArt(t) || (ART_EN.find(([r, n]) => has(n) && r.test(en)) || [])[1];
    if (a) return [a, t];
    const k = [x.type, x.cat, x.group, x.category, ...(x.traits || []), ...(x.cats || [])].filter(Boolean).join(' ').toLowerCase();
    return [(ART_KIND.find(([r, n]) => has(n) && r.test(k)) || [])[1] || '', t];
  };
  // '<img …>' цветного рисунка, маска-значок (u-music) или '' — если ничего не подошло
  const artOf = (x, extra = '') => {
    if (!x) return '';
    const [pic, t] = artPick(x, extra);
    if (!pic) return '';
    if (pic.startsWith('u-')) return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${pic}"/></svg>`;
    return artImg(artVary(pic, x, t), t);
  };
  const eqIcon = (S, x) => {
    if (!x) return '';
    const I = (S.lib || {}).icons || {},
      // метка UsesAmmoType у оружия (арбалет, лук) — не признак боеприпаса
      t = [...(x.tags || []).filter(g => !/^UsesAmmoType:/.test(g)), x.name || '', x.ru || '', x.grp || ''].join(' '),
      nm = [x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | '),
      pic = itemArt([x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | ')),
      own = (EQI.find(([r]) => r.test(t)) || [])[1],
      W = x.weapons || [];
    if (own === 'u-magazine' && ART_HAVE && ART_HAVE.has('mag-pistol'))
      return artImg(
        /rifle|винтов|автомат|carbine|карабин/i.test(t) ? 'mag-rifle' : 'mag-pistol',
        [x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | ')
      );
    // коробка патронов — только у патронов огнестрела: по названию или калибру в метке AmmoType, а не у стрел и болтов
    if (
      own === 'u-ammo' &&
      !/sling|пращ|prodd|шнеппер/i.test(nm) &&
      (/патрон|cartridge|rounds?([^a-z]|$)|(^|[^а-яё])пул[яи]/i.test(nm) || (x.tags || []).some(g => /^AmmoType:.*\d/.test(g))) &&
      ART_HAVE &&
      ART_HAVE.has('ammo-box')
    )
      return artImg('ammo-box', [x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | '));
    if (
      pic &&
      own !== 'u-magazine' &&
      (own !== 'u-container' || /^(quiver|holster)/.test(pic)) &&
      (own !== 'u-ammo' || /arrows|bolts|dart|pouch/.test(pic) || W.length)
    )
      return artImg(
        artVary(pic, x, [x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | ')),
        [x.name || '', x.ru || '', ruName(S, 'e', x) || ''].join(' | ')
      );
    if (!pic) {
      const en = String(x.name || '').toLowerCase(),
        a = (ART_EN.find(([r, n]) => (n.startsWith('u-') || (ART_HAVE && ART_HAVE.has(n))) && r.test(en)) || [])[1];
      if (a && a.startsWith('u-')) return `<svg class="i g-ic s" aria-hidden="true"><use href="#i-${a}"/></svg>`;
      if (a) return artImg(a, [x.name || '', x.ru || ''].join(' | '));
    }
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
    DRLOC,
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

// Пол из текста поля «Пол»: «ж», «жен», «женский», «Женщина», «f», «female», «woman», «♀» → 'f'; «м», «муж», «мужской»,
// «m», «male», «man», «♂» → 'm'; иное и пустое → ''.
const SEX_F =
  /^(ж|жен|женск(ий|ая|ое)|женщин[аы]|девушк[аи]|девочк[аи]|дева|мать|мама|мадам|леди|госпожа|мэм|f|fem|female|woman|women|girl|lady|♀)$/;
const SEX_M = /^(м|муж|мужск(ой|ая|ое)|мужчин[аы]|парень|мальчик|юноша|господин|m|male|man|men|boy|♂)$/;
GURPS4.sexWord = v => {
  const t = String(v == null ? '' : v)
    .trim()
    .toLowerCase();
  if (!t) return '';
  // по целым словам: «Мать» и «Мадам» — не мужской пол, «Мужчина/женщина» — не ясно, «Пол: ж» — женский
  const W = t.split(/[^a-zа-я♀♂]+/i).filter(Boolean),
    f = W.some(x => SEX_F.test(x)),
    m = W.some(x => SEX_M.test(x));
  return f === m ? '' : f ? 'f' : 'm';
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
    ? `<label class="f doll-form">Облик дракона<select data-gform="1" title="В облике какой расы ходит дракон: от этого зависит кукла брони"><option value="">— выбери облик —</option>${GURPS4.DOLL_FORMS.map(
        ([v, n]) => `<option value="${v}"${c.data.dollForm === v ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>`
    : '';

// вид урона для показа: «2d+1 cut» → «2d+1 реж.» (полное название — в подсказке); в данных и бросках остается код GCS.
// Один словарь типов урона GURPS на все приложение (решение автора 12.12.2026, аудит 4): imp — проникающий, pi — пробивающий
// (pi− слабо, pi+ сильно, pi++ очень сильно), burn — ожог, cor — разъедание (как в names.json). [кратко, полностью, «против …»]
GURPS4.DMG_RU = {
  'pi++': ['пробив.++', 'очень сильно пробивающий', 'очень сильно пробивающего'],
  'pi+': ['пробив.+', 'сильно пробивающий', 'сильно пробивающего'],
  'pi-': ['пробив.−', 'слабо пробивающий', 'слабо пробивающего'],
  pi: ['пробив.', 'пробивающий', 'пробивающего'],
  cr: ['дроб.', 'дробящий', 'дробящего'],
  cut: ['реж.', 'режущий', 'режущего'],
  imp: ['прон.', 'проникающий', 'проникающего'],
  burn: ['ожог', 'ожог', 'ожога'],
  cor: ['разъед.', 'разъедание', 'разъедания'],
  tox: ['яд', 'яд', 'яда'],
  fat: ['устал.', 'усталость', 'усталости'],
  tbb: ['ожог (прорыв)', 'ожог с прорывом брони', 'ожога с прорывом брони'],
  ex: ['взрыв', 'взрыв', 'взрыва'],
  frag: ['оскол.', 'осколочный', 'осколочного'],
};
// полное название типа урона по коду («imp» → «проникающий»); неизвестный — как есть
GURPS4.dmgName = (t, form = 1) => {
  const r = GURPS4.DMG_RU[String(t || '').toLowerCase()];
  return r ? r[form] : t || '';
};
GURPS4.dmgRu = s =>
  String(s || '').replace(
    /(^|\s)(pi\+\+|pi\+|pi-|pi|cr|cut|imp|burn|cor|tox|fat|tbb|ex|frag)(?=$|\s|[,;)])/g,
    (m, a, t) => a + GURPS4.DMG_RU[t][0]
  );
// коды урона в свободном тексте (заметки предметов): «Урон замах sw+3 cr» → «Урон замах+3 дроб.», «4d pi» → «4d пробив.»;
// только для показа — в данных коды остаются (по ним пересчитывается урон с качеством)
const DCODES = 'pi\\+\\+|pi\\+|pi-|pi|cr|cut|imp|burn|cor|tox|fat';
GURPS4.codesRu = s =>
  String(s || '')
    .replace(/(замах|укол)\s+(?=(?:sw|thr)\b)/g, '')
    .replace(
      new RegExp(`\\b(sw|thr)([+−-]\\d+)?\\s+(${DCODES})(?![\\w+-])`, 'g'),
      (m, a, n, t) => (a === 'sw' ? 'замах' : 'укол') + (n || '') + ' ' + GURPS4.DMG_RU[t][0]
    )
    .replace(new RegExp(`\\b(\\d+d(?:[+−-]\\d+)?)\\s+(${DCODES})(?![\\w+-])`, 'g'), (m, d, t) => d + ' ' + GURPS4.DMG_RU[t][0])
    .replace(/(реж|дроб|прон|пробив|разъед|устал)\.\./g, '$1.');
GURPS4.dmgRuTip = s =>
  [...String(s || '').matchAll(/(?:^|\s)(pi\+\+|pi\+|pi-|pi|cr|cut|imp|burn|cor|tox|fat|tbb|ex|frag)(?=$|\s|[,;)])/g)]
    .map(m => `${m[1]} — ${GURPS4.DMG_RU[m[1]][1]}`)
    .join('; ');
// режим атаки оружия для показа на листе: «Swung» → «замах», «2-handed Thrust» → «двуручн. укол»; данные записи не меняются.
// Переводятся только общие слова режима; названия навыков в режиме («Broadsword Swing») остаются как есть, кроме самого режима.
const USAGE_RU = [
  [/\bswung\b|\bswing\b/gi, 'замах'],
  [/\bthrust\b/gi, 'укол'],
  [/\bthrown\b/gi, 'бросок'],
  [/\bshooting\b/gi, 'выстрел'],
  [/\b2-handed\b|\btwo-handed\b/gi, 'двуручн.'],
  [/\bone hand\b/gi, 'одной рукой'],
  [/\btwo hands\b/gi, 'двумя руками'],
];
GURPS4.usageRu = s => USAGE_RU.reduce((t, [re, ru]) => t.replace(re, ru), String(s || ''));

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
