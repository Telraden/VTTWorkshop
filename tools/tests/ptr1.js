// Патрули НИП (table-patrol.js, table-path.js; решение автора 26.12.2026): путь в обход стен на квадратах и гексах, двери
// (обычная, запертая, забыл закрыть), точки по кругу и туда-обратно, область, занятая клетка, подозрение и тревога, соседи,
// «Крадется», бой и «Продолжить патруль после боя», вкладка настроек, игрокам маршрут не уходит.
// Время — свое: шаги зовет проверка. Запуск: сервер на 8765, затем node tools/tests/ptr1.js. VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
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
  await p.evaluate(async () => {
    await api.charSave({ id: 'p-hero', name: 'Герой', system: 'gurps4', data: { total: 100, skills: [] }, fields: {} });
    await go('table');
  });
  await p.waitForTimeout(1800);
  await p.evaluate(async () => {
    const f = document.querySelector('.tb-first');
    if (f) f.remove();
    const K = VTT.Table.kit,
      ts = VTT.Table.now().ts,
      g = 70;
    await K.need(['p-hero']);
    window.PT = {
      g,
      // сцена 20×12: стена по x = 10 с дверью в клетках 5–6
      set(tokens, o = {}) {
        const { sc } = VTT.Table._dbg();
        Object.assign(sc.grid, { size: g, type: o.hex ? 'hex' : 'square', ox: 0, oy: 0, snap: 'center' });
        Object.assign(sc, {
          w: g * 20,
          h: g * 12,
          fog: false,
          dark: 0,
          csys: 'gurps4',
          drawings: o.draw || [],
          paused: false,
          patrolBack: undefined,
        });
        sc.combat = { on: false, list: [], round: 0 };
        sc.walls = o.walls || [
          { id: 'w1', x1: g * 10, y1: 0, x2: g * 10, y2: g * 5 },
          { id: 'dr', x1: g * 10, y1: g * 5, x2: g * 10, y2: g * 6, door: true, ...(o.door || {}) },
          { id: 'w2', x1: g * 10, y1: g * 6, x2: g * 10, y2: g * 12 },
        ];
        sc.tokens = tokens.map(t => ({ size: 1, side: 'enemy', ...t, x: t.x * g, y: t.y * g }));
        ts.sel = null;
        K.patrol._run.clear();
      },
      tok: id => VTT.Table._dbg().sc.tokens.find(t => t.id === id),
      at: id => [PT.tok(id).x / g, PT.tok(id).y / g],
      now: 1e13,
      go(k) {
        for (let i = 0; i < k; i++) K.patrol.tick((PT.now += 60000));
      },
      c: (x, y) => [(x + 0.5) * g, (y + 0.5) * g],
      patrol: o => ({ patrol: { on: true, mode: 'pts', pts: [], sec: 1, see: 3, door: true, forget: 0, ...o } }),
      door: () => VTT.Table._dbg().sc.walls.find(w => w.id === 'dr'),
    };
  });
  const ev = f => p.evaluate(f);
  // ---------- путь ----------
  let r = await ev(() => {
    const K = VTT.Table.kit;
    PT.set([{ id: 'a', x: 8, y: 2 }], { walls: [{ id: 'w', x1: 700, y1: 0, x2: 700, y2: 700 }] });
    const L = K.patrol.way(PT.tok('a'), PT.c(12, 2)),
      ends = L && L.at(-1).map(v => v / 70 - 0.5);
    PT.set([{ id: 'a', x: 8, y: 2 }], { walls: [{ id: 'w', x1: 700, y1: 0, x2: 700, y2: 840 }] });
    const no = K.patrol.way(PT.tok('a'), PT.c(12, 2)),
      t0 = performance.now();
    K.patrol.way(PT.tok('a'), PT.c(12, 2));
    const ms = performance.now() - t0;
    PT.set([{ id: 'a', x: 8, y: 2 }], { hex: true, walls: [{ id: 'w', x1: 700, y1: 0, x2: 700, y2: 500 }] });
    const H = K.patrol.way(PT.tok('a'), [70 * 13, 70 * 2]);
    return { n: L && L.length, y: L && Math.max(...L.map(q => q[1])) / 70, ends, no, ms, h: H && H.length };
  });
  ok('путь огибает стену и приходит в клетку', r.n > 8 && r.y > 10 && r.ends.join() === '12,2', r);
  ok('глухая стена — пути нет, расчет быстрый', r.no === null && r.ms < 200, r.ms);
  ok('путь на гексах', r.h > 5, r.h);
  // ---------- двери ----------
  r = await ev(() => {
    PT.set([{ id: 'a', x: 8, y: 5, mod: PT.patrol({ pts: [PT.c(12, 5), PT.c(8, 5)] }) }]);
    const L = [];
    for (let i = 0; i < 8; i++) (PT.go(1), L.push([PT.at('a')[0], PT.door().open ? 1 : 0]));
    return L;
  });
  ok('дверь открыта, пройдена и закрыта за собой', r.some(x => x[1]) && r.some(x => x[0] >= 11 && !x[1]), r);
  r = await ev(() => {
    const T = o => {
      PT.set([{ id: 'a', x: 8, y: 5, mod: PT.patrol({ pts: [PT.c(12, 5)], ...o }) }], { door: { locked: true } });
      PT.go(10);
      return PT.at('a')[0];
    };
    const no = T({}),
      key = T({ lock: true });
    PT.set([{ id: 'a', x: 8, y: 5, mod: PT.patrol({ pts: [PT.c(12, 5)], forget: 100 }) }]);
    PT.go(10);
    return { no, key, open: !!PT.door().open };
  });
  ok('запертая дверь — только с ключом', r.no === 8 && r.key === 12, r);
  ok('забыл закрыть — дверь осталась открытой', r.open);
  // ---------- точки, область, занятая клетка ----------
  r = await ev(() => {
    const seq = o => {
      PT.set([{ id: 'a', x: 1, y: 1, mod: PT.patrol({ pts: [PT.c(1, 1), PT.c(4, 1), PT.c(4, 4)], ...o }) }]);
      const L = [];
      for (let i = 0; i < 24; i++) {
        PT.go(1);
        const a = PT.at('a').join();
        if (['1,1', '4,1', '4,4'].includes(a) && L.at(-1) !== a) L.push(a);
      }
      return L.slice(0, 5).join(' ');
    };
    return { loop: seq({}), back: seq({ back: true }) };
  });
  ok('по кругу и туда-обратно', /4,1 4,4 1,1 4,1/.test(r.loop) && /4,1 4,4 4,1 1,1/.test(r.back), r);
  r = await ev(() => {
    const z = { id: 'z', type: 'rect', pts: [[70, 70], [70 * 7, 70 * 7]] }, // prettier-ignore
      cells = how => {
        PT.set([{ id: 'a', x: 2, y: 2, mod: PT.patrol({ mode: 'area', zone: 'z', how }) }], { draw: [z] });
        const S = new Set();
        for (let i = 0; i < 60; i++) (PT.go(1), S.add(PT.at('a').join()));
        return [...S];
      };
    return { in: cells('in'), edge: cells('edge') };
  });
  const box = L => L.every(s => s.split(',').every(v => v >= 1 && v <= 6));
  ok('внутри области', r.in.length > 8 && box(r.in), r.in.length);
  ok(
    'вдоль края: середины не касается',
    r.edge.length > 12 && box(r.edge) && !r.edge.includes('3,3') && !r.edge.includes('4,4'),
    r.edge.length
  );
  r = await ev(() => {
    PT.set([
      { id: 'a', x: 1, y: 1, mod: PT.patrol({ pts: [PT.c(6, 1)] }) },
      { id: 'b', x: 3, y: 1 },
    ]);
    PT.go(3);
    const w = PT.at('a').join();
    PT.go(12);
    return { w, end: PT.at('a').join() };
  });
  ok('занятая клетка: ждет, потом обходит', r.w === '2,1' && r.end === '6,1', r);
  // ---------- подозрение и тревога ----------
  r = await ev(() => {
    const K = VTT.Table.kit;
    PT.set(
      [
        { id: 'a', x: 2, y: 5, face: 90, mod: PT.patrol({ pts: [PT.c(2, 5)] }) },
        { id: 'c', x: 2, y: 9, face: 0, mod: PT.patrol({ pts: [PT.c(2, 9)] }) },
        { id: 'far', x: 15, y: 9, mod: PT.patrol({ pts: [PT.c(15, 9)] }) },
        { id: 'h', x: 7, y: 5, charId: 'p-hero', side: 'ally' },
      ],
      {}
    );
    const st = () => ['a', 'c', 'far'].map(i => K.patrol.state(PT.tok(i)) || '-').join();
    PT.go(1);
    const s1 = st();
    PT.go(2);
    const s2 = st(),
      hero = PT.tok('h');
    hero.hidden = true;
    PT.go(4);
    const near = PT.at('a');
    PT.go(12);
    return { s1, s2, near, s3: st(), back: PT.at('a').join() };
  });
  ok('увидел — подозрение, через три шага тревога и сосед присоединился, за стеной нет', /^susp/.test(r.s1) && r.s2 === 'alarm,alarm,-', r);
  ok('идет туда, где видел, осматривается и возвращается к обходу', r.near[0] > 4 && r.s3 === '-,-,-' && r.back === '2,5', r);
  r = await ev(() => {
    const K = VTT.Table.kit,
      see = (o, g = {}, wl) => {
        PT.set([{ id: 'a', x: 5, y: 5, face: 90, mod: PT.patrol({ pts: [PT.c(5, 5)] }), ...g }, { id: 'h', x: 8, y: 5, charId: 'p-hero', side: 'ally', ...o }], wl); // prettier-ignore
        PT.go(1);
        return K.patrol.state(PT.tok('a'));
      };
    return {
      yes: see({}),
      behind: see({ x: 2 }),
      wall: see({ x: 12 }),
      hidden: see({ hidden: true }),
      unseen: see({ mod: { unseen: true } }),
      friend: see({ side: 'enemy' }),
      ally: see({ side: 'enemy' }, { side: 'ally' }),
    };
  });
  ok(
    'за спиной, за стеной, скрытого, «не замечают» и своего не видит',
    r.yes === 'susp' && ['behind', 'wall', 'hidden', 'unseen', 'friend'].every(k => !r[k]),
    r
  );
  ok('союзный патруль замечает врагов', r.ally === 'susp');
  r = await ev(() => {
    const K = VTT.Table.kit,
      rnd = Math.random,
      see = (per, seq) => {
        PT.set([{ id: 'a', x: 5, y: 5, face: 90, per, mod: PT.patrol({ pts: [PT.c(5, 5)] }) }, { id: 'h', x: 8, y: 5, charId: 'p-hero', side: 'ally', mod: { sneak: true } }]); // prettier-ignore
        let i = 0;
        Math.random = () => seq[i++ % seq.length];
        PT.go(1);
        Math.random = rnd;
        return K.patrol.state(PT.tok('a'));
      };
    // 3d6 Восприятия, затем 3d6 Скрытности
    return { spot: see(12, [0.2, 0.2, 0.2, 0.9, 0.9, 0.9]), miss: see(6, [0.9, 0.9, 0.9, 0.1, 0.1, 0.1]) };
  });
  ok('«Крадется» — решает состязание', r.spot === 'susp' && !r.miss, r);
  // ---------- бой ----------
  r = await ev(async () => {
    const { bus } = await import('./reg.js'),
      { sc } = VTT.Table._dbg(),
      one = keep => {
        PT.set([{ id: 'a', x: 1, y: 1, mod: PT.patrol({ pts: [PT.c(6, 1), PT.c(1, 1)] }) }]);
        if (keep) sc.patrolBack = true;
        sc.combat.on = true;
        PT.go(3);
        const inFight = PT.at('a').join();
        sc.combat.on = false;
        bus.emit('combatEnd', { sc });
        PT.go(3);
        return [inFight, PT.at('a').join()];
      };
    return { off: one(false), on: one(true) };
  });
  ok('в бою стоит; после боя по умолчанию не продолжает', r.off.join(' ') === '1,1 1,1', r.off);
  ok('«Продолжить патруль после боя» — продолжает', r.on[0] === '1,1' && r.on[1] === '4,1', r.on);
  // ---------- окно ----------
  await ev(() => {
    PT.set([{ id: 'a', name: 'Стражник', x: 3, y: 3 }]);
    VTT.Table.now().ts.view.x = 60;
    VTT.Table.now().ts.view.y = 60;
    VTT.Table.now().ts.view.s = 0.8;
    VTT.Table.kit.tokCfg.open(PT.tok('a'), 'patrol');
  });
  await p.waitForTimeout(200);
  ok('без точек «Запустить» недоступно', await p.$eval('[data-ptgo="run"]', x => x.disabled));
  await p.click('[data-ptgo="pts"]');
  const cv = await p.$eval('.tb-cv', x => [x.getBoundingClientRect().left, x.getBoundingClientRect().top]);
  for (const [x, y] of [[5, 3], [5, 6], [8, 6]]) await p.mouse.click(cv[0] + 60 + (x + 0.5) * 56, cv[1] + 60 + (y + 0.5) * 56); // prettier-ignore
  await p.keyboard.press('Backspace');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(200);
  r = await ev(() =>
    PT.tok('a')
      .mod.patrol.pts.map(q => q.map(v => v / 70 - 0.5).join())
      .join(' ')
  );
  ok('точки щелчками, Backspace убирает последнюю, Enter возвращает окно', r === '5,3 5,6' && !!(await p.$('.tkc [data-ptgo="run"]')), r);
  await p.fill('[data-ptf="see"]', '5');
  await p.check('[data-ptsc]');
  await p.click('[data-ptgo="run"]');
  if (process.env.SHOT) (await ev(() => (VTT.Table.now().ts.sel = PT.tok('a')) && VTT.Table.kit.draw()), await p.waitForTimeout(300), await p.screenshot({ path: process.env.SHOT })); // prettier-ignore
  r = await ev(() => ({ ...PT.tok('a').mod.patrol, back2: VTT.Table._dbg().sc.patrolBack }));
  ok('настройки записаны, патруль запущен', r.on === true && r.see === 5 && r.back2 === true, r);
  await p.waitForTimeout(2600);
  ok('сам идет по времени', (await ev(() => PT.at('a').join())) !== '3,3');
  ok('без ошибок', !errs.length, errs);
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
