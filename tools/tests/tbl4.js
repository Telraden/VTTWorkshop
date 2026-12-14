// Стол 0.036h, доделки: несколько боевых встреч, режим чата «Только себе», папки плейлистов, звуки на карте,
// разделы настроек сцены и музыка сцены, виды стен (окно, невидимая, тайная дверь), разведанное каждого токена на диске,
// компактные окна у места действия, значки-маски на кнопках стола.
// Запуск (нужен сервер на 8765): node tools/tests/tbl4.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack || '').split('\n')[1]));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(6000);
  const dbg = (f, a) => p.evaluate(f, a);
  const at = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const d = VTT.Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.left + d.view.x + x * d.view.s, r.top + d.view.y + y * d.view.s];
      },
      [x, y]
    );
  const paneOn = k => p.$eval(`[data-tpane="${k}"]`, x => !x.hidden);
  const tab = async k => {
    if (!(await paneOn(k))) await p.click(`.tb-tabs [data-ttab="${k}"]`);
    await p.waitForTimeout(250);
  };
  // окно целиком в пределах экрана
  const popBox = () =>
    p.evaluate(() => {
      const e = document.querySelector('.tb-pop');
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return {
        id: e.dataset.pop,
        in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
        h: Math.round(r.height),
        bottom: Math.round(r.bottom),
        sheet: e.classList.contains('sheet'),
        ih: innerHeight,
      };
    });
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  try {
    await p.evaluate(async () => {
      const S = await VTT.Sys.get('gurps4'),
        E = VTT.Sys.eng(S);
      await api.charSave({ id: 't4g', name: 'Гурпс4', system: 'gurps4', data: E.blank ? E.blank(S) : {} });
    });
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1400);
    // чистая сцена для проверок
    await p.click('.tb-tabs [data-ttab="scenes"]');
    await p.waitForTimeout(200);
    await p.click('[data-tsnew]');
    await p.waitForTimeout(500);
    await tab('actors');
    await p.waitForTimeout(400);
    await p.click('[data-tactadd="t4g"]');
    await p.waitForTimeout(600);
    await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      sc.csys = 'gurps4';
      sc.fog = false;
      Object.assign(
        sc.tokens.find(t => t.charId === 't4g'),
        { x: 280, y: 280 }
      );
      sc.tokens.push({ id: 'o1', name: 'Орк 1', size: 1, x: 560, y: 280, hp: { v: 7, max: 10 } });
      sc.tokens.push({ id: 'o2', name: 'Орк 2', size: 1, x: 630, y: 420, hp: { v: 10, max: 10 } });
    });

    // ---------- значки-маски ----------
    await p.waitForTimeout(300);
    const masks = await p.evaluate(() =>
      ['[data-tfit]', '[data-tcurtain]', '[data-tplayer]', '[data-thot]', '[data-tscq]', '.tb-rail [data-ttool="select"]'].filter(
        s => !document.querySelector(`.tb-top ${s} .ui-ic, ${s} .ui-ic`)
      )
    );
    ok('верхние кнопки стола — со значками-масками', !masks.length, masks.join(', '));
    const maskVis = await p.evaluate(
      () =>
        [...document.querySelectorAll('.tb-top .ui-ic, .tb-sub .ui-ic, .tb-rail .ui-ic')].filter(
          e => getComputedStyle(e).display === 'none'
        ).length
    );
    ok('значки-маски на кнопках не спрятаны вместе с подписью', maskVis === 0, 'спрятано ' + maskVis);
    await p.click('.tb-rail [data-ttool="light"]');
    await p.waitForTimeout(200);
    ok(
      'свет: «День», «Ночь», «Закрыть двери» — со значками-масками',
      await p.evaluate(() => ['day', 'night', 'doors'].every(k => document.querySelector(`.tb-sub [data-tvis="${k}"] .ui-ic`)))
    );
    await p.click('.tb-rail [data-ttool="select"]');
    ok(
      'у кнопок только со значком есть подсказка',
      await p.evaluate(() =>
        [...document.querySelectorAll('.tb-top button, .tb-rail button, .tb-tabs button')].every(
          // подсказка — title или data-tip (ui-tip.js переводит title кнопок-значков в data-tip)
          x => x.title || x.dataset.tip || x.textContent.trim().length > 1
        )
      )
    );

    // ---------- несколько боевых встреч ----------
    await tab('combat');
    ok('строка встреч есть и до начала боя', !!(await p.$('.tb-cb .tb-enc [data-tencsel]')));
    await p.click('[data-tcstart]');
    await p.waitForTimeout(300);
    const n1 = await dbg(() => VTT.Table._dbg().sc.combat.list.length);
    ok('первая встреча: бой начат, участников 3', n1 === 3, String(n1));
    await p.click('[data-tenc="add"]');
    await p.waitForTimeout(300);
    let E = await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      return {
        n: sc.encs.length,
        on: sc.combat.on,
        list: sc.combat.list.length,
        opts: document.querySelectorAll('[data-tencsel] option').length,
      };
    });
    ok('новая встреча: пустая, прежняя отложена', E.n === 2 && !E.on && E.list === 0 && E.opts === 2, JSON.stringify(E));
    await dbg(() => {
      const d = VTT.Table._dbg();
      d.ts.sel = d.sc.tokens.find(t => t.id === 'o2');
      d.ts.multi = [];
    });
    await p.click('[data-tcaddsel]');
    await p.waitForTimeout(300);
    E = await dbg(() => {
      const c = VTT.Table._dbg().sc.combat;
      return { on: c.on, ids: c.list.map(x => x.tid).join(',') };
    });
    ok('вторая встреча: бой только с выбранным токеном', E.on && E.ids === 'o2', JSON.stringify(E));
    await p.click('[data-tenc="prev"]');
    await p.waitForTimeout(300);
    E = await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      return {
        list: sc.combat.list.length,
        parked: sc.encs
          .filter(e => e.combat)
          .map(e => e.combat.list.length)
          .join(','),
      };
    });
    ok('переключение назад: первая встреча с тремя участниками, вторая отложена', E.list === 3 && E.parked === '1', JSON.stringify(E));
    const id2 = await dbg(() => VTT.Table._dbg().sc.encs[1].id);
    await p.selectOption('[data-tencsel]', id2);
    await p.waitForTimeout(300);
    ok('выбор встречи из списка', await dbg(() => VTT.Table._dbg().sc.combat.list.length === 1));
    // убранный со сцены токен уходит и из отложенной встречи
    await dbg(() => {
      const d = VTT.Table._dbg();
      d.ts.sel = d.sc.tokens.find(t => t.id === 'o1');
    });
    await tab('token');
    await p.click('[data-tdel]');
    await p.waitForTimeout(300);
    ok(
      'убранный токен уходит и из отложенной встречи',
      await dbg(() => VTT.Table._dbg().sc.encs.every(e => !e.combat || !e.combat.list.some(x => x.tid === 'o1')))
    );
    await tab('combat');
    await p.click('[data-tenc="del"]');
    await p.waitForTimeout(300);
    E = await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      return { n: sc.encs.length, list: sc.combat.list.length };
    });
    ok('встреча убрана: осталась первая', E.n === 1 && E.list === 2, JSON.stringify(E));

    // состояния в очереди хода — значками-масками
    const cid = await dbg(() => {
      const L = VTT.Conds.list('gurps4');
      return (L.find(c => VTT.Conds.icoOf(c.id)) || {}).id || '';
    });
    await dbg(id => {
      const d = VTT.Table._dbg();
      VTT.Conds.add(
        'gurps4',
        d.sc.tokens.find(t => t.id === 'o2'),
        id
      );
    }, cid);
    await dbg(() => VTT.Table._dbg().panel());
    await p.waitForTimeout(200);
    ok('очередь хода: состояние показано значком-маской', !!cid && !!(await p.$('.tb-init .tb-cnd .cnd-ic')), cid);

    // ---------- компактные окна ----------
    await p.click('.tb-cb [data-txp]');
    await p.waitForTimeout(300);
    let B = await popBox();
    ok(
      '«Выдать очки» — компактное окно у кнопки, в пределах экрана',
      B && B.id === 'xp' && B.in && !(await p.$('#mdl')),
      JSON.stringify(B)
    );
    // 14.12.2026: кому выдать — список виден сразу (не под «Подробнее»), число не вписано заранее
    ok(
      '«Выдать очки»: список «кому» виден сразу, поле «Сколько» пустое',
      !!(await p.$('.tb-pop [data-xpc]')) && (await p.$eval('#xpN', x => x.value)) === '',
      JSON.stringify(B)
    );
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    ok('Esc закрывает компактное окно', !(await p.$('.tb-pop')));
    await p.click('.tb-cb [data-tgroup]');
    await p.waitForTimeout(300);
    B = await popBox();
    ok('групповой бросок — компактное окно', B && B.id === 'group' && B.in, JSON.stringify(B));
    await p.click('.tb-pop [data-grgo]');
    await p.waitForTimeout(200);
    ok('групповой бросок считает', (await p.$$('.tb-pop .gr-out tr')).length >= 2);
    // щелчок по карте мимо окна (0.043: строки трекера короче, окно у кнопки встает выше и может закрыть прежнюю точку)
    let PT = await at(1400, 1000);
    PT = await p.evaluate(([x, y]) => {
      const pop = document.querySelector('.tb-pop').getBoundingClientRect(),
        cv = document.querySelector('.tb-cv').getBoundingClientRect(),
        inPop = (a, b) => a >= pop.left && a <= pop.right && b >= pop.top && b <= pop.bottom;
      return inPop(x, y) ? [cv.left + cv.width * 0.3, cv.top + cv.height * 0.45] : [x, y];
    }, PT);
    await p.mouse.click(...PT);
    await p.waitForTimeout(200);
    ok('щелчок мимо закрывает компактное окно', !(await p.$('.tb-pop')));
    await p.click('[data-tscq]');
    await p.waitForTimeout(300);
    B = await popBox();
    ok('быстрые настройки сцены — компактное окно', B && B.id === 'scq' && B.in, JSON.stringify(B));
    await p.$eval('.tb-pop [data-tvis="darkness"]', el => {
      el.value = 0.4;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    ok('ползунок темноты в окне меняет сцену', await dbg(() => VTT.Table._dbg().sc.darkness === 0.4));
    await dbg(() => (VTT.Table._dbg().sc.darkness = 0));
    await p.keyboard.press('Escape');
    // меню токена: настройки и атака
    await dbg(() => {
      const d = VTT.Table._dbg();
      d.ts.tool = 'select';
    });
    const gp = await at(315, 315);
    await p.mouse.click(gp[0], gp[1], { button: 'right' });
    await p.waitForTimeout(400);
    ok(
      'меню токена: значки-маски (спрятать, состояния, в бой, высота)',
      await p.evaluate(() =>
        ['[data-hud="hide"]', '[data-hud="conds"]', '[data-hud="combat"]', '.hud-elw'].every(s =>
          document.querySelector(`.tb-hud ${s} .ui-ic`)
        )
      )
    );
    await p.click('.tb-hud [data-hud="cfg"]');
    await p.waitForTimeout(300);
    // 0.041: настройки токена — окно «Настройки токена» (token-cfg.js), а не компактное окно у токена
    B = await p.evaluate(() => {
      const e = document.querySelector('.tkc');
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 };
    });
    ok('настройки токена — окно «Настройки токена» на экране', B && B.in, JSON.stringify(B));
    await p.fill('.tkc [data-tt="name"]', 'Герой');
    await p.dispatchEvent('.tkc [data-tt="name"]', 'change');
    await p.waitForTimeout(150);
    ok('имя из окна записано токену', await dbg(() => VTT.Table._dbg().sc.tokens.some(t => t.name === 'Герой')));
    await p.keyboard.press('Escape');
    await p.mouse.click(gp[0], gp[1], { button: 'right' });
    await p.waitForTimeout(400);
    if (await p.$('.tb-hud [data-hud="atk"]')) {
      await p.click('.tb-hud [data-hud="atk"]');
      await p.waitForTimeout(300);
      B = await popBox();
      ok('атака по цели — компактное окно у токена', B && B.id === 'atk' && B.in, JSON.stringify(B));
      await p.selectOption('.tb-pop [data-ttgt]', 'o2');
      await p.waitForTimeout(400);
      ok(
        'после выбора цели окно показывает расстояние и «Подробнее»',
        /До цели/.test(await p.textContent('.tb-pop')) && !!(await p.$('.tb-pop .tb-pop-more'))
      );
      await p.click('.tb-pop .tb-pop-more > summary');
      await p.waitForTimeout(200);
      B = await popBox();
      ok('окно атаки с раскрытыми подробностями не выше экрана', B && B.in && B.h <= B.ih, JSON.stringify(B));
      await p.keyboard.press('Escape');
    } else ok('атака по цели — компактное окно у токена', false, 'нет кнопки атаки в меню токена');
    await p.keyboard.press('Escape');

    // ---------- чат: «Только себе» ----------
    await tab('chat');
    // режимы — значки без надписей: имя в aria-label, подсказка в data-tip (14.12.2026)
    ok(
      'в чате есть режим «Только себе»',
      await p.$eval('#chat [data-chvis="self"]', x => /Только себе/.test(x.getAttribute('aria-label') + ' ' + (x.dataset.tip || '')))
    );
    const got = await p.evaluate(async () => {
      const seen = [],
        bc = new BroadcastChannel('vtt-chat');
      bc.onmessage = e => seen.push(e.data.title || e.data.text);
      await VTT.Chat.send('/r 1d6 открытый');
      await VTT.Chat.send('/sr 1d20 тайный');
      await new Promise(r => setTimeout(r, 700));
      bc.close();
      const disk = (await api.kvGet('chat-log', [])) || [];
      return {
        seen,
        mine: VTT.Chat.msgs.filter(m => m.vis === 'self').map(m => m.title),
        disk: disk.map(m => m.title),
      };
    });
    await p.keyboard.press('Escape');
    ok('бросок «только себе» есть в своей ленте', got.mine.includes('тайный'), JSON.stringify(got.mine));
    ok('в другие окна он не уходит', got.seen.includes('открытый') && !got.seen.includes('тайный'), JSON.stringify(got.seen));
    ok('на диск он не пишется', got.disk.includes('открытый') && !got.disk.includes('тайный'), JSON.stringify(got.disk));
    await p.evaluate(() => {
      const d = document.querySelector('#dice');
      if (d) d.hidden = true;
    });

    // ---------- музыка: папки, порядок, закрепление ----------
    await tab('music');
    await p.click('[data-tpane="music"] [data-sk="newlist"]');
    await p.click('[data-tpane="music"] [data-sk="newlist"]');
    await p.click('[data-tpane="music"] [data-sk="newfolder"]');
    await p.waitForTimeout(300);
    const M = await dbg(() => ({ lists: VTT.Sound.data.lists.map(l => l.id), fid: VTT.Sound.data.lfolders.slice(-1)[0].id }));
    const lid = M.lists[M.lists.length - 1];
    await p.selectOption(`[data-tpane="music"] [data-sv="lfolder"][data-id="${lid}"]`, M.fid);
    await p.waitForTimeout(300);
    ok(
      'плейлист перенесен в папку',
      await p.evaluate(
        ([f, l]) => !!document.querySelector(`.snd-folder[data-frow="${f}"] [data-sk="lplay"][data-id="${l}"]`),
        [M.fid, lid]
      )
    );
    await p.click(`[data-tpane="music"] [data-sk="ffold"][data-id="${M.fid}"]`);
    await p.waitForTimeout(200);
    ok('свернутая папка прячет свои плейлисты', !(await p.$(`.snd-folder [data-sk="lplay"][data-id="${lid}"]`)));
    await p.click(`[data-tpane="music"] [data-sk="ffold"][data-id="${M.fid}"]`);
    await p.selectOption('[data-tpane="music"] [data-sv="lsort"]', 'name');
    await p.waitForTimeout(200);
    ok(
      'порядок «по названию» записан и убирает кнопки «выше, ниже»',
      await dbg(() => VTT.Sound.data.lsort === 'name' && !document.querySelector('[data-sk="lmove"]'))
    );
    await p.selectOption('[data-tpane="music"] [data-sv="lsort"]', '');
    await p.check('[data-tpane="music"] [data-sv="lpin"]');
    await p.waitForTimeout(200);
    ok('«Закрепить играющий внизу» записано', await dbg(() => VTT.Sound.data.lpin === true && !!document.querySelector('.snd-now.pin')));

    // ---------- настройки сцены вкладками и музыка сцены ----------
    await tab('scenes');
    const ST = await p.$$eval('.tb-scp [data-tsctab]', L => L.map(x => x.dataset.tsctab).join(','));
    ok('настройки сцены: пять разделов', ST === 'main,grid,vis,light,music', ST);
    const need = {
      main: '[data-ts="name"]',
      grid: '[data-tg="size"]',
      vis: '[data-tvis="fogExplore"]',
      light: '[data-tvis="darkHue"]',
      music: '[data-sv="scml"]',
    };
    for (const [k, s] of Object.entries(need)) {
      await p.click(`.tb-scp [data-tsctab="${k}"]`);
      await p.waitForTimeout(200);
      ok(`раздел «${k}» показывает свои поля`, await p.isVisible(`.tb-scbody[data-scbody="${k}"] ${s}`));
    }
    await p.selectOption('.tb-scbody [data-sv="scml"]', lid);
    await p.waitForTimeout(200);
    ok('музыка сцены: плейлист записан за сценой', await dbg(l => (VTT.Sound.data.scm[VTT.Table._dbg().sc.id] || {}).list === l, lid));
    await p.click('.tb-scp [data-tsctab="light"]');
    await p.selectOption('.tb-scbody [data-tvis="darkHue"]', '198');
    await p.waitForTimeout(200);
    ok('оттенок темноты — холодный тон', await dbg(() => VTT.Table._dbg().sc.darkHue === 198));
    await p.click('.tb-scp [data-tsctab="main"]');

    // ---------- звуки на карте ----------
    const math = await dbg(() => {
      const d = VTT.Table._dbg(),
        A = d.amb,
        sc = { grid: { size: 70 }, walls: [], drawings: [] },
        s = { x: 100, y: 100, r: 4, vol: 1, walls: true },
        r = v => Math.round(v * 100) / 100;
      const o = {
        near: r(A.volAt(s, 100, 100, sc)),
        half: r(A.volAt(s, 240, 100, sc)),
        edge: r(A.volAt(s, 380, 100, sc)),
        far: r(A.volAt(s, 500, 100, sc)),
      };
      sc.walls = [{ x1: 170, y1: 0, x2: 170, y2: 300 }];
      o.wall = r(A.volAt(s, 240, 100, sc));
      o.noWalls = r(A.volAt({ ...s, walls: false }, 240, 100, sc));
      sc.walls = [{ x1: 170, y1: 0, x2: 170, y2: 300, door: true, open: true }];
      o.openDoor = r(A.volAt(s, 240, 100, sc));
      sc.walls = [{ x1: 170, y1: 0, x2: 170, y2: 300, kind: 'invis' }];
      o.invis = r(A.volAt(s, 240, 100, sc));
      o.quiet = r(A.volAt({ ...s, vol: 0.5 }, 240, 100, sc));
      o.off = r(A.volAt({ ...s, off: true }, 100, 100, sc));
      return o;
    });
    ok(
      'звук: громкость падает с расстоянием до нуля на краю радиуса',
      math.near === 1 && math.half === 0.5 && math.edge === 0 && math.far === 0,
      JSON.stringify(math)
    );
    ok(
      'звук: стена глушит, открытая дверь и невидимая стена — нет',
      math.wall === 0 && math.openDoor === 0.5 && math.invis === 0.5 && math.noWalls === 0.5,
      JSON.stringify(math)
    );
    ok('звук: своя громкость и «выключен»', math.quiet === 0.25 && math.off === 0, JSON.stringify(math));
    ok('в полоске инструментов есть «Звуки на карте»', !!(await p.$('.tb-rail [data-ttool="sound"]')));
    await p.click('.tb-rail [data-ttool="sound"]');
    await p.waitForTimeout(200);
    await p.mouse.click(...(await at(350, 630)));
    await p.waitForTimeout(400);
    let SN = await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      return {
        n: (sc.sounds || []).length,
        x: sc.sounds && Math.round(sc.sounds[0].x),
        panel: !!document.querySelector('.tb-r [data-tsn="r"]'),
      };
    });
    ok('щелчок инструментом ставит звук и открывает его свойства', SN.n === 1 && SN.x === 350 && SN.panel, JSON.stringify(SN));
    await p.fill('.tb-r [data-tsn="r"]', '4');
    await p.waitForTimeout(150);
    SN = await dbg(() => {
      const d = VTT.Table._dbg(),
        sc = d.sc,
        s = sc.sounds[0],
        g = sc.tokens.find(t => t.charId === 't4g');
      VTT.Sound.data.files.push({ id: 'tf1', name: 'проба', src: 'idb:none' });
      s.fid = 'tf1';
      s.vol = 1;
      // слушатель — выбранный токен: рядом слышно, далеко — нет
      g.x = 315;
      g.y = 525;
      d.ts.sel = g;
      d.amb.tick();
      const a = { ...VTT.Sound.state().amb },
        calc = d.amb.volAt(s, ...[g.x + 35, g.y + 35]);
      g.x = 1400;
      g.y = 140;
      d.amb.tick();
      const far = { ...VTT.Sound.state().amb };
      g.x = 280;
      g.y = 280;
      return { r: s.r, near: a[s.id] || 0, calc, far: Object.keys(far).length };
    });
    ok('радиус из панели записан', SN.r === 4);
    ok('рядом со звуком слышно, вдали — тишина', SN.near > 0.5 && Math.abs(SN.near - SN.calc) < 0.01 && SN.far === 0, JSON.stringify(SN));
    await p.click('.tb-r [data-tsnd="del"]');
    await p.waitForTimeout(200);
    ok('звук убирается кнопкой', await dbg(() => VTT.Table._dbg().sc.sounds.length === 0));
    await p.click('.tb-rail [data-ttool="select"]');

    // ---------- виды стен ----------
    const W = await dbg(() => {
      const d = VTT.Table._dbg(),
        sc = d.sc,
        tok = sc.tokens.find(t => t.charId === 't4g'),
        cnt = () => ({ sight: d.blockers(null).length, move: d.moveBlockers(tok).length });
      sc.walls = [];
      sc.doorMarks = true;
      const o = { none: cnt() };
      sc.walls = [{ x1: 420, y1: 0, x2: 420, y2: 700, kind: 'window' }];
      o.window = cnt();
      sc.walls = [{ x1: 420, y1: 0, x2: 420, y2: 700, kind: 'invis' }];
      o.invis = cnt();
      sc.walls = [{ x1: 420, y1: 0, x2: 420, y2: 700, door: true, secret: true }];
      o.secret = cnt();
      o.secretMarks = d.doorMarks().length;
      sc.walls.push({ x1: 700, y1: 0, x2: 700, y2: 700, door: true });
      o.doorMarks = d.doorMarks().length;
      d.ts.sel = null;
      d.ts.selWall = sc.walls[0];
      return o;
    });
    ok('окно: проход закрыт, обзор открыт', W.window.sight === W.none.sight && W.window.move === W.none.move + 1, JSON.stringify(W));
    ok('невидимая стена: закрывает только проход', W.invis.sight === W.none.sight && W.invis.move === W.none.move + 1, JSON.stringify(W));
    ok(
      'тайная дверь закрывает обзор и проход, как стена',
      W.secret.sight === W.none.sight + 1 && W.secret.move === W.none.move + 1,
      JSON.stringify(W)
    );
    ok('значок двери у игроков: обычная — да, тайная — нет', W.secretMarks === 0 && W.doorMarks === 1, JSON.stringify(W));
    // окно игроков получает сцену: тайной двери среди отмеченных нет
    const pl = await ctx.newPage();
    pl.on('pageerror', e => errs.push('PL ' + e.message));
    await pl.goto(BASE + '?player=1');
    await pl.waitForTimeout(1200);
    await tab('token');
    await dbg(() => VTT.Table._dbg().panel());
    await p.waitForTimeout(300);
    ok('панель стены: список «Вид» с пятью видами', (await p.$$('.tb-r [data-twkind] option')).length === 5);
    await p.selectOption('.tb-r [data-twkind]', 'window');
    await p.waitForTimeout(200);
    ok(
      'вид стены меняется из панели',
      await dbg(() => VTT.Table._dbg().sc.walls[0].kind === 'window' && !VTT.Table._dbg().sc.walls[0].door)
    );
    await p.selectOption('.tb-r [data-twkind]', 'secret');
    await p.waitForTimeout(900);
    let PM = await pl.evaluate(() => {
      const d = VTT.Table._dbg();
      return d.sc ? { walls: d.sc.walls.length, marks: d.doorMarks().length, secret: d.sc.walls.filter(w => w.secret).length } : null;
    });
    ok(
      'окно игроков: тайная дверь не отмечена, обычная отмечена',
      PM && PM.walls === 2 && PM.secret === 1 && PM.marks === 1,
      JSON.stringify(PM)
    );
    await p.click('.tb-r [data-twreveal]');
    await p.waitForTimeout(900);
    PM = await pl.evaluate(() => {
      const d = VTT.Table._dbg();
      return { marks: d.doorMarks().length, secret: d.sc.walls.filter(w => w.secret).length };
    });
    ok('«Показать игрокам»: дверь перестала быть тайной и отмечена у игроков', PM.secret === 0 && PM.marks === 2, JSON.stringify(PM));
    await pl.close();

    // ---------- разведанное каждого токена на диске ----------
    await dbg(() => {
      const d = VTT.Table._dbg(),
        sc = d.sc;
      sc.walls = [];
      sc.fog = true;
      sc.fogExplore = 'self';
      sc.darkness = 1;
      sc.globalLight = false;
      delete sc.expTok;
      sc.explored = null;
      d.ts.expC = d.ts.expBy = null;
      sc.tokens.push({ id: 'px', name: 'Разведчик', pc: true, size: 1, x: 140, y: 140, vision: { dark: 2 } });
      d.ts.dirtyVis = true;
      d.seen(0, 0);
    });
    const X = await dbg(() => {
      const d = VTT.Table._dbg(),
        sc = d.sc,
        t = sc.tokens.find(q => q.id === 'px');
      // токен ушел далеко: первое место осталось только в его памяти
      t.x = 1400;
      t.y = 980;
      d.seen(0, 0);
      const st = d.storeExp(),
        s = (st || {}).px || '',
        a = (x, y) =>
          d.ts.expBy
            .get('px')
            .getContext('2d')
            .getImageData(Math.floor(x * d.ts.FK), Math.floor(y * d.ts.FK), 1, 1).data[3];
      return {
        fmt: /^\d+x\d+:[0-9a-z.]+$/.test(s),
        len: s.length,
        old: a(175, 175),
        now: a(1435, 1015),
        never: a(1000, 300),
        seenOld: d.seen(175, 175),
      };
    });
    ok('разведанное токена записано сжато (серии, не картинка)', X.fmt && X.len > 10 && X.len < 6000, JSON.stringify(X));
    ok(
      'память токена: где был — помнит, где не был — нет; сейчас там не видит',
      X.old > 60 && X.now > 60 && X.never === 0 && !X.seenOld,
      JSON.stringify(X)
    );
    // сохранить и перечитать с диска
    await tab('scenes');
    await p.click('.tb-scp [data-tsctab="main"]');
    await p.check('.tb-scbody [data-ts="bigLabels"]');
    await p.waitForTimeout(1200);
    const sid = await dbg(() => VTT.Table._dbg().sc.id);
    await p.reload();
    await p.waitForTimeout(1200);
    await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
    await p.waitForTimeout(1500);
    const Y = await dbg(sid => {
      const d = VTT.Table._dbg(),
        sc = d.sc;
      if (sc.id !== sid) return { wrong: sc.id };
      const disk = !!(sc.expTok && sc.expTok.px);
      d.ts.dirtyVis = true;
      d.seen(0, 0);
      const c = d.ts.expBy && d.ts.expBy.get('px'),
        a = (x, y) => (c ? c.getContext('2d').getImageData(Math.floor(x * d.ts.FK), Math.floor(y * d.ts.FK), 1, 1).data[3] : -1);
      return { disk, old: a(175, 175), never: a(1000, 300), encs: (sc.encs || []).length, sounds: (sc.sounds || []).length };
    }, sid);
    ok('после перезапуска память токена прочитана с диска', Y.disk && Y.old > 60 && Y.never === 0, JSON.stringify(Y));
    // старая сцена без записи по токенам работает как раньше: канва токена начинается с общего разведанного
    const Z = await dbg(() => {
      const d = VTT.Table._dbg(),
        sc = d.sc;
      delete sc.expTok;
      d.ts.expBy = null;
      d.ts.dirtyVis = true;
      d.seen(0, 0);
      return !!(d.ts.expBy && d.ts.expBy.get('px'));
    });
    ok('сцена без записи по токенам (старая) открывается без ошибок', Z);
    await dbg(() => {
      const sc = VTT.Table._dbg().sc;
      sc.fog = false;
      sc.darkness = 0;
      sc.globalLight = true;
    });

    // ---------- 390: окно становится листом у нижнего края ----------
    await p.setViewportSize({ width: 390, height: 800 });
    await p.waitForTimeout(400);
    await dbg(() => VTT.Table._dbg().menus.scene({ x: 100, y: 100 }));
    await p.waitForTimeout(300);
    B = await popBox();
    ok('390: компактное окно — лист у нижнего края', B && B.sheet && B.in && Math.abs(B.bottom - B.ih) <= 1, JSON.stringify(B));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    ok('390: Esc закрывает лист', !(await p.$('.tb-pop')));
    await p.setViewportSize({ width: 1440, height: 900 });
  } catch (e) {
    errs.push('THROW ' + e.message.split('\n').slice(0, 3).join(' '));
  }
  ok('нет ошибок на странице', !errs.length, errs.slice(0, 5).join(' | '));
  const bad = res.filter(r => !r.ok).length;
  console.log(bad ? `FAIL: ${bad} из ${res.length}` : `ALL OK (${res.length})`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
