// Переписывание справочников вселенных (app/lore/*.json) по частям.
// node tools/lore-chunks.js split  — режет страницы на части design/lore-style/in/<справочник>-NN.json: [{id,title,cat,gm,html}]
// node tools/lore-chunks.js merge  — собирает design/lore-style/out/<справочник>-NN.json ({ "<id>": "<html>" }) обратно,
//   проверяя: все id на месте, набор ссылок [[…]] страницы не изменился, нет «ё», теги те же по видам; поднимает rev.
// VTT Workshop © Sardor Isakhodjaev.
const fs = require('fs'),
  path = require('path');
const ROOT = path.join(__dirname, '..'),
  LORE = path.join(ROOT, 'app', 'lore'),
  DIR = path.join(ROOT, 'design', 'lore-style');
const SETS = ['tes', 'wow', 'touhou', 'dnd', 'pf'],
  SIZE = 70000;
const links = h => [...h.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)].map(m => m[1].trim()).sort();
const tags = h => {
  const t = {};
  for (const m of h.matchAll(/<(\/?)(\w+)/g)) t[m[1] + m[2]] = (t[m[1] + m[2]] || 0) + 1;
  return t;
};
const mode = process.argv[2];
if (mode === 'split') {
  for (const s of SETS) {
    const d = JSON.parse(fs.readFileSync(path.join(LORE, s + '.json'), 'utf8'));
    let part = [],
      len = 0,
      n = 0;
    const flush = () => {
      if (!part.length) return;
      n++;
      fs.writeFileSync(path.join(DIR, 'in', `${s}-${String(n).padStart(2, '0')}.json`), JSON.stringify(part, null, 1));
      part = [];
      len = 0;
    };
    for (const p of d.pages) {
      part.push({ id: p.id, title: p.title, cat: p.cat, gm: !!p.gm, html: p.html });
      len += p.html.length;
      if (len >= SIZE) flush();
    }
    flush();
    console.log(s, 'частей', n, 'страниц', d.pages.length);
  }
} else if (mode === 'merge') {
  let bad = 0;
  for (const s of SETS) {
    const file = path.join(LORE, s + '.json'),
      d = JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = {};
    for (const f of fs.readdirSync(path.join(DIR, 'out')).filter(f => f.startsWith(s + '-')))
      Object.assign(out, JSON.parse(fs.readFileSync(path.join(DIR, 'out', f), 'utf8')));
    let done = 0;
    const errs = [];
    for (const p of d.pages) {
      const h = out[p.id];
      if (h == null) {
        errs.push(`нет страницы: ${p.title}`);
        continue;
      }
      const a = links(p.html),
        b = links(h);
      const lost = [...new Set(a)].filter(x => !b.includes(x)),
        added = [...new Set(b)].filter(x => !a.includes(x));
      if (lost.length) errs.push(`${p.title}: пропали ссылки ${lost.join(', ')}`);
      if (added.length) errs.push(`${p.title}: новые ссылки ${added.join(', ')}`);
      if (/[ёЁ]/.test(h)) errs.push(`${p.title}: буква «ё»`);
      const ta = tags(p.html),
        tb = tags(h);
      for (const k of Object.keys(tb)) if (!/^\/?(p|b|i|ul|li|h3|table|tr|th|td)$/.test(k)) errs.push(`${p.title}: чужой тег ${k}`);
      for (const k of ['table', 'tr', 'td', 'th']) if ((ta[k] || 0) !== (tb[k] || 0)) errs.push(`${p.title}: таблица изменена (${k})`);
      for (const k of ['p', 'b', 'i', 'ul', 'li', 'h3', 'table', 'tr', 'th', 'td'])
        if ((tb[k] || 0) !== (tb['/' + k] || 0)) errs.push(`${p.title}: не закрыт <${k}>`);
      if (h.length < p.html.length * 0.6) errs.push(`${p.title}: текст короче на ${Math.round(100 - (100 * h.length) / p.html.length)}%`);
      p.html = h;
      p.updated = new Date().toISOString().slice(0, 10) + 'T00:00:00Z';
      done++;
    }
    console.log(`${s}: страниц ${done} из ${d.pages.length}, замечаний ${errs.length}`);
    for (const e of errs.slice(0, 40)) console.log('   ' + e);
    bad += errs.length;
    if (!errs.length && process.argv[3] === '--write') {
      d.rev = (Number(d.rev) || 1) + 1;
      fs.writeFileSync(file, JSON.stringify(d) + '\n');
      console.log('   записано, rev ' + d.rev);
    }
  }
  process.exit(bad ? 1 : 0);
} else console.log('node tools/lore-chunks.js split | merge [--write]');
