// hwide1: шапка листа на широких мониторах (замечание автора 20.12.2026: «у игрока почему то не все. Может это у него баг
// от широкого очень моника»): на 1920, 2560 и 3440 все кнопки экрана видны, в «⋯» ничего не ушло, порядок по смыслу —
// Экспорт, Импорт и PDF рядом в конце. Листы GURPS и АвПП. Запуск (нужен сервер на 8765): node tools/tests/hwide1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, c, info = '') => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + String(info).slice(0, 400));
};
(async () => {
  const b = await chromium.launch();
  for (const w of [1920, 2560, 3440]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 1080 } })).newPage();
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    for (const sys of ['gurps4', 'avpp']) {
      await p.evaluate(() => VTT.go('home'));
      await p.waitForTimeout(500);
      await p.click('[data-pick="new"]');
      await p.click(`[data-sysgo="${sys}"]`);
      await p.waitForTimeout(2500);
      await p.evaluate(() => VTT.go('char', { charId: VTT.state.char.id, tab: 'sheet' }));
      await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const t = document.querySelector('#topAct');
        return [...t.children].map(
          k =>
            (k.dataset.tab || k.dataset.act || k.dataset.qol || k.className) +
            (k.getClientRects().length ? '' : ':СКРЫТ') +
            (k.classList.contains('mnu-ovh') ? ':⋯' : '')
        );
      });
      const k = r.map(x => x.split(':')[0]);
      ok(`${w} ${sys}: все кнопки видны, в «⋯» ничего`, !r.some(x => x.includes(':')), r.join(' '));
      const e = k.indexOf('export');
      ok(
        `${w} ${sys}: Экспорт, Импорт, PDF рядом в конце`,
        e >= 0 && k[e + 1] === 'charimp' && k[e + 2] === 'print' && e + 3 === k.length,
        k.join(' ')
      );
    }
  }
  await b.close();
  console.log(`hwide1: ${n - bad} из ${n}`);
  process.exit(bad ? 1 : 0);
})();
