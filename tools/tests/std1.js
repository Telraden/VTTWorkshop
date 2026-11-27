// Справочники сеттингов из комплекта: ставятся сами при первом запуске, обновляются по rev без потери правок пользователя.
// Запуск (нужен сервер на 8765): node tools/tests/std1.js
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  // хранилище готовится до первого запуска приложения (иначе первая загрузка успевает поставить отметку без справочников)
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('std1')) {
      localStorage.clear();
      localStorage.setItem('vtt-test-std', '1');
      sessionStorage.setItem('std1', '1');
    }
  });
  await p.goto(URL);
  await p.waitForTimeout(1500);
  try {
    const st = () =>
      p.evaluate(async () => {
        const { Lore } = await import('./lore.js');
        await Lore.ensure();
        return Lore.books().map(x => ({ ...x, b: Lore.book(x.id) }));
      });
    let L = await st();
    const std = L.filter(x => x.b.std).map(x => x.b.std);
    ok(
      'при первом запуске стоят пять справочников',
      ['tes', 'wow', 'touhou', 'dnd', 'pf'].every(k => std.includes(k)),
      std.join()
    );
    ok(
      'у справочников есть страницы',
      L.every(x => !x.b.std || (x.b.pages || []).length > 5)
    );

    // пользователь удалил справочник — после перезапуска он не возвращается
    await p.evaluate(async () => {
      const { Lore } = await import('./lore.js');
      const b = Lore.books().find(x => Lore.book(x.id).std === 'pf');
      const all = Lore.books().map(x => Lore.book(x.id));
      const db = all.filter(x => x.id !== b.id);
      // удаление через хранилище частями: оглавление без книги
      const ix = await api.kvGet('lore', null);
      ix.parts = ix.parts.filter(id => id !== b.id);
      await api.kvSet('lore', ix);
      return db.length;
    });
    await p.reload();
    await p.waitForTimeout(1500);
    L = await st();
    ok('удаленный справочник не возвращается', !L.some(x => x.b.std === 'pf'));

    // старая версия справочника: одна страница правлена пользователем, одна — нет, одна своя
    const ids = await p.evaluate(async () => {
      const { Lore } = await import('./lore.js');
      const b = Lore.books()
        .map(x => Lore.book(x.id))
        .find(x => x.std === 'tes');
      b.stdRev = 0;
      const [a, c] = b.pages;
      a.html = '<p>старый текст комплекта</p>';
      a.updated = '2026-11-21T00:00:00Z';
      c.html = '<p>моя правка</p>';
      c.updated = new Date().toISOString();
      b.pages.push({
        id: 'mine000001',
        title: 'Моя страница',
        cat: b.cats[0],
        html: '<p>мое</p>',
        tags: [],
        updated: new Date().toISOString(),
      });
      Lore.save();
      await Lore.flush();
      return { a: a.id, c: c.id };
    });
    await p.reload();
    await p.waitForTimeout(1500);
    const r = await p.evaluate(async ids => {
      const { Lore } = await import('./lore.js');
      await Lore.ensure();
      const b = Lore.books()
        .map(x => Lore.book(x.id))
        .find(x => x.std === 'tes');
      const pg = id => b.pages.find(x => x.id === id) || {};
      return { a: pg(ids.a).html, c: pg(ids.c).html, mine: !!pg('mine000001').id, rev: b.stdRev };
    }, ids);
    ok('нетронутая страница обновлена из комплекта', r.a && r.a !== '<p>старый текст комплекта</p>', String(r.a).slice(0, 60));
    ok('правка пользователя осталась', r.c === '<p>моя правка</p>');
    ok('своя страница осталась', r.mine);
    ok('версия справочника обновлена', r.rev >= 1, String(r.rev));
  } catch (e) {
    ok('без исключений', false, e.message);
  }
  ok('ошибок страницы нет', !errs.length, errs.join('; '));
  const bad = res.filter(x => !x.ok).length;
  console.log(bad ? `ЕСТЬ ОШИБКИ: ${bad} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
