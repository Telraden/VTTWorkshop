// Открытие своей книги на странице в самом приложении (Electron): кнопка «Открыть B…» в карточке должна открыть окно с PDF
// на нужной странице. Файл книги для проверки — любой PDF (вторым параметром), по умолчанию сохраненный лист.
// Запуск: xvfb-run -a node tools/tests/el-book.js [папка приложения] [файл.pdf]
const { _electron } = require('playwright');
const path = require('path');
(async () => {
  const pdf = process.argv[3];
  const app = await _electron.launch({
    executablePath: path.join(__dirname, '..', '..', 'node_modules', 'electron', 'dist', 'electron'),
    args: [process.argv[2] || path.join(__dirname, '..', '..'), '--no-sandbox'],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
  });
  const p = await app.firstWindow();
  await p.waitForTimeout(2500);
  const bad = await p.evaluate(() => window.api.bookOpen('/нет/такого.pdf', 3)),
    notPdf = await p.evaluate(f => window.api.bookOpen(f, 3), __filename),
    ok = await p.evaluate(f => window.api.bookOpen(f, 3), pdf);
  await p.waitForTimeout(2500);
  const wins = app.windows().map(w => w.url());
  const hit = wins.find(u => /#page=3$/.test(u) && /\.pdf/i.test(u));
  console.log(
    'нет файла:',
    bad,
    '| не PDF:',
    notPdf,
    '| открыт:',
    ok,
    '| окон:',
    wins.length,
    '| адрес окна книги:',
    hit ? decodeURIComponent(hit).slice(-60) : 'нет'
  );
  const good = bad === false && notPdf === false && ok === true && !!hit;
  console.log(good ? 'OK' : 'ЕСТЬ ОШИБКИ');
  await app.close();
  process.exit(good ? 0 : 1);
})();
