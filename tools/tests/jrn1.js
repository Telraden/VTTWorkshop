// Журнал мира на столе (как журнал Foundry): одно окно с папками слева и страницей справа, поиск, предыдущая/следующая страница,
// назад по прочитанному, ссылки [[…]] в тексте, перенос и размер окна запоминаются; на узком экране одна колонка.
// Окно записи лора поверх стола: «Новая запись» и «Открыть запись» без ухода со стола, запись сохраняется в лоре.
// Запуск (нужен сервер на 8765): node tools/tests/jrn1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const W = (p, ms = 500) => p.waitForTimeout(ms);
  async function fresh(width, height) {
    const p = await (await b.newContext({ viewport: { width, height } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(p, 1500);
    await p.evaluate(() => VTT.go('table'));
    await W(p, 1500);
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      TS.sc.csys = 'dnd2024';
      VTT.Table.kit.draw();
    });
    await p.click('[data-ttab="comp"]').catch(() => {});
    await W(p, 1500);
    return p;
  }
  // ---------- 1440 ----------
  let p = await fresh(1440, 900);
  ok('в панели справочника есть кнопка «Журнал»', !!(await p.$('[data-trfj]')));
  await p.click('[data-trfj]');
  await W(p, 600);
  const win = await p.$('.jr-win');
  ok('окно журнала: слева дерево папок, справа страница', !!win && !!(await p.$('.jr-l .jr-tree')) && !!(await p.$('.jr-r .trf-body')));
  const g1 = await p.$eval('.jr-g', x => getComputedStyle(x).gridTemplateColumns.split(' ').length);
  ok('две колонки на широком экране', g1 === 2, String(g1));
  const nFold = await p.$$eval('.jr-tree .trf-f', x => x.length);
  ok('папки с числом страниц', nFold >= 8 && (await p.$eval('.jr-tree summary small', x => /\d/.test(x.textContent))), String(nFold));
  // поиск в окне
  await p.fill('[data-jrq]', 'Торм');
  await W(p, 400);
  const nSearch = await p.$$eval('.jr-p', x => x.length);
  ok('поиск в окне сужает список', nSearch > 0 && nSearch < 40, String(nSearch));
  await p.fill('[data-jrq]', '');
  await W(p, 300);
  // открыть страницу
  await p.$$eval('.jr-tree .trf-f', x => x.forEach(d => (d.open = true)));
  await p.click('.jr-p >> nth=2');
  await W(p, 400);
  const t1 = await p.$eval('.jr-win .qw-nm', x => x.textContent);
  const len = await p.$eval('.jr-win .trf-body', x => x.textContent.length);
  ok('страница открылась справа: заголовок и текст', t1 && len > 50, `${t1} · ${len}`);
  ok('выбранная страница подсвечена в списке', (await p.$$eval('.jr-p.on', x => x.length)) === 1);
  // следующая и предыдущая
  const pos1 = await p.$eval('.jr-pos', x => x.textContent);
  await p.click('[data-jrnext]');
  await W(p, 300);
  const t2 = await p.$eval('.jr-win .qw-nm', x => x.textContent);
  ok('«Следующая» открывает соседнюю страницу', t2 !== t1, `${t1} → ${t2} (${pos1})`);
  await p.click('[data-jrprev]');
  await W(p, 300);
  ok('«Предыдущая» возвращает', (await p.$eval('.jr-win .qw-nm', x => x.textContent)) === t1);
  // назад/вперед по прочитанному
  await p.click('[data-jrback]');
  await W(p, 300);
  const tb = await p.$eval('.jr-win .qw-nm', x => x.textContent);
  ok('«Назад» идет по истории прочитанного', tb === t2, tb);
  await p.click('[data-jrfwd]');
  await W(p, 300);
  ok('«Вперед» возвращает', (await p.$eval('.jr-win .qw-nm', x => x.textContent)) === t1);
  // ссылка в тексте: страница со ссылкой [[…]]
  const linkTest = await p.evaluate(async () => {
    const L = VTT.Lore;
    for (const bk of L.books()) {
      const B = L.book(bk.id);
      for (const pg of B.pages || []) {
        const m = /\[\[([^\]|]{1,80})/.exec(pg.html || '');
        if (m && !/^\s*\/(r|б)\s/i.test(m[1]) && L.resolve(B.id, m[1])) return { book: B.id, id: pg.id, to: m[1] };
      }
    }
    return null;
  });
  if (linkTest) {
    await p.evaluate(async t => {
      const { TableRef } = await import('./table-ref.js');
      TableRef.state.book = t.book;
      TableRef.read(t.id);
    }, linkTest);
    await W(p, 500);
    const a = await p.$('.jr-win a.lk:not(.miss)');
    const before = await p.$eval('.jr-win .qw-nm', x => x.textContent);
    if (a) {
      await a.click();
      await W(p, 400);
      const after = await p.$eval('.jr-win .qw-nm', x => x.textContent);
      ok('ссылка в тексте открывает страницу справочника', after && after !== before, `${before} → ${after}`);
    } else ok('ссылка в тексте открывает страницу справочника', false, 'нет ссылки на странице ' + before);
  } else ok('ссылка в тексте открывает страницу справочника', true, '(в книгах нет ссылок [[…]] — пропущено)');
  // перенос и размер
  const box0 = await p.$eval('.jr-win', x => {
    const r = x.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await p.mouse.move(box0.x + 200, box0.y + 14);
  await p.mouse.down();
  await p.mouse.move(box0.x + 260, box0.y + 54, { steps: 5 });
  await p.mouse.up();
  await W(p, 500);
  const box1 = await p.$eval('.jr-win', x => {
    const r = x.getBoundingClientRect();
    return { x: r.left, y: r.top };
  });
  ok('окно переносится за шапку', Math.abs(box1.x - box0.x - 60) < 6 && Math.abs(box1.y - box0.y - 40) < 6, JSON.stringify([box0, box1]));
  // размер — ручкой в углу (окно на общем механизме win-float.js; он помнит размер, заданный мышью)
  const gr = await p.evaluate(() => {
    const w = document.querySelector('.jr-win'),
      g = [...document.querySelectorAll('.wf-grip')].find(x => x._wfFor === w),
      r = w.getBoundingClientRect(),
      q = g && g.getBoundingClientRect();
    return { w: r.width, h: r.height, x: q ? q.left + q.width / 2 : r.right - 4, y: q ? q.top + q.height / 2 : r.bottom - 4 };
  });
  await p.mouse.move(gr.x, gr.y);
  await p.mouse.down();
  await p.mouse.move(gr.x + (700 - gr.w) / 2, gr.y + (500 - gr.h) / 2, { steps: 4 });
  await p.mouse.move(gr.x + 700 - gr.w, gr.y + 500 - gr.h, { steps: 4 });
  await p.mouse.up();
  await W(p, 700);
  const saved = await p.evaluate(async () => await api.kvGet('journal-win', null));
  ok(
    'положение и размер сохранены',
    saved && Math.abs(saved.w - 700) < 4 && Math.abs(saved.h - 500) < 4 && Math.abs(saved.x - box1.x) < 4,
    JSON.stringify(saved)
  );
  await p.keyboard.press('Escape');
  await W(p, 300);
  ok('Esc закрывает окно', !(await p.$('.jr-win')));
  await p.click('[data-trfj]');
  await W(p, 500);
  const re = await p.$eval('.jr-win', x => {
    const r = x.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
  ok('при новом открытии окно такого же размера', Math.abs(re.w - 700) < 6 && Math.abs(re.h - 500) < 6, JSON.stringify(re));
  await p.keyboard.press('Escape');
  await W(p, 200);
  // ---------- окно записи лора поверх стола ----------
  const hasCamp = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    if (!TS.store.camp) {
      const c = VTT.Lore.newCampaign('Тестовая кампания', 'dnd2024');
      TS.store.camp = c.id;
    }
    VTT.Table.kit.draw();
    return TS.store.camp;
  });
  ok('есть кампания для записей', !!hasCamp);
  await p.click('[data-ttab="journal"]').catch(() => {});
  await W(p, 600);
  const before = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    return { url: location.href, n: VTT.Lore.book(TS.store.camp).pages.length, view: VTT.state.view };
  });
  const bn = await p.$('[data-tjnew]');
  ok('на столе есть «Новая запись»', !!bn);
  if (bn) {
    await bn.click();
    await W(p, 700);
    const after = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return { url: location.href, n: VTT.Lore.book(TS.store.camp).pages.length, view: VTT.state.view };
    });
    ok(
      '«Новая запись» открыла окно, а не экран «Лор»',
      !!(await p.$('.lw-win')) && after.view === 'table' && after.url === before.url,
      JSON.stringify(after)
    );
    ok('запись создана в книге кампании', after.n === before.n + 1);
    await p.fill('[data-lwt]', 'Тест журнала');
    await p.fill('[data-lwc]', 'Журнал');
    await p.click('[data-lwe]');
    await p.keyboard.type('Первая строка записи.');
    await W(p, 500);
    const pg = await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      return VTT.Lore.book(TS.store.camp).pages.find(x => x.title === 'Тест журнала') || null;
    });
    ok('название, раздел и текст сохранены сразу', pg && pg.cat === 'Журнал' && /Первая строка/.test(pg.html), pg && pg.html);
    ok('новая запись по умолчанию скрыта от игроков', pg && pg.gm === true);
    await p.check('[data-lwp]');
    await W(p, 300);
    ok(
      'галочка «Показывать игрокам» снимает скрытие',
      await p.evaluate(async () => {
        const { TS } = await import('./table-state.js');
        return VTT.Lore.book(TS.store.camp).pages.find(x => x.title === 'Тест журнала').gm === false;
      })
    );
    await p.click('[data-lwx]');
    await W(p, 300);
    ok('окно записи закрылось, стол на месте', !(await p.$('.lw-win')) && (await p.evaluate(() => VTT.state.view)) === 'table');
    // открыть существующую
    await p.evaluate(async () => {
      const { TS } = await import('./table-state.js');
      const pg = VTT.Lore.book(TS.store.camp).pages.find(x => x.title === 'Тест журнала');
      VTT.Lore.openWindow({ book: TS.store.camp, id: pg.id });
    });
    await W(p, 500);
    ok(
      'открытие существующей записи — то же окно с ее текстом',
      (await p.$eval('[data-lwt]', x => x.value)) === 'Тест журнала' &&
        /Первая строка/.test(await p.$eval('[data-lwe]', x => x.textContent))
    );
    await p.click('[data-lwx]');
  }
  await p.context().close();
  // ---------- 390: одна колонка ----------
  p = await fresh(390, 800);
  await p.click('[data-trfj]');
  await W(p, 600);
  const nar = await p.$eval('.jr-g', x => getComputedStyle(x).gridTemplateColumns.split(' ').length);
  ok('на узком экране одна колонка', nar === 1, String(nar));
  const vis1 = await p.$eval('.jr-r', x => getComputedStyle(x).display !== 'none');
  ok('сначала виден список, страница скрыта', !vis1);
  await p.$$eval('.jr-tree .trf-f', x => x.forEach(d => (d.open = true)));
  await p.click('.jr-p >> nth=1');
  await W(p, 400);
  ok(
    'после выбора — страница на весь экран, список скрыт',
    (await p.$eval('.jr-r', x => getComputedStyle(x).display !== 'none')) &&
      (await p.$eval('.jr-l', x => getComputedStyle(x).display === 'none'))
  );
  const fit = await p.$eval('.jr-win', x => {
    const r = x.getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  });
  ok('окно не выходит за экран', fit);
  await p.click('[data-jrlist]');
  await W(p, 300);
  ok('кнопка «Список страниц» возвращает список', await p.$eval('.jr-l', x => getComputedStyle(x).display !== 'none'));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`jrn1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
