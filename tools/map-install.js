// Положить карты Картографа (.json: одна карта или { maps: [...] }) в хранилище приложения: файл каждой карты
// store-maps-<id>.json и id в оглавлении store-maps.json.
// Приложение должно быть закрыто (иначе оно перепишет оглавление своим). Прежнее оглавление копируется рядом (.bak).
// Запуск: node tools/map-install.js <карта.json> [папка данных; по умолчанию %APPDATA%/VTT Workshop]
const fs = require('fs');
const path = require('path');
const file = process.argv[2];
const DATA = process.argv[3] || path.join(process.env.APPDATA || '', 'VTT Workshop');
if (!file) throw new Error('нужен файл карты');
const J = JSON.parse(fs.readFileSync(file, 'utf8')),
  maps = J.maps || [J];
for (const m of maps) if (!/^[A-Za-z0-9_-]+$/.test(m.id)) throw new Error('id карты — только латиница, цифры, _ и -');
const ixP = path.join(DATA, 'store-maps.json');
const ix = fs.existsSync(ixP) ? JSON.parse(fs.readFileSync(ixP, 'utf8')) : { lib: { spr: {}, pat: {} }, parts: [] };
if (fs.existsSync(ixP)) fs.copyFileSync(ixP, ixP + '.bak');
ix.parts = Array.isArray(ix.parts) ? ix.parts : [];
for (const m of maps) {
  if (!ix.parts.includes(m.id)) ix.parts.push(m.id);
  fs.writeFileSync(path.join(DATA, 'store-maps-' + m.id + '.json'), JSON.stringify(m));
}
fs.writeFileSync(ixP, JSON.stringify(ix));
console.log(`${maps.map(m => '«' + m.name + '»').join(', ')} в ${DATA}: карт в оглавлении ${ix.parts.length}`);
