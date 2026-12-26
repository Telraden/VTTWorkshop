// dock1 — нижние блоки стола не накладываются друг на друга (замечание автора 26.12.2026: плашка календаря закрывала первые
// ячейки панели быстрых действий). Часы, «3D» (кнопка и раскрытый ряд), панель быстрых действий, «В игре», масштаб карты,
// ряд сумок, всплывающее сообщение, колонка инструментов и нижняя шторка — попарно, 12 ширин от 390 до 1920, две высоты,
// правая панель открыта и закрыта; панель быстрых действий, выросшая после отрисовки часов.
// Запуск: node tools/tests/serve.js, затем node tools/tests/dock1.js [--shots <папка>]
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html';
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let bad = 0;
const ok = (n, v, i = '') => {
  if (!v) bad++;
  console.log(v ? 'OK  ' : 'FAIL', n, v ? '' : JSON.stringify(i));
};
const T = ms => new Promise(r => setTimeout(r, ms));
async function open(b) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => ok('ошибка страницы', false, e.message));
  await p.goto(URL0);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForSelector('.home');
  await T(900);
  await p.evaluate(async () => {
    const z = ms => new Promise(r => setTimeout(r, ms));
    document.querySelector('#wnCard')?.remove();
    const S = await VTT.Sys.get('gurps4'),
      E = VTT.Sys.eng(S),
      d = E.blank(S);
    d.equip = [
      { name: 'Backpack', ru: 'Рюкзак', qty: 1, uid: 'bag-1', box: true },
      { name: 'Sack', ru: 'Котомка', qty: 1, uid: 'bag-2', box: true },
      { name: 'Torch', ru: 'Факел', qty: 1, inside: 'bag-1' },
    ];
    await api.charSave({ id: 'dk-hero', name: 'Герой', system: 'gurps4', data: d });
    const { Parts } = await import('./util.js');
    await Parts.save('maps', 'maps', {
      maps: [
        { id: 'dk-w', name: 'Мир', w: 800, h: 600, layers: [{ items: [{ id: 'i1', child: 'dk-c', x: 9, y: 9 }] }] },
        { id: 'dk-c', name: 'Материк', parent: 'dk-w', w: 800, h: 600, layers: [] },
      ],
    });
    api.netStatus = async () => ({
      host: {
        on: true,
        name: 'Мастер',
        players: ['Вася', 'Петя', 'Маша'].map((name, i) => ({
          id: 'u' + i,
          name,
          color: '#33aaff',
          charName: 'Герой',
          rtt: 40,
          perms: {},
        })),
      },
      client: { on: false },
    });
    // часы видны у стола кампании с календарем
    const { CalEdit } = await import('./cal-edit.js');
    await Lore.ensure();
    const B = Lore.newCampaign('Небесный край', 'gurps4');
    B.cal = JSON.parse(JSON.stringify((await CalEdit.presets()).find(x => x[0] === 'tes')[2]));
    Lore.save();
    await Lore.flush();
    await api.kvSet('cal:' + B.id, { y: 201, m: 7, d: 17, h: 8, log: [], stamp: Date.now(), events: [] });
    const table = () => go('table', { tableCamp: B.id });
    await table();
    await z(1500);
    const D = VTT.Table._dbg(),
      g = D.sc.grid.size;
    D.sc.tokens.push({ id: 'dk-t', name: 'Герой', charId: 'dk-hero', x: g * 3, y: g * 3, size: 1 });
    D.sc.mapId = 'dk-c';
    VTT.Table.kit.save(true);
    await VTT.go('home');
    await table();
    await z(1500);
    const D2 = VTT.Table._dbg();
    D2.ts.sel = D2.sc.tokens.find(t => t.id === 'dk-t');
    document.dispatchEvent(new Event('pointerup', { bubbles: true }));
    await z(900);
  });
  return p;
}
// пары, которые накладываются (больше 1 px), и то, что вышло за экран
const look = p =>
  p.evaluate(() => {
    const R = {};
    for (const [k, s] of Object.entries({
      шапка: '.tb-top',
      инструменты: '.tb-rail',
      '3D': '.tb-c > .tb-3d',
      часы: '.tb-clock',
      слоты: '.tb-hot',
      'боевая панель': '.tb-arg',
      игроки: '.tb-users',
      масштаб: '.tb-nest',
      сумки: '.bbar',
      шторка: '.tb-side',
      сообщение: '.toast.show',
    })) {
      const e = document.querySelector(s),
        r = e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect();
      if (r && r.width && r.height) R[k] = [r.left, r.top, r.right, r.bottom].map(Math.round);
    }
    // видимая карта ниже 370 px с раскрытым рядом «3D» (телефон, открытая шторка): сообщению негде встать, оно на пару секунд ложится поверх
    const c = document.querySelector('.tb-c').getBoundingClientRect(),
      s = document.querySelector('.tb-side').getBoundingClientRect();
    if ((s.left <= c.left + 8 ? s.top : c.bottom) - c.top < 370 && document.querySelector('.tb-3d.on')) delete R.сообщение;
    const K = Object.keys(R),
      out = [];
    K.forEach((a, i) => {
      const x = R[a];
      if (x[0] < 0 || x[2] > innerWidth + 1 || x[3] > innerHeight + 1 || x[1] < 0) out.push(`${a} за экраном ${x}`);
      for (const b of K.slice(i + 1)) {
        const y = R[b];
        if (Math.min(x[2], y[2]) - Math.max(x[0], y[0]) > 1 && Math.min(x[3], y[3]) - Math.max(x[1], y[1]) > 1)
          out.push(`${a} [${x}] × ${b} [${y}]`);
      }
    });
    // ячейки не вылезают за рамку панели, дата не сжата
    const hot = document.querySelector('.tb-hot'),
      hr = hot && hot.getClientRects().length && hot.getBoundingClientRect();
    if (hr && [...hot.querySelectorAll('.hot-s')].some(e => e.getBoundingClientRect().right > hr.right))
      out.push('ячейки за рамкой панели');
    const day = document.querySelector('.tclk-day');
    if (day && day.scrollWidth > day.clientWidth + 1) out.push('дата в часах сжата');
    return { out, seen: K };
  });
(async () => {
  const b = await chromium.launch(),
    seen = new Set();
  await Promise.all(
    [
      [390, 600, 700, 761],
      [820, 900, 1000, 1100],
      [1200, 1280, 1440, 1920],
    ].map(async W => {
      const p = await open(b);
      for (const w of W)
        for (const h of [900, 640])
          for (const right of [true, false]) {
            await p.setViewportSize({ width: w, height: h });
            await p.evaluate(on => {
              const no = document.querySelector('.tb').classList.contains('no-r');
              if (no === on) document.querySelector('[data-tui="right"]').click();
            }, right);
            await p.evaluate(async () => (await import('./util.js')).toast('Вася вышел из игры'));
            await T(1000);
            const N = `${w}×${h}, панель ${right ? 'открыта' : 'закрыта'}`,
              r = await look(p);
            r.seen.forEach(x => seen.add(x));
            ok(N, !r.out.length, r.out);
            if (SH && h === 900) await p.screenshot({ path: `${SH}/dock-${w}-${right ? 'r' : 'n'}.png` });
            // раскрытый ряд «3D»
            await p.evaluate(() => document.querySelector('.tb-c > .tb-3d').classList.add('on'));
            await T(900);
            const q = await look(p);
            ok(N + ', 3D включено', !q.out.length, q.out);
            await p.evaluate(() => document.querySelector('.tb-c > .tb-3d').classList.remove('on'));
          }
      // панель быстрых действий выросла после отрисовки часов, размер окна не менялся
      if (W[0] === 820) {
        await p.setViewportSize({ width: 1440, height: 900 });
        await T(900);
        await p.evaluate(() => (document.querySelector('.tb-hot').style.minWidth = '80%'));
        await T(500);
        const r = await look(p);
        ok('панель быстрых действий выросла: часы отошли сами', !r.out.length, r.out);
        // окно броска — над часами, «3D» и панелью быстрых действий
        for (const right of [true, false]) {
          const hit = await p.evaluate(async on => {
            const z = ms => new Promise(r => setTimeout(r, ms));
            if (document.querySelector('.tb').classList.contains('no-r') === on) document.querySelector('[data-tui="right"]').click();
            document.querySelector('#dice').hidden = false;
            await z(700);
            const R = s => document.querySelector(s).getBoundingClientRect(),
              d = R('#dice');
            return ['.tb-hot', '.tb-clock', '.tb-c > .tb-3d', '.tb-rail'].filter(s => {
              const q = R(s);
              return d.left < q.right - 1 && q.left < d.right - 1 && d.top < q.bottom - 1 && q.top < d.bottom - 1;
            });
          }, right);
          ok(`окно броска никого не закрывает, панель ${right ? 'открыта' : 'закрыта'}`, !hit.length, hit);
        }
      }
    })
  );
  ok('на экране побывали все блоки', seen.size === 10, [...seen]);
  await b.close();
  console.log(bad ? `ОШИБОК: ${bad}` : 'NO ERRORS');
  process.exit(bad ? 1 : 0);
})();
