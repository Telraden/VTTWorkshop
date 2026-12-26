// Свет и темнота в атаке (light-fx.js, table-vision.js lightLvl/lookAt) и цветовое зрение.
// GURPS: штраф за темноту по Basic Set (с. 394: темнота −10, свет у цели −3 в сумраке источника, ночное зрение снижает, темное — снимает);
// D&D: помеха, если цель в темноте и атакующий ее не видит (темное зрение с радиусом); PF2e: Concealed (КС 5) и Hidden (КС 11),
// сумеречное и темное зрение; настройка сцены «Освещение влияет на броски атаки»; «Цветовое зрение» (серая картинка у темного зрения).
// Запуск (нужен сервер на 8765): node tools/tests/lgt1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const ids = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S);
    const mk = async (name, fn) => {
      const c = {
        id: 'c' + Math.random().toString(36).slice(2, 9),
        name,
        system: 'gurps4',
        data: { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] },
        fields: {},
      };
      const take = (list, n, o = {}) => {
        const y = JSON.parse(JSON.stringify(L[list].find(e => e.name === n)));
        delete y.src;
        y.id = Math.random().toString(36).slice(2);
        c.data[list === 'equipment' ? 'equip' : list].push({ ...y, ...o });
      };
      fn(take);
      await api.charSave(c);
      return c.id;
    };
    const thr = t => (t('skills', 'Throwing', { points: 8 }), t('equipment', 'Small Throwing Knife', { equipped: true, qty: 12 }));
    return {
      a: await mk('Метатель', thr),
      n3: await mk('Метатель-НЗ3', t => (thr(t), t('traits', 'Night Vision', { levels: 3 }))),
      dv: await mk('Метатель-ТЗ', t => (thr(t), t('traits', 'Dark Vision'))),
      d: await mk('Мишень', () => {}),
    };
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async ids => {
    for (const [k, n] of [
      ['a', 'Метатель'],
      ['n3', 'Метатель-НЗ3'],
      ['dv', 'Метатель-ТЗ'],
      ['d', 'Мишень'],
    ])
      await VTT.Table.addExternal({ charId: ids[k], name: n });
    await new Promise(r => setTimeout(r, 500));
    const { TS } = await import('./table-state.js'),
      g = TS.sc.grid.size,
      T = n => TS.sc.tokens.find(t => t.name === n);
    T('Метатель').x = g * 3;
    T('Метатель').y = g * 3;
    T('Метатель-НЗ3').x = g * 3;
    T('Метатель-НЗ3').y = g * 5;
    T('Метатель-ТЗ').x = g * 3;
    T('Метатель-ТЗ').y = g * 7;
    T('Мишень').x = g * 7;
    T('Мишень').y = g * 3;
    TS.sel = null;
    VTT.Table.kit.draw();
  }, ids);
  const kit = fn => p.evaluate(fn);
  // ---------- освещенность точки ----------
  const lv = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      K = VTT.Table.kit,
      g = TS.sc.grid.size,
      pt = (cx, cy) => K.lightLvl(cx * g, cy * g);
    const out = {};
    TS.sc.darkness = 0;
    out.day = pt(8, 4);
    TS.sc.darkness = 1;
    TS.sc.globalLight = false;
    TS.dirtyVis = true;
    out.night = pt(8, 4);
    // факел у цели: ярко 2 клетки, сумрак 4
    TS.sc.lights = [{ id: 'torch', x: 7.5 * g, y: 3.5 * g, bright: 2, dim: 4, color: '' }];
    out.near = pt(8, 4);
    out.dimz = pt(11, 4);
    out.far = pt(15, 4);
    // стена между светом и точкой
    TS.sc.walls.push({ x1: 9.5 * g, y1: 0, x2: 9.5 * g, y2: 20 * g });
    out.walled = pt(11, 4);
    TS.sc.walls.length = 0;
    TS.sc.lights = [];
    return out;
  });
  ok('день (темноты нет): освещение не влияет', lv.day.on === false && lv.day.level === 'bright', JSON.stringify(lv.day));
  ok('ночь без света: «темно»', lv.night.on && lv.night.level === 'dark', JSON.stringify(lv.night));
  ok('в яркой зоне факела: «светло»', lv.near.level === 'bright');
  ok('в сумраке факела: «сумерки»', lv.dimz.level === 'dim');
  ok('за радиусом факела: «темно»', lv.far.level === 'dark');
  ok('стена между факелом и точкой гасит свет', lv.walled.level === 'dark');
  // ---------- правила систем ----------
  const R = await p.evaluate(() => {
    const F = VTT.LightFx,
      look = (level, extra = {}) => ({ on: true, level, dv: false, nv: 0, ll: false, seen: level !== 'dark', ...extra });
    return {
      g_bright: F.gurps(look('bright')).mod,
      g_dim: F.gurps(look('dim')).mod,
      g_dark: F.gurps(look('dark')).mod,
      g_dim_nv3: F.gurps(look('dim', { nv: 3 })).mod,
      g_dim_nv2: F.gurps(look('dim', { nv: 2 })).mod,
      g_dark_nv3: F.gurps(look('dark', { nv: 3 })).mod,
      g_dark_dv: F.gurps(look('dark', { dv: true, seen: true })).mod,
      g_off: F.gurps({ on: false, level: 'bright' }).mod,
      d_dark: F.dnd(look('dark')).dis,
      d_dim: F.dnd(look('dim')).dis,
      d_dark_dv: F.dnd(look('dark', { dv: true, seen: true })).dis,
      p_bright: F.pf2(look('bright')).flat,
      p_dim: F.pf2(look('dim')).flat,
      p_dim_ll: F.pf2(look('dim', { ll: true })).flat,
      p_dark: F.pf2(look('dark')).flat,
      p_dark_dv: F.pf2(look('dark', { dv: true, ll: true, seen: true })).flat,
    };
  });
  ok(
    'GURPS: свет — штраф 0, сумрак источника −3, полная темнота −10 (Basic Set, с. 394)',
    R.g_bright === 0 && R.g_dim === -3 && R.g_dark === -10,
    JSON.stringify([R.g_bright, R.g_dim, R.g_dark])
  );
  ok(
    'GURPS: ночное зрение 3 снимает штраф сумрака (−3 → 0), 2 — до −1',
    R.g_dim_nv3 === 0 && R.g_dim_nv2 === -1,
    JSON.stringify([R.g_dim_nv3, R.g_dim_nv2])
  );
  ok('GURPS: ночное зрение не действует на полную темноту (−10), темное зрение — без штрафа', R.g_dark_nv3 === -10 && R.g_dark_dv === 0);
  ok('GURPS: без темноты на сцене штрафа нет', R.g_off === 0);
  ok(
    'D&D: цель в темноте, атакующий не видит — помеха; в сумраке и с темным зрением — нет',
    R.d_dark === true && R.d_dim === false && R.d_dark_dv === false
  );
  ok(
    'PF2e: светло — нет проверки; сумрак — КС 5; без сумеречного зрения; с ним — нет',
    R.p_bright === 0 && R.p_dim === 5 && R.p_dim_ll === 0,
    JSON.stringify([R.p_bright, R.p_dim, R.p_dim_ll])
  );
  ok('PF2e: темнота — КС 11; темное зрение снимает', R.p_dark === 11 && R.p_dark_dv === 0);
  // ---------- зрение токена: темное зрение с радиусом ----------
  const V = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      K = VTT.Table.kit,
      g = TS.sc.grid.size,
      T = n => TS.sc.tokens.find(t => t.name === n),
      a = T('Метатель'),
      tg = T('Мишень');
    TS.sc.darkness = 1;
    TS.sc.globalLight = false;
    TS.sc.lights = [];
    a.vision = { dark: 12 };
    tg.x = a.x + 8 * g;
    tg.y = a.y;
    const near = K.lookAt(a, tg);
    tg.x = a.x + 20 * g;
    const far = K.lookAt(a, tg);
    // факел у далекой цели
    TS.sc.lights = [{ id: 't2', x: tg.x + g / 2, y: tg.y + g / 2, bright: 2, dim: 3, color: '' }];
    const lit = K.lookAt(a, tg);
    TS.sc.lights = [];
    delete a.vision;
    tg.x = a.x + 4 * g;
    return { near, far, lit };
  });
  ok(
    'темное зрение 12 клеток: цель в темноте на 8 клетках видна',
    V.near.dv && V.near.seen && V.near.level === 'dark',
    JSON.stringify(V.near)
  );
  ok('цель в темноте на 20 клетках (дальше зрения) не видна', !V.far.seen && !V.far.dv);
  ok('цель в свете факела на 20 клетках видна и без темного зрения', V.lit.seen && V.lit.level !== 'dark');
  // ---------- GURPS: цель броска атаки ----------
  const where = n =>
    p.evaluate(async n => {
      const { TS } = await import('./table-state.js'),
        { view } = Table._dbg(),
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        t = TS.sc.tokens.find(x => x.name === n),
        s = (Number(t.size) || 1) * TS.sc.grid.size;
      return [r.x + view.x + (t.x + s / 2) * view.s, r.y + view.y + (t.y + s / 2) * view.s];
    }, n);
  const sel = async n => {
    const [x, y] = await where(n);
    await p.mouse.click(x, y);
    await W(800);
  };
  const lastLog = () => p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ')).catch(() => '');
  const need = s => Number((/против (-?\d+)/.exec(s) || [])[1]);
  const attack = async who => {
    await sel(who);
    // цель и атаки — в мини-листе, он открывается кнопкой (0.047a)
    if (!(await p.$('[data-ttgt]'))) {
      await p.click('[data-tmini]');
      await p.waitForSelector('[data-ttgt]');
    }
    await p.selectOption('[data-ttgt]', { label: 'Мишень' });
    await W(300);
    await p.click('[data-tatk="0"]');
    await W(500);
    return lastLog();
  };
  // сцена задается данными: darkness, globalLight, lightFx, lights — у токена «Мишень» со сдвигом в клетках
  const scene = o =>
    p.evaluate(async o => {
      const { TS } = await import('./table-state.js'),
        g = TS.sc.grid.size,
        m = TS.sc.tokens.find(t => t.name === 'Мишень');
      for (const k of ['darkness', 'globalLight', 'lightFx']) if (o[k] !== undefined) TS.sc[k] = o[k];
      if (o.lights)
        TS.sc.lights = o.lights.map((l, i) => ({
          id: 'l' + i,
          x: m.x + g / 2 + (l.dx || 0) * g,
          y: m.y + g / 2,
          bright: l.bright,
          dim: l.dim,
          color: '',
        }));
      TS.dirtyVis = true;
      VTT.Table.kit.draw();
    }, o);
  await scene({ darkness: 0, lights: [] });
  const base = need(await attack('Метатель'));
  await scene({ darkness: 1, globalLight: false, lightFx: true });
  const dark = need(await attack('Метатель'));
  ok('GURPS: бросок во тьме на 10 ниже, чем при свете', base - dark === 10, `${base} → ${dark}`);
  const panel = await p.$eval('.tb-light', x => x.innerText).catch(() => '');
  ok('в панели атаки — свет у цели и причина штрафа', /темно/.test(panel) && /−10/.test(panel), panel);
  await scene({ lights: [{ dx: 0, bright: 3, dim: 5 }] });
  const lit = need(await attack('Метатель'));
  ok('GURPS: цель в яркой зоне факела — штрафа нет', lit === base, `${lit} vs ${base}`);
  await scene({ lights: [{ dx: -3, bright: 1, dim: 4 }] });
  const dim = need(await attack('Метатель'));
  ok('GURPS: цель в сумраке факела — штраф −3', base - dim === 3, `${base} → ${dim}`);
  const dimN3 = need(await attack('Метатель-НЗ3'));
  ok('GURPS: ночное зрение 3 снимает штраф сумрака', dimN3 === base, `${dimN3} vs ${base}`);
  await scene({ lights: [] });
  const darkN3 = need(await attack('Метатель-НЗ3')),
    darkDv = need(await attack('Метатель-ТЗ'));
  ok(
    'GURPS: ночное зрение не спасает от полной темноты (−10), темное зрение — спасает',
    base - darkN3 === 10 && darkDv === base,
    `${darkN3} / ${darkDv} при ${base}`
  );
  await scene({ lightFx: false });
  const off = need(await attack('Метатель'));
  ok('настройка сцены «Освещение влияет на броски» выключена — штрафа нет', off === base, `${off} vs ${base}`);
  // ---------- цветовое зрение ----------
  const C = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      K = VTT.Table.kit,
      T = n => TS.sc.tokens.find(t => t.name === n),
      out = {};
    TS.sc.fog = true;
    TS.sc.lightFx = true;
    TS.sc.lights = [];
    TS.sc.darkness = 1;
    TS.sc.globalLight = false;
    TS.sc.colorVis = true;
    TS.sel = T('Метатель');
    T('Метатель').vision = { dark: 12 };
    TS.dirtyVis = true;
    K.computeVis();
    out.dv = !!TS.monoC;
    TS.sc.colorVis = false;
    TS.dirtyVis = true;
    K.computeVis();
    out.off = !!TS.monoC;
    TS.sc.colorVis = true;
    TS.sc.darkness = 0;
    TS.dirtyVis = true;
    K.computeVis();
    out.day = !!TS.monoC;
    delete T('Метатель').vision;
    TS.sc.darkness = 1;
    TS.sel = T('Метатель-НЗ3');
    TS.dirtyVis = true;
    K.computeVis();
    out.nv = !!TS.monoC && !!TS.coolC;
    return out;
  });
  ok('цветовое зрение: у темного зрения при темноте включается серый фильтр', C.dv === true);
  ok('настройка «Цветовое зрение» выключена — фильтра нет', C.off === false);
  ok('при ярком свете (дне) фильтра нет', C.day === false);
  ok('ночное зрение: приглушенно и холодный оттенок', C.nv === true);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`lgt1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
