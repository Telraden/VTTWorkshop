const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await p.waitForTimeout(1200);
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(4000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  for (const nm of ['Даритель', 'Получатель']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click('[data-sysgo="gurps4"]'));
    await p.waitForTimeout(2200);
    await p.evaluate(async nm => {
      const c = state.char;
      c.name = nm;
      if (nm === 'Даритель') c.data.equip = [{ id: 'e1', name: 'Веревка', qty: 3, weight: '1', value: 5, equipped: true }];
      await api.charSave(c);
    }, nm);
  }
  await p.waitForTimeout(600);
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Даритель', 'Получатель']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
  // этажи: вторая сцена того же здания
  await p.evaluate(() => {
    const s = Table._dbg().sc;
    s.stack = 'Башня';
    s.floor = 1;
  });
  // список сцен и настройки сцены — во вкладке «Сцены» боковой панели
  await step('scenes', () => p.click('[data-ttab="scenes"]'));
  await step('snew', () => p.click('[data-tsnew]'));
  await p.waitForTimeout(400);
  // настройки сцены раскрыты сразу; если свернуты — раскрыть
  await step('props', async () => {
    if (!(await p.$('.tb-scset[open]'))) await p.click('summary:has-text("Настройки сцены")');
  });
  await step('stack', async () => {
    await p.fill('[data-ts="stack"]', 'Башня');
    await p.dispatchEvent('[data-ts="stack"]', 'change');
  });
  await step('floor', async () => {
    await p.fill('[data-tfloor]', '2');
    await p.dispatchEvent('[data-tfloor]', 'change');
  });
  console.log('этажи:', await p.$eval('.tb-fl', x => x.innerText.replace(/\s+/g, ' ')));
  await step('down', () => p.click('[data-tflgo="-1"]'));
  await p.waitForTimeout(600);
  console.log(
    'сцена после ▼: этаж',
    await p.evaluate(() => Table._dbg().sc.floor),
    'токенов',
    await p.evaluate(() => Table._dbg().sc.tokens.length)
  );
  await step('left', () => p.click('[data-tui="left"]')).catch(() => {});
  await p.evaluate(() => {
    const l = document.querySelector('.tb-l');
    if (l && !l.hidden) document.querySelector('[data-tui="left"]').click();
  });
  const pt = async (wx, wy) =>
    p.evaluate(
      ([wx, wy]) => {
        const { view } = Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
      },
      [wx, wy]
    );
  const toks = await p.evaluate(() => Table._dbg().sc.tokens.map(t => [t.name, t.x, t.y]));
  const [, x, y] = toks[0];
  const [sx, sy] = await pt(x + 35, y + 35);
  await p.mouse.click(sx, sy);
  await p.waitForTimeout(900);
  // щелчок только выбирает токен (0.047a): «Передать предмет» — в мини-листе, он открывается кнопкой справа
  await step('mini', () => p.click('[data-tmini]'));
  await p.waitForTimeout(600);
  await step('gopen', () => p.click('summary:has-text("Передать предмет")'));
  await step('n', () => p.fill('[data-tgvn]', '2'));
  await step('give', () => p.click('[data-tgive]'));
  await p.waitForTimeout(500);
  console.log(
    'передача:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const r = [];
      for (const c of l) {
        const f = await api.charLoad(c.id);
        r.push([f.name, (f.data.equip || []).map(e => e.name + '×' + e.qty)]);
      }
      // по имени: два сохранения подряд могут получить одну метку времени, и порядок charList не определен
      return JSON.stringify(r.sort((a, b) => a[0].localeCompare(b[0])));
    }),
    '|',
    await p.textContent('#toast')
  );
  // «Раздать опыт» — во вкладке «Бой»
  await step('combat', () => p.click('[data-ttab="combat"]'));
  await step('xp', () => p.click('[data-txp]'));
  await step('xpn', () => p.fill('#xpN', '5'));
  await step('xpgo', () => p.click('#xpGo'));
  await p.waitForTimeout(500);
  console.log(
    'опыт:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const r = [];
      for (const c of l) {
        const f = await api.charLoad(c.id);
        r.push(f.data.total);
      }
      return r.join();
    }),
    '|',
    await p.textContent('#toast')
  );
  await step('token', () => p.click('[data-ttab="token"]'));
  await step('cmd', async () => {
    await p.fill('[data-tcmd]', '/r 2d6+3');
    await p.press('[data-tcmd]', 'Enter');
  });
  console.log('команда:', await p.textContent('#toast'));
  // правило движения
  await p.evaluate(() => {
    Table._dbg().sc.moveRule = 'none';
  });
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move(sx + 140, sy);
  await p.mouse.up();
  await p.waitForTimeout(300);
  console.log('движение остановлено:', (await p.evaluate(() => Table._dbg().sc.tokens[0].x)) === x, '|', await p.textContent('#toast'));
  await p.mouse.click(sx, sy, { button: 'right' });
  await p.waitForTimeout(300);
  await step('up', async () => {
    await p.click('.tb-hud [data-hud="more"]'); // этажи — в «Еще» кругового меню токена
    await p.click('.tb-hud [data-hmore="up"]');
  });
  console.log('токен на этаж выше:', await p.textContent('#toast'));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
