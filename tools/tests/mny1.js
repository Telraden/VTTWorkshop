// Вид «Инвентарь»: панель денег закрывается (просьба автора 26.12.2026 «дать бы возможность менюшку закрывать»):
// крестик в углу, Esc и повторное нажатие на сумму. Крестик ничего не перекрывает, набранное в поле не теряется,
// фокус возвращается на сумму. GURPS (кошелек с валютами) и АвПП (з/с/м), 1440 и 390, темная и светлая тема.
// Снимки — notes/inv-check/money-*.png. Запуск (сервер на 8765): node tools/tests/mny1.js
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
const PANEL = '.wv-page .wv-money',
  SUM = '.wv-page .wv-tb[data-wvmoney]',
  X = PANEL + ' .wv-cx';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const run = async (w, h, scheme) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }),
      p = await ctx.newPage(),
      W = ms => p.waitForTimeout(ms);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    await p.evaluate(async th => {
      (await import('./util.js')).appTheme(th); // тема — как кнопкой темы приложения
      for (const sys of ['avpp', 'gurps4']) {
        const S = await Sys.get(sys),
          d = GURPS4.blank(S);
        d.origin = { race: 'человек' };
        d.money = 6588;
        if (sys === 'gurps4')
          d.purse = [
            { id: 'a', name: 'Золотая монета', rate: 80, n: 2 },
            { id: 'b', name: 'Серебряная монета', rate: 4, n: 3 },
          ];
        const c = { id: 'mny-' + sys, system: sys, name: 'Проба ' + sys, view: 'witcher', data: d };
        for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
        c.fields = {};
        await api.charSave(c);
      }
    }, scheme);
    for (const sys of ['gurps4', 'avpp']) {
      const T = `${w} ${scheme} ${sys}:`,
        shown = async () => !!(await p.$(PANEL)),
        focused = () => p.evaluate(s => document.activeElement === document.querySelector(s), SUM);
      await p.click('#goHome');
      await W(500);
      await p.click(`[data-open="mny-${sys}"]`);
      await p.waitForSelector(SUM);
      await W(700);
      ok(`${T} сначала закрыта`, !(await shown()));
      await p.click(SUM);
      await W(300);
      ok(`${T} открывается, крестик есть`, (await shown()) && !!(await p.$(X)));
      const hit = await p.evaluate(
        ([q, x]) => {
          const P = document.querySelector(q),
            a = document.querySelector(x).getBoundingClientRect(),
            pr = P.getBoundingClientRect();
          if (a.right > pr.right || a.top < pr.top) return 'вне рамки';
          return [...P.querySelectorAll('input, select, button:not(.wv-cx), .gp-tot, th, small')]
            .filter(e => {
              const r = e.getBoundingClientRect();
              return r.width && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
            })
            .map(e => e.outerHTML.slice(0, 80))
            .join(' | ');
        },
        [PANEL, X]
      );
      ok(`${T} крестик ничего не перекрывает`, !hit, hit);
      await p.locator(PANEL).screenshot({ path: path.join(SHOTS, `money-${w}-${scheme}-${sys}.png`) });
      await p.click(X);
      await W(300);
      ok(`${T} крестик закрывает, фокус на сумме`, !(await shown()) && (await focused()));
      await p.click(SUM);
      await W(300);
      await p.keyboard.press('Escape');
      await W(300);
      ok(`${T} Esc закрывает, фокус на сумме`, !(await shown()) && (await focused()));
      await p.click(SUM);
      await W(300);
      await p.click(SUM);
      await W(300);
      ok(`${T} повторное нажатие на сумму закрывает`, !(await shown()));
      if (sys === 'gurps4') {
        const n = () => p.evaluate(() => VTT.state.char.data.purse[0].n);
        for (const [how, v] of [
          ['Esc', 7],
          ['крестик', 9],
        ]) {
          await p.click(SUM);
          await W(300);
          await p.fill(PANEL + ' [data-gpf="0|n"]', String(v));
          if (how === 'Esc') await p.keyboard.press('Escape');
          else await p.click(X);
          await W(400);
          ok(`${T} набранное не теряется (${how})`, (await n()) === v && !(await shown()), `${await n()}, открыта: ${await shown()}`);
        }
      }
    }
    await ctx.close();
  };
  await Promise.all([run(1440, 1000, 'dark'), run(390, 844, 'light')]);
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`mny1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
