// Доска связей на экране ведущего 20.12.2026 (gm-rels.js, gm-rels-draw.js; панель «Связи» в gmscreen.js): модуль ленивый;
// прежняя раскладка экрана получает панель «Связи»; узлы — НИП хроники, записи бестиария, фракции и места лора, персонажи
// игроков; новый узел и связь — «только ведущему»; связь Shift-перетаскиванием и кнопкой «Связать», тип, отношение,
// подпись, смена сторон; данные — в хронике кампании (их видит карта связей хроники); игрокам по сети уходит только
// открытое; ввод не перерисовывает карточку; Esc снимает выбор; снимки 1440 и 390.
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/gmr1.js; адрес — VTT_URL (по умолчанию 8765)
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html',
  SHOTS = path.join(__dirname, '..', '..', 'notes', 'gmscreen-shots');
(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [];
  let fails = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) fails++;
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.setDefaultTimeout(6000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const W = ms => p.waitForTimeout(ms);
  const chron = id => p.evaluate(i => JSON.parse(JSON.stringify(VTT.Lore.book(i).chron || {})), id);
  try {
    ok('модуль доски не грузится при запуске', await p.evaluate(() => !window.__vttLazy.loaded().includes('gmrels')));
    const cid = await p.evaluate(async () => {
      const c = VTT.Lore.newCampaign('Проверка связей');
      c.pages = c.pages || [];
      c.pages.push({ id: 'pw', title: 'Серый волк', cat: 'Существа', html: '<p>Зверь</p>', bst: { kind: 'beast', pub: true } });
      c.pages.push({ id: 'pf', title: 'Гильдия воров', cat: 'Фракции', html: '<p>Тайная гильдия</p>' });
      c.pages.push({ id: 'pp', title: 'Старая мельница', cat: 'Места', html: '<p>У реки</p>' });
      c.pages.push({ id: 'ph', title: 'Тайный культ', cat: 'Фракции', gm: true, html: '<p>Только ведущему</p>' });
      c.chron = { npcs: [{ id: 'n1', name: 'Барон Ульрих', role: 'Барон', gm: false, looks: [] }], rels: [] };
      VTT.Lore.save();
      // прежняя раскладка 2 (без панели «Связи»)
      await api.kvSet('gm:' + c.id, { v: 2, tab: 'sess', cards: [{ id: 'k1', kind: 'snote', panel: 'sess' }] });
      await api.kvSet('gmscreen', { camp: c.id });
      return c.id;
    });
    await W(300);
    await p.keyboard.press('Control+g');
    await W(800);
    const tabs = await p.$$eval('#gmscreen [data-gtab]', L => L.map(x => x.dataset.gtab).join());
    ok('панель «Связи» после «Отряда»', tabs === 'sess,party,rels,fight,sound,ref,prep', tabs);
    await p.click('#gmscreen [data-gtab="rels"]');
    await p.waitForSelector('#gmscreen [data-kind="rels"] .gmr canvas');
    await W(400);
    ok('прежняя раскладка получила карточку «Связи»', (await p.$$('#gmscreen [data-kind="rels"]')).length === 1);
    ok('модуль доски загружен по первому открытию', await p.evaluate(() => window.__vttLazy.loaded().includes('gmrels')));
    const card = await (await p.$('#gmscreen [data-kind="rels"]')).boundingBox(),
      grid = await (await p.$('#gmscreen .gms-grid')).boundingBox();
    ok('карточка на всю ширину и высокая', card.width > grid.width * 0.9 && card.height >= 600, JSON.stringify([card.width, card.height]));
    // на доску: волк (бестиарий), гильдия (фракция), мельница (место), барон (НИП хроники)
    const optTxt = await p.$eval('#gmscreen [data-gr="add"]', s => [...s.querySelectorAll('optgroup')].map(g => g.label).join());
    ok(
      'список «поставить на доску» по группам',
      /Бестиарий/.test(optTxt) && /Фракции/.test(optTxt) && /Места/.test(optTxt) && /НИП/.test(optTxt),
      optTxt
    );
    for (const ref of ['p:pw', 'p:pf', 'p:pp', 'n:n1']) {
      await p.selectOption('#gmscreen [data-gr="add"]', ref);
      await W(120);
    }
    let C = await chron(cid);
    ok(
      'узлы без связей стоят на доске',
      ['p:pw', 'p:pf', 'p:pp', 'n:n1'].every(r => (C.gnodes || []).includes(r)),
      (C.gnodes || []).join()
    );
    ok(
      'у узлов есть места',
      ['p:pw', 'p:pf', 'p:pp', 'n:n1'].every(r => C.pos && C.pos[r])
    );
    // новый узел: враг
    await p.selectOption('#gmscreen [data-gr="kf"]', 'foe');
    await p.click('#gmscreen [data-gr="new"]');
    await p.fill('.ask .ask-in', 'Черный рыцарь');
    await p.keyboard.press('Enter');
    await W(300);
    C = await chron(cid);
    const knight = (C.npcs || []).find(n => n.name === 'Черный рыцарь');
    ok('новый узел — враг, скрыт от игроков', knight && knight.nk === 'foe' && knight.gm === true, JSON.stringify(knight));
    await p.selectOption('#gmscreen [data-gr="kf"]', '');
    // связь Shift-перетаскиванием: барон → рыцарь (точки узлов из состояния доски)
    // точки узлов на экране; узлы ниже края окна (карточка выше экрана) — прокрутить к ним, как сделал бы ведущий
    const xyAll = async (...refs) =>
      p.evaluate(refs => {
        const cv = document.querySelector('#gmscreen .gmr canvas'),
          C = refs.map(ref => window.__gmrTest(ref)),
          ys = C.map(c => cv.getBoundingClientRect().top + c[1]),
          lo = Math.min(...ys),
          hi = Math.max(...ys);
        if (lo < 40 || hi > innerHeight - 40)
          for (let e = cv.parentElement; e; e = e.parentElement)
            if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) {
              e.scrollTop += (lo + hi) / 2 - innerHeight / 2;
              break;
            }
        const r = cv.getBoundingClientRect();
        return C.map(c => [r.left + c[0], r.top + c[1]]);
      }, refs);
    const xy = async ref => (await xyAll(ref))[0];
    const kref = 'n:' + knight.id;
    const [[ax, ay], [bx, by]] = await xyAll('n:n1', kref);
    await p.keyboard.down('Shift');
    await p.mouse.move(ax, ay);
    await p.mouse.down();
    await p.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 });
    await p.mouse.move(bx, by, { steps: 5 });
    await p.mouse.up();
    await p.keyboard.up('Shift');
    await W(300);
    C = await chron(cid);
    let r1 = (C.rels || []).find(r => r.a === 'n:n1' && r.b === kref);
    ok('Shift-перетаскивание создает связь', !!r1, JSON.stringify(C.rels));
    ok('новая связь — только ведущему', r1 && r1.gm === true);
    ok('служебное отрисовки не попадает в данные', !Object.keys(r1 || {}).some(k => k.startsWith('_')), Object.keys(r1 || {}).join());
    ok('после связи открыта ее правка', await p.isVisible(`#gmscreen [data-rf="${r1 && r1.id}|type"]`));
    // тип, отношение, подпись; ввод подписи не перерисовывает карточку
    await p.selectOption(`#gmscreen [data-rf="${r1.id}|type"]`, 'enemy');
    await p.selectOption(`#gmscreen [data-rf="${r1.id}|att"]`, '-2');
    await p.evaluate(() => (document.querySelector('#gmscreen [data-kind="rels"]').dataset.mark = '1'));
    await p.click(`#gmscreen [data-rf="${r1.id}|label"]`);
    await p.keyboard.type('Кровная месть');
    await W(400);
    ok(
      'ввод не перерисовывает карточку',
      await p.evaluate(() => document.querySelector('#gmscreen [data-kind="rels"]').dataset.mark === '1')
    );
    ok(
      'фокус остается в поле подписи',
      await p.evaluate(id => document.activeElement && document.activeElement.dataset.rf === id + '|label', r1.id)
    );
    await p.click(`#gmscreen [data-gr="swap"]`);
    await W(200);
    C = await chron(cid);
    r1 = C.rels.find(r => r.id === r1.id);
    ok('тип, отношение и подпись сохранены', r1.type === 'enemy' && r1.att === -2 && r1.label === 'Кровная месть', JSON.stringify(r1));
    ok('«Поменять стороны»', r1.a === kref && r1.b === 'n:n1');
    // кнопка «Связать»: два щелчка — гильдия и мельница
    await p.click('#gmscreen [data-gr="link"]');
    const [fx, fy] = await xy('p:pf');
    await p.mouse.click(fx, fy);
    await W(150);
    const [mx, my] = await xy('p:pp');
    await p.mouse.click(mx, my);
    await W(300);
    C = await chron(cid);
    const r2 = (C.rels || []).find(r => r.a === 'p:pf' && r.b === 'p:pp');
    ok('«Связать» и два щелчка создают связь', !!r2, JSON.stringify(C.rels.map(r => r.a + '>' + r.b)));
    ok('концы связи больше не числятся отдельно', !(C.gnodes || []).includes('p:pf') && !(C.gnodes || []).includes('p:pp'));
    await p.click('#gmscreen [data-gr="link"]');
    // правка через список «связать с…» у узла: барон — волк
    await p.click('#gmscreen [data-gr="unsel"]');
    await p.click('#gmscreen .gmr-side [data-gr="pick"][data-ref="n:n1"]');
    await p.selectOption('#gmscreen [data-gr="radd"]', 'p:pw');
    await W(200);
    C = await chron(cid);
    ok(
      '«Связать с…» у узла',
      C.rels.some(r => r.a === 'n:n1' && r.b === 'p:pw')
    );
    // Esc на холсте снимает выбор, экран остается
    await p.focus('#gmscreen .gmr canvas');
    await p.keyboard.press('Escape');
    await W(200);
    ok('Esc снимает выбор', await p.isVisible('#gmscreen .gmr-side .gmr-list'));
    ok('экран после Esc открыт', await p.isVisible('#gmscreen'));
    // карта связей хроники видит те же связи и страницы
    const ch = await p.evaluate(id => {
      const B = VTT.Lore.book(id);
      return (B.chron.rels || []).length;
    }, cid);
    ok('связи лежат в хронике кампании', ch === 3, String(ch));
    // игрокам: связи «только ведущему» не уходят; открытая — уходит, если оба конца видны
    const out = async () =>
      p.evaluate(async id => {
        const { playersBook, SHARE } = await import('./net-lore.js');
        const all = Object.fromEntries(SHARE.map(([k]) => [k, true]));
        return JSON.stringify(playersBook(VTT.Lore.book(id), all).chron);
      }, cid);
    let o = JSON.parse(await out());
    ok(
      'игрокам не уходит ничего «только ведущему»',
      !(o.rels || []).length && !/Черный рыцарь|Кровная месть/.test(JSON.stringify(o)),
      JSON.stringify(o.rels)
    );
    await p.evaluate(id => {
      const B = VTT.Lore.book(id);
      for (const r of B.chron.rels) r.gm = false;
    }, cid);
    o = JSON.parse(await out());
    const pr = (o.rels || []).map(r => r.a + '>' + r.b).sort();
    ok(
      'открытые связи с видимыми концами уходят, со скрытым рыцарем — нет',
      pr.join() === ['n:n1>p:pw', 'p:pf>p:pp'].sort().join(),
      pr.join()
    );
    ok('заметки и отношение связей игрокам не уходят', !(o.rels || []).some(r => 'att' in r || 'note' in r || 'gm' in r));
    await p.evaluate(id => {
      const B = VTT.Lore.book(id);
      for (const r of B.chron.rels) r.gm = true;
      VTT.Lore.save();
    }, cid);
    // скрытая страница лора: не уходит игрокам, даже если связь открыта
    await p.selectOption('#gmscreen [data-gr="add"]', 'p:ph');
    await p.selectOption('#gmscreen [data-gr="radd"]', 'n:n1');
    await W(200);
    await p.evaluate(id => {
      const B = VTT.Lore.book(id);
      for (const r of B.chron.rels) if (r.a === 'p:ph' || r.b === 'p:ph') r.gm = false;
    }, cid);
    o = JSON.parse(await out());
    ok(
      'связь со скрытой страницей не уходит',
      !(o.rels || []).some(r => r.a === 'p:ph' || r.b === 'p:ph') && !/Тайный культ/.test(JSON.stringify(o))
    );
    // после перезагрузки: вид и узлы на местах
    const pos0 = (await chron(cid)).pos['p:pf'];
    await p.keyboard.press('Escape');
    await W(300);
    await p.keyboard.press('Control+g');
    await W(900);
    ok('после повторного открытия — та же панель и доска', await p.isVisible('#gmscreen [data-kind="rels"] .gmr canvas'));
    const pos1 = (await chron(cid)).pos['p:pf'];
    ok('места узлов сохраняются', pos0 && pos1 && pos0.x === pos1.x && pos0.y === pos1.y);
    await p.screenshot({ path: path.join(SHOTS, 'gmr1-1440.png') });
    // узкий экран: холст сверху, панель под ним
    await p.setViewportSize({ width: 390, height: 844 });
    await W(700);
    const g390 = await p.evaluate(() => {
      const a = document.querySelector('#gmscreen .gmr-cvw').getBoundingClientRect(),
        s = document.querySelector('#gmscreen .gmr-side').getBoundingClientRect();
      return [a.width, a.height, s.top >= a.bottom - 1, s.right <= innerWidth + 1];
    });
    ok('390: холст и панель друг под другом', g390[0] > 300 && g390[1] > 250 && g390[2] && g390[3], g390.join());
    await p.screenshot({ path: path.join(SHOTS, 'gmr1-390.png') });
  } catch (e) {
    fails++;
    console.log('FAIL исключение', e.message);
  }
  ok('без ошибок на странице', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  console.log(fails ? `ИТОГ: ошибок ${fails}` : 'ИТОГ: все проверки прошли');
  process.exit(fails ? 1 : 0);
})();
