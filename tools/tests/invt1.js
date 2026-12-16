// Плитки фигуры «Инвентаря» и манекен (замечание автора 16.12.2026: «уменьшить плитки», «скелет прям мелкий выходит»):
// замер размеров плиток (столбцы, пары П/Л, пояс, сумки), доли значка в плитке и высоты манекена; снимки фигуры.
// 1440, 1280, 390; темная и светлая; АвПП и GURPS. Запуск (сервер на 8765): node tools/tests/invt1.js <папка снимков> [--json файл]
// Проверка: значок занимает не меньше 0,75 плитки, плитки не больше 46 px, пояс и сумки той же меры, нарисованная фигура не ниже
// 300 px (на 390 — 400), пояс, сумки, столбцы и подпись фигуры не наезжают друг на друга.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = process.argv[2] || path.join(__dirname, '..', '..', 'notes', 'inv-tiles-shots', 'after');
const JS = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
(async () => {
  const b = await chromium.launch(),
    res = [],
    errs = [];
  const ok = (n, c, i = '') => (res.push(!!c), console.log(c ? 'OK  ' : 'FAIL', n, c ? '' : i));
  const W = ms => new Promise(r => setTimeout(r, ms));
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(async () => {
    for (const sys of ['avpp', 'gurps4']) {
      const S = await Sys.get(sys),
        L = (await GURPS4.lib(S)).equipment,
        d = GURPS4.blank(S),
        c = {
          id: 'invt-' + sys,
          system: sys,
          name: 'Ровность ' + sys,
          view: 'witcher',
          data: d,
          texts: [],
          facts: [],
          items: [],
          attacks: [],
          journal: [],
          fields: {},
        };
      d.origin = { race: 'человек' };
      const add = (f, o = {}) => {
        const raw = typeof f === 'string' ? L.find(x => x.name === f || x.en === f) : f;
        if (!raw) return null;
        GURPS4.take(S, c, { raw, type: 'item' });
        const e = d.equip[d.equip.length - 1];
        e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7);
        Object.assign(e, o);
        return e;
      };
      if (sys === 'avpp') {
        const by = id => L.find(x => x.id === id),
          P = GURPS4.Parts;
        for (const k of ['body', 'hand', 'arm', 'leg', 'foot']) if (by('avg-58-' + k)) add(by('avg-58-' + k), { worn: true });
        add('Бригантинный шлем', { worn: true });
        if (P && by('avg-58-foot')) add(P.sideOf(by('avg-58-foot'), 'l'), { worn: false });
        add('Палаш', { worn: true, hand: 'r' });
        add('Каплевидный щит', { worn: true, hand: 'l' });
        add('Оплетенное медное кольцо', { worn: true });
        add('Льняной плащ', { worn: true });
        add('Слабое лечебное зелье', { qty: 3 });
        const q = add('Колчан (на 100 стрел)', { box: true });
        if (q) add('Стрелы, 20 шт', { inside: q.uid });
        const bag = add('Рюкзак', { box: true });
        for (const n of [
          'Лечебное зелье',
          'Железная руда',
          'Медная руда',
          'Черствая краюха хлеба',
          'Короткий лук',
          'Темные кожаные сапоги',
        ])
          add(n, { inside: bag.uid, qty: 2 });
      } else {
        add('Mail Hauberk', { worn: true });
        add('Pot-Helm', { worn: true });
        add('Broadsword', { worn: true, hand: 'r' });
        add('Medium Shield', { worn: true, hand: 'l' });
        const bag = add('Backpack, Frame', { box: true });
        for (const n of ['Rope, 3/8"', 'Torch', 'Blanket', 'Flask', 'Knife, Small', 'Lantern']) add(n, { inside: bag && bag.uid });
      }
      await api.charSave(c);
    }
  });
  const open = async id => {
    await p.click('#goHome');
    await W(500);
    await p.click(`[data-open="${id}"]`);
    await W(1500);
  };
  const meas = () =>
    p.evaluate(() => {
      const R = x => x.getBoundingClientRect(),
        vis = sel => [...document.querySelectorAll(sel)].filter(x => x.offsetParent),
        sz = a => [...new Set(a.map(c => Math.round(R(c).width) + 'x' + Math.round(R(c).height)))],
        fill = a => {
          const f = a.map(x => R(x).width / R(x.closest('.wv-cell')).width);
          return f.length ? Math.round(Math.min(...f) * 100) / 100 : null;
        };
      const pic = document.querySelector('.wv-hero .wv-pic, .wv-hero .wv-fig img'),
        hero = document.querySelector('.wv-hero');
      return {
        col: sz(vis('.wv-col .wv-cell')),
        bot: sz(vis('.wv-hero .wv-slot:not(.wv-col .wv-slot) .wv-cell, .wv-hero > :not(.wv-col) .wv-cell')),
        colFill: fill(vis('.wv-col .wv-cell.on :is(img, .g-ic)')),
        botFill: fill(vis('.wv-hero > :not(.wv-col) .wv-cell.on :is(img, .g-ic)')),
        emptyIc: sz(vis('.wv-col .wv-cell.empty > svg')),
        pic: pic ? [Math.round(R(pic).width), Math.round(R(pic).height)] : null,
        // нарисованная фигура: картинка вписана в свой прямоугольник (object-fit: contain)
        drawn:
          pic && pic.naturalWidth
            ? (() => {
                const r = R(pic),
                  k = Math.min(r.width / pic.naturalWidth, r.height / pic.naturalHeight);
                return [Math.round(pic.naturalWidth * k), Math.round(pic.naturalHeight * k)];
              })()
            : null,
        // пересечения: пояс и сумки, столбцы слотов, подпись фигуры — не наезжают друг на друга
        hit: (() => {
          const box = [
            ['левый столбец', '.wv-hero .wv-col.l .wv-cell'],
            ['правый столбец', '.wv-hero .wv-col.r .wv-cell'],
            ['пояс и сумки', '.wv-hero .wv-bot .wv-cell'],
            ['подпись фигуры', '.wv-doll figcaption'],
          ].flatMap(([n, sel]) => vis(sel).map(x => [n, R(x)]));
          const out = [];
          box.forEach(([na, a], i) =>
            box.forEach(([nb, c], j) => {
              if (j > i && na !== nb && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1)
                out.push(na + ' × ' + nb);
            })
          );
          return [...new Set(out)];
        })(),
        hero: hero ? [Math.round(R(hero).width), Math.round(R(hero).height)] : null,
      };
    });
  fs.mkdirSync(OUT, { recursive: true });
  const all = {};
  for (const [w, h] of [
    [1440, 1000],
    [1280, 900],
    [390, 844],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    for (const theme of ['dark', 'light']) {
      await p.evaluate(async t => (await import('./util.js')).appTheme(t), theme);
      for (const sys of ['avpp', 'gurps4']) {
        await open('invt-' + sys);
        const m = await meas(),
          lab = `${w} ${theme} ${sys}`;
        all[lab] = m;
        console.log(lab, JSON.stringify(m));
        ok(`${lab}: значок вещи занимает не меньше 0,75 плитки`, m.colFill == null || m.colFill >= 0.75, String(m.colFill));
        ok(
          `${lab}: плитки фигуры не больше 46 px`,
          m.col.every(s => parseInt(s) <= 46),
          JSON.stringify(m.col)
        );
        ok(
          `${lab}: плитки пояса и сумок того же размера, что фигуры`,
          m.bot.length === 1 && m.bot[0] === m.col[0],
          JSON.stringify([m.bot, m.col])
        );
        ok(`${lab}: фигура не ниже ${w < 500 ? 400 : 300} px`, m.drawn && m.drawn[1] >= (w < 500 ? 400 : 300), JSON.stringify(m.drawn));
        ok(`${lab}: пояс, сумки, столбцы и подпись не наезжают друг на друга`, !m.hit.length, JSON.stringify(m.hit));
        // снимок фигуры и блока «Главные числа» (СП по частям тела) — по всей странице, без шапки поверх
        const clip = sel =>
          p.evaluate(s2 => {
            const el = document.querySelector(s2);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: Math.max(0, r.left - 4), y: r.top + scrollY - 4, width: r.width + 8, height: r.height + 8 };
          }, sel);
        for (const [nm, sel] of [
          ['hero', '.wv-hero'],
          ['dr', '.wv-stats'],
        ]) {
          const c = await clip(sel);
          if (c) await p.screenshot({ path: path.join(OUT, `${nm}-${w}-${theme}-${sys}.png`), fullPage: true, clip: c });
        }
      }
    }
  }
  // СП по частям тела (решение автора 16.12.2026): одинаковое СП и состояние сторон — одна плитка «Кисти», иначе «П. кисть» и
  // «Л. кисть»; ЖВО своей плиткой; щелчок по плитке открывает ее окно, повторный — закрывает; в листе — ряд плиток тот же,
  // щелчок в промежуток ряда описание не открывает
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.evaluate(async t => (await import('./util.js')).appTheme(t), 'dark');
  const names = () =>
    p.evaluate(() => [...document.querySelectorAll('.wv-drs [data-wvlimb]')].map(x => x.querySelector('small').textContent));
  await open('invt-avpp');
  let N = await names();
  ok(
    'СП: пары вместе при одинаковом СП, ЖВО после торса',
    JSON.stringify(N) === JSON.stringify(['Голова', 'Шея', 'Торс', 'ЖВО', 'Руки', 'Кисти', 'Пах', 'Ноги', 'Ступни']),
    JSON.stringify(N)
  );
  // правой кисти нет, правая ступня без брони (только левая часть комплекта)
  await p.evaluate(async () => {
    const c = await api.charLoad('invt-avpp'),
      d = c.data;
    d.limbs = { 'hand-r': 'lost' };
    for (const e of d.equip) if (/"[lr]?foot"/.test(JSON.stringify(GURPS4.eqx(e).dr || []))) e.worn = e.side === 'l';
    await api.charSave(c);
  });
  await open('invt-avpp');
  N = await names();
  ok(
    'СП: нет одной кисти — две плитки «П. кисть» и «Л. кисть»',
    N.includes('П. кисть') && N.includes('Л. кисть') && !N.includes('Кисти'),
    JSON.stringify(N)
  );
  const lost = await p.evaluate(() => {
    const b = [...document.querySelectorAll('.wv-drs [data-wvlimb]')].find(x => x.querySelector('small').textContent === 'П. кисть');
    return b ? (b.querySelector('.wv-lb') || {}).textContent : null;
  });
  ok('СП: у «П. кисть» отметка «нет»', lost === 'нет', String(lost));
  ok('СП: разное СП ступней — «П. ступня» и «Л. ступня»', N.includes('П. ступня') && N.includes('Л. ступня'), JSON.stringify(N));
  const feet = await p.evaluate(() => ({
    n: [...document.querySelectorAll('.wv-drs [data-wvlimb]')].map(x => [
      x.querySelector('small').textContent,
      x.querySelector('b').textContent,
    ]),
  }));
  console.log('плитки СП:', JSON.stringify(feet.n));
  ok(
    'СП: у головы — СП шлема и черепа (не меньшее из лица и глаз)',
    +(feet.n.find(x => x[0] === 'Голова') || [])[1] >= 2,
    JSON.stringify(feet.n[0])
  );
  // щелчок по каждой плитке — ее окно; повторный щелчок — закрывает
  const keys = await p.evaluate(() =>
    [...document.querySelectorAll('.wv-drs [data-wvlimb]')].map(x => [x.dataset.wvlimb, x.querySelector('small').textContent])
  );
  const miss = [];
  for (const [k, n] of keys) {
    await p.click(`.wv-drs [data-wvlimb="${k}"]`);
    await W(350);
    const h = await p.evaluate(() => (document.querySelector('.wv-lpop h5') || {}).textContent || '');
    if (h !== n) miss.push(`${n} → ${h}`);
    await p.click(`.wv-drs [data-wvlimb="${k}"]`);
    await W(300);
    if (await p.$('.wv-lpop')) miss.push(`${n}: повторный щелчок не закрыл`);
  }
  ok('СП: щелчок по каждой плитке открывает ее окно, повторный — закрывает', !miss.length, JSON.stringify(miss));
  if (await p.$('.wv-drs [data-wvlimb="rhand"]')) {
    // сменить состояние в окне: пара сходится обратно, окно остается у этой части
    await p.click('.wv-drs [data-wvlimb="rhand"]');
    await W(350);
    const btn = await p.$('[data-wvls="hand-r|"]');
    if (btn) await btn.click();
    await W(500);
    N = await names();
    const h = await p.evaluate(() => (document.querySelector('.wv-lpop h5') || {}).textContent || '');
    ok('СП: кисть снова цела — одна плитка «Кисти», окно у нее', N.includes('Кисти') && h === 'Кисти', JSON.stringify([N, h]));
    await p.keyboard.press('Escape');
    await W(300);
  }
  // лист, вкладка «Бой»: ряд плиток — та же раскладка; щелчок по плитке — ее описание; в промежуток — ничего; повторный — закрывает
  const tab = p.locator('.wv-tab', { hasText: /бой/i });
  if (await tab.count()) {
    await tab.first().click();
    await W(800);
    const T = await p.locator('.g-drt-i:visible').count(),
      wrong = [];
    for (let i = 0; i < T; i++) {
      const t = p.locator('.g-drt-i:visible').nth(i),
        n = await t.locator('small').first().textContent();
      await t.click();
      await W(400);
      const pop = await p.evaluate(() => (document.querySelector('.ipop') || {}).textContent || '');
      if (!pop.startsWith(n)) wrong.push(`${n} → ${pop.slice(0, 20)}`);
      await t.click();
      await W(400);
      if (await p.$('.ipop')) wrong.push(`${n}: повторный щелчок не закрыл`);
      await p.mouse.click(5, 995);
      await W(200);
    }
    ok('лист: щелчок по каждой плитке СП — ее описание, повторный — закрывает', T >= 9 && !wrong.length, JSON.stringify([T, wrong]));
    const gap = await p.evaluate(() => {
      const g = document.querySelector('.g-drt'),
        a = g.children[0].getBoundingClientRect(),
        b2 = g.children[1].getBoundingClientRect();
      return b2.top === a.top ? { x: (a.right + b2.left) / 2, y: a.top + 10 } : null;
    });
    if (gap) {
      await p.mouse.click(gap.x, gap.y);
      await W(400);
      ok('лист: щелчок в промежуток ряда СП описание не открывает', !(await p.$('.ipop')));
    }
    const ln = await p.evaluate(() => [...document.querySelectorAll('.g-drt-i')].map(x => x.querySelector('small').textContent));
    ok(
      'лист: в ряду СП «ЖВО», «Кисти» вместе, «П. ступня» и «Л. ступня» раздельно',
      ln.includes('ЖВО') && ln.includes('Кисти') && ln.includes('П. ступня') && ln.includes('Л. ступня'),
      JSON.stringify(ln)
    );
    for (const [w, h] of [
      [1440, 1000],
      [390, 844],
    ]) {
      await p.setViewportSize({ width: w, height: h });
      await W(500);
      const c = await p.evaluate(() => {
        const r = document.querySelector('.g-drt').getBoundingClientRect();
        return { x: Math.max(0, r.left - 4), y: r.top + scrollY - 4, width: r.width + 8, height: r.height + 8 };
      });
      await p.screenshot({ path: path.join(OUT, `drband-${w}-split.png`), fullPage: true, clip: c });
    }
  }
  if (JS) fs.writeFileSync(JS, JSON.stringify(all, null, 1));
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`invt1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
