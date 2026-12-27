import { G$, reg } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
// Доступные техники GURPS и АвПП (решение автора 14.12.2026): техника, у которой умолчание от навыка персонажа (или от атрибута),
// показывается в листе сама — 0 очков, уровень по умолчанию, штраф виден. В персонажа не записывается: считается при показе.
// «Вложить очки» превращает ее в обычную купленную. Купленная заменяет доступную того же названия и от того же навыка.
// Не берутся: техники с подстановкой («@Melee Weapon Skill@» — какой навык, решает игрок) и с умолчанием от парирования
// или блока (список — notes/tech-auto.md). Числа (штраф, предел) — только из библиотеки GCS и данных сеттинга.
// VTT Workshop © Sardor Isakhodjaev
const ATTRS = ['st', 'dx', 'iq', 'ht', 'will', 'per'];
const low = x =>
  String(x || '')
    .trim()
    .toLowerCase();
// навык персонажа под названием из данных: английское имя, en шаблона, свое русское или русское по словарю
const skillBy = (S, D, n, spec) => {
  const k = low(n);
  if (!k) return null;
  return (
    (D.skills || []).find(
      x =>
        !x.tech &&
        (!spec || !x.specialization || x.specialization === spec) &&
        [x.name, x.en, x.ru, GURPS4.ruName(S, 's', x)].some(v => v && low(v) === k)
    ) || null
  );
};
// предел техники сеттинга (АвПП) — из текста «Предел»: «не выше навыка» → 0, «не выше навыка +5» → 5; иного не придумываем
const limOfTxt = t => {
  const s = String(t || '');
  const m = s.match(/не выше[^+−-]*[+]\s*(\d+)/);
  if (m) return Number(m[1]);
  return /^не выше/.test(s.trim()) ? 0 : null;
};
// требования техники (skill_prereq из GCS): нужный навык с очками есть на листе
const prereqOk = (S, D, p) => {
  if (!p) return true;
  if (p.prereqs) {
    const L = p.prereqs.map(q => prereqOk(S, D, q));
    return p.all === false ? L.some(Boolean) : L.every(Boolean);
  }
  if (p.type !== 'skill_prereq') return true;
  const q = (p.name || {}).qualifier || '',
    cmp = (p.name || {}).compare || 'is';
  if (/@/.test(q)) return false;
  const has = (D.skills || []).some(x => {
    if (x.tech || !(Number(x.points) > 0)) return false;
    const N = [x.name, x.en].filter(Boolean).map(low);
    return N.some(n => (cmp === 'starts_with' ? n.startsWith(low(q)) : cmp === 'contains' ? n.includes(low(q)) : n === low(q)));
  });
  return p.has === false ? !has : has;
};
// чего не хватает по требованиям (для «Вложить очки»): «Каратэ», «Верховая езда или Вождение»; пусто — все выполнено
const prereqMiss = (S, D, p) => {
  if (!p || prereqOk(S, D, p)) return [];
  if (p.prereqs) {
    const L = p.prereqs.map(q => prereqMiss(S, D, q)).filter(x => x.length);
    return p.all === false ? [L.map(x => x.join(', ')).join(' или ')] : L.flat();
  }
  const q = (p.name || {}).qualifier || '';
  return [(p.has === false ? 'без навыка ' : '') + (GURPS4.ruName(S, 's', q) || q)];
};
// Подстановки навыка в общих техниках GCS («Финт от любого навыка ближнего боя»): какие навыки персонажа подходят — только по меткам
// навыков в данных GCS (Combat, Melee Combat, Ranged Combat, Weapon). Подстановки, которые по меткам не определить (оружие без
// рукопашных навыков, фехтовальное, двуручное, досягаемость, «@Skill@» прицельной атаки), не раскрываются — список в notes/tech-auto.md.
// Рукопашные навыки (решение автора 14.12.2026: «руки — не оружие»; в GCS они помечены как оружейные): Бокс, Драка, Каратэ —
// ударные, Дзюдо, Борьба, Сумо — борцовские (Basic Set). По ним раскрываются приемы «только оружием» и «только без оружия».
const STRIKE = ['Boxing', 'Brawling', 'Karate'],
  GRAPPLE = ['Judo', 'Wrestling', 'Sumo Wrestling'],
  UNARMED = [...STRIKE, ...GRAPPLE];
const PH = {
  '@Unarmed or Melee Weapon Skill@': T => T.includes('Melee Combat'),
  '@Combat Skill@': T => T.includes('Combat'),
  '@Unarrmed or Weapon Skill@': T => T.includes('Weapon'),
  '@Ranged Weapon Skill@': T => T.includes('Ranged Combat'),
  '@Melee Weapon Skill@': (T, n) => T.includes('Melee Combat') && !UNARMED.includes(n),
  '@Weapon Skill@': (T, n) => T.includes('Weapon') && !UNARMED.includes(n),
  '@Unarmed Combat Skill@': (T, n) => UNARMED.includes(n),
  '@Unarmed Striking Skill@': (T, n) => STRIKE.includes(n),
  '@Grappling or Melee Weapon Skill@': (T, n) => GRAPPLE.includes(n) || (T.includes('Melee Combat') && !UNARMED.includes(n)),
  '@Wrestling or Melee Weapon Skill@': (T, n) => n === 'Wrestling' || (T.includes('Melee Combat') && !UNARMED.includes(n)),
  '@Cloak or Melee Weapon Skill@': (T, n) => T.includes('Melee Combat') && !UNARMED.includes(n),
};
// метки навыка персонажа: свои или из записи библиотеки с тем же английским названием (навыки шаблонов АвПП — без меток)
const tagsOf = (S, x) => {
  if (Array.isArray(x.tags) && x.tags.length) return x.tags;
  const n = x.en || x.name,
    l = ((S.lib || {}).skills || []).find(y => !y.tech && y.name === n);
  return (l && l.tags) || [];
};
// требования с той же подстановкой (Финт: «есть навык @Unarmed or Melee Weapon Skill@») — навык, под который техника раскрыта
const substPre = (p, ph, name) =>
  p ? JSON.parse(JSON.stringify(p).split(JSON.stringify(ph).slice(1, -1)).join(name.replace(/["\\]/g, ''))) : p;
// кандидаты из библиотеки: { lib, def: { type, name, modifier }, par: запись навыка или заклинания | null (атрибут), limit }
function cands(S, D) {
  const out = [];
  for (const x of (S.lib || {}).skills || []) {
    if (!x || !x.tech || /@/.test(x.name || '')) continue;
    const df = x.default || {};
    if (ATTRS.includes(df.type)) {
      out.push({ lib: x, def: { ...df }, par: null, limit: x.limit != null ? Number(x.limit) : null });
      continue;
    }
    if (df.type !== 'skill' || !df.name) continue;
    if (/@/.test(df.name)) {
      const f = PH[df.name];
      if (!f) continue;
      for (const par of D.skills || []) {
        if (par.tech || /!\s*$/.test(String(par.name || '')) || !f(tagsOf(S, par), par.en || par.name)) continue;
        out.push({
          lib: { ...x, prereqs: substPre(x.prereqs, df.name, par.name) },
          def: { ...df, name: par.name, ...(par.specialization ? { specialization: par.specialization } : {}) },
          par,
          limit: x.limit != null ? Number(x.limit) : null,
          ph: df.name,
        });
      }
      continue;
    }
    if (df.of === 'spell') {
      const sp = (D.spells || []).find(s => s.name === df.name || s.en === df.name);
      if (sp) out.push({ lib: x, def: { ...df }, par: sp, spell: true, limit: x.limit != null ? Number(x.limit) : null });
      continue;
    }
    // техника сеттинга (src S): навык записан по-русски, бывает «Драка или Каратэ» — каждая подходящая запись листа
    const names = x.src === 'S' ? String(df.name).split(/\s+или\s+/) : [df.name];
    for (const n of names) {
      const par = skillBy(S, D, n, df.specialization);
      if (!par) continue;
      // у техники сеттинга предел — из ее текста («не выше навыка +5»); пометка limit: 0 в библиотеке ставится на любое «не выше»
      const lt = x.src === 'S' ? limOfTxt(limTxtOf(S, x)) : null,
        limit = lt != null ? lt : x.limit != null ? Number(x.limit) : null;
      out.push({ lib: x, def: { ...df, name: par.name }, par, limit });
    }
  }
  // запись GCS под конкретный навык (Финт от Каратэ) важнее общей с подстановкой: она первой проходит отбор повторов
  return out.sort((a, b) => !!a.ph - !!b.ph);
}
// текст предела техники сеттинга: «Предел: …» в описании (avpp.json → techs, limitTxt)
const limTxtOf = (S, x) => {
  const m = String(x.local_notes || '').match(/Предел:\s*([^;]+)/);
  return m ? m[1] : '';
};
// купленная техника того же названия и от того же навыка (или умолчание не записано)
const bought = (S, D, c) =>
  (D.skills || []).some(t => {
    if (!t.tech) return false;
    const sameName = [t.name, t.en].filter(Boolean).some(n => n === c.lib.name || (c.lib.en && n === c.lib.en));
    if (!sameName) return false;
    const df = t.default || {};
    if (!c.par) return !df.name || df.type === c.def.type;
    if (!df.name) return true;
    if (c.spell) return df.name === c.par.name || df.name === c.par.en;
    return String(df.name)
      .split(/\s+или\s+/)
      .some(n => skillBy(S, D, n, df.specialization) === c.par);
  });
// уровень доступной техники: от родителя (навык, заклинание или атрибут) со штрафом, не выше предела
function levelOf(S, D, c, C) {
  const mod = Number(c.def.modifier) || 0;
  let pl = null;
  if (!c.par) pl = { st: C.st, dx: C.dx, iq: C.iq, ht: C.ht, will: C.will, per: C.per }[c.def.type];
  else pl = GURPS4.skillLevel(D, c.spell ? { ...c.par, _spell: true } : c.par, C).lvl;
  if (pl == null) return null;
  const lvl = c.limit != null ? Math.min(pl + mod, pl + c.limit) : pl + mod;
  return { lvl, pl, mod };
}
const parName = (S, c) =>
  !c.par
    ? GURPS4.ANAME[c.def.type] || c.def.type.toUpperCase()
    : c.spell
      ? c.par.ru || GURPS4.ruName(S, 'p', c.par) || c.par.name
      : c.par.ru || GURPS4.ruName(S, 's', c.par) || GURPS4.sName(c.par);
const ruOf = (S, x) => x.ru || GURPS4.ruName(S, 's', x) || x.name;
const sgn = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
// доступные (не купленные) техники персонажа: запись-образец rec (не в D.skills), уровень, штраф, от чего.
// Общие записи с подстановкой навыка (Финт от любого навыка ближнего боя) в листе сами не раскрываются (решение автора 14.12.2026):
// лист показывает их одной группой «Общие приемы» (general, gen: 'only'), окно броска — под навык атаки (gen: 'with').
// Навык, у которого есть своя запись GCS (Финт от Каратэ), в общей строке не повторяется.
function list(S, D, C = GURPS4.calc(D), opt = {}) {
  if (!S || !D) return [];
  const out = [],
    seen = new Set();
  for (const c of cands(S, D)) {
    // требования не выполнены — техника все равно видна (по умолчанию ею пользуются), но купить ее нельзя: miss — чего не хватает
    if (bought(S, D, c)) continue;
    // одна и та же техника в GCS и в данных сеттинга (Evade) — один раз; своя запись под навык — раньше общей
    const key = (c.lib.en || c.lib.name) + '|' + (c.par ? c.par.name : c.def.type);
    if (seen.has(key)) continue;
    seen.add(key);
    if (c.ph ? !opt.gen : opt.gen === 'only') continue;
    const L = levelOf(S, D, c, C);
    if (!L) continue;
    out.push({
      key,
      rec: { ...c.lib, default: c.def, points: 0 },
      lib: c.lib,
      par: c.par,
      spell: !!c.spell,
      attr: !c.par,
      parRu: parName(S, c),
      ru: ruOf(S, c.lib),
      lvl: L.lvl,
      pl: L.pl,
      mod: L.mod,
      limit: c.limit,
      miss: prereqMiss(S, D, c.lib.prereqs),
      gen: !!c.ph,
      ph: c.ph || '',
      why: `${parName(S, c)} ${sgn(L.mod)}${c.limit != null ? `, предел ${parName(S, c)} ${sgn(c.limit)}` : ''}`,
    });
  }
  return out.sort((a, b) => a.parRu.localeCompare(b.parRu, 'ru') || a.ru.localeCompare(b.ru, 'ru'));
}
// запись купленной техники из доступной: 1 очко (средняя) или 2 (трудная) — первый шаг +1 к уровню (Basic Set, с. 230)
function toBought(S, D, key) {
  const a = list(S, D, GURPS4.calc(D), { gen: 'with' }).find(x => x.key === key);
  if (!a || a.miss.length) return null;
  const r = JSON.parse(JSON.stringify(a.rec));
  r.points = String(r.difficulty || 'a').toLowerCase() === 'h' ? 2 : 1;
  if (r.src === 'S' && a.limit != null && r.limit == null) r.limit = a.limit;
  return r;
}
// подстановка по-русски — для строки «Общие приемы»
const PH_RU = {
  '@Unarmed or Melee Weapon Skill@': 'навык ближнего боя',
  '@Combat Skill@': 'боевой навык',
  '@Unarrmed or Weapon Skill@': 'навык оружия или без оружия',
  '@Ranged Weapon Skill@': 'навык дальнего боя',
  '@Melee Weapon Skill@': 'навык оружия ближнего боя',
  '@Weapon Skill@': 'навык оружия',
  '@Unarmed Combat Skill@': 'рукопашный навык',
  '@Unarmed Striking Skill@': 'ударный рукопашный навык',
  '@Grappling or Melee Weapon Skill@': 'борцовский навык или оружие ближнего боя',
  '@Wrestling or Melee Weapon Skill@': 'Борьба или оружие ближнего боя',
  '@Cloak or Melee Weapon Skill@': 'Плащ или оружие ближнего боя',
};
// «Общие приемы»: одна строка на технику (запись GCS с подстановкой), в ней — подходящие навыки персонажа с уровнями
function general(S, D, C = GURPS4.calc(D)) {
  const G = new Map();
  for (const a of list(S, D, C, { gen: 'only' })) {
    const id = (a.lib.en || a.lib.name) + '|' + a.ph;
    if (!G.has(id))
      G.set(id, { id, ru: a.ru, lib: a.lib, rec: a.rec, ph: a.ph, phRu: PH_RU[a.ph] || a.ph, mod: a.mod, limit: a.limit, items: [] });
    G.get(id).items.push(a);
  }
  return [...G.values()].sort((a, b) => a.ru.localeCompare(b.ru, 'ru'));
}
// техники к броску навыка или атаки этим навыком: купленные и доступные; d — поправка к цели вместо навыка
// (уровень техники минус уровень навыка: штраф по умолчанию, вложенные очки, предел)
function forSkill(S, D, skn, C = GURPS4.calc(D)) {
  if (!S || !D || !skn) return [];
  const par = skillBy(S, D, skn);
  if (!par) return [];
  const pl = GURPS4.skillLevel(D, par, C).lvl;
  if (pl == null) return [];
  const own = (D.skills || [])
    .filter(t => t.tech && (t.default || {}).type === 'skill' && (t.default || {}).of !== 'spell')
    .filter(t => skillBy(S, D, t.default.name, t.default.specialization) === par)
    .map(t => {
      const l = GURPS4.skillLevel(D, t, C).lvl;
      return l == null
        ? null
        : { key: 'own|' + D.skills.indexOf(t), ru: ruOf(S, t), lvl: l, d: l - pl, mod: Number(t.default.modifier) || 0, own: 1 };
    })
    .filter(Boolean);
  const auto = list(S, D, C, { gen: 'with' })
    .filter(a => a.par === par)
    .map(a => ({ key: a.key, ru: a.ru, lvl: a.lvl, d: a.lvl - pl, mod: a.mod }));
  return [...own, ...auto].sort((a, b) => a.ru.localeCompare(b.ru, 'ru'));
}
// данные персонажа для окна броска: лист открыт — он, на столе — персонаж токена
function charOf(cid) {
  const st = G$.state && G$.state.char;
  if (st && (!cid || st.id === cid)) return st;
  const T = G$.Table && G$.Table.now ? G$.Table.now() : null;
  return (T && T.chars && T.chars[cid]) || null;
}
// окно подтверждения броска (util-dice.js): какие техники предложить к этому броску GURPS
// атака — навык оружия (wpn — предмет в данных; без него title начинается с названия предмета), навык — по названию в заголовке
function forRoll(sp) {
  if (!sp || sp.kind !== 'gurps' || sp.tech || sp.spell) return [];
  const tags = sp.tags || [];
  const ch = charOf(sp.cid);
  if (!ch || !ch.data || !G$.Sys) return [];
  const S = G$.Sys.now && G$.Sys.now(ch.system);
  if (!S || (S.engine || '') !== 'gurps4' || !S.lib) return [];
  const D = ch.data;
  let skn = sp.wsk || '';
  try {
    if (!skn && tags.some(t => t === 'atk' || t === 'ratk')) {
      const T = String(sp.title || '');
      const W = GURPS4.weapons(D)
        .filter(w => w.skill != null && (sp.wpn ? w.item === sp.wpn : T.startsWith(w.item)))
        .sort((a, b) => b.item.length - a.item.length);
      skn = W.length ? W[0].skillName : '';
    } else if (!skn && tags.includes('skill')) {
      const T = String(sp.title || '').replace(/ \(по умолчанию\)$/, '');
      const s = (D.skills || []).find(x => !x.tech && (GURPS4.sName(x) === T || x.name === T));
      skn = s ? s.name : '';
    }
    return forSkill(S, D, skn);
  } catch (e) {
    return [];
  }
}
const TechAuto = { list, general, toBought, prereqMiss, forSkill, forRoll, limOfTxt };
reg({ TechAuto: () => TechAuto });
export { TechAuto };
