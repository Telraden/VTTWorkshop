// Стол: импорт UVTT, туман вручную, занавес, здоровье словами и лента хода у игроков, темнота по часу кампании,
// живой свет, трудная местность и «пока внутри», погода, сводка отряда.
// Запуск (нужен сервер): VTT_URL=http://localhost:8772/index.html node tools/tests/tbx1.js
// Без VTT_URL — http://localhost:8765/index.html.
const path = require('path');
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
const FIX = path.join(__dirname, 'fixtures', 'tiny.dd2vtt');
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
  const dbg = f => p.evaluate(f);
  // инструмент стола (полоска инструментов может быть закрыта левой панелью)
  const tool = id => p.evaluate(i => document.querySelector(`[data-ttool="${i}"]`).click(), id);
  // точка сцены → точка экрана
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const d = VTT.Table._dbg(),
          cv = document.querySelector('.tb-cv').getBoundingClientRect();
        return [cv.left + d.view.x + x * d.view.s, cv.top + d.view.y + y * d.view.s];
      },
      [x, y]
    );
  const drag = async (a, z) => {
    await p.mouse.move(...(await at(...a)));
    await p.mouse.down();
    await p.mouse.move(...(await at(...z)), { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(250);
  };
  // 0.037: сцены и их настройки — во вкладке «Сцены» боковой панели, она не закрывает карту; выдвижная «Добавить на сцену» убирается
  const left = async on => {
    if (on) return tab('scenes');
    if (await p.$eval('.tb-l', x => !x.hidden)) await p.click('[data-tui="left"]');
  };
  const tab = async k => {
    if (!(await p.$eval(`[data-tpane="${k}"]`, x => !x.hidden))) await p.click(`[data-ttab="${k}"]`);
    await p.waitForTimeout(150);
  };
  // открыть блок настроек сцены (они в <details>)
  // настройки сцены разбиты на разделы: sec — нужный раздел (main, grid, vis, light, music)
  const openBox = async (txt, sec = 'main') => {
    await left(true);
    await p.evaluate(k => {
      const b = document.querySelector('.tb-scp [data-tsctab="' + k + '"]');
      if (b && !b.classList.contains('on')) b.click();
    }, sec);
    await p.waitForTimeout(150);
    await p.evaluate(t => {
      document.querySelector('.tb-scp details.pickbox').open = true;
      [...document.querySelectorAll('.tb-scp details > summary')]
        .filter(s => s.textContent === t)
        .forEach(s => (s.parentElement.open = true));
    }, txt);
  };
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  let pl = null;
  try {
    await p.evaluate(() =>
      api.charSave({
        id: 'tx-a',
        name: 'Арнольд',
        system: 'gurps4',
        data: { traits: [{ name: 'Language: Orcish' }], equip: [], money: 120 },
        token: { light: { dim: 3 } },
      })
    );
    await p.evaluate(() => api.charSave({ id: 'tx-b', name: 'Берта', system: 'fom2', data: {} }));
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    await tab('scenes');
    await p.waitForTimeout(300);

    // ---------- импорт UVTT ----------
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-tuvtt]')]);
    await fc.setFiles(FIX);
    await p.waitForTimeout(700);
    const sc = await dbg(() => {
      const s = VTT.Table._dbg().sc;
      return {
        name: s.name,
        w: s.w,
        h: s.h,
        g: s.grid.size,
        walls: s.walls.length,
        doors: s.walls.filter(w => w.door).length,
        lights: s.lights,
        map: (s.map || '').slice(0, 22),
      };
    });
    ok('UVTT: новая сцена с картой', sc.name === 'tiny' && sc.map === 'data:image/png;base64,', JSON.stringify(sc).slice(0, 120));
    ok('UVTT: размер по клетке файла', sc.g === 50 && sc.w === 500 && sc.h === 400, `${sc.g} ${sc.w}x${sc.h}`);
    ok('UVTT: стены и двери', sc.walls === 4 && sc.doors === 1, `${sc.walls}/${sc.doors}`);
    ok('UVTT: свет из клеток в px', sc.lights.length === 1 && sc.lights[0].x === 250 && sc.lights[0].dim === 3);
    // подсказка — data-tip (ui-tip.js), а не title
    ok(
      'UVTT: в подсказке сказано про окна',
      /окн|окон/i.test((await p.getAttribute('[data-tuvtt]', 'data-tip')) || (await p.getAttribute('[data-tuvtt]', 'title')) || '')
    );

    // 0.037: персонажей ставят из выдвижной «Добавить на сцену»
    await p.click('[data-tui="left"]');
    await p.click('[data-taddc="tx-a"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddc="tx-b"]');
    await p.waitForTimeout(300);
    await p.click('[data-taddn]');
    await p.waitForTimeout(300);
    // статист — в клетку (1, 1), персонажи — подальше
    await dbg(() => {
      const s = VTT.Table._dbg().sc,
        [a, bb, n] = s.tokens;
      Object.assign(n, { x: 50, y: 50 });
      Object.assign(a, { x: 350, y: 250 });
      Object.assign(bb, { x: 400, y: 250 });
    });

    // ---------- туман вручную ----------
    await openBox('', 'vis');
    await p.uncheck('[data-tvis="fog"]');
    await p.check('[data-tvis="fogMan"]');
    await left(false);
    await tool('fog');
    await p.waitForTimeout(200);
    const seen = (x, y) => p.evaluate(([x, y]) => VTT.Table._dbg().seen(x, y), [x, y]);
    ok('туман вручную: до мазка закрыто', !(await seen(100, 300)));
    await p.mouse.click(...(await at(100, 300)));
    await p.waitForTimeout(200);
    ok('кисть открывает область', await seen(100, 300));
    ok('кисть не открывает далекое', !(await seen(400, 120)));
    await p.selectOption('[data-tsel="fogshape"]', 'rect');
    await drag([350, 80], [450, 160]);
    ok('прямоугольник открывает', await seen(400, 120));
    await p.selectOption('[data-tsel="fogmode"]', 'hide');
    await p.selectOption('[data-tsel="fogshape"]', 'brush');
    await p.mouse.click(...(await at(100, 300)));
    await p.waitForTimeout(200);
    ok('кисть «закрыть» закрывает', !(await seen(100, 300)));
    await p.click('[data-tfogall="1"]');
    await p.waitForTimeout(200);
    ok('«Открыть все»', (await seen(100, 300)) && (await seen(480, 380)));
    await p.waitForTimeout(800);
    ok('маска тумана в сцене', await dbg(() => /^data:image\/png/.test(VTT.Table._dbg().sc.fogMask || '')));
    await tool('select');

    // ---------- окно игроков ----------
    pl = await ctx.newPage();
    pl.on('pageerror', e => errs.push('игроки: ' + e.message));
    await pl.goto(BASE + '?player=1');
    await pl.waitForTimeout(1200);
    await p.click('[data-tplayer]');
    await p.waitForTimeout(900);
    ok('окно игроков получило сцену', await pl.evaluate(() => (VTT.Table._dbg().sc || {}).name === 'tiny'));
    await p.click('[data-tcurtain]');
    await p.waitForTimeout(500);
    ok('занавес опущен у игроков', /tiny/.test((await pl.textContent('#plCurtain h1').catch(() => '')) || ''));
    ok('кнопка занавеса включена', await p.$eval('[data-tcurtain]', x => x.classList.contains('on')));
    await p.click('[data-tcurtain]');
    await p.waitForTimeout(500);
    ok('занавес поднят', !(await pl.$('#plCurtain')));

    // ---------- здоровье словами ----------
    await openBox('Окно игроков');
    await p.selectOption('[data-ts="hpWords"]', 'on');
    await p.waitForTimeout(500);
    const word = () =>
      pl.evaluate(() => {
        const d = VTT.Table._dbg();
        return d.hpWord(d.sc.tokens.find(t => !t.charId));
      });
    ok('здоровье: полные хиты — «цел»', (await word()) === 'цел', await word());
    ok('у ведущего слов нет', (await dbg(() => VTT.Table._dbg().hpWord(VTT.Table._dbg().sc.tokens[2]))) === null);
    await left(false);
    // токен уже выбран: повторный щелчок снимает выбор (решение автора 15.12.2026, ui-select.js) — сначала пустое место, потом токен
    await p.mouse.click(...(await at(200, 120)));
    await p.waitForTimeout(400);
    await p.mouse.click(...(await at(75, 75)));
    await p.waitForTimeout(400);
    await p.fill('[data-tcmd]', '/hp -2');
    await p.press('[data-tcmd]', 'Enter');
    await p.waitForTimeout(500);
    ok('1 из 3 — «тяжело ранен»', (await word()) === 'тяжело ранен', await word());
    await p.fill('[data-tcmd]', '/hp -1');
    await p.press('[data-tcmd]', 'Enter');
    await p.waitForTimeout(500);
    ok('0 — «повержен»', (await word()) === 'повержен', await word());
    await p.fill('[data-tcmd]', '/hp 3');
    await p.press('[data-tcmd]', 'Enter');
    await openBox('Окно игроков');
    await p.selectOption('[data-ts="hpWords"]', 'combat');
    await p.waitForTimeout(500);
    ok('«только в бою»: вне боя слова нет', (await word()) === null, String(await word()));

    // ---------- полоски персонажей: по умолчанию игроки чужих не видят (27.12.2026) ----------
    ok('полоски персонажей: по умолчанию «каждый видит только свои»', (await p.$eval('[data-ts="allyBars"]', x => x.value)) === '');
    await p.selectOption('[data-ts="allyBars"]', 'num');
    await p.waitForTimeout(500);
    ok('полоски персонажей: настройка дошла до окна игроков', await pl.evaluate(() => VTT.Table._dbg().sc.allyBars === 'num'));
    await p.selectOption('[data-ts="allyBars"]', '');

    // ---------- лента очереди ----------
    await tab('combat');
    await p.click('[data-tcstart]');
    await p.waitForTimeout(300);
    await p.selectOption('[data-tcmode]', 'init');
    await p.waitForTimeout(300);
    const nid = await dbg(() => VTT.Table._dbg().sc.tokens[2].id);
    await p.click(`[data-tcact="${nid}"]`);
    await p.waitForTimeout(600);
    const rib = await pl.evaluate(() => {
      const r = document.querySelector('#plRib');
      return r && { txt: r.textContent, n: r.querySelectorAll('.pl-rib-i').length, on: (r.querySelector('.pl-rib-i.on') || {}).dataset };
    });
    ok('лента: раунд и участники', rib && /Раунд 1/.test(rib.txt) && rib.n === 3, JSON.stringify(rib));
    ok('лента: текущий ход отмечен', rib && rib.on && rib.on.plrib === nid);
    ok('лента: есть «следующий»', rib && /следующий/.test(rib.txt));
    ok('в бою слово снова есть', (await word()) === 'цел', String(await word()));
    await tab('token');
    await p.check('[data-tt="hidden"]');
    await p.waitForTimeout(600);
    ok('скрытый токен не в ленте', (await pl.$$eval('#plRib .pl-rib-i', L => L.length)) === 2);
    await p.uncheck('[data-tt="hidden"]');
    await tab('combat');
    await p.click('[data-tcend]');
    await p.waitForTimeout(500);
    ok('бой закончен — ленты нет', !(await pl.$('#plRib')));

    // ---------- темнота по часу кампании ----------
    await dbg(async () => {
      const s = VTT.Table._dbg().sc;
      s.camp = 'tx-camp';
      s.darkness = 0.8;
      await api.kvSet('cal:tx-camp', { y: 1, m: 0, d: 1, h: 12 });
    });
    await openBox('', 'light');
    await p.check('[data-ts="outdoor"]');
    await p.waitForTimeout(400);
    const dark = () => dbg(() => VTT.Table._dbg().sceneDark());
    ok('полдень: темноты нет', (await dark()) === 0, String(await dark()));
    const setHour = async (h, seasons) => {
      await p.evaluate(([h, seasons]) => api.kvSet('cal:tx-camp', { y: 1, m: 0, d: 1, h, seasons }), [h, seasons || null]);
      await dbg(() => VTT.Table._dbg().syncSun());
      await p.waitForTimeout(150);
      return dark();
    };
    ok('полночь: темнота ночи', (await setHour(0)) === 0.8);
    ok('6:00 без времен года — середина рассвета', (await setHour(6)) === 0.4, String(await dark()));
    const S = [{ name: 'Зима', from: 0, rise: 9, set: 16 }];
    ok('время года: 9:00 — середина восхода', (await setHour(9, S)) === 0.4, String(await dark()));
    ok('время года: 17:00 — уже ночь', (await setHour(17, S)) === 0.8, String(await dark()));
    ok('строка часа в настройках', /17:00/.test(await p.textContent('[data-tsun]')));
    await p.uncheck('[data-ts="outdoor"]');
    await p.waitForTimeout(200);
    ok('не на улице — ползунок как есть', (await dark()) === 0.8);
    await dbg(() => (VTT.Table._dbg().sc.darkness = 0));

    // ---------- живой свет ----------
    await left(false);
    await tool('light');
    await p.mouse.click(...(await at(250, 200)));
    await p.waitForTimeout(200);
    await p.selectOption('[data-tlx="anim"]', 'flicker');
    await p.selectOption('[data-tlx="color"]', '#5fb4ff');
    await p.waitForTimeout(200);
    ok('у света есть скорость и сила', !!(await p.$('[data-tl="aSpeed"]')) && !!(await p.$('[data-tl="aStr"]')));
    // карта видимости одна и та же через полсекунды мерцания: кадры только рисуют
    await dbg(() => (window.__visN = VTT.Table._dbg().ts.visN || 0));
    await p.waitForTimeout(500);
    ok('мерцание идет', await dbg(() => VTT.Table._dbg().fx.busy()));
    ok('мерцание не пересчитывает зрение в кадре', await dbg(() => (VTT.Table._dbg().ts.visN || 0) === window.__visN));
    await p.selectOption('[data-tlx="anim"]', 'pulse');
    await p.waitForTimeout(300);
    await p.selectOption('[data-tlx="anim"]', '');
    await tool('select');

    // ---------- трудная местность ----------
    await dbg(() => {
      const d = VTT.Table._dbg();
      d.sc.drawings.push({
        id: 'tx-z',
        type: 'rect',
        pts: [
          [150, 50],
          [300, 100],
        ],
        color: '#34d6c8',
        width: 2,
        rough: true,
        name: 'Болото',
      });
    });
    const pc = await dbg(() => VTT.Table._dbg().pathCells(75, 75, 225, 75));
    ok('трудная местность: 3 клетки, 2 внутри — 5', pc.n === 5 && pc.rough === 2, JSON.stringify(pc));
    await dbg(() => (VTT.Table._dbg().sc.grid.diag = 'alt'));
    // 1-2-1: шаги диагональ (1), прямо в болото (1 × 2), вторая диагональ (2) — итого 5
    const pd = await dbg(() => VTT.Table._dbg().pathCells(75, 125, 225, 25));
    ok('1-2-1 с трудной клеткой', pd.n === 5 && pd.rough === 1, JSON.stringify(pd));
    const pe = await dbg(() => VTT.Table._dbg().pathCells(75, 175, 225, 275));
    ok('1-2-1 без трудных клеток — как линейка', pe.n === 4, JSON.stringify(pe));
    await dbg(() => (VTT.Table._dbg().sc.grid.diag = 'cheb'));
    ok('без трудной местности — как линейка', (await dbg(() => VTT.Table._dbg().pathCells(75, 175, 225, 175))).n === 3);
    // «пока внутри»: первое общее состояние
    const cid = await dbg(() => {
      const L = VTT.Conds.list(''),
        z = VTT.Table._dbg().sc.drawings.find(q => q.id === 'tx-z');
      z.stay = L[0].id;
      z.stayName = L[0].name;
      return L[0].id;
    });
    await left(false);
    await drag([75, 75], [225, 75]);
    const inside = await dbg(() => (VTT.Table._dbg().sc.tokens[2].conds || []).map(c => c.id));
    ok('вошел в зону — состояние поставлено', inside.includes(cid), JSON.stringify(inside));
    await drag([225, 75], [75, 75]);
    const out = await dbg(() => (VTT.Table._dbg().sc.tokens[2].conds || []).map(c => c.id));
    ok('вышел — состояние снято', !out.includes(cid), JSON.stringify(out));

    // ---------- погода ----------
    await openBox('Погода', 'light');
    await p.selectOption('[data-twx="kind"]', 'rain');
    await p.waitForTimeout(400);
    const n1 = await dbg(() => VTT.Table._dbg().fx.particles());
    ok('дождь: частицы есть и их немного', n1 > 0 && n1 <= 420, String(n1));
    await p.waitForTimeout(400);
    ok('дождь виден игрокам', (await pl.evaluate(() => VTT.Table._dbg().fx.particles())) > 0);
    await openBox('Погода', 'light');
    await p.selectOption('[data-twx="kind"]', 'snow');
    await p.selectOption('[data-twx="area"]', 'tx-z');
    await p.waitForTimeout(300);
    ok('снег над рисунком', await dbg(() => VTT.Table._dbg().sc.weather.area === 'tx-z' && VTT.Table._dbg().fx.particles() > 0));
    await openBox('Погода', 'light');
    await p.selectOption('[data-twx="kind"]', '');
    await p.waitForTimeout(200);
    ok('погода выключена', await dbg(() => !VTT.Table._dbg().sc.weather && !VTT.Table._dbg().fx.busy()));

    // ---------- сводка отряда ----------
    await p.click('[data-tov]');
    await p.waitForTimeout(800);
    const ov = await p.evaluate(() => {
      const m = document.querySelector('#mdl');
      return m && { rows: m.querySelectorAll('[data-tov]').length, txt: m.textContent };
    });
    ok('сводка: оба персонажа', ov && ov.rows === 2, JSON.stringify(ov && ov.rows));
    ok('сводка: язык GURPS и деньги', ov && /Orcish/.test(ov.txt) && /\$120/.test(ov.txt), ov && ov.txt.slice(0, 200));
    ok('сводка: свет токена и «—» где нет значения', ov && /3 кл\./.test(ov.txt) && /—/.test(ov.txt));
    await p.screenshot({ path: path.join(__dirname, 'tbx1.png') });
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.split('\n')[0]);
    await p.screenshot({ path: path.join(__dirname, 'tbx1-fail.png') });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
