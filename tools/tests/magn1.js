// Остаток обоймы — одно число во всех видах (замечание автора 26.12.2026 «рассинхрон обойм», app/util-ammo.js: sync, setLeft).
// Запись персонажа с расхождением (в обойме 21, патронов внутри 15): «Инвентарь», слот «Боеприпасы» и «Атаки» показывают
// 15; −, +, «Выстрел», докупка сверх вместимости меняют все сразу. GURPS и АвПП, 1440 и 390.
// Снимки — notes/inv-check/magn-*.png. Запуск (сервер на 8765): node tools/tests/magn1.js
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const run = async (w, h, sys) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }),
      p = await ctx.newPage(),
      T = `${w} ${sys}:`,
      W = ms => p.waitForTimeout(ms);
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    await p.evaluate(async sys => {
      const S = await Sys.get(sys),
        d = GURPS4.blank(S),
        clip = (id, cur) => ({ id, name: 'Обойма 7.62mm', qty: 1, weight: '1 lb', equipped: true, mag: { cap: 21, cur, wpn: 'gun' } }),
        pat = (id, inside, qty) => ({
          id,
          name: 'Патроны 7.62mm',
          tags: ['Ammo'],
          qty,
          value: '1',
          weight: '0.06 lb',
          equipped: true,
          inside,
        });
      d.origin = { race: 'человек' };
      d.money = 100;
      d.equip = [
        clip('c2', 21),
        pat('p2', 'c2', 21),
        clip('c1', 21),
        pat('p1', 'c1', 15),
        {
          id: 'gun',
          name: 'Автомат 7.62мм',
          qty: 1,
          weight: '9 lb',
          equipped: true,
          worn: true,
          loaded: 'c1',
          weapons: [{ ranged: true, damage: '7d pi', range: '1000/4200', shots: '21(3)', rate_of_fire: '10', defaults: [{ type: 'dx' }] }],
        },
      ];
      const c = { id: 'magn', system: sys, name: 'Проба', view: 'witcher', data: d, fields: {} };
      for (const k of ['texts', 'facts', 'items', 'attacks', 'journal']) c[k] = [];
      await api.charSave(c);
    }, sys);
    await p.click('#goHome');
    await W(500);
    await p.click('[data-open="magn"]');
    await p.waitForSelector('.wv-page');
    await W(700);
    // (одинаковые обоймы — одним значком «×2», data-wvstk)
    // что видно: значок обоймы, слот, строка «Атаки» (той же функцией, что рисует лист), данные
    const see = () =>
      p.evaluate(async () => {
        const { Ammo } = await import('./util.js'),
          E = VTT.state.char.data.equip,
          i = E.findIndex(x => x.id === 'c1'),
          t = s => ((document.querySelector(s) || {}).textContent || '').trim(),
          row = document.createElement('div');
        row.innerHTML = String(
          Ammo.inline(
            E,
            E.find(x => x.id === 'gun')
          )
        );
        return [
          t(`.wv-inv :is([data-wvi="${i}"], [data-wvstk$=",${i}"]) .wv-q`),
          t('[data-wvslot="ammo"] .wv-cell .wv-q'),
          row.querySelector('.am-c b').textContent,
          String(E.find(x => x.id === 'p1').qty),
        ];
      });
    const all = async (n, v) => {
      const s = await see();
      ok(
        `${T} ${n}: ${v}`,
        s.every(x => x === String(v)),
        JSON.stringify(s)
      );
    };
    const fold = await p.$('.wv-inv [data-wvfold="eq"][aria-expanded="false"]');
    if (fold) await fold.click();
    await W(300);
    await all('расхождение в записи: везде патроны внутри', 15);
    ok(`${T} вторая обойма — «+1» в углу слота`, /\+1/.test(await p.innerText('[data-wvslot="ammo"] .wv-attm')));
    await p.screenshot({ path: path.join(SHOTS, `magn-${w}-${sys}.png`) });
    await p.click('.wv-inv [data-wvi="2"]');
    await W(300);
    ok(`${T} карточка: 15 из 21`, /15 из 21/i.test(await p.innerText('.wv-card .wv-ins')));
    await p.click('.wv-card [data-wvcard="3"]');
    await W(300);
    await p.click('.wv-card [data-geq="3|-1"]');
    await W(400);
    await all('− у патронов', 14);
    await p.click('.wv-card [data-geq="3|1"]');
    await W(400);
    await all('+ у патронов', 15);
    await p.fill('.wv-card [data-wvbuyq]', '10');
    await p.click('.wv-card [data-wvbuy]');
    await W(400);
    await all('докупка 10: вошло 6', 21);
    ok(
      `${T} остальные 4 рядом с обоймой`,
      await p.evaluate(() => VTT.state.char.data.equip.some(x => /Патроны/.test(x.name) && !x.inside && x.qty === 4))
    );
    await p.click('.wv-card [data-geq="3|1"]');
    await W(400);
    await all('+ сверх вместимости не проходит', 21);
    // «Выстрел» — кнопка строки «Атаки»; лист перерисовывается
    await p.evaluate(async () => {
      const { Ammo } = await import('./util.js'),
        { Chars } = await import('./data-io.js'),
        c = VTT.state.char,
        E = c.data.equip,
        d = document.createElement('div');
      d.innerHTML = String(
        Ammo.inline(
          E,
          E.find(x => x.id === 'gun')
        )
      );
      Ammo.ctx = { eq: E, save: () => Chars.commit(c) };
      document.body.append(d);
      d.querySelector('[data-am-n]').value = 5;
      d.querySelector('[data-am^="shot"]').click();
      d.remove();
    });
    await W(500);
    await all('«Выстрел» ×5', 16);
    await ctx.close();
  };
  await Promise.all([run(1440, 1000, 'gurps4'), run(1440, 1000, 'avpp'), run(390, 844, 'gurps4'), run(390, 844, 'avpp')]);
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`magn1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
