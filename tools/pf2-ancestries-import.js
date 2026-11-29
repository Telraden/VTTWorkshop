// Народы и наследия PF2e из открытого набора системы pf2e для Foundry VTT (github.com/foundryvtt/pf2e, packs/pf2e)
// → app/systems/pf2e/lib/ancestries.json и heritages.json. Уже имеющиеся записи не трогаются (у них выверенные
// тексты), добавляются только новые. У каждой новой записи — книга (src) и лицензия (lic: ORC или OGL).
// Набор берется с диска (так нет лимита запросов GitHub):
//   git clone --depth 1 --filter=blob:none --sparse https://github.com/foundryvtt/pf2e <папка>
//   cd <папка> && git sparse-checkout set packs/pf2e/ancestries packs/pf2e/heritages
// Запуск: node tools/pf2-ancestries-import.js <папка>/packs/pf2e [--dry]
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const LIB = path.join(__dirname, '..', 'app/systems/pf2e/lib');
const SRCDIR = process.argv[2],
  dry = process.argv.includes('--dry');
if (!SRCDIR || !fs.existsSync(path.join(SRCDIR, 'ancestries'))) {
  console.log('Укажи папку packs/pf2e набора: node tools/pf2-ancestries-import.js <папка>/packs/pf2e [--dry]');
  process.exit(1);
}
const walk = d =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    const p = path.join(d, e.name);
    return e.isDirectory() ? walk(p) : /\.json$/.test(e.name) && !e.name.startsWith('_') ? [p] : [];
  });
const load = d => walk(d).map(p => JSON.parse(fs.readFileSync(p, 'utf8')));
// текст описания: без разметки и ссылок Foundry
const text = h =>
  String(h || '')
    .replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, (m, t) => t)
    .replace(/@\w+\[[^\]]*\](\{([^}]*)\})?/g, (m, a, t) => t || '')
    .replace(/<\/(p|h\d|li|tr)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
const SRC = { 'Pathfinder Player Core': 'PC1', 'Pathfinder Player Core 2': 'PC2' };
const pub = s => {
  const p = (s && s.publication) || {};
  return { src: SRC[p.title] || p.title || '', lic: p.license || '' };
};
const slug = j => j.system.slug || j.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const anc = JSON.parse(fs.readFileSync(path.join(LIB, 'ancestries.json'), 'utf8')),
  her = JSON.parse(fs.readFileSync(path.join(LIB, 'heritages.json'), 'utf8')),
  haveA = new Set(anc.map(x => x.id)),
  haveH = new Set(her.map(x => x.id));
const addA = [];
for (const j of load(path.join(SRCDIR, 'ancestries'))) {
  if (j.type !== 'ancestry') continue;
  const s = j.system,
    id = slug(j);
  if (haveA.has(id)) continue;
  addA.push({
    id,
    name: j.name,
    ...pub(s),
    hp: s.hp,
    size: s.size,
    speed: s.speed,
    boosts: Object.values(s.boosts || {})
      .map(b => b.value || [])
      .filter(v => v.length),
    flaws: Object.values(s.flaws || {}).flatMap(b => b.value || []),
    vision: s.vision || 'normal',
    traits: (s.traits && s.traits.value) || [],
    lang: (s.languages && s.languages.value) || [],
    addLang: (s.additionalLanguages && s.additionalLanguages.count) || 0,
    desc: text(s.description && s.description.value),
    feats: Object.values(s.items || {}).map(i => i.name),
  });
}
const newA = new Set(addA.map(x => x.id)),
  addH = [];
for (const j of load(path.join(SRCDIR, 'heritages'))) {
  if (j.type !== 'heritage') continue;
  const s = j.system,
    id = slug(j),
    a = (s.ancestry && s.ancestry.slug) || '';
  // наследия новых народов и универсальные (без народа), которых еще нет
  if (haveH.has(id) || (a && !newA.has(a))) continue;
  addH.push({ id, name: j.name, ...pub(s), anc: a, desc: text(s.description && s.description.value) });
}
addA.sort((x, y) => x.name.localeCompare(y.name));
addH.sort((x, y) => (x.anc + x.name).localeCompare(y.anc + y.name));
const cnt = (L, k) => L.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
console.log(`новых народов: ${addA.length}`, cnt(addA, 'lic'));
console.log(`новых наследий: ${addH.length}, из них универсальных ${addH.filter(x => !x.anc).length}`, cnt(addH, 'lic'));
if (!dry) {
  fs.writeFileSync(path.join(LIB, 'ancestries.json'), JSON.stringify([...anc, ...addA]));
  fs.writeFileSync(path.join(LIB, 'heritages.json'), JSON.stringify([...her, ...addH]));
  console.log('записано');
}
