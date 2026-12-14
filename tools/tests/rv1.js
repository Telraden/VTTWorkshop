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
  // 1. новые виды листа открываются во всех системах
  for (const sys of ['gurps4', 'dnd2024', 'pf2e', 'fom2', 'avpp']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(2000);
    const r = [];
    for (const k of ['inv', 'short']) {
      const id = await p.evaluate(k => {
        const t = state.sys.templates.find(t => new RegExp('-' + k + '$').test(t.id));
        if (!t) return null;
        state.char.tpl.screen = JSON.parse(JSON.stringify(t));
        return t.id;
      }, k);
      await step('wiz', () => p.click('[data-tab="wizard"]'));
      // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
      await p.evaluate(async () => {
        delete state.char.wiz;
        await api.charSave(state.char);
      });
      await step('sheet', () => p.click('[data-tab="sheet"]'));
      await p.waitForTimeout(300);
      r.push(id + ':' + (await p.evaluate(() => document.querySelectorAll('#view section.blk, #view .blk').length)));
    }
    console.log(sys, r.join(' '));
  }
  // 2. стол GURPS: порядок хода, оглушение, предупреждения, подавление по двум целям
  await step('home', () => p.click('#goHome'));
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(2200);
  await p.evaluate(async () => {
    const c = state.char,
      S = state.sys,
      L = S.lib,
      d = c.data;
    c.name = 'Стрелок';
    const x = L.skills.find(e => e.name === 'Guns');
    GURPS4.take(S, c, { raw: x, type: 'skill' });
    d.skills[0].points = 16;
    d.skills[0].specialization = 'Rifle';
    GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === 'Assault Rifle, 5.56mm'), type: 'item' });
    await api.charSave(c);
  });
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  await step('add', () => p.click('[data-taddc] >> text=Стрелок'));
  for (let k = 0; k < 2; k++) await step('stat', () => p.click('button:has-text("Статист")'));
  await step('left', () => p.click('[data-tui="left"]'));
  await p.evaluate(() => {
    const s = Table._dbg().sc,
      c = 70;
    const [a, g, n] = s.tokens;
    g.x = a.x + c * 6;
    g.y = a.y;
    n.x = g.x;
    n.y = g.y + c;
    [g, n].forEach((q, i) => {
      q.hp = { v: 60, max: 60 };
      q.dr = 0;
      q.def = '';
      q.name = 'Ст' + (i + 1);
    });
    s.grid.unit = 1;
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
  // щелчок только выбирает токен (0.047a): мини-лист с целью и атаками — кнопкой «Мини-лист» справа
  if ((await p.$('[data-tmini]')) && !(await p.$('.mns'))) (await p.click('[data-tmini]').catch(() => {}), await p.waitForTimeout(500));
  if (!(await p.$('[data-ttgt]'))) {
    await p.waitForTimeout(1500);
    await p.mouse.click(sx, sy);
    await p.waitForTimeout(500);
  }
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Ст1' }));
  await p.waitForTimeout(400);
  await step('shots', async () => {
    await p.fill('[data-ttshots]', '12');
    await p.dispatchEvent('[data-ttshots]', 'change');
  });
  await step('sup', () => p.selectOption('[data-ttman="a"]', 'aoa_supp'));
  await step('f', () => p.click('[data-tatk="0"]'));
  await p.waitForTimeout(900);
  console.log(
    'ПОДАВЛЕНИЕ цели:',
    await p.$$eval('.tb-alog li small', x =>
      x
        .map(y => (y.textContent.split('→')[1] || '').trim())
        .filter(Boolean)
        .join(',')
    ),
    '|',
    await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 200))
  );
  await step('aim', () => p.selectOption('[data-ttman="a"]', 'aim'));
  await step('f2', () => p.click('[data-tatk="0"]'));
  console.log('ПРЕДУПРЕЖДЕНИЕ видел тост (последний):', await p.textContent('#toast'));
  // движение сверх маневра
  // «Начать бой» — во вкладке «Бой» боковой панели; маневр — снова во вкладке токена
  await step('combat', () => p.click('[data-ttab="combat"]'));
  await step('cs', () => p.click('[data-tcstart]'));
  await step('token', () => p.click('[data-ttab="token"]'));
  await p.waitForTimeout(300);
  await step('man', () => p.selectOption('[data-ttman="a"]', 'aim'));
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  // ровно пять клеток вниз: масштаб вида зависит от размера холста
  const cell5 = await p.evaluate(() => Table._dbg().sc.grid.size * 5 * Table._dbg().view.s);
  await p.mouse.move(sx, sy + cell5, { steps: 4 });
  await p.mouse.up();
  await p.waitForTimeout(400);
  console.log('ДВИЖЕНИЕ:', await p.textContent('#toast'));
  // порядок хода
  const before = await p.evaluate(() => JSON.stringify(Table._dbg().sc.combat.list.map(c => c.init)));
  await step('combat', () => p.click('[data-ttab="combat"]'));
  await step('ini', () => p.click('[data-tcroll] >> nth=0'));
  console.log(
    'ИНИЦИАТИВА:',
    before,
    '->',
    await p.evaluate(() => JSON.stringify(Table._dbg().sc.combat.list.map(c => c.init))),
    '|',
    await p.textContent('#toast')
  );
  // оглушение
  await p.evaluate(async () => {
    const l = await api.charList();
  });
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
