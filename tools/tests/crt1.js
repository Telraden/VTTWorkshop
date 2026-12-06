// Корзина лавки: в «Создании» (GURPS, АвПП, D&D, PF2e) и в компендиуме на листе. Три разных предмета, количество ±, «Купить всё»
// (деньги списаны одним платежом, вещи в инвентаре), нехватка денег, «Добавить без оплаты», очистка, свертывание; на 1440 и 390.
// Запуск (нужен сервер на 8765): node tools/tests/crt1.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const SYS = {
    gurps4: { rows: '[data-ecart]', money: d => Number(d.money) || 0, set: d => (d.money = 3000), poor: d => (d.money = 1) },
    avpp: { rows: '[data-ecart]', money: d => Number(d.money) || 0, set: d => (d.money = 5000), poor: d => (d.money = 0.01) },
    dnd2024: {
      rows: '[data-decart]',
      money: d => ((d.coins || {}).gp || 0) * 100 + ((d.coins || {}).sp || 0) * 10 + ((d.coins || {}).cp || 0),
      set: d => (d.coins = { gp: 500 }),
      poor: d => (d.coins = { cp: 1 }),
    },
    pf2e: {
      rows: '[data-pecart]',
      money: d => ((d.coins || {}).gp || 0) * 100 + ((d.coins || {}).sp || 0) * 10 + ((d.coins || {}).cp || 0),
      set: d => (d.coins = { gp: 500 }),
      poor: d => (d.coins = { cp: 1 }),
    },
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 800],
  ])
    for (const sys of Object.keys(SYS)) {
      if (w === 390 && !['avpp', 'dnd2024'].includes(sys)) continue;
      const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(),
        T = `[${w}] ${sys}:`,
        Y = SYS[sys];
      p.on('pageerror', e => errs.push(T + ' ' + e.message));
      p.on('dialog', d => d.accept());
      p.setDefaultTimeout(8000);
      const W = (ms = 500) => p.waitForTimeout(ms);
      await p.goto(BASE);
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      await W(1800);
      await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
      await p.click('[data-pick="new"]');
      await p.click(`[data-sysgo="${sys}"]`);
      await W(2200);
      const code = Object.fromEntries(Object.entries(Y).map(([k, v]) => [k, typeof v === 'function' ? v.toString() : v]));
      const setMoney = which =>
        p.evaluate(
          async ([sys, fn]) => {
            const d = state.char.data;
            eval('(' + fn + ')')(d);
            delete state.char.wiz;
            await api.charSave(state.char);
          },
          [sys, code[which]]
        );
      const money = () => p.evaluate(fn => eval('(' + fn + ')')(state.char.data), code.money);
      await setMoney('set');
      await p.click('.wz-s[data-step="equip"]');
      await W(1200);
      const btns = await p.$$(Y.rows);
      ok(`${T} в лавке у предметов есть кнопка «В корзину»`, btns.length >= 3, String(btns.length));
      // пока пусто: панели не видно
      ok(`${T} пустая корзина не занимает места`, !(await p.$('.cart')));
      const eq0 = await p.evaluate(() => state.char.data.equip.length);
      // три разных предмета; второй щелчок по первому — количество 2
      const ids = await p.$$eval(Y.rows, (x, n) => x.slice(0, n).map(y => Object.values(y.dataset)[0]), 3);
      for (const id of ids) {
        await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${id}"]`);
        await W(150);
      }
      await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${ids[0]}"]`);
      await W(300);
      ok(`${T} панель корзины появилась: 3 позиции`, (await p.$$('.cart-row')).length === 3);
      const q0 = await p.$eval('.cart-row .stepper small', x => x.textContent);
      ok(`${T} повторный щелчок увеличил количество первой строки (×2)`, /2/.test(q0), q0);
      await p.click('.cart-row [data-cart^="q|"][data-cart$="|1"]');
      await W(200);
      ok(`${T} «+» в строке: ×3`, /3/.test(await p.$eval('.cart-row .stepper small', x => x.textContent)));
      await p.click('.cart-row [data-cart^="q|"][data-cart$="|-1"]');
      await W(200);
      ok(`${T} «−» в строке: ×2`, /2/.test(await p.$eval('.cart-row .stepper small', x => x.textContent)));
      const tot = await p.$eval('.cart-t', x => x.innerText);
      ok(`${T} итог, вес и остаток денег показаны`, /Итого/.test(tot) && /в кошельке/.test(tot), tot.replace(/\n/g, ' '));
      // у GURPS и АвПП вес предмета — строка «2.5 kg»: итог корзины должен его посчитать (0.042d)
      if (['gurps4', 'avpp'].includes(sys)) ok(`${T} вес в итоге корзины посчитан`, /вес\s*[\d.,]+/.test(tot), tot.replace(/\n/g, ' '));
      // удалить вторую строку и вернуть ее
      await p.click('.cart-row:nth-child(2) [data-cart^="del|"]');
      await W(200);
      ok(`${T} удаление строки`, (await p.$$('.cart-row')).length === 2);
      await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${ids[1]}"]`);
      await W(200);
      ok(`${T} вернули предмет: снова 3`, (await p.$$('.cart-row')).length === 3);
      // свернуть и развернуть
      await p.click('[data-cart="fold"]');
      await W(150);
      ok(`${T} корзина сворачивается`, await p.$eval('.cart', x => x.classList.contains('min')));
      await p.click('[data-cart="fold"]');
      await W(150);
      // нехватка денег
      const m0 = await money();
      await setMoney('poor');
      await p.click('.wz-s[data-step="equip"]');
      await W(900);
      ok(`${T} корзина пережила перерисовку`, (await p.$$('.cart-row')).length === 3);
      ok(
        `${T} денег мало: «Купить всё» недоступно и есть предупреждение`,
        (await p.$eval('[data-cart="buy"]', x => x.disabled)) && !!(await p.$('.cart-bad'))
      );
      // добавить без оплаты: деньги не тронуты, вещи в инвентаре
      const mp = await money();
      await p.click('[data-cart="free"]');
      await W(900);
      const eq1 = await p.evaluate(() => state.char.data.equip.map(e => (e.name || '') + '×' + (e.qty ?? e.quantity ?? 1)));
      ok(`${T} «Добавить без оплаты»: вещи появились, деньги те же`, eq1.length >= eq0 + 3 && (await money()) === mp, eq1.join(', '));
      ok(`${T} после добавления корзина пуста`, !(await p.$('.cart-row')));
      // купить всё: хватает денег
      await setMoney('set');
      await p.click('.wz-s[data-step="equip"]');
      await W(900);
      const m1 = await money(),
        n1 = await p.evaluate(() => state.char.data.equip.length);
      for (const id of ids) {
        await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${id}"]`);
        await W(150);
      }
      await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${ids[0]}"]`);
      await W(250);
      await p.click('[data-cart="buy"]');
      await W(1000);
      const m2 = await money(),
        n2 = await p.evaluate(() => state.char.data.equip.length);
      ok(`${T} «Купить всё»: деньги списаны`, m2 < m1, `${m1} → ${m2}`);
      ok(`${T} «Купить всё»: 3 позиции в инвентаре`, n2 === n1 + 3, `${n1} → ${n2}`);
      const stack = await p.evaluate(
        ids =>
          state.char.data.equip
            .slice(-3)
            .map(e => e.qty ?? e.quantity ?? 1)
            .join(','),
        ids
      );
      ok(`${T} количество первой позиции 2 (×2, остальные ×1)`, stack === '2,1,1', stack);
      ok(`${T} после покупки корзина пуста`, !(await p.$('.cart-row')));
      // очистка
      await p.click(`${Y.rows}[data-${Y.rows.slice(6, -1)}="${ids[0]}"]`);
      await W(200);
      await p.click('[data-cart="clear"]');
      await W(200);
      ok(`${T} «Очистить»`, !(await p.$('.cart-row')));
      // стол не выходит за экран
      const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2);
      ok(`${T} без горизонтальной прокрутки`, !over);
      await p.screenshot({ path: `tools/tests/out/crt1-${sys}-${w}.png` }).catch(() => {});
      await p.context().close();
    }
  // компендиум на листе: GURPS
  {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
      T = '[компендиум] gurps4:';
    p.on('pageerror', e => errs.push(T + ' ' + e.message));
    p.on('dialog', d => d.accept());
    p.setDefaultTimeout(8000);
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto(BASE);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1800);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="gurps4"]');
    await W(2200);
    await p.evaluate(async () => {
      state.char.data.money = 10000000;
      delete state.char.wiz;
      await api.charSave(state.char);
    });
    await p.click('[data-tab="sheet"]');
    await W(1200);
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of tabs) {
      await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(200);
      if (await p.$('[data-gadd="item"]')) break;
    }
    await p.click('[data-gadd="item"]');
    await W(1200);
    const rows = await p.$$('.cp-list [data-cpref], .cp-list li');
    ok(`${T} компендиум предметов открыт`, rows.length > 3, String(rows.length));
    const money0 = await p.evaluate(() => Number(state.char.data.money));
    const eq0 = await p.evaluate(() => state.char.data.equip.length);
    for (let i = 0; i < 3; i++) {
      await p.click(`.cp-list li >> nth=${i}`);
      await W(500);
      if (await p.$('[data-cptocart]')) {
        await p.click('[data-cptocart]');
        await W(300);
      }
    }
    const nrows = (await p.$$('.cart-row')).length;
    ok(`${T} кнопка «В корзину» в карточке, в корзине позиций`, nrows >= 1, String(nrows));
    ok(`${T} корзина видна под карточкой`, !!(await p.$('.cp .cart-slot .cart')));
    await p.click('[data-cart="buy"]');
    await W(1200);
    const money1 = await p.evaluate(() => Number(state.char.data.money)),
      eq1 = await p.evaluate(() => state.char.data.equip.length);
    ok(
      `${T} купили: деньги списаны, предметы у персонажа`,
      money1 < money0 && eq1 >= eq0 + nrows,
      `${money0} → ${money1}; ${eq0} → ${eq1}`
    );
    await p.context().close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 4).join(' | '));
  const good = res.filter(Boolean).length;
  console.log(`crt1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
