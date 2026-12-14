// Компендиум и оформление (0.037): числа на вкладках типов следуют за поиском, поиск без учета «ё»;
// свой цвет «Фон» доходит до шапки и полосы вкладок, текст активной вкладки читается.
// Запуск (нужен сервер): node tools/tests/msc3.js; адрес — VTT_URL (по умолчанию http://localhost:8765/index.html)
const { chromium } = require('playwright');
const URL = process.env.VTT_URL || 'http://localhost:8765/index.html';
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  await p.goto(URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    // ---------- компендиум ----------
    await p.keyboard.press('Control+q');
    await p.waitForSelector('.cp-tabs [data-cpty]');
    await p.waitForTimeout(500);
    const tabs = () =>
      p.$$eval('.cp-tabs [data-cpty]', a => a.map(x => [x.dataset.cpty, Number((x.querySelector('small') || {}).textContent || 0)]));
    const found = async () => Number(((await p.textContent('.cp-n')) || '').replace(/\D+/g, ''));
    const q = async s => {
      await p.fill('.cp-q', s);
      await p.waitForTimeout(500);
    };
    await q('zzqqxxнет');
    let T = await tabs();
    ok('ничего не найдено: на всех вкладках 0', T.every(([, n]) => n === 0) && (await found()) === 0, JSON.stringify(T));
    await q('е');
    T = await tabs();
    const all = (T.find(([k]) => k === '') || [0, -1])[1],
      sum = T.filter(([k]) => k).reduce((s, [, n]) => s + n, 0);
    ok('вкладки: сумма по типам = «Все» = «Найдено»', all > 0 && all === sum && all === (await found()), `все ${all}, сумма ${sum}`);
    const e1 = await found();
    await q('ё');
    ok('компендиум: «ё» ищет как «е»', (await found()) === e1, e1 + ' / ' + (await found()));
    await q('Е');
    ok('компендиум: регистр не важен', (await found()) === e1);
    // вкладка типа: число на ней = найдено при выбранном типе
    const ty = T.find(([k, n]) => k && n > 0);
    await p.click(`.cp-tabs [data-cpty="${ty[0]}"]`);
    await p.waitForTimeout(500);
    ok('выбранная вкладка: ее число = «Найдено»', (await found()) === ty[1], ty.join(':') + ' / ' + (await found()));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);

    // ---------- свой цвет фона ----------
    await p.evaluate(() => VTT.go('about'));
    await p.waitForTimeout(400);
    await p.evaluate(() => VTT.SetUi && VTT.SetUi.revealAll());
    await p.waitForSelector('input[data-uic="bg"]');
    const before = await p.$eval('.top', e => getComputedStyle(e).backgroundColor);
    await p.$eval('input[data-uic="bg"]', e => {
      e.value = '#dceaf5';
      e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.waitForTimeout(500);
    const C = await p.evaluate(() => {
      // цвет в виде rgb()/rgba() или color(srgb r g b / a); полупрозрачный — смешать с фоном страницы под ним
      const parse = s => {
        const n = (s.match(/\d*\.?\d+/g) || []).map(Number),
          srgb = /^color\(srgb/.test(s),
          c = n.slice(0, 3).map(v => (srgb ? v * 255 : v)),
          a = /\//.test(s) || /^rgba/.test(s) ? n[3] : 1;
        return [c, a == null ? 1 : a];
      };
      const under = parse(getComputedStyle(document.body).backgroundColor)[0];
      const rgb = s => {
        const [c, a] = parse(s);
        return c.map((v, i) => v * a + under[i] * (1 - a));
      };
      const lum = c =>
        c
          .map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const top = getComputedStyle(document.querySelector('.top')).backgroundColor,
        on = document.querySelector('.tabs > .tab.on'),
        tab = on ? getComputedStyle(on) : null,
        bg = getComputedStyle(document.body).backgroundColor;
      return {
        top,
        bg,
        topL: lum(rgb(top)),
        tabCr: tab ? cr(rgb(tab.color), rgb(tab.backgroundColor)) : null,
        txtCr: cr(rgb(getComputedStyle(document.body).color), rgb(bg)),
        topCr: cr(rgb(getComputedStyle(document.querySelector('.top')).color), rgb(top)),
      };
    });
    ok('свой фон дошел до шапки', C.top !== before && C.topL > 0.5, before + ' → ' + C.top);
    ok('активная вкладка читается (контраст ≥ 4.5)', C.tabCr === null || C.tabCr >= 4.5, String(C.tabCr && C.tabCr.toFixed(2)));
    ok('текст на своем фоне читается', C.txtCr >= 4.5 && C.topCr >= 4.5, C.txtCr.toFixed(2) + ' / ' + C.topCr.toFixed(2));
    // сброс — цвета темы
    await p.click('[data-uireset]');
    await p.waitForTimeout(400);
    ok('сброс возвращает шапку темы', (await p.$eval('.top', e => getComputedStyle(e).backgroundColor)) === before);
  } catch (e) {
    ok('сценарий', false, e.message.split('\n').slice(0, 6).join(' '));
  }
  ok('нет ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `НЕ ПРОШЛО: ${bad.length} из ${res.length}` : `ВСЕ ${res.length} ПРОВЕРОК ПРОШЛИ`);
  process.exit(bad.length ? 1 : 0);
})();
