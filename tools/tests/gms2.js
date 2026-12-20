// Экран ведущего 14.12.2026 (gmscreen.js, card-grid.js): панели Сессия, Отряд, Бой, Звук, Справка, Заготовки; карточки
// сворачиваются, переставляются за заголовок, тянутся за уголок; раскладка на кампанию после перезагрузки; заметки сессии
// и личные — в книге кампании (chron.notes), прежний текст из kv переносится и в kv остается; личное не уходит игрокам
// (копия книги playersBook со всеми разделами); буквы в поле заметки не уходят горячим клавишам; кампания — со стола;
// шпаргалки (закрепленное, таблица ведущего), заготовки (страница «Показать игрокам», сцена «На стол»); правка поля не
// перерисовывает экран; окно не заходит под шапку; снимки 1440 и 390 в трех видах оформления.
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/gms2.js; адрес — VTT_URL (по умолчанию 8765)
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html',
  SHOTS = path.join(__dirname, '..', '..', 'notes', 'gmscreen-shots');
(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [];
  let fails = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) fails++;
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(6000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const W = ms => p.waitForTimeout(ms);
  const kinds = () => p.$$eval('#gmscreen .gms-card', L => L.map(x => x.dataset.kind).join());
  try {
    // кампания с прежней раскладкой экрана (раскладка 1: заметки сессии в kv)
    const cid = await p.evaluate(async () => {
      const c = VTT.Lore.newCampaign('Проверка экрана');
      c.pages = c.pages || [];
      c.pages.push({ id: 'pg1', title: 'Таверна', html: '<p>Тихая таверна у реки</p><p>[[секрет]]</p>' });
      c.pages.push({ id: 'pg2', title: 'Письмо', cat: 'Раздаточные', html: '<p>Приходи в полночь</p>' });
      c.chron = { gens: [{ name: 'Погода', rows: 'Дождь\nСолнце' }], sess: [{ id: 's1', n: 1, title: 'Начало', html: '<p>итог</p>' }] };
      VTT.Lore.save();
      await api.kvSet('gm:' + c.id, {
        cards: [
          { id: 'old1', kind: 'notes', html: '<p>Старый текст ведущего</p>', text: 'Старый текст ведущего' },
          { id: 'old2', kind: 'party' },
        ],
      });
      await api.kvSet('gmscreen', { camp: c.id });
      await api.kvSet('rtables', {
        tables: [{ id: 'rt1', name: 'Встречи в лесу', mode: 'weight', dice: '1d100', rows: 'Волки\nМедведь' }],
      });
      return c.id;
    });
    await W(500);
    await p.keyboard.press('Control+g');
    await W(800);
    ok('Ctrl+G открывает экран', await p.isVisible('#gmscreen'));
    const tabs = await p.$$eval('#gmscreen [data-gtab]', L => L.map(x => x.textContent.replace(/\d+/g, '').trim()).join());
    ok('семь панелей', tabs === 'Сессия,Отряд,Связи,Бой,Звук,Справка,Заготовки', tabs);
    // окно под шапкой, без наложения
    const geo = await p.evaluate(() => [
      document.querySelector('.top').getBoundingClientRect().bottom,
      document.querySelector('#gmscreen').getBoundingClientRect().top,
    ]);
    ok('экран не заходит под шапку', geo[1] >= geo[0] - 1, geo.join());
    // окно экрана — общий механизм плавающих окон: тащится за верхнюю строку, место помнится
    ok(
      'окно на общем механизме окон (win-float)',
      await p.evaluate(() => VTT.WinFloat.of(document.querySelector('#gmscreen')) === 'gmscreen')
    );
    {
      // по умолчанию окно почти во весь экран: сначала уже за левый край, потом сдвинуть
      const bA = await (await p.$('#gmscreen')).boundingBox();
      await p.mouse.move(bA.x + 3, bA.y + bA.height / 2);
      await p.mouse.down();
      await p.mouse.move(bA.x + 303, bA.y + bA.height / 2, { steps: 8 });
      await p.mouse.up();
      await W(300);
      const b0 = await (await p.$('#gmscreen')).boundingBox(),
        h0 = await (await p.$('#gmscreen .gms-top h2')).boundingBox();
      ok('окно сужается за край', Math.abs(b0.width - (bA.width - 300)) < 4, JSON.stringify([bA.width, b0.width]));
      await p.mouse.move(h0.x + 30, h0.y + h0.height / 2);
      await p.mouse.down();
      await p.mouse.move(h0.x - 30, h0.y + h0.height / 2 + 40, { steps: 8 });
      await p.mouse.up();
      await W(300);
      const b1 = await (await p.$('#gmscreen')).boundingBox();
      ok('окно тащится за верхнюю строку', Math.abs(b1.x - b0.x + 60) < 4 && b1.y >= b0.y, JSON.stringify([b0.x, b0.y, b1.x, b1.y]));
      await p.keyboard.press('Control+g');
      await W(200);
      await p.keyboard.press('Control+g');
      await W(900);
      const b2 = await (await p.$('#gmscreen')).boundingBox();
      ok('место окна помнится', Math.abs(b2.x - b1.x) < 2 && Math.abs(b2.y - b1.y) < 2, JSON.stringify([b2.x, b2.y]));
    }
    ok('панель «Сессия»: заметки сессии (перенесены), личные, генератор', (await kinds()) === 'snote,own,gen', await kinds());
    const moved = await p.evaluate(id => {
      const n = (VTT.Lore.book(id).chron.notes || []).find(x => x.gms === 'sess');
      return n && /Старый текст ведущего/.test(n.html);
    }, cid);
    ok('прежние заметки сессии перенесены в книгу кампании', moved);
    const kvKeep = await p.evaluate(async id => JSON.stringify(await api.kvGet('gm:' + id)), cid);
    ok('прежний текст в kv не удален', /Старый текст ведущего/.test(kvKeep));
    ok('текст виден в карточке', /Старый текст ведущего/.test(await p.textContent('#gmscreen [data-kind="snote"] .gms-ed')));

    // личные заметки: в книгу, не перерисовывая экран; буквы не уходят горячим клавишам
    await p.evaluate(() => {
      window.__keys = [];
      document.addEventListener('keydown', e => window.__keys.push(e.key));
      document.querySelector('#gmscreen [data-kind="own"]').dataset.mark = '1';
    });
    await p.click('#gmscreen [data-kind="own"] .gms-ed');
    await p.keyboard.type('Тайна ikjyp');
    await W(700);
    const own = await p.evaluate(id => (VTT.Lore.book(id).chron.notes || []).find(x => x.gms === 'own'), cid);
    ok('личные заметки — в книге кампании', own && /Тайна ikjyp/.test(own.text), own && own.text);
    ok('буквы I K J Y P из поля не уходят горячим клавишам', !(await p.evaluate(() => window.__keys.some(k => /^[ikjyp]$/i.test(k)))));
    ok(
      'правка поля не перерисовывает экран',
      await p.evaluate(() => !!document.querySelector('#gmscreen [data-kind="own"][data-mark="1"]'))
    );
    // личное игрокам не уходит: копия книги со всеми разделами
    const leak = await p.evaluate(async id => {
      const { playersBook, SHARE } = await import('./net-lore.js');
      const all = Object.fromEntries(SHARE.map(([k]) => [k, true]));
      return JSON.stringify(playersBook(VTT.Lore.book(id), all));
    }, cid);
    ok('личные заметки и заметки сессии не уходят игрокам по сети', !/Тайна|Старый текст ведущего/.test(leak), leak.slice(0, 80));
    // сессия у заметки
    await p.selectOption('#gmscreen [data-kind="snote"] [data-gc="sess"]', 's1');
    ok(
      'заметка привязана к сессии',
      await p.evaluate(id => (VTT.Lore.book(id).chron.notes || []).find(x => x.gms === 'sess').sess === 's1', cid)
    );

    // генератор: кнопка перерисовывает только свою карточку
    await p.click('#gmscreen [data-kind="gen"] [data-gk="roll"][data-n="1"]');
    ok('генератор бросает', /Дождь|Солнце/.test(await p.textContent('#gmscreen [data-kind="gen"] .ch-gres')));
    ok(
      'остальные карточки не перерисованы',
      await p.evaluate(() => !!document.querySelector('#gmscreen [data-kind="own"][data-mark="1"]'))
    );

    // сворачивание
    await p.click('#gmscreen [data-kind="gen"] [data-gk="fold"]');
    ok('карточка сворачивается', await p.evaluate(() => document.querySelector('#gmscreen [data-kind="gen"] .gms-b').hidden));
    await p.click('#gmscreen [data-kind="gen"] [data-gk="fold"]');

    // перестановка за заголовок: генератор перед заметками сессии
    const hd = await p.$('#gmscreen [data-kind="gen"] > header b'),
      to = await p.$('#gmscreen [data-kind="snote"]');
    const a = await hd.boundingBox(),
      c = await to.boundingBox();
    await p.mouse.move(a.x + 10, a.y + 5);
    await p.mouse.down();
    await p.mouse.move(a.x - 40, a.y + 10, { steps: 4 });
    await p.mouse.move(c.x + 20, c.y + 40, { steps: 8 });
    await p.mouse.up();
    await W(300);
    ok('перестановка за заголовок', (await kinds()) === 'gen,snote,own', await kinds());
    // размер за уголок: шире на столбец и выше
    const rs = await (await p.$('#gmscreen [data-kind="own"] .cg-rs')).boundingBox(),
      w0 = (await (await p.$('#gmscreen [data-kind="own"]')).boundingBox()).width;
    await p.mouse.move(rs.x + 8, rs.y + 8);
    await p.mouse.down();
    await p.mouse.move(rs.x + 8 + w0 * 0.7, rs.y + 160, { steps: 8 });
    await p.mouse.up();
    await W(300);
    const sz = await p.evaluate(() => {
      const s = document.querySelector('#gmscreen [data-kind="own"]');
      return { span: s.style.gridColumn, h: parseInt(s.style.height) };
    });
    ok('уголок меняет ширину по столбцам и высоту', /span 2/.test(sz.span) && sz.h > 200, JSON.stringify(sz));
    // клавиатура на уголке
    await p.focus('#gmscreen [data-kind="own"] .cg-rs');
    await p.keyboard.press('ArrowDown');
    const h2 = await p.evaluate(() => parseInt(document.querySelector('#gmscreen [data-kind="own"]').style.height));
    ok('стрелка на уголке меняет высоту', h2 === sz.h + 20, h2);

    // панели
    await p.click('#gmscreen [data-gtab="party"]');
    await W(600);
    ok('панель «Отряд»: сводка (прежняя карточка)', (await kinds()) === 'party', await kinds());
    await p.click('#gmscreen [data-gtab="fight"]');
    ok('панель «Бой»: встречи стола и бюджет', (await kinds()) === 'tenc,enc', await kinds());
    ok('встречи без стола — подсказка открыть стол', /Открой стол/.test(await p.textContent('#gmscreen [data-kind="tenc"]')));
    await p.click('#gmscreen [data-gtab="sound"]');
    ok(
      'панель «Звук»',
      (await kinds()) === 'sound' && !!(await p.$('#gmscreen [data-kind="sound"] .snd, #gmscreen [data-kind="sound"] [data-sk]'))
    );

    // справка: шпаргалка и таблица ведущего
    await p.evaluate(() => api.kvSet('cheat-pins', {}));
    await p.click('#gmscreen [data-gtab="ref"]');
    await W(1200);
    ok('панель «Справка»: шпаргалки и страница лора', (await kinds()) === 'cheat,lore', await kinds());
    await p.selectOption('#gmscreen [data-kind="cheat"] [data-gc="rtadd"]', 'rt1');
    await W(500);
    await p.click('#gmscreen [data-kind="cheat"] [data-gk="rtroll"]');
    await W(500);
    ok('таблица ведущего закреплена и бросается', /Волки|Медведь/.test(await p.textContent('#gmscreen [data-kind="cheat"]')));
    // закрепить строку в окне шпаргалки — она появится в карточке
    await p.click('#gmscreen [data-kind="cheat"] [data-gk="cheat"]');
    await W(1500);
    const pinName = await p.evaluate(() => {
      const r = document.querySelector('.cs-win .cs-body [data-cspin]');
      if (!r) return '';
      r.click();
      return r.closest('tr, [data-csrow]').querySelector('td, dt').textContent.trim();
    });
    await p.keyboard.press('Escape');
    await W(300);
    await p.click('#gmscreen [data-gtab="prep"]');
    await p.click('#gmscreen [data-gtab="ref"]');
    await W(1500);
    ok(
      'закрепленное в шпаргалке видно в карточке',
      pinName && (await p.textContent('#gmscreen [data-kind="cheat"] .gms-pins')).includes(pinName.slice(0, 12)),
      pinName
    );
    ok(
      'страница лора с кнопкой «Показать игрокам»',
      /Тихая таверна/.test(await p.textContent('#gmscreen [data-kind="lore"]')) &&
        !!(await p.$('#gmscreen [data-kind="lore"] [data-gk="lshow"]'))
    );

    // заготовки: раздатка и сцена
    await p.click('#gmscreen [data-gtab="prep"]');
    await W(600);
    await p.selectOption('#gmscreen [data-kind="prep"] [data-gc="addT"]', 'ho');
    await W(500);
    await p.selectOption('#gmscreen [data-kind="prep"] [data-gc="padd"]', 'pg2');
    await W(500);
    ok('раздатка в заготовках', /Письмо/.test(await p.textContent('#gmscreen [data-kind="prep"] .gms-prep')));
    const sent = await p.evaluate(async () => {
      // стол ленивый: показ игрокам загружает его сам; здесь — заранее, чтобы подменить handout
      await window.__vttLazy.need('table');
      let got = null;
      const was = VTT.Table.handout;
      VTT.Table.handout = h => (got = h);
      document.querySelector('#gmscreen [data-kind="prep"] [data-gk="pshow"]').click();
      await new Promise(r => setTimeout(r, 400));
      VTT.Table.handout = was;
      return got;
    });
    ok('«Показать игрокам» отправляет раздатку', sent && sent.title === 'Письмо' && /полночь/.test(sent.html), JSON.stringify(sent));

    // перезагрузка: раскладка кампании на месте
    await p.keyboard.press('Escape');
    await W(300);
    ok('Esc закрывает экран', !(await p.$('#gmscreen')));
    await p.reload();
    await W(1500);
    await p.click('#gmsBtn');
    await W(900);
    ok('после перезагрузки — та же панель', (await p.getAttribute('#gmscreen [data-gtab="prep"]', 'aria-selected')) === 'true');
    await p.click('#gmscreen [data-gtab="sess"]');
    await W(500);
    ok('порядок карточек сохранился', (await kinds()) === 'gen,snote,own', await kinds());
    ok('размер сохранился', /span 2/.test(await p.evaluate(() => document.querySelector('#gmscreen [data-kind="own"]').style.gridColumn)));
    ok('личные заметки на месте', /Тайна/.test(await p.textContent('#gmscreen [data-kind="own"] .gms-ed')));
    await p.keyboard.press('Control+g');
    await W(300);

    // доска ведущего в хронике видит те же заметки
    // кампания со стола: открыть стол этой кампании — экран берет ее и не дает выбрать другую
    await p.evaluate(async id => {
      await api.kvSet('gmscreen', { camp: '' });
      await VTT.go('table', { tableCamp: id });
    }, cid);
    await W(1500);
    await p.keyboard.press('Control+g');
    await W(900);
    ok(
      'кампания берется со стола',
      /Проверка экрана/.test(await p.textContent('#gmscreen .gms-camp')) && !(await p.$('#gmscreen [data-gs="camp"]'))
    );
    await p.click('#gmscreen [data-gtab="fight"]');
    await W(400);
    ok('встречи стола видны', /Встреча 1/.test(await p.textContent('#gmscreen [data-kind="tenc"]')));
    await p.click('#gmscreen [data-kind="tenc"] [data-gk="tadd"]');
    await W(300);
    ok('новая встреча со экрана', (await p.evaluate(() => VTT.Table._dbg().sc.encs.length)) === 2);

    // снимки: 1440 и 390, три вида
    for (const look of ['forged', 'quiet', 'soft']) {
      await p.evaluate(l => window.uiLook && window.uiLook.set(l), look);
      await p.click('#gmscreen [data-gtab="sess"]');
      await W(400);
      await p.screenshot({ path: path.join(SHOTS, `gms-1440-${look}.png`) });
    }
    await p.keyboard.press('Control+g');
    await p.setViewportSize({ width: 390, height: 844 });
    await W(500);
    await p.keyboard.press('Control+g');
    await W(900);
    const g390 = await p.evaluate(() => {
      const s = document.querySelector('#gmscreen'),
        r = s.getBoundingClientRect(),
        top = document.querySelector('.top').getBoundingClientRect().bottom,
        wide = [...s.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > innerWidth + 1 && !x.closest('.gms-tabs')).length;
      return { top: r.top >= top - 1, wide, cols: getComputedStyle(s.querySelector('.gms-grid')).gridTemplateColumns.split(' ').length };
    });
    ok('390: под шапкой, один столбец, ничего не выходит за край', g390.top && g390.cols === 1 && !g390.wide, JSON.stringify(g390));
    for (const look of ['forged', 'quiet', 'soft']) {
      await p.evaluate(l => window.uiLook && window.uiLook.set(l), look);
      await W(300);
      await p.screenshot({ path: path.join(SHOTS, `gms-390-${look}.png`) });
    }
    await p.evaluate(() => window.uiLook && window.uiLook.set('forged'));
    // окно игроков
    await p.goto(URL0 + '?player=1');
    await W(1200);
    await p.keyboard.press('Control+g');
    await W(400);
    ok('в окне игроков экрана ведущего нет', !(await p.$('#gmscreen')) && !(await p.$('#gmsBtn')));
  } catch (e) {
    fails++;
    console.log('STEP', e.message.split('\n')[0]);
  }
  errs.forEach(e => console.log('PE', e));
  console.log(fails || errs.length ? `ИТОГ: ошибок ${fails + errs.length}` : 'ИТОГ: все проверки пройдены');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
