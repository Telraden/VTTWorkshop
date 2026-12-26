// Окно подбора заклинаний D&D 5.5e и PF2e: плашки кругов и рангов с числами, вкладки традиций, фильтры (школа, время,
// концентрация, доступность по классу и кругу), «Известные», добавление; 1440 и 390.
// Запуск (нужен сервер на 8765): node tools/tests/sb5.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 800],
  ]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    // --- D&D: волшебник 3 уровня
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="dnd2024"]');
    await W(2200);
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('dnd2024');
      await VTT.DND.lib(S).catch(() => {});
      const d = VTT.state.char.data;
      d.hist = [{ cls: 'wizard' }, { cls: 'wizard' }, { cls: 'wizard' }];
      d.base = { str: 8, dex: 12, con: 12, int: 16, wis: 10, cha: 8 };
      window.__S = S;
      VTT.SpellBrowse5.open({ S, c: VTT.state.char, kind: 'dnd' });
    });
    await W(1200);
    ok(`[${w}] D&D: окно открыто`, !!(await p.$('.sb')));
    const lv = await p.$$eval('.sb-lv .sb-t', x => x.map(y => y.textContent.trim()));
    ok(
      `[${w}] D&D: плашки Все, Заговоры, 1 круг, 2 круг (3-й нет: у волшебника 3 уровня круги до 2)`,
      lv[0].startsWith('Все') &&
        lv.some(t => t.startsWith('Заговоры')) &&
        lv.some(t => t.startsWith('1 круг')) &&
        lv.some(t => t.startsWith('2 круг')) &&
        !lv.some(t => t.startsWith('3 круг')),
      lv.join(' | ')
    );
    const mine = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    if (await p.isVisible('.sb-fb')) await p.click('.sb-fb'); // узкий экран: отборы под кнопкой
    await p.selectOption('.sb-av', '');
    await W(400);
    const all = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    ok(`[${w}] D&D: «Доступные персонажу» уже, чем «Все»`, mine > 20 && mine < all, `${mine} из ${all}`);
    await p.selectOption('.sb-av', 'mine');
    await p.selectOption('.sb-sch', 'Evocation');
    await W(400);
    const ev = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    ok(`[${w}] D&D: школа «Воплощение» сужает список`, ev > 0 && ev < mine, String(ev));
    await p.selectOption('.sb-sch', '');
    await p.selectOption('.sb-cr', 'c');
    await W(400);
    const cc = await p.$$eval('.sb-row', x => x.every(r => /К<\/small>|title="Концентрация"/.test(r.innerHTML)));
    ok(`[${w}] D&D: «Концентрация» оставляет только такие заклинания`, cc);
    await p.selectOption('.sb-cr', '');
    await p.click('.sb-lv .sb-t:nth-child(3)');
    await W(400);
    ok(
      `[${w}] D&D: плашка круга показывает только его`,
      await p.$$eval('.sb-row .sb-chip.lv', x => x.length > 0 && x.every(c => c.textContent.trim() === '0' || c.textContent.trim() === '1'))
    );
    await p.click('.sb-lv .sb-t:nth-child(1)');
    const before = await p.evaluate(() => VTT.state.char.data.spells.length);
    await p.click('.sb-row [data-sba] >> nth=0');
    await W(500);
    const after = await p.evaluate(() => VTT.state.char.data.spells.length);
    ok(`[${w}] D&D: «Добавить» кладет заклинание, окно остается`, after === before + 1 && !!(await p.$('.sb')), `${before} → ${after}`);
    await p.selectOption('.sb-kn', 'only');
    await W(400);
    ok(`[${w}] D&D: «Только известные» — одно`, (await p.$$('.sb-row')).length === 1);
    await p.screenshot({ path: `tools/tests/out/sb5-dnd-${w}.png` });
    await p.click('.sb-ok');
    await W(600);
    ok(`[${w}] D&D: «Готово» закрывает окно`, !(await p.$('.sb')));
    // --- PF2e
    await p.evaluate(() => VTT.go('home'));
    await W(900);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="pf2e"]');
    await W(2200);
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('pf2e');
      await VTT.PF2.lib(S).catch(() => {});
      VTT.SpellBrowse5.open({ S, c: VTT.state.char, kind: 'pf2' });
    });
    await W(1200);
    ok(`[${w}] PF2e: окно открыто`, !!(await p.$('.sb')));
    const rk = await p.$$eval('.sb-lv .sb-t', x => x.map(y => y.textContent.trim()));
    ok(
      `[${w}] PF2e: плашки Заговоры и ранги`,
      rk.some(t => t.startsWith('Заговоры')) && rk.some(t => t.startsWith('Ранг 1')),
      rk.slice(0, 5).join(' | ')
    );
    const tr = await p.$$eval('.sb-tr .sb-t', x => x.map(y => y.textContent.trim()));
    ok(
      `[${w}] PF2e: вкладки традиций`,
      ['Тайная', 'Божественная', 'Оккультная', 'Природная'].every(t => tr.includes(t)),
      tr.join(' | ')
    );
    const nAll = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    await p.click('.sb-tr .sb-t:nth-child(2)');
    await W(400);
    const nAr = Number((await p.$eval('.sb-n', x => x.textContent)).replace(/\D/g, ''));
    ok(`[${w}] PF2e: традиция «Тайная» сужает список`, nAr > 20 && nAr < nAll, `${nAr} из ${nAll}`);
    await p.fill('.sb-q', 'fire');
    await W(400);
    ok(`[${w}] PF2e: поиск по названию`, (await p.$$('.sb-row')).length > 0);
    const dm = await p.evaluate(() => ({
      sx: document.documentElement.scrollWidth > innerWidth + 2,
      r: Math.round(document.querySelector('.sb').getBoundingClientRect().right),
      vw: innerWidth,
    }));
    ok(`[${w}] PF2e: окно помещается, без прокрутки вбок`, dm.r <= dm.vw + 1 && !dm.sx, JSON.stringify(dm));
    await p.screenshot({ path: `tools/tests/out/sb5-pf2-${w}.png` });
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`sb5: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
