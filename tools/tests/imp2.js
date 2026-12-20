// Импорт сразу при создании персонажа и у игрока за столом (замечание автора 20.12.2026: «дать возможность игроку при
// создании перса сразу импорт сделать», «у игрока нет всех опций того же импорта»), и Tab после щелчка по кнопке
// («у игрока таб поломался и начал вкладки мотать»):
// - окно «Новый персонаж: система» — кнопки «Импорт из файла» и «Загрузить несколько», импорт открывает лист;
// - панель стола «Персонажи» у игрока сетевой игры — «Импорт» и «Новый персонаж» (кнопки разрешены игроку);
// - щелчок по кнопке боковой панели стола, затем Tab — открывается меню, а не обход кнопок панели.
// Нужен сервер на 8765 (node tools/tests/serve.js). Запуск: node tools/tests/imp2.js
const { chromium } = require('playwright');
(async () => {
  const res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto('http://localhost:8765/index.html');
    await p.waitForSelector('.home', { timeout: 30000 });
    // выбор файла подменен: файл персонажа VTT Workshop
    await p.evaluate(() => {
      api.openText = async () => ({
        name: 'Импортный.json',
        text: JSON.stringify({ id: 'imp-x', name: 'Импортный', system: 'gurps4', data: { total: 100 }, fields: {} }),
      });
    });
    await p.click('[data-pick="new"]');
    await p.waitForSelector('#mdl [data-sysimp]', { timeout: 5000 });
    const btns = await p.$$eval('#mdl [data-sysimp]', L => L.map(x => x.dataset.sysimp));
    ok('при создании — «Импорт из файла» и «Загрузить несколько»', JSON.stringify(btns) === '["imp","impMany"]', JSON.stringify(btns));
    await p.click('#mdl [data-sysimp="imp"]');
    const opened = await p
      .waitForFunction(() => VTT.state.view === 'char' && VTT.state.char && VTT.state.char.name === 'Импортный', null, { timeout: 8000 })
      .then(
        () => true,
        () => false
      );
    ok('импорт из окна создания открыл лист нового персонажа', opened, await p.evaluate(() => VTT.state.view));
    ok('окно выбора системы закрыто', !(await p.$('#mdl .syspick, #mdl [data-sysimp]')));
    // стол: панель «Персонажи» игрока (без сети — тот же вид через TS.netp не включить, проверяем разметку и разрешение)
    const allow = await p.evaluate(async () => {
      const src = await (await fetch('table-events.js')).text();
      const m = /NETP_OK =\s*\/\^\(([^)]*)\)\$\//.exec(src);
      return m ? m[1].split('|') : [];
    });
    ok('кнопки «Импорт» и «Новый персонаж» разрешены игроку', allow.includes('tactimp') && allow.includes('tactnew'));
    const side = await p.evaluate(async () => (await (await fetch('table-side.js')).text()).includes('data-tactimp="1"'));
    ok('в панели игрока «Свои персонажи» есть «Импорт»', side);
    // Tab после щелчка по кнопке боковой панели стола
    await p.evaluate(() => VTT.go('table'));
    await p.waitForSelector('.tb-tab[data-ttab="actors"]', { timeout: 10000 });
    await p.click('.tb-tab[data-ttab="actors"]');
    await p.waitForTimeout(300);
    await p.keyboard.press('Tab');
    await p.waitForTimeout(300);
    const menu = await p.evaluate(() => document.body.classList.contains('mnu-open') || !!document.querySelector('.mnu-sec:focus'));
    ok('щелчок по кнопке панели, затем Tab — открылось меню', menu);
    await p.keyboard.press('Tab');
    await p.waitForTimeout(300);
    const back = await p.evaluate(() => !document.body.classList.contains('mnu-open'));
    ok('Tab еще раз — меню закрыто', back);
    // обход с клавиатуры остается: Tab внутри открытого окна ходит по кнопкам (a11y2 — подробно)
    ok('без ошибок страницы', !errs.length, errs.join(' | ').slice(0, 300));
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`imp2: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
