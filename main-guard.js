// VTT Workshop — защита и журнал ошибок главного процесса (20.12.2026, разбор по скиллу javascript-pro).
// © Sardor Isakhodjaev. Все права защищены.
//
// 1. Разрешения страниц (список проверок безопасности Electron, п. 5): без своего обработчика Electron молча дает
//    странице все, что она попросит (камера, микрофон, место, уведомления, MIDI, HID). Приложению нужны только
//    запись в буфер обмена (navigator.clipboard.writeText) и полный экран (просмотрщик PDF книг); остальное — отказ.
//    Касается окон приложения, окна игроков (свой раздел 'player') и окон книг.
// 2. Журнал ошибок: необработанные отказы промисов и исключения главного процесса, падения окон и служебных
//    процессов, ошибки окон (app/theme-boot.js шлет их через api.logErr) — в файл %APPDATA%\VTT Workshop\logs\errors.log.
//    Поведение не меняется: исключение главного процесса только записывается (uncaughtExceptionMonitor), окно Electron
//    о нем показывается как прежде. Запись — без ожидания, повтор одного и того же — не чаще раза в 10 с, не больше
//    300 записей за запуск; файл больше 512 КБ уходит в errors.1.log.
const { app, session, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const ALLOW = new Set(['clipboard-sanitized-write', 'fullscreen']);
const MAX_KB = 512,
  MAX_N = 300,
  SAME_MS = 10000;

let dir = null,
  n = 0,
  busy = Promise.resolve();
const last = new Map();

const logDir = () => {
  if (dir) return dir;
  try {
    dir = app.getPath('logs');
  } catch (e) {
    dir = path.join(app.getPath('userData'), 'logs');
  }
  return dir;
};

const text = x => {
  if (x instanceof Error) return (x.stack || x.message || String(x)).slice(0, 4000);
  try {
    return (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 4000);
  } catch (e) {
    return String(x).slice(0, 4000);
  }
};

// одна запись: время, источник, текст. Очередь промисов — записи не перемешиваются и не ждут друг друга в вызывающем коде
function log(kind, what) {
  const msg = text(what);
  const key = kind + '|' + msg.slice(0, 300),
    now = Date.now();
  if (now - (last.get(key) || 0) < SAME_MS || n >= MAX_N) return;
  last.set(key, now);
  n++;
  const line = `[${new Date().toISOString()}] ${kind}: ${msg}\n`;
  busy = busy
    .then(async () => {
      const d = logDir(),
        f = path.join(d, 'errors.log');
      await fs.promises.mkdir(d, { recursive: true });
      const st = await fs.promises.stat(f).catch(() => null);
      if (st && st.size > MAX_KB * 1024) await fs.promises.rename(f, path.join(d, 'errors.1.log')).catch(() => {});
      await fs.promises.appendFile(f, line, 'utf8');
    })
    .catch(() => {
      /* журнал — вспомогательный: нет доступа к папке — ошибка остается только в консоли */
    });
}

// Плеер YouTube (app/yt.js): страница file:// не шлет адрес отправителя, а без него YouTube отвечает ошибкой 153.
// Адрес общий, без имени программы и пользователя; только для кадра плеера
const YT = { urls: ['https://www.youtube-nocookie.com/embed/*'] };
function ytReferer(s) {
  s.webRequest.onBeforeSendHeaders(YT, (d, cb) => cb({ requestHeaders: { ...d.requestHeaders, Referer: 'https://localhost/' } }));
}

function guardSession(s) {
  if (!s || s._vttGuard) return;
  s._vttGuard = true;
  s.setPermissionRequestHandler((wc, perm, cb) => cb(ALLOW.has(perm)));
}

function init() {
  process.on('unhandledRejection', r => {
    console.error('unhandledRejection', r);
    log('main: необработанный отказ промиса', r);
  });
  process.on('uncaughtExceptionMonitor', e => log('main: исключение', e));
  app.on('render-process-gone', (e, wc, d) =>
    log('окно упало', { reason: d && d.reason, code: d && d.exitCode, url: wc && !wc.isDestroyed() ? wc.getURL() : '' })
  );
  app.on('child-process-gone', (e, d) =>
    log('служебный процесс упал', { type: d && d.type, reason: d && d.reason, code: d && d.exitCode, name: d && d.name })
  );
  ipcMain.on('log:err', (e, m) => log('окно', String(m == null ? '' : m)));
  // окно журнала в программе («О программе» → «Журнал ошибок»): конец файла до 256 КБ, свежие записи внизу
  ipcMain.handle('log:read', async () => {
    await busy;
    const f = path.join(logDir(), 'errors.log');
    const st = await fs.promises.stat(f).catch(() => null);
    if (!st) return { text: '', size: 0, cut: false };
    const from = Math.max(0, st.size - 256 * 1024),
      h = await fs.promises.open(f, 'r');
    try {
      const b = Buffer.alloc(st.size - from);
      await h.read(b, 0, b.length, from);
      let text = b.toString('utf8');
      if (from) text = text.slice(text.indexOf('\n[') + 1);
      return { text, size: st.size, cut: from > 0 };
    } finally {
      await h.close();
    }
  });
  // «Очистить» (после подтверждения в окне): оба файла журнала, счетчик повторов — заново
  ipcMain.handle('log:clear', async () => {
    await busy;
    const d = logDir();
    for (const f of ['errors.log', 'errors.1.log']) await fs.promises.rm(path.join(d, f), { force: true }).catch(() => {});
    last.clear();
    n = 0;
    return true;
  });
  // «Открыть файл»: файл в программе по умолчанию (Блокнот), а пока ошибок не было — папка журнала
  ipcMain.handle('log:open', async () => {
    const d = logDir(),
      f = path.join(d, 'errors.log');
    await busy;
    await fs.promises.mkdir(d, { recursive: true }).catch(() => {});
    const has = await fs.promises.stat(f).then(
      () => true,
      () => false
    );
    return shell.openPath(has ? f : d);
  });
  app.whenReady().then(() => {
    guardSession(session.defaultSession);
    ytReferer(session.defaultSession);
    guardSession(session.fromPartition('player'));
  });
}

module.exports = { init, log, logDir };
