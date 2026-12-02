// Справочник мира на столе: папки по темам (разделы лора: Боги, Фракции…), поиск, число страниц, окно чтения страницы на столе,
// игроку не показываются страницы только для ведущего; плитки обзора в компендиуме.
// Запуск (нужен сервер на 8765): node tools/tests/ref1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 600) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.csys = 'dnd2024';
    VTT.Table.kit.draw();
  });
  // вкладка «Справочник правил»
  await p.click('[data-ttab="comp"]').catch(async () => {
    await p.evaluate(() => VTT.Table.kit.side && 0);
  });
  await W(1500);
  const has = await p.$('.trf-tree');
  ok('во вкладке «Справочник» есть справочник мира с папками', !!has);
  if (has) {
    const f = await p.$$eval('.trf-f', x =>
      x.map(d => d.querySelector('summary b').textContent.trim() + ':' + d.querySelector('summary small').textContent.trim())
    );
    ok(
      'папки по темам: Боги, Регионы, Фракции…',
      f.some(x => x.startsWith('Боги')) && f.some(x => x.startsWith('Регионы')) && f.length >= 8,
      f.slice(0, 6).join(' | ')
    );
    ok('в «Страниц:» общее число', /Страниц: \d{3}/.test(await p.$eval('.trf-top ~ p', x => x.textContent)));
    // поиск
    await p.fill('[data-trfq]', 'Торм');
    await W(700);
    const n = await p.$$eval('.trf-p', x => x.length);
    ok('поиск сужает список страниц; папки раскрыты', n > 0 && n < 40 && (await p.$$eval('.trf-f[open]', x => x.length)) > 0, String(n));
    ok('фокус остался в поле поиска', await p.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-trfq')));
    // чтение страницы на столе
    await p.click('.trf-p >> nth=0');
    await W(500);
    const win = await p
      .$eval('.trf-win', x => ({ t: x.querySelector('.qw-nm').textContent, len: x.querySelector('.trf-body').textContent.length }))
      .catch(() => null);
    ok('страница читается в окне на столе, стол остался', win && win.len > 50 && !!(await p.$('.tb-cv')), JSON.stringify(win));
    await p.keyboard.press('Escape');
    await W(300);
    ok('Esc закрывает окно чтения', !(await p.$('.trf-win')));
    // у игрока нет страниц только для ведущего
    const gmOnly = await p.evaluate(async () => {
      const L = VTT.Lore,
        id = [...document.querySelectorAll('.trf-p')].length,
        b = L.book(L.books().find(x => /Забытые/.test(x.name)).id);
      return { total: (b.pages || []).length, gm: (b.pages || []).filter(x => x.gm).length, shown: id };
    });
    ok(
      'данные: книга читается через Lore.read, секретные страницы для игрока недоступны',
      await p.evaluate(() => {
        const L = VTT.Lore,
          b = L.book(L.books()[0].id),
          s = (b.pages || []).find(x => x.gm);
        return !s || L.read(b.id, s.id, 'players') === null;
      }),
      JSON.stringify(gmOnly)
    );
  }
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`ref1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
