// set1: «Настройки» в новом интерфейсе — группы слева (на 390 строкой сверху), сворачиваемые блоки с запоминанием, поиск,
// «О программе» отдельной группой; ни одно поле не потеряно против «Старого интерфейса». Снимки — notes/menu-witcher/impl/settings-*.
// Запуск: node tools/tests/set1.js (нужен сервер на 8765).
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  // поля страницы: все, кроме навигации и поиска настроек
  const fields = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#view input, #view select, #view textarea, #view button')]
        .filter(x => !x.closest('.set-nav') && !x.closest('#sysSet'))
        .map(x => x.dataset && Object.keys(x.dataset).join('+').replace('qacc', 'qset') + ':' + (x.id || x.type || x.tagName))
        .sort()
    );
  await p.evaluate(() => VTT.Qol.set('oldUi', true));
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(1500);
  const before = await fields();
  ok('старый интерфейс: прежняя лента без групп', !(await p.$('.set-wrap')) && (await p.$('#qolSet')));
  await p.evaluate(() => VTT.Qol.set('oldUi', false));
  await p.evaluate(() => VTT.go('home'));
  await p.evaluate(() => VTT.go('about'));
  await p.waitForSelector('.set-wrap');
  await p.waitForTimeout(1500);
  const after = await fields();
  const miss = before.filter((x, i) => before.indexOf(x) === i && before.filter(y => y === x).length > after.filter(y => y === x).length);
  ok(
    'ничего не потеряно: число полей и кнопок то же',
    before.length === after.length && !miss.length,
    before.length + ' / ' + after.length + ' ' + miss.join(',')
  );
  const tabs = await p.$$eval('.set-tabs [role="tab"]:not([hidden])', l => l.map(x => x.textContent));
  ok(
    'группы: Вид, Звук, Листы и броски, Стол, Системы и пакеты, Данные, Помощь, О программе',
    tabs.join(',') === 'Вид,Звук,Листы и броски,Стол,Системы и пакеты,Данные,Помощь,О программе',
    tabs.join(',')
  );
  ok(
    'все блоки разложены по своим местам',
    !(await p.$('.set-d[data-unmapped]')),
    await p.$$eval('.set-d[data-unmapped]', l => l.map(x => x.dataset.setk).join(','))
  );
  ok(
    'видна только выбранная группа «Вид»',
    (await p.$$eval('.set-panel:not([hidden])', l => l.map(x => x.dataset.setp))).join(',') === 'look'
  );
  const lookT = await p.$$eval('[data-setp="look"] .set-d > summary', l => l.map(x => x.textContent));
  ok(
    'в «Виде» — оформление, светлая или темная, масштаб, шрифты, тема интерфейса',
    ['Вид меню и оформление', 'Светлая или темная', 'Масштаб и размер текста', 'Шрифты', 'Тема интерфейса'].every(x => lookT.includes(x)),
    lookT.join(',')
  );
  ok('редкие блоки свернуты: «Своя тема интерфейса»', await p.$('[data-setk="Своя тема интерфейса"]:not([open])'));
  await p.click('[data-setg="about"]');
  const ab = await p.textContent('[data-setp="about"]');
  ok(
    '«О программе»: версия, ©, обновления',
    /Версия/.test(ab) && /©/.test(ab) && /Проверить обновления/.test(ab) && (await p.isVisible('[data-setp="about"]'))
  );
  ok('путь к данным — в группе «Данные»', await p.$('[data-setp="data"] #dd'));
  // выбор группы и раскрытие блока запоминаются
  await p.click('[data-setg="sound"]');
  const was = await p.evaluate(() => document.querySelector('[data-setk="Какие звуки приложения играют"]').open);
  await p.click('[data-setk="Какие звуки приложения играют"] > summary');
  await p.waitForTimeout(200);
  await p.evaluate(() => VTT.go('home'));
  await p.evaluate(() => VTT.go('about'));
  await p.waitForSelector('.set-wrap');
  await p.waitForTimeout(500);
  ok(
    'после возврата — та же группа «Звук» и раскрытый блок',
    (await p.isVisible('[data-setp="sound"]')) &&
      (await p.evaluate(() => document.querySelector('[data-setk="Какие звуки приложения играют"]').open)) === !was
  );
  // стрелки по группам
  await p.focus('[data-setg="sound"]');
  await p.keyboard.press('ArrowDown');
  ok('стрелка вниз — следующая группа', await p.isVisible('[data-setp="sheet"]'));
  // поиск по всем группам
  await p.fill('[data-setq]', 'громкость');
  await p.waitForTimeout(200);
  const vis = await p.$$eval('.set-d:not([hidden])', l => l.filter(x => x.offsetParent).map(x => x.dataset.setk));
  ok(
    'поиск «громкость» — блок «Громкость» в «Звуке» раскрыт',
    vis.includes('Звук') && (await p.$('[data-setk="Звук"][open]')),
    vis.join(',')
  );
  await p.fill('[data-setq]', 'старый интерфейс');
  await p.waitForTimeout(200);
  ok('поиск по подписи поля находит «Вид меню и оформление»', await p.isVisible('[data-setk="Оформление"]'));
  await p.fill('[data-setq]', 'щщщщ');
  await p.waitForTimeout(200);
  ok('ничего не найдено — пояснение', await p.isVisible('.set-none'));
  await p.fill('[data-setq]', '');
  await p.waitForTimeout(200);
  ok('пустой поиск — снова одна группа', (await p.$$eval('.set-panel:not([hidden])', l => l.length)) === 1);
  // поле в блоке работает (Qol)
  await p.click('[data-setg="look"]');
  await p.click('.qch-o[data-qch="bar"]');
  ok('поле в блоке работает (вид меню «Б»)', (await p.evaluate(() => VTT.Qol.get('uiMode'))) === 'bar');
  await p.evaluate(() => VTT.Qol.set('uiMode', 'tab'));
  // снимки: 1440 и 390, две темы, три вида
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ])
    for (const th of ['dark', 'light'])
      for (const lk of ['forged', 'quiet', 'soft']) {
        const q = await ctx.newPage();
        await q.setViewportSize({ width: w, height: h });
        q.on('pageerror', e => errs.push(e.message));
        await q.goto('http://localhost:8765/index.html');
        await q.evaluate(
          ([t, l]) => (
            localStorage.setItem('vtt:appTheme', t),
            localStorage.setItem('vtt:look', l),
            localStorage.setItem('vtt:setGroup', '"look"')
          ),
          [th, lk]
        );
        await q.reload();
        await q.waitForTimeout(800);
        await q.evaluate(() => VTT.go('about'));
        await q.waitForSelector('.set-wrap');
        await q.waitForTimeout(600);
        const g = await q.evaluate(() => {
          const n = document.querySelector('.set-nav').getBoundingClientRect(),
            pnl = document.querySelector('.set-panel:not([hidden])').getBoundingClientRect();
          return {
            side: n.right <= pnl.left + 1,
            top: n.bottom <= pnl.top + 1,
            over: document.documentElement.scrollWidth > innerWidth + 1,
          };
        });
        ok(
          `${w} ${th} ${lk}: группы ${w > 700 ? 'слева' : 'сверху'}, экран не шире окна`,
          (w > 700 ? g.side : g.top) && !g.over,
          JSON.stringify(g)
        );
        if (lk === 'forged' || w === 1440)
          await q.screenshot({ path: path.join(SHOTS, `settings-${w}-${th}${lk === 'forged' ? '' : '-' + lk}.png`) });
        await q.close();
      }
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nset1: ${res.filter(Boolean).length} из ${res.length}`);
  await b.close();
})();
