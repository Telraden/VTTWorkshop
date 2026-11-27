import { G$, reg } from './reg.js';
import { HTM, $, Basket, Inv, clone, esc, icon, rollAny, toast, uid } from './util.js';
import { Conds } from './conds.js';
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
  };
  const ru = (id, en) => (RU[id] ? `${RU[id]}${en ? ` (${en})` : ''}` : en || id);
  const TRAD = {
      bard: 'occult',
      cleric: 'divine',
      druid: 'primal',
      oracle: 'divine',
      wizard: 'arcane',
      sorcerer: 'arcane',
      witch: 'arcane',
    },
    TRN = { arcane: 'Арканная', divine: 'Божественная', occult: 'Оккультная', primal: 'Природная' };
  const SIZE = { tiny: 'Крошечный', sm: 'Маленький', med: 'Средний', lg: 'Большой' };
  const LIBS = ['ancestries', 'heritages', 'backgrounds', 'classes', 'feats', 'spells', 'equipment', 'conditions'];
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
      const trained = { ...c.attacks, ...c.defenses };
      c.prog
        .filter(p => p.level <= d.level)
        .forEach(p => {
          if (p.t === 'choice-save') {
            const s = (d.saveChoice || [])[0] || 'fortitude';
            r[s] = Math.max(r[s], p.rank);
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
  // Требования черты (текст из данных). Разбираются только однозначные части: ранг навыка и название другой черты;
  // остальное остается на проверку игроку и ведущему. at — уровень, на котором берется черта (из слота «класс-уровень»):
  // ранг навыка и уже взятые черты считаются на этом уровне, а не на текущем. Без уровня (бонусные черты) — текущий уровень.
  // только слоты плана (категории SLN без bonus): у «bonus-<uid>» после дефиса случайный id, а не уровень
  const slotLv = k => {
    const m = /^(ancestry|class|skill|general)-(\d+)$/.exec(String(k));
    return m && Number(m[2]) > 0 ? Number(m[2]) : null;
  };
  function preChk(L, d, pre, at, self) {
    const out = { bad: [], unk: [] };
    if (!pre) return out;
    const lv = at && at < (d.level || 1) ? at : d.level || 1,
      sk = ranks(L, lv === d.level ? d : { ...d, level: lv }).sk,
      mine = Object.entries(d.feats || {})
        .filter(([k]) => k !== self && (slotLv(k) || 0) <= lv)
        .map(([, id]) => (((L.feats || []).find(x => x.id === id) || {}).name || '').toLowerCase()),
      NEED = { trained: 1, expert: 2, master: 3, legendary: 4 };
    String(pre)
      .split(/[;,]/)
      .map(x => x.trim())
      .filter(Boolean)
      .forEach(seg => {
        const low = seg.toLowerCase(),
          m = low.match(/^(trained|expert|master|legendary) in (.+)$/);
        if (m) {
          const keys = m[2].split(/\s+or\s+/).map(x => x.trim());
          if (keys.every(k => k in SK)) {
            if (!keys.some(k => (sk[k] || 0) >= NEED[m[1]])) out.bad.push(seg);
            return;
          }
        } else if ((L.feats || []).some(x => x.name.toLowerCase() === low)) {
          if (!mine.includes(low)) out.bad.push(seg);
          return;
        }
        out.unk.push(seg);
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
    const stat = (name, base, attr, rank, sel, extra = []) => {
      const mods = [
        { label: ABN[attr] || attr, type: 'attribute', v: M[attr] || 0 },
        { label: RANK[rank] || 'Не обучен', type: 'proficiency', v: prof(rank, lv) },
        ...extra,
        ...condMods(d, sel),
      ];
      return { name, mods, v: base + total(mods), rank };
    };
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
    if (armor) acMods.push({ label: armor.name, type: 'item', v: Number(armor.ac) || 0 });
    if (shield && d.shieldUp) acMods.push({ label: 'Поднятый щит', type: 'circumstance', v: Number(shield.ac) || 0 });
    const AC = { name: 'КД', mods: [...acMods, ...condMods(d, ['all', 'dc', 'ac', 'dex'])] };
    AC.v = 10 + total(AC.mods);
    const saves = {
      fortitude: stat('Стойкость', 0, 'con', R.fortitude, ['all', 'check', 'save', 'fortitude', 'con']),
      reflex: stat('Реакция', 0, 'dex', R.reflex, ['all', 'check', 'save', 'reflex', 'dex']),
      will: stat('Воля', 0, 'wis', R.will, ['all', 'check', 'save', 'will', 'wis']),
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
    const lore = (d.lore || []).map((l, i) => ({
      id: 'lore' + i,
      lore: true,
      ...stat(l.name || 'Знания', 0, 'int', Number(l.rank) || 1, ['all', 'check', 'skill', 'lore', 'int']),
      attr: 'int',
    }));
    const key = (d.boosts || {}).cls || (c ? c.key[0] : 'str');
    const classDC = stat('КС класса', 10, key, R.classdc, ['all', 'dc', 'classdc', key]);
    const sAttr = TRAD[d.cls] ? key : key,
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
      .reduce((s, e) => s + (e.bulk === 'L' || e.bulk === 0.1 ? 0.1 : Number(e.bulk) || 0) * (e.qty || 1), 0);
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
      out = [];
    const mk = (name, cat, traits, dice, die, dtype, range, item = 0) => {
      const fin = traits.includes('finesse'),
        ranged = !!range,
        a = ranged ? 'dex' : fin && C.M.dex > C.M.str ? 'dex' : 'str',
        agile = traits.includes('agile');
      const mods = [
        { label: ABN[a], type: 'attribute', v: C.M[a] },
        { label: RANK[C.R[cat] || 0], type: 'proficiency', v: prof(C.R[cat] || 0, lv) },
        ...(item ? [{ label: 'Руна мощи', type: 'item', v: item }] : []),
        ...condMods(d, ['all', 'check', 'attack', a, ranged ? 'ranged' : 'melee']),
      ];
      const hit = total(mods),
        strD = ranged
          ? traits.includes('thrown')
            ? C.M.str
            : traits.includes('propulsive')
              ? Math.floor(Math.max(0, C.M.str) / 2) + Math.min(0, C.M.str)
              : 0
          : C.M.str;
      const enf = !ranged && typeof Conds !== 'undefined' ? -((Conds.has(d, 'enfeebled') || {}).n || 0) : 0;
      return {
        name,
        cat,
        traits,
        mods,
        hit,
        map: agile ? [0, -4, -8] : [0, -5, -10],
        dmg: `${dice}${die}${strD + enf ? sg(strD + enf) : ''}`,
        dtype,
        range,
      };
    };
    out.push(mk('Кулак', 'unarmed', ['agile', 'finesse', 'nonlethal', 'unarmed'], 1, 'd4', 'дробящий', null));
    (d.equip || [])
      .filter(e => e.type === 'weapon' && e.worn !== false)
      .forEach(e =>
        out.push(
          mk(
            e.name,
            e.cat || 'simple',
            e.traits || [],
            (e.dmg || {}).dice || 1,
            (e.dmg || {}).die || 'd4',
            { slashing: 'рубящий', piercing: 'колющий', bludgeoning: 'дробящий' }[(e.dmg || {}).damageType] ||
              (e.dmg || {}).damageType ||
              '',
            e.range,
            Number(e.potency) || 0
          )
        )
      );
    return out;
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
      add((d.skills || []).length >= need, 'skills', `Навыки на выбор: ${(d.skills || []).length} из ${need}`);
      (cl.choices || []).forEach(ch =>
        add(!!d.choices[ch.flag], 'skills', 'Выбор класса: ' + ch.options.map(o => (SK[o] || [o])[0]).join(' или '))
      );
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
        <p class="muted small">Бонусы и штрафы одного типа (статус, обстоятельство, предмет) не складываются: берется лучший бонус и худший штраф. Невошедшие \
        — бледнее.</p>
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
          detail: st.mods
            .filter(m => m.applied && m.v)
            .map(m => `${m.label} ${sg(m.v)}`)
            .join(', '),
        });
      }
    };
    draw();
  }

  // ---------- мастер создания ----------
  const STEPS = [
    ['class', 'Класс'],
    ['origin', 'Народ'],
    ['bg', 'Предыстория'],
    ['abil', 'Характеристики'],
    ['skills', 'Навыки'],
    ['feats', 'Черты и развитие'],
    ['spells', 'Заклинания'],
    ['equip', 'Снаряжение'],
    ['done', 'Итог'],
  ];
  const wst = { q: '', slot: null, cat: '' };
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
    o.worn = x.type === 'weapon' ? true : false;
    (d.equip = d.equip || []).push(o);
  }
  // повышение уровня: просто +1 и переход к плану
  function levelUp(c, S, save) {
    const d = c.data;
    if (d.level >= 20) return toast('Уже 20 уровень');
    d.level++;
    save();
    toast(`Уровень ${d.level}: выбери черты и повышения в плане развития`);
    const st = document.querySelector('#topAct [data-tab="wizard"]');
    G$.state.step = 'feats';
    if (st) st.click();
  }
  return {
    cached: () => LAST,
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
    o.worn = o.type === 'weapon';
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
    o.push({ ...P, id: t.id, ref: 'pf2/' + t.id, type: 'rule', name: t.name + ' (состояние)', text: t.desc })
  );
  (L.classes || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'pf2/' + t.id,
      type: 'rule',
      name: PF2.ru(t.id, t.name) + ' (класс)',
      text: t.desc + '\n' + t.features.map(f => f.level + ': ' + f.name).join('; '),
    })
  );
  (L.ancestries || []).forEach(t => o.push({ ...P, id: t.id, ref: 'pf2/' + t.id, type: 'race', name: PF2.ru(t.id, t.name), text: t.desc }));
  (L.heritages || []).forEach(t =>
    o.push({ ...P, id: t.id, ref: 'pf2/' + t.id, type: 'race', name: t.name + ' (наследие)', text: t.desc || '', raw: t })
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
    R = (t, k, v) => `<button type="button" data-qp="${esc(k)}" title="${esc(t)}"><span>${esc(t)}</span><b>${PF2.sg(v)}</b></button>`;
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
    const D = c.data,
      hp = (D.hp = D.hp || { lost: 0, temp: 0 }),
      K = PF2.calc(S, D);
    hp.lost = Math.max(0, Math.min(K.hpMax, (hp.lost || 0) + Number(b.dataset.qdhp)));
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
PF2.hurt = (S, d, n) => {
  const K = PF2.calc(S, d),
    hp = (d.hp = d.hp || { lost: 0, temp: 0 });
  hp.lost = Math.max(0, Math.min(K.hpMax, (hp.lost || 0) + n));
};

export { PF2 };
