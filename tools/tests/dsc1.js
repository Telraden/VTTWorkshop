// Кнопка «описание» в строках черт GURPS и АвПП (замечание автора 14.12.2026): у каждой строки с длинным текстом кнопка
// стоит на одном месте справа, текст в строке обрезан на одном числе знаков; при наведении на строку — одна своя плашка
// с описанием, без системной подсказки title у строки и ее частей.
// Снимки списка черт (эльф крови паладин, 1440 и 390) — в notes/desc-btn-shots/<метка>-*.png с ключом --shots <метка>.
// Запуск (нужен сервер на 8765): node tools/tests/dsc1.js [--shots before|after]
const path = require('path');
const { chromium } = require('playwright');
const si = process.argv.indexOf('--shots'),
  TAG = si > 0 ? process.argv[si + 1] || 'after' : '',
  OUT = path.join(__dirname, '..', '..', 'notes', 'desc-btn-shots');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }),
      p = await ctx.newPage(),
      W = (ms = 400) => p.waitForTimeout(ms);
    p.on('pageerror', e => errs.push(e.message));
    p.on('dialog', d => d.accept());
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    await p.evaluate(async () => {
      const A = await VTT.Sys.get('avpp'),
        L = await GURPS4.lib(A);
      A.lib = A.lib || L;
      const d = {
        total: 250,
        tl: 3,
        attrs: {},
        traits: [],
        skills: [],
        spells: [],
        equip: [],
        conds: [],
        origin: { race: 'эльф-крови', cls: 'паладин' },
      };
      GURPS4.applyOrigin(A, d);
      GURPS4.calc(d);
      await api.charSave({ id: 'dsc1', name: 'Паладин', system: 'avpp', data: d, updated: new Date().toISOString() });
    });
    await p.reload();
    await W(1500);
    await p.evaluate(() => VTT.go('char', { charId: 'dsc1', tab: 'sheet' }));
    await W(1200);
    const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab));
    for (const t of ['', ...tabs]) {
      if (t) await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
      await W(300);
      if (await p.$('.g-grpd li[data-grec]')) break;
    }
    const sec = await p.$('.g-grpd');
    await sec.scrollIntoViewIfNeeded();
    await W(300);
    const blk = await p.evaluateHandle(() => document.querySelector('.g-grpd').closest('section') || document.querySelector('.g-grpd'));
    if (TAG) await blk.screenshot({ path: path.join(OUT, `${TAG}-traits-${w}.png`) });
    // строки: кнопка «описание», ее место справа, длина видимого краткого текста
    const R = await p.evaluate(() =>
      [...document.querySelectorAll('.g-grpd li[data-grec]')].map(li => {
        const sm = li.querySelector('.g-tsum'),
          bt = li.querySelector('.g-td > summary'),
          r = bt && bt.getBoundingClientRect(),
          pts = li.querySelector(':scope > b').getBoundingClientRect();
        const titled = [li, ...li.querySelectorAll('*')].filter(
          x => x.hasAttribute('title') && !x.matches('button, .g-lock, [role="img"]')
        );
        return {
          n: (li.querySelector('.nm2 > span, .nm2') || li).textContent.trim().slice(0, 40),
          sum: sm ? sm.textContent.replace(/^\s*·\s*/, '') : '',
          cut: sm ? sm.dataset.cut === '1' : false,
          btn: !!bt,
          gap: r ? Math.round(pts.left - r.right) : null,
          titled: titled.length,
        };
      })
    );
    const MAX = await p.evaluate(async () => (await import('./reg.js')).G$.GurpsSheetCut || 0);
    ok(`${w}: строк черт есть`, R.length >= 8, R.length);
    ok(
      `${w}: у строк с обрезанным текстом есть «описание»`,
      R.filter(r => r.cut).every(r => r.btn),
      JSON.stringify(R.filter(r => r.cut && !r.btn))
    );
    ok(
      `${w}: краткий текст не длиннее предела (${MAX})`,
      MAX > 0 && R.every(r => r.sum.length <= MAX + 1),
      R.map(r => r.sum.length).join(',')
    );
    if (w === 1440) {
      const gaps = R.filter(r => r.btn).map(r => r.gap);
      ok('1440: кнопка «описание» на одном месте справа', gaps.length && Math.max(...gaps) - Math.min(...gaps) <= 2, gaps.join(','));
    }
    // «описание ▾» у обрезанной строки раскрывает полный текст
    const full = await p.evaluate(async () => {
      const li = [...document.querySelectorAll('.g-grpd li[data-grec]')].find(x => x.querySelector('.g-tsum[data-cut]'));
      li.querySelector('.g-td > summary').click();
      await new Promise(r => setTimeout(r, 200));
      const d = li.querySelector('.g-td'),
        f = d && d.querySelector('.g-tfull, p');
      return { open: !!(d && d.open), len: f ? f.textContent.length : 0, cut: li.querySelector('.g-tsum').textContent.length };
    });
    ok(`${w}: «описание» раскрывает полный текст`, full.open && full.len > full.cut, JSON.stringify(full));
    ok(
      `${w}: в строках нет системных title`,
      R.every(r => !r.titled),
      JSON.stringify(R.filter(r => r.titled).map(r => r.n))
    );
    // наведение: одна своя плашка, системной нет
    if (w === 1440) {
      const li = await p.$$('.g-grpd li[data-grec]');
      const tg = await li[1].$('.nm2 > span, .nm2');
      await tg.hover();
      await W(300);
      await p.mouse.move(5, 5);
      await W(100);
      await tg.hover();
      await W(600);
      const T0 = await p.evaluate(() => document.querySelectorAll('.tip, .ui-tip').length);
      ok('1440: своя плашка описания появилась сразу', T0 === 1, T0);
      await W(2600);
      const T = await p.evaluate(() => ({
        n: document.querySelectorAll('.tip, .ui-tip').length,
        title: document.querySelector('.g-grpd li[data-grec]:nth-child(2) [title]') ? 1 : 0,
      }));
      if (TAG) await p.screenshot({ path: path.join(OUT, `${TAG}-hover-${w}.png`) });
      ok('1440: при наведении на строку одна плашка', T.n === 1, JSON.stringify(T));
    }
    await ctx.close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
