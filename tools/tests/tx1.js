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
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    window.askText = async (t, d) => d || 'Тест';
  });
  const step = async (n, fn) => {
    try {
      p.setDefaultTimeout(4000);
      await fn();
      await p.waitForTimeout(350);
    } catch (e) {
      errs.push('STEP ' + n + ': ' + e.message.split('\n')[0]);
    }
  };
  // кампания с активной нитью
  const camp = await p.evaluate(async () => {
    await Lore.load();
    const B = Lore.newCampaign('Поход', 'fom2');
    B.chron = {
      threads: [
        {
          id: 'q1',
          title: 'Найти ключ',
          status: 'active',
          goals: [
            { t: 'Спросить трактирщика', done: false },
            { t: 'Открыть склеп', done: false },
          ],
          reward: '200 септимов',
        },
      ],
    };
    Lore.persist();
    return B.id;
  });
  for (const nm of ['Первый', 'Второй', 'Третий']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click('[data-sysgo="fom2"]'));
    await p.waitForTimeout(1500);
    await p.evaluate(
      async ([nm, camp]) => {
        const c = state.char;
        c.name = nm;
        c.campId = camp;
        c.data.main = ['Драка'];
        c.attacks = [{ id: 'a1', name: 'Клинок', skill: 'Драка', rating: 2 }];
        await api.charSave(c);
      },
      [nm, camp]
    );
  }
  await p.waitForTimeout(600);
  await step('home', () => p.click('#goHome'));
  await p.evaluate(c => {
    state.tableCamp = c;
  }, camp);
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  // при кампаниях стол с главной спрашивает кампанию (с 0.050b)
  if (await p.waitForSelector('.prep-pick', { timeout: 1500 }).catch(() => null))
    await step('camp pick', () => p.click(`.prep-pick [data-prep="${camp}"]`));
  await p.waitForTimeout(900);
  if (await p.$('[data-tcamp]')) await step('camp', () => p.selectOption('[data-tcamp]', camp).catch(() => {}));
  await step('left', () => p.click('[data-tui="left"]'));
  if (await p.$('[data-tcamp]')) {
    await p.selectOption('[data-tcamp]', camp).catch(() => {});
    await p.waitForTimeout(400);
    if (!(await p.$('[data-taddc]'))) await step('left', () => p.click('[data-tui="left"]'));
  }
  for (const n of ['Первый', 'Второй', 'Третий']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
  await step('left', () => p.click('[data-tui="left"]'));
  // активные нити кампании — во вкладке «Журналы» боковой панели
  await step('journal', () => p.click('[data-ttab="journal"]'));
  await p.waitForTimeout(300);
  console.log('нити:', await p.$$eval('.tb-q', x => x.map(y => y.innerText.replace(/\n+/g, ' / ')).join(' || ')));
  if (await p.$('[data-tqg]')) {
    await step('qopen', () => p.click('summary:has-text("Активные нити")'));
    await step('goal', () => p.check('[data-tqg="q1|0"]'));
    await p.waitForTimeout(500);
    console.log(
      'цель отмечена:',
      await p.evaluate(
        c =>
          Lore.book(c)
            .chron.threads[0].goals.map(g => g.done)
            .join(),
        camp
      )
    );
  }
  const pt = async (wx, wy) =>
    p.evaluate(
      ([wx, wy]) => {
        const { view } = Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
      },
      [wx, wy]
    );
  await p.evaluate(() => {
    const s = Table._dbg().sc;
    s.tokens[1].x += 420;
    s.tokens[2].y += 350;
  });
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Второй' }));
  await step('vs', () => p.click('[data-tvs]'));
  await step('vsgo', () => p.click('[data-vsgo]'));
  console.log('встречный:', (await p.$eval('[data-vsout]', x => x.innerText)).replace(/\n+/g, ' / '));
  await p.evaluate(() => {
    const m = document.querySelector('#mdl');
    m && m.remove();
  });
  await step('atk', () => p.click('[data-tatk] >> nth=0'));
  await p.waitForTimeout(900);
  await p.mouse.click(sx, sy, { button: 'right' });
  await p.waitForTimeout(400);
  await step('party', async () => {
    await p.click('.tb-hud [data-hud="more"]'); // редкие действия кругового меню токена — в «Еще»
    await p.click('.tb-hud [data-hmore="party"]');
  });
  console.log(
    'партия:',
    JSON.stringify(toks.map(t => t.slice(1))),
    '->',
    await p.evaluate(() => JSON.stringify(Table._dbg().sc.tokens.map(t => [t.x, t.y]))),
    '|',
    await p.textContent('#toast')
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
