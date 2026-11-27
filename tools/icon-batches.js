// Пакеты значков для перерисовки в одном стиле (Gemini): все значки интерфейса и систем + свои значки для навыков и черт GURPS,
// у которых сейчас только значок категории. Пишет design/icons-v2/batches/*.txt (по 40 значков) и design/icons-v2/map-new.json
// (какой записи GURPS какой новый значок назначить). Запуск: node tools/icon-batches.js
// VTT Workshop © Sardor Isakhodjaev.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  APP = path.join(ROOT, 'app'),
  OUT = path.join(ROOT, 'design', 'icons-v2'),
  rd = p => JSON.parse(fs.readFileSync(path.join(APP, p), 'utf8'));
const slug = s =>
  String(s)
    .toLowerCase()
    .replace(/@[^@]*@/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
const groups = [];
const add = (title, folder, items) => groups.push({ title, folder, items });

// 1. интерфейс: символы спрайта index.html
{
  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  const ids = [...html.matchAll(/<symbol id="i-([^"]+)"/g)].map(m => m[1]);
  add(
    'Интерфейс',
    'ui',
    ids.map(id => ({ name: id, what: 'значок интерфейса: ' + id.replace(/^u-/, '').replace(/-/g, ' '), hint: '' }))
  );
}
// 2. GURPS: категории и значки записей; подсказка — какие записи им обозначены
const G = rd('systems/gurps4/lib/icons.json'),
  names = rd('systems/gurps4/lib/names.json'),
  ru = (k, en) => {
    const sec = { s: 's', t: 't', p: 'p' }[k];
    const N = names[sec] || {} || {};
    return N[en] || (names.t || {})[en] || '';
  };
{
  const users = {};
  for (const [k, v] of Object.entries(G)) (users[v] = users[v] || []).push(k.split('|')[1]);
  const mk = pre =>
    Object.keys(users)
      .filter(v => v.startsWith(pre))
      .sort()
      .map(v => ({
        name: path.basename(v),
        what: users[v]
          .slice(0, 3)
          .map(x => x.replace(/@[^@]*@/g, '…'))
          .join(', '),
        hint: users[v].length > 3 ? `и еще ${users[v].length - 3}` : '',
      }));
  add('GURPS: категории навыков и школы магии', 'gurps-categories', mk('c/'));
  add('GURPS: значки навыков, черт и заклинаний', 'gurps-items', mk('i/'));
}
// 3. значки систем (файлы в папках систем)
for (const [dir, title] of [
  ['systems/dnd2024/icons', 'D&D: классы и виды'],
  ['systems/pf2e/icons', 'PF2e: классы и родословные'],
  ['systems/fom2/icons', 'FoM2: значки по словам'],
  ['systems/avpp/art/abilities', 'АвПП: способности'],
  ['systems/avpp/art/items', 'АвПП: предметы'],
]) {
  const files = fs
    .readdirSync(path.join(APP, dir))
    .filter(f => f.endsWith('.svg'))
    .sort();
  add(
    title,
    dir.replace(/^systems\//, '').replace(/\//g, '-'),
    files.map(f => ({ name: f.replace(/\.svg$/, ''), what: f.replace(/\.svg$/, '').replace(/[-_]/g, ' '), hint: '' }))
  );
}
// подсказки для АвПП: названия способностей и предметов из данных
{
  const A = rd('systems/avpp/lib/avpp.json'),
    by = {};
  for (const x of [...(A.abilities || []), ...(A.items || [])])
    if (x.icon) by[path.basename(x.icon).replace(/\.\w+$/, '')] = (x.name || '') + (x.cls ? ` (${x.cls})` : '');
  for (const g of groups) if (g.folder.startsWith('avpp')) for (const it of g.items) if (by[it.name]) it.what = by[it.name];
}
// 4. дополнительно: свои значки для навыков и черт GURPS, у которых сейчас только значок категории
const map = {};
for (const [k, title] of [
  ['s', 'GURPS (дополнительно): свои значки навыков'],
  ['t', 'GURPS (дополнительно): свои значки черт'],
]) {
  const items = [];
  const seen = new Set();
  for (const [key, v] of Object.entries(G)) {
    if (!key.startsWith(k + '|') || !v.startsWith('c/')) continue;
    const en = key.slice(2),
      base = en.replace(/\s*\(.*\)$/, '').replace(/\/TL\d*$/, ''),
      id = (k === 's' ? 'skill-' : 'trait-') + slug(base);
    map[key] = 'n/' + id;
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({ name: id, what: base + (ru(k, en) ? ` — ${ru(k, en)}` : ''), hint: k === 's' ? 'навык' : 'черта' });
  }
  add(title, k === 's' ? 'gurps-new-skills' : 'gurps-new-traits', items);
}

// запись пакетов
fs.rmSync(path.join(OUT, 'batches'), { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'batches'), { recursive: true });
let n = 0,
  total = 0;
const index = [];
for (const g of groups) {
  for (let i = 0; i < g.items.length; i += 40) {
    n++;
    const part = g.items.slice(i, i + 40),
      file = `batch-${String(n).padStart(3, '0')}.txt`;
    total += part.length;
    const body =
      `Пакет ${n}. ${g.title} (${i + 1}–${i + part.length} из ${g.items.length}). Папка: ${g.folder}/\n` +
      `Правила — как в начале диалога (стиль, формат <symbol>). NAME — ровно как дано.\n\n` +
      `NAME | что это | подсказка\n` +
      part.map(x => `${x.name} | ${x.what} | ${x.hint}`).join('\n') +
      '\n';
    fs.writeFileSync(path.join(OUT, 'batches', file), body);
    index.push(`${file}\t${g.folder}\t${part.length}\t${g.title}`);
  }
}
fs.writeFileSync(path.join(OUT, 'batches', 'INDEX.tsv'), 'файл\tпапка\tзначков\tгруппа\n' + index.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'map-new.json'), JSON.stringify(map, null, 1));
console.log(`пакетов ${n}, значков ${total}; групп: ${groups.map(g => `${g.title} ${g.items.length}`).join('; ')}`);
