// Режим окна приложения (решение автора 20.12.2026: «чтобы приложение можно было в полном экране и оконном без рамки открыть»):
//   normal — обычное окно Windows (рамка и заголовок системы);
//   frameless — окно без рамки: заголовка системы нет, шапка приложения сама — заголовок (перетаскивание, двойной щелчок —
//     развернуть), кнопки «Свернуть», «Развернуть», «Закрыть» рисует Windows поверх правого края шапки (titleBarOverlay:
//     прилипание к краям экрана, края для размера и раскладки Windows 11 работают как у обычного окна);
//   full — полный экран (Alt+Enter, F12 и F11 — туда и обратно; выход возвращает прежний режим, с рамкой или без).
// Файл DATA/window.json: { mode, full, main: { b, max }, player: { b, max } } — режим, полный экран, место и размер окна
// (обычный размер, даже если окно развернуто), развернуто ли. Место проверяется по экранам: окно с отключенного монитора
// встает на основной, слишком большое ужимается до рабочей области экрана.
// Рамку у готового окна Electron не меняет: при смене «с рамкой ↔ без рамки» окна открываются заново (вкладки, место
// и размер — прежние, отложенные сохранения дописываются до закрытия старого окна).
// Экран: app/win-frame.js (шапка как заголовок, место под кнопки Windows), выбор — «Настройки» → «Вид» → «Окно».
// VTT Workshop © Sardor Isakhodjaev
const path = require('path');
const { ipcMain, screen, BrowserWindow } = require('electron');

const MODES = ['normal', 'frameless', 'full'];
const DEF_W = 1320,
  DEF_H = 900;

// X — из main.js: { readJSON, writeJSON, DATA(), appWins(), createWindow(q, pos), collectTabs(win), askFlush(win, ms, why) }
module.exports = function makeWin(X) {
  const { readJSON, writeJSON } = X;
  const fromWC = wc => BrowserWindow.fromWebContents(wc),
    wins = () => BrowserWindow.getAllWindows().filter(w => !w.isDestroyed()),
    mainWins = () => [...X.appWins()].filter(w => !w.isDestroyed() && !w._child);
  let S = null;
  const file = () => path.join(X.DATA(), 'window.json');
  function load() {
    if (S) return S;
    let j = null;
    try {
      j = readJSON(file(), null);
    } catch (e) {
      j = null;
    }
    j = j && typeof j === 'object' ? j : {};
    S = {
      mode: j.mode === 'frameless' ? 'frameless' : 'normal',
      full: !!j.full,
      main: j.main && typeof j.main === 'object' ? j.main : {},
      player: j.player && typeof j.player === 'object' ? j.player : {},
    };
    // проверки: режим задается при запуске (VTT_WIN=frameless|full|normal) и не пишется в данные пользователя
    const env = process.env.VTT_WIN;
    if (env === 'frameless' || env === 'normal') ((S.mode = env), (S.full = false));
    if (env === 'full') S.full = true;
    return S;
  }
  let saveT = null;
  function save(now) {
    clearTimeout(saveT);
    const go = () => {
      try {
        writeJSON(file(), S);
      } catch (e) {
        /* не записалось — режим и место останутся до перезапуска */
      }
    };
    if (now) go();
    else saveT = setTimeout(go, 400);
  }
  const frameless = () => load().mode === 'frameless';
  const modeNow = () => (load().full ? 'full' : load().mode);

  // место окна: видно хотя бы 160×80 на каком-нибудь экране, иначе — посередине основного; не больше рабочей области
  function fit(b) {
    const ok = n => Number.isFinite(n);
    const prim = screen.getPrimaryDisplay().workArea;
    if (!b || !ok(b.x) || !ok(b.y) || !ok(b.width) || !ok(b.height)) b = null;
    let wa = prim;
    if (b) {
      const d = screen.getDisplayMatching(b);
      const vis = screen.getAllDisplays().some(x => {
        const a = x.workArea,
          w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
          h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        return w >= 160 && h >= 80;
      });
      if (!vis) b = { width: b.width, height: b.height };
      else wa = d.workArea;
    }
    const width = Math.max(900, Math.min(Math.round((b && b.width) || DEF_W), wa.width)),
      height = Math.max(600, Math.min(Math.round((b && b.height) || DEF_H), wa.height));
    if (b && ok(b.x)) {
      // окно ужато под экран или видно меньше половины — целиком на экран; иначе место прежнее (окно может стоять на
      // двух мониторах), только заголовок не уходит выше рабочей области: за него окно потом не ухватить
      const a = wa,
        vw = Math.min(a.x + a.width, b.x + width) - Math.max(a.x, b.x),
        vh = Math.min(a.y + a.height, b.y + height) - Math.max(a.y, b.y),
        whole = width < b.width || height < b.height || vw * vh < (width * height) / 2;
      const x = whole
          ? Math.min(Math.max(Math.round(b.x), a.x), a.x + a.width - width)
          : Math.min(Math.max(Math.round(b.x), a.x - width + 160), a.x + a.width - 160),
        y = whole
          ? Math.min(Math.max(Math.round(b.y), a.y), a.y + a.height - height)
          : Math.min(Math.max(Math.round(b.y), a.y), a.y + a.height - 80);
      return { x, y, width, height };
    }
    return { x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + (wa.height - height) / 2), width, height };
  }
  // цвета кнопок Windows в окне без рамки — до первой отрисовки страницы (потом их уточняет страница по своей теме)
  const overlay = (h = 40) => ({ color: '#00000000', symbolColor: '#c9d6df', height: h });

  // параметры нового окна: kind — 'main' (главное, место помнится), 'player' (стол игроков), 'child' (вкладка в окне)
  function opts(kind, pos) {
    load();
    const o = {};
    if (frameless() && kind !== 'player') {
      o.titleBarStyle = 'hidden';
      o.titleBarOverlay = overlay();
    }
    if (kind === 'main' || kind === 'player') {
      const r = S[kind] || {};
      if (r.b || kind === 'main') Object.assign(o, fit(r.b));
    }
    if (pos) Object.assign(o, { x: Math.round(pos.x), y: Math.round(pos.y) });
    o.show = false;
    return o;
  }
  // новое окно: свои параметры окна (base) + режим и место; x, y из base (окно, вынесенное из другого) — сильнее
  function make(kind, base) {
    const pos = base && Number.isFinite(base.x) ? { x: base.x, y: base.y } : null,
      win = new BrowserWindow({ ...base, ...opts(kind, pos) });
    track(win, kind);
    return win;
  }
  // после создания: развернуть, полный экран, запоминать место; показать, когда страница готова
  function track(win, kind) {
    load();
    win._wfKind = kind;
    // у окна игроков нет шапки — тянуть было бы не за что: рамка Windows у него всегда (полный экран — Alt+Enter, F12)
    win._wfFrameless = frameless() && kind !== 'player';
    const r = S[kind] || {};
    let shown = false;
    const show = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      if ((kind === 'main' || kind === 'player') && r.max) win.maximize();
      if (kind !== 'child' && S.full) win.setFullScreen(true);
      win.show();
    };
    win.once('ready-to-show', show);
    // страница долго грузится — окно все равно появляется
    setTimeout(show, 4000);
    const keep = () => {
      if (win.isDestroyed() || (kind !== 'main' && kind !== 'player')) return;
      if (win.isMinimized() || win.isFullScreen()) return;
      S[kind] = { b: win.getNormalBounds(), max: win.isMaximized() };
      save();
    };
    for (const ev of ['resize', 'move', 'maximize', 'unmaximize']) win.on(ev, keep);
    win.on('close', () => (keep(), save(true)));
    const st = () => send(win);
    for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur']) win.on(ev, st);
    // Alt+Enter, F12, F11 и кнопка Windows «Развернуть» в полном экране: помнится только полный экран главного окна
    win.on('enter-full-screen', () => kind === 'main' && !S.full && ((S.full = true), save(), sendAll()));
    win.on('leave-full-screen', () => kind === 'main' && S.full && ((S.full = false), save(), sendAll()));
  }
  const state = win => ({
    mode: modeNow(),
    frameless: !!(win && win._wfFrameless),
    full: !!(win && !win.isDestroyed() && win.isFullScreen()),
    max: !!(win && !win.isDestroyed() && win.isMaximized()),
    focus: !!(win && !win.isDestroyed() && win.isFocused()),
  });
  function send(win) {
    if (!win || win.isDestroyed()) return;
    try {
      win.webContents.send('win:state', state(win));
    } catch (e) {
      /* окно закрывается */
    }
  }
  const sendAll = () => wins().forEach(send);

  // сменить режим: полный экран — у всех окон приложения; рамка — окна открываются заново
  let busy = false;
  async function setMode(mode) {
    if (!MODES.includes(mode) || busy) return state(null);
    load();
    busy = true;
    try {
      if (mode === 'full') {
        S.full = true;
        save(true);
        for (const w of mainWins()) if (!w.isFullScreen()) w.setFullScreen(true);
        sendAll();
        return { mode: 'full' };
      }
      const frameChange = (mode === 'frameless') !== (S.mode === 'frameless');
      S.mode = mode;
      S.full = false;
      save(true);
      // выход из полного экрана — до того, как окна откроются заново: место берется уже обычное
      await Promise.all(
        wins()
          .filter(w => w.isFullScreen())
          .map(
            w =>
              new Promise(res => {
                const t = setTimeout(res, 1500);
                w.once('leave-full-screen', () => (clearTimeout(t), setTimeout(res, 150)));
                w.setFullScreen(false);
              })
          )
      );
      if (frameChange) await reopenAll();
      sendAll();
      return { mode, reopened: frameChange };
    } finally {
      busy = false;
    }
  }

  // окна заново (смена «с рамкой ↔ без рамки»): вкладки окна собираются, сохранения дописываются, новое окно встает
  // на место старого (развернуто — тоже), старое закрывается, когда новое готово. Окно игроков не трогается: рамка
  // Windows у него всегда
  async function reopenOne(old) {
    if (!old || old.isDestroyed()) return;
    const child = !!old._child,
      list = await X.collectTabs(old),
      b = old.getNormalBounds(),
      max = old.isMaximized(),
      foc = old.isFocused();
    await X.askFlush(old, 8000, 'close');
    if (old.isDestroyed()) return;
    const q = child && list.length ? { tab: JSON.stringify({ multi: list.map(t => t.snap) }) } : {};
    const nw = X.createWindow(q, { x: b.x, y: b.y });
    nw.setBounds(b);
    await new Promise(res => {
      const t = setTimeout(res, 6000);
      nw.once('ready-to-show', () => (clearTimeout(t), res()));
    });
    if (max && !nw.isMaximized()) nw.maximize();
    if (!old.isDestroyed()) old.destroy();
    if (foc && !nw.isDestroyed()) nw.focus();
  }
  async function reopenAll() {
    const L = [...X.appWins()].filter(w => !w.isDestroyed());
    // сначала окна-вкладки, главное — последним: его вкладки берутся из памяти страницы
    for (const w of L.sort((a, b) => Number(!!b._child) - Number(!!a._child))) await reopenOne(w);
  }

  ipcMain.on('win:init', e => {
    const w = fromWC(e.sender);
    e.returnValue = state(w);
  });
  ipcMain.handle('win:set', (_, mode) => setMode(String(mode)));
  ipcMain.handle('win:full', e => {
    const w = fromWC(e.sender);
    if (!w) return false;
    w.setFullScreen(!w.isFullScreen());
    return true;
  });
  // страница сообщает высоту своей шапки и цвет значков: кнопки Windows стоят ровно по ней
  ipcMain.on('win:overlay', (e, o) => {
    const w = fromWC(e.sender);
    if (!w || w.isDestroyed() || !w._wfFrameless || !o) return;
    const h = Math.max(28, Math.min(72, Math.round(Number(o.h) || 40))),
      sym = /^#[0-9a-f]{6}$/i.test(String(o.sym || '')) ? o.sym : '#c9d6df';
    const key = h + sym;
    if (w._wfOv === key) return;
    w._wfOv = key;
    try {
      w.setTitleBarOverlay({ color: '#00000000', symbolColor: sym, height: h });
    } catch (err) {
      /* у окна нет кнопок Windows поверх шапки */
    }
  });

  // Курсор над окном без рамки: пустое место шапки тянет окно, и движение мыши над ним Windows странице не отдает.
  // Пока шапка спрятана (страница просит win:watch), место курсора опрашивается здесь и уходит странице — только у окна
  // в фокусе и только рядом с шапкой (и один раз — когда курсор от нее ушел). null — курсор не над шапкой
  const NEAR = 240;
  ipcMain.on('win:watch', (e, on) => {
    const w = fromWC(e.sender);
    if (!w || w.isDestroyed()) return;
    clearInterval(w._wfWatch);
    w._wfWatch = null;
    if (!on || !w._wfFrameless) return;
    let key = '',
      place = '';
    const tick = () => {
      if (w.isDestroyed()) return clearInterval(w._wfWatch);
      if (w.isFullScreen()) return;
      const b = w.getContentBounds(),
        c = screen.getCursorScreenPoint(),
        x = c.x - b.x,
        y = c.y - b.y,
        at = [b.x, b.y, b.width].join(),
        moved = place && place !== at; // окно тянут: курсор едет вместе с ним
      place = at;
      if (moved) return;
      const near = w.isFocused() && x >= 0 && x < b.width && y >= 0 && y < Math.min(NEAR, b.height),
        z = w.webContents.getZoomFactor() || 1,
        k = near ? x + ',' + y : 'off';
      if (k === key) return;
      key = k;
      w.webContents.send('win:cursor', near ? { x: x / z, y: y / z } : null);
    };
    w._wfWatch = setInterval(tick, 60);
    if (!w._wfWatchEnd) {
      w._wfWatchEnd = true;
      w.on('closed', () => clearInterval(w._wfWatch));
      w.webContents.on('did-navigate', () => clearInterval(w._wfWatch));
    }
  });

  return { make, opts, track, setMode, frameless, mode: modeNow, state };
};
