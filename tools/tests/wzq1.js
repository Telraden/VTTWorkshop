// «Создание» GURPS и АвПП: поиск в библиотеке не теряет фокус после перерисовки (можно печатать дальше),
// длинная подпись техники («тех. от …») не сжимает название в столбик и сокращается до атрибута.
// Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/wzq1.js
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
      for (const [st, a, z] of [
        ['traits', 'Сил', 'а'],
        ['skills', 'Выкручивание', sys === 'avpp' ? ' конеч' : ' '],
      ]) {
        await p.click(`[data-step="${st}"]`);
        await p.waitForTimeout(500);
        await p.click('.gq');
        await p.keyboard.type(a, { delay: 30 });
        await p.waitForTimeout(900);
        await p.keyboard.type(z, { delay: 30 });
        await p.waitForTimeout(900);
        const r = await p.evaluate(() => [
          document.activeElement && document.activeElement.classList.contains('gq'),
          document.querySelector('.gq').value,
        ]);
        ok(`${sys}, ${st}: после поиска курсор остается в поле, ввод продолжается («${r[1]}»)`, r[0] && r[1] === a + z);
      }
      const w = await p.evaluate(() =>
        [...document.querySelectorAll('.g-lib li.g-buyrow')]
          .filter(li => /Выкручивание/.test(li.textContent))
          .map(li => [li.querySelector('b').getBoundingClientRect().width, li.querySelector('button > span').textContent.trim()])
      );
      ok(
        `${sys}: название техники не в столбик, подпись короткая (${w.map(x => Math.round(x[0]) + ' px, «' + x[1] + '»').join('; ')})`,
        w.length > 0 && w.every(x => x[0] > 150 && x[1].length <= 34)
      );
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
