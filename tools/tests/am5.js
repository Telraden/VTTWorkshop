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
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(2200);
  await p.evaluate(async () => {
    const c = state.char,
      S = state.sys,
      L = S.lib,
      d = c.data;
    c.name = 'Боец';
    d.attrs.st = 8;
    d.attrs.dx = 4;
    const sk = (n, sp, pts) => {
      const x = L.skills.find(e => e.name === n && (!sp || e.specialization === sp)) || L.skills.find(e => e.name === n);
      GURPS4.take(S, c, { raw: x, type: 'skill' });
      const k = d.skills[d.skills.length - 1];
      k.points = pts;
      if (sp) k.specialization = sp;
    };
    sk('Guns', 'Pistol', 8);
    sk('Throwing', null, 8);
    sk('Brawling', null, 8);
    sk('Broadsword', null, 8);
    ['Auto Shotgun, 12G', 'Hand Grenade, Concussion', 'Broadsword'].forEach(n =>
      GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === n), type: 'item' })
    );
    await api.charSave(c);
    window.__sl = GURPS4.strikeList(S, d, c).map(a => [a.name, a.hit, a.dmg, a.type, a.mul, a.pellets, a.ex, a.rof, a.halfD]);
  });
  console.log('удары:', await p.evaluate(() => JSON.stringify(window.__sl)));
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  await step('add', () => p.click('[data-taddc] >> text=Боец'));
  for (let k = 0; k < 3; k++) await step('stat', () => p.click('button:has-text("Статист")'));
  await step('left', () => p.click('[data-tui="left"]'));
  // расстановка: цель в 3 клетках, сосед цели в 1 клетке от нее, третий далеко
  await p.evaluate(() => {
    const s = Table._dbg().sc,
      c = 70;
    const [a, g, n, f] = s.tokens;
    g.x = a.x + c * 3;
    g.y = a.y;
    n.x = g.x + c;
    n.y = g.y;
    f.x = a.x;
    f.y = a.y + c * 9;
    [g, n, f].forEach((q, i) => {
      q.hp = { v: 40, max: 40 };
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
  const idx = async re =>
    p.$$eval('[data-tatk]', (x, re) => x.findIndex(y => new RegExp(re).test(y.textContent + ' ' + (y.dataset.tip || y.title))), re);
  const last = async (n = 1) =>
    await p.$$eval(
      '.tb-alog li',
      (x, n) =>
        x
          .slice(0, n)
          .map(y => y.innerText.replace(/\n+/g, ' / ').slice(8, 430))
          .join('\n   '),
      n
    );
  const hp = async () =>
    p.evaluate(() =>
      JSON.stringify(
        Table._dbg()
          .sc.tokens.slice(1)
          .map(t => [t.name, t.hp.v, Math.round(t.x)])
      )
    );
  await step('shots', async () => {
    await p.fill('[data-ttshots]', '3');
    await p.dispatchEvent('[data-ttshots]', 'change');
  });
  await step('sg', async () => p.click(`[data-tatk="${await idx('Shotgun')}"]`));
  console.log('ДРОБЬ:', await last());
  await step('gr', async () => p.click(`[data-tatk="${await idx('Grenade')}"]`));
  await p.waitForTimeout(600);
  console.log('ГРАНАТА:', await last(2));
  console.log(' хиты и x:', await hp());
  await step('sw', () => p.selectOption('[data-ttman="a"]', 'aoa_strong'));
  for (let k = 0; k < 3; k++) {
    await step('thr', async () => p.click(`[data-tatk="${await idx('Thrust')}"]`));
  }
  console.log('ОТБРАСЫВАНИЕ:', await last());
  console.log(' хиты и x:', await hp());
  await step('sup', () => p.selectOption('[data-ttman="a"]', 'aoa_supp'));
  const n0 = await p.$$eval('.tb-alog li', x => x.length);
  // сколько ярдов отбросило цель, решают кости; для зоны подавления место задается явно:
  // цель в двух клетках за соседом — в ярд от цели не попадает никто, запись одна
  await p.evaluate(() => {
    const sc = Table._dbg().sc;
    sc.atkLog = [];
    sc.tokens[1].x = sc.tokens[2].x + sc.grid.size * 2;
  });
  await step('supf', async () => p.click(`[data-tatk="${await idx('Shotgun')}"]`));
  await p.waitForTimeout(800);
  console.log(
    'ПОДАВЛЕНИЕ: записей',
    await p.$$eval('.tb-alog li', x => x.length),
    '| цели:',
    await p.$$eval('.tb-alog li small', x =>
      x
        .map(y => y.textContent.split('→')[1])
        .filter(Boolean)
        .join(',')
    )
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
