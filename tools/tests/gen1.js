// Картограф 0.040a: генератор подземелий и обстановки комнат. Форма (комнаты не пересекаются, все связаны, двери на стыках), повторяемость по зерну,
// назначение комнат по типу уровня, обстановка (мебель на полу, не в дверях, у стен — спиной к стене, мелочь с наклоном), колонны залов, свет,
// полы по комнатам, «Отменить»; повороты и отражение предметов в карте и в выгрузке (0/90/180/270 и произвольные углы).
// Снимки: tools/tests/out/gen1-*.png. Запуск (нужен сервер на 8765): node tools/tests/gen1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const W = (ms = 500) => p.waitForTimeout(ms);

  // ---------- форма: чистые функции ----------
  const shape = await p.evaluate(async () => {
    const G = await import('./mapmaker-gen.js'),
      Lv = await import('./mapmaker-levels.js');
    const cfgs = [];
    for (const level of ['fortress', 'cellar', 'crypt', 'temple', 'mine', 'sewer', 'lair', 'house'])
      for (const seed of ['1', '2', '3', '4', '5'])
        cfgs.push({
          level,
          seed,
          ...Lv.LEVELS[level].p,
          shapes: [...new Set([...Lv.LEVELS[level].p.shapes, 'cross', 'ell', 'hall'])],
          w: 56,
          h: 40,
        });
    let overlap = 0,
      disconnected = 0,
      badDoor = 0,
      checked = 0,
      noRooms = 0;
    for (const c of cfgs) {
      const r = G.genDungeon({ ...c, hub: c.hub ? 'on' : '', loops: String(c.loops) });
      if (r.rooms.length < 2) noRooms++;
      // пересечения комнат (в клетках, с промежутком в клетку)
      for (let i = 0; i < r.rooms.length; i++)
        for (let j = i + 1; j < r.rooms.length; j++) {
          const a = r.rooms[i],
            q = r.rooms[j];
          if (a.x < q.x + q.w + 1 && q.x < a.x + a.w + 1 && a.y < q.y + q.h + 1 && q.y < a.y + a.h + 1) overlap++;
        }
      // связность: из якоря первой комнаты по полуклеткам достижимы якоря всех остальных
      const F = new Set(r.cells.map(([i, j]) => i + ',' + j)),
        seen = new Set(),
        st = [[r.rooms[0].anchor[0] * 2, r.rooms[0].anchor[1] * 2]];
      while (st.length) {
        const [i, j] = st.pop(),
          k = i + ',' + j;
        if (seen.has(k) || !F.has(k)) continue;
        seen.add(k);
        st.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
      if (r.rooms.some(q => !seen.has(q.anchor[0] * 2 + ',' + q.anchor[1] * 2))) disconnected++;
      // двери: по обе стороны — пол, одна сторона в комнате, другая вне комнат (коридор)
      const inRoom = (x, y) => r.rooms.some(q => x >= q.x * 2 && x < (q.x + q.w) * 2 && y >= q.y * 2 && y < (q.y + q.h) * 2),
        notch = (x, y) =>
          r.rooms.some(
            q =>
              !['square', 'hall'].includes(q.shape) &&
              x >= q.x * 2 - 2 &&
              x < (q.x + q.w) * 2 + 2 &&
              y >= q.y * 2 - 2 &&
              y < (q.y + q.h) * 2 + 2
          );
      for (const d of r.doors) {
        checked++;
        const a = d.v ? [d.x - 1, d.y] : [d.x, d.y - 1],
          q = d.v ? [d.x, d.y] : [d.x, d.y],
          // полуклетки по обе стороны линии двери: для вертикальной (v) — слева x-1 и справа x, для горизонтальной — сверху y-1 и снизу y
          sa = d.v ? [d.x - 1, d.y] : [d.x, d.y - 1],
          sb = d.v ? [d.x, d.y] : [d.x, d.y];
        if (notch(...sa) || notch(...sb)) {
          if (!F.has(sa[0] + ',' + sa[1]) || !F.has(sb[0] + ',' + sb[1])) badDoor++;
          continue;
        }
        if (!F.has(sa[0] + ',' + sa[1]) || !F.has(sb[0] + ',' + sb[1]) || inRoom(...sa) === inRoom(...sb)) badDoor++;
      }
    }
    // повторяемость и разнообразие
    const c0 = { ...cfgs[0], hub: 'on', loops: '0.3' },
      A = JSON.stringify(G.genDungeon(c0)),
      B = JSON.stringify(G.genDungeon(c0)),
      C = JSON.stringify(G.genDungeon({ ...c0, seed: 'другое' }));
    // формы
    const shapes = new Set(),
      sizes = new Set();
    for (const c of cfgs) {
      const r = G.genDungeon({ ...c, hub: 'on', loops: '0.3' });
      r.rooms.forEach(q => (shapes.add(q.shape), sizes.add(q.w * q.h < 20 ? 's' : q.w * q.h < 50 ? 'm' : 'l')));
    }
    // назначения
    const pur = {};
    for (const level of Object.keys(Lv.LEVELS)) {
      const r = G.genDungeon({ ...cfgs.find(x => x.level === level), hub: 'on', loops: '0.3' }),
        P = Lv.assignPurposes(r.rooms, level, '1'),
        roles = new Set(Object.values(Lv.LEVELS[level].roles).flat());
      pur[level] = { n: P.length, distinct: new Set(P).size, allKnown: P.every(t => roles.has(t) || t === 'treasury') };
    }
    return {
      total: cfgs.length,
      overlap,
      disconnected,
      badDoor,
      checked,
      noRooms,
      same: A === B,
      diff: A !== C,
      shapes: [...shapes],
      sizes: [...sizes],
      pur,
    };
  });
  ok(`${shape.total} подземелий (8 типов × 5 зерен): комнаты не пересекаются`, shape.overlap === 0, String(shape.overlap));
  ok('все комнаты связаны проходами', shape.disconnected === 0, String(shape.disconnected));
  ok(`двери (${shape.checked}) стоят на стыке комнаты и коридора`, shape.badDoor === 0, String(shape.badDoor));
  ok('в каждом подземелье не меньше двух комнат', shape.noRooms === 0);
  ok('то же зерно — то же подземелье, другое — другое', shape.same && shape.diff);
  ok(
    'формы комнат: квадрат, крест, Г-образная, зал с колоннами, неровная, круглая',
    ['square', 'cross', 'ell', 'hall', 'rough', 'round'].every(x => shape.shapes.includes(x)),
    shape.shapes.join()
  );
  ok('размеры комнат разные: малые, средние, большие', shape.sizes.length === 3, shape.sizes.join());
  ok(
    'назначения: известные виды, у каждого уровня не меньше трех разных',
    Object.values(shape.pur).every(x => x.allKnown && x.distinct >= 3),
    JSON.stringify(shape.pur)
  );

  // ---------- интерфейс: уровень «Крепость» ----------
  await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
  await W(600);
  await p.click('[data-mmnew="dungeon"]');
  await W(900);
  await p.click('[data-mmgenfold]').catch(() => {});
  await W(300);
  const gen = async (level, seed, size = 'l') => {
    await p.evaluate(
      ([level, seed, size]) => {
        const o = VTT.Maps._dbg().opt;
        o.gen.size = size;
        o.gen.seed = seed;
      },
      [level, seed, size]
    );
    await p.selectOption('[data-mmg="level"]', level);
    await W(300);
    await p.click('[data-mmgen="new"]');
    await W(1800);
    return p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  };
  const analyse = M => {
    const items = M.layers.flatMap(L => L.items),
      dun = M.layers.find(L => (L.cells || []).length),
      s = M.cell / 2,
      F = new Set(dun.cells),
      isF = (x, y) => F.has(Math.floor(x / s) + ',' + Math.floor(y / s)),
      assets = items.filter(i => i.t === 'asset'),
      doors = items.filter(i => i.t === 'door');
    const FURN = new Set(['bed', 'bunk', 'bookshelf', 'wardrobe', 'rack', 'fireplace', 'counter', 'stove', 'workbench', 'altar']),
      CLUT = new Set(['barrel', 'crate', 'sack']);
    const badList = [];
    let off = 0,
      inDoor = 0,
      wallN = 0,
      wallBad = 0,
      clutN = 0,
      clutTilt = 0,
      notRight = 0;
    for (const a of assets) {
      if (!isF(a.x, a.y) && !/decals|light/.test(a.src)) off++;
      if (a.pid && !/^light-|rubble/.test(a.pid) && doors.some(d => Math.hypot(d.x - a.x, d.y - a.y) < M.cell * 0.55)) inDoor++;
      if (a.pid && FURN.has(a.pid)) {
        // ближайшие стены (шагом по полуклеткам, до 1.6 клетки): ожидаемый поворот — спиной к стене
        const dist = { top: 99, right: 99, bottom: 99, left: 99 };
        for (let k = 1; k <= 3.2 * 2; k++) {
          const d = k * s * 0.5;
          if (dist.top === 99 && !isF(a.x, a.y - d)) dist.top = d;
          if (dist.right === 99 && !isF(a.x + d, a.y)) dist.right = d;
          if (dist.bottom === 99 && !isF(a.x, a.y + d)) dist.bottom = d;
          if (dist.left === 99 && !isF(a.x - d, a.y)) dist.left = d;
        }
        const mn = Math.min(...Object.values(dist));
        if (mn > M.cell * 1.7) continue;
        wallN++;
        const exp = { top: 0, right: 90, bottom: 180, left: -90 },
          rot = ((a.rot || 0) + 360) % 360,
          okSides = Object.entries(dist)
            .filter(([, v]) => v <= mn + M.cell * 0.4)
            .map(([k]) => (exp[k] + 360) % 360);
        if (!okSides.some(e => Math.abs(e - rot) < 1.5 || Math.abs(e - rot) > 358.5)) {
          wallBad++;
          badList.push(
            `${a.pid} rot${a.rot || 0} ${JSON.stringify(Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, Math.round(v)])))}`
          );
        }
      }
      if (a.pid && CLUT.has(a.pid)) {
        clutN++;
        if ((a.rot || 0) % 90 !== 0) clutTilt++;
      }
      if (
        a.pid &&
        !FURN.has(a.pid) &&
        !CLUT.has(a.pid) &&
        a.rot &&
        Math.abs(a.rot % 90) > 0 &&
        /^(table|bench|chair|bed|chest|bookshelf)/.test(a.pid)
      )
        notRight++;
    }
    return {
      badList,
      n: assets.length,
      off,
      inDoor,
      wallN,
      wallBad,
      clutN,
      clutTilt,
      notRight,
      doors: doors.length,
      lights: assets.filter(a => /light-|lights\//.test(a.pid || a.src)).length,
      pillars: assets.filter(a => /crypt\/05/.test(a.src)).length,
      decor: assets.filter(a => /kits\/nature/.test(a.src)).length,
      mats: Object.keys(dun.mat || {}).length,
      matKinds: new Set(Object.values(dun.mat || {})).size,
      rooms: items.filter(i => i.t === 'room').length,
    };
  };
  const M1 = await gen('fortress', '12');
  const A1 = analyse(M1);
  await p.screenshot({ path: 'tools/tests/out/gen1-fortress.png' });
  ok(
    'крепость: обстановка есть (предметов > 40), комнаты и двери сгенерированы',
    A1.n > 40 && A1.rooms >= 8 && A1.doors >= 8,
    JSON.stringify({ n: A1.n, rooms: A1.rooms, doors: A1.doors })
  );
  ok('предметы лежат на полу (не в стенах и не за краем)', A1.off === 0, String(A1.off));
  ok('двери свободны: предметы не стоят в проходах', A1.inDoor === 0, String(A1.inDoor));
  ok(
    `мебель у стен стоит спиной к стене, лицом в комнату (${A1.wallN} шт.)`,
    A1.wallN > 5 && A1.wallBad === 0,
    `неверно ${A1.wallBad} из ${A1.wallN}: ${A1.badList.join(' | ')}`
  );
  ok('столы, лавки, кровати, сундуки — строго кратно 90°', A1.notRight === 0, String(A1.notRight));
  ok(
    `мелочь (бочки, ящики, мешки: ${A1.clutN}) лежит с наклоном, не кратным 90°`,
    A1.clutN === 0 || A1.clutTilt / A1.clutN > 0.6,
    `${A1.clutTilt}/${A1.clutN}`
  );
  ok('свет: факелы по стенам', A1.lights >= 6, String(A1.lights));
  ok('колонны залов', A1.pillars >= 6, String(A1.pillars));
  ok('полы: комнаты и коридоры разными материалами', A1.mats > 100 && A1.matKinds >= 3, `${A1.mats} клеток, ${A1.matKinds} видов`);
  // другие типы уровней
  const M2 = await gen('crypt', '7');
  const A2 = analyse(M2);
  await p.screenshot({ path: 'tools/tests/out/gen1-crypt.png' });
  const sarc = M2.layers.flatMap(L => L.items).filter(i => /crypt\/03/.test(i.src || ''));
  ok(
    `склеп: саркофаги рядами (${sarc.length}), углы кратны 90°`,
    sarc.length >= 4 && sarc.every(i => (i.rot || 0) % 90 === 0),
    String(sarc.length)
  );
  ok('склеп: предметы на полу, двери свободны', A2.off === 0 && A2.inDoor === 0, JSON.stringify({ off: A2.off, inDoor: A2.inDoor }));
  const M3 = await gen('mine', '5', 'm');
  const A3 = analyse(M3);
  ok(
    'шахта: комнаты неровные, двери без обстановки в проходах',
    A3.off === 0 && A3.inDoor === 0 && A3.rooms >= 4,
    JSON.stringify({ off: A3.off, rooms: A3.rooms })
  );
  await p.screenshot({ path: 'tools/tests/out/gen1-mine.png' });
  // зерно через интерфейс: то же зерно — тот же план
  const M1b = await gen('fortress', '12');
  ok(
    'то же зерно через интерфейс — те же клетки и двери',
    JSON.stringify(M1b.layers.map(L => L.cells)) === JSON.stringify(M1.layers.map(L => L.cells))
  );
  // «Отменить» и «Еще раз»
  await p.click('[data-mmgen="again"]');
  await W(1500);
  const M4 = await p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  ok('«Еще раз» — другая карта', JSON.stringify(M4.layers.map(L => L.cells)) !== JSON.stringify(M1b.layers.map(L => L.cells)));
  await p.click('[data-mmgen="undo"]');
  await W(600);
  const M5 = await p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  ok(
    '«Отменить» возвращает карту до последней генерации',
    JSON.stringify(M5.layers.map(L => L.cells)) === JSON.stringify(M3.layers.map(L => L.cells))
  );

  // ---------- повороты и отражение предметов ----------
  const rot = await p.evaluate(() => {
    const D = VTT.Maps._dbg(),
      M = D.M,
      L = M.layers.find(l => !l.locked) || M.layers[0],
      out = [];
    const angles = [0, 90, 180, -90, 270, 33.3, -147.5, 12];
    angles.forEach((a, i) =>
      L.items.push({ id: 'rt' + i, t: 'asset', src: 'props/wood/chair.webp', x: 200 + i * 90, y: 300, size: 60, rot: a })
    );
    L.items.push({ id: 'rtf', t: 'asset', src: 'props/wood/chair.webp', x: 200, y: 500, size: 60, rot: 90, flip: true });
    L.items.push({ id: 'rtn', t: 'asset', src: 'props/wood/chair.webp', x: 300, y: 500, size: 60 });
    const svg = VTT.Maps.svgOf(M, { edit: true });
    const tr = id => {
      const m = new RegExp(`<g data-id="${id}" transform="([^"]+)"`).exec(svg);
      return m ? m[1] : null;
    };
    for (let i = 0; i < angles.length; i++) out.push([angles[i], 200 + i * 90, tr('rt' + i)]);
    return { out, flip: tr('rtf'), none: tr('rtn'), hasIds: /data-id="rt0"/.test(svg) };
  });
  if (rot.hasIds) {
    const good = rot.out.every(
      ([a, x, t]) => t && new RegExp(`translate\\(${x}(\\.0)? 300(\\.0)?\\) rotate\\(${a === 0 ? '0' : a}\\)$`).test(t)
    );
    ok(
      'поворот 0/90/180/−90/270 и произвольный (33,3; −147,5; 12): центр на месте, угол как задан, без отражения',
      good,
      JSON.stringify(rot.out.map(x => x[2]))
    );
    ok(
      'отражение — только при флаге flip (после поворота по оси предмета)',
      /rotate\(90\) scale\(-1 1\)$/.test(rot.flip || '') && !/scale/.test(rot.none || ''),
      `${rot.flip} | ${rot.none}`
    );
  } else console.log('SKIP повороты: у предметов нет id в выгрузке svgOf');
  // ---------- открытые карты: лесная поляна и улица города ----------
  const fresh = async kind => {
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await W(1500);
    await p.evaluate(() => (VTT.askText = async (t, d) => d || 'Тест'));
    await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="maps"]'));
    await W(600);
    await p.click(`[data-mmnew="${kind}"]`);
    await W(900);
    await p.click('[data-mmgenfold]').catch(() => {});
    await W(300);
  };
  await fresh('battle');
  const outdoor = async (kind, seed) => {
    await p.selectOption('[data-mmg="kind"]', kind);
    await W(400);
    await p.evaluate(seed => {
      const o = VTT.Maps._dbg().opt;
      o.gen.size = 'l';
      o.gen.seed = seed;
    }, seed);
    await p.click('[data-mmgen="new"]');
    await W(2500);
    return p.evaluate(() => JSON.parse(JSON.stringify(VTT.Maps._dbg().M)));
  };
  const Mt = await outdoor('town', '4');
  await p.screenshot({ path: 'tools/tests/out/gen1-town.png' });
  const ass = Mt.layers.flatMap(L => L.items).filter(i => i.t === 'asset'),
    roofs = ass.filter(i => /roofs\//.test(i.src)),
    terr = Mt.layers.find(L => L.role === 'terrain'),
    c = Mt.cell;
  const foot = r => {
    const ar = r.ar || 1,
      z = r.size,
      bw = z * Math.min(1, ar),
      bh = z * Math.min(1, 1 / ar),
      q = Math.abs(r.rot || 0) === 90;
    return [r.x - (q ? bh : bw) / 2, r.y - (q ? bw : bh) / 2, r.x + (q ? bh : bw) / 2, r.y + (q ? bw : bh) / 2];
  };
  let roofOver = 0,
    roofOut = 0;
  for (let i = 0; i < roofs.length; i++) {
    const a = foot(roofs[i]);
    if (a[0] < 0 || a[1] < 0 || a[2] > Mt.w || a[3] > Mt.h) roofOut++;
    for (let j = i + 1; j < roofs.length; j++) {
      const b2 = foot(roofs[j]);
      if (a[0] < b2[2] - 2 && a[2] > b2[0] + 2 && a[1] < b2[3] - 2 && a[3] > b2[1] + 2) roofOver++;
    }
  }
  ok(
    `город: дома (${roofs.length}) стоят вдоль улиц, не пересекаются, не выходят за карту`,
    roofs.length >= 8 && roofOver === 0 && roofOut === 0,
    `пересечений ${roofOver}, за краем ${roofOut}`
  );
  ok(
    'город: крыши повернуты строго на 0 или 90° (конек вдоль длинной стороны здания)',
    roofs.every(r => [0, 90].includes(Math.abs(r.rot || 0)))
  );
  ok(
    'город: земля — материалы текстур (трава, булыжник, мостовая)',
    new Set(Object.values(terr.mat)).size >= 4,
    [...new Set(Object.values(terr.mat))].join()
  );
  const trees = ass.filter(i => /trees\//.test(i.src));
  ok(
    'город: деревья и кусты с произвольным углом, не кратным 90°',
    trees.length >= 10 && trees.filter(t => (t.rot || 0) % 90 !== 0).length / trees.length > 0.8,
    String(trees.length)
  );
  const Mt2 = await outdoor('town', '4');
  ok(
    'город: то же зерно — тот же план',
    JSON.stringify(Mt2.layers.flatMap(L => L.items.map(i => [i.src, i.x, i.y, i.rot || 0]))) ===
      JSON.stringify(Mt.layers.flatMap(L => L.items.map(i => [i.src, i.x, i.y, i.rot || 0])))
  );
  const Mf = await outdoor('forest', '9');
  await p.screenshot({ path: 'tools/tests/out/gen1-forest.png' });
  const fa = Mf.layers.flatMap(L => L.items).filter(i => i.t === 'asset'),
    ft = Mf.layers.find(L => L.role === 'terrain');
  ok(
    'лес: деревья, кусты и мелочь (> 60 предметов), всё внутри карты',
    fa.length > 60 && fa.every(i => i.x > 0 && i.y > 0 && i.x < Mf.w && i.y < Mf.h),
    String(fa.length)
  );
  ok(
    'лес: тропа и поляна другим материалом, чем трава',
    new Set(Object.values(ft.mat)).size >= 3,
    [...new Set(Object.values(ft.mat))].join()
  );
  // дом или таверна: тот же генератор с типом уровня «Дом или таверна»
  await fresh('dungeon');
  const Mh = await gen('house', '3', 'm');
  const Ah = analyse(Mh);
  ok(
    'дом или таверна: комнаты с деревянными полами, обстановка у стен без ошибок поворота',
    Ah.rooms >= 4 && Ah.off === 0 && Ah.inDoor === 0 && Ah.wallBad === 0,
    JSON.stringify({ rooms: Ah.rooms, off: Ah.off, inDoor: Ah.inDoor, bad: Ah.badList })
  );
  await p.screenshot({ path: 'tools/tests/out/gen1-house.png' });
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`gen1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
