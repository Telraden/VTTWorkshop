// Генераторы ведущего 21.12.2026 (rgen.js, rgen-data.js): модуль ленивый; в окне «Таблицы» — список «Генераторы»,
// в экране ведущего — карточка «Генераторы» (прежняя раскладка 3 ее получает). Каждый генератор по каждой системе дает
// итог и пишет его в чат; добыча — вещи из компендиума системы с ценой; «В мои таблицы» — своя таблица; враг
// (конструктор GURPS и АвПП, заготовка стола, бестиарий кампании) и НИП ставятся на стол открытой сцены; НИП — в хронику
// кампании; погода — на сцену. Без ошибок страницы.
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/rgen1.js; адрес — VTT_URL (по умолчанию 8765)
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  let fails = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) fails++;
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.setDefaultTimeout(8000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const W = ms => p.waitForTimeout(ms);
  const sel = async (k, v) => {
    await p.selectOption(`.rgen [data-rgo="${k}"]`, String(v));
    await W(250);
  };
  const roll = async () => {
    await p.click('.rgen [data-rg="roll"]');
    await p.waitForSelector('.rgen .rgen-t', { timeout: 15000 });
    await W(100);
    return p.textContent('.rgen .rgen-t');
  };
  const tab = async g => {
    await p.click(`.rt-gl [data-rt="gen"][data-g="${g}"]`);
    await p.waitForSelector('.rt-gen .rgen-o', { timeout: 15000 });
    await W(300);
  };
  try {
    ok('модуль генераторов не грузится при запуске', await p.evaluate(() => !window.__vttLazy.loaded().includes('rgen')));
    const cid = await p.evaluate(async () => {
      await VTT.Lore.ensure();
      const c = VTT.Lore.newCampaign('Проверка генераторов');
      c.sys = 'avpp';
      c.pages = c.pages || [];
      c.pages.push({ id: 'pw', title: 'Серый волк', cat: 'Существа', html: '<p>Зверь</p>', bst: { kind: 'beast', pub: true } });
      c.chron = { npcs: [], rels: [] };
      VTT.Lore.save();
      await VTT.TableStore.mooksSet(c.id, [{ id: 'm1', name: 'Бандит с дубиной', tok: { hp: { v: 10, max: 10 }, side: 'enemy' } }]);
      await api.kvSet('gm:' + c.id, { v: 3, tab: 'prep', cards: [{ id: 'k1', kind: 'prep', panel: 'prep' }] });
      await api.kvSet('gmscreen', { camp: c.id });
      return c.id;
    });
    // окно «Таблицы» → «Генераторы»
    await p.evaluate(() => VTT.RTables.openGen('eff'));
    await p.waitForSelector('.rt-gen .rgen-o', { timeout: 15000 });
    ok(
      'окно «Таблицы»: список «Генераторы», генератор справа без своих вкладок',
      (await p.$$('.rt-gl [data-rt="gen"]')).length === 5 && !(await p.$('.rt-gen .rgen-tabs'))
    );
    const chat0 = await p.evaluate(() => (VTT.Chat ? VTT.Chat.msgs.length : -1));
    const bad = [];
    for (const sys of ['gurps4', 'avpp', 'dnd2024', 'pf2e']) {
      await sel('sys', sys);
      for (const g of ['eff', 'loot', 'npc', 'name']) {
        await tab(g);
        const kinds =
          g === 'eff'
            ? ['cond', 'wx', 'brew']
            : g === 'loot'
              ? await p.$$eval('.rgen [data-rgo="loot"] option', L => L.map(o => o.value))
              : g === 'name'
                ? ['person', 'place', 'tavern', 'shop']
                : [''];
        for (const k of kinds) {
          if (k) await sel({ eff: 'eff', loot: 'loot', name: 'nm' }[g], k);
          const t = await roll();
          if (!t || /нет подходящих|ничего нет|undefined|NaN|\[object/.test(t)) bad.push(`${sys}/${g}/${k}: ${t}`);
        }
      }
    }
    ok('эффект, добыча, НИП и имя — по всем системам дают итог', !bad.length, bad.join(' | '));
    // добыча — вещи компендиума с ценой
    await sel('sys', 'avpp');
    await tab('loot');
    await sel('loot', 'hoard');
    const lt = await roll();
    ok('добыча АвПП: вещи с ценой и монеты', /\(.+\)/.test(lt) && /монеты: [\d\s,]+с/.test(lt), lt);
    const lc = await roll();
    ok('АвПП, тайник: 1–3 вещи и монеты', (await sel('loot', 'cache'), /монеты: /.test(await roll())), lc);
    // D&D: таблицы волшебных предметов автора, только SRD
    await sel('sys', 'dnd2024');
    await sel('loot', 'magic');
    await sel('mr', 'rare');
    await sel('mk', 'perm');
    const ld = [];
    for (let i = 0; i < 6; i++) ld.push(await roll());
    ok(
      'D&D: волшебный предмет по таблице выбранной редкости',
      ld.every(t => /\((редкий|очень редкий|легендарный)\)/.test(t)),
      ld.join(' | ')
    );
    await sel('mr', 'common');
    const lcm = await roll();
    ok('D&D: обычный — расходный (у обычных постоянных в SRD нет предметов)', /обычный/.test(lcm) && !/нет предметов/.test(lcm), lcm);
    // PF2e: таблица 10-9 GM Core
    await sel('sys', 'pf2e');
    await sel('loot', 'lvl');
    await p.fill('.rgen [data-rgo="lvl"]', '3');
    await p.dispatchEvent('.rgen [data-rgo="lvl"]', 'change');
    await W(300);
    const lp = await roll(),
      pm = (lp.match(/постоянные: (.+?); расходные/) || [])[1] || '',
      cm = (lp.match(/расходные: (.+?); монеты/) || [])[1] || '';
    ok(
      'PF2e, сокровища 3-го уровня: 4 постоянных, 6 расходных, 120 зм',
      pm.split('; ').length === 4 && cm.split('; ').length === 6 && /монеты и ценности: 120 зм/.test(lp),
      lp
    );
    await p.fill('.rgen [data-rgo="pcs"]', '5');
    await p.dispatchEvent('.rgen [data-rgo="pcs"]', 'change');
    await W(300);
    const l5 = await roll();
    ok(
      'PF2e, 5 персонажей: +1 постоянный, +2 расходных, +30 зм',
      /монеты и ценности: 150 зм/.test(l5) && ((l5.match(/постоянные: (.+?); расходные/) || [])[1] || '').split('; ').length === 5,
      l5
    );
    await sel('sys', 'pf2e');
    await tab('eff');
    await sel('eff', 'trap');
    const tr = await roll();
    ok('PF2e: ловушка из снаряжения', !/ничего нет/.test(tr), tr);
    const chatN = () => p.evaluate(() => VTT.Chat.msgs.length);
    ok('итоги в чат сами не уходят', (await chatN()) === chat0, `${chat0} → ${await chatN()}`);
    await p.click('[data-rg="tell"]');
    await p.waitForTimeout(200);
    ok('«В чат» отправляет один итог', (await chatN()) === chat0 + 1);
    // «В мои таблицы»
    await sel('sys', 'avpp');
    await tab('name');
    await sel('nm', 'tavern');
    const n0 = await p.evaluate(() => VTT.RTables.data.tables.length);
    await p.click('.rgen [data-rg="tbl"]');
    await W(800);
    const nt = await p.evaluate(() => {
      const T = VTT.RTables.data.tables;
      return { n: T.length, last: T[T.length - 1], shown: !!document.querySelector('.rt-l li.on [data-rt="sel"]') };
    });
    ok(
      '«В мои таблицы»: новая таблица со строками, окно показывает ее',
      nt.n === n0 + 1 && /^\d+ \| «/.test(nt.last.rows) && nt.shown,
      JSON.stringify(nt.last).slice(0, 160)
    );
    await p.keyboard.press('Escape');
    await W(300);
    // стол кампании
    await p.evaluate(id => VTT.go('table', { tableCamp: id }), cid);
    await p.waitForFunction(() => VTT.Table && VTT.Table.now && VTT.Table.now().sc, null, { timeout: 20000 });
    await W(1200);
    const toks = () => p.evaluate(() => VTT.Table.now().sc.tokens.map(t => t.name));
    await p.keyboard.press('Control+g');
    await p.waitForSelector('#gmscreen', { timeout: 15000 });
    await W(600);
    if (await p.$('#gmscreen [data-gtab="prep"]')) await p.click('#gmscreen [data-gtab="prep"]');
    await p.waitForSelector('#gmscreen [data-kind="rgen"] .rgen-tabs', { timeout: 15000 });
    ok('экран ведущего: карточка «Генераторы» (прежняя раскладка 3 ее получила)', true);
    const card = '#gmscreen [data-kind="rgen"] ';
    // «На стол» уводит экран ведущего, чтобы было видно карту (npc-add.js, 27.12.2026)
    const back = async (g, o = {}) => {
      ok('после «На стол» экран ведущего ушел', !(await p.$('#gmscreen')));
      await p.keyboard.press('Control+g');
      await p.waitForSelector(card + `[data-rg="tab"][data-g="${g}"]`, { timeout: 15000 });
      await p.click(card + `[data-rg="tab"][data-g="${g}"]`);
      await W(400);
      for (const [k, v] of Object.entries(o)) await csel(k, v);
    };
    const croll = async () => {
      await p.click(card + '[data-rg="roll"]');
      await p.waitForSelector(card + '.rgen-t', { timeout: 15000 });
      await W(100);
      return p.textContent(card + '.rgen-t');
    };
    const csel = async (k, v) => {
      await p.selectOption(card + `[data-rgo="${k}"]`, String(v));
      await W(300);
    };
    await p.click(card + '[data-rg="tab"][data-g="foe"]');
    await W(400);
    await csel('sys', 'avpp');
    const got = {};
    for (const src of ['tpl', 'mook', 'bst']) {
      await csel('foe', src);
      const before = (await toks()).length,
        t = await croll();
      await p.click(card + '[data-rg="foetable"]');
      await W(900);
      const after = await toks();
      got[src] = { t, add: after.length - before, last: after[after.length - 1] };
      await back('foe', { sys: 'avpp' });
    }
    ok('враг из конструктора — на стол', got.tpl.add === 1 && /конструктор врагов/.test(got.tpl.t), JSON.stringify(got.tpl));
    ok('враг из заготовок стола — на стол', got.mook.add === 1 && got.mook.last === 'Бандит с дубиной', JSON.stringify(got.mook));
    ok('враг из бестиария кампании — на стол', got.bst.add === 1 && /Серый волк/.test(got.bst.t), JSON.stringify(got.bst));
    // НИП: в хронику и на стол
    await p.click(card + '[data-rg="tab"][data-g="npc"]');
    await W(400);
    const npcT = await croll();
    await p.click(card + '[data-rg="npcchron"]');
    await W(400);
    const ch = await p.evaluate(id => (VTT.Lore.book(id).chron.npcs || []).map(n => n.name + '|' + n.bio), cid);
    ok('НИП — в хронику кампании', ch.length === 1 && npcT.includes(ch[0].split('|')[0]) && /Характер:/.test(ch[0]), ch.join());
    const b0 = (await toks()).length;
    await p.click(card + '[data-rg="npctable"]');
    await W(800);
    ok('НИП — на стол', (await toks()).length === b0 + 1);
    await back('eff');
    // погода на сцену
    await p.click(card + '[data-rg="tab"][data-g="eff"]');
    await W(400);
    await csel('eff', 'wx');
    await croll();
    await p.click(card + '[data-rg="wx"]');
    await W(400);
    ok('погода — на сцене', await p.evaluate(() => !!(VTT.Table.now().sc.weather || {}).kind));
  } catch (e) {
    ok('проверка дошла до конца', false, e.message);
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(fails ? `rgen1: ошибок ${fails}` : 'rgen1: все прошли');
  await b.close();
  process.exit(fails ? 1 : 0);
})();
