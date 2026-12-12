// Общий разбор Esc (escLayer в util-base.js, решение автора 11.12.2026): Esc получает одно окно — открытое или тронутое
// последним; поверх обычного окна (#mdl) плавающие окна Esc не получают; сообщение об ошибке закрывается последним.
// Окна: шпаргалка (cheat.js), экран ведущего (gmscreen.js), окно модификаторов броска (#bsk, util-dice.js).
// Запуск (нужен сервер на 8765): node tools/tests/esc1.js
/* global VTT */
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const open = () =>
    p.evaluate(() => ({
      cheat: !!document.querySelector('.cs-win'),
      gm: !!document.querySelector('#gmscreen'),
      bsk: !!document.querySelector('#bsk'),
      toast: document.getElementById('toast').classList.contains('show'),
    }));
  const esc = async () => {
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Escape');
    await p.waitForTimeout(250);
    return open();
  };
  const cheat = () => p.evaluate(() => VTT.Cheat.open());
  const gm = () => p.evaluate(() => VTT.GmScreen.open());
  // 1. шпаргалка, потом экран ведущего: первым закрывается экран
  await cheat();
  await p.waitForTimeout(400);
  await gm();
  await p.waitForTimeout(600);
  let s = await open();
  ok('открыты шпаргалка и экран ведущего', s.cheat && s.gm, JSON.stringify(s));
  s = await esc();
  ok('Esc: закрыт экран ведущего (открыт последним), шпаргалка осталась', !s.gm && s.cheat, JSON.stringify(s));
  s = await esc();
  ok('второй Esc: закрыта шпаргалка', !s.cheat, JSON.stringify(s));
  // 2. обратный порядок
  await gm();
  await p.waitForTimeout(600);
  await cheat();
  await p.waitForTimeout(400);
  s = await esc();
  ok('экран, потом шпаргалка: Esc закрывает шпаргалку', !s.cheat && s.gm, JSON.stringify(s));
  s = await esc();
  ok('и затем экран ведущего', !s.gm, JSON.stringify(s));
  // 3. поверх шпаргалки обычное окно: Esc ее не закрывает
  await cheat();
  await p.waitForTimeout(400);
  await p.evaluate(() => {
    const m = document.createElement('div');
    m.id = 'mdl';
    m.className = 'mdl';
    document.body.appendChild(m);
  });
  s = await esc();
  ok('при открытом #mdl шпаргалка не закрывается', s.cheat, JSON.stringify(s));
  await p.evaluate(() => document.getElementById('mdl') && document.getElementById('mdl').remove());
  s = await esc();
  ok('без #mdl — закрывается', !s.cheat, JSON.stringify(s));
  // 4. ошибка висит до закрытия: окно закрывается первым, сообщение — следующим Esc
  await p.evaluate(() => import('./util.js').then(m => m.toast('Проверка ошибки', 'err')));
  await cheat();
  await p.waitForTimeout(400);
  s = await esc();
  ok('ошибка и шпаргалка: Esc закрывает шпаргалку, ошибка остается', !s.cheat && s.toast, JSON.stringify(s));
  s = await esc();
  ok('следующий Esc закрывает ошибку', !s.toast, JSON.stringify(s));
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`esc1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
