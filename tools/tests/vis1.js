// Зрение, свет и туман войны на столе: настройки сцены (TableVision), стены и двери, память разведанного
// (общая, у каждого токена своя, без памяти), темнота и общий свет, источники света с мягким краем,
// темное зрение из листа, день и ночь, окно игроков, скорость пересчета.
// Запуск (нужен сервер на 8765): node tools/tests/vis1.js
const path = require('path');
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch(),
    ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }),
    p = await ctx.newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1400);
  // пересчет и чтение карт в точках сцены: v — видимость, f — туман поверх карты, e — разведанное (0…255)
  const probe = (pg, pts) =>
    pg.evaluate(pts => {
      const D = VTT.Table._dbg(),
        TS = D.ts;
      D.seen(0, 0);
      const K = TS.FK,
        g = (c, x, y) => (c ? c.getContext('2d').getImageData(Math.floor(x * K), Math.floor(y * K), 1, 1).data[3] : 0);
      return pts.map(([x, y]) => ({ v: g(TS.visC, x, y), f: g(TS.fogC, x, y), e: g(TS.expC, x, y) }));
    }, pts);
  const one = async (x, y, pg = p) => (await probe(pg, [[x, y]]))[0];
  // поле из settingsHtml: разметка вставляется во временный блок, событие уходит в onSettings
  const setting = (k, v) =>
    p.evaluate(
      ([k, v]) => {
        const TV = VTT.TableVision,
          sc = VTT.Table._dbg().sc,
          box = document.createElement('div');
        box.innerHTML = TV.settingsHtml(sc);
        const el = box.querySelector(`[data-tvis="${k}"]`);
        if (!el) return 'нет поля ' + k;
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = v;
        return TV.onSettings(el, sc);
      },
      [k, v]
    );
  let pl = null;
  try {
    ok('TableVision в реестре', await p.evaluate(() => !!(VTT.TableVision && VTT.TableVision.settingsHtml)));
    const html = await p.evaluate(() => VTT.TableVision.settingsHtml(VTT.Table._dbg().sc));
    for (const k of [
      'fog',
      'fogExplore',
      'fogMan',
      'fogColor',
      'expColor',
      'darkness',
      'globalLight',
      'glThr',
      'dlBright',
      'dlDim',
      'defSight',
      'preview',
      'day',
      'night',
      'reset',
      'doors',
    ])
      if (!html.includes(`data-tvis="${k}"`)) ok('поле настроек ' + k, false);
    ok('настройки: все поля на месте', /Зрение токенов/.test(html) && /видно только то, что видят сейчас/.test(html));
    ok('в настройках нет буквы «ё»', !/ё/i.test(html));
    // сцена: клетка 70 px, стена x = 700 с дверью y 280–350, персонаж слева
    await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      sc.grid.size = 70;
      sc.grid.unit = 1.5;
      sc.grid.unitName = 'м';
      sc.w = 30 * 70;
      sc.h = 20 * 70;
      sc.darkness = 0;
      sc.lights = [];
      sc.walls = [
        { x1: 700, y1: 0, x2: 700, y2: 280 },
        { x1: 700, y1: 280, x2: 700, y2: 350, door: true, open: false },
        { x1: 700, y1: 350, x2: 700, y2: 1400 },
      ];
      sc.tokens = [{ id: 'pc', name: 'Разведчик', pc: true, x: 70, y: 280, size: 1 }];
      sc.explored = null;
      VTT.Table._dbg().ts.expC = null;
    });
    ok('вкл «Зрение токенов»', (await setting('fog', true)) === true && (await p.evaluate(() => VTT.Table._dbg().sc.fog)));
    ok('режим «общее разведанное»', (await setting('fogExplore', 'shared')) === true);
    let a = await one(400, 315),
      z = await one(1000, 315);
    ok('свое помещение видно', a.v > 200 && a.f < 20, JSON.stringify(a));
    ok('за стеной не видно', z.v === 0 && z.f > 240, JSON.stringify(z));
    // двери
    await p.evaluate(() => (VTT.Table._dbg().sc.walls[1].open = true));
    ok('открытая дверь не закрывает обзор', (await one(1000, 315)).v > 200);
    await p.evaluate(() => VTT.TableVision.closeDoors());
    ok('«Закрыть все двери» закрывает дверь', await p.evaluate(() => VTT.Table._dbg().sc.walls[1].open === false));
    ok('закрытая дверь снова закрывает обзор', (await one(1000, 315)).v === 0);

    // ---------- память разведанного ----------
    await p.evaluate(() => VTT.TableVision.resetExplored());
    ok('дальность зрения по умолчанию 3 клетки', (await setting('defSight', 3)) === true);
    const P = [600, 315];
    a = await one(...P);
    ok('далекая точка не видна (дальность)', a.v === 0 && a.e === 0, JSON.stringify(a));
    const move = (x, y, id = 'pc') =>
      p.evaluate(
        ([x, y, id]) => {
          const t = VTT.Table._dbg().sc.tokens.find(q => q.id === id);
          t.x = x;
          t.y = y;
          VTT.Table._dbg().ts.dirtyVis = true;
        },
        [x, y, id]
      );
    await move(490, 280);
    a = await one(...P);
    ok('подошел — видно', a.v > 200 && a.f < 30, JSON.stringify(a));
    const expArea = () =>
      p.evaluate(() => {
        const c = VTT.Table._dbg().ts.expC,
          d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++;
        return n;
      });
    const e1 = await expArea();
    await move(70, 280);
    await one(...P);
    await move(70, 600);
    a = await one(...P);
    const e2 = await expArea();
    ok('ушел — точка в памяти (притушена)', a.v === 0 && a.e > 100 && a.f > 60 && a.f < 200, JSON.stringify(a));
    ok('разведанное растет при движении', e2 > e1 && e1 > 0, `${e1} → ${e2}`);
    const edge = await probe(p, [
      [105 + 70, 635],
      [105 + 3 * 70 - 20, 635],
    ]);
    ok('мягкий край: у края дальности видно слабее, чем рядом', edge[0].v > edge[1].v && edge[1].v > 0, JSON.stringify(edge));
    // без памяти: ушел — снова закрыто
    ok('режим «видно только то, что видят сейчас»', (await setting('fogExplore', 'off')) === true);
    a = await one(...P);
    ok('без памяти: ушел — закрыто полностью', a.f > 240, JSON.stringify(a));
    await move(490, 280);
    ok('без памяти: подошел — видно', (await one(...P)).v > 200);
    await move(70, 280);
    ok('без памяти: снова ушел — снова закрыто', (await one(...P)).f > 240);
    // у каждого токена свое разведанное: второй токен разведал, его скрыли — память его пропала
    await setting('fogExplore', 'self');
    await p.evaluate(() => VTT.Table._dbg().sc.tokens.push({ id: 'pc2', name: 'Второй', pc: true, x: 70, y: 980, size: 1 }));
    const Q = [600, 1015];
    await move(490, 980, 'pc2');
    ok('свое разведанное: второй видит', (await one(...Q)).v > 200);
    await move(70, 980, 'pc2');
    ok('свое разведанное: помнит второй', (await one(...Q)).f < 200);
    await p.evaluate(() => (VTT.Table._dbg().sc.tokens.find(t => t.id === 'pc2').hidden = true));
    ok('свое разведанное: без второго токена память его не показана', (await one(...Q)).f > 240);
    await setting('fogExplore', 'shared');
    ok('общее разведанное: память второго видна', (await one(...Q)).f < 200);
    await p.evaluate(() => (VTT.Table._dbg().sc.tokens = VTT.Table._dbg().sc.tokens.filter(t => t.id !== 'pc2')));
    await setting('defSight', '');
    ok(
      'цвет неразведанного',
      (await setting('fogColor', '#060d1a')) === true && (await p.evaluate(() => VTT.Table._dbg().sc.fogColor === '#060d1a'))
    );

    // ---------- темнота и свет ----------
    const fog0 = (await one(300, 315)).f;
    await setting('darkness', 0.4);
    const fog4 = (await one(300, 315)).f;
    ok('темнота 40%: видно, но темнее', (await one(300, 315)).v > 200 && fog4 > fog0 + 40, `${fog0} → ${fog4}`);
    await setting('darkness', 1);
    a = await one(400, 315);
    ok('полная темнота без света: не видно', a.v === 0, JSON.stringify(a));
    ok('свое место видно и в темноте', (await one(105, 315)).v > 200);
    await p.evaluate(() => VTT.Table._dbg().sc.lights.push({ id: 'L1', x: 420, y: 315, bright: 1, dim: 3 }));
    await p.evaluate(() => (VTT.Table._dbg().ts.dirtyVis = true));
    const L = await probe(p, [
      [420, 315],
      [420 + 140, 315],
      [420 + 200, 315],
      [420 + 260, 315],
    ]);
    ok('свет освещает: в центре видно', L[0].v > 230 && L[0].f < 40, JSON.stringify(L[0]));
    ok('свет: сумрак видно, но темнее центра', L[1].v > 0 && L[1].f > L[0].f, JSON.stringify(L[1]));
    ok('свет гаснет к краю плавно', L[2].f > L[1].f && L[2].f < 250, JSON.stringify(L.map(x => x.f)));
    ok('свет не проходит за край радиуса', L[3].v === 0, JSON.stringify(L[3]));
    await p.evaluate(() => (VTT.Table._dbg().sc.lights[0].x = 1000));
    await p.evaluate(() => (VTT.Table._dbg().ts.dirtyVis = true));
    ok('свет за закрытой дверью не виден персонажу', (await one(1000, 315)).v === 0);
    await p.evaluate(() => (VTT.Table._dbg().sc.lights = []));
    // общий свет: порог
    await setting('darkness', 0.4);
    await setting('glThr', 0.3);
    ok('общий свет только ниже порога: 40% при пороге 30% — не видно', (await one(400, 315)).v === 0);
    await setting('globalLight', false);
    await setting('darkness', 0.1);
    ok('общий свет выключен — без света не видно и при 10%', (await one(400, 315)).v === 0);
    await setting('globalLight', true);
    await setting('glThr', 0.5);
    ok('общий свет включен — видно', (await one(400, 315)).v > 200);
    // свет по умолчанию у персонажей
    await setting('darkness', 1);
    await setting('dlBright', 2);
    await setting('dlDim', 4);
    ok('свет по умолчанию у персонажа освещает', (await one(280, 315)).v > 100);
    await setting('dlBright', 0);
    await setting('dlDim', 0);
    ok('без света по умолчанию — темно', (await one(280, 315)).v === 0);
    // темное зрение токена (поле токена)
    const tv = await p.evaluate(() => {
      const TV = VTT.TableVision,
        tok = VTT.Table._dbg().sc.tokens[0],
        box = document.createElement('div');
      box.innerHTML = TV.tokenVisionHtml(tok);
      const el = box.querySelector('[data-tvt="dark"]');
      el.value = '4';
      return { has: !!box.querySelector('[data-tvt="range"]'), done: TV.onTokenVision(el, tok), dark: tok.vision.dark };
    });
    ok('поле токена «Темное зрение»', tv.has && tv.done && tv.dark === 4, JSON.stringify(tv));
    const dv = await probe(p, [
      [105 + 140, 315],
      [105 + 400, 315],
    ]);
    ok('темное зрение: близко видно, далеко нет', dv[0].v > 200 && dv[1].v === 0, JSON.stringify(dv));
    // темное зрение из данных персонажа: D&D (дварф, 120 фт.) и GURPS (Dark Vision)
    const auto = await p.evaluate(async () => {
      const D = VTT.Table._dbg();
      await new Promise(r => (VTT.Sys.now('dnd2024', r) ? r() : setTimeout(r, 3000)));
      await new Promise(r => setTimeout(r, 200));
      D.chars.vd = { id: 'vd', name: 'Дварф', system: 'dnd2024', data: { species: 'dwarf' }, token: {} };
      D.chars.vg = { id: 'vg', name: 'Гурпс', system: 'gurps4', data: { traits: [{ name: 'Dark Vision' }] }, token: {} };
      const s1 = VTT.TableVision.sightOf({ id: 'a', charId: 'vd', size: 1, x: 0, y: 0 }),
        s2 = VTT.TableVision.sightOf({ id: 'b', charId: 'vg', size: 1, x: 0, y: 0 }),
        s3 = VTT.TableVision.sightOf({ id: 'c', charId: 'vd', size: 1, x: 0, y: 0, vision: { auto: false } });
      return { d: s1.dark, l: s1.auto && s1.auto.label, g: s2.dark === null ? 'null' : String(s2.dark), off: s3.dark };
    });
    ok('D&D: темное зрение 120 фт. в клетках сцены (1,5 м)', auto.d === 24.5, JSON.stringify(auto));
    ok('GURPS Dark Vision: без предела', auto.g === 'Infinity', JSON.stringify(auto));
    ok('«Темное зрение из листа» выключается', auto.off === 0);
    // день и ночь
    await p.evaluate(() => VTT.TableVision.day());
    ok('«День»: темнота 0', await p.evaluate(() => VTT.Table._dbg().sc.darkness === 0));
    await p.evaluate(() => VTT.TableVision.night());
    ok('«Ночь»: темнота 1', await p.evaluate(() => VTT.Table._dbg().sc.darkness === 1));
    // сброс разведанного
    await p.evaluate(() => VTT.TableVision.day());
    // проверка в том же такте: следующая отрисовка сразу заводит новую память из того, что видно сейчас
    ok(
      '«Сбросить разведанное»',
      await p.evaluate(() => {
        VTT.TableVision.resetExplored();
        const D = VTT.Table._dbg();
        return D.sc.explored === null && Object.keys(D.sc.expTok || {}).length === 0;
      })
    );
    // темнота без зрения токенов: затемнение есть, свет его снимает
    await setting('fog', false);
    await setting('darkness', 0.8);
    await p.evaluate(() => VTT.Table._dbg().sc.lights.push({ id: 'L2', x: 420, y: 315, bright: 1, dim: 2 }));
    const dk = await p.evaluate(() => {
      const c = VTT.TableVision.darkOnly(),
        K = VTT.Table._dbg().ts.FK,
        g = (x, y) => c.getContext('2d').getImageData(Math.floor(x * K), Math.floor(y * K), 1, 1).data[3];
      return c && { lit: g(420, 315), dark: g(1500, 900) };
    });
    ok('без зрения токенов темнота все равно рисуется, свет ее снимает', dk && dk.dark > 150 && dk.lit < 30, JSON.stringify(dk));
    await setting('fog', true);
    await setting('darkness', 0);
    await p.evaluate(() => (VTT.Table._dbg().sc.lights = []));

    // ---------- окно игроков ----------
    pl = await ctx.newPage();
    pl.on('pageerror', e => errs.push('игроки: ' + e.message));
    await pl.goto(BASE + '?player=1');
    await pl.waitForTimeout(1200);
    await p.click('[data-tplayer]').catch(() => {});
    await setting('darkness', 0.3);
    await setting('fogExplore', 'off');
    await p.evaluate(() => VTT.TableVision.closeDoors());
    await p.waitForTimeout(900);
    ok('окно игроков получило настройки', await pl.evaluate(() => (VTT.Table._dbg().sc || {}).fogExplore === 'off'));
    const pts = [
      [400, 315],
      [1000, 315],
      [140, 900],
      [1600, 1200],
    ];
    const g1 = await probe(p, pts),
      g2 = await probe(pl, pts);
    ok(
      'окно игроков видит то же, что считает ведущий',
      g1.every((x, i) => Math.abs(x.v - g2[i].v) < 8 && Math.abs(x.f - g2[i].f) < 8),
      JSON.stringify([g1, g2])
    );

    // ---------- скорость: 20 токенов и 300 стен, двигается один ----------
    const perf = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      sc.walls = [];
      for (let i = 0; i < 300; i++) {
        const x = 100 + ((i * 137) % 1900),
          y = 100 + ((i * 89) % 1200);
        sc.walls.push({ x1: x, y1: y, x2: x + 40, y2: y + ((i % 3) - 1) * 40 });
      }
      sc.tokens = Array.from({ length: 20 }, (_, i) => ({
        id: 'p' + i,
        name: 'P' + i,
        pc: true,
        x: 70 + (i % 5) * 400,
        y: 70 + Math.floor(i / 5) * 300,
        size: 1,
      }));
      sc.lights = [
        { id: 'a', x: 500, y: 500, bright: 2, dim: 4 },
        { id: 'b', x: 1400, y: 800, bright: 2, dim: 4 },
      ];
      sc.darkness = 0.8;
      D.seen(0, 0);
      const t = sc.tokens[0],
        n = 30,
        t0 = performance.now();
      for (let i = 0; i < n; i++) {
        t.x = 70 + i * 7;
        D.seen(0, 0);
      }
      return (performance.now() - t0) / n;
    });
    ok('пересчет при перетаскивании одного из 20 токенов — меньше 16 мс', perf < 16, perf.toFixed(1) + ' мс');
    await p.screenshot({ path: path.join(__dirname, 'vis1.png') });
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: path.join(__dirname, 'vis1-fail.png') });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
