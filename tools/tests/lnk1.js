// Переходы на столе (app/table-links.js), 26.12.2026: лестница между местами одной сцены и между сценами, 2D и 3D.
// Два щелчка инструментом «Переходы» дают связанную пару; выбранный токен переносится и ведущий идет следом; без токена —
// только посмотреть; вид сцены 2D или 3D включается сам; Ctrl+Z двойников не делает; замок, скрытие, удаление; этажи.
// Запуск (сервер на 8765): node tools/tests/lnk1.js [1440|390]
const { chromium } = require('playwright');
const path = require('path');
const only = Number(process.argv[2]) || 0,
  O = path.join(__dirname, 'out') + path.sep;
async function run(b, w, h) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', w + ':', n, c ? '' : i));
  p.setDefaultTimeout(10000);
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const till = (f, a, ms = 8000) => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false); // prettier-ignore
  await p.goto('http://localhost:8765/index.html');
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    const wn = document.querySelector('#wnCard');
    if (wn) wn.remove();
    VTT.go('table');
    await new Promise(r => setTimeout(r, 1200));
    const D = VTT.Table._dbg(),
      T = VTT.Table.kit,
      a = D.sc,
      g = a.grid.size,
      t = (id, x, y) => ({ id, name: id, x: g * x, y: g * y, size: 1 });
    Object.assign(a, { name: 'Таверна', w: g * 24, h: g * 14, fog: false, stack: 'дом', floor: 0 });
    a.tokens.push(t('hero', 4, 4), t('dog', 5, 4), t('guard', 15, 8));
    const b = { ...JSON.parse(JSON.stringify(a)), id: 'cellar', name: 'Подвал', tokens: [], floor: -1, v3: true };
    b.grid = { ...b.grid, size: g / 2 };
    b.w = g * 12;
    b.h = g * 7;
    // стена справа от выхода: за нее никого не ставим
    b.walls = [{ id: 'w', x1: g * 5, y1: 0, x2: g * 5, y2: g * 7 }];
    D.store.scenes.push(b);
    window.__g = g;
    window.__sc = id => VTT.Table._dbg().store.scenes.find(s => s.id === id || s.name === id);
    window.__see = (x, y) => {
      const v = VTT.Table._dbg().view,
        c = VTT.Table._dbg().ts.cv.getBoundingClientRect();
      v.x = c.width * 0.6 - x * v.s;
      v.y = c.height * 0.4 - y * v.s;
      T.draw();
      return [c.left + c.width * 0.6, c.top + c.height * 0.4];
    };
    T.goScene(a);
    T.save();
  });
  const at = (x, y) => p.evaluate(([x, y]) => __see(x * __g, y * __g), [x, y]);
  const put = async (x, y) => p.mouse.click(...(await at(x, y)));
  const st = () => p.evaluate(() => ({ now: VTT.Table._dbg().sc.name, a: (__sc('Таверна').links || []).map(l => ({ ...l })), b: (__sc('Подвал').links || []).map(l => ({ ...l })), ta: __sc('Таверна').tokens.map(t => t.id).join(), tb: __sc('Подвал').tokens.map(t => t.id).join() })); // prettier-ignore
  const pin = id => p.waitForSelector(`.tb-links [data-tlink="${id}"]`);
  const open = async id => (await pin(id), p.waitForTimeout(150), p.click(`.tb-links [data-tlink="${id}"]`, { button: 'right' }));
  const sel = id => p.evaluate(id => { const D = VTT.Table._dbg(); D.ts.sel = D.sc.tokens.find(t => t.id === id) || null; D.ts.multi = []; VTT.Table.kit.draw(); }, id); // prettier-ignore

  // ---------- поставить ----------
  await p.keyboard.press('j');
  ok('клавиша J включает инструмент «Переходы»', await p.evaluate(() => VTT.Table._dbg().ts.tool === 'link'));
  await put(4.5, 5.5);
  let s = await st();
  ok('первый щелчок: конец по центру клетки, ждет пары', s.a.length === 1 && !s.a[0].to && (s.a[0].x / (await p.evaluate(() => __g))) % 1 === 0.5, JSON.stringify(s.a)); // prettier-ignore
  await p.evaluate(() => VTT.Table.kit.goScene(__sc('Подвал')));
  await p.waitForTimeout(400);
  await p.evaluate(() => VTT.Table.kit.links.add(__g * 4.75, __g * 2.75));
  s = await st();
  ok('второй конец на другой сцене: пара связана в обе стороны', s.b.length === 1 && s.b[0].to.id === s.a[0].id && s.a[0].to.id === s.b[0].id && s.a[0].to.sid === 'cellar', JSON.stringify(s)); // prettier-ignore
  const [A, B] = [s.a[0].id, s.b[0].id];
  ok('3D подвала включился сам', await till(() => !!document.querySelector('.m3d-cv')));
  // ---------- посмотреть и пройти ----------
  await p.evaluate(() => VTT.Table.kit.setTool('select'));
  await sel('');
  await pin(B);
  await p.waitForTimeout(300);
  await p.click(`.tb-links [data-tlink="${B}"]`);
  ok('без токена щелчок показывает другую сторону, 3D выключилось', await till(() => VTT.Table._dbg().sc.name === 'Таверна' && !document.querySelector('.m3d-cv'))); // prettier-ignore
  await sel('hero');
  await p.evaluate(() => (VTT.Table._dbg().ts.multi = VTT.Table._dbg().sc.tokens.filter(t => t.id === 'dog')));
  await pin(A);
  await p.waitForTimeout(200);
  await p.click(`.tb-links [data-tlink="${A}"]`);
  await p.waitForTimeout(900);
  s = await st();
  ok('двое выбранных перешли в подвал, стражник остался, ведущий там же', s.now === 'Подвал' && s.ta === 'guard' && s.tb === 'hero,dog', JSON.stringify(s)); // prettier-ignore
  const q = await p.evaluate(() => {
    const S = __sc('Подвал'),
      l = S.links[0],
      c = S.grid.size;
    return S.tokens.map(t => [(t.x + c / 2 - l.x) / c, (t.y + c / 2 - l.y) / c]);
  });
  ok('встали рядом с выходом на разных клетках, не за стену', q.every(v => Math.max(Math.abs(v[0]), Math.abs(v[1])) === 1 && v[0] <= 0) && q[0].join() !== q[1].join(), JSON.stringify(q)); // prettier-ignore
  ok('подвал снова в 3D, токены стоят', await till(() => !!document.querySelector('.m3d-cv')));
  await p.waitForTimeout(700);
  await p.screenshot({ path: O + `lnk1-${w}-3d.png` });
  // ---------- Ctrl+Z ----------
  await p.evaluate(() => VTT.Table.kit.goScene(__sc('Таверна')));
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    VTT.Table._dbg().sc.tokens[0].x += __g;
    VTT.Table.kit.save();
  });
  await p.waitForTimeout(900);
  await p.keyboard.press('Control+z');
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(400);
  s = await st();
  ok('Ctrl+Z на прежней сцене не возвращает ушедших двойниками', s.ta === 'guard' && s.tb === 'hero,dog', JSON.stringify([s.ta, s.tb]));
  // ---------- карточка ----------
  await at(4.5, 5.5);
  await open(A);
  await p.waitForSelector('.tb-lcard');
  const box = await p.evaluate(() => { const c = document.querySelector('.tb-lcard').getBoundingClientRect(), t = document.querySelector('.tb-c').getBoundingClientRect(); return c.left >= t.left && c.right <= t.right && c.top >= t.top && c.bottom <= t.bottom; }); // prettier-ignore
  ok('карточка целиком на экране', box);
  await p.screenshot({ path: O + `lnk1-${w}-card.png` });
  await p.check('[data-lf="locked"]');
  await p.check('[data-lf="hidden"]');
  await p.fill('[data-lf="name"]', 'Вниз');
  s = await st();
  ok('замок общий у пары, скрытие и подпись свои', s.a[0].locked && s.b[0].locked && s.a[0].hidden && !s.b[0].hidden && s.a[0].name === 'Вниз' && !s.b[0].name, JSON.stringify(s)); // prettier-ignore
  await p.click('.tb-lcard [data-lgo]');
  ok('«Другая сторона» ведет в подвал', await till(() => VTT.Table._dbg().sc.name === 'Подвал'));
  await p.waitForTimeout(500);
  await open(B);
  await p.click('.tb-lcard [data-ldel]');
  s = await st();
  ok('«Убрать» убирает оба конца', !s.a.length && !s.b.length, JSON.stringify(s));
  // ---------- второй конец из карточки: этаж того же здания ----------
  await p.evaluate(() => {
    const T = VTT.Table.kit;
    T.goScene(__sc('Таверна'));
    const l = T.links.add(__g * 6.5, __g * 3.5);
    __see(l.x, l.y);
    T.setTool('select');
    T.links.open(l.id);
  });
  await p.selectOption('.tb-lcard [data-lpair]', 'cellar');
  s = await st();
  const g = await p.evaluate(() => __g);
  ok('второй конец на другом этаже — на том же месте', s.b.length === 1 && Math.abs(s.b[0].x - s.a[0].x / 2) <= g / 4 && Math.abs(s.b[0].y - s.a[0].y / 2) <= g / 4, JSON.stringify([s.a, s.b])); // prettier-ignore
  await p.keyboard.press('Escape');
  ok('Esc закрывает карточку', await till(() => !document.querySelector('.tb-lcard')));
  // ---------- переход внутри сцены ----------
  const same = await p.evaluate(() => {
    const T = VTT.Table.kit,
      sc = VTT.Table._dbg().sc,
      a = T.links.add(__g * 2.5, __g * 2.5, 'portal'),
      b = T.links.add(__g * 18.5, __g * 9.5);
    T.setTool('select');
    VTT.Table._dbg().ts.sel = sc.tokens[0];
    VTT.Table._dbg().ts.multi = [];
    T.links.use(a.id);
    return [sc.tokens[0].x / __g, sc.tokens[0].y / __g, b.k, sc.name === VTT.Table._dbg().sc.name];
  });
  ok(
    'портал внутри сцены переносит токен к другому концу',
    Math.abs(same[0] - 18) + Math.abs(same[1] - 9) === 1 && same[2] === 'portal' && same[3],
    same.join()
  );
  await p.keyboard.press('j');
  ok('инструмент показывает линию между концами', await till(() => document.querySelectorAll('.tb-lnk-l line').length === 1));
  await p.evaluate(() => VTT.Table.kit.fit());
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + `lnk1-${w}-pair.png` });
  await p.evaluate(() => VTT.Table.kit.setTool('select'));
  ok('нет прокрутки вбок', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  ok('ошибок на странице нет', !errs.length, errs.slice(0, 4).join(' | '));
  return res;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const all = (await Promise.all([[1440, 900], [390, 800]].filter(q => !only || q[0] === only).map(q => run(b, ...q).catch(e => (console.log('FAIL', q[0], e.message.slice(0, 600)), [false]))))).flat(); // prettier-ignore
  await b.close();
  console.log(`${all.filter(Boolean).length}/${all.length}`);
  process.exit(all.every(Boolean) ? 0 : 1);
})();
