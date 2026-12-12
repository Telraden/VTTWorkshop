// Рабочее пространство в книге кампании (0.046): дерево (вложить перетаскиванием, порядок, «+» у ветки), обратные
// ссылки (и по «@»), шаблоны (НИП, Локация, Сессия сами для пустой страницы, свой шаблон), таблица страниц (поля типа,
// сортировка, фильтр по меткам, правка в ячейке), вложения (прикрепить, открыть, убрать; игрокам не уходят),
// записки партии не уходят игрокам как страницы лора.
// Запуск (нужен сервер): node tools/tests/lws1.js [ширина]; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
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
  const narrow = W < 900;
  const pg = (bid, id) => p.evaluate(([b, i]) => VTT.Lore.book(b).pages.find(q => q.id === i), [bid, id]);
  const toList = async () => {
    if (narrow && (await p.$('[data-lback]'))) await p.click('[data-lback]');
    await p.waitForTimeout(200);
  };
  try {
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Пограничье');
      const P = (id, title, extra = {}) => ({
        id,
        title,
        cat: bk.cats[0],
        html: '<p>' + title + '.</p>',
        tags: [],
        img: '',
        gm: false,
        ...extra,
      });
      bk.pages.push(
        P('a', 'Альфа', { ptype: 'person', tags: ['город'], pf: { person: ['Кузнец', 'Рынок', 'Денег'] } }),
        P('b', 'Бета', { ptype: 'person', tags: ['лес'], pf: { person: ['Охотник', 'Опушка', 'Мести'] } }),
        P('c', 'Гамма', {
          ptype: 'place',
          html: '<p>Видели <span class="rx-at" contenteditable="false" data-at="p:' + bk.id + '/a">@Альфа</span>.</p>',
        }),
        P('n', 'Записка игрока', { cat: 'Записки партии', own: { by: 'Вера', see: 'all', edit: 'own' }, rev: 1 })
      );
      L.save();
      VTT.go('lore', { loreBook: bk.id, lorePage: 'a' });
      return bk.id;
    });
    await p.waitForTimeout(900);
    // ---------- обратные ссылки по «@» ----------
    ok('обратные ссылки: упоминание «@» считается', /Ссылаются сюда[\s\S]*Гамма/.test(await p.textContent('.lr-m')));
    // ---------- «+» у ветки ----------
    await toList();
    await p.hover('.lr-list li[data-pdrag="a"]');
    await p.click('.lr-list li[data-pdrag="a"] .lr-add');
    await p.waitForTimeout(300);
    const kid = await p.evaluate(b => VTT.Lore.book(b).pages.find(x => x.parent === 'a'), bid);
    ok('«+» у ветки: новая страница внутри', !!kid && (await p.$('.lr-ed')) !== null);
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(200);
    // ---------- перетаскивание: вложить и порядок ----------
    await toList();
    const drag = async (from, to, zone) => {
      await p.evaluate(
        ([f, t, z]) => {
          const a = document.querySelector(`.lr-list li[data-pdrag="${f}"]`),
            c = document.querySelector(`.lr-list li[data-pdrag="${t}"]`),
            r = c.getBoundingClientRect(),
            y = r.top + r.height * (z === 'up' ? 0.1 : z === 'dn' ? 0.9 : 0.5),
            dt = new DataTransfer();
          a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
          c.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, clientX: r.left + 20, clientY: y }));
          c.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt, clientX: r.left + 20, clientY: y }));
        },
        [from, to, zone]
      );
      await p.waitForTimeout(250);
    };
    await drag('c', 'b', 'in');
    ok('перетаскивание в середину строки: страница вложена', (await pg(bid, 'c')).parent === 'b');
    await drag('c', 'a', 'up');
    let st = await p.evaluate(
      b =>
        VTT.Lore.book(b)
          .pages.filter(x => !x.parent && x.cat !== 'Записки партии')
          .sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9))
          .map(x => x.id)
          .join(),
      bid
    );
    ok('перетаскивание к верхнему краю: выше и снова на верхнем уровне', st === 'c,a,b' && !(await pg(bid, 'c')).parent, st);
    await drag('c', 'b', 'dn');
    st = await p.evaluate(
      b =>
        VTT.Lore.book(b)
          .pages.filter(x => !x.parent && x.cat !== 'Записки партии')
          .sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9))
          .map(x => x.id)
          .join(),
      bid
    );
    ok('перетаскивание к нижнему краю: ниже', st === 'a,b,c', st);
    await drag('a', kid.id, 'in');
    ok('страницу нельзя вложить в ее же ветку', !(await pg(bid, 'a')).parent);
    // ---------- шаблоны ----------
    await p.evaluate(() => document.querySelector('[data-lnp]').click());
    await p.waitForTimeout(300);
    await p.selectOption('[data-lf="ptype"]', 'person');
    await p.waitForTimeout(300);
    const np = await p.evaluate(b => VTT.Lore.book(b).pages.slice(-1)[0], bid);
    ok(
      'шаблон: пустая страница НИП получает скелет и секрет',
      /<h2>Внешность<\/h2>/.test(np.html) &&
        /<h2>Секрет<\/h2><div data-secret="[^"]+"><\/div>/.test(np.html) &&
        Object.keys(np.secrets || {}).length === 1,
      np.html
    );
    await p.selectOption('[data-lf="ptype"]', 'sess');
    await p.waitForTimeout(200);
    ok(
      'шаблон: смена типа у страницы с текстом текст не трогает',
      /Внешность/.test((await pg(bid, np.id)).html) && !/Сцена 1/.test((await pg(bid, np.id)).html)
    );
    await p.selectOption('[data-ltpl]', 'std:sess');
    await p.waitForTimeout(300);
    ok(
      'шаблон «Сессия» в конец: сцены чек-листом',
      /Внешность[\s\S]*<ul class="rx-chk"><li data-chk="0">Сцена 1/.test((await pg(bid, np.id)).html)
    );
    // свой шаблон
    await p.evaluate(() => (window.__ask = 'Мой НИП'));
    p.once('dialog', d => d.accept());
    await p.click('[data-ltplsave]');
    await p.waitForTimeout(150);
    const ask = await p.$('.mdl.ask .ask-in');
    if (ask) {
      await ask.fill('Мой НИП');
      await p.keyboard.press('Enter');
    }
    await p.waitForTimeout(300);
    const tp = await p.evaluate(b => VTT.Lore.book(b).tpls, bid);
    ok(
      'свой шаблон сохраняется в книге',
      tp && tp.length === 1 && tp[0].name === 'Мой НИП' && /Внешность/.test(tp[0].html) && /Что НИП скрывает/.test(tp[0].html)
    );
    ok('свой шаблон — в списке', !!(await p.$(`[data-ltpl] option[value="my:${tp && tp[0].id}"]`)));
    // ---------- вложения ----------
    await p.evaluate(() => {
      window.__opened = [];
      api.fileAdd = async () => [
        { n: 'Карта.pdf', ref: 'vttfile://f/0123456789abcdef0123.pdf', size: 204800 },
        { err: 'вид файла не подходит: x.exe' },
      ];
      api.fileOpen = async r => (window.__opened.push(r), '');
    });
    await p.click('[data-lfadd]');
    await p.waitForTimeout(300);
    let f = (await pg(bid, np.id)).files;
    ok('вложение: прикреплено, неподходящий файл — сообщение', f && f.length === 1 && f[0].n === 'Карта.pdf' && f[0].size === 204800);
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(300);
    ok('вложение: видно на странице с размером', /Вложения[\s\S]*Карта\.pdf[\s\S]*200 КБ/.test(await p.textContent('.lr-m')));
    await p.click('[data-lfopen]');
    await p.waitForTimeout(100);
    ok('вложение: открывается по ссылке', (await p.evaluate(() => window.__opened)).join() === 'vttfile://f/0123456789abcdef0123.pdf');
    const pb = await p.evaluate(async b => {
      const m = await import('./net-lore.js');
      return m.playersBook(VTT.Lore.book(b), {}, []);
    }, bid);
    const mine = pb.pages.find(x => x.id === np.id);
    // вложения видимой страницы игрокам уходят списком (имя, ссылка, размер; файл — по праву, pn1), записки партии — нет
    ok(
      'игрокам: вложения видимой страницы — только имя, ссылка и размер; записки партии в лор не уходят',
      mine &&
        Array.isArray(mine.files) &&
        mine.files.every(f => Object.keys(f).sort().join() === 'n,ref,size') &&
        !pb.pages.some(x => x.id === 'n'),
      JSON.stringify(mine && mine.files)
    );
    await p.click('[data-ledit="1"]');
    await p.waitForTimeout(200);
    await p.click('[data-lfdel="0"]');
    await p.waitForTimeout(200);
    ok('вложение: убирается', !(await pg(bid, np.id)).files);
    await p.click('[data-ledit="0"]');
    await p.waitForTimeout(200);
    // ---------- таблица страниц ----------
    await toList();
    await p.click('[data-ltbl="1"]');
    await p.waitForTimeout(300);
    ok('таблица страниц открывается', !!(await p.$('.lr-tbl')));
    await p.selectOption('[data-ltt="type"]', 'person');
    await p.waitForTimeout(300);
    let rows = await p.$$eval('.lr-tbl tbody tr', L => L.map(r => r.cells[0].textContent.trim()));
    ok(
      'таблица: фильтр по типу, столбцы — поля типа',
      rows.includes('Альфа') && rows.includes('Бета') && !rows.includes('Гамма') && /Роль/.test(await p.textContent('.lr-tbl thead')),
      rows.join()
    );
    await p.selectOption('[data-ltt="tag"]', 'лес');
    await p.waitForTimeout(300);
    rows = await p.$$eval('.lr-tbl tbody tr', L => L.map(r => r.cells[0].textContent.trim()));
    ok('таблица: фильтр по метке', rows.join() === 'Бета', rows.join());
    await p.selectOption('[data-ltt="tag"]', '');
    await p.waitForTimeout(300);
    await p.click('[data-ltsort="f0"]');
    await p.waitForTimeout(200);
    rows = await p.$$eval('.lr-tbl tbody tr', L => L.map(r => r.cells[0].textContent.trim()).filter(x => x === 'Альфа' || x === 'Бета'));
    ok('таблица: сортировка по полю', rows.join() === 'Альфа,Бета', rows.join());
    await p.click('[data-ltsort="f0"]');
    await p.waitForTimeout(200);
    rows = await p.$$eval('.lr-tbl tbody tr', L => L.map(r => r.cells[0].textContent.trim()).filter(x => x === 'Альфа' || x === 'Бета'));
    ok('таблица: повторный щелчок — обратный порядок', rows.join() === 'Бета,Альфа', rows.join());
    await p.fill('.lr-tbl [data-ltf="a|1"]', 'Кузница у ворот');
    await p.waitForTimeout(150);
    ok('таблица: правка поля в ячейке сохраняется', (await pg(bid, 'a')).pf.person[1] === 'Кузница у ворот');
    await p.fill('.lr-tbl [data-ltg="b"]', 'лес, охота');
    await p.press('.lr-tbl [data-ltg="b"]', 'Tab');
    await p.waitForTimeout(200);
    ok('таблица: правка меток', (await pg(bid, 'b')).tags.join() === 'лес,охота');
    await p.click('.lr-tbl [data-lp2="a"]');
    await p.waitForTimeout(300);
    ok('таблица: щелчок по названию открывает страницу', !(await p.$('.lr-tbl')) && /Альфа/.test(await p.textContent('.lr-m h2')));
  } catch (e) {
    ok('сценарий без исключений', false, e.message);
  }
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ОШИБОК: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
