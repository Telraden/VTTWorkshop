const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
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
  for (const sys of ['dnd2024', 'pf2e']) {
    const N = ['Боец ' + sys, 'Средний ' + sys, 'Дальний ' + sys];
    for (const nm of N) {
      await step('home', () => p.click('#goHome'));
      await step('new', () => p.click('[data-pick="new"]'));
      await step('g', () => p.click(`[data-sysgo="${sys}"]`));
      await p.waitForTimeout(2200);
      await p.evaluate(async nm => {
        state.char.name = nm;
        await api.charSave(state.char);
      }, nm);
    }
    await step('home', () => p.click('#goHome'));
    await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
    await p.waitForTimeout(900);
    if (sys === 'pf2e') {
      await step('scenes', () => p.click('[data-ttab="scenes"]'));
      await step('snew', () => p.click('[data-tsnew]'));
      await p.waitForTimeout(400);
    }
    // панель «Добавить на сцену» закрывается щелчком мимо нее — открывается после новой сцены
    await step('left', () => p.click('[data-tui="left"]'));
    for (const n of N) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
    await step('left', () => p.click('[data-tui="left"]'));
    const pt = async (wx, wy) =>
      p.evaluate(
        ([wx, wy]) => {
          const { view } = Table._dbg(),
            r = document.querySelector('.tb-cv').getBoundingClientRect();
          return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
        },
        [wx, wy]
      );
    // токены теперь ставятся в середину вида россыпью; сценарию нужен ряд: боец — средний — дальний
    await p.evaluate(() => {
      const { sc } = Table._dbg(),
        [a, m, f] = sc.tokens;
      m.x = a.x + sc.grid.size;
      f.x = a.x + sc.grid.size * 2;
      m.y = f.y = a.y;
    });
    const toks = await p.evaluate(() => Table._dbg().sc.tokens.map(t => [t.name, t.x, t.y]));
    const [, x, y] = toks[0];
    const [sx, sy] = await pt(x + 35, y + 35);
    const sel = async () => {
      await p.mouse.click(sx, sy);
      await p.waitForTimeout(700);
      // щелчок только выбирает токен (0.047a): мини-лист с целью и атаками — кнопкой «Мини-лист» справа
      if ((await p.$('[data-tmini]')) && !(await p.$('.mns'))) (await p.click('[data-tmini]').catch(() => {}), await p.waitForTimeout(500));
      if (!(await p.$('[data-ttgt]'))) {
        await p.waitForTimeout(1200);
        await p.mouse.click(sx, sy);
        await p.waitForTimeout(500);
      }
    };
    const opt = async s => p.$eval(s, x => x.options[0].textContent).catch(() => '—');
    await sel();
    await step('tgt', () => p.selectOption('[data-ttgt]', { label: N[1] }));
    await p.waitForTimeout(400);
    console.log(sys, 'цель рядом, союзник за ней | укрытие:', await opt('[data-ttcov]'), '| фланг:', await opt('[data-ttflank]'));
    await step('atk', () => p.click('[data-tatk="0"]'));
    await p.waitForTimeout(400);
    console.log('  ', await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 200)).catch(() => 'нет записи'));
    await step('tgt2', () => p.selectOption('[data-ttgt]', { label: N[2] }));
    await p.waitForTimeout(400);
    console.log('  дальняя цель за средним | укрытие:', await opt('[data-ttcov]'), '| фланг:', await opt('[data-ttflank]'));
    await step('atk', () => p.click('[data-tatk="0"]'));
    await p.waitForTimeout(400);
    console.log('  ', await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 200)).catch(() => 'нет записи'));
    await p.evaluate(() => {
      const { sc } = Table._dbg(),
        g = sc.tokens[2];
      sc.walls.push({ x1: g.x - 10, y1: g.y - 300, x2: g.x - 10, y2: g.y + 25 });
    });
    await sel();
    console.log('  стена закрывает верх цели | укрытие:', await opt('[data-ttcov]'));
    await p.evaluate(() => {
      const { sc } = Table._dbg(),
        g = sc.tokens[2];
      sc.walls.push({ x1: g.x - 12, y1: g.y - 300, x2: g.x - 12, y2: g.y + 300 });
    });
    await sel();
    console.log('  стена целиком | укрытие:', await opt('[data-ttcov]'));
    await step('atk', () => p.click('[data-tatk="0"]'));
    await p.waitForTimeout(300);
    console.log('   ', (await p.textContent('#toast')).slice(0, 90));
    await step('man', () => p.selectOption('[data-ttcov]', 'none'));
    await step('atk', () => p.click('[data-tatk="0"]'));
    await p.waitForTimeout(400);
    console.log(
      '   вручную «нет»:',
      await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 140)).catch(() => 'нет записи')
    );
  }
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
