// FoM2: у заклинания в списке «Школа магии» только школы магии, у оружия — только обычные навыки.
// Запуск (нужен сервер): node tools/tests/fsp1.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  let bad = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) bad++;
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  try {
    await p.goto(URL);
    await p.waitForTimeout(1200);
    const sch = await p.evaluate(async () => {
      await VTT.newChar('fom2', null, c => {
        c.wiz = false;
        c.name = 'Проверка школ';
      });
      const id = VTT.state.charId;
      VTT.go('char', { charId: id, tab: 'sheet', char: null });
      return (await (await fetch('systems/fom2/system.json')).json()).magic.schools;
    });
    await p.waitForTimeout(800);
    const opts = async add => {
      await p.evaluate(a => {
        // бой и магия — на одной вкладке «Бой и магия» (новый макет по умолчанию)
        const tab = [...document.querySelectorAll('[data-ptab]')].find(x => (a === 'spell' ? /Маги|маги/ : /Бой/).test(x.textContent));
        if (tab) tab.click();
      }, add);
      // вкладка листа рисуется не в том же такте
      await p.waitForSelector(`[data-add="${add}"]`);
      await p.click(`[data-add="${add}"]`);
      await p.waitForTimeout(600);
      return p.evaluate(a => {
        // карточки своего блока: «Бой» и «Магия» теперь на одной вкладке
        const blk = document.querySelector(`[data-add="${a}"]`).closest('.w') || document,
          cards = [...blk.querySelectorAll('details.card[data-aid]')],
          c = cards[cards.length - 1];
        c.open = true;
        const s = c.querySelector('select[data-a="skill"]');
        return { label: s.closest('label').firstChild.textContent.trim(), list: [...s.options].map(o => o.textContent) };
      }, add);
    };
    const sp = await opts('spell');
    ok('заклинание: подпись «Школа магии»', sp.label === 'Школа магии', sp.label);
    ok('заклинание: только школы', sp.list.length === sch.length && sp.list.every(x => sch.includes(x)), sp.list.join(', '));
    const wp = await opts('weapon');
    ok('оружие: подпись «Навык»', wp.label === 'Навык', wp.label);
    ok('оружие: без школ магии', wp.list.length > 3 && !wp.list.some(x => sch.includes(x)), wp.list.length + ' навыков');
  } catch (e) {
    bad++;
    console.log('FAIL', e.message);
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  await b.close();
  console.log(bad ? `FAILED ${bad}` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})();
