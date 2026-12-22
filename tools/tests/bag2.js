// bag2: сумки у D&D и PF2e (app/bag-bar.js, 22.12.2026, решение автора «все делаем»): ряд значков в листе, «Весь инвентарь»
// без надетого, окно сумки, вес (фунты D&D, массивность PF2e) и монеты в подвале, сбросить и поднять сумку (поле dropped),
// клавиша B. У FoM2 сумок нет.
// Запуск (нужен сервер на 8765): node tools/tests/bag2.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + (c ? '' : ' ' + JSON.stringify(info).slice(0, 300)));
  };
  const errs = [];
  const fresh = async sys => {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(sys + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(2000);
    return p;
  };
  for (const sys of ['dnd2024', 'pf2e']) {
    const p = await fresh(sys);
    const W = (ms = 400) => p.waitForTimeout(ms);
    const made = await p.evaluate(async sys => {
      const S = await Sys.get(sys),
        c = state.char,
        d = c.data,
        L = S.lib.equipment || S.lib.items || [],
        pick = re => structuredClone(L.find(e => re.test(e.id || '') || re.test(e.name || '')) || null);
      delete c.wiz;
      c.name = 'Сумочник';
      const armor = pick(/^chain-mail$|^leather-armor$|^leather$/i),
        sword = pick(/^longsword$/i),
        pack = pick(/^backpack$/i),
        rope = pick(/rope/i),
        torch = pick(/^torch$/i);
      if (!armor || !sword || !pack || !rope || !torch) return { miss: [armor, sword, pack, rope, torch].map(x => !!x) };
      const U = (e, o) => Object.assign(e, { uid: 'u' + Math.random().toString(36).slice(2, 8), qty: 1 }, o);
      d.equip = [
        U(armor, sys === 'pf2e' ? { worn: true } : { equipped: true }),
        U(sword, sys === 'pf2e' ? { worn: true } : { equipped: true }),
        U(pack, { box: true }),
        U(rope, {}),
        U(torch, { qty: 3 }),
      ];
      if (sys === 'pf2e') d.equip.slice(2).forEach(e => (e.worn = false));
      d.equip[3].inside = d.equip[2].uid;
      d.coins = { gp: 12, sp: 5 };
      await api.charSave(c);
      await VTT.go('char', { charId: c.id, tab: 'sheet' });
      return { id: c.id, pack: d.equip[2].uid };
    }, sys);
    if (made.miss) {
      ok(sys + ': вещи для проверки есть в библиотеке', false, made.miss);
      await p.close();
      continue;
    }
    await W(1200);
    const bar = await p.evaluate(() => [...document.querySelectorAll('#bagBar [data-bbag]')].map(x => x.getAttribute('aria-label')));
    ok(
      sys + ': ряд сумок в листе — рюкзак и «Весь инвентарь»',
      bar.length === 2 && /Весь инвентарь: 2 вещи/.test(bar[1]) && /1 вещь/.test(bar[0]),
      bar
    );
    await p.click('#bagBar [data-bbag="all"]');
    await W(500);
    let st = await p.evaluate(() => {
      const w = document.querySelector('.bgw[data-bag="all"]');
      return (
        w && {
          cells: w.querySelectorAll('.bgw-c[data-bi]').length,
          foot: w.querySelector('.bgw-f').textContent.replace(/\s+/g, ' '),
          labs: [...w.querySelectorAll('.bgw-c[data-bi]')].map(x => x.getAttribute('aria-label')),
        }
      );
    });
    ok(
      sys + ': «Весь инвентарь» — без надетого доспеха и меча (веревка из рюкзака и факелы)',
      st && st.cells === 2 && /3 шт/.test(st.labs[1]),
      st
    );
    ok(
      sys + ': подвал — ' + (sys === 'pf2e' ? 'массивность' : 'фунты') + ' и монеты',
      st && (sys === 'pf2e' ? /массивность/ : /фнт\./).test(st.foot) && /12 зм 5 см/.test(st.foot),
      st && st.foot
    );
    await p.click(`#bagBar [data-bbag="${made.pack}"]`);
    await W(500);
    st = await p.evaluate(k => {
      const w = document.querySelector(`.bgw[data-bag="${k}"]`);
      return w && { cells: w.querySelectorAll('.bgw-c[data-bi]').length, foot: w.querySelector('.bgw-f').textContent.replace(/\s+/g, ' ') };
    }, made.pack);
    ok(sys + ': окно рюкзака — веревка внутри', st && st.cells === 1 && /1 вещь/.test(st.foot), st);
    // сбросить и поднять сумку через меню настроек
    await p.click(`.bgw[data-bag="${made.pack}"] [data-bgset]`);
    await W(250);
    await p.click(`.bgw[data-bag="${made.pack}"] [data-bgm="drop"]`);
    await W(600);
    let dd = await p.evaluate(() => state.char.data.equip.map(e => [e.dropped, e.equipped]));
    ok(sys + ': сумка сброшена полем dropped', dd[2][0] === true && dd[2][1] !== false, dd[2]);
    await p.click(`.bgw[data-bag="${made.pack}"] [data-bgset]`);
    await W(250);
    await p.click(`.bgw[data-bag="${made.pack}"] [data-bgm="drop"]`);
    await W(600);
    dd = await p.evaluate(() => state.char.data.equip.map(e => !!e.dropped));
    ok(sys + ': сумка поднята', dd[2] === false, dd);
    // клавиша B закрывает окна и открывает снова
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('b');
    await W(500);
    ok(sys + ': B закрывает окна сумок', (await p.$$('.bgw')).length === 0);
    await p.keyboard.press('b');
    await W(700);
    ok(sys + ': B открывает сумки', (await p.$$('.bgw')).length >= 1);
    await p.close();
  }
  // FoM2: сумок нет
  {
    const p = await fresh('fom2');
    ok('FoM2: ряда сумок нет', !(await p.$('#bagBar:not([hidden]) [data-bbag]')));
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs);
  console.log(`bag2: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
