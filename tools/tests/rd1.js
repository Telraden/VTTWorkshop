// Идеи с других платформ (0.033a): Ctrl+K, превью и упоминания в лоре, стол (меню токена, Alt, отмена, урон перетаскиванием),
// карты (поиск значков, цепочка, объединение и вычитание, метки лора, обстановка комнат), фильтр «только доступные».
// Запуск (нужен сервер на 8765): node tools/tests/rd1.js
const { chromium } = require('playwright');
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
  p.on('dialog', d => d.accept('Тест'));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  try {
    // ---------- лор: страницы для превью, упоминаний и меток ----------
    const bid = await p.evaluate(async () => {
      const L = VTT.Lore;
      await L.ensure();
      const bk = L.newCampaign('Север');
      bk.pages.push({
        id: 'p1',
        title: 'Вайтран',
        cat: bk.cats[0],
        html: '<p>Город. Драконий Предел над ним; [[Драконий Предел]] уже ссылка.</p>',
        tags: [],
        img: '',
        gm: false,
      });
      bk.pages.push({ id: 'p2', title: 'Драконий Предел', cat: bk.cats[0], html: '<p>Крепость ярла.</p>', tags: [], img: '', gm: false });
      L.save();
      VTT.go('lore', { loreBook: bk.id, lorePage: 'p1' });
      return bk.id;
    });
    await p.waitForTimeout(1000);
    await p.hover('a[data-lk="Драконий Предел"]');
    await p.waitForTimeout(600);
    ok('лор: превью ссылки при наведении', /Крепость ярла/.test((await p.textContent('#lkPv').catch(() => '')) || ''));
    await p.evaluate(b => VTT.go('lore', { loreBook: b, lorePage: 'p2' }), bid);
    await p.waitForTimeout(800);
    ok('лор: упоминание без ссылки найдено', !!(await p.$('[data-lmlink="p1"]')));
    await p.click('[data-lmlink="p1"]');
    await p.waitForTimeout(300);
    const h1 = await p.evaluate(b => VTT.Lore.book(b).pages[0].html, bid);
    ok('лор: название внутри чужой ссылки не считается упоминанием', !(await p.$('[data-lmlink="p3"]')));
    ok('лор: «Сделать ссылкой» ставит [[ ]] и не трогает готовую ссылку', (h1.match(/\[\[Драконий Предел\]\]/g) || []).length === 2, h1);

    // ---------- Ctrl+K ----------
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(600);
    await p.keyboard.press('Control+k');
    await p.waitForTimeout(400);
    await p.keyboard.type('вайтр');
    await p.waitForTimeout(200);
    ok('Ctrl+K находит страницу лора', /Вайтран/.test((await p.textContent('.jp-l li:first-child').catch(() => '')) || ''));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(800);
    ok('Ctrl+K: Enter открывает страницу', (await p.evaluate(() => state.view)) === 'lore');

    // ---------- стол ----------
    await p.evaluate(() => VTT.go('table'));
    await p.waitForTimeout(1400);
    await p.evaluate(() => VTT.Table._dbg().sc.tokens.push({ id: 'g1', name: 'Гоблин', x: 140, y: 140, size: 1, hp: { v: 10, max: 10 } }));
    await p.mouse.move(600, 400);
    await p.waitForTimeout(200);
    const pos = await p.evaluate(() => {
      const d = VTT.Table._dbg(),
        t = d.sc.tokens[0],
        cv = document.querySelector('.tb-cv').getBoundingClientRect(),
        c = (d.sc.grid && d.sc.grid.size) || 70;
      return { x: cv.left + d.view.x + (t.x + c / 2) * d.view.s, y: cv.top + d.view.y + (t.y + c / 2) * d.view.s };
    });
    await p.mouse.click(pos.x, pos.y, { button: 'right' });
    await p.waitForTimeout(300);
    ok(
      'стол: в меню токена редкое убрано в «Еще»',
      await (async () => {
        // меню токена: «Спрятать» сразу под рукой, «Копировать» — под кнопкой «Еще»
        const hide = !!(await p.$('[data-hud="hide"]'));
        await p.click('[data-hud="more"]');
        await p.waitForTimeout(200);
        return hide && !!(await p.$('.hud-more [data-hmore="dup"]'));
      })()
    );
    await p.mouse.click(700, 500);
    const hp = await p.evaluate(pos => {
      const dt = new DataTransfer();
      dt.setData('text/vtt-dmg', '4');
      const cv = document.querySelector('.tb-cv');
      cv.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: pos.x, clientY: pos.y, bubbles: true, cancelable: true }));
      return VTT.Table._dbg().sc.tokens[0].hp.v;
    }, pos);
    ok('стол: итог броска, брошенный на токен, снимает хиты', hp === 6, String(hp));
    await p.waitForTimeout(900);
    await p.mouse.click(700, 500);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(300);
    ok('стол: Ctrl+Z отменяет правку сцены', /Отменено/.test(await p.textContent('#toast')));
    await p.keyboard.press('Control+y');
    await p.waitForTimeout(300);
    ok('стол: Ctrl+Y повторяет', /Повторено/.test(await p.textContent('#toast')));

    // ---------- карты ----------
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(700);
    await p.click('[data-mmnew="region"]');
    await p.waitForTimeout(800);
    await p.click('[data-mmt="sprite"]');
    await p.fill('[data-mmsq]', 'башн');
    await p.waitForTimeout(150);
    const vis = await p.$$eval('.mm-spr[data-mmspr]', x => x.filter(y => !y.hidden).map(y => y.title));
    ok('карты: поиск значка по названию', vis.length >= 1 && vis.every(t => /башн/i.test(t)), vis.join(', '));
    await p.fill('[data-mmsq]', '');
    await p.selectOption('[data-mmo="smode"]', 'path');
    const at = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const s = document.querySelector('.mm-svg'),
            r = s.getBoundingClientRect(),
            v = VTT.Maps._dbg().view;
          return [r.left + (x - v.x) * v.s, r.top + (y - v.y) * v.s];
        },
        [x, y]
      );
    const a = await at(400, 900),
      c = await at(1400, 600);
    await p.mouse.move(...a);
    await p.mouse.down();
    for (let i = 1; i <= 20; i++) await p.mouse.move(a[0] + ((c[0] - a[0]) * i) / 20, a[1] + ((c[1] - a[1]) * i) / 20);
    await p.mouse.up();
    const rots = await p.evaluate(() =>
      VTT.Maps._dbg()
        .M.layers.flatMap(l => l.items)
        .filter(i => i.t === 'sprite')
        .map(i => i.rot || 0)
    );
    ok(
      'карты: цепочка значков вдоль линии, повернуты по ходу',
      rots.length > 5 && rots.slice(1).every(r => r === rots[1] && r !== 0),
      rots.join(',')
    );
    const bool = await p.evaluate(() => {
      const D = VTT.Maps._dbg(),
        A = {
          id: 'a1',
          t: 'area',
          kind: 'land',
          pts: [
            [100, 100],
            [500, 100],
            [500, 400],
            [100, 400],
          ],
          smooth: false,
        },
        B = {
          id: 'b1',
          t: 'area',
          kind: 'water',
          pts: [
            [300, 200],
            [400, 200],
            [400, 300],
            [300, 300],
          ],
          smooth: false,
        },
        C = {
          id: 'c1',
          t: 'area',
          kind: 'land',
          pts: [
            [450, 350],
            [700, 350],
            [700, 500],
            [450, 500],
          ],
          smooth: false,
        },
        ar = r => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2);
      return { cut: D.areaBool(A, B, 'cut').map(ar), add: D.areaBool(A, C, 'add').map(ar) };
    });
    ok(
      'карты: вычитание дает внешний контур и дыру',
      bool.cut.length === 2 && Math.abs(bool.cut[0] - 120000) < 2000 && Math.abs(bool.cut[1] - 10000) < 600,
      JSON.stringify(bool.cut)
    );
    ok(
      'карты: объединение дает один контур нужной площади',
      bool.add.length === 1 && Math.abs(bool.add[0] - 155000) < 2500,
      JSON.stringify(bool.add)
    );
    await p.click('[data-mmt="pin"]');
    const m = await at(1200, 700);
    await p.mouse.click(...m);
    await p.waitForTimeout(400);
    await p.click('.mm-lp [data-lp]');
    await p.waitForTimeout(300);
    ok('карты: метка лора ставится и ведет на страницу', !!(await p.$('[data-mmpin="open"]')));
    // обстановка комнаты
    await p.evaluate(() => VTT.go('maps'));
    await p.waitForTimeout(600);
    await p.click('[data-mmnew="dungeon"]');
    await p.waitForTimeout(800);
    await p.click('[data-mmt="room"]');
    await p.selectOption('[data-mmo="furn"]', 'tavern');
    const cell = await p.evaluate(() => VTT.Maps._dbg().M.cell),
      r1 = await at(2 * cell, 2 * cell),
      r2 = await at(9 * cell, 9 * cell);
    await p.mouse.move(...r1);
    await p.mouse.down();
    await p.mouse.move(...r2, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(200);
    const furn = await p.evaluate(() =>
      VTT.Maps._dbg()
        .M.layers.flatMap(l => l.items)
        .filter(i => i.furn)
    );
    ok('карты: комната «Таверна» обставлена', furn.length > 8 && furn.some(i => i.s === 'table'), String(furn.length));
    await p.click('[data-mmrefurn]');
    const furn2 = await p.evaluate(() =>
      VTT.Maps._dbg()
        .M.layers.flatMap(l => l.items)
        .filter(i => i.furn)
    );
    ok('карты: «Перегенерировать» заменяет обстановку', furn2.length > 8 && furn2[0].furn !== furn[0].furn);

    // ---------- создание: только доступные ----------
    await p.evaluate(() => VTT.go('home'));
    await p.waitForTimeout(500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="gurps4"]');
    await p.waitForTimeout(2000);
    await p.click('[data-step="spells"]');
    await p.waitForTimeout(500);
    const n0 = await p.$$eval('.g-lib li', x => x.length);
    await p.fill('[data-gq]', 'fire');
    await p.waitForTimeout(500);
    const nAll = await p.$$eval('.g-lib li', x => x.length);
    await p.check('[data-gok]');
    await p.waitForTimeout(500);
    const nOk = await p.$$eval('.g-lib li', x => x.length);
    ok('GURPS: «Только доступные» прячет записи с невыполненным требованием', n0 > 0 && nOk < nAll, `${nAll} → ${nOk}`);
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: 'tools/tests/rd1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
