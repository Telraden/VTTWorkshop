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
  await p.evaluate(() => localStorage.clear());
  await p.reload();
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
    d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
    // ссылки inside — на uid контейнеров
    d.equip.forEach(e => {
      if (e.inside === q.id) e.inside = q.uid;
      if (e.inside === bag.id) e.inside = bag.uid;
    });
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
  ok('обычный вид по умолчанию: вкладки листа, без .wv', (await p.$('.sheet nav.stabs')) && !(await p.$('.sheet.wv')));
  // вид листа выбирается только в «Оформлении листа» (решение автора 14.12.2026, аудит 5): на листе переключателя нет
  ok('на листе нет переключателя вида', !(await p.$('.wv-sw, [data-wview]')));
  await lookView('witcher');
  ok('на листе «Инвентарь» тоже нет переключателя вида', !(await p.$('.wv-sw, [data-wview]')));
  ok('вид «Инвентарь»: страница с сеткой, манекеном и подсказкой', await p.$('.sheet.wv.wv-page .wv-inv .wv-grid'));
  ok('выбор вида хранится у персонажа (C.view)', (await load()).view === 'witcher');
  const pic = await p.$eval('.wv-pic', x => x.getAttribute('src'));
  ok('манекен по расе и полу: орк, женщина', /assets\/doll\/orc-f\.webp$/.test(pic), pic);
  ok(
    'листание разделов: «◀ … ▶», текущий — «Инвентарь»',
    (await p.$eval('.wv-nav .wv-cur', x => x.textContent)) === 'Инвентарь' && (await p.$$('.wv-nav .wv-dot')).length > 2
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
  ok('фильтр «Материалы»: только руда', mats.length === 2 && mats.every(x => /руда/i.test(x)), JSON.stringify(mats));
  await p.click('[data-wvf="cons"]');
  await p.waitForTimeout(400);
  const cons = await p.$$eval('.wv-inv .wv-cell', x => x.map(c => c.getAttribute('aria-label')));
  ok('фильтр «Расходники»: зелья', cons.length === 2 && cons.every(x => /зелье/i.test(x)), JSON.stringify(cons));
  await p.click('[data-wvf=""]');
  await p.waitForTimeout(400);
  ok('фильтр «Все» возвращает все вещи', (await count()) === all, `${await count()} из ${all}`);
  ok('контейнеры — отдельные блоки сетки', (await p.$$('.wv-blk.box')).length === 2);

  // подсказка при наведении
  const iHelm = await p.evaluate(
    () => [...document.querySelectorAll('.wv-inv .wv-cell')].find(x => /шлем/i.test(x.getAttribute('aria-label'))).dataset.wvi
  );
  await p.hover(`.wv-inv [data-wvi="${iHelm}"]`);
  await p.waitForTimeout(200);
  const tip = await p.$eval('.wv-tip', x => x.textContent);
  ok('подсказка: название, СП, вес, цена', /шлем/i.test(tip) && /СП/.test(tip) && /Вес/.test(tip) && /Цена/.test(tip), tip.slice(0, 140));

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
      (await p.$(`[data-wvslot="legs"] [data-wvi="${iArm}"]`))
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
  await p.click('.wv-nav .wv-arr.prev');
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
  ok('390: подсказка по нажатию', !(await p.$('.wv-tip.empty')));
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
  ok('выбор «Обычный» снят у персонажа', !c.view && c.lastTab !== '__inv');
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
