// Ленивая подгрузка (app/lazy.js): при запуске ленивые модули не грузятся; каждая функция при первом вызове
// подгружает свой модуль и работает; каждая запись LAZY загружается без ошибок и объявляет свои имена в G$.
// Запуск (нужен сервер на 8765): node tools/tests/lz1.js
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
let ok = 0,
  bad = 0;
const T = (c, m) => (c ? (ok++, console.log('OK  ', m)) : (bad++, console.log('FAIL', m)));
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|ERR_FILE|404/.test(m.text()) && errs.push('console: ' + m.text()));
  await p.addInitScript(() => performance.setResourceTimingBufferSize(5000));
  await p.goto(URL);
  await p.waitForSelector('[data-pick="new"]', { timeout: 30000 });
  await p.waitForTimeout(500);
  const L = await p.evaluate(() => {
    const files = Object.values(window.__vttLazy.LAZY).map(x => x.f.replace('./', ''));
    const got = performance.getEntriesByType('resource').map(e => e.name.replace(/^.*\//, ''));
    return {
      files,
      early: files.filter(f => got.includes(f)),
      loaded: window.__vttLazy.loaded(),
      keys: Object.keys(window.__vttLazy.LAZY),
    };
  });
  T(L.loaded.length === 0, 'при запуске ленивые модули не загружены: ' + (L.loaded.join(', ') || 'ни одного'));
  T(L.early.length === 0, 'файлы ленивых модулей не скачаны при запуске' + (L.early.length ? ': ' + L.early.join(', ') : ''));
  // заглушка в реестре есть и не похожа на обещание
  T(await p.evaluate(() => !!VTT.Maps && VTT.Maps.__lazy === 'maps' && VTT.Maps.then === undefined), 'G$.Maps до загрузки — заглушка');
  // Картограф открывается и подгружает свой модуль
  await p.evaluate(() => VTT.go('maps'));
  await p.waitForSelector('.mm-seg, .mm-side, #cv .mm', { timeout: 15000 }).catch(() => null);
  T(
    await p.evaluate(() => window.__vttLazy.loaded().includes('maps') && !VTT.Maps.__lazy),
    'Картограф: модуль загружен, G$.Maps настоящий'
  );
  T(
    await p.evaluate(() => document.querySelector('#cv') && document.querySelector('#cv').children.length > 0),
    'Картограф: экран нарисован'
  );
  // массовый бой
  await p.evaluate(() => VTT.go('mass'));
  await p.waitForTimeout(800);
  T(
    await p.evaluate(() => window.__vttLazy.loaded().includes('mass') && document.querySelector('#cv').children.length > 0),
    'Массовый бой: модуль загружен, экран нарисован'
  );
  // мастер «Создания» GURPS
  await p.evaluate(() => VTT.go('home'));
  await p.waitForSelector('[data-pick="new"]');
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await p.waitForTimeout(1800);
  T(await p.evaluate(() => window.__vttLazy.loaded().includes('wizGurps')), 'мастер GURPS загружен при создании персонажа');
  T(await p.evaluate(() => !!document.querySelector('[data-step], .wz, .g-lib, .wiz')), 'мастер GURPS нарисован');
  // шпаргалка по кнопке data-qol="cheat"
  await p.evaluate(() => VTT.Qol.run('cheat'));
  await p.waitForSelector('.cs-win', { timeout: 8000 }).catch(() => null);
  T(
    await p.evaluate(() => !!document.querySelector('.cs-win') && window.__vttLazy.loaded().includes('cheat')),
    'шпаргалка открылась (Qol, первый вызов)'
  );
  await p.keyboard.press('Escape');
  // бестиарий по своей кнопке data-bstopen (обработчик — в самом модуле)
  await p.evaluate(() => {
    const x = document.createElement('button');
    x.dataset.bstopen = '1';
    x.id = 'lzBst';
    document.body.append(x);
    x.click();
  });
  await p.waitForSelector('.bst-win', { timeout: 8000 }).catch(() => null);
  T(
    await p.evaluate(() => !!document.querySelector('.bst-win') && window.__vttLazy.loaded().includes('bestiary')),
    'бестиарий открылся с первого щелчка по кнопке'
  );
  await p.evaluate(() => document.querySelector('#lzBst').remove());
  // все записи загружаются и объявляют свои имена
  const all = await p.evaluate(async () => {
    const out = [];
    for (const [k, x] of Object.entries(window.__vttLazy.LAZY)) {
      try {
        await window.__vttLazy.need(k);
        const miss = (x.g || []).filter(n => !VTT[n] || VTT[n].__lazy);
        const wiz = x.wiz && VTT.SysUi ? VTT.SysUi.get(x.wiz).wizard : null;
        out.push([k, miss.length ? 'нет ' + miss.join(', ') : x.wiz && wiz && wiz.__lazy ? 'мастер не заменил заглушку' : '']);
      } catch (e) {
        out.push([k, 'ошибка ' + e.message]);
      }
    }
    return out;
  });
  for (const [k, e] of all) T(!e, `запись ${k} загружается${e ? ': ' + e : ''}`);
  T(!errs.length, 'ошибок на странице нет' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await b.close();
  console.log(`lz1: ${ok}/${ok + bad}`);
  process.exit(bad ? 1 : 0);
})();
