// el-icd — подсказки значков шапки в живом приложении Electron (замечание автора 15.12.2026: «при наведении спустя
// секунды 2 можно и название кнопки показать»). Новый персонаж GURPS, вкладка «Лист»: у каждой кнопки экрана и шапки
// с data-tip через 0,6 с подсказки еще нет, через 2,3 с — есть и с тем же текстом; в узком окне (500 px) — то же у
// значков вкладок. Запуск: node tools/tests/el-icd.js [папка сборки] (без папки — из исходников).
// VTT Workshop © Sardor Isakhodjaev
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
let pass = 0,
  fail = 0;
const ok = (n, c, d) => {
  if (c) pass++;
  else fail++;
  console.log((c ? 'OK   ' : 'FAIL ') + n + (c || d === undefined ? '' : ' — ' + d));
};
async function tips(p, sel, lab) {
  const n = await p.$$eval(
    sel,
    L => L.filter(x => x.offsetWidth > 0 && !x.disabled && getComputedStyle(x).pointerEvents !== 'none' && x.dataset.tip).length
  );
  const bad = [];
  let done = 0;
  for (const b of await p.$$(sel)) {
    const want = await b.evaluate(x =>
      // недоступная сейчас кнопка («Вперед» без истории) не ловит указатель — ее не наводим
      x.offsetWidth > 0 && !x.disabled && getComputedStyle(x).pointerEvents !== 'none' ? x.dataset.tip || '' : ''
    );
    if (!want) continue;
    await p.mouse.move(3, 400);
    await p.waitForTimeout(100);
    try {
      await b.hover({ timeout: 3000 });
    } catch (e) {
      bad.push(`${want}: кнопку закрывает ${(e.message.match(/<(\w+)[^>]*class="([^"]*)"[^>]*>[^<]*<\/\w+> intercepts/) || [])[2] || '?'}`);
      continue;
    }
    await p.waitForTimeout(600);
    const early = await p.evaluate(() => !!document.querySelector('.ui-tip'));
    await p.waitForTimeout(1700);
    const got = await p.evaluate(() => (document.querySelector('.ui-tip') || {}).textContent || '');
    if (early || got !== want) bad.push(`${want}: ${early ? 'раньше 2 с' : got ? '«' + got + '»' : 'нет'}`);
    done++;
  }
  await p.mouse.move(3, 400);
  ok(`${lab}: подсказка через 2 с с названием у ${done} из ${n}`, n > 0 && done === n && !bad.length, bad.join('; '));
}
(async () => {
  const app = await _electron.launch(elLaunch(process.argv[2]));
  const p = await app.firstWindow();
  p.on('pageerror', e => ok('без ошибок страницы', false, e.message));
  await p.waitForTimeout(2500);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  await p.waitForTimeout(800);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(2500);
  await p.click('#topAct [data-tab="sheet"]').catch(() => {});
  await p.waitForTimeout(1200);
  await tips(p, '#topAct > button', '1440 кнопки экрана');
  await tips(p, 'header.top > button, header.top .nav-hist button', '1440 кнопки шапки');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(500, 900));
  await p.waitForTimeout(800);
  // узкое окно: шапка пишется заново при переходе по вкладкам
  await p.click('#topAct [data-tab="wizard"]').catch(() => {});
  await p.waitForTimeout(1200);
  await tips(p, '#topAct > .tab', '500 вкладки-значки');
  await app.close();
  console.log(`el-icd: ${pass} из ${pass + fail}`);
  process.exit(fail ? 1 : 0);
})();
