// Окно «Добавить НИП или тварь» (npc-add.js; замечания автора 27.12.2026): вход с экрана ведущего, из вкладки «Персонажи»
// стола и из списка персонажей на главной; готовые (лист НИП, бестиарий, заготовка, шаблон), случайный, по таблице;
// «На стол» — в центр видимой карты, несколько сразу, скрыто; перетаскивание на клетку; закрытый стол открывается сам;
// «В персонажи» — новый лист НИП в кампании. Без ошибок страницы, снимки 1440 и 390.
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/npa1.js; адрес — VTT_URL (по умолчанию 8765)
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html',
  SHOTS = path.join(__dirname, '..', '..', 'notes', 'npa-shots');
(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  let fails = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) fails++;
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(8000);
  const W = ms => p.waitForTimeout(ms);
  try {
    await p.goto(URL0);
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    const cid = await p.evaluate(async () => {
      await VTT.Lore.ensure();
      const c = VTT.Lore.newCampaign('Проверка вывода');
      c.sys = 'gurps4';
      c.pages = [...(c.pages || []), { id: 'pw', title: 'Мантикора', cat: 'Существа', html: '<p>Зверь</p>', bst: { kind: 'beast' } }];
      VTT.Lore.save();
      await api.charSave({ id: 'n1', name: 'Барон', system: 'gurps4', data: { total: 50 }, fields: {}, campId: c.id, campaign: c.name });
      await api.charSave({ id: 'n2', name: 'Чужак', system: 'gurps4', data: { total: 50 }, fields: {} });
      await VTT.TableStore.mooksSet(c.id, [{ id: 'm1', name: 'Виверна', tok: { hp: { v: 10, max: 10 }, side: 'enemy' } }]);
      await api.kvSet('rtables', {
        tables: [{ id: 'rt1', name: 'Твари леса', mode: 'weight', dice: '1d100', rows: 'Виверна — голодная' }],
      });
      await api.kvSet('gmscreen', { camp: c.id });
      return c.id;
    });
    await p.reload();
    await W(1500);
    const toks = () => p.evaluate(() => VTT.Table._dbg().sc.tokens.map(t => ({ n: t.name, h: !!t.hidden, x: t.x, y: t.y, c: t.charId || '', hp: (t.hp || {}).max }))); // prettier-ignore
    const row = (n, a = 'place') => `.npa-i:has(b:text-is("${n}")) [data-npa="${a}"]`;
    // ---------- экран ведущего, стол закрыт ----------
    await p.keyboard.press('Control+g');
    await p.waitForSelector('#gmscreen');
    await W(500);
    await p.click('#gmscreen [data-gk="npa"]');
    await p.waitForSelector('.npa-win .npa-i');
    ok('экран ведущего ушел, открыт список', !(await p.$('#gmscreen')));
    const names = await p.$$eval('.npa-i b', X => X.map(x => x.textContent));
    ok('в списке лист НИП, бестиарий, заготовка и шаблоны', ['Барон', 'Мантикора', 'Виверна'].every(n => names.includes(n)) && names.length > 8, names.join().slice(0, 300)); // prettier-ignore
    await p.click(row('Мантикора'));
    await p.waitForSelector('.tb-cv');
    await W(2500);
    let T = await toks();
    ok('закрытый стол открылся сам, тварь на нем', T.length === 1 && T[0].n === 'Мантикора', JSON.stringify(T));
    ok('кампания стола — та же', (await p.evaluate(() => VTT.Table.now().store.camp)) === cid);
    ok('список остался рядом с картой', await p.isVisible('.npa-win'));
    const inView = await p.evaluate(() => {
      const N = VTT.Table.now(),
        t = N.sc.tokens[0],
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        g = N.sc.grid.size / 2,
        x = r.left + N.view.x + (t.x + g) * N.view.s,
        y = r.top + N.view.y + (t.y + g) * N.view.s;
      return document.elementFromPoint(x, y) === document.querySelector('.tb-cv');
    });
    ok('токен стоит на видимой части карты, не под окнами', inView);
    // ---------- несколько, скрыто ----------
    await p.fill('[data-npaf="n"]', '3');
    await p.check('[data-npaf="hid"]');
    await p.click(row('Виверна'));
    await W(500);
    T = (await toks()).filter(t => /^Виверна/.test(t.n));
    ok('три виверны из заготовки, скрытые, с хитами', T.length === 3 && T.every(t => t.h && t.hp === 10) && new Set(T.map(t => t.x + ',' + t.y)).size === 3, JSON.stringify(T)); // prettier-ignore
    await p.uncheck('[data-npaf="hid"]');
    await p.fill('[data-npaf="n"]', '1');
    await p.click(row('Барон'));
    await W(700);
    await p.click(row('Барон'));
    await W(500);
    T = (await toks()).filter(t => t.c === 'n1');
    ok('НИП с листом: один токен и при повторном нажатии, виден', T.length === 1 && !T[0].h, JSON.stringify(T));
    // ---------- поиск и шаблон ----------
    await p.fill('[data-npaq]', 'волк');
    await W(300);
    const wolf = await p.$$eval('.npa-i b', X => X.map(x => x.textContent));
    ok('поиск находит шаблон', wolf.length > 0 && wolf.every(n => /волк/i.test(n)), wolf.join());
    ok('поле поиска не теряет фокус', await p.evaluate(() => document.activeElement.matches('[data-npaq]')));
    const n0 = (await toks()).length;
    await p.click(`.npa-i [data-npa="place"]`);
    await W(1500);
    ok(
      'шаблон встал на стол с хитами',
      (await toks()).length === n0 + 1 && (await toks()).pop().hp > 0,
      JSON.stringify((await toks()).pop())
    );
    await p.click(`.npa-i [data-npa="sheet"]`);
    await W(1500);
    const ch = async () =>
      p.evaluate(async () => (await api.charList()).map(c => ({ n: c.name, camp: c.campId || '', acc: !!c.netAccess })));
    ok('шаблон листом — в персонажах кампании, игрокам закрыт', (await ch()).some(c => /волк/i.test(c.n) && c.camp === cid && !c.acc), JSON.stringify(await ch())); // prettier-ignore
    // ---------- перетаскивание ----------
    await p.fill('[data-npaq]', 'мантикора');
    await W(300);
    const at = await p.evaluate(() => {
      const r = document.querySelector('.tb-cv').getBoundingClientRect(),
        dt = new DataTransfer(),
        li = document.querySelector('.npa-i[draggable]'),
        ev = (el, t, x, y) =>
          el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y })),
        cv = document.querySelector('.tb-cv'),
        x = r.left + r.width * 0.6,
        y = r.top + r.height * 0.3;
      ev(li, 'dragstart', 0, 0);
      ev(cv, 'dragover', x, y);
      ev(cv, 'drop', x, y);
      return VTT.Table.kit.toWorld({ clientX: x, clientY: y });
    });
    await W(600);
    T = (await toks()).filter(t => t.n.startsWith('Мантикора')).pop();
    const g = await p.evaluate(() => VTT.Table._dbg().sc.grid.size);
    ok('перетаскивание ставит на ту клетку, куда брошено', Math.abs(T.x + g / 2 - at[0]) <= g && Math.abs(T.y + g / 2 - at[1]) <= g, JSON.stringify([T, at])); // prettier-ignore
    await p.fill('[data-npaq]', '');
    await W(300);
    await p.screenshot({ path: path.join(SHOTS, 'ready-1440.png') });
    // ---------- лист вне кампании ----------
    await p.click('.npa-g[data-npag="far"] summary');
    await p.click(row('Чужак', 'sheet'));
    await W(1200);
    const far = (await ch()).filter(c => c.n === 'Чужак');
    ok(
      'лист вне кампании взят копией, сам на месте',
      far.length === 2 && far.filter(c => c.camp === cid).length === 1,
      JSON.stringify(far)
    );
    // ---------- по таблице ----------
    await p.click('[data-npa="tab"][data-k="table"]');
    await p.click('[data-npa="roll"]');
    await p.waitForSelector('.npa-out');
    ok('по таблице: имя выделено, готовое найдено', (await p.inputValue('[data-npaf="name"]')) === 'Виверна' && /Есть готовое/.test(await p.textContent('.npa-m'))); // prettier-ignore
    await p.screenshot({ path: path.join(SHOTS, 'table-1440.png') });
    const v0 = (await toks()).filter(t => /^Виверна/.test(t.n) && t.hp === 10).length;
    await p.click('[data-npa="tplace"]');
    await W(600);
    ok('на стол встало готовое, с хитами', (await toks()).filter(t => /^Виверна/.test(t.n) && t.hp === 10).length === v0 + 1);
    // ---------- случайный ----------
    await p.click('[data-npa="tab"][data-k="rand"]');
    await p.waitForSelector('.npa-gen [data-rg="roll"]');
    await p.click('.npa-gen [data-rg="roll"]');
    await p.waitForSelector('.npa-gen [data-rg="npcsheet"]');
    await p.screenshot({ path: path.join(SHOTS, 'random-1440.png') });
    const c0 = (await ch()).length,
      t0 = (await toks()).length;
    await p.click('.npa-gen [data-rg="npctable"]');
    await W(700);
    ok('случайный НИП на столе', (await toks()).length === t0 + 1);
    await p.click('.npa-gen [data-rg="npcsheet"]');
    await W(1200);
    ok('случайный НИП в персонажах кампании', (await ch()).length === c0 + 1 && (await ch()).filter(c => c.camp === cid).length >= 3);
    ok('в чат ничего не ушло', (await p.evaluate(() => VTT.Chat.msgs.filter(m => m.kind === 'sys').length)) === 0);
    await p.keyboard.press('Escape');
    await W(200);
    ok('Esc закрывает окно', !(await p.$('.npa-win')));
    // ---------- вкладка «Персонажи» стола ----------
    await p.click('[data-ttab="actors"]');
    await p.waitForSelector('[data-tactnpc]');
    await p.click('[data-tactnpc]');
    await p.waitForSelector('.npa-win');
    ok('кнопка «Добавить НИП» во вкладке «Персонажи» стола', true);
    await p.click('.npa-win [data-npa="close"]');
    // ---------- главная ----------
    await p.evaluate(() => VTT.go('home'));
    await W(900);
    await p.evaluate(
      () => VTT.MainMenu && VTT.MainMenu.homeSec !== 'roster' && document.querySelector('[data-mmsec="roster"], [data-k="roster"]')?.click()
    );
    await W(400);
    await p.evaluate(() => document.querySelector('[data-npcadd]').click());
    await p.waitForSelector('.npa-win');
    ok('кнопка «Добавить НИП» в списке персонажей', true);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => document.querySelector('.npa-win [data-npa="close"]').click());
    await W(400);
    await p.evaluate(() => document.querySelector('[data-npcadd]').click());
    await p.waitForSelector('.npa-win');
    await W(500);
    const over = await p.evaluate(() => [...document.querySelectorAll('.npa-win *')].filter(x => x.getClientRects().length && x.getBoundingClientRect().right > innerWidth + 1).length); // prettier-ignore
    ok('390: ничего не выходит за экран', over === 0, over);
    await p.screenshot({ path: path.join(SHOTS, 'home-390.png') });
  } catch (e) {
    ok('прогон без сбоя', false, e.stack);
    await p.screenshot({ path: path.join(SHOTS, 'fail.png') });
  }
  ok('ошибок страницы нет', !errs.length, errs.join('\n'));
  await b.close();
  console.log(fails ? `npa1: ошибок ${fails}` : 'npa1: ALL OK');
  process.exit(fails ? 1 : 0);
})();
