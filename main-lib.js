// VTT Workshop — папки файлов кампаний (решения автора 20.12.2026: «папки по логике: кампания → токены, карты, арты»,
// «игроки оттуда себе могут иконки/токены подтягивать (своя папка)», «в нее бросать как на Foundry»,
// «открытие папки надо внутренним интерфейсом»).
// © Sardor Isakhodjaev. Все права защищены.
//
// Корень — data рядом с программой (main-datadir.js; без нее — «Файлы» в папке данных):
//   Кампании\<имя кампании>\Токены|Карты|Арты|Игроки\   — папка кампании узнается по записке .кампания.json (id),
//                                                       переименование кампании папку не трогает;
//   Общее\Токены|Карты|Арты\                           — для всех кампаний.
// Файлы кладутся в папки проводником, программа читает папку при каждом открытии и по «Обновить» (без импорта).
// Выбор картинки (api.imgPick) открывает окно папок внутри программы (app/lib-win.js), «С компьютера…» — окно Windows.
// Выбранный файл становится обычной картинкой данных (vttimg://, копия по хешу): токен не пропадет, если файл
// потом убрать из папки, и уйдет игрокам по сети как всякая картинка.
// Игроку по сети ведущий отдает только папку «Игроки» кампании игры (net-main.js /plib, пути — safe() ниже).
const path = require('path');
const fs = require('fs');

const CAMP_DIRS = ['Токены', 'Карты', 'Арты', 'Игроки'],
  COMMON_DIRS = ['Токены', 'Карты', 'Арты'],
  IMG_EXT = /\.(png|jpe?g|webp|gif)$/i,
  CMARK = '.кампания.json';
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const safeName = n =>
  String(n || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 80) || 'Без названия';

// путь внутри корня: относительный, без «..», без диска, без ссылок наружу; иначе null
function safe(root, rel) {
  const r = String(rel || '').replace(/\\/g, '/');
  if (/^[a-z]:|^\/|^\/\/|\0/i.test(r)) return null;
  const parts = r.split('/').filter(Boolean);
  if (parts.some(p => p === '..' || p === '.')) return null;
  const base = path.resolve(root),
    p = path.resolve(base, ...parts);
  if (p !== base && !p.toLowerCase().startsWith(base.toLowerCase() + path.sep)) return null;
  try {
    // ссылка (junction, symlink) внутри папки не должна вести наружу
    if (fs.existsSync(p)) {
      const real = fs.realpathSync(p),
        rb = fs.realpathSync(base);
      if (real !== rb && !real.toLowerCase().startsWith(rb.toLowerCase() + path.sep)) return null;
    }
  } catch (e) {
    return null;
  }
  return p;
}

function makeLib({ root }) {
  const R = () => root();
  const campsDir = () => path.join(R(), 'Кампании'),
    commonDir = () => path.join(R(), 'Общее');
  const mk = d => fs.mkdirSync(d, { recursive: true });
  const readJ = p => {
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      return null;
    }
  };
  // папка кампании по id; нет — создается по имени (занято другой кампанией — «Имя (2)»)
  const cache = new Map();
  function campDir(id, name, make = true) {
    id = String(id || '');
    if (!id) return null;
    const c = cache.get(id);
    if (c && fs.existsSync(path.join(c, CMARK))) return c;
    const base = campsDir();
    let found = null;
    try {
      for (const d of fs.readdirSync(base, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        const m = readJ(path.join(base, d.name, CMARK));
        if (m && m.id === id) {
          found = path.join(base, d.name);
          break;
        }
      }
    } catch (e) {
      /* папки «Кампании» еще нет */
    }
    if (!found && make) {
      mk(base);
      const nm = safeName(name);
      let n = 1,
        p = path.join(base, nm);
      while (fs.existsSync(p)) p = path.join(base, nm + ' (' + ++n + ')');
      mk(p);
      fs.writeFileSync(path.join(p, CMARK), JSON.stringify({ id, name: String(name || '') }, null, 1));
      found = p;
    }
    if (found) {
      for (const s of CAMP_DIRS) mk(path.join(found, s));
      cache.set(id, found);
    }
    return found;
  }
  function commonRoot() {
    const d = commonDir();
    for (const s of COMMON_DIRS) mk(path.join(d, s));
    return d;
  }
  // ключ папки: 'common' или 'c:<id>'
  function rootOf(key, camps) {
    if (key === 'common') return commonRoot();
    const m = /^c:(.+)$/.exec(String(key || ''));
    if (!m) return null;
    const c = (camps || []).find(x => x && x.id === m[1]);
    return campDir(m[1], c ? c.name : m[1]);
  }
  // содержимое папки: вложенные папки и картинки (свежий взгляд на диск при каждом вызове)
  function list(dir) {
    const out = { dirs: [], files: [] };
    if (!dir) return out;
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return out;
    }
    for (const d of names) {
      if (d.name.startsWith('.')) continue;
      if (d.isDirectory()) out.dirs.push(d.name);
      else if (d.isFile() && IMG_EXT.test(d.name)) {
        let st = null;
        try {
          st = fs.statSync(path.join(dir, d.name));
        } catch (e) {
          continue;
        }
        out.files.push({ name: d.name, size: st.size, t: Math.round(st.mtimeMs) });
      }
    }
    const cmp = (a, b) => a.localeCompare(b, 'ru', { numeric: true });
    out.dirs.sort(cmp);
    out.files.sort((a, b) => cmp(a.name, b.name));
    return out;
  }
  // файл картинки: data:URL
  function dataUrl(p) {
    const e = path.extname(p).slice(1).toLowerCase(),
      t = e === 'jpg' ? 'jpeg' : e;
    if (!MIME[e]) return null;
    const st = fs.statSync(p);
    if (st.size > 60 * 1024 * 1024) return null;
    return `data:image/${t};base64,` + fs.readFileSync(p).toString('base64');
  }
  const LIB = { campDir, commonRoot, rootOf, list, dataUrl, safe, MIME, IMG_EXT, CAMP_DIRS, COMMON_DIRS };

  // превью в окне выбора: vttlib://x/?k=<папка>&p=<путь> — только картинки внутри папок кампаний и «Общего»;
  // k=net — файл из папки «Игроки» ведущего (игрок по сети)
  LIB.mountProto = ({ protocol, session, net }) => {
    const handler = async req => {
      try {
        const u = new URL(req.url),
          key = u.searchParams.get('k') || '',
          rel = u.searchParams.get('p') || '',
          e = path.extname(rel).slice(1).toLowerCase();
        if (!MIME[e]) return new Response('', { status: 404 });
        let b = null;
        const N = net();
        if (key === 'net') b = N && N.plib ? await N.plib('file', rel) : null;
        else {
          const r = key === 'common' ? commonRoot() : /^c:/.test(key) ? campDir(key.slice(2), '', false) : null,
            p = r && safe(r, rel);
          if (p && fs.existsSync(p)) b = fs.readFileSync(p);
        }
        if (!b) return new Response('', { status: 404 });
        return new Response(b, { headers: { 'content-type': MIME[e], 'cache-control': 'no-cache' } });
      } catch (err) {
        return new Response('', { status: 404 });
      }
    };
    protocol.handle('vttlib', handler);
    session.fromPartition('player').protocol.handle('vttlib', handler);
  };

  // выбор картинки (img:pick) и папки файлов (lib:*). o.ref — большая картинка (карта сцены, занавес) сразу файлом:
  // в ответе ссылка vttimg://, а не десятки МБ base64. Окно, где загружен app/lib-win.js (прислало lib:ready),
  // выбирает в своем окне папок; «С компьютера…» и окна без него — окно Windows
  LIB.mountIpc = ({ ipcMain, dialog, BrowserWindow, extImg, net }) => {
    const ready = new Set(),
      wait = new Map();
    let n = 0;
    ipcMain.on('lib:ready', e => {
      const wc = e.sender;
      ready.add(wc.id);
      wc.once('destroyed', () => ready.delete(wc.id));
    });
    ipcMain.on('lib:picked', (e, m) => {
      const f = m && wait.get(m.id);
      if (f && f.wc === e.sender.id) {
        wait.delete(m.id);
        f.res(m.r);
      }
    });
    const ask = (wc, o) =>
      new Promise(res => {
        const id = ++n;
        wait.set(id, { res, wc: wc.id });
        wc.once('destroyed', () => wait.has(id) && (wait.delete(id), res(null)));
        wc.send('lib:pick', { id, o: { ref: !!(o && o.ref), title: o && o.title ? String(o.title).slice(0, 80) : '' } });
      });
    const sysPick = async (e, o) => {
      const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
        filters: [{ name: 'Изображение', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
        properties: ['openFile'],
      });
      if (r.canceled || !r.filePaths[0]) return null;
      const p = r.filePaths[0],
        ext = path.extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg');
      const d = `data:image/${ext};base64,` + fs.readFileSync(p).toString('base64');
      return o && o.ref ? extImg(d) : d;
    };
    // camps — [{ id, name }] кампаний (имя — для новой папки)
    const campsOk = c => (Array.isArray(c) ? c.filter(x => x && typeof x.id === 'string').slice(0, 200) : []);
    const dirOf = (key, rel, camps) => {
      const r = rootOf(key, campsOk(camps));
      return r ? safe(r, rel) : null;
    };
    const take = (key, rel, o, camps) => {
      const p = dirOf(key, rel, camps);
      if (!p || !IMG_EXT.test(p) || !fs.existsSync(p)) return null;
      const d = dataUrl(p);
      if (!d) return null;
      return o && o.ref ? extImg(d) : d;
    };
    ipcMain.handle('img:pick', async (e, o) => {
      if (!ready.has(e.sender.id)) return sysPick(e, o);
      const r = await ask(e.sender, o);
      if (r && r.sys) return sysPick(e, o);
      if (r && typeof r.d === 'string' && r.d.startsWith('data:image/')) return o && o.ref ? extImg(r.d) : r.d; // из папки ведущего
      if (r && r.key) return take(r.key, r.rel, o, r.camps);
      return null;
    });
    ipcMain.handle('lib:roots', (_, camps) => {
      const roots = campsOk(camps)
        .map(c => ({ key: 'c:' + c.id, name: c.name, dir: campDir(c.id, c.name) }))
        .filter(x => x.dir);
      roots.push({ key: 'common', name: 'Общее', dir: commonRoot() });
      const N = net();
      return { base: R(), roots, net: !!(N && N.libClient && N.libClient()) };
    });
    ipcMain.handle('lib:list', async (_, key, rel, camps) => {
      if (key === 'net') {
        const N = net(),
          b = N && N.plib ? await N.plib('list', rel) : null;
        try {
          return b ? JSON.parse(b.toString('utf8')) : { err: 'Папка ведущего недоступна: нет связи или нет такой папки.' };
        } catch (e) {
          return { err: 'Папка ведущего недоступна.' };
        }
      }
      const p = dirOf(key, rel, camps);
      if (!p) return { err: 'Нет такой папки.' };
      return { ...list(p), dir: p };
    });
    ipcMain.handle('lib:take', async (_, key, rel, o, camps) => {
      if (key === 'net') {
        const N = net(),
          b = N && N.plib ? await N.plib('file', rel) : null,
          e = path.extname(String(rel)).slice(1).toLowerCase();
        if (!b || !b.length || !MIME[e]) return null;
        const d = `data:image/${e === 'jpg' ? 'jpeg' : e};base64,` + b.toString('base64');
        return o && o.ref ? extImg(d) : d;
      }
      return take(key, rel, o, camps);
    });
    ipcMain.handle('lib:mkdir', (_, key, rel, name, camps) => {
      const p = dirOf(key, rel, camps),
        nm = safeName(name);
      if (!p || !nm) return false;
      try {
        fs.mkdirSync(path.join(p, nm), { recursive: true });
        return true;
      } catch (e) {
        return false;
      }
    });
  };
  return LIB;
}

module.exports = { makeLib, safe, safeName, IMG_EXT, MIME };
