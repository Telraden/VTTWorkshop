// Значки систем и символы Картографа из открытого набора game-icons.net (CC BY 3.0, авторы — см. app/assets/CREDITS.txt).
// Подбор по смыслу хранится в design/icons-v2/open/mapping.json: { "<папка>": { "<id>": "<имя значка game-icons>" } }.
// Скрипт перерисовывает выбранные значки в стиле приложения (полупрозрачная заливка + контур) и раскладывает по местам:
// - файлы значков GURPS, D&D, PF2e, FoM2, АвПП (те же имена, что были);
// - свои значки навыков и черт GURPS (раньше был только значок категории) — в icons/items, ссылки в lib/icons.json;
// - символы Картографа — тела SPR в app/mapmaker.js.
// Запуск: node tools/icon-open.js. VTT Workshop © Sardor Isakhodjaev.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  APP = path.join(ROOT, 'app');
const GI = require('@iconify-json/game-icons/icons.json').icons;
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'design', 'icons-v2', 'open', 'mapping.json'), 'utf8'));
const W = 16; // толщина контура в единицах 512-сетки (~0.75 px при 24 px)
const DIR = {
  'gurps-categories': 'systems/gurps4/icons/categories',
  'gurps-items': 'systems/gurps4/icons/items',
  'gurps-new-skills': 'systems/gurps4/icons/items',
  'gurps-new-traits': 'systems/gurps4/icons/items',
  'dnd2024-icons': 'systems/dnd2024/icons',
  'pf2e-icons': 'systems/pf2e/icons',
  'fom2-icons': 'systems/fom2/icons',
  'avpp-art-abilities': 'systems/avpp/art/abilities',
  'avpp-art-items': 'systems/avpp/art/items',
};
const body = name => {
  const ic = GI[name];
  if (!ic) throw new Error('нет значка ' + name);
  return ic.body.replace(/\s*fill="currentColor"/g, '');
};
const fileSvg = name => {
  const b = body(name);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="24" height="24">` +
    `<g style="fill:#000;fill-opacity:.35">${b}</g>` +
    `<g fill="none" stroke="#000" stroke-width="${W}" stroke-linejoin="round">${b}</g></svg>\n`
  );
};
let files = 0;
const used = {};
for (const [folder, m] of Object.entries(MAP)) {
  if (folder === 'mapmaker') continue;
  const dir = DIR[folder];
  if (!dir) throw new Error('неизвестная папка ' + folder);
  for (const [id, name] of Object.entries(m)) {
    if (!id || /-$/.test(id)) continue; // пустые имена вроде «trait-» (шаблонные черты) — остаются со значком категории
    fs.writeFileSync(path.join(APP, dir, id + '.svg'), fileSvg(name));
    used[name] = 1;
    files++;
  }
}
// ссылки на свои значки навыков и черт GURPS
{
  const p = path.join(APP, 'systems/gurps4/lib/icons.json'),
    I = JSON.parse(fs.readFileSync(p, 'utf8')),
    N = JSON.parse(fs.readFileSync(path.join(ROOT, 'design/icons-v2/map-new.json'), 'utf8'));
  const have = new Set([...Object.keys(MAP['gurps-new-skills'] || {}), ...Object.keys(MAP['gurps-new-traits'] || {})]);
  let n = 0;
  for (const [k, v] of Object.entries(N)) {
    const id = v.replace(/^n\//, '');
    if (have.has(id) && !/-$/.test(id) && I[k]) {
      I[k] = 'i/' + id;
      n++;
    }
  }
  fs.writeFileSync(p, JSON.stringify(I));
  console.log(`GURPS: своих значков навыков и черт назначено ${n}`);
}
// символы Картографа: viewBox 0 0 100 100, заливка var(--mm2), контур currentColor
if (MAP.mapmaker) {
  const p = path.join(APP, 'mapmaker.js');
  let t = fs.readFileSync(p, 'utf8');
  const start = t.indexOf('const SPR = {'),
    end = t.indexOf('\n  };', start);
  let s = t.slice(start, end),
    n = 0;
  for (const [id, name] of Object.entries(MAP.mapmaker)) {
    const b = body(name),
      svg =
        `<g transform="scale(.1953125)"><g fill="var(--mm2)">${b}</g>` +
        `<g fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round">${b}</g></g>`;
    const re = new RegExp(`(\\n    ${id}: \\[\\s*'[^']*',\\s*'[^']*',\\s*)'[^']*'`);
    if (!re.test(s)) throw new Error('нет символа Картографа ' + id);
    s = s.replace(re, (all, head) => head + `'${svg}'`);
    used[name] = 1;
    n++;
  }
  fs.writeFileSync(p, t.slice(0, start) + s + t.slice(end));
  console.log(`Картограф: символов ${n}`);
}
console.log(`файлов значков ${files}; разных значков game-icons ${Object.keys(used).length}`);
// авторы использованных значков — для строки об авторстве (CC BY 3.0)
{
  const A = {};
  for (const l of fs.readFileSync(path.join(ROOT, 'design', 'icons-v2', 'open', 'authors.tsv'), 'utf8').split('\n')) {
    const [n, a] = l.trim().split('\t');
    if (n) A[n] = a;
  }
  const by = {};
  for (const n of Object.keys(used).sort()) (by[A[n] || 'game-icons.net'] = by[A[n] || 'game-icons.net'] || []).push(n);
  const txt =
    'Значки систем и символы Картографа взяты из набора game-icons.net и перекрашены в стиль приложения.\n' +
    'Лицензия: Creative Commons Attribution 3.0 — https://creativecommons.org/licenses/by/3.0/\n' +
    'Источник: https://game-icons.net\n\nАвторы и их значки:\n\n' +
    Object.keys(by)
      .sort()
      .map(a => `${a} (${by[a].length}): ${by[a].join(', ')}`)
      .join('\n\n') +
    '\n';
  fs.writeFileSync(path.join(APP, 'assets', 'CREDITS-game-icons.txt'), txt);
  console.log(`авторов: ${Object.keys(by).length}`);
}
