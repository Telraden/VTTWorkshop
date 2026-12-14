// Доступность окон и шапки (аудит WCAG 2.2, 0.043a): окна Rules.modal, askOk, askText — роль dialog, aria-modal, имя окна,
// Tab не уходит из окна, фон недоступен (inert), после Esc фокус возвращается (компендиум, подтверждение, ввод строки);
// у опасного действия фокус на «Отмена»; лента чата — role=log; у кнопок-значков шапки есть aria-label; «Настройки» в шапке
// на всех экранах, кроме главной (там — кнопка с подписью); «±0» в верхней строке; «Вернуть» держится, пока на нем мышь;
// значок синхронизации без aria-live, объявления — отдельным узлом; ссылка «Перейти к содержимому»; описание записи по
// Shift+F10; тексты проверки правил называют проблему; без липкой шапки при высоте окна до 500 px (масштаб 400%).
// Запуск (нужен сервер на 8765): node tools/tests/a11y2.js
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, v, info = '') => {
    res.push(!!v);
    console.log(v ? 'OK  ' : 'FAIL', n, v ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(6000);
  const act = () =>
    p.evaluate(() =>
      document.activeElement ? document.activeElement.id || document.activeElement.className || document.activeElement.tagName : ''
    );
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1200);
    await p.keyboard.press('Escape');
    await p.evaluate(() => (window.__ownDialogs = true));

    // ---------- ссылка «Перейти к содержимому» ----------
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Tab');
    const skip = await p.evaluate(() => {
      const a = document.activeElement,
        r = a.getBoundingClientRect();
      return { cls: a.className, vis: r.top >= 0 && r.height > 0, href: a.getAttribute('href') };
    });
    ok(
      'первая по Tab — «Перейти к содержимому», видна в фокусе',
      skip.cls === 'skip-link' && skip.vis && skip.href === '#view',
      JSON.stringify(skip)
    );
    const hid = await p.evaluate(
      () => (document.activeElement.blur(), document.querySelector('.skip-link').getBoundingClientRect().bottom <= 0)
    );
    ok('без фокуса ссылка не видна', hid);

    // ---------- шапка: имена кнопок-значков, «Настройки», «±0» ----------
    const hdr = await p.evaluate(() =>
      [...document.querySelectorAll('header.top button')]
        .filter(x => x.offsetWidth && x.textContent.trim().length <= 3)
        .filter(x => !(x.getAttribute('aria-label') || '').trim())
        .map(x => x.id || x.className)
    );
    ok('у всех кнопок-значков шапки есть aria-label', !hdr.length, hdr.join(', '));
    ok(
      '#syncDot без aria-live, есть отдельный узел #syncLive',
      await p.evaluate(() => !document.querySelector('#syncDot[aria-live]') && !!document.querySelector('#syncLive[aria-live]'))
    );
    ok(
      // решение автора 14.12.2026: «Настройки» — только значком (шестерня), второй кнопки с подписью на главной нет
      'на главной «Настройки» — одна шестерня в шапке, без кнопки с подписью',
      await p.evaluate(() => !document.querySelector('header.top [data-go="about"]') && !!document.querySelector('#setBtn').offsetWidth)
    );
    // подсказка при фокусе с клавиатуры
    await p.focus('#compBtn');
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Tab');
    await p.waitForTimeout(100);
    const tip = await p.evaluate(() => {
      const t = document.querySelector('.kb-tip');
      return t ? t.textContent : '';
    });
    ok('у кнопки-значка в фокусе с клавиатуры видна подсказка', /Компендиум/.test(tip), tip);

    // ---------- компендиум: окно, Tab по кругу, фон inert, Esc — фокус обратно ----------
    await p.focus('#compBtn');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#mdl .mdl-b');
    await p.waitForTimeout(400);
    const md = await p.evaluate(() => {
      const box = document.querySelector('#mdl .mdl-b'),
        lb = box.getAttribute('aria-labelledby'),
        x = box.querySelector('.mdl-x');
      return {
        role: box.getAttribute('role'),
        modal: box.getAttribute('aria-modal'),
        name: lb ? (document.getElementById(lb) || {}).textContent : box.getAttribute('aria-label'),
        x: x && x.getAttribute('aria-label'),
        inert: document.querySelector('#view').inert && document.querySelector('header.top').inert,
        focusIn: box.contains(document.activeElement),
      };
    });
    ok(
      'компендиум: role=dialog, aria-modal, имя «Компендиум»',
      md.role === 'dialog' && md.modal === 'true' && /Компендиум/.test(md.name || ''),
      JSON.stringify(md)
    );
    ok('компендиум: у крестика aria-label «Закрыть»', md.x === 'Закрыть');
    ok('компендиум: фон (шапка и экран) inert, фокус в окне', md.inert && md.focusIn, JSON.stringify(md));
    let out = 0;
    for (let i = 0; i < 60; i++) {
      await p.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
      if (!(await p.evaluate(() => document.querySelector('#mdl').contains(document.activeElement)))) out++;
    }
    ok('компендиум: Tab и Shift+Tab не выходят из окна (60 нажатий)', !out, 'вне окна: ' + out);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok(
      'компендиум: после Esc фокус на кнопке компендиума, фон снова доступен',
      (await act()) === 'compBtn' &&
        (await p.evaluate(() => !document.querySelector('#view').inert && !document.querySelector('header.top').inert)),
      await act()
    );

    // ---------- справка: Tab по кругу и с конца в начало ----------
    await p.focus('#helpBtn');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#mdl .mdl-b');
    const ends = await p.evaluate(() => {
      const box = document.querySelector('#mdl .mdl-b');
      const L = [
        ...box.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'),
      ].filter(x => x.offsetWidth || x.offsetHeight);
      L[L.length - 1].focus();
      return L.length;
    });
    await p.keyboard.press('Tab');
    const wrap = await p.evaluate(() => document.activeElement === document.querySelector('#mdl .mdl-b .mdl-x'));
    ok('справка: Tab с последнего элемента — на первый (крестик)', ends > 1 && wrap);
    await p.keyboard.press('Shift+Tab');
    ok(
      'справка: Shift+Tab с первого — на последний',
      await p.evaluate(
        () =>
          document.querySelector('#mdl').contains(document.activeElement) &&
          document.activeElement !== document.querySelector('#mdl .mdl-x')
      )
    );
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok('справка: после Esc фокус на кнопке «?»', (await act()) === 'helpBtn');

    // ---------- окно подтверждения ----------
    await p.focus('#compBtn');
    const r1 = p.evaluate(async () => {
      const { askOk } = await import('./util.js');
      return askOk('Удалить запись насовсем?');
    });
    await p.waitForSelector('.mdl.ask.ask-ok');
    const ak = await p.evaluate(() => {
      const box = document.querySelector('.ask-ok .mdl-b');
      return {
        role: box.getAttribute('role'),
        modal: box.getAttribute('aria-modal'),
        desc: !!document.getElementById(box.getAttribute('aria-describedby') || '-'),
        cancel: document.activeElement === box.querySelector('[data-ask="0"]'),
        inert: document.querySelector('#view').inert,
      };
    });
    ok(
      'подтверждение: alertdialog, aria-modal, текст вопроса — описание окна',
      ak.role === 'alertdialog' && ak.modal === 'true' && ak.desc,
      JSON.stringify(ak)
    );
    ok('подтверждение «Удалить»: фокус на «Отмена», фон inert', ak.cancel && ak.inert, JSON.stringify(ak));
    let o2 = 0;
    for (let i = 0; i < 6; i++) {
      await p.keyboard.press('Tab');
      if (!(await p.evaluate(() => document.querySelector('.ask-ok').contains(document.activeElement)))) o2++;
    }
    ok('подтверждение: Tab не выходит из окна', !o2);
    await p.keyboard.press('Escape');
    ok('подтверждение: Esc — отказ', (await r1) === false);
    await p.waitForTimeout(100);
    ok('подтверждение: после Esc фокус на прежнем месте', (await act()) === 'compBtn', await act());
    // Enter на «Отмена» — отказ, Tab к «Удалить» и Enter — согласие
    const r2 = p.evaluate(async () => {
      const { askOk } = await import('./util.js');
      return askOk('Удалить запись насовсем?');
    });
    await p.waitForSelector('.mdl.ask.ask-ok');
    await p.keyboard.press('Enter');
    ok('подтверждение «Удалить»: Enter сразу — отказ (фокус на «Отмена»)', (await r2) === false);
    const r3 = p.evaluate(async () => {
      const { askOk } = await import('./util.js');
      return askOk('Удалить запись насовсем?');
    });
    await p.waitForSelector('.mdl.ask.ask-ok');
    await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    ok('подтверждение «Удалить»: Tab и Enter — согласие', (await r3) === true);
    const r4 = p.evaluate(async () => {
      const { askOk } = await import('./util.js');
      return askOk('Применить изменения?');
    });
    await p.waitForSelector('.mdl.ask.ask-ok');
    ok(
      'подтверждение без опасного действия: фокус на кнопке действия',
      await p.evaluate(() => document.activeElement === document.querySelector('.ask-ok [data-ask="1"]'))
    );
    await p.keyboard.press('Enter');
    ok('и Enter — согласие', (await r4) === true);

    // ---------- окно ввода строки ----------
    await p.focus('#helpBtn');
    const r5 = p.evaluate(async () => {
      const { askText } = await import('./util.js');
      return askText('Название сцены', 'Лес');
    });
    await p.waitForSelector('.mdl.ask .ask-in');
    const at = await p.evaluate(() => {
      const box = document.querySelector('.mdl.ask .mdl-b'),
        i = box.querySelector('.ask-in'),
        lb = box.getAttribute('aria-labelledby');
      return {
        modal: box.getAttribute('aria-modal'),
        name: lb ? (document.getElementById(lb) || {}).textContent : '',
        label: i.getAttribute('aria-label') || (i.labels && i.labels[0] && i.labels[0].textContent) || '',
        focus: document.activeElement === i,
      };
    });
    ok(
      'ввод строки: aria-modal, имя по заголовку, у поля подпись, курсор в поле',
      at.modal === 'true' && at.name === 'Название сцены' && at.label === 'Название сцены' && at.focus,
      JSON.stringify(at)
    );
    let o3 = 0;
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press('Tab');
      if (!(await p.evaluate(() => document.querySelector('.mdl.ask').contains(document.activeElement)))) o3++;
    }
    ok('ввод строки: Tab не выходит из окна', !o3);
    await p.focus('.ask-in');
    await p.keyboard.press('Escape');
    ok('ввод строки: Esc — отказ', (await r5) === null);
    await p.waitForTimeout(100);
    ok('ввод строки: после Esc фокус на прежнем месте', (await act()) === 'helpBtn', await act());

    // ---------- вложенные окна: подтверждение поверх окна ----------
    await p.focus('#compBtn');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#mdl .mdl-b');
    // справочник догружается и может сам поставить фокус в поиск — ждем, затем запоминаем, где фокус перед подтверждением
    await p.waitForTimeout(600);
    await p.evaluate(() => {
      document.querySelector('#mdl .mdl-x').focus();
      window.__foc0 = document.activeElement;
    });
    const r6 = p.evaluate(async () => {
      const { askOk } = await import('./util.js');
      return askOk('Применить изменения?');
    });
    await p.waitForSelector('.mdl.ask.ask-ok');
    await p.keyboard.press('Escape');
    await r6;
    await p.waitForTimeout(100);
    const nest = await p.evaluate(() => ({
      back: document.activeElement === window.__foc0 && document.querySelector('#mdl').contains(window.__foc0),
      inert: document.querySelector('#view').inert,
    }));
    ok('вложенное окно: после закрытия фокус в нижнем окне, фон все еще inert', nest.back && nest.inert, JSON.stringify(nest));
    // окно, убранное мимо close() (remove() в модулях): фон снова доступен
    await p.evaluate(() => document.querySelector('#mdl').remove());
    await p.waitForTimeout(100);
    ok(
      'окно убрано remove(): фон снова доступен',
      await p.evaluate(() => !document.querySelector('#view').inert && !document.querySelector('header.top').inert)
    );

    // ---------- «Вернуть» во всплывающем сообщении ----------
    await p.evaluate(async () => {
      const { toastUndo } = await import('./util.js');
      window.__undone = 0;
      toastUndo('Удалено', () => window.__undone++);
    });
    await p.hover('#toast .toast-undo');
    await p.waitForTimeout(13500);
    ok(
      '«Вернуть»: висит дольше 12 с, пока на нем мышь',
      await p.evaluate(() => document.querySelector('#toast').classList.contains('show'))
    );
    await p.mouse.move(5, 600);
    await p.waitForTimeout(4500);
    ok('«Вернуть»: после ухода мыши исчезает', await p.evaluate(() => !document.querySelector('#toast').classList.contains('show')));

    // ---------- чат ----------
    await p.click('#chatBtn');
    await p.waitForTimeout(300);
    ok(
      'лента чата: role=log, aria-live=polite',
      await p.evaluate(() => !!document.querySelector('#chat .ch-log[role="log"][aria-live="polite"]'))
    );
    await p.click('#chatBtn');

    // ---------- лист: «±0» и «Настройки» в шапке, Shift+F10, проверка правил ----------
    const id = await p.evaluate(async () => {
      const c = { id: 'a11y-x', name: '', system: 'gurps4', data: { total: 150 }, fields: {} };
      await api.charSave(c);
      return c.id;
    });
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
    await p.waitForTimeout(1500);
    const hd = await p.evaluate(() => {
      const t = document.querySelector('header.top').getBoundingClientRect(),
        s = document.querySelector('#setBtn').getBoundingClientRect(),
        k = document.querySelector('#bskBtn'),
        kr = k.getBoundingClientRect();
      return {
        set: s.width > 0 && s.top >= t.top && s.bottom <= t.bottom,
        bsk: kr.width > 0 && kr.top >= t.top && kr.bottom <= t.bottom && getComputedStyle(k).position === 'static',
        bskLabel: k.getAttribute('aria-label'),
      };
    });
    ok('на листе: значок «Настройки» в верхней строке', hd.set, JSON.stringify(hd));
    ok('на листе: «±0» в верхней строке, не поверх листа', hd.bsk && !!hd.bskLabel, JSON.stringify(hd));
    await p.click('#setBtn');
    await p.waitForTimeout(800);
    ok('значок «Настройки» открывает настройки', await p.evaluate(() => VTT.state.view === 'about'));
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
    await p.waitForTimeout(1200);
    const pend = await p.evaluate(async () => {
      const c = await api.charLoad('a11y-x'),
        S = await VTT.Sys.get('gurps4');
      return [...VTT.Rules.pending(S, c).bad.map(x => x.text), VTT.Rules.problemText('Выбран класс')];
    });
    ok(
      'проверка правил: замечание называет проблему («Не указано имя», «Не выбран класс»), а не выполненное условие',
      pend.includes('Не указано имя персонажа') && pend.includes('Не выбран класс') && !pend.some(t => /^У персонажа есть|^Выбран/.test(t)),
      JSON.stringify(pend)
    );
    // описание записи с клавиатуры: строка с подсказкой data-tip
    const tipOk = await p.evaluate(() => {
      const el = document.createElement('button');
      el.type = 'button';
      el.id = 'a11yTip';
      el.dataset.tip = 'Проверочное описание';
      el.textContent = 'Строка';
      document.querySelector('#view').appendChild(el);
      el.focus();
      return document.activeElement === el;
    });
    await p.keyboard.press('Shift+F10');
    await p.waitForTimeout(200);
    const ip = await p.evaluate(() => {
      const x = document.querySelector('.ipop');
      return { open: !!x, text: x ? x.textContent : '', focus: !!(x && x.contains(document.activeElement)) };
    });
    ok(
      'Shift+F10 на строке открывает описание, фокус в нем',
      tipOk && ip.open && /Проверочное описание/.test(ip.text) && ip.focus,
      JSON.stringify(ip)
    );
    await p.keyboard.press('Escape');
    await p.waitForTimeout(100);
    ok('Esc закрывает описание, фокус обратно на строку', (await act()) === 'a11yTip' && !(await p.$('.ipop')));
    await p.evaluate(() => api.charDelete('a11y-x'));
  } catch (e) {
    ok('без исключений: ' + e.message, false);
  }
  // ---------- масштаб 400%: 320×256 ----------
  const z = await (await b.newContext({ viewport: { width: 320, height: 256 } })).newPage();
  z.on('pageerror', e => errs.push(e.message));
  await z.goto(URL0);
  await z.waitForTimeout(1200);
  ok(
    '320×256: верхняя строка не прилипает (не position: sticky)',
    await z.evaluate(() => getComputedStyle(document.querySelector('header.top')).position !== 'sticky')
  );
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(x => !x).length;
  console.log(`a11y2: ${res.length - bad} из ${res.length}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
