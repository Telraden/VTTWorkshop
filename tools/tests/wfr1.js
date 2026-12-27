// Электрон: режим окна (main-win.js, app/win-frame.js) — обычное, без рамки, полный экран (решение автора 20.12.2026).
// Проверяется: окно без рамки (titleBarOverlay, шапка — заголовок: пустое место тянет, кнопки — нет; место под кнопки Windows),
// смена рамки открывает окно заново с теми же вкладками, местом и размером; полный экран (F11 и выбор), выход — в прежний
// режим; режим, место и размер — после перезапуска; место с отключенного монитора — на основной экран; окно игроков;
// выбор в «Настройках» и в Ctrl+K. Снимки — notes/win-frame/.
// Не проверяется: само перетаскивание мышью и края размера (их делает Windows) — только разметка областей.
// Запуск: node tools/tests/wfr1.js [папка сборки или исходников]
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const { _electron } = require('playwright');
const { elLaunch, ROOT } = require('./el-launch');
const SHOTS = path.join(ROOT, 'notes', 'win-frame');
fs.mkdirSync(SHOTS, { recursive: true });
const UD = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-test-wfr-'));
const W = ms => new Promise(r => setTimeout(r, ms));
const res = [],
  errs = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info);
};
const launch = () => _electron.launch(elLaunch(process.argv[2], {}, ['--dbg', '--user-data-dir=' + UD]));
const winInfo = app =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter(w => !w.isDestroyed())
      .map(w => ({ id: w.id, b: w.getBounds(), full: w.isFullScreen(), max: w.isMaximized(), vis: w.isVisible(), title: w.getTitle() }))
  );
async function page(app) {
  // окно, которое видно и не закрывается
  for (let i = 0; i < 40; i++) {
    const ws = app.windows().filter(p => !p.isClosed());
    if (ws.length) {
      const p = ws[ws.length - 1];
      try {
        await p.waitForLoadState('domcontentloaded');
        if (await p.evaluate(() => !!document.querySelector('.top'))) return p;
      } catch (e) {
        /* окно закрылось — следующее */
      }
    }
    await W(250);
  }
  throw new Error('нет окна');
}
const cls = p => p.evaluate(() => document.documentElement.className);
const region = (p, sel) =>
  p.evaluate(s => {
    const e = document.querySelector(s);
    return e ? getComputedStyle(e).getPropertyValue('-webkit-app-region') || getComputedStyle(e).appRegion || '' : null;
  }, sel);
(async () => {
  // ---------- 1. обычное окно ----------
  let app = await launch();
  let p = await page(app);
  p.on('pageerror', e => errs.push('PE ' + e.message));
  await W(2500);
  let wi = await winInfo(app);
  ok('обычное окно: одно, видно', wi.length === 1 && wi[0].vis, JSON.stringify(wi));
  ok('обычное окно: без классов окна без рамки', !/wf-hidden/.test(await cls(p)));
  ok('vttWin есть, режим normal', (await p.evaluate(() => window.vttWin && window.vttWin.mode())) === 'normal');
  // вторая вкладка: после смены рамки должна остаться
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'lore', title: 'Лор' }));
  await W(600);
  const tabs0 = await p.evaluate(() => VTT.Tabs.list().length);
  // место окна
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 120, y: 90, width: 1200, height: 780 }));
  await W(700);
  // ---------- 2. без рамки ----------
  await p.evaluate(() => void window.vttWin.set('frameless'));
  await W(3500);
  p = await page(app);
  p.on('pageerror', e => errs.push('PE2 ' + e.message));
  await W(1500);
  wi = await winInfo(app);
  ok('без рамки: окно открылось заново, одно', wi.length === 1, JSON.stringify(wi));
  ok(
    'без рамки: место и размер прежние',
    wi[0] && wi[0].b.x === 120 && wi[0].b.y === 90 && wi[0].b.width === 1200,
    JSON.stringify(wi[0] && wi[0].b)
  );
  ok('без рамки: класс wf-hidden', /wf-hidden/.test(await cls(p)));
  ok('без рамки: вкладки остались', (await p.evaluate(() => VTT.Tabs.list().length)) === tabs0, String(tabs0));
  const wco = await p.evaluate(() => ({
    r: parseInt(getComputedStyle(document.documentElement).getPropertyValue('--wco-r')) || 0,
    vis: !!(navigator.windowControlsOverlay && navigator.windowControlsOverlay.visible),
    pr: parseInt(getComputedStyle(document.querySelector('.top')).paddingRight),
  }));
  ok('без рамки: кнопки Windows поверх шапки, место под них', wco.vis && wco.r >= 90 && wco.pr >= wco.r, JSON.stringify(wco));
  ok('без рамки: шапка тянет окно', (await region(p, '.top')) === 'drag');
  ok('без рамки: кнопка «Меню» нажимается', (await region(p, '#menuBtn')) === 'no-drag');
  ok('без рамки: строка поиска в шапке — поле', (await region(p, '.top input')) !== 'drag');
  // кнопки шапки не уходят под кнопки Windows
  const under = await p.evaluate(() => {
    const r = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--wco-r')) || 0,
      lim = innerWidth - r;
    return [...document.querySelectorAll('.top button, .top input')]
      .filter(e => e.offsetParent && e.getBoundingClientRect().width)
      .filter(e => e.getBoundingClientRect().right > lim + 1 && e.getBoundingClientRect().top < 40)
      .map(e => e.id || e.className);
  });
  ok('без рамки: кнопки шапки не под кнопками Windows', !under.length, under.join(','));
  await p.screenshot({ path: path.join(SHOTS, 'frameless-home.png') });
  // меню поверх экрана закрывает шапку — перетаскивание выключено
  await p.evaluate(() => VTT.go && VTT.go('home'));
  await W(500);
  await p.click('#menuBtn');
  await W(900);
  ok('меню открыто кнопкой «Меню»', (await p.evaluate(() => document.querySelector('#menuBtn').getAttribute('aria-expanded'))) === 'true');
  const covered = await p.evaluate(() => {
    const el = document.elementFromPoint(innerWidth / 2, 20);
    return !!el && !document.querySelector('.top').contains(el);
  });
  ok('меню поверх экрана: шапка закрыта — перетаскивания нет', !covered || /wf-nodrag/.test(await cls(p)), 'закрыта: ' + covered);
  await p.screenshot({ path: path.join(SHOTS, 'frameless-menu.png') });
  await p.keyboard.press('Escape');
  await W(500);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await W(300);
  ok('меню закрыто: шапка снова тянет окно', !/wf-nodrag/.test(await cls(p)), await cls(p));
  // стол
  await p.evaluate(() => VTT.go('table'));
  await W(2000);
  // крестики окон (замечание автора 27.12.2026): не под кнопками Windows и не в области, за которую тянут окно
  const crosses = () =>
    p.evaluate(() => {
      const H = document.documentElement,
        right = parseInt(getComputedStyle(H).getPropertyValue('--wco-r')) || 0,
        h = parseInt(getComputedStyle(H).getPropertyValue('--wco-h')) || 0,
        top = document.querySelector('.top').getBoundingClientRect(),
        drag = !H.classList.contains('wf-nodrag'),
        bad = [];
      let n = 0;
      for (const el of document.querySelectorAll('button[aria-label^="Закрыть"]')) {
        const r = el.getBoundingClientRect();
        if (!r.width || el.closest('.top') || el.closest('[hidden]') || getComputedStyle(el).visibility === 'hidden') continue;
        n++;
        const who = (el.closest('[id]') || el).id || el.className;
        if (r.right > innerWidth - right && r.top < h) bad.push(who + ': под кнопками Windows');
        let cut = false;
        for (let a = el; a; a = a.parentElement) if (getComputedStyle(a).getPropertyValue('-webkit-app-region') === 'no-drag') cut = true;
        if (drag && !cut && r.top < top.bottom && r.left < top.right) bad.push(who + ': в области перетаскивания');
      }
      return { n, bad };
    });
  for (const [nm, f] of [
    ['«Что нового»', () => VTT.Welcome.whatsNew()],
    ['«Таблицы»', () => VTT.RTables.open()],
    ['экран ведущего', () => VTT.GmScreen.open()],
    ['меню', () => VTT.MainMenu.open()],
    ['высокое окно', () => VTT.Modal.open('<h2>Проверка</h2><div style="height:2000px"></div>', 'wide')],
  ]) {
    await p.evaluate(`(${f})()`).catch(e => ok('без рамки: ' + nm + ' открылось', false, e.message.slice(0, 120)));
    await W(1300);
    const c = await crosses();
    ok(`без рамки: ${nm} — крестик нажимается`, (c.n > 0 || nm === 'меню') && !c.bad.length, JSON.stringify(c));
    if (nm === 'экран ведущего') await p.evaluate(() => VTT.GmScreen.close());
    for (let i = 0; i < 3; i++) await p.keyboard.press('Escape');
    await W(400);
  }
  await p.screenshot({ path: path.join(SHOTS, 'frameless-table.png') });
  // настройки: ряд «Окно приложения»
  await p.evaluate(() => VTT.go('about'));
  await W(1500);
  const row = await p.evaluate(() => {
    const s = document.querySelector('select[data-qwin]');
    return s ? s.value : null;
  });
  ok('настройки: ряд «Окно приложения», выбрано «без рамки»', row === 'frameless', String(row));
  // ---------- 3. полный экран (F12 и Alt+Enter) ----------
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' })
  );
  await W(1500);
  wi = await winInfo(app);
  ok('F12: полный экран', wi[0] && wi[0].full);
  ok('F12: класс wf-full, без места под кнопки', /wf-full/.test(await cls(p)) && !/wf-hidden/.test(await cls(p)));
  ok('F12: режим full', (await p.evaluate(() => window.vttWin.mode())) === 'full');
  ok(
    'F11: ряд в настройках показывает полный экран',
    (await p.evaluate(() => document.querySelector('select[data-qwin]').value)) === 'full'
  );
  await p.evaluate(() => VTT.go('home'));
  await W(800);
  await p.screenshot({ path: path.join(SHOTS, 'full-home.png') });
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers: ['alt'] })
  );
  await W(1500);
  wi = await winInfo(app);
  ok('Alt+Enter: снова окно без рамки', wi.length === 1 && !wi[0].full && /wf-hidden/.test(await cls(p)));
  // ---------- 4. Ctrl+K предлагает режимы ----------
  await p.keyboard.press('Control+KeyK');
  await W(600);
  await p.keyboard.type('Окно:');
  await W(500);
  const jt = await p.evaluate(() => document.body.innerText);
  ok('Ctrl+K: «Окно: обычное окно» и «Окно: полный экран»', /Окно: обычное окно/.test(jt) && /Окно: полный экран/.test(jt));
  await p.keyboard.press('Escape');
  // ---------- 5. развернуть и перезапуск ----------
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize());
  await W(800);
  ok('развернуто: класс wf-max', /wf-max/.test(await cls(p)));
  await app.close();
  const saved = JSON.parse(fs.readFileSync(path.join(UD, 'window.json'), 'utf8'));
  ok(
    'window.json: режим, место, развернуто',
    saved.mode === 'frameless' && saved.main.max && saved.main.b.x === 120,
    JSON.stringify(saved)
  );
  app = await launch();
  p = await page(app);
  await W(2500);
  wi = await winInfo(app);
  ok('перезапуск: без рамки и развернуто', /wf-hidden/.test(await cls(p)) && wi[0].max, JSON.stringify(wi[0]));
  // окно игроков: шапки нет — рамка Windows остается, F12 — полный экран
  const pw = app.waitForEvent('window');
  await p.evaluate(() => api.tableOpenPlayer());
  const pp = await pw;
  await pp.waitForLoadState('domcontentloaded');
  await W(2500);
  ok('окно игроков: с рамкой Windows (шапки у него нет)', !/wf-hidden/.test(await pp.evaluate(() => document.documentElement.className)));
  await pp.screenshot({ path: path.join(SHOTS, 'frameless-player.png') });
  ok(
    'окно игроков: кнопок Windows поверх страницы нет',
    !(await pp.evaluate(() => !!(navigator.windowControlsOverlay && navigator.windowControlsOverlay.visible)))
  );
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find(x => /player=1/.test(x.webContents.getURL()));
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
  });
  await W(1500);
  ok(
    'окно игроков: F12 — полный экран',
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find(x => /player=1/.test(x.webContents.getURL()))
        .isFullScreen()
    )
  );
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find(x => /player=1/.test(x.webContents.getURL()))
      .close()
  );
  await W(800);
  // ---------- 6. полный экран из настроек и перезапуск ----------
  await p.evaluate(() => window.vttWin.set('full'));
  await W(1500);
  await app.close();
  app = await launch();
  p = await page(app);
  await W(2500);
  wi = await winInfo(app);
  ok('перезапуск: полный экран остался', wi[0] && wi[0].full, JSON.stringify(wi[0]));
  // ---------- 7. обычное окно и место с отключенного монитора ----------
  await p.evaluate(() => void window.vttWin.set('normal'));
  await W(3500);
  p = await page(app);
  await W(1000);
  wi = await winInfo(app);
  ok(
    'обычное окно: рамка вернулась, не полный экран',
    !/wf-hidden|wf-full/.test(await cls(p)) && wi.length === 1 && !wi[0].full,
    JSON.stringify(wi)
  );
  // окно-вкладка (вкладка, вынесенная в окно): при смене рамки открывается заново со своими вкладками
  const cw = app.waitForEvent('window');
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'chron', title: 'Хроника' }));
  await W(500);
  await p.evaluate(() => VTT.Tabs.detach(VTT.Tabs.list()[VTT.Tabs.list().length - 1].id));
  await cw;
  await W(3000);
  ok('вынесенная вкладка: два окна', (await winInfo(app)).length === 2);
  await p.evaluate(() => void window.vttWin.set('frameless'));
  await W(6000);
  const urls = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map(w => decodeURIComponent(w.webContents.getURL()))
  );
  ok(
    'вынесенная вкладка: после смены рамки снова два окна, во втором — «Хроника»',
    urls.length === 2 && urls.some(u => /tab=.*chron/.test(u)),
    urls.join(' | ')
  );
  const kids = app.windows().filter(x => !x.isClosed() && /tab=/.test(x.url()));
  if (kids[0]) {
    await kids[0].waitForLoadState('domcontentloaded');
    await W(1500);
    ok('вынесенная вкладка: окно без рамки', /wf-hidden/.test(await kids[0].evaluate(() => document.documentElement.className)));
  }
  p = await page(app);
  await p.evaluate(() => void window.vttWin.set('normal'));
  await W(6000);
  await app.close();
  const j = JSON.parse(fs.readFileSync(path.join(UD, 'window.json'), 'utf8'));
  j.main = { b: { x: -30000, y: -30000, width: 99999, height: 99999 }, max: false };
  fs.writeFileSync(path.join(UD, 'window.json'), JSON.stringify(j));
  app = await launch();
  p = await page(app);
  await W(2000);
  wi = await winInfo(app);
  const wa = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const b = wi[0].b;
  ok(
    'место с отключенного монитора: окно на основном экране и не больше его',
    b.x >= wa.x - 10 && b.y >= wa.y - 10 && b.x + b.width <= wa.x + wa.width + 10 && b.y + b.height <= wa.y + wa.height + 10,
    JSON.stringify({ b, wa })
  );
  // инструменты разработчика — Ctrl+Shift+I, а не F12
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'I', modifiers: ['control', 'shift'] })
  );
  await W(1500);
  ok(
    'Ctrl+Shift+I: инструменты разработчика',
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened())
  );
  await app.close();
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  const n = res.filter(Boolean).length;
  console.log(`\nwfr1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
