// «Модификатор реакции» на листе GURPS: сумма поправок из черт (Appearance, Social Stigma и т. п.), как на листе GCS/gmentor.
// Запуск (нужен сервер на 8765): node tools/tests/rea1.js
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
  const names = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char;
    const withRb = S.lib.traits.filter(t => (t.features || []).some(f => f.type === 'reaction_bonus') && !(t.children || []).length);
    const pick = ['Attractive', 'Social Stigma (Criminal Record)', 'Appearance'].map(n => withRb.find(t => t.name === n)).filter(Boolean);
    const use = pick.length ? pick : withRb.slice(0, 1);
    use.forEach(t => GURPS4.take(S, c, { raw: t, type: 'trait' }));
    GURPS4.take(S, c, { raw: S.lib.traits.find(t => t.name === 'Appearance'), type: 'trait' });
    c.data.traits.at(-1).mods.find(m => m.name === 'Handsome').on = true;
    await api.charSave(c);
    return use.map(t => t.name);
  });
  await p.click('[data-tab="sheet"]');
  await p.waitForTimeout(1200);
  let tx = '';
  for (const t of await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab))) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(250);
    tx = await p.$eval('.g-react', x => x.innerText).catch(() => '');
    if (tx) break;
  }
  ok('строка «Модификатор реакции» есть', /Модификатор реакции/.test(tx), tx);
  ok('в строке есть итог «= …»', /=\s*[+−-]?\d/.test(tx), names.join(', '));
  ok('внешность «Красивый»: +2 для всех, до +4', /\+2 \(до \+4\) от/.test(tx), tx);
  ok('без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
