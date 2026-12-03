// Электрон: отдельное окно приложения (вкладка, вынесенная в окно) возвращается на панель вкладок главного окна.
// Что проверяется по-настоящему: оболочка (main.js) считает попадание курсора в прямоугольник панели вкладок по данным окна (tabs:rect), шлет подсветку
// (tabs:hot), собирает вкладки окна (tabs:collect), дописывает сохранения, шлет вкладки в главное окно (tabs:dock) и закрывает окно.
// Что НЕ проверяется: само перетаскивание окна мышью в ОС (автоматикой оно не воспроизводится). Вместо него — режим --dbg: подмена курсора и вызов тех
// же событий окна `move` и `moved`, которые Electron шлет при перетаскивании (win:dbg).
// Запуск: node tools/tests/el-dock.js [папка сборки или исходников]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--dbg']));
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const p = await app.firstWindow();
  p.on('pageerror', e => errs.push('PE ' + e.message));
  const W = ms => new Promise(r => setTimeout(r, ms));
  await W(3000);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const wins = () => app.windows().length;
  ok('одно окно', wins() === 1);
  // 1. открытие со стола не плодит окон
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'lore', title: 'Лор' }));
  await W(800);
  ok('openBg открыл вкладку, а не окно', wins() === 1 && (await p.evaluate(() => VTT.state.view)) === 'table');
  await p.evaluate(() => VTT.Tabs.close(VTT.Tabs.list()[1].id));
  await W(500);
  // 2. вынести вкладку в окно («Открыть в новом окне»)
  const cw = app.waitForEvent('window');
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'chron', title: 'Хроника' }));
  await W(500);
  await p.evaluate(() => VTT.Tabs.detach(VTT.Tabs.list()[1].id));
  const c = await cw;
  c.on('pageerror', e => errs.push('CPE ' + e.message));
  await c.waitForLoadState('domcontentloaded');
  await W(3000);
  ok('вкладка вынесена в отдельное окно', wins() === 2);
  const titlesMain = () => p.$$eval('#tabs .tab-b', l => l.map(x => x.textContent));
  const before = await titlesMain();
  const info = await p.evaluate(() => api.winDbg({}));
  const main = info.find(x => !x.child),
    child = info.find(x => x.child);
  ok('оболочка знает панель вкладок главного окна', !!main && !!main.rect && main.rect.w > 200, JSON.stringify(main && main.rect));
  ok('и окна-потомка', !!child && !!child.rect);
  // 3. курсор далеко от панели: окно не возвращается
  await p.evaluate(o => api.winDbg(o), { cursor: { x: main.b.x - 3000, y: main.b.y - 3000 }, move: 'move' });
  await p.evaluate(() => api.winDbg({ move: 'moved' }));
  await W(1500);
  ok('отпущено мимо панели — окно остается', wins() === 2);
  // 4. курсор над панелью: подсветка, затем возврат
  const cur = { x: main.b.x + main.rect.x + Math.round(main.rect.w / 2), y: main.b.y + main.rect.y + Math.round(main.rect.h / 2) };
  await p.evaluate(o => api.winDbg(o), { cursor: cur, move: 'move' });
  await W(400);
  const hot = await p.evaluate(() => document.querySelector('#tabs').classList.contains('wd-hot'));
  ok('над панелью вкладок она подсвечена', hot);
  await p.evaluate(() => api.winDbg({ move: 'moved' }));
  await W(4500);
  ok('окно закрылось', wins() === 1, String(wins()));
  const after = await titlesMain();
  ok('вкладка окна пришла в главное окно', after.length === before.length + 1 && after.some(x => /Хроника/.test(x)), JSON.stringify(after));
  ok('подсветка снята', !(await p.evaluate(() => document.querySelector('#tabs').classList.contains('wd-hot'))));
  await p.evaluate(() => api.winDbg({ cursor: null }));
  ok('без ошибок страниц', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`el-dock: ${good} из ${res.length}`);
  await app.close();
  process.exit(good === res.length ? 0 : 1);
})();
