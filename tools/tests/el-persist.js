// el-persist: сохранность стола (замечания автора 13.12.2026: «если я даже закончил игру, стол должен ровно в том же
// состоянии остаться: календарь, токены и т. д.», «смена вкладок не должна влиять, как и закрытие вкладки»).
// Electron, данные во временной папке. Стол кампании заполняется всем, что хранит сцена: карта, сетка гексов со сдвигом
// и привязкой, токены (место, поворот, полоски, состояния), стены и дверь, свет, рисунок, туман вручную, разведанное,
// погода, бой с очередью и ходом; календарь кампании и панель бросков. Затем каждый путь, и перед каждым — правка
// «в последний миг» (без ожидания сохранения): уход со стола и возврат, другая вкладка и обратно, закрытие вкладки
// стола и новая, стол без кампании и обратно, «Закончить игру», закрытие приложения и запуск, вторая сцена и назад.
// После каждого пути состояние сверяется поэлементно с ожидаемым. Счетчик записей (dbg:io): правка токена — одна
// запись сцены, без перезаписи остальных сцен и оглавления.
// Запуск: node tools/tests/el-persist.js [папка сборки]
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const { elLaunch } = require('./el-launch');
const PORT = 30998;
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 400));
};
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-persist-'));
  const errs = [];
  const launch = async () => {
    const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
    const p = await app.firstWindow();
    // окна подтверждения под автоматикой — confirm (askOk): принять
    p.on('dialog', d => d.accept());
    p.on('pageerror', e => errs.push(e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
    await p.waitForFunction(() => window.VTT && VTT.state && VTT.state.view && document.querySelector('#view, main'), null, {
      timeout: 30000,
    });
    await p.waitForTimeout(1500);
    await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
    return [app, p];
  };
  let [app, p] = await launch();
  const W = ms => p.waitForTimeout(ms);
  // кампания и календарь
  const camp = await p.evaluate(async () => {
    const L = VTT.Lore;
    await L.ensure();
    const B = L.newCampaign('Проверка сохранности', 'gurps4');
    L.save();
    await L.flush();
    await api.kvSet('cal:' + B.id, {
      y: 1201,
      m: 3,
      d: 14,
      h: 9,
      min: 30,
      log: [],
      stamp: Date.now(),
      events: [{ d: 15, m: 3, text: 'Ярмарка' }],
    });
    await api.kvSet('hotbar', { slots: [{ k: 'roll', f: '3d6', name: 'Проверка' }] });
    return B.id;
  });
  const openTable = async (c = camp) => {
    await p.evaluate(async c => (await VTT.go('table', c === null ? {} : { tableCamp: c }), VTT.Table.openAll && VTT.Table.openAll()), c);
    await W(1200);
  };
  await openTable();
  // заполнить сцену
  await p.evaluate(async () => {
    const D = VTT.Table._dbg(),
      sc = D.sc,
      K = VTT.Table.kit;
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 400;
    const x = c.getContext('2d');
    for (let i = 0; i < 40; i++) ((x.fillStyle = `hsl(${i * 9},50%,40%)`), x.fillRect((i * 37) % 600, (i * 53) % 400, 60, 60));
    sc.map = c.toDataURL('image/png');
    sc.w = 1400;
    sc.h = 1000;
    sc.name = 'Сцена проверки';
    Object.assign(sc.grid, { type: 'hex', size: 70, ox: 12, oy: 7, snap: 'both' });
    sc.tokens.push(
      { id: 'pt1', name: 'Рыцарь', x: 140, y: 210, size: 1, face: 90, hp: { v: 7, max: 12 }, conds: [{ id: 'stun' }], hidden: false },
      { id: 'pt2', name: 'Орк', x: 420, y: 280, size: 1, face: 180, hp: { v: 3, max: 10 }, hidden: true },
      { id: 'pt3', name: 'Маг', x: 700, y: 350, size: 2, face: 0 }
    );
    sc.walls.push({ id: 'w1', x1: 0, y1: 0, x2: 700, y2: 0 }, { id: 'd1', x1: 700, y1: 0, x2: 770, y2: 0, door: true, open: false });
    sc.lights.push({ id: 'l1', x: 300, y: 300, bright: 4, dim: 8, color: '#ffcc88' });
    sc.drawings.push({
      id: 'dr1',
      type: 'line',
      pts: [
        [10, 10],
        [200, 200],
      ],
      color: '#33aaff',
    });
    sc.fogMask = c.toDataURL('image/png');
    sc.explored = c.toDataURL('image/png');
    sc.weather = { kind: 'rain', power: 2 };
    sc.darkness = 0.35;
    sc.combat = {
      on: true,
      round: 3,
      mode: 'pass',
      list: [
        { id: 'pt1', init: 14 },
        { id: 'pt2', init: 9 },
      ],
      active: 'pt2',
    };
    K.save(true);
  });
  await W(1500);
  // поля, которые стол дописывает сам при открытии (данные модулей токена, пустые состояния), — один раз до сверки
  await openTable(null);
  await W(800);
  // ожидаемое — что лежит на диске (карта и картинки уже файлами)
  const snap = () =>
    p.evaluate(async c => {
      const st = await VTT.Parts.load('table', 'scenes'),
        sc = st.scenes.find(s => s.id === st.active) || {},
        drop = new Set(['explored', 'expTok', 'tv']);
      const clean = o => JSON.parse(JSON.stringify(o, (k, v) => (k.startsWith('_') || drop.has(k) ? undefined : v)));
      const cal = await api.kvGet('cal:' + c, null);
      return {
        camp: st.camp,
        active: sc.name,
        scenes: st.scenes.map(s => s.name).sort(),
        scene: clean(sc),
        explored: !!sc.explored,
        cal: cal && [cal.y, cal.m, cal.d, cal.h, cal.min, (cal.events || []).length],
        hotbar: await api.kvGet('hotbar', null),
      };
    }, camp);
  const mem = () =>
    p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      return {
        camp: D.ts.store.camp,
        name: sc.name,
        pt1: sc.tokens.find(t => t.id === 'pt1'),
        map: String(sc.map || '').slice(0, 11),
        n: sc.tokens.length,
      };
    });
  let want = await snap();
  ok(
    'заполнено: карта файлом, 3 токена, стены, свет, бой, календарь',
    /^vttimg:/.test(want.scene.map) && want.scene.tokens.length === 3 && want.cal[0] === 1201,
    JSON.stringify(want.scene.grid)
  );
  // потеря или изменение — ошибка; новое поле, дописанное столом (данные модулей токена, пустой список), — нет
  const diff = (a, b, pre = '') => {
    if (JSON.stringify(a) === JSON.stringify(b) || a === undefined) return [];
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object')
      return [pre + ': ' + String(JSON.stringify(a)).slice(0, 80) + ' → ' + String(JSON.stringify(b)).slice(0, 80)];
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], pre ? pre + '.' + k : k));
  };
  // правка «в последний миг»: токен сдвинут и повернут, сохранение без ожидания
  let step = 0;
  const lastEdit = () =>
    p.evaluate(n => {
      const D = VTT.Table._dbg(),
        t = D.sc.tokens.find(x => x.id === 'pt1');
      t.x = 140 + n * 70;
      t.face = (n * 60) % 360;
      t.hp.v = 12 - (n % 6);
      VTT.Table.kit.save();
      return { x: t.x, face: t.face, hp: t.hp.v };
    }, ++step);
  const expectEdit = e => {
    const t = want.scene.tokens.find(x => x.id === 'pt1');
    Object.assign(t, { x: e.x, face: e.face });
    t.hp.v = e.hp;
  };
  const check = async (name, reopen = true) => {
    if (reopen) await openTable(null);
    await W(800);
    const m = await mem(),
      got = await snap(),
      d = diff(want, got);
    ok(name + ': на диске все как было', !d.length, d.slice(0, 4).join(' | '));
    const t = want.scene.tokens.find(x => x.id === 'pt1');
    ok(
      name + ': стол открыт на той же сцене кампании, токен на месте',
      m.camp === camp &&
        m.name === want.active &&
        m.n === 3 &&
        m.pt1 &&
        m.pt1.x === t.x &&
        m.pt1.face === t.face &&
        m.map === 'vttimg://i/',
      JSON.stringify(m).slice(0, 200)
    );
  };
  // 1) уход со стола и возврат (сразу после правки)
  expectEdit(await lastEdit());
  await p.evaluate(() => VTT.go('home'));
  await W(300);
  await check('уход со стола и возврат');
  // 2) другая вкладка и обратно
  expectEdit(await lastEdit());
  const tabT = await p.evaluate(() => VTT.Tabs.active());
  await p.evaluate(() => VTT.Tabs.open({ view: 'home' }));
  await W(500);
  await p.evaluate(id => VTT.Tabs.show(id), tabT);
  await W(1200);
  await check('другая вкладка и обратно', false);
  // 3) закрытие вкладки стола и новый стол
  expectEdit(await lastEdit());
  await p.evaluate(() => VTT.Tabs.close(VTT.Tabs.active()));
  await W(800);
  await check('закрытие вкладки стола');
  // 4) стол без кампании и обратно (возврат без указания кампании — та же кампания)
  expectEdit(await lastEdit());
  await openTable('');
  await W(400);
  await openTable(camp);
  await check('стол без кампании и обратно', false);
  // 5) вторая сцена и назад
  expectEdit(await lastEdit());
  const sid2 = await p.evaluate(async () => {
    const D = VTT.Table._dbg(),
      cur = D.sc.id;
    const id = await VTT.Table.sceneAdd('Вторая сцена', { camp: D.ts.store.camp });
    return { id, cur };
  });
  await openTable();
  want.scenes = [...want.scenes, 'Вторая сцена'].sort();
  await check('сцена добавлена в другом месте: стол ее видит, своя не тронута', false);
  // 5б) другое окно (второе окно ведущего, правка из сети при закрытом столе) дописало сцену прямо на диск, пока стол
  // открыт здесь: следующее сохранение стола не должно выкинуть ее из оглавления
  // у каждой кампании свое хранилище (table-store.js): другое окно пишет в хранилище кампании
  await p.evaluate(async () => {
    const R = await api.kvGet('tables', null),
      K = 'table-c-' + (R.camp || 'none'),
      ix = await api.kvGet(K, null),
      sc = {
        id: 'other1',
        name: 'Сцена из другого окна',
        camp: R.camp,
        w: 700,
        h: 700,
        tokens: [],
        walls: [],
        lights: [],
        drawings: [],
        grid: { size: 70, type: 'square' },
      };
    await api.kvSet(K + '-other1', sc);
    await api.kvSet(K, { ...ix, parts: [...ix.parts, 'other1'] });
  });
  expectEdit(await lastEdit());
  await W(1200);
  want.scenes = [...want.scenes, 'Сцена из другого окна'].sort();
  await check('сцена, записанная другим окном, после сохранения стола осталась', false);
  // 6) «Закончить игру»: ведущий запускает игру и заканчивает
  await p.evaluate(([port, c]) => api.netHostStart({ port, pw: '', name: 'Мастер', campId: c }), [PORT, camp]);
  await W(800);
  expectEdit(await lastEdit());
  await p.evaluate(() => VTT.go('net'));
  await W(2000);
  const stop = await p.$('[data-net="stop"]');
  if (stop) {
    await p.click('[data-net="stop"]');
    await W(600);
    const yes = await p.$('[data-ask="1"]');
    if (yes) await yes.click();
    else await p.keyboard.press('Enter');
    await W(1500);
    await p.keyboard.press('Escape');
    await W(300);
  } else await p.evaluate(() => api.netHostStop());
  const hs = await p.evaluate(() => api.netStatus());
  ok(
    '«Закончить игру» нажата',
    !!stop && !hs.host.on,
    JSON.stringify({ stop: !!stop, on: hs.host.on, view: await p.evaluate(() => VTT.state.view) })
  );
  await check('«Закончить игру»');
  // 7) закрытие приложения сразу после правки и запуск; заготовка врага кампании (свои у каждой кампании) тоже остается
  await p.evaluate(async () => {
    const T = VTT.Table._dbg().ts;
    T.mooks = [...(T.mooks || []), { id: 'mk-persist', name: 'Заготовка проверки', tok: { name: 'Заготовка проверки' } }];
    await VTT.TableStore.mooksSet(T.store.camp || '', T.mooks);
  });
  expectEdit(await lastEdit());
  await app.close();
  [app, p] = await launch();
  await openTable(null);
  await check('закрытие приложения и запуск (стол без указания кампании)', false);
  await W(800);
  const mk = await p.evaluate(async () => {
    const T = VTT.Table._dbg().ts;
    return {
      ts: (T.mooks || []).map(m => m.id),
      disk: (await VTT.TableStore.mooksGet(T.store.camp || '')).map(m => m.id),
      none: (await VTT.TableStore.mooksGet('')).map(m => m.id),
    };
  });
  ok(
    'заготовка врага кампании после перезапуска на месте и только в своей кампании',
    mk.ts.includes('mk-persist') && mk.disk.includes('mk-persist') && !mk.none.includes('mk-persist'),
    JSON.stringify(mk)
  );
  // 8) счетчик записей: правка одного токена — одна запись сцены, без оглавления и других сцен
  await W(1000);
  await p.evaluate(() => api.dbgIo(true));
  expectEdit(await lastEdit());
  await W(1500);
  const io = await p.evaluate(() => api.dbgIo(true));
  const tw = Object.entries(io.by).filter(([k]) => /^w:store-table/.test(k));
  ok(
    'правка токена: одна запись сцены, оглавление и другие сцены не переписаны',
    tw.length === 1 &&
      tw[0][1] === 1 &&
      /^w:store-table-c-[^.]+-[^.]+\.json$/.test(tw[0][0]) &&
      !/^w:store-table-c-[^-.]+\.json$/.test(tw[0][0]),
    JSON.stringify(io.by)
  );
  await p.evaluate(() => VTT.Table.kit.save(true));
  await W(800);
  const io2 = await p.evaluate(() => api.dbgIo(true));
  ok('сохранение без изменений ничего не пишет', !Object.keys(io2.by).some(k => /^w:store-table/.test(k)), JSON.stringify(io2.by));
  await check('итог', false);
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await app.close();
  const good = res.filter(Boolean).length;
  console.log(`el-persist: ${good} из ${res.length}`);
  process.exit(good === res.length ? 0 : 1);
})();
