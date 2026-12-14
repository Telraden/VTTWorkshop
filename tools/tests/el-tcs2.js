// el-tcs2: столы кампаний в Electron (table-store.js). Прежнее общее «table» с картой больше 5 МБ (файлом в userData/images),
// двумя кампаниями и сценой без кампании → перенос при открытии стола: раскладка по store-table-c-*.json, картинка цела,
// прежнее store-table.json и части остались резервом. Затем «Взять из другой кампании» копирует сцену с этой картой,
// токенами, стенами и светом; после перезапуска все на месте, оригинал не тронут.
// Запуск: node tools/tests/el-tcs2.js [папка сборки]
// VTT Workshop © Sardor Isakhodjaev
const { _electron } = require('playwright');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  crypto = require('crypto');
const { elLaunch } = require('./el-launch');
const res = [];
const ok = (name, cond, info = '') => {
  res.push(!!cond);
  console.log(cond ? 'OK  ' : 'FAIL', name, info === '' ? '' : String(info).slice(0, 400));
};
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-tcs2-'));
  const errs = [];
  const launch = async () => {
    const app = await _electron.launch(elLaunch(process.argv[2], {}, ['--user-data-dir=' + ud]));
    const p = await app.firstWindow();
    p.on('dialog', d => d.accept());
    p.on('pageerror', e => errs.push(e.message));
    await p.waitForFunction(() => window.VTT && VTT.state && VTT.state.view && document.querySelector('#view, main'), null, {
      timeout: 30000,
    });
    await p.waitForTimeout(1500);
    return [app, p];
  };
  let [app, p] = await launch();
  const W = ms => p.waitForTimeout(ms);
  // карта больше 5 МБ: случайные байты под видом PNG (main.js выносит ее в файл images/<хеш>.png)
  const big = 'data:image/png;base64,' + crypto.randomBytes(5.5 * 1024 * 1024).toString('base64');
  const C = await p.evaluate(async big => {
    const L = VTT.Lore;
    await L.ensure();
    const A = L.newCampaign('Кампания А', 'gurps4'),
      B = L.newCampaign('Кампания Б', 'gurps4');
    L.save();
    await L.flush();
    const sc = (id, name, camp, more = {}) => ({
      id,
      name,
      ...(camp ? { camp } : {}),
      grid: { size: 70, type: 'square' },
      w: 700,
      h: 700,
      tokens: [],
      walls: [],
      drawings: [],
      lights: [],
      combat: { on: false, round: 1, list: [], active: null },
      ...more,
    });
    const S = [
      sc('a1', 'А: таверна', A.id),
      sc('b1', 'Б: крепость', B.id, {
        map: big,
        tokens: [{ id: 't1', name: 'Страж', x: 70, y: 70, size: 1 }],
        walls: [
          { x1: 0, y1: 0, x2: 140, y2: 0 },
          { x1: 0, y1: 0, x2: 0, y2: 140, door: 1, id: 'd1' },
        ],
        lights: [{ id: 'l1', x: 35, y: 35, dim: 4, bright: 2 }],
      }),
      sc('n1', 'Арена', ''),
    ];
    for (const s of S) await api.kvSet('table-' + s.id, s);
    await api.kvSet('table', { active: 'a1', camp: A.id, curtain: { on: false }, parts: S.map(s => s.id) });
    return { A: A.id, B: B.id };
  }, big);
  const rd = f => JSON.parse(fs.readFileSync(path.join(ud, f), 'utf8'));
  const oldB = rd('store-table-b1.json');
  const img = (String(oldB.map).match(/vttimg:\/\/i\/([a-f0-9]+\.png)/) || [])[1];
  ok('прежний вид: карта больше 5 МБ лежит файлом', img && fs.statSync(path.join(ud, 'images', img)).size > 5 * 1024 * 1024, img);
  // перенос — при открытии стола
  await p.evaluate(c => VTT.go('table', { tableCamp: c }), C.A);
  await W(2500);
  const ex = f => fs.existsSync(path.join(ud, f));
  const R = ex('store-tables.json') && rd('store-tables.json');
  ok(
    'перенос: хранилища кампаний и «без кампании» на диске',
    R && ex('store-table-c-' + C.A + '-a1.json') && ex('store-table-c-' + C.B + '-b1.json') && ex('store-table-c-none-n1.json'),
    JSON.stringify(R)
  );
  const nb = rd('store-table-c-' + C.B + '-b1.json');
  ok(
    'перенос: сцена с большой картой — та же ссылка на файл, токен, стены, свет',
    nb.map === oldB.map && nb.tokens.length === 1 && nb.walls.length === 2 && nb.lights.length === 1
  );
  ok(
    'прежнее store-table.json с пометкой movedAt и частями — резерв',
    !!rd('store-table.json').movedAt && ex('store-table-a1.json') && ex('store-table-b1.json') && ex('store-table-n1.json')
  );
  // «Взять из другой кампании»
  await p.evaluate(() => {
    const b = document.querySelector('[data-ttab="scenes"]');
    if (b && !(b.classList.contains('on') && !document.querySelector('.tb.no-r'))) b.click();
  });
  await W(500);
  await p.click('[data-tscopy]');
  await p.waitForSelector('.tcp [data-tcpc]');
  await p.selectOption('.tcp [data-tcpc]', C.B);
  await W(600);
  await p.check('.tcp .tcp-row input');
  await p.click('.tcp [data-tcpgo="1"]');
  await W(2500);
  const ixA = rd('store-table-c-' + C.A + '.json'),
    nid = ixA.parts.find(id => id !== 'a1'),
    cp = nid && rd('store-table-c-' + C.A + '-' + nid + '.json');
  ok(
    'копия: новая сцена в А, карта — тот же файл, токены, стены, свет',
    cp && cp.id !== 'b1' && cp.map === oldB.map && cp.tokens.length === 1 && cp.walls.length === 2 && cp.lights.length === 1,
    JSON.stringify(ixA.parts)
  );
  ok(
    'оригинал в Б не тронут',
    JSON.stringify(rd('store-table-c-' + C.B + '.json').parts) === '["b1"]' && rd('store-table-c-' + C.B + '-b1.json').camp === C.B
  );
  // перезапуск
  await app.close();
  [app, p] = await launch();
  await p.evaluate(c => VTT.go('table', { tableCamp: c }), C.A);
  await W(2500);
  const after = await p.evaluate(() => {
    const T = VTT.Table.now();
    return T.store.scenes.filter(s => (s.camp || '') === T.store.camp).map(s => s.name);
  });
  ok('после перезапуска в А обе сцены', after.length === 2 && after.includes('Б: крепость'), after.join(','));
  ok('картинка цела', fs.statSync(path.join(ud, 'images', img)).size > 5 * 1024 * 1024);
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await app.close();
  const n = res.filter(Boolean).length;
  console.log(`\nel-tcs2: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
