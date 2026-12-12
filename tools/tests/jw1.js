// Прежний виджет «Журнал» листа (sheet-widgets.js, блок журнала FoM2 и своих макетов), 0.046: поле записи — общий
// редактор (Campaign.jEd). Старая запись (только text) показывается абзацами без потерь; таблица и чек-лист сохраняются
// в html, text — простой текст; новая запись кнопкой «Новая запись» тоже с редактором.
// Запуск (нужен сервер на 8765): node tools/tests/jw1.js [ширина]
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const W = Number(process.argv[2]) || 1440;
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(6000);
  const wait = ms => p.waitForTimeout(ms);
  const ED = '.jentry [data-j="text"]';
  try {
    await p.goto(BASE);
    await p.waitForSelector('.home', { timeout: 20000 });
    const cid = await p.evaluate(async () => {
      await VTT.newChar('fom2');
      await new Promise(r => setTimeout(r, 600));
      const x = (await api.charList()).find(q => q.system === 'fom2'),
        c = await api.charLoad(x.id);
      c.wiz = false;
      c.journal = [
        { id: 'w1', title: 'Старая запись', date: '1 Утренней звезды', text: 'Первая строка\nвторая\n\nНовый абзац <b>не тег</b>' },
      ];
      await api.charSave(c);
      VTT.go('home');
      await new Promise(r => setTimeout(r, 300));
      VTT.go('char', { charId: c.id, tab: 'sheet', char: null });
      return c.id;
    });
    await wait(1000);
    // блок журнала может стоять на любой вкладке листа
    const tabs = await p.$$eval('[data-ptab]', L => L.map(x => x.dataset.ptab));
    for (const t of tabs) {
      if (await p.$(ED)) break;
      await p.click(`[data-ptab="${t}"]`);
      await wait(250);
    }
    if (!(await p.$(ED))) {
      // в макете листа журнала нет — тот же виджет показывает лист с блоком «journal» (свой макет)
      await p.evaluate(() => {
        const host = document.createElement('div');
        host.id = 'jw-host';
        // корень листа (обработчики полей стоят на нем)
        const root = [...document.querySelectorAll('main, main *')].find(x => x.oninput) || document.querySelector('main');
        root.appendChild(host);
        host.innerHTML = VTT.Sheet.B.journal();
      });
      await wait(200);
    }
    const ed = await p.$(ED);
    console.log('где:', await p.evaluate(() => (document.getElementById('jw-host') ? 'свой блок' : 'на листе')));
    ok('поле записи — общий редактор', ed && (await ed.evaluate(x => x.classList.contains('rx') && x.isContentEditable)));
    const html = await p.$eval(ED, x => x.innerHTML);
    ok(
      'старая запись — абзацами, без потерь',
      /<p>Первая строка<br>вторая<\/p><p>Новый абзац &lt;b&gt;не тег&lt;\/b&gt;<\/p>/.test(html),
      html
    );
    ok('панель редактора у поля', !!(await p.$('.jentry .rx-bar')));
    // таблица и чек-лист через «/»
    await p.click(ED);
    await p.keyboard.press('Control+End');
    await p.keyboard.press('Enter');
    await p.keyboard.type('/табл');
    await wait(200);
    await p.keyboard.press('Enter');
    await wait(200);
    await p.keyboard.type('Ячейка');
    await p.click(ED + ' p:first-child');
    await p.keyboard.press('End');
    await p.keyboard.press('Enter');
    await p.keyboard.type('[] Дойти до Балморы');
    await wait(500);
    const j = await p.evaluate(async id => (await api.charLoad(id)).journal[0], cid);
    ok('таблица сохраняется', /<table class="rx-tbl"/.test(j.html || '') && /Ячейка/.test(j.html || ''), j.html);
    ok('чек-лист сохраняется', /<ul class="rx-chk"><li data-chk="0">Дойти до Балморы<\/li><\/ul>/.test(j.html || ''), j.html);
    ok(
      'text — простой текст для поиска, tx совпадает',
      /Дойти до Балморы/.test(j.text) && !/<(p|table|ul|li)\b/.test(j.text) && j.tx === j.text,
      j.text
    );
    // после перерисовки — html записи, а не абзацы из text
    const again = await p.evaluate(() => VTT.Sheet.B.journal());
    ok('после перерисовки таблица и чек-лист на месте', /rx-tbl/.test(again) && /rx-chk/.test(again));
    ok('старый текст на месте', /Первая строка/.test(j.html) && /Новый абзац/.test(j.html));
    ok('без ошибок на странице', !errs.length, errs.join(' | ').slice(0, 300));
  } catch (e) {
    ok('без сбоя', false, e.message.slice(0, 300));
  }
  const bad = res.filter(x => !x).length;
  console.log(bad ? `ОШИБОК: ${bad} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
