// Модификатор следующего броска «±0» (замечание автора 27.12.2026: «колесико и минусы не учитываются»): одно число в шапке,
// на панели слотов и в чате. Кнопки «−» и «+» и колесико в чате, колесико на панели; бросок с листа, из ячейки панели,
// кубиками чата; после броска число снова 0. Запуск: сервер на 8765, node tools/tests/mod1.js
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, c, info = '') => {
  n++;
  if (!c) bad++;
  console.log(c ? 'OK  ' : 'FAIL', name, c ? '' : typeof info === 'string' ? info : JSON.stringify(info));
};
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1480, height: 900 } }),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    await api.charSave({ id: 'mod-1', name: 'Маг', system: 'gurps4', data: { total: 150 }, fields: {} });
    VTT.go('table');
    await new Promise(r => setTimeout(r, 1500));
    if (!document.querySelector('#chat')) await VTT.Chat.toggle();
  });
  await p.waitForTimeout(700);
  const seen = () =>
    p.evaluate(() => {
      const t = s => ((document.querySelector(s) || {}).textContent || '').trim();
      return [t('.hot-bsk'), t('.ch-dmod output'), t('#bskBtn')].join(' ');
    });
  const last = () =>
    p.evaluate(() => {
      const m = VTT.Chat.msgs.slice().sort((x, y) => y.t - x.t)[0];
      return m.title + ' | ' + m.expr;
    });
  const wheel = async (sel, dy, k = 1) => {
    await p.hover(sel);
    for (let i = 0; i < k; i++) await p.mouse.wheel(0, dy);
    await p.waitForTimeout(150);
  };
  const check = async (title, extra) => {
    await p.evaluate(o => VTT.rollAny({ kind: 'gurps', target: 13, ...o }), { title, ...extra });
    await p.waitForTimeout(250);
    return last();
  };
  await p.click('[data-chdmod="-1"]');
  await p.click('[data-chdmod="-1"]');
  ok('«−» в чате дважды: −2 во всех трех местах', (await seen()) === '−2 −2 −2', await seen());
  let r = await check('Тауматология');
  ok('бросок навыка учел «−» из чата: против 11', /против 11$/.test(r), r);
  ok('после броска везде ±0', (await seen()) === '±0 ±0 ±0', await seen());
  await wheel('.ch-dmod', 100, 3);
  ok('колесико в чате: −3 везде', (await seen()) === '−3 −3 −3', await seen());
  r = await check('Колесико чата', { tags: ['skill'], cid: 'mod-1' });
  ok('бросок учел колесико чата: против 10', /против 10$/.test(r), r);
  await wheel('.hot-bsk', -100, 2);
  ok('колесико на панели слотов: +2 везде', (await seen()) === '+2 +2 +2', await seen());
  r = await check('Колесико панели');
  ok('бросок учел колесико панели: против 15', /против 15$/.test(r), r);
  await wheel('.hot-bsk', 100, 1);
  await p.click('#chat [data-chdie="6"]');
  await p.waitForTimeout(150);
  const cmd = await p.inputValue('#chat [data-chin]');
  ok('кубики чата берут то же число', cmd === '/roll 1d6-1', cmd);
  await p.click('#chat [data-chdpool="roll"]');
  await p.waitForTimeout(400);
  r = await last();
  ok('бросок кубиками: 1d6−1, модификатор потрачен', /1d6-1/.test(r) && (await seen()) === '±0 ±0 ±0', [r, await seen()]);
  await p.click('#chat [data-chdie="6"]');
  await p.click('[data-chdmod="1"]');
  await check('Проверка между кубиками');
  ok('число ушло в проверку — из команды в поле пропало', (await p.inputValue('#chat [data-chin]')) === '/roll 1d6');
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  console.log(`mod1: ${n - bad} из ${n}`);
  process.exit(bad ? 1 : 0);
})();
