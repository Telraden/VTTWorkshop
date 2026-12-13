// Окно профессий АвПП в духе «Ведьмака 3» (prof-win.js, css/prof-witcher.css): листание закладок «◀ ▶» и клавиши [ ],
// деньги и нагрузка сверху, круг ингредиентов «есть/нужно» с нехваткой красным, карточка вещи, три колонки на 1440,
// одна колонка на 390, темные цвета и в светлой теме. Снимки — notes/witcher-shots/prof-*.png.
// Запуск (нужен сервер на 8765): node tools/tests/pw3.js
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', '..', 'notes', 'witcher-shots');
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  for (const vw of [1440, 390]) {
    const p = await (await b.newContext({ viewport: { width: vw, height: vw > 500 ? 900 : 800 } })).newPage();
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
    p.on('dialog', d => d.accept());
    const W = (ms = 400) => p.waitForTimeout(ms);
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(2000);
    await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="avpp"]');
    await W(2200);
    await p.click('[data-avrace="дворф"]');
    await W(500);
    await p.click('[data-wotab="class"]');
    await W(300);
    await p.click('[data-avcls="воин"]');
    await W(500);
    await p.evaluate(async () => {
      state.char.name = 'Алхимик';
      const L = state.sys.lib.skills,
        add = (ru, en, pts) => {
          const x = L.find(s => s.name === ru || s.en === en || s.name === en);
          GURPS4.take(state.sys, state.char, { raw: x, type: 'skill' });
          const d = state.char.data;
          d.skills[d.skills.length - 1].points = pts;
        };
      add('Алхимия', 'Alchemy', 6);
      add('Кузнечное дело', 'Blacksmithing', 1);
      const E = state.sys.lib.equipment,
        give = (n, q) => {
          const it = E.find(x => x.name === n);
          if (it) state.char.data.equip.push({ ...JSON.parse(JSON.stringify(it)), id: 'g' + Math.random(), qty: q, src: undefined });
        };
      give('Пустая колба', 3);
      give('Мироцвет', 5);
      give('Сребролист', 5);
      state.char.data.money = 5000;
      await api.charSave(state.char);
    });
    await p.click('[data-tab="sheet"]');
    await W(1500);
    await p.$eval('[data-qol="profs"]', b => b.click()); // на 1440 кнопка может уйти в «⋯» полосы
    await W(600);
    const nav = await p.$eval('.pw-nav', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(
      vw + ' листание закладок «◀ … ▶»',
      /Все профессии/i.test(nav) && !!(await p.$('.pw-nav .wv-arr.prev')) && !!(await p.$('.pw-nav .wv-arr.next')),
      nav
    );
    const top = await p.$eval('.pw-wtop', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(vw + ' сверху деньги и нагрузка по русской книге', /нагрузка: нет \(0\)/.test(top) && /\d/.test(top), top);
    // в профессию — стрелкой ▶, назад — клавишей [
    await p.click('.pw-nav .wv-arr.next');
    await W(400);
    ok(vw + ' ▶ — следующая закладка (Алхимия)', /Алхимия/i.test(await p.textContent('.pw-nav .wv-cur')));
    ok(vw + ' фокус остался на стрелке', await p.evaluate(() => document.activeElement.matches('.pw-nav .wv-arr.next')));
    await p.keyboard.press('BracketLeft');
    await W(400);
    ok(vw + ' клавиша [ — прежняя закладка', /Все профессии/i.test(await p.textContent('.pw-nav .wv-cur')));
    await p.keyboard.press('BracketRight');
    await W(400);
    ok(vw + ' клавиша ] — снова Алхимия', /Алхимия/i.test(await p.textContent('.pw-nav .wv-cur')));
    // рецепт с нехваткой: без пустых колб
    await p.evaluate(async () => {
      const L = state.char.data.equip;
      L.splice(
        L.findIndex(x => x.name === 'Пустая колба'),
        1
      );
      await api.charSave(state.char);
    });
    await p.click('.pw-r[data-pwsel]:has(span:text-matches("лечебное зелье", "i"))').catch(() => p.click('.pw-r.on'));
    await W(500);
    const ring = await p.evaluate(() => {
      const R = document.querySelector('.pw-ring');
      if (!R) return null;
      const c = R.getBoundingClientRect(),
        L = [...R.querySelectorAll('.pw-ing')].map(x => {
          const i = x.querySelector('.pw-art').getBoundingClientRect();
          return {
            cls: x.className,
            t: x.innerText.replace(/\s+/g, ' '),
            al: x.getAttribute('aria-label'),
            dx: i.x + i.width / 2 - (c.x + c.width / 2),
            dy: i.y + i.height / 2 - (c.y + c.height / 2),
          };
        });
      return {
        core: R.querySelector('.pw-core').innerText,
        L,
        lines: R.querySelectorAll('.pw-geo line').length,
        role: R.querySelector('[role=list]') && R.querySelector('[role=list]').getAttribute('aria-label'),
      };
    });
    ok(vw + ' круг: вещь посередине', ring && /лечебное зелье/i.test(ring.core), ring && ring.core);
    ok(
      vw + ' круг: три ингредиента «есть/нужно» и три линии',
      ring && ring.L.length === 3 && ring.L.every(x => /\d+\/\d+/.test(x.t)) && ring.lines === 3,
      JSON.stringify(ring && ring.L.map(x => x.t))
    );
    const rad = ring ? ring.L.map(x => Math.round(Math.hypot(x.dx, x.dy))) : [];
    ok(vw + ' круг: значки на одном расстоянии от середины', rad.length && Math.max(...rad) - Math.min(...rad) <= 2, rad.join(', '));
    ok(
      vw + ' нехватка — красным и в подписи для чтеца',
      ring && ring.L.some(x => /bad/.test(x.cls) && /не хватает/.test(x.al)),
      ring && ring.L.map(x => x.al).join(' | ')
    );
    ok(vw + ' список ингредиентов подписан', ring && ring.role === 'Ингредиенты');
    const bad = await p.$eval('.pw-ring .pw-ing.bad b', x => getComputedStyle(x).color).catch(() => '');
    ok(vw + ' цифры нехватки красные', /rgb\((2\d\d|1[89]\d), (\d{1,2}|1[0-2]\d), /.test(bad), bad);
    const card = await p.$eval('.pw-side', x => x.innerText.replace(/\s+/g, ' ')).catch(() => '');
    ok(
      vw + ' справа профессия, ступень и карточка вещи',
      /Алхимия/.test(card) && /Подмастерье/.test(card) && /Вес/.test(card) && /Цена/.test(card) && /Ступень/.test(card),
      card.slice(0, 200)
    );
    ok(vw + ' под кругом цена и «Создать»', /Цена вещи/.test(await p.textContent('.pw-mid')) && !!(await p.$('.pw-mid [data-pwmake]')));
    ok(vw + ' наценка на покупные материалы на месте', !!(await p.$('.pw-mid [data-pwpct]')));
    const lay = await p.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect(),
        w = r('.bf-win'),
        o = [...document.querySelectorAll('.bf-win .pw-cols *')].filter(e => {
          const b = e.getBoundingClientRect();
          return b.width && (b.right > w.right + 1 || b.left < w.left - 1);
        }).length;
      return {
        l: r('.pw-left'),
        m: r('.pw-mid'),
        s: r('.pw-side'),
        out: o,
        bg: getComputedStyle(document.querySelector('.bf-win')).backgroundImage,
      };
    });
    if (vw === 1440)
      ok(
        '1440: три колонки рядом (рецепты | круг | карточка)',
        lay.l.right <= lay.m.left && lay.m.right <= lay.s.left && Math.abs(lay.l.top - lay.m.top) < 4,
        JSON.stringify([lay.l.x, lay.m.x, lay.s.x])
      );
    else
      ok(
        '390: одна колонка (рецепты, круг, карточка друг под другом)',
        lay.l.bottom <= lay.m.top + 1 && lay.m.bottom <= lay.s.top + 1,
        JSON.stringify([lay.l.y, lay.m.y, lay.s.y])
      );
    ok(vw + ' ничего не выходит за окно', lay.out === 0, lay.out);
    await p.evaluate(() => (document.querySelector('.pw-mid').scrollTop = 0));
    await p.screenshot({ path: path.join(OUT, `prof-${vw}-dark.png`) });
    // светлая тема приложения — окно остается темным
    await p.evaluate(() => document.documentElement.dataset.theme !== 'light' && document.querySelector('#appTheme').click());
    await W(500);
    const light = await p.evaluate(() => document.documentElement.dataset.theme === 'light');
    const lum = await p.evaluate(() => {
      const c = getComputedStyle(document.querySelector('.pw-mid')).color.match(/\d+/g).map(Number);
      return c[0] + c[1] + c[2];
    });
    ok(vw + ' окно темное и в светлой теме (светлый текст)', light && lum > 450, lum);
    await p.screenshot({ path: path.join(OUT, `prof-${vw}-light.png`) });
    if (vw === 1440) {
      await p.focus('.pw-nav .wv-arr.prev');
      await p.keyboard.press('Enter');
      await W(400);
      await p.screenshot({ path: path.join(OUT, 'prof-1440-all.png') });
    }
    await p.close();
  }
  ok('без ошибок на странице', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `pw3: ${n} из ${res.length}` : `ПРОВАЛ: ${res.length - n}`);
  process.exit(n === res.length ? 0 : 1);
})();
