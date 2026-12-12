// Общий редактор текста rich-edit.js (0.046): меню «/», Markdown при наборе, чек-лист с сохранением галочек (и в режиме
// чтения), таблица (Tab, новая строка, строки и столбцы правой кнопкой, кнопки «+», строка заголовка, ширина столбца),
// секрет в ячейке, выгрузка в Markdown (книга, страница, ветка), окно записи и итоги сессии на редакторе,
// заметки экрана ведущего, журнал игрока (перенос старого текста, правка, поиск), упоминание «@».
// Запуск (нужен сервер): node tools/tests/rx1.js [ширина]; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
const W = Number(process.argv[2]) || 1440;
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const page = (bid, id) => p.evaluate(([b, i]) => VTT.Lore.book(b).pages.find(q => q.id === i), [bid, id]);
  // курсор в конец последнего абзаца редактора
  const toEnd = sel =>
    p.evaluate(s => {
      const ed = document.querySelector(s),
        last = ed.lastElementChild || ed,
        r = document.createRange();
      r.selectNodeContents(last);
      r.collapse(false);
      ed.focus();
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    }, sel);
  try {
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Перекресток');
      const pg = (id, title, html, extra = {}) => ({ id, title, cat: bk.cats[0], html, tags: [], img: '', gm: false, ...extra });
      bk.pages.push(pg('r1', 'План', '<p>Старый абзац.</p>'), pg('r2', 'Глава', '<p>Внутри.</p>', { parent: 'r1' }));
      bk.chron = { sess: [{ id: 's1', n: 1, title: 'Сессия 1', status: 'playing', html: '<p>Начали.</p>', gm: '', min: 0 }] };
      L.save();
      api.saveText = async (n, t) => ((window.__md = t), (window.__mdn = n));
      VTT.go('lore', { loreBook: bk.id, lorePage: 'r1' });
      return bk.id;
    });
    await p.waitForTimeout(900);
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(300);
    const ED = '.lr-ed';
    // ---------- Markdown при наборе ----------
    await toEnd(ED);
    await p.keyboard.press('Enter');
    await p.keyboard.type('## Сцены');
    await p.keyboard.press('Enter');
    await p.keyboard.type('[] Засада у моста');
    await p.keyboard.press('Enter');
    await p.keyboard.type('Торг с купцом');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await p.keyboard.type('1. Первый');
    await p.keyboard.press('Enter');
    await p.keyboard.type('Второй');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    let h = (await page(bid, 'r1')).html;
    ok('Markdown: «## » — заголовок 2', /<h2>Сцены<\/h2>/.test(h), h);
    ok(
      'Markdown: «[] » — чек-лист, Enter — новый пункт с галочкой',
      /<ul class="rx-chk"><li data-chk="0">Засада у моста<\/li><li data-chk="0">Торг с купцом<\/li><\/ul>/.test(h),
      h
    );
    ok('Markdown: «1. » — нумерованный список', /<ol><li>Первый<\/li><li>Второй<\/li><\/ol>/.test(h), h);
    // ---------- меню «/» ----------
    await p.keyboard.type('/табл');
    await p.waitForTimeout(150);
    const items = await p.$$eval('.rx-menu .rx-mi b', L => L.map(x => x.textContent));
    ok('меню «/»: поиск по названию', items.length === 1 && items[0] === 'Таблица', items.join());
    await p.keyboard.press('Enter');
    await p.waitForTimeout(150);
    h = (await page(bid, 'r1')).html;
    ok(
      'меню «/»: таблица 3×3 со строкой заголовка, «/табл» убрано',
      /<table class="rx-tbl"><thead><tr>(<th><br><\/th>){3}<\/tr><\/thead><tbody>(<tr>(<td><br><\/td>){3}<\/tr>){2}<\/tbody><\/table>/.test(
        h
      ) && !/\/табл/.test(h),
      h
    );
    // ---------- таблица: набор и Tab ----------
    for (const t of ['Кто', 'Где', 'Цена', 'Купец', 'Рынок', '5 зм', 'Страж', 'Ворота', '1 зм']) {
      await p.keyboard.type(t);
      await p.keyboard.press('Tab');
    }
    let T = await p.evaluate(() => [...document.querySelectorAll('.lr-ed table.rx-tbl tr')].map(r => [...r.cells].map(c => c.textContent)));
    ok(
      'таблица: Tab — следующая ячейка, в последней — новая строка',
      T.length === 4 && T[1].join() === 'Купец,Рынок,5 зм' && T[3].join() === ',,',
      JSON.stringify(T)
    );
    await p.keyboard.type('Вор');
    // правая кнопка: столбец справа, удалить строку
    await p.click('.lr-ed table.rx-tbl tr:nth-child(1) td:nth-child(3)', { button: 'right' });
    await p.waitForTimeout(100);
    ok('таблица: меню правой кнопки', (await p.$$('.rx-menu .rx-mi')).length === 8);
    await p.click('.rx-menu .rx-mi:has-text("Столбец справа")');
    T = await p.evaluate(() => [...document.querySelectorAll('.lr-ed table.rx-tbl tr')].map(r => r.cells.length));
    ok(
      'таблица: столбец справа во всех строках',
      T.every(n => n === 4),
      T.join()
    );
    await p.click('.lr-ed table.rx-tbl tbody tr:nth-child(3) td:nth-child(1)', { button: 'right' });
    await p.click('.rx-menu .rx-mi:has-text("Удалить строку")');
    T = await p.evaluate(() => [...document.querySelectorAll('.lr-ed table.rx-tbl tr')].map(r => r.cells[0].textContent));
    ok('таблица: удалить строку', T.join() === 'Кто,Купец,Страж', T.join());
    // кнопка «+» снизу — строка
    await p.click('.lr-ed table.rx-tbl tbody tr:nth-child(1) td:nth-child(2)');
    await p.waitForTimeout(100);
    const plus = await p.$('.rx-tadd .rx-ta-r:visible');
    ok('таблица: кнопки «+» у края видны', !!plus && !!(await p.$('.rx-tadd .rx-ta-c:visible')));
    if (plus) await plus.click();
    ok('таблица: «+» снизу добавляет строку', (await p.$$('.lr-ed table.rx-tbl tr')).length === 4);
    // строка заголовка: снять и вернуть
    await p.click('.lr-ed table.rx-tbl tbody td', { button: 'right' });
    await p.click('.rx-menu .rx-mi:has-text("Убрать строку заголовка")');
    ok('таблица: строку заголовка можно снять', !(await p.$('.lr-ed table.rx-tbl thead')));
    await p.click('.lr-ed table.rx-tbl td', { button: 'right' });
    await p.click('.rx-menu .rx-mi:has-text("Первая строка — заголовок")');
    ok('таблица: и вернуть', (await p.$$eval('.lr-ed table.rx-tbl thead th', L => L.map(x => x.textContent))).join() === 'Кто,Где,Цена,');
    // ширина столбца перетаскиванием
    const cb = await p.$eval('.lr-ed table.rx-tbl th', x => {
      const r = x.getBoundingClientRect();
      return { x: r.right - 2, y: r.top + r.height / 2, w: r.width };
    });
    await p.mouse.move(cb.x, cb.y);
    await p.mouse.down();
    await p.mouse.move(cb.x + 80, cb.y, { steps: 4 });
    await p.mouse.up();
    h = (await page(bid, 'r1')).html;
    const cw = (h.match(/<col style="width: (\d+)px;?">/) || [])[1];
    ok('таблица: ширина столбца перетаскиванием сохраняется', cw && Math.abs(Number(cw) - (cb.w + 80)) < 6, cw + ' / ' + (cb.w + 80));
    // секрет в ячейке
    await p.click('.lr-ed table.rx-tbl tbody tr:nth-child(3) td:nth-child(1)');
    await p.click('[data-lfmt="secret"]');
    let pg = await page(bid, 'r1');
    ok(
      'секрет в ячейке: текст ушел в secrets, таблица на месте',
      /<td><div data-secret="[^"]+"><\/div><\/td>/.test(pg.html) &&
        Object.values(pg.secrets || {}).some(s => /Страж/.test(s.html)) &&
        !/Страж/.test(pg.html),
      pg.html
    );
    // галочка в правке
    await p.evaluate(() => {
      const li = document.querySelector('.lr-ed ul.rx-chk li');
      const r = li.getBoundingClientRect();
      li.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: r.left + 6, clientY: r.top + 8 }));
    });
    pg = await page(bid, 'r1');
    ok('чек-лист: галочка в правке сохраняется', /<li data-chk="1">Засада у моста/.test(pg.html), pg.html);
    // ---------- режим чтения ----------
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(300);
    ok('чтение: таблица и чек-лист показаны', !!(await p.$('.lr-v table.rx-tbl')) && (await p.$$('.lr-v ul.rx-chk li')).length === 2);
    ok('чтение: секрет в ячейке с подписью', !!(await p.$('.lr-v table.rx-tbl td .lr-sec [data-lsecopen]')));
    const li2 = await p.$eval('.lr-v ul.rx-chk li:nth-child(2)', x => {
      const r = x.getBoundingClientRect();
      return { x: r.left + 6, y: r.top + 8 };
    });
    await p.mouse.click(li2.x, li2.y);
    await p.waitForTimeout(100);
    pg = await page(bid, 'r1');
    ok(
      'чтение: галочка ставится и сохраняется без правки',
      /<li data-chk="1">Торг с купцом/.test(pg.html) && Object.keys(pg.secrets || {}).length === 1,
      pg.html
    );
    // ---------- Markdown ----------
    await p.click('[data-lexp="mdpg"]');
    await p.waitForTimeout(200);
    let md = await p.evaluate(() => window.__md);
    ok(
      'Markdown страницы: заголовок, чек-лист, нумерация',
      /^# План/.test(md) &&
        /## Сцены/.test(md) &&
        /- \[x\] Засада у моста/.test(md) &&
        /- \[x\] Торг с купцом/.test(md) &&
        /1\. Первый\n2\. Второй/.test(md),
      md
    );
    ok(
      'Markdown страницы: таблица таблицей, секрет помечен',
      /\| Кто \| Где \| Цена \|  \|\n\| --- \| --- \| --- \| --- \|\n\| Купец \| Рынок \| 5 зм \|/.test(md) && /Секрет/.test(md),
      md
    );
    ok('Markdown: ветка — со вложенной страницей', !!(await p.$('[data-lexp="mdbr"]')));
    await p.click('[data-lexp="mdbr"]');
    await p.waitForTimeout(200);
    md = await p.evaluate(() => window.__md);
    ok('Markdown ветки: вложенная страница уровнем ниже', /^# План/.test(md) && /\n## Глава\n\nВнутри\./.test(md), md.slice(-60));
    if (W < 900) await p.click('[data-lback]');
    await p.click('.lr-l [data-lbook]');
    await p.waitForTimeout(300);
    await p.click('[data-lexp="mdp"]');
    md = await p.evaluate(() => window.__md);
    ok('Markdown для игроков: таблица без закрытого секрета', /\| Купец \| Рынок \|/.test(md) && !/Страж/.test(md), md);

    // ---------- окно записи и итоги сессии ----------
    await p.evaluate(b => VTT.Lore.openWindow({ book: b, id: 'r2' }), bid);
    await p.waitForTimeout(300);
    ok('окно записи: панель с таблицей и чек-листом', !!(await p.$('.lw-win [data-rxc="table"]')) && !!(await p.$('.lw-win .lw-ed.rx')));
    await toEnd('.lw-ed');
    await p.keyboard.press('Enter');
    await p.keyboard.type('- пункт');
    await p.waitForTimeout(100);
    ok('окно записи: Markdown и сохранение', /<ul><li>пункт<\/li><\/ul>/.test((await page(bid, 'r2')).html), (await page(bid, 'r2')).html);
    await p.click('.lw-win [data-rxc="chk"]');
    ok('окно записи: кнопка «Чек-лист» меняет список', /<ul class="rx-chk"><li data-chk="0">пункт/.test((await page(bid, 'r2')).html));
    await p.keyboard.press('Escape');
    await p.evaluate(b => VTT.go('chron', { chronBook: b, chronSec: 'sess', chronCur: 's1' }), bid);
    await p.waitForTimeout(700);
    const chOk = !!(await p.$('.ch-ed.rx'));
    ok('итоги сессии: общий редактор', chOk);
    if (chOk) {
      await toEnd('.ch-ed');
      await p.keyboard.press('Enter');
      await p.keyboard.type('/чек');
      await p.keyboard.press('Enter');
      await p.keyboard.type('Найти карту');
      await p.waitForTimeout(400);
      const sh = await p.evaluate(b => VTT.Lore.book(b).chron.sess[0].html, bid);
      ok('итоги сессии: чек-лист через «/» сохраняется', /<ul class="rx-chk"><li data-chk="0">Найти карту<\/li><\/ul>/.test(sh), sh);
    }

    // ---------- упоминание «@» ----------
    const cid = await p.evaluate(async () => {
      await VTT.newChar('dnd2024');
      await new Promise(r => setTimeout(r, 600));
      const x = (await api.charList()).find(q => q.system === 'dnd2024'),
        c = await api.charLoad(x.id);
      c.wiz = false;
      c.name = 'Аэлин Тень';
      await api.charSave(c);
      return c.id;
    });
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 'r2' }), bid);
    await p.waitForTimeout(600);
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(200);
    await toEnd(ED);
    await p.keyboard.press('Enter');
    await p.keyboard.type('Видели @Аэл');
    await p.waitForTimeout(300);
    const at = await p.$$eval('.rx-menu .rx-mi b', L => L.map(x => x.textContent));
    ok('упоминание: «@» ищет персонажа', at.includes('Аэлин Тень'), at.join());
    await p.keyboard.press('Enter');
    await p.waitForTimeout(100);
    h = (await page(bid, 'r2')).html;
    ok('упоминание: вставлено звеном', h.includes(`data-at="c:${cid}"`) && /@Аэлин Тень/.test(h) && !/@Аэл</.test(h), h);
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(300);
    await p.click('.lr-v .rx-at');
    await p.waitForTimeout(700);
    ok('упоминание: щелчок открывает лист персонажа', await p.evaluate(id => VTT.state.view === 'char' && VTT.state.charId === id, cid));

    // ---------- журнал игрока ----------
    const jid = await p.evaluate(async id => {
      const c = await api.charLoad(id);
      c.journal = [
        {
          id: 'j1',
          book: 'Дневник',
          title: 'Прибытие',
          text: 'Первая строка\nвторая строка\n\nНовый абзац',
          steps: [{ id: 'js1', text: 'Позже' }],
        },
      ];
      c.books = ['Дневник'];
      await api.charSave(c);
      VTT.go('home');
      await new Promise(r => setTimeout(r, 300));
      VTT.go('char', { charId: c.id, tab: 'sheet', char: null });
      return c.id;
    }, cid);
    await p.waitForTimeout(1000);
    const tabs = await p.$$eval('[data-ptab]', L => L.map(x => x.dataset.ptab));
    for (const t of tabs) {
      if (await p.$('.jpage [data-j="text"]')) break;
      await p.click(`[data-ptab="${t}"]`);
      await p.waitForTimeout(250);
    }
    const jed = await p.$('.jpage [data-j="text"].rx');
    const shown = !!jid;
    ok('журнал: текст записи — редактор', shown && !!jed);
    if (jed) {
      const jh = await p.$eval('.jpage [data-j="text"].rx', x => x.innerHTML);
      ok('журнал: старый текст перенесен абзацами без потерь', jh === '<p>Первая строка<br>вторая строка</p><p>Новый абзац</p>', jh);
      ok('журнал: точка «Дописать» — тоже редактор', (await p.$eval('.jstep [data-js="text"]', x => x.innerHTML)) === '<p>Позже</p>');
      await toEnd('.jpage [data-j="text"].rx');
      await p.keyboard.press('Enter');
      await p.keyboard.type('[] Вернуть долг');
      await p.waitForTimeout(800);
      const j = await p.evaluate(async id => (await api.charLoad(id)).journal[0], jid);
      ok(
        'журнал: чек-лист сохраняется в html, text — простым текстом',
        /<ul class="rx-chk"><li data-chk="0">Вернуть долг<\/li><\/ul>/.test(j.html || '') && /Новый абзац\nВернуть долг/.test(j.text),
        JSON.stringify(j)
      );
      await p.fill('#jq', 'долг');
      await p.waitForTimeout(700);
      ok('журнал: поиск находит новый текст', (await p.$$('.jpage[data-jid]')).length === 1);
      await p.fill('#jq', 'нет такого');
      await p.waitForTimeout(700);
      ok('журнал: поиск отсекает', (await p.$$('.jpage[data-jid]')).length === 0);
    }
  } catch (e) {
    ok('сценарий без исключений', false, e.message);
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ОШИБОК: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
