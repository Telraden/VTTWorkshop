// Книга профессий АвПП (prof-win.js на каркасе book-frame.js): кнопка в шапке и в «Ремесле», обзор с полоской ступени, окно профессии
// (поиск, фильтры, группы, ингредиенты «есть/нужно»), «Выучить», «Создать», «Забыть», Esc; узкий экран 390.
// Запуск (нужен сервер на 8765): node tools/tests/pw1.js
const { chromium } = require('playwright');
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
    const hb = await p.$('.top-act [data-qol="profs"], header [data-qol="profs"], [data-qol="profs"]');
    ok(vw + ' кнопка окна профессий есть', !!hb);
    await p.$eval('[data-qol="profs"]', b => b.click()); // на 1440 кнопка может уйти в «⋯» полосы
    await W(500);
    ok(vw + ' окно открылось', !!(await p.$('.bf-win')));
    const books = await p.$$eval('.bf-books:not([hidden]) .bf-bk', L => L.map(x => x.textContent.trim()));
    ok(
      vw + ' внизу закладки книг «Заклинания | Профессии»',
      books.includes('Профессии') && books.includes('Заклинания'),
      books.join(' | ')
    );
    const cards = await p.$$eval('.pw-card', L => L.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(vw + ' обзор: две профессии', cards.length === 2 && cards.some(c => /Алхимия/.test(c)), cards.join(' | '));
    ok(
      vw + ' полоска ступени: Подмастерье 6/12',
      cards.some(c => /Подмастерье · 6\/12/.test(c)),
      ''
    );
    await p.click('.pw-card[data-pwprof="Алхимия"]');
    await W(400);
    const groups = await p.$$eval('.pw-gh span', L => L.map(x => x.textContent));
    ok(vw + ' рецепты по группам', groups.length > 0, groups.join(', '));
    const rows0 = await p.$$eval('.pw-r', L => L.map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(
      vw + ' стартовые рецепты алхимии в списке',
      rows0.some(r => /лечебное зелье/i.test(r)),
      rows0.join(' | ')
    );
    const det = await p.$eval('.pw-right', x => x.innerText).catch(() => '');
    ok(
      vw + ' справа ингредиенты «есть/нужно» и «Создать»',
      /\d+\/\d+/.test(det) && /Создать/.test(det),
      det.slice(0, 160).replace(/\n/g, ' / ')
    );
    // неизученные
    await p.click('[data-pwf="learn"]');
    await W(300);
    const rows1 = await p.$$eval('.pw-r', L => L.length);
    ok(vw + ' фильтр «Неизученные» добавляет рецепты', rows1 > rows0.length, rows0.length + ' → ' + rows1);
    const nr = await p.$('.pw-r.new');
    if (nr) {
      await nr.click();
      await W(300);
      const n0 = await p.evaluate(() => (state.char.data.recipes || []).length);
      await p.click('[data-pwlearn]');
      await W(600);
      const n1 = await p.evaluate(() => (state.char.data.recipes || []).length);
      ok(vw + ' «Выучить рецепт»', n1 === n0 + 1, n0 + ' → ' + n1);
    }
    // поиск
    await p.fill('.pw-q', 'маны');
    await W(300);
    const rows2 = await p.$$eval('.pw-r', L => L.map(x => x.innerText));
    ok(vw + ' поиск по названию', rows2.length > 0 && rows2.every(r => /ман/i.test(r)), rows2.join(' | '));
    await p.fill('.pw-q', '');
    await p.dispatchEvent('.pw-q', 'input');
    await p.click('[data-pwf="learn"]');
    await W(300);
    // создать: материалы покупаю
    await p.click('.pw-r');
    await W(200);
    await p.check('[data-pwbuy]');
    await W(300);
    // наценка в процентах: цена покупки пересчитывается, минус — скидка
    const buy0 = await p.textContent('.pw-buy').catch(() => '');
    await p.fill('[data-pwpct]', '20');
    await p.dispatchEvent('[data-pwpct]', 'change');
    await W(300);
    const buy1 = await p.textContent('.pw-buy').catch(() => '');
    ok(vw + ' наценка +20% в цене покупки', /наценка \+20%/.test(buy1) && buy1 !== buy0, buy0 + ' → ' + buy1);
    await p.fill('[data-pwpct]', '-10');
    await p.dispatchEvent('[data-pwpct]', 'change');
    await W(300);
    ok(vw + ' скидка −10%', /скидка −10%/.test(await p.textContent('.pw-buy').catch(() => '')));
    const e0 = await p.evaluate(() => ({ e: JSON.stringify(state.char.data.equip.map(x => x.name + x.qty)), m: state.char.data.money }));
    let txt = '';
    for (let k = 0; k < 5 && !/Успех|провал|Провал/.test(txt); k++) {
      const btn = await p.$('[data-pwmake]:not([disabled]):not([data-pwwhy])');
      if (!btn) break;
      await btn.click();
      await W(900);
      txt = await p.textContent('#toast').catch(() => '');
    }
    const e1 = await p.evaluate(() => ({ e: JSON.stringify(state.char.data.equip.map(x => x.name + x.qty)), m: state.char.data.money }));
    ok(vw + ' «Создать»: бросок и итог', /Успех|провал|Провал/.test(txt) && /Время:/.test(txt), txt);
    ok(vw + ' деньги или снаряжение изменились', e1.m < e0.m || e1.e !== e0.e, e0.m + ' → ' + e1.m);
    ok(vw + ' окно осталось открыто после изготовления', !!(await p.$('.bf-win .pw-right')));
    // фильтр «Можно сделать» при покупке материалов
    await p.click('[data-pwf="can"]');
    await W(300);
    const cls = await p.$$eval('.pw-r', L => L.map(x => x.className));
    ok(
      vw + ' «Можно сделать» оставляет только доступные',
      cls.every(c => /\bcan\b/.test(c)),
      cls.length + ''
    );
    await p.click('[data-pwf="can"]');
    await W(200);
    // переключение профессий закладкой
    await p.click('.bf-tab[data-bft="Кузнечное дело"]');
    await W(300);
    ok(vw + ' закладка профессии', /Кузнечное дело/.test(await p.textContent('.pw-top')));
    await p.screenshot({ path: `tools/tests/pw1/${vw}.png` });
    await p.click('.bf-tab[data-bft="Алхимия"]');
    await W(300);
    await p.screenshot({ path: `tools/tests/pw1/${vw}-alch.png` });
    // выход за рамку
    const over = await p.evaluate(() => {
      const w = document.querySelector('.bf-win').getBoundingClientRect();
      return [...document.querySelectorAll('.bf-win *')].filter(x => {
        const r = x.getBoundingClientRect();
        return r.width && (r.right > w.right + 1 || r.left < w.left - 1);
      }).length;
    });
    ok(vw + ' ничего не выходит за окно', over === 0, over + '');
    // забыть
    const n2 = await p.evaluate(() => state.char.data.recipes.length);
    await p.click('[data-pwdel]');
    await W(400);
    ok(vw + ' «Забыть»', (await p.evaluate(() => state.char.data.recipes.length)) === n2 - 1);
    await p.keyboard.press('Escape');
    await W(200);
    await p.focus('.pw-r').catch(() => {});
    await p.keyboard.press('Escape');
    await W(300);
    ok(vw + ' Esc закрывает', !(await p.$('.bf-win')));
    await p.close();
  }
  ok('без ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`${n}/${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
