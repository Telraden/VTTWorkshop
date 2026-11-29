// Расовый шаблон в «Создании» GURPS и АвПП (Basic Set, с. 11): черты шаблона стоят очки, но его недостатки
// снижают цену шаблона и не входят в предел недостатков персонажа. Режим «Брать черты в шаблон», название расы,
// кнопка «раса» у взятой черты, строка «Раса» в сводке очков. Снимок rc2.png.
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/rc2.js
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    out = [],
    errs = [];
  const ok = (n, v) => out.push((v ? 'OK   ' : 'FAIL ') + n);
  for (const sys of ['gurps4', 'avpp']) {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(sys + ' PE ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(6000);
    try {
      await p.goto(URL0);
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      await p.waitForTimeout(900);
      await p.evaluate(() => (window.askText = async (t, d) => d || 'Тест'));
      await p.click('[data-pick="new"]');
      await p.click(`[data-sysgo="${sys}"]`);
      await p.waitForTimeout(1500);
      await p.click('[data-step="traits"]');
      await p.waitForTimeout(500);
      const bar = () =>
        p.evaluate(() =>
          Object.fromEntries(
            [...document.querySelectorAll('.gp-it')].map(x => [
              x.querySelector('small').textContent.trim(),
              x.querySelector('b').textContent.trim(),
            ])
          )
        );
      // режим шаблона и название расы
      await p.check('[data-wrace]');
      await p.waitForTimeout(300);
      await p.fill('[data-graname]', 'Дракон');
      await p.dispatchEvent('[data-graname]', 'change');
      await p.waitForTimeout(400);
      // взять недостаток из библиотеки: Clueless (Невежество) — без вариантов
      await p.fill('.gq', 'Clueless');
      await p.waitForTimeout(800);
      await p.click('[data-tadd] >> nth=0');
      await p.waitForTimeout(500);
      const ok1 = await p.$('.gx-dlg [data-gxok]');
      if (ok1) {
        await ok1.click();
        await p.waitForTimeout(300);
      }
      let B = await bar();
      const race = Number(B['Раса']);
      ok(
        `${sys}: недостаток в шаблоне — строка «Раса» ${B['Раса']}, недостатки персонажа ${B['Недостатки']}`,
        race < 0 && /^0 \//.test(B['Недостатки'])
      );
      ok(`${sys}: название расы сохранено`, (await p.$eval('[data-graname]', x => x.value)) === 'Дракон');
      ok(`${sys}: черта видна в блоке шаблона`, (await p.$$eval('.g-race-l span', x => x.length)) === 1);
      // снять отметку «раса» — недостаток уходит в счет персонажа
      await p.uncheck('[data-wrace]');
      await p.waitForTimeout(300);
      await p.click('[data-trace="0"]');
      await p.waitForTimeout(400);
      B = await bar();
      ok(
        `${sys}: без отметки «раса» недостаток идет в предел (${B['Недостатки']})`,
        !B['Раса'] && Number(B['Недостатки'].split('/')[0]) === race
      );
      await p.click('[data-trace="0"]');
      await p.waitForTimeout(400);
      B = await bar();
      ok(`${sys}: снова «раса» — из предела вышел (${B['Недостатки']})`, Number(B['Раса']) === race && /^0 \//.test(B['Недостатки']));
      if (sys === 'gurps4') await p.screenshot({ path: path.join(__dirname, 'rc2.png') });
    } catch (e) {
      errs.push(sys + ' EX ' + e.message.split('\n')[0]);
    }
    await p.close();
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  const bad = out.some(x => x.startsWith('FAIL')) || errs.length;
  console.log(bad ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
  process.exit(bad ? 1 : 0);
})();
