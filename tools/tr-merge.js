// Сборка переводов описаний D&D 5.5e и PF2e в app/systems/<система>/lib/tr/<файл>.ru.json.
// Источник — папка с ответами переводчиков out-N.json ({ id: { name, desc, higher? } }); какие записи в каком out —
// таблица PARTS ниже (части по порядку записей в файлах данных). Поверх (приоритет): out-23 — D&D, исправленные тексты
// SRD; out-21 — PF2e, восстановленные полные тексты; out-22 — особенности классов PF2e (ключ «<класс>/<номер|имя>»).
// Ключ «файл:id» (например, equipment:shield) — запись этого файла, если id есть в нескольких файлах системы.
// Единые термины — tools/tr-glossary.json (замены, имена, ступени предметов PF2e). Названия заклинаний, черт
// и предметов в тексте приводятся к name записей (D&D — по names.json, «в кавычках»; PF2e — «Русское» (English)).
// Проверки: нет «ё»; число строк desc как в оригинале; кубы NdM как в оригинале; латиница только в скобках
// и формулах. Отчет — в папке источника (tr-merge-report.txt). Запуск можно повторять: файлы пересобираются целиком.
//   node tools/tr-merge.js [--src <папка out-*.json>] [--dry]
// VTT Workshop © Sardor Isakhodjaev
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SYS = path.join(ROOT, 'app', 'systems');
const argv = process.argv.slice(2);
const opt = k => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : '';
};
const SRC =
  opt('--src') ||
  process.env.TR_SRC ||
  'C:/Users/Home/AppData/Local/Temp/claude/272e39e0aea7bd1d/5cdf773b-2932-4f3b-9af9-0c92e77da95d/scratchpad/tr';
const DRY = argv.includes('--dry');

// out-N → части [система, файл, с, до) по порядку записей в файле данных
const D = 'dnd2024',
  P = 'pf2e';
const PARTS = {
  1: [[D, 'spells', 0, 158]],
  2: [[D, 'spells', 158, 339]],
  3: [[D, 'magic', 0, 162]],
  4: [
    [D, 'magic', 162, 262],
    [D, 'equipment', 0, 182],
    [D, 'feats', 0, 17],
    [D, 'conditions', 0, 15],
    [D, 'mastery', 0, 8],
  ],
  5: [[P, 'spells', 0, 222]],
  6: [[P, 'spells', 222, 361]],
  7: [[P, 'spells', 361, 528]],
  8: [
    [P, 'spells', 528, 659],
    [P, 'classes', 0, 16],
  ],
  9: [[P, 'equipment', 0, 279]],
  10: [[P, 'equipment', 279, 552]],
  11: [[P, 'equipment', 552, 824]],
  12: [[P, 'equipment', 824, 1104]],
  13: [[P, 'feats', 0, 304]],
  14: [[P, 'feats', 304, 626]],
  15: [[P, 'feats', 626, 914]],
  16: [[P, 'feats', 914, 1194]],
  17: [[P, 'feats', 1194, 1493]],
  18: [[P, 'feats', 1493, 1817]],
  19: [
    [P, 'conditions', 0, 43],
    [P, 'ancestries', 0, 54],
    [P, 'backgrounds', 0, 55],
  ],
  20: [[P, 'heritages', 0, 330]],
};
// приоритетные файлы: система и порядок наложения (позже — главнее)
const OVER = [
  [23, D],
  [21, P],
];
const FEAT_OUT = 22; // особенности классов PF2e
const FILES = {
  [D]: ['spells', 'magic', 'equipment', 'feats', 'conditions', 'mastery'],
  [P]: ['spells', 'equipment', 'feats', 'conditions', 'heritages', 'ancestries', 'backgrounds', 'classes'],
};

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const arr = j => (Array.isArray(j) ? j : j.list || j.rows || j.items || Object.values(j).find(Array.isArray) || []);
const rx = (p, fl = 'gu') => new RegExp(String(p).split('~').join('(?<![\\p{L}\\d])').split('%').join('(?![\\p{L}\\d])'), fl);
const slug = s =>
  String(s || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const G = readJson(path.join(__dirname, 'tr-glossary.json'));

// ---------- данные ----------
const DATA = {};
for (const s of [D, P]) {
  DATA[s] = {};
  for (const f of FILES[s]) DATA[s][f] = arr(readJson(path.join(SYS, s, 'lib', f + '.json')));
}
const byId = {};
for (const s of [D, P]) {
  byId[s] = {};
  for (const f of FILES[s]) byId[s][f] = new Map(DATA[s][f].map(x => [x.id, x]));
}

// ---------- отчет ----------
const REP = {};
const rep = (sec, line) => (REP[sec] = REP[sec] || []).push(line);

// ---------- сбор: out-1..20, затем приоритетные ----------
const OUT = { [D]: {}, [P]: {} }; // OUT[s][f][id] = { name, desc, higher, src }
for (const s of [D, P]) for (const f of FILES[s]) OUT[s][f] = {};
const outFile = n => path.join(SRC, `out-${n}.json`);
const loadOut = n => {
  if (!fs.existsSync(outFile(n))) return null;
  try {
    return readJson(outFile(n));
  } catch (e) {
    rep('Ошибки чтения', `out-${n}.json: ${e.message}`);
    return null;
  }
};
const clean = e => {
  const o = {};
  for (const k of ['name', 'desc', 'higher']) if (e && typeof e[k] === 'string' && e[k].trim()) o[k] = e[k];
  return o;
};
for (const n of Object.keys(PARTS)) {
  const o = loadOut(n);
  if (!o) {
    rep('Нет файлов', `out-${n}.json`);
    continue;
  }
  const seen = new Set();
  for (const [s, f, a, b] of PARTS[n]) {
    const L = DATA[s][f];
    for (let i = a; i < Math.min(b, L.length); i++) {
      const x = L[i],
        keys = [`${f}:${x.id}`, x.id, `#${i}`];
      const k = keys.find(q => o[q] && !seen.has(q));
      if (!k) {
        rep('Нет перевода', `${s}/${f} ${x.id} (out-${n})`);
        continue;
      }
      seen.add(k);
      OUT[s][f][x.id] = { ...clean(o[k]), src: n };
    }
  }
  for (const k of Object.keys(o)) if (!seen.has(k)) rep('Лишние ключи', `out-${n}: ${k}`);
}
// приоритетные: ключ «файл:id» или id; id в нескольких файлах — туда, где уже есть перевод, иначе в первый
const RESTORED = new Set();
for (const [n, s] of OVER) {
  const o = loadOut(n);
  if (!o) continue;
  let c = 0;
  for (const [k0, e] of Object.entries(o)) {
    let f = null,
      id = k0;
    const m = k0.match(/^([a-z]+)[:/](.+)$/);
    if (m && FILES[s].includes(m[1])) [f, id] = [m[1], m[2]];
    const hits = f ? [f] : FILES[s].filter(q => byId[s][q].has(id));
    if (!hits.length || !byId[s][hits[0]].has(id)) {
      rep('Лишние ключи', `out-${n}: ${k0}`);
      continue;
    }
    let tgt = hits;
    if (hits.length > 1) {
      const had = hits.filter(q => OUT[s][q][id]);
      tgt = had.length ? had : [hits[0]];
      rep('Неоднозначные ключи', `out-${n}: ${k0} → ${tgt.join(', ')} (есть в ${hits.join(', ')})`);
    }
    for (const q of tgt) {
      OUT[s][q][id] = { ...(OUT[s][q][id] || {}), ...clean(e), src: n };
      RESTORED.add(`${s}/${q}/${id}`);
      c++;
    }
  }
  rep('Приоритетные', `out-${n}.json: ${c} записей`);
}
// особенности классов PF2e: «<класс>/<номер или id-имя>» → classes.ru.json под тем же ключом «класс/номер»
const FEATS = {};
{
  const o = loadOut(FEAT_OUT);
  if (o) {
    let c = 0;
    for (const [k, e] of Object.entries(o)) {
      const m = k.match(/^([^/]+)\/(.+)$/),
        cl = m && byId[P].classes.get(m[1]);
      const fs2 = (cl && cl.features) || [];
      const i = !m
        ? -1
        : /^\d+$/.test(m[2])
          ? Number(m[2])
          : fs2.findIndex(f => f.id === m[2] || slug(f.name) === m[2] || slug(f.name).split('-').slice(0, 5).join('-') === m[2]);
      if (!cl || i < 0 || i >= fs2.length) {
        rep('Лишние ключи', `out-${FEAT_OUT}: ${k}`);
        continue;
      }
      FEATS[`${cl.id}/${i}`] = { ...clean(e), src: FEAT_OUT, en: fs2[i] };
      c++;
    }
    rep('Приоритетные', `out-${FEAT_OUT}.json: ${c} особенностей классов`);
  }
}

// ---------- нормы: замены глоссария ----------
const RULES = {};
for (const s of [D, P])
  RULES[s] = (G[s].replace || []).map(([p, r, o = {}]) => ({
    re: rx(p),
    r,
    files: o.files,
    ids: o.ids,
    ifEn: o.ifEn ? rx(o.ifEn, 'u') : null,
  }));
const HIT = {};
function applyRules(s, f, id, t, en) {
  if (!t) return t;
  for (const R of RULES[s]) {
    if (R.files && !R.files.includes(f)) continue;
    if (R.ids && !R.ids.includes(id)) continue;
    if (R.ifEn && !R.ifEn.test(en || '')) continue;
    const t2 = t.replace(R.re, R.r);
    if (t2 !== t) {
      const k = `${s}: ${R.re.source} → ${R.r}`;
      HIT[k] = (HIT[k] || 0) + (t.match(R.re) || []).length;
      t = t2;
    }
  }
  return t;
}
const yo = t => (t ? t.replace(/ё/g, 'е').replace(/Ё/g, 'Е') : t);

// ---------- имена ----------
const NAMES_D = readJson(path.join(SYS, D, 'lib', 'names.json'));
const GR = G[P].grades || {};
const END = [/(ий|ый|ой)$/, /ая$/, /ое$/, /(ие|ые)$/];
function gradeName(name, en) {
  const m = String(en || '').match(/\((Minor|Lesser|Moderate|Greater|Major|True|Supreme)\)\s*$/);
  const r = String(name || '').match(/^(.*)\(([^()]+)\)\s*$/);
  if (!m || !r || !GR[m[1]]) return name;
  const w = r[2].trim();
  const g = END.findIndex(e => e.test(w));
  if (g < 0) return name;
  return `${r[1].trimEnd()} (${GR[m[1]][g]})`;
}
let nameFix = 0;
for (const s of [D, P])
  for (const f of FILES[s])
    for (const [id, e] of Object.entries(OUT[s][f])) {
      const x = byId[s][f].get(id);
      let nm = e.name;
      if (s === D && NAMES_D[f] && NAMES_D[f][id]) nm = NAMES_D[f][id];
      if (s === P) nm = gradeName(nm, x && x.name);
      if (G[s].names && G[s].names[id] && (f !== 'equipment' || s !== D)) nm = G[s].names[id];
      nm = yo(applyRules(s, f, id, nm, x && x.name));
      if (nm !== e.name) nameFix++;
      e.name = nm;
    }
rep('Итоги', `имен приведено к норме: ${nameFix}`);

// словарь «английское имя → русское» по записям (порядок файлов — приоритет)
const DICT = { [D]: new Map(), [P]: new Map() };
for (const s of [D, P])
  for (const f of FILES[s]) {
    if (f === 'classes' || f === 'conditions') continue;
    for (const [id, e] of Object.entries(OUT[s][f])) {
      const x = byId[s][f].get(id);
      if (!x || !e.name || !x.name) continue;
      const k = x.name.trim();
      if (!DICT[s].has(k)) DICT[s].set(k, e.name);
      else if (DICT[s].get(k) !== e.name)
        rep('Разные имена одного английского', `${s}: ${k} — «${DICT[s].get(k)}» и «${e.name}» (${f}/${id})`);
    }
  }
// действия PF2e из actions.json (ru)
for (const a of arr(readJson(path.join(SYS, P, 'lib', 'actions.json'))))
  if (a.name && a.ru && !DICT[P].has(a.name)) DICT[P].set(a.name, a.ru);

const stem = w => w.toLowerCase().slice(0, Math.max(3, Math.min(5, w.length - 2)));
const words = t => t.split(/\s+/).filter(Boolean);
const sameStems = (a, b) => {
  const A = words(a),
    B = words(b);
  return A.length === B.length && A.every((w, i) => stem(w.replace(/[«»]/g, '')) === stem(B[i]));
};
const ALLRU = { [D]: new Set(), [P]: new Set() };
for (const s of [D, P]) for (const v of DICT[s].values()) ALLRU[s].add(v.toLowerCase());
const MENT = { fixed: 0, left: 0, ex: [], other: [] };
// PF2e: «X» (English) и X (English) → «Русское» (English)
function mentionsP(t) {
  if (!t) return t;
  t = t.replace(/«([^«»]+)» \(([A-Z][A-Za-z'’ ,:-]+)\)/g, (all, x, en) => {
    const ru = DICT[P].get(en.trim());
    if (!ru || ru === x) return all;
    MENT.fixed++;
    return `«${ru}» (${en})`;
  });
  return t.replace(/((?:[А-ЯЁа-яё-]+ ){0,6})(?<!» )\(([A-Z][A-Za-z'’ ,:-]+)\)/g, (all, pre, en) => {
    const ru = DICT[P].get(en.trim());
    if (!ru) return all;
    const n = words(ru).length,
      W = words(pre);
    if (W.length < n) {
      MENT.left++;
      if (MENT.ex.length < 400) MENT.ex.push(`${pre}(${en}) → «${ru}»`);
      return all;
    }
    const tail = W.slice(W.length - n).join(' ');
    // другое русское имя перед (English): начало — слово с заглавной, число слов ближе всего к норме (±1)
    let best = -1;
    for (let j = W.length - 1; j >= 0; j--)
      if (/^[А-ЯЁ]/.test(W[j]) && (best < 0 || Math.abs(W.length - j - n) < Math.abs(W.length - best - n))) best = j;
    if (!sameStems(tail, ru) && best >= 0 && Math.abs(W.length - best - n) <= 1) {
      MENT.fixed++;
      MENT.other.push(`${W.slice(best).join(' ')} (${en}) → «${ru}»`);
      return `${W.slice(0, best).join(' ')}${best ? ' ' : ''}«${ru}» (${en})`;
    }
    if (!sameStems(tail, ru)) {
      MENT.left++;
      if (MENT.ex.length < 400) MENT.ex.push(`${pre}(${en}) → «${ru}»`);
      return all;
    }
    MENT.fixed++;
    return `${W.slice(0, W.length - n).join(' ')}${W.length > n ? ' ' : ''}«${ru}» (${en})`;
  });
}
// D&D: имя заклинания или предмета из английского текста есть в переводе в кавычках с другим словом — к норме
// (только заклинания, магические предметы и черты — имена из names.json; имя с заглавной не в начале предложения)
const D_SRC = new Map();
for (const f of ['spells', 'magic', 'feats'])
  for (const [id, e] of Object.entries(OUT[D][f])) {
    const x = byId[D][f].get(id);
    if (x && e.name && !D_SRC.has(x.name)) D_SRC.set(x.name, e.name);
  }
const D_ENS = [...D_SRC.keys()].filter(k => k.length > 3).sort((a, b) => b.length - a.length);
function mentionsD(t, en, selfEn) {
  if (!t || !en) return t;
  for (const k of D_ENS) {
    if (k === selfEn || !rx(`(?<=[a-z,] )${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}%`, 'u').test(en)) continue;
    const ru = D_SRC.get(k);
    if (t.toLowerCase().includes(`«${ru.toLowerCase()}»`)) continue;
    let done = false;
    t = t.replace(/«([^«»]+)»/g, (all, x) => {
      if (done || ALLRU[D].has(x.toLowerCase()) || !sameStems(x.split(' ')[0], ru.split(' ')[0])) return all;
      if (words(x).length !== words(ru).length) return all;
      done = true;
      MENT.fixed++;
      return `«${ru}»`;
    });
    if (!done) {
      MENT.left++;
      if (MENT.ex.length < 400) MENT.ex.push(`D&D ${selfEn}: ${k} → «${ru}»`);
    }
  }
  return t;
}

// ---------- проверки ----------
const DICE = /\d*d\d+/gi;
const dice = t =>
  (String(t || '').match(DICE) || [])
    .map(x => x.toLowerCase().replace(/^1d/, 'd'))
    .sort()
    .join(' ');
const lines = t => String(t || '').split('\n').length;
function latin(t) {
  let u = String(t || '')
    .replace(/\[\[[^\]]*\]\]/g, ' ')
    .replace(/\(([^()]*[@|][^()]*)\)/g, ' ')
    .replace(/\(([^()]*)\)/g, (a, x) => (/[A-Za-z]/.test(x) ? ' ' : a))
    .replace(/@[\w.]+(\[[^\]]*\])?(\{[^}]*\})?/g, ' ')
    .replace(/\|[\w:-]+/g, ' ')
    .replace(/\d*d\d+/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const w = (u.match(/[A-Za-z][A-Za-z'’-]{2,}/g) || []).filter(x => !/^(SRD|ORC|OGL|PF2e|D&D|GM)$/.test(x));
  return w;
}
const CNT = { yo: 0, lines: 0, dice: 0, latin: 0 };
function check(s, f, id, e, x, restored) {
  const tag = `${s}/${f} ${id}`;
  for (const k of ['name', 'desc', 'higher']) {
    if (/[ёЁ]/.test(e[k] || '')) CNT.yo++;
    e[k] = yo(e[k]);
  }
  if (!x) return;
  const sec = restored ? ' (восстановленные)' : '';
  if (e.desc && x.desc && lines(e.desc) !== lines(x.desc)) {
    CNT.lines++;
    rep('Строки desc' + sec, `${tag}: ${lines(e.desc)} вместо ${lines(x.desc)}`);
  }
  for (const k of ['desc', 'higher'])
    if (e[k] && x[k] && dice(e[k]) !== dice(x[k])) {
      CNT.dice++;
      rep('Кубы' + sec, `${tag}.${k}: [${dice(e[k])}] вместо [${dice(x[k])}]`);
    }
  if (e.higher && !x.higher) rep('Лишнее поле', `${tag}: higher без оригинала`);
  if (x.higher && !e.higher && e.desc) rep('Нет перевода', `${tag}: higher`);
  const L = [...latin(e.desc), ...latin(e.higher)];
  if (L.length) {
    CNT.latin++;
    rep('Латиница', `${tag}: ${[...new Set(L)].slice(0, 8).join(', ')}`);
  }
}

// ---------- починка формы ----------
// переводчики брали текст из выгрузки Foundry: в конце бывают «Эффект заклинания: …» и имя записи отдельной строкой,
// которых в данных нет, — убрать; «На более высоких уровнях» D&D, влитое в desc, — в higher
const HI =
  /\s*\**(Использование ячейки более высокого уровня|Накладывание с помощью ячейки более высокого уровня|На более высоких уровнях)\.?\**\s*/;
const CUT = { tail: 0, higher: 0 };
function fixShape(s, e, x) {
  if (!x || !e.desc) return;
  if (s === D && x.higher && !e.higher && HI.test(e.desc)) {
    const [a, ...b] = e.desc.split(HI);
    e.desc = a.trimEnd();
    e.higher = b[b.length - 1].trim();
    CUT.higher++;
  }
  const en = String(x.desc || '').split('\n');
  let L = e.desc.split('\n');
  const FX = /^Эффект[а-я ]*: .+$/,
    enFx = /(^|\n)(Spell |Item |Feat )?Effect: /.test(x.desc);
  if (L.length > en.length && !enFx) {
    const n0 = L.length;
    L = L.filter(l => !FX.test(l.trim()));
    CUT.tail += n0 - L.length;
  }
  while (L.length > en.length) {
    const last = L[L.length - 1].trim();
    const fx = FX.test(last) && !enFx;
    const nm = last.split(/\s+/).length <= 3 && !/[.!?:;»)|]$/.test(last) && /[.!?:;)|]$/.test(en[en.length - 1].trim());
    if (!last || fx || nm) {
      L.pop();
      CUT.tail++;
    } else break;
  }
  e.desc = L.join('\n');
  // PF2e: метки действий переводчиков (A, 1, R, F…) в строках «Активация» — значками оригинала (◆, ⤾, ◇) по порядку строк
  if (s === P) {
    const sym = en.filter(l => /^\s*Activate/.test(l)).map(l => (l.match(/◆{1,3}|⤾|◇/) || [''])[0]);
    let i = 0;
    e.desc = e.desc
      .split('\n')
      .map(l => {
        if (!/^\s*Активация/.test(l)) return l;
        const g = sym[i++];
        if (!g) return l;
        return l.replace(/ (?:[ADTRFfr]|[123])(?= \(|$)/, () => (ACT.n++, ' ' + g));
      })
      .join('\n');
  }
}
const ACT = { n: 0 };

// ---------- обработка ----------
for (const s of [D, P])
  for (const f of FILES[s])
    for (const [id, e] of Object.entries(OUT[s][f])) {
      const x = byId[s][f].get(id);
      fixShape(s, e, x);
      for (const k of ['desc', 'higher']) {
        let t = applyRules(s, f, id, e[k], x && x[k]);
        t = s === P ? mentionsP(t) : mentionsD(t, x && x[k], x && x.name);
        e[k] = t;
      }
      check(s, f, id, e, x, RESTORED.has(`${s}/${f}/${id}`));
    }
for (const [k, e] of Object.entries(FEATS)) {
  for (const q of ['name', 'desc'])
    e[q] = q === 'desc' ? mentionsP(applyRules(P, 'classes', k, e[q], e.en.desc)) : applyRules(P, 'classes', k, e[q]);
  check(P, 'classes', k, e, e.en, true);
}

// ---------- запись ----------
const written = {};
for (const s of [D, P]) {
  const dir = path.join(SYS, s, 'lib', 'tr');
  if (!DRY) fs.mkdirSync(dir, { recursive: true });
  const mine = [];
  for (const f of FILES[s]) {
    const T = {};
    for (const x of DATA[s][f]) {
      const e = OUT[s][f][x.id];
      if (!e) continue;
      const o = {};
      for (const k of ['name', 'desc', 'higher']) if (e[k]) o[k] = e[k];
      T[x.id] = o;
    }
    if (s === P && f === 'classes')
      for (const [k, e] of Object.entries(FEATS)) {
        const o = {};
        for (const q of ['name', 'desc']) if (e[q]) o[q] = e[q];
        T[k] = o;
      }
    if (!Object.keys(T).length) continue;
    written[`${s}/tr/${f}.ru.json`] = Object.keys(T).length;
    mine.push(f);
    if (!DRY) fs.writeFileSync(path.join(dir, f + '.ru.json'), JSON.stringify(T, null, 1) + '\n');
  }
  // index.json: перечитать (его пополняют и другие сборщики) и только добавить свои имена в том же виде
  const ix = path.join(dir, 'index.json');
  let cur = [];
  try {
    cur = readJson(ix);
  } catch (e) {
    cur = [];
  }
  const list = Array.isArray(cur) ? cur : (cur && cur.files) || [];
  const base = list.map(v => String(v).replace(/\.ru\.json$/, ''));
  const suffix = list.length && list.every(v => /\.ru\.json$/.test(String(v))) ? '.ru.json' : '';
  for (const f of mine) if (!base.includes(f)) list.push(f + suffix);
  if (!DRY) fs.writeFileSync(ix, JSON.stringify(Array.isArray(cur) ? list : { ...cur, files: list }, null, 1) + '\n');
}

// ---------- отчет ----------
rep(
  'Итоги',
  `значков действий в «Активация»: ${ACT.n}; убрано лишних строк: ${CUT.tail}; «на более высоких уровнях» перенесено в higher: ${CUT.higher}`
);
rep('Итоги', `упоминаний названий приведено: ${MENT.fixed}, не распознано: ${MENT.left}`);
rep('Итоги', `ё заменено в записях: ${CNT.yo}; расхождения строк: ${CNT.lines}; кубов: ${CNT.dice}; записей с латиницей: ${CNT.latin}`);
for (const x of MENT.ex) rep('Упоминания без нормы (примеры)', x);
for (const x of MENT.other) rep('Упоминания: другое имя заменено', x);
for (const [k, v] of Object.entries(HIT).sort((a, b) => b[1] - a[1])) rep('Замены глоссария', `${v} × ${k}`);
for (const [k, v] of Object.entries(written)) rep('Записано', `${k}: ${v}`);
const text = Object.entries(REP)
  .map(([k, L]) => `## ${k} (${L.length})\n${L.join('\n')}`)
  .join('\n\n');
const repFile = path.join(SRC, 'tr-merge-report.txt');
try {
  fs.writeFileSync(repFile, text + '\n');
} catch (e) {
  /* папка источника только для чтения — отчет только в консоль */
}
for (const k of ['Записано', 'Итоги', 'Приоритетные', 'Нет файлов', 'Ошибки чтения'])
  if (REP[k]) console.log(`## ${k}\n${REP[k].join('\n')}`);
for (const [k, L] of Object.entries(REP))
  if (!['Записано', 'Итоги', 'Приоритетные', 'Нет файлов', 'Ошибки чтения'].includes(k)) console.log(`${k}: ${L.length}`);
console.log(`Отчет: ${repFile}`);
