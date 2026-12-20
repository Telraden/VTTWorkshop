// Книга заклинаний (spellbook.js на каркасе book-frame.js): кнопка на листе и в окне персонажа, закладки школ, страницы,
// поиск и фильтры, карточка, сотворение тем же кодом, что в листе (списание маны), меню записи, Esc и возврат фокуса; 1440 и 390.
// Запуск (нужен сервер на 8765): node tools/tests/sbk1.js
const { chromium } = require('playwright');
require('./oldview'); // лист с вкладками («Старый» вид) у персонажей без выбранного вида
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const vw of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: vw > 500 ? 900 : 800 } })).newPage();
    p.on('pageerror', e => errs.push(vw + ': ' + e.message));
    p.on('dialog', d => d.accept());
    const W = (ms = 500) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    // маг АвПП: Магичность 3, Запас сил 20 (Мана), 30 заклинаний разных школ
    const names = await p.evaluate(async () => {
      const A = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(A),
        cp = n => {
          const x = JSON.parse(JSON.stringify(n));
          delete x.src;
          x.points = 4;
          return x;
        },
        mg = cp(L.traits.find(t => /^Magery/.test(t.name)));
      mg.levels = 3;
      delete mg.points;
      const want = ['Fireball', 'Ice Dagger', 'Lightning', 'Minor Healing', 'Light', 'Create Fire', 'Shape Fire', 'Ignite Fire'];
      const sp = want.map(n => L.spells.find(s => s.name === n)).filter(Boolean);
      for (const s of L.spells) if (sp.length < 30 && !sp.includes(s) && !(s.prereqs || s.prereq)) sp.push(s);
      const d = {
        total: 400,
        tl: 3,
        attrs: { iq: 5 },
        traits: [{ name: 'Запас сил 20 (Мана)', points: 60 }, mg],
        skills: [],
        spells: sp.map(cp),
        equip: [],
        conds: [],
      };
      GURPS4.calc(d);
      await api.charSave({ id: 'sbk1-c', name: 'Книжник', system: 'avpp', data: d, updated: new Date().toISOString() });
      return d.spells.map(s => s.name);
    });
    await p.reload();
    await W(1500);
    await p.click('.copen >> text=Книжник');
    await W(1200);
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    let found = false;
    for (const t of ['', ...tabs]) {
      if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(250);
      // кнопка во вкладке «Магия» (не в боковой колонке листа: там своя «Книга заклинаний», аудит 5)
      if (await p.$('#cv [data-sbook]:not(.srail-shop)')) {
        found = true;
        break;
      }
    }
    ok(
      `${vw}: на вкладке «Заклинания» есть «Книга заклинаний», старый список на месте`,
      found && (await p.$$eval('.g-sk tr[data-grec]', x => x.length)) === names.length
    );
    await p.click('#cv [data-sbook]:not(.srail-shop)');
    await W(700);
    const w = await p.$('.bf-win');
    ok(`${vw}: окно открылось`, !!w);
    const box = await w.boundingBox();
    ok(`${vw}: окно в пределах экрана`, box.x >= 0 && box.y >= 0 && box.x + box.width <= vw + 1, JSON.stringify(box));
    const tabN = await p.$$eval('.bf-tab', x => x.map(y => y.title || y.dataset.tip || ''));
    ok(`${vw}: закладки «Все» и школы`, tabN.length >= 3 && /^Все/.test(tabN[0]), tabN.slice(0, 5).join(' | '));
    // закладки и их счетчики видны по ширине целиком: правый край каждой закладки в видимой части колонки — под точкой
    // сама закладка, а не край экрана или полоса прокрутки страницы (аудит 12.12.2026: окно шириной 100vw уходило под полосу)
    const cut = await p.evaluate(() => {
      const sd = document.querySelector('.bf-side'),
        r = sd.getBoundingClientRect();
      return [...sd.querySelectorAll('.bf-tab')]
        .filter(t => {
          const q = t.getBoundingClientRect(),
            y = q.top + q.height / 2;
          if (y < r.top || y > r.bottom) return false;
          const at = document.elementFromPoint(q.right - 2, y);
          return !(at && t.contains(at));
        })
        .map(t => t.title || '?');
    });
    ok(`${vw}: закладки не обрезаны справа`, !cut.length, cut.slice(0, 4).join(', '));
    const cells = await p.$$eval('.sb-cell', x => x.length);
    const pg = await p.$eval('.bf-pg span', x => x.textContent).catch(() => '');
    ok(
      `${vw}: на странице часть заклинаний, есть «Страница 1 из N»`,
      cells > 0 && cells < names.length && /Страница 1 из \d/.test(pg),
      `${cells}, ${pg}`
    );
    await p.screenshot({ path: `tools/tests/sbk1/${vw}-all.png` });
    // листание: стрелка, колесо
    await p.click('[data-bfpg="1"]');
    await W(200);
    ok(`${vw}: стрелка — страница 2`, /Страница 2 из/.test(await p.$eval('.bf-pg span', x => x.textContent)));
    await p.hover('.bf-grid');
    await p.mouse.wheel(0, -120);
    await W(250);
    ok(`${vw}: колесо назад — страница 1`, /Страница 1 из/.test(await p.$eval('.bf-pg span', x => x.textContent)));
    // школа «Огонь»
    const fire = await p.$('.bf-tab[data-bft="Fire"]');
    ok(`${vw}: есть закладка «Огонь»`, !!fire);
    await fire.click();
    await W(300);
    const fn = await p.$$eval('.sb-cell b', x => x.map(y => y.textContent));
    ok(`${vw}: в «Огне» только огненные`, fn.length >= 3 && fn.length < names.length, fn.join(', '));
    ok(`${vw}: рамка огня`, (await p.$$eval('.sb-cell[data-sch="fire"]', x => x.length)) >= 1);
    // поиск (фокус в поле не теряется после перерисовки)
    await p.click('.bf-tab[data-bft="all"]');
    await W(200);
    await p.fill('[data-sbq]', 'огнен');
    await W(300);
    const q = await p.$$eval('.sb-cell b', x => x.map(y => y.textContent));
    ok(`${vw}: поиск «огнен»`, q.length >= 1 && q.every(t => /огн/i.test(t)), q.join(', '));
    ok(`${vw}: фокус остался в поиске`, await p.evaluate(() => document.activeElement && document.activeElement.matches('[data-sbq]')));
    await p.fill('[data-sbq]', '');
    await W(300);
    // атакующие
    if (await p.$('[data-sbatk]')) {
      await p.check('[data-sbatk]');
      await W(300);
      const a = await p.$$eval('.sb-cell', x => x.length);
      ok(`${vw}: фильтр «Атакующие»`, a >= 1 && a < cells);
      await p.uncheck('[data-sbatk]');
      await W(300);
    }
    // карточка и сотворение
    await p.fill('[data-sbq]', 'Огненный шар');
    await W(300);
    await p.click('.sb-cell >> nth=0');
    await W(300);
    ok(
      `${vw}: карточка выбранного`,
      !!(await p.$('.sb-card .sp-ctl button.roll')) && /Цена/.test(await p.$eval('.sb-card', x => x.textContent))
    );
    // ресурс заклинания по умолчанию — ЕУ (сменить можно кнопкой «⚡»): потрачено = ЕУ потеряно + маны убыло
    const spent = () =>
      p.evaluate(() => (Number(VTT.state.char.data.fpLost) || 0) + 20 - (VTT.state.char.data.res || []).find(r => r.name === 'Мана').v);
    const mana0 = await spent();
    await p.evaluate(() => (Math.random = () => 0.45)); // 3d6 = 9: обычный успех (критический ничего не стоит)
    // энергия 4: цена 4 − 1 за уровень 15+ (B236) = 3
    if (await p.$('.sb-card [data-en]')) await p.fill('.sb-card [data-en]', '4');
    await p.dblclick('.sb-cell >> nth=0');
    await W(1200);
    const mana1 = await spent();
    ok(`${vw}: двойной щелчок творит, ресурс списан тем же кодом`, mana1 > mana0, `потрачено ${mana0} → ${mana1}`);
    const fpNow = await p.evaluate(() => GURPS4.calc(VTT.state.char.data).fpCur);
    ok(`${vw}: окно перерисовалось после списания`, (await p.$eval('.sb-pools', x => x.textContent)).includes('ЕУ ' + fpNow), fpNow);
    await p.screenshot({ path: `tools/tests/sbk1/${vw}-cast.png` });
    // меню записи
    await p.click('.sb-cell >> nth=0', { button: 'right' });
    await W(250);
    ok(`${vw}: правая кнопка — меню записи`, !!(await p.$('.gx-menu [data-gxa="desc"]')));
    await p.keyboard.press('Escape');
    await W(200);
    ok(`${vw}: первый Esc закрыл только меню`, !(await p.$('.gx-menu')) && !!(await p.$('.bf-win')));
    // Esc закрывает и возвращает фокус на кнопку
    await p.focus('.sb-cell >> nth=0');
    await p.keyboard.press('Escape');
    await W(300);
    ok(`${vw}: Esc закрыл окно`, !(await p.$('.bf-win')));
    ok(`${vw}: фокус вернулся на кнопку`, await p.evaluate(() => document.activeElement && document.activeElement.matches('[data-sbook]')));
    if (vw > 500) {
      // окно персонажа на столе: та же кнопка
      await p.evaluate(() => VTT.Quick && VTT.Quick.win('sbk1-c'));
      await W(900);
      const qb = await p.$('.qwin [data-sbook]');
      ok(`${vw}: кнопка в окне персонажа`, !!qb);
      if (qb) {
        await qb.click();
        await W(600);
        ok(`${vw}: из окна персонажа открывается та же книга`, (await p.$$eval('.bf-win', x => x.length)) === 1);
      }
    }
    await p.close();
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`\n${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
