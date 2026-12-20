// uth1: «Тема интерфейса» и «Своя тема интерфейса» в настройках (замечание автора 20.12.2026: «своя тема интерфейса»,
// «верхнюю вкладку не раскраска а тема интерфейса», «в своей теме можно сразу сделать и сохранить тему»).
// Названия блоков, слова «раскраска» на странице нет; сохранить тему с названием, правка цветов и переименование той же темы,
// «Сохранить как новую», удаление крестиком; прежние сохраненные темы (без пометки светлой или темной) видны; хранение прежнее
// (ui-themes, vtt:uiColors:<тема>). Снимки 1440 и 390 — notes/menu-witcher/impl/uth1-*.png.
// Запуск: node tools/tests/uth1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'menu-witcher', 'impl');
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // прежняя сохраненная тема, как ее писала прошлая версия: без пометки темы приложения
  await p.evaluate(async () => {
    const old = [{ id: 'old1', name: 'Старая', colors: { bg: '#102030', turquoise: '#40c0b0' } }];
    await window.api.kvSet('ui-themes', old);
    VTT.UI_THEMES = old;
  });
  const open = async () => {
    await p.evaluate(() => VTT.go('about'));
    await p.waitForSelector('.set-wrap');
    await p.waitForTimeout(500);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await p.waitForTimeout(300);
  };
  await open();
  const sums = await p.$$eval('[data-setp="look"] .set-d > summary', l => l.map(x => x.textContent.trim()));
  ok(
    'блоки «Тема интерфейса» и «Своя тема интерфейса»',
    sums.includes('Тема интерфейса') && sums.includes('Своя тема интерфейса'),
    sums.join(',')
  );
  const txt = await p.textContent('[data-setp="look"]');
  ok('слова «раскраска» в «Виде» нет', !/аскраск/i.test(txt), (txt.match(/.{20}аскраск.{20}/i) || [''])[0]);
  ok('прежняя своя тема видна карточкой', await p.$('.ui-cards [data-uiload="old1"]'));
  const kv = () => p.evaluate(() => window.api.kvGet('ui-themes', []));
  // свой цвет и «Сохранить тему» с названием
  await p.$eval('[data-uic="turquoise"]', el => {
    el.value = '#e05a2a';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await p.waitForTimeout(300);
  ok('кнопка «Сохранить тему» для новой', ((await p.textContent('[data-uisave]')) || '').trim() === 'Сохранить тему');
  await p.fill('[data-uiname]', 'Закат');
  await p.click('[data-uisave]');
  await p.waitForTimeout(500);
  let L = await kv();
  const t1 = L.find(t => t.name === 'Закат');
  ok('тема сохранена под названием', t1 && t1.colors && t1.colors.turquoise === '#e05a2a', JSON.stringify(L.map(t => t.name)));
  ok(
    'карточка новой темы отмечена',
    t1 && (await p.$(`.ui-cards .chs-card.on[data-uiload="${t1.id}"]`)),
    await p.$$eval('.ui-cards .chs-card.on', l => l.map(x => x.outerHTML.slice(0, 80)).join())
  );
  ok('поле названия — с ее именем', (await p.inputValue('[data-uiname]')) === 'Закат');
  ok(
    'кнопки «Сохранить» и «Сохранить как новую»',
    ((await p.textContent('[data-uisave]')) || '').trim() === 'Сохранить' && (await p.$('[data-uisavenew]'))
  );
  // правка цвета той же темы и переименование Enter
  await p.$eval('[data-uic="bg"]', el => {
    el.value = '#201010';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await p.waitForTimeout(300);
  ok('после правки — «Сохранить изменения»', ((await p.textContent('[data-uisave]')) || '').trim() === 'Сохранить изменения');
  await p.fill('[data-uiname]', 'Закат 2');
  await p.press('[data-uiname]', 'Enter');
  await p.waitForTimeout(500);
  L = await kv();
  const t2 = L.find(t => t.id === t1.id);
  ok(
    'та же тема: новое имя и цвета, новой не появилось',
    t2 && t2.name === 'Закат 2' && t2.colors.bg === '#201010' && L.length === 2,
    JSON.stringify(L)
  );
  // «Сохранить как новую»
  await p.click('[data-uisavenew]');
  await p.waitForTimeout(500);
  L = await kv();
  ok(
    '«Сохранить как новую»: вторая тема с номером',
    L.length === 3 && L.some(t => t.name === 'Закат 2 2'),
    JSON.stringify(L.map(t => t.name))
  );
  await p.screenshot({ path: path.join(SHOTS, 'uth1-1440.png'), fullPage: false });
  // готовая тема снимает отметку своей
  await p.click('.ui-cards [data-uipreset="avpp"]');
  await p.waitForTimeout(400);
  ok(
    'готовая тема: поле названия пустое, «Сохранить тему»',
    (await p.inputValue('[data-uiname]')) === '' && ((await p.textContent('[data-uisave]')) || '').trim() === 'Сохранить тему'
  );
  // выбор своей карточкой и удаление крестиком
  await p.click(`.ui-cards [data-uiload="${t1.id}"] .tn`);
  await p.waitForTimeout(400);
  ok('своя тема карточкой: цвета и имя в «Своей теме»', (await p.inputValue('[data-uiname]')) === 'Закат 2');
  await p.click(`.ui-cards [data-uidel="${t1.id}"]`);
  await p.waitForTimeout(500);
  L = await kv();
  ok(
    'удаление крестиком',
    !L.some(t => t.id === t1.id) && L.length === 2 && !(await p.$(`[data-uiload="${t1.id}"]`)),
    JSON.stringify(L.map(t => t.name))
  );
  ok('ключ цветов прежний', await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('vtt:uiColors:'))));
  // узкий экран
  await p.setViewportSize({ width: 390, height: 844 });
  await open();
  await p.$eval('[data-setk="Своя тема интерфейса"]', el => el.scrollIntoView());
  await p.waitForTimeout(300);
  const over = await p.$$eval('.ui-own > *', l => l.filter(x => x.getBoundingClientRect().right > innerWidth + 1).length);
  ok('390: строка названия и кнопок не выходит за экран', !over, over);
  await p.screenshot({ path: path.join(SHOTS, 'uth1-390.png'), fullPage: false });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`uth1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
