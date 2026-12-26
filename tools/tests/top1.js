// top1: шапка при прокрутке (top-hide.js, решение автора 23.12.2026). Вниз — прячется, вверх — возвращается; щелчки по кнопкам,
// перерисовка и scrollTo ее не возвращают; наведение на край показывает ее, не меняя --top-h и холст стола; «Свернуть меню» помнится.
// Запуск (сервер на 8765): node tools/tests/top1.js [1440|390] [--shots — снимки в notes/top-hide-shots]
const { chromium } = require('playwright');
const path = require('path');
const ONLY = Number(process.argv.find(a => /^(1440|390)$/.test(a))) || 0,
  SHOTS = process.argv.includes('--shots'),
  DIR = path.join(__dirname, '..', '..', 'notes', 'top-hide-shots');
let bad = 0,
  n = 0;
async function run(b, W) {
  const p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage(),
    errs = [],
    T = ms => p.waitForTimeout(ms),
    ok = (name, c, info = '') => {
      n++;
      if (!c) bad++;
      console.log((c ? 'OK   ' : 'FAIL ') + W + ': ' + name + (c ? '' : ' ' + JSON.stringify(info)));
    };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(8000);
  const clean = () => p.evaluate(() => document.querySelectorAll('#wnCard, .gx-ov').forEach(x => x.remove()));
  // что видно: сколько шапки выше края окна, --top-h, место вкладок и содержимого
  const st = () =>
    p.evaluate(() => {
      const t = document.querySelector('header.top'),
        r = t.getBoundingClientRect(),
        tb = t.querySelector('.tabs'),
        v = document.querySelector('#view').getBoundingClientRect(),
        cv = document.querySelector('.tb canvas');
      return {
        up: Math.round(r.top) < -8,
        bottom: Math.round(r.bottom),
        h: Math.round(r.height),
        th: Math.round(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h'))),
        tabs: tb ? Math.round(tb.getBoundingClientRect().top) : null,
        tabsH: tb ? tb.offsetHeight : 0,
        view: Math.round(v.top + scrollY),
        y: Math.round(scrollY),
        cv: cv ? cv.clientWidth + 'x' + cv.clientHeight : '',
      };
    });
  const wheel = async (dy, k = 4) => {
    await p.mouse.move(W / 2, 600);
    for (let i = 0; i < k; i++) {
      await p.mouse.wheel(0, dy);
      await T(50);
    }
    await T(350);
  };
  // высокая страница: запас под листом, чтобы прокрутка была на любом экране
  const tall = () =>
    p.evaluate(() => {
      if (document.getElementById('t1pad')) return;
      const d = document.createElement('div');
      d.id = 't1pad';
      d.style.height = '2500px';
      document.body.append(d);
    });
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await T(1300);
  await clean();
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await T(1800);
  await p.evaluate(async () => {
    delete VTT.state.char.wiz;
    await api.charSave(VTT.state.char);
    document.querySelector('[data-tab="sheet"]').click();
  });
  await p.waitForSelector('#view [data-ptab="jt"]', { state: 'attached' });
  await T(700);

  // ---------- прокрутка и щелчки: журнал GURPS, страница после щелчка становится короче ----------
  await p.evaluate(() => document.querySelector('#view [data-ptab="jt"]').click());
  await T(500);
  // дата кампании свернута до кнопки (решение автора 26.12.2026)
  await p.evaluate(() => (document.querySelector('[data-calopen="1"]') || { click() {} }).click());
  await T(400);
  await p.evaluate(() => scrollTo(0, 0));
  await T(300);
  let s = await st();
  if (SHOTS && W === 1440) await p.screenshot({ path: path.join(DIR, 'top-1440-full.png') });
  ok('у начала страницы шапка видна', !s.up, s);
  await wheel(150);
  s = await st();
  ok('прокрутка вниз прячет, вкладки остаются', s.up && s.tabs >= -2 && s.y > 60, s);
  // «Готово» укорачивает страницу: программный сдвиг вверх
  const y0 = s.y;
  const done = await p.evaluate(() => {
    const x = [...document.querySelectorAll('#view button')].find(q => q.textContent.trim() === 'Готово' && q.getClientRects().length);
    if (x) x.scrollIntoView({ block: 'center' });
    return !!x;
  });
  await T(700);
  if (done) {
    const r = await p.evaluate(() => {
      const x = [...document.querySelectorAll('#view button')].find(q => q.textContent.trim() === 'Готово').getBoundingClientRect();
      return [x.x + x.width / 2, x.y + x.height / 2];
    });
    await p.mouse.click(...r);
    await T(700);
  }
  s = await st();
  ok('щелчок «Готово» в журнале шапку не возвращает', done && (s.up || s.y < 60), { done, y0, ...s });
  await tall();
  const clicks = async (name, sel) => {
    await p.evaluate(() => scrollTo(0, 0));
    await T(300);
    await wheel(120, 3);
    const L = await p.evaluate(q => {
      const o = [];
      document.querySelectorAll(q).forEach(x => {
        const r = x.getBoundingClientRect(),
          cx = r.x + r.width / 2,
          cy = r.y + r.height / 2,
          e = r.width && cy > 120 && cy < innerHeight - 90 && document.elementFromPoint(cx, cy);
        if (
          !e ||
          !(x === e || x.contains(e)) ||
          x.closest('nav, a') ||
          /удал|закры|импорт|экспорт|печать|окн|полный/i.test(x.textContent + (x.ariaLabel || ''))
        )
          return;
        o.push([cx, cy]);
      });
      return o.filter((_, i) => i % Math.ceil(o.length / 6) === 0);
    }, sel);
    let back = 0;
    for (const [x, y] of L) {
      await p.mouse.click(x, y);
      await T(120);
      // перерисовка короче на миг: страница дергается вверх и обратно
      await p.evaluate(() => {
        const y = scrollY;
        scrollTo(0, Math.max(70, y - 60));
        setTimeout(() => scrollTo(0, y), 60);
      });
      await T(200);
      const q = await st();
      if (!q.up && q.y >= 60) back++;
      await p.keyboard.press('Escape');
    }
    ok(`${name}: щелчки (${L.length}) шапку не возвращают`, L.length > 0 && !back, { back, n: L.length });
  };
  await p.evaluate(() => document.querySelector('#view [data-ptab="p1"]').click());
  await T(500);
  await clicks('лист GURPS', '#view button, #view input[type=checkbox]');
  await p.evaluate(() => VTT.go('about'));
  await T(900);
  await tall();
  await clicks('«Настройки»', '#view summary, #view input[type=checkbox], #view button');

  // ---------- scrollTo ----------
  await p.evaluate(() => scrollTo(0, 900));
  await wheel(100);
  await T(700);
  await p.evaluate(() => scrollTo(0, 300));
  await T(400);
  s = await st();
  ok('программный scrollTo вверх шапку не возвращает', s.up && s.y === 300, s);
  await p.evaluate(() => (scrollTo(0, 0), setTimeout(() => scrollTo(0, 400), 60)));
  await T(500);
  ok('рывок к началу и обратно — тоже', (await st()).up);
  await wheel(-60, 2);
  s = await st();
  ok('прокрутка вверх возвращает', !s.up && s.y > 60, s);
  await wheel(100);
  await p.evaluate(() => scrollTo(0, 0));
  await T(700);
  ok('страница осталась у начала — шапка полная', !(await st()).up);
  await p.mouse.click(W - 60, 700);
  await p.keyboard.press('Escape');
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.keyboard.press('PageDown');
  await T(600);
  ok('клавиша PageDown прячет', (await st()).up);

  // ---------- наведение ----------
  if (W > 700) {
    await wheel(100);
    const a = await st();
    const at = await p.evaluate(() => {
      const r = document.querySelector('.tabs .tab.on .tab-b').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await p.mouse.move(at[0], at[1]);
    await T(700);
    const c = await st();
    ok('наведение на вкладку ее не сдвигает', c.tabs === a.tabs && c.up, c);
    await p.mouse.move(W / 2, 2);
    await T(600);
    const d = await st();
    ok('наведение на верхний край показывает шапку', !d.up && d.bottom === d.h, d);
    ok('--top-h и содержимое на месте', d.th === a.th && d.view === a.view && d.y === a.y, { a, d });
    if (SHOTS) await p.screenshot({ path: path.join(DIR, 'top-1440-hover.png') });
    await p.mouse.move(W / 2, 600);
    await T(900);
    ok('курсор ушел — шапка спряталась', (await st()).up);
    await p.mouse.move(W - 200, a.tabs + 14);
    await T(700);
    ok('пустое место строки вкладок тоже показывает', !(await st()).up);
    await p.click('#hdrQ');
    await p.mouse.move(W / 2, 600);
    await T(900);
    ok('пока фокус в поиске, не уходит', !(await st()).up);
    await p.evaluate(() => document.activeElement.blur());
    await T(900);
    ok('фокус снят — ушла', (await st()).up);
  }

  // ---------- «Свернуть меню» ----------
  await p.evaluate(() => scrollTo(0, 0));
  await T(700);
  const full = await st();
  const btn = await p.$eval('#topFold', x => {
    const r = x.getBoundingClientRect(),
      t = document.querySelector('.tabs').getBoundingClientRect();
    return {
      al: x.getAttribute('aria-label'),
      ex: x.getAttribute('aria-expanded'),
      free: t.right <= r.left + 1,
      in: r.right <= innerWidth && r.width >= 24,
    };
  });
  ok('кнопка в углу, вкладки под нее не заходят', btn.al === 'Свернуть меню' && btn.ex === 'true' && btn.free && btn.in, btn);
  await p.click('#topFold');
  await p.mouse.move(W / 2, 600);
  await T(500);
  s = await st();
  const isFold = q => q.up && Math.abs(q.tabs) <= 2 && q.y === 0 && q.th === q.bottom;
  ok('свернута: у начала страницы видны одни вкладки', isFold(s), s);
  ok('содержимое поднялось без пустой полосы', full.view - s.view === full.h - s.bottom, { full, s });
  if (SHOTS && W === 1440) await p.screenshot({ path: path.join(DIR, 'top-1440-folded.png') });
  await wheel(100);
  await wheel(-300);
  ok('прокрутка вверх свернутую не раскрывает', (await st()).up);
  await p.reload();
  await T(1600);
  await clean();
  s = await st();
  ok('после перезагрузки свернута', isFold(s), s);
  const lab = await p.$eval('#topFold', x => [x.getAttribute('aria-label'), x.getAttribute('aria-expanded')].join());
  ok('подпись «Закрепить меню»', lab === 'Закрепить меню,false', lab);

  // ---------- стол: холст ----------
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await T(1500);
  const t0 = await st();
  if (t0.up) {
    ok(
      'стол доходит до низа окна',
      await p.evaluate(() => Math.abs(document.querySelector('.tb').getBoundingClientRect().bottom - innerHeight) <= 2)
    );
    if (W > 700) {
      await p.mouse.move(W / 2, 2);
      await T(600);
      const t1 = await st();
      ok('стол: наведение показывает шапку, холст прежний', !t1.up && t1.cv === t0.cv && !!t0.cv && t1.view === t0.view, { t0, t1 });
      await p.mouse.move(W / 2, 600);
      await T(900);
    }
  } else ok('стол без своей строки вкладок: шапка целиком', t0.bottom === t0.h, t0);
  await p.evaluate(() => VTT.go('home'));
  await T(900);
  await clean();
  await p.click('#topFold');
  await p.mouse.move(W / 2, 600);
  await T(500);
  s = await st();
  ok('повторное нажатие закрепляет обратно', !s.up && s.th === s.h && s.view === s.h, s);
  ok('нет ошибок страницы', !errs.length, errs.slice(0, 3));
}
(async () => {
  const b = await chromium.launch();
  if (SHOTS) require('fs').mkdirSync(DIR, { recursive: true });
  try {
    await Promise.all((ONLY ? [ONLY] : [1440, 390]).map(W => run(b, W)));
  } catch (e) {
    bad++;
    console.log('FAIL ' + String(e.message).split('\n')[0]);
  }
  console.log(`top1: ${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
