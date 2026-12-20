// Ревизия 0.038c: исправления слабых мест. Два одинаковых контейнера D&D (у них один id библиотеки) — разное содержимое;
// старая ссылка на контейнер по id библиотеки переписывается; количество 0 — ноль, а не 1; импорт GCS с количеством 0
// и 0 очков; запись чата из сети (чужой HTML, неизвестная видимость) проверяется; выделение на столе после повторного
// открытия указывает на токен сцены. Запуск: node tools/tests/rvx1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const ok = (name, cond, info = '') => out.push({ name, ok: !!cond, info });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const V = window.VTT,
      Inv = V.Inv,
      res = {};
    // два рюкзака D&D: одинаковый id библиотеки, разные uid; веревка — в первом, факел — во втором
    const L = [
      { id: 'backpack', uid: 'u1', name: 'Backpack' },
      { id: 'backpack', uid: 'u2', name: 'Backpack' },
      { id: 'rope', uid: 'u3', name: 'Rope', inside: 'u1' },
      { id: 'torch', uid: 'u4', name: 'Torch', inside: 'u2' },
    ];
    res.kids1 = Inv.kids(L, L[0]).map(x => x.name);
    res.kids2 = Inv.kids(L, L[1]).map(x => x.name);
    res.parent2 = Inv.parent(L, L[3]) === L[1];
    // ссылка до 0.038c (по id библиотеки) — к первому такому контейнеру и переписывается на его метку
    const old = [
      { id: 'backpack', uid: 'u1', name: 'Backpack' },
      { id: 'rope', uid: 'u3', name: 'Rope', inside: 'backpack' },
    ];
    res.legacy = Inv.parent(old, old[1]) === old[0] && old[1].inside === 'u1';
    res.q = [Inv.qty({ qty: 0 }), Inv.qty({}), Inv.qty({ qty: '' }), Inv.qty({ qty: 3 })];
    // GCS: количество 0 и 0 очков сохраняются
    const S = await V.Sys.get('gurps4'),
      G = V.Sys.eng(S);
    await G.lib(S);
    const c = G.fromGCS(S, {
      version: 5,
      total_points: 0,
      profile: { name: 'НИП' },
      attributes: [],
      equipment: [{ id: 'e1', description: 'Arrow', quantity: 0, value: 2, weight: '0.1 lb' }],
    });
    res.gcsTotal = c.data.total;
    res.gcsQty = (c.data.equip.find(x => /Arrow/.test(x.name)) || {}).qty;
    // запись чата из сети: картинка и обработчик вырезаны, видимость неизвестная — «открыто», подпись игрока видна
    await V.Chat.add(
      {
        id: 'net-x1',
        net: 'Вася',
        who: 'Ведущий',
        kind: 'roll',
        vis: 'zz',
        total: 20,
        title: 'тест',
        parts: '<img src="https://example.invalid/x.png"><span class="die" onclick="alert(1)">6</span><b>жирно</b>',
      },
      true
    );
    const m = V.Chat.msgs.find(x => x.id === 'net-x1');
    res.chatVis = m && m.vis;
    res.chatParts = m && m.parts;
    V.Chat.toggle && V.Chat.toggle();
    await new Promise(r => setTimeout(r, 300));
    const li = document.querySelector('[data-chmsg="net-x1"]');
    res.chatShown = !!li;
    res.chatImg = !!(li && li.querySelector('img'));
    res.chatOn = !!(li && li.querySelector('[onclick]'));
    res.chatNet = !!(li && /игрок Вася/.test(li.textContent));
    V.Chat.toggle && V.Chat.toggle();
    return res;
  });
  ok('два рюкзака: у первого своя веревка', JSON.stringify(r.kids1) === '["Rope"]', JSON.stringify(r.kids1));
  ok('два рюкзака: у второго свой факел', JSON.stringify(r.kids2) === '["Torch"]', JSON.stringify(r.kids2));
  ok('факел лежит во втором рюкзаке', r.parent2);
  ok('старая ссылка на контейнер переписана', r.legacy);
  ok('количество: 0 → 0, пусто → 1', JSON.stringify(r.q) === '[0,1,1,3]', JSON.stringify(r.q));
  ok('GCS: 0 очков остаются 0', r.gcsTotal === 0, String(r.gcsTotal));
  ok('GCS: количество 0 остается 0', r.gcsQty === 0, String(r.gcsQty));
  ok('чат из сети: неизвестная видимость — открыто', r.chatVis === 'open', r.chatVis);
  ok('чат из сети: картинка и обработчик вырезаны', !/img|onclick/.test(r.chatParts || '') && /жирно/.test(r.chatParts || ''), r.chatParts);
  ok('чат из сети: запись нарисована без лишнего', r.chatShown && !r.chatImg && !r.chatOn, JSON.stringify(r));
  ok('чат из сети: видно, какой игрок прислал', r.chatNet);
  // стол: выделенный токен после ухода со стола и возврата — тот же токен сцены
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const t1 = await p.evaluate(async () => {
    const T = VTT.Table,
      D = T._dbg();
    if (!D.sc.tokens.length) await T.addExternal({ name: 'Проба' });
    return true;
  });
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(800);
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const D = VTT.Table._dbg();
    D.ts.sel = D.sc.tokens[0];
  });
  await p.evaluate(() => VTT.go('home'));
  await p.waitForTimeout(800);
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(1500);
  const t2 = await p.evaluate(() => {
    const D = VTT.Table._dbg();
    return { sel: !!D.ts.sel, inScene: !!D.ts.sel && D.sc.tokens.includes(D.ts.sel) };
  });
  ok('стол: выделение после возврата — токен этой сцены', t1 && t2.sel && t2.inScene, JSON.stringify(t2));
  ok('без ошибок на странице', !errs.length, errs.join(' | '));
  await b.close();
  for (const x of out) console.log(x.ok ? 'OK  ' : 'FAIL', x.name, x.ok ? '' : x.info);
  const bad = out.filter(x => !x.ok).length;
  console.log(`rvx1: ${out.length - bad} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
