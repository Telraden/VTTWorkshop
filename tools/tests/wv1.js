// Вид листа «Инвентарь» в духе «Ведьмака 3» (sheet-gurps-inv.js, решение автора 13.12.2026), GURPS и АвПП:
// выбор во вкладке «Макет» («Старый / Новый», C.view), манекен по расе и полу и свой арт в полный рост, слоты (щелчок и
// перетаскивание пишут прежние поля worn, equipped, inside), фильтры сетки, подсказка предмета, ЕЖ вводом, клавиатура,
// листание разделов и темные остальные вкладки, обычный вид без изменений. Снимки — notes/witcher-shots/.
// Запуск (нужен сервер на 8765): node tools/tests/wv1.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'witcher-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  // персонаж АвПП: орк, женщина; оружие, щит, лук, колчан со стрелами, броня, кольцо, плащ, зелья, руда, рюкзак с вещами
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = GURPS4.blank(S),
      c = {
        id: 'wv-1',
        system: 'avpp',
        name: 'Гаррошка',
        data: d,
        texts: [],
        facts: [{ k: 'Пол', v: 'женский' }],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
    d.origin = { race: 'орк' };
    d.raceName = 'Орк';
    const add = (n, o = {}) => {
      GURPS4.take(S, c, { raw: L.find(x => x.name === n), type: 'item' });
      const e = d.equip[d.equip.length - 1];
      Object.assign(e, o);
      return e;
    };
    add('Палаш', { worn: false });
    add('Каплевидный щит', { worn: false });
    add('Короткий лук', { worn: false });
    const q = add('Колчан (на 100 стрел)', { box: true });
    add('Стрелы, 20 шт', { inside: q.uid || q.id });
    add('Бригантинный шлем', { worn: false });
    add('Гибельный кожаный доспех', { worn: false });
    add('Темные кожаные сапоги', { worn: false });
    add('Оплетенное медное кольцо', { worn: false });
    add('Льняной плащ', { worn: false });
    add('Слабое лечебное зелье', { qty: 3 });
    add('Медная руда', { qty: 5 });
    const bag = add('Рюкзак', { box: true });
    const id = bag.uid || bag.id;
    add('Лечебное зелье', { inside: id, qty: 2 });
    add('Железная руда', { inside: id, qty: 4 });
    // вторая сумка со своим названием и одной вещью — перенос «сумка на сумку»
    const bag2 = add('Рюкзак', { box: true, ru: 'Котомка' });
    add('Железная руда', { inside: bag2.uid || bag2.id, qty: 1 });
    d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
    // ссылки inside — на uid контейнеров
    d.equip.forEach(e => {
      if (e.inside === q.id) e.inside = q.uid;
      if (e.inside === bag.id) e.inside = bag.uid;
      if (e.inside === bag2.id) e.inside = bag2.uid;
    });
    // до переноса worn: вес, нагрузка, «с собой» и выгрузка GCS (equipped) — после открытия вида не должны измениться
    const c0 = GURPS4.calc(d);
    window._wv0 = {
      wt: c0.wt,
      enc: c0.enc,
      eq: d.equip.map(e => e.equipped),
      gcs: JSON.stringify((await GURPS4.toGCS(S, c)).equipment.map(x => [x.description, x.equipped])),
      undef: d.equip.filter(e => e.worn === undefined).length,
    };
    await api.charSave(c);
    return c.id;
  });
  const open = async () => {
    await p.click('#goHome');
    await p.waitForTimeout(500);
    await p.click(`[data-open="${id}"]`);
    await p.waitForTimeout(900);
  };
  const load = () => p.evaluate(i => api.charLoad(i), id);
  // открыть карточку вещи: повторное нажатие на уже выбранную снимает выбор (ui-select.js) — тогда нажать еще раз
  const cardOf = async i => {
    await p.click(`.wv-inv [data-wvi="${i}"]`);
    await p.waitForTimeout(500);
    if (!(await p.$('.wv-card'))) {
      await p.click(`.wv-inv [data-wvi="${i}"]`);
      await p.waitForTimeout(300);
    }
  };
  // вид листа «Старый / Новый» — только во вкладке «Макет» над «Готовыми макетами» (решения автора 14.12.2026)
  const lookView = async v => {
    await p.click('#topAct [data-tab="layout"], [data-tab="layout"]');
    await p.waitForTimeout(700);
    const names = await p.$$eval('[data-tview]', b => b.map(x => x.textContent.trim()).join(' / '));
    ok('«Вид листа»: «Старый / Новый»', names === 'Старый / Новый', names);
    await p.click(`[data-tview="${v}"]`);
    await p.waitForTimeout(300);
    ok('«Макет»: выбран вид «' + (v ? 'Новый' : 'Старый') + '»', (await p.getAttribute(`[data-tview="${v}"]`, 'aria-pressed')) === 'true');
    await p.click('#topAct [data-tab="sheet"], [data-tab="sheet"]');
    await p.waitForTimeout(800);
  };
  await open();
  // с 20.12.2026 «Новый» вид — по умолчанию у всех (sheetNew в sys-ui.js); «Обычный» — только выбранный явно
  ok('вид «Инвентарь» по умолчанию', !!(await p.$('.sheet.wv')));
  // вид листа выбирается только в «Оформлении листа» (решение автора 14.12.2026, аудит 5): на листе переключателя нет
  ok('на листе нет переключателя вида', !(await p.$('.wv-sw, [data-wview]')));
  await lookView('witcher');
  ok('на листе «Инвентарь» тоже нет переключателя вида', !(await p.$('.wv-sw, [data-wview]')));
  ok('вид «Инвентарь»: страница с сеткой, манекеном и подсказкой', await p.$('.sheet.wv.wv-page .wv-inv .wv-grid'));
  ok('вид по умолчанию: у персонажа нет пометки «Обычный»', (await load()).view !== 'tabs');
  const pic = await p.$eval('.wv-pic', x => x.getAttribute('src'));
  ok('манекен по расе и полу: орк, женщина', /assets\/doll\/orc-f\.webp$/.test(pic), pic);
  ok(
    'разделы: кнопки всех разделов, текущий — «Инвентарь»',
    (await p.$eval('.wv-nav .wv-tab.on', x => x.textContent)) === 'Инвентарь' && (await p.$$('.wv-nav .wv-tab')).length > 2
  );
  const top = await p.$eval('.wv-top', x => x.textContent);
  ok('верхняя строка: деньги, вес и нагрузка, очки', /нагрузка/.test(top) && /очки/.test(top), top);
  ok('уровень нагрузки по русской книге (с. 17): «тяжелая (3)» при 39,75 кг и БГ 10 кг', /нагрузка: тяжелая \(3\)/.test(top), top);
  await p.screenshot({ path: path.join(SHOTS, 'wv-1440-dark.png') });

  // фильтры сетки
  const count = () => p.$$eval('.wv-inv .wv-cell', x => x.length);
  const all = await count();
  await p.click('[data-wvf="mat"]');
  await p.waitForTimeout(400);
  const mats = await p.$$eval('.wv-inv .wv-cell', x => x.map(c => c.getAttribute('aria-label')));
  ok('фильтр «Материалы»: только руда', mats.length === 3 && mats.every(x => /руда/i.test(x)), JSON.stringify(mats));
  await p.click('[data-wvf="cons"]');
  await p.waitForTimeout(400);
  const cons = await p.$$eval('.wv-inv .wv-cell', x => x.map(c => c.getAttribute('aria-label')));
  ok('фильтр «Расходники»: зелья', cons.length === 2 && cons.every(x => /зелье/i.test(x)), JSON.stringify(cons));
  await p.click('[data-wvf=""]');
  await p.waitForTimeout(400);
  ok('фильтр «Все» возвращает все вещи', (await count()) === all, `${await count()} из ${all}`);
  ok('контейнеры — отдельные блоки сетки', (await p.$$('.wv-blk.box')).length === 2);

  // ---------- где лежат вещи (вариант 4, 15.12.2026) ----------
  // перенос worn: записан явно, вес, нагрузка, equipped и выгрузка GCS прежние
  const c0 = await load();
  const mig = await p.evaluate(async cc => {
    const S = await Sys.get('avpp'),
      k = GURPS4.calc(cc.data);
    return {
      undef: cc.data.equip.filter(e => e.worn === undefined && !e.att).length,
      was: window._wv0.undef,
      wt: k.wt === window._wv0.wt && k.enc === window._wv0.enc,
      eq: JSON.stringify(cc.data.equip.map(e => e.equipped)) === JSON.stringify(window._wv0.eq),
      gcs: JSON.stringify((await GURPS4.toGCS(S, cc)).equipment.map(x => [x.description, x.equipped])) === window._wv0.gcs,
    };
  }, c0);
  ok('перенос: worn записан явно у всех вещей (было не задано у ' + mig.was + ')', mig.was > 0 && mig.undef === 0, JSON.stringify(mig));
  ok('перенос: вес и нагрузка не изменились', mig.wt);
  ok('перенос: equipped и выгрузка GCS не изменились', mig.eq && mig.gcs);
  // полка: «Все», «Надето», «Инвентарь» сверху, сумки в прокрутке, «Не с собой» снизу
  const rail = await p.$$eval('.wv-rail .wv-rtb', x => x.map(b => b.dataset.wvp));
  const bagId = c0.data.equip.find(e => e.name === 'Рюкзак' && !e.ru).uid,
    bag2Id = c0.data.equip.find(e => e.ru === 'Котомка').uid,
    qvId = c0.data.equip.find(e => /^Колчан/.test(e.name)).uid;
  ok(
    'полка: Все, Надето, Инвентарь, две сумки, Не с собой; колчан — вещь, не место',
    JSON.stringify(rail) === JSON.stringify(['all', 'eq', 'self', bagId, bag2Id, 'away']),
    JSON.stringify(rail)
  );
  ok('полка: сумки — в прокручиваемой части', (await p.$$('.wv-rscroll .wv-rt')).length === 2);
  ok('плитка 62 px', Math.round(await p.$eval('.wv-rt', x => x.getBoundingClientRect().width)) === 62);
  ok(
    'плитка рюкзака: вес и вместимость «… / 20», кнопка сброса',
    /\/ 20/.test(await p.$eval(`.wv-rt [data-wvp="${bagId}"]`, x => x.textContent)) && (await p.$(`.wv-rt [data-wvdrop]`))
  );
  // «Все»: группы Надето (свернута по умолчанию), Инвентарь, сумки; превью у свернутых нет; легенда
  const grps = await p.$$eval('.wv-grp', x => x.map(g => [g.dataset.wvzone, g.classList.contains('closed')]));
  ok(
    '«Все»: группы по местам, «Надето» свернуто',
    grps[0][0] === 'eq' && grps[0][1] && grps[1][0] === 'self' && !grps[1][1] && grps.some(g => g[0] === bagId),
    JSON.stringify(grps)
  );
  ok('у свернутой группы нет превью значков', !(await p.$('.wv-grp.closed .wv-grid, .wv-grp.closed .wv-cell')));
  ok('легенда: надето, в сумке, не с собой', /надето.*в сумке.*не с собой/.test(await p.$eval('.wv-leg', x => x.textContent)));
  ok('отметка «в сумке» на значках рюкзака', (await p.$$(`.wv-grp[data-wvzone="${bagId}"] .wv-inbag`)).length === 2);
  // свернуть «Инвентарь» — помнится после повторного открытия
  await p.click('[data-wvfold="self"]');
  await p.waitForTimeout(500);
  await open();
  ok('свернутая группа помнится', await p.$('.wv-grp.closed[data-wvzone="self"]'));
  await p.click('[data-wvfold="self"]');
  await p.waitForTimeout(500);
  // «Где лежит» в карточке: руда — «В инвентаре», «Надето» недоступно
  const iOre = c0.data.equip.findIndex(e => e.name === 'Медная руда');
  await p.click(`.wv-inv [data-wvi="${iOre}"]`);
  await p.waitForTimeout(300);
  const wh = await p.$$eval('.wv-tip .wv-seg button', x => x.map(b => [b.textContent.trim(), b.getAttribute('aria-pressed'), b.disabled]));
  ok(
    '«Где лежит»: Надето (недоступно), В инвентаре (выбрано), В сумке, Не с собой',
    JSON.stringify(wh) ===
      JSON.stringify([
        ['Надето', 'false', true],
        ['В инвентаре', 'true', false],
        ['В сумке', 'false', false],
        ['Не с собой', 'false', false],
      ]),
    JSON.stringify(wh)
  );
  ok(
    'пояснение: «Надето» — только для вещей с местом на фигуре',
    /место на фигуре/.test(await p.$eval('.wv-tip .wv-why', x => x.textContent))
  );
  await p.click(`.wv-tip [data-wvwhere="bag|${iOre}"]`);
  await p.waitForTimeout(500);
  let cc = await load();
  ok('«В сумке»: руда в первой сумке с собой (колчан)', cc.data.equip[iOre].inside === qvId, cc.data.equip[iOre].inside);
  await p.selectOption(`.wv-tip [data-wvwbag="${iOre}"]`, bagId);
  await p.waitForTimeout(500);
  cc = await load();
  ok('выбор сумки в списке: руда в рюкзаке', cc.data.equip[iOre].inside === bagId);
  await p.click(`.wv-tip [data-wvwhere="away|${iOre}"]`);
  await p.waitForTimeout(500);
  cc = await load();
  ok(
    '«Не с собой»: equipped = false, руда в группе «Не с собой»',
    cc.data.equip[iOre].equipped === false && !cc.data.equip[iOre].inside && (await p.$(`.wv-grp[data-wvzone="away"] [data-wvi="${iOre}"]`))
  );
  // перетащить на плитку «Инвентарь» — снова при себе
  await p.dragAndDrop(`.wv-inv [data-wvi="${iOre}"]`, '.wv-rt[data-wvzone="self"]');
  await p.waitForTimeout(500);
  cc = await load();
  ok('перетаскивание на плитку «Инвентарь»: при себе', cc.data.equip[iOre].equipped === true && !cc.data.equip[iOre].inside);
  // плитка рюкзака: только его сетка
  await p.click(`[data-wvp="${bagId}"]`);
  await p.waitForTimeout(500);
  const one = await p.$$eval('.wv-one [data-wvi]', x => x.map(y => y.getAttribute('aria-label')));
  ok(
    'плитка «Рюкзак»: только его вещи, вес и кнопка «Сбросить»',
    (await p.$(`.wv-one[data-wvzone="${bagId}"]`)) &&
      one.length === 2 &&
      one.every(x => /зелье|руда/i.test(x)) &&
      (await p.$('.wv-one [data-wvdrop]')),
    JSON.stringify(one)
  );
  // сброс: подтверждение с названием, числом вещей, весом и нагрузкой до → после; «Вернуть»
  const wt0 = await p.evaluate(cx => GURPS4.calc(cx.data).wt, cc),
    msg = new Promise(r => p.once('dialog', d => (r(d.message()), d.accept())));
  await p.click('.wv-one [data-wvdrop]');
  const m1 = await msg;
  await p.waitForTimeout(600);
  ok(
    'подтверждение сброса: сумка, 2 вещи, вес и нагрузка до → после, ход',
    /«Рюкзак»/.test(m1) && /2 вещи/.test(m1) && /Вес с собой: .+ → .+/.test(m1) && /Нагрузка: .+ → .+, ход \d+ → \d+/.test(m1),
    m1
  );
  cc = await load();
  const bagE = cc.data.equip.find(e => e.uid === bagId);
  ok(
    'после сброса: рюкзак equipped = false, вещи внутри, вес меньше',
    bagE.equipped === false &&
      cc.data.equip.filter(e => e.inside === bagId).length === 2 &&
      (await p.evaluate(cx => GURPS4.calc(cx.data).wt, cc)) < wt0
  );
  ok(
    'плитка сброшенной сумки — бледная, с «Поднять»',
    (await p.$(`.wv-rt.off [data-wvp="${bagId}"]`)) && (await p.$('.wv-one [data-wvpick]'))
  );
  ok(
    'сообщение «Сброшено» с «Вернуть»',
    /Сброшено: Рюкзак/.test(await p.$eval('#toast', x => x.textContent)) && (await p.$('#toast .toast-undo'))
  );
  await p.click('#toast .toast-undo');
  await p.waitForTimeout(600);
  cc = await load();
  ok(
    '«Вернуть»: рюкзак снова с собой',
    cc.data.equip.find(e => e.uid === bagId).equipped !== false && (await p.evaluate(cx => GURPS4.calc(cx.data).wt, cc)) === wt0
  );
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(500);
  // окно «Редактировать»: поле «Где лежит»
  await cardOf(iOre);
  await p.click('.wv-card .wv-edit');
  await p.waitForTimeout(500);
  const opts = await p.$$eval('[data-gxwhere] option', x => x.map(o => [o.textContent, o.disabled]));
  ok(
    '«Редактировать»: «Где лежит» — Надето (недоступно), В инвентаре, сумки, Не с собой',
    opts[0][0] === 'Надето' && opts[0][1] && opts.some(o => o[0] === 'В сумке: Рюкзак') && opts[opts.length - 1][0] === 'Не с собой',
    JSON.stringify(opts)
  );
  await p.selectOption('[data-gxwhere]', bagId);
  await p.click('[data-gxok]');
  await p.waitForTimeout(600);
  ok('«Редактировать» → «В сумке: Рюкзак» записано', (await load()).data.equip[iOre].inside === bagId);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iOre}"]`, '.wv-rt[data-wvzone="self"]');
  await p.waitForTimeout(500);
  // свое название сумки — на плитке и в заголовке группы; пусто — снова из словаря
  await p.click(`.wv-grp[data-wvzone="${bagId}"] [data-wvren]`);
  await p.waitForTimeout(200);
  await p.fill('.ask-in', 'Походный мешок');
  await p.click('.mdl.ask [data-ask="1"]');
  await p.waitForTimeout(500);
  ok(
    'свое название сумки: на плитке и в заголовке группы',
    (await load()).data.equip.find(e => e.uid === bagId).ru === 'Походный мешок' &&
      /Походный мешок/.test(await p.$eval(`.wv-rt [data-wvp="${bagId}"]`, x => x.getAttribute('aria-label'))) &&
      /Походный мешок/.test(await p.$eval(`.wv-grp[data-wvzone="${bagId}"] .wv-gn`, x => x.textContent))
  );
  await p.click(`.wv-grp[data-wvzone="${bagId}"] [data-wvren]`);
  await p.waitForTimeout(200);
  await p.fill('.ask-in', 'Рюкзак');
  await p.click('.mdl.ask [data-ask="1"]');
  await p.waitForTimeout(500);
  ok('название из словаря — свое снято', !(await load()).data.equip.find(e => e.uid === bagId).ru);
  // Delete: выбранная вещь удаляется сразу, «Удален: …» с «Вернуть», Ctrl+Z возвращает
  const n0 = (await load()).data.equip.length,
    oreName = 'Медная руда';
  const iOf = async re => (await load()).data.equip.findIndex(e => re.test(e.name));
  await p.click(`.wv-inv [data-wvi="${await iOf(/^Медная руда/)}"]`);
  await p.waitForTimeout(200);
  await p.keyboard.press('Delete');
  await p.waitForTimeout(600);
  ok(
    'Delete: вещь удалена сразу, сообщение «Удален: …» с «Вернуть»',
    (await load()).data.equip.length === n0 - 1 &&
      new RegExp('Удален: ' + oreName).test(await p.$eval('#toast', x => x.textContent)) &&
      (await p.$('#toast .toast-undo'))
  );
  await p.keyboard.press('Control+KeyZ');
  await p.waitForTimeout(700);
  ok('Ctrl+Z возвращает удаленную вещь', (await load()).data.equip.length === n0 && (await iOf(/^Медная руда/)) >= 0);
  // Delete в поле ввода ничего не удаляет
  await p.click(`.wv-inv [data-wvi="${await iOf(/^Медная руда/)}"]`);
  await p.focus('.wv-find');
  await p.keyboard.press('Delete');
  await p.waitForTimeout(400);
  ok('Delete в поле поиска вещь не удаляет', (await load()).data.equip.length === n0);
  // Ctrl+щелчок — несколько; перетаскивание пачкой на плитку сумки
  await p.keyboard.press('Escape');
  await p.click(`.wv-inv [data-wvi="${await iOf(/^Медная руда/)}"]`);
  await p.click(`.wv-inv [data-wvi="${await iOf(/шлем/i)}"]`, { modifiers: ['Control'] });
  await p.waitForTimeout(200);
  ok('Ctrl+щелчок: выбраны две вещи', (await p.$$('.wv-inv .wv-cell.sel')).length === 2);
  await p.dragAndDrop(`.wv-inv [data-wvi="${await iOf(/шлем/i)}"]`, `.wv-rt[data-wvzone="${bagId}"]`);
  await p.waitForTimeout(600);
  cc = await load();
  ok(
    'перетаскивание пачкой: обе вещи в рюкзаке',
    cc.data.equip.filter(e => /^Медная руда|шлем/i.test(e.name) && e.inside === bagId).length === 2
  );
  // Delete для нескольких: «Удалено: 2 вещи», Ctrl+Z
  await p.click(`.wv-inv [data-wvi="${await iOf(/^Медная руда/)}"]`);
  await p.click(`.wv-inv [data-wvi="${await iOf(/шлем/i)}"]`, { modifiers: ['Control'] });
  await p.keyboard.press('Delete');
  await p.waitForTimeout(600);
  ok(
    'Delete для нескольких: «Удалено: 2 вещи»',
    (await load()).data.equip.length === n0 - 2 && /Удалено: 2 вещи/.test(await p.$eval('#toast', x => x.textContent))
  );
  await p.keyboard.press('Control+KeyZ');
  await p.waitForTimeout(700);
  ok('Ctrl+Z возвращает обе', (await load()).data.equip.length === n0);
  await p.click(`.wv-inv [data-wvi="${await iOf(/^Медная руда/)}"]`);
  await p.click(`.wv-inv [data-wvi="${await iOf(/шлем/i)}"]`, { modifiers: ['Control'] });
  await p.dragAndDrop(`.wv-inv [data-wvi="${await iOf(/шлем/i)}"]`, '.wv-rt[data-wvzone="self"]');
  await p.waitForTimeout(600);
  ok('пачкой обратно в «Инвентарь»', (await load()).data.equip.filter(e => /^Медная руда|шлем/i.test(e.name) && !e.inside).length === 2);
  // сумка на сумку — перенести все содержимое (вопрос «Вы уверены…», Да / Нет)
  const ore1 = async () => (await load()).data.equip.find(e => /^Железная руда/.test(e.name) && Number(e.qty) === 1);
  await p.evaluate(() => (window.__ownDialogs = true));
  await p.dragAndDrop(`.wv-rt [data-wvp="${bag2Id}"]`, `.wv-rt[data-wvzone="${bagId}"]`);
  await p.waitForTimeout(300);
  const ask = await p.evaluate(() => {
    const m = document.querySelector('.mdl.ask-ok');
    return m && { q: m.querySelector('.ask-q').textContent, b: [...m.querySelectorAll('[data-ask]')].map(x => x.textContent) };
  });
  ok(
    'сумка на сумку: «Вы уверены, что хотите перенести все содержимое «Котомка» в «Рюкзак»?», Да / Нет',
    ask && ask.q === 'Вы уверены, что хотите перенести все содержимое «Котомка» в «Рюкзак»?' && ask.b.join('/') === 'Нет/Да',
    JSON.stringify(ask)
  );
  await p.click('.mdl.ask-ok [data-ask="0"]');
  await p.waitForTimeout(300);
  ok('«Нет» — ничего не переложено', (await ore1()).inside === bag2Id);
  await p.evaluate(() => (window.__ownDialogs = false));
  p.once('dialog', d => d.accept());
  await p.dragAndDrop(`.wv-rt [data-wvp="${bag2Id}"]`, `.wv-rt[data-wvzone="${bagId}"]`);
  await p.waitForTimeout(600);
  ok('«Да» — руда из котомки в рюкзаке', (await ore1()).inside === bagId);
  const iO1 = await p.evaluate(async i => {
    const c = await api.charLoad(i);
    return c.data.equip.findIndex(e => /^Железная руда/.test(e.name) && Number(e.qty) === 1);
  }, id);
  await p.dragAndDrop(`.wv-grp[data-wvzone="${bagId}"] [data-wvi="${iO1}"]`, `.wv-rt[data-wvzone="${bag2Id}"]`);
  await p.waitForTimeout(600);
  ok('руда обратно в котомку (одна вещь — без вопроса)', (await ore1()).inside === bag2Id);
  // колчан — вещь со своим содержимым: на значке число стрел, стрелы — в карточке колчана
  const iQv = await iOf(/^Колчан/);
  await p.click('[data-wvp="eq"]');
  await p.waitForTimeout(400);
  ok(
    'колчан: на значке число стрел (20)',
    (await p.$eval(`.wv-inv [data-wvi="${iQv}"]`, x => (x.querySelector('.wv-q') || {}).textContent)) === '20'
  );
  await cardOf(iQv);
  ok(
    'карточка колчана: «Внутри: 20» и стрелы кнопкой',
    /Внутри: 20/.test(await p.$eval('.wv-card .wv-ins', x => x.textContent)) && (await p.$('.wv-card [data-wvcard]'))
  );
  await p.click('.wv-card [data-wvcard]');
  await p.waitForTimeout(400);
  ok('стрелы из колчана — своей карточкой', /Стрелы/.test(await p.$eval('.wv-card h3', x => x.textContent)));
  await p.keyboard.press('Escape');
  await p.click('[data-wvp="all"]');
  await p.waitForTimeout(400);
  // много сумок: полка не растет, сумки прокручиваются внутри, под ними «▾ еще N»
  await p.evaluate(async i => {
    const c = await api.charLoad(i),
      S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment;
    for (let k = 0; k < 8; k++) {
      GURPS4.take(S, c, { raw: L.find(x => x.name === 'Рюкзак'), type: 'item' });
      const e = c.data.equip[c.data.equip.length - 1];
      e.uid = 'many-' + k;
      e.box = true;
      e.worn = false;
      e.ru = 'Сумка ' + (k + 1);
    }
    await api.charSave(c);
  }, id);
  await open();
  const many = await p.evaluate(() => {
    const r = document.querySelector('.wv-rscroll'),
      rail = document.querySelector('.wv-rail').getBoundingClientRect();
    return {
      n: r.querySelectorAll('.wv-rt').length,
      over: r.scrollHeight > r.clientHeight + 10,
      h: Math.round(rail.height),
      more: document.querySelector('.wv-rmore').textContent,
    };
  });
  ok(
    '10 сумок: прокрутка внутри полки, полка не выше 640 px, «▾ еще N»',
    many.n === 10 && many.over && many.h <= 640 && /еще \d+/.test(many.more),
    JSON.stringify(many)
  );
  await p.$eval('.wv-rscroll', x => x.scrollTo(0, x.scrollHeight));
  await p.waitForTimeout(300);
  ok('прокрутка до конца — «еще» пропадает', !(await p.$eval('.wv-rmore', x => x.textContent)));
  await p.screenshot({ path: path.join(SHOTS, 'wv-1440-many.png') });
  await p.evaluate(async i => {
    const c = await api.charLoad(i);
    c.data.equip = c.data.equip.filter(e => !/^many-/.test(e.uid || ''));
    await api.charSave(c);
  }, id);
  await open();
  // слоты фигуры: левый и правый столбцы ряд в ряд, одна высота
  const rows = await p.evaluate(() => {
    const t = s => [...document.querySelectorAll(`.wv-col.${s} > .wv-slot`)].map(x => Math.round(x.getBoundingClientRect().top));
    return { l: t('l'), r: t('r') };
  });
  ok('слоты: по 7 в столбце, ряд в ряд', rows.l.length === 7 && JSON.stringify(rows.l) === JSON.stringify(rows.r), JSON.stringify(rows));

  // подсказка при наведении
  const iHelm = await p.evaluate(
    () => [...document.querySelectorAll('.wv-inv .wv-cell')].find(x => /шлем/i.test(x.getAttribute('aria-label'))).dataset.wvi
  );
  // карточки вещи (решение автора 15.12.2026, card2 + card4): наведение — карточка для чтения у курсора, с задержкой;
  // щелчок — полная карточка у вещи; справа на листе — только защиты
  await p.keyboard.press('Escape');
  await p.mouse.move(5, 5);
  await p.hover(`.wv-inv [data-wvi="${iHelm}"]`);
  await p.waitForTimeout(100);
  ok('наведение: карточка появляется не сразу', await p.$eval('.wv-hov', x => x.hidden));
  await p.waitForTimeout(450);
  const tip = await p.$eval('.wv-hov', x => (x.hidden ? '' : x.textContent));
  ok(
    'наведение: название, СП, вес, цена, где лежит',
    /шлем/i.test(tip) && /СП/.test(tip) && /Вес/.test(tip) && /Цена/.test(tip) && /Где лежит/.test(tip),
    tip.slice(0, 160)
  );
  const hb = await p.$eval('.wv-hov', x => {
    const r = x.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !x.querySelector('button');
  });
  ok('карточка наведения — на экране, без кнопок (только чтение)', hb);
  ok('справа на листе только защиты (нет карточки вещи)', !(await p.$('.wv-side .wv-tip')) && (await p.$('.wv-side .wv-stats')));
  await p.click(`.wv-inv [data-wvi="${iHelm}"]`);
  await p.waitForTimeout(300);
  const cr = await p.evaluate(i => {
    const c = document.querySelector('.wv-card'),
      a = document.querySelector(`.wv-inv [data-wvi="${i}"]`);
    if (!c) return null;
    const r = c.getBoundingClientRect(),
      b = a.getBoundingClientRect(),
      g = a.closest('.wv-inv').getBoundingClientRect();
    // рядом с вещью: сразу за колонкой вещей (сетку не закрывает, поручение 15.12.2026) или вплотную к ячейке, на ее высоте
    return {
      near:
        (Math.abs(r.left - g.right) < 30 || Math.abs(r.left - b.right) < 30 || Math.abs(r.right - b.left) < 30) &&
        r.top <= b.bottom &&
        r.bottom >= b.top,
      in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    };
  }, iHelm);
  ok('щелчок: полная карточка у вещи, на экране', cr && cr.near && cr.in, JSON.stringify(cr));
  ok('при открытой карточке наведение не показывается', await p.$eval('.wv-hov', x => x.hidden));
  ok(
    'полная карточка: «Где лежит», количество, «Редактировать», продать, убрать',
    (await p.$('.wv-card .wv-where')) &&
      (await p.$('.wv-card .stepper')) &&
      (await p.$('.wv-card .wv-edit')) &&
      (await p.$('.wv-card [data-gesell]')) &&
      (await p.$('.wv-card [data-gedel]'))
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  ok('Esc закрывает карточку', !(await p.$('.wv-card')));
  await p.click(`.wv-inv [data-wvi="${iHelm}"]`);
  await p.waitForTimeout(200);
  await p.click('.wv-card .wv-cx');
  await p.waitForTimeout(200);
  ok('× закрывает карточку', !(await p.$('.wv-card')));
  await p.click(`.wv-inv [data-wvi="${iHelm}"]`);
  await p.waitForTimeout(200);
  await p.mouse.click(700, 360);
  await p.waitForTimeout(200);
  ok('щелчок мимо закрывает карточку', !(await p.$('.wv-card')));

  // надеть через слот: «Голова» → шлем
  await p.click('[data-wvslot="head"] [data-wvopen]');
  await p.waitForTimeout(400);
  ok('окно слота «Голова» со шлемом', await p.$('[data-wvslot="head"] .wv-pop [data-wvon]'));
  await p.click('[data-wvslot="head"] .wv-pop [data-wvon]');
  await p.waitForTimeout(600);
  let c = await load();
  ok('шлем надет: worn = true', c.data.equip[iHelm].worn === true);
  ok('слот «Голова» показывает шлем и СП', await p.$('[data-wvslot="head"].on .wv-dr'));
  // снять через слот
  await p.click('[data-wvslot="head"] [data-wvopen]');
  await p.waitForTimeout(300);
  await p.click('[data-wvslot="head"] .wv-pop [data-wvoff]');
  await p.waitForTimeout(600);
  c = await load();
  ok('шлем снят: worn = false', c.data.equip[iHelm].worn === false);

  // перетаскивание: палаш в правую руку, щит в левую, обратно в сетку — снять
  const idx = re => c.data.equip.findIndex(e => re.test(e.name));
  const iSw = idx(/Палаш/),
    iSh = idx(/Каплевидный щит/),
    iArm = idx(/Гибельный/);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iSw}"]`, '[data-wvslot="rh"]');
  await p.waitForTimeout(600);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iSh}"]`, '[data-wvslot="lh"]');
  await p.waitForTimeout(600);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iArm}"]`, '[data-wvslot="body"]');
  await p.waitForTimeout(600);
  c = await load();
  ok(
    'перетаскивание в слоты: палаш, щит, доспех надеты',
    [iSw, iSh, iArm].every(i => c.data.equip[i].worn === true)
  );
  ok(
    'слоты по местам: правая — палаш, левая — щит, тело, руки и ноги — доспех',
    (await p.$(`[data-wvslot="rh"] [data-wvi="${iSw}"]`)) &&
      (await p.$(`[data-wvslot="lh"] [data-wvi="${iSh}"]`)) &&
      (await p.$(`[data-wvslot="body"] [data-wvi="${iArm}"]`)) &&
      // доспех закрывает ноги — и в слоте «Ноги» (комплекты АвПП делятся на части другим тредом: смотреть по СП самой вещи)
      (!(c.data.equip[iArm].dr || []).some(z => (z.loc || []).some(l => /leg/.test(l))) ||
        (await p.$(`[data-wvslot="legs"] [data-wvi="${iArm}"]`))),
    await p.$$eval('[data-wvslot] [data-wvi]', x => x.map(c => c.closest('[data-wvslot]').dataset.wvslot + ':' + c.dataset.wvi).join(' '))
  );
  ok('палаш — в атаках («Оружие в руках»)', /Палаш/.test(await p.$eval('.wv-stats', x => x.textContent)));
  const iBow = idx(/Короткий лук/);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iBow}"]`, '[data-wvslot="rh"]');
  await p.waitForTimeout(400);
  ok('лук в правую руку не встает (не то место)', (await load()).data.equip[iBow].worn === false);
  await p.dragAndDrop(`[data-wvslot="rh"] [data-wvi="${iSw}"]`, '.wv-blk[data-wvzone="self"]');
  await p.waitForTimeout(600);
  ok('из слота обратно в сетку — снято', (await load()).data.equip[iSw].worn === false);
  // отметка руки (решение автора 13.12.2026): меч в левую руку при пустой правой остается в левой
  await p.dragAndDrop(`[data-wvslot="lh"] [data-wvi="${iSh}"]`, '.wv-blk[data-wvzone="self"]');
  await p.waitForTimeout(600);
  await p.dragAndDrop(`.wv-inv [data-wvi="${iSw}"]`, '[data-wvslot="lh"]');
  await p.waitForTimeout(600);
  c = await load();
  ok(
    'меч в левую руку: остается в левой, правая пустая, отметка hand = l',
    c.data.equip[iSw].hand === 'l' && (await p.$(`[data-wvslot="lh"] [data-wvi="${iSw}"]`)) && !(await p.$('[data-wvslot="rh"].on'))
  );
  ok('снятый щит — без отметки руки', c.data.equip[iSh].worn === false && !c.data.equip[iSh].hand);
  await open();
  ok('отметка руки переживает повторное открытие листа', await p.$(`[data-wvslot="lh"] [data-wvi="${iSw}"]`));
  const gcs = await p.evaluate(async cc => {
    const S = await Sys.get('avpp'),
      j = await GURPS4.toGCS(S, cc),
      e = j.equipment.find(x => /Палаш|Broadsword/.test(x.description || '')),
      back = GURPS4.fromGCS(S, JSON.parse(JSON.stringify(j)));
    return { tp: e && e.third_party, hand: (back.data.equip.find(x => /Палаш|Broadsword/.test(x.name)) || {}).hand };
  }, c);
  ok(
    'GCS: рука пишется в third_party.vtt.hand и читается обратно',
    gcs.tp && gcs.tp.vtt && gcs.tp.vtt.hand === 'l' && gcs.hand === 'l',
    JSON.stringify(gcs)
  );
  // меч из левой в правую — отметка r
  await p.dragAndDrop(`[data-wvslot="lh"] [data-wvi="${iSw}"]`, '[data-wvslot="rh"]');
  await p.waitForTimeout(600);
  ok(
    'меч из левой в правую: hand = r',
    (await load()).data.equip[iSw].hand === 'r' && (await p.$(`[data-wvslot="rh"] [data-wvi="${iSw}"]`))
  );
  // зелье — на пояс кнопкой «На пояс» в карточке (двойной щелчок по расходнику теперь применяет его, проверка use2);
  // зелье из рюкзака выходит из него
  const iPot = idx(/^Лечебное зелье/);
  await p.click(`.wv-inv [data-wvi="${iPot}"]`);
  await p.waitForTimeout(300);
  await p.click(`.wv-tip [data-wvon="belt|${iPot}"]`);
  await p.waitForTimeout(600);
  c = await load();
  const belt = await p.$$eval('[data-wvslot="belt"] [data-wvi]', x => x.map(y => y.getAttribute('aria-label')));
  ok(
    'на поясе только зелья (кольцо и плащ из группы «Снаряжение и зелья» — не расходники)',
    belt.length === 2 && belt.every(x => /зелье/i.test(x)),
    JSON.stringify(belt)
  );
  ok(
    '«На пояс»: зелье из рюкзака на пояс (inside пусто)',
    !c.data.equip[iPot].inside && (await p.$(`[data-wvslot="belt"] [data-wvi="${iPot}"]`))
  );

  // ЕЖ: нажать и ввести
  await p.click('[data-wvnum^="hpLost"]');
  await p.waitForTimeout(100);
  await p.fill('.wv-numin', '7');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  c = await load();
  const hp = await p.evaluate(d => GURPS4.calc(d).hp, c.data);
  ok('ЕЖ вводом: записано hpLost', hp - (c.data.hpLost || 0) === 7, `${hp} − ${c.data.hpLost}`);

  // клавиатура: стрелка вправо по сетке, Enter выбирает
  await p.focus('.wv-inv .wv-cell[tabindex="0"]');
  const a0 = await p.evaluate(() => document.activeElement.dataset.wvi);
  await p.keyboard.press('ArrowRight');
  const a1 = await p.evaluate(() => document.activeElement.dataset.wvi);
  ok('стрелка вправо переводит фокус по сетке', a0 !== a1 && a1 != null, `${a0} → ${a1}`);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(200);
  ok('Enter выбирает вещь (подсказка закреплена)', await p.$(`.wv-inv .wv-cell.sel[data-wvi="${a1}"]`));

  // свой арт в полный рост
  await p.evaluate(() => {
    const cv = document.createElement('canvas');
    cv.width = 40;
    cv.height = 80;
    const g = cv.getContext('2d');
    g.fillStyle = '#346';
    g.fillRect(0, 0, 40, 80);
    window._wvArt = cv.toDataURL('image/png');
    api.imgPick = async () => window._wvArt;
  });
  await p.click('[data-wvart="up"]');
  await p.waitForTimeout(700);
  ok('арт в полный рост вместо манекена', (await p.$eval('.wv-pic', x => x.getAttribute('src'))).startsWith('data:image/png'));
  ok('арт хранится у персонажа (C.fullArt)', /^data:image/.test((await load()).fullArt || ''));
  await p.click('[data-wvart="off"]');
  await p.waitForTimeout(600);
  ok('«Убрать арт» — снова манекен', /orc-f\.webp$/.test(await p.$eval('.wv-pic', x => x.getAttribute('src'))) && !(await load()).fullArt);

  // листание: предыдущий раздел («Бой»; «Снаряжения» в этом виде нет, аудит 5) — обычная вкладка листа в темном виде, клавиша ] — назад
  await p.evaluate(() => {
    const T = [...document.querySelectorAll('.wv-nav .wv-tab')],
      k = T.findIndex(x => x.classList.contains('on'));
    T[(k - 1 + T.length) % T.length].click();
  });
  await p.waitForTimeout(600);
  ok(
    'другая вкладка в этом виде: .sheet.wv, листание вместо вкладок',
    (await p.$('.sheet.wv .wv-nav')) && !(await p.$('.sheet.wv nav.stabs')) && (await p.$('.sheet.wv .blk'))
  );
  await p.screenshot({ path: path.join(SHOTS, 'wv-1440-tab.png') });
  await p.keyboard.press('BracketRight');
  await p.waitForTimeout(600);
  ok('клавиша ] — следующий раздел («Инвентарь»)', (await p.$eval('.wv-nav .wv-cur', x => x.textContent)) === 'Инвентарь');

  // светлая тема приложения: вид остается темным
  await p.evaluate(async () => {
    const m = await import('./util-themes.js');
    m.appTheme('light');
  });
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(SHOTS, 'wv-1440-light.png') });
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('dark'));

  // 390: одна колонка — персонаж со слотами, сетка, подсказка; без выхода за край
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(600);
  const m = await p.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect();
    return {
      order: r('.wv-hero').top < r('.wv-inv').top && r('.wv-inv').top < r('.wv-side').top,
      over: document.documentElement.scrollWidth - innerWidth,
    };
  });
  ok('390: персонаж, затем сетка, затем подсказка', m.order);
  ok('390: ничего не выходит за край', m.over <= 0, String(m.over));
  await p.screenshot({ path: path.join(SHOTS, 'wv-390-dark.png'), fullPage: true });
  // закрепленная шапка листа на узком экране закрывает верх страницы — ячейку в середину экрана
  await p.$eval('.wv-inv .wv-cell', e => e.scrollIntoView({ block: 'center' }));
  await p.click('.wv-inv .wv-cell');
  await p.waitForTimeout(500);
  ok('390: касание — полная карточка снизу листом', await p.$('.wv-card.wv-sheetb'));
  ok(
    '390: лист карточки на всю ширину у нижнего края',
    await p.$eval('.wv-card', x => {
      const r = x.getBoundingClientRect();
      // ширина без полосы прокрутки (у приложения она на body)
      return Math.abs(r.bottom - innerHeight) < 2 && r.width >= document.body.getBoundingClientRect().width - 2;
    })
  );
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  // долгое нажатие — карточка для чтения
  const lpi = await p.$eval('.wv-inv .wv-cell', x => {
    const r = x.getBoundingClientRect();
    x.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true, clientX: r.left + 10, clientY: r.top + 10 }));
    return x.dataset.wvi;
  });
  await p.waitForTimeout(700);
  ok('390: долгое нажатие — карточка для чтения', await p.$eval('.wv-hov', x => !x.hidden && /Вес/.test(x.textContent)));
  await p.$eval(`.wv-inv [data-wvi="${lpi}"]`, x =>
    x.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }))
  );
  ok(
    '390: полка — ряд плиток над сеткой',
    await p.evaluate(() => {
      const r = document.querySelector('.wv-rail').getBoundingClientRect(),
        g = document.querySelector('.wv-shelf .wv-blks').getBoundingClientRect();
      return r.bottom <= g.top + 1 && r.height < 110;
    })
  );
  ok(
    '390: слоты одной высоты',
    await p.evaluate(
      () => new Set([...document.querySelectorAll('.wv-col > .wv-slot')].map(x => Math.round(x.getBoundingClientRect().height))).size === 1
    )
  );
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('light'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(SHOTS, 'wv-390-light.png'), fullPage: true });
  await p.evaluate(async () => (await import('./util-themes.js')).appTheme('dark'));
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.waitForTimeout(400);

  // назад в обычный вид
  await lookView('');
  ok('обычный вид: прежние вкладки, без .wv', (await p.$('.sheet nav.stabs')) && !(await p.$('.sheet.wv')));
  c = await load();
  ok('выбор «Обычный» хранится у персонажа (C.view)', c.view === 'tabs' && c.lastTab !== '__inv');
  ok(
    'надетое из вида «Инвентарь» видно в обычном листе (кукла брони)',
    c.data.equip[iArm].worn === true && c.data.equip[iSw].worn === true
  );

  // GURPS: тот же вид, манекен человека (пол не указан — мужской)
  await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      L = (await GURPS4.lib(S)).equipment,
      c = {
        id: 'wv-2',
        system: 'gurps4',
        name: 'Вэйн',
        data: GURPS4.blank(S),
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
        view: 'witcher',
      };
    for (const n of ['Broadsword', 'Mail Shirt', 'Backpack, Frame']) GURPS4.take(S, c, { raw: L.find(x => x.name === n), type: 'item' });
    // заклинание — справа появляется «Книга заклинаний»
    const sp = JSON.parse(JSON.stringify((await GURPS4.lib(S)).spells.find(x => x.name === 'Light' || x.en === 'Light')));
    delete sp.src;
    sp.points = 1;
    c.data.spells.push(sp);
    await api.charSave(c);
  });
  await p.click('#goHome');
  await p.waitForTimeout(500);
  await p.click('[data-open="wv-2"]');
  await p.waitForTimeout(900);
  ok('GURPS: вид из C.view, манекен human-m', /human-m\.webp$/.test((await p.$eval('.wv-pic', x => x.getAttribute('src'))) || ''));
  ok('GURPS: кольчуга (Mail Shirt) — в слоте «Тело»', (await p.$('[data-wvslot="body"].on')) !== null);
  // кнопки окон персонажа — справа в боковой колонке, у фигуры их нет (замечание автора 15.12.2026)
  const railG = await p.$$eval('.srail button', x => x.map(y => y.textContent.trim()));
  ok('GURPS 1440: у фигуры кнопок окон не видно', await p.$$eval('.wv-acts', x => x.every(y => !y.getBoundingClientRect().width)));
  ok(
    'GURPS: справа Токен, Лавка и Книга заклинаний',
    ['Токен', 'Лавка', 'Книга заклинаний'].every(n => railG.includes(n)),
    railG.join(', ')
  );
  await p.screenshot({ path: path.join(SHOTS, 'wv-1440-gurps.png') });

  await b.close();
  if (errs.length) console.log('Ошибки страницы:', errs);
  const bad = res.filter(x => !x).length + errs.length;
  console.log(bad ? `ПРОВАЛ: ${bad}` : `Все ${res.length} проверок прошли`);
  process.exit(bad ? 1 : 0);
})();
