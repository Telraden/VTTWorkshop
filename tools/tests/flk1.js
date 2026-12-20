// Мигание при смене раздела листа (замечание автора 15.12.2026: «при мотании разделов все моргает … найди ошибку и везде поправь»).
// Для каждого раздела: элементы вне страницы раздела (шапка, полоса очков, «Избранное», кнопки окон, рамка листа)
// не покидают документ (ни удалены, ни переставлены); ни в одном кадре лист не пропадает; картинки заново не грузятся. GURPS и АвПП в видах «Старый»
// и «Новый», D&D, PF2e, FoM2. Запуск (сервер на 8765): node tools/tests/flk1.js [--measure]
const { chromium } = require('playwright');
const MEASURE = process.argv.includes('--measure');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c && !MEASURE ? '' : i));
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  // flk-g и flk-a — прежний вид листа с вкладками (view = 'tabs'): по умолчанию с 20.12.2026 «Новый»
  const CH = [
    ['flk-g', 'gurps4', 'tabs'],
    ['flk-a', 'avpp', 'tabs'],
    ['flk-aw', 'avpp', 'witcher'],
    ['flk-gw', 'gurps4', 'witcher'],
    ['flk-d', 'dnd2024', ''],
    ['flk-p', 'pf2e', ''],
    ['flk-f', 'fom2', ''],
  ];
  await p.evaluate(async CH => {
    for (const [id, sys, view] of CH) {
      const S = await Sys.get(sys),
        E = VTT.engines ? VTT.engines[S.engine] : null,
        blank = (window.ENGINES || {})[S.engine] || E;
      const c = {
        id,
        system: sys,
        name: 'Мигание ' + sys + (view ? ' ' + view : ''),
        texts: [],
        facts: [],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
      if (view) c.view = view;
      c.data = blank && blank.blank ? blank.blank(S) : sys === 'avpp' || sys === 'gurps4' ? GURPS4.blank(S) : {};
      await api.charSave(c);
    }
  }, CH);
  await p.reload();
  await p.waitForTimeout(1500);
  for (const [id, , view] of CH) {
    await p.click('#goHome');
    await p.waitForTimeout(500);
    await p.click(`[data-open="${id}"]`);
    await p.waitForTimeout(1500);
    const tabs = await p.$$eval('.stabs [data-ptab], .wv-tabs [data-ptab]', L => [...new Set(L.map(x => x.dataset.ptab))]);
    if (!tabs.length) {
      ok(`${id}: разделы листа найдены`, false, 'нет [data-ptab]');
      continue;
    }
    let worstNew = 0,
      worstSrc = '',
      blankFrames = 0,
      imgLoads = 0,
      imgSrc = [],
      worstTab = '',
      ms = [];
    // два круга по разделам: в первом картинки раздела грузятся впервые, во втором — уже не должны
    const seq = [...tabs.slice(1), tabs[0], ...tabs.slice(1), tabs[0]];
    for (let si = 0; si < seq.length; si++) {
      const t = seq[si],
        second = si >= tabs.length;
      await p.evaluate(() => {
        // метка на всех элементах вне страницы раздела; кадры, где листа нет; новые загрузки картинок
        const page = () =>
          document.querySelector('#cv .sheet .spage, #cv .sheet .wv-page, #cv .sheet .stab-body, #cv .sheet [data-page-body]');
        window.__flkSrc = [];
        window.__flk = { blank: 0, run: true, loads: 0, t0: performance.now(), gone: 0, goneS: [] };
        // узлы вне страницы раздела: шапка, вкладки, полоса очков, «Избранное», кнопки окон, рамка листа
        const keepSel = '.shead, .sheet > .stabs, .srail, .sh-pts, .fav-box, .wv-nav, .wv-dots, .sheet-bg, .side-art',
          view = document.querySelector('#view');
        for (const el of view.querySelectorAll('*')) {
          el.__old = 1;
          el.__out = !!el.closest(keepSel) || !el.closest('#cv .sheet');
        }
        // узел вне страницы покинул документ (даже если вернулся) — его перерисовка видна как мигание
        window.__flkMO && window.__flkMO.disconnect();
        window.__flkMO = new MutationObserver(L => {
          for (const m of L)
            for (const n of m.removedNodes)
              if (n.nodeType === 1)
                for (const x of [n, ...n.querySelectorAll('*')]) if (x.__out) (window.__flkGone || (window.__flkGone = new Set())).add(x);
        });
        window.__flkMO.observe(view, { childList: true, subtree: true });
        const tick = () => {
          if (!window.__flk.run) return;
          if (!document.querySelector('#cv .sheet')) window.__flk.blank++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        window.__flkPO && window.__flkPO.disconnect();
        window.__flkPO = new PerformanceObserver(l => {
          const E = l.getEntries().filter(e => e.initiatorType === 'img');
          window.__flk.loads += E.length;
          (window.__flkSrc || (window.__flkSrc = [])).push(...E.map(e => e.name.split('/').slice(-2).join('/')));
        });
        window.__flkPO.observe({ type: 'resource' });
      });
      await p.click(`[data-ptab="${t}"]`);
      await p.waitForTimeout(400);
      const r = await p.evaluate(() => {
        window.__flk.run = false;
        window.__flkMO.disconnect();
        // мигание: узел вне страницы вынут и вставлен снова (он же на экране) или пересоздан целый блок (5 и больше элементов);
        // мелкая метка, ушедшая с прежней вкладки на новую, — это само переключение
        const G = [...(window.__flkGone || [])];
        window.__flkGone = null;
        const bad = G.filter(
          x => x.isConnected || (!x.isConnected && x.getElementsByTagName('*').length >= 4 && !G.includes(x.parentElement))
        );
        window.__flk.gone = bad.length;
        window.__flk.goneS = bad
          .slice(0, 6)
          .map(x => x.tagName.toLowerCase() + '.' + String(x.className && x.className.baseVal == null ? x.className : '').split(' ')[0]);
        return {
          n: window.__flk.gone,
          src: window.__flk.goneS.join(' '),
          blank: window.__flk.blank,
          // картинки самой страницы раздела (манекен «Инвентаря») при ее открытии грузятся заново — это не мигание;
          // считаются только картинки вне страницы: шапка, портрет, рамка листа, вкладки
          loads: (window.__flkSrc || []).filter(n => {
            const inPage = [...document.querySelectorAll('#cv .sheet img, #cv .sheet image')].some(
              i =>
                !i.closest('.shead, .sheet > .stabs, .srail, .sh-pts, .fav-box, .wv-nav, .wv-dots, .sheet-bg, .side-art') &&
                (i.getAttribute('src') || i.getAttribute('href') || '').endsWith(n)
            );
            return !inPage;
          }).length,
          ms: Math.round(performance.now() - window.__flk.t0),
        };
      });
      if (r.n > worstNew) {
        worstNew = r.n;
        worstSrc = r.src;
        worstTab = t;
      }
      blankFrames += r.blank;
      if (second) imgLoads += r.loads;
      if (second && r.loads) imgSrc.push(...(await p.evaluate(() => window.__flkSrc || [])));
      ms.push(r.ms);
    }
    const lab = `${id}${view ? ' (' + view + ')' : ''}`;
    if (MEASURE) console.log(lab, JSON.stringify({ worstNew, worstTab, worstSrc, blankFrames, imgLoads }));
    ok(`${lab}: смена разделов — узлы вне страницы раздела не покидают документ`, worstNew === 0, `${worstNew} (${worstTab}): ${worstSrc}`);
    ok(`${lab}: ни в одном кадре лист не пропадает`, blankFrames === 0, String(blankFrames));
    ok(`${lab}: картинки заново не грузятся`, imgLoads === 0, imgLoads + ' ' + imgSrc.join(' '));
  }
  // полоса очков в шапке после смены разделов (шапка сверяется на месте, а полоса рисуется в живую): переключатель работает
  await p.click('#goHome');
  await p.waitForTimeout(400);
  await p.click('[data-open="flk-g"]');
  await p.waitForTimeout(1200);
  for (const t of await p.$$eval('.stabs [data-ptab]', L => L.map(x => x.dataset.ptab).slice(0, 3))) {
    await p.click(`.stabs [data-ptab="${t}"]`);
    await p.waitForTimeout(300);
  }
  const pm = async () => p.$eval('.shead .sh-ptsw', w => w.className + '|' + document.querySelectorAll('.sh-ptsw').length);
  const m0 = await pm();
  await p.click('.shead .sh-ptsw [data-ptsv]:not([data-ptsv="min"])');
  await p.waitForTimeout(300);
  const m1 = await pm();
  await p.click('.stabs [data-ptab]');
  await p.waitForTimeout(400);
  const m2 = await pm();
  ok(
    'полоса очков: переключатель работает после смены разделов, полоса одна',
    m0 !== m1 && m1 === m2 && /\|1$/.test(m2),
    [m0, m1, m2].join(' → ')
  );
  // сторож полной перерисовки (ui-morph.js): за все переходы ни одной записи innerHTML, после которой те же куски вернулись заново
  for (const v of ['about', 'home', 'systems', 'lore', 'home', 'table', 'home']) {
    await p.evaluate(v => VTT.go(v), v);
    await p.waitForTimeout(500);
  }
  const R = await p.evaluate(() => window.__vttRedraw || []);
  ok(
    'сторож: полных перерисовок без изменений нет (листы, вкладки листа, экраны)',
    !R.length,
    R.slice(0, 4)
      .map(r => `${r.el} ${r.same}: ${r.where}`)
      .join(' | ')
  );
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`flk1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
