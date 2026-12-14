// Аудит 5, п. 14 (решение автора п. 8): предел размера в file:openText (main-books.js) до чтения файла,
// а наши большие файлы читаются: JSON с картой Кабестана (design/maps/kabestan/kabestan-full.png, 71 МБ) картинкой base64.
// Без Electron: модуль electron подменен. Запуск: node tools/tests/au5file.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const ROOT = process.env.AU5_ROOT || path.join(__dirname, '..', '..');

let fails = 0;
const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));

const H = {};
let pick = '';
const fake = {
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [pick] }) },
  ipcMain: { handle: (k, f) => (H[k] = f) },
  shell: {},
  app: { getPath: () => os.tmpdir() },
};
const res0 = Module._resolveFilename;
Module._resolveFilename = function (req, ...a) {
  return req === 'electron' ? 'electron-fake' : res0.call(this, req, ...a);
};
require.cache['electron-fake'] = { id: 'electron-fake', filename: 'electron-fake', loaded: true, exports: fake };
require(path.join(ROOT, 'main-books.js')).makeBooks({});
const open = async () => {
  try {
    return await H['file:openText']({ sender: {} }, ['json'], 'Проверка');
  } catch (e) {
    return { err: e.message };
  }
};

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'au5file-'));
(async () => {
  // 1. обычный персонаж
  pick = path.join(DIR, 'char.json');
  fs.writeFileSync(pick, '﻿' + JSON.stringify({ name: 'Проверка' }));
  let r = await open();
  ok(r && r.text && JSON.parse(r.text).name === 'Проверка', 'обычный файл читается (BOM снят)');

  // 2. самая большая наша карта картинкой внутри JSON
  const map = path.join(ROOT, 'design', 'maps', 'kabestan', 'kabestan-full.png');
  if (fs.existsSync(map)) {
    const png = fs.readFileSync(map);
    pick = path.join(DIR, 'kabestan.json');
    fs.writeFileSync(pick, JSON.stringify({ kind: 'scene', name: 'Кабестан', img: 'data:image/png;base64,' + png.toString('base64') }));
    const mb = Math.round(fs.statSync(pick).size / 1048576);
    r = await open();
    let back = null;
    try {
      back = Buffer.from(JSON.parse(r.text).img.split(',')[1], 'base64');
    } catch (e) {
      /* сравнение ниже покажет */
    }
    ok(back && back.equals(png), `карта Кабестана в JSON (${mb} МБ) читается целиком` + (r.err ? ' — ' + r.err : ''));
    fs.rmSync(pick, { force: true });
  } else console.log('--   карты Кабестана нет в design/maps/kabestan — пропуск');

  // 3. слишком большой файл (разреженный, место на диске не занимает) — отказ до чтения, понятный текст
  pick = path.join(DIR, 'huge.json');
  fs.writeFileSync(pick, '');
  fs.truncateSync(pick, 600 * 1048576);
  const t0 = Date.now();
  r = await open();
  ok(r && r.err && /слишком большой/.test(r.err) && /МБ/.test(r.err), 'файл 600 МБ: отказ с размером (' + (r.err || 'прочитан') + ')');
  ok(Date.now() - t0 < 1500, 'отказ без чтения файла (' + (Date.now() - t0) + ' мс)');

  // 4. в util-base.js ошибка главного процесса показывается без служебной приставки Electron
  const ub = fs.readFileSync(path.join(ROOT, 'app', 'util-base.js'), 'utf8');
  ok(/m = String\(m\)\.replace\(\/\^Error invoking remote method/.test(ub), 'сообщение об ошибке без «Error invoking remote method …»');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
