// Комплекты и части брони АвПП дают СП по частям тела (кукла брони): комплект — торс, руки, ноги, ступни (с рукавицами — и кисти), шлем — голова.
// Запуск (нужен сервер на 8765): node tools/tests/arm1.js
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
  await p.click('[data-sysgo="avpp"]');
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      L = S.lib;
    const arm = L.equipment.filter(e => e.kind === 'armor' && /^СП [1-9]/.test(e.notes || '')),
      noDr = arm.filter(e => !(e.dr || []).length).map(e => e.id);
    GURPS4.take(S, c, { raw: L.equipment.find(e => e.id === 'avg-50'), type: 'item' }); // ткань СП 1, без рукавиц
    GURPS4.take(S, c, { raw: L.equipment.find(e => e.id === 'avg-68'), type: 'item' }); // латный шлем СП 6
    c.data.equip.forEach(e => ((e.equipped = true), (e.worn = true)));
    // кукла брони — в прежнем виде листа («Новый» по умолчанию показывает манекен «Инвентаря»)
    c.view = 'tabs';
    await api.charSave(c);
    return { noDr, total: arm.length };
  });
  ok('у всех предметов брони с СП ≥ 1 в данных АвПП есть СП по частям тела', !r.noDr.length, r.noDr.join(','));
  await p.click('[data-tab="sheet"]');
  await p.waitForTimeout(1200);
  let tx = '';
  for (const t of await p.$$eval('[data-ptab]', x => x.map(y => y.dataset.ptab))) {
    await p.click(`[data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(250);
    tx = await p.evaluate(() => {
      const e = [...document.querySelectorAll('*')].find(
        x => x.children.length < 8 && /Броня по частям тела/.test(x.innerText || '') && x.innerText.length < 1500
      );
      return e ? e.innerText.replace(/\n+/g, ' | ') : '';
    });
    if (tx) break;
  }
  ok('кукла: надето перечисляет комплект и шлем', /Комплект из плотного полотна/.test(tx) && /Латный шлем/.test(tx), tx.slice(0, 120));
  ok(
    'кукла: голова 8 (шлем 6 + природная 2), торс 1, кисти без рукавиц пусты',
    /Голова \| 8/.test(tx) && /Торс \| 1/.test(tx) && /Кисти(: правая)? \| 0/.test(tx),
    tx.slice(0, 260)
  );
  ok('без ошибок страницы', errs.length === 0, errs.join(' | '));
  await b.close();
  const f = res.filter(x => !x).length;
  console.log(f ? `FAIL: ${f} из ${res.length}` : `все ${res.length} проверок прошли`);
  process.exit(f ? 1 : 0);
})();
