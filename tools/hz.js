// Правка слога своих текстов (скилл humanizer, просьба автора 17.12.2026).
// Тексты меняются не скриптом, а вручную: скрипт только выгружает их и проверяет форму правок.
//
//   node tools/hz.js export <часть>        — выгрузка в design/humanize/in/<часть>-NN.json
//   node tools/hz.js check [файл.json…]    — проверка правок design/humanize/out/*.json
//   node tools/hz.js apply [файл.json…]    — проверка и запись правок в данные
//   node tools/hz.js stat                  — сколько правок по частям
//
// Запись выгрузки: { k: 'файл#путь', t: 'текст' }; картинки data: заменены на @IMGn@.
// Правка: { k, old, new } — old встречается в тексте записи ровно один раз.
// Проверка формы: числа, ссылки [[…]], теги, @IMGn@ те же; нет «ё»; нет «Пусто.».
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'design', 'humanize');
const IN = path.join(DIR, 'in');
const OUT = path.join(DIR, 'out');

// Части: откуда брать тексты. json — файл данных и отбор строк; js — строки в модулях.
const PARTS = {
  'avpp-races': { file: 'app/systems/avpp/lib/avpp.json', at: ['races'] },
  'avpp-classes': {
    file: 'app/systems/avpp/lib/avpp.json',
    at: ['classes', 'abilities', 'techs', 'perks', 'wskills', 'profs', 'ctraits', 'xspells', 'rules'],
  },
  'avpp-items': { file: 'app/systems/avpp/lib/avpp.json', at: ['items'] },
  'avpp-desc': { file: 'app/systems/avpp/lib/item-desc.json', at: [] },
  'avpp-allies': { file: 'app/systems/avpp/lib/allies.json', at: [] },
  whatsnew: { file: 'app/whatsnew.json', at: [] },
  'lore-avpp': { file: 'app/lore/avpp.json', at: ['pages'], lore: 1, size: 60000 },
  'lore-wow': { file: 'app/lore/wow.json', at: ['pages'], lore: 1, size: 60000 },
  'lore-dnd': { file: 'app/lore/dnd.json', at: ['pages'], lore: 1, size: 60000 },
  'lore-pf': { file: 'app/lore/pf.json', at: ['pages'], lore: 1, size: 60000 },
  'lore-tes': { file: 'app/lore/tes.json', at: ['pages'], lore: 1, size: 60000 },
  'lore-touhou': { file: 'app/lore/touhou.json', at: ['pages'], lore: 1, size: 60000 },
  'dnd-equip': { file: 'app/systems/dnd2024/lib/equip-desc.json', at: [] },
  'pf2-equip': { file: 'app/systems/pf2e/lib/equip-desc.json', at: [] },
  'gurps-extra': { file: 'app/systems/gurps4/lib/skills-extra.json', at: [] },
  'gurps-extra-t': { file: 'app/systems/gurps4/lib/traits-extra.json', at: [] },
  ui: { js: 1, size: 40000 },
};
// Поля, которые не тексты для чтения: имена, ключи, ссылки на файлы.
const SKIP_KEY =
  /^(id|en|icon|img|cur|src|reference|ref|tags|grp|name|title|cat|updated|weight|value|tl|item|prof|skill|cls|attr|diff|difficulty|faction|classes|races|wowId|set|type|qualifier|compare|kind|start|limitTxt|cost|base|note)$/;
const isText = s => typeof s === 'string' && s.length >= 25 && /[а-я]{3,}/i.test(s) && / /.test(s);

const ptr = keys => keys.map(x => String(x).replace(/~/g, '~0').replace(/\//g, '~1')).join('/');
const unptr = p => p.split('/').map(x => x.replace(/~1/g, '/').replace(/~0/g, '~'));

function walk(v, keys, out) {
  if (typeof v === 'string') {
    if (isText(v) && !SKIP_KEY.test(String(keys[keys.length - 1]))) out.push([keys.slice(), v]);
  } else if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) walk(v[k], keys.concat(k), out);
  }
}

// Картинки data: в тексте — заменить на метки и вернуть обратно.
function hideImg(s) {
  const imgs = [];
  const t = s.replace(/data:[^"')\s]+/g, m => `@IMG${imgs.push(m) - 1}@`);
  return { t, imgs };
}
const showImg = (t, imgs) => t.replace(/@IMG(\d+)@/g, (_, i) => imgs[+i]);

// Строки модулей интерфейса: русские строки длиннее 60 знаков из трех и более слов.
const JS_RE = /(['"`])((?:(?!\1)[^\\\n]|\\.){60,}?)\1/g;
function jsTexts() {
  const out = [];
  const files = fs.readdirSync(path.join(ROOT, 'app')).filter(f => f.endsWith('.js') && f !== 'api.js');
  for (const f of files.sort()) {
    const s = fs.readFileSync(path.join(ROOT, 'app', f), 'utf8');
    for (const m of s.matchAll(JS_RE)) {
      const t = m[2];
      if (!/[а-я]{3,}[ ,.:;].*[а-я]{3,}[ ,.:;].*[а-я]{3,}/i.test(t)) continue;
      if (/^\s*[<.#]/.test(t) && !/[а-я]{4,} [а-я]{4,} [а-я]{4,}/i.test(t.replace(/<[^>]+>/g, ''))) continue;
      out.push({ k: 'app/' + f + '#' + s.slice(0, m.index).split('\n').length, t });
    }
  }
  return out;
}

function exportPart(name) {
  const P = PARTS[name];
  if (!P) throw new Error('нет части ' + name);
  fs.mkdirSync(IN, { recursive: true });
  let recs = [];
  if (P.js) recs = jsTexts();
  else {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, P.file), 'utf8'));
    const found = [];
    if (!P.at.length) walk(data, [], found);
    for (const k of P.at) walk(data[k], [k], found);
    for (const [keys, s] of found) {
      const { t } = hideImg(s);
      const rec = { k: P.file + '#' + ptr(keys), t };
      if (P.lore) {
        const pg = data.pages[keys[1]];
        rec.title = pg.title;
      }
      recs.push(rec);
    }
  }
  const size = P.size || 60000;
  const chunks = [];
  let cur = [];
  let n = 0;
  for (const r of recs) {
    if (n + r.t.length > size && cur.length) {
      chunks.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(r);
    n += r.t.length;
  }
  if (cur.length) chunks.push(cur);
  for (const f of fs.readdirSync(IN)) if (f.startsWith(name + '-')) fs.unlinkSync(path.join(IN, f));
  chunks.forEach((c, i) => {
    const f = path.join(IN, `${name}-${String(i + 1).padStart(2, '0')}.json`);
    fs.writeFileSync(f, JSON.stringify(c, null, 1) + '\n');
  });
  console.log(`${name}: записей ${recs.length}, знаков ${recs.reduce((a, r) => a + r.t.length, 0)}, файлов ${chunks.length}`);
}

// --- проверка формы ---
const nums = s => (s.replace(/@IMG\d+@/g, '').match(/\d+(?:[.,]\d+)?/g) || []).sort().join(' ');
const links = s => (s.match(/\[\[[^\]]+\]\]/g) || []).sort().join(' ');
const tags = s => (s.match(/<\/?[a-z][^>]*>/gi) || []).join('');
const imgs = s => (s.match(/@IMG\d+@/g) || []).join(' ');
const vars = s => (s.match(/\$\{[^}]*\}/g) || []).join(' ');
const ents = s => (s.match(/&[a-z#0-9]+;|\\[nt'"`\\]/gi) || []).sort().join(' ');

function formErrors(p) {
  const e = [];
  const o = p.old;
  const n = p.new;
  if (typeof o !== 'string' || typeof n !== 'string' || !o) return ['нет old или new'];
  if (o === n) e.push('без изменений');
  if (/ё/i.test(n)) e.push('«ё»');
  if (/Пусто\./.test(n) && !/Пусто\./.test(o)) e.push('«Пусто.»');
  if (nums(o) !== nums(n)) e.push(`числа: «${nums(o)}» → «${nums(n)}»`);
  if (links(o) !== links(n)) e.push(`ссылки: ${links(o)} → ${links(n)}`);
  if (tags(o) !== tags(n)) e.push(`теги: ${tags(o)} → ${tags(n)}`);
  if (imgs(o) !== imgs(n)) e.push('картинки');
  if (vars(o) !== vars(n)) e.push(`подстановки: ${vars(o)} → ${vars(n)}`);
  if (ents(o) !== ents(n)) e.push(`экранирование: ${ents(o)} → ${ents(n)}`);
  if (/\.js#/.test(p.k)) {
    const q = p.q || '';
    if (q && n.includes(q)) e.push('кавычка строки внутри');
    if (/\n/.test(n) && q !== '`') e.push('перенос строки');
  }
  return e;
}

function outFiles(args) {
  if (args.length) return args.map(a => path.resolve(a));
  if (!fs.existsSync(OUT)) return [];
  return fs
    .readdirSync(OUT)
    .filter(f => f.endsWith('.json'))
    .sort()
    .map(f => path.join(OUT, f));
}

function loadPatches(args) {
  const all = [];
  for (const f of outFiles(args)) {
    let arr;
    try {
      arr = JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch (err) {
      console.log(`${path.basename(f)}: не JSON — ${err.message}`);
      process.exitCode = 1;
      continue;
    }
    // Правка может ссылаться на запись выгрузки номером i (файл in с тем же именем).
    let src = null;
    const inF = path.join(IN, path.basename(f).replace(/(-\d+)[a-z]?\.json$/, '$1.json'));
    arr.forEach((p, i) => {
      if (p.k == null && p.i != null) {
        if (!src) src = JSON.parse(fs.readFileSync(inF, 'utf8'));
        p.k = src[p.i] && src[p.i].k;
      }
      all.push(Object.assign({ _f: path.basename(f), _i: i }, p));
    });
  }
  return all;
}

function getAt(obj, keys) {
  let v = obj;
  for (const k of keys) v = v == null ? v : v[k];
  return v;
}
function setAt(obj, keys, val) {
  let v = obj;
  for (const k of keys.slice(0, -1)) v = v[k];
  v[keys[keys.length - 1]] = val;
}

function run(apply, args) {
  const patches = loadPatches(args);
  const files = {}; // файл → { kind, data|text }
  let bad = 0;
  let ok = 0;
  const byFile = {};
  for (const p of patches) {
    const where = `${p._f}[${p._i}] ${p.k}`;
    const [file, at] = String(p.k).split('#');
    const abs = path.join(ROOT, file);
    if (!fs.existsSync(abs)) {
      console.log(`${where}: нет файла`);
      bad++;
      continue;
    }
    if (!files[file]) {
      const raw = fs.readFileSync(abs, 'utf8');
      files[file] = file.endsWith('.js') ? { js: 1, text: raw } : { data: JSON.parse(raw), raw };
    }
    const F = files[file];
    let errs = formErrors(Object.assign({}, p, { q: '' }));
    if (F.js) {
      // В модуле: old — кусок строки, ищем во всем файле ровно один раз.
      const cnt = F.text.split(p.old).length - 1;
      if (cnt !== 1) errs.push(`old в файле ${cnt} раз`);
      else {
        const i = F.text.indexOf(p.old);
        const line = F.text.slice(0, i).split('\n').length;
        // кавычка строки, в которой правка
        const ln = F.text.split('\n')[line - 1];
        const col = i - F.text.lastIndexOf('\n', i - 1) - 1;
        const before = ln.slice(0, col);
        let q = '';
        for (const c of ["'", '"', '`']) if ((before.split(c).length - 1) % 2 === 1) q = c;
        errs = formErrors(Object.assign({}, p, { q }));
        if (!errs.length) {
          F.text = F.text.replace(p.old, () => p.new);
          F.changed = 1;
        }
      }
    } else {
      const keys = unptr(at);
      const s = getAt(F.data, keys);
      if (typeof s !== 'string') errs.push('нет строки по пути');
      else {
        const { t, imgs: im } = hideImg(s);
        const cnt = t.split(p.old).length - 1;
        if (cnt !== 1) errs.push(`old в тексте ${cnt} раз`);
        if (!errs.length) {
          setAt(
            F.data,
            keys,
            showImg(
              t.replace(p.old, () => p.new),
              im
            )
          );
          F.changed = 1;
        }
      }
    }
    if (errs.length) {
      bad++;
      console.log(`${where}: ${errs.join('; ')}`);
      console.log(`   old: ${p.old.slice(0, 160)}`);
      console.log(`   new: ${String(p.new).slice(0, 160)}`);
    } else {
      ok++;
      byFile[file] = (byFile[file] || 0) + 1;
    }
  }
  console.log(`правок: ${ok} годных, ${bad} с ошибками`);
  for (const [f, n] of Object.entries(byFile)) console.log(`  ${f}: ${n}`);
  if (bad) process.exitCode = 1;
  if (apply && !bad) {
    for (const [file, F] of Object.entries(files)) {
      if (!F.changed) continue;
      const abs = path.join(ROOT, file);
      if (F.js) fs.writeFileSync(abs, F.text);
      else {
        // тот же вид файла: отступ как был
        const ind = /^\{\r?\n( +|\t)/.exec(F.raw);
        let out = JSON.stringify(F.data, null, ind ? ind[1] : 0) + (F.raw.endsWith('\n') ? '\n' : '');
        if (/\r\n/.test(F.raw)) out = out.replace(/\r?\n/g, '\r\n'); // переводы строк как были
        fs.writeFileSync(abs, out);
      }
      console.log('записано: ' + file);
    }
  } else if (apply) console.log('ничего не записано: сначала исправь ошибки');
}

function stat() {
  const patches = loadPatches([]);
  const by = {};
  for (const p of patches) {
    const part = p._f.replace(/-\d+[a-z]?\.json$/, '');
    by[part] = (by[part] || 0) + 1;
  }
  console.log(by);
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'export') (args.length ? args : Object.keys(PARTS)).forEach(exportPart);
else if (cmd === 'check') run(false, args);
else if (cmd === 'apply') run(true, args);
else if (cmd === 'stat') stat();
else if (cmd === 'show') {
  // node tools/hz.js show <файл in> [с] [по] — записи с номерами, без JSON
  const arr = JSON.parse(fs.readFileSync(path.join(IN, args[0].replace(/\.json$/, '') + '.json'), 'utf8'));
  const a = +(args[1] || 0);
  const b = args[2] != null ? +args[2] : arr.length - 1;
  for (let i = a; i <= b && i < arr.length; i++) {
    const r = arr[i];
    console.log(`#${i} ${r.title ? '[' + r.title + '] ' : ''}${r.k.split('#')[1]}\n${r.t}\n`);
  }
} else console.log('node tools/hz.js export|check|apply|stat');

module.exports = { formErrors, PARTS };
