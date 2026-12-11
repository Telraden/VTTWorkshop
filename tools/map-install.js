// Положить карту Картографа (.json) в хранилище приложения: файл карты store-maps-<id>.json и id в оглавлении store-maps.json.
// Приложение должно быть закрыто (иначе оно перепишет оглавление своим). Прежнее оглавление копируется рядом (.bak).
// Запуск: node tools/map-install.js <карта.json> [папка данных; по умолчанию %APPDATA%/VTT Workshop]
const fs = require('fs');
const path = require('path');
const file = process.argv[2];
const DATA = process.argv[3] || path.join(process.env.APPDATA || '', 'VTT Workshop');
if (!file) throw new Error('нужен файл карты');
const map = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!/^[A-Za-z0-9_-]+$/.test(map.id)) throw new Error('id карты — только латиница, цифры, _ и -');
const ixP = path.join(DATA, 'store-maps.json');
const ix = fs.existsSync(ixP) ? JSON.parse(fs.readFileSync(ixP, 'utf8')) : { lib: { spr: {}, pat: {} }, parts: [] };
if (fs.existsSync(ixP)) fs.copyFileSync(ixP, ixP + '.bak');
ix.parts = Array.isArray(ix.parts) ? ix.parts : [];
if (!ix.parts.includes(map.id)) ix.parts.push(map.id);
fs.writeFileSync(path.join(DATA, 'store-maps-' + map.id + '.json'), JSON.stringify(map));
fs.writeFileSync(ixP, JSON.stringify(ix));
console.log(`«${map.name}» в ${DATA}: карт в оглавлении ${ix.parts.length}`);
