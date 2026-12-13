const path = require('path');
const { ipcMain, shell } = require('electron');
const fs = require('fs');
// Пакеты контента: папка хоумбрю и загрузка по ссылке (IPC hb:*)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
function makePacks(X) {
  // пакеты контента: папка хоумбрю и загрузка по ссылке
  const HB = path.join(X.DATA, 'homebrew');
  ipcMain.handle('asset:json', (_, rel) => {
    // только файлы внутри папки app: путь сверяется после разбора, а не вырезанием «..»
    const base = path.join(X.ROOT, 'app'),
      f = path.resolve(base, String(rel || ''));
    if (!f.startsWith(base + path.sep) || !/\.json$/i.test(f)) throw new Error('Файл вне приложения');
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  });
  ipcMain.handle('hb:list', () => {
    fs.mkdirSync(HB, { recursive: true });
    return fs
      .readdirSync(HB)
      .filter(f => f.toLowerCase().endsWith('.json'))
      .map(f => {
        try {
          const j = JSON.parse(fs.readFileSync(path.join(HB, f), 'utf8').replace(/^\ufeff/, ''));
          j.file = f;
          return j;
        } catch (e) {
          return { file: f, error: String(e.message || e) };
        }
      });
  });
  ipcMain.handle('hb:open', () => {
    fs.mkdirSync(HB, { recursive: true });
    return shell.openPath(HB);
  });
  ipcMain.handle('net:get', async (_, url) => {
    if (!/^https?:\/\//i.test(url)) throw new Error('Нужна ссылка http или https');
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'follow' });
    if (!r.ok) throw new Error('Ответ ' + r.status);
    const len = Number(r.headers.get('content-length') || 0);
    if (len > 30e6) throw new Error('Файл больше 30 МБ');
    const t = await r.text();
    if (t.length > 30e6) throw new Error('Файл больше 30 МБ');
    return t;
  });
  return {};
}
module.exports = { makePacks };
