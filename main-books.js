const { BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
// Книги правил пользователя (PDF): выбор файла и папки, статьи из книги (book-text.js), окно книги (IPC book:*)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из main.js (tools/split-inner-cjs.js): X — доступ к переменным исходного модуля.
const TEXT_MAX = 128 * 1048576;
function makeBooks(X) {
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
      path.join(X.DATA, 'book-text'),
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
      icon: path.join(X.ROOT, 'app', 'assets', 'brand', 'app-icon-256.png'),
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true },
    });
    BOOKW.set(key, w);
    w.on('closed', () => BOOKW.get(key) === w && BOOKW.delete(key));
    // заголовок окна — имя файла и страница (просмотрщик подставил бы свой)
    w.on('page-title-updated', ev => ev.preventDefault());
    // ссылки из книги открываются в браузере, окно книги со своего файла не уходит
    w.webContents.setWindowOpenHandler(({ url: u }) => {
      X.openExt(u);
      return { action: 'deny' };
    });
    w.webContents.on('will-navigate', (ev, u) => {
      if (/^file:/i.test(u) && u.split(/[?#]/)[0] === url.split(/[?#]/)[0]) return;
      ev.preventDefault();
      X.openExt(u);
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
    // предел размера до чтения (аудит 5, п. 14): файл в несколько ГБ не читается в память целиком.
    // 128 МБ — с запасом над нашими файлами: персонажи и сцены — доли МБ, автокопии — около 8 МБ, а самая большая карта
    // (Кабестан, kabestan-full.png, 71 МБ) даже вписанной в JSON картинкой base64 — около 95 МБ (проверка au5file)
    const p = r.filePaths[0],
      size = fs.statSync(p).size;
    if (size > TEXT_MAX)
      throw new Error(`Файл слишком большой: ${Math.round(size / 1048576)} МБ, можно не больше ${TEXT_MAX / 1048576} МБ`);
    return { name: path.basename(p), text: fs.readFileSync(p, 'utf8').replace(/^\ufeff/, '') };
  });
  return {};
}
module.exports = { makeBooks };
