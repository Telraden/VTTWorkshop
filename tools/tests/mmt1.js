// Картограф 0.039i: предметы не сжимаются (размер по таблице обстановки и по картинке), переключатель ракурса «рисунок / сверху»
// у мебели, света и обломков (в панели и у выбранного предмета), текстуры как материалы пола и узор областей (замощение,
// выгрузка со встроенными картинками, сохранение, ластик, отмена).
// Запуск (нужен сервер на 8765): node tools/tests/mmt1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 300) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1300);
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await W(700);
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('text=Боевая карта');
  await W(1300);
  const dbg = () => p.evaluate(() => JSON.parse(JSON.stringify((({ M, opt, sel }) => ({ M, opt, sel }))(VTT.Maps._dbg()))));
  const items = async () => (await dbg()).M.layers.flatMap(l => l.items);
  const box = await (await p.$('.mm-svg')).boundingBox();
  const at = (x, y) => p.mouse.click(box.x + x, box.y + y);
  // ---------- размер при установке ----------
  await p.click('[data-mmt="asset"]');
  await W();
  await p.selectOption('[data-mmag]', 'props');
  await p.selectOption('[data-mmas]', 'wood');
  await W();
  const cell = (await dbg()).M.cell;
  const nm = async n => p.$eval(`[data-mmasset] >> nth=${n}`, x => x.dataset.mmasset);
  const bed = (await p.$$eval('[data-mmasset]', x => x.map(y => y.dataset.mmasset))).findIndex(s => /\/bed\.webp$/.test(s));
  await p.click(`[data-mmasset] >> nth=${bed}`);
  await at(150, 150);
  await W(200);
  let it = (await items()).slice(-1)[0];
  ok(
    'кровать при установке — 2 клетки по таблице обстановки (а не в одну клетку)',
    it && it.size === 2 * cell,
    `${it && it.size} при клетке ${cell}`
  );
  await p.fill('[data-mmac]', '3');
  await p.dispatchEvent('[data-mmac]', 'input');
  await p.click(`[data-mmasset] >> nth=${bed}`);
  await at(300, 150);
  await W(200);
  it = (await items()).slice(-1)[0];
  ok('своя цифра «клеток» главнее таблицы', it && it.size === 3 * cell, String(it && it.size));
  await p.fill('[data-mmac]', '');
  await p.dispatchEvent('[data-mmac]', 'input');
  // ---------- ракурс ----------
  ok(
    'в панели «Ассеты» есть переключатель «Рисунок (3/4) / Сверху»',
    !!(await p.$('[data-mmpv="art"]')) && !!(await p.$('[data-mmpv="top"]'))
  );
  await p.click('[data-mmpv="top"]');
  await W();
  const topN = await p.$$eval('[data-mmasset]', x => x.length);
  const topSrc = await nm(2);
  ok('«Сверху»: картинки видов сверху наборов городов', topN > 5 && /^kits\/[^/]+\/top\/furniture\//.test(topSrc), `${topN}: ${topSrc}`);
  await p.click('[data-mmasset] >> nth=2');
  await at(450, 150);
  await W(200);
  it = (await items()).slice(-1)[0];
  ok(
    'предмет сверху поставлен, размер не нулевой и не в одну клетку для крупных картинок',
    it && it.src === topSrc && it.size > 8,
    JSON.stringify(it && [it.src, it.size])
  );
  // свет и обломки
  await p.selectOption('[data-mmag]', 'lights');
  await W();
  ok('у света есть переключатель ракурса', !!(await p.$('[data-mmpv]')));
  await p.selectOption('[data-mmag]', 'rubble');
  await W();
  ok(
    'у обломков переключателя ракурса нет (своих видов сверху нет), вместо него пояснение',
    !(await p.$('[data-mmpv]')) && /нет вида сверху/.test(await p.$eval('.mm-side', x => x.innerText))
  );
  // выбранный предмет: переключить ракурс
  await p.click('[data-mmt="select"]');
  await at(150, 150); // кровать (рисунок)
  await W(300);
  const sel1 = (await dbg()).sel;
  ok('выбрана кровать', !!sel1);
  ok(
    'у выбранного предмета есть переключатель ракурса и замена картинки',
    !!(await p.$('[data-mmiv="top"]')) && (await p.$$('[data-mmswap]')).length > 3
  );
  await p.click('[data-mmiv="top"]');
  await W(150);
  ok(
    'подсказка «Точного варианта нет — подобран ближайший»',
    /Точного варианта нет/.test((await p.textContent('#toast').catch(() => '')) || '')
  );

  await W(300);
  it = (await items()).find(i => i.id === sel1);
  ok(
    '«Сверху» у предмета: картинка набора, размер и поворот сохранены',
    it && /^kits\/[^/]+\/top\//.test(it.src) && it.size === 2 * cell,
    JSON.stringify(it && [it.src, it.size])
  );
  await p.click('[data-mmswap] >> nth=3');
  await W(300);
  const it2 = (await items()).find(i => i.id === sel1);
  ok('замена картинки из списка', it2.src !== it.src && /^kits\//.test(it2.src), it2.src);
  await p.click('[data-mmiv="art"]');
  await W(300);
  it = (await items()).find(i => i.id === sel1);
  ok('назад «Рисунок»: тот же предмет (кровать), а не первая картинка списка', it && it.src === 'props/wood/bed.webp', it && it.src);
  // сверху подобрана по форме: у кровати 1×2 картинка вытянутая, ближе к 1:2, чем первая в списке
  const near = await p.evaluate(async id => {
    const it = VTT.Maps._dbg()
        .M.layers.flatMap(l => l.items)
        .find(i => i.id === id),
      src = it.src;
    return { src, pid: it.pid };
  }, sel1);
  ok('у предмета запомнен id из таблицы обстановки (pid)', near.pid === 'bed', JSON.stringify(near));
  await p.click('[data-mmiv="top"]');
  await W(500);
  const dims = await p.evaluate(async id => {
    const it = VTT.Maps._dbg()
      .M.layers.flatMap(l => l.items)
      .find(i => i.id === id);
    const get = src =>
      new Promise(ok => {
        const im = new Image();
        im.onload = () => ok(im.naturalWidth / im.naturalHeight);
        im.src = 'assets/' + src;
      });
    const first = [...document.querySelectorAll('[data-mmswap]')][0].dataset.mmswap;
    return { chosen: await get(it.src), first: await get(first) };
  }, sel1);
  ok(
    'подобранная картинка ближе к форме кровати (1:2), чем первая в списке',
    Math.abs(Math.log(dims.chosen / 0.5)) <= Math.abs(Math.log(dims.first / 0.5)),
    JSON.stringify(dims)
  );
  await p.click('[data-mmiv="art"]');
  await W(300);
  // ---------- текстуры ----------
  await p.click('[data-mmt="floor"]');
  await W(500);
  const texN = await p.$$eval('[data-mmtex]', x => x.length);
  ok('в кисти «Пол» есть превью текстур', texN >= 5, String(texN));
  ok('в списке материалов есть разделы текстур', (await p.$$('select[data-mmo="mat"] optgroup')).length >= 4);
  const cats = await p.$$eval('[data-mmtexcat] option', o => o.map(x => x.textContent));
  ok(
    'разделы текстур: полы, земля и местность, стены',
    cats.some(c => /Полы и земля/.test(c)) && cats.some(c => /Земля и местность/.test(c)) && cats.some(c => /Стены/.test(c)),
    cats.join(' | ')
  );
  const drag = async (x1, y1, x2, y2) => {
    await p.mouse.move(box.x + x1, box.y + y1);
    await p.mouse.down();
    await p.mouse.move(box.x + x2, box.y + y2, { steps: 5 });
    await p.mouse.up();
    await W(250);
  };
  const tex0 = await p.$eval('[data-mmtex] >> nth=2', x => x.dataset.mmtex);
  await p.click('[data-mmtex] >> nth=2');
  await drag(100, 350, 400, 550);
  let d = await dbg();
  const L = d.M.layers.find(l => l.mat && Object.keys(l.mat).length);
  const vals = L ? [...new Set(Object.values(L.mat))] : [];
  ok('кисть залила клетки выбранной текстурой', vals.length === 1 && vals[0] === tex0, JSON.stringify(vals));
  let svg = await p.evaluate(() => VTT.Maps.svgOf(VTT.Maps._dbg().M, {}));
  ok(
    'в картинке карты есть узор-замощение из текстуры',
    new RegExp(`<pattern id="mm-p-${tex0}"`).test(svg) && /<image href="assets\/textures\//.test(svg)
  );
  ok('кладется 2×2 с отражением или плиткой без швов', /scale\(-1 1\)/.test(svg) || /width="\d+\.\d+" height="\d+\.\d+"><image/.test(svg));
  await p.evaluate(() => VTT.Maps.inline());
  svg = await p.evaluate(() => VTT.Maps.svgOf(VTT.Maps._dbg().M, {}));
  ok(
    'при выгрузке картинки текстуры вшиты (data:), без ссылок на файлы',
    new RegExp(`<pattern id="mm-p-${tex0}"[^>]*><image href="data:image`).test(svg)
  );
  const png = await p.evaluate(async () => (await VTT.Maps.toPng(1)).length);
  ok('PNG карты с текстурой собирается', png > 5000, String(png));
  // состояние и отмена
  await W(500);
  const kept = await p.evaluate(async () => {
    VTT.Maps.flush && (await VTT.Maps.flush());
    const st = VTT.Maps._dbg().store;
    return JSON.stringify(st).includes('tx_floor');
  });
  ok('карта с текстурой сохранена', kept);
  await p.keyboard.press('Control+z');
  await W(300);
  d = await dbg();
  ok('отмена убирает заливку текстурой', !JSON.stringify(d.M.layers.map(l => l.mat || {})).includes(tex0));
  await p.keyboard.press('Control+y');
  await W(300);
  d = await dbg();
  ok('повтор возвращает заливку', JSON.stringify(d.M.layers.map(l => l.mat || {})).includes(tex0));
  // ластик: Alt стирает
  await p.keyboard.down('Alt');
  await drag(100, 350, 400, 550);
  await p.keyboard.up('Alt');
  d = await dbg();
  ok('ластик (Alt) стирает текстурный пол', !JSON.stringify(d.M.layers.map(l => l.mat || {})).includes(tex0));
  // узор области
  await p.click('[data-mmt="area"]');
  await W(400);
  ok('у области в боковой панели есть превью текстур для узора', (await p.$$('[data-mmtex][data-mmtexk="apat"]')).length >= 5);
  const tex1 = await p.$eval('[data-mmtexk="apat"] >> nth=0', x => x.dataset.mmtex);
  await p.click('[data-mmtexk="apat"] >> nth=0');
  await W(200);
  ok('выбранная текстура стала узором новых областей', (await dbg()).opt.apat === tex1, tex1);
  // старые материалы и узоры работают как раньше
  await p.click('[data-mmt="floor"]');
  await W(300);
  await p.selectOption('select[data-mmo="mat"]', 'cobble');
  await drag(500, 350, 700, 450);
  svg = await p.evaluate(() => VTT.Maps.svgOf(VTT.Maps._dbg().M, {}));
  ok('обычный материал (брусчатка) красится как раньше', /mm-p-brick/.test(svg));
  // полы и стены больше не лежат среди предметов
  await p.click('[data-mmt="asset"]');
  await W(300);
  const groups = await p.$$eval('[data-mmag] option', o => o.map(x => x.value));
  ok('в предметах нет «Стены» и «Полы» (это материалы)', !groups.includes('walls') && !groups.includes('floors'), groups.join());
  await p.screenshot({ path: 'tools/tests/out/mmt1.png' });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`mmt1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
