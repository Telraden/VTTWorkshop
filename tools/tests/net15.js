// Экран ведущего и чат в сетевой игре (замечание автора 27.12.2026: «игроки видели каких тварей и тд я роллил»).
// Две копии приложения из исходников: ведущий и игрок. Порт 8765 не нужен.
// - на экране ведущего нажаты все кнопки всех панелей, у генераторов — каждый генератор: игроку в чат не пришло ничего;
//   «В чат» — единственная кнопка, после которой запись у игрока есть;
// - таблица, брошенная зоной, путем или командой, и оракул хроники — только ведущему; «Открыть всем» отдает игроку;
// - бросок за скрытый токен и за НИП без доступа — только ведущему, без «??? скрыто»; за видимый токен — всем;
// - экран игрока: нет «Экрана ведущего» (и по Ctrl+G), «Добавить НИП», «Новой кампании»; есть «Вступить в бой» и «Закончить ход»;
// - «??? скрыто» броска ведущего не называет, кто бросал; запись, удаленная ведущим, уходит и у игрока, и из журнала входа.
// Запуск: node tools/tests/net15.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30996;
(async () => {
  const ud = k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net15-' + k)),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, cond ? '' : info);
  };
  const nap = ms => new Promise(r => setTimeout(r, ms));
  const apps = await Promise.all(['h-', 'p-'].map(k => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud(k)]))));
  try {
    for (const a of apps) await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.setIgnoreMouseEvents(true)));
    const [h, p] = await Promise.all(apps.map(x => x.firstWindow()));
    for (const [w, k] of [[h, 'ведущий'], [p, 'игрок']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, p].map(w => w.waitForSelector('.home', { timeout: 30000 })));
    // кампания с тварями, НИП, таблицей и сценой
    const cid = await h.evaluate(async () => {
      await VTT.Lore.ensure();
      const c = VTT.Lore.newCampaign('Проверка тайны');
      c.sys = 'gurps4';
      c.pages = c.pages || [];
      c.pages.push({ id: 'pw', title: 'Мантикора', cat: 'Существа', html: '<p>Зверь</p>', bst: { kind: 'beast' } });
      c.pages.push({ id: 'pt', title: 'Таверна', html: '<p>У реки</p>' });
      c.chron = { gens: [{ name: 'Встречи', rows: 'Мантикора\nВиверна' }], npcs: [], rels: [] };
      VTT.Lore.save();
      await api.charSave({ id: 'n-npc', name: 'Барон Тайный', system: 'gurps4', data: { total: 50 }, fields: {}, campId: c.id });
      await api.charSave({ id: 'n-pc', name: 'Герой', system: 'gurps4', data: { total: 100 }, fields: {}, campId: c.id, netAccess: { mode: 'all', who: [] } }); // prettier-ignore
      await VTT.TableStore.mooksSet(c.id, [{ id: 'm1', name: 'Виверна', tok: { hp: { v: 10, max: 10 }, side: 'enemy' } }]);
      await api.kvSet('rtables', {
        tables: [{ id: 'rt1', name: 'Твари леса', mode: 'weight', dice: '1d100', rows: 'Мантикора\nВиверна' }],
      });
      await VTT.RTables.load?.();
      await VTT.go('table', { tableCamp: c.id });
      return c.id;
    });
    await nap(2500);
    await h.evaluate(async () => {
      const { sc } = VTT.Table._dbg(),
        g = sc.grid.size;
      sc.tokens.push(
        { id: 'tv', name: 'Волк', x: g, y: g, size: 1, side: 'enemy' },
        { id: 'th', name: 'Мантикора', x: g * 3, y: g, size: 1, side: 'enemy', hidden: true }
      );
      VTT.Table.kit.save();
      VTT.Table.kit.draw();
    });
    await h.evaluate(port => api.netHostStart({ port, pw: '1', name: 'Мастер' }), PORT);
    await p.evaluate(() => {
      window.__in = [];
      api.onNet(e => ['chat', 'chatlog'].includes(e.type) && window.__in.push(JSON.stringify(e)));
    });
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    await nap(2500);
    const got = () => p.evaluate(() => window.__in.splice(0)),
      last = () => h.evaluate(() => VTT.Chat.msgs.slice(-1)[0] || {});
    await got();
    // ---------- экран ведущего: каждая кнопка каждой панели ----------
    await h.evaluate(() => document.querySelector('#gmsBtn').click());
    await h.waitForSelector('#gmscreen', { timeout: 10000 });
    let clicks = 0;
    const press = () =>
      h.evaluate(async () => {
        const nap = ms => new Promise(r => setTimeout(r, ms)),
          SKIP = /^(close|del|gotable|rtdel|pdel|lopen|popen|cheat|fold)$/;
        let n = 0;
        for (const t of [...document.querySelectorAll('#gmscreen [data-gtab]')].map(x => x.dataset.gtab)) {
          document.querySelector(`#gmscreen [data-gtab="${t}"]`).click();
          await nap(700);
          // своя таблица на карточке генератора
          const add = document.querySelector('#gmscreen [data-gc="rtadd"]');
          if (add && add.options.length > 1) {
            add.value = add.options[1].value;
            add.dispatchEvent(new Event('change', { bubbles: true }));
            await nap(300);
          }
          const keys = [...document.querySelectorAll('#gmscreen .gms-b [data-gk]')].map(b => [
            b.dataset.gk,
            b.dataset.id || '',
            b.dataset.n || '',
          ]);
          for (const [k, id, nn] of keys) {
            if (SKIP.test(k) || k === 'rttell' || k === 'pshow' || k === 'lshow') continue;
            const b = [...document.querySelectorAll(`#gmscreen [data-gk="${k}"]`)].find(
              x => (x.dataset.id || '') === id && (x.dataset.n || '') === nn
            );
            if (!b || b.disabled) continue;
            b.click();
            n++;
            await nap(250);
            if (!document.querySelector('#gmscreen')) document.querySelector('#gmsBtn').click();
            await nap(100);
          }
          for (const g of [...document.querySelectorAll('#gmscreen .rgen [data-rg="tab"]')].map(x => x.dataset.g)) {
            document.querySelector(`#gmscreen .rgen [data-rg="tab"][data-g="${g}"]`).click();
            await nap(500);
            document.querySelector('#gmscreen .rgen [data-rg="roll"]').click();
            n += 2;
            for (let i = 0; i < 60 && !document.querySelector('#gmscreen .rgen-t'); i++) await nap(200);
            await nap(300);
          }
        }
        return n;
      });
    clicks = await press();
    await nap(1000);
    let L = await got();
    ok(`экран ведущего: нажато ${clicks} кнопок, игроку в чат не пришло ничего`, clicks > 12 && !L.length, L.join('\n').slice(0, 600));
    ok('и у ведущего в ленте от этого записей нет', (await h.evaluate(() => VTT.Chat.msgs.length)) === 0, JSON.stringify(await last()));
    await h.evaluate(() => document.querySelector('#gmscreen .rgen [data-rg="tell"]').click());
    await nap(800);
    L = await got();
    ok('кнопка «В чат» — запись у игрока есть', L.length === 1 && /Генератор: /.test(L[0]), L.join());
    await h.evaluate(() => document.querySelector('#gmscreen [data-gk="close"]').click());
    // ---------- таблица сама, оракул ----------
    await h.evaluate(() => VTT.RTables.roll('rt1'));
    await nap(700);
    L = await got();
    const T = await last();
    ok('таблица из зоны, пути или команды — только ведущему', !L.length && T.vis === 'gm' && /Твари леса/.test(T.who), L.join() + JSON.stringify(T)); // prettier-ignore
    await h.evaluate(async () => {
      if (!document.querySelector('#chat') || document.querySelector('#chat').hidden) await VTT.Chat.toggle();
      await new Promise(r => setTimeout(r, 500));
      const id = VTT.Chat.msgs.slice(-1)[0].id;
      document.querySelector(`[data-chopen="${id}"]`).click();
    });
    await nap(700);
    L = await got();
    ok('«Открыть всем» отдает итог таблицы игроку', L.length === 1 && /Твари леса/.test(L[0]), L.join());
    // ---------- броски за тех, кого игроки не видят ----------
    const roll = s => h.evaluate(s => VTT.rollAny(s), { kind: 'gurps', target: 11, ...s });
    for (const [n, s] of [
      ['скрытый токен', { title: 'Мантикора: укус', who: 'Мантикора' }],
      ['скрытый токен, имя только в заголовке', { title: 'Мантикора: инициатива' }],
      ['НИП без доступа', { title: 'Тайный навык', who: 'Барон Тайный', cid: 'n-npc' }],
    ]) {
      await roll(s);
      await nap(600);
      L = await got();
      const m = await last();
      ok(`${n}: бросок видит только ведущий, у игрока ни записи, ни «???»`, !L.length && m.vis === 'gm' && m.title === s.title, L.join() + JSON.stringify(m)); // prettier-ignore
    }
    for (const [n, s] of [
      ['видимый токен', { title: 'Волк: укус', who: 'Волк' }],
      ['персонаж игрока', { title: 'Палаш', who: 'Герой', cid: 'n-pc' }],
      ['бросок без имени', { title: 'Проверка' }],
    ]) {
      await roll(s);
      await nap(600);
      L = await got();
      ok(`${n}: открытый бросок виден всем`, L.length === 1 && L[0].includes(s.title), L.join());
    }
    await roll({ title: 'Волк: слух', who: 'Волк', vis: 'gm' });
    await nap(600);
    L = await got();
    ok('«??? скрыто» не называет, кто бросал', L.length === 1 && /"hidden":1/.test(L[0]) && !/Волк/.test(L[0]), L.join());
    // ---------- удаление ----------
    await h.evaluate(() => {
      const m = VTT.Chat.msgs.find(x => /Твари леса/.test(x.who));
      document.querySelector(`[data-chdel="${m.id}"]`).click();
    });
    await nap(800);
    const inP = () => p.evaluate(async () => (JSON.stringify(VTT.Chat.msgs) + JSON.stringify(await api.kvGet('chat-log', []))).includes('Твари леса')); // prettier-ignore
    ok('запись, удаленная ведущим, ушла и у игрока (лента и диск)', !(await inP()));
    await got();
    await p.evaluate(() => api.netDisconnect && api.netDisconnect());
    await nap(500);
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    await nap(2000);
    L = (await got()).join('\n');
    ok(
      'история при входе: открытое есть, тайного и удаленного нет',
      /Палаш/.test(L) && !/Мантикора|Барон|Твари леса/.test(L),
      L.slice(0, 800)
    );
    // ---------- экран игрока: без кнопок ведущего, но со своими возможностями ----------
    await p.evaluate(() => api.netPick('n-pc'));
    await p.evaluate(() => VTT.go('home'));
    await nap(1200);
    const vis = sel => p.evaluate(s => [...document.querySelectorAll(s)].filter(x => x.getClientRects().length).length, sel);
    const extra = { gm: await vis('#gmsBtn'), npc: await vis('[data-npcadd]'), camp: await vis('[data-cnew]') };
    ok('у игрока нет кнопок «Экран ведущего», «Добавить НИП», «Новая кампания»', !extra.gm && !extra.npc && !extra.camp, JSON.stringify(extra)); // prettier-ignore
    await p.keyboard.press('Control+g');
    await nap(800);
    ok('Ctrl+G у игрока экран ведущего не открывает', !(await p.$('#gmscreen')));
    ok('у ведущего кнопка на месте', await h.isVisible('#gmsBtn'));
    await h.evaluate(async () => {
      const N = VTT.Table._dbg(),
        g = N.sc.grid.size;
      N.sc.tokens.push({ id: 'tp', name: 'Герой', charId: 'n-pc', x: g * 5, y: g * 5, size: 1 });
      N.sc.combat = { on: true, round: 1, active: 'tv', mode: 'side', list: [{ tid: 'tv', side: 'enemy', acted: false }] };
      await VTT.Table.kit.need(['n-pc']);
      VTT.Table.kit.save();
      VTT.Table.kit.draw();
      VTT.Table.kit.push();
    });
    await p.evaluate(() => VTT.go('table'));
    await nap(2500);
    const menu = async id => {
      const at = await p.evaluate(id => {
        const N = VTT.Table.now(),
          t = N.sc.tokens.find(x => x.id === id),
          r = document.querySelector('.tb-cv').getBoundingClientRect(),
          g = N.sc.grid.size / 2;
        return [r.left + N.view.x + (t.x + g) * N.view.s, r.top + N.view.y + (t.y + g) * N.view.s];
      }, id);
      await p.mouse.click(...at, { button: 'right' });
      await nap(500);
    };
    ok('чужой ход: «Следующий» у игрока нет', !(await vis('[data-tcnext2]')) && (await vis('.tb-cstrip')) === 1);
    ok('карта у игрока на месте', (await p.evaluate(() => document.querySelector('.tb-cv').getBoundingClientRect().width)) > 400);
    await menu('tp');
    ok('бой идет: в меню своего токена есть «Вступить в бой»', !!(await p.$('#tkm [data-k="fight"]')));
    await p.evaluate(() => (document.querySelector('#tkm [data-k="fight"]') || { click() {} }).click());
    await nap(1500);
    const inC = w => w.evaluate(() => (VTT.Table.now().sc.combat.list || []).map(x => x.tid).join());
    ok('игрок сам вступил в бой: видно ведущему и игроку', (await inC(h)) === 'tv,tp' && (await inC(p)) === 'tv,tp', (await inC(h)) + ' / ' + (await inC(p))); // prettier-ignore
    await p.evaluate(() => api.netZone({ id: 'fight:th', sid: VTT.Table.now().sc.id }));
    await nap(900);
    ok('чужого в бой игрок не добавит', (await inC(h)) === 'tv,tp');
    // ответ на головоломку доходит до ведущего
    await h.evaluate(() => {
      window.__z = [];
      api.onNet(e => e.type === 'zone' && window.__z.push(e));
    });
    await p.evaluate(() => api.netZone({ id: 'puz:d:x:1', sid: 's', ans: '1234' }));
    await nap(900);
    ok('ответ игрока на головоломку приходит ведущему', (await h.evaluate(() => (window.__z[0] || {}).ans)) === '1234');
    // свой ход
    await h.evaluate(async () => {
      const C = VTT.Table._dbg().sc.combat;
      C.active = 'tp';
      VTT.Table.kit.save();
      VTT.Table.kit.push();
      VTT.Table.kit.panel();
    });
    await p.evaluate(() => document.querySelector('[data-ttab="combat"]').click());
    await nap(1200);
    ok('в свой ход у игрока есть «Закончить ход»', (await vis('.tb-ct-nav [data-tcnext]')) === 1);
    ok('кампания та же', !!cid);
    ok('ошибок страниц нет', !errs.length, errs.join('\n'));
  } catch (e) {
    ok('прогон без сбоя', false, e.stack);
  } finally {
    await Promise.all(apps.map(a => a.close().catch(() => {})));
  }
  console.log(`net15: ${res.filter(Boolean).length} из ${res.length}`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
