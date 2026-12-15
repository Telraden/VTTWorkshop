// Главная (новый интерфейс, 15.12.2026): порядок блоков списка персонажей и проверка наслоений.
// Порядок: вкладки кампаний → сведения о кампании → «Персонажи» и действия → поиск и порядок → действия над выбранными → список.
// На 1920, 1440, 1280 и 390, в «Все» и в кампании с выбранным персонажем, и в разделах «Играть» и «Инструменты»:
// кнопки, поля и строки не налезают друг на друга, не выходят за блок и окно, нет прокрутки вбок; подпись строки списка
// на узком экране переносится, а не обрезается. Запуск: node tools/tests/hom1.js (сервер на 8765). Снимки — tools/tests/hom1/.
const { chromium } = require('playwright');
const fs = require('fs'),
  path = require('path');
const SHOTS = path.join(__dirname, 'hom1');
fs.mkdirSync(SHOTS, { recursive: true });
const out = [],
  errs = [];
const ok = (n, c, d) => out.push((c ? 'OK   ' : 'FAIL ') + n + (d !== undefined && !c ? ' ' + d : ''));
// наслоения среди «листьев» внутри root: кнопки, поля, подписи, строки списка, заголовки
function probe(rootSel) {
  const root = document.querySelector(rootSel);
  if (!root || !root.getClientRects().length) return { none: true };
  const R = root.getBoundingClientRect(),
    bad = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('прокрутка страницы вбок');
  const L = [...root.querySelectorAll('button, input, select, summary, h2, .citem, .mnu-hsec, .mnu-tile, .sys')].filter(
    e =>
      e.getClientRects().length &&
      getComputedStyle(e).visibility !== 'hidden' &&
      !e.closest('[hidden]') &&
      e.type !== 'checkbox' &&
      // внутри закрытого <details> видна только его строка summary
      !(e.closest('details:not([open])') && !e.closest('summary'))
  );
  const leaves = L.filter(e => !L.some(o => o !== e && e.contains(o)));
  const nm = e => (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 22);
  const bx = leaves.map(e => [e, e.getBoundingClientRect()]);
  for (const [e, r] of bx) {
    if (r.width < 1) continue;
    if (r.right > Math.min(R.right, innerWidth) + 1 || r.left < Math.max(R.left, 0) - 1) bad.push('за краем: ' + nm(e));
  }
  for (let i = 0; i < bx.length; i++)
    for (let j = i + 1; j < bx.length; j++) {
      const [a, A] = bx[i],
        [b, B] = bx[j];
      const w = Math.min(A.right, B.right) - Math.max(A.left, B.left),
        h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
      if (w > 2 && h > 2) bad.push(`наслоение: ${nm(a)} / ${nm(b)}`);
    }
  return { bad: [...new Set(bad)].slice(0, 6) };
}
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [390, 844],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(w + ': ' + e.message));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(async () => {
      const x = document.querySelector('#wnCard');
      if (x) x.remove();
      for (const [i, s] of [
        ['gurps4', 'Арвен из Долгой долины с очень длинным именем'],
        ['avpp', 'Торгар'],
      ].entries()) {
        const S = await VTT.Sys.get(s[0]);
        await api.charSave({
          id: 'hom1-' + i,
          system: s[0],
          name: s[1],
          campaign: 'Кабестан',
          data: GURPS4.blank(S),
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        });
      }
      VTT.go('home');
    });
    await p.waitForTimeout(1500);
    // ---------- «Все» ----------
    const ord = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('#hRoster > *')]
          .filter(e => e.getClientRects().length && (e.id !== 'chub' || e.innerHTML) && (e.id !== 'cbatch' || e.innerHTML))
          .map(e => e.id || e.className.split(' ').find(c => /^(h-head|hfilter)$/.test(c)) || e.className)
      );
    const o1 = await ord();
    ok(`${w} «Все»: вкладки → «Персонажи» → поиск → список`, o1.join() === 'ctabs,h-head,hfilter,clist', o1.join());
    let pr = await p.evaluate(probe, '#hRoster');
    ok(`${w} «Все»: без наслоений и выхода за край`, !pr.none && !pr.bad.length, JSON.stringify(pr));
    // ---------- кампания и выбранный персонаж ----------
    await p.click('#ctabs .ctab:nth-child(2)');
    await p.waitForTimeout(600);
    await p.click('.clist input[type=checkbox]');
    await p.waitForTimeout(500);
    const o2 = await ord();
    ok(
      `${w} кампания: вкладки → сведения → «Персонажи» → поиск → выбранные → список`,
      o2.join() === 'ctabs,chub,h-head,hfilter,cbatch,clist',
      o2.join()
    );
    pr = await p.evaluate(probe, '#hRoster');
    ok(`${w} кампания: без наслоений и выхода за край`, !pr.bad.length, JSON.stringify(pr));
    if (w < 600) {
      const cut = await p.evaluate(() =>
        [...document.querySelectorAll('.clist .copen small')].some(
          s => s.scrollWidth > s.clientWidth + 1 || getComputedStyle(s).whiteSpace === 'nowrap'
        )
      );
      ok(`${w} подпись строки списка переносится, а не обрезается`, !cut);
    }
    await p.screenshot({ path: path.join(SHOTS, `roster-${w}.png`), fullPage: true });
    // ---------- другие разделы главной ----------
    for (const sec of ['play', 'tools']) {
      const btn = await p.$(`.mnu-hsec[data-mnuhsec="${sec}"]`);
      if (!btn) continue;
      await btn.click();
      await p.waitForTimeout(600);
      if ((await p.evaluate(() => VTT.state.view)) !== 'home') {
        await p.evaluate(() => VTT.go('home'));
        await p.waitForTimeout(800);
        continue;
      }
      pr = await p.evaluate(probe, '.home.mnuh');
      ok(`${w} раздел «${sec}»: без наслоений и выхода за край`, !pr.none && !pr.bad.length, JSON.stringify(pr));
      await p.screenshot({ path: path.join(SHOTS, `${sec}-${w}.png`), fullPage: true });
    }
    await p.close();
  }
  ok('без ошибок страницы', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length;
  console.log(`hom1: ${out.length - f} из ${out.length}`);
  await b.close();
  process.exit(f ? 1 : 0);
})();
