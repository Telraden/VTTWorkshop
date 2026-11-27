import { G$, reg } from './reg.js';
import { HTM, $, Inv, clone, esc, icon, toast, uid } from './util.js';
import { Conds } from './conds.js';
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
    if (!N || !x || !N[x.id]) return '';
    const by = (L._by = L._by || {}),
      m = (by[kind] = by[kind] || new Map((L[kind] || []).map(e => [e.id, e.name]))),
      en = m.get(x.id);
    return !x.name || !en || en === x.name ? N[x.id] : '';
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
    try {
      L.names = await api.assetJson(`systems/${S.id}/lib/names.json`);
    } catch (e) {
      L.names = {};
    }
    S.lib = L;
    LAST = S;
    return L;
  }
  const mod = s => Math.floor((s - 10) / 2),
    sg = n => (n >= 0 ? '+' : '') + n;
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
      skP = new Set([...(d.skills || []), ...(bg ? bg.skills : [])]),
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
    if (shield) ac += 2;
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
        dc: 8 + pb + M[c.cast],
        atk: pb + M[c.cast],
        cantrips: (r.sp || {}).cantrips || 0,
        prepared: (r.sp || {}).prepared || 0,
      };
    });
    const sp = (L.species || []).find(x => x.id === d.species);
    const alert =
      (d.feats || []).some(f => f.id === 'alert') || (d.hist || []).some(h => h.feat === 'alert') || (bg && bg.feat === 'alert');
    const per = skills.find(s => s.id === 'perception');
    return {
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
      init: M.dex + (alert ? pb : 0),
      speed: (() => {
        const f = typeof Conds !== 'undefined' ? Conds.fx('dnd2024', { conds: d.conds || [] }) : { speed: 0 };
        return f.speed0 ? 0 : Math.max(0, (Number(sp && sp.speed) || 30) + f.speed);
      })(),
      slots,
      pact,
      cast,
      passive: 10 + (per ? per.v : M.wis),
      size: (sp && sp.size) || 'Medium',
      profs: profList(L, d),
    };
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
  function attacks(S, d, C = calc(S, d)) {
    const out = [{ name: 'Безоружный удар', hit: C.M.str + C.pb, dmg: `${Math.max(1, 1 + C.M.str)}`, type: 'Bludgeoning', props: '' }];
    const pr = C.profs.join(' ').toLowerCase();
    for (const e of (d.equip || []).filter(e => e.dmg && e.equipped !== false && !Inv.inBox(d.equip, e) && Inv.carried(d.equip, e))) {
      const fin = (e.props || []).includes('finesse'),
        rng = (e.cats || []).includes('ranged-weapons'),
        a = fin ? (C.M.dex > C.M.str ? 'dex' : 'str') : rng ? 'dex' : 'str';
      const prof =
        ((e.cats || []).includes('simple-weapons') && pr.includes('simple weapons')) ||
        ((e.cats || []).includes('martial-weapons') && pr.includes('martial weapons')) ||
        pr.includes(e.name.toLowerCase());
      const m = C.M[a];
      out.push({
        name: e.name,
        hit: m + (prof ? C.pb : 0),
        prof,
        dmg: `${e.dmg}${m ? sg(m) : ''}`,
        dmg2: e.dmg2 ? `${e.dmg2}${m ? sg(m) : ''}` : '',
        type: e.dt,
        props: (e.props || []).join(', '),
        mastery: e.mastery || '',
        range: e.range && e.range.long ? `${e.range.normal}/${e.range.long}` : e.range && e.range.normal > 5 ? String(e.range.normal) : '',
      });
    }
    return out;
  }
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
          if (x && !/ability-score-improvement$|-subclass$/.test(f)) out.push({ src: ru(c.id) + ' ' + r.lvl, name: x.name, desc: x.desc });
        })
      );
      const sb = c.subs.find(s => s.id === (d.subs || {})[id]);
      if (sb) sb.features.filter(f => f.level <= l).forEach(f => out.push({ src: sb.name + ' ' + f.level, name: f.name, desc: f.desc }));
    }
    const sp = (L.species || []).find(x => x.id === d.species);
    if (sp) {
      sp.traits.forEach(t => out.push({ src: ru(sp.id, sp.name), name: t.name, desc: t.desc }));
      const sb = sp.subs.find(s => s.id === d.sub);
      if (sb) sb.traits.forEach(t => out.push({ src: sb.name, name: t.name, desc: t.desc }));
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
      });
    (d.hist || [])
      .filter(h => h.feat)
      .forEach(h => {
        const f = fe(h.feat);
        if (f) out.push({ src: 'Черта', name: f.name, ru: fru(f), desc: f.desc });
      });
    (d.feats || []).forEach(x => {
      const f = fe(x.id);
      if (f) out.push({ src: 'Черта (добавлена)', name: f.name, ru: fru(f), desc: f.desc });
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
      const spent = AB.reduce((s, a) => s + (PB_COST[d.base[a]] ?? 99), 0);
      add(spent <= 27, 'abil', `Покупка характеристик: ${spent} из 27`);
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
    return d.char ? pick(d.char) : pick(d.slot);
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
    ['class', 'Класс'],
    ['origin', 'Вид'],
    ['bg', 'Предыстория'],
    ['abil', 'Характеристики'],
    ['skills', 'Навыки'],
    ['spells', 'Заклинания'],
    ['equip', 'Снаряжение'],
    ['done', 'Итог'],
  ];
  const wst = { q: '', cat: '' };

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
      const mcOk =
        !newMc || !k || (k.primary.some(a => C.sc[a] >= 13) && Object.keys(lv).every(id => cls(L, id).primary.some(a => C.sc[a] >= 13)));
      $('.dlv', box).innerHTML = HTM`<p>Сейчас: ${
        Object.entries(lv)
          .map(
            ([id, l]) =>
              HTM`${ru(id)} ${l}${
                (d.subs || {})[id] ? ' (' + esc((cls(L, id).subs.find(s => s.id === d.subs[id]) || {}).name || '') + ')' : ''
              }`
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
        ${newMc && !mcOk ? '<p class="bad">Для мультикласса нужно 13+ в основной характеристике нового и текущих классов.</p>' : ''}
        \
              ${
                k
                  ? HTM`<p class="muted">${
                      k.levels[nl - 1].f
                        .map(f => (L.features[f] || {}).name)
                        .filter(Boolean)
                        .join(', ') || 'Новых особенностей нет'
                    }</p>
        \
                    <label class="f">Хиты за уровень (пусто — среднее ${k.hd / 2 + 1})<input type="number" min="1" max="${k.hd}" data-lc="hp" value="${st.hp}">\
                    </label>
        ${
          isSub(k, nl) && k.subs.length
            ? HTM`<label class="f">Подкласс<select data-lc="sub">${k.subs
                .map(s => `<option value="${s.id}"${st.sub === s.id ? ' selected' : ''}>${esc(s.name)} — ${esc(s.summary)}</option>`)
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
        st.hp = '';
        save();
        toast(`Уровень ${d.hist.length}: ${ru(st.cls)} ${nl}`);
        return draw();
      }
    };
    draw();
  }
  return {
    featPre,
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
        `${t.level ? t.level + ' круг' : 'Заговор'}, ${t.school}. Классы: ${t.classes.map(x => DND.ru(x)).join(', ')}`,
        HTM`Время: ${t.time}; дистанция: ${t.range}; компоненты: ${(t.comp || []).join(', ')}${t.mat ? ' (' + t.mat + ')' : ''}; длительность: ${t.dur}${t.conc ? ' (концентрация)' : ''}\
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
      cats: t.cats || [],
      name: t.name,
      sub: [t.cost, t.dmg ? `${t.dmg} ${t.dt || ''}`.trim() : '', t.ac ? 'КД ' + t.ac.base : ''].filter(Boolean).join(' · '),
      props: [
        ['Категория', (t.cats || []).join(' | ')],
        ['Цена', t.cost || ''],
        ['Вес', t.wt ? t.wt + ' фнт.' : ''],
        ['Урон', t.dmg ? `${t.dmg} ${t.dt || ''}${t.dmg2 ? ' (двумя руками ' + t.dmg2 + ')' : ''}` : ''],
        ['Дистанция', t.range ? `${t.range.normal}${t.range.long ? '/' + t.range.long : ''} фт.` : ''],
        ['Свойства', (t.props || []).join(', ')],
        ['Прием оружия', t.mastery || ''],
        [
          'Класс доспеха',
          t.ac ? `${t.ac.base}${t.ac.dex_bonus ? ' + Ловкость' + (t.ac.max_bonus ? ' (не больше ' + t.ac.max_bonus + ')' : '') : ''}` : '',
        ],
        ['Требуется Сила', t.str_min ? String(t.str_min) : ''],
        ['Скрытность', t.stealth_dis ? 'помеха' : ''],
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
      cats: t.cat ? [t.cat] : [],
      name: DND.ruOf(S, 'magic', t) || t.name,
      alt: DND.ruOf(S, 'magic', t) ? t.name : '',
      sub: [t.rarity, t.attune ? 'настройка' : ''].filter(Boolean).join(' · '),
      props: [
        ['Категория', t.cat || ''],
        ['Редкость', t.rarity || ''],
        ['Настройка', t.attune ? 'требуется' : 'не нужна'],
      ],
      text: t.desc || '',
      raw: { ...t, magic: true },
    })
  );
  (L.conditions || []).forEach(t =>
    o.push({ ...P, id: t.id, ref: 'dnd/' + t.id, type: 'rule', name: t.name + ' (состояние)', text: t.desc })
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
      v: K.M[a] + (sv.has(a) ? K.pb : 0),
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
      HTM`<button type="button" data-qd="${esc(t)}|${n}|${k}|${a}" title="d20 ${DND.sg(n)}"><span>${esc(t)}</span><b>${DND.sg(n)}</b>\
        </button>`;
  return (
    head +
    HTM`<div class="q-body"><div class="q-row"><b class="q-n">${esc(c.name || 'Без имени')}</b><span>КД ${K.ac}</span>\
      </div>
        <h4>Хиты</h4><div class="q-tr"><span>Хиты</span><span class="stepper"><button type="button" data-qdhp="1">−</button>\
      <b>${cur}</b><small>/ ${K.hp}</small><button type="button" data-qdhp="-1">+</button></span></div>
        <h4>Характеристики и спасброски</h4>\
      <div class="q-sk">${R('Инициатива', K.init, 'init')}${DND.AB.map(a => R(DND.ABR[a], K.M[a])).join('')}${DND.AB.map(a =>
        R('Спас ' + DND.ABR[a], K.M[a] + (K.saves.has(a) ? K.pb : 0), 'save', a)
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
DND.quickClick = (S, c, b) => {
  if (b.dataset.qdhp) {
    const D = c.data,
      hp = (D.hp = D.hp || { lost: 0, temp: 0 }),
      K = DND.calc(S, D);
    hp.lost = Math.max(0, Math.min(K.hp, (hp.lost || 0) + Number(b.dataset.qdhp)));
    return true;
  }
  return false;
};
DND.strikeList = (S, d) =>
  DND.attacks(S, d).map(a => ({
    name: a.name,
    kind: 'd20',
    hit: a.hit,
    dmg: String(a.dmg || '').replace(/\s+/g, ''),
    type: a.type || '',
    ranged: !!a.range,
  }));
DND.defOf = (S, d) => {
  const K = DND.calc(S, d);
  return { ac: K.ac, hp: K.hp - ((d.hp || {}).lost || 0), hpMax: K.hp };
};
DND.hurt = (S, d, n) => {
  const K = DND.calc(S, d),
    hp = (d.hp = d.hp || { lost: 0, temp: 0 });
  hp.lost = Math.max(0, Math.min(K.hp, (hp.lost || 0) + n));
};

export { DND };
