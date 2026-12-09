import { G$, reg } from './reg.js';
import { esc, uid } from './util.js';
import { PF2 } from './engine-pf2.js';
// Импорт персонажа PF2e из файла Pathbuilder 2e (экспорт JSON: { success, build }).
// Имена народа, наследия, предыстории, класса, черт, заклинаний и снаряжения сверяются с данными приложения
// (английское название без учета регистра). Чего нет в данных — остается названием (предмет без свойств,
// черта и заклинание — в заметке), список уходит в сообщение после импорта. Своих цифр не придумывается:
// ранги и характеристики считает движок по выборам; где итог не совпал с Pathbuilder, это пишется в заметку.
// VTT Workshop © Sardor Isakhodjaev
const PF2PB = (() => {
  const low = s =>
    String(s == null ? '' : s)
      .trim()
      .toLowerCase();
  const AB3 = { str: 'str', dex: 'dex', con: 'con', int: 'int', wis: 'wis', cha: 'cha' },
    ab = s => AB3[low(s).slice(0, 3)] || '';
  // ранг Pathbuilder (0, 2, 4, 6, 8) → ранг приложения (0–4)
  const rk = v => Math.max(0, Math.min(4, Math.round((Number(v) || 0) / 2)));
  const detect = j => !!(j && typeof j === 'object' && j.build && typeof j.build === 'object' && j.build.class && j.build.ancestry);
  // поиск по имени: точное совпадение, потом без уточнения в скобках
  const find = (arr, name) => {
    const n = low(name);
    if (!n) return null;
    const a = arr || [];
    return a.find(x => low(x.name) === n) || a.find(x => low(x.name) === n.replace(/\s*\([^)]*\)$/, '')) || null;
  };
  function toChar(json, S) {
    const L = S && S.lib;
    if (!L) throw new Error('PF2PB.toChar: библиотека PF2e не загружена (нужен await PF2PB.load(S))');
    const B = json.build || {},
      miss = [],
      notes = [],
      d = PF2.blank(S),
      lv = Math.max(1, Math.min(20, Number(B.level) || 1));
    d.level = lv;
    // ---------- происхождение и класс ----------
    const cls = find(L.classes, B.class),
      anc = find(L.ancestries, B.ancestry),
      bg = find(L.backgrounds, B.background);
    let her = null;
    if (B.heritage) {
      const hs = (L.heritages || []).filter(h => !h.anc || !anc || h.anc === anc.id);
      her = find(hs, B.heritage) || find(L.heritages, B.heritage);
    }
    if (cls) d.cls = cls.id;
    else miss.push('класс ' + B.class);
    if (anc) d.anc = anc.id;
    else miss.push('народ ' + B.ancestry);
    if (her) d.her = her.id;
    else if (B.heritage) miss.push('наследие ' + B.heritage);
    if (bg) d.bg = bg.id;
    else if (B.background) miss.push('предыстория ' + B.background);
    if (B.dualClass) notes.push('Второй класс (Pathbuilder): ' + B.dualClass + ' — в приложении не поддерживается');
    // ---------- повышения характеристик ----------
    const A = B.abilities || {},
      br = A.breakdown || {},
      list = v => (Array.isArray(v) ? v.map(ab).filter(Boolean) : []),
      want = {};
    for (const k of PF2.AB) {
      const v = Number(A[k]);
      // в старых файлах значения (10, 12, 18…), в новых — модификаторы (+0…+4)
      if (Number.isFinite(v)) want[k] = Math.abs(v) > 7 ? Math.floor((v - 10) / 2) : v;
    }
    const bo = d.boosts;
    bo.cls = ab(B.keyability) || (cls ? cls.key[0] : '');
    bo.bg = list(br.backgroundBoosts).slice(0, 2);
    while (bo.bg.length < 2) bo.bg.push('');
    for (const [k, v] of Object.entries(br.mapLevelledBoosts || {}))
      if (['1', '5', '10', '15', '20'].includes(String(k))) bo['l' + k] = list(v);
    const pbFlaws = list(br.ancestryFlaws);
    if (anc) {
      const fixed = anc.boosts.filter(o => o.length === 1).map(o => o[0]),
        free = br.ancestryFree ? list(br.ancestryFree) : list(br.ancestryBoosts).filter(a => !fixed.includes(a)),
        multi = anc.boosts.filter(o => o.length > 1),
        // свободные повышения раскладываются по вариантам народа по порядку
        left = [...free];
      bo.anc = multi.map(o => {
        const i = left.findIndex(a => o.includes(a));
        return i < 0 ? '' : left.splice(i, 1)[0];
      });
      bo.flaw = pbFlaws.filter(a => !anc.flaws.includes(a));
      // другой способ (два свободных повышения без изъяна): если обычный не дает итог из файла
      const same = () => Object.keys(want).every(k => PF2.attrs(L, d).m[k] === want[k]);
      if (Object.keys(want).length && !same() && free.length === 2) {
        const keep = { anc: bo.anc, flaw: bo.flaw };
        Object.assign(bo, { alt: true, anc: free, flaw: [] });
        if (!same()) Object.assign(bo, { alt: false }, keep);
      }
    }
    // ---------- навыки: обучение и повышения ----------
    const P = B.proficiencies || {},
      SK = Object.keys(PF2.SK),
      pbSk = Object.fromEntries(SK.map(k => [k, rk(P[k])]));
    if (cls)
      (cls.choices || []).forEach(ch => {
        const o = ch.options.find(k => pbSk[k] > 0 && !(bg && bg.skills.includes(k))) || ch.options.find(k => pbSk[k] > 0);
        if (o) d.choices[ch.flag] = o;
      });
    // спасбросок на выбор класса (особенность choice-save): тот, что в файле выше
    // доктрина жреца — по особенностям из файла (Warpriest), иначе первая по умолчанию
    if (cls && (cls.doctrines || []).length && /warpriest/i.test(JSON.stringify(B.specials || []))) d.doctrine = 'warpriest';
    if (cls && cls.prog.some(p => p.t === 'choice-save' && p.level <= lv)) {
      // ранги без «Путей к совершенству»; повышенные спасброски — выбор, легендарный (15 ур.) первым
      const base = PF2.ranks(L, { ...d, saveChoice: null });
      const up = ['fortitude', 'reflex', 'will'].filter(k => rk(P[k]) > (base[k] || 0)).sort((a, b) => rk(P[b]) - rk(P[a]));
      if (up.length) d.saveChoice = PF2.saveChoices({ saveChoice: [up[0], up[1], up[0]] });
    }
    const base = PF2.ranks(L, { ...d, skills: [], inc: {} }).sk;
    d.skills = SK.filter(k => pbSk[k] >= 1 && !base[k]);
    const cur = { ...base };
    d.skills.forEach(k => (cur[k] = 1));
    const need = {};
    SK.forEach(k => pbSk[k] > cur[k] && (need[k] = pbSk[k] - cur[k]));
    const incLv = cls ? cls.levels.skillInc.filter(x => x <= lv) : [];
    for (const L0 of incLv) {
      const cap = L0 >= 15 ? 4 : L0 >= 7 ? 3 : 2,
        k = SK.filter(x => need[x] && cur[x] < cap).sort((a, b) => cur[a] - cur[b])[0];
      if (!k) continue;
      d.inc[L0] = k;
      cur[k]++;
      if (!--need[k]) delete need[k];
    }
    // ---------- знания ----------
    d.lore = (Array.isArray(B.lores) ? B.lores : [])
      .filter(l => Array.isArray(l) && l[0])
      .map(([n, r]) => ({ name: /\blore$/i.test(n) ? String(n) : `${n} Lore`, rank: Math.max(1, rk(r)) }));
    // ---------- черты ----------
    const SL = { ancestry: 'ancestry', class: 'class', skill: 'skill', general: 'general' },
      plan = PF2.plan(L, d),
      open = new Set(plan.filter(r => r.lv <= lv).flatMap(r => r.slots.map(([c, l]) => c + '-' + l))),
      auto = new Set([...((bg && bg.feat) || []), ...((anc && anc.feats) || [])].map(low)),
      extra = [],
      feats = (Array.isArray(B.feats) ? B.feats : [])
        .filter(f => Array.isArray(f) && f[0])
        // сначала черты из обычных ячеек, потом выданные другими чертами и особенностями
        .sort((a, b) => (a[5] === 'standardChoice' ? 0 : 1) - (b[5] === 'standardChoice' ? 0 : 1));
    for (const f of feats) {
      const [name, sub, type, flv] = f;
      if (sub) extra.push(`${name} (${sub})`);
      if (auto.has(low(name))) continue;
      const x = find(L.feats, name);
      if (!x) {
        miss.push('черта ' + name);
        continue;
      }
      const cat = SL[low(type).split(' ')[0]],
        key = cat && `${cat}-${Number(flv) || x.lvl}`;
      if (key && open.has(key) && !d.feats[key]) d.feats[key] = x.id;
      else d.feats['bonus-' + uid()] = x.id;
    }
    if (extra.length) notes.push('Уточнения черт из Pathbuilder: ' + extra.join(', '));
    // ---------- заклинания и фокус ----------
    const casters = Array.isArray(B.spellCasters) ? B.spellCasters : [],
      spIds = new Set(),
      spell = n => {
        const s = find(L.spells, n);
        if (s) spIds.add(s.id);
        else miss.push('заклинание ' + n);
      };
    casters.forEach(c => (c.spells || []).forEach(g => (g.list || []).forEach(spell)));
    const tr = casters.map(c => low(c.magicTradition)).find(t => PF2.TRN[t]);
    if (tr && tr !== PF2.TRAD[d.cls]) d.trad = tr;
    for (const t of Object.values(B.focus || {}))
      for (const a of Object.values(t || {})) [...((a && a.focusCantrips) || []), ...((a && a.focusSpells) || [])].forEach(spell);
    d.spells = [...spIds];
    d.focus.max = Math.max(0, Math.min(3, Number(B.focusPoints) || 0));
    // ---------- снаряжение ----------
    const E = L.equipment || [],
      put = (name, qty, o = {}) => {
        const x = find(E, name);
        let it;
        if (x) {
          it = JSON.parse(JSON.stringify(x));
          delete it.desc;
        } else {
          miss.push('предмет ' + name);
          it = { id: 'loot-' + uid(), name: String(name), type: 'equipment', bulk: 0, lvl: 0, traits: [], price: {} };
        }
        it.uid = uid();
        it.qty = Math.max(1, Number(qty) || 1);
        it.worn = o.worn != null ? !!o.worn : PF2.wearIfFree(d, it);
        if (o.pot) it.potency = Number(o.pot) || 0;
        // руны Pathbuilder: «Striking / Greater Striking / Major Striking», «Resilient / Greater / Major»
        const lvl = t => (/^major/i.test(t) ? 3 : /^greater/i.test(t) ? 2 : t ? 1 : 0);
        if (o.str) it.striking = lvl(String(o.str));
        if (o.res) it.resilient = lvl(String(o.res));
        d.equip.push(it);
      };
    (Array.isArray(B.weapons) ? B.weapons : []).forEach(w => w && w.name && put(w.name, w.qty, { pot: w.pot, str: w.str }));
    (Array.isArray(B.armor) ? B.armor : []).forEach(a => a && a.name && put(a.name, a.qty, { worn: !!a.worn, pot: a.pot, res: a.res }));
    (Array.isArray(B.equipment) ? B.equipment : []).forEach(e => Array.isArray(e) && e[0] && put(e[0], e[1]));
    const runes = [...(B.weapons || []), ...(B.armor || [])]
      .filter(x => x && (x.str || x.res || (x.runes || []).length || x.mat))
      .map(x => `${x.display || x.name}`);
    if (runes.length)
      notes.push(
        'Руны и материалы (в листе учтены потенция, разящий удар и устойчивость; остальные руны и материалы — только в заметке): ' +
          runes.join(', ')
      );
    // ---------- деньги ----------
    const M = B.money || {};
    d.coins = { pp: Number(M.pp) || 0, gp: Number(M.gp) || 0, sp: Number(M.sp) || 0, cp: Number(M.cp) || 0 };
    // ---------- сверка итогов с файлом ----------
    const R = PF2.ranks(L, d),
      RN = PF2.RANK,
      diff = [];
    const PK = {
      perception: 'Восприятие',
      fortitude: 'Стойкость',
      reflex: 'Реакция',
      will: 'Воля',
      simple: 'простое оружие',
      martial: 'воинское оружие',
      advanced: 'особое оружие',
      unarmed: 'безоружные атаки',
      unarmored: 'без доспеха',
      light: 'легкий доспех',
      medium: 'средний доспех',
      heavy: 'тяжелый доспех',
      classDC: 'КС класса',
    };
    for (const [k, n] of Object.entries(PK)) {
      if (P[k] == null) continue;
      const mine = R[k === 'classDC' ? 'classdc' : k] || 0;
      if (mine !== rk(P[k])) diff.push(`${n}: ${RN[mine]} (в файле ${RN[rk(P[k])]})`);
    }
    SK.forEach(k => P[k] != null && R.sk[k] !== pbSk[k] && diff.push(`${PF2.SK[k][0]}: ${RN[R.sk[k]]} (в файле ${RN[pbSk[k]]})`));
    const C = PF2.attrs(L, d).m;
    Object.entries(want).forEach(([k, v]) => C[k] !== v && diff.push(`${PF2.ABN[k]}: ${PF2.sg(C[k])} (в файле ${PF2.sg(v)})`));
    if (diff.length) notes.push('Не совпало с Pathbuilder (лист считает по своим правилам): ' + diff.join('; '));
    const at = B.attributes || {};
    if (Number(at.bonushp)) notes.push(`Дополнительные ОЗ из Pathbuilder: ${at.bonushp} (в листе не прибавлены)`);
    if (Array.isArray(B.pets) && B.pets.length) notes.push('Спутники из Pathbuilder: ' + B.pets.map(p => (p && p.name) || '?').join(', '));
    if (miss.length) notes.unshift('Не найдено в данных приложения: ' + miss.join(', '));
    d.notes = notes.join('\n');
    // ---------- сам персонаж: та же форма, что у нового персонажа PF2e ----------
    const fact = (k, v) => ({ k, v: v == null ? '' : String(v) });
    const langs = (Array.isArray(B.languages) ? B.languages : []).filter(x => x && x !== 'None selected');
    const texts = typeof G$.DEFAULT_TEXTS === 'function' ? G$.DEFAULT_TEXTS() : [];
    if (notes.length)
      texts.push({
        id: uid(),
        title: 'Импорт из Pathbuilder',
        html: notes.map(n => `<p>${esc(n)}</p>`).join(''),
      });
    const c = {
      id: uid(),
      system: S.id || 'pf2e',
      name: String(B.name || '').trim(),
      facts: [
        fact('Возраст', B.age && B.age !== 'Not set' ? B.age : ''),
        fact('Рост', ''),
        fact('Родина', ''),
        fact('Живет', ''),
        ...(B.gender && B.gender !== 'Not set' ? [fact('Пол', B.gender)] : []),
        ...(B.deity && B.deity !== 'Not set' ? [fact('Божество', B.deity)] : []),
        ...(langs.length ? [fact('Языки', langs.join(', '))] : []),
      ],
      portrait: '',
      theme: 'sea-night',
      data: d,
      items: [],
      attacks: [],
      texts,
      journal: [],
      fields: {},
      token:
        typeof G$.blankToken === 'function'
          ? G$.blankToken()
          : { img: '', size: 1, vision: { on: true, bright: 0, dim: 0, dark: 0 }, light: { bright: 0, dim: 0 }, bars: ['phys', 'mana'] },
    };
    if (typeof G$.ensureTpl === 'function') G$.ensureTpl(c, S);
    // список ненайденного — для сообщения после импорта (в файл персонажа не пишется)
    Object.defineProperty(c, 'pbMiss', { value: miss, enumerable: false });
    return c;
  }
  return { detect, toChar, load: S => PF2.lib(S) };
})();
reg({ PF2PB: () => PF2PB });
export { PF2PB };
