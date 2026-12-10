// Открытие своей книги на странице в самом приложении (Electron): окно с PDF на нужной странице, одно окно на файл
// (повторная ссылка листает то же окно), ссылка из шпаргалки через books.js — страница книги плюс сдвиг, подбор файлов из папки.
// Файл книги для проверки — любой PDF (вторым параметром); третьим — папка с книгами (необязательно, для подбора по имени).
// Запуск: node tools/tests/el-book.js [папка приложения] файл.pdf [папка книг]
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
const path = require('path');
(async () => {
  const pdf = process.argv[3],
    dir = process.argv[4] || path.dirname(pdf || '.');
  if (!pdf) {
    console.log('Нужен файл PDF: node tools/tests/el-book.js "" файл.pdf');
    process.exit(2);
  }
  const app = await _electron.launch(elLaunch(process.argv[2], { VTT_TEST_BOOKDIR: dir }, ['--dbg']));
  const p = await app.firstWindow();
  await p.waitForTimeout(2500);
  const res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const bookWins = () => app.windows().filter(w => /\.pdf/i.test(w.url()));
  const bad = await p.evaluate(() => window.api.bookOpen('/нет/такого.pdf', 3)),
    notPdf = await p.evaluate(f => window.api.bookOpen(f, 3), __filename);
  ok('нет файла и не PDF — отказ', bad === false && notPdf === false);
  const o1 = await p.evaluate(f => window.api.bookOpen(f, 3), pdf);
  await p.waitForTimeout(2500);
  ok(
    'открыт на с. 3',
    o1 === true && bookWins().length === 1 && /#page=3$/.test(bookWins()[0].url()),
    bookWins().map(w => w.url().slice(-20))
  );
  const o2 = await p.evaluate(f => window.api.bookOpen(f, 5), pdf);
  await p.waitForTimeout(2000);
  ok(
    'та же книга — то же окно, с. 5',
    o2 === true && bookWins().length === 1 && /#page=5$/.test(bookWins()[0].url()),
    bookWins().map(w => w.url().slice(-20))
  );
  // books.js: путь в kv, ссылка B373 со сдвигом 10 → с. 383 PDF
  const o3 = await p.evaluate(async f => {
    await window.api.kvSet('books', { B: { path: f, off: '10' } });
    await Books.load();
    return Books.open('B', 373);
  }, pdf);
  await p.waitForTimeout(2000);
  ok(
    'Books.open B373 → #page=383',
    o3 === true && bookWins().some(w => /#page=383$/.test(w.url())),
    bookWins().map(w => w.url().slice(-20))
  );
  const titles = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .map(b => b.getTitle())
        .filter(t => /\.pdf/i.test(t))
    );
  let tt = await titles();
  ok(
    'заголовок окна — страница книги и страница PDF',
    tt.some(t => /с\. 373 книги \(в PDF 383\)/.test(t)),
    tt
  );
  // смена сдвига: открытое окно листается само на ту же страницу книги, новое окно не открывается
  await p.evaluate(async () => {
    await Books.save({ ...Books.get(), B: { ...Books.get().B, off: '12' } });
    return Books.open('B', Books.last.B, { only: true });
  });
  await p.waitForTimeout(1500);
  tt = await titles();
  ok(
    'новый сдвиг — то же окно на с. 385',
    bookWins().length === 1 && bookWins().some(w => /#page=385$/.test(w.url())) && tt.some(t => /с\. 373 книги \(в PDF 385\)/.test(t)),
    tt
  );
  // папка с книгами (окно выбора подменено VTT_TEST_BOOKDIR): список PDF
  const d = await p.evaluate(() => window.api.bookPickDir());
  ok('папка с книгами: список PDF', d && d.files.length >= 1 && d.files.every(f => /\.pdf$/i.test(f)), d && d.files.length);
  console.log(
    'подбор по имени:',
    await p.evaluate(
      files =>
        JSON.stringify(Object.fromEntries(Object.entries(Books.pickFrom(files, true).o).map(([k, v]) => [k, v.path.split(/[\\/]/).pop()]))),
      d ? d.files : []
    )
  );
  const good = res.every(Boolean);
  console.log(good ? 'OK' : 'ЕСТЬ ОШИБКИ');
  await app.close();
  process.exit(good ? 0 : 1);
})();
