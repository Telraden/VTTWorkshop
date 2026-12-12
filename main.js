// VTT Workshop — главный процесс Electron
// © Sardor Isakhodjaev. Все права защищены.
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, session, screen } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const BUILTIN_SYS = path.join(ROOT, 'app', 'systems');
// имя файла для окна «Сохранить»: в Windows нельзя : / \ * ? " < > |, а «/» диалог принял бы за папку
const safeName = n =>
  String(n || 'файл')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .trim() || 'файл';
let DATA, CHARS, USYS, FRAG, TPLS, BAK, IMGDIR, AUDIODIR, HIST, FILEDIR;
// Куда сохранять файлы на компьютере: корень (по умолчанию «Документы\VTT Workshop»), внутри — папка кампании
// (без кампании — «Общее»), внутри — папка по виду файла и группы из приложения (папки персонажей, сцен, токенов).
// where: { camp, kind, sub: [папки] } приходит из окна (app/save-dirs.js). Выключено в настройках — окно Windows как раньше.
const SAVE_KINDS = {
  char: 'Персонажи',
  pdf: 'Листы PDF',
  sheet: 'Шаблоны листов',
  token: 'Токены',
  map: 'Карты и картинки',
  img: 'Карты и картинки',
  scene: 'Сцены',
  lore: 'Лор',
  chron: 'Хроника и тексты',
  text: 'Хроника и тексты',
  chat: 'Чат',
  table: 'Таблицы',
  lib: 'Библиотеки и пакеты',
  backup: 'Резервные копии',
  other: 'Разное',
};
function saveCfg(v) {
  const f = path.join(DATA, 'save-dirs.json');
  if (v) writeJSON(f, v);
  const c = readJSON(f) || {};
  return { on: c.on !== false, root: c.root || path.join(app.getPath('documents'), 'VTT Workshop') };
}
// путь для окна «Сохранить»: папки создаются заранее, чтобы окно открылось сразу в нужной
function savePath(name, where) {
  const c = saveCfg();
  if (!c.on || !where) return safeName(name);
  const part = s => safeName(String(s || '').slice(0, 80)).replace(/^\.+/, '') || '_';
  const dirs = [c.root];
  if (where.kind === 'backup') dirs.push(SAVE_KINDS.backup);
  else {
    dirs.push(part(where.camp || 'Общее'), SAVE_KINDS[where.kind] || part(where.kind || SAVE_KINDS.other));
    for (const s of (Array.isArray(where.sub) ? where.sub : []).slice(0, 4)) if (s) dirs.push(part(s));
  }
  const dir = path.join(...dirs);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    return safeName(name);
  }
  return path.join(dir, safeName(name));
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'vttimg', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'vttaudio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);
const { addFields } = require('./pdfform');
app.setName('VTT Workshop');
// одна копия программы: вторая писала бы те же файлы без общего счетчика записей (data:stale) — отдает фокус первой и выходит
const SOLO = app.requestSingleInstanceLock();
if (!SOLO) app.quit();

function ensureDirs() {
  DATA = app.getPath('userData');
  CHARS = path.join(DATA, 'characters');
  USYS = path.join(DATA, 'systems');
  FRAG = path.join(DATA, 'fragments.json');
  TPLS = path.join(DATA, 'templates');
  BAK = path.join(DATA, 'backups');
  IMGDIR = path.join(DATA, 'images');
  AUDIODIR = path.join(DATA, 'audio');
  // вложения страниц лора (0.046): документы, таблицы, PDF — копии под именем-хешем, в данных ссылка vttfile://f/<имя>
  FILEDIR = path.join(DATA, 'files');
  // история версий персонажей: по файлу на персонажа, в резервную копию не входит
  HIST = path.join(DATA, 'history');
  for (const d of [CHARS, USYS, TPLS, BAK, IMGDIR, AUDIODIR, HIST, FILEDIR]) fs.mkdirSync(d, { recursive: true });
}

// Запись через временный файл и переименование: при сбое или отключении питания старый файл остается целым.
// Временный файл сбрасывается на диск (fsync) до переименования. На Windows переименование иногда отказывает
// (EPERM/EBUSY: антивирус или индексатор держат файл) — несколько повторов с паузой; прямая запись — последний выход.
const wfile = (p, data, enc) => {
  const tmp = p + '.tmp-' + process.pid;
  // сбой записи временного файла (например, диск заполнен) — ошибка наружу: старый файл не трогаем
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, data, enc);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch (x) {
      /* временного файла нет */
    }
    throw e;
  }
  try {
    for (let i = 0; ; i++)
      try {
        fs.renameSync(tmp, p);
        break;
      } catch (e) {
        if (i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (i + 1));
      }
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch (x) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    fs.writeFileSync(p, data, enc);
  }
};
const openExt = url => {
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'mailto:'].includes(u.protocol)) shell.openExternal(url);
  } catch (e) {
    /* сбой не мешает работе: остается значение по умолчанию */
  }
};
// адрес своей страницы: только file: и только app/index.html этой программы (с ?параметрами и #якорем).
// Проверка по концу адреса пропускала бы чужое https://…/app/index.html — со всеми правами window.api.
const isAppUrl = url => {
  try {
    const u = new URL(url);
    const own = new URL(require('url').pathToFileURL(path.join(ROOT, 'app', 'index.html')).href);
    return (
      u.protocol === 'file:' &&
      u.host === own.host &&
      decodeURIComponent(u.pathname).toLowerCase() === decodeURIComponent(own.pathname).toLowerCase()
    );
  } catch (e) {
    return false;
  }
};
const readJSON = (p, d = null) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return d;
  }
};
// Картинки хранятся файлами в userData/images, в данных остается короткая ссылка vttimg://i/<имя>.
// Туман войны (поля explored и fogMask — разведанное и туман вручную) остается в данных: он меняется при каждом шаге токена и мазке кисти.
// ext — вынести картинки из текста JSON в файлы; inl — вернуть их в текст (выгрузка, резервная копия).
const IMG_RE = /(?<!"(?:explored|fogMask)":")data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]{1024,})/g,
  REF_RE = /vttimg:\/\/i\/([a-f0-9]{20}\.(?:png|jpeg|webp|gif))/g;
const ext = s =>
  String(s).replace(IMG_RE, (m, t, b64) => {
    try {
      const e = t === 'jpg' ? 'jpeg' : t,
        name = crypto.createHash('sha1').update(b64).digest('hex').slice(0, 20) + '.' + e,
        p = path.join(IMGDIR, name);
      if (!fs.existsSync(p)) wfile(p, Buffer.from(b64, 'base64'));
      return 'vttimg://i/' + name;
    } catch (er) {
      return m;
    }
  });
const inl = s =>
  String(s).replace(REF_RE, (m, name) => {
    try {
      return `data:image/${name.split('.')[1]};base64,` + fs.readFileSync(path.join(IMGDIR, name)).toString('base64');
    } catch (er) {
      return m;
    }
  });
const writeJSON = (p, v) => wfile(p, ext(JSON.stringify(v)));
function dataFiles() {
  const o = [];
  for (const d of [CHARS, TPLS]) for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) o.push(path.join(d, f));
  for (const f of fs.readdirSync(DATA)) if (/^store-.*\.json$/.test(f)) o.push(path.join(DATA, f));
  if (fs.existsSync(FRAG)) o.push(FRAG);
  return o;
}
// при запуске: старые данные с картинками внутри переводятся в файлы; файлы, на которые никто не ссылается, удаляются (через сутки)
function imagesStartup() {
  try {
    const used = new Set();
    // перед первым переводом картинок в файлы — полная копия данных как были
    const mark = path.join(BAK, 'before-images.json');
    if (!fs.existsSync(mark) && dataFiles().some(p => fs.readFileSync(p, 'utf8').includes('data:image/')))
      wfile(mark, JSON.stringify(backupData()));
    for (const p of dataFiles()) {
      let t = fs.readFileSync(p, 'utf8');
      if (t.includes('data:image/')) {
        const n = ext(t);
        if (n !== t) {
          wfile(p, n);
          t = n;
        }
      }
      for (const m of t.matchAll(REF_RE)) used.add(m[1]);
      for (const m of t.matchAll(AUD_REF_RE)) used.add(m[1]);
    }
    // картинки из истории версий персонажей тоже заняты (сама история не переписывается)
    for (const f of fs.readdirSync(HIST))
      if (f.endsWith('.json')) for (const m of fs.readFileSync(path.join(HIST, f), 'utf8').matchAll(REF_RE)) used.add(m[1]);
    // файлы картинок и звука без ссылок из данных (старше суток) убираются
    const now = Date.now();
    for (const dir of [IMGDIR, AUDIODIR])
      for (const f of fs.readdirSync(dir)) {
        if (used.has(f)) continue;
        const p = path.join(dir, f);
        if (now - fs.statSync(p).mtimeMs > 864e5) fs.unlinkSync(p);
      }
  } catch (e) {
    console.error('images', e);
  }
}
// имя файла или папки из id: латиница, цифры, _ и -. Если от id ничего не осталось (кириллица и т. п.) — хеш,
// иначе пустое имя указывало бы на саму папку (sys:remove удалил бы все свои системы). Пустой id — имя «_empty».
const safeId = id => {
  const raw = String(id ?? '');
  if (!raw) return '_empty';
  return raw.replace(/[^a-zA-Z0-9_-]/g, '') || 'id-' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 12);
};
// файл хранилища ключ-значение. Ключ только из безопасных знаков — как раньше; иначе (двоеточие, кириллица) — base64url,
// чтобы разные ключи не попадали в один файл («cal:Кампания А» и «cal:Кампания Б» раньше оба давали store-cal.json).
// Старый файл читается, пока новый не записан.
const kvName = k => (/^[A-Za-z0-9_-]+$/.test(String(k)) ? String(k) : 'x-' + Buffer.from(String(k), 'utf8').toString('base64url'));
const kvPath = k => path.join(DATA, 'store-' + kvName(k) + '.json');
// старое имя файла ключа (до base64url) или null, если старый файл нельзя считать своим:
// у ключей с кириллицей старые файлы общие (store-cal.json) и смешали бы разные кампании; ключ «cal:» (без кампании)
// давал тот же общий store-cal.json — после двоеточия от него ничего не оставалось
const kvOld = k => {
  k = String(k);
  if (/[^\x20-\x7e]/.test(k)) return null;
  const i = k.indexOf(':');
  if (i >= 0 && !k.slice(i + 1).replace(/[^a-zA-Z0-9_-]/g, '')) return null;
  const old = path.join(DATA, 'store-' + k.replace(/[^a-zA-Z0-9_-]/g, '') + '.json');
  return old !== kvPath(k) ? old : null;
};
// null в файле нового имени — «удалено»: старый файл не трогается, но и не читается
const kvRead = (k, d) => {
  const p = kvPath(k);
  if (fs.existsSync(p)) {
    const v = readJSON(p, d);
    return v === null ? d : v;
  }
  const old = kvOld(k);
  if (!old || !fs.existsSync(old)) return d;
  // старый файл переносится под новое имя; сам он остается (его могли читать прежние версии)
  try {
    wfile(p, fs.readFileSync(old, 'utf8'));
  } catch (e) {
    /* перенос повторится при следующем чтении */
  }
  return readJSON(old, d);
};
// Семейства шрифтов, установленных в системе (для выбора шрифта интерфейса, листа и блоков шаблона).
// Windows: семейства из .NET InstalledFontCollection (те же имена, что видит браузер); Linux: fc-list. Считается один раз.
// Асинхронно: главный процесс не ждет PowerShell (иначе на время запроса стоят все окна). Один запрос на запуск.
let FONTS = null;
function fontFamilies() {
  if (FONTS) return FONTS;
  const { execFile } = require('child_process');
  const run = (cmd, args) =>
    new Promise(res => execFile(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 15000 }, (e, out) => res(e ? '' : out || '')));
  return (FONTS = (async () => {
    const txt = await (process.platform === 'win32'
      ? run('powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
        ])
      : run('fc-list', [':', 'family']));
    const out = new Set(
      txt
        .split(/\r?\n/)
        .map(l => l.split(',')[0].trim())
        .filter(Boolean)
    );
    return [...out].sort((a, b) => a.localeCompare(b));
  })());
}

function listSystems() {
  const out = [];
  for (const [dir, builtin] of [
    [BUILTIN_SYS, true],
    [USYS, false],
  ]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name, 'system.json');
      const p2 = path.join(dir, name);
      const j = fs.existsSync(p) ? readJSON(p) : name.endsWith('.json') ? readJSON(p2) : null;
      if (j && j.id)
        out.push({
          id: j.id,
          name: j.name,
          version: j.version,
          engine: j.engine,
          base: j.base || '',
          builtin,
          file: fs.existsSync(p) ? p : p2,
        });
    }
  }
  return out;
}

// резервная копия: все персонажи, свои шаблоны и фрагменты одним файлом
// ссылки на звук в данных: vttaudio://a/<имя>
const AUD_REF_RE = /vttaudio:\/\/a\/([a-f0-9]{20}\.[a-z0-9]+)/g;
// вложения страниц: vttfile://f/<имя>; открываются только файлы из этого списка видов (без программ и скриптов)
const FILE_REF_RE = /vttfile:\/\/f\/([a-f0-9]{20}\.[a-z0-9]{1,8})/g,
  FILE_RE = /^[a-f0-9]{20}\.[a-z0-9]{1,8}$/,
  FILE_EXT = [
    'pdf',
    'txt',
    'md',
    'rtf',
    'doc',
    'docx',
    'odt',
    'xls',
    'xlsx',
    'ods',
    'csv',
    'ppt',
    'pptx',
    'odp',
    'png',
    'jpg',
    'jpeg',
    'webp',
    'gif',
    'mp3',
    'ogg',
    'wav',
    'zip',
    '7z',
    'epub',
  ],
  FILE_MAX = 64 * 1024 * 1024;
function fileKeep(p) {
  try {
    const ext = path.extname(p).slice(1).toLowerCase();
    if (!FILE_EXT.includes(ext)) return { err: 'вид файла не подходит: ' + path.basename(p) };
    const size = fs.statSync(p).size;
    if (size > FILE_MAX) return { err: 'файл больше 64 МБ: ' + path.basename(p) };
    const buf = fs.readFileSync(p),
      name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) + '.' + ext,
      to = path.join(FILEDIR, name);
    if (!fs.existsSync(to)) wfile(to, buf);
    return { n: path.basename(p), ref: 'vttfile://f/' + name, size };
  } catch (e) {
    return { err: 'не получилось скопировать: ' + path.basename(p) };
  }
}
// withAudio — ручная копия: звуки, на которые есть ссылки, едут внутри (ежедневная автокопия — без них, чтобы не раздувалась)
function backupData(withAudio = false) {
  const rd = dir =>
    fs
      .readdirSync(dir)
      .filter(f => f.endsWith('.json'))
      .map(f => readJSON(path.join(dir, f)))
      .filter(Boolean);
  const store = {};
  for (const f of fs.readdirSync(DATA).filter(f => /^store-.*\.json$/.test(f))) store[f.slice(6, -5)] = readJSON(path.join(DATA, f));
  const out = JSON.parse(
    inl(
      JSON.stringify({
        app: 'VTT Workshop',
        kind: 'backup',
        created: new Date().toISOString(),
        chars: rd(CHARS),
        templates: rd(TPLS),
        fragments: readJSON(FRAG, []),
        store,
      })
    )
  );
  if (withAudio) {
    const names = new Set([...JSON.stringify(out.store).matchAll(AUD_REF_RE)].map(m => m[1]));
    out.audio = {};
    for (const n of names) {
      const p = path.join(AUDIODIR, n);
      if (fs.existsSync(p)) out.audio[n] = fs.readFileSync(p).toString('base64');
    }
    // вложения страниц лора — тоже внутри ручной копии
    const fn = new Set([...JSON.stringify(out.store).matchAll(FILE_REF_RE)].map(m => m[1]));
    out.files = {};
    for (const n of fn) {
      const p = path.join(FILEDIR, n);
      if (fs.existsSync(p)) out.files[n] = fs.readFileSync(p).toString('base64');
    }
  }
  return out;
}
// Автокопии: файл auto-<дата>T<время>.json в том же виде, что ручная копия (без звуков); остаются последние 10.
// Прежние ежедневные копии auto-ГГГГ-ММ-ДД.json под это правило не попадают и не удаляются.
const AUTO_RE = /^auto-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/,
  PRE_RE = /^before-restore-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/,
  AUTO_KEEP = 10;
const bakStamp = () => {
  const d = new Date(),
    z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
};
const bakFiles = re =>
  fs
    .readdirSync(BAK)
    .filter(f => re.test(f))
    .sort();
let bakVer = -1,
  bakLast = 0;
// force — копия нужна в любом случае (запуск, кнопка); иначе пропускается, если с прошлой копии ничего не записано
function autoBackup(force) {
  if (!force && bakVer === dataVer && bakFiles(AUTO_RE).length) return null;
  const name = 'auto-' + bakStamp() + '.json';
  wfile(path.join(BAK, name), JSON.stringify(backupData()));
  bakVer = dataVer;
  const all = bakFiles(AUTO_RE);
  while (all.length > AUTO_KEEP) fs.unlinkSync(path.join(BAK, all.shift()));
  return name;
}
// расписание автокопий: настройки в kv «qol» (bak — включено, bakHours — раз во сколько часов)
function bakTick(start) {
  try {
    const q = kvRead('qol', null) || {};
    if (q.bak === false) return;
    const h = Math.max(0.25, Math.min(24, Number(q.bakHours) || 1));
    if (!start && Date.now() - bakLast < h * 3600e3) return;
    bakLast = Date.now();
    autoBackup(start);
  } catch (e) {
    console.error('autoBackup', e);
  }
}
let playerWin = null,
  playerNet = false; // окно стола показывает стол ведущего сетевой игры
// сетевая игра (net-main.js): создается при старте, до этого null
let NET = null;
// net — окно у игрока в сетевой игре: показывает только присланное ведущим
function openPlayerWindow(net) {
  if (playerWin && !playerWin.isDestroyed()) {
    playerWin.focus();
    return;
  }
  playerWin = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: '#05080a',
    title: 'VTT Workshop — стол для игроков',
    autoHideMenuBar: true,
    icon: path.join(ROOT, 'app', 'assets', 'brand', 'app-icon-256.png'),
    // свой раздел сессии: масштаб Electron общий для окон одного раздела, и окно игроков
    // на втором экране не должно меняться вместе с окном ведущего (данные стол получает через IPC)
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, partition: 'player' },
  });
  playerNet = net === true;
  playerWin.loadFile(path.join(ROOT, 'app', 'index.html'), { query: net === true ? { player: '1', net: '1' } : { player: '1' } });
  // новое окно игроков: окна ведущего отправят ему картинки заново (до этого они шли ссылками)
  playerWin.webContents.on('did-finish-load', () => {
    if (NET) NET.playerWinReady(playerWin);
    for (const w of BrowserWindow.getAllWindows()) if (w !== playerWin && !w.isDestroyed()) w.webContents.send('app:key', 'playerNew');
  });
  stdKeys(playerWin, { tabs: false });
  playerWin.webContents.setWindowOpenHandler(({ url }) => {
    openExt(url);
    return { action: 'deny' };
  });
  playerWin.webContents.on('will-navigate', (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();
      openExt(url);
    }
  });
  playerWin.on('closed', () => {
    playerWin = null;
  });
}
// счетчик записей: каждое окно помнит, до какой записи оно видело данные; свою запись окно видит сразу
let dataVer = 0;
const seen = new Map();
// окна приложения (без окна игроков и окон книг): их просят дописать отложенные сохранения
const appWins = new Set();
// просьба окну дописать отложенные сохранения; ответ — win:flushed с тем же номером, иначе ждем не дольше ms
let flushSeq = 0;
const flushWait = new Map();
ipcMain.on('win:flushed', (_, t) => {
  const done = flushWait.get(t);
  if (done) done();
});
// ---- окно приложения ↔ панель вкладок ----
// Отдельное окно, вынесенное из вкладки (createWindow с tab), можно перетащить обратно на панель вкладок другого окна приложения:
// пока окно двигают над панелью, она подсвечивается, при отпускании вкладки окна переходят в то окно, а само окно закрывается.
// Прямоугольники панелей присылают окна (tabs:rect, координаты в окне), курсор — screen.getCursorScreenPoint().
const barRect = new Map(); // webContents.id → { x, y, w, h }
ipcMain.on('tabs:rect', (e, r) => {
  if (r && Number.isFinite(r.x) && Number.isFinite(r.w)) barRect.set(e.sender.id, { x: r.x, y: r.y, w: r.w, h: r.h });
});
// проверки подменяют курсор (--dbg): настоящий курсор в автоматических проверках не двигается
let fakeCursor = null;
const cursorAt = () => fakeCursor || screen.getCursorScreenPoint();
// окно, на чьей панели вкладок сейчас курсор (кроме самого окна; главные окна раньше вынесенных)
function dockTarget(self) {
  const p = cursorAt(),
    L = [...appWins].filter(w => w !== self && !w.isDestroyed()).sort((a, b) => Number(!!a._child) - Number(!!b._child));
  for (const w of L) {
    const r = barRect.get(w.webContents.id);
    if (!r) continue;
    const cb = w.getContentBounds(),
      x = cb.x + r.x,
      y = cb.y + r.y;
    if (p.x >= x - 4 && p.x <= x + r.w + 4 && p.y >= y - 10 && p.y <= y + r.h + 24) return w;
  }
  return null;
}
// вкладки окна: просим окно прислать их (win:collect → tabs:collected)
let collectSeq = 0;
const collectWait = new Map();
ipcMain.on('tabs:collected', (_, t, list) => {
  const f = collectWait.get(t);
  if (f) f(list);
});
function collectTabs(win, ms = 1500) {
  return new Promise(res => {
    if (!win || win.isDestroyed()) return res([]);
    const t = ++collectSeq;
    const tm = setTimeout(() => (collectWait.delete(t), res([])), ms);
    collectWait.set(t, list => (clearTimeout(tm), collectWait.delete(t), res(Array.isArray(list) ? list : [])));
    try {
      win.webContents.send('tabs:collect', t);
    } catch (e) {
      clearTimeout(tm);
      collectWait.delete(t);
      res([]);
    }
  });
}
// вернуть окно вкладками в окно target: сначала окно дописывает сохранения, потом вкладки уходят и окно закрывается
async function dockWindow(win, target) {
  if (win._docking || win.isDestroyed() || !target || target.isDestroyed()) return false;
  win._docking = true;
  try {
    const list = await collectTabs(win);
    await askFlush(win, 3000, 'close');
    if (!list.length) return false;
    target.webContents.send('tabs:hot', false);
    target.webContents.send('tabs:dock', list);
    target.show();
    target.focus();
    win.destroy();
    return true;
  } finally {
    win._docking = false;
  }
}
function askFlush(win, ms, why = 'stale') {
  return new Promise(res => {
    if (!win || win.isDestroyed() || win.webContents.isCrashed()) return res();
    const t = ++flushSeq;
    let tm = null;
    const done = () => {
      clearTimeout(tm);
      flushWait.delete(t);
      res();
    };
    tm = setTimeout(done, ms);
    flushWait.set(t, done);
    try {
      win.webContents.send('win:flush', t, why);
    } catch (e) {
      done();
    }
  });
}
function wrote(e) {
  const id = e.sender.id,
    upToDate = (seen.get(id) || 0) === dataVer;
  dataVer++;
  // своя запись не делает окно устаревшим; чужие записи до нее — по-прежнему делают
  if (upToDate) seen.set(id, dataVer);
}
// ---------- звук ведущего ----------
const AUD_TYPE = {
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    m4a: 'audio/mp4',
    webm: 'audio/webm',
  },
  AUD_RE = /^[a-f0-9]{20}\.(mp3|ogg|oga|opus|wav|flac|m4a|webm)$/;
// копия выбранного файла в userData/audio; одинаковые файлы не дублируются
function audioKeep(p) {
  try {
    const ext = path.extname(p).slice(1).toLowerCase();
    if (!AUD_TYPE[ext]) return null;
    const buf = fs.readFileSync(p),
      name = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20) + '.' + ext,
      to = path.join(AUDIODIR, name);
    if (!fs.existsSync(to)) wfile(to, buf);
    return { name: path.basename(p, path.extname(p)), src: 'vttaudio://a/' + name };
  } catch (e) {
    return null;
  }
}
// отдача файла для <audio>: с запросом части (Range), иначе перемотка и повтор по кругу не работают
function audioResponse(req) {
  try {
    const name = path.basename(new URL(req.url).pathname);
    if (!AUD_RE.test(name)) return new Response('', { status: 404 });
    const p = path.join(AUDIODIR, name),
      size = fs.statSync(p).size,
      type = AUD_TYPE[name.split('.')[1]],
      m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (!m) return new Response(fs.readFileSync(p), { headers: { 'content-type': type, 'accept-ranges': 'bytes' } });
    const a = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])),
      b = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a >= size || a > b) return new Response('', { status: 416, headers: { 'content-range': 'bytes */' + size } });
    const buf = Buffer.alloc(b - a + 1),
      fd = fs.openSync(p, 'r');
    try {
      fs.readSync(fd, buf, 0, buf.length, a);
    } finally {
      fs.closeSync(fd);
    }
    return new Response(buf, {
      status: 206,
      headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${size}` },
    });
  } catch (e) {
    return new Response('', { status: 404 });
  }
}
// масштаб окна как в браузере: Ctrl+= / Ctrl+плюс — крупнее, Ctrl+минус — мельче, Ctrl+0 — как было;
// по физической клавише, поэтому работает и на русской раскладке; F11 — во весь экран
// tabs: false — окно без вкладок (окно игроков): там Ctrl+W закрывает само окно, как обычно
function stdKeys(win, { tabs = true } = {}) {
  // Ctrl+колесико — тот же масштаб окна (на карте и столе колесико забирает сама страница: там масштаб карты)
  win.webContents.on('zoom-changed', (e, dir) => {
    const wc = win.webContents;
    wc.setZoomLevel(Math.max(-3, Math.min(4, wc.getZoomLevel() + (dir === 'in' ? 0.5 : -0.5))));
  });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const wc = win.webContents;
    if ((i.control || i.meta) && !i.alt) {
      const z = wc.getZoomLevel(),
        d = { Equal: 0.5, NumpadAdd: 0.5, Minus: -0.5, NumpadSubtract: -0.5, Digit0: 0, Numpad0: 0 }[i.code];
      if (d !== undefined) {
        e.preventDefault();
        return wc.setZoomLevel(d ? Math.max(-3, Math.min(4, z + d)) : 0);
      }
    }
    // Ctrl+W закрывает вкладку приложения, а не все окно (в стандартном меню Electron это «закрыть окно»)
    if (tabs && (i.control || i.meta) && !i.alt && !i.shift && i.code === 'KeyW') {
      e.preventDefault();
      return wc.send('app:key', 'closeTab');
    }
    // окно без вкладок (окно игроков): Ctrl+W закрывает окно — раньше это делало стандартное меню
    if (!tabs && (i.control || i.meta) && !i.alt && !i.shift && i.code === 'KeyW') {
      e.preventDefault();
      return win.close();
    }
    // инструменты разработчика: F12 и Ctrl+Shift+I (стандартного меню больше нет)
    if (i.key === 'F12' || ((i.control || i.meta) && i.shift && !i.alt && i.code === 'KeyI')) {
      e.preventDefault();
      return wc.toggleDevTools();
    }
    if (i.key === 'F11' && !i.control && !i.alt) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
}
// q — что открыть в окне (вкладка, вынесенная из другого окна), pos — где поставить окно
function createWindow(q = {}, pos = null) {
  const win = new BrowserWindow({
    width: 1320,
    height: 900,
    ...(pos ? { x: Math.round(pos.x), y: Math.round(pos.y) } : {}),
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#07090b',
    title: 'VTT Workshop',
    autoHideMenuBar: true,
    icon: path.join(ROOT, 'app', 'assets', 'brand', 'app-icon-256.png'),
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  // --dbg: имена модулей видны как глобальные — нужно сценариям проверки
  const query = { ...(process.argv.includes('--dbg') ? { dbg: '1' } : {}), ...q };
  win.loadFile(path.join(ROOT, 'app', 'index.html'), Object.keys(query).length ? { query } : undefined);
  stdKeys(win);
  appWins.add(win);
  const wcId = win.webContents.id;
  // вкладка, вынесенная из другого окна, возвращается перетаскиванием на панель вкладок
  if (q.tab) {
    win._child = true;
    let hotWin = null;
    const hot = on => {
      if (hotWin && !hotWin.isDestroyed()) hotWin.webContents.send('tabs:hot', false);
      hotWin = on;
      if (on) on.webContents.send('tabs:hot', true);
    };
    win.on('move', () => {
      const t = dockTarget(win);
      if (t !== hotWin) hot(t);
    });
    win.on('moved', () => {
      const t = dockTarget(win);
      hot(null);
      if (t) dockWindow(win, t);
    });
    win.on('closed', () => {
      hot(null);
      barRect.delete(wcId);
    });
  }
  // новое окно видело данные на момент загрузки: первый фокус не считает его устаревшим
  win.webContents.on('did-finish-load', () => seen.set(wcId, dataVer));
  // закрытие: сначала окно дописывает отложенные сохранения (лист, стол, лор, звук) и правку листа, потом закрывается.
  // Окно не ответило за 3 с (зависло) — закрывается все равно.
  let closing = false;
  win.on('close', e => {
    if (closing) return;
    e.preventDefault();
    closing = true;
    askFlush(win, 3000, 'close').then(() => {
      if (!win.isDestroyed()) win.destroy();
    });
  });
  win.on('closed', () => {
    appWins.delete(win);
    seen.delete(wcId);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExt(url);
    return { action: 'deny' };
  });
  // окно не уходит со страницы приложения: перетащенный файл или ссылка в тексте открываются снаружи
  win.webContents.on('will-navigate', (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault();
      openExt(url);
    }
  });
  return win;
}

// вторая копия программы: показать окно первой
app.on('second-instance', () => {
  const w = [...appWins].find(x => !x.isDestroyed());
  if (!w) return;
  if (w.isMinimized()) w.restore();
  w.show();
  w.focus();
});

app.whenReady().then(() => {
  if (!SOLO) return;
  ensureDirs();
  // без стандартного меню: в нем Ctrl+R перезагружал окно и терял отложенные сохранения.
  // Масштаб, F11 и инструменты разработчика — в stdKeys; правка в полях (Ctrl+C/V/X/A/Z) на Windows работает без меню.
  Menu.setApplicationMenu(null);
  const imgHandler = req => {
    try {
      const name = path.basename(new URL(req.url).pathname);
      if (!/^[a-f0-9]{20}\.(png|jpeg|webp|gif)$/.test(name)) return new Response('', { status: 404 });
      // сетевая игра: у игрока картинки нет — она берется с сервера ведущего (и сохраняется)
      if (!fs.existsSync(path.join(IMGDIR, name)) && NET)
        return NET.fetchAsset('img', name).then(b =>
          b
            ? new Response(b, { headers: { 'content-type': 'image/' + name.split('.')[1], 'access-control-allow-origin': '*' } })
            : new Response('', { status: 404 })
        );
      return new Response(fs.readFileSync(path.join(IMGDIR, name)), {
        headers: {
          'content-type': 'image/' + name.split('.')[1],
          'access-control-allow-origin': '*',
          'cache-control': 'max-age=31536000, immutable',
        },
      });
    } catch (e) {
      return new Response('', { status: 404 });
    }
  };
  // картинки нужны и окну игроков, у которого свой раздел сессии
  protocol.handle('vttimg', imgHandler);
  session.fromPartition('player').protocol.handle('vttimg', imgHandler);

  protocol.handle('vttaudio', audioResponse);

  ipcMain.handle('sys:list', () => listSystems());
  // сеттинг поверх другой системы (поле base): шаблоны и прочее берутся у основы, свои поля замещают
  const sysGet = id => {
    const L = listSystems(),
      s = L.find(x => x.id === id);
    if (!s) return null;
    const j = readJSON(s.file);
    if (j && j.base && j.base !== id) {
      const b = sysGet(j.base);
      if (b) return { ...b, ...j };
    }
    return j;
  };
  ipcMain.handle('sys:get', (_, id) => sysGet(id));
  ipcMain.handle('sys:install', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Пакет системы',
      filters: [{ name: 'Пакет системы', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const j = readJSON(r.filePaths[0]);
    if (!j || !j.id || !j.name) throw new Error('Это не пакет системы: нет полей id и name');
    const dir = path.join(USYS, safeId(j.id));
    fs.mkdirSync(dir, { recursive: true });
    wfile(path.join(dir, 'system.json'), JSON.stringify(j));
    return { id: j.id, name: j.name };
  });
  ipcMain.handle('sys:remove', (_, id) => {
    const d = path.join(USYS, safeId(id));
    if (fs.existsSync(d)) fs.rmSync(d, { recursive: true });
    return true;
  });

  ipcMain.handle('char:list', () =>
    fs
      .readdirSync(CHARS)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const j = readJSON(path.join(CHARS, f));
        if (!j) return null;
        return {
          id: j.id,
          name: j.name,
          system: j.system,
          updated: j.updated,
          campaign: j.campaign || '',
          campId: j.campId || '',
          portrait: j.portrait ? true : false,
          concept: (j.data && j.data.aspects && j.data.aspects[0] && j.data.aspects[0].name) || '',
          peek: (d => ({
            lvl: Array.isArray(d.hist) ? d.hist.length : Number(d.level) || 0,
            cls: Array.isArray(d.hist) ? [...new Set(d.hist.map(h => h && h.cls).filter(Boolean))] : d.cls ? [d.cls] : [],
            race: d.species || d.anc || d.race || (d.origin && d.origin.race) || '',
            pts: Number(d.total) || 0,
            acls: (d.origin && d.origin.cls) || '',
          }))(j.data || {}),
          wiz: !!j.wiz,
          // копия персонажа из сетевой игры: хранится у ведущего
          net: j.netHost ? true : false,
          // свой персонаж, принесенный в сетевую игру: у игрока он остается своим
          ...(j.netMine ? { netMine: true } : {}),
          // кто из игроков сетевой игры видит и может взять персонажа
          ...(j.netAccess ? { netAccess: j.netAccess } : {}),
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))
  );
  ipcMain.handle('char:load', (_, id) => readJSON(path.join(CHARS, safeId(id) + '.json')));
  ipcMain.handle('char:save', (e, c) => {
    // урезанная копия чужого стола (у игрока в сетевой игре) на диск не пишется
    if (!c || c._netSlim) return null;
    wrote(e);
    c.updated = new Date().toISOString();
    if (NET) NET.beforeSave(c);
    writeJSON(path.join(CHARS, safeId(c.id) + '.json'), c);
    if (NET) NET.charSaved(c);
    return c.updated;
  });
  ipcMain.handle('char:delete', (e, id) => {
    wrote(e);
    const p = path.join(CHARS, safeId(id) + '.json');
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return true;
  });
  ipcMain.handle('save:cfg', (e, v) =>
    saveCfg(v && typeof v === 'object' ? { on: v.on !== false, root: String(v.root || '') || undefined } : null)
  );
  ipcMain.handle('save:pick', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Папка для сохранений VTT Workshop',
      defaultPath: saveCfg().root,
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  ipcMain.handle('save:open', () => {
    const c = saveCfg();
    fs.mkdirSync(c.root, { recursive: true });
    return shell.openPath(c.root);
  });
  ipcMain.handle('char:export', async (e, c, where) => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: savePath((c.name || 'персонаж') + '.json', where || { camp: c.campaign, kind: 'char' }),
      filters: [{ name: 'Персонаж', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    wfile(r.filePath, inl(JSON.stringify(c, null, 1)));
    return r.filePath;
  });
  ipcMain.handle('char:import', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      filters: [{ name: 'Персонаж', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return readJSON(r.filePaths[0]);
  });

  ipcMain.handle('frag:load', () => readJSON(FRAG, []));
  ipcMain.handle('frag:save', (e, list) => {
    wrote(e);
    writeJSON(FRAG, list);
    return true;
  });

  ipcMain.handle('img:pick', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      filters: [{ name: 'Изображение', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0],
      ext = path.extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg');
    return `data:image/${ext};base64,` + fs.readFileSync(p).toString('base64');
  });

  // звук ведущего: файлы копируются в userData/audio под именем-хешем, в данных — ссылка vttaudio://a/<имя>
  ipcMain.handle('audio:pick', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      filters: [{ name: 'Звук', extensions: Object.keys(AUD_TYPE) }],
      properties: ['openFile', 'multiSelections'],
    });
    if (r.canceled) return [];
    return r.filePaths.map(audioKeep).filter(Boolean);
  });
  // вложения страниц лора: выбрать файлы (копии в userData/files) и открыть вложение программой Windows
  ipcMain.handle('file:add', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      filters: [{ name: 'Документы, таблицы, картинки, архивы', extensions: FILE_EXT }],
      properties: ['openFile', 'multiSelections'],
    });
    if (r.canceled) return [];
    return r.filePaths.map(fileKeep);
  });
  ipcMain.handle('file:open', async (e, ref) => {
    const name = path.basename(String(ref || ''));
    if (!FILE_RE.test(name) || !FILE_EXT.includes(name.split('.').pop())) return 'неверная ссылка';
    const p = path.join(FILEDIR, name);
    // сетевая игра: у игрока вложения еще нет — скачать у ведущего (он проверит право); скачанное открывается и без связи
    if (!fs.existsSync(p) && NET && NET.clientOn()) await NET.fetchAsset('file', name);
    if (!fs.existsSync(p)) return NET && NET.clientOn() ? 'ведущий не отдал файл: нет связи или нет права' : 'файла нет в папке данных';
    if (TEST_SAVE) return '';
    return shell.openPath(p);
  });
  ipcMain.handle('audio:delete', (e, src) => {
    const name = path.basename(String(src || ''));
    if (!AUD_RE.test(name)) return false;
    try {
      fs.unlinkSync(path.join(AUDIODIR, name));
    } catch (er) {
      /* файла уже нет */
    }
    return true;
  });

  const TEST_SAVE = process.env.VTT_TEST_SAVE || '';
  ipcMain.handle('print:pdf', async (e, o) => {
    o = typeof o === 'string' ? { name: o } : o || {};
    const win = BrowserWindow.fromWebContents(e.sender);
    // для автоматической проверки экспорта: папка задана переменной окружения — окно выбора файла не показывается
    const r = TEST_SAVE
      ? { filePath: path.join(TEST_SAVE, (o.name || 'лист') + '.pdf') }
      : await dialog.showSaveDialog(win, {
          defaultPath: savePath((o.name || 'лист') + '.pdf', o.where),
          filters: [{ name: 'PDF', extensions: ['pdf'] }],
        });
    if (r.canceled || !r.filePath) return null;
    let pdf = await e.sender.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      margins: o.canvas ? { marginType: 'none' } : { marginType: 'default' },
    });
    if (o.fields && o.fields.length) pdf = Buffer.from(await addFields(pdf, o.fields));
    wfile(r.filePath, pdf);
    if (!TEST_SAVE) shell.openPath(r.filePath);
    return r.filePath;
  });
  ipcMain.handle('tpl:list', () =>
    fs
      .readdirSync(TPLS)
      .filter(f => f.endsWith('.json'))
      .map(f => readJSON(path.join(TPLS, f)))
      .filter(Boolean)
  );
  ipcMain.handle('tpl:save', (e, t) => {
    wrote(e);
    // время записи: восстановление из копии по нему решает, чей шаблон новее
    t.updated = new Date().toISOString();
    writeJSON(path.join(TPLS, safeId(t.id) + '.json'), t);
    return true;
  });
  ipcMain.handle('tpl:delete', (e, id) => {
    wrote(e);
    const p = path.join(TPLS, safeId(id) + '.json');
    if (fs.existsSync(p)) fs.unlinkSync(p);
    return true;
  });
  ipcMain.handle('tpl:export', async (e, t) => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: savePath((t.name || 'шаблон') + '.vttsheet.json', { kind: 'sheet' }),
      filters: [{ name: 'Шаблон листа', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    wfile(r.filePath, JSON.stringify(t, null, 1));
    return r.filePath;
  });
  ipcMain.handle('tpl:import', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      filters: [{ name: 'Шаблон листа', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const j = readJSON(r.filePaths[0]);
    if (!j || !j.pages) throw new Error('Это не шаблон листа');
    return j;
  });
  ipcMain.handle('print:paper', e => new Promise(res => e.sender.print({ printBackground: true }, ok => res(ok))));
  ipcMain.handle('bak:make', async e => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: savePath('VTT Workshop копия ' + new Date().toISOString().slice(0, 10) + '.json', { kind: 'backup' }),
      filters: [{ name: 'Резервная копия', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    wfile(r.filePath, JSON.stringify(backupData(true)));
    return r.filePath;
  });
  ipcMain.handle('bak:restore', async e => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: BAK,
      filters: [{ name: 'Резервная копия', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const j = readJSON(r.filePaths[0]);
    if (!j || j.kind !== 'backup') throw new Error('Это не резервная копия VTT Workshop');
    return restoreData(e, j, false);
  });
  // Запись данных из копии. Обычный режим — дополнить: свое новее остается. force — вернуться к копии: ее персонажи, макеты
  // и хранилища заменяют текущие; то, чего в копии нет (созданное позже), остается на месте.
  const restoreData = (e, j, force) => {
    let chars = 0,
      tpls = 0,
      tplSkip = 0,
      other = 0;
    // записи без id в копии пропускаются: иначе получился бы файл без имени
    for (const c of j.chars || []) {
      if (!c || !c.id) continue;
      const p = path.join(CHARS, safeId(c.id) + '.json');
      if (fs.existsSync(p)) {
        const cur = readJSON(p);
        if (!force && cur && (cur.updated || '') > (c.updated || '')) continue;
      }
      writeJSON(p, c);
      chars++;
    }
    // звуки из копии: недостающие файлы дописываются
    for (const [n, b64] of Object.entries(j.audio || {}))
      if (/^[a-f0-9]{20}\.[a-z0-9]+$/.test(n) && !fs.existsSync(path.join(AUDIODIR, n)))
        wfile(path.join(AUDIODIR, n), Buffer.from(b64, 'base64'));
    for (const [n, b64] of Object.entries(j.files || {}))
      if (FILE_RE.test(n) && FILE_EXT.includes(n.split('.').pop()) && !fs.existsSync(path.join(FILEDIR, n)))
        wfile(path.join(FILEDIR, n), Buffer.from(String(b64), 'base64'));
    // такой шаблон уже есть — остается свой, если только копия не новее (по полю updated; без него — свой)
    for (const t of j.templates || []) {
      if (!t || !t.id) continue;
      const p = path.join(TPLS, safeId(t.id) + '.json');
      if (fs.existsSync(p)) {
        const cur = readJSON(p);
        if (!force && cur && !(t.updated && t.updated > (cur.updated || ''))) {
          tplSkip++;
          continue;
        }
      }
      writeJSON(p, t);
      tpls++;
    }
    if (Array.isArray(j.fragments) && j.fragments.length) {
      const cur = readJSON(FRAG, []);
      const ids = new Set(cur.map(f => f.id)),
        add = j.fragments.filter(f => !ids.has(f.id));
      if (force) {
        const got = new Set(j.fragments.map(f => f.id));
        wfile(FRAG, JSON.stringify([...j.fragments, ...cur.filter(f => !got.has(f.id))]));
        other++;
      } else if (add.length) {
        wfile(FRAG, JSON.stringify([...cur, ...add]));
        other++;
      }
    }
    for (const [k, v] of Object.entries(j.store || {})) {
      const p = path.join(DATA, 'store-' + safeId(k) + '.json');
      if (force && fs.existsSync(p)) {
        // оглавление хранилища частями: книги и сцены, созданные после копии, остаются в списке
        const now = readJSON(p),
          keep = v && Array.isArray(v.parts) && now && Array.isArray(now.parts) ? now.parts.filter(id => !v.parts.includes(id)) : [];
        writeJSON(p, keep.length ? { ...v, parts: [...v.parts, ...keep] } : v);
        other++;
        continue;
      }
      if (!fs.existsSync(p)) {
        writeJSON(p, v);
        other++;
        continue;
      }
      // оглавление хранилища частями: недостающие книги и сцены из копии дописываются в список
      const cur = readJSON(p);
      if (v && Array.isArray(v.parts) && cur && Array.isArray(cur.parts)) {
        const add = v.parts.filter(id => !cur.parts.includes(id));
        if (add.length) {
          cur.parts.push(...add);
          writeJSON(p, cur);
          other++;
        }
      }
    }
    // счетчик записей — только если что-то записано: тогда другие окна перечитают данные
    if (chars || tpls || other) wrote(e);
    return { chars, tpls, tplSkip };
  };
  // автокопии: список, копия сейчас, возврат к копии (перед ним — копия текущего состояния, остаются три последние), папка
  ipcMain.handle('bak:list', () =>
    fs
      .readdirSync(BAK)
      .filter(f => AUTO_RE.test(f) || PRE_RE.test(f))
      .map(f => {
        const st = fs.statSync(path.join(BAK, f));
        return { name: f, size: st.size, t: st.mtimeMs, auto: AUTO_RE.test(f) };
      })
      .sort((a, b) => b.t - a.t)
  );
  ipcMain.handle('bak:auto', () => autoBackup(true));
  ipcMain.handle('bak:restoreFile', (e, name) => {
    if (typeof name !== 'string' || !(AUTO_RE.test(name) || PRE_RE.test(name))) throw new Error('Нет такой копии');
    const j = readJSON(path.join(BAK, name));
    if (!j || j.kind !== 'backup') throw new Error('Файл копии не читается');
    wfile(path.join(BAK, 'before-restore-' + bakStamp() + '.json'), JSON.stringify(backupData()));
    const old = bakFiles(PRE_RE);
    while (old.length > 3) fs.unlinkSync(path.join(BAK, old.shift()));
    return restoreData(e, j, true);
  });
  ipcMain.handle('bak:openDir', () => shell.openPath(BAK));
  // история версий персонажа: userData/history/<id>.json (картинки — ссылками, как в остальных данных)
  ipcMain.handle('hist:get', (_, id) => readJSON(path.join(HIST, safeId(id) + '.json'), []) || []);
  ipcMain.handle('hist:set', (_, id, list) => {
    const p = path.join(HIST, safeId(id) + '.json');
    if (!Array.isArray(list) || !list.length) {
      try {
        fs.unlinkSync(p);
      } catch (err) {
        /* файла уже нет */
      }
      return true;
    }
    writeJSON(p, list.slice(-30));
    return true;
  });
  // масштаб окна из настроек: 0,8–1,4; без числа — только узнать текущий
  ipcMain.handle('app:zoom', (e, f) => {
    if (typeof f === 'number' && f >= 0.5 && f <= 2) e.sender.setZoomFactor(f);
    return e.sender.getZoomFactor();
  });
  ipcMain.handle('file:saveDataUrl', async (e, name, url, where) => {
    const ext = path.extname(name).slice(1) || 'png';
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      defaultPath: savePath(name, where),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (r.canceled || !r.filePath) return null;
    wfile(r.filePath, Buffer.from(String(inl(url)).split(',')[1] || '', 'base64'));
    return r.filePath;
  });
  ipcMain.handle('file:saveText', async (e, name, text, where) => {
    const ext = path.extname(name).slice(1) || 'txt';
    const r = TEST_SAVE
      ? { filePath: path.join(TEST_SAVE, name) }
      : await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
          defaultPath: savePath(name, where),
          filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        });
    if (r.canceled || !r.filePath) return null;
    wfile(r.filePath, (ext === 'doc' ? '\ufeff' : '') + inl(text), 'utf8');
    return r.filePath;
  });
  // свои книги правил (books.js): пользователь один раз указывает свои PDF, ссылка «B34» открывает его файл на нужной странице.
  // Файлы книг не входят в приложение и не копируются: хранится только путь (kv «books»).
  ipcMain.handle('book:pick', async e => {
    // проверки (el-book.js) подставляют файл без окна выбора
    if (process.env.VTT_TEST_BOOK) return process.env.VTT_TEST_BOOK;
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Файл книги (PDF)',
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  // папка с книгами: список PDF в ней и во вложенных папках (до двух уровней); подбор по имени — в books.js
  ipcMain.handle('book:pickDir', async e => {
    const r = process.env.VTT_TEST_BOOKDIR
      ? { filePaths: [process.env.VTT_TEST_BOOKDIR] }
      : await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
          title: 'Папка с книгами (PDF)',
          properties: ['openDirectory'],
        });
    if (r.canceled || !r.filePaths[0]) return null;
    const out = [],
      walk = (d, lvl) => {
        let L = [];
        try {
          L = fs.readdirSync(d, { withFileTypes: true });
        } catch (er) {
          return;
        }
        for (const x of L) {
          const p = path.join(d, x.name);
          if (x.isFile() && /\.pdf$/i.test(x.name)) out.push(p);
          else if (x.isDirectory() && lvl < 2 && out.length < 500) walk(p, lvl + 1);
        }
      };
    walk(r.filePaths[0], 0);
    return { dir: r.filePaths[0], files: out };
  });
  ipcMain.handle('book:exists', (_, file) => typeof file === 'string' && /\.pdf$/i.test(file) && fs.existsSync(file));
  // полный текст статьи из своей книги (book-text.js): текст страниц PDF извлекается на лету, кэш — только в userData/book-text.
  // В приложение и проект текст книг не попадает. q: { file, pages: [страницы PDF], names: [названия], spell }
  const bookText = () => require('./book-text');
  const bookOk = q => q && typeof q.file === 'string' && /\.pdf$/i.test(q.file) && fs.existsSync(q.file) && Array.isArray(q.pages);
  const bookOne = q =>
    bookText().article(
      q.file,
      q.pages.slice(0, 4).map(n => Math.max(1, Math.round(Number(n) || 1))),
      (q.names || []).filter(n => typeof n === 'string' && n).slice(0, 6),
      path.join(DATA, 'book-text'),
      { spell: !!q.spell }
    );
  ipcMain.handle('book:article', async (_, q) => {
    if (!bookOk(q)) return null;
    try {
      return await bookOne(q);
    } catch (er) {
      return null;
    }
  });
  // много статей разом (поиск по тексту): { ключ: текст одной строкой }
  ipcMain.handle('book:articles', async (_, list) => {
    const out = {};
    for (const q of Array.isArray(list) ? list.slice(0, 2000) : []) {
      if (!bookOk(q) || !q.key) continue;
      try {
        out[q.key] = bookText().plain(await bookOne(q));
      } catch (er) {
        out[q.key] = '';
      }
    }
    return out;
  });
  // окно книги одно на файл: повторная ссылка на ту же книгу листает уже открытое окно
  const BOOKW = new Map();
  let bookN = 0;
  // opt.book — номер страницы книги (напечатанный): он и идет в заголовок окна, страница PDF — рядом;
  // opt.only — только перелистать уже открытое окно (смена сдвига в настройках), нового не открывать
  ipcMain.handle('book:open', async (e, file, page, opt = {}) => {
    if (typeof file !== 'string' || !/\.pdf$/i.test(file) || !fs.existsSync(file)) return false;
    const pg = Math.max(1, Math.round(Number(page) || 1)),
      bp = Math.round(Number(opt && opt.book) || 0),
      title = path.basename(file) + (bp ? ' — с. ' + bp + ' книги (в PDF ' + pg + ')' : ' — с. ' + pg),
      key = path.resolve(file).toLowerCase(),
      // «?n=» заставляет просмотрщик заново открыть файл на новой странице: одной смены «#page=» ему мало
      url = require('url').pathToFileURL(file).href + '?n=' + ++bookN + '#page=' + pg;
    let w = BOOKW.get(key);
    if (w && !w.isDestroyed()) {
      // при смене сдвига окно листается в фоне: фокус остается в поле настроек
      if (!(opt && opt.only)) {
        if (w.isMinimized()) w.restore();
        w.show();
        w.focus();
      }
      await w.loadURL(url).catch(() => {});
      w.setTitle(title);
      return true;
    }
    if (opt && opt.only) return false;
    w = new BrowserWindow({
      width: 1000,
      height: 900,
      title: path.basename(file),
      autoHideMenuBar: true,
      icon: path.join(ROOT, 'app', 'assets', 'brand', 'app-icon-256.png'),
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true },
    });
    BOOKW.set(key, w);
    w.on('closed', () => BOOKW.get(key) === w && BOOKW.delete(key));
    // заголовок окна — имя файла и страница (просмотрщик подставил бы свой)
    w.on('page-title-updated', ev => ev.preventDefault());
    // ссылки из книги открываются в браузере, окно книги со своего файла не уходит
    w.webContents.setWindowOpenHandler(({ url: u }) => {
      openExt(u);
      return { action: 'deny' };
    });
    w.webContents.on('will-navigate', (ev, u) => {
      if (/^file:/i.test(u) && u.split(/[?#]/)[0] === url.split(/[?#]/)[0]) return;
      ev.preventDefault();
      openExt(u);
    });
    await w.loadURL(url).catch(() => {});
    w.setTitle(title);
    return true;
  });
  ipcMain.handle('file:openText', async (e, exts, title) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: title || 'Открыть файл',
      filters: [{ name: 'Файлы', extensions: exts || ['json'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return { name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8').replace(/^\ufeff/, '') };
  });
  // пакетный импорт персонажей: несколько файлов или папка (с вложенными, до 4 уровней). Не больше max файлов (over — сколько
  // не вошло), прочие файлы папки только считаются (other), большие и нечитаемые — с причиной в err
  ipcMain.handle('file:openTexts', async (e, exts, dir, max) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      title: dir ? 'Папка с персонажами' : 'Файлы персонажей',
      ...(dir ? {} : { filters: [{ name: 'Файлы', extensions: exts || ['json'] }] }),
      properties: dir ? ['openDirectory'] : ['openFile', 'multiSelections'],
    });
    if (r.canceled || !r.filePaths.length) return null;
    const ok = new RegExp('[.](' + (exts || ['json']).map(x => String(x).replace(/\W/g, '')).join('|') + ')$', 'i');
    const lim = Math.max(1, Math.min(Number(max) || 200, 1000));
    let paths = [],
      other = 0;
    if (dir) {
      const walk = (d, depth) => {
        let L = [];
        try {
          L = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        } catch (err) {
          return;
        }
        for (const n of L) {
          const p = path.join(d, n.name);
          if (n.isDirectory()) {
            if (depth < 4) walk(p, depth + 1);
          } else if (ok.test(n.name)) paths.push(p);
          else other++;
        }
      };
      walk(r.filePaths[0], 0);
    } else paths = r.filePaths;
    const over = Math.max(0, paths.length - lim);
    const files = paths.slice(0, lim).map(p => {
      const name = path.basename(p);
      if (!ok.test(name)) return { name, err: 'формат не распознан' };
      try {
        if (fs.statSync(p).size > 20 * 1024 * 1024) return { name, err: 'файл больше 20 МБ' };
        return { name, text: fs.readFileSync(p, 'utf8').replace(/^\ufeff/, '') };
      } catch (err) {
        return { name, err: 'ошибка чтения файла' };
      }
    });
    return { files, over, other };
  });
  ipcMain.handle('kv:get', (_, k, d) => kvRead(k, d ?? null));
  ipcMain.handle('kv:set', (e, k, v) => {
    wrote(e);
    const p = kvPath(k);
    if (v === null || v === undefined) {
      // старый файл не удаляется (он мог быть общим для нескольких ключей): если он есть, под новым именем пишется null —
      // kvRead видит «удалено» и до старого файла не доходит
      const old = kvOld(k);
      if (old && fs.existsSync(old)) wfile(p, 'null');
      else
        try {
          fs.unlinkSync(p);
        } catch (err) {
          /* файла уже нет */
        }
      return true;
    }
    writeJSON(p, v);
    return true;
  });
  ipcMain.handle('img:inline', (_, s) => inl(s));
  // вкладка в отдельном окне: то же приложение, открытое сразу на нужном месте
  // данные поменяло другое окно с тех пор, как это окно их видело? (окно перечитывает их, когда снова получает фокус)
  // перед ответом остальные окна дописывают отложенные сохранения (ждем подтверждения, не дольше 2 с)
  ipcMain.handle('data:stale', async e => {
    const id = e.sender.id;
    await Promise.all([...appWins].filter(w => !w.isDestroyed() && w.webContents.id !== id).map(w => askFlush(w, 2000)));
    const stale = (seen.get(id) || 0) < dataVer;
    seen.set(id, dataVer);
    return stale;
  });
  // только с --dbg: проверки двигают «курсор» и вызывают те же события, что настоящее перетаскивание окна
  if (process.argv.includes('--dbg'))
    ipcMain.handle('win:dbg', (_, o) => {
      if (o && 'cursor' in o) fakeCursor = o.cursor;
      const ws = [...appWins].filter(w => !w.isDestroyed());
      if (o && o.move) {
        const w = ws.find(x => x._child && (o.id == null || x.webContents.id === o.id));
        if (w) w.emit(o.move);
      }
      return ws.map(w => ({
        id: w.webContents.id,
        child: !!w._child,
        rect: barRect.get(w.webContents.id) || null,
        b: w.getContentBounds(),
      }));
    });
  ipcMain.handle('win:open', (_, snap, pos) => {
    createWindow({ tab: JSON.stringify(snap || {}) }, pos);
    return true;
  });
  ipcMain.handle('table:player', () => {
    openPlayerWindow(NET && NET.clientOn() ? true : undefined);
    return true;
  });
  ipcMain.on('table:push', (_, data) => {
    // окно стола в сетевой игре показывает стол ведущего: свой стол игрока туда не идет
    if (playerWin && !playerWin.isDestroyed() && !playerNet) playerWin.webContents.send('table:data', data);
    // сетевая игра: стол уходит и подключенным игрокам
    if (NET) NET.tablePush(data);
  });
  NET = require('./net-main')({
    ipcMain,
    BrowserWindow,
    dirs: () => ({ DATA, CHARS, IMGDIR, AUDIODIR, HIST, FILEDIR }),
    readJSON,
    writeJSON,
    safeId,
    // запись из сети: окна приложения перечитают данные (тот же счетчик, что у своих записей)
    bump: () => dataVer++,
    openPlayerWindow,
    getPlayerWin: () => playerWin,
  });
  app.on('before-quit', () => NET && NET.stop());
  ipcMain.handle('app:dataDir', () => DATA);
  ipcMain.handle('app:fonts', () => fontFamilies());
  ipcMain.handle('app:openData', () => shell.openPath(DATA));
  // обновление (app/updates.js): последний выпуск репозитория на GitHub (только чтение), скачивание установщика
  // во временную папку с проверкой адреса, размера и SHA-256 (если GitHub его дал), тихая установка поверх и перезапуск
  const UPD_HOSTS = /^(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)$/;
  ipcMain.handle('app:checkUpdate', async (e, repo) => {
    repo = /^[\w.-]+\/[\w.-]+$/.test(String(repo || '')) ? String(repo) : 'Telraden/VTTWorkshop';
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'VTT-Workshop' },
        signal: AbortSignal.timeout(10000),
      });
      if (r.status === 404) return { none: true };
      if (!r.ok) return { error: 'GitHub ответил ' + r.status };
      const j = await r.json(),
        exe = (j.assets || []).find(a => /\.exe$/i.test(a.name));
      if (!exe) return { none: true };
      return {
        tag: String(j.tag_name || ''),
        notes: String(j.body || '').slice(0, 4000),
        url: exe.browser_download_url,
        size: Number(exe.size) || 0,
        sha: /^sha256:[0-9a-f]{64}$/i.test(exe.digest || '') ? exe.digest.slice(7).toLowerCase() : '',
        page: j.html_url,
      };
    } catch (err) {
      return { error: 'нет связи с GitHub' };
    }
  });
  ipcMain.handle('app:downloadUpdate', async (e, o) => {
    let u;
    try {
      u = new URL(String(o && o.url));
    } catch (err) {
      return { error: 'неверный адрес установщика' };
    }
    if (u.protocol !== 'https:' || !UPD_HOSTS.test(u.hostname) || !/\.exe$/i.test(u.pathname))
      return { error: 'установщик не с GitHub — скачивание отменено' };
    const dir = path.join(app.getPath('temp'), 'vtt-workshop-update'),
      name = 'VTT-Workshop-Setup-' + String(o.tag || 'new').replace(/[^\w.-]/g, '') + '.exe',
      file = path.join(dir, name);
    fs.mkdirSync(dir, { recursive: true });
    try {
      const r = await fetch(u.href, { headers: { 'User-Agent': 'VTT-Workshop' }, redirect: 'follow' });
      if (!r.ok || !r.body) return { error: 'GitHub ответил ' + r.status };
      // после переадресаций адрес тоже должен остаться у GitHub
      if (!UPD_HOSTS.test(new URL(r.url).hostname)) return { error: 'установщик не с GitHub — скачивание отменено' };
      const total = Number(r.headers.get('content-length')) || Number(o.size) || 0,
        hash = crypto.createHash('sha256'),
        out = fs.createWriteStream(file);
      let got = 0,
        last = 0;
      for await (const chunk of r.body) {
        got += chunk.length;
        hash.update(chunk);
        if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
        if (Date.now() - last > 200) {
          last = Date.now();
          e.sender.send('upd:progress', { got, total });
        }
      }
      await new Promise(res => out.end(res));
      e.sender.send('upd:progress', { got, total: total || got });
      if (o.size && got !== Number(o.size)) return { error: 'файл скачан не целиком — попробуй еще раз' };
      if (o.sha && hash.digest('hex') !== o.sha) {
        fs.rmSync(file, { force: true });
        return { error: 'контрольная сумма не совпала — файл удален' };
      }
      return { file };
    } catch (err) {
      return { error: 'скачивание прервалось: ' + err.message };
    }
  });
  ipcMain.handle('app:installUpdate', async (e, file) => {
    const dir = path.join(app.getPath('temp'), 'vtt-workshop-update');
    file = path.resolve(String(file || ''));
    if (path.dirname(file) !== dir || !/\.exe$/i.test(file) || !fs.existsSync(file)) return { error: 'установщик не найден' };
    // тихая установка поверх (/S): установщик сам закрывает программу и после установки запускает ее снова
    // сначала все окна дописывают отложенные сохранения (лист, стол, лор), потом установщик закрывает программу
    await Promise.all([...appWins].filter(w => !w.isDestroyed()).map(w => askFlush(w, 3000, 'close')));
    const { spawn } = require('child_process');
    spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.quit(), 300);
    return { ok: true };
  });
  // библиотека иконок: файлы в userData/icons/<раздел>/, список в index.json
  const ICO = path.join(DATA, 'icons'),
    ICOIX = path.join(ICO, 'index.json');
  const icoRead = () => {
    fs.mkdirSync(ICO, { recursive: true });
    return readJSON(ICOIX, []);
  };
  const icoWrite = l => wfile(ICOIX, JSON.stringify(l));
  // имя раздела иконок: без запрещенных знаков и без точек и пробелов по краям («..» вывело бы из папки иконок)
  const icoSafe = n =>
    String(n || '')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 80) || 'Разное';
  const IMG = /\.(png|jpe?g|webp|gif|svg)$/i;
  ipcMain.handle('ico:list', () => ({ base: require('url').pathToFileURL(ICO).href + '/', icons: icoRead() }));
  ipcMain.handle('ico:import', async (e, kind) => {
    const r = await dialog.showOpenDialog(
      BrowserWindow.fromWebContents(e.sender),
      kind === 'folder'
        ? { properties: ['openDirectory'] }
        : {
            filters: [{ name: 'Архив или картинки', extensions: ['zip', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
            properties: ['openFile', 'multiSelections'],
          }
    );
    if (r.canceled || !r.filePaths.length) return null;
    const list = icoRead(),
      have = new Set(list.map(i => i.file));
    let added = 0;
    const put = (rel, buf, cat) => {
      cat =
        String(cat || 'Разное')
          .trim()
          .slice(0, 80) || 'Разное';
      const dir = icoSafe(cat),
        name = icoSafe(path.basename(rel));
      let file = dir + '/' + name,
        k = 1;
      while (have.has(file)) file = dir + '/' + k++ + '_' + name;
      fs.mkdirSync(path.join(ICO, dir), { recursive: true });
      wfile(path.join(ICO, file), buf);
      have.add(file);
      list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), file, cat, name: name.replace(IMG, '') });
      added++;
    };
    for (const fp of r.filePaths) {
      if (/\.zip$/i.test(fp)) {
        const Z = new (require('adm-zip'))(fp),
          ents = Z.getEntries();
        let map = null;
        const ix = ents.find(x => /(^|\/)vtt-icons\.json$/.test(x.entryName));
        if (ix) {
          try {
            map = Object.fromEntries(JSON.parse(ix.getData().toString('utf8')).icons.map(i => [i.file, i.cat]));
          } catch (er) {
            /* сбой не мешает работе: остается значение по умолчанию */
          }
        }
        ents
          .filter(x => !x.isDirectory && IMG.test(x.entryName))
          .forEach(x => {
            const parts = x.entryName.split('/');
            const cat = (map && map[x.entryName]) || (parts.length > 1 ? parts[parts.length - 2] : 'Разное');
            put(x.entryName, x.getData(), cat);
          });
      } else if (fs.statSync(fp).isDirectory()) {
        const walk = d =>
          fs.readdirSync(d, { withFileTypes: true }).forEach(x => {
            const f = path.join(d, x.name);
            if (x.isDirectory()) walk(f);
            else if (IMG.test(x.name))
              put(x.name, fs.readFileSync(f), path.basename(d) === path.basename(fp) ? 'Разное' : path.basename(d));
          });
        walk(fp);
      } else if (IMG.test(fp)) put(path.basename(fp), fs.readFileSync(fp), 'Свои');
    }
    icoWrite(list);
    return { added, total: list.length };
  });
  ipcMain.handle('ico:update', (_, id, patch) => {
    const l = icoRead(),
      i = l.find(x => x.id === id);
    if (!i) return false;
    if (patch.cat && patch.cat !== i.cat) {
      const cat = String(patch.cat).trim().slice(0, 80),
        dir = icoSafe(cat),
        nf = dir + '/' + path.basename(i.file);
      fs.mkdirSync(path.join(ICO, dir), { recursive: true });
      try {
        fs.renameSync(path.join(ICO, i.file), path.join(ICO, nf));
        i.file = nf;
      } catch (er) {
        /* сбой не мешает работе: остается значение по умолчанию */
      }
      i.cat = cat;
    }
    if (patch.name) i.name = patch.name;
    icoWrite(l);
    return i;
  });
  ipcMain.handle('ico:delete', (_, id) => {
    const l = icoRead(),
      i = l.find(x => x.id === id);
    if (!i) return false;
    try {
      fs.unlinkSync(path.join(ICO, i.file));
    } catch (er) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    icoWrite(l.filter(x => x !== i));
    return true;
  });
  ipcMain.handle('ico:clear', () => {
    fs.rmSync(ICO, { recursive: true, force: true });
    return true;
  });
  // пакеты контента: папка хоумбрю и загрузка по ссылке
  const HB = path.join(DATA, 'homebrew');
  ipcMain.handle('asset:json', (_, rel) => {
    // только файлы внутри папки app: путь сверяется после разбора, а не вырезанием «..»
    const base = path.join(ROOT, 'app'),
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

  createWindow();
  // уборка картинок и автокопия — после появления окна: раньше они задерживали запуск
  setTimeout(() => {
    try {
      imagesStartup();
    } catch (e) {
      /* уборка повторится при следующем запуске */
    }
    bakTick(true);
  }, 2000);
  // дальше автокопии идут по расписанию из настроек; проверка раз в минуту
  setInterval(() => bakTick(false), 60000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
