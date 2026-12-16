// Геометрия вида «Инвентарь» замером (замечания автора 15.12.2026: «в особенности инвентарь», «симметрию и ровность
// и размеры всего»): фигура симметрична (левый и правый столбцы на равном расстоянии от манекена), ряды слева и справа
// на общих линиях, все ячейки фигуры одного размера, зазоры у пар П/Л равные, нижний ряд (пояс, сумки, колчан) на одной
// линии с равными зазорами, ячейки сетки вещей одного размера и с равными зазорами, картинки одинаково заполняют ячейки,
// ничего не выходит за край и не наезжает; карточка вещи по щелчку — на экране. Допуск 1 px.
// АвПП и GURPS; 1440, 1280, 390; темная и светлая темы; снимки notes/inv-check. Запуск (сервер на 8765): node tools/tests/invg1.js [--dump]
const { chromium } = require('playwright');
const path = require('path');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'inv-check');
const DUMP = process.argv.includes('--dump');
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
          id: 'invg-' + sys,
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
  const geo = () =>
    p.evaluate(() => {
      const R = x => x.getBoundingClientRect(),
        r1 = v => Math.round(v * 10) / 10,
        cellsIn = sel => [...document.querySelectorAll(sel)].filter(x => x.offsetParent).map(R),
        spread = a => (a.length ? Math.max(...a) - Math.min(...a) : 0);
      const hero = document.querySelector('.wv-hero'),
        colL = document.querySelector('.wv-col.l'),
        colR = document.querySelector('.wv-col.r'),
        pic = document.querySelector('.wv-hero .wv-pic, .wv-hero .wv-fig img, .wv-hero img.wv-pic');
      const out = { has: !!(hero && colL && colR) };
      if (!out.has) return out;
      const cl = cellsIn('.wv-col.l .wv-cell'),
        cr = cellsIn('.wv-col.r .wv-cell'),
        all = [...cl, ...cr];
      out.sizes = [...new Set(all.map(c => Math.round(c.width) + 'x' + Math.round(c.height)))];
      // симметрия: середина ячеек левого столбца и середина правого (у пар — середина пары) на равном расстоянии от манекена;
      // столбцы одной ширины и на равном расстоянии от краев героя
      const hr = R(hero),
        mid = pic ? (R(pic).left + R(pic).right) / 2 : (hr.left + hr.right) / 2,
        cL = (Math.min(...cl.map(c => c.left)) + Math.max(...cl.map(c => c.right))) / 2,
        cR = (Math.min(...cr.map(c => c.left)) + Math.max(...cr.map(c => c.right))) / 2,
        bl = R(colL),
        br = R(colR);
      out.sym = r1(Math.abs(mid - cL - (cR - mid)));
      out.symOut = r1(Math.max(Math.abs(bl.width - br.width), Math.abs(bl.left - hr.left - (hr.right - br.right))));
      // ряды: верхние края ячеек слева и справа — на общих линиях
      const tops = a => [...new Set(a.map(c => Math.round(c.top)))].sort((x, y) => x - y);
      const tl = tops(cl),
        tr = tops(cr);
      out.rows = [tl.length, tr.length];
      out.rowDiff = Math.max(0, ...tl.map((t, i) => (tr[i] != null ? Math.abs(t - tr[i]) : 0)));
      // шаг рядов равный
      const steps = a => a.slice(1).map((t, i) => t - a[i]);
      out.stepSpread = r1(Math.max(spread(steps(tl)), spread(steps(tr))));
      // зазоры у пар П/Л
      const pairs = [...document.querySelectorAll('.wv-col .wv-twin')]
        .map(t => {
          const c = [...t.querySelectorAll('.wv-cell')].map(R);
          return c.length === 2 ? c[1].left - c[0].right : null;
        })
        .filter(x => x != null);
      out.pairGap = pairs.length ? r1(spread(pairs)) : 0;
      out.pairs = pairs.length;
      // картинки фигуры одинаково заполняют ячейки
      const fill = sel =>
        [...document.querySelectorAll(sel)].filter(x => x.offsetParent).map(x => R(x).width / R(x.closest('.wv-cell')).width);
      const ff = fill('.wv-col .wv-cell.on :is(img, .g-ic)');
      out.figFill = ff.length ? r1(spread(ff) * 100) / 100 : 0;
      // нижние ряды героя (пояс, сумки): в каждом ряду ячейки на одной линии, равные зазоры, один размер
      const botEl = [
          ...document.querySelectorAll('.wv-hero .wv-slot:not(.wv-col .wv-slot) .wv-cell, .wv-hero > :not(.wv-col) .wv-cell'),
        ].filter(x => x.offsetParent),
        bot = botEl.map(R);
      out.bot = bot.length;
      if (bot.length) {
        const rowsB = {};
        // в каждом блоке (пояс, сумки) — свой ряд
        bot.forEach((c, i) => {
          const k = Math.round(c.top) + '|' + [...document.querySelectorAll('.wv-hero .wv-slot')].indexOf(botEl[i].closest('.wv-slot'));
          rowsB[k] = [...(rowsB[k] || []), c];
        });
        out.botTop = 0;
        out.botGap = r1(
          Math.max(
            0,
            ...Object.values(rowsB).map(rw => {
              const s2 = rw.sort((a, b2) => a.left - b2.left);
              return spread(s2.slice(1).map((c, i) => c.left - s2[i].right));
            })
          )
        );
        out.botSize = [...new Set(bot.map(c => Math.round(c.width) + 'x' + Math.round(c.height)))];
      }
      // сетка вещей
      const g = cellsIn('.wv-grid .wv-cell');
      out.grid = g.length;
      if (g.length) {
        out.gridSizes = [...new Set(g.map(c => Math.round(c.width) + 'x' + Math.round(c.height)))];
        const rowsG = {};
        g.forEach(c => (rowsG[Math.round(c.top)] = [...(rowsG[Math.round(c.top)] || []), c]));
        const gaps = Object.values(rowsG).flatMap(rw => {
          const s = rw.sort((a, b2) => a.left - b2.left);
          return s.slice(1).map((c, i) => c.left - s[i].right);
        });
        out.gridGap = r1(spread(gaps));
        const lefts = Object.values(rowsG).map(rw => Math.min(...rw.map(c => c.left)));
        out.gridLeft = r1(spread(lefts));
        const gf = fill('.wv-grid .wv-cell :is(img, .g-ic)');
        out.gridFill = gf.length ? r1(spread(gf) * 100) / 100 : 0;
        out.gridFillMin = gf.length ? r1(Math.min(...gf) * 100) / 100 : 1;
      }
      // ничего не выходит за край героя и экрана; ячейки не наезжают друг на друга
      const pr = R(hero.parentElement);
      out.clip =
        all.some(c => c.left < hr.left - 0.5 || c.right > hr.right + 0.5) ||
        hr.right > innerWidth + 0.5 ||
        hr.left < -0.5 ||
        hr.right > pr.right + 1;
      const AL = [...all, ...g];
      out.overlap = AL.some((a, i) =>
        AL.some((c, j) => j > i && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1)
      );
      out.hscroll = document.scrollingElement.scrollWidth > innerWidth + 1;
      // подписи плиток полки не выходят за плитку; кнопки арта не наезжают на ячейки фигуры и подпись манекена
      out.railOut = [...document.querySelectorAll('.wv-rtb')]
        .filter(x => x.offsetParent)
        .flatMap(x =>
          [...x.querySelectorAll('b, small')]
            .filter(t => R(t).left < R(x).left - 0.5 || R(t).right > R(x).right + 0.5)
            .map(t => t.textContent.trim())
        );
      const ab = [...document.querySelectorAll('.wv-art .wv-ab')].filter(x => x.offsetParent).map(R),
        cap = document.querySelector('.wv-doll figcaption');
      out.artHit = ab.some(a2 =>
        [...all, ...(cap ? [R(cap)] : [])].some(
          c => a2.left < c.right - 1 && c.left < a2.right - 1 && a2.top < c.bottom - 1 && c.top < a2.bottom - 1
        )
      );
      // кнопки и поля над сеткой читаются: контраст текста и фона не ниже 3 (фон берется у ближайшего непрозрачного предка)
      const rgb = v => {
          const n = (v.match(/[\d.]+/g) || []).map(Number);
          return /^color\(srgb/.test(v) ? n.map((x, i) => (i < 3 ? x * 255 : x)) : n;
        },
        lum = ([r, g2, b2]) => {
          const f = x => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g2) + 0.0722 * f(b2);
        },
        bgOf = el => {
          for (let x = el; x; x = x.parentElement) {
            const cs = getComputedStyle(x),
              gi = cs.backgroundImage.match(/rgba?\([^)]+\)|color\(srgb[^)]+\)/);
            // градиент — его первый цвет; лист «Новый» — его основа (--wv-bg), под ним картинка фона
            if (gi) return rgb(gi[0]);
            if (x.matches('.sheet.wv'))
              return rgb(
                cs
                  .getPropertyValue('--wv-bg')
                  .trim()
                  .replace(/^#(..)(..)(..)$/, (m, r, g2, b2) => `rgb(${parseInt(r, 16)},${parseInt(g2, 16)},${parseInt(b2, 16)})`)
              );
            const c = rgb(cs.backgroundColor);
            if (c.length >= 3 && (c[3] == null || c[3] > 0.5)) return c;
          }
          return [255, 255, 255];
        };
      out.lowCtr = [...document.querySelectorAll('.wv-page :is(.wv-tools, .wv-top, .wv-filt, .wv-nav) :is(button, input, select)')]
        .filter(x => x.offsetParent && (x.textContent.trim() || x.placeholder))
        .map(x => {
          const a2 = lum(rgb(getComputedStyle(x).color)),
            b3 = lum(bgOf(x));
          return [
            x.textContent.trim().slice(0, 14) || x.placeholder.slice(0, 14),
            Math.round(((Math.max(a2, b3) + 0.05) / (Math.min(a2, b3) + 0.05)) * 10) / 10,
          ];
        })
        .filter(x => x[1] < 3);
      return out;
    });
  for (const [w, h] of [
    [1440, 1000],
    [1280, 900],
    [390, 844],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    for (const theme of ['dark', 'light']) {
      // тема — как кнопкой темы приложения (с перерисовкой листа в цветах новой темы)
      await p.evaluate(async t => (await import('./util.js')).appTheme(t), theme);
      for (const sys of ['avpp', 'gurps4']) {
        await open('invg-' + sys);
        const g = await geo(),
          lab = `${w} ${theme} ${sys}`;
        if (DUMP) console.log(lab, JSON.stringify(g));
        ok(`${lab}: вид «Инвентарь» на экране`, g.has);
        if (!g.has) continue;
        ok(`${lab}: ячейки фигуры одного размера`, g.sizes.length === 1, JSON.stringify(g.sizes));
        if (w > 900) {
          ok(
            `${lab}: фигура симметрична (столбцы на равном расстоянии от манекена, ≤ 1 px)`,
            g.sym <= 1 && g.symOut <= 1,
            `${g.sym} / ${g.symOut}`
          );
          ok(`${lab}: ряды слева и справа на общих линиях (≤ 1 px)`, g.rowDiff <= 1, JSON.stringify([g.rows, g.rowDiff]));
        }
        ok(`${lab}: шаг рядов равный (≤ 1 px)`, g.stepSpread <= 1, String(g.stepSpread));
        ok(`${lab}: зазоры у пар П/Л равные (≤ 1 px)`, g.pairGap <= 1, `${g.pairs} пар, разброс ${g.pairGap}`);
        ok(`${lab}: картинки фигуры одинаково заполняют ячейки (разброс ≤ 0,05)`, g.figFill <= 0.05, String(g.figFill));
        if (g.bot) {
          ok(
            `${lab}: нижний ряд — одна линия, равные зазоры, один размер`,
            g.botTop <= 1 && g.botGap <= 1 && g.botSize.length === 1,
            JSON.stringify([g.botTop, g.botGap, g.botSize])
          );
        }
        if (g.grid) {
          ok(
            `${lab}: сетка вещей — один размер ячеек, равные зазоры, ровный левый край`,
            g.gridSizes.length === 1 && g.gridGap <= 1 && g.gridLeft <= 1,
            JSON.stringify([g.gridSizes, g.gridGap, g.gridLeft])
          );
          ok(
            `${lab}: картинки в сетке одинаково заполняют ячейки (разброс ≤ 0,05, не мельче 0,6)`,
            g.gridFill <= 0.05 && g.gridFillMin >= 0.6,
            JSON.stringify([g.gridFill, g.gridFillMin])
          );
        }
        ok(
          `${lab}: ничего не выходит за край, не наезжает, нет прокрутки вбок`,
          !g.clip && !g.overlap && !g.hscroll,
          JSON.stringify([g.clip, g.overlap, g.hscroll])
        );
        ok(`${lab}: подписи плиток полки (сумки, вес) не выходят за плитку`, !g.railOut.length, JSON.stringify(g.railOut));
        ok(`${lab}: кнопки арта не наезжают на ячейки и подпись`, !g.artHit);
        ok(`${lab}: кнопки и поле поиска над сеткой читаются (контраст ≥ 3)`, !g.lowCtr.length, JSON.stringify(g.lowCtr));
        await p.screenshot({ path: path.join(SHOTS, `inv-${w}-${theme}-${sys}.png`), fullPage: w < 500 });
        // карточка вещи по щелчку — на экране
        const cell = await p.$('.wv-grid [data-wvi]');
        if (cell) {
          // на узком экране сжатая шапка листа (sh-auto) прилипает сверху: щелкаем по ячейке в середине экрана, а не под шапкой
          const tap = async () => {
            await cell.evaluate(e => e.scrollIntoView({ block: 'center' }));
            await cell.click();
          };
          await tap();
          await W(500);
          if (!(await p.$('.wv-card'))) {
            await tap();
            await W(400);
          }
          const cr = await p.evaluate(() => {
            const c = document.querySelector('.wv-card');
            if (!c) return null;
            const r = c.getBoundingClientRect();
            return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight };
          });
          ok(`${lab}: карточка вещи по щелчку — на экране по ширине`, cr && cr.l >= -0.5 && cr.r <= cr.w + 0.5, JSON.stringify(cr));
          if (theme === 'dark') await p.screenshot({ path: path.join(SHOTS, `card-${w}-${sys}.png`) });
          // закрыть карточку: на узком экране она закрывает ячейку, поэтому — кнопкой «×»
          const cx = await p.$('.wv-card .wv-cx');
          if (cx) await cx.click();
          else await tap();
          await W(300);
        }
      }
    }
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`invg1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
