// Фигура вида «Инвентарь» (замечания автора 15.12.2026: «кривая косая неравномерная», «плитки огромные, а иконки мелкие —
// можно плитки уменьшить и чуть увеличить иконки»): левый и правый столбцы — общие ряды (подписи на одной линии),
// у одиночных ячеек и у каждой половины пары — один размер, одиночные ячейки справа — по центру над парами, картинка
// в ячейке — крупнее прежнего, но с полем. АвПП (пары П/Л) и GURPS; 1440, 1280, 390; темная и светлая темы.
// Снимки — notes/avpp-armor-split/fig-*.png. Запуск (сервер на 8765): node tools/tests/fig1.js [--tag до]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'avpp-armor-split');
const TAG = process.argv.includes('--tag') ? process.argv[process.argv.indexOf('--tag') + 1] : '';
fs.mkdirSync(SHOTS, { recursive: true });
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
  const mk = (sys, cid) =>
    p.evaluate(
      async ([sys, cid]) => {
        const S = await Sys.get(sys),
          L = (await GURPS4.lib(S)).equipment,
          d = GURPS4.blank(S),
          c = {
            id: cid,
            system: sys,
            name: 'Фигура ' + sys,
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
        const add = (raw, o = {}) => {
          GURPS4.take(S, c, { raw, type: 'item' });
          Object.assign(d.equip[d.equip.length - 1], o);
        };
        if (sys === 'avpp') {
          const by = id => L.find(x => x.id === id),
            P = GURPS4.Parts;
          add(by('avg-58-body'), { worn: true });
          add(by('avg-58-hand'), { worn: true });
          add(by('avg-58-arm'), { worn: true });
          add(P.sideOf(by('avg-58-foot'), 'l'), { worn: true });
        } else
          add(
            L.find(x => x.name === 'Mail Hauberk'),
            { worn: true }
          );
        d.equip.forEach(e => (e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7)));
        await api.charSave(c);
      },
      [sys, cid]
    );
  await mk('avpp', 'fig1-a');
  await mk('gurps4', 'fig1-g');
  const open = async id => {
    await p.click('#goHome');
    await W(500);
    await p.click(`[data-open="${id}"]`);
    await W(1200);
  };
  const geo = () =>
    p.evaluate(() => {
      const R = x => x.getBoundingClientRect(),
        rows = sd =>
          [...document.querySelectorAll(`.wv-col.${sd} > :is(.wv-slot, .wv-twin)`)].map(s => {
            const lab = s.querySelector(':scope > .wv-sl'),
              cs = [...s.querySelectorAll('.wv-cell')].map(R);
            return { k: s.dataset.wvslot || s.dataset.wvtwin, lab: lab ? R(lab).top : null, cs, mid: (R(s).left + R(s).right) / 2 };
          }),
        L = rows('l'),
        Rr = rows('r'),
        cells = [...document.querySelectorAll('.wv-col .wv-cell')].map(R),
        pics = [...document.querySelectorAll('.wv-col .wv-cell.on :is(img, .g-ic)')].map(x => [R(x).width, R(x.closest('.wv-cell')).width]),
        empt = [...document.querySelectorAll('.wv-col .wv-cell.empty > svg')].map(x => [R(x).width, R(x.closest('.wv-cell')).width]),
        colR = R(document.querySelector('.wv-col.r'));
      return {
        n: [L.length, Rr.length],
        labDiff: Math.max(...L.map((x, i) => (Rr[i] ? Math.abs(x.lab - Rr[i].lab) : 99))),
        sizes: [...new Set(cells.map(c => Math.round(c.width) + 'x' + Math.round(c.height)))],
        picRatio: pics.length ? Math.min(...pics.map(([a, b]) => a / b)) : 1,
        picMax: pics.length ? Math.max(...pics.map(([a, b]) => a / b)) : 0,
        emptyRatio: empt.length ? Math.min(...empt.map(([a, b]) => a / b)) : 1,
        center: Math.max(
          0,
          ...Rr.filter(x => x.cs.length === 1).map(x => Math.abs((x.cs[0].left + x.cs[0].right) / 2 - (colR.left + colR.right) / 2))
        ),
        cell: cells.length ? Math.round(cells[0].width) : 0,
      };
    });
  for (const [w, h] of [
    [1440, 1000],
    [1280, 900],
    [390, 844],
  ]) {
    await p.setViewportSize({ width: w, height: h });
    for (const theme of ['dark', 'light']) {
      await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      for (const [id, sys] of [
        ['fig1-a', 'avpp'],
        ['fig1-g', 'gurps'],
      ]) {
        await open(id);
        const g = await geo(),
          lab = `${w} ${theme} ${sys}`;
        if (!TAG) {
          ok(`${lab}: ячейки фигуры одного размера (одиночные и половины пар)`, g.sizes.length === 1, JSON.stringify(g));
          ok(
            `${lab}: картинка вещи — крупнее прежнего (≥ 0,74 ячейки), но с полем (≤ 0,9)`,
            g.picRatio >= 0.74 && g.picMax <= 0.9,
            JSON.stringify(g)
          );
          ok(`${lab}: значок пустого места — не мельче 0,48 ячейки`, g.emptyRatio >= 0.48, JSON.stringify(g));
          if (w > 900) {
            ok(
              `${lab}: слева и справа по 7 рядов, подписи на одной линии`,
              g.n[0] === 7 && g.n[1] === 7 && g.labDiff <= 2,
              JSON.stringify(g)
            );
            ok(`${lab}: одиночные ячейки справа — по центру столбца`, g.center <= 2, JSON.stringify(g));
            ok(`${lab}: ячейка не крупнее 58 px`, g.cell <= 58, JSON.stringify(g));
          }
        } else console.log(lab, JSON.stringify(g));
        if (theme === 'dark' || w === 1440)
          await p.locator('.wv-hero').screenshot({ path: path.join(SHOTS, `fig-${TAG || 'после'}-${sys}-${w}-${theme}.png`) });
      }
    }
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const bad = res.filter(x => !x).length;
  console.log(`fig1: ${res.length - bad} из ${res.length}`);
  process.exit(bad ? 1 : 0);
})();
