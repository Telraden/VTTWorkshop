// «Книги GURPS»: ввести сдвиг и сразу нажать «Проверить» (живое нажатие мышью) — книга открывается со сдвигом.
// Запуск: node tools/tests/el-bkoff.js "" файл.pdf (Basic Set; ждем #page=383 при сдвиге 10)
const { _electron } = require('playwright');
const { elLaunch } = require('./el-launch');
(async () => {
  const pdf = process.argv[3];
  const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--dbg']));
  const p = await app.firstWindow();
  await p.waitForTimeout(2500);
  await p.evaluate(async f => {
    await window.api.kvSet('books', { B: { path: f, off: '0' } });
    await Books.load();
  }, pdf);
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(300);
  await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
  await p.waitForTimeout(1500);
  const box = p.locator('#booksSet');
  await box.scrollIntoViewIfNeeded();
  const inp = p.locator('[data-bkoff="B"]');
  console.log('before', await inp.inputValue());
  await p.locator('[data-bktest="B"]').click();
  await p.waitForTimeout(2500);
  console.log(
    'first',
    app.windows().map(w => w.url().slice(-12))
  );
  await inp.fill('10');
  const bb = await p.locator('[data-bktest="B"]').boundingBox();
  await p.mouse.move(bb.x + 10, bb.y + 8);
  await p.mouse.down();
  await p.waitForTimeout(150);
  await p.mouse.up();
  await p.waitForTimeout(3000);
  console.log(
    'urls',
    app.windows().map(w => w.url().slice(-25))
  );
  console.log('kv', JSON.stringify(await p.evaluate(() => window.api.kvGet('books'))).slice(-30));
  await app.close();
})();
