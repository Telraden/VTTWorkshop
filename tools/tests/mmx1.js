// Картограф: кисть местности (мазок продолжает такой же кусок, «поверх отдельно», Alt — стереть), новая точка двойным
// щелчком по контуру, рычаги изгиба у точки, узоры природы россыпью (крупная плитка), крупность линейки и размер розы ветров.
// Снимок: mmx1.png. Запуск: сервер из папки app (node tools/tests/serve.js), затем node tools/tests/mmx1.js
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 }, deviceScaleFactor: 1 })).newPage();
  const errs = [],
    out = [];
  const ok = (name, v) => out.push((v ? 'OK   ' : 'FAIL ') + name);
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await p.waitForTimeout(500);
  const dbg = () => p.evaluate(() => JSON.parse(JSON.stringify((({ M, opt, sel }) => ({ M, opt, sel }))(VTT.Maps._dbg()))));
  const areas = async () => (await dbg()).M.layers.flatMap(l => l.items).filter(i => i.t === 'area');
  // точки задаются в пикселях холста от его левого верхнего угла (вид карты не трогается)
  const at = async (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const r = document.querySelector('.mm-svg').getBoundingClientRect();
        return [r.left + x / 1.6, r.top + y / 1.6];
      },
      [x, y]
    );
  const stroke = async (pts, mod) => {
    if (mod) await p.keyboard.down(mod);
    await p.mouse.move(...(await at(...pts[0])));
    await p.mouse.down();
    for (const q of pts.slice(1)) await p.mouse.move(...(await at(...q)), { steps: 5 });
    await p.mouse.up();
    if (mod) await p.keyboard.up(mod);
    await p.waitForTimeout(150);
  };
  const setOpt = (k, v) => p.evaluate(([k, v]) => (VTT.Maps._dbg().opt[k] = v), [k, v]);
  try {
    await p.click('[data-mmnew="region"]');
    await p.waitForTimeout(800);
    const cell = (await dbg()).M.cell;
    // ---------- кисть ----------
    await p.click('[data-mmt="area"]');
    await p.waitForTimeout(200);
    await p.selectOption('[data-mmo="shape"]', 'brush');
    await p.waitForTimeout(200);
    ok(
      'кисть: есть ширина и режим «продолжать кусок»',
      !!(await p.$('[data-mmo="abw"]')) && (await p.$eval('[data-mmo="amode"]', x => x.value)) === 'join'
    );
    const n0 = (await areas()).length;
    await stroke([
      [200, 300],
      [400, 300],
    ]);
    let A = await areas();
    ok(`кисть: мазок — новая область (${A.length - n0})`, A.length === n0 + 1 && A[A.length - 1].pts.length >= 4);
    const w1 = (a => Math.max(...a.pts.map(q => q[0])) - Math.min(...a.pts.map(q => q[0])))(A[A.length - 1]);
    await stroke([
      [380, 300],
      [380, 500],
    ]);
    A = await areas();
    const big = A[A.length - 1],
      h2 = Math.max(...big.pts.map(q => q[1])) - Math.min(...big.pts.map(q => q[1]));
    ok(`кисть: второй мазок той же местности продолжает кусок (областей ${A.length - n0})`, A.length === n0 + 1 && h2 > w1 * 0.5);
    await stroke([
      [800, 300],
      [900, 300],
    ]);
    ok('кисть: мазок в стороне — отдельный кусок', (await areas()).length === n0 + 2);
    await setOpt('amode', 'over');
    await stroke([
      [250, 300],
      [250, 360],
    ]);
    ok('кисть: «поверх отдельно» не сливает', (await areas()).length === n0 + 3);
    await setOpt('amode', 'join');
    // стирание: Alt по середине первого куска
    const before = JSON.stringify((await areas())[n0].pts).length;
    await stroke(
      [
        [300, 260],
        [300, 340],
      ],
      'Alt'
    );
    A = await areas();
    ok(
      'кисть: Alt стирает эту местность (появилась выемка или кусок разделился)',
      JSON.stringify(A[n0].pts).length !== before || !!A[n0].rings
    );
    // ---------- рычаги и двойной щелчок ----------
    // своя простая область: квадрат точками (сглаженный), отдельно от остального
    await p.selectOption('[data-mmo="shape"]', 'pts');
    await p.waitForTimeout(150);
    for (const q of [
      [1100, 300],
      [1300, 300],
      [1300, 500],
    ])
      await p.mouse.click(...(await at(...q)));
    await p.mouse.click(...(await at(1100, 500)));
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    await p.screenshot({
      path: 'C:/Users/Home/AppData/Local/Temp/claude/272e39e0aea7bd1d/5cdf773b-2932-4f3b-9af9-0c92e77da95d/scratchpad/sh/mmx-dbg.png',
    });
    const id = (await areas()).pop().id;
    await p.click('[data-mmt="select"]');
    await p.waitForTimeout(150);
    await p.mouse.click(...(await at(1200, 400)));
    await p.waitForTimeout(200);
    let d = await dbg();
    ok('выбор области щелчком', d.sel === id);
    // двойной щелчок по контуру (сглаженному) где-то на нижней стороне
    const sq = d.M.layers.flatMap(l => l.items).find(i => i.id === id);
    const bot = await p.evaluate(id => {
      const el = document.querySelector(`[data-id="${id}"] path`) || document.querySelector(`[data-id="${id}"]`);
      const r = el.getBoundingClientRect();
      return [r.left + r.width * 0.45, r.bottom - 2];
    }, id);
    await p.mouse.dblclick(...bot);
    await p.waitForTimeout(200);
    d = await dbg();
    const sq2 = d.M.layers.flatMap(l => l.items).find(i => i.id === id);
    ok(`двойной щелчок по контуру — новая точка (${sq.pts.length} → ${sq2.pts.length})`, sq2.pts.length === sq.pts.length + 1);
    // точка выбрана — рычаги видны; тянуть рычаг — свой изгиб
    const vh = await p.$$('[data-vh]');
    ok(`у выбранной точки видны рычаги (${vh.length})`, vh.length === 2);
    const d0 = await p.$eval(`[data-id="${id}"] path`, x => x.getAttribute('d'));
    const hb = await vh[1].boundingBox();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await p.mouse.down();
    await p.mouse.move(hb.x + 60, hb.y + 70, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    d = await dbg();
    const sq3 = d.M.layers.flatMap(l => l.items).find(i => i.id === id),
      d1 = await p.$eval(`[data-id="${id}"] path`, x => x.getAttribute('d'));
    const k = Object.keys(sq3.hd || {})[0],
      hv = k != null && sq3.hd[k];
    ok('рычаг: у точки свой изгиб, контур изменился', !!hv && d1 !== d0);
    ok('рычаг: узел гладкий — вторая сторона напротив', !!hv && hv[0] * hv[2] + hv[1] * hv[3] < 0);
    // Alt+щелчок по рычагу — сброс
    const vh2 = await p.$('[data-vh$="|1"]');
    const hb2 = await vh2.boundingBox();
    await p.keyboard.down('Alt');
    await p.mouse.click(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2);
    await p.keyboard.up('Alt');
    await p.waitForTimeout(150);
    d = await dbg();
    const sq4 = d.M.layers.flatMap(l => l.items).find(i => i.id === id);
    ok('Alt+щелчок по рычагу — изгиб снова по сглаживанию', !(sq4.hd || {})[k]);
    // ---------- узоры россыпью ----------
    const pat = await p.evaluate(() => {
      const el = document.querySelector('#mm-p-mount');
      return el ? [Number(el.getAttribute('width')), el.querySelectorAll('g').length] : null;
    });
    ok(`узор гор — крупная плитка россыпью (${pat && pat.join(' × ')})`, !!pat && pat[0] >= 150 && pat[1] >= 40);
    // ---------- линейка и роза ----------
    await p.click('[data-mmt="deco"]').catch(() => {});
    await p.waitForTimeout(150);
    const hasDeco = !!(await p.$('[data-mmo="deco"]'));
    if (hasDeco) {
      await p.selectOption('[data-mmo="deco"]', 'scale');
      await p.fill('[data-mmo="decoK"]', '3');
      await p.dispatchEvent('[data-mmo="decoK"]', 'change');
      await p.mouse.click(...(await at(200, 800)));
      await p.waitForTimeout(150);
      const opts = await p.$$eval('[data-mmo="deco"] option', o => o.map(x => x.value));
      await p.selectOption(
        '[data-mmo="deco"]',
        opts.find(v => v !== 'scale')
      );
      await p.waitForTimeout(150);
      await p.fill('[data-mmo="decoSize"]', '8');
      await p.dispatchEvent('[data-mmo="decoSize"]', 'change');
      await p.mouse.click(...(await at(700, 800)));
      await p.waitForTimeout(150);
      const it = (await dbg()).M.layers.flatMap(l => l.items);
      const sc = it.filter(i => i.t === 'scale').pop(),
        co = it.filter(i => i.t === 'compass').pop();
      ok(`линейка: крупность ×3 (${sc && sc.k})`, !!sc && sc.k === 3);
      ok(`роза ветров: размер 8 клеток (${co && co.size} = ${8 * cell})`, !!co && co.size === 8 * cell);
    } else ok('инструмент «Масштаб» найден', false);
    // ---------- масштаб узоров: на всю карту и у области ----------
    // область с узором: горы прямоугольником
    await p.click('[data-mmt="area"]');
    await p.waitForTimeout(150);
    await p.selectOption('[data-mmo="area"]', 'mountains');
    await p.selectOption('[data-mmo="shape"]', 'rect');
    await p.waitForTimeout(150);
    await p.mouse.move(...(await at(1500, 900)));
    await p.mouse.down();
    await p.mouse.move(...(await at(1800, 1150)), { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    await p.click('[data-mmt="select"]');
    await p.waitForTimeout(150);
    await p.fill('[data-mmm="patK"]', '3');
    await p.dispatchEvent('[data-mmm="patK"]', 'change');
    await p.waitForTimeout(250);
    const pk = await p.evaluate(() =>
      [...document.querySelectorAll('.mm-svg pattern[id^="mm-pk-"]')].map(x => x.getAttribute('patternTransform'))
    );
    ok(`узоры ×3 на всей карте (${pk[0]})`, (await dbg()).M.patK === 3 && pk.length > 0 && pk.every(x => x === 'scale(3)'));
    await p.screenshot({ path: path.join(__dirname, 'mmx1.png') });
    // ---------- большая карта: 2000 × 2000 клеток с гексами, сетка плиткой, отдаление ----------
    await p.selectOption('[data-mmm="grid"]', 'hex');
    await p.waitForTimeout(150);
    for (const k of ['cw', 'ch']) {
      await p.fill(`[data-mmm="${k}"]`, '2000');
      await p.dispatchEvent(`[data-mmm="${k}"]`, 'change');
      await p.waitForTimeout(300);
    }
    const huge = await p.evaluate(() => {
      const m = VTT.Maps._dbg().M,
        g = document.querySelector('.mm-svg pattern[id^="mm-grid-hex"]');
      return [Math.round(m.w / m.cell), Math.round(m.h / m.cell), !!g, document.querySelector('.mm-svg').outerHTML.length];
    });
    ok(
      `карта 2000 × 2000 клеток, гексы плиткой, разметка небольшая (${huge[0]} × ${huge[1]}, ${Math.round(huge[3] / 1024)} КБ)`,
      huge[0] === 2000 && huge[1] === 2000 && huge[2] && huge[3] < 3e6
    );
    const box = await p.$eval('.mm-svg', x => {
      const r = x.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    });
    await p.mouse.move(...box);
    for (let i = 0; i < 40; i++) await p.mouse.wheel(0, 120);
    await p.waitForTimeout(300);
    const s = await p.evaluate(() => VTT.Maps._dbg().view.s);
    ok(`отдаление глубже прежнего предела 0,05 (${s.toFixed(4)})`, s < 0.01);
  } catch (e) {
    errs.push('EX ' + e.message.split('\n')[0]);
  }
  console.log(out.join('\n'));
  console.log(errs.length ? errs.join('\n') : 'ошибок страницы нет');
  console.log(out.some(x => x.startsWith('FAIL')) || errs.length ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ OK');
  await b.close();
  process.exit(out.some(x => x.startsWith('FAIL')) || errs.length ? 1 : 0);
})();
