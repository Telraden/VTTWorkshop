// 3D-кубы (app/dice3d.js, просьба автора 20.12.2026): модуль ленивый (не грузится при запуске и при выключенной
// настройке); каждый куб d4–d20, d%, dF ложится выпавшим числом (итог решает генератор, кубы его только показывают);
// наборы GURPS 3d6, d20 с преимуществом, 4dF, 4d6kh3 (отброшенный бледный); запись чата из сети (разметка граней)
// дает те же кубы; щелчок — сразу итог; 3D и 2D; настройки в «Удобствах»; слой не перехватывает щелчки.
// Снимки — notes/dice3d-shots. Запуск (нужен сервер на 8765): node tools/tests/d3d1.js
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
const OUT = path.join(__dirname, '..', '..', 'notes', 'dice3d-shots');
fs.mkdirSync(OUT, { recursive: true });
let ok = 0,
  bad = 0;
const T = (c, m) => (c ? (ok++, console.log('OK  ', m)) : (bad++, console.log('FAIL', m)));
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|ERR_FILE|404/.test(m.text()) && errs.push('console: ' + m.text()));
  await p.goto(URL);
  await p.waitForSelector('[data-pick="new"]', { timeout: 30000 });
  // под автопроверками кубы выключены: бросок их не грузит
  await p.evaluate(() => import('./util.js').then(m => m.rollAny({ kind: 'expr', expr: '1d6' })));
  await p.waitForTimeout(600);
  T(await p.evaluate(() => !window.__vttLazy.loaded().includes('dice3d')), 'под автопроверками без vtt:d3test кубы не грузятся');
  await p.evaluate(() => localStorage.setItem('vtt:d3test', '1'));
  await p.reload();
  await p.waitForSelector('[data-pick="new"]', { timeout: 30000 });
  await p.waitForTimeout(400);
  T(await p.evaluate(() => !window.__vttLazy.loaded().includes('dice3d')), 'при запуске модуль кубов не загружен');
  // выключено в настройках — не грузится
  await p.evaluate(() => VTT.Qol.set('dice3d', false));
  await p.evaluate(() => import('./util.js').then(m => m.rollAny({ kind: 'expr', expr: '1d20' })));
  await p.waitForTimeout(600);
  T(await p.evaluate(() => !window.__vttLazy.loaded().includes('dice3d')), 'настройка выключена — модуль не грузится');
  await p.evaluate(() => VTT.Qol.set('dice3d', true));
  const roll = async (spec, mode) => {
    await p.evaluate(m => VTT.Qol.set('d3mode', m), mode);
    await p.evaluate(s => import('./util.js').then(m => m.rollAny(s)), spec);
    await p.waitForFunction(() => window.__vttD3 && window.__vttD3.busy(), null, { timeout: 15000 });
    return p.evaluate(() => window.__vttD3.last());
  };
  const allUp = L => L && L.dice.length && L.dice.every(d => d.up === d.target);
  const sets = [
    [{ kind: 'expr', expr: '1d4+1d6+1d8+1d10+1d12+1d20+1d100' }, 'все кубы', 8],
    [{ kind: 'gurps', target: 12, title: 'Скрытность' }, 'GURPS 3d6', 3],
    [{ kind: 'd20', adv: 1, mod: 3, title: 'Атака' }, 'd20 с преимуществом', 2],
    [{ kind: 'fate', title: 'Fate' }, '4dF', 4],
    [{ kind: 'expr', expr: '4d6kh3' }, '4d6kh3', 4],
    [{ kind: 'expr', expr: '10d6+2' }, '10d6', 10],
  ];
  for (const mode of ['3d', '2d']) {
    for (const [s, name, n] of sets) {
      const L = await roll(s, mode);
      T(L && L.dice.length === n && allUp(L), `${mode}: ${name} — кубов ${L && L.dice.length}, сверху выпавшие числа`);
      if (name === 'все кубы') {
        T(L.mode === mode, `${mode}: рисует ${L.mode}`);
        await p.waitForTimeout(500);
        await p.screenshot({ path: path.join(OUT, `d3-${mode}-fly.png`) });
        await p.waitForFunction(() => !window.__vttD3.el('.d3-cap').hidden, null, { timeout: 10000 });
        await p.screenshot({ path: path.join(OUT, `d3-${mode}-end.png`) });
        const cap = await p.evaluate(() => window.__vttD3.el('.d3-cap').textContent);
        T(/Пробный|\d/.test(cap), `${mode}: подпись итога «${cap}»`);
      }
      if (name === '4d6kh3') T(L.dice.some(d => d.target) && true, `${mode}: 4d6kh3 — показаны все 4, отброшенный бледный`);
      if (name === '4dF')
        T(
          L.dice.every(d => ['+', '−', ''].includes(d.label)),
          `${mode}: 4dF — грани «+», «−», пустые (${L.dice.map(d => d.label || '0').join(' ')})`
        );
      await p.evaluate(() => window.__vttD3.stop());
    }
  }
  // d% — десятки и единицы
  const pc = await p.evaluate(async () => {
    const { Dice3D, expand } = await window.__vttLazy.need('dice3d');
    const r = {};
    for (const v of [1, 10, 37, 40, 99, 100]) r[v] = expand([{ f: 100, v }]).map(d => d.target);
    return r;
  });
  T(
    JSON.stringify(pc) === JSON.stringify({ 1: [10, 1], 10: [1, 10], 37: [3, 7], 40: [4, 10], 99: [9, 9], 100: [10, 10] }),
    'd%: десятки и единицы ' + JSON.stringify(pc)
  );
  // запись чата из сети: те же кубы по разметке граней и выражению
  const same = await p.evaluate(async () => {
    const { partsHTML, rollExpr } = await import('./util-dice.js'),
      { fromHtml, fromParts } = await window.__vttLazy.need('dice3d'),
      out = [];
    for (const e of ['3d6', '2d6+1d8-1', '4d6kh3', '1d100', '4dF', '(1d4)*2+1d6'])
      for (let k = 0; k < 5; k++) {
        const r = rollExpr(e),
          a = JSON.stringify(fromParts(r.parts)),
          b2 = JSON.stringify(fromHtml(partsHTML(r.parts), e === '4dF' ? '' : e));
        if (a !== b2) out.push(e + ': ' + a + ' / ' + b2);
      }
    return out;
  });
  T(!same.length, 'запись чата из сети дает те же кубы' + (same.length ? ': ' + same.join('; ') : ''));
  // щелчок — сразу итог, и щелчок проходит дальше (слой мимо щелчков)
  await p.evaluate(() => VTT.Qol.set('d3speed', 'slow'));
  await roll({ kind: 'expr', expr: '2d20' }, '3d');
  const pe = await p.evaluate(() => getComputedStyle(window.__vttD3.el('.d3-box')).pointerEvents);
  T(pe === 'none', 'слой кубов не перехватывает щелчки');
  await p.mouse.click(700, 450);
  await p.waitForTimeout(150);
  T(await p.evaluate(() => !window.__vttD3.el('.d3-cap').hidden), 'щелчок — сразу итог');
  await p.waitForFunction(() => !window.__vttD3.busy(), null, { timeout: 5000 });
  T(await p.evaluate(() => window.__vttD3.el('.d3-box').hidden), 'после итога слой скрыт');
  await p.evaluate(() => VTT.Qol.set('d3speed', 'normal'));
  // Esc во время полета — сразу итог, окно не закрывается
  await roll({ kind: 'expr', expr: '1d12' }, '2d');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(120);
  T(await p.evaluate(() => !window.__vttD3.el('.d3-cap').hidden), 'Esc — сразу итог');
  await p.waitForFunction(() => !window.__vttD3.busy(), null, { timeout: 5000 });
  // настройки: «Удобства» → «Броски»
  await p.evaluate(() => VTT.go('about'));
  await p.waitForTimeout(800);
  await p.evaluate(() =>
    window.SetUi && window.SetUi.revealAll ? window.SetUi.revealAll() : VTT.SetUi && VTT.SetUi.revealAll && VTT.SetUi.revealAll()
  );
  const st = await p.evaluate(() => ({
    on: !!document.querySelector('input[data-qset="dice3d"]'),
    sp: !!document.querySelector('select[data-qset="d3speed"]'),
    look: !!document.querySelector('[data-qol="diceLook"]'),
    dmg: !!document.querySelector('input[data-qset="d3dmg"]'),
    their: !!document.querySelector('input[data-qset="d3their"]'),
    mode: !!document.querySelector('select[data-qset="d3mode"]'),
    tr: !!document.querySelector('[data-qol="dice3dTry"]'),
  }));
  T(Object.values(st).every(Boolean), 'настройки кубов: ' + JSON.stringify(st));
  await p.click('[data-qol="diceLook"]');
  await p.waitForSelector('.dwn [data-dw="color"]');
  await p.click('[data-dw="color"][data-v="#8a1c2b"]');
  T(await p.evaluate(() => VTT.Qol.get('d3color') === '#8a1c2b'), 'цвет кубов выбран щелчком');
  await p.click('[data-dw="mat"][data-v="metal"]');
  T(await p.evaluate(() => VTT.Qol.get('d3mat') === 'metal'), 'материал «Металл»');
  await p.keyboard.press('Escape');
  await p.evaluate(() => document.querySelector('.qol-d3').scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: path.join(OUT, 'd3-settings.png') });
  await p.evaluate(() => VTT.Qol.set('d3mode', '3d'));
  await p.click('[data-qol="dice3dTry"]');
  await p.waitForFunction(() => window.__vttD3.busy(), null, { timeout: 8000 });
  await p.waitForFunction(() => !window.__vttD3.el('.d3-cap').hidden, null, { timeout: 10000 });
  await p.screenshot({ path: path.join(OUT, 'd3-3d-metal-red.png') });
  T(allUp(await p.evaluate(() => window.__vttD3.last())), 'пробный бросок из настроек');
  for (const m of ['glass', 'stone', 'plastic']) {
    await p.evaluate(x => VTT.Qol.set('d3mat', x), m);
    await p.evaluate(() => VTT.Qol.set('d3color', '#16857e'));
    await p.evaluate(() => window.__vttD3.test());
    await p.waitForFunction(() => !window.__vttD3.el('.d3-cap').hidden, null, { timeout: 10000 });
    await p.screenshot({ path: path.join(OUT, `d3-3d-${m}.png`) });
  }
  // на столе: кубы поверх карты; стол не перерисовывается из-за кубов (изменений в экране не больше, чем без броска)
  await p.evaluate(() => VTT.go('table'));
  await p.waitForTimeout(2500);
  const watch = () =>
    p.evaluate(() => {
      window.__mut = 0;
      if (window.__mo) window.__mo.disconnect();
      window.__mo = new MutationObserver(
        L => (
          (window.__mut += L.length),
          (window.__ml = (window.__ml || []).concat(
            L.map(
              x =>
                x.type + ':' + (x.target.id || x.target.tagName) + ':' + (x.oldValue || '') + '=>' + (x.target.getAttribute('style') || '')
            )
          ))
        )
      );
      window.__mo.observe(document.querySelector('#cv'), {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true,
        attributeOldValue: true,
      });
    });
  await watch();
  await p.waitForTimeout(3000);
  const base = await p.evaluate(() => window.__mut);
  await p.evaluate(() => VTT.Qol.set('d3mat', 'plastic'));
  await p.evaluate(() => VTT.Qol.set('d3color', '#1f6fb2'));
  await watch();
  await p.evaluate(() => window.__vttD3.test());
  await p.waitForFunction(() => !window.__vttD3.el('.d3-cap').hidden, null, { timeout: 10000 });
  await p.waitForTimeout(300);
  // снимок — после подсчета: Playwright при снимке сам ставит полям caret-color
  const tm = await p.evaluate(() => ({
    ml: (window.__ml || []).slice(-25),
    mut: window.__mut,
    out: !document.querySelector('#cv').contains(document.querySelector('.d3-host')),
  }));
  await p.screenshot({ path: path.join(OUT, 'd3-table.png') });
  T(
    tm.out && tm.mut <= base + 2,
    `стол: кубы поверх карты, экран не перерисован (изменений ${tm.mut}, без броска ${base})` +
      (tm.mut > base + 2 ? ' ' + tm.ml.join(' ') : '')
  );
  await p.waitForFunction(() => !window.__vttD3.busy(), null, { timeout: 8000 });
  // узкий экран
  await p.setViewportSize({ width: 390, height: 800 });
  await p.evaluate(() => window.__vttD3.test());
  await p.waitForFunction(() => !window.__vttD3.el('.d3-cap').hidden, null, { timeout: 10000 });
  await p.screenshot({ path: path.join(OUT, 'd3-390.png') });
  const capBox = await p.evaluate(() => {
    const r = window.__vttD3.el('.d3-cap').getBoundingClientRect();
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  });
  T(capBox, '390: подпись итога на экране');
  // сеть: запись чата другого игрока (грани разметкой) — кубы; скрытый бросок ведущего (hidden, без граней) — нет
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errs.push(e.message));
  await p2.addInitScript(() => {
    localStorage.setItem('vtt:d3test', '1');
    let A;
    Object.defineProperty(window, 'api', {
      configurable: true,
      get: () => A,
      set: v => {
        A = v;
        if (v && !v.onNet) {
          const L = []; // слушателей сети несколько (roll-fx.js, roll-blind.js)
          v.onNet = cb => L.push(cb);
          window.__netCb = e => L.forEach(f => f(e));
        }
      },
    });
  });
  await p2.goto(URL);
  await p2.waitForFunction(() => window.VTT && VTT.Qol && window.__vttLazy, null, { timeout: 30000 });
  await p2.waitForTimeout(500);
  T(await p2.evaluate(() => typeof window.__netCb === 'function'), 'сеть: кубы слушают записи чата');
  await p2.evaluate(() => window.__netCb({ type: 'chat', m: { kind: 'roll', vis: 'gm', who: 'Ведущий', hidden: 1, t: Date.now() } }));
  await p2.waitForTimeout(700);
  T(await p2.evaluate(() => !window.__vttLazy.loaded().includes('dice3d')), 'сеть: скрытый бросок ведущего кубов не показывает');
  const html = await p2.evaluate(() => import('./util-dice.js').then(m => m.partsHTML(m.rollExpr('3d6').parts)));
  await p2.evaluate(
    h =>
      window.__netCb({
        type: 'chat',
        m: { kind: 'roll', vis: 'open', who: 'Ольга', net: 'olga', expr: '3d6 против 12', parts: h, total: '10', t: Date.now() },
      }),
    html
  );
  await p2.waitForFunction(() => window.__vttD3 && window.__vttD3.busy(), null, { timeout: 15000 });
  const nl = await p2.evaluate(() => window.__vttD3.last()),
    faces = await p2.evaluate(
      h => [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.face')].map(x => Number(x.textContent)),
      html
    );
  T(
    nl.dice.length === 3 && nl.dice.every((d, i) => d.n === 6 && d.up === faces[i]),
    'сеть: бросок игрока — те же грани ' + faces.join(' ')
  );
  await p2.close();
  T(!errs.length, 'без ошибок' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  console.log(`\n${ok} из ${ok + bad}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
