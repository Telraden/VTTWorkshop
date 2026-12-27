// GURPS и АвПП: «Подходящие навыки» оружия списком «навык — формула» (gurps-fit.js) и короткие описания вещей без чисел карточки
// (замечания автора 27.12.2026): карточка вещи, окно покупки, данные desc.json.
// Запуск (нужен сервер на 8765): node tools/tests/fit1.js [папка для снимков]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    out = process.argv[2],
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  for (const [w, sys, item, theme] of [
    [1440, 'gurps4', 'Short Baton', 'dark'],
    [390, 'gurps4', 'Short Baton', 'light'],
    [1440, 'avpp', 'Копье', 'light'],
    [390, 'avpp', 'Копье', 'dark'],
  ]) {
    const T = `${w} ${sys}:`,
      p = await b.newPage({ viewport: { width: w, height: 1000 }, deviceScaleFactor: out ? 2 : 1, colorScheme: theme }),
      W = (ms = 500) => p.waitForTimeout(ms);
    p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8765/index.html');
    await W(1500);
    const data = await p.evaluate(
      async ([sys, item]) => {
        const S = await VTT.Sys.get(sys),
          G = VTT.GURPS4;
        await G.lib(S);
        const L = S.lib.equipment,
          { fitRows } = await import('./gurps-fit.js'),
          d = G.blank(S);
        d.money = 5000;
        d.equip = [{ ...structuredClone(L.find(e => e.name === item)), id: 'q0', qty: 1, equipped: true, worn: false }];
        const c = { id: 'fit', name: 'Навыки', system: sys, view: 'witcher', data: d, fields: {} };
        for (const k of ['texts', 'items', 'attacks', 'journal', 'facts']) c[k] = [];
        await api.charSave(c);
        Object.assign(VTT.state, { char: c, charId: c.id, sys: S, view: 'char' });
        VTT.go('char');
        const all = L.map(e => [e, fitRows(S, e)]);
        return {
          empty: all
            .filter(([e, R]) => (e.weapons || []).some(w => (w.defaults || []).some(x => x.type === 'skill')) && !R.length)
            .map(([e]) => e.name),
          latin: all.filter(([, R]) => R.some(r => /[a-z]{3}/i.test(r.n + r.f))).map(([e]) => e.name),
          desc: L.map(e => [e.name, G.descOf(S, e)]).filter(([, t]) =>
            /Годится для навыков|оружие ближнего боя\.|(^|[\s.])Вес [\d,]+ фунт/.test(t)
          ),
        };
      },
      [sys, item]
    );
    ok(`${T} у каждого оружия с навыком есть список`, !data.empty.length, data.empty.join(', '));
    ok(`${T} названия навыков по-русски`, !data.latin.length, data.latin.join(', '));
    ok(`${T} в описаниях нет веса и перечня навыков фразой`, !data.desc.length, JSON.stringify(data.desc.slice(0, 3)));
    await W(1300);
    const id = await p.$$eval('.wv-nav .wv-tab', B => B.find(x => /Инвентарь/.test(x.textContent)).dataset.ptab);
    await p.click(`.wv-nav .wv-tab[data-ptab="${id}"]`);
    await W();
    await p.click('.wv-inv [data-wvi="0"]');
    await W();
    if (!(await p.$('.wv-card'))) {
      await p.click('.wv-inv [data-wvi="0"]');
      await W();
    }
    const card = await p.$$eval('.wv-card .wv-fr', A => A.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(
      `${T} карточка: навыки строками с формулой`,
      sys === 'avpp'
        ? card.length === 2 && /^Копье ЛВ −5; Посох −2; Древковое оружие −4$/.test(card[0])
        : card.length === 2 &&
            /^Нож ЛВ −4; Дага, Короткий меч, Силовой меч −3$/.test(card[0]) &&
            /^Короткий меч ЛВ −5; Палаш −2/.test(card[1]),
      card.join(' | ')
    );
    const fits = await p.$$eval('.wv-card .wv-fr > *', A => A.every(x => x.scrollWidth <= x.clientWidth + 1));
    ok(`${T} текст помещается`, fits);
    ok(
      `${T} в описании нет повтора чисел`,
      !/Урон |Вес \d|Досягаемость/.test(await p.$$eval('.wv-card .wv-desc', A => A.map(x => x.innerText).join()))
    );
    if (out) await (await p.$('.wv-card')).screenshot({ path: `${out}/fit-card-${w}-${sys}.png` });
    await p.keyboard.press('Escape');
    await W(300);
    await p.locator('text=Добавить или купить предмет').locator('visible=true').first().click();
    await W(1200);
    await p
      .locator('input[type=search], .cp-q')
      .locator('visible=true')
      .last()
      .fill(sys === 'avpp' ? 'Копье' : 'Парашют');
    await W(900);
    await p.locator('.cp-list li').first().click();
    await W(600);
    const buy = await p.locator('.cp-r').locator('visible=true').last().innerText();
    ok(
      `${T} окно покупки: ${sys === 'avpp' ? 'навыки' : 'описание вещи'}`,
      sys === 'avpp' ? /Подходящие навыки/i.test(buy) && /Древковое оружие −4/.test(buy) : /Раскрывается не раньше 80 ярдов/.test(buy),
      buy.slice(0, 400)
    );
    if (out) await p.screenshot({ path: `${out}/fit-buy-${w}-${sys}.png` });
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`fit1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
