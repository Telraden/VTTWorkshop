// Сетевая игра, 26.12.2026: 3D у игрока и туман, который решает компьютер ведущего. Две копии приложения из исходников.
// - модели (.bin) читаются в Electron; фигурка персонажа видна игроку; у игрока своя камера, ведущему она не мешает;
// - на гексах ход фигурки в 3D доходит до ведущего и встает в центр гекса;
// - врага за стеной нет в данных игрока вовсе (ни токена, ни строки в бою), его факел светит без хозяина;
//   открылась дверь или персонаж вышел за угол — враг пришел; туман выключен — видны все.
// Запуск: node tools/tests/net10.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { elLaunch } = require('./el-launch.js');
const PORT = 30997;
(async () => {
  const ud = k => fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-net10-' + k)),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const wait = async (f, ms = 10000) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await f().catch(() => false)) return true;
      await new Promise(r => setTimeout(r, 150));
    }
    return false;
  };
  const [host, pl] = await Promise.all(
    ['h-', 'p-'].map(k => _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud(k)])))
  );
  try {
    const h = await host.firstWindow(),
      p = await pl.firstWindow();
    for (const [w, k] of [[h, 'ведущий'], [p, 'игрок']]) w.on('pageerror', e => errs.push(k + ': ' + e.message)); // prettier-ignore
    await Promise.all([h, p].map(w => w.waitForSelector('.home', { timeout: 30000 })));
    await h.evaluate(async () => {
      const mk = (id, name) => api.charSave({ id, name, system: 'gurps4', data: { total: 150 }, fields: {}, token: { fig: id === 'n-hero' ? 'knight' : '' }, netAccess: { mode: id === 'n-hero' ? 'all' : 'hidden', who: [] } }); // prettier-ignore
      await mk('n-hero', 'Герой');
      await mk('n-boss', 'Атаман');
    });
    await h.evaluate(port => api.netHostStart({ port, pw: '1', name: 'Мастер' }), PORT);
    await p.evaluate(port => api.netConnect({ url: '127.0.0.1:' + port, pw: '1', name: 'Вася' }), PORT);
    await p.evaluate(() => api.netPick('n-hero'));
    await h.evaluate(async () => {
      VTT.go('table');
      await new Promise(r => setTimeout(r, 1500));
      const sc = VTT.Table._dbg().sc,
        T = VTT.Table.kit,
        g = sc.grid.size,
        at = (q, x, y) => Object.assign(q, { x: g * x, y: g * y, size: 1 });
      Object.assign(sc.grid, { type: 'hex' });
      // зрение GURPS по направлению взгляда здесь не проверяется
      sc.faceVis = false;
      sc.w = g * 24;
      sc.h = g * 14;
      sc.walls = [
        { id: 'w1', x1: g * 10, y1: 0, x2: g * 10, y2: g * 6 },
        { id: 'dr', x1: g * 10, y1: g * 6, x2: g * 10, y2: g * 8, door: true },
        { id: 'w2', x1: g * 10, y1: g * 8, x2: g * 10, y2: g * 14 },
      ];
      sc.obj3 = [{ id: 'o1', s: 'kits/nature/top/trees/01.webp', x: g * 3, y: g * 3, w: g * 3, h: g * 3, r: 0 }];
      sc.tokens.push(
        at({ id: 'hero', name: 'Герой', charId: 'n-hero' }, 4, 6),
        at({ id: 'near', name: 'Волк', side: 'enemy', fig: 'wolf', hp: { v: 5, max: 9 } }, 7, 4),
        at({ id: 'boss', name: 'Атаман', charId: 'n-boss', side: 'enemy' }, 16, 7),
        at({ id: 'far', name: 'Орк с факелом', side: 'enemy', light: { bright: 2, dim: 4 } }, 14, 3)
      );
      sc.combat = {
        on: true,
        round: 1,
        list: ['hero', 'near', 'boss', 'far'].map((tid, i) => ({ tid, init: 20 - i })),
        active: 'far',
        mode: 'init',
      };
      sc.fog = true;
      await T.need(['n-hero', 'n-boss']);
      const f = document.querySelector('.tb-first');
      if (f) f.remove();
      T.draw();
      T.save();
    });
    await p.evaluate(() => VTT.go('table'));
    const ids = () =>
      p.evaluate(() =>
        VTT.Table._dbg()
          .sc.tokens.map(t => t.id)
          .sort()
          .join()
      );
    ok('игроку пришли свой токен и видимый волк', await wait(async () => (await ids()) === 'hero,near', 15000), await ids().catch(String));
    const d1 = await p.evaluate(() => {
      const { sc, chars } = VTT.Table._dbg(),
        all = JSON.stringify(sc) + JSON.stringify(Object.values(chars));
      return {
        name: /Атаман|Орк с факелом/.test(all),
        lst: sc.combat.list.map(x => x.tid).join(),
        act: sc.combat.active,
        lamps: (sc.lights || []).length,
      };
    });
    ok('имен врагов за стеной нет в данных игрока, в бою их строк нет', !d1.name && d1.lst === 'hero,near' && !d1.act, JSON.stringify(d1));
    ok('факел невидимого врага остался светом', d1.lamps === 1);
    // ---------- 3D у игрока ----------
    const on3d = w =>
      w.evaluate(async () => {
        const { Map3DTable } = await import('./map-3d-table.js');
        window.__M = Map3DTable;
        document.querySelector('.tb-3d [data-m3d]').click();
      });
    await p.waitForSelector('.tb-3d [data-m3d]', { timeout: 15000 });
    await on3d(p);
    ok('у игрока 3D включилось, фигурка рыцаря и волк стоят моделями', await wait(() => p.evaluate(() => ['hero', 'near'].every(i => __M._st().P.at(i).body)), 20000)); // prettier-ignore
    ok('дерево стоит моделью (набор прочитан с диска)', await wait(() => p.evaluate(() => { let n = 0; __M._st().S.scene.traverse(o => { if (o.isInstancedMesh && Array.isArray(o.material) && o.count) n++; }); return n > 0; }))); // prettier-ignore
    ok('у ведущего 3D само не включилось', await h.evaluate(() => !document.querySelector('.m3d-cv')));
    const g = await p.evaluate(() => VTT.Table._dbg().sc.grid.size);
    const sp = (x, y, up = 0) => p.evaluate(([x, y, up]) => { const s = __M._st().S, r = s.el.getBoundingClientRect(), q = s.project(x, y, up); return [r.left + q[0], r.top + q[1]]; }, [x, y, up]); // prettier-ignore
    const v0 = await h.evaluate(() => ({ ...VTT.Table._dbg().view }));
    const pos = (w, id) => w.evaluate(id => { const t = VTT.Table._dbg().sc.tokens.find(q => q.id === id); return t && [t.x, t.y]; }, id); // prettier-ignore
    const a0 = await pos(h, 'hero');
    await p.evaluate(() => VTT.Table.kit.setTool('select'));
    const A = await sp(a0[0] + g / 2, a0[1] + g / 2, g * 0.3),
      B = await sp(a0[0] + g * 2.5, a0[1] + g * 2.5, g * 0.3);
    await p.mouse.move(...A);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(A[0] + ((B[0] - A[0]) * i) / 8, A[1] + ((B[1] - A[1]) * i) / 8);
    await p.mouse.up();
    ok(
      'ход фигурки в 3D дошел до ведущего',
      await wait(async () => (await pos(h, 'hero')).join() !== a0.join()),
      JSON.stringify([a0, await pos(h, 'hero')])
    );
    await p.waitForTimeout(1500);
    const hp = await pos(h, 'hero'),
      pp = await pos(p, 'hero'),
      snap = await h.evaluate(() => { const t = VTT.Table._dbg().sc.tokens.find(q => q.id === 'hero'); return VTT.Table.kit.snap ? VTT.Table.kit.snap(t.x, t.y, t) : null; }); // prettier-ignore
    ok('место у обоих одно, центр гекса', Math.hypot(hp[0] - pp[0], hp[1] - pp[1]) < 1 && Math.abs(hp[0] - a0[0] - 2 * g) < g && Math.abs(hp[1] - a0[1] - 2 * g) < g, JSON.stringify([hp, pp, snap])); // prettier-ignore
    await p.evaluate(() => __M._st().S.v && document.querySelector('.tb-3d [data-m3="top"]').click());
    ok(
      'камера игрока вид ведущего не меняет',
      JSON.stringify(v0) === JSON.stringify(await h.evaluate(() => ({ ...VTT.Table._dbg().view })))
    );
    await p.screenshot({ path: path.join(__dirname, 'out', 'net10-player.png') });
    // ---------- дверь ----------
    const act = f => h.evaluate(f);
    await act(() => {
      const D = VTT.Table._dbg(), t = D.sc.tokens.find(q => q.id === 'hero'), g = D.sc.grid.size; // prettier-ignore
      Object.assign(t, { x: g * 6, y: g * 6.5 });
      D.sc.walls.find(w => w.id === 'dr').open = true;
      D.ts.dirtyVis = true;
      VTT.Table.kit.draw();
      VTT.Table.kit.save();
    });
    ok('дверь открыта: атаман за ней пришел игроку', await wait(async () => (await ids()) === 'boss,hero,near'), await ids());
    ok('в 3D он встал', await wait(() => p.evaluate(() => __M._st().P.ids().includes('boss'))));
    await act(() => {
      const D = VTT.Table._dbg();
      D.sc.walls.find(w => w.id === 'dr').open = false;
      D.ts.dirtyVis = true;
      VTT.Table.kit.draw();
      VTT.Table.kit.save();
    });
    ok('дверь закрыта: его снова нет', await wait(async () => (await ids()) === 'hero,near'), await ids());
    // вторая сцена: ведущий ушел, игроки остались на прежней
    await act(() => {
      const S = VTT.Table.now().store,
        a = S.scenes.find(s => s === VTT.Table.now().sc) || S.scenes[0];
      S.plScene = a.id;
      a.walls.find(w => w.id === 'dr').open = true;
      VTT.Table.kit.save();
    });
    ok('снова открыта', await wait(async () => (await ids()) === 'boss,hero,near'), await ids());
    await act(() => {
      const D = VTT.Table._dbg();
      D.sc.fog = false;
      D.ts.dirtyVis = true;
      VTT.Table.kit.draw();
      VTT.Table.kit.save();
    });
    ok('туман выключен: пришли все, света без хозяина нет', await wait(() => p.evaluate(() => { const { sc } = VTT.Table._dbg(); return sc.tokens.length === 4 && !(sc.lights || []).length; }))); // prettier-ignore
    // ---------- игрок сам выбирает фигурку ----------
    const hasFig = () => p.evaluate(() => !!VTT.TokCfg.open(VTT.Table._dbg().sc.tokens.find(t => t.id === 'hero'), 'look')); // prettier-ignore
    ok('без разрешения «Имя и картинка» выбор фигурки игроку не открывается', !(await hasFig()));
    await h.evaluate(() => api.netPerms('c:n-hero', { look: true }));
    ok('разрешение подействовало на открытом столе сразу', await wait(hasFig, 3000));
    await p.click('.tkc [data-tkfig="mage"]');
    ok(
      'фигурка, выбранная игроком, стоит в листе у ведущего и на его столе',
      await wait(() =>
        h.evaluate(async () => (await api.charLoad('n-hero')).token.fig === 'mage' && VTT.Table._dbg().chars['n-hero'].token.fig === 'mage')
      )
    );
    ok('и у самого игрока', await wait(() => p.evaluate(() => __M._st().P.at('hero').fig === 'mage')));
    ok('ошибок на страницах нет', !errs.length, errs.slice(0, 4).join(' | '));
  } catch (e) {
    ok('проверка дошла до конца', false, e.stack);
  }
  await Promise.all([host.close(), pl.close()].map(q => q.catch(() => null)));
  console.log(`${res.filter(Boolean).length}/${res.length}`);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
