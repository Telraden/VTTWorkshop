// Токен партии и общий инвентарь: положить предмет от персонажа, взять обратно, инвентарь один на кампанию.
// Запуск (нужен сервер на 8765): node tools/tests/pt1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(() =>
      api.charSave({ id: 'pt-a', name: 'Арнольд', system: 'gurps4', data: { equip: [{ id: 'r1', name: 'Веревка', qty: 3 }] } })
    );
    await p.evaluate(() => api.charSave({ id: 'pt-b', name: 'Берта', system: 'gurps4', data: { equip: [] } }));
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddc="pt-a"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddc="pt-b"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddp]');
    await p.waitForTimeout(300);
    ok(
      'токен партии на сцене и выбран',
      (await p.evaluate(() => VTT.Table._dbg().sc.tokens.some(t => t.party))) && (await p.$('[data-tpput]'))
    );
    await p.click('[data-taddp]');
    await p.waitForTimeout(200);
    ok('второй токен партии не ставится', (await p.evaluate(() => VTT.Table._dbg().sc.tokens.filter(t => t.party).length)) === 1);
    await p.selectOption('[data-tpwho]', 'pt-a');
    await p.waitForTimeout(200);
    await p.fill('[data-tpn]', '2');
    await p.click('[data-tpput]');
    await p.waitForTimeout(400);
    const a1 = await p.evaluate(async () => (await api.charLoad('pt-a')).data.equip);
    const st = await p.textContent('.tb-loot');
    ok('положил 2 веревки: у персонажа осталась 1', a1.length === 1 && a1[0].qty === 1, JSON.stringify(a1));
    ok('в общем инвентаре веревка ×2', /Веревка.*×2/.test(st), st);
    await p.fill('[data-tpn]', '2');
    await p.click('[data-tpput]');
    await p.waitForTimeout(400);
    ok(
      'одинаковые предметы складываются в одну строку',
      /×3/.test(await p.textContent('.tb-loot')) && (await p.$$('.tb-loot li')).length === 1
    );
    await p.selectOption('[data-tpwho]', 'pt-b');
    await p.waitForTimeout(200);
    await p.fill('[data-tpn]', '1');
    await p.click('[data-tptake="0"]');
    await p.waitForTimeout(400);
    const b1 = await p.evaluate(async () => (await api.charLoad('pt-b')).data.equip);
    ok('Берта взяла 1 веревку', b1.length === 1 && b1[0].name === 'Веревка' && b1[0].qty === 1, JSON.stringify(b1));
    ok('в общем инвентаре осталось 2', /×2/.test(await p.textContent('.tb-loot')));
    // инвентарь не пропадает вместе с токеном
    await p.click('[data-tdel]');
    await p.waitForTimeout(300);
    // «Добавить на сцену» закрывается щелчком мимо нее (0.039d) — открыть снова
    if (!(await p.isVisible('[data-taddp]'))) await p.click('[data-tui="left"]');
    await p.click('[data-taddp]');
    await p.waitForTimeout(300);
    ok('после удаления и нового токена инвентарь на месте', /Веревка.*×2/.test(await p.textContent('.tb-loot')));
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: 'tools/tests/pt1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
