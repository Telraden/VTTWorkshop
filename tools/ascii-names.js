// Имена файлов приложения — только латиница, цифры и знаки ASCII: сборщик установщика (makensis) падает на других именах.
const fs = require('fs'),
  path = require('path');
const bad = [];
const walk = d => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (/[^\x20-\x7e]/.test(f.name)) bad.push(p);
    if (f.isDirectory()) walk(p);
  }
};
walk(path.join(__dirname, '..', 'app'));
bad.forEach(p => console.log('не ASCII:', p));
console.log(bad.length ? `имена файлов: расхождений ${bad.length}` : 'имена файлов: OK');
process.exit(bad.length ? 1 : 0);
