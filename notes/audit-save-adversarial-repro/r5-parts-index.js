// Хранилище частями (Parts, util-base.js): оглавление испорчено (не JSON) → Parts.load отдает null → код экрана берет
// пустой объект (lore.js: «|| { books: [] }», table.js: «|| { scenes: [] }») → первая же запись пишет оглавление
// только с новой частью. Прежние части остаются файлами, но в оглавлении их больше нет: из приложения они пропали.
// Отдельный профиль Playwright (заглушка api.js на localStorage), данные приложения не трогаются.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('http://localhost:8765/index.html?dbg=1');
  await p.waitForFunction(() => window.VTT && window.VTT.Parts, null, { timeout: 30000 });
  const r = await p.evaluate(async () => {
    const P = VTT.Parts,
      K = 'auditParts';
    await P.save(K, 'books', { books: [{ id: 'b1', name: 'Книга 1' }, { id: 'b2', name: 'Книга 2' }] });
    const before = await api.kvGet(K, null);
    // испорченное оглавление: обрыв записи, сбой диска (в приложении — прямая запись после неудачных переименований)
    localStorage.setItem('forge:kv:' + K, '{"parts":["b1","b2"');
    const db = (await P.load(K, 'books')) || { books: [] };
    db.books.push({ id: 'b3', name: 'Новая книга' });
    await P.save(K, 'books', db);
    const after = await api.kvGet(K, null);
    return {
      'оглавление до': before.parts,
      'прочитано после порчи': db.books.map(x => x.id),
      'оглавление после новой записи': after.parts,
      'файл части b1 еще есть': !!(await api.kvGet(K + '-b1', null)),
    };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})().catch(e => (console.error(e), process.exit(1)));
