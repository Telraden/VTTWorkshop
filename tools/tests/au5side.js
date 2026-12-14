// Эмблемы класса и расы рядом с листом (app.js sideArt) — только на «Листе» и в «Хронике», на других вкладках их нет
// (решение автора 14.12.2026). АвПП и D&D, 1440 и 390. Запуск (сервер на 8765): node tools/tests/au5side.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let fails = 0;
  const ok = (c, m) => (c ? console.log('ok  ', m) : (fails++, console.log('FAIL', m)));
  for (const W of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    await p.evaluate(async () => {
      const S = await Sys.get('avpp'),
        d = GURPS4.blank(S),
        L = (await GURPS4.lib(S)).setting || S.lib.setting;
      d.origin = { race: L.races[0].id, cls: L.classes[0].id };
      await api.charSave({
        id: 'sd-1',
        system: 'avpp',
        name: 'Эмблемы',
        data: d,
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      });
    });
    await p.click('#goHome').catch(() => {});
    await p.waitForTimeout(400);
    await p.click('[data-open="sd-1"]');
    await p.waitForTimeout(1000);
    const go = async tab => {
      await p.evaluate(t => VTT.go('char', { charId: 'sd-1', tab: t }), tab);
      await p.waitForTimeout(700);
      return !!(await p.$('#view .side-art'));
    };
    for (const [tab, want] of [
      ['sheet', true],
      ['texts', false],
      ['chron', true],
      ['layout', false],
      ['look', false],
      ['export', false],
      ['wizard', false],
      ['sheet', true],
    ])
      ok((await go(tab)) === want, `${W}: «${tab}» — эмблемы ${want ? 'есть' : 'нет'}`);
    ok(!errs.length, `${W}: без ошибок ${errs.join('; ')}`);
    await p.close();
  }
  await b.close();
  console.log(fails ? fails + ' FAIL' : 'ВСЕ OK');
  process.exit(fails ? 1 : 0);
})();
