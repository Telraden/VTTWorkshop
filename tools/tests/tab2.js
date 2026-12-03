// Вкладки 0.040a: действия приложения («Открыть лист» со стола, лор и хроника со стола, окно → вкладка) открывают вкладку в фоне, а не переключают
// экран и не открывают окно; сообщение «Открыто во вкладке «…»» с кнопкой «Перейти»; настройка «Открывать вкладки в фоне»; Ctrl+Shift+щелчок
// открывает и переходит; окно приложения (qwin) → вкладка в фоне. Возврат отдельного окна Electron на панель — проверка el-dock.js.
// Запуск (нужен сервер на 8765): node tools/tests/tab2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  const popups = [];
  p.context().on('page', pg => popups.push(pg.url()));
  p.setDefaultTimeout(6000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const view = () => p.evaluate(() => VTT.state.view);
  const titles = () => p.$$eval('#tabs .tab-b', l => l.map(x => x.textContent));
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  ok('стол открыт, вкладка одна', (await view()) === 'table' && (await titles()).length === 1);
  // 1. API: вкладка в фоне
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'lore', title: 'Лор' }));
  await W(500);
  ok(
    'openBg: вкладка добавлена, экран остался столом',
    (await view()) === 'table' && (await titles()).length === 2,
    JSON.stringify(await titles())
  );
  const t = await p.textContent('#toast');
  ok(
    'сообщение «Открыто во вкладке «Лор»» и кнопка «Перейти»',
    /Открыто во вкладке «Лор»/.test(t) && !!(await p.$('#toast [data-tabgoto]')),
    t
  );
  // 2. повтор — без дубля
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'lore', title: 'Лор' }));
  await W(400);
  ok('тот же экран не дублируется: «Уже открыто»', (await titles()).length === 2 && /Уже открыто/.test(await p.textContent('#toast')));
  // 3. «Перейти»
  await p.click('#toast [data-tabgoto]');
  await W(900);
  ok('«Перейти» открывает вкладку', (await view()) === 'lore');
  await p.evaluate(() => VTT.go('table'));
  await W(900);
  // 4. настройка выключена — как прежде, переключает
  await p.evaluate(() => VTT.Qol.set && VTT.Qol.set('bgTabs', false));
  const off = await p.evaluate(() => VTT.Qol.get('bgTabs'));
  await p.evaluate(() => VTT.Tabs.openBg({ view: 'chron', title: 'Хроника' }));
  await W(900);
  ok(
    'настройка «Открывать вкладки в фоне» выключена — вкладка открывается и переходит',
    off === false && (await view()) === 'chron',
    String(off)
  );
  await p.evaluate(() => VTT.Qol.set && VTT.Qol.set('bgTabs', true));
  await p.evaluate(() => VTT.go('table'));
  await W(900);
  // 5. Ctrl+Shift+щелчок — открыть и перейти
  await p.evaluate(() => {
    const bt = document.createElement('button');
    bt.id = 'tabsT';
    bt.textContent = 'x';
    document.body.append(bt);
    bt.addEventListener('click', () => VTT.Tabs.openBg({ view: 'maps', title: 'Картограф' }));
  });
  await p.click('#tabsT', { modifiers: ['Control', 'Shift'] });
  await W(1000);
  ok('Ctrl+Shift+щелчок открывает и переходит', (await view()) === 'maps');
  await p.evaluate(() => VTT.go('table'));
  await W(900);
  // 6. лист со стола: окно поверх (qwin) → «Открыть лист вкладкой» остается на столе
  await p.evaluate(async () => {
    const c = {
      id: 'tab2-c',
      name: 'Вкладочный',
      system: 'gurps4',
      data: { total: 150, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] },
    };
    await api.charSave(c);
    await VTT.Quick.win('tab2-c');
  });
  await W(900);
  const before = (await titles()).length;
  const btn = await p.$('[data-qwopen="tab"]');
  ok('в окне персонажа есть «Открыть лист вкладкой»', !!btn);
  if (btn) {
    await btn.click();
    await W(1200);
    ok(
      'лист открыт вкладкой в фоне: вид остался «стол»',
      (await view()) === 'table' && (await titles()).length === before + 1,
      JSON.stringify(await titles())
    );
    ok(
      'вкладка называется по персонажу',
      (await titles()).some(x => /Вкладочный/.test(x))
    );
  }
  // 7. окно → вкладка (win-dock): тоже в фоне
  await p.evaluate(async () => {
    await VTT.Quick.win('tab2-c');
  });
  await W(600);
  const n2 = (await titles()).length;
  const dock = await p.$('[data-wdtab]');
  if (dock) {
    await dock.click();
    await W(900);
    ok('кнопка «Сделать вкладкой» у окна: вид остался «стол»', (await view()) === 'table', await view());
  }
  // 8. ничего не открывалось окнами браузера
  ok('отдельные окна не открывались', popups.length === 0, popups.join(','));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`tab2: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
