// sbk2: книга заклинаний D&D и PF2e (app/spellbook-d20.js, 22.12.2026, решение автора «все делаем») на каркасе book-frame.js:
// кнопка «Книга заклинаний» во вкладке «Заклинания» листа, закладки по кругам или рангам, поиск, карточка со свойствами и
// описанием, «Сотворить» списывает ячейку (D&D) или очко фокуса (PF2e) и пишет в чат, заговор ячейку не тратит, клавиша P
// открывает и закрывает книгу, у GURPS остается своя книга (подмена по alt не трогает).
// Запуск (нужен сервер на 8765): node tools/tests/sbk2.js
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
  for (const sys of ['dnd2024', 'pf2e']) {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    p.on('pageerror', e => errs.push(sys + ': ' + e.message));
    const W = (ms = 400) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1200);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2000);
    const made = await p.evaluate(async sys => {
      const S = await Sys.get(sys),
        c = state.char,
        d = c.data,
        L = S.lib.spells;
      delete c.wiz;
      c.name = 'Книжник';
      if (sys === 'dnd2024') {
        d.hist = Array.from({ length: 5 }, () => ({ cls: 'wizard' }));
        d.spells = ['fire-bolt', 'light', 'magic-missile', 'shield', 'fireball'].filter(id => L.some(s => s.id === id));
        d.slotsUsed = [];
      } else {
        const foc = L.find(s => s.focus && !s.cantrip),
          can = L.find(s => s.cantrip),
          r1 = L.find(s => !s.cantrip && !s.focus && s.rank === 1),
          r3 = L.find(s => s.id === 'fireball');
        d.spells = [can, r1, r3, foc].filter(Boolean).map(s => s.id);
        d.slots = { 1: 2, 3: 1 };
        d.slotsUsed = {};
        d.focus = { max: 1, used: 0 };
      }
      await api.charSave(c);
      await VTT.go('char', { charId: c.id, tab: 'sheet' });
      return { id: c.id, spells: d.spells };
    }, sys);
    await W(1000);
    ok(sys + ': заклинания для проверки есть', made.spells.length >= 4, made.spells);
    // вкладка «Заклинания» листа и кнопка книги
    await p.$eval('.stabs [data-ptab]:has-text("Маги"), .stabs [data-ptab]:has-text("Заклин")', x => x.click()).catch(() => 0);
    await W(600);
    const btn = await p.$('[data-sbook]');
    ok(sys + ': кнопка «Книга заклинаний» в листе', !!btn);
    if (btn) await btn.click();
    await W(1500);
    let st = await p.evaluate(() => {
      const w = document.querySelector('.bf-win, [data-book]');
      return (
        w && {
          book: w.dataset.book,
          tabs: [...w.querySelectorAll('.bf-tab')].map(x => x.dataset.bft),
          cells: w.querySelectorAll('.sb-cell').length,
          head: (w.querySelector('.sb-pools') || {}).textContent,
        }
      );
    });
    ok(sys + ': открылась книга spells5', st && st.book === 'spells5', st);
    ok(sys + ': все заклинания значками', st && st.cells === made.spells.length, st);
    ok(
      sys + ': закладки — все, заговоры, ' + (sys === 'pf2e' ? 'ранги и фокусные' : 'круги'),
      st && st.tabs[0] === 'all' && st.tabs.includes('c') && st.tabs.includes('3') && (sys !== 'pf2e' || st.tabs.includes('f')),
      st && st.tabs
    );
    ok(
      sys + ': в шапке ' + (sys === 'pf2e' ? 'ячейки и фокус' : 'СЛ и ячейки'),
      st && (sys === 'pf2e' ? /фокус 1\/1/ : /СЛ \d+/).test(st.head || ''),
      st && st.head
    );
    // закладка 3 круга или ранга: одно заклинание
    await p.click('.bf-tab[data-bft="3"]');
    await W(500);
    ok(sys + ': закладка «3» — одно заклинание', (await p.$$('.sb-cell')).length === 1);
    // карточка: свойства, описание, «Сотворить»
    await p.click('.sb-cell');
    await W(500);
    st = await p.evaluate(() => {
      const c = document.querySelector('.sb-card');
      return (
        c && {
          dl: c.querySelector('.sb-dl').textContent,
          desc: c.querySelector('.sb-desc').textContent.length,
          btn: !!c.querySelector('[data-sc5]:not([disabled])'),
        }
      );
    });
    ok(sys + ': карточка со свойствами, описанием и «Сотворить»', st && /Дистанция/.test(st.dl) && st.desc > 40 && st.btn, st);
    const chat0 = await p.evaluate(() => (window.Chat && Chat.list ? Chat.list().length : -1));
    await p.click('.sb-card [data-sc5]');
    await W(900);
    await p.evaluate(() => document.querySelector('#mdl:not([hidden]) [data-mclose], .mdl [data-mclose]')?.click());
    const used = await p.evaluate(() => JSON.stringify(state.char.data.slotsUsed));
    ok(
      sys + ': ячейка 3 ' + (sys === 'pf2e' ? 'ранга' : 'круга') + ' списана',
      sys === 'pf2e' ? /"3":1/.test(used) : JSON.parse(used)[2] === 1,
      used
    );
    st = await p.evaluate(() => {
      const c = document.querySelector('.sb-card [data-sc5]');
      return { dis: !c || c.disabled, win: !!document.querySelector('.sb-card') };
    });
    ok(
      sys + ': ' + (sys === 'pf2e' ? 'ячеек 3 ранга больше нет — кнопка выключена' : 'книга осталась открытой'),
      sys === 'pf2e' ? st.win && st.dis : st.win,
      st
    );
    void chat0;
    // заговор ячейку не тратит
    await p.click('.bf-tab[data-bft="c"]');
    await W(500);
    await p.click('.sb-cell');
    await W(400);
    const before = await p.evaluate(() => JSON.stringify([state.char.data.slotsUsed, state.char.data.focus]));
    await p.click('.sb-card [data-sc5]');
    await W(900);
    await p.evaluate(() => document.querySelector('#mdl:not([hidden]) [data-mclose], .mdl [data-mclose]')?.click());
    await p.keyboard.press('Escape');
    await W(300);
    ok(
      sys + ': заговор ячейку не тратит',
      before === (await p.evaluate(() => JSON.stringify([state.char.data.slotsUsed, state.char.data.focus])))
    );
    if (sys === 'pf2e') {
      if (!(await p.$('.bf-tab[data-bft="f"]'))) {
        await p.evaluate(id => SpellBook.open(id), made.id);
        await W(900);
      }
      await p.click('.bf-tab[data-bft="f"]');
      await W(500);
      await p.click('.sb-cell');
      await W(400);
      await p.click('.sb-card [data-sc5]');
      await W(900);
      await p.evaluate(() => document.querySelector('#mdl:not([hidden]) [data-mclose], .mdl [data-mclose]')?.click());
      ok('pf2e: фокусное тратит очко фокуса', (await p.evaluate(() => state.char.data.focus.used)) === 1);
    }
    // поиск
    if (!(await p.$('[data-sbq]'))) {
      await p.evaluate(id => SpellBook.open(id), made.id);
      await W(900);
    }
    await p.click('.bf-tab[data-bft="all"]');
    await W(400);
    await p.fill('[data-sbq]', 'fireball');
    await W(600);
    ok(sys + ': поиск по названию', (await p.$$('.sb-cell')).length === 1);
    // клавиша P закрывает и открывает
    await p.evaluate(() => {
      BookFrame.close();
      document.activeElement && document.activeElement.blur();
    });
    await W(300);
    await p.keyboard.press('p');
    await W(1200);
    ok(sys + ': P открывает книгу', (await p.evaluate(() => BookFrame.win() && BookFrame.cur().id)) === 'spells5');
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('p');
    await W(600);
    ok(sys + ': P закрывает книгу', !(await p.evaluate(() => !!BookFrame.win())));
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs);
  console.log(`sbk2: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
