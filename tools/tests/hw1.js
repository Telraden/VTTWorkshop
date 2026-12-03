// Высота стен и токенов, ауры, «чужой ход» (по мотивам модулей Foundry Wall Height, Token Auras, Not Your Turn).
// Запуск (нужен сервер на 8765): node tools/tests/hw1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond, info });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  await p.evaluate(async () => (await VTT.go('table'), VTT.Table.openAll()));
  await p.waitForTimeout(1400);
  try {
    // сцена: клетка 70 px = 1,5 м; персонаж в (0..70), стена по x = 280, точка проверки за стеной
    const r = await p.evaluate(() => {
      const D = VTT.Table._dbg(),
        sc = D.sc;
      sc.grid.size = 70;
      sc.grid.unit = 1.5;
      sc.fog = true;
      sc.darkness = 0;
      sc.walls = [{ x1: 280, y1: 0, x2: 280, y2: 700 }];
      sc.tokens = [{ id: 'pc', name: 'Гном', pc: true, x: 70, y: 280, size: 1 }];
      const out = {};
      out.tallBlocks = !D.seen(500, 315);
      sc.walls[0].b = 0;
      sc.walls[0].t = 1;
      out.lowSees = D.seen(500, 315);
      // глаза ниже верха стены: стоит в яме
      sc.tokens[0].elev = -1;
      out.pitBlocks = !D.seen(500, 315);
      sc.tokens[0].elev = 0;
      // проход: стена 1 м при росте 1,5 м — выше половины роста, не перелезть; 0,7 м — можно
      out.moveLow1 = D.moveBlockers(sc.tokens[0]).length;
      sc.walls[0].t = 0.7;
      out.moveLow07 = D.moveBlockers(sc.tokens[0]).length;
      sc.vault = false;
      out.moveNoVault = D.moveBlockers(sc.tokens[0]).length;
      sc.vault = true;
      // летящий токен над стеной
      sc.walls[0].t = 3;
      sc.tokens[0].elev = 4;
      out.flyMove = D.moveBlockers(sc.tokens[0]).length;
      out.flySees = D.seen(500, 315);
      sc.tokens[0].elev = 0;
      out.eyes = D.eyes({ size: 1 });
      // препятствие-рисунок высотой 1 м
      sc.walls = [];
      sc.drawings = [
        {
          id: 'box',
          type: 'rect',
          pts: [
            [300, 250],
            [380, 380],
          ],
          blocks: true,
          b: 0,
          t: 1,
        },
      ];
      out.boxSees = D.seen(500, 315);
      delete sc.drawings[0].t;
      out.boxTallBlocks = !D.seen(500, 315);
      sc.drawings = [];
      return out;
    });
    ok('высокая стена закрывает обзор', r.tallBlocks);
    ok('низкая стена (0–1 м) не закрывает обзор глазам на 1,5 м', r.lowSees);
    ok('из ямы (−1 м) низкая стена закрывает обзор', r.pitBlocks);
    ok('рост по умолчанию — клетка × размер (1,5 м)', r.eyes === 1.5, String(r.eyes));
    ok('стена 1 м выше половины роста — не пройти', r.moveLow1 === 1);
    ok('стена 0,7 м — можно перелезть', r.moveLow07 === 0);
    ok('без «перелезать» мешает и низкая стена', r.moveNoVault === 1);
    ok('летящий над стеной токен ее не замечает', r.flyMove === 0 && r.flySees);
    ok('препятствие высотой 1 м не закрывает обзор', r.boxSees);
    ok('препятствие без верха закрывает', r.boxTallBlocks);

    // выбор стены щелчком и правка высоты в панели
    await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      sc.walls = [{ x1: 280, y1: 70, x2: 280, y2: 630 }];
      sc.tokens = [{ id: 'g1', name: 'Гоблин', x: 70, y: 280, size: 1 }];
    });
    const at = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const d = VTT.Table._dbg(),
            cv = document.querySelector('.tb-cv').getBoundingClientRect();
          return [cv.left + d.view.x + x * d.view.s, cv.top + d.view.y + y * d.view.s];
        },
        [x, y]
      );
    await p.mouse.move(600, 400);
    await p.mouse.click(...(await at(280, 400)));
    await p.waitForTimeout(300);
    ok('щелчок по стене открывает ее свойства', !!(await p.$('[data-th="t"]')));
    await p.fill('[data-th="t"]', '2');
    await p.press('[data-th="t"]', 'Tab');
    await p.waitForTimeout(200);
    ok('верх стены записан', (await p.evaluate(() => VTT.Table._dbg().sc.walls[0].t)) === 2);
    // после выбора токена поля высоты пишутся в токен, а не в стену, выбранную раньше
    await p.mouse.click(...(await at(105, 315)));
    await p.waitForTimeout(200);
    await p.fill('[data-th="h"]', '2');
    await p.press('[data-th="h"]', 'Tab');
    await p.waitForTimeout(200);
    const wh = await p.evaluate(() => {
      const s = VTT.Table._dbg().sc;
      return { w: s.walls[0].h, t: s.tokens[0].h };
    });
    ok('рост пишется в выбранный токен, а не в прежнюю стену', wh.w === undefined && wh.t === 2, JSON.stringify(wh));
    // ауры и высота над полом у токена (токен уже выбран — повторный щелчок не нужен)
    if (!(await p.$('[data-th="elev"]'))) await p.mouse.click(...(await at(105, 315)));
    await p.waitForTimeout(300);
    await p.fill('[data-th="elev"]', '3');
    await p.press('[data-th="elev"]', 'Tab');
    await p.evaluate(() => document.querySelector('.tb-r details.tb-menu summary') && 0);
    const auraOpen = await p.$('[data-tau="0|r"]');
    if (auraOpen && !(await auraOpen.isVisible())) await p.click('text=Ауры');
    await p.fill('[data-tau="0|r"]', '3');
    await p.press('[data-tau="0|r"]', 'Tab');
    await p.waitForTimeout(300);
    const tk = await p.evaluate(() => VTT.Table._dbg().sc.tokens[0]);
    ok(
      'высота над полом и аура записаны',
      tk.elev === 3 && tk.auras && tk.auras[0].r === 3,
      JSON.stringify({ elev: tk.elev, auras: tk.auras })
    );
    await p.screenshot({ path: 'tools/tests/hw1.png' });
    // «предупреждать»: токен двигается, сообщение есть
    await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      sc.moveRule = 'warn';
      sc.combat.on = true;
      sc.combat.active = 'other';
    });
    const a1 = await at(105, 315),
      a2 = await at(175, 315);
    await p.mouse.move(...a1);
    await p.mouse.down();
    await p.mouse.move(...a2, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    ok(
      '«предупреждать»: токен сдвинулся, есть предупреждение',
      (await p.evaluate(() => VTT.Table._dbg().sc.tokens[0].x)) !== 70 && /не его ход/.test(await p.textContent('#toast'))
    );
    await p.evaluate(() => (VTT.Table._dbg().sc.moveRule = 'turn'));
    const b1 = await at(175, 315),
      b2 = await at(245, 315);
    await p.mouse.move(...b1);
    await p.mouse.down();
    await p.mouse.move(...b2, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    const x1 = await p.evaluate(() => VTT.Table._dbg().sc.tokens[0].x);
    ok('«только чей ход»: чужой ход не дает сдвинуть', x1 === 140, String(x1));
    await p.keyboard.down('Control');
    await p.mouse.move(...b1);
    await p.mouse.down();
    await p.mouse.move(...b2, { steps: 4 });
    await p.mouse.up();
    await p.keyboard.up('Control');
    await p.waitForTimeout(300);
    ok('с Ctrl ведущий двигает все равно', (await p.evaluate(() => VTT.Table._dbg().sc.tokens[0].x)) !== 140);
    // командная строка: /mook, /status, /help
    await p.evaluate(() => {
      const sc = VTT.Table._dbg().sc;
      sc.combat.on = false;
      sc.moveRule = '';
    });
    const cmd = async v => {
      await p.fill('[data-tcmd]', '');
      await p.type('[data-tcmd]', v);
      await p.press('[data-tcmd]', 'Enter');
      await p.waitForTimeout(250);
      return p.textContent('#toast');
    };
    const n0 = await p.evaluate(() => VTT.Table._dbg().sc.tokens.length);
    await cmd('/mook Орк 12');
    const mk = await p.evaluate(() => {
      const L = VTT.Table._dbg().sc.tokens;
      return { n: L.length, t: L[L.length - 1] };
    });
    ok('/mook Орк 12 — новый статист с хитами', mk.n === n0 + 1 && mk.t.name === 'Орк' && mk.t.hp.max === 12, JSON.stringify(mk.t));
    await cmd('/hp -5');
    ok('/hp -5 у нового статиста', (await p.evaluate(() => VTT.Table._dbg().sc.tokens.at(-1).hp.v)) === 7);
    await cmd('/status ранен');
    const st1 = await p.evaluate(() => (VTT.Table._dbg().sc.tokens.at(-1).conds || []).map(c => c.id));
    await cmd('/status ранен');
    const st2 = await p.evaluate(() => (VTT.Table._dbg().sc.tokens.at(-1).conds || []).map(c => c.id));
    ok('/status ставит и снимает состояние', st1.includes('wounded') && !st2.includes('wounded'), st1 + ' / ' + st2);
    ok('/help показывает список команд', /\/mook/.test(await cmd('/help')));
  } catch (e) {
    ok('сценарий прошел без сбоя', false, e.message.slice(0, 400).replace(/\s+/g, ' '));
    await p.screenshot({ path: 'tools/tests/hw1-fail.png' });
  }
  ok('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(bad.length ? `ЕСТЬ ОШИБКИ: ${bad.length} из ${res.length}` : `ВСЕ OK (${res.length})`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
