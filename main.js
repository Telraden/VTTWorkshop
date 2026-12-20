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
  { scheme: 'vttlib', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);
require('./main-guard').init(); // разрешения страниц (только буфер обмена и полный экран) и журнал ошибок logs\errors.log
const { addFields } = require('./pdfform');
const { makePacks } = require('./main-packs');
const { makeIcons } = require('./main-icons');
const { makeUpdate } = require('./main-update');
const { makeBooks } = require('./main-books');
const { makeBackup } = require('./main-backup');
const { makeLoreIo } = require('./main-lore');
const { extImages, fetchImg, ownImgs, hasUrl } = require('./main-img');
const { fontFamilies } = require('./main-fonts');
// файлы данных: запись, чтение, журнал связанных записей, хранилище ключ-значение (main-files.js)
const FILES = require('./main-files').makeFiles({ BrowserWindow });
const { IO, wfile, readJSON, writeJSON, txWrite, txReplay, tmpSweep, kvPath, kvOld, kvRead, touch } = FILES;
// режим окна (обычное, без рамки, полный экран), место и размер окна между запусками — main-win.js
const WIN = require('./main-win')({ readJSON, writeJSON, createWindow, collectTabs, askFlush, DATA: () => DATA, appWins: () => appWins });
app.setName('VTT Workshop');
const DDIR = require('./main-datadir'); // папка data рядом с программой, перенос из AppData со сверкой
DDIR.pick();
const LIB = require('./main-lib').makeLib({ root: () => DDIR.state.lib }); // папки файлов кампаний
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
  FILES.setDirs({ DATA, CHARS, HIST, TPLS, IMGDIR, AUDIODIR, FILEDIR });
}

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
// Картинки хранятся файлами в userData/images, в данных остается короткая ссылка vttimg://i/<имя>.
// Туман войны (поля explored и fogMask — разведанное и туман вручную) остается в данных: он меняется при каждом шаге токена и мазке кисти.
// ext — вынести картинки из текста JSON в файлы; inl — вернуть их в текст (выгрузка, резервная копия).
const REF_RE = /vttimg:\/\/i\/([a-f0-9]{20}\.(?:png|jpeg|webp|gif))/g;
// картинки из данных — в файлы (main-img.js: без регулярного выражения, большие картинки не переполняют стек)
const ext = s =>
  extImages(s, (t, b64) => {
    try {
      const e = t === 'jpg' ? 'jpeg' : t,
        name = crypto.createHash('sha1').update(b64).digest('hex').slice(0, 20) + '.' + e,
        p = path.join(IMGDIR, name);
      if (!fs.existsSync(p)) wfile(p, Buffer.from(b64, 'base64'));
      else touch(p);
      return name;
    } catch (er) {
      return null;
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
FILES.setExt(ext);
// то же под другим именем: в обработчиках, где ext — расширение файла
const extImg = s => ext(s);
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
    // картинки из истории версий, автокопий (картинки в них — ссылками), журнала связанных записей и запасных копий
    // испорченных файлов (.bak, .bad-…: нужны для ручного спасения) тоже заняты (аудит «с пристрастием», пп. 7 и 13)
    const scan = (dir, re) => {
      let names = [];
      try {
        names = fs.readdirSync(dir).filter(f => re.test(f));
      } catch (e) {
        return;
      }
      for (const f of names)
        try {
          const fp = path.join(dir, f);
          if (fs.statSync(fp).size > 256 * 1024 * 1024) continue;
          const t = fs.readFileSync(fp, 'utf8');
          for (const m of t.matchAll(REF_RE)) used.add(m[1]);
          for (const m of t.matchAll(AUD_REF_RE)) used.add(m[1]);
        } catch (e) {
          /* не читается — пропустить */
        }
    };
    scan(HIST, /\.json$/);
    scan(BAK, /\.json$/);
    scan(path.join(DATA, 'tx'), /^tx-/);
    for (const d of [DATA, CHARS, TPLS]) scan(d, /\.json\.(bak|bad-[0-9a-f]+)$/);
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
          caps: Array.isArray(j.caps) ? j.caps : [],
          lore: Array.isArray(j.lore) ? j.lore : [],
          loreRef: j.loreRef || '',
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
    else touch(to);
    return { n: path.basename(p), ref: 'vttfile://f/' + name, size };
  } catch (e) {
    return { err: 'не получилось скопировать: ' + path.basename(p) };
  }
}
// withAudio — ручная копия: звуки и вложения лора, на которые есть ссылки, едут внутри.
// refs — автокопия: картинки остаются ссылками vttimg:// на файлы папки images (уборка картинок не удаляет файлы,
// на которые ссылаются копии): копия не собирается одной огромной строкой с картинками внутри и не упирается
// в предел строки V8 у больших карт (аудит «с пристрастием», п. 13).
// В копию входят история версий персонажей и сырой текст испорченных файлов (raw): испорченный персонаж не выпадает
// из всех копий по очереди (аудит «с пристрастием», п. 5; внешний аудит 2, п. 6)
function backupData(withAudio = false, refs = false) {
  const raw = {};
  const rdOne = p => {
    const v = readJSON(p);
    if (v === null)
      try {
        const t = fs.readFileSync(p, 'utf8');
        if (t.trim()) raw[path.relative(DATA, p).split(path.sep).join('/')] = t;
      } catch (e) {
        /* файла уже нет */
      }
    return v;
  };
  const rd = dir =>
    fs
      .readdirSync(dir)
      .filter(f => f.endsWith('.json'))
      .map(f => rdOne(path.join(dir, f)))
      .filter(Boolean);
  const store = {};
  for (const f of fs.readdirSync(DATA).filter(f => /^store-.*\.json$/.test(f))) store[f.slice(6, -5)] = rdOne(path.join(DATA, f));
  const history = {};
  try {
    for (const f of fs.readdirSync(HIST).filter(f => f.endsWith('.json'))) {
      const L = readJSON(path.join(HIST, f), null);
      if (Array.isArray(L) && L.length) history[f.slice(0, -5)] = L;
    }
  } catch (e) {
    /* папки истории нет */
  }
  const o0 = {
    app: 'VTT Workshop',
    kind: 'backup',
    created: new Date().toISOString(),
    chars: rd(CHARS),
    templates: rd(TPLS),
    fragments: readJSON(FRAG, []),
    store,
    history,
    ...(Object.keys(raw).length ? { raw } : {}),
    ...(refs ? { refs: true } : {}),
  };
  const out = refs ? o0 : JSON.parse(inl(JSON.stringify(o0)));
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
// Автокопии: файл auto-<дата>T<время>.json в том же виде, что ручная копия (без звуков); остаются последние 10
// и, кроме них, последняя копия каждого из 14 прошлых дней (аудит сохранения 17.12.2026, п. 4: копии при каждом
// запуске вытесняли все прежние за несколько перезапусков).
// Прежние ежедневные копии auto-ГГГГ-ММ-ДД.json под это правило не попадают и не удаляются.
const AUTO_RE = /^auto-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/,
  PRE_RE = /^before-restore-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.json$/,
  AUTO_KEEP = 10,
  AUTO_DAYS = 14;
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
// что из автокопий остается: последние AUTO_KEEP и последняя копия каждого дня за AUTO_DAYS дней (по имени файла)
function bakKeep(names, now = new Date()) {
  const L = [...names].sort(),
    keep = new Set(L.slice(-AUTO_KEEP)),
    z = n => String(n).padStart(2, '0'),
    days = new Set();
  for (let i = 0; i < AUTO_DAYS; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.add(`${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`);
  }
  const lastOf = new Map();
  for (const f of L) {
    const day = f.slice(5, 15);
    if (days.has(day)) lastOf.set(day, f);
  }
  for (const f of lastOf.values()) keep.add(f);
  return keep;
}
// время последней записи данных (файлы копии и папки персонажей и шаблонов: удаление файла меняет время папки)
function dataStamp() {
  let t = 0;
  for (const p of [...dataFiles(), CHARS, TPLS])
    try {
      t = Math.max(t, fs.statSync(p).mtimeMs);
    } catch (e) {
      /* файла уже нет */
    }
  return t;
}
// force — копия нужна в любом случае (кнопка «Сделать копию сейчас»); start — запуск: копия, только если данные
// записаны после последней автокопии; иначе по расписанию — если с прошлой копии в этом запуске что-то записано
function autoBackup(force, start) {
  const all0 = bakFiles(AUTO_RE);
  if (!force && !start && bakVer === dataVer && all0.length) return null;
  if (start && all0.length) {
    let last = 0;
    try {
      last = fs.statSync(path.join(BAK, all0[all0.length - 1])).mtimeMs;
    } catch (e) {
      /* копии нет — делается новая */
    }
    if (last && dataStamp() <= last) {
      bakVer = dataVer;
      return null;
    }
  }
  const name = 'auto-' + bakStamp() + '.json';
  wfile(path.join(BAK, name), JSON.stringify(backupData(false, true)));
  bakVer = dataVer;
  const all = bakFiles(AUTO_RE),
    keep = bakKeep(all);
  for (const f of all) if (!keep.has(f)) fs.unlinkSync(path.join(BAK, f));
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
    autoBackup(false, start);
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
  playerWin = WIN.make('player', {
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
    else touch(to);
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
// по физической клавише, поэтому работает и на русской раскладке; Alt+Enter, F12 и F11 — полный экран (решение автора 20.12.2026)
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
    // инструменты разработчика: Ctrl+Shift+I (стандартного меню больше нет; F12 — полный экран)
    if ((i.control || i.meta) && i.shift && !i.alt && i.code === 'KeyI') {
      e.preventDefault();
      return wc.toggleDevTools();
    }
    // F5 — обновить окно (Ctrl+F5 — и без кэша): сначала страница дописывает несохраненное и запоминает вкладки
    // (как перед закрытием), потом перезагрузка; вкладки и место на экране возвращаются (решение автора 20.12.2026)
    if (i.key === 'F5' && !i.alt && !i.shift && !i.meta) {
      e.preventDefault();
      const hard = i.control;
      return void askFlush(win, 3000, 'close').then(() => {
        if (win.isDestroyed()) return;
        if (hard) wc.reloadIgnoringCache();
        else wc.reload();
      });
    }
    if (!i.control && !i.meta && !i.shift && (i.key === 'F11' || i.key === 'F12' || (i.alt && i.key === 'Enter'))) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
}
// q — что открыть в окне (вкладка, вынесенная из другого окна), pos — где поставить окно
function createWindow(q = {}, pos = null) {
  const win = WIN.make(q.tab ? 'child' : 'main', {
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
  // Окно отвечает, когда записи дошли до диска; не ответило за 8 с (зависло) — закрывается все равно (прежде 3 с: запись
  // с картинкой по ссылке могла не успеть; аудит «с пристрастием», п. 9). Выход из Windows — запись начинается сразу
  let closing = false;
  win.on('query-session-end', () => void askFlush(win, 3000, 'close'));
  win.on('close', e => {
    if (closing) return;
    e.preventDefault();
    closing = true;
    askFlush(win, 8000, 'close').then(() => {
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
  // недописанные связанные записи прошлого запуска — до конца, до первого чтения данных окнами
  try {
    txReplay();
    tmpSweep();
  } catch (e) {
    console.error(e);
  }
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
  LIB.mountProto({ protocol, session, net: () => NET });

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
          // принесен игроком сетевой игры (на главной ведущего — «Персонажи игроков», а не НИП)
          ...(j.netBy ? { netBy: String(j.netBy) } : {}),
          // спутник: id хозяина (pets.js) — на главной он под хозяином, а не отдельной строкой
          ...(j.pet && j.pet.owner ? { petOf: String(j.pet.owner) } : {}),
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))
  );
  ipcMain.handle('char:load', (_, id) => readJSON(path.join(CHARS, safeId(id) + '.json')));
  // записи одного персонажа — строго по очереди: иначе более ранняя запись, закончившись позже, легла бы поверх более
  // поздней (аудит сохранения 17.12.2026, п. 9). Картинку по ссылке запись ждет не больше 2,5 с: что не скачалось,
  // остается ссылкой, а файл ставится второй записью, когда скачается (аудит «с пристрастием», п. 3: прежде одна
  // медленная загрузка держала все записи персонажа, уход с листа и перечитывание по сети)
  const charQ = new Map();
  const IMG_WAIT = Number(process.env.VTT_IMG_WAIT) || 2500;
  const charRun = (id, job) => {
    const p = (charQ.get(id) || Promise.resolve()).then(job, job);
    charQ.set(id, p);
    p.finally(() => charQ.get(id) === p && charQ.delete(id)).catch(() => {});
    return p;
  };
  // вторая запись: скачанные картинки — в файл персонажа, если в нем все еще эти ссылки (время правки не меняется)
  const imgFix = id => () => {
    const p = path.join(CHARS, id + '.json'),
      c = readJSON(p);
    if (!c || !hasUrl(c)) return null;
    return ownImgs(c, IMGDIR, { wait: 1 }).then(n => {
      if (!n) return null;
      writeJSON(p, c);
      dataVer++;
      return n;
    });
  };
  ipcMain.handle('char:save', (e, c) => {
    // урезанная копия чужого стола (у игрока в сетевой игре) на диск не пишется
    if (!c || c._netSlim) return null;
    const id = safeId(c.id),
      run = async () => {
        // картинка по ссылке, поставленная здесь (пришедшие по сети ссылки уже убраны, net-wire.js noExtImg), — сразу файлом;
        // отложенные адреса (extImg) — только у своего персонажа вне сетевой игры (свой персонаж в игре — при отправке, net-client.js)
        const later = [];
        await ownImgs(c, IMGDIR, { ext: !c.netHost && !c.netBy && !c.netByKey, wait: IMG_WAIT, later }).catch(() => 0);
        if (later.length) Promise.allSettled(later).then(() => charRun(id, imgFix(id)).catch(() => {}));
        // копия листа у игрока старше версии ведущего: не пишется (ведущий главнее), версия игрока — в историю
        if (NET && NET.beforeSave(c) === 'stale') {
          NET.staleSave(c);
          const cur = readJSON(path.join(CHARS, id + '.json')) || {};
          return { updated: cur.updated || '', rev: Number(cur.rev) || 0, stale: true };
        }
        c.updated = new Date().toISOString();
        writeJSON(path.join(CHARS, id + '.json'), c);
        // счетчик свежести — после записи: другое окно, перечитав раньше, получило бы прежний файл и считало бы себя
        // свежим (аудит «с пристрастием», п. 10)
        try {
          wrote(e);
        } catch (er) {
          dataVer++;
        }
        if (NET) NET.charSaved(c);
        // номер версии — окну: иначе его копия листа помнила бы прежний номер, и следующая запись ведущего в игре
        // считалась бы записью «поверх правки игрока» (лишний снимок в истории и предупреждение)
        return { updated: c.updated, rev: Number(c.rev) || 0 };
      };
    return charRun(id, run);
  });
  // Связанные записи одной операцией (журнал txWrite): персонажи и ключи хранилища вместе — передача вещи, общий
  // инвентарь (app/net.js). ops: [{ char }] и [{ kv, v }] (v null — удалить). done: { rid, ok, text } — ответ на
  // запрос игрока пишется в той же операции (повтор запроса после перезапуска ведущего не выполнится второй раз).
  // Ответ — [{ id, updated, rev }] по персонажам; копия игрока старше версии ведущего — ошибка, ничего не записано
  ipcMain.handle('data:tx', (e, ops, done) => {
    ops = Array.isArray(ops) ? ops : [];
    const chars = ops.filter(o => o && o.char && o.char.id && !o.char._netSlim).map(o => o.char),
      ids = [...new Set(chars.map(c => safeId(c.id)))];
    const job = async () => {
      for (const c of chars) {
        const later = [];
        await ownImgs(c, IMGDIR, { wait: IMG_WAIT, later }).catch(() => 0);
        if (later.length) Promise.allSettled(later).then(() => charRun(safeId(c.id), imgFix(safeId(c.id))).catch(() => {}));
      }
      for (const c of chars) if (NET && NET.beforeSave(c) === 'stale') throw new Error('копия персонажа устарела — лист перечитается');
      const now = new Date().toISOString(),
        files = [];
      for (const c of chars) {
        c.updated = now;
        files.push({ p: path.join(CHARS, safeId(c.id) + '.json'), t: ext(JSON.stringify(c)) });
      }
      for (const o of ops)
        if (o && typeof o.kv === 'string' && o.kv)
          files.push({ p: kvPath(o.kv), t: o.v === null || o.v === undefined ? null : ext(JSON.stringify(o.v)) });
      if (done && NET && NET.doneOp) {
        const d = NET.doneOp(done);
        if (d) files.push(d);
      }
      txWrite(files);
      try {
        wrote(e);
      } catch (er) {
        dataVer++;
      }
      if (NET) for (const c of chars) NET.charSaved(c);
      return chars.map(c => ({ id: c.id, updated: c.updated, rev: Number(c.rev) || 0 }));
    };
    // очередь записей каждого персонажа операции: и до нее, и после — по порядку
    const prev = Promise.all(ids.map(id => (charQ.get(id) || Promise.resolve()).catch(() => {}))),
      p = prev.then(job);
    for (const id of ids) charQ.set(id, p);
    p.finally(() => ids.forEach(id => charQ.get(id) === p && charQ.delete(id))).catch(() => {});
    return p;
  });
  // оглавление и части хранилища (Parts, util-base.js) — одной операцией: части, оглавление (слитое с диском:
  // части, добавленные другим окном, остаются), удаления последними. o: { put: {id: v}, del: [id], ix, gone: [id], merge }
  ipcMain.handle('kv:parts', (e, key, o) => {
    key = String(key || '');
    o = o && typeof o === 'object' ? o : {};
    if (!key) return 0;
    const files = [],
      put = o.put && typeof o.put === 'object' ? o.put : {},
      del = new Set(Array.isArray(o.del) ? o.del.map(String) : []);
    for (const [id, v] of Object.entries(put)) {
      FILES.kvGuard(e.sender.id, kvPath(key + '-' + id), e.sender);
      files.push({ p: kvPath(key + '-' + id), t: ext(JSON.stringify(v)) });
    }
    if (o.ix && typeof o.ix === 'object') {
      const ix = { ...o.ix, parts: Array.isArray(o.ix.parts) ? [...o.ix.parts] : [] };
      if (o.merge) {
        const gone = new Set([...(Array.isArray(o.gone) ? o.gone.map(String) : []), ...del]),
          disk = kvRead(key, null),
          have = new Set(ix.parts);
        if (disk && Array.isArray(disk.parts)) for (const id of disk.parts) if (!have.has(id) && !gone.has(String(id))) ix.parts.push(id);
      }
      files.push({ p: kvPath(key), t: ext(JSON.stringify(ix)) });
    }
    for (const id of del) {
      const old = kvOld(key + '-' + id);
      files.push({ p: kvPath(key + '-' + id), t: old && fs.existsSync(old) ? 'null' : null });
    }
    const n = txWrite(files);
    if (n)
      try {
        wrote(e);
      } catch (er) {
        dataVer++;
      }
    return n;
  });
  // идущие записи персонажей — для проверки свежести другим окном (data:stale)
  const charsIdle = ms => Promise.race([Promise.all([...charQ.values()].map(p => p.catch(() => {}))), new Promise(r => setTimeout(r, ms))]);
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

  // выбор картинки (окно папок программы или окно Windows) и папки файлов кампаний — main-lib.js
  LIB.mountIpc({ ipcMain, dialog, BrowserWindow, extImg, net: () => NET });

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
  // Резервные копии и автокопии, возврат из копии, история версий персонажа (IPC bak:*, hist:*) — в main-backup.js
  const $Backup = {
    get AUDIODIR() {
      return AUDIODIR;
    },
    get AUTO_RE() {
      return AUTO_RE;
    },
    get BAK() {
      return BAK;
    },
    get CHARS() {
      return CHARS;
    },
    get DATA() {
      return DATA;
    },
    get FILEDIR() {
      return FILEDIR;
    },
    get FILE_EXT() {
      return FILE_EXT;
    },
    get FILE_RE() {
      return FILE_RE;
    },
    get FRAG() {
      return FRAG;
    },
    get HIST() {
      return HIST;
    },
    get PRE_RE() {
      return PRE_RE;
    },
    get TPLS() {
      return TPLS;
    },
    get autoBackup() {
      return autoBackup;
    },
    get backupData() {
      return backupData;
    },
    get bakFiles() {
      return bakFiles;
    },
    get bakStamp() {
      return bakStamp;
    },
    get readJSON() {
      return readJSON;
    },
    get safeId() {
      return safeId;
    },
    get savePath() {
      return savePath;
    },
    get wfile() {
      return wfile;
    },
    get writeJSON() {
      return writeJSON;
    },
    get wrote() {
      return wrote;
    },
    get appWins() {
      return appWins;
    },
    get askFlush() {
      return askFlush;
    },
  };
  makeBackup($Backup);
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
  // Книги правил пользователя (PDF): выбор файла и папки, статьи из книги (book-text.js), окно книги (IPC book:*) — в main-books.js
  const $Books = {
    get DATA() {
      return DATA;
    },
    get ROOT() {
      return ROOT;
    },
    get openExt() {
      return openExt;
    },
  };
  makeBooks($Books);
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
  ipcMain.handle('kv:get', (e, k, d) => (FILES.kvSeen(e.sender.id, kvPath(k)), kvRead(k, d ?? null)));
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
  // большая картинка (карта сцены, занавес, токен) — сразу в файл: дальше в данных и в каждом сохранении короткая ссылка
  ipcMain.handle('dbg:io', (_, reset) => {
    const o = JSON.parse(JSON.stringify(IO));
    if (reset) Object.assign(IO, { w: 0, wb: 0, r: 0, rb: 0, by: {} });
    return o;
  });
  ipcMain.handle('img:ext', (_, s) => (typeof s === 'string' && s.startsWith('data:image/') ? ext(s) : s));
  // картинка по ссылке → файл (vttimg://i/<имя>); имя то же, что у картинки из данных (хеш base64)
  ipcMain.handle('img:url', async (_, url) => {
    const r = await fetchImg(url);
    if (r.err) return { err: r.err };
    const ref = ext(`"data:image/${r.kind};base64,${r.b64}"`).slice(1, -1);
    // совсем маленькая картинка остается внутри данных (как у extImages)
    return /^(vttimg:\/\/|data:image\/)/.test(ref) ? { ref } : { err: 'не удалось сохранить картинку' };
  });
  // вкладка в отдельном окне: то же приложение, открытое сразу на нужном месте
  // данные поменяло другое окно с тех пор, как это окно их видело? (окно перечитывает их, когда снова получает фокус)
  // перед ответом остальные окна дописывают отложенные сохранения (ждем подтверждения, не дольше 2 с)
  ipcMain.handle('data:stale', async e => {
    const id = e.sender.id;
    await Promise.all([...appWins].filter(w => !w.isDestroyed() && w.webContents.id !== id).map(w => askFlush(w, 2000)));
    await charsIdle(5000);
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
    lib: LIB, // папка «Игроки» кампании игры — игрокам (main-lib.js, net-plib.js)
    readJSON,
    writeJSON,
    safeId,
    // запись из сети: окна приложения перечитают данные (тот же счетчик, что у своих записей)
    bump: () => dataVer++,
    openPlayerWindow,
    getPlayerWin: () => playerWin,
  });
  app.on('before-quit', () => NET && NET.stop());
  ipcMain.handle('app:dataDir', () => (DDIR.state.mode === 'portable' ? DDIR.state.base : DATA));
  ipcMain.handle('app:fonts', () => fontFamilies());
  ipcMain.handle('app:openData', () => shell.openPath(DDIR.state.mode === 'portable' ? DDIR.state.base : DATA));
  // Обновление из приложения: последний выпуск на GitHub, скачивание со сверкой размера и SHA-256, запуск установщика — в main-update.js
  const $Update = {
    get appWins() {
      return appWins;
    },
    get askFlush() {
      return askFlush;
    },
  };
  makeUpdate($Update);
  // Библиотека иконок пользователя: userData/icons/<раздел>/, список в index.json (IPC ico:*) — в main-icons.js
  const $Icons = {
    get DATA() {
      return DATA;
    },
    get readJSON() {
      return readJSON;
    },
    get wfile() {
      return wfile;
    },
  };
  makeIcons($Icons);
  // Лор: импорт Markdown (Obsidian, Notion) и выгрузка архивом .zip (IPC lore:*) — в main-lore.js
  makeLoreIo({
    get IMGDIR() {
      return IMGDIR;
    },
    get TEST_SAVE() {
      return TEST_SAVE;
    },
    savePath,
    wfile,
    inl,
  });
  // Пакеты контента: папка хоумбрю и загрузка по ссылке (IPC hb:*) — в main-packs.js
  const $Packs = {
    get DATA() {
      return DATA;
    },
    get ROOT() {
      return ROOT;
    },
  };
  makePacks($Packs);

  createWindow();
  DDIR.noteLater({ dialog, BrowserWindow, readJSON, writeJSON, dir: () => DATA });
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
