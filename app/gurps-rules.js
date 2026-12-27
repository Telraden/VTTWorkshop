import { clone, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
// Правила создания GURPS: требования записей (prereqs), списки заклинаний класса сеттинга, шаблоны расы и класса, проверка персонажа
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-engine.py); имена движка берутся у его объекта.
const { ANAME, calc, lv, nice, qTxt, sName, skillLevel } = GURPS4;
// Заклинания, доступные классу сеттинга: все наборы класса (в том числе альтернативные), школы и добавки набора «на выбор».
// Нет сеттинга с классами — null (ограничения нет). Класс не выбран или не колдует — пустой список.
const classSpells = (S, d) => {
  const X = ((S || {}).lib || {}).setting;
  if (!X || !Array.isArray(X.classes)) return null;
  const K = X.classes.find(k => k.id === (d.origin || {}).cls),
    names = new Set(),
    colleges = [];
  for (const set of (K && K.spells) || []) {
    (set.en || []).forEach(n => names.add(n));
    (set.extra || []).forEach(n => names.add(n));
    (set.list || []).forEach(x => x.en && names.add(x.en));
    (set.colleges || []).forEach(c => colleges.push(c));
  }
  // полный список класса (поле learn в данных сеттинга): школы целиком, отдельные заклинания, исключения и правила по названию
  const Ln = (K && K.learn) || {},
    re = t => (t ? new RegExp(t) : null),
    like = re(Ln.like),
    notLike = re(Ln.notLike);
  (Ln.spells || []).forEach(n => names.add(n));
  (Ln.colleges || []).forEach(c => colleges.push(c));
  const ok = s => {
    const n = String(s.name || '').split(' (')[0];
    if ((Ln.except || []).includes(n)) return false;
    // свое заклинание сеттинга только для отдельных классов (xspells: only — Цепное исцеление только у шамана, путеводитель 7.3),
    // хотя его школа (Лечение) открыта и другим
    if (Array.isArray(s.only) && !s.only.includes(K && K.id)) return false;
    if (names.has(s.name) || names.has(n) || (like && like.test(n))) return true;
    if (notLike && notLike.test(n)) return false;
    return colleges.some(c => (s.college || []).some(q => String(q) === c || String(q).includes(c)));
  };
  return { cls: K || null, names, colleges, note: Ln.note || '', src: Ln.src || '', ok };
};

// ---------- шаблоны расы и класса сеттинга ----------
// Черты, навыки и заклинания шаблона помечаются tpl: 'race' | 'class' и заменяются целиком при смене выбора.
// английское имя расовой или классовой черты по нашему переводу (names.json): правила и проверка повторов ищут его
// («Высокий болевой порог» → High Pain Threshold); уровень и уточнение в скобках при поиске отбрасываются
const revNames = new WeakMap();
// другие русские названия навыков из файлов gmentor: без английского имени навык не подходил к оружию, и Палаш при навыке
// «Широкий меч» 12 бился по умолчанию на 8 (Тирианор, проверка 27.12.2026)
const SKILL_SYN = {
  'Широкий меч': 'Broadsword',
  'Топор и булава': 'Axe/Mace',
  'Двуручный топор и булава': 'Two-Handed Axe/Mace',
  Следопытство: 'Tracking',
};
const enOf = (S, ru, kind = 't') => {
  const N = ((S.lib || {}).names || {})[kind];
  if (!N) return '';
  let R = revNames.get(N);
  if (!R) {
    R = {};
    for (const [en, r] of Object.entries(N)) if (!(r in R)) R[r] = en;
    revNames.set(N, R);
  }
  const b = String(ru)
    .replace(/\s*\(.*\)$/, '')
    .replace(/\s+[−+-]?\d+([.,]\d+)?$/, '')
    .trim();
  return R[ru] || R[b] || (kind === 's' && SKILL_SYN[b]) || '';
};
// то же у персонажей, загруженных раньше: показ — по русской книге, в файл gmentor уходит прежнее название (ruSrc)
const fixSkillSyn = (S, d) => {
  for (const s of d.skills || []) {
    const en = !s.en && !s.ru && SKILL_SYN[s.name];
    if (en) Object.assign(s, synName(S, s.name, en));
  }
};
const synName = (S, nm, en) => {
  const ru = ((((S.lib || {}).names || {}).s || {})[en] || nm).trim();
  return { name: en, ru, ruOrig: true, ...(ru === nm ? {} : { ruSrc: [nm, ru] }) };
};
// ---------- уровневые черты шаблона (Магичность, Запас сил, Дарованная сила…) ----------
// Шаблон сеттинга хранит черту плоско («Магичность 1» — 15 очков). Если у такой черты есть запись в библиотеке с уровнями
// и цена за N уровней совпадает с ценой шаблона, черта строится настоящей записью: en, уровни, цена за уровень. Тогда ее можно
// повышать кнопками ±, добавленная из библиотеки такая же черта складывается с ней в одну запись, а уровень шаблона (lv0)
// остается нижним пределом.
const parseLevelName = nm => {
  const n = String(nm || '').trim();
  let m = n.match(/^(.*?)\s*\((.+)\)\s+(\d+)$/); // «Дарованная сила (Свет) 1»
  if (m) return { base: m[1].trim(), spec: m[2].trim(), lv: Number(m[3]) };
  m = n.match(/^(.*?)\s+(\d+)\s*\((.+)\)$/); // «Запас сил 1 (Мана)»
  if (m) return { base: m[1].trim(), spec: m[3].trim(), lv: Number(m[2]) };
  m = n.match(/^(.*?)\s+(\d+)$/); // «Магичность 1»
  if (m) return { base: m[1].trim(), spec: '', lv: Number(m[2]) };
  return null;
};
// английские названия ресурсов и школ в скобках уровневых черт АвПП (WoW): в экспорте gmentor ключ записи целиком английский
const SPEC_EN = {
  Мана: 'Mana',
  Ярость: 'Rage',
  Природа: 'Nature',
  Свет: 'Light',
  Стихии: 'Elements',
  Концентрация: 'Focus',
  Кураж: 'Energy',
  Водоворот: 'Maelstrom',
  'Сила Света': 'Holy Power',
  'Украденная мана': 'Stolen Mana',
  'Осколки души': 'Soul Shards',
  'Свет, Тьма или Послушание': 'Holy, Shadow or Discipline',
};
const libTrait = (S, en) => ((S.lib || {}).traits || []).find(x => x.name === en);
function levelTrait(S, t, tpl, from) {
  const pr = parseLevelName(t.name);
  if (!pr || !pr.base) return null;
  const en = enOf(S, pr.base),
    L = en && libTrait(S, en);
  if (!L || !(L.can_level || L.points_per_level)) return null;
  const cost = (Number(L.base_points) || 0) + pr.lv * (Number(L.points_per_level) || 0);
  if (cost !== Number(t.pts)) return null;
  const o = clone(L);
  delete o.src;
  const tags = (L.tags || []).filter(x => !/^(Раса|Класс): /.test(x));
  return Object.assign(o, {
    id: uid(),
    name: pr.spec ? `${L.name} (${SPEC_EN[pr.spec] || pr.spec})` : L.name,
    en: L.name,
    ru: pr.spec ? `${pr.base} (${pr.spec})` : pr.base,
    levels: pr.lv,
    lv0: pr.lv,
    tags: [...tags, from],
    local_notes: t.text || L.local_notes || '',
    ...(t.features ? { features: clone(t.features) } : {}),
    tpl,
  });
}
// ключ «та же уровневая черта»: английское имя без скобок + уточнение (Мана = Mana = Magical)
const baseEn = t =>
  String(t.en || t.name || '')
    .replace(/\s*\(.*\)\s*$/, '')
    .trim();
const specKey = t => {
  const m = (String(t.ru || '').match(/\(([^)]+)\)/) || String(t.name || '').match(/\(([^)]+)\)/) || [])[1] || '';
  const k = m.trim().toLowerCase();
  return /^(mana|magical|мана|магия)$/.test(k) ? 'мана' : k;
};
const isLeveled = t => !!t && (t.can_level || t.points_per_level);
// уровневая черта nt добавляется к d.traits: если такая уже есть — складываются уровни, возвращается существующая запись
function mergeLeveled(d, nt) {
  if (!isLeveled(nt)) return null;
  const L = d.traits || [],
    key = baseEn(nt),
    sk = specKey(nt),
    pool = L.filter(x => x !== nt && isLeveled(x) && baseEn(x) === key);
  // без уточнения — к первой такой же черте (запас без названия пополняет названный), с уточнением — к такой же по уточнению
  const ex = pool.find(x => (sk ? specKey(x) === sk : true));
  if (!ex) return null;
  const was = lv(ex);
  ex.levels = was + lv(nt);
  if (ex.lv0 === undefined && ex.tpl) ex.lv0 = was;
  return ex;
}
// разовая правка персонажа (calc, d.tplMig): плоские шаблонные черты → уровневые записи, одинаковые уровневые черты → одна запись
function migrateTpl(S, d) {
  if (!S || !S.lib || !(S.lib.traits || []).length || !Array.isArray(d.traits)) return;
  d.traits = d.traits.map(t => {
    if (!(t.tpl === 'race' || t.tpl === 'class') || t.tplOwn || isLeveled(t) || !t.name || t.levels !== undefined) return t;
    const from = (t.tags || []).find(x => /^(Раса|Класс): /.test(x)) || '',
      r = levelTrait(S, { name: t.name, pts: Number(t.base_points) || 0, text: t.local_notes, features: t.features }, t.tpl, from);
    if (!r) return t;
    r.id = t.id || r.id;
    return r;
  });
  const out = [];
  for (const t of d.traits) {
    const ex = isLeveled(t)
      ? out.find(x => isLeveled(x) && baseEn(x) === baseEn(t) && (specKey(t) === specKey(x) || !specKey(t) || !specKey(x)))
      : null;
    if (ex) {
      const was = lv(ex);
      ex.levels = was + lv(t);
      // запись шаблона остается основной (id, tpl, нижний предел)
      if (!ex.tpl && t.tpl) {
        Object.assign(ex, { tpl: t.tpl, tplOwn: t.tplOwn, lv0: t.lv0 ?? lv(t), id: t.id || ex.id });
        if (t.ru) ex.ru = t.ru;
        if (t.name) ex.name = t.name;
      }
    } else out.push(t);
  }
  d.traits = out;
  d.tplMig = 3;
}
// разовая правка персонажа (calc, d.tplMark): черты расы и класса сеттинга без метки шаблона (персонажи, собранные до меток, и импорт,
// где класс узнан по id) распознаются по данным расы и класса (avpp.json → races/classes → traits) и получают tpl и метку «Раса: …» /
// «Класс: …». Очки не меняются: цена, уровни и модификаторы остаются как были; нижний предел уровня (lv0) — не выше нынешнего уровня.
// Если черта шаблона у персонажа уже есть с меткой, такая же своя черта остается своей
const tkNorm = v =>
  String(v || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
// «Дарованная сила (Свет) 1» → «дарованная сила (свет)»; «Запас сил 1 (Мана)» → «запас сил (мана)»; «Магичность 1» → «магичность»
const tkBase = v => {
  const p = parseLevelName(v);
  return tkNorm(p ? (p.spec ? `${p.base} (${p.spec})` : p.base) : v);
};
const tkKeys = (S, t) => {
  const K = new Set();
  for (const v of [t.name, t.ru, t.en]) if (v) [tkNorm(v), tkBase(v)].forEach(x => x && K.add(x));
  const p = parseLevelName(t.name),
    en = enOf(S, p ? p.base : t.name);
  if (en) {
    K.add(tkNorm(en));
    if (p && p.spec) K.add(tkNorm(`${en} (${SPEC_EN[p.spec] || p.spec})`));
  }
  return K;
};
function markOrigin(S, d) {
  const X = (S && S.lib && S.lib.setting) || null;
  if (!X || !Array.isArray(d.traits)) return;
  const o = d.origin || {},
    R = (X.races || []).find(r => r.id === o.race),
    K = (X.classes || []).find(k => k.id === o.cls);
  const mark = (src, tpl, lab) => {
    for (const st of src || []) {
      const want = tkKeys(S, st),
        hit = t => [...tkKeys(S, t)].some(k => want.has(k));
      if (d.traits.some(t => t.tpl === tpl && hit(t))) continue;
      const t = d.traits.find(x => !x.tpl && hit(x));
      if (!t) continue;
      t.tpl = tpl;
      t.tags = [...(t.tags || []).filter(x => !/^(Раса|Класс): /.test(String(x))), lab];
      const p = parseLevelName(st.name);
      if (p && isLeveled(t) && t.lv0 === undefined) t.lv0 = Math.min(p.lv, lv(t));
    }
  };
  if (R) mark(R.traits, 'race', 'Раса: ' + R.name);
  if (K) mark(K.traits, 'class', 'Класс: ' + K.name);
  d.tplMark = 1;
}
// разовая правка персонажа (calc, d.skMig): навыки шаблона класса, собранные до 12.12.2026, — чистые названия.
// «Топор/Булава (булавы)» → «Топор/Булава» с заметкой «булавы»; «Лук (дворфы и гоблины — …)» → «Лук»; «Рассекатель чар (одноручный)» →
// «Рассекатель чар, одноручный» (так его ждет оружие и навык сеттинга). Очки, сложность и метки не меняются
function fixClassSkills(S, d) {
  const X = (S && S.lib && S.lib.setting) || null;
  if (!X || !Array.isArray(d.skills)) return;
  const notes = [];
  for (const K of X.classes || []) for (const k of K.skills || []) if (k.note) notes.push([k.name, k.note]);
  for (const sk of d.skills) {
    if (!(sk.tpl === 'class' || (sk.tags || []).some(x => /^Класс: /.test(String(x))))) continue;
    const nm = String(sk.name || '');
    if (nm === 'Рассекатель чар (одноручный)') {
      sk.name = 'Рассекатель чар, одноручный';
      continue;
    }
    const m = /^(.+?) \(дворфы и гоблины — /.exec(nm);
    if (m) {
      sk.name = m[1];
      continue;
    }
    const hit = notes.find(([n, note]) => nm === `${n} (${note})`);
    if (!hit) continue;
    sk.name = hit[0];
    const ln = String(sk.local_notes || '');
    if (!ln.includes(hit[1])) sk.local_notes = ln ? `${hit[1]}; ${ln}` : hit[1];
  }
  d.skMig = 1;
}
// навык шаблона «Лук» по расе (АвПП 7.1): дворфу и гоблину — «Огнестрельное оружие (мушкет)», ЛВ/Л, остальным — «Лук»
const GUN_SKILL = { name: 'Огнестрельное оружие (мушкет)', en: 'Guns', spec: 'Musket', attr: 'dx', diff: 'e' };
const gunRace = d => ['дворф', 'гоблин'].includes((d.origin || {}).race) || /^(дворф|гоблин)/i.test(String(d.raceName || '').trim());
// разовая правка (27.12.2026, замечание автора): у персонажей, собранных или импортированных раньше, в названии навыка осталась
// оговорка «Лук (дворфы и гоблины — Огнестрельное оружие (мушкет) ЛВ вместо Лука)», а дворфу и гоблину шаблон класса дал «Лук».
// Очки прежние
function fixBowRace(S, d) {
  const gun = gunRace(d);
  for (const sk of d.skills || []) {
    const nm = String(sk.name || ''),
      // русское имя — в name или, у перенесенных с английскими именами, в ru
      note = [nm, sk.ru].some(x => /^Лук\s*\(дворфы и гоблины/i.test(String(x || '')));
    if (!note && !(gun && sk.tpl === 'class' && (sk.en === 'Bow' || nm === 'Лук'))) continue;
    if (gun) {
      delete sk.ru;
      Object.assign(sk, {
        name: GUN_SKILL.name,
        en: GUN_SKILL.en,
        specialization: GUN_SKILL.spec,
        difficulty: `${GUN_SKILL.attr}/${GUN_SKILL.diff}`,
      });
    } else if (sk.ru) sk.ru = 'Лук';
    else sk.name = 'Лук';
    // прежние подмены «от чего считать» относились к другому навыку
    if (gun) delete sk.defaults;
  }
}
function applyOrigin(S, d) {
  const X = (S.lib || {}).setting;
  if (!X) return;
  const o = (d.origin = d.origin || {}),
    R = X.races.find(r => r.id === o.race),
    K = X.classes.find(k => k.id === o.cls);
  ['traits', 'skills', 'spells'].forEach(k => (d[k] = (d[k] || []).filter(x => !x.tpl || x.tpl === 'wealth' || x.tplOwn)));
  const trait = (t, tpl, from) =>
    levelTrait(S, t, tpl, from) || {
      id: uid(),
      name: t.name,
      ...(t.en || enOf(S, t.name) ? { en: t.en || enOf(S, t.name) } : {}),
      base_points: t.pts,
      tags: [t.pts < 0 ? 'Disadvantage' : 'Advantage', from],
      local_notes: t.text || '',
      ...(t.features ? { features: clone(t.features) } : {}),
      tpl,
    };
  // модификатор размера расы (таурен +1) — в размер персонажа: от него скидка на СЛ и ЕЖ (Basic Set, с. 15, 16, 19);
  // при смене расы снимается, если его ставила раса
  const smT = R && R.traits.find(t => /^Модификатор размера\s*[+−-]?\d+/.test(t.name));
  if (smT) {
    // «−2» в данных — типографский минус
    d.sm = Number((smT.name.replace(/−/g, '-').match(/([+-]?\d+)\s*$/) || [])[1]) || 0;
    d.smRace = true;
  } else if (d.smRace) {
    d.sm = 0;
    delete d.smRace;
  }
  // название расы — для куклы брони и случайного имени; свое название (не расы сеттинга) не трогаем
  const names = X.races.map(r => r.name);
  if (R) d.raceName = R.name;
  else if (names.includes(d.raceName)) d.raceName = '';
  if (R) {
    R.traits.forEach(t => d.traits.push(trait(t, 'race', 'Раса: ' + R.name)));
    const op = R.options && R.options.items[Number(o.opt || 0)];
    if (op)
      d.traits.push(
        trait(
          {
            name: `${R.options.title}: ${op.name}`,
            ...(op.en ? { en: `${R.options.en || R.options.title}: ${op.en}` } : {}),
            pts: op.pts,
            text: op.text,
          },
          'race',
          'Раса: ' + R.name
        )
      );
  }
  if (K) {
    K.traits.forEach(t => d.traits.push(trait(t, 'class', 'Класс: ' + K.name)));
    const gun = gunRace(d);
    K.skills
      .map(k => (gun && k.en === 'Bow' ? { ...GUN_SKILL, pts: k.pts } : k))
      .forEach(k =>
        d.skills.push({
          id: uid(),
          // заметка шаблона («кистевое», «булавы») — в заметку навыка, не в название: по названию навык ищут оружие и группы листа
          name: k.name,
          ...(k.note ? { local_notes: k.note } : {}),
          difficulty: k.attr + '/' + k.diff,
          points: k.pts,
          tags: ['Класс: ' + K.name],
          tpl: 'class',
          ...(k.en ? { en: k.en } : {}),
          ...(k.spec ? { specialization: k.spec } : {}),
        })
      );
    const sets = K.spells || [],
      hasAlt = sets.some(x => x.alt),
      chosen = hasAlt ? sets.filter((x, n) => (x.alt || n === 0 ? n === Number(o.set || 0) : true)) : sets;
    chosen.forEach(set => {
      // набор с выбором (шаман АвПП): тотем из списка или заклинание из школ класса; пока не выбрано — строка-напоминание
      if (!set.choose) return;
      const v = (o.pick || {})[sets.indexOf(set)],
        cut = t => String(t || '').split(/\. Трудное/)[0];
      if (set.choose === 'totem') {
        const t = set.list.find(x => x.name === v),
          base = t && t.analog && (S.lib.spells || []).find(x => x.name === t.analog);
        d.spells.push({
          ...(base
            ? clone(base)
            : {
                difficulty: 'iq/h',
                spell_class: '',
                casting_cost: '',
                maintenance_cost: '',
                casting_time: '',
                duration: '',
                power_source: 'Arcane',
              }),
          id: uid(),
          // у тотемов и заклинаний сеттинга есть английское название (enName): в name оно, русское — в ru, как у заклинаний библиотеки
          name: t ? t.enName || t.name : 'Тотем: не выбран',
          ...(t && t.enName ? { ru: t.name } : {}),
          college: [t ? t.college : 'Тотемы'],
          local_notes: t ? t.text : cut(set.text),
          reference: X.name || '',
          points: set.pts || 1,
          tpl: 'class',
        });
      } else {
        const L = v && (S.lib.spells || []).find(x => x.id === v);
        d.spells.push(
          L
            ? { ...clone(L), id: uid(), points: set.pts || 1, tpl: 'class' }
            : {
                id: uid(),
                name: 'Заклинание на выбор: не выбрано',
                difficulty: 'iq/h',
                college: ['Сеттинг'],
                local_notes: cut(set.text),
                reference: X.name || '',
                points: set.pts || 1,
                tpl: 'class',
              }
        );
      }
    });
    chosen.forEach(set =>
      (set.choose ? [] : set.list || []).forEach(sp => {
        const L = sp.en && (S.lib.spells || []).find(x => x.name === sp.en);
        d.spells.push(
          L
            ? {
                ...clone(L),
                id: uid(),
                points: 1,
                ...(sp.name ? { ru: sp.name } : {}),
                local_notes: [sp.name, sp.text].filter(Boolean).join(': '),
                tpl: 'class',
              }
            : {
                id: uid(),
                name: sp.enName || sp.name,
                ...(sp.enName ? { ru: sp.name } : {}),
                difficulty: sp.hard ? 'iq/vh' : 'iq/h',
                college: [sp.college || X.name || 'Сеттинг'],
                spell_class: sp.cls || '',
                casting_cost: '',
                maintenance_cost: '',
                casting_time: '',
                duration: '',
                power_source: 'Arcane',
                local_notes: sp.text || '',
                reference: X.name || '',
                points: 1,
                tpl: 'class',
              }
        );
      })
    );
  }
}

// Требования заклинаний (данные GCS, книга Magic): проверка по персонажу и текст требования.
// Оговорка «Magery одной школы» читается из заметки и модификаторов черты.
const cmpS = (c, have) => {
  if (!c || !c.compare) return true;
  const q = String(c.qualifier || '').toLowerCase(),
    v = String(have || '').toLowerCase();
  return (
    {
      is: v === q,
      is_not: v !== q,
      starts_with: v.startsWith(q),
      ends_with: v.endsWith(q),
      contains: v.includes(q),
      does_not_contain: !v.includes(q),
    }[c.compare] ?? true
  );
};

const cmpN = (c, n) =>
  !c || !c.compare ? n >= 1 : ({ at_least: n >= c.qualifier, at_most: n <= c.qualifier, is: n === c.qualifier }[c.compare] ?? true);

// английские названия записей персонажа: данные хранят английские (как GCS), но персонаж из другой программы мог прийти
// с русскими — тогда название ищется в словаре names.json в обратную сторону
const REV = new WeakMap();
const enNames = (kind, name) => {
  const nm = String(name || '');
  if (!LAST_S || !/[А-Яа-яЁё]/.test(nm)) return [nm];
  const N = (LAST_S.lib || {}).names || {};
  let r = REV.get(N);
  if (!r) {
    r = {};
    for (const k of ['t', 's', 'p']) {
      r[k] = {};
      for (const [en, ru] of Object.entries(N[k] || {})) r[k][String(ru).toLowerCase()] = en;
    }
    REV.set(N, r);
  }
  const m = nm.match(/^(.*?)(?: \((.*)\))?$/) || [],
    full = r[kind][nm.toLowerCase()],
    base =
      r[kind][
        String(m[1] || nm)
          .trim()
          .toLowerCase()
      ];
  return full ? [nm, full] : base ? [nm, base + (m[2] ? ` (${m[2]})` : '')] : [nm];
};
const cmpAny = (c, names) => names.some(n => cmpS(c, n));

// требование с битыми полями (из чужого файла) не ломает лист: считается выполненным, в списке не показывается
function preCheck(d, C, p) {
  try {
    return preCheck0(d, C, p);
  } catch (e) {
    console.warn('требование не разобрано', p, e);
    return { ok: true, txt: '' };
  }
}
function preCheck0(d, C, p) {
  if (!p) return { ok: true, txt: '' };
  // требование только для части технологических уровней («при ТУ 8 и выше», «при ТУ до 4»): у других ТУ его нет
  if (p.when_tl && !cmpN(p.when_tl, Number(d.tl) || 0)) return { ok: true, txt: '' };
  if (p.type === 'prereq_list') {
    const R = (p.prereqs || []).map(x => preCheck(d, C, x)).filter(r => r.txt);
    if (!R.length) return { ok: true, txt: '' };
    // одинаковые по тексту варианты (Magery обычная и одной школы) показываются один раз
    const T = [...new Set(R.map(r => (R.length > 1 && r.list ? `(${r.txt})` : r.txt)))];
    return { ok: p.all ? R.every(r => r.ok) : R.some(r => r.ok), txt: T.join(p.all ? ' и ' : ' или '), list: T.length > 1 };
  }
  const sp = d.spells || [],
    need = (p.quantity || {}).qualifier || 1;
  if (p.type === 'spell_prereq') {
    const n =
      p.sub_type === 'college_count'
        ? new Set(sp.flatMap(x => x.college || [])).size
        : sp.filter(x =>
            p.sub_type === 'name'
              ? cmpAny(p.qualifier, [x.name, x.en, ...enNames('p', x.name), ...(x.replaces || [])])
              : p.sub_type === 'college'
                ? (x.college || []).some(k => cmpS(p.qualifier, k))
                : p.sub_type === 'tag'
                  ? (x.tags || []).some(k => cmpS(p.qualifier, k))
                  : true
          ).length;
    const txt =
      p.sub_type === 'college_count'
        ? `заклинания из ${need} школ`
        : p.sub_type === 'college'
          ? `${need} закл. школы ${qTxt(p.qualifier)}`
          : p.sub_type === 'name' && p.qualifier && p.qualifier.compare
            ? (need > 1 ? need + ' закл. ' : '') + qTxt(p.qualifier)
            : `любые ${need} закл.` + (p.sub_type === 'tag' ? ` с меткой ${qTxt(p.qualifier)}` : '');
    return { ok: (cmpN(p.quantity, n) === true) === (p.has !== false), txt: (p.has === false ? 'нет: ' : '') + txt };
  }
  if (p.type === 'trait_prereq') {
    const hit = (d.traits || []).some(
      t =>
        cmpAny(p.name, [t.name, t.en, ...enNames('t', t.name), ...(t.replaces || [])]) &&
        (!p.level || cmpN(p.level, lv(t))) &&
        // модификатор с пометкой (язык: «Written» + «Native») сравнивается как «Written (Native)», как в GCS
        cmpS(
          p.notes,
          [
            t.note,
            t.local_notes,
            ...(t.mods || []).filter(m => m.on).map(m => (m.note || m.notes ? `${m.name} (${m.note || m.notes})` : m.name)),
          ]
            .filter(Boolean)
            .join(' ')
        )
    );
    // пометка из требования («Written (Native» в GCS без закрывающей скобки) — через двоеточие, скобки выровнены
    const nq = p.notes && p.notes.compare === 'contains' ? String(p.notes.qualifier || '') : '',
      one = nq ? `: ${nq}${(nq.match(/\(/g) || []).length > (nq.match(/\)/g) || []).length ? ')' : ''}` : '';
    return {
      ok: hit === (p.has !== false),
      txt:
        (p.has === false ? 'нет черты ' : '') + `${(p.name || {}).qualifier || ''}${p.level ? ' ' + (p.level.qualifier ?? '') : ''}${one}`,
    };
  }
  // N языков на уровне не ниже заданного (M46, Gift of Tongues / Gift of Letters): черты «Language: …» (или «Язык: …»)
  // с включенным модификатором Spoken/Written и пометкой Accented или Native, как их пишет GCS
  if (p.type === 'lang_prereq') {
    const lv = p.levels || ['Accented', 'Native'],
      n = (d.traits || []).filter(
        t =>
          [t.name, t.en].some(x => /^(language|язык)\s*:/i.test(String(x || ''))) &&
          (t.mods || []).some(m => m.on && m.name === p.mode && lv.includes(String(m.note || m.notes || '')))
      ).length,
      need = (p.quantity || {}).qualifier || 1;
    return {
      ok: cmpN(p.quantity, n),
      txt: `${need} языка (${p.mode === 'Written' ? 'письменность' : 'устная речь'} с акцентом или родная), есть ${n}`,
    };
  }
  if (p.type === 'attribute_prereq') {
    const v = (Number(C[p.which]) || 0) + (p.combined_with ? Number(C[p.combined_with]) || 0 : 0);
    return {
      ok: cmpN(p.qualifier, v),
      txt: `${ANAME[p.which] || p.which}${p.combined_with ? ' + ' + (ANAME[p.combined_with] || p.combined_with) : ''} от ${(p.qualifier || {}).qualifier ?? ''}`,
    };
  }
  if (p.type === 'skill_prereq') {
    // навык засчитывается и через навык-универсал («Наука!»), если в его списке covers есть нужный навык
    const fits = k => !p.level || cmpN(p.level, skillLevel(d, k, C).lvl || 0);
    // профессия сеттинга засчитывается за навык GURPS, который она заменяет (АвПП: Кузнечное дело — за Кузнеца)
    const RB = (LAST_S && LAST_S.lib && LAST_S.lib.replBy) || null,
      alias = k => (RB ? [...RB].filter(([, e]) => e === k.en || e === k.name).map(([r]) => r.split('|')[0]) : []);
    const hit = (d.skills || []).some(
      k =>
        (cmpAny(p.name, [k.name, k.en, ...enNames('s', k.name), ...alias(k), ...(k.replaces || [])]) ||
          (/!\s*$/.test(String(k.name || '')) && (k.covers || []).some(n => cmpS(p.name, n)))) &&
        fits(k)
    );
    const q = String((p.name || {}).qualifier || ''),
      Q = q.replace(/(^|[\s/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase()),
      setSk = LAST_S && LAST_S.lib && (LAST_S.lib.skills || []).find(x => x.src === 'S' && x.en === Q),
      ru = (setSk && setSk.name) || (LAST_S && GURPS4.ruName(LAST_S, 's', { name: Q })) || Q;
    return { ok: hit === (p.has !== false), txt: `навык ${ru}${p.level ? ' от ' + (p.level.qualifier ?? '') : ''}` };
  }
  return { ok: true, txt: '' };
}

// требования записи: свои (у взятой из библиотеки записи они скопированы) или из библиотеки по названию;
// справочник «название → требования» строится один раз на библиотеку
const preIndex = L => {
  if (!L._pre) {
    const M = new Map();
    for (const [k, list] of [
      ['p', L.spells],
      ['o', L.traits],
      ['o', L.skills],
    ])
      for (const x of list || []) {
        const key = k + x.name;
        if (!M.has(key)) M.set(key, []);
        M.get(key).push({ spec: String(x.specialization || '').toLowerCase(), pre: x.prereqs || null });
      }
    Object.defineProperty(L, '_pre', { value: M, enumerable: false });
  }
  return L._pre;
};
// требования записи персонажа по библиотеке: та же специализация; если специализации различаются требованиями,
// а у персонажа другая — требований нет; если у всех вариантов одно и то же — оно
const preOf = (S, x) => {
  const V = preIndex(S.lib || {}).get((x.college ? 'p' : 'o') + x.name);
  if (!V || !V.length) return null;
  const sp = String(x.specialization || '').toLowerCase(),
    same = V.find(v => v.spec && v.spec === sp);
  if (same) return same.pre;
  const J = new Set(V.map(v => JSON.stringify(v.pre)));
  if (J.size === 1) return V[0].pre;
  const plain = V.find(v => !v.spec);
  return plain ? plain.pre : null;
};
let LAST_S = null;

// уровень силы заклинателя в сеттинге: Магичность или Дарованная сила (уровень — в поле levels или числом в конце названия)
const powerLv = d =>
  (d.traits || [])
    .filter(t => /^(Дарованная сила|Магичность|Magery|Power Investiture)/i.test(t.name || ''))
    .reduce((m, t) => Math.max(m, Number(t.levels) || Number((String(t.name).match(/(\d+)\s*$/) || [])[1]) || 0), 0);

// список класса и разбор Магичности в требованиях — один раз на отрисовку, а не на каждое из сотен заклинаний
const csMemo = { S: null, d: null, cls: null, t: 0, v: null },
  mgMemo = new WeakMap();
const classSpellsFast = (S, d) => {
  const cls = (d.origin || {}).cls,
    now = Date.now();
  if (csMemo.S !== S || csMemo.d !== d || csMemo.cls !== cls || now - csMemo.t > 250)
    Object.assign(csMemo, { S, d, cls, t: now, v: classSpells(S, d) });
  return csMemo.v;
};
const MG_RE = /"qualifier":"magery"\},"level":\{"compare":"at_least","qualifier":(\d+)/g;
const mageryNeed = pr => {
  const calc = () => [...JSON.stringify(pr || '').matchAll(MG_RE)].map(m => Number(m[1]));
  if (!pr || typeof pr !== 'object') return calc();
  if (!mgMemo.has(pr)) mgMemo.set(pr, calc());
  return mgMemo.get(pr);
};
// s.gmOnly (сеттинг: заклинание только с разрешения ведущего) — еще одно требование сверх обычных, у любого класса
const spellPre = (S, d, C, s) => {
  const r = spellPre0(S, d, C, s);
  if (!s.gmOnly) return r;
  const g = preCheck(d, C, s.gmOnly);
  return { ok: r.ok && g.ok, txt: [r.txt, g.txt].filter(Boolean).join(' и ') };
};
const spellPre0 = (S, d, C, s) => {
  LAST_S = S;
  const pr = s.prereqs || preOf(S, s),
    CS = s.college ? classSpellsFast(S, d) : null,
    Ln = CS && CS.cls && CS.cls.learn;
  if (Ln && Ln.power) {
    // сеттинг с классами (АвПП): уровень силы из списка класса, иначе — требование Магичности из GURPS Magic; у классов веры
    // и у разрушителя чар цепочки заклинаний не нужны (путеводитель, «Магия и ресурсы классов»)
    const nm = String(s.name || '').split(' (')[0],
      mg = mageryNeed(pr),
      need = (Ln.need || {})[nm] ?? (mg.length ? Math.min(...mg) : 0),
      pw = powerLv(d),
      okP = pw >= need,
      tP = need ? `${Ln.power} ${need}` : '';
    if (Ln.noChain) return { ok: okP, txt: tP };
    // маг и чернокнижник: цепочки по книге; Магичность сеттинга засчитывается как Magery
    const r = preCheck({ ...d, traits: [...(d.traits || []), { name: 'Magery', levels: pw }] }, C, pr),
      t = r.txt.replace(/^\((.*)\)$/, '$1');
    return { ok: r.ok && okP, txt: (Ln.need || {})[nm] && !/magery/i.test(t) ? [tP, t].filter(Boolean).join(' и ') : t };
  }
  const r = preCheck(d, C, pr);
  return { ok: r.ok, txt: r.txt.replace(/^\((.*)\)$/, '$1') };
};

// Этап персонажа. 'create' — создание: действуют стартовые лимиты (пределы недостатков и причуд, потолок очков в навыке по правилу сеттинга);
// 'play' — игра: лимиты старта не действуют, очки тратятся из заработанных (Basic Set, «Improvement Through Adventure», с. 290).
// Явное поле d.phase главнее. Без него: идет мастер (c.wiz) → создание; иначе — игра (старые персонажи и импорт).
const phaseOf = (d, c) => {
  const p = d && d.phase;
  if (p === 'create' || p === 'play') return p;
  return c && c.wiz ? 'create' : 'play';
};
const PHASE_RU = { create: 'Создание', play: 'Игра' };
// выдать очки в «Заработано»: запись в журнал и общий итог (то же делает кнопка «+ очки» на листе)
function grantPts(d, n, why) {
  n = Number(n) || 0;
  if (!n) return 0;
  (d.ptsLog = Array.isArray(d.ptsLog) ? d.ptsLog : []).push({
    when: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
    pts: n,
    why: why || 'Заработано',
  });
  d.total = (Number(d.total) || 0) + n;
  return n;
}
// сменить этап; при возврате в создание заработанные очки остаются в журнале
function setPhase(d, p) {
  d.phase = p === 'create' ? 'create' : 'play';
  return d.phase;
}

function validate(S, d, c) {
  const C = calc(d),
    ph = phaseOf(d, c),
    play = ph === 'play',
    out = [],
    add = (ok, step, text, more) => out.push({ ok, step, text, ...(more || {}) });
  add(!!(c.name || '').trim(), 'name', 'У персонажа есть имя');
  if (play)
    // игра: нехватка очков — не нарушение правил, а предложение добавить очки в «Заработано» (кнопка в окне и на листе)
    add(
      C.pts.left >= 0,
      'done',
      C.pts.left >= 0
        ? `Очки в пределах: потрачено ${C.pts.spent} из ${d.total}`
        : `Не хватает ${-C.pts.left} оч. Добавить в «Заработано»?`,
      C.pts.left >= 0 ? null : { act: 'needpts', need: -C.pts.left }
    );
  else
    add(
      C.pts.left >= 0,
      'done',
      C.pts.left >= 0 ? `Очки в пределах: потрачено ${C.pts.spent} из ${d.total}` : `Перерасход очков: ${-C.pts.left}`
    );
  // пределы недостатков и причуд — только при создании (Basic Set, с. 11, 162); в игре новые недостатки очков не дают (с. 291)
  if (!play)
    add(
      C.pts.disCount >= (Number(d.dlimit) || -75),
      'traits',
      `Недостатки: ${C.pts.disCount} (предел ${d.dlimit})${C.pts.disAttr ? `; из них сниженные атрибуты ${C.pts.disAttr}` : ''}${
        C.pts.disRace ? `; расовые ${C.pts.disRace} в предел не входят` : ''
      }`
    );
  {
    // Запас сил (мана, Ярость): размер не больше ИН плюс уровень Дарованной силы или Магичности (путеводитель АвПП, «Запас сил»)
    {
      const sum = (GURPS4.reservesOf ? GURPS4.reservesOf(d) : []).reduce((n, r) => n + r.max, 0),
        lim = C.iq + powerLv(d);
      if (sum && (S.lib || {}).setting) add(sum <= lim, 'traits', `Запас сил: ${sum} (предел ${lim}: ИН ${C.iq} + сила ${powerLv(d)})`);
    }
    const X = (S.lib || {}).setting;
    if (X) {
      const o = d.origin || {},
        R = X.races.find(r => r.id === o.race),
        K = X.classes.find(k => k.id === o.cls),
        cap = (X.rules || {}).skillCap;
      add(!!R, 'origin', R ? `Раса: ${R.name}` : 'Выбрана раса');
      add(
        !!K || (R && !R.classes.length),
        'origin',
        K ? `Класс: ${K.name}` : R && !R.classes.length ? 'Эта раса играет без класса' : 'Выбран класс'
      );
      if (R && K) add(K.races.includes(R.name), 'origin', `Класс «${K.name}» доступен расе «${R.name}»`);
      if (cap && !play) {
        const over = (d.skills || []).filter(s => !s.tech && (Number(s.points) || 0) > cap);
        add(
          !over.length,
          'skills',
          over.length
            ? `На старте не больше ${cap} очков в навыке: ${over.map(s => s.name).join(', ')}${
                c && c.wiz ? '' : '. Для прокачки нажми «Начать игру»'
              }`
            : `В навыках не больше ${cap} очков на старте`
        );
      }
    }
  }
  // расовые причуды в предел не входят — как и расовые недостатки
  if (!play)
    add(
      C.pts.quirk - (C.pts.quirkRace || 0) >= (Number(d.qlimit) || -5),
      'traits',
      `Причуды: ${C.pts.quirk - (C.pts.quirkRace || 0)} (предел ${Number(d.qlimit) || -5})`
    );
  {
    for (const [key, step, title] of [
      ['spells', 'spells', 'Заклинания'],
      ['traits', 'traits', 'Черты'],
      ['skills', 'skills', 'Навыки'],
    ]) {
      const miss = (d[key] || []).map(x => [x, spellPre(S, d, C, x)]).filter(x => !x[1].ok);
      if (miss.length)
        add(
          false,
          step,
          `${title} без выполненных требований: ` +
            [
              ...new Set(
                miss.map(
                  ([x, r]) =>
                    `${GURPS4.ruName(S, key === 'spells' ? 'p' : key === 'traits' ? 't' : 's', x) || nice(x.name)}${x.specialization && !String(GURPS4.ruName(S, 's', x) || '').includes('(') ? ' (' + x.specialization + ')' : ''} (нужно: ${r.txt})`
                )
              ),
            ].join('; ')
        );
    }
  }
  // выбор из шаблона класса (тотем шамана, заклинание на выбор) еще не сделан — строка-напоминание не должна пройти «Итог»
  const unpicked = [...(d.spells || []), ...(d.traits || [])].filter(x => /: не выбран[оа]?$/.test(String(x.name || '')));
  add(
    !unpicked.length,
    'origin',
    unpicked.length
      ? 'Сделай выбор на шаге «Раса и класс»: ' + unpicked.map(x => x.name.replace(/: не выбран[оа]?$/, '')).join(', ')
      : 'Выбор класса сделан'
  );
  // юный дракон: облик, в котором он ходит (от него зависит кукла брони)
  if (GURPS4.isDragon({ data: d }))
    add(!!d.dollForm, 'origin', d.dollForm ? 'Облик дракона выбран' : 'Юный дракон: выбери облик, в котором он ходит (шаг «Раса и класс»)');
  const noName = (d.traits || []).filter(t => /@/.test(t.name));
  add(!noName.length, 'traits', noName.length ? 'Уточни названия черт: ' + noName.map(t => t.name).join(', ') : 'Названия черт уточнены');
  const noSpec = (d.skills || []).filter(
    s => /@/.test(s.specialization || '') || /@/.test(s.name) || (s.tech && /@/.test((s.default || {}).name || ''))
  );
  add(
    !noSpec.length,
    'skills',
    noSpec.length ? 'Не указана специализация или навык техники: ' + noSpec.map(sName).join(', ') : 'Специализации указаны'
  );
  return out;
}
// ---------- союзники сеттинга (allies.json): шаблон существа → данные персонажа ----------
// Бюджет союзника — доля очков героя (Basic Set, с. 36): 25% от базы сеттинга (rules.points) = 37,5 → 37 очков (целые очки, вниз).
// Книга (B36) задает только долю очков; пределы недостатков и причуд берутся теми же 25% (решение по замечанию автора).
// Черты берутся из библиотеки, если есть запись и цена совпадает с шаблоном (тогда у них работают уровни, оружие, правила школ),
// иначе остаются плоской чертой с ценой шаблона, как классовые черты. Навык без записи в библиотеке — плоский навык.
// Возвращает { d, miss, budget, spent, A }: d — данные персонажа GURPS, miss — записи, собранные плоско.
function buildAlly(S, id) {
  const X = (S.lib || {}).setting,
    A = X && (X.allies || []).find(a => a.id === id || a.name === id);
  if (!A) return null;
  const base = Number((X.rules || {}).points) || 150,
    budget = Math.floor((base * (Number(A.pct) || 25)) / 100),
    miss = [],
    pc = (Number(A.pct) || 25) / 100,
    // пределы союзника — те же 25% от пределов героя (−75 → −18,75; −5 → −1,25), округление к нулю: предел не выше доли
    dlimit = Math.trunc((Number((X.rules || {}).dlimit) || -75) * pc),
    qlimit = Math.trunc((Number((X.rules || {}).qlimit) || -5) * pc),
    d = { total: budget, dlimit, qlimit, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [], allyOf: A.id };
  for (const k of ['st', 'dx', 'iq', 'ht']) d.attrs[k] = (A.attrs[k] || 10) - 10;
  // атрибуты беса — расовые (цена шаблона), сниженная СЛ в предел личных недостатков не входит
  d.tplAttr = { ally: { kind: 'race', attrs: { ...d.attrs } } };
  if (A.sm) d.sm = A.sm;
  d.raceName = A.name;
  const tags = A.tags || [],
    from = 'Союзник: ' + A.name;
  for (const t of A.traits || []) {
    // «Сопротивление школе (Огонь)» — запись кампании с @Школа@ в названии
    const en = t.en === 'School Resistance (Fire)' ? 'Сопротивление школе (@Школа@)' : t.en,
      L = en && libTrait(S, en);
    let o = null;
    if (L) {
      o = clone(L);
      delete o.src;
      o.id = uid();
      if (t.levels) o.levels = t.levels;
      if (t.ru) o.ru = t.ru;
      if (en !== t.en) o.name = t.name;
      o.tags = [...(L.tags || []).filter(x => !/^(Раса|Класс): /.test(x)), from];
      if (t.text) o.local_notes = t.text;
      if (GURPS4.traitCost(o) !== t.pts) o = null;
    }
    if (!o) {
      if (t.en) miss.push(t.name);
      o = {
        id: uid(),
        name: t.name,
        ...(t.en ? { en: t.en } : {}),
        base_points: t.pts,
        tags: [t.pts < 0 ? 'Disadvantage' : 'Advantage', from],
        local_notes: t.text || '',
      };
    }
    // недостатки шаблона беса — расовые (решение автора): в предел личных недостатков не входят
    if (t.pts < 0) {
      o.tpl = 'race';
      o.tags = [...(o.tags || []).filter(x => !/^(Раса|Класс): /.test(x)), 'Раса: ' + A.name];
    }
    d.traits.push(o);
  }
  for (const k of A.skills || []) {
    const L = ((S.lib || {}).skills || []).find(x => x.name === k.en && (!k.spec || x.specialization === k.spec));
    if (!L) miss.push(k.name);
    d.skills.push({
      ...(L ? clone(L) : { difficulty: k.attr + '/' + k.diff, tags: ['Союзник'] }),
      id: uid(),
      ...(L ? {} : { name: k.name }),
      points: k.pts,
    });
    delete d.skills[d.skills.length - 1].src;
  }
  const spent = calc(d).pts.spent;
  return { d, miss, budget, base, dlimit, qlimit, spent, A, tags: ['Союзник', ...tags.filter(x => x !== 'Союзник')] };
}
// черта из шаблона расы или класса сеттинга (АвПП): убрать нельзя, меняется вместе с расой или классом; уровень — только выше шаблонного
// (решение автора 12.12.2026: только прокачка). Своя запись (tplOwn) с меткой «Раса: …» или «Класс: …» тоже из шаблона: метку ставит
// шаблон сеттинга и импорт по данным расы и класса; запись, взятая игроком в расовый шаблон сама, метки не несет
const tplLocked = (S, t) =>
  !!(S && S.lib && S.lib.setting) &&
  !!t &&
  (t.tpl === 'race' || t.tpl === 'class') &&
  (!t.tplOwn || (t.tags || []).some(x => /^(Раса|Класс): /.test(String(x))));
Object.assign(GURPS4, {
  phaseOf,
  PHASE_RU,
  grantPts,
  setPhase,
  tplLocked,
  levelTrait,
  mergeLeveled,
  migrateTpl,
  markOrigin,
  fixClassSkills,
  fixBowRace,
  applyOrigin,
  buildAlly,
  enOf,
  fixSkillSyn,
  synName: (S, nm, en) => (SKILL_SYN[nm] === en ? synName(S, nm, en) : null),
  classSpells,
  cmpN,
  cmpS,
  powerLv,
  preCheck,
  preIndex,
  spellPre,
  validate,
});
