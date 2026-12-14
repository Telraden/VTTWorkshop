import { G$, reg } from './reg.js';
import { HTM, $, Basket, Dice, Inv, clone, esc, icon, rollAny, toast, uid } from './util.js';
import { Conds } from './conds.js';
import { loadTr } from './tr-view.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ PF2: () => PF2 });
// Движок Pathfinder 2e (ремастер, только ORC: Player Core, Player Core 2, GM Core; данные из системы pf2e для Foundry, код Apache 2.0).
// Повышения характеристик таблицей (частичные повышения от +4), ранги мастерства с ростом по особенностям класса,
// типизированные модификаторы (одинаковые типы не складываются), состояния, удары с тремя атаками, план на 20 уровней.
// VTT Workshop © Sardor Isakhodjaev
const PF2 = (() => {
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'],
    ABR = { str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР' },
    ABN = { str: 'Сила', dex: 'Ловкость', con: 'Телосложение', int: 'Интеллект', wis: 'Мудрость', cha: 'Харизма' };
  const SK = {
    acrobatics: ['Акробатика', 'dex'],
    arcana: ['Аркана', 'int'],
    athletics: ['Атлетика', 'str'],
    crafting: ['Ремесло', 'int'],
    deception: ['Обман', 'cha'],
    diplomacy: ['Дипломатия', 'cha'],
    intimidation: ['Запугивание', 'cha'],
    medicine: ['Медицина', 'wis'],
    nature: ['Природа', 'wis'],
    occultism: ['Оккультизм', 'int'],
    performance: ['Выступление', 'cha'],
    religion: ['Религия', 'wis'],
    society: ['Общество', 'int'],
    stealth: ['Скрытность', 'dex'],
    survival: ['Выживание', 'wis'],
    thievery: ['Воровство', 'dex'],
  };
  const RANK = ['Не обучен', 'Обучен', 'Эксперт', 'Мастер', 'Легенда'],
    RK1 = ['Н', 'О', 'Э', 'М', 'Л'];
  const RU = {
    alchemist: 'Алхимик',
    barbarian: 'Варвар',
    bard: 'Бард',
    champion: 'Чемпион',
    cleric: 'Жрец',
    druid: 'Друид',
    fighter: 'Воин',
    investigator: 'Сыщик',
    monk: 'Монах',
    oracle: 'Оракул',
    ranger: 'Следопыт',
    rogue: 'Плут',
    sorcerer: 'Чародей',
    swashbuckler: 'Фехтовальщик',
    witch: 'Ведьма',
    wizard: 'Волшебник',
    dwarf: 'Дварф',
    elf: 'Эльф',
    gnome: 'Гном',
    goblin: 'Гоблин',
    halfling: 'Полурослик',
    human: 'Человек',
    leshy: 'Леший',
    orc: 'Орк',
    catfolk: 'Кошколюд',
    hobgoblin: 'Хобгоблин',
    kholo: 'Холо',
    kobold: 'Кобольд',
    lizardfolk: 'Ящеролюд',
    ratfolk: 'Крысолюд',
    tengu: 'Тэнгу',
    tripkee: 'Трипки',
    // народы из других книг (tools/pf2-ancestries-import.js); названия — собственный перевод
    anadi: 'Анади',
    android: 'Андроид',
    athamaru: 'Атамару',
    automaton: 'Автоматон',
    'awakened-animal': 'Пробужденное животное',
    azarketi: 'Азаркети',
    bugbear: 'Багбир',
    centaur: 'Кентавр',
    conrasu: 'Конрасу',
    dragonet: 'Дракончик',
    faun: 'Фавн',
    fetchling: 'Фетчлинг',
    fleshwarp: 'Искаженный плотью',
    ghoran: 'Горан',
    goloma: 'Голома',
    gremlin: 'Гремлин',
    jotunborn: 'Потомок йотунов',
    kashrishi: 'Кашриши',
    kitsune: 'Кицунэ',
    merfolk: 'Морской народ',
    minotaur: 'Минотавр',
    nagaji: 'Нагаджи',
    nymph: 'Нимфа',
    poppet: 'Живая кукла',
    samsaran: 'Самсаран',
    sarangay: 'Сарангай',
    shisk: 'Шиск',
    shoony: 'Шуни',
    skeleton: 'Скелет',
    sprite: 'Спрайт',
    strix: 'Стрикс',
    surki: 'Сурки',
    tanuki: 'Тануки',
    vanara: 'Ванара',
    vishkanya: 'Вишканья',
    wayang: 'Ваянг',
    yaksha: 'Якша',
    yaoguai: 'Яогуай',
  };
  const ru = (id, en) => (RU[id] ? `${RU[id]}${en ? ` (${en})` : ''}` : en || id);
  // только русское имя (английское — в подсказку title)
  const ru1 = (id, en) => RU[id] || en || id;
  // champion: заклинания преданности божественные (особенность «Devotion Spells» в данных классов)
  const TRAD = {
      bard: 'occult',
      cleric: 'divine',
      druid: 'primal',
      oracle: 'divine',
      wizard: 'arcane',
      sorcerer: 'arcane',
      witch: 'arcane',
      champion: 'divine',
    },
    TRN = { arcane: 'Арканная', divine: 'Божественная', occult: 'Оккультная', primal: 'Природная' };
  const SIZE = { tiny: 'Крошечный', sm: 'Маленький', med: 'Средний', lg: 'Большой' };
  const LIBS = ['ancestries', 'heritages', 'backgrounds', 'classes', 'feats', 'spells', 'equipment', 'conditions', 'ru'];
  // ---------- русские названия (собственный перевод, systems/pf2e/lib/ru.json) ----------
  const RUD = () => {
    const r = LAST && LAST.lib && LAST.lib.ru;
    return r && !Array.isArray(r) ? r : {};
  };
  const VERS = { p: 'колющий', s: 'рубящий', b: 'дробящий' };
  // признак: «deadly-d8» → «смертоносное к8», «thrown-10» → «метательное 10 фт.», «versatile-p» → «смена урона: колющий»
  function trait(t) {
    const T = RUD().traits || {},
      s = String(t || '');
    if (T[s]) return T[s];
    if (RU[s]) return RU[s];
    let m = s.match(/^(.+)-d(\d+)$/);
    if (m && T[m[1]]) return `${T[m[1]]} к${m[2]}`;
    m = s.match(/^(.+)-(\d+)$/);
    if (m && T[m[1]]) return `${T[m[1]]} ${m[2]} фт.`;
    m = s.match(/^versatile-([psb])$/);
    if (m) return `${T.versatile || 'versatile'}: ${VERS[m[1]]}`;
    return s;
  }
  const traitsHTML = arr => (arr || []).map(t => `<span data-tip="${esc(t)}">${esc(trait(t))}</span>`).join(', ');
  const ruOf = (sec, en) => (RUD()[sec] || {})[en] || en || '';
  const featRu = n => ruOf('features', n),
    bgRu = b => (b ? ruOf('backgrounds', b.name) : ''),
    herRu = h => (h ? ruOf('heritages', h.name) : ''),
    // краткое описание народа и наследия по-русски (ru.json: ancestryDesc, heritageDesc); нет — английский текст данных
    // есть перевод книги (lib/tr, ruDesc) — английский текст, русский покажет переключатель tr-view.js
    ancDesc = a => (a && ((!a.ruDesc && (RUD().ancestryDesc || {})[a.id]) || a.desc)) || '',
    herDesc = h => (h && ((!h.ruDesc && (RUD().heritageDesc || {})[h.id]) || h.desc)) || '',
    loreRu = n => ruOf('lore', n),
    dtRu = t => ruOf('dtype', t),
    catRu = t => ruOf('wcat', t);
  // ---------- заклинатель или только фокусные (по данным класса) ----------
  // обычные заклинания есть у класса с особенностью «… Spellcasting»; у чемпиона только фокусные «Devotion Spells»
  const isCaster = c => !!(c && c.features.some(f => /Spellcasting$/.test(f.name)));
  const focusList = (L, cls) => (L.spells || []).filter(s => s.focus && cls && (s.traits || []).includes(cls));
  // характеристика заклинаний: если в тексте особенности класса указана своя («Your spellcasting attribute is Charisma»), иначе ключевая
  const ABEN = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
  function spellAttr(c, key) {
    const f = c && c.features.find(x => /spellcasting attribute is (\w+)/i.test(x.desc || ''));
    return (f && ABEN[f.desc.match(/spellcasting attribute is (\w+)/i)[1].toLowerCase()]) || key;
  }
  // ---------- что дает происхождение: предыстория (навыки, знания, черта) ----------
  const findFeat = (L, name) => (L.feats || []).find(x => x.name.toLowerCase() === String(name).toLowerCase());
  function bgFeats(L, d) {
    const bg = by(L, 'backgrounds', d.bg);
    return bg ? (bg.feat || []).map(n => ({ name: n, f: findFeat(L, n) || null })) : [];
  }
  const bgLore = (L, d) => {
    const bg = by(L, 'backgrounds', d.bg);
    return bg ? bg.lore || [] : [];
  };
  // источник обученности навыка: класс, выбор класса, предыстория или свой выбор
  function skillSrc(L, d) {
    const c = by(L, 'classes', d.cls),
      bg = by(L, 'backgrounds', d.bg),
      o = {};
    (d.skills || []).forEach(k => (o[k] = 'свой выбор'));
    if (bg) bg.skills.forEach(k => (o[k] = 'от предыстории'));
    if (c) (c.choices || []).forEach(ch => d.choices[ch.flag] && (o[d.choices[ch.flag]] = 'от класса (выбор)'));
    if (c) c.skills.forEach(k => (o[k] = 'от класса'));
    return o;
  }
  // навыки «на выбор»: без тех, что уже дают класс и предыстория (повтор не считается, по правилам берется другой)
  function freePicks(L, d) {
    const s = skillSrc(L, { ...d, skills: [] });
    return (d.skills || []).filter(k => !s[k]);
  }
  let LAST = null;
  async function lib(S) {
    if (S.lib) {
      LAST = S;
      return S.lib;
    }
    const L = {};
    // файлы библиотеки грузятся параллельно
    await Promise.all(
      LIBS.map(async k => {
        try {
          L[k] = await api.assetJson(`systems/${S.id}/lib/${k}.json`);
        } catch (e) {
          L[k] = [];
        }
      })
    );
    // свои короткие описания предметов, у которых в открытых данных описания нет (equip-desc.json: id → текст)
    try {
      const D = await api.assetJson(`systems/${S.id}/lib/equip-desc.json`);
      for (const x of L.equipment || []) if (!x.desc && D[x.id]) x.desc = D[x.id];
    } catch (e) {
      /* файла нет — описания только из данных */
    }
    // переводы описаний (lib/tr/*.ru.json): ruName, ruDesc, ruHigher рядом с английскими полями; нет файлов — как было
    await loadTr(S.id, L);
    S.lib = L;
    LAST = S;
    return L;
  }
  const sg = n => (n >= 0 ? '+' : '') + n;
  const by = (L, k, id) => (L[k] || []).find(x => x.id === id);
  function blank() {
    return {
      level: 1,
      anc: '',
      her: '',
      bg: '',
      cls: '',
      boosts: { anc: [], alt: false, flaw: [], bg: ['', ''], cls: '', l1: [], l5: [], l10: [], l15: [], l20: [] },
      skills: [],
      inc: {},
      lore: [],
      feats: {},
      choices: {},
      saveChoice: [],
      trad: '',
      spells: [],
      slots: {},
      slotsUsed: {},
      focus: { max: 0, used: 0 },
      equip: [],
      hp: { lost: 0, temp: 0 },
      dying: 0,
      wounded: 0,
      hero: 1,
      coins: { pp: 0, gp: 15, sp: 0, cp: 0 },
      conds: [],
      shieldUp: false,
      notes: '',
    };
  }
  // ---------- характеристики ----------
  function attrs(L, d) {
    const m = Object.fromEntries(AB.map(a => [a, 0])),
      log = Object.fromEntries(AB.map(a => [a, []])),
      boost = (a, src) => {
        if (!a || !(a in m)) return;
        m[a] += m[a] >= 4 ? 0.5 : 1;
        log[a].push(src);
      };
    const an = by(L, 'ancestries', d.anc),
      b = d.boosts;
    if (an) {
      if (b.alt) (b.anc || []).slice(0, 2).forEach(a => boost(a, 'народ'));
      else {
        let fi = 0;
        an.boosts.forEach(opts => {
          if (opts.length === 1) boost(opts[0], 'народ');
          else boost((b.anc || [])[fi++], 'народ');
        });
        an.flaws.forEach(a => {
          m[a] -= 1;
          log[a].push('изъян народа');
        });
      }
      (b.flaw || []).forEach(a => {
        m[a] -= 1;
        log[a].push('изъян по желанию');
      });
    }
    const bg = by(L, 'backgrounds', d.bg);
    if (bg) (b.bg || []).forEach(a => boost(a, 'предыстория'));
    if (by(L, 'classes', d.cls)) boost(b.cls, 'класс (ключевая)');
    [
      [1, 'l1'],
      [5, 'l5'],
      [10, 'l10'],
      [15, 'l15'],
      [20, 'l20'],
    ].forEach(([lv, k]) => {
      if (d.level >= lv) (b[k] || []).forEach(a => boost(a, 'уровень ' + lv));
    });
    AB.forEach(a => (m[a] = Math.floor(m[a])));
    return { m, log };
  }
  // ---------- ранги ----------
  // доктрина жреца (Player Core): по умолчанию первая из списка класса — «Затворник» (cloistered)
  function docOf(c, d) {
    const ds = (c && c.doctrines) || [];
    return ds.includes(d.doctrine) ? d.doctrine : ds[0] || '';
  }
  // спасброски «Пути к совершенству» монаха: 7 ур. — любой; 11 ур. — другой; 15 ур. — один из двух выбранных
  function saveChoices(d) {
    if (d.saveChoice === null) return null;
    const S = ['fortitude', 'reflex', 'will'],
      sc = d.saveChoice || [],
      a = S.includes(sc[0]) ? sc[0] : 'fortitude',
      b = S.includes(sc[1]) && sc[1] !== a ? sc[1] : S.find(k => k !== a),
      c = sc[2] === a || sc[2] === b ? sc[2] : a;
    return [a, b, c];
  }
  function ranks(L, d) {
    const c = by(L, 'classes', d.cls),
      r = {
        perception: 0,
        fortitude: 0,
        reflex: 0,
        will: 0,
        simple: 0,
        martial: 0,
        advanced: 0,
        unarmed: 0,
        unarmored: 0,
        light: 0,
        medium: 0,
        heavy: 0,
        classdc: 0,
        spell: 0,
      };
    if (c) {
      r.perception = c.perception;
      Object.assign(r, c.saves, c.attacks, c.defenses);
      r.classdc = 1;
      r.spell = c.spellcasting ? 1 : 0;
      const trained = { ...c.attacks, ...c.defenses },
        doc = docOf(c, d),
        sv = saveChoices(d);
      let nSave = 0;
      c.prog
        .filter(p => p.level <= d.level)
        .forEach(p => {
          if (p.t === 'choice-save') {
            // каждый «Путь к совершенству» — свой выбор (7, 11, 15 ур.); saveChoice === null — без выбора (импорт)
            const s = sv && sv[nSave++];
            if (s) r[s] = Math.max(r[s], p.rank);
            return;
          }
          // доктрина жреца: повышения только выбранной доктрины, обученность дает сама доктрина
          if (p.doc) {
            if (p.doc !== doc) return;
            r[p.t] = Math.max(r[p.t] || 0, p.rank);
            return;
          }
          if (p.t in trained && !trained[p.t]) return;
          if (p.t === 'spell' && !r.spell && !c.spellcasting) r.spell = 1;
          r[p.t] = Math.max(r[p.t] || 0, p.rank);
        });
    }
    // навыки
    const sk = {};
    Object.keys(SK).forEach(k => (sk[k] = 0));
    const bg = by(L, 'backgrounds', d.bg);
    if (c) c.skills.forEach(k => (sk[k] = Math.max(sk[k], 1)));
    if (c)
      (c.choices || []).forEach(ch => {
        const v = d.choices[ch.flag];
        if (v && v in sk) sk[v] = Math.max(sk[v], 1);
      });
    if (bg)
      bg.skills.forEach(k => {
        if (k in sk) sk[k] = Math.max(sk[k], 1);
      });
    (d.skills || []).forEach(k => {
      if (k in sk) sk[k] = Math.max(sk[k], 1);
    });
    Object.entries(d.inc || {})
      .filter(([lv]) => Number(lv) <= d.level)
      .sort((a, b) => a[0] - b[0])
      .forEach(([, k]) => {
        if (k in sk) sk[k] = Math.min(4, sk[k] + 1);
      });
    r.sk = sk;
    return r;
  }
  const prof = (rank, lvl) => (rank > 0 ? rank * 2 + lvl : 0);
  // ---------- группы оружия ----------
  // Выбор группы оружия особенностью класса (Player Core, ORC; тексты — classes.json): Fighter Weapon Mastery (5 ур.) —
  // мастер в простом, воинском и безоружном оружии выбранной группы, эксперт в продвинутом; Weapon Legend (13 ур.) —
  // легенда в простом, воинском и безоружном оружии выбранной группы, мастер в продвинутом. Выбор хранится в d.choices[key].
  const GROUP_PICK = {
    fighter: [
      { key: 'wmGroup', level: 5, feat: 'Fighter Weapon Mastery', rank: 3, adv: 2 },
      { key: 'wlGroup', level: 13, feat: 'Weapon Legend', rank: 4, adv: 3 },
    ],
  };
  const groupPicks = (L, d) => {
    const c = by(L, 'classes', d.cls);
    return c ? (GROUP_PICK[c.id] || []).filter(p => (c.features || []).some(f => f.name === p.feat)) : [];
  };
  // группы оружия из библиотеки (у доспехов свои группы — они не берутся)
  const weaponGroups = L => [...new Set((L.equipment || []).filter(x => x.type === 'weapon' && x.group).map(x => x.group))].sort();
  // ранг владения ударом: ранг категории и повышение по выбранной группе
  function groupRank(L, d, R, cat, group) {
    let r = (R && R[cat]) || 0;
    if (!group || !L) return r;
    for (const p of groupPicks(L, d))
      if (
        (Number(d.level) || 1) >= p.level &&
        (d.choices || {})[p.key] === group &&
        ['simple', 'martial', 'unarmed', 'advanced'].includes(cat)
      )
        r = Math.max(r, cat === 'advanced' ? p.adv : p.rank);
    return r;
  }
  // Требования черты (текст из данных). at — уровень, на котором берется черта (из слота «класс-уровень»):
  // ранги, характеристики, особенности класса и уже взятые черты считаются на этом уровне, а не на текущем.
  // Без уровня (бонусные черты) — текущий уровень. Ответ: bad — не выполнено (по данным листа это видно точно),
  // self — «проверь сам» (понятно, о чем речь, но в листе этого нет: муза, орден, божество, спутник и т. п.),
  // unk — текст не разобран. self и unk — мягкие пометки: персонажа они не останавливают.
  // Разбирается: ранг навыка, восприятия, спасброска, оружия, доспеха и знаний; порог характеристики («Strength +2»);
  // название черты; наследие; особенность класса; зрение народа; заклинания класса; фокус; число стоек; черта линии;
  // «класс с ОЗ не больше N»; списки через «or» и «and».
  // только слоты плана (категории SLN без bonus): у «bonus-<uid>» после дефиса случайный id, а не уровень
  const slotLv = k => {
    const m = /^(ancestry|class|skill|general)-(\d+)$/.exec(String(k));
    return m && Number(m[2]) > 0 ? Number(m[2]) : null;
  };
  const PRE_RANK = { trained: 1, expert: 2, master: 3, legendary: 4 },
    PRE_AB = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' },
    // слова требования → ключ владения из ranks()
    PRE_PROF = {
      perception: 'perception',
      fortitude: 'fortitude',
      'fortitude saves': 'fortitude',
      reflex: 'reflex',
      'reflex saves': 'reflex',
      will: 'will',
      'will saves': 'will',
      'simple weapons': 'simple',
      'martial weapons': 'martial',
      'all martial weapons': 'martial',
      'advanced weapons': 'advanced',
      'unarmed attacks': 'unarmed',
      'light armor': 'light',
      'medium armor': 'medium',
      'heavy armor': 'heavy',
    },
    // то, чего в листе нет: выбор подкласса, вера, спутники, врожденные заклинания, особые чувства и обстоятельства
    PRE_SELF =
      /\b(muse|order|instinct|racket|methodology|causes?|mystery|doctrine|patron|bloodline|font|edge|deity|religion|philosophy|worship|holy|unholy|familiar|companions?|pet|bonded animal|spells?|languages|years old|died|immune|speed|unarmed attack|lineage feat|sneak attack|precise strike|scent|vision|darkvision)\b/;
  // тройная логика: true — выполнено, false — нет, 'self' — проверь сам, null — не разобрано
  const preAnd = v => (v.includes(false) ? false : v.includes(null) ? null : v.includes('self') ? 'self' : true),
    preOr = v => (v.includes(true) ? true : v.includes(null) ? null : v.includes('self') ? 'self' : false),
    preKey = s =>
      String(s || '')
        .toLowerCase()
        .replace(/\s*\([^)]*\)$/, '')
        .trim();
  function preChk(L, d, pre, at, self) {
    const out = { bad: [], unk: [], self: [] };
    if (!pre) return out;
    const lv = at && at < (d.level || 1) ? at : d.level || 1,
      dl = lv === d.level ? d : { ...d, level: lv },
      R = ranks(L, dl),
      sk = R.sk,
      cls = by(L, 'classes', d.cls),
      anc = by(L, 'ancestries', d.anc),
      all = L.feats || [],
      myF = Object.entries(d.feats || {})
        .filter(([k]) => k !== self && (slotLv(k) || 0) <= lv)
        .map(([, id]) => all.find(x => x.id === id))
        .filter(Boolean)
        .concat(bgFeats(L, d).map(x => x.f || { name: x.name })),
      mine = myF.map(f => f.name.toLowerCase()),
      // знания: от предыстории — обучен, свои — с рангом
      lores = bgLore(L, d)
        .map(n => ({ name: n, rank: 1 }))
        .concat((d.lore || []).map(l => ({ name: l.name, rank: Number(l.rank) || 1 }))),
      loreKey = s =>
        String(s || '')
          .toLowerCase()
          .replace(/\s*lore$|^знания:?\s*/g, '')
          .trim(),
      // особенность класса: «Debilitating Strikes» в данных и «debilitating strike» в требовании — одно и то же
      cfKey = s => preKey(s).replace(/s$/, ''),
      clsFeat = t => {
        const k = cfKey(t),
          own = cls && (cls.features || []).find(f => cfKey(f.name) === k);
        if (own) return own.level <= lv;
        return (L.classes || []).some(c => (c.features || []).some(f => cfKey(f.name) === k)) ? 'self' : undefined;
      },
      rankOf = t => {
        if (t in SK) return sk[t] || 0;
        if (PRE_PROF[t]) return R[PRE_PROF[t]] || 0;
        if (t === 'at least one skill') return Math.max(0, ...Object.values(sk));
        if (t === 'at least one saving throw') return Math.max(R.fortitude, R.reflex, R.will);
        if (t === 'any kind of weapon') return Math.max(R.simple, R.martial, R.advanced);
        if (t === 'lore') return Math.max(0, ...lores.map(l => l.rank));
        if (/ lore$/.test(t)) {
          // свое знание может быть записано по-русски: сверяем и с переводом из ru.json
          const en = t.replace(/\b[a-z]/g, c => c.toUpperCase()),
            f = lores.filter(l => [t, loreRu(en), loreRu(en.replace(/ Lore$/, ''))].some(n => loreKey(l.name) === loreKey(n)));
          return f.length ? Math.max(...f.map(l => l.rank)) : null;
        }
        return null;
      },
      // «trained in Arcana, Nature, or Religion», «expert in Acrobatics and Deception», «legendary Stealth»
      rankExpr = t => {
        const m = /^(trained|expert|master|legendary) (?:in |at |with )?(.+)$/.exec(t);
        if (!m) return undefined;
        let dep = false;
        const rest = m[2].replace(/,?\s*depending on .+$/, () => ((dep = true), '')),
          r = preAnd(
            rest.split(/,?\s+and\s+/).map(part => {
              const again = /^(trained|expert|master|legendary) /.test(part) ? rankExpr(part) : undefined;
              if (again !== undefined) return again;
              return preOr(
                part
                  .replace(/^either /, '')
                  .split(/\s*,\s*(?:or\s+)?|\s+or\s+/)
                  .filter(Boolean)
                  .map(x => {
                    const v = rankOf(x.trim());
                    return v === null ? null : v >= PRE_RANK[m[1]];
                  })
              );
            })
          );
        // «…depending on bloodline»: какой именно навык нужен, по листу не видно
        return dep && r === true ? 'self' : r;
      },
      one = t0 => {
        const t = t0.replace(/ (?:skill feat|feat|reaction)$/, ''),
          base = preKey(t),
          par = (/\(([^)]*)\)$/.exec(t) || [])[1];
        let m;
        // название черты; «Counterspell» закрывает и «Counterspell (Prepared)»
        if (all.some(x => x.name.toLowerCase() === t || preKey(x.name) === t))
          return mine.some(n => n === t || preKey(n) === t) || clsFeat(t) === true;
        // «Iruxi Armaments (Claws)»: черта видна, ее вариант — нет; «Opening Stance (Fighter)» — уточнение класса
        if (par && all.some(x => x.name.toLowerCase() === base)) {
          if (!mine.includes(base)) return false;
          return (L.classes || []).some(c => c.name.toLowerCase() === par) ? true : 'self';
        }
        const her = (L.heritages || []).find(h => h.name.toLowerCase() === t.replace(/ heritage$/, ''));
        if (her) return d.her === her.id;
        if ((m = /^(strength|dexterity|constitution|intelligence|wisdom|charisma) \+(\d+)$/.exec(t)))
          return (attrs(L, dl).m[PRE_AB[m[1]]] || 0) >= Number(m[2]);
        const cf = clsFeat(t);
        if (cf !== undefined) return cf;
        const rk = rankExpr(t);
        if (rk !== undefined && rk !== null) return rk;
        if ((m = /^class granting no more hit points per level than (\d+) \+ your constitution modifier$/.exec(t)))
          return cls ? cls.hp <= Number(m[1]) : null;
        if (t === 'low-light vision' || t === 'darkvision') return anc && anc.vision === t.replace(' ', '-') ? true : 'self';
        if (/^(ability to cast spells from spell slots|able to cast spells|spellcasting class feature)$/.test(t))
          return cls && cls.spellcasting ? true : 'self';
        if (t === 'focus pool') return (d.focus || {}).max > 0 ? true : 'self';
        if ((m = /^at least (one|two) stances?(?: feats?)?$/.exec(t)))
          return myF.filter(f => (f.traits || []).includes('stance')).length >= (m[1] === 'two' ? 2 : 1);
        if ((m = /^any (\w+) lineage(?: feat)?$/.exec(t)))
          return myF.some(f => (f.traits || []).includes('lineage') && (f.traits || []).includes(m[1]));
        return undefined;
      },
      atom = raw => {
        const t = raw.replace(/\.$/, '').trim();
        let r = one(t);
        if (r === undefined && /\sor\s/.test(t))
          r = preOr(
            t.split(/\s+or\s+/).map(x => {
              const v = one(x.trim());
              return v === undefined ? null : v;
            })
          );
        return r === undefined ? null : r;
      },
      put = (seg, r) => {
        if (r === null && PRE_SELF.test(seg.toLowerCase())) r = 'self';
        if (r === false) out.bad.push(seg);
        else if (r === 'self') out.self.push(seg);
        else if (r === null) out.unk.push(seg);
      };
    String(pre)
      .split(';')
      .map(x => x.trim())
      .filter(Boolean)
      .forEach(cl => {
        const low = cl.toLowerCase().replace(/\.$/, ''),
          isFeat = all.some(x => x.name.toLowerCase() === low),
          rk = isFeat ? undefined : rankExpr(low);
        if (rk !== undefined && rk !== null) return put(cl, rk);
        // запятая в скобках — часть пояснения, а не список
        const items = cl
            .split(/,(?![^(]*\))/)
            .map(x => x.trim())
            .filter(Boolean),
          isOr = items.some(x => /^or\s/i.test(x)),
          vals = items.map(x => atom(x.toLowerCase().replace(/^(?:or|and)\s+/, '')));
        if (isOr || items.length < 2) put(cl, preOr(vals));
        else items.forEach((x, i) => put(x, vals[i]));
      });
    return out;
  }
  // ---------- типизированные модификаторы ----------
  function total(mods) {
    const on = mods.filter(m => m.on !== false),
      typed = {},
      out = [];
    let sum = 0;
    for (const m of on) {
      if (['status', 'circumstance', 'item'].includes(m.type)) {
        const t = (typed[m.type] = typed[m.type] || { b: null, p: null });
        if (m.v > 0 && (!t.b || m.v > t.b.v)) t.b = m;
        if (m.v < 0 && (!t.p || m.v < t.p.v)) t.p = m;
      } else {
        sum += m.v;
        out.push(m);
      }
    }
    Object.values(typed).forEach(t => {
      if (t.b) {
        sum += t.b.v;
        out.push(t.b);
      }
      if (t.p) {
        sum += t.p.v;
        out.push(t.p);
      }
    });
    mods.forEach(m => (m.applied = out.includes(m)));
    return sum;
  }
  // модификаторы от состояний для статистики с метками sel
  function condMods(d, sel) {
    return [
      ...(typeof Conds !== 'undefined' ? Conds.pf2(d) : [])
        .filter(m => m.sel.some(s => sel.includes(s)))
        .map(m => ({ label: m.label, type: m.type, v: m.v, cond: true })),
      ...(d.buffs || [])
        .filter(b => b.on !== false && Number(b.v) && sel.includes(b.sel || 'all'))
        .map(b => ({ label: b.name || 'Свой бонус', type: b.type || 'untyped', v: Number(b.v), cond: true })),
    ];
  }
  function calc(S, d) {
    const L = S.lib || {},
      lv = d.level || 1,
      A = attrs(L, d),
      M = A.m,
      R = ranks(L, d),
      c = by(L, 'classes', d.cls),
      an = by(L, 'ancestries', d.anc);
    // перегруз по массивности (Player Core, «Bulk»: больше 5 + модификатор Силы — Перегружен: Неуклюж 1 и скорость −10 фт.): состояние ставится само
    // и снимается само; поставленное вручную не трогается (флаг auto только у автоматического)
    {
      const b0 = (d.equip || [])
          .filter(e => Inv.carried(d.equip, e))
          .reduce((s, e) => s + (e.bulk === 'L' || e.bulk === 0.1 ? 0.1 : Number(e.bulk) || 0) * Inv.qty(e), 0),
        over = Math.floor(b0 + 1e-9) > 5 + M.str,
        cur = (d.conds || []).find(x => x.id === 'encumbered');
      if (over && !cur) (d.conds = d.conds || []).push({ id: 'encumbered', n: 0, rounds: 0, auto: true });
      else if (!over && cur && cur.auto) d.conds = d.conds.filter(x => x !== cur);
    }
    const stat = (name, base, attr, rank, sel, extra = []) => {
      const mods = [
        { label: ABN[attr] || attr, type: 'attribute', v: M[attr] || 0 },
        { label: RANK[rank] || 'Не обучен', type: 'proficiency', v: prof(rank, lv) },
        ...extra,
        ...condMods(d, sel),
      ];
      return { name, mods, v: base + total(mods), rank };
    };
    const resilMod = (a, n) => (n ? [{ label: `Руна устойчивости (${a.name}) +${n}`, type: 'item', v: n }] : []);
    const onMe = e => e.worn && !Inv.inBox(d.equip, e) && Inv.carried(d.equip, e),
      armor = (d.equip || []).find(e => e.type === 'armor' && onMe(e)),
      shield = (d.equip || []).find(e => e.type === 'shield' && onMe(e));
    const aCat = armor ? armor.cat : 'unarmored',
      dexCap = armor && armor.dexCap != null ? Number(armor.dexCap) : 99,
      strOk = armor && armor.str != null ? M.str >= Number(armor.str) : true;
    const acMods = [
      { label: 'Ловкость' + (dexCap < 99 ? ` (предел ${dexCap})` : ''), type: 'attribute', v: Math.min(M.dex, dexCap) },
      {
        label:
          RANK[R[aCat] || 0] +
          ' (' +
          ({ unarmored: 'без доспеха', light: 'легкий', medium: 'средний', heavy: 'тяжелый' }[aCat] || aCat) +
          ')',
        type: 'proficiency',
        v: prof(R[aCat] || 0, lv),
      },
    ];
    const pot = armor ? Math.max(0, Math.min(3, Number(armor.potency) || 0)) : 0,
      resil = armor ? Math.max(0, Math.min(3, Number(armor.resilient) || 0)) : 0;
    // бонус предмета к КД — броня и руна потенции одного предмета складываются (Player Core, «Armor Potency»)
    if (armor) acMods.push({ label: armor.name + (pot ? ` (руна потенции +${pot})` : ''), type: 'item', v: (Number(armor.ac) || 0) + pot });
    if (shield && d.shieldUp) acMods.push({ label: 'Поднятый щит', type: 'circumstance', v: Number(shield.ac) || 0 });
    const AC = { name: 'КД', mods: [...acMods, ...condMods(d, ['all', 'dc', 'ac', 'dex'])] };
    AC.v = 10 + total(AC.mods);
    const saves = {
      fortitude: stat('Стойкость', 0, 'con', R.fortitude, ['all', 'check', 'save', 'fortitude', 'con'], resilMod(armor, resil)),
      reflex: stat('Реакция', 0, 'dex', R.reflex, ['all', 'check', 'save', 'reflex', 'dex'], resilMod(armor, resil)),
      will: stat('Воля', 0, 'wis', R.will, ['all', 'check', 'save', 'will', 'wis'], resilMod(armor, resil)),
    };
    const per = stat('Восприятие', 0, 'wis', R.perception, ['all', 'check', 'perception', 'wis']);
    const chk = armor && !strOk ? Number(armor.check) || 0 : 0;
    const skills = Object.entries(SK).map(([k, [n, a]]) => ({
      id: k,
      ...stat(
        n,
        0,
        a,
        R.sk[k],
        ['all', 'check', 'skill', k, a],
        chk && ['str', 'dex'].includes(a) && !(armor.traits || []).includes('flexible')
          ? [{ label: 'Штраф доспеха', type: 'untyped', v: chk }]
          : []
      ),
      attr: a,
    }));
    // знания от предыстории даются сами (обучен); свое знание с тем же названием только повышает ранг
    const own = d.lore || [],
      same = (a, b) =>
        String(a || '')
          .trim()
          .toLowerCase() ===
        String(b || '')
          .trim()
          .toLowerCase(),
      lore = [
        ...bgLore(L, d).map((n, i) => {
          const o = own.find(l => same(l.name, n) || same(l.name, loreRu(n)));
          return {
            id: 'lorebg' + i,
            lore: true,
            src: 'от предыстории',
            en: n,
            ...stat(loreRu(n), 0, 'int', Math.max(1, Number(o && o.rank) || 1), ['all', 'check', 'skill', 'lore', 'int']),
            attr: 'int',
          };
        }),
        ...own
          .map((l, i) => [l, i])
          .filter(([l]) => !bgLore(L, d).some(n => same(l.name, n) || same(l.name, loreRu(n))))
          .map(([l, i]) => ({
            id: 'lore' + i,
            lore: true,
            src: 'свой выбор',
            ...stat(l.name || 'Знания', 0, 'int', Number(l.rank) || 1, ['all', 'check', 'skill', 'lore', 'int']),
            attr: 'int',
          })),
      ];
    const key = (d.boosts || {}).cls || (c ? c.key[0] : 'str');
    const classDC = stat('КС класса', 10, key, R.classdc, ['all', 'dc', 'classdc', key]);
    const sAttr = spellAttr(c, key),
      spAtk = stat('Атака заклинанием', 0, sAttr, R.spell, ['all', 'check', 'attack', 'spell', sAttr]),
      spDC = stat('КС заклинаний', 10, sAttr, R.spell, ['all', 'dc', 'spell', sAttr]);
    const drained = typeof Conds !== 'undefined' ? (Conds.has(d, 'drained') || {}).n || 0 : 0;
    const hpMax = Math.max(1, (an ? an.hp : 0) + ((c ? c.hp : 0) + M.con) * lv - drained * lv);
    let speed = an ? Number(an.speed) : 25;
    if (armor && armor.speedP) speed += Math.min(0, Number(armor.speedP) + (strOk ? 5 : 0));
    if (typeof Conds !== 'undefined' && Conds.has(d, 'encumbered')) speed -= 10;
    speed = Math.max(5, speed);
    const bulk = (d.equip || [])
      .filter(e => Inv.carried(d.equip, e))
      .reduce((s, e) => s + (e.bulk === 'L' || e.bulk === 0.1 ? 0.1 : Number(e.bulk) || 0) * Inv.qty(e), 0);
    return {
      lv,
      M,
      A,
      R,
      AC,
      saves,
      per,
      init: per,
      skills,
      lore,
      classDC,
      spAtk,
      spDC,
      hpMax,
      speed,
      bulk: Math.floor(bulk + 1e-9),
      encAt: 5 + M.str,
      maxBulk: 10 + M.str,
      key,
      c,
      an,
      armor,
      shield,
      chkPen: chk,
    };
  }
  // удары: кулак + оружие в руках
  function strikes(S, d, C = calc(S, d)) {
    const lv = C.lv,
      out = [],
      EQ = (S.lib && S.lib.equipment) || [];
    const mk = (name, cat, traits, dice, die, dtype, range, item = 0, striking = 0, group = '') => {
      const fin = traits.includes('finesse'),
        ranged = !!range,
        a = ranged ? 'dex' : fin && C.M.dex > C.M.str ? 'dex' : 'str',
        agile = traits.includes('agile'),
        rk = groupRank(S.lib, d, C.R, cat, group);
      const mods = [
        { label: ABN[a], type: 'attribute', v: C.M[a] },
        { label: RANK[rk], type: 'proficiency', v: prof(rk, lv) },
        ...(item ? [{ label: 'Руна мощи', type: 'item', v: item }] : []),
        ...condMods(d, ['all', 'check', 'attack', a, ranged ? 'ranged' : 'melee']),
      ];
      const hit = total(mods),
        strD = ranged
          ? traits.some(t => /^thrown(-\d+)?$/.test(t))
            ? C.M.str
            : traits.includes('propulsive')
              ? Math.floor(Math.max(0, C.M.str) / 2) + Math.min(0, C.M.str)
              : 0
          : C.M.str;
      const enf = !ranged && typeof Conds !== 'undefined' ? -((Conds.has(d, 'enfeebled') || {}).n || 0) : 0,
        mod = strD + enf;
      const st = {
        name,
        cat,
        traits,
        mods,
        hit,
        map: agile ? [0, -4, -8] : [0, -5, -10],
        dice,
        die,
        mod,
        dmg: `${dice}${die}${mod ? sg(mod) : ''}`,
        dtype,
        range,
        striking,
      };
      st.crit = critExpr(st);
      return st;
    };
    // кулак — группа Brawling (Player Core, таблица безоружных атак; в данных так же у Handwraps of Mighty Blows)
    out.push(mk('Кулак', 'unarmed', ['agile', 'finesse', 'nonlethal', 'unarmed'], 1, 'd4', 'дробящий', null, 0, 0, 'brawling'));
    (d.equip || [])
      .filter(e => e.type === 'weapon' && e.worn !== false)
      .forEach(e => {
        const stk = Math.max(0, Math.min(3, Number(e.striking) || 0)),
          args = [
            e.cat || 'simple',
            e.traits || [],
            ((e.dmg || {}).dice || 1) + stk, // Striking: +1 кость; Greater — +2; Major — +3
            (e.dmg || {}).die || 'd4',
            dtRu((e.dmg || {}).damageType) || '',
          ],
          grp = e.group || (EQ.find(x => x.id === e.id) || {}).group || '';
        out.push(mk(e.name, ...args, e.range, Number(e.potency) || 0, stk, grp));
        // метательное оружие ближнего боя (признак «thrown-10»): отдельная строка броска с шагом дистанции из признака
        const th = !e.range && (e.traits || []).map(t => /^thrown-(\d+)$/.exec(t)).find(Boolean);
        if (th) out.push({ ...mk(e.name + ' — метнуть', ...args, Number(th[1]), Number(e.potency) || 0, stk, grp), thrown: true });
      });
    return out;
  }
  // Критический урон (Player Core, ORC): весь урон удваивается. Признак «deadly-dX»: при крите еще одна кость dX (не удваивается).
  // С рунами: у «смертоносного» 2 кости при «большем разящем ударе» (greater striking), 3 — при «высшем» (major).
  // Признак «fatal-dX»: при крите кость оружия становится dX и добавляется еще одна кость dX.
  const deadlyN = a => ((a.striking || 0) >= 3 ? 3 : (a.striking || 0) >= 2 ? 2 : 1);
  function critExpr(a) {
    const tr = a.traits || [],
      fat = tr.map(t => /^fatal-(d\d+)$/.exec(t)).find(Boolean),
      dea = tr.map(t => /^deadly-(d\d+)$/.exec(t)).find(Boolean),
      die = fat ? fat[1] : a.die;
    let s = `(${a.dice}${die}${a.mod ? sg(a.mod) : ''})*2`;
    if (fat) s += `+1${fat[1]}`;
    if (dea) s += `+${deadlyN(a)}${dea[1]}`;
    return s;
  }
  // разбор крита словами — для подсказки на кнопке
  function critNote(a) {
    const tr = a.traits || [],
      fat = tr.map(t => /^fatal-(d\d+)$/.exec(t)).find(Boolean),
      dea = tr.map(t => /^deadly-(d\d+)$/.exec(t)).find(Boolean);
    return [
      'Критический урон: весь урон ×2',
      fat ? `фатальное: кость становится к${fat[1].slice(1)} и еще +1к${fat[1].slice(1)}` : '',
      dea ? `смертоносное: +${deadlyN(a)}к${dea[1].slice(1)} после удвоения` : '',
    ]
      .filter(Boolean)
      .join('; ');
  }
  // ---------- слоты плана развития ----------
  function plan(L, d) {
    const c = by(L, 'classes', d.cls);
    if (!c) return [];
    const o = [];
    for (let lv = 1; lv <= 20; lv++) {
      const row = { lv, slots: [], feats: c.features.filter(f => f.level === lv).map(f => f.name) };
      if (c.levels.ancestry.includes(lv)) row.slots.push(['ancestry', lv]);
      if (c.levels.class.includes(lv)) row.slots.push(['class', lv]);
      if (c.levels.skill.includes(lv)) row.slots.push(['skill', lv]);
      if (c.levels.general.includes(lv)) row.slots.push(['general', lv]);
      if (c.levels.skillInc.includes(lv)) row.inc = true;
      if ([5, 10, 15, 20].includes(lv)) row.boost = true;
      o.push(row);
    }
    return o;
  }
  const SLN = { ancestry: 'Черта народа', class: 'Черта класса', skill: 'Черта навыка', general: 'Общая черта', bonus: 'Доп. черта' };
  function featPool(L, d, cat, lv) {
    const anc = d.anc,
      her = by(L, 'heritages', d.her),
      cls = d.cls;
    return (L.feats || []).filter(
      f =>
        f.lvl <= lv &&
        f.rar === 'common' &&
        (cat === 'ancestry'
          ? f.cat === 'ancestry' && (f.traits.includes(anc) || (her && !her.anc && f.traits.includes(her.id)))
          : cat === 'class'
            ? (f.cat === 'class' && f.traits.includes(cls)) || f.cat === 'archetype'
            : cat === 'skill'
              ? f.cat === 'skill'
              : f.cat === 'general' || f.cat === 'skill')
    );
  }
  function validate(S, d, c) {
    const out = [],
      add = (ok, step, text) => out.push({ ok, step, text }),
      L = S.lib || {};
    if (!S.lib) return [{ ok: true, step: 'done', text: 'Загрузка правил…' }];
    add(!!(c.name || '').trim(), 'class', 'У персонажа есть имя');
    add(!!d.cls, 'class', 'Выбран класс');
    add(!!d.anc, 'origin', 'Выбран народ');
    add(!!d.her, 'origin', 'Выбрано наследие');
    add(!!d.bg, 'bg', 'Выбрана предыстория');
    const an = by(L, 'ancestries', d.anc),
      b = d.boosts;
    if (an) {
      const need = b.alt ? 2 : an.boosts.filter(o => o.length > 1).length;
      add((b.anc || []).filter(Boolean).length === need, 'abil', `Повышения народа: ${(b.anc || []).filter(Boolean).length} из ${need}`);
    }
    if (d.bg) add((b.bg || []).filter(Boolean).length === 2, 'abil', 'Повышения предыстории: 2');
    if (d.cls) add(!!b.cls, 'abil', 'Ключевая характеристика класса');
    [
      [1, 'l1'],
      [5, 'l5'],
      [10, 'l10'],
      [15, 'l15'],
      [20, 'l20'],
    ].forEach(([lv, k]) => {
      if (d.level >= lv) add((b[k] || []).length === 4, 'abil', `Свободные повышения ${lv} уровня: ${(b[k] || []).length} из 4`);
    });
    const cl = by(L, 'classes', d.cls);
    if (cl) {
      const A = attrs(L, d),
        need = cl.addSkills + Math.max(0, A.m.int);
      const n = freePicks(L, d).length;
      add(
        n === need,
        'skills',
        `Навыки на выбор: выбрано ${n} из ${need}${n > need ? ` — лишних ${n - need}, сними отметки` : n < need ? ` — осталось выбрать ${need - n}` : ''}`
      );
      (cl.choices || []).forEach(ch =>
        add(!!d.choices[ch.flag], 'skills', 'Навык класса: ' + ch.options.map(o => (SK[o] || [o])[0]).join(' или '))
      );
      const bf = bgFeats(L, d).filter(x => !x.f);
      if (bf.length) add(true, 'bg', `Черта предыстории «${bf.map(x => x.name).join(', ')}» без описания`);
      {
        const R0 = {};
        const base = ranks(L, { ...d, inc: {} }).sk;
        Object.assign(R0, base);
        Object.entries(d.inc || {})
          .filter(([lv]) => Number(lv) <= d.level)
          .sort((a, b) => a[0] - b[0])
          .forEach(([lv, k]) => {
            if (!(k in R0)) return;
            R0[k]++;
            const cap = Number(lv) >= 15 ? 4 : Number(lv) >= 7 ? 3 : 2;
            if (R0[k] > cap)
              add(false, 'feats', `${(SK[k] || [k])[0]} на ${lv} уровне: выше ${RANK[cap]} нельзя (мастер с 7, легенда с 15 уровня)`);
          });
      }
      // требования черт: проверяются те, что записаны однозначно («trained in Athletics», название другой черты)
      Object.entries(d.feats || {}).forEach(([k, id]) => {
        const f = (L.feats || []).find(x => x.id === id),
          r = f && preChk(L, d, f.pre, slotLv(k), k);
        if (r && r.bad.length) add(false, 'feats', `Черта «${f.name}»: не выполнено требование — ${r.bad.join('; ')}`);
      });
      plan(L, d)
        .filter(r => r.lv <= d.level)
        .forEach(r => {
          r.slots.forEach(([cat, lv]) => add(!!d.feats[cat + '-' + lv], 'feats', `${SLN[cat]} ${lv} уровня`));
          if (r.inc) add(!!(d.inc || {})[r.lv], 'feats', `Повышение навыка ${r.lv} уровня`);
        });
    }
    return out;
  }
  const values = (S, c) => {
    const C = calc(S, c.data);
    const o = {
      Уровень: C.lv,
      КД: C.AC.v,
      'ОЗ макс.': C.hpMax,
      Восприятие: C.per.v,
      Стойкость: C.saves.fortitude.v,
      Реакция: C.saves.reflex.v,
      Воля: C.saves.will.v,
      'КС класса': C.classDC.v,
      Скорость: C.speed,
    };
    AB.forEach(a => (o[ABR[a]] = C.M[a]));
    return o;
  };

  // ---------- окно броска: модификаторы с переключателями, свой модификатор с типом, удача/неудача, КС ----------
  function rollDialog(title, mods, opt = {}) {
    // постоянные эффекты по тегам (корзина модификаторов): подходящие к броску входят в окно как модификаторы без типа
    const fx = opt.tags ? Basket.fx(opt.tags).list.map(x => ({ label: 'Эффект: ' + x.name, type: 'untyped', v: Number(x.v) || 0 })) : [];
    const st = {
      mods: [...mods, ...fx].map(m => ({ ...m, on: m.on !== false })),
      adv: 0,
      dc: opt.dc ?? '',
      ex: { v: '', type: 'circumstance' },
    };
    const box = G$.Rules.modal(`<h2>${esc(title)}</h2><div class="pr-d"></div>`);
    const draw = () => {
      const t = total(st.mods);
      $('.pr-d', box).innerHTML = HTM`<table class="g-sk pr-m"><tr><th>Модификатор</th><th>Тип</th><th></th><th></th></tr>${st.mods
        .map(
          (m, i) =>
            HTM`<tr class="${m.applied ? '' : 'off'}"><td>${esc(m.label)}</td><td class="muted">${
              {
                attribute: 'характеристика',
                proficiency: 'мастерство',
                item: 'предмет',
                status: 'статус',
                circumstance: 'обстоятельство',
                untyped: 'без типа',
              }[m.type] || m.type
            }</td>\
              <td>${sg(m.v)}</td><td><label class="chk"><input type="checkbox" data-prm="${i}"${m.on ? ' checked' : ''}><span>\
              </span></label></td></tr>`
        )
        .join('')}\
        </table>
      \
        <p class="muted small">Бонусы и штрафы одного типа не складываются: берется лучший бонус и худший штраф. Неучтенные показаны бледнее.</p>
      <div class="row gap">\
        <input type="number" data-prx="v" placeholder="±" style="width:5rem" value="${st.ex.v}"><select data-prx="type">${[
          'circumstance',
          'status',
          'item',
          'untyped',
        ]
          .map(
            k =>
              `<option value="${k}"${st.ex.type === k ? ' selected' : ''}>${
                { circumstance: 'обстоятельство', status: 'статус', item: 'предмет', untyped: 'без типа' }[k]
              }</option>`
          )
          .join('')}\
        </select>\
        <button type="button" class="btn ghost sm" data-pradd="1">${icon('plus')}Добавить</button></div>
      <div class="row gap">${[
        [1, 'Удача (лучший из двух)'],
        [0, 'Обычный'],
        [-1, 'Неудача (худший из двух)'],
      ]
        .map(
          ([k, n]) =>
            HTM`<label class="chk"><input type="radio" name="pradv" data-pradv="${k}"${st.adv === k ? ' checked' : ''}><span>${n}</span>\
              </label>`
        )
        .join('')}\
        </div>
      \
        <div class="row gap">\
        <label class="f">КС (необязательно)<input type="number" data-prdc="1" value="${st.dc}" style="width:6rem"></label>\
        <span class="sp"></span><button type="button" class="btn" data-prgo="1">${icon('dice')}Бросить d20 ${sg(t)}</button>\
        </div>`;
    };
    box.onchange = e => {
      const t = e.target;
      if (t.dataset.prm) {
        st.mods[t.dataset.prm].on = t.checked;
        return draw();
      }
      if (t.dataset.pradv) {
        st.adv = Number(t.dataset.pradv);
        return draw();
      }
      if (t.dataset.prdc) st.dc = t.value;
      if (t.dataset.prx) st.ex[t.dataset.prx] = t.value;
    };
    box.oninput = e => {
      const t = e.target;
      if (t.dataset.prdc) st.dc = t.value;
      if (t.dataset.prx) st.ex[t.dataset.prx] = t.value;
    };
    box.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.pradd) {
        const v = Number(st.ex.v);
        if (v) st.mods.push({ label: 'Свой', type: st.ex.type, v, on: true });
        st.ex.v = '';
        return draw();
      }
      if (b.dataset.prgo) {
        const t = total(st.mods);
        $('#mdl').remove();
        rollAny({
          kind: 'd20',
          title,
          mod: t,
          adv: st.adv,
          dc: st.dc === '' ? undefined : Number(st.dc),
          system: 'pf2',
          ...(opt.dmg ? { dmg: opt.dmg, dmgTitle: opt.dmgTitle } : {}),
          detail: st.mods
            .filter(m => m.applied && m.v)
            .map(m => `${m.label} ${sg(m.v)}`)
            .join(', '),
        });
        if (opt.crit) critBtn(opt);
      }
    };
    draw();
  }
  // кнопка «Урон крита» в итоге удара: при «Критическом успехе» вместо обычного урона; без КС — рядом с обычным
  function critBtn(opt) {
    const box = $('#dTotal');
    if (!box) return;
    const v = ($('.verdict', box) || {}).textContent || '',
      crit = /^[^А-Яа-яЁё]*Критический успех/.test(v),
      fail = /провал/i.test(v);
    if (fail || (v && !crit)) return;
    if (crit) box.querySelectorAll('[data-rolldmg]').forEach(x => x.remove());
    box.insertAdjacentHTML(
      'beforeend',
      HTM`<button type="button" class="btn ghost sm" data-p2dmg="${esc(opt.crit)}" data-p2dmgt="${esc('Критический урон: ' + (opt.dmgTitle || ''))}" \
        data-tip="${esc(opt.critNote || '')}">${icon('dice')}Урон крита ${esc(opt.crit)}</button>`
    );
  }

  // ---------- мастер создания ----------
  const STEPS = [
    // класс и народ — на одном шаге «Концепция» (вкладки «Класс | Народ»)
    ['class', 'Концепция'],
    ['bg', 'Предыстория'],
    ['abil', 'Характеристики'],
    ['skills', 'Навыки'],
    ['feats', 'Черты и развитие'],
    ['spells', 'Заклинания'],
    ['equip', 'Снаряжение'],
    ['done', 'Итог'],
  ];
  const wst = { q: '', slot: null, cat: '', otab: 'class' };
  const priceTxt = p =>
    Object.entries(p || {})
      .map(([k, v]) => `${v} ${{ pp: 'пм', gp: 'зм', sp: 'см', cp: 'мм' }[k]}`)
      .join(' ') || '—';
  function addItem(L, d, id, q) {
    const x = L.equipment.find(y => y.id === id);
    if (!x) return;
    const o = clone(x);
    delete o.desc;
    o.uid = uid();
    o.qty = q || 1;
    o.worn = wearIfFree(d, o);
    (d.equip = d.equip || []).push(o);
  }
  // оружие — сразу в руки; доспех и щит надеваются, если такого еще нет на персонаже (как в D&D)
  const wearIfFree = (d, o) =>
    o.type === 'weapon' || (['armor', 'shield'].includes(o.type) && !(d.equip || []).some(e => e.type === o.type && e.worn));
  // ---------- ОЗ: урон и лечение с «при смерти» и «ранен» ----------
  // Условия из данных (conditions.json): урон при «при смерти» +1 (+2 от крита); при потере «при смерти» — «ранен» +1;
  // получая «при смерти» с «ранен», значение растет на «ранен»; смерть при «при смерти» 4 минус «обречен».
  // Падение до 0 ОЗ: «при смерти» 1, от критического удара 2 (Player Core, ORC).
  function hpChange(S, d, n, opt = {}) {
    const K = calc(S, d),
      hp = (d.hp = d.hp || { lost: 0, temp: 0 }),
      was = K.hpMax - (hp.lost || 0),
      msg = [],
      CD = typeof Conds !== 'undefined' ? Conds : null;
    n = Number(n) || 0;
    if (n > 0) {
      let dmg = n;
      const tk = Math.min(hp.temp || 0, dmg);
      hp.temp = (hp.temp || 0) - tk;
      dmg -= tk;
      if (tk) msg.push(`временные ОЗ поглотили ${tk}`);
      hp.lost = Math.min(K.hpMax, (hp.lost || 0) + dmg);
      if (dmg > 0 && K.hpMax - hp.lost === 0) {
        const add = opt.crit ? 2 : 1;
        if (d.dying > 0) {
          d.dying += add;
          msg.push(`урон при смерти: «при смерти» +${add}`);
        } else {
          d.dying = add + (d.wounded || 0);
          msg.push(`0 ОЗ: «при смерти» ${d.dying}${d.wounded ? ` (с учетом «ранен» ${d.wounded})` : ''}`);
        }
        const doom = CD ? (CD.has(d, 'doomed') || {}).n || 0 : 0,
          dead = Math.max(1, 4 - doom);
        if (d.dying >= dead) {
          d.dying = Math.min(4, d.dying);
          d.dead = true;
          msg.push(`«при смерти» ${dead}${doom ? ` (4 минус «обречен» ${doom})` : ''}: персонаж погибает`);
        }
        if (CD && !CD.has(d, 'unconscious')) CD.add('pf2e', d, 'unconscious');
      }
    } else if (n < 0) {
      hp.lost = Math.max(0, (hp.lost || 0) + n);
      if (was === 0 && K.hpMax - hp.lost > 0) {
        if (d.dying > 0) {
          d.dying = 0;
          d.wounded = Math.min(3, (d.wounded || 0) + 1);
          msg.push(`очнулся: «при смерти» снято, «ранен» ${d.wounded}`);
        }
        d.dead = false;
        if (CD && CD.has(d, 'unconscious')) {
          CD.remove(d, 'unconscious');
          msg.push('«без сознания» снято');
        }
      }
    }
    return msg;
  }
  // ---------- ночной отдых ----------
  // ОЗ: модификатор Телосложения (не меньше 1) × уровень; ежедневная подготовка: ячейки и фокус; «утомлен» снимается;
  // «обескровлен» и «обречен» −1 (текст «обречен» в данных). «Ранен» снимается, если ОЗ полные после отдыха
  // или ранам помогли «Лечением ран» (текст «ранен» в данных).
  function rest(S, d, opt = {}) {
    const K = calc(S, d),
      hp = (d.hp = d.hp || { lost: 0, temp: 0 }),
      out = [],
      CD = typeof Conds !== 'undefined' ? Conds : null,
      before = hp.lost || 0;
    const heal = Math.max(1, K.M.con) * K.lv;
    if (before) {
      hpChange(S, d, -heal);
      out.push(`ОЗ +${before - (hp.lost || 0)} (ТЕЛ ${Math.max(1, K.M.con)} × уровень ${K.lv})`);
    } else out.push('ОЗ уже полные');
    if (Object.values(d.slotsUsed || {}).some(Number)) out.push('ячейки заклинаний восстановлены');
    d.slotsUsed = {};
    if ((d.focus || {}).used) out.push('очки фокуса восстановлены');
    if (d.focus) d.focus.used = 0;
    if (CD) {
      if (CD.has(d, 'fatigued')) {
        CD.remove(d, 'fatigued');
        out.push('«утомлен» снято');
      }
      ['drained', 'doomed'].forEach(id => {
        const x = CD.has(d, id);
        if (!x) return;
        x.n = (x.n || 1) - 1;
        if (!x.n) CD.remove(d, id);
        out.push(`«${id === 'drained' ? 'обескровлен' : 'обречен'}» −1`);
      });
    }
    if (d.wounded && (opt.treated || !hp.lost)) {
      out.push(`«ранен» ${d.wounded} снято (${opt.treated ? 'лечение ран' : 'ОЗ полные после отдыха'})`);
      d.wounded = 0;
    }
    return out;
  }
  // повышение уровня: просто +1 и переход к плану
  function levelUp(c, S, save) {
    const d = c.data;
    if (d.level >= 20) return toast('Уже 20 уровень');
    d.level++;
    if (G$.XpLevel) G$.XpLevel.spend(S, c); // 1000 опыта за уровень, лишнее остается
    save();
    toast(`Уровень ${d.level}: выбери черты и повышения в плане развития`);
    const st = document.querySelector('#topAct [data-tab="wizard"]');
    G$.state.step = 'feats';
    if (st) st.click();
  }
  return {
    cached: () => LAST,
    ru1,
    trait,
    traitsHTML,
    featRu,
    bgRu,
    herRu,
    ancDesc,
    herDesc,
    loreRu,
    dtRu,
    catRu,
    isCaster,
    focusList,
    spellAttr,
    bgFeats,
    bgLore,
    skillSrc,
    freePicks,
    critExpr,
    critNote,
    hpChange,
    rest,
    wearIfFree,
    AB,
    ABR,
    ABN,
    SK,
    RANK,
    RK1,
    ru,
    TRAD,
    TRN,
    lib,
    blank,
    attrs,
    ranks,
    saveChoices,
    groupPicks,
    groupRank,
    weaponGroups,
    calc,
    strikes,
    plan,
    total,
    validate,
    values,
    levelUp,
    rollDialog,
    sg,
    priceTxt,
    featPool,
    SLN,
    explain: () => [],
    tip: () => '',
    SIZE,
    STEPS,
    takeItem: addItem,
    by,
    preChk,
    wst,
  };
})();
// --- общий интерфейс систем (см. systems.js): полоски токена, книга для компендиума, «взять», деньги ---
PF2.bars = (S, d) => {
  const K = PF2.calc(S, d);
  return [{ v: K.hpMax - ((d.hp || {}).lost || 0), max: K.hpMax, color: '#ef4a5f' }];
};
PF2.money = {
  unit: 'ЗМ',
  price: it => {
    const p = it.price || {};
    return Math.round(((p.pp || 0) * 10 + (p.gp || 0) + (p.sp || 0) / 10 + (p.cp || 0) / 100) * 100) / 100;
  },
  wallet: d => G$.Shop.coinsTxt(d),
  pay: (d, cost) => G$.Shop.coinsPay(d, cost),
};
PF2.take = (S, c, e) => {
  if (!e.raw) return false;
  const d = c.data;
  if (e.type === 'spell') {
    d.spells = d.spells || [];
    if (!d.spells.includes(e.raw.id)) d.spells.push(e.raw.id);
  } else if (e.type === 'item') {
    const o = clone(e.raw);
    delete o.desc;
    o.uid = uid();
    o.qty = 1;
    o.worn = PF2.wearIfFree(d, o);
    (d.equip = d.equip || []).push(o);
  } else if (e.raw.cat) {
    d.feats = d.feats || {};
    d.feats['bonus-' + uid()] = e.raw.id;
  }
  return true;
};
PF2.book = S => {
  const L = S.lib || {},
    o = [],
    P = { packId: 'book', packName: 'PF2e (ORC)', book: true },
    pr = PF2.priceTxt;
  (L.feats || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'feature',
      name: `${t.name} (черта ${t.lvl})`,
      text: [
        HTM`${
          { ancestry: 'Народ', class: 'Класс', skill: 'Навык', general: 'Общая', archetype: 'Архетип' }[t.cat] || t.cat
        } · ${t.traits.join(', ')} \
          · ${t.src}`,
        t.pre ? 'Требования: ' + t.pre : '',
        t.desc,
      ]
        .filter(Boolean)
        .join('\n'),
      raw: t,
    })
  );
  (L.spells || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'spell',
      name: t.name,
      text: [
        `${t.cantrip ? 'Чары' : t.rank + ' ранг'} · ${t.trad.map(x => PF2.TRN[x] || x).join(', ')} · ${t.traits.join(', ')}`,
        `Время: ${t.time || '—'}; дистанция: ${t.range || '—'}${t.target ? '; цели: ' + t.target : ''}${t.dur ? '; длительность: ' + t.dur : ''}`,
        t.desc,
      ].join('\n'),
      raw: t,
    })
  );
  (L.equipment || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'item',
      cats: [t.type, ...(['weapon', 'armor'].includes(t.type) && t.cat ? [t.cat] : [])].filter(Boolean),
      name: t.name,
      sub: [
        pr(t.price),
        t.lvl ? t.lvl + ' ур.' : '',
        t.type === 'weapon' && t.dmg ? `${t.dmg.dice}${t.dmg.die}` : '',
        t.type === 'armor' ? 'КД +' + t.ac : '',
      ]
        .filter(Boolean)
        .join(' · '),
      props: [
        ['Категория', [t.type, ['weapon', 'armor'].includes(t.type) ? t.cat : ''].filter(Boolean).join(' | ')],
        ['Уровень', String(t.lvl ?? '')],
        ['Цена', pr(t.price)],
        ['Массивность', t.bulk === 0.1 ? 'L' : String(t.bulk ?? '')],
        ['Признаки', (t.traits || []).join(', ')],
        ['Редкость', t.rar && t.rar !== 'common' ? t.rar : ''],
        ['Урон', t.type === 'weapon' && t.dmg ? `${t.dmg.dice}${t.dmg.die} ${t.dmg.damageType}` : ''],
        ['Группа', t.group || ''],
        ['Дистанция', t.range ? t.range + ' фт.' : ''],
        ['Перезарядка', t.reload != null && t.reload !== '' ? String(t.reload) : ''],
        ['Бонус КД', ['armor', 'shield'].includes(t.type) && t.ac != null ? '+' + t.ac : ''],
        ['Предел Ловкости', t.type === 'armor' && t.dexCap != null ? '+' + t.dexCap : ''],
        ['Штраф проверок', t.type === 'armor' && t.check ? String(t.check) : ''],
        ['Штраф скорости', t.type === 'armor' && t.speedP ? t.speedP + ' фт.' : ''],
        ['Требуется Сила', t.type === 'armor' && t.str != null ? '+' + t.str : ''],
        ['Твердость и ОЗ щита', t.type === 'shield' ? `${t.hardness ?? ''} / ${t.hp ?? ''}` : ''],
      ],
      text: t.desc || '',
      raw: t,
    })
  );
  (L.conditions || []).forEach(t =>
    o.push({ ...P, id: t.id, ref: 'pf2/' + t.id, type: 'rule', name: t.name + ' (состояние)', text: t.desc, tr: t })
  );
  (L.classes || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'rule',
      name: PF2.ru(t.id, t.name) + ' (класс)',
      text: t.desc + '\n' + t.features.map(f => f.level + ': ' + f.name).join('; '),
      tr: t,
    })
  );
  (L.ancestries || []).forEach(t =>
    o.push({ ...P, id: t.id, ref: 'pf2/' + t.id, type: 'race', name: PF2.ru(t.id, t.name), text: PF2.ancDesc(t), tr: t })
  );
  (L.heritages || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'race',
      name: (PF2.herRu(t) || t.name) + ' (наследие)',
      text: PF2.herDesc(t),
      raw: t,
    })
  );
  (L.backgrounds || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'rule',
      name: t.name + ' (предыстория)',
      props: [
        ['Навыки', (t.skills || []).map(s => (PF2.SK[s] || [s])[0]).join(', ')],
        ['Знания', (t.lore || []).join(', ')],
        ['Черта', (t.feat || []).join(', ')],
      ],
      text: t.desc || '',
      raw: t,
    })
  );
  return o;
};
PF2.checks = (S, d) => {
  const K = PF2.calc(S, d);
  return [
    { name: 'Стойкость', kind: 'pf2', v: K.saves.fortitude.v },
    { name: 'Реакция', kind: 'pf2', v: K.saves.reflex.v },
    { name: 'Воля', kind: 'pf2', v: K.saves.will.v },
    { name: 'Восприятие', kind: 'pf2', v: K.per.v },
    ...(K.skills || []).map(x => ({ name: x.name, kind: 'pf2', v: x.v })),
  ];
};
PF2.addItem = (S, c, it) => {
  (c.data.equip = c.data.equip || []).push({
    uid: uid(),
    id: 'loot-' + uid(),
    name: it.name,
    type: 'equipment',
    qty: it.qty || 1,
    bulk: 0,
    lvl: 0,
    traits: [],
    price: it.price ? { gp: it.price } : {},
  });
};
// быстрый лист (боковая панель): возвращает разметку; кнопки обрабатывает quick.js по data-атрибутам
PF2.quick = (S, c, head) => {
  const D = c.data,
    K = PF2.calc(S, D),
    cur = K.hpMax - ((D.hp || {}).lost || 0),
    R = (t, k, v) => `<button type="button" data-qp="${esc(k)}" data-tip="${esc(t)}"><span>${esc(t)}</span><b>${PF2.sg(v)}</b></button>`;
  return (
    head +
    HTM`<div class="q-body"><div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b><span>КД ${K.AC.v}</span>\
      </div>
        <h4>ОЗ</h4><div class="q-tr"><span>ОЗ</span><span class="stepper"><button type="button" data-qdhp="1">−</button>\
      <b>${cur}</b><small>/ ${K.hpMax}</small><button type="button" data-qdhp="-1">+</button></span></div>
        <h4>Проверки</h4>\
      <div class="q-sk">${R('Восприятие', 'per', K.per.v)}${R('Стойкость', 'save:fortitude', K.saves.fortitude.v)}${R('Реакция', 'save:reflex', K.saves.reflex.v)}\
      ${R('Воля', 'save:will', K.saves.will.v)}</div>
        \
      <h4>Навыки</h4>\
      <div class="q-sk">${
        K.skills
          .filter(x => x.rank)
          .map(x => R(x.name, 'sk:' + x.id, x.v))
          .join('') || '<span class="muted">Нет</span>'
      }</div>
        <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`
  );
};
PF2.quickClick = (S, c, b) => {
  if (b.dataset.qp) {
    const K = PF2.calc(S, c.data),
      k = b.dataset.qp,
      st = k === 'per' ? K.per : k.startsWith('save:') ? K.saves[k.slice(5)] : K.skills.find(x => x.id === k.slice(3));
    PF2.rollDialog(`${c.name}: ${st.name}`, st.mods, { tags: ['chk'] });
    return 1;
  }
  if (b.dataset.qdhp) {
    const msg = PF2.hpChange(S, c.data, Number(b.dataset.qdhp));
    if (msg.length) toast(msg.join('; '));
    return true;
  }
  return false;
};
PF2.strikeList = (S, d) =>
  PF2.strikes(S, d).map(a => ({
    name: a.name,
    kind: 'pf2',
    hit: a.hit,
    dmg: String(a.dmg || '').replace(/\s+/g, ''),
    type: a.dtype || '',
    ranged: !!a.range,
    // признак «длинное»: достает на клетку дальше (нужно для фланга по карте)
    reach: (a.traits || []).includes('reach'),
    map: a.map,
  }));
PF2.defOf = (S, d) => {
  const K = PF2.calc(S, d);
  return { ac: K.AC.v, hp: K.hpMax - ((d.hp || {}).lost || 0), hpMax: K.hpMax };
};
// урон (n > 0) и лечение (n < 0) со стола: временные ОЗ, «при смерти», «ранен»
PF2.hurt = (S, d, n, opt) => {
  const msg = PF2.hpChange(S, d, n, opt);
  if (msg.length) toast(msg.join('; '));
};
// Кнопки урона в итоге броска удара PF2. Общий обработчик [data-rolldmg] в util-dice.js понимает только d6 (GURPS),
// поэтому для бросков PF2 урон перехватывается раньше (фаза захвата) и бросается как есть.
document.addEventListener(
  'click',
  e => {
    const b = e.target.closest && e.target.closest('[data-p2dmg],[data-rolldmg]');
    if (!b) return;
    const cur = Dice.cur || null;
    if (b.dataset.p2dmg) {
      e.stopPropagation();
      return rollAny({ kind: 'expr', title: b.dataset.p2dmgt || 'Урон', expr: b.dataset.p2dmg });
    }
    if (b.closest('#dTotal') && cur && cur.spec && cur.spec.system === 'pf2' && cur.spec.dmg) {
      e.stopPropagation();
      rollAny({ kind: 'expr', title: 'Урон: ' + (cur.spec.dmgTitle || cur.title), expr: cur.spec.dmg });
    }
  },
  true
);

export { PF2 };
