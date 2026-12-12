// Второй проход ревизии интерфейса: свои малые окна (ввод строки, подтверждение), отмена удаления вместо вопроса,
// импорт сразу открывает персонажа, умный поиск (раскладка, «е/ё», опечатка), хроника сама открывает единственную кампанию,
// новая армия встает на свободную сторону боя, слои Картографа перетаскиваются, списки «Создания» листаются внутри панелей,
// свернутые группы черт запоминаются. Запуск (нужен сервер на 8765): node tools/tests/ux2.js
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  p.on('pageerror', e => errs.push(e.message));
  // системных окон быть не должно: свои окна включены, любое системное — провал проверки
  let native = 0;
  p.on('dialog', d => {
    native++;
    d.accept();
  });
  p.setDefaultTimeout(6000);
  await p.addInitScript(() => (window.__ownDialogs = true));
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1300);
  const names = () => p.evaluate(async () => (await api.charList()).map(c => c.name));
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      ok(name, false, e.message.split('\n')[0]);
    }
  };

  // ---------- 1. умный поиск ----------
  await step('умный поиск', async () => {
    const r = await p.evaluate(async () => {
      const { smartHit, kbSwap } = await import('./util-base.js');
      return {
        sub: smartHit('Сила воли', 'сила'),
        mid: smartHit('Большая сила', 'сила'),
        kb: smartHit('Сила воли', 'cbkf'),
        kbEn: smartHit('Broadsword', 'икщфв'),
        yo: smartHit('Ёжик в тумане', 'ежик'),
        words: smartHit('Меч широкий, отличный', 'отличный меч'),
        typo: smartHit('Таверна у моста', 'таврена'),
        typo2: smartHit('Выкручивание', 'выкручивние'),
        none: smartHit('Таверна у моста', 'дракон'),
        short: smartHit('Лук', 'лак'),
        swap: kbSwap('cbkf'),
      };
    });
    ok('поиск: начало строки весит больше середины', r.sub === 4 && r.mid === 3, JSON.stringify(r));
    ok('поиск: другая раскладка («cbkf» → «сила», «икщфв» → «broadsword»)', r.kb > 0 && r.kbEn > 0 && r.swap === 'сила', JSON.stringify(r));
    ok('поиск: «е» и «ё» — одна буква', r.yo > 0);
    ok('поиск: слова в любом порядке', r.words > 0);
    ok('поиск: одна опечатка в длинном слове', r.typo > 0 && r.typo2 > 0, JSON.stringify(r));
    ok('поиск: чужое слово и короткое слово с опечаткой не подходят', r.none === 0 && r.short === 0, JSON.stringify(r));
  });

  // ---------- 2. главная: импорт открывает персонажа, удаление с отменой ----------
  await step('главная', async () => {
    await p.evaluate(async () => {
      const c = await (await fetch('samples/sartas.json')).json();
      c.name = 'Сила Импортовна';
      api.openText = async () => ({ name: 'проба.json', text: JSON.stringify(c) });
    });
    await p.click('#imp');
    await p.waitForTimeout(1200);
    const st = await p.evaluate(() => ({ view: VTT.state.view, name: VTT.state.char && VTT.state.char.name }));
    ok(
      'импорт кнопкой: персонаж сразу открыт (было 2 действия → стало 1)',
      st.view === 'char' && st.name === 'Сила Импортовна',
      JSON.stringify(st)
    );
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(600);
    // поиск на главной в другой раскладке
    await p.fill('#hq', 'cbkf');
    await p.waitForTimeout(400);
    ok('главная: поиск в другой раскладке находит персонажа', (await p.$$('.clist .citem')).length === 1);
    await p.fill('#hq', '');
    await p.waitForTimeout(300);
    const id = await p.evaluate(async () => (await api.charList()).find(c => c.name === 'Сила Импортовна').id);
    await p.click(`[data-del="${id}"]`);
    await p.waitForSelector('.mdl.ask.ask-ok');
    ok('удаление спрашивает даже в корзину', /в корзину/i.test(await p.$eval('.mdl.ask', x => x.textContent)));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(600);
    ok('после согласия персонаж в корзине, окно закрыто', !(await names()).includes('Сила Импортовна') && !(await p.$('.mdl.ask')));
    ok('сообщение об удалении с кнопкой «Вернуть»', await p.$('#toast.show .toast-undo'));
    await p.click('#toast .toast-undo');
    await p.waitForTimeout(700);
    ok(
      '«Вернуть» возвращает персонажа из корзины (было 3 действия → стало 1)',
      (await names()).includes('Сила Импортовна') && !(await p.$('#hTrash'))
    );
    // Ctrl+Z, пока висит сообщение
    await p.click(`[data-del="${id}"]`);
    await p.waitForSelector('.mdl.ask.ask-ok');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(700);
    ok('Ctrl+Z, пока видно сообщение, тоже возвращает', (await names()).includes('Сила Импортовна'));
    // свое окно подтверждения: удаление навсегда
    await p.click(`[data-del="${id}"]`);
    await p.waitForSelector('.mdl.ask.ask-ok');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    await p.click('#hTrash');
    await p.waitForSelector('[data-trkill]');
    await p.click('[data-trkill="0"]');
    await p.waitForSelector('.mdl.ask.ask-ok');
    const box = await p.evaluate(() => {
      const o = document.querySelector('.mdl.ask.ask-ok'),
        r = o.firstElementChild.getBoundingClientRect();
      return {
        pop: o.classList.contains('ask-pop'),
        in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        w: r.width,
        yes: o.querySelector('[data-ask="1"]').textContent,
        focus: document.activeElement === o.querySelector('[data-ask="0"]'),
      };
    });
    ok('подтверждение — свое малое окно у кнопки, в пределах экрана', box.pop && box.in && box.w <= 400, JSON.stringify(box));
    ok('главная кнопка названа действием («Удалить»), фокус на «Отмена»', /^Удалить/.test(box.yes) && box.focus, JSON.stringify(box));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok('Esc — отказ: окно закрыто, запись в корзине осталась', !(await p.$('.mdl.ask')) && (await p.$('[data-trkill="0"]')));
    await p.click('[data-trkill="0"]');
    await p.waitForSelector('.mdl.ask.ask-ok');
    // удаление — опасное действие: фокус на «Отмена», Tab — к «Удалить»
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(600);
    ok('Enter — согласие: удалено навсегда', !(await p.$('#hTrash')) && !(await p.$('.mdl.ask')));
  });

  // ---------- 3. ввод строки: малое окно у кнопки ----------
  await step('ввод строки', async () => {
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
    const br = await (await p.$('[data-cnew]')).boundingBox();
    await p.click('[data-cnew]');
    await p.waitForSelector('.mdl.ask .ask-in');
    const r = await p.evaluate(() => {
      const o = document.querySelector('.mdl.ask'),
        x = o.firstElementChild.getBoundingClientRect();
      return {
        pop: o.classList.contains('ask-pop'),
        x: x.left,
        y: x.top,
        w: x.width,
        focus: document.activeElement.classList.contains('ask-in'),
      };
    });
    ok(
      'окно ввода стоит у кнопки, курсор в поле',
      r.pop && r.focus && Math.abs(r.y - (br.y + br.height)) < 40 && Math.abs(r.x - br.x) < 360,
      JSON.stringify([r, br])
    );
    await p.keyboard.type('Пепел');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(900);
    await p.keyboard.press('Escape'); // окно даты новой кампании
    await p.waitForTimeout(300);
    ok('Enter применяет ввод: кампания создана', await p.evaluate(() => !!VTT.Lore.byName('Пепел')));
    // без кнопки рядом — карточка по центру
    const centered = await p.evaluate(async () => {
      await new Promise(r => setTimeout(r, 1700));
      const pr = VTT.askText('Проба', 'текст');
      const o = document.querySelector('.mdl.ask');
      const c = !o.classList.contains('ask-pop');
      o.querySelector('[data-ask="0"]').click();
      return c && (await pr) === null;
    });
    ok('без кнопки рядом — карточка по центру; «Отмена» возвращает пусто', centered);
  });

  // ---------- 4. хроника: единственная кампания открывается сама ----------
  await step('хроника', async () => {
    await p.evaluate(() => VTT.go('chron', { chronBook: null }));
    await p.waitForTimeout(1000);
    ok('одна кампания: хроника открыта сразу (было 3 перехода → стало 1)', (await p.$$('[data-cs]')).length > 3);
    await p.evaluate(async () => {
      VTT.Lore.newCampaign('Вторая');
      await VTT.Lore.flush();
      await VTT.go('chron', { chronBook: null });
    });
    await p.waitForTimeout(800);
    ok('две кампании: выбор плитками', (await p.$$('[data-chpick]')).length === 2);
    await p.click('[data-chpick]');
    await p.waitForTimeout(800);
    ok('плитка открывает хронику кампании', (await p.$$('[data-cs]')).length > 3);
  });

  // ---------- 5. массовый бой: новая армия встает на свободную сторону ----------
  await step('массовый бой', async () => {
    await p.evaluate(() => VTT.go('mass'));
    await p.waitForTimeout(700);
    await p.click('[data-manew]');
    await p.waitForTimeout(300);
    await p.click('[data-manew]');
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const d = Mass._db();
      return [
        d.battle.a === d.armies[0].id,
        d.battle.b === d.armies[1].id,
        document.querySelector('[data-mb="a"]').value === d.armies[0].id,
      ];
    });
    ok('две новые армии сами заняли стороны А и Б (было 4 действия → стало 2)', r.every(Boolean), JSON.stringify(r));
    await p.click('[data-manew]');
    await p.waitForTimeout(300);
    ok(
      'третья армия занятые стороны не трогает',
      await p.evaluate(() => {
        const d = Mass._db();
        return d.battle.a === d.armies[0].id && d.battle.b === d.armies[1].id;
      })
    );
  });

  // ---------- 6. Картограф: слои перетаскиваются ----------
  await step('слои', async () => {
    await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(700);
    await p.click('[data-mmnew="region"]');
    await p.waitForTimeout(1200);
    const ids = () => p.evaluate(() => VTT.Maps._dbg().M.layers.map(l => l.id));
    const a = await ids();
    await p.locator('.mm-layers li[data-mml]').first().dragTo(p.locator('.mm-layers li[data-mml]').last());
    await p.waitForTimeout(500);
    const c = await ids();
    ok(
      'перетаскивание строки меняет порядок слоев (было N нажатий ▲▼ → стало 1 движение)',
      c[0] === a[a.length - 1] && c.length === a.length,
      a + ' → ' + c
    );
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(400);
    ok('Ctrl+Z возвращает порядок слоев', JSON.stringify(await ids()) === JSON.stringify(a));
  });

  // ---------- 7. «Создание» GURPS: списки листаются внутри панелей ----------
  await step('создание', async () => {
    await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="gurps4"]');
    await p.waitForTimeout(1500);
    await p.click('[data-step="traits"]');
    await p.waitForTimeout(600);
    for (let i = 0; i < 30; i++) {
      await p.click(`.g-lib li:nth-child(${i * 2 + 12}) [data-tadd]`);
      await p.waitForTimeout(120);
      await p.keyboard.press('Escape'); // у черты с модификаторами открывается окно правки
      await p.waitForTimeout(80);
    }
    await p.waitForTimeout(500);
    const m = await p.evaluate(() => {
      const two = document.querySelector('.g-two'),
        mine = two.querySelector('.g-mine'),
        lib = two.querySelector('.g-lib');
      return {
        n: mine.children.length,
        sum: two.querySelector('h3 .g-sum').textContent,
        twoH: two.getBoundingClientRect().height,
        mineScroll: mine.scrollHeight > mine.clientHeight + 4 && getComputedStyle(mine).overflowY === 'auto',
        libScroll: lib.scrollHeight > lib.clientHeight + 4,
        page: document.scrollingElement.scrollHeight / innerHeight,
      };
    });
    ok('у заголовка «У персонажа» — число взятых записей', Number(m.sum) === m.n && m.n >= 12, JSON.stringify(m));
    ok('обе панели листаются сами, панель не выше экрана', m.mineScroll && m.libScroll && m.twoH <= 900, JSON.stringify(m));
    ok('страница шага не длиннее двух экранов при длинном списке', m.page < 2, 'экранов: ' + m.page.toFixed(2));
    // поиск: другая раскладка, фокус остается в поле
    await p.click('.gq');
    await p.keyboard.type('cbkf', { delay: 30 });
    await p.waitForTimeout(900);
    const q = await p.evaluate(() => [
      document.activeElement.classList.contains('gq'),
      [...document.querySelectorAll('.g-lib li b')].slice(0, 5).map(x => x.textContent),
    ]);
    ok('поиск в библиотеке понимает другую раскладку, курсор остается в поле', q[0] && q[1].some(t => /сил/i.test(t)), JSON.stringify(q));
    // расовая черта → на листе группа, которая сворачивается и запоминается
    await p.click('[data-trace="0"]');
    await p.waitForTimeout(400);
    // лист недоделанного персонажа закрыт до выполнения правил — для проверки листа признак снимается
    await p.evaluate(() => {
      delete VTT.state.char.wiz;
      return VTT.go('char', { tab: 'sheet' });
    });
    await p.waitForTimeout(1200);
    const tabs = await p.$$eval('[data-ptab]', l => l.map(x => x.dataset.ptab));
    for (const t of tabs) {
      if (await p.$('details.g-grpd')) break;
      await p.click(`[data-ptab="${t}"]`);
      await p.waitForTimeout(400);
    }
    ok('на листе черты собраны в сворачиваемые группы', await p.$('details.g-grpd[open]'));
    await p.click('details.g-grpd > summary');
    await p.waitForTimeout(300);
    await p.evaluate(() => VTT.render());
    await p.waitForTimeout(900);
    ok('свернутая группа черт остается свернутой после перерисовки', await p.$('details.g-grpd:not([open])'));
  });

  // ---------- 8. PF2e: поиск по народам, плитки в своей панели ----------
  await step('pf2e', async () => {
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="pf2e"]');
    await p.waitForTimeout(1500);
    await p.click('[data-wotab="anc"]');
    await p.waitForTimeout(600);
    const m = await p.evaluate(() => {
      const g = document.querySelector('.wz-body .sgrid');
      return {
        n: g.children.length,
        scroll: g.scrollHeight > g.clientHeight + 4,
        page: document.scrollingElement.scrollHeight / innerHeight,
      };
    });
    ok('народы PF2e: список листается в своей панели, страница не длиннее 1,5 экрана', m.scroll && m.page < 1.5, JSON.stringify(m));
    await p.click('.wz-body .gq');
    await p.keyboard.type('эльф', { delay: 30 });
    await p.waitForTimeout(700);
    const n2 = await p.evaluate(() => [
      document.querySelectorAll('.wz-body .sgrid > *').length,
      document.activeElement.classList.contains('gq'),
    ]);
    ok('поиск народа сужает список, курсор остается в поле', n2[0] >= 1 && n2[0] < m.n && n2[1], JSON.stringify(n2));
  });

  ok('системных окон (confirm, alert) не было', native === 0, 'было: ' + native);
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `НЕ ПРОШЛО: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
