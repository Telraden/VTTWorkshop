// Главная (0.037): поиск без учета «ё», понятные ошибки импорта, повторный импорт (обновить или копия), имена копий,
// подсказки про .gcs/.xml и резервную копию, кампания из списка, память поиска и порядка, перетаскивание файлов,
// действия над несколькими персонажами и корзина.
// Запуск (нужен сервер): node tools/tests/msc1.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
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
  const toast = () => p.$eval('#toast', t => t.textContent);
  const home = async () => {
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
  };
  const names = () => p.$$eval('#clist .copen b', a => a.map(x => x.textContent.trim()));
  const imp = async (name, text) => {
    await p.evaluate(([n, t]) => (api.openText = async () => ({ name: n, text: t })), [name, text]);
    await p.click('#imp');
    await p.waitForTimeout(500);
    // импорт кнопкой сразу открывает нового персонажа; проверки идут по списку — назад на главную
    if (await p.evaluate(() => VTT.state.view !== 'home')) await home();
  };
  try {
    // ---------- пустой список: подсказка про форматы; резервная копия — что в нее входит ----------
    await p.evaluate(async () => {
      for (const c of await api.charList()) await api.charDelete(c.id);
    });
    await home();
    const empty = await p.textContent('#clist');
    ok('пусто: подсказка называет .gcs и .xml', /\.gcs/.test(empty) && /\.xml/.test(empty), empty.trim().slice(0, 90));
    // подсказки у понятной кнопки нет (решение автора 14.12.2026): проверяем подпись или имя для читалки
    const bt = await p.$eval('#bkMake', b => (b.getAttribute('aria-label') || b.textContent || '').trim());
    ok('резервная копия: кнопка с подписью «Резервная копия»', /Резервная копия/.test(bt), bt.slice(0, 80));

    // ---------- ошибки импорта по-русски ----------
    await imp('broken.json', '{"name": "А", ');
    let t = await toast();
    ok('битый JSON: русское объяснение', /это не персонаж/i.test(t) && !/Unexpected|JSON input/.test(t), t);
    await imp('page.xml', '<html><body>нет</body></html>');
    t = await toast();
    ok('чужой XML: русское объяснение', /это не персонаж/.test(t) && /XML/.test(t) && /GMentor/.test(t) && !/Unexpected token/.test(t), t);
    await imp('x.json', '{"a":1}');
    t = await toast();
    ok('JSON не персонаж: список форматов', /\.gcs \(GCS 5\)/.test(t), t);
    await imp('empty.json', '');
    ok('пустой файл', /пустой/.test(await toast()));

    // ---------- импорт и повторный импорт ----------
    const sysId = await p.evaluate(async () => (await api.sysList()).find(s => !s.base).id);
    const ch = { id: 'q1', name: 'Пётр Тестовый', system: sysId, data: { a: 1 }, texts: [] };
    await imp('petr.json', JSON.stringify(ch));
    ok('импорт: персонаж добавлен', (await names()).includes('Пётр Тестовый'), (await names()).join(', '));
    await imp('petr.json', JSON.stringify({ ...ch, data: { a: 2 } }));
    ok(
      'повторный импорт: вопрос «обновить или копия»',
      !!(await p.$('.hchoose [data-ch="upd"]')) && !!(await p.$('.hchoose [data-ch="copy"]'))
    );
    await p.click('.hchoose [data-ch="upd"]');
    await p.waitForTimeout(500);
    let n = await names();
    const upd = await p.evaluate(async () => {
      const l = await api.charList(),
        c = l.find(x => x.name === 'Пётр Тестовый');
      return c ? (await api.charLoad(c.id)).data.a : null;
    });
    ok(
      '«Обновить существующего»: копии нет, данные новые',
      n.filter(x => /Пётр/.test(x)).length === 1 && upd === 2,
      n.join(', ') + ' a=' + upd
    );
    await imp('petr.json', JSON.stringify(ch));
    await p.click('.hchoose [data-ch="copy"]');
    await p.waitForTimeout(500);
    if (await p.evaluate(() => VTT.state.view !== 'home')) await home(); // копия открылась сама
    n = await names();
    ok('«Добавить копию»: копия с пометкой', n.includes('Пётр Тестовый (копия)'), n.join(', '));

    // ---------- копия копии ----------
    const dupOf = async nm => {
      const id = await p.evaluate(async nm => (await api.charList()).find(x => x.name === nm).id, nm);
      await p.click(`[data-dup="${id}"]`);
      await p.waitForTimeout(500);
    };
    await dupOf('Пётр Тестовый (копия)');
    await dupOf('Пётр Тестовый (копия)');
    n = await names();
    ok(
      'копия копии: «(копия 2)», «(копия 3)»',
      n.includes('Пётр Тестовый (копия 2)') && n.includes('Пётр Тестовый (копия 3)'),
      n.join(', ')
    );
    ok('нет «(копия) (копия)»', !n.some(x => /\(копия\)\s*\(копия/.test(x)));

    // ---------- поиск: «ё» = «е», регистр не важен ----------
    await p.fill('#hq', 'петр');
    await p.waitForTimeout(200);
    const a1 = (await names()).length;
    await p.fill('#hq', 'ПЁТР');
    await p.waitForTimeout(200);
    const a2 = (await names()).length;
    ok('главная: «петр» и «ПЁТР» находят «Пётр»', a1 === 4 && a2 === 4, a1 + ' / ' + a2);

    // ---------- память поиска и порядка между запусками ----------
    await p.selectOption('#hsort', 'name');
    await p.waitForTimeout(600);
    await p.reload();
    await p.waitForTimeout(1300);
    await home();
    ok('после перезапуска: поиск и порядок те же', (await p.inputValue('#hq')) === 'ПЁТР' && (await p.inputValue('#hsort')) === 'name');
    await p.fill('#hq', '');
    await p.waitForTimeout(300);

    // ---------- кампания у карточки: список существующих и новая ----------
    await p.evaluate(async s => {
      VTT.Lore.newCampaign('Альфа', s);
      await VTT.Lore.flush();
    }, sysId);
    await home();
    const pid = await p.evaluate(async () => (await api.charList()).find(x => x.name === 'Пётр Тестовый').id);
    const opts = await p.$$eval(`select[data-camp="${pid}"] option`, a => a.map(o => o.value));
    ok(
      'кампания: выбор из списка, а не ввод текста',
      opts.includes('Альфа') && opts.includes('__new') && opts.includes(''),
      opts.join('|')
    );
    ok('кампания: поля свободного ввода нет', !(await p.$(`input[data-camp="${pid}"]`)));
    await p.click(`[data-cdrag="${pid}"] .camp-m summary`);
    await p.selectOption(`select[data-camp="${pid}"]`, 'Альфа');
    await p.waitForTimeout(600);
    const c1 = await p.evaluate(async id => (await api.charLoad(id)).campaign, pid);
    ok('кампания выбрана из списка', c1 === 'Альфа', c1);
    const cid2 = await p.evaluate(async () => (await api.charList()).find(x => x.name === 'Пётр Тестовый (копия)').id);
    await p.click(`[data-cdrag="${cid2}"] .camp-m summary`);
    await p.selectOption(`select[data-camp="${cid2}"]`, '__new');
    await p.waitForSelector('.mdl.ask .ask-in');
    await p.fill('.mdl.ask .ask-in', 'Бета');
    await p.click('.mdl.ask [data-ask="1"]');
    await p.waitForTimeout(800);
    const beta = await p.evaluate(async id => {
      const b = VTT.Lore.byName('Бета');
      return { camp: (await api.charLoad(id)).campaign, sys: b && VTT.Lore.book(b.id).sys };
    }, cid2);
    ok('новая кампания: создана книга с системой персонажа', beta.camp === 'Бета' && beta.sys === sysId, JSON.stringify(beta));
    const books = await p.evaluate(() => VTT.Lore.books().filter(b => b.kind === 'campaign').length);
    ok('опечаток-кампаний не появилось', books === 2, books);

    // ---------- перетаскивание файла на главную ----------
    await p.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(
        new File([JSON.stringify({ name: 'Ёжик Перетащенный', system: 'fom2', data: {}, texts: [] })], 'ezh.json', {
          type: 'application/json',
        })
      );
      const el = document.querySelector('.home');
      el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await p.waitForTimeout(900);
    ok('файл, брошенный на главную, импортирован', (await names()).includes('Ёжик Перетащенный'), (await names()).join(', '));

    // ---------- несколько сразу: выбор, в кампанию, удаление, корзина ----------
    const ids = await p.evaluate(async () => (await api.charList()).filter(x => /копия [23]/.test(x.name)).map(x => x.id));
    for (const id of ids) await p.check(`[data-csel="${id}"]`);
    await p.waitForTimeout(200);
    ok('выбраны двое: панель действий', /Выбрано: 2/.test(await p.textContent('#cbatch')));
    await p.selectOption('[data-bcamp]', 'Альфа');
    await p.waitForTimeout(800);
    const cc = await p.evaluate(async ids => Promise.all(ids.map(async id => (await api.charLoad(id)).campaign)), ids);
    ok(
      'выбранные привязаны к кампании',
      cc.every(x => x === 'Альфа'),
      cc.join(',')
    );
    for (const id of ids) await p.check(`[data-csel="${id}"]`);
    await p.click('[data-bdel]');
    await p.waitForTimeout(800);
    n = await names();
    ok('выбранные удалены', !n.some(x => /копия [23]/.test(x)), n.join(', '));
    ok('кнопка «Корзина» с числом', /Корзина\s*2/.test(await p.textContent('#hTrash')));
    await p.click('#hTrash');
    await p.waitForSelector('[data-trback]');
    await p.click('[data-trback="0"]');
    await p.waitForTimeout(800);
    n = await names();
    ok('из корзины персонаж вернулся', n.filter(x => /копия [23]/.test(x)).length === 1, n.join(', '));
    const one = await p.evaluate(async () => (await api.charList()).find(x => x.name === 'Ёжик Перетащенный').id);
    await p.click(`[data-del="${one}"]`);
    await p.waitForTimeout(600);
    ok('одиночное удаление тоже в корзину', /Корзина\s*2/.test(await p.textContent('#hTrash')), await p.textContent('#hTrash'));
    await p.click('#hTrash');
    await p.click('[data-trall]');
    await p.waitForTimeout(600);
    ok('корзина очищена', !(await p.$('#hTrash')));
  } catch (e) {
    ok('сценарий', false, e.message.split('\n')[0]);
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `НЕ ПРОШЛО: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
