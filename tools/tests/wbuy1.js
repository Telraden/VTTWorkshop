// Вид «Инвентарь»: быстрая докупка в карточке вещи (просьба автора 26.12.2026 «дать бы быструю докупку в инвентаре»,
// app/gurps-wv-card.js). Патроны в обойме: количество, сумма, списание, вещь остается в обойме, «Вернуть», нехватка денег,
// Enter, + и − рядом с «Редактировать» бесплатны, без цены раздела нет. GURPS ($, валюты) и АвПП (з/с/м), 1440 и 390.
// Снимки — notes/inv-check/buy-*.png. Запуск (сервер на 8765): node tools/tests/wbuy1.js
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
const Q = '.wv-card [data-wvbuyq]',
  GO = '.wv-card [data-wvbuy]';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const run = async (w, h, scheme, sys) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme }),
      p = await ctx.newPage(),
      T = `${w} ${scheme} ${sys}:`,
      W = ms => p.waitForTimeout(ms);
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    await p.evaluate(
      async ([th, sys]) => {
        (await import('./util.js')).appTheme(th);
        const S = await Sys.get(sys),
          d = GURPS4.blank(S);
        d.origin = { race: 'человек' };
        d.money = 100;
        if (sys === 'gurps4') d.purse = [{ id: 'a', name: 'Золотая монета', rate: 80, n: 2 }];
        d.equip = [
          { id: 'bx', name: 'Обойма', box: true, qty: 1, value: '5', weight: '1 lb', equipped: true },
          {
            id: 'am',
            name: 'Патроны 7.62mm',
            tags: ['Ammo'],
            qty: 18,
            value: '1.7',
            cur: 1,
            weight: '0.06 lb',
            equipped: true,
            inside: 'bx',
          },
          { id: 'no', name: 'Камешек', qty: 1, weight: '0.1 lb', equipped: true },
        ];
        const c = { id: 'wbuy', system: sys, name: 'Проба', view: 'witcher', data: d, fields: {} };
        for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
        await api.charSave(c);
      },
      [scheme, sys]
    );
    await p.click('#goHome');
    await W(500);
    await p.click('[data-open="wbuy"]');
    await p.waitForSelector('.wv-page');
    await W(700);
    const st = () =>
        p.evaluate(() => {
          const d = VTT.state.char.data,
            e = d.equip.find(x => x.id === 'am');
          return { m: d.money, q: Number(e.qty), in: e.inside, n: d.equip.length };
        }),
      same = async (n, m, q) => {
        const s = await st();
        ok(`${T} ${n}`, s.m === m && s.q === q && s.in === 'bx' && s.n === 3, JSON.stringify(s));
      },
      // патроны лежат в обойме: их карточка — из карточки обоймы («Внутри»)
      open = async i => {
        if (await p.$('.wv-card')) await p.click('.wv-card .wv-cx');
        const f = await p.$('.wv-inv [data-wvfold="eq"][aria-expanded="false"]');
        if (f) await f.click();
        await W(300);
        await p.click(`.wv-inv [data-wvi="${i === 1 ? 0 : i}"]`);
        await W(300);
        if (i === 1) await p.click('.wv-card [data-wvcard="1"]');
        await W(300);
      };
    await open(0);
    ok(`${T} у контейнера раздела нет`, (await p.$('.wv-card')) && !(await p.$(GO)));
    await open(1);
    ok(`${T} раздел есть, боеприпасы с 10`, (await p.$(GO)) && (await p.inputValue(Q)) === '10');
    const lbl = () => p.innerText(GO);
    ok(`${T} сумма на кнопке`, (await lbl()).includes(sys === 'avpp' ? '17с' : '$17'), await lbl());
    const geo = await p.evaluate(() => {
      const c = document.querySelector('.wv-card'),
        r = c.getBoundingClientRect(),
        A = [...c.querySelectorAll('.wv-buy *')].map(x => x.getBoundingClientRect()).filter(x => x.width);
      return A.every(a => a.left >= r.left + 4 && a.right <= r.right - 4) && c.scrollWidth <= c.clientWidth;
    });
    ok(`${T} ничего не выходит за карточку`, geo);
    await p.locator('.wv-card .wv-buy').scrollIntoViewIfNeeded();
    await p.locator('.wv-card').screenshot({ path: path.join(SHOTS, `buy-${w}-${scheme}-${sys}.png`) });
    await p.click('.wv-card [data-wvbuyn="1"]');
    ok(`${T} + меняет число и сумму`, (await p.inputValue(Q)) === '11' && /18/.test(await lbl()), await lbl());
    await same('до покупки ничего не списано', 100, 18);
    await p.fill(Q, '10');
    await p.click(GO);
    await W(400);
    await same('куплено 10, списано 17, лежит там же', 83, 28);
    ok(`${T} карточка открыта, число запомнено`, (await p.$(GO)) && (await p.inputValue(Q)) === '10');
    await p.click('#toast .toast-undo');
    await W(500);
    await same('«Вернуть» отдает деньги и патроны', 100, 18);
    if (!(await p.$(GO))) await open(1);
    await p.fill(Q, '20');
    await p.press(Q, 'Enter');
    await W(400);
    await same('Enter покупает 20', 66, 38);
    await p.fill(Q, '60');
    ok(
      `${T} не хватает: кнопка выключена, причина видна`,
      (await p.isDisabled(GO)) && /Не хватает/.test(await p.innerText('.wv-buy .wv-why')),
      await p.innerText('.wv-buy .wv-why')
    );
    await p.press(Q, 'Enter');
    await W(300);
    await same('без денег ничего не меняется', 66, 38);
    await p.click('.wv-card [data-geq="1|1"]');
    await W(400);
    await same('прежний + бесплатный', 66, 39);
    await open(2);
    ok(`${T} у вещи без цены раздела нет`, (await p.$('.wv-card')) && !(await p.$(GO)));
    await ctx.close();
  };
  await Promise.all([
    run(1440, 1000, 'dark', 'gurps4'),
    run(1440, 1000, 'light', 'avpp'),
    run(390, 844, 'light', 'gurps4'),
    run(390, 844, 'dark', 'avpp'),
  ]);
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`wbuy1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
