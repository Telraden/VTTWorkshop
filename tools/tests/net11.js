// Переходы по сети, 26.12.2026: партия делится между обычной сценой и 3D-сценой. Три копии приложения: ведущий и два игрока.
// - игрок проходит лестницей сам, только стоя рядом; незапертой, не скрытой и не на паузе;
// - его экран переходит на новую сцену (3D включается само), другой игрок и ведущий остаются на прежней;
// - на своей сцене игрок ходит, открывает дверь и возвращается; куда ведет переход, игроку не сообщается;
// - туман сцены, где ведущего нет, считает ведущий; «Позвать всех» собирает партию.
// Запуск: node tools/tests/net11.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30998;
(async () => {
  const res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const wait = async (f, ms = 12000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await f().catch(() => false)) return true;
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const apps = await Promise.all(
    ['h', 'a', 'b'].map(k =>
      _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net11-' + k))]))
    )
  );
  try {
    const [h, a, b] = await Promise.all(apps.map(x => x.firstWindow()));
    for (const [w, k] of [[h, 'ведущий'], [a, 'Вася'], [b, 'Петя']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, a, b].map(w => w.waitForSelector('.home', { timeout: 40000 })));
    await h.evaluate(async port => {
      for (const [id, name] of [['c-hero', 'Герой'], ['c-elf', 'Эльф'], ['c-boss', 'Атаман']])
        await api.charSave({ id, name, system: 'gurps4', data: { total: 150 }, fields: {}, token: {}, netAccess: { mode: id === 'c-boss' ? 'hidden' : 'all', who: [] } }); // prettier-ignore
      await api.netHostStart({ port, pw: '1', name: 'Мастер' });
    }, PORT);
    await a.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    await b.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Петя' }), PORT);
    await a.evaluate(() => api.netPick('c-hero'));
    await b.evaluate(() => api.netPick('c-elf'));
    await h.evaluate(async () => {
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
      const D = VTT.Table._dbg(),
        T = VTT.Table.kit,
        s = D.sc,
        g = s.grid.size,
        t = (id, name, charId, x, y, o) => ({ id, name, charId, x: g * x, y: g * y, size: 1, ...o });
      Object.assign(s, { name: 'Таверна', faceVis: false, fog: false, w: g * 20, h: g * 12 });
      s.tokens.push(t('hero', 'Герой', 'c-hero', 2, 2), t('elf', 'Эльф', 'c-elf', 3, 8));
      s.links = [
        { id: 'up', x: g * 6.5, y: g * 2.5, k: 'stairs', name: 'Вниз', to: { sid: 'deep', id: 'dn' } },
        { id: 'sec', x: g * 2.5, y: g * 3.5, k: 'hatch', hidden: true, to: { sid: 'deep', id: 'dn' } },
      ];
      const d = { ...JSON.parse(JSON.stringify(s)), id: 'deep', name: 'Склеп', v3: true, fog: true };
      d.links = [{ id: 'dn', x: g * 3.5, y: g * 5.5, k: 'stairs', to: { sid: s.id, id: 'up' } }];
      d.tokens = [t('boss', 'Атаман', 'c-boss', 14, 5, { side: 'enemy' }), t('rat', 'Крыса', '', 7, 5, { side: 'enemy' })];
      d.walls = [
        { id: 'w1', x1: g * 10, y1: 0, x2: g * 10, y2: g * 5 },
        { id: 'dr', x1: g * 10, y1: g * 5, x2: g * 10, y2: g * 6, door: true },
        { id: 'w2', x1: g * 10, y1: g * 6, x2: g * 10, y2: g * 12 },
      ];
      D.store.scenes.push(d);
      const f = document.querySelector('.tb-first');
      if (f) f.remove();
      await T.need(['c-hero', 'c-elf']);
      T.draw();
      T.save();
    });
    await Promise.all([a, b].map(w => w.evaluate(() => VTT.go('table'))));
    const see = w => w.evaluate(() => { const { sc } = VTT.Table._dbg(); return sc.name + ':' + sc.tokens.map(t => t.id).sort().join(); }); // prettier-ignore
    const is = (w, v, ms) => wait(async () => (await see(w)) === v, ms);
    ok(
      'оба игрока видят таверну',
      (await is(a, 'Таверна:elf,hero', 20000)) && (await is(b, 'Таверна:elf,hero')),
      await see(a).catch(String)
    );
    const L = await a.evaluate(() => VTT.Table._dbg().sc.links);
    ok('скрытого люка у игрока нет, и куда ведет лестница, не сказано', L.length === 1 && L[0].id === 'up' && !L[0].to, JSON.stringify(L));
    const pinA = id => a.click(`.tb-links [data-tlink="${id}"]`, { timeout: 8000 });
    await pinA('up');
    await a.waitForTimeout(900);
    ok('издалека лестница не пускает', (await see(a)) === 'Таверна:elf,hero');
    // просьба в обход проверки у игрока: решает ведущий
    await a.evaluate(() => api.netZone({ id: 'link:up', sid: VTT.Table._dbg().sc.id }));
    await a.waitForTimeout(900);
    ok('и просьба в обход экрана тоже', (await see(a)) === 'Таверна:elf,hero');
    const hset = (f, x) => h.evaluate(([f, x]) => { const T = VTT.Table.kit; new Function('D', 'x', f)(VTT.Table._dbg(), x); T.draw(); T.save(); }, [f, x]); // prettier-ignore
    await hset(
      "const t = D.sc.tokens.find(q => q.id === 'hero'), g = D.sc.grid.size; t.x = g * 5; t.y = g * 2; D.sc.links[0].locked = true;"
    );
    await wait(() => a.evaluate(() => VTT.Table._dbg().sc.links[0].locked));
    await pinA('up');
    await a.waitForTimeout(900);
    ok('запертая не пускает', (await see(a)) === 'Таверна:elf,hero');
    await hset('delete D.sc.links[0].locked;');
    await wait(() => a.evaluate(() => !VTT.Table._dbg().sc.links[0].locked && VTT.Table._dbg().sc.tokens.find(t => t.id === 'hero').x > 300)); // prettier-ignore
    await pinA('up');
    ok('Вася в склепе: видит себя и крысу, Атамана за дверью нет', await is(a, 'Склеп:hero,rat', 15000), await see(a));
    ok('3D у Васи включилось само', await wait(() => a.evaluate(() => !!document.querySelector('.m3d-cv'))));
    ok('Петя и ведущий в таверне, без 3D', (await is(b, 'Таверна:elf')) && (await see(h)) === 'Таверна:elf' && (await b.evaluate(() => !document.querySelector('.m3d-cv')))); // prettier-ignore
    ok('листа Атамана у Васи нет', !(await a.evaluate(() => JSON.stringify(VTT.Table._dbg().sc).includes('Атаман'))));
    const near = await a.evaluate(() => { const { sc } = VTT.Table._dbg(), t = sc.tokens.find(q => q.id === 'hero'), g = sc.grid.size; return [t.x / g, t.y / g]; }); // prettier-ignore
    ok('герой стоит рядом с выходом', Math.abs(near[0] - 3) + Math.abs(near[1] - 5) === 1, near.join());
    await a.waitForTimeout(800);
    await a.screenshot({ path: path.join(__dirname, 'out', 'net11-3d.png') });
    // ход и дверь там, где ведущего нет
    await a.evaluate(() => { const { sc } = VTT.Table._dbg(), g = sc.grid.size; return api.netPatch({ tokenId: 'hero', sid: sc.id, f: { x: g * 9, y: g * 5 } }); }); // prettier-ignore
    const pos = w => w.evaluate(() => { const s = VTT.Table._dbg().store.scenes.find(q => q.id === 'deep'), t = s.tokens.find(q => q.id === 'hero'); return t.x / s.grid.size; }); // prettier-ignore
    ok('ход Васи дошел до ведущего', await wait(async () => (await pos(h)) === 9), await pos(h).catch(String));
    await a.evaluate(() => api.netZone({ id: 'door:dr', sid: 'deep' }));
    ok('Вася открыл дверь: Атаман виден', await is(a, 'Склеп:boss,hero,rat'), await see(a));
    ok('у Пети ничего не поменялось', (await see(b)) === 'Таверна:elf');
    // ведущий смотрит другую сцену: игроки остаются у своих токенов
    await h.evaluate(() => VTT.Table.kit.goScene(VTT.Table._dbg().store.scenes.find(s => s.id === 'deep')));
    await h.waitForTimeout(1500);
    ok('ведущий заглянул в склеп: Петя остался в таверне', (await see(b)) === 'Таверна:elf' && (await see(a)) === 'Склеп:boss,hero,rat', await see(b)); // prettier-ignore
    ok('у ведущего склеп сам встал в 3D', await wait(() => h.evaluate(() => !!document.querySelector('.m3d-cv'))));
    // обратно
    await hset("const s = D.sc, t = s.tokens.find(q => q.id === 'hero'), g = s.grid.size; t.x = g * 4; t.y = g * 5;");
    await wait(async () => (await a.evaluate(() => VTT.Table._dbg().sc.tokens.find(t => t.id === 'hero').x / VTT.Table._dbg().sc.grid.size)) === 4); // prettier-ignore
    await a.waitForTimeout(700);
    await a.evaluate(() => VTT.Table.kit.links.use('dn'));
    ok('Вася вернулся в таверну к Пете, 3D у него выключилось', (await is(a, 'Таверна:elf,hero')) && (await wait(() => a.evaluate(() => !document.querySelector('.m3d-cv'))))); // prettier-ignore
    ok('Петя видит вернувшегося', await is(b, 'Таверна:elf,hero'), await see(b));
    // позвать всех на сцену ведущего
    await h.evaluate(() => {
      const S = VTT.Table._dbg().store;
      S.plPull = Date.now() + 1;
      VTT.Table.kit.save();
    });
    ok('«Позвать всех»: оба в склепе', await wait(async () => /^Склеп/.test(await see(a)) && /^Склеп/.test(await see(b))), await see(b));
    ok('ошибок на страницах нет', !errs.length, errs.slice(0, 4).join(' | '));
  } catch (e) {
    ok('проверка дошла до конца', false, e.stack);
  }
  await Promise.all(apps.map(q => q.close().catch(() => null)));
  console.log(`${res.filter(Boolean).length}/${res.length}`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
