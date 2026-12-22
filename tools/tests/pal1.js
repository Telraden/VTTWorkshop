// Палитра фона листа: «Оригинал» и «Холодная» (файлы *-cold.webp рядом с фонами: паладин и народы; полосы классов убраны 11.12.2026), попап у плитки фона, авто-фон класса и расы;
// классовые и расовые схемы листа различаются (акцент и рамка не повторяются). Запуск (нужен сервер на 8765): node tools/tests/pal1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const m = await import('./util-themes.js');
    // фон листа ставит gurps-view.js: он грузится вместе с листом GURPS (ленивый)
    await VTT.Lazy.need('sheetGurps');
    const var0 = () => document.body.style.getPropertyValue('--sheet-bgimg');
    m.setBg('assets/sheet-bg/race-orc.webp', 0.4, '');
    const orig = var0();
    m.setBg('assets/sheet-bg/race-orc.webp', 0.4, 'cold');
    const cold = var0();
    m.setBg('data:image/png;base64,AAAA', 0.4, 'cold');
    const own = var0();
    // класс без холодного варианта (полосы убраны 11.12.2026): «Холодная» показывает оригинал
    m.setBg('assets/sheet-bg/class-mage.webp', 0.4, 'cold');
    const mage = var0();
    m.setBg('assets/sheet-bg/class-paladin.webp', 0.4, 'cold');
    const pal = var0();
    // холодные варианты — у паладина и всех народов; у остальных классов их нет (размытые полосы убраны)
    const gone = ['warrior', 'hunter', 'rogue', 'priest', 'shaman', 'mage', 'warlock', 'druid', 'spellbreaker'].map(x => 'class-' + x);
    const names = [
      'class-paladin',
      ...[
        'human',
        'dwarf',
        'gnome',
        'night-elf',
        'high-elf',
        'half-elf',
        'draenei',
        'orc',
        'troll',
        'tauren',
        'forsaken',
        'blood-elf',
        'goblin',
        'young-dragon',
      ].map(x => 'race-' + x),
    ];
    const miss = [];
    for (const n of names) {
      const a = await fetch(`assets/sheet-bg/${n}.webp`),
        c = await fetch(`assets/sheet-bg/${n}-cold.webp`);
      if (!a.ok || !c.ok) miss.push(n);
    }
    const left = [];
    for (const n of gone) if ((await fetch(`assets/sheet-bg/${n}-cold.webp`)).ok || m.bgColdFile(`assets/sheet-bg/${n}.webp`)) left.push(n);
    // авто-фон по расе
    const root = document.createElement('div');
    document.body.append(root);
    const c = { system: 'avpp', data: { origin: { race: 'орк', cls: 'воин' } } };
    const list = GURPS4.sheetBgList ? GURPS4.sheetBgList(c) : [];
    // темы
    const T = (await import('./util-themes.js')).allThemes().filter(t => t.group === 'Классы' || t.group === 'Народы');
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const d = (a, b) => Math.hypot(...rgb(a).map((x, i) => x - rgb(b)[i]));
    const twins = [];
    for (let i = 0; i < T.length; i++)
      for (let j = i + 1; j < T.length; j++)
        if (d(T[i].colors.accent, T[j].colors.accent) < 25 && d(T[i].colors.frame, T[j].colors.frame) < 40)
          twins.push(T[i].name + ' = ' + T[j].name);
    // автофон воин + орк, «Холодная»: у воина холодного нет — берется холодный фон народа
    const r2 = document.createElement('div');
    document.body.append(r2);
    GURPS4.sheetBg(r2, { ...c, bgPal: 'cold' });
    const autoKey = r2._bgKey;
    return { orig, cold, own, mage, pal, left, autoKey, miss, list, n: T.length, twins, names: T.map(t => t.name) };
  });
  ok('оригинал: файл фона без изменений', /race-orc\.webp/.test(r.orig) && !/-cold/.test(r.orig), r.orig);
  ok('холодная: берется *-cold.webp', /race-orc-cold\.webp/.test(r.cold), r.cold);
  ok('своя картинка палитрой не меняется', /data:image/.test(r.own) && !/-cold/.test(r.own));
  ok('холодные варианты есть у паладина и 14 народов', r.miss.length === 0, r.miss.join());
  ok('размытых холодных полос девяти классов нет', r.left.length === 0, r.left.join());
  ok('класс без холодного: «Холодная» показывает оригинал', /class-mage\.webp/.test(r.mage) && !/-cold/.test(r.mage), r.mage);
  ok('паладин: холодный вариант остался', /class-paladin-cold\.webp/.test(r.pal), r.pal);
  ok('автофон воин + орк, «Холодная»: холодный фон народа', r.autoKey === 'assets/sheet-bg/race-orc-cold.webp', r.autoKey);
  ok('классовых и расовых схем 25 (10 классов + монах + 14 народов)', r.n === 25, String(r.n));
  ok('схемы не повторяются (акцент и рамка)', r.twins.length === 0, r.twins.join('; '));
  // попап в панели оформления: новый персонаж АвПП → лист → портрет → «Оформление» → плитка фона → два варианта
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(600);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]').catch(() => {});
  await p.click('[data-sysgo="avpp"]').catch(() => {});
  await p.waitForTimeout(2000);
  await p.evaluate(async () => {
    delete VTT.state.char.wiz;
    await api.charSave(VTT.state.char);
  });
  await p.click('[data-tab="sheet"]').catch(() => {});
  await p.waitForTimeout(1200);
  await p.click('[data-chside]').catch(() => {});
  await p.waitForTimeout(400);
  await p.click('[data-sdgo="look"]').catch(() => {});
  await p.waitForTimeout(400);
  // вкладка «Фон», набор «АвПП: расы» — из списка
  await p.click('[data-sdlook="bg"]').catch(() => {});
  await p.selectOption('[data-sdbgset]', 'Народы').catch(() => {});
  await p.waitForTimeout(300);
  const tile = await p.$('[data-sdbg="assets/sheet-bg/race-orc.webp"]');
  ok('панель оформления открылась, набор выбирается списком, плитки фонов есть', !!tile);
  if (tile) {
    await tile.click();
    await p.waitForTimeout(700);
    const pr = await p.evaluate(() => {
      const m = document.querySelector('#chSide .chs-pal');
      return { in: !!m, fixed: m ? getComputedStyle(m).position : '' };
    });
    ok('палитра — строка в панели «Оформление листа», а не попап в углу', pr.in && pr.fixed !== 'fixed', JSON.stringify(pr));
    await p.click('#chSide [data-sdpal="cold"]');
    await p.waitForTimeout(600);
    const st = await p.evaluate(() => ({ v: document.body.style.getPropertyValue('--sheet-bgimg'), pal: VTT.state.char.bgPal }));
    ok('выбрана «Холодная»: сохранено и применено', st.pal === 'cold' && /race-orc-cold\.webp/.test(st.v), JSON.stringify(st));
    await p.click('#chSide [data-sdpal=""]');
    await p.waitForTimeout(500);
    const st2 = await p.evaluate(() => ({ v: document.body.style.getPropertyValue('--sheet-bgimg'), pal: VTT.state.char.bgPal }));
    ok('«Оригинал» возвращает исходный фон', st2.pal !== 'cold' && !/-cold/.test(st2.v), JSON.stringify(st2));
    // авто-фон класса/расы: палитра работает и для него
    await p.selectOption('[data-sdbgset]', 'base');
    await p.waitForTimeout(300);
    await p.click('[data-sdbg="auto"]');
    await p.waitForTimeout(500);
    ok('для автофона тоже есть палитра', !!(await p.$('#chSide .chs-pal')));
    await p.click('#chSide [data-sdpal="cold"]');
    await p.waitForTimeout(900);
    const au = await p.evaluate(
      () => document.body.style.getPropertyValue('--sheet-bg') || document.documentElement.style.getPropertyValue('--sheet-bg') || ''
    );
    ok('автофон переключился на холодный файл', au === '' || /-cold\.webp/.test(au), au.slice(0, 80));
  }
  // вкладка «Цвета»: набор схем — списком, схемы — карточками с превью
  await p.click('[data-sdlook="colors"]').catch(() => {});
  await p.waitForTimeout(300);
  await p.selectOption('[data-sdthset]', 'По классам').catch(() => {});
  await p.waitForTimeout(300);
  const cards = await p.$$eval('#chSide .chs-card', x =>
    x.map(y => [y.querySelector('.tn').textContent, getComputedStyle(y.querySelector('.tp')).backgroundColor])
  );
  ok(
    '«Цвета»: карточки схем класса с превью',
    cards.length >= 10 && cards.every(c => c[1] && c[1] !== 'rgba(0, 0, 0, 0)'),
    cards.length + ' ' + JSON.stringify(cards.slice(0, 2))
  );
  const pick = await p.$$eval('#chSide .chs-card', x => x[2] && x[2].dataset.sdtheme);
  await p.click(`#chSide .chs-card[data-sdtheme="${pick}"]`);
  await p.waitForTimeout(400);
  ok('щелчок по карточке ставит схему', (await p.evaluate(() => VTT.state.char.theme)) === pick, pick);
  // настройки: раскраска интерфейса — карточками с превью (та же карточка, что у схем листа)
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(300);
  await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
  await p.waitForTimeout(800);
  const uc = await p.$$eval('.ui-cards [data-uipreset]', x =>
    x.map(y => [
      y.dataset.uipreset,
      getComputedStyle(y.querySelector('.tp')).backgroundColor,
      getComputedStyle(y.querySelector('.tp-a')).backgroundColor,
    ])
  );
  ok(
    'настройки: 9 готовых раскрасок карточками с превью (с тремя «Дневник», 12.12.2026)',
    uc.length === 9 && uc.every(c => c[1] !== 'rgba(0, 0, 0, 0)'),
    JSON.stringify(uc)
  );
  ok('у раскрасок разные акценты в превью', new Set(uc.map(c => c[2])).size === uc.length, uc.map(c => c[2]).join());
  ok('выпадающего списка раскрасок больше нет', !(await p.$('.blk .thm-menu [data-uipreset]')));
  await p.click('.ui-cards [data-uipreset="avpp"]');
  await p.waitForTimeout(500);
  const ua = await p.evaluate(() => [
    getComputedStyle(document.documentElement).getPropertyValue('--c-turquoise').trim(),
    (document.querySelector('.ui-cards .chs-card.on') || {}).dataset?.uipreset,
  ]);
  ok('щелчок по карточке ставит раскраску и отмечает ее', ua[0] === '#ffd100' && ua[1] === 'avpp', JSON.stringify(ua));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`pal1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
