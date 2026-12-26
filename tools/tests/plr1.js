// Стол сетевого игрока: что ему рисуется и что работает (задача Е, 0.041). Права — одна проверка can() в app/table-state.js.
// Ведущий видит все как прежде. Игрок (эмуляция в браузере: api.netStatus и api.netTableLast подменены, стол открыт через
// VTT.Table.openNet — тот же код стола игрока, без двух копий Electron) не видит слоев, «Эффектов», «Разрушения», кнопки «Пауза»,
// инструментов карты, кнопок ведущего; «Цель атаки» и клавиши V, R, P работают; таймер хода идет; правый щелчок по своему токену —
// короткое меню (мини-лист, маневр, поворот, свет предмета); «Настройки токена» — только с разрешением «Имя и картинка» и только
// имя и картинка; подсказка и «Клавиши» без клавиш ведущего; напоминаний и окна после боя в настройках нет.
// Запуск: сервер на 8765 (node tools/tests/serve.js), затем node tools/tests/plr1.js. Снимок: _player-after.png в корне проекта.
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
const BASE = 'http://localhost:8765/index.html';
const OUT = path.join(__dirname, '..', '..');
let ok = 0,
  bad = 0;
const check = (name, cond, extra) => {
  if (cond) ok++;
  else bad++;
  console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  const h = await ctx.newPage();
  h.on('pageerror', e => errs.push('ведущий: ' + e.message));
  await h.goto(BASE);
  await h.evaluate(() => localStorage.clear());
  await h.reload();
  await h.waitForTimeout(1500);
  await h.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      E = VTT.Sys.eng(S),
      d = E.blank ? E.blank(S) : {};
    d.equip = [{ name: 'Факел', en: 'Torch', qty: 1 }];
    await api.charSave({ id: 'p-hero', name: 'Герой', system: 'gurps4', data: d });
    await api.charSave({ id: 'p-mage', name: 'Маг', system: 'gurps4', data: E.blank ? E.blank(S) : {} });
    await VTT.go('table');
  });
  await h.waitForTimeout(1500);
  await h.evaluate(() => {
    const D = VTT.Table._dbg(),
      sc = D.sc,
      g = sc.grid.size;
    sc.tokens.push(
      { id: 'pt-hero', name: 'Герой', charId: 'p-hero', x: g * 3, y: g * 3, size: 1 },
      { id: 'pt-mage', name: 'Маг', charId: 'p-mage', x: g * 4, y: g * 5, size: 1 },
      { id: 'pt-orc', name: 'Орк', x: g * 6, y: g * 3, size: 1, hp: { v: 20, max: 20 } }
    );
    sc.combat = {
      on: true,
      round: 1,
      list: [
        { tid: 'pt-hero', init: 12 },
        { tid: 'pt-orc', init: 10 },
      ],
      active: 'pt-hero',
      mode: 'init',
    };
    VTT.Table.kit.save(true);
    VTT.Table.kit.build ? VTT.Table.kit.build() : 0;
  });
  await h.evaluate(async () => {
    await VTT.go('home');
    await VTT.go('table');
  });
  await h.waitForTimeout(1200);
  const ui = p =>
    p.evaluate(() => {
      const vis = e => !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null;
      return {
        rail: [...document.querySelectorAll('.tb-rail [data-ttool]')].filter(vis).map(e => e.dataset.ttool),
        layers: document.querySelectorAll('.tb-rail [data-tlayer]').length,
        pause: !!document.querySelector('[data-tpause]'),
        top: [
          ...document.querySelectorAll(
            '.tb-top [data-tscq], .tb-top [data-tui="left"], .tb-top [data-tov], .tb-top [data-tcurtain], .tb-top [data-tplayer], #tbFog, #tbPrev'
          ),
        ].length,
        hint: (document.querySelector('.tb-hf') || {}).textContent || '',
      };
    });
  const G = await ui(h);
  check('ведущий: все 12 инструментов карты (с «Рельефом» и «Переходами»; метка — зажатием, без кнопки)', G.rail.length === 12, G.rail);
  check('ведущий: 4 слоя, «Пауза», кнопки ведущего наверху', G.layers === 4 && G.pause && G.top === 7, G);
  check('ведущий: в подсказке есть W и Ctrl+Z', /W — стены/.test(G.hint) && /Ctrl\+Z/.test(G.hint));
  // стол для игрока — как forPlayers в net-main.js
  const payload = await h.evaluate(() => {
    const D = VTT.Table._dbg(),
      sc = JSON.parse(JSON.stringify(D.sc)),
      chars = {};
    for (const t of sc.tokens) if (t.charId && D.chars[t.charId]) chars[t.charId] = JSON.parse(JSON.stringify(D.chars[t.charId]));
    return { scene: sc, chars };
  });
  const perms = { sheet: true, move: true, party: false, loot: true, give: true, dmg: false, pull: false, look: false };
  const np = await ctx.newPage();
  np.on('pageerror', e => errs.push('игрок: ' + e.message));
  await np.goto(BASE);
  await np.waitForTimeout(1200);
  const openNet = async P =>
    np.evaluate(
      async ([P, perms]) => {
        window.__toasts = [];
        const t = document.querySelector('#toast');
        new MutationObserver(() => t.className.includes('show') && window.__toasts.push(t.textContent)).observe(t, {
          attributes: true,
          childList: true,
          subtree: true,
        });
        window.__perms = perms;
        api.netStatus = async () => ({
          client: { on: true, charId: 'p-hero', perms: window.__perms, name: 'Вася', color: '#34d6c8', gm: 'Мастер', players: [] },
        });
        api.netTableLast = async () => JSON.parse(JSON.stringify(P));
        api.netMove = m => (window.__moves = (window.__moves || []).concat([m]));
        api.netPatch = m => (window.__patches = (window.__patches || []).concat([m]));
        localStorage.setItem('vtt:qol', JSON.stringify({ timer: true, timerSec: 60 }));
        if (VTT.Qol && VTT.Qol.set) VTT.Qol.set('timer', true);
        await VTT.go('table');
        await new Promise(r => setTimeout(r, 600));
        await VTT.Table.openNet(document.querySelector('#cv'));
      },
      [P, perms]
    );
  await openNet(payload);
  await np.waitForTimeout(1500);
  const N = await ui(np);
  check(
    'игрок: на полоске только выбор и линейка (метка — зажатием)',
    JSON.stringify(N.rail) === JSON.stringify(['select', 'measure']),
    N.rail
  );
  check('игрок: нет слоев, «Паузы» и кнопок ведущего', N.layers === 0 && !N.pause && N.top === 0, N);
  check(
    'игрок: подсказка без клавиш ведущего',
    !/W — стены|Ctrl\+Z|Alt — все|X — эффекты/.test(N.hint) && /R — линейка/.test(N.hint) && /своему токену/.test(N.hint),
    N.hint
  );
  // подрежим «Цель атаки»
  await np.click('.tb-sub [data-ttool="target"]');
  await np.waitForTimeout(200);
  const tg = await np.evaluate(() => ({ tool: VTT.Table._dbg().ts.tool, t: window.__toasts.slice(-1)[0] || '' }));
  check('игрок: «Цель атаки» включается', tg.tool === 'target' && !/ведущий/.test(tg.t), tg);
  // клавиши инструментов
  await np.mouse.move(700, 400);
  const keyTool = async k => {
    await np.keyboard.press(k);
    await np.waitForTimeout(120);
    return np.evaluate(() => VTT.Table._dbg().ts.tool);
  };
  const K = { r: await keyTool('r'), w: await keyTool('w'), v: await keyTool('v'), x: await keyTool('x') };
  check('игрок: R и V работают, W и X — нет', K.r === 'measure' && K.w === 'measure' && K.v === 'select' && K.x === 'select', K);
  // таймер хода идет
  await np.click('.tb-tabs [data-ttab="combat"]').catch(() => {});
  await np.waitForTimeout(400);
  const t1 = await np.evaluate(() => (document.querySelector('[data-ttimer] .tt-n') || {}).textContent || '');
  await np.waitForTimeout(2300);
  const t2 = await np.evaluate(() => (document.querySelector('[data-ttimer] .tt-n') || {}).textContent || '');
  check('игрок: таймер хода идет', !!t1 && t1 !== t2 && t2 !== '—', [t1, t2]);
  // настройки: без напоминаний и окна после боя
  await np.click('.tb-tabs [data-ttab="settings"]').catch(() => {});
  await np.waitForTimeout(300);
  const st = await np.evaluate(() => document.querySelector('[data-tpane="settings"]').innerText);
  check(
    'игрок: в настройках нет «Напоминаний» и «Окна после боя»',
    !/Напоминания в начале хода|Окно после боя/.test(st) && /Таймер хода/.test(st)
  );
  check('игрок: «Клавиши» без клавиш ведущего', !/W — стены|Ctrl\+Z/.test(st) && /V — выбор/.test(st));
  // правый щелчок по своему токену — короткое меню
  const at = id =>
    np.evaluate(id => {
      const D = VTT.Table._dbg(),
        t = D.sc.tokens.find(q => q.id === id),
        r = document.querySelector('.tb-cv').getBoundingClientRect(),
        s = D.view.s,
        c = D.sc.grid.size;
      return [r.left + D.view.x + (t.x + c / 2) * s, r.top + D.view.y + (t.y + c / 2) * s];
    }, id);
  await np.evaluate(() => {
    const v = VTT.Table._dbg().view;
    v.x = 100;
    v.y = 50;
    v.s = 1.2;
    VTT.Table.kit.draw();
    if (VTT.Table.kit.mini) VTT.Table.kit.mini.close();
  });
  await np.keyboard.press('v');
  const [hx, hy] = await at('pt-hero');
  await np.mouse.click(hx, hy, { button: 'right' });
  await np.waitForTimeout(400);
  const M = await np.evaluate(() => {
    const m = document.querySelector('#tkm');
    return m ? [...m.querySelectorAll('button, select')].map(b => b.dataset.k || (b.dataset.cman ? 'man' : '')) : null;
  });
  check(
    'игрок: правый щелчок по своему токену — короткое меню (мини-лист, маневр, поворот, свет)',
    !!M &&
      M.includes('quick') &&
      M.includes('man') &&
      M.includes('rotr') &&
      M.includes('light') &&
      !M.includes('cfg') &&
      !M.includes('del'),
    M
  );
  await np.screenshot({ path: path.join(OUT, '_player-after.png') });
  // поворот уходит ведущему
  await np.click('#tkm [data-k="rotr"]');
  await np.waitForTimeout(200);
  const mv = await np.evaluate(() => (window.__moves || []).slice(-1)[0]);
  check('игрок: «Повернуть вправо» — поворот уходит ведущему', !!mv && mv.tokenId === 'pt-hero' && Number.isFinite(mv.face), mv);
  // чужой токен: меню нет
  const [ox, oy] = await at('pt-orc');
  await np.mouse.click(ox, oy, { button: 'right' });
  await np.waitForTimeout(300);
  check('игрок: у чужого токена меню нет', !(await np.$('#tkm')) && !(await np.$('.tb-hud')));
  // «Настройки токена» без разрешения не открываются
  const c1 = await np.evaluate(() => !!VTT.Table.kit.tokCfg.open(VTT.Table._dbg().sc.tokens.find(q => q.id === 'pt-hero')));
  check('игрок: без разрешения «Имя и картинка» «Настройки токена» не открываются', !c1);
  // с разрешением — только имя и картинка, имя уходит ведущему
  await np.evaluate(() => {
    window.__perms = { ...window.__perms, look: true };
  });
  await np.evaluate(() => VTT.Table.openNet(document.querySelector('#cv')));
  await np.waitForTimeout(1200);
  const c2 = await np.evaluate(() => {
    const el = VTT.Table.kit.tokCfg.open(VTT.Table._dbg().sc.tokens.find(q => q.id === 'pt-hero'));
    return el
      ? {
          fields: [...el.querySelectorAll('.tkc-b [data-tt], .tkc-b [data-timg], .tkc-b [data-timglib], .tkc-b select, .tkc-b input')].map(
            e => Object.keys(e.dataset).join('/')
          ),
          tabs: !el.querySelector('.tkc-tabs').hidden,
          del: !!el.querySelector('[data-tdel]'),
        }
      : null;
  });
  check(
    'игрок с разрешением: в окне только имя и картинка',
    !!c2 &&
      !c2.tabs &&
      !c2.del &&
      c2.fields.includes('tt') &&
      c2.fields.includes('timg') &&
      !c2.fields.some(f => /tvt|th|tau|tb2|tmook/.test(f)),
    c2
  );
  await np.fill('.tkc [data-tt="name"]', 'Герой Ветра');
  await np.press('.tkc [data-tt="name"]', 'Tab');
  await np.waitForTimeout(500);
  const pt = await np.evaluate(() => (window.__patches || []).filter(x => x.f && x.f.name).slice(-1)[0]);
  check('игрок с разрешением: новое имя уходит ведущему', !!pt && pt.f.name === 'Герой Ветра', pt);
  check('нет ошибок на страницах', !errs.length, errs);
  console.log(bad ? `plr1: ${ok} из ${ok + bad} — ЕСТЬ ОШИБКИ` : `plr1: ${ok} из ${ok} OK`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
