// Фигурка вместо портрета (27.12.2026, app/fig-*.js): отметка у токена, лист всех систем, поворот мышью и пальцем,
// протяжка — не щелчок, холст убирается, обложка страницы лора. Нужен сервер на 8765. Снимки — tools/tests/out/fgp1-*.png
const { chromium } = require('playwright');
const path = require('path');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
let n = 0,
  bad = 0;
const ok = (t, c, x = '') => {
  n++;
  if (!c) bad++;
  console.log(`${c ? 'OK  ' : 'FAIL'} ${t}${c ? '' : ' ' + JSON.stringify(x)}`);
};
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }),
    errs = [],
    shot = k => p.screenshot({ path: path.join(__dirname, 'out', `fgp1-${k}.png`) });
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  await p.goto(URL0);
  await p.waitForTimeout(1500);
  const st = () =>
    p.evaluate(async () => {
      const { need } = await import('./lazy.js');
      return { v: (await need('figView')).FigView.state(), cv: !!document.querySelector('.fig3-cv') };
    });
  for (const sys of ['fom2', 'gurps4', 'avpp', 'dnd2024', 'pf2e']) {
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(600);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await p.waitForTimeout(1800);
    const id = await p.evaluate(async () => {
      const c = state.char;
      c.name = 'Мерлин';
      if (window.GURPS4 && c.data && GURPS4.setPhase && /gurps|avpp/.test(c.system)) GURPS4.setPhase(c.data, 'play');
      delete c.wiz;
      c.token = { ...(c.token || {}), fig: 'mage', pm: true };
      await api.charSave(c);
      return c.id;
    });
    await p.evaluate(i => VTT.go('char', { charId: i, tab: 'sheet' }), id);
    await p.waitForTimeout(1500);
    if (/gurps|avpp/.test(sys)) await p.locator('button:visible', { hasText: 'Карточка' }).first().click();
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const L = [...document.querySelectorAll('.portrait img')].filter(i => i.offsetWidth);
      return L.map(i => [i.getAttribute('src'), i.offsetWidth, i.offsetHeight]);
    });
    const hd = await p.evaluate(() => (document.querySelector('.shead .sh-pic img') || { getAttribute: () => '' }).getAttribute('src'));
    ok(`${sys}: и на значке в шапке листа`, hd === 'assets/models/fig-mage.webp', hd);
    ok(`${sys}: на листе фигурка вместо портрета`, r.length && r[0][0] === 'assets/models/fig-mage.webp', r);
    if (process.env.DBG) await shot('s-' + sys);
    if (sys !== 'fom2') continue;
    const box = await p.locator('.portrait img').first().boundingBox();
    const cx = box.x + box.width / 2,
      cy = box.y + box.height / 2;
    await shot('pic');
    await p.mouse.move(cx, cy);
    await p.waitForFunction(() => document.querySelector('.fig3-cv'), null, { timeout: 8000 }).catch(() => 0);
    let s = await st();
    ok('курсор на портрете — живая модель', s.cv && s.v && s.v.key === 'mage', s);
    await shot('live');
    await p.mouse.down();
    await p.mouse.move(cx + 40, cy, { steps: 5 });
    s = await st();
    ok('протяжка поворачивает', s.v && s.v.yaw > 0.3, s);
    await shot('turn');
    await p.mouse.up();
    await p.waitForTimeout(400);
    ok('протяжка не открывает выбор портрета', await p.evaluate(() => !document.querySelector('#mdl, .libw, .wf-win')));
    await p.mouse.move(5, 5);
    await p.waitForTimeout(900);
    s = await st();
    ok('курсор ушел — снова картинка', !s.cv && !s.v && (await p.evaluate(() => !document.querySelector('.fig3-on'))), s);
    // отметка и плитки в «Экспорте»
    await p.evaluate(async () => {
      const m = await import('./token-fig.js');
      const c = state.char,
        t = { charId: 'нет', fig: 'orc' };
      window.__q = [
        m.setPm(t, true),
        t.pm,
        m.pmOf(t),
        m.setPm(t, false),
        'pm' in t,
        /data-tkpm/.test(m.figHtml('orc', true)),
        /data-tkpm/.test(m.figHtml('', true)),
        /data-tkpm/.test(m.figHtml('orc', null)),
        c.token.pm,
      ];
    });
    const q = await p.evaluate(() => window.__q);
    ok(
      'отметка у статиста ставится и снимается, без фигурки ее нет',
      JSON.stringify(q) === '[false,true,true,false,false,true,false,false,true]',
      q
    );
  }
  // обложка страницы лора
  await p.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="zz" style="position:fixed;inset:200px 0 0 300px;z-index:9000;background:#111"><img class="lr-cover" src="assets/models/fig-orc.webp" alt=""></div>'
    );
  });
  await p.waitForTimeout(300);
  const bx = await p.locator('#zz img').boundingBox();
  await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
  await p.waitForTimeout(700);
  const z = await st();
  ok('обложка поворачивается так же', z.cv && z.v.key === 'orc' && bx.height === 300, [z, bx]);
  await shot('cover');
  await p.evaluate(() => document.querySelector('#zz').remove());
  await p.waitForTimeout(300);
  ok('картинка исчезла — холст убран', !(await st()).cv);
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3));
  await b.close();
  console.log(`fgp1: ${n - bad} из ${n}${bad ? ' — ЕСТЬ ОШИБКИ' : ' OK'}`);
  process.exit(bad ? 1 : 0);
})();
