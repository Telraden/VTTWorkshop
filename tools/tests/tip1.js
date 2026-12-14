// Подсказки значков без текста (ui-tip.js, 14.12.2026): у кнопок-значков шапки нет title (одна подсказка, не две),
// подсказка не появляется раньше 2 с наведения и появляется после; с клавиатуры — сразу; Esc убирает; data-tip у любого элемента.
// Также: ни у одной видимой кнопки подсказка не повторяет ее надпись. Нужен сервер на 8765.
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, v, x = '') => {
  n++;
  if (!v) bad++;
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + x));
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1500);
  const hdr = await p.evaluate(() =>
    [...document.querySelectorAll('header.top button')]
      .filter(x => x.offsetWidth && x.textContent.trim().length <= 3)
      .map(x => ({ id: x.id, title: x.getAttribute('title'), tip: x.dataset.tip, al: x.getAttribute('aria-label') }))
  );
  ok(
    'у кнопок-значков шапки нет title',
    hdr.every(x => !x.title),
    JSON.stringify(hdr.filter(x => x.title))
  );
  ok('у кнопок-значков шапки есть data-tip и aria-label', hdr.length > 3 && hdr.every(x => x.tip && x.al), JSON.stringify(hdr));
  const box = await p.$eval('#setBtn', e => {
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  });
  await p.mouse.move(box[0], box[1]);
  await p.waitForTimeout(1200);
  ok('через 1,2 с наведения подсказки еще нет', !(await p.$('.ui-tip')));
  await p.waitForTimeout(1200);
  const t = await p.evaluate(() => (document.querySelector('.ui-tip') || {}).textContent || '');
  ok('после 2 с наведения подсказка видна', /Настройки/.test(t), t);
  await p.mouse.move(10, 600);
  await p.waitForTimeout(100);
  ok('увел курсор — подсказки нет', !(await p.$('.ui-tip')));
  await p.focus('#compBtn');
  await p.keyboard.press('Shift+Tab');
  await p.keyboard.press('Tab');
  await p.waitForTimeout(100);
  const k = await p.evaluate(() => (document.querySelector('.ui-tip') || {}).textContent || '');
  ok('фокус с клавиатуры — подсказка сразу', /Компендиум/.test(k), k);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(50);
  ok('Esc убирает подсказку', !(await p.$('.ui-tip')));
  await p.evaluate(() => {
    const s = document.createElement('span');
    s.id = 'tipX';
    s.dataset.tip = 'Пробная подсказка';
    s.textContent = 'X';
    s.style.cssText = 'position:fixed;left:300px;top:500px;padding:10px';
    document.body.appendChild(s);
  });
  await p.mouse.move(310, 510);
  await p.waitForTimeout(2300);
  // описание (не кнопка и не значок) — одна плашка ui-common.js (.tip), без второй .ui-tip (замечание автора 14.12.2026)
  const any = await p.evaluate(() => [...document.querySelectorAll('.tip, .ui-tip')].map(x => x.textContent));
  ok('data-tip у любого элемента — одна плашка', any.length === 1 && any[0] === 'Пробная подсказка', JSON.stringify(any));
  // подсказка не повторяет надпись (решение автора 14.12.2026)
  const norm = s =>
    (s || '')
      .replace(/\s+/g, ' ')
      .replace(/[«»"().,:…]/g, '')
      .trim()
      .toLowerCase();
  const same = [];
  for (const v of ['home', 'about', 'lore', 'net']) {
    await p.evaluate(v => VTT.go(v), v);
    await p.waitForTimeout(1200);
    const L = await p.evaluate(() =>
      [...document.querySelectorAll('button[title], a[title]')]
        .filter(e => e.offsetWidth)
        .map(e => [e.getAttribute('title'), e.textContent])
    );
    for (const [a, c] of L) if (norm(a) && norm(a) === norm(c)) same.push(v + ': ' + a);
  }
  const id = await p.evaluate(async () => ((await api.charList())[0] || {}).id);
  if (id) {
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
    await p.waitForTimeout(1500);
    const L = await p.evaluate(() =>
      [...document.querySelectorAll('button[title], a[title]')]
        .filter(e => e.offsetWidth)
        .map(e => [e.getAttribute('title'), e.textContent])
    );
    for (const [a, c] of L) if (norm(a) && norm(a) === norm(c)) same.push('лист: ' + a);
  }
  ok('нет подсказки, равной надписи кнопки', !same.length, same.join('; '));
  ok('без ошибок на странице', !errs.length, errs.join('; '));
  console.log(`tip1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
