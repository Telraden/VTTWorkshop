// Заклинания GURPS и АвПП: очки видны в списке, в режиме «Редактировать» меняются кнопками «−»/«+» без захода в запись.
// Запуск (нужен сервер на 8765): node tools/tests/spp1.js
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
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(2200);
  await p.evaluate(async () => {
    const S = state.sys,
      c = state.char;
    GURPS4.take(S, c, { raw: S.lib.spells.find(x => x.name === 'Light'), type: 'spell' });
    c.data.spells.at(-1).points = 1;
    await api.charSave(c);
  });
  await p.click('[data-tab="sheet"]');
  await p.waitForTimeout(1200);
  const find = async () => {
    for (const t of await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab))) {
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await p.waitForTimeout(200);
      if (await p.$('.sp-pts')) return true;
    }
    return false;
  };
  ok('в списке заклинаний есть столбец очков', await find());
  const pts = () => p.evaluate(() => state.char.data.spells.at(-1).points);
  ok('очки заклинания показаны', (await p.$eval('.sp-pts', x => x.innerText.trim())) === '1');
  await p.click('[data-act="edit"]');
  await p.waitForTimeout(800);
  await find();
  if (await p.$('[data-gps]')) {
    await p.click('[data-gps$="|1"]');
    await p.waitForTimeout(500);
    ok('«+»: 1 → 2', (await pts()) === 2, String(await pts()));
    await find();
    await p.click('[data-gps$="|-1"]');
    await p.waitForTimeout(500);
    ok('«−»: 2 → 1', (await pts()) === 1, String(await pts()));
  } else ok('кнопки «−»/«+» в режиме правки', false, 'нет data-gps');
  ok('без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
