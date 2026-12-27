// au5ui: исправления аудита 5 (14.12.2026) вне сети. Ремесло АвПП без денег не делается, сумма покупки — целыми медяками,
// как списание (п. 6, 12); Tab после выбора подраздела снова открывает меню, кнопки заголовка меню доступны с клавиатуры (п. 7);
// «Инвентарь»: свой арт ссылкой, выбор и слот не переходят к другому персонажу, броня «все тело» (п. 9, 13, 25);
// бестиарий: id при импорте, проверка файла, черновик игрока, уязвимости из черт, пустые списки, перенос НПС (п. 8, 14–17, 26).
// Запуск (нужен сервер на 8765): node tools/tests/au5ui.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : typeof info === 'string' ? info : JSON.stringify(info));
  };
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND|404/.test(m.text()) && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());

  // ---------- п. 6, 12: ремесло АвПП ----------
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  await p.click('[data-avrace="дворф"]');
  await W(500);
  await p.click('[data-wotab="class"]');
  await W(300);
  await p.click('[data-avcls="воин"]');
  await W(500);
  await p.evaluate(async () => {
    state.char.name = 'Кузнец без денег';
    const L = state.sys.lib.skills,
      x = L.find(s => s.name === 'Кузнечное дело' || s.en === 'Blacksmithing' || s.name === 'Blacksmithing');
    GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
    const d = state.char.data;
    d.skills[d.skills.length - 1].points = 8;
    d.equip.push({ id: 'tk1', name: 'Набор кузнеца', qty: 1 });
    const it = state.sys.lib.equipment.find(e => e.src === 'S' && (e.weapons || []).length && Number(e.value) > 0);
    d.recipes = [{ id: 'au5r', item: it.id, name: it.name, prof: 'Кузнечное дело', tier: 0, ings: [], own: true }];
    d.recStart = ['Кузнечное дело'];
    d.money = 0.01;
    await api.charSave(state.char);
  });
  await p.click('[data-tab="sheet"]');
  await W(1200);
  const cr = await p.evaluate(async () => {
    const K = VTT.Craft,
      S = state.sys,
      D = state.char.data,
      n0 = D.equip.length,
      m0 = D.money;
    K.st.buy = true;
    K.st.q = '';
    K.st.pct = 7;
    // суммы покупки при наценке 7%: всегда целые медяки
    const whole = [1.235, 0.37, 2.5, 13.33].every(s => Math.abs(K.buyOf(s) * 100 - Math.round(K.buyOf(s) * 100)) < 1e-6);
    await K.make(S, D, 0);
    await new Promise(r => setTimeout(r, 400));
    return { whole, n0, n1: D.equip.length, m0, m1: D.money, toast: (document.querySelector('#toast') || {}).textContent || '' };
  });
  ok('п. 12: сумма покупки — целые медяки (как при списании)', cr.whole);
  ok('п. 6: без денег вещь не делается', cr.n1 === cr.n0 && cr.m1 === cr.m0, cr);
  ok('п. 6: сообщение «Не хватает денег: нужно …, есть 1м»', /Не хватает денег: нужно .+, есть 1м/.test(cr.toast), cr.toast);
  // окно профессий: та же причина у «Создать», пробел в «вещи, наценка»
  await p.$eval('[data-qol="profs"]', x => x.click());
  await W(600);
  await p.click('.pw-card[data-pwprof="Кузнечное дело"]');
  await W(400);
  await p.click('.pw-r[data-pwsel]');
  await W(400);
  const pw = await p.evaluate(() => ({
    why: (document.querySelector('[data-pwmake]') || {}).dataset?.pwwhy || '',
    noing: (document.querySelector('.pw-noing') || {}).textContent || '',
  }));
  ok('п. 6: окно профессий — «Создать» с причиной «Не хватает денег»', /^Не хватает денег: нужно .+, есть 1м$/.test(pw.why), pw.why);
  ok('п. 12: «половина цены вещи, наценка +7%» с пробелом', /вещи, наценка \+7%/.test(pw.noing), pw.noing);
  // с деньгами: списано ровно столько, сколько показано
  const paid = await p.evaluate(async () => {
    const K = VTT.Craft,
      S = state.sys,
      D = state.char.data,
      r = K.fresh(S, D.recipes[0]),
      it = K.libItem(S, r),
      s = K.costOf(S, r, it, '');
    D.money = 1000;
    const shown = K.coinTxt(K.buyOf(s));
    const rnd = Math.random;
    Math.random = () => 0.2; // 2+2+2: успех
    await K.make(S, D, 0);
    Math.random = rnd;
    K.st.pct = 0;
    K.st.buy = false;
    return { shown, spent: K.coinTxt(Math.round((1000 - D.money) * 100) / 100) };
  });
  ok('п. 12: списано столько, сколько показано', paid.shown === paid.spent, paid);
  await p.keyboard.press('Escape');
  await W(300);

  // ---------- п. 7: Tab и фокус в меню ----------
  await p.evaluate(() => VTT.go('lore'));
  await W(900);
  const menu = () => p.$('#mainMenu');
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  ok('п. 7: Tab с пустого места открывает меню (как задумано)', await menu());
  await p.keyboard.press('Escape');
  // узкий экран: «?» и «Настройки» есть только в заголовке меню. Shift+Tab — к ним, Tab по ним не закрывает меню
  await p.setViewportSize({ width: 390, height: 844 });
  await W(400);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  await p.evaluate(() => document.querySelector('#mainMenu .mnu-help')?.focus());
  await p.keyboard.press('Tab');
  await W(150);
  const hd = await p.evaluate(() => ({ open: !!document.querySelector('#mainMenu'), on: document.activeElement.dataset.mnuhelp || '' }));
  ok('п. 7: Tab с «?» в заголовке меню — к «Настройкам», меню открыто', hd.open && hd.on === 'setBtn', hd);
  await p.evaluate(() => document.querySelector('#mainMenu .mnu-sec.on')?.focus());
  await p.keyboard.press('Shift+Tab');
  await W(150);
  const st2 = await p.evaluate(() => ({
    open: !!document.querySelector('#mainMenu'),
    head: !!document.activeElement.closest('.mnu-head'),
  }));
  ok('п. 7: Shift+Tab с раздела — к кнопкам заголовка', st2.open && st2.head, st2);
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1440, height: 900 });
  await W(400);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  // подраздел с клавиатуры: фокус на экране, следующий Tab — по кнопкам экрана
  await p.evaluate(() => document.querySelector('#mainMenu .mnu-sec[data-mnusec="world"]')?.click());
  await W(200);
  await p.evaluate(() => document.querySelector('#mainMenu .mnu-sub.on')?.focus());
  await p.keyboard.press('Enter');
  await W(1200);
  const f1 = await p.evaluate(() => ({ menu: !!document.querySelector('#mainMenu'), id: document.activeElement.id }));
  ok('п. 7: после подраздела фокус на главной области (#view)', !f1.menu && f1.id === 'view', f1);
  // Tab после выбора — снова меню (замечание автора 27.12.2026); по кнопкам экрана — обход, начатый Shift+Tab
  await p.keyboard.press('Tab');
  await W(400);
  ok('п. 7: следующий Tab снова открывает меню', await menu());
  await p.keyboard.press('Escape');
  await W(200);
  await p.keyboard.press('Shift+Tab');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Tab');
  await W(300);
  const f2 = await p.evaluate(() => ({ menu: !!document.querySelector('#mainMenu'), on: document.activeElement.tagName }));
  ok('п. 7: обход с Shift+Tab: Tab идет по кнопкам, меню не открывается', !f2.menu && f2.on !== 'BODY', f2);
  await p.mouse.click(5, 450);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  ok('п. 7: после щелчка мышью Tab снова открывает меню', await menu());
  await p.keyboard.press('Escape');
  await W(200);

  // ---------- п. 9, 13, 25: «Инвентарь» ----------
  const ids = await p.evaluate(async () => {
    const S = await Sys.get('gurps4'),
      L = (await GURPS4.lib(S)).equipment,
      mk = async (id, name) => {
        const d = GURPS4.blank(S),
          c = {
            id,
            system: 'gurps4',
            name,
            data: d,
            texts: [],
            facts: [],
            items: [],
            attacks: [],
            journal: [],
            fields: {},
            view: 'witcher',
          };
        for (const n of ['Broadsword', 'Small Shield', 'Pot Helm', 'Leather Jacket']) {
          const raw = L.find(x => x.name === n || x.en === n);
          if (raw) GURPS4.take(S, c, { raw, type: 'item' });
        }
        d.equip.forEach(e => (e.worn = false));
        await api.charSave(c);
        return id;
      };
    return [await mk('au5-a', 'Первый'), await mk('au5-b', 'Второй')];
  });
  const openChar = async id => {
    await p.evaluate(() => VTT.go('home'));
    await W(600);
    await p.click(`[data-open="${ids[id]}"]`);
    await W(1000);
  };
  await openChar(0);
  ok('вид «Инвентарь» открыт', await p.$('.sheet.wv .wv-grid'));
  await p.evaluate(() => {
    window.__au5pick = 'нет вызова';
    api.imgPick = async o => ((window.__au5pick = o), null);
  });
  await p.click('[data-wvart="up"]');
  await W(300);
  const ip = await p.evaluate(() => window.__au5pick);
  ok('п. 9: свой арт выбирается ссылкой (imgPick({ ref: true }))', ip && ip.ref === true, ip);
  // выбранный предмет и открытый слот — у первого персонажа
  await p.click('.wv-inv .wv-cell[data-wvi]');
  await W(200);
  await p.click('[data-wvslot="head"] [data-wvopen]');
  await W(300);
  ok('у первого открыт слот «Голова»', await p.$('[data-wvslot="head"] .wv-pop'));
  await openChar(1);
  const carry = await p.evaluate(() => ({
    pop: !!document.querySelector('.wv-pop'),
    sel: !!document.querySelector('.wv-inv .wv-cell.sel'),
  }));
  ok('п. 13: у другого персонажа слот не открыт и предмет не выбран', !carry.pop && !carry.sel, carry);
  const all = await p.evaluate(async () => {
    const { Wear } = await import('./gurps-wear.js'),
      G = { eqx: x => x },
      suit = { name: 'Костюм', dr: [{ loc: ['all'], v: 2 }] },
      vest = { name: 'Жилет', dr: [{ loc: ['torso'], v: 3 }], worn: true, equipped: true },
      L = [vest, suit];
    const r = { torso: Wear.covers(G, suit, ['torso']), skull: Wear.covers(G, suit, ['skull']), vestLegs: Wear.covers(G, vest, ['leg']) };
    Wear.wear(G, L, suit);
    r.vestOff = vest.worn === false;
    return r;
  });
  ok('п. 25: броня «все тело» (loc all) закрывает любую часть', all.torso && all.skull && !all.vestLegs, all);
  ok('п. 25: надетая поверх «все тело» снимает жилет', all.vestOff, all);

  // ---------- бестиарий ----------
  const camp = await p.evaluate(async () => {
    await VTT.Lore.load();
    const S = await VTT.Lore.stdBook('wow'),
      B = VTT.Lore.newCampaign('Аудит 5', 'gurps4'),
      O = VTT.Lore.newCampaign('Чужая кампания', 'gurps4');
    B.parent = S.id;
    const q = VTT.Lore.addPage(O.id, { title: 'Чужая страница', cat: 'Существа' });
    q.id = 'au5-foreign';
    VTT.Lore.persist();
    return B.id;
  });
  await p.evaluate(c => VTT.go('table', { tableCamp: c }), camp);
  await W(1500);
  await p.click('[data-ttab="journal"]');
  await W(400);
  await p.click('[data-bstopen]');
  await W(700);
  const imp = await p.evaluate(() => {
    const X = VTT.Bestiary,
      F = 'vtt-bestiary';
    // п. 8: id из файла занят в другой кампании
    const r8 = X.applyData(X.checkData({ format: F, entries: [{ id: 'au5-foreign', title: 'Новая из файла' }] })),
      e8 = X.entries().find(e => e.title === 'Новая из файла'),
      foreign = VTT.Lore.books()
        .map(b => VTT.Lore.book(b.id))
        .flatMap(b => b.pages || [])
        .filter(q => q.id === 'au5-foreign');
    // п. 14: повтор id внутри файла
    const c2 = X.checkData({
        format: F,
        entries: [
          {
            id: 'au5-dup',
            title: 'Первая',
            src: { k: 'tok', tok: { size: 2, img: 'x.png', tags: ['зверь'], charId: 'чужой', hp: { v: 1 } } },
          },
          { id: 'au5-dup', title: 'Вторая' },
        ],
      }),
      r14 = X.applyData(c2),
      both = ['Первая', 'Вторая'].every(t => X.entries().some(e => e.title === t));
    const first = X.entries().find(e => e.title === 'Первая');
    // при обновлении без src прежняя связь остается
    if (first) first.p.bst.src = { k: 'mook', id: 'm-au5' };
    if (first) X.applyData(X.checkData({ format: F, entries: [{ id: first.id, title: 'Первая' }] }));
    return {
      r8,
      newId: e8 && e8.id,
      foreign: foreign.length,
      ids: c2.L.map(x => x.id),
      warn: c2.warn || [],
      r14,
      both,
      tok: c2.L[0].src && Object.keys(c2.L[0].src.tok).sort().join(','),
      src: JSON.stringify(((X.entries().find(e => e.title === 'Первая') || {}).p || { bst: {} }).bst.src || null),
    };
  });
  ok(
    'п. 8: занятый в другой кампании id — новой записи новый id',
    imp.r8.add === 1 && imp.newId && imp.newId !== 'au5-foreign' && imp.foreign === 1,
    imp
  );
  ok(
    'п. 14: повтор id в файле — вторая запись новой, с предупреждением',
    imp.ids[1] === '' && imp.warn.length === 1 && imp.both && imp.r14.add === 2,
    imp
  );
  ok('п. 14: из src.tok берутся только размер, картинка и метки', imp.tok === 'img,size,tags', imp.tok);
  ok('п. 14: обновление без src не стирает прежнюю', imp.src === '{"k":"mook","id":"m-au5"}', imp.src);
  // п. 14: слишком большой файл
  await p.evaluate(() => (api.openText = async () => ({ name: 'big.json', text: ' '.repeat(21 * 1048576) })));
  await p.click('[data-bstimp]');
  await W(400);
  const big = await p.textContent('#toast').catch(() => '');
  ok('п. 14: большой файл — понятное сообщение до разбора', /слишком большой: 21 МБ/.test(big), big);
  // п. 16: уязвимости из черт
  const vu = await p.evaluate(() =>
    VTT.Bestiary.traitsVuln({
      data: {
        traits: [
          { name: 'Уязвимость (Огонь)', disabled: true },
          { name: 'Vulnerability', notes: 'Takes extra damage from silver weapons and from anything blessed by priests' },
          {
            name: 'Vulnerability (Silver)',
            mods: [
              { name: 'Occasional', on: true },
              { name: 'x2', on: true },
              { name: 'x3', on: false },
            ],
          },
          { name: 'Уязвимость', notes: 'Холод' },
        ],
      },
    }).map(v => v.t)
  );
  ok('п. 16: выключенная черта пропущена, длинная заметка не берется, ×2 из модификатора', vu.join('|') === 'Silver ×2|Холод', vu);
  // п. 17: пустая группа и поиск без совпадений
  await p.evaluate(cp => {
    const B = VTT.Lore.book(cp);
    B.bstG = { ...(B.bstG || {}), 'Пустая группа': { pub: true } };
    VTT.Bestiary.redraw();
  }, camp);
  await W(300);
  ok('п. 17: пустая группа — «В группе нет записей»', /В группе нет записей/.test(await p.textContent('.bst-win .bst-l')));
  await p.fill('[data-bstq]', 'жжж<b>');
  await W(400);
  const nf = await p.textContent('.bst-win .bst-l');
  ok('п. 17: поиск без совпадений — «Ничего не найдено по «…»»', /Ничего не найдено по «жжж<b>»/.test(nf), nf);
  await p.fill('[data-bstq]', '');
  await W(300);
  // п. 3: карточка записи бестиария — «Лор» по правилам бестиария, без предупреждения «целиком»
  const bid = await p.evaluate(cp => {
    const e = VTT.Lore.addPage(cp, { title: 'Открытый волк', cat: 'Существа' });
    e.bst = { kind: 'beast', pub: true };
    VTT.Bestiary.redraw();
    return e && e.id;
  }, camp);
  await W(300);
  if (bid) await p.click(`.bst-win [data-bstsel="${bid}"]`);
  await W(400);
  const card = await p.textContent('.bst-win').catch(() => '');
  ok(
    'п. 3: у записи бестиария нет предупреждения «открыта целиком»',
    !!bid && !/открыта игрокам в «Лоре» целиком/.test(card) && /так же, как в бестиарии/.test(card),
    bid
  );
  // п. 26: перенос НПС — при неудаче постановки токен остается на старой сцене
  const mv = await p.evaluate(async () => {
    const c = { id: 'au5-npc', name: 'Мельник', system: 'gurps4', data: { traits: [] }, fields: {} };
    await api.charSave(c);
    const X = VTT.Bestiary;
    X.applyData(
      X.checkData({ format: 'vtt-bestiary', entries: [{ id: 'au5-npc-e', title: 'Мельник', kind: 'npc', src: { k: 'char', id: c.id } }] })
    );
    const D = VTT.Table._dbg(),
      T = VTT.Table.kit,
      old = { id: 'au5-old', name: 'Старая', tokens: [{ id: 'au5-t', charId: c.id, name: 'Мельник', x: 0, y: 0, size: 1 }] };
    D.ts.store.scenes.push(old);
    const real = T.multi.dropAdd;
    T.multi.dropAdd = async () => undefined; // постановка не удалась
    await X.spawn('au5-npc-e');
    const kept = old.tokens.length;
    T.multi.dropAdd = real;
    await X.spawn('au5-npc-e');
    const here = D.sc.tokens.filter(t => t.charId === c.id).length,
      left = old.tokens.length;
    D.ts.store.scenes.splice(D.ts.store.scenes.indexOf(old), 1);
    return { kept, here, left };
  });
  ok('п. 26: постановка не удалась — НПС остался на старой сцене', mv.kept === 1, mv);
  ok('п. 26: перенос удался — токен здесь, со старой сцены убран', mv.here === 1 && mv.left === 0, mv);
  // п. 15: черновик игрока переживает перерисовку
  const q = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  q.on('pageerror', e => errs.push('player ' + e.message));
  q.on('dialog', d => d.accept());
  await q.goto('http://localhost:8765/index.html');
  await q.evaluate(() => localStorage.clear());
  await q.reload();
  await q.waitForTimeout(1300);
  await q.evaluate(async () => {
    await VTT.Lore.load();
    VTT.Bestiary.open({ mode: 'net' });
  });
  await q.waitForTimeout(500);
  await q.click('.bst-win [data-bstnew="beast"]');
  await q.waitForTimeout(200);
  await q.fill('[data-bstd="title"]', 'Болотник');
  await q.dispatchEvent('[data-bstd="title"]', 'input');
  await q.evaluate(() => VTT.Bestiary.redraw());
  await q.waitForTimeout(300);
  const dr1 = await q.evaluate(() => (document.querySelector('.bst-win [data-bstd="title"]') || {}).value || '');
  ok('п. 15: после перерисовки форма новой записи на месте', dr1 === 'Болотник', dr1);
  await q.click('.bst-win [data-bstnew="beast"]');
  await q.waitForTimeout(200);
  const dr2 = await q.evaluate(() => (VTT.Bestiary.st.draft || {}).title || '');
  ok('п. 15: повторная «Запись» не стирает черновик', dr2 === 'Болотник', dr2);

  ok('без ошибок на странице', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(res.every(Boolean) ? 'ALL OK ' + res.length : 'FAILED ' + res.filter(x => !x).length + ' из ' + res.length);
  await b.close();
  process.exit(res.every(Boolean) ? 0 : 1);
})();
