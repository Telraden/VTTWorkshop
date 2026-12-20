// tcs1: столы кампаний — у каждой кампании свое хранилище сцен (table-store.js, решение автора 14.12.2026).
// Перенос прежнего общего «table» (две кампании и сцены без кампании) → table-c-<кампания>: раскладка, пометка movedAt,
// прежнее хранилище остается; повторный запуск и возврат старого «table» из копии ничего не дублируют; у кампании свои
// последняя сцена и «Занавес»; правка токена пишет одну сцену; «Взять из другой кампании» (table-copy.js) копирует сцену
// с токенами, стенами и светом новой сценой, оригинал не меняется; игроку кнопки нет.
// Запуск (нужен сервер на 8765): node tools/tests/tcs1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text()) && errs.push('CE ' + m.text()));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 400)));
  };
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  // прежний вид: одно хранилище «table», сцены частями; две кампании (книги лора) и сцены без кампании
  const C = await p.evaluate(async () => {
    const L = VTT.Lore;
    await L.ensure();
    const A = L.newCampaign('Кампания А'),
      B = L.newCampaign('Кампания Б');
    L.save();
    await L.flush();
    const sc = (id, name, camp, more = {}) => ({
      id,
      name,
      ...(camp ? { camp } : {}),
      grid: { size: 70 },
      tokens: [],
      walls: [],
      drawings: [],
      lights: [],
      combat: { on: false, round: 1, list: [], active: null },
      ...more,
    });
    const S = [
      sc('sA1', 'А: таверна', A.id),
      sc('sA2', 'А: лес', A.id),
      sc('sB1', 'Б: крепость', B.id, {
        map: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        tokens: [{ id: 't1', name: 'Страж', x: 70, y: 70, size: 1 }],
        walls: [
          { x1: 0, y1: 0, x2: 140, y2: 0 },
          { x1: 0, y1: 0, x2: 0, y2: 140, door: 1, id: 'd1' },
        ],
        lights: [{ id: 'l1', x: 35, y: 35, dim: 4, bright: 2 }],
      }),
      sc('sN1', 'Без кампании: арена', ''),
    ];
    for (const s of S) await api.kvSet('table-' + s.id, s);
    await api.kvSet('tableMooks', [{ id: 'm1', name: 'Гнолл', tok: { name: 'Гнолл', hp: { v: 10, max: 10 } } }]);
    await api.kvSet('table', { active: 'sA2', camp: A.id, curtain: { on: true }, dirs: { scenes: { f: [] } }, parts: S.map(s => s.id) });
    return { A: A.id, B: B.id };
  });
  await p.reload();
  await W(1200);
  // перенос — при первом чтении стола
  // стол — ленивый модуль (20.12.2026): до первого открытия его нет, перенос делает хранилище столов
  await p.evaluate(() => (VTT.Table && VTT.Table.flush ? VTT.Table.flush() : Promise.resolve()).then(() => VTT.TableStore.migrate()));
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const m = await p.evaluate(async C => {
    const g = k => api.kvGet(k, null);
    const R = await g('tables'),
      a = await g('table-c-' + C.A),
      bb = await g('table-c-' + C.B),
      nn = await g('table-c-none'),
      old = await g('table');
    return {
      camps: R && R.camps.slice().sort(),
      shared: R && R.shared,
      a: a && a.parts,
      aAct: a && a.active,
      aCur: a && a.curtain,
      b: bb && bb.parts,
      n: nn && nn.parts,
      moved: !!(old && old.movedAt),
      oldParts: old && old.parts.length,
      oldPart: !!(await g('table-sA1')),
      sceneB: await g('table-c-' + C.B + '-sB1'),
    };
  }, C);
  ok(
    'перенос: сцены разложены по кампаниям и «без кампании»',
    JSON.stringify(m.a) === '["sA1","sA2"]' && JSON.stringify(m.b) === '["sB1"]' && JSON.stringify(m.n) === '["sN1"]',
    JSON.stringify(m)
  );
  ok('перенос: список кампаний и общие поля (папки) в «tables»', m.camps && m.camps.length === 3 && m.shared && m.shared.dirs);
  ok('перенос: открытая кампания помнит свою сцену и «Занавес»', m.aAct === 'sA2' && m.aCur && m.aCur.on);
  ok(
    'перенос: сцена со стенами, светом и токеном целиком',
    m.sceneB && m.sceneB.tokens.length === 1 && m.sceneB.walls.length === 2 && m.sceneB.lights.length === 1
  );
  ok('прежнее хранилище осталось резервом с пометкой movedAt', m.moved && m.oldParts === 4 && m.oldPart);
  const st = await p.evaluate(() => {
    const s = VTT.Table.now();
    return { camp: s.store.camp, sc: s.sc && s.sc.id, list: s.store.scenes.filter(x => (x.camp || '') === s.store.camp).map(x => x.id) };
  });
  ok('стол открылся в кампании А на сцене «лес»', st.camp === C.A && st.sc === 'sA2', JSON.stringify(st));
  // повторный запуск и возврат старого «table» из резервной копии (без пометки): сцены не удваиваются
  const again = await p.evaluate(async () => [await VTT.TableStore.migrate(), (await api.kvGet('tables')).camps.length]);
  ok('повторный перенос ничего не делает', again[0] === null && again[1] === 3, JSON.stringify(again));
  // заготовки врагов: копией в каждую кампанию и «без кампании», общий список — резерв
  const mk = await p.evaluate(async C => {
    await VTT.TableStore.mooksMigrate();
    const g = k => api.kvGet(k, null);
    return {
      a: await g('tableMooks-c-' + C.A),
      b: await g('tableMooks-c-' + C.B),
      n: await g('tableMooks-c-none'),
      old: await g('tableMooks'),
      mark: !!(await g('tables')).mooksMovedAt,
    };
  }, C);
  ok(
    'заготовки: копией в каждую кампанию и «без кампании», общий список остался, пометка mooksMovedAt',
    [mk.a, mk.b, mk.n].every(L => L && L.length === 1 && L[0].name === 'Гнолл') && mk.old && mk.old.length === 1 && mk.mark,
    JSON.stringify(mk)
  );
  // своя заготовка у Б; повторный перенос (и общий список из копии) ничего не задваивает
  const mk2 = await p.evaluate(async C => {
    await api.kvSet('tableMooks-c-' + C.B, [...(await api.kvGet('tableMooks-c-' + C.B)), { id: 'mb', name: 'Огр', tok: { name: 'Огр' } }]);
    await api.kvSet('tableMooks', [
      { id: 'm1', name: 'Гнолл', tok: {} },
      { id: 'm9', name: 'Из копии', tok: {} },
    ]);
    await VTT.TableStore.mooksMigrate();
    return [(await api.kvGet('tableMooks-c-' + C.A)).length, (await api.kvGet('tableMooks-c-' + C.B)).length];
  }, C);
  ok('заготовки: повторный перенос и возврат общего списка не задваивают', mk2[0] === 1 && mk2[1] === 2, JSON.stringify(mk2));
  await p.evaluate(async () => {
    const o = await api.kvGet('table');
    delete o.movedAt;
    await api.kvSet('table', o);
  });
  await p.reload();
  await W(1200);
  const cnt = await p.evaluate(async () => {
    const S = await VTT.Parts.load('table', 'scenes');
    return [S.scenes.length, new Set(S.scenes.map(s => s.id)).size, !!(await api.kvGet('table')).movedAt];
  });
  ok('старое «table» из копии: снова перенесено, без дублей', cnt[0] === 4 && cnt[1] === 4 && cnt[2], JSON.stringify(cnt));

  // у кампании своя последняя сцена: А → «таверна», в Б и обратно — снова «таверна»
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  // вкладка «Сцены» открыта (как «Играть» → «Сцены»)
  const scTab = () =>
    p.evaluate(() => {
      const b = document.querySelector('[data-ttab="scenes"]');
      if (b && !(b.classList.contains('on') && !document.querySelector('.tb.no-r'))) b.click();
    });
  const sw = async id =>
    p.evaluate(id => {
      const s = document.querySelector('[data-tcamp]');
      s.value = id;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }, id);
  await scTab();
  await W(400);
  await p.click('[data-tscene="sA1"]');
  await W(500);
  await sw(C.B);
  await W(800);
  const inB = await p.evaluate(() => VTT.Table.now().sc.id);
  await sw(C.A);
  await W(800);
  const backA = await p.evaluate(() => VTT.Table.now().sc.id);
  ok('кампания Б открывается на своей сцене, А — снова на «таверне»', inB === 'sB1' && backA === 'sA1', inB + ' ' + backA);
  await sw(C.B);
  await W(900);
  const mB = await p.evaluate(() =>
    VTT.Table._dbg()
      .ts.mooks.map(m => m.name)
      .join(',')
  );
  await sw(C.A);
  await W(900);
  const mA = await p.evaluate(() =>
    VTT.Table._dbg()
      .ts.mooks.map(m => m.name)
      .join(',')
  );
  ok('на столе заготовки открытой кампании: в Б — две, в А — одна', mB === 'Гнолл,Огр' && mA === 'Гнолл', mB + ' / ' + mA);
  ok('шапка стола: название кампании', /Кампания А/.test(await p.textContent('#crumbs')), await p.textContent('#crumbs'));
  // правка токена — одна запись сцены
  await p.evaluate(() => VTT.Table.flush());
  const io = await p.evaluate(async () => {
    // запись части сцены идет через kv:parts (17.12.2026): ключ части — хранилище и id сцены
    const keys = [],
      was = api.kvSet,
      wasP = api.kvParts;
    api.kvSet = async (k, v) => (keys.push(k), was.call(api, k, v));
    api.kvParts = async (k, o) => (keys.push(...Object.keys((o && o.put) || {}).map(id => k + '-' + id)), wasP.call(api, k, o));
    const T = VTT.Table.now();
    T.sc.tokens.push({ id: 'tx', name: 'Новый', x: 140, y: 140, size: 1 });
    VTT.Table.kit.save(true);
    await new Promise(r => setTimeout(r, 400));
    await VTT.Table.flush();
    api.kvSet = was;
    api.kvParts = wasP;
    return keys;
  });
  ok(
    'новый токен — одна запись: часть своей сцены в хранилище кампании',
    io.length === 1 && io[0] === 'table-c-' + C.A + '-sA1',
    io.join(',')
  );

  // «Взять из другой кампании»
  await scTab();
  await W(300);
  ok('кнопка «Взять из другой кампании» у ведущего', await p.isVisible('[data-tscopy]'));
  await p.click('[data-tscopy]');
  await p.waitForSelector('.tcp .tcp-row', { timeout: 4000 }).catch(() => null);
  await p.selectOption('.tcp [data-tcpc]', C.B);
  await W(400);
  const rows = await p.$$eval('.tcp .tcp-row:not(.tcp-mrow)', l =>
    l.map(x => [x.querySelector('b').textContent, !!x.querySelector('img.tcp-th')])
  );
  ok(
    'окно: сцены выбранной кампании с превью карты',
    rows.length === 1 && rows[0][0] === 'Б: крепость' && rows[0][1],
    JSON.stringify(rows)
  );
  await p.check('.tcp .tcp-row input');
  const mrows = await p.$$eval('.tcp .tcp-mk .tcp-mrow b', l => l.map(x => x.textContent));
  ok('окно: блок «Заготовки врагов» выбранной кампании', mrows.join(',') === 'Гнолл,Огр', mrows.join(','));
  await p.check('.tcp .tcp-mk .tcp-mrow:nth-child(2) input');
  await p.click('.tcp [data-tcpgo="1"]');
  await W(1200);
  const cp = await p.evaluate(async C => {
    const T = VTT.Table.now(),
      L = T.store.scenes.filter(s => s.camp === C.A),
      c = L.find(s => s.name === 'Б: крепость'),
      a = await api.kvGet('table-c-' + C.A),
      src = await api.kvGet('table-c-' + C.B + '-sB1');
    return {
      n: L.length,
      id: c && c.id,
      tok: c && c.tokens.length,
      walls: c && c.walls.length,
      lights: c && c.lights.length,
      map: c && c.map === src.map,
      onDisk: c && a.parts.includes(c.id) && !!(await api.kvGet('table-c-' + C.A + '-' + c.id)),
      srcSame: src.camp === C.B && src.tokens.length === 1,
      srcParts: (await api.kvGet('table-c-' + C.B)).parts,
    };
  }, C);
  ok(
    'копия: новая сцена в А с новым id, токены, стены, свет и карта на месте, на диске',
    cp.n === 3 && cp.id && cp.id !== 'sB1' && cp.tok === 1 && cp.walls === 2 && cp.lights === 1 && cp.map && cp.onDisk,
    JSON.stringify(cp)
  );
  ok('оригинал в Б не тронут и не перенесен', cp.srcSame && JSON.stringify(cp.srcParts) === '["sB1"]', JSON.stringify(cp.srcParts));
  const cm = await p.evaluate(
    async C => ({
      a: (await api.kvGet('tableMooks-c-' + C.A)).map(m => m.id + ':' + m.name),
      b: (await api.kvGet('tableMooks-c-' + C.B)).map(m => m.id),
      ts: VTT.Table._dbg().ts.mooks.map(m => m.name),
    }),
    C
  );
  ok(
    'копия заготовки «Огр» в А с новым id, в Б без изменений, на столе видна',
    cm.a.length === 2 && /:Огр$/.test(cm.a[1]) && !cm.a[1].startsWith('mb:') && cm.b.join(',') === 'm1,mb' && cm.ts.includes('Огр'),
    JSON.stringify(cm)
  );
  // игрок (сетевая игра): кнопки нет
  const pl = await p.evaluate(() => {
    const T = VTT.Table.now().ts,
      was = T.player;
    T.player = true;
    const h = VTT.Table.kit.panel && (VTT.Table.kit.panel(), !!document.querySelector('[data-tscopy]'));
    T.player = was;
    VTT.Table.kit.panel();
    return h;
  });
  ok('у игрока кнопки нет', pl === false);
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\ntcs1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
