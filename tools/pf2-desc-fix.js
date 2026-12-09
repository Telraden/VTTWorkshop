// Полные описания PF2e из системы pf2e для Foundry VTT (LevelDB-паки установленной системы) → desc записей в
// app/systems/pf2e/lib: equipment, spells, feats, conditions, ancestries, heritages, backgrounds и особенности классов
// (classes.json, features[].desc). Прежний импорт резал текст (equipment 700 знаков, feats 1400, spells и особенности
// классов 1600, conditions 900 — с «…» в конце) и терял встроенную разметку Foundry: @Check (КС и спасбросок),
// @Damage (тип урона, формулы @item.level), @Template (размер и форма области), [[/act]] и [[/r]], @UUID без подписи,
// @Localize, @Embed, таблицы, значки действий. Здесь разметка разворачивается в текст книги:
//   @Check[reflex|dc:30|basic] → «DC 30 basic Reflex»; @Check[flat|dc:5] → «DC 5 flat check»;
//   @Damage[(@item.rank)d6[persistent,fire]] → «1d6 persistent fire» (формула — по рангу или уровню записи);
//   @Template[cone|distance:30] → «30-foot cone»; [[/act trip skill=acrobatics]] → «Trip (using Acrobatics)»;
//   @Localize — по lang/*.json системы; значки действий → ◆, ◆◆, ◆◆◆, ⤾ (реакция), ◇ (свободное);
//   <table> → таблица markdown; служебные строки (ссылки на эффекты «Spell Effect: …», журналы, кнопки урона,
//   хвосты-идентификаторы) убираются.
// Меняется только desc тех записей, у которых новый текст отличается; остальные поля и вид файлов не трогаются.
// Запуск (Foundry закрыт или паки копируются во временную папку — так и делается):
//   node tools/pf2-desc-fix.js "<Данные Foundry>/systems/pf2e" --foundry "<папка Foundry VTT>" [--dry] [--report файл.json]
// classic-level берется из Foundry (resources/app/node_modules), в зависимости проекта не входит.
// VTT Workshop © Sardor Isakhodjaev
'use strict';

// ---------------- HTML Foundry → текст: tools/pf2-conv.js ----------------
const { makeConv } = require('./pf2-conv.js');

// ---------------- загрузка паков и запись ----------------
const fs = require('fs');
const os = require('os');
const path = require('path');
const LIB = path.join(__dirname, '..', 'app/systems/pf2e/lib');
const args = process.argv.slice(2);
const opt = k => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : null;
};
const SYS = args[0] && !args[0].startsWith('--') ? args[0] : null;
const FOUNDRY = opt('--foundry');
const dry = args.includes('--dry');
const REPORT = opt('--report');
if (!SYS || !FOUNDRY || !fs.existsSync(path.join(SYS, 'system.json'))) {
  console.log(
    'Запуск: node tools/pf2-desc-fix.js "<данные Foundry>/systems/pf2e" --foundry "<папка Foundry VTT>" [--dry] [--report файл.json]'
  );
  process.exit(1);
}
const { ClassicLevel } = require(path.join(FOUNDRY, 'resources/app/node_modules/classic-level'));

// формулы, зависящие от персонажа (@actor…): словами, как в книге; ключ «id записи|формула» важнее общего
const ACTOR_WORDS = {
  'ceil(@actor.level/2)d6': '{t} damage equal to 1d6 per two levels you have (rounded up)',
  'ternary(gte(@actor.level,15),6,4)d6': '4d6',
  'ternary(gte(@actor.system.skills.intimidation.rank,4),3,ternary(gte(@actor.system.skills.intimidation.rank,3),2,1))d4':
    "1d4 {t} damage (2d4 if you're a master in Intimidation, 3d4 if you're legendary)",
  'wing-buffet|2*@actor.level': '',
  'wing-buffet|@actor.level': '',
  'wing-buffet|(floor(@actor.level/2))': '',
  'epiphany-at-the-crossroads|2*@actor.level': 'twice your level in',
  '(floor(@actor.level/6))d6': '1d6 {t} damage per six levels you have',
  '10+(5*@actor.abilities.str.mod)': '',
  '((floor((10+(5*@actor.abilities.str.mod))/10))d6+@actor.abilities.str.mod)': '',
  '(ternary(gte(@actor.level,20),4,ternary(gte(@actor.level,16),3,2)))d6': '{t}',
  'waters-of-creation|(floor(@actor.level/2))d6': '(half your level)d6',
  'waters-of-creation|(floor(@actor.level/2))d8': '(half your level)d8',
  '(3*(floor((@actor.level-2)/2)))d6': '3d6 {t} damage for every two levels you have above 2nd',
  '(@actor.level)d6': '1d6 damage per level you have',
  '(2*(1+@actor.level))': '2 × (your level + 1)',
  '(ceil(@actor.level/2))d8': '1d8',
  '(floor(@actor.level/2))d6': '',
};

const FILES = ['equipment', 'spells', 'feats', 'conditions', 'ancestries', 'heritages', 'backgrounds'];
const sysj = JSON.parse(fs.readFileSync(path.join(SYS, 'system.json'), 'utf8'));
const packDir = Object.fromEntries(sysj.packs.map(p => [p.name, p.path.split('/').pop()]));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pf2-packs-'));
const PACKS = {};
async function loadPack(name) {
  const dir = packDir[name] || name;
  if (PACKS[dir]) return PACKS[dir];
  const src = path.join(SYS, 'packs', dir);
  if (!fs.existsSync(src)) return (PACKS[dir] = { byId: {}, byName: {}, all: [] });
  const dst = path.join(TMP, dir);
  fs.cpSync(src, dst, { recursive: true });
  fs.rmSync(path.join(dst, 'LOCK'), { force: true });
  const db = new ClassicLevel(dst, { valueEncoding: 'json' });
  const byId = {},
    byName = {},
    all = [];
  for await (const [k, v] of db.iterator()) {
    if (!v || typeof v !== 'object') continue;
    const ks = k.split('!');
    byId[ks[ks.length - 1]] = v;
    if (k.startsWith('!items!') || k.startsWith('!journal!') || k.startsWith('!actors!')) {
      all.push(v);
      if (v.name) byName[v.name] = v;
    }
  }
  await db.close();
  return (PACKS[dir] = { byId, byName, all });
}
const packOf = name => PACKS[packDir[name] || name];

const lang = {};
const merge = (a, b) => {
  for (const [k, v] of Object.entries(b)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) merge((a[k] = a[k] && typeof a[k] === 'object' ? a[k] : {}), v);
    else a[k] = v;
  }
};
for (const f of ['en.json', 're-en.json', 'action-en.json']) {
  const p = path.join(SYS, 'lang', f);
  if (fs.existsSync(p)) merge(lang, JSON.parse(fs.readFileSync(p, 'utf8')));
}
const warns = [];
let cur = '';
const ctx = {
  actorWords: ACTOR_WORDS,
  warn: m => warns.push(cur + ': ' + m),
  loc: k => {
    const v = k.split('.').reduce((o, x) => (o ? o[x] : undefined), lang);
    return typeof v === 'string' ? v : null;
  },
  resolveUuid: u => {
    const m = u.match(
      /^Compendium\.pf2e\.([^.]+)\.(?:Item|Actor|JournalEntry|Macro|RollTable)\.([^.\s]+)(?:\.JournalEntryPage\.([^.\s]+))?/
    );
    const p = m && packOf(m[1]);
    const d = p && (p.byId[m[2]] || p.byName[m[2]]);
    if (!d) return null;
    if (m[3]) return { name: d.name, html: '' };
    return { name: d.name, html: (d.system && d.system.description && d.system.description.value) || '' };
  },
  actionName: slug => {
    const p = packOf('actionspf2e');
    const v = p && p.all.find(x => x.system && x.system.slug === slug);
    return v ? v.name : null;
  },
};
const C = makeConv(ctx);
const conv = (html, level) => C.convert(html, { level });
// «старый» вид: те же правила, но без замены значков и без снятия служебных строк — чтобы отделить записи,
// где поменялись только значки действий и служебные строки
const convLegacy = (html, level) => {
  ctx.legacy = true;
  try {
    return conv(html, level);
  } finally {
    ctx.legacy = false;
  }
};
const slugify = s =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

(async () => {
  // паки записей и все паки, на которые есть ссылки (с запасом на встроенные описания)
  for (const f of FILES)
    await loadPack(
      f === 'spells'
        ? 'spells-srd'
        : f === 'feats'
          ? 'feats-srd'
          : f === 'equipment'
            ? 'equipment-srd'
            : f === 'conditions'
              ? 'conditionitems'
              : f
    );
  for (const p of ['classes', 'classfeatures', 'actionspf2e']) await loadPack(p);
  for (let pass = 0; pass < 3; pass++) {
    const names = new Set();
    for (const p of Object.values(PACKS))
      for (const v of p.all)
        for (const m of JSON.stringify((v.system && v.system.description) || '').matchAll(/Compendium\.pf2e\.([a-z0-9-]+)\./g))
          names.add(m[1]);
    for (const n of names) await loadPack(n);
  }
  const index = dir => {
    const m = new Map();
    for (const v of PACKS[dir].all) {
      if (!v.system) continue;
      for (const k of [v.system.slug, slugify(v.name)]) if (k && !m.has(k)) m.set(k, v);
    }
    return m;
  };
  const report = {};
  const count = {};
  for (const f of FILES) {
    const file = path.join(LIB, f + '.json');
    const src = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(src);
    const ix = index(
      packDir[{ spells: 'spells-srd', feats: 'feats-srd', equipment: 'equipment-srd', conditions: 'conditionitems' }[f]] || f
    );
    // у народов и наследий списки без «• » (как в их импорте)
    ctx.bullet = f === 'heritages' || f === 'ancestries' ? '' : undefined;
    let n = 0;
    for (const r of data) {
      const v = ix.get(r.id);
      if (!v || typeof r.desc !== 'string') continue;
      cur = f + '/' + r.id;
      ctx.id = r.id;
      const lvl = v.system.level && v.system.level.value;
      const html = (v.system.description && v.system.description.value) || '';
      const d = conv(html, lvl);
      if (!d || d === r.desc) continue;
      report[cur] = { old: r.desc, new: d, mech: convLegacy(html, lvl) === r.desc };
      r.desc = d;
      n++;
    }
    count[f] = n;
    if (n && !dry) fs.writeFileSync(file, JSON.stringify(data));
  }
  // особенности классов
  {
    const file = path.join(LIB, 'classes.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ix = index('classes');
    const CLASSES = new Set(PACKS.classes.all.map(v => v.name));
    // классы PF2e, которых может не быть в паке classes (оговорки в общих особенностях)
    const ALL_CLASSES = new Set([
      'Guardian',
      'Inventor',
      'Commander',
      'Exemplar',
      'Gunslinger',
      'Kineticist',
      'Magus',
      'Psychic',
      'Summoner',
      'Thaumaturge',
      'Animist',
    ]);
    ctx.bullet = undefined;
    let n = 0;
    for (const cl of data) {
      const v = ix.get(cl.id);
      if (!v) continue;
      const items = Object.values(v.system.items || {});
      (cl.features || []).forEach((f, i) => {
        const it = items.find(x => x.name === f.name && x.level === f.level) || items.find(x => x.name === f.name);
        const d = it && ctx.resolveUuid(it.uuid);
        if (!d) return;
        cur = 'classes/' + cl.id + '/' + i;
        ctx.id = cl.id;
        let html = d.html;
        // общая особенность нескольких классов (Spell Repertoire): только часть своего класса
        const own = `<strong>${cl.name}</strong> @Localize`;
        if (html.includes(own) && /<hr\s*\/?>/.test(html))
          html = html
            .split(/<hr\s*\/?>/)
            .find(s => s.includes(own))
            .replace(`<strong>${cl.name}</strong> `, '');
        // абзацы «<strong>Bard, Rogue</strong> …» по классам — только абзац своего класса
        const paras = html.match(/<p><strong>([^<]+)<\/strong>[\s\S]*?<\/p>/g) || [];
        const lab = p => p.match(/<p><strong>([^<]+)<\/strong>/)[1].split(/,\s*/);
        if (paras.length > 1 && paras.every(p => lab(p).every(x => CLASSES.has(x)))) {
          const mine = paras.find(p => lab(p).includes(cl.name));
          if (mine) html = mine.replace(/<strong>[^<]+<\/strong>\s*/, '');
        }
        // оговорки для других классов («<strong>Guardian</strong> …») после общего текста — убрать
        html = html.replace(/<p><strong>([^<]+)<\/strong>[\s\S]*?<\/p>/g, (m, l) => {
          const ls = l.split(/,\s*/);
          return ls.every(x => CLASSES.has(x) || ALL_CLASSES.has(x)) && !ls.includes(cl.name) ? '' : m;
        });
        const t = conv(html, f.level);
        if (!t || t === f.desc) return;
        report[cur] = { name: f.name, old: f.desc, new: t, mech: false };
        f.desc = t;
        n++;
      });
    }
    count.classes = n;
    if (n && !dry) fs.writeFileSync(file, JSON.stringify(data));
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log((dry ? 'Проверка (без записи): ' : 'Обновлено описаний: ') + JSON.stringify(count));
  if (warns.length) console.log('Не разобрано:\n  ' + warns.join('\n  '));
  if (REPORT) fs.writeFileSync(REPORT, JSON.stringify(report, null, 1));
})().catch(e => {
  console.error(e);
  process.exit(1);
});
