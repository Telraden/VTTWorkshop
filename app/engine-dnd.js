import { G$, reg } from './reg.js';
import { HTM, $, Inv, clone, esc, icon, toast, uid } from './util.js';
import { Conds } from './conds.js';
import { DndX } from './dnd-extra.js';
import { loadTr } from './tr-view.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ DND: () => DND });
// Движок D&D 5.5e (SRD 5.2, CC BY 4.0; данные 5e-database, MIT): классы, мультикласс, виды, предыстории,
// характеристики, навыки, спасброски, КД, атаки, заклинания и ячейки, повышение уровня с отменой.
// VTT Workshop © Sardor Isakhodjaev
const DND = (() => {
  const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'],
    ABR = { str: 'СИЛ', dex: 'ЛОВ', con: 'ТЕЛ', int: 'ИНТ', wis: 'МДР', cha: 'ХАР' };
  const ABN = { str: 'Сила', dex: 'Ловкость', con: 'Телосложение', int: 'Интеллект', wis: 'Мудрость', cha: 'Харизма' };
  const RU = {
    acrobatics: 'Акробатика',
    'animal-handling': 'Уход за животными',
    arcana: 'Магия',
    athletics: 'Атлетика',
    deception: 'Обман',
    history: 'История',
    insight: 'Проницательность',
    intimidation: 'Запугивание',
    investigation: 'Анализ',
    medicine: 'Медицина',
    nature: 'Природа',
    perception: 'Внимательность',
    performance: 'Выступление',
    persuasion: 'Убеждение',
    religion: 'Религия',
    'sleight-of-hand': 'Ловкость рук',
    stealth: 'Скрытность',
    survival: 'Выживание',
    barbarian: 'Варвар',
    bard: 'Бард',
    cleric: 'Жрец',
    druid: 'Друид',
    fighter: 'Воин',
    monk: 'Монах',
    paladin: 'Паладин',
    ranger: 'Следопыт',
    rogue: 'Плут',
    sorcerer: 'Чародей',
    warlock: 'Колдун',
    wizard: 'Волшебник',
    dragonborn: 'Драконорожденный',
    dwarf: 'Дварф',
    elf: 'Эльф',
    gnome: 'Гном',
    goliath: 'Голиаф',
    halfling: 'Полурослик',
    human: 'Человек',
    orc: 'Орк',
    tiefling: 'Тифлинг',
    acolyte: 'Прислужник',
    criminal: 'Преступник',
    sage: 'Мудрец',
    soldier: 'Солдат',
  };
  const ru = (id, en) => (RU[id] ? `${RU[id]}${en ? ` (${en})` : ''}` : en || id);
  // Русские названия записей библиотеки (lib/names.json: перевод D&D 2024 с dndvault.ru, собран tools/dnd-ru-names.js).
  // kind: spells, feats, backgrounds, magic; для предмета персонажа — itemKind(e). Перевод дается, только если имя записи
  // совпадает с библиотечным (предмет, переименованный игроком, остается как есть). Данные персонажа, связи по имени и
  // выгрузка в Foundry работают с английским именем; русское — только для показа и поиска.
  const ruOf = (S, kind, x) => {
    const L = (S && S.lib) || (LAST && LAST.lib) || {},
      N = (L.names || {})[kind];
    if (!x) return '';
    // нет в names.json — русское имя из файла перевода (lib/tr, ruName; обычный предмет — equipment)
    const k = kind || 'equipment',
      by = (L._by = L._by || {}),
      m = (by[k] = by[k] || new Map((L[k] || []).map(e => [e.id, e]))),
      rec = m.get(x.id),
      ru = (N && N[x.id]) || (rec && rec.ruName) || '',
      en = rec && rec.name;
    if (!ru) return '';
    return !x.name || !en || en === x.name ? ru : '';
  };
  // «Русское (English)» или английское имя, если перевода нет
  const nm = (S, kind, x) => {
    const en = (x && x.name) || '',
      r = ruOf(S, kind, x);
    return r ? `${r} (${en})` : en;
  };
  // магический предмет: флаг magic (лавка, компендиум) или редкость (взят в мастере без флага)
  const itemKind = e => (e && (e.magic || e.rarity) ? 'magic' : '');
  const nmItem = (S, e) => nm(S, itemKind(e), e);
  const FULL = ['bard', 'cleric', 'druid', 'sorcerer', 'wizard'],
    HALF = ['paladin', 'ranger'];
  const MC = [
    [],
    [2],
    [3],
    [4, 2],
    [4, 3],
    [4, 3, 2],
    [4, 3, 3],
    [4, 3, 3, 1],
    [4, 3, 3, 2],
    [4, 3, 3, 3, 1],
    [4, 3, 3, 3, 2],
    [4, 3, 3, 3, 2, 1],
    [4, 3, 3, 3, 2, 1],
    [4, 3, 3, 3, 2, 1, 1],
    [4, 3, 3, 3, 2, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 2, 1, 1],
  ];
  const PB_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 },
    ARRAY = [15, 14, 13, 12, 10, 8],
    SIZE_RU = { Medium: 'Средний', Small: 'Маленький', Large: 'Большой', Tiny: 'Крошечный' };
  // покупка характеристик (SRD 5.2.1, Point Cost): цена значений 8–15 по таблице; что вне таблицы — отдельным списком
  function pbSpent(base) {
    const out = AB.filter(a => !(Number((base || {})[a]) in PB_COST)),
      spent = AB.reduce((s, a) => s + (PB_COST[Number((base || {})[a])] ?? 0), 0);
    return {
      spent,
      out,
      ok: !out.length && spent <= 27,
      note: out.length ? 'вне таблицы: ' + out.map(a => ABR[a] + ' ' + base[a]).join(', ') : '',
    };
  }
  const LIBS = [
    'classes',
    'features',
    'species',
    'backgrounds',
    'feats',
    'spells',
    'equipment',
    'magic',
    'skills',
    'conditions',
    'mastery',
    'xp',
  ];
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
      for (const x of [...(L.equipment || []), ...(L.magic || [])]) if (!x.desc && D[x.id]) x.desc = D[x.id];
    } catch (e) {
      /* файла нет — описания только из данных */
    }
    try {
      L.names = await api.assetJson(`systems/${S.id}/lib/names.json`);
    } catch (e) {
      L.names = {};
    }
    // русские подписи терминов (типы урона, свойства и приемы оружия, школы, особенности классов) — свой перевод
    try {
      L.terms = await api.assetJson(`systems/${S.id}/lib/ru-terms.json`);
    } catch (e) {
      L.terms = {};
    }
    // переводы описаний (lib/tr/*.ru.json): ruName, ruDesc, ruHigher рядом с английскими полями; нет файлов — как было
    await loadTr(S.id, L);
    S.lib = L;
    LAST = S;
    return L;
  }
  const mod = s => Math.floor((s - 10) / 2),
    sg = n => (n >= 0 ? '+' : '') + n;
  // ---------- русские подписи терминов (lib/ru-terms.json); английское имя остается в подсказке ----------
  const TERMS = () => ((LAST && LAST.lib) || {}).terms || {};
  const tr = (kind, en) => (TERMS()[kind] || {})[en] || en || '';
  const dmgRu = t => tr('dmg', t),
    propRu = p => tr('props', p),
    propsRu = ps => (ps || []).map(propRu).join(', '),
    masteryRu = m => tr('mastery', m),
    schoolRu = s => tr('school', s),
    featRu = n => tr('features', n);
  // склонение: 1 минута, 2 минуты, 5 минут; родительный после «до»: до 1 минуты, до 10 минут
  const UNIT = {
    minute: ['минута', 'минуты', 'минут', 'минуты'],
    hour: ['час', 'часа', 'часов', 'часа'],
    day: ['день', 'дня', 'дней', 'дня'],
    round: ['раунд', 'раунда', 'раундов', 'раунда'],
    mile: ['миля', 'мили', 'миль', 'мили'],
  };
  const unitRu = (n, u, gen) => {
    const f = UNIT[u],
      a = n % 10,
      b = n % 100;
    if (gen) return a === 1 && b !== 11 ? f[3] : f[2];
    return a === 1 && b !== 11 ? f[0] : a >= 2 && a <= 4 && (b < 10 || b >= 20) ? f[1] : f[2];
  };
  const spanRu = (s, gen) =>
    String(s || '')
      .replace(/(\d+)[\s-]+(?:feet|foot)\b/gi, '$1 фт.')
      .replace(/(\d+)\s+(minute|hour|day|round|mile)s?\b/gi, (m, n, u) => `${n} ${unitRu(Number(n), u.toLowerCase(), gen)}`);
  function timeRu(t) {
    const s = String(t || ''),
      cond = /,\s*which/i.test(s),
      b = s.split(/,\s*which/i)[0].trim();
    if (/^Action \(.+\) or /i.test(b)) return spanRu('Действие или ' + b.replace(/^Action \(.+\) or\s*/i, '').replace(/\s*\(.+\)$/, ''));
    const r = /^Bonus Action$/i.test(b)
      ? 'Бонусное действие'
      : /^Action$/i.test(b)
        ? 'Действие'
        : /^Reaction$/i.test(b)
          ? 'Реакция'
          : spanRu(b);
    return r + (cond ? ' (при условии)' : '');
  }
  function rangeRu(t) {
    const b = String(t || '')
      .replace(/\s*Component:.*$/i, '')
      .trim();
    const W = { Self: 'на себя', Touch: 'касание', Sight: 'в пределах видимости', Unlimited: 'без ограничений', Special: 'особая' };
    return W[b] || spanRu(b);
  }
  function durRu(t) {
    const b = String(t || '').trim();
    if (/^Instantaneous$/i.test(b)) return 'мгновенно';
    if (/^Special$/i.test(b)) return 'особая';
    if (/^Until dispelled or triggered$/i.test(b)) return 'пока не рассеют или не сработает';
    if (/^Until dispelled$/i.test(b)) return 'пока не рассеют';
    const m = b.match(/^(Concentration\s+)?up to (.+)$/i);
    if (m) return (m[1] ? 'концентрация, ' : '') + 'до ' + spanRu(m[2], true);
    return spanRu(b);
  }
  function blank() {
    return {
      method: 'pointbuy',
      base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
      bg: '',
      bgAsi: {},
      species: '',
      sub: '',
      hist: [],
      subs: {},
      skills: [],
      spSkills: [],
      expertise: [],
      spells: [],
      equip: [],
      hp: { lost: 0, temp: 0 },
      hdUsed: 0,
      slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      death: { s: 0, f: 0 },
      insp: false,
      bgText: { traits: '', ideals: '', bonds: '', flaws: '' },
      xp: 0,
      feats: [],
    };
  }
  const cls = (L, id) => (L.classes || []).find(c => c.id === id);
  const levels = d => {
    const o = {};
    (d.hist || []).forEach(h => (o[h.cls] = (o[h.cls] || 0) + 1));
    return o;
  };
  function calc(S, d) {
    const L = S.lib || {},
      lv = levels(d),
      total = (d.hist || []).length || 0,
      pb = total ? Math.ceil(total / 4) + 1 : 2;
    const sc = {};
    AB.forEach(a => (sc[a] = (Number(d.base[a]) || 8) + (Number((d.bgAsi || {})[a]) || 0)));
    (d.hist || []).forEach(h => {
      if (h.asi) for (const [a, n] of Object.entries(h.asi)) sc[a] += Number(n) || 0;
    });
    AB.forEach(a => (sc[a] = Math.min(20, sc[a])));
    const M = Object.fromEntries(AB.map(a => [a, mod(sc[a])])),
      first = cls(L, (d.hist[0] || {}).cls);
    const saves = new Set(first ? first.saves : []);
    const bg = (L.backgrounds || []).find(b => b.id === d.bg),
      skP = new Set([...(d.skills || []), ...(d.spSkills || []), ...(d.skilledSkills || []), ...(bg ? bg.skills : [])]),
      exP = new Set(d.expertise || []);
    const skills = (L.skills || []).map(s => ({
      ...s,
      prof: skP.has(s.id),
      exp: exP.has(s.id),
      v: M[s.abil] + (exP.has(s.id) ? 2 * pb : skP.has(s.id) ? pb : 0),
    }));
    // ХП: первый уровень — максимум кости, дальше среднее или записанный бросок
    let hp = 0;
    (d.hist || []).forEach((h, i) => {
      const c = cls(L, h.cls);
      if (!c) return;
      hp += (i === 0 ? c.hd : Number(h.hp) || c.hd / 2 + 1) + M.con;
    });
    hp = Math.max(total, hp);
    // КД
    const eq = (d.equip || []).filter(e => e.equipped !== false && !Inv.inBox(d.equip, e) && Inv.carried(d.equip, e)),
      armor = eq.find(e => e.ac && !(e.cats || []).includes('shields')),
      shield = eq.some(e => (e.cats || []).includes('shields'));
    let ac = 10 + M.dex,
      acSrc = 'Без доспеха';
    if (armor) {
      const a = armor.ac;
      ac = a.base + (a.dex_bonus ? (a.max_bonus ? Math.min(M.dex, a.max_bonus) : M.dex) : 0);
      acSrc = armor.name;
    } else if (lv.barbarian) {
      ac = 10 + M.dex + M.con;
      acSrc = 'Защита без доспехов (варвар)';
    } else if (lv.monk && !shield) {
      ac = 10 + M.dex + M.wis;
      acSrc = 'Защита без доспехов (монах)';
    }
    // эффекты вида и черт (Стойкость дварфа, Защита, Стрельба, Дикий атакующий) и магические предметы (+N к КД и спасброскам, настройка)
    const carriedFn = e => Inv.carried(d.equip, e) && !Inv.inBox(d.equip, e),
      fxs = DndX.effects(L, d, { total, armor: !!armor }),
      mg = DndX.magic(L, d, null, carriedFn, { armor: !!armor, shield });
    // Robe of the Archmagi: базовый КД без доспеха 15 + ЛОВ; из нескольких способов счета КД берется лучший
    if (!armor && mg.base && mg.base + M.dex > ac) {
      ac = mg.base + M.dex;
      acSrc = 'Robe of the Archmagi';
    }
    if (shield) ac += 2;
    const pl = x => (x && /\+\s?(\d)\b/.test(x.name || '') ? Number(/\+\s?(\d)\b/.exec(x.name)[1]) : 0),
      armorPlus =
        (armor ? pl(armor) : 0) + (shield ? eq.filter(e => (e.cats || []).includes('shields')).reduce((n, e) => n + pl(e), 0) : 0);
    ac += fxs.acArmor + mg.ac + armorPlus;
    hp += fxs.hp;
    const cn = DndX.classNums(S, d, { lv, M });
    // требование Силы и помеха Скрытности у надетого доспеха (таблица доспехов SRD 5.2: без нужной Силы скорость −10 фт.)
    const aLib = armor ? (L.equipment || []).find(x => x.id === armor.id) || {} : {},
      aStr = armor ? Number(armor.str ?? aLib.str) || 0 : 0,
      strShort = aStr && sc.str < aStr ? aStr : 0,
      stealthDis = !!(armor && (armor.stealth ?? aLib.stealth));
    // заклинания
    const casters = Object.keys(lv)
      .map(id => cls(L, id))
      .filter(c => c && c.cast);
    let slots = Array(9).fill(0),
      pact = null;
    const single = Object.keys(lv).length === 1 ? cls(L, Object.keys(lv)[0]) : null;
    if (single && single.cast) {
      const row = single.levels[lv[single.id] - 1];
      const s = (row && row.sp && row.sp.slots) || [];
      if (single.id === 'warlock') pact = s;
      else slots = s.slice();
    } else {
      const cl = Object.entries(lv).reduce((n, [id, l]) => n + (FULL.includes(id) ? l : HALF.includes(id) ? Math.ceil(l / 2) : 0), 0);
      slots = Array(9)
        .fill(0)
        .map((_, i) => (MC[Math.min(20, cl)] || [])[i] || 0);
      if (lv.warlock) {
        const w = cls(L, 'warlock');
        pact = ((w.levels[lv.warlock - 1] || {}).sp || {}).slots || null;
      }
    }
    const cast = casters.map(c => {
      const r = c.levels[lv[c.id] - 1] || {};
      return {
        id: c.id,
        name: c.name,
        abil: c.cast,
        dc: 8 + pb + M[c.cast] + mg.dc,
        atk: pb + M[c.cast] + mg.spell,
        cantrips: (r.sp || {}).cantrips || 0,
        prepared: (r.sp || {}).prepared || 0,
      };
    });
    const sp = (L.species || []).find(x => x.id === d.species);
    const alert =
      (d.feats || []).some(f => f.id === 'alert') || (d.hist || []).some(h => h.feat === 'alert') || (bg && bg.feat === 'alert');
    const per = skills.find(s => s.id === 'perception');
    const out = {
      sc,
      M,
      pb,
      total,
      lv,
      saves,
      skills,
      hp,
      ac,
      acSrc,
      armorName: armor ? armor.name : '',
      strShort,
      stealthDis,
      init: M.dex + (alert ? pb : 0),
      speed: (() => {
        const f = typeof Conds !== 'undefined' ? Conds.fx('dnd2024', { conds: d.conds || [] }) : { speed: 0 };
        return f.speed0
          ? 0
          : Math.max(0, (Number(sp && sp.speed) || 30) + f.speed - (strShort ? 10 : 0) + (!armor && !shield ? cn.moveBonus : 0));
      })(),
      slots,
      pact,
      cast,
      passive: 10 + (per ? per.v : M.wis),
      size: (sp && sp.size) || 'Medium',
      profs: profList(L, d),
      svb: mg.save,
      mg,
      fx: fxs,
      cn,
    };
    out.res = DndX.resources(S, d, out);
    return out;
  }
  function profList(L, d) {
    const o = new Set();
    const f = cls(L, (d.hist[0] || {}).cls);
    if (f) f.profs.forEach(p => o.add(p));
    (d.hist || []).slice(1).forEach(h => {
      const c = cls(L, h.cls);
      if (c && c.multi && c.multi.proficiencies) c.multi.proficiencies.forEach(p => o.add(p.name));
    });
    return [...o];
  }
  // кубы урона вдвое при критическом попадании (SRD 5.2, Critical Hits: кости урона бросаются дважды, модификаторы — один раз)
  const critDice = base => String(base || '').replace(/(\d*)d(\d+)/g, (m, n, f) => `${2 * (Number(n) || 1)}d${f}`);
  const withMod = (base, m) => (base ? `${base}${m ? sg(m) : ''}` : String(m));
  // с какого броска d20 атака оружием — критическое попадание: особенности «… Critical» из данных подкласса
  // («Critical Hit on a roll of 19 or 20», «… 18-20»), иначе только 20
  function critAt(S, d) {
    let t = 20;
    features(S, d).forEach(f => {
      const m = /Critical\b/.test(f.name) && /Critical Hit on a roll of (\d+)/i.exec(f.desc || '');
      if (m) t = Math.min(t, Number(m[1]));
    });
    return t;
  }
  function attacks(S, d, C = calc(S, d)) {
    const L = S.lib || {},
      crit = S.lib ? critAt(S, d) : 20,
      um = Math.max(1, 1 + C.M.str);
    const cn = C.cn || {},
      fxs = C.fx || {},
      rage = !!d.rage && cn.rageDmg ? cn.rageDmg : 0;
    // Боевые искусства монаха: кость и Ловкость вместо Силы в безоружном ударе (SRD 5.2.1, Martial Arts)
    const ua = cn.dieMA && C.M.dex > C.M.str ? 'dex' : 'str',
      uDie = cn.dieMA ? `1d${cn.dieMA}` : '',
      umod = cn.dieMA ? C.M[ua] : um;
    const out = [
      {
        name: 'Безоружный удар',
        hit: C.M[ua] + C.pb,
        dmg: uDie ? withMod(uDie, C.M[ua]) : `${um + (ua === 'str' ? rage : 0)}`,
        base: uDie,
        mod: umod + (ua === 'str' ? rage : 0),
        crit,
        critDmg: uDie ? withMod(critDice(uDie), C.M[ua]) : `${um + (ua === 'str' ? rage : 0)}`,
        type: 'Bludgeoning',
        props: '',
        propsList: [],
        rage: !!(rage && ua === 'str'),
      },
    ];
    // Demon Armor (SRD 5.2.1): безоружный удар — 1d8 рубящего вместо обычного дробящего, +1 к атаке и урону.
    // У монаха остается кость Боевых искусств, если она больше: ее можно бросать вместо обычного урона (Martial Arts).
    const cu = (C.mg || {}).ua;
    if (cu) {
      const u = out[0],
        dieN = s => Number(String(s).split('d')[1]) || 0,
        die = uDie && dieN(uDie) > dieN(cu.die) ? uDie : cu.die,
        md = C.M[ua] + cu.plus + (ua === 'str' ? rage : 0);
      Object.assign(u, {
        hit: u.hit + cu.plus,
        dmg: withMod(die, md),
        base: die,
        mod: md,
        critDmg: withMod(critDice(die), md),
        type: cu.type,
        plus: cu.plus,
      });
    }
    let gen = { hit: (C.mg || {}).hit || 0, dmg: (C.mg || {}).dmg || 0 };
    const pr = C.profs.join(' ').toLowerCase();
    for (const e of (d.equip || []).filter(e => e.dmg && e.equipped !== false && !Inv.inBox(d.equip, e) && Inv.carried(d.equip, e))) {
      const fin = (e.props || []).includes('finesse'),
        rng = (e.cats || []).includes('ranged-weapons'),
        a = fin ? (C.M.dex > C.M.str ? 'dex' : 'str') : rng ? 'dex' : 'str';
      const prof =
        ((e.cats || []).includes('simple-weapons') && pr.includes('simple weapons')) ||
        ((e.cats || []).includes('martial-weapons') && pr.includes('martial weapons')) ||
        pr.includes(e.name.toLowerCase());
      const own = DndX.weaponBonus(L, e),
        gb = !own && (gen.hit || gen.dmg) ? { ...gen } : { hit: 0, dmg: 0 },
        plus = own || gb.hit,
        rg = rage && a === 'str' && !rng ? rage : 0;
      if (gb.hit || gb.dmg) gen = { hit: 0, dmg: 0 };
      const m = C.M[a],
        mdm = m + (own || gb.dmg) + rg,
        lib = (L.equipment || []).find(x => x.id === e.id) || {},
        // метательное оружие: дальность броска из данных (свойство Thrown, SRD 5.2); у старых записей — из библиотеки
        thr = (e.props || []).includes('thrown') && !rng ? e.thrown || lib.thrown || null : null;
      out.push({
        name: e.name,
        hit: m + (prof ? C.pb : 0) + plus + (rng ? fxs.rangedHit || 0 : 0),
        prof,
        dmg: withMod(e.dmg, mdm),
        base: e.dmg,
        mod: mdm,
        dmg2: e.dmg2 ? withMod(e.dmg2, mdm) : '',
        base2: e.dmg2 || '',
        crit,
        critDmg: withMod(critDice(e.dmg), mdm),
        plus: own || gb.hit || 0,
        rage: !!rg,
        sneak: cn.sneak && (fin || rng) ? cn.sneak : '',
        savage: !!fxs.savage,
        type: e.dt,
        props: (e.props || []).join(', '),
        propsList: e.props || [],
        mastery: e.mastery || '',
        ranged: rng,
        thrown: thr ? `${thr.normal}/${thr.long}` : '',
        range:
          e.range && e.range.long
            ? `${e.range.normal}/${e.range.long}`
            : thr
              ? `${thr.normal}/${thr.long}`
              : e.range && e.range.normal > 5
                ? String(e.range.normal)
                : '',
      });
    }
    return out;
  }
  // «Русское (English)» для особенности класса, если есть перевод
  const fRu = n => (featRu(n) !== n ? `${featRu(n)} (${n})` : '');
  // имя подкласса или подвида: «Русское (English)» из перевода (lib/tr), иначе английское
  const subRu = s => (s && s.ruName ? `${s.ruName} (${s.name})` : (s && s.name) || '');
  function features(S, d) {
    const L = S.lib,
      lv = levels(d),
      out = [];
    for (const [id, l] of Object.entries(lv)) {
      const c = cls(L, id);
      if (!c) continue;
      c.levels.slice(0, l).forEach(r =>
        r.f.forEach(f => {
          const x = L.features[f];
          if (x && !/ability-score-improvement$|-subclass$/.test(f))
            out.push({ src: ru(c.id) + ' ' + r.lvl, name: x.name, ru: fRu(x.name), desc: x.desc, ruDesc: x.ruDesc });
        })
      );
      const sb = c.subs.find(s => s.id === (d.subs || {})[id]);
      if (sb)
        sb.features
          .filter(f => f.level <= l)
          .forEach(f =>
            out.push({
              src: subRu(sb) + ' ' + f.level,
              name: f.name,
              ru: fRu(f.name) || (f.ruName ? `${f.ruName} (${f.name})` : ''),
              desc: f.desc,
              ruDesc: f.ruDesc,
            })
          );
    }
    const sp = (L.species || []).find(x => x.id === d.species);
    if (sp) {
      // черты вида и подвида: русское имя и текст книги из перевода (lib/tr/species.ru.json), name — английское для проверок
      const tr = t => ({ name: t.name, ru: t.ruName ? `${t.ruName} (${t.name})` : '', desc: t.desc, ruDesc: t.ruDesc });
      sp.traits.forEach(t => out.push({ src: ru(sp.id, sp.name), ...tr(t) }));
      const sb = sp.subs.find(s => s.id === d.sub);
      if (sb) sb.traits.forEach(t => out.push({ src: subRu(sb), ...tr(t) }));
    }
    const bg = (L.backgrounds || []).find(b => b.id === d.bg),
      fe = id => (L.feats || []).find(f => f.id === id);
    // ru — имя для показа «Русское (English)»; name остается английским (по нему идут проверки требований)
    const fru = (f, note = '') => (ruOf(S, 'feats', f) ? nm(S, 'feats', f) + note : '');
    if (bg && fe(bg.feat))
      out.push({
        src: 'Предыстория: ' + ru(bg.id, bg.name),
        name: fe(bg.feat).name + (bg.featNote ? ` (${bg.featNote})` : ''),
        ru: fru(fe(bg.feat), bg.featNote ? ` (${bg.featNote})` : ''),
        desc: fe(bg.feat).desc,
        ruDesc: fe(bg.feat).ruDesc,
      });
    (d.hist || [])
      .filter(h => h.feat)
      .forEach(h => {
        const f = fe(h.feat);
        if (f) out.push({ src: 'Черта', name: f.name, ru: fru(f), desc: f.desc, ruDesc: f.ruDesc });
      });
    (d.feats || []).forEach(x => {
      const f = fe(x.id);
      if (f) out.push({ src: 'Черта (добавлена)', name: f.name, ru: fru(f), desc: f.desc, ruDesc: f.ruDesc });
    });
    return out;
  }
  const isAsi = (c, l) => !!(c.levels[l - 1] || { f: [] }).f.some(f => /ability-score-improvement$/.test(f));
  const isSub = (c, l) => !!(c.levels[l - 1] || { f: [] }).f.some(f => /-subclass$/.test(f));
  // Требования черт (D&D Free Rules 2024, глава «Feats»): общие — с 4 уровня, «Grappler» — еще Сила или Ловкость от 13,
  // черты боевого стиля — особенность Fighting Style, эпические дары — с 19 уровня («Spell Recall» — еще особенность Spellcasting).
  // lvl — уровень персонажа, на котором берется черта.
  function featPre(S, d, f, lvl) {
    const p = f && f.pre;
    if (!p) return { ok: true, txt: '' };
    const C = calc(S, d),
      has = n => features(S, d).some(x => x.name === n || x.name.startsWith(n + ':')),
      part = [];
    let ok = true;
    if (p.lvl) {
      part.push(`уровень от ${p.lvl}`);
      ok = ok && lvl >= p.lvl;
    }
    if (p.abil) {
      part.push(`${p.abil.map(k => ABN[k]).join(' или ')} от ${p.min}`);
      ok = ok && p.abil.some(k => C.sc[k] >= p.min);
    }
    if (p.feature) {
      part.push(`особенность «${p.feature}»`);
      ok = ok && has(p.feature);
    }
    return { ok, txt: part.join(', ') };
  }
  // Требования мультикласса из данных (multi.prerequisites — все сразу, например Паладин: Сила 13 и Харизма 13;
  // multi.prerequisite_options с choose 1 — любое из, например Воин: Сила или Ловкость 13). Без данных — любая основная от 13.
  function mcReq(c) {
    const m = (c && c.multi) || {},
      one = x => ({ a: x.ability_score.index, min: Number(x.minimum_score) || 13 });
    if (m.prerequisites && m.prerequisites.length) return { all: true, list: m.prerequisites.map(one) };
    const o = m.prerequisite_options;
    if (o && o.from && o.from.options) return { all: Number(o.choose) > 1, list: o.from.options.map(one) };
    return { all: false, list: ((c && c.primary) || []).map(a => ({ a, min: 13 })) };
  }
  function mcCheck(L, id, sc) {
    const r = mcReq(cls(L, id)),
      f = x => sc[x.a] >= x.min;
    return { ok: r.all ? r.list.every(f) : r.list.some(f), txt: r.list.map(x => `${ABN[x.a]} ${x.min}`).join(r.all ? ' и ' : ' или ') };
  }
  // Сколько навыков можно взять с экспертизой: каждая особенность «Expertise» уровней класса дает столько, сколько сказано
  // в ее тексте («in two of your skill proficiencies», «Choose two…»)
  const NUM = { one: 1, two: 2, three: 3, four: 4 };
  function expertN(S, d) {
    const L = S.lib || {};
    let n = 0;
    for (const [id, l] of Object.entries(levels(d))) {
      const c = cls(L, id);
      if (!c) continue;
      c.levels.slice(0, l).forEach(r =>
        r.f.forEach(f => {
          if (!/-expertise$/.test(f)) return;
          const m = /\b(one|two|three|four)\b/i.exec((L.features[f] || {}).desc || '');
          n += m ? NUM[m[1].toLowerCase()] : 0;
        })
      );
    }
    return n;
  }
  // выбранные заклинания против чисел класса: заговоры и подготовленные (подготовленные — все, кроме снятых галочкой «Подготовлено»)
  function spellCount(S, d, C = calc(S, d)) {
    const L = S.lib || {},
      un = new Set(d.unprep || []),
      sp = (d.spells || []).map(id => (L.spells || []).find(s => s.id === id)).filter(Boolean);
    return {
      cantr: sp.filter(s => !s.level).length,
      prep: sp.filter(s => s.level && !un.has(s.id)).length,
      maxC: C.cast.reduce((n, x) => n + x.cantrips, 0),
      maxP: C.cast.reduce((n, x) => n + x.prepared, 0),
    };
  }
  // навык на выбор от черты вида (Keen Senses эльфа, Skillful человека): поле pick в species.json
  function spPicks(S, d) {
    const L = S.lib || {},
      sp = (L.species || []).find(x => x.id === d.species);
    if (!sp) return [];
    const all = (L.skills || []).map(s => s.id);
    return sp.traits
      .filter(t => t.pick)
      .map(t => ({ id: t.id, name: t.name, n: t.pick.n || 1, from: t.pick.from === 'any' ? all : t.pick.from }));
  }
  // Стартовое снаряжение из текста данных: «(a) Greataxe, 4 Handaxes, Explorer's Pack, and 15 GP or (b) 75 GP».
  // Возвращает варианты [{key:'A', items:[{name, qty, e}], gp}]; предметы ищутся в библиотеке снаряжения по имени.
  function kitParse(S, text) {
    const L = S.lib || {},
      src = String(text || '').replace(/^Choose [^:]*:\s*/i, ''),
      mk = [...src.matchAll(/\(([a-c])\)\s*/gi)];
    const norm = x =>
      String(x || '')
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .trim();
    const byName = new Map((L.equipment || []).map(e => [norm(e.name), e]));
    const find = n => {
      const t = norm(n),
        out = t.replace(/\s*\(.*\)\s*$/, ''),
        inn = (t.match(/\(([^)]+)\)/) || [])[1] || '';
      for (const k of [t, out, inn, out.replace(/es$/, ''), out.replace(/s$/, '')]) if (k && byName.has(k)) return byName.get(k);
      return null;
    };
    return mk.map((m, i) => {
      let seg = src.slice(m.index + m[0].length, i + 1 < mk.length ? mk[i + 1].index : src.length);
      seg = seg.replace(/[;,]?\s*(or)?\s*$/i, '').trim();
      // запятые вне скобок
      const parts = [];
      let depth = 0,
        cur = '';
      for (const ch of seg) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && !depth) {
          parts.push(cur);
          cur = '';
        } else cur += ch;
      }
      parts.push(cur);
      let gp = 0;
      const items = [];
      parts
        .map(x => x.replace(/^\s*and\s+/i, '').trim())
        .filter(Boolean)
        .forEach(x => {
          const g = x.match(/^(\d+)\s*GP$/i);
          if (g) return void (gp += Number(g[1]));
          const q = x.match(/^(\d+)\s+(.+)$/),
            qty = q ? Number(q[1]) : 1,
            name = q ? q[2] : x,
            e = find(name);
          // боеприпасы в данных — связка (Arrows: 1 зм за 20 штук): берется одна связка с числом в названии
          if (e && (e.cats || []).includes('ammunition')) items.push({ name: `${e.name} (${qty})`, qty: 1, e });
          else items.push({ name: e ? e.name : name, qty, e });
        });
      return { key: String.fromCharCode(65 + i), items, gp };
    });
  }
  function validate(S, d, c) {
    const out = [],
      add = (ok, step, text) => out.push({ ok, step, text }),
      L = S.lib || {};
    if (!S.lib) return [{ ok: true, step: 'done', text: 'Загрузка правил…' }];
    add(!!(c.name || '').trim(), 'class', 'У персонажа есть имя');
    {
      const fe = id => (L.feats || []).find(f => f.id === id),
        tot = (d.hist || []).length,
        bad = [];
      (d.hist || []).forEach((h, i) => {
        const r = h.feat && featPre(S, d, fe(h.feat), i + 1);
        if (r && !r.ok) bad.push(`${nm(S, 'feats', fe(h.feat))} на ${i + 1} уровне (нужно: ${r.txt})`);
      });
      (d.feats || []).forEach(x => {
        const r = featPre(S, d, fe(x.id), tot);
        if (!r.ok) bad.push(`${nm(S, 'feats', fe(x.id))} (нужно: ${r.txt})`);
      });
      if (bad.length) add(false, 'done', 'Черты без выполненных требований: ' + bad.join('; '));
    }
    add((d.hist || []).length > 0, 'class', 'Выбран класс');
    add(!!d.species, 'origin', 'Выбран вид');
    add(!!d.bg, 'bg', 'Выбрана предыстория');
    const sum = Object.values(d.bgAsi || {}).reduce((a, n) => a + (Number(n) || 0), 0);
    add(sum === 3, 'bg', `Бонусы предыстории: ${sum} из 3 (+2 и +1 или +1, +1, +1)`);
    if (d.method === 'pointbuy') {
      const pb = pbSpent(d.base);
      add(pb.ok, 'abil', `Покупка характеристик: ${pb.spent} из 27${pb.note ? ' (' + pb.note + ')' : ''}`);
    }
    if (d.method === 'array') {
      const v = AB.map(a => Number(d.base[a])).sort((x, y) => y - x);
      add(
        v.join() === ARRAY.join(),
        'abil',
        `Стандартный набор: каждое из ${ARRAY.join(', ')} ровно один раз (сейчас ${AB.map(a => d.base[a]).join(', ')})`
      );
    }
    spPicks(S, d).forEach(p => {
      const n = (d.spSkills || []).filter(x => p.from.includes(x)).length;
      add(n === p.n, 'skills', `Навык от вида («${p.name}»): ${n} из ${p.n}`);
    });
    {
      const C = calc(S, d);
      if (C.cast.length) {
        const n = spellCount(S, d, C);
        add(n.cantr <= n.maxC, 'spells', `Заговоров ${n.cantr} из ${n.maxC}`);
        add(n.prep <= n.maxP, 'spells', `Подготовлено заклинаний ${n.prep} из ${n.maxP}`);
      }
      const ex = expertN(S, d),
        en = (d.expertise || []).length;
      if (ex || en) add(en <= ex, 'skills', `Экспертиза: ${en} из ${ex}`);
    }
    const f = cls(L, (d.hist[0] || {}).cls);
    if (f) {
      const n = (d.skills || []).filter(s => f.skills.from.includes(s)).length;
      add(n === f.skills.n, 'skills', `Навыки класса: ${n} из ${f.skills.n}`);
    }
    const lv = levels(d);
    for (const [id, l] of Object.entries(lv)) {
      const cc = cls(L, id);
      if (!cc) continue;
      if (l >= 3 && cc.subs.length && !(d.subs || {})[id]) add(false, 'class', `${ru(id)}: не выбран подкласс`);
    }
    (d.hist || []).forEach((h, i) => {
      const cc = cls(L, h.cls),
        l = (d.hist || []).slice(0, i + 1).filter(x => x.cls === h.cls).length;
      if (cc && isAsi(cc, l) && !h.asi && !h.feat) add(false, 'class', `${ru(h.cls)} ${l}: не выбрано увеличение характеристик или черта`);
    });
    return out;
  }
  function spellDmg(s, total) {
    const d = s.dmg;
    if (!d) return '';
    const pick = o => {
      const ks = Object.keys(o || {})
        .map(Number)
        .sort((a, b) => a - b);
      if (!ks.length) return '';
      let k = ks[0];
      ks.forEach(x => {
        if (x <= total) k = x;
      });
      return o[k];
    };
    // заговоры: урон растет с уровнем персонажа по тексту «Cantrip Upgrade… levels 5 (2d10), 11 (3d10), and 17 (4d10)»
    if (!s.level && !d.char) {
      const up = /Cantrip Upgrade\.([^\n]*)/i.exec(s.desc || '');
      let r = pick(d.slot);
      if (up) [...up[1].matchAll(/(\d+)\s*\((\d+d\d+)\)/g)].forEach(([, l, dd]) => total >= Number(l) && (r = dd));
      return r;
    }
    return d.char ? pick(d.char) : pick(d.slot);
  }
  // число лучей заговора (Eldritch Blast: «two beams at level 5, three beams at level 11…»); каждый луч — своя атака
  function cantripBeams(s, total) {
    const up = !s.level && /Cantrip Upgrade\.([^\n]*)/i.exec(s.desc || '');
    let n = 1;
    if (up)
      [...up[1].matchAll(/\b(two|three|four) beams at level (\d+)/gi)].forEach(
        ([, w, l]) => total >= Number(l) && (n = NUM[w.toLowerCase()])
      );
    return n;
  }
  const values = (S, c) => {
    const C = calc(S, c.data);
    const o = { 'Бонус мастерства': C.pb, КД: C.ac, Инициатива: C.init, Скорость: C.speed, 'Хиты макс.': C.hp, Уровень: C.total };
    AB.forEach(a => {
      o[ABR[a]] = C.sc[a];
      o[ABR[a] + ' мод'] = C.M[a];
    });
    return o;
  };

  // ---------- мастер ----------
  const STEPS = [
    // класс и вид — на одном шаге «Концепция» (вкладки «Класс | Вид»)
    ['class', 'Концепция'],
    ['bg', 'Предыстория'],
    ['abil', 'Характеристики'],
    ['skills', 'Навыки'],
    ['spells', 'Заклинания'],
    ['equip', 'Снаряжение'],
    ['done', 'Итог'],
  ];
  const wst = { q: '', cat: '', otab: 'class' };

  // ---------- повышение уровня ----------
  async function levelUp(c, S, save) {
    const L = await lib(S),
      d = c.data,
      st = { cls: (d.hist[0] || {}).cls || '', hp: '', mode: 'asi', a1: 'str', a2: 'dex', feat: '' };
    const box = G$.Rules.modal('<h2>Уровень</h2><div class="dlv"></div>', 'wide');
    const draw = () => {
      const C = calc(S, d),
        lv = levels(d),
        k = cls(L, st.cls),
        nl = (lv[st.cls] || 0) + 1,
        newMc = st.cls && !lv[st.cls] && d.hist.length;
      const mcList = newMc && k ? [st.cls, ...Object.keys(lv)].map(id => [id, mcCheck(L, id, C.sc)]) : [],
        mcOk = mcList.every(([, r]) => r.ok);
      // что дает новый уровень по магии: ячейки, заговоры, подготовленные; заклинания нового круга на выбор
      const C2 = k && C.total < 20 ? calc(S, { ...d, hist: [...d.hist, { cls: st.cls }] }) : null,
        top = X => Math.max(0, ...X.slots.map((n, i) => (n ? i + 1 : 0)), ...(X.pact || []).map((n, i) => (n ? i + 1 : 0))),
        cOf = (X, key) => X.cast.reduce((n, x) => n + x[key], 0);
      const mg = C2
        ? {
            slots: C2.slots.map((n, i) => [i + 1, C.slots[i] || 0, n]).filter(([, a, b]) => b !== a),
            pact: JSON.stringify(C2.pact || []) !== JSON.stringify(C.pact || []) ? C2.pact : null,
            c0: cOf(C, 'cantrips'),
            c1: cOf(C2, 'cantrips'),
            p0: cOf(C, 'prepared'),
            p1: cOf(C2, 'prepared'),
            top0: top(C),
            top1: top(C2),
          }
        : null;
      const pickPool =
        mg && k.cast && (mg.top1 > mg.top0 || mg.c1 > mg.c0 || mg.p1 > mg.p0)
          ? (L.spells || []).filter(
              s =>
                s.classes.includes(k.id) &&
                !(d.spells || []).includes(s.id) &&
                (s.level ? s.level === mg.top1 && mg.p1 > mg.p0 : mg.c1 > mg.c0)
            )
          : [];
      st.pick = (st.pick || []).filter(id => pickPool.some(s => s.id === id));
      $('.dlv', box).innerHTML = HTM`<p>Сейчас: ${
        Object.entries(lv)
          .map(
            ([id, l]) =>
              HTM`${ru(id)} ${l}${(d.subs || {})[id] ? ' (' + esc(subRu(cls(L, id).subs.find(s => s.id === d.subs[id]))) + ')' : ''}`
          )
          .join(' / ') || '—'
      } \
        · всего ${C.total}</p>
        ${
          C.total >= 20
            ? '<p class="muted">Достигнут 20 уровень.</p>'
            : HTM`<h3>Новый уровень ${C.total + 1}</h3><label class="f">Класс<select data-lc="cls">${L.classes
                .map(
                  x =>
                    HTM`<option value="${x.id}"${x.id === st.cls ? ' selected' : ''}>${ru(x.id, x.name)}${
                      lv[x.id] ? ' — ' + lv[x.id] + ' → ' + (lv[x.id] + 1) : d.hist.length ? ' — мультикласс' : ''
                    }\
                      </option>`
                )
                .join('')}\
              </select>\
              </label>
        ${
          newMc && k
            ? `<p class="${mcOk ? 'muted' : 'bad'} dlv-mc">Требования мультикласса: ${mcList
                .map(([id, r]) => `${ru(id)} — ${esc(r.txt)}${r.ok ? ' (выполнено)' : ' (не хватает)'}`)
                .join('; ')}.</p>`
            : ''
        }
        \
              ${
                k
                  ? HTM`<p class="muted dlv-ft">${
                      k.levels[nl - 1].f
                        .map(f => L.features[f])
                        .filter(Boolean)
                        .map(f => `<span data-tip="${esc(f.name)}">${esc(featRu(f.name))}</span>`)
                        .join(', ') || 'Новых особенностей нет'
                    }</p>
        ${
          mg && (mg.slots.length || mg.pact || mg.c1 !== mg.c0 || mg.p1 !== mg.p0)
            ? `<p class="dlv-mg">Магия: ${[
                ...mg.slots.map(([l, a, b]) => `ячейки ${l} круга ${a} → ${b}${a ? '' : ' (новый круг)'}`),
                mg.pact ? `магия договора: ${mg.pact.filter(Boolean).join(', ')} яч.` : '',
                mg.c1 !== mg.c0 ? `заговоров ${mg.c0} → ${mg.c1}` : '',
                mg.p1 !== mg.p0 ? `подготовленных ${mg.p0} → ${mg.p1}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}</p>`
            : ''
        }
        ${
          pickPool.length
            ? HTM`<details class="pickbox dlv-pick" open><summary>Взять заклинания (${[mg.p1 > mg.p0 ? mg.top1 + ' круг' : '', mg.c1 > mg.c0 ? 'заговоры' : ''].filter(Boolean).join(', ')}): выбрано ${st.pick.length}</summary>\
              <div class="dlv-pl">${pickPool
                .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
                .map(
                  s =>
                    `<label class="chk small"><input type="checkbox" data-lsp="${s.id}"${st.pick.includes(s.id) ? ' checked' : ''}><span>${esc(nm(S, 'spells', s))} · ${s.level ? s.level + ' круг' : 'заговор'}</span></label>`
                )
                .join('')}</div></details>`
            : ''
        }
        \
                    <label class="f">Хиты за уровень (пусто — среднее ${k.hd / 2 + 1})<input type="number" min="1" max="${k.hd}" data-lc="hp" value="${st.hp}">\
                    </label>
        ${
          isSub(k, nl) && k.subs.length
            ? HTM`<label class="f">Подкласс<select data-lc="sub">${k.subs
                .map(
                  s =>
                    `<option value="${s.id}"${st.sub === s.id ? ' selected' : ''} data-tip="${esc(s.name + ' — ' + s.summary)}">${esc(s.ruName || s.name)} — ${esc(s.ruSummary || s.summary)}</option>`
                )
                .join('')}\
              </select>\
              </label>`
            : ''
        }\
                    
        \
                    ${
                      isAsi(k, nl)
                        ? HTM`<h4>Увеличение характеристик или черта</h4><div class="row gap">${[
                            ['asi', '+2 к одной'],
                            ['asi11', '+1 к двум'],
                            ['feat', 'Черта'],
                          ]
                            .map(
                              ([m, n]) => `<button type="button" class="pal-i${st.mode === m ? ' on' : ''}" data-lm="${m}">${n}</button>`
                            )
                            .join('')}\
                          </div>
          \
                          ${
                            st.mode === 'feat'
                              ? HTM`<select data-lc="feat"><option value="">— черта —</option>${L.feats
                                  .map(f => [f, featPre(S, d, f, (d.hist || []).length + 1)])
                                  .map(
                                    ([f, r]) =>
                                      `<option value="${f.id}"${st.feat === f.id ? ' selected' : ''}${r.ok ? '' : ' disabled'}>${esc(nm(S, 'feats', f))} (${f.type})${
                                        r.txt ? ' — нужно: ' + esc(r.txt) + (r.ok ? '' : ', не выполнено') : ''
                                      }</option>`
                                  )
                                  .join('')}\
                                </select>`
                              : HTM`<div class="row gap"><select data-lc="a1">${AB.map(
                                  a => `<option value="${a}"${st.a1 === a ? ' selected' : ''}>${ABN[a]} ${C.sc[a]}</option>`
                                ).join('')}\
                                </select>${
                                  st.mode === 'asi11'
                                    ? HTM`<select data-lc="a2">${AB.map(
                                        a => `<option value="${a}"${st.a2 === a ? ' selected' : ''}>${ABN[a]} ${C.sc[a]}</option>`
                                      ).join('')}\
                                      </select>`
                                    : ''
                                }\
                                </div>`
                          }`
                        : ''
                    }\
                    
        \
                    <div class="row gap">\
                    <button type="button" class="btn" data-lup="1"${newMc && !mcOk ? ' disabled' : ''}>Повысить до ${C.total + 1}</button>\
                    </div>`
                  : ''
              }`
        }\
        
        \
        ${
          d.hist.length > 1
            ? `<h3>Отмена</h3><button type="button" class="btn ghost sm" data-lundo="1">Отменить последний уровень (${ru(d.hist[d.hist.length - 1].cls)})</button>`
            : ''
        }\
        
        \
        <h3>История уровней</h3>\
        <ol class="grw-l">${d.hist
          .map(
            (h, i) =>
              `<li>${ru(h.cls)}${h.hp ? ` · хиты ${h.hp}` : ''}${
                h.asi
                  ? ' · ' +
                    Object.entries(h.asi)
                      .map(([a, n]) => ABR[a] + ' +' + n)
                      .join(', ')
                  : ''
              }${
                h.feat
                  ? ' · черта ' +
                    esc(
                      nm(
                        S,
                        'feats',
                        L.feats.find(f => f.id === h.feat)
                      ) || h.feat
                    )
                  : ''
              }${h.sub ? ' · подкласс' : ''}</li>`
          )
          .join('')}</ol>`;
    };
    box.onchange = e => {
      const t = e.target;
      if (t.dataset.lsp) {
        st.pick = t.checked ? [...new Set([...(st.pick || []), t.dataset.lsp])] : (st.pick || []).filter(x => x !== t.dataset.lsp);
        return draw();
      }
      if (t.dataset.lc) {
        st[t.dataset.lc] = t.value;
        if (t.dataset.lc === 'cls') {
          st.sub = '';
        }
        draw();
      }
    };
    box.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.lm) {
        st.mode = b.dataset.lm;
        return draw();
      }
      if (b.dataset.lundo) {
        const h = d.hist.pop();
        if (h && h.sub) delete d.subs[h.cls];
        save();
        toast('Уровень отменен');
        return draw();
      }
      if (b.dataset.lup) {
        const k = cls(L, st.cls),
          nl = (levels(d)[st.cls] || 0) + 1,
          h = { cls: st.cls };
        if (st.hp) h.hp = Math.max(1, Math.min(k.hd, Number(st.hp)));
        if (isSub(k, nl) && k.subs.length) {
          d.subs = d.subs || {};
          d.subs[st.cls] = st.sub || k.subs[0].id;
          h.sub = true;
        }
        if (isAsi(k, nl)) {
          if (st.mode === 'feat') {
            if (!st.feat) return toast('Выбери черту', 'bad');
            h.feat = st.feat;
          } else if (st.mode === 'asi11') {
            if (st.a1 === st.a2) return toast('Выбери две разные характеристики', 'bad');
            h.asi = { [st.a1]: 1, [st.a2]: 1 };
          } else h.asi = { [st.a1]: 2 };
        }
        d.hist.push(h);
        if ((st.pick || []).length) d.spells = [...new Set([...(d.spells || []), ...st.pick])];
        st.pick = [];
        st.hp = '';
        save();
        toast(`Уровень ${d.hist.length}: ${ru(st.cls)} ${nl}`);
        return draw();
      }
    };
    draw();
  }
  // долгий отдых (SRD 5.2): хиты, ячейки, магия договора, спасброски от смерти, все кости хитов; истощение −1
  // короткий отдых: магия договора и ресурсы класса по тексту их особенностей; возвращает строки для сообщения
  function shortRest(S, D) {
    D.pactUsed = 0;
    return DndX.rest(S, D, calc(S, D), 'short');
  }
  function longRest(D) {
    const hp = (D.hp = D.hp || { lost: 0, temp: 0 });
    hp.lost = 0;
    hp.temp = 0;
    D.slotsUsed = Array(9).fill(0);
    D.pactUsed = 0;
    D.death = { s: 0, f: 0 };
    D.hdUsed = 0;
    D.hdBy = {};
    // ресурсы класса (Ярость, Второе дыхание, очки…) — все возвращаются; Ярость кончается
    D.cres = {};
    D.rage = false;
    const ex = Conds.has(D, 'exhaustion');
    if (ex) {
      ex.n = (ex.n || 1) - 1;
      if (ex.n <= 0) Conds.remove(D, 'exhaustion');
    }
  }
  return {
    shortRest,
    longRest,
    featPre,
    mcReq,
    mcCheck,
    expertN,
    spellCount,
    spPicks,
    kitParse,
    cantripBeams,
    critAt,
    critDice,
    tr,
    dmgRu,
    propRu,
    propsRu,
    masteryRu,
    schoolRu,
    featRu,
    timeRu,
    rangeRu,
    durRu,
    cached: () => LAST,
    AB,
    ABR,
    ABN,
    RU,
    ru,
    ruOf,
    nm,
    nmItem,
    itemKind,
    lib,
    blank,
    calc,
    attacks,
    features,
    levels,
    validate,
    values,
    spellDmg,
    levelUp,
    mod,
    sg,
    explain: () => [],
    tip: () => '',
    ARRAY,
    PB_COST,
    pbSpent,
    SIZE_RU,
    STEPS,
    cls,
    wst,
  };
})();
// --- общий интерфейс систем (см. systems.js): полоски токена, книга для компендиума, «взять», деньги ---
DND.bars = (S, d) => {
  const K = DND.calc(S, d);
  return [{ v: K.hp - ((d.hp || {}).lost || 0), max: K.hp, color: '#ef4a5f' }];
};
DND.money = {
  unit: 'ЗМ',
  price: it => {
    const m = String(it.cost || '')
      .replace(',', '')
      .match(/([\d.]+)\s*(pp|gp|ep|sp|cp)/i);
    return m ? (Number(m[1]) * G$.Shop.CP[m[2].toLowerCase()]) / 100 : 0;
  },
  wallet: d => G$.Shop.coinsTxt(d),
  pay: (d, cost) => G$.Shop.coinsPay(d, cost),
};
DND.take = (S, c, e) => {
  if (!e.raw) return false;
  const d = c.data;
  if (e.type === 'spell') {
    d.spells = d.spells || [];
    if (!d.spells.includes(e.raw.id)) d.spells.push(e.raw.id);
  } else if (e.type === 'item') {
    const o = clone(e.raw);
    o.uid = uid();
    o.qty = 1;
    o.equipped = true;
    (d.equip = d.equip || []).push(o);
  } else if (e.raw.type) {
    (d.feats = d.feats || []).push({ id: e.raw.id });
  }
  return true;
};
// Раздел вещи D&D для компендиума: из меток SRD (weapons, martial-weapons, melee-weapons, martial-melee-weapons…) —
// один путь «Раздел / Подраздел» без повторов; сами метки остаются в данных (по ним владение оружием и доспехом).
const CAT_TREE = [
  ['shields', 'Доспехи', 'Щиты'],
  ['light-armor', 'Доспехи', 'Легкие'],
  ['medium-armor', 'Доспехи', 'Средние'],
  ['heavy-armor', 'Доспехи', 'Тяжелые'],
  ['simple-melee-weapons', 'Оружие', 'Простое ближнего боя'],
  ['simple-ranged-weapons', 'Оружие', 'Простое дальнего боя'],
  ['martial-melee-weapons', 'Оружие', 'Воинское ближнего боя'],
  ['martial-ranged-weapons', 'Оружие', 'Воинское дальнего боя'],
  ['ammunition', 'Боеприпасы', ''],
  ['artisans-tools', 'Инструменты', 'Ремесленные'],
  ['musical-instruments', 'Инструменты', 'Музыкальные'],
  ['gaming-sets', 'Инструменты', 'Игровые наборы'],
  ['other-tools', 'Инструменты', 'Прочие'],
  ['arcane-foci', 'Снаряжение', 'Магические фокусировки'],
  ['druidic-foci', 'Снаряжение', 'Фокусировки друидов'],
  ['holy-symbols', 'Снаряжение', 'Священные символы'],
  ['equipment-packs', 'Снаряжение', 'Наборы'],
  ['weapons', 'Оружие', ''],
  ['armor', 'Доспехи', ''],
  ['tools', 'Инструменты', ''],
  ['adventuring-gear', 'Снаряжение', 'Прочее'],
];
// разделы SRD по-русски — словарь компендиума (rules.js, CATRU); без него — как есть
const catRuOf = c => (G$.Rules && G$.Rules.catRu ? G$.Rules.catRu(c) : c);
DND.catPath = cats => {
  const C = cats || [],
    r = CAT_TREE.find(([k]) => C.includes(k));
  if (!r) return C.length ? ['Снаряжение', 'Снаряжение / Прочее'] : [];
  return r[2] ? [r[1], `${r[1]} / ${r[2]}`] : [r[1]];
};
DND.book = S => {
  const L = S.lib || {},
    o = [],
    P = { packId: 'book', packName: 'SRD 5.2', book: true };
  (L.spells || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'spell',
      name: DND.ruOf(S, 'spells', t) || t.name,
      alt: DND.ruOf(S, 'spells', t) ? t.name : '',
      text: [
        `${t.level ? t.level + ' круг' : 'Заговор'}, ${DND.schoolRu(t.school)} (${t.school}). Классы: ${t.classes.map(x => DND.ru(x)).join(', ')}`,
        HTM`Время: ${DND.timeRu(t.time)}; дистанция: ${DND.rangeRu(t.range)}; компоненты: ${(t.comp || []).join(', ')}${t.mat ? ' (' + t.mat + ')' : ''}; длительность: ${DND.durRu(t.dur)}${t.conc ? ' (концентрация)' : ''}\
          ${t.ritual ? '; ритуал' : ''}`,
        t.desc,
        t.higher,
      ]
        .filter(Boolean)
        .join('\n'),
      raw: t,
    })
  );
  (L.feats || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'feature',
      name: (DND.ruOf(S, 'feats', t) || t.name) + ' (черта, ' + t.type + ')',
      alt: DND.ruOf(S, 'feats', t) ? t.name : '',
      text: t.desc,
      raw: t,
    })
  );
  (L.equipment || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'item',
      // раздел и подраздел без повторов (аудит 4, п. 27): «Оружие» и «Оружие / Воинское ближнего боя» вместо четырех меток
      cats: DND.catPath(t.cats),
      name: t.name,
      sub: [t.cost, t.dmg ? `${t.dmg} ${DND.dmgRu(t.dt)}`.trim() : '', t.ac ? 'КД ' + t.ac.base : ''].filter(Boolean).join(' · '),
      props: [
        ['Категория', DND.catPath(t.cats).slice(-1)[0] || ''],
        ['Цена', t.cost || ''],
        ['Вес', t.wt ? t.wt + ' фнт.' : ''],
        [
          'Урон',
          t.dmg ? `${t.dmg} ${DND.dmgRu(t.dt)}${t.dt ? ' (' + t.dt + ')' : ''}${t.dmg2 ? ' (двумя руками ' + t.dmg2 + ')' : ''}` : '',
        ],
        ['Дистанция', t.range ? `${t.range.normal}${t.range.long ? '/' + t.range.long : ''} фт.` : ''],
        ['Метание', t.thrown ? `${t.thrown.normal}/${t.thrown.long} фт.` : ''],
        ['Свойства', (t.props || []).map(p => `${DND.propRu(p)} (${p})`).join(', ')],
        ['Прием оружия', t.mastery ? `${DND.masteryRu(t.mastery)} (${t.mastery})` : ''],
        [
          'Класс доспеха',
          t.ac ? `${t.ac.base}${t.ac.dex_bonus ? ' + Ловкость' + (t.ac.max_bonus ? ' (не больше ' + t.ac.max_bonus + ')' : '') : ''}` : '',
        ],
        // поля доспеха в данных: str (0 — без требования) и stealth (помеха проверкам Ловкости (Скрытность))
        ['Требуется Сила', t.str ? String(t.str) : t.ac && !(t.cats || []).includes('shields') ? 'нет' : ''],
        ['Скрытность', t.stealth ? 'помеха' : t.ac && !(t.cats || []).includes('shields') ? 'без помехи' : ''],
      ],
      text: t.desc || '',
      raw: t,
    })
  );
  (L.magic || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'item',
      // магические — своей веткой: «Магические предметы / Доспехи» не сливается с обычными «Доспехами» (аудит 4, п. 27)
      cats: ['Магические предметы', ...(t.cat ? [`Магические предметы / ${catRuOf(t.cat)}`] : [])],
      name: DND.ruOf(S, 'magic', t) || t.name,
      alt: DND.ruOf(S, 'magic', t) ? t.name : '',
      sub: [t.rarity, t.attune ? 'настройка' : ''].filter(Boolean).join(' · '),
      props: [
        ['Категория', t.cat ? catRuOf(t.cat) : ''],
        ['Редкость', t.rarity || ''],
        ['Настройка', t.attune ? 'требуется' : 'не нужна'],
      ],
      text: t.desc || '',
      raw: { ...t, magic: true },
      tr: t,
    })
  );
  (L.conditions || []).forEach(t =>
    o.push({ ...P, id: t.id, ref: 'dnd/' + t.id, type: 'rule', name: t.name + ' (состояние)', text: t.desc, tr: t })
  );
  (L.classes || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'rule',
      name: DND.ru(t.id, t.name) + ' (класс)',
      text:
        `Кость хитов d${t.hd}. Спасброски: ${t.saves.map(a => DND.ABN[a]).join(', ')}. Владения: ${t.profs.join(', ')}.\n` +
        t.subs.map(x => `Подкласс: ${x.name} — ${x.summary}`).join('\n'),
    })
  );
  (L.species || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'race',
      name: DND.ru(t.id, t.name),
      text: t.traits.map(x => x.name + '. ' + x.desc).join('\n'),
      // перевод черт (lib/tr/species.ru.json) — для кнопки «Оригинал» в компендиуме
      tr: t.traits.some(x => x.ruDesc)
        ? {
            desc: t.traits.map(x => x.name + '. ' + x.desc).join('\n'),
            ruDesc: t.traits.map(x => (x.ruName || x.name) + '. ' + (x.ruDesc || x.desc)).join('\n'),
          }
        : null,
    })
  );
  (L.backgrounds || []).forEach(t =>
    o.push({
      ...P,
      id: t.id,
      ref: 'dnd/' + t.id,
      type: 'rule',
      name: DND.ru(t.id, t.name) + ' (предыстория)',
      props: [
        ['Характеристики', (t.abil || []).map(a => DND.ABR[a] || a).join(', ')],
        ['Навыки', (t.skills || []).map(s => DND.RU[s] || s).join(', ')],
        ['Инструменты', (t.tools || []).join(', ')],
        [
          'Черта',
          DND.nm(
            S,
            'feats',
            (L.feats || []).find(f => f.id === t.feat)
          ) ||
            t.feat ||
            '',
        ],
        ['Снаряжение', (t.equip || []).join('; ')],
      ],
      text: '',
      raw: t,
    })
  );
  return o;
};
DND.checks = (S, d) => {
  const K = DND.calc(S, d),
    sv = K.saves instanceof Set ? K.saves : new Set(K.saves || []);
  return [
    ...['str', 'dex', 'con', 'int', 'wis', 'cha'].map(a => ({
      name: 'Спасбросок: ' + (DND.ABN[a] || a),
      kind: 'd20',
      v: K.M[a] + (sv.has(a) ? K.pb : 0) + (K.svb || 0),
    })),
    { name: 'Инициатива', kind: 'd20', v: K.init },
    ...(K.skills || []).map(x => ({ name: x.name, kind: 'd20', v: x.v })),
  ];
};
DND.addItem = (S, c, it) => {
  (c.data.equip = c.data.equip || []).push({
    uid: uid(),
    id: 'loot-' + uid(),
    name: it.name,
    qty: it.qty || 1,
    wt: 0,
    cost: it.price ? it.price + ' gp' : '',
    equipped: false,
    cats: [],
  });
};
// быстрый лист (боковая панель): возвращает разметку; кнопки обрабатывает quick.js по data-атрибутам
DND.quick = (S, c, head) => {
  const D = c.data,
    K = DND.calc(S, D),
    cur = K.hp - ((D.hp || {}).lost || 0),
    R = (t, n, k = 'chk', a = '') =>
      HTM`<button type="button" data-qd="${esc(t)}|${n}|${k}|${a}" data-tip="d20 ${DND.sg(n)}"><span>${esc(t)}</span><b>${DND.sg(n)}</b>\
        </button>`;
  return (
    head +
    HTM`<div class="q-body"><div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b><span>КД ${K.ac}</span>\
      </div>
        <h4>Хиты</h4><div class="q-tr"><span>Хиты</span><span class="stepper"><button type="button" data-qdhp="1">−</button>\
      <b>${cur}</b><small>/ ${K.hp}</small><button type="button" data-qdhp="-1">+</button></span></div>
        <h4>Характеристики и спасброски</h4>\
      <div class="q-sk">${R('Инициатива', K.init, 'init')}${DND.AB.map(a => R(DND.ABR[a], K.M[a])).join('')}${DND.AB.map(a =>
        R('Спас ' + DND.ABR[a], K.M[a] + (K.saves.has(a) ? K.pb : 0) + (K.svb || 0), 'save', a)
      ).join('')}\
      </div>
        \
      <h4>Навыки</h4>\
      <div class="q-sk">${
        K.skills
          .filter(x => x.prof)
          .map(x => R(DND.RU[x.id] || x.name, x.v, 'skill'))
          .join('') || '<span class="muted">Нет владений</span>'
      }</div>
        <h4>Атаки</h4>\
      <div class="q-sk">${DND.attacks(S, D, K)
        .map(a => R(a.name, a.hit, 'atk'))
        .join('')}</div>
        <div class="row gap">\
      <button type="button" class="btn ghost sm" data-qopen="1">${icon('sheet')}Полный лист</button></div></div>`
  );
};
// Урон и лечение (SRD 5.2): урон сперва снимает временные хиты; урон при 0 хитов — провал спасброска от смерти
// (крит — два провала); любое лечение выше 0 сбрасывает отметки спасбросков от смерти.
DND.damage = (S, d, n, crit = false) => {
  const K = DND.calc(S, d),
    hp = (d.hp = d.hp || { lost: 0, temp: 0 });
  let dmg = Math.max(0, Number(n) || 0);
  if (!dmg) return;
  const zero = K.hp - (hp.lost || 0) <= 0;
  const tk = Math.min(hp.temp || 0, dmg);
  hp.temp = (hp.temp || 0) - tk;
  dmg -= tk;
  // провал спасброска от смерти — только если урон дошел до хитов (временные хиты все поглотили — провала нет)
  if (zero && dmg > 0) {
    const D = (d.death = d.death || { s: 0, f: 0 });
    // стабилен (три успеха): урон снимает стабильность, спасброски от смерти начинаются заново
    if ((D.s || 0) >= 3) Object.assign(D, { s: 0, f: 0 });
    D.f = Math.min(3, (D.f || 0) + (crit ? 2 : 1));
  }
  // мгновенная смерть (SRD 5.2, Instant Death): урон опустил хиты до 0, а остаток не меньше максимума хитов;
  // урон на нуле хитов не меньше максимума хитов — тоже смерть (Damage at 0 Hit Points)
  const left = K.hp - (hp.lost || 0),
    over = dmg - Math.max(0, left);
  if (over >= K.hp) d.death = { s: 0, f: 3, instant: true };
  hp.lost = Math.min(K.hp, (hp.lost || 0) + dmg);
  return d.death && d.death.instant ? 'dead' : undefined;
};
DND.heal = (S, d, n) => {
  const K = DND.calc(S, d),
    hp = (d.hp = d.hp || { lost: 0, temp: 0 });
  hp.lost = Math.max(0, (hp.lost || 0) - Math.max(0, Number(n) || 0));
  if (K.hp - hp.lost > 0) d.death = { s: 0, f: 0 };
};
DND.quickClick = (S, c, b) => {
  if (b.dataset.qdhp) {
    const n = Number(b.dataset.qdhp);
    if (n > 0) DND.damage(S, c.data, n);
    else DND.heal(S, c.data, -n);
    return true;
  }
  return false;
};
DND.strikeList = (S, d) =>
  DND.attacks(S, d).flatMap(a => {
    const o = {
      name: a.name,
      kind: 'd20',
      hit: a.hit,
      dmg: String(a.dmg || '').replace(/\s+/g, ''),
      type: a.type || '',
      ranged: !!(a.ranged || (a.range && !a.thrown)),
      // критическое попадание с этого броска d20 (Improved / Superior Critical)
      critAt: a.crit || 20,
    };
    // метательное оружие: отдельная строка для броска на дистанцию
    return a.thrown ? [o, { ...o, name: a.name + ' (метание)', ranged: true }] : [o];
  });
DND.defOf = (S, d) => {
  const K = DND.calc(S, d);
  return { ac: K.ac, hp: K.hp - ((d.hp || {}).lost || 0), hpMax: K.hp };
};
// урон со стола: n > 0 — урон (сперва временные хиты), n < 0 — лечение
DND.hurt = (S, d, n, opt = {}) => {
  if (n > 0) return DND.damage(S, d, n, !!(opt && opt.crit));
  else if (n < 0) DND.heal(S, d, -n);
};

export { DND };
