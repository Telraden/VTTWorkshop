// Таблицы волшебных предметов D&D (файл автора «Magic Item Tables.docx», 21.12.2026) → app/systems/dnd2024/lib/magic-tables.json.
// В приложение идут только записи, которые есть в данных SRD 5.2.1 (magic.json, equipment.json, spells.json): прочие
// названия помечаются { x } и при броске перебрасываются (D&D — только открытый контент). Отчет — notes/dnd-magic-tables.md.
// Запуск: node tools/dnd-magic-tables.js [путь к .docx] (по умолчанию design/dnd-magic-tables/source/Magic Item Tables.docx)
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs'),
  path = require('path'),
  { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'),
  SRC = process.argv[2] || path.join(ROOT, 'design', 'dnd-magic-tables', 'source', 'Magic Item Tables.docx'),
  LIB = path.join(ROOT, 'app', 'systems', 'dnd2024', 'lib');
const arr = v => (Array.isArray(v) ? v : v.items || Object.values(v)[0]);
const MAGIC = arr(require(path.join(LIB, 'magic.json'))),
  EQUIP = arr(require(path.join(LIB, 'equipment.json'))),
  SPELLS = arr(require(path.join(LIB, 'spells.json')));

function docXml(f) {
  let r = spawnSync('unzip', ['-p', f, 'word/document.xml'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status === 0 && r.stdout) return r.stdout;
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mit-'));
  r = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${f}' -DestinationPath '${tmp}' -Force`]);
  return fs.readFileSync(path.join(tmp, 'word', 'document.xml'), 'utf8');
}
const ent = s =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
// строки: абзацы и переносы <w:br/>
const lines = ent(
  docXml(SRC)
    .replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<[^>]+>/g, '')
)
  .split('\n')
  .map(s => s.replace(/\s+/g, ' ').trim())
  .filter(Boolean);

const norm = s =>
  String(s)
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/armour/g, 'armor')
    .replace(/\(10\)/g, '')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s+/g, ' ')
    .trim();
// мягкое имя: без дефисов, множественного -s, уточнения в скобках в конце
const loose = s =>
  norm(s)
    .replace(/ \([^)]*\)$/, '')
    .replace(/-/g, ' ')
    .split(' ')
    .map(w => w.replace(/s$/, ''))
    .join(' ');
const byName = L => {
  const M = new Map(L.map(x => [norm(x.name), x]));
  for (const x of L) if (!M.has('~' + loose(x.name))) M.set('~' + loose(x.name), x);
  return M;
};
// переименования SRD: имя собственное в названии убрано
const ALIAS = { 'quiver of ehlonna': 'efficient quiver', 'iron bands of bilarro': 'iron bands' };
const find = (M, n) => {
  n = ALIAS[n] || n;
  const k = n.replace(/^[a-z]+'s /, '');
  // уточнение в скобках разбирает magicRef: здесь мягкое сравнение только без скобок
  return M.get(n) || M.get(k) || (/\(/.test(n) ? null : M.get('~' + loose(n)) || M.get('~' + loose(k)));
};
const MM = byName(MAGIC),
  EM = byName(EQUIP),
  SM = byName(SPELLS);
const missing = new Set();
// запись таблицы волшебных предметов → ссылка на данные
function magicRef(name) {
  const n = norm(name);
  let m;
  if ((m = n.match(/^spell scroll \(level (\d)\)$/))) return { scroll: +m[1] };
  if ((m = n.match(/^1 (common|uncommon|rare|very rare|legendary) (consumable\/minor|consumable|permanent) item$/)))
    return { up: key(m[1], m[2]) };
  if ((m = n.match(/^1 (permanent|consumable\/minor) legendary item$/))) return { up: key('legendary', m[1]) };
  if (n === '1 artifact') return { up: 'artifact' };
  if (find(MM, n)) return { m: find(MM, n).id };
  if ((m = n.match(/^(.+?) \(\+(\d)\)$/))) {
    const a = MM.get(`${m[1]} +${m[2]}`) || MM.get(`${m[1]}, +${m[2]}`);
    if (a) return { m: a.id };
  }
  if ((m = n.match(/^(.+?) \((.+)\)$/))) {
    const base = m[1].replace(/^potions? of healing$/, 'potions of healing');
    const a = find(MM, base) || find(MM, base.replace(/^potion /, 'potions '));
    if (a) return { m: a.id, v: name.match(/\(([^)]+)\)\s*$/)[1] };
  }
  const p = find(MM, n.replace(/^potion /, 'potions '));
  if (p) return { m: p.id };
  missing.add(name);
  return { x: name };
}
function key(r, k) {
  return r.replace(' ', '') + '/' + (/perm/.test(k) ? 'perm' : 'cons');
}
const equipRef = name => {
  const n = norm(name),
    a = find(EM, n) || find(EM, n.replace(/ armor$/, '')) || find(EM, n + ' armor');
  if (a) return { e: a.id };
  missing.add(name);
  return { x: name };
};
// заклинание: «Melf’s Acid Arrow» → «Acid Arrow» (в SRD без имен собственных)
const spellRef = name => {
  const n = norm(name).replace(/\*$/, ''),
    a = find(SM, n);
  if (a) return { s: a.id };
  missing.add(name);
  return { x: name };
};

const RAR = { common: 'common', uncommon: 'uncommon', rare: 'rare', 'very rare': 'veryrare', legendary: 'legendary', artifact: 'artifact' };
const T = {};
let rar = '',
  kind = '',
  sec = '',
  t = null,
  swords = 0;
const ROW = /^(\d{2})(?:\s*-\s*(\d{2}))?\s*[–-]\s*(.+)$/;
for (const s of lines) {
  const low = s.toLowerCase();
  if (RAR[low]) {
    rar = RAR[low];
    sec = 'magic';
    kind = rar === 'artifact' ? 'all' : kind;
    if (rar === 'artifact') t = T.artifact = [];
    continue;
  }
  if (/^(consumable|consumable\/minor|permanent)$/.test(low)) {
    kind = low === 'permanent' ? 'perm' : 'cons';
    t = T[rar + '/' + kind] = [];
    continue;
  }
  if (low === 'weapons') {
    sec = 'weapons';
    t = T.weapons = [];
    continue;
  }
  if (low === 'swords') {
    sec = 'swords';
    swords = 0;
    t = null;
    continue;
  }
  if (low === 'armour' || low === 'armor') {
    sec = 'armor';
    t = T.armor = [];
    continue;
  }
  if (low === 'spell scroll') {
    sec = 'scroll';
    continue;
  }
  let m;
  if (sec === 'scroll' && (m = low.match(/^level (\d)$/))) {
    t = T['scroll/' + m[1]] = [];
    continue;
  }
  if (!(m = s.match(ROW))) continue;
  const lo = +m[1] || 100,
    hi = m[2] != null ? +m[2] || 100 : lo,
    name = m[3].trim();
  // у «Мечей» две таблицы подряд без заголовков: новая начинается с 01
  if (sec === 'swords' && lo === 1) t = T['swords' + (++swords > 1 ? swords : '')] = [];
  if (!t) continue;
  const ref = sec === 'magic' ? magicRef(name) : sec === 'scroll' ? spellRef(name) : equipRef(name);
  t.push([lo, hi, ref]);
}
const out = {
  src: 'Magic Item Tables.docx (файл автора, 21.12.2026); записи — только из данных SRD 5.2.1',
  tables: T,
};
fs.writeFileSync(path.join(LIB, 'magic-tables.json'), JSON.stringify(out));
const rep = [
  '# Таблицы волшебных предметов D&D: сверка с данными SRD',
  '',
  `Источник — файл автора «Magic Item Tables.docx» (21.12.2026), сборка — \`node tools/dnd-magic-tables.js\`. Таблиц: ${Object.keys(T).length}.`,
  'Записи, которых нет в данных SRD 5.2.1 (magic.json, equipment.json, spells.json), в приложение не идут: при броске на них бросок повторяется.',
  '',
  ...Object.entries(T).map(([k, L]) => `- \`${k}\`: строк ${L.length}, вне SRD ${L.filter(r => r[2].x).length}`),
  '',
  `## Нет в данных SRD (${missing.size})`,
  '',
  [...missing].sort().join(', '),
  '',
];
fs.writeFileSync(path.join(ROOT, 'notes', 'dnd-magic-tables.md'), rep.join('\n'));
console.log('таблиц', Object.keys(T).length, 'вне SRD', missing.size);
for (const [k, L] of Object.entries(T)) console.log(k, L.length, L.filter(r => r[2].x).length);
