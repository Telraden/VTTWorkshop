// hq1: строка поиска в шапке «Поиск по правилам и справочнику… Ctrl+Q» (app-menu.js, 14.12.2026): Enter, лупа и Ctrl+Q
// открывают компендиум с набранным текстом, строка очищается; в обоих видах меню; кнопки экрана в шапке важнее
// (на листе строка сжимается до лупы, шапка не выше прежнего); на 390 — лупа; в «Старом интерфейсе» строки нет.
// Запуск (нужен сервер на 8765): node tools/tests/hq1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 300)));
  };
  const errs = [];
  const page = async w => {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1300);
    return p;
  };
  const compQ = p => p.evaluate(() => (document.querySelector('#mdl .cp-q') || {}).value);
  const closeMdl = async p => {
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
  };
  const p = await page(1440);
  for (const mode of ['tab', 'bar']) {
    await p.evaluate(m => VTT.Qol.set('uiMode', m), mode);
    await p.waitForTimeout(600);
    const vis = await p.isVisible('#hdrQ');
    ok(`${mode}: строка поиска в шапке видна, лупа внутри`, vis && (await p.$('#hdrSearch #compBtn')));
    if (!vis) continue;
    await p.fill('#hdrQ', 'Палаш');
    await p.press('#hdrQ', 'Enter');
    await p.waitForSelector('#mdl .cp-q', { timeout: 4000 }).catch(() => null);
    ok(`${mode}: Enter — компендиум с набранным текстом`, (await compQ(p)) === 'Палаш', await compQ(p));
    ok(`${mode}: строка после этого пустая`, (await p.inputValue('#hdrQ')) === '');
    await closeMdl(p);
  }
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  await p.waitForTimeout(500);
  await p.fill('#hdrQ', 'Щит');
  await p.keyboard.press('Control+q');
  await p.waitForSelector('#mdl .cp-q', { timeout: 4000 }).catch(() => null);
  ok('Ctrl+Q в строке — компендиум с ее текстом', (await compQ(p)) === 'Щит', await compQ(p));
  await closeMdl(p);
  await p.fill('#hdrQ', 'Меч');
  await p.click('#compBtn');
  await p.waitForSelector('#mdl .cp-q', { timeout: 4000 }).catch(() => null);
  ok('лупа — компендиум с текстом строки', (await compQ(p)) === 'Меч', await compQ(p));
  await closeMdl(p);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Control+q');
  await p.waitForSelector('#mdl .cp-q', { timeout: 4000 }).catch(() => null);
  ok('Ctrl+Q с пустой строкой — компендиум без текста', (await compQ(p)) === '');
  await closeMdl(p);
  // в строке поиска буквы печатаются: горячие клавиши персонажа (I…) и Tab-меню не срабатывают
  await p.click('#hdrQ');
  await p.keyboard.type('ikj');
  ok('в строке буквы I K J печатаются', (await p.inputValue('#hdrQ')) === 'ikj' && (await p.evaluate(() => VTT.state.view)) === 'home');
  await p.fill('#hdrQ', '');
  // полная подпись помещается
  const ph = await p.$eval('#hdrQ', i => [i.placeholder, i.scrollWidth <= i.clientWidth + 1, i.getBoundingClientRect().width]);
  ok('1440: подпись «Поиск по правилам и справочнику…» целиком', ph[0] === 'Поиск по правилам и справочнику…', JSON.stringify(ph));
  // лист: кнопки экрана в шапке не сжимаются из-за строки
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(2200);
  const sh = await p.evaluate(async () => {
    const t = document.querySelector('.top'),
      q = document.querySelector('#hdrSearch'),
      cb = document.querySelector('#compBtn'),
      h1 = t.getBoundingClientRect().height;
    q.after(cb);
    q.hidden = true;
    const h0 = t.getBoundingClientRect().height;
    q.hidden = false;
    q.append(cb);
    return { h1, h0 };
  });
  ok('лист: шапка не выше, чем без строки поиска', sh.h1 <= sh.h0 + 0.5, JSON.stringify(sh));
  // 390: строки нет; в виде «А» — лупа в шапке, в виде «Б» — «Компендиум» в нижней панели
  const m = await page(390);
  ok('390 tab: строки нет, лупа видна', !(await m.isVisible('#hdrQ')) && (await m.isVisible('#compBtn')));
  await m.click('#compBtn');
  await m.waitForSelector('#mdl .cp-q', { timeout: 4000 }).catch(() => null);
  ok('390: лупа открывает компендиум', !!(await m.$('#mdl .cp-q')));
  await closeMdl(m);
  await m.evaluate(() => VTT.Qol.set('uiMode', 'bar'));
  await m.waitForTimeout(600);
  ok(
    '390 bar: строки нет, «Компендиум» в нижней панели',
    !(await m.isVisible('#hdrQ')) && (await m.isVisible('#mnuBnav [data-mnubar="comp"]'))
  );
  // «Старый интерфейс» — прежняя кнопка
  await p.evaluate(() => VTT.Qol.set('oldUi', true));
  await p.waitForTimeout(700);
  ok(
    '«Старый интерфейс»: строки нет, лупа отдельной кнопкой',
    !(await p.isVisible('#hdrQ')) && (await p.isVisible('#compBtn')) && !(await p.$('#hdrSearch #compBtn'))
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nhq1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
