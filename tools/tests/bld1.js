// Следы крови (table-blood.js; решение автора 26.12.2026 «Splatter - да»): пятно при потере хитов, цвет по виду существа и
// свой у токена, стена обрезает, след за раненым, перенос и скрытые без следа, «Отменить» без новых следов, предел числа,
// кровь на токене, настройки, окно игрока: под туманом пятен нет, скрытое здоровье кровью не выдается; сеть.
// Запуск: сервер на 8765, затем node tools/tests/bld1.js. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const NV = require('../../net-view.js');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 260) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(() => go('table'));
  await p.waitForTimeout(1500);
  await p.evaluate(() => {
    const f = document.querySelector('.tb-first');
    if (f) f.remove();
    const K = VTT.Table.kit,
      ts = VTT.Table.now().ts,
      g = 70;
    Object.assign(ts.view, { x: 60, y: 60, s: 0.8 });
    window.BL = {
      g,
      sc: () => VTT.Table._dbg().sc,
      set(tokens, o = {}) {
        const sc = BL.sc();
        Object.assign(sc.grid, { size: g, type: 'square', ox: 0, oy: 0 });
        Object.assign(sc, {
          w: g * 20,
          h: g * 12,
          fog: false,
          dark: 0,
          splat: 'kind',
          splats: [],
          splatTrail: undefined,
          splatTok: undefined,
          ...o,
        });
        sc.walls = o.walls || [];
        sc.tokens = tokens.map(t => ({ size: 1, side: 'enemy', name: 'Гоблин', hp: { v: 20, max: 20 }, ...t, x: t.x * g, y: t.y * g }));
        ts.sel = null;
        K.drawNow ? K.drawNow() : K.draw();
        return BL.frame();
      },
      frame: () => new Promise(r => (K.draw(), requestAnimationFrame(() => requestAnimationFrame(r)))),
      tok: id => BL.sc().tokens.find(t => t.id === id),
      hit: (id, v) => ((BL.tok(id).hp.v = v), BL.frame()),
      go: (id, x, y) => (Object.assign(BL.tok(id), { x: x * g, y: y * g }), BL.frame()),
      px(x, y) {
        const k = ts.cv.width / ts.cv.clientWidth,
          d = ts.ctx.getImageData((60 + x * g * 0.8) * k, (60 + y * g * 0.8) * k, 1, 1).data;
        return [d[0], d[1], d[2]];
      },
    };
  });
  const ev = f => p.evaluate(f);
  let r = await ev(async () => {
    await BL.set([
      { id: 'a', x: 2, y: 2 },
      { id: 'b', x: 5, y: 2, name: 'Скелет' },
      { id: 'c', x: 8, y: 2, name: 'Каменный голем' },
      { id: 'd', x: 11, y: 2, name: 'Призрак' },
      { id: 'e', x: 14, y: 2, blood: 'gold' },
      { id: 'f', x: 14, y: 5, name: 'Зверь', tags: 'растение' },
    ]);
    const n0 = BL.sc().splats.length;
    for (const t of BL.sc().tokens) t.hp.v = 12;
    await BL.frame();
    const c = BL.sc()
      .splats.map(s => s.c)
      .join();
    await BL.hit('a', 18);
    return { n0, c, heal: BL.sc().splats.length };
  });
  ok(
    'пятно при потере хитов, цвет по виду и свой у токена, у призрака нет, лечение без пятна',
    r.n0 === 0 && r.c === 'red,dark,oil,gold,sap' && r.heal === 5,
    r
  );
  // стена
  r = await ev(async () => {
    await BL.set([{ id: 'a', x: 5, y: 3 }], { walls: [{ x1: 6 * 70, y1: 0, x2: 6 * 70, y2: 840 }] });
    await BL.hit('a', 0);
    const s = BL.sc().splats[0];
    return { o: s.o, x: s.x, r: s.r };
  });
  ok('стена обрезает пятно', r.o && r.o.length === 24 && Math.abs(r.x + r.o[0] - 420) <= 2 && r.o[12] > r.o[0], r);
  // след
  r = await ev(async () => {
    const out = {};
    await BL.set([{ id: 'a', x: 1, y: 5 }]);
    await BL.go('a', 5, 5);
    out.healthy = BL.sc().splats.length;
    const run = async (v, x = 5, o = {}) => {
      await BL.set([{ id: 'a', x: 1, y: 5, hp: { v, max: 20 } }], o);
      await BL.go('a', x, 5);
      return BL.sc().splats.length;
    };
    out.half = await run(9);
    out.bad = await run(4);
    out.dead = await run(0);
    out.off = await run(4, 5, { splatTrail: false });
    out.jump = await run(4, 18);
    out.wall = await run(4, 5, { walls: [{ x1: 210, y1: 0, x2: 210, y2: 840 }] });
    await BL.set([{ id: 'a', x: 1, y: 5, hidden: true, hp: { v: 9, max: 20 } }]);
    await BL.go('a', 5, 5);
    await BL.hit('a', 2);
    out.hidden = BL.sc().splats.length;
    // короткими шагами капель столько же, сколько одним
    await BL.set([{ id: 'a', x: 1, y: 5, hp: { v: 4, max: 20 } }]);
    for (let i = 1; i <= 8; i++) await BL.go('a', 1 + i / 2, 5);
    out.steps = BL.sc().splats.length;
    out.line = BL.sc().splats.every(s => Math.abs(s.y - 385) < 12 && s.d);
    return out;
  });
  ok('след: от половины хитов, чем хуже, тем гуще', !r.healthy && r.half >= 3 && r.bad > r.half && r.dead > r.bad, r);
  ok('без следа: выключено, перенос, сквозь стену, скрытый', !r.off && !r.jump && !r.wall && !r.hidden, r);
  ok('след шагами такой же, как одним ходом', Math.abs(r.steps - r.bad) <= 1 && r.line, r);
  // перетаскивание мышью: след один раз, по итоговому месту
  await ev(() => BL.set([{ id: 'a', x: 2, y: 2, hp: { v: 4, max: 20 } }]));
  const cv = await p.$eval('.tb-cv', x => [x.getBoundingClientRect().left, x.getBoundingClientRect().top]);
  const at = (x, y) => [cv[0] + 60 + (x + 0.5) * 56, cv[1] + 60 + (y + 0.5) * 56];
  await p.mouse.move(...at(2, 2));
  await p.mouse.down();
  await p.mouse.move(...at(4, 5), { steps: 6 });
  await p.waitForTimeout(80);
  const mid = await ev(() => BL.sc().splats.length);
  await p.mouse.move(...at(7, 2), { steps: 6 });
  await p.mouse.up();
  await p.waitForTimeout(400);
  r = await ev(() => ({ n: BL.sc().splats.length, y: Math.max(0, ...BL.sc().splats.map(s => s.y)), x: BL.tok('a').x / 70 }));
  ok('мышью: пока тянут, следа нет; потом — по прямой', mid === 0 && r.n > 5 && r.y < 200 && r.x === 7, { mid, ...r });
  // отмена и предел
  r = await ev(async () => {
    await BL.set([{ id: 'a', x: 2, y: 2, hp: { v: 4, max: 20 } }]);
    const sc = BL.sc();
    sc.tokens = JSON.parse(JSON.stringify(sc.tokens));
    sc.tokens[0].x = 700;
    await BL.frame();
    const undo = sc.splats.length;
    sc.splats = Array.from({ length: 240 }, (_, i) => ({ x: i, y: 5, r: 5, s: i, c: 'red' }));
    await BL.hit('a', 1);
    return { undo, n: BL.sc().splats.length, first: BL.sc().splats[0].x };
  });
  ok('подмена токена («Отменить») следа не дает; самые старые уходят', !r.undo && r.n === 240 && r.first === 1, r);
  // на токене
  r = await ev(async () => {
    const red = async (v, o = {}) => {
      await BL.set([{ id: 'a', x: 3, y: 3, color: '#ffffff', hp: { v, max: 20 }, ...o.t }], o);
      let k = 0;
      for (let i = 0; i < 40; i++)
        for (let j = 0; j < 40; j++) {
          const [q, g] = BL.px(3 + i / 40, 3 + j / 40);
          if (q > 120 && g < 140) k++;
        }
      return k;
    };
    return { full: await red(20), low: await red(9), dead: await red(0), off: await red(0, { splatTok: false }), none: await red(0, { splat: '' }), no: await red(0, { t: { blood: 'none' } }) }; // prettier-ignore
  });
  ok('кровь на токене: чем меньше хитов, тем больше', r.low > r.full + 15 && r.dead > r.low, r);
  ok('отключается: сцена, «нет» у токена', r.off === r.full && r.none === r.full && r.no === r.full, r);
  // окно игрока
  r = await ev(async () => {
    const ts = VTT.Table.now().ts,
      look = async o => {
        await BL.set([{ id: 'a', x: 3, y: 3, color: '#ffffff', hp: { v: 0, max: 20 } }], o);
        ts.player = true;
        await BL.frame();
        let k = 0;
        for (let i = 0; i < 40; i++)
          for (let j = 0; j < 40; j++) {
            const [q, g] = BL.px(3 + i / 40, 3 + j / 40);
            if (q > 120 && g < 140) k++;
          }
        ts.player = false;
        return k;
      };
    return { hid: await look({ hpWords: undefined }), bars: await look({ hpWords: 'bars' }) };
  });
  ok('игрок: здоровье противника скрыто — крови на портрете нет', r.bars > r.hid + 20, r);
  r = await ev(async () => {
    const ts = VTT.Table.now().ts,
      K = VTT.Table.kit,
      c = ts.ctx;
    await BL.set([], { splats: [{ x: 700, y: 400, r: 40, s: 5, c: 'red' }], fog: true, tokens: [] });
    const cnt = async pl => {
      ts.player = pl;
      let k = 0;
      const f = c.fill;
      c.fill = function (...a) {
        if (/138, 14, 24|8a0e18/.test(String(c.fillStyle))) k++;
        return f.apply(this, a);
      };
      K.blood.draw();
      c.fill = f;
      ts.player = false;
      return k;
    };
    return { gm: await cnt(false), pl: await cnt(true) };
  });
  ok('под туманом игрок пятна не видит, ведущий видит', r.gm === 1 && r.pl === 0, r);
  const o = NV.forPlayers({ scene: { tokens: [{ id: 'a', x: 1, y: 1, side: 'enemy', blood: 'sap', bk: 'dark', hp: { v: 1, max: 9 } }], splats: [{ x: 1 }], splat: 'kind' }, chars: {} }); // prettier-ignore
  const v = NV.playerView(o, { charId: 'z', pcs: new Set() }).scene;
  ok(
    'сеть: цвет уходит, хиты нет',
    v.tokens[0].blood === 'sap' && v.tokens[0].bk === 'dark' && !v.tokens[0].hp && v.splats.length === 1,
    v.tokens[0]
  );
  // настройки
  await ev(async () => {
    await BL.set([{ id: 'a', name: 'Волк', x: 3, y: 3 }, { id: 'b', name: 'Скелет', x: 9, y: 6, hp: { v: 9, max: 20 } }, { id: 'c', name: 'Слизь', x: 6, y: 8 }], { fog: false, walls: [{ x1: 280, y1: 0, x2: 280, y2: 840 }] }); // prettier-ignore
    await BL.hit('a', 3);
    await BL.hit('c', 0);
    await BL.go('b', 13, 4);
    VTT.Table.kit.tokCfg.open(BL.tok('a'), 'look');
  });
  await p.waitForTimeout(300);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.selectOption('[data-tkblood]', 'slime');
  await p.waitForTimeout(150);
  ok(
    '«Кровь» в настройках токена',
    (await ev(() => BL.tok('a').blood)) === 'slime' && (await p.$eval('[data-tkblood]', x => x.value)) === 'slime'
  );
  r = await ev(() => {
    const d = document.createElement('div');
    d.innerHTML = VTT.Table.kit.blood.sceneHtml();
    const on = d.querySelectorAll('input').length;
    BL.sc().splat = '';
    d.innerHTML = VTT.Table.kit.blood.sceneHtml();
    return { on, off: d.querySelectorAll('input').length, clr: d.textContent.includes('Убрать следы') };
  });
  ok('настройки сцены: след и кровь на токене — только при включенных следах', r.on === 2 && r.off === 0 && r.clr, r);
  ok('без ошибок', !errs.length, errs);
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
