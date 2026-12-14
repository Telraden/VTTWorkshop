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
  for (const nm of ['Гренадер', 'Цель', 'Сосед']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click('[data-sysgo="gurps4"]'));
    await p.waitForTimeout(2200);
    await p.evaluate(async nm => {
      const c = state.char,
        S = state.sys,
        L = S.lib,
        d = c.data;
      c.name = nm;
      const It = n => {
          const x = L.equipment.find(e => e.name === n);
          GURPS4.take(S, c, { raw: x, type: 'item' });
        },
        Sk = (n, pts) => {
          const x = L.skills.find(e => e.name === n);
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          d.skills[d.skills.length - 1].points = pts;
        };
      if (nm === 'Гренадер') {
        Sk('Throwing', 24);
        Sk('Axe/Mace', 24);
        It('Hand Grenade, Fragmentation');
        It('Mace');
        d.attrs.st = 6;
      }
      await api.charSave(c);
    }, nm);
  }
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Гренадер', 'Цель', 'Сосед']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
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
  // токены теперь ставятся в середину вида россыпью; сценарию нужен ряд: Гренадер — Цель — Сосед
  await p.evaluate(() => {
    const { sc } = Table._dbg(),
      [a, g, n] = sc.tokens;
    g.x = a.x + sc.grid.size;
    n.x = a.x + sc.grid.size * 2;
    g.y = n.y = a.y;
    Table.draw && Table.draw();
  });
  const toks = await p.evaluate(() => Table._dbg().sc.tokens.map(t => [t.name, t.x, t.y, t.size]));
  console.log(JSON.stringify(toks), await p.evaluate(() => JSON.stringify(Table._dbg().sc.grid)));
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Цель' }));
  await p.waitForTimeout(400);
  console.log(
    'атаки:',
    await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim() + ' [' + (y.dataset.tip || y.title) + ']').join(' | '))
  );
  const idx = async re =>
    p.$$eval('[data-tatk]', (x, s) => x.findIndex(y => new RegExp(s).test(y.textContent + ' ' + (y.dataset.tip || y.title))), re);
  await step('mang', () => p.selectOption('[data-ttman="g"]', 'aoa_strong'));
  let i = await idx('Grenade');
  for (let k = 0; k < 4; k++) {
    await step('atk', () => p.click(`[data-tatk="${i}"]`));
    await p.waitForTimeout(400);
    const li = await p.$$eval('.tb-alog li', x => x.slice(0, 2).map(y => y.innerText.replace(/\n+/g, ' / ').slice(8, 420)));
    if (/Взрыв/.test(li[0])) {
      console.log('ВЗРЫВ:', li[0]);
      console.log('АТАКА:', li[1].slice(0, 300));
      break;
    } else console.log('без взрыва:', li[0].slice(0, 120));
    await p.evaluate(() => {
      Table._dbg().sc.tokens[1].man = 'aoa_strong';
    });
  }
  await step('undo', () => p.click('[data-tundo] >> nth=0'));
  // разброс: цель уклоняется или промах
  await p.evaluate(() => {
    const sc = Table._dbg().sc;
    sc.tokens[1].man = '';
    sc.tokens[1].x += sc.grid.size * 6;
  });
  await p.mouse.click(sx, sy);
  await p.waitForTimeout(500);
  i = await idx('Grenade');
  for (let k = 0; k < 10; k++) {
    await step('atk', () => p.click(`[data-tatk="${i}"]`));
    await p.waitForTimeout(350);
    const li = await p.$$eval('.tb-alog li', x => x.slice(0, 2).map(y => y.innerText.replace(/\n+/g, ' / ').slice(8, 520)));
    if (/Разброс/.test(li[0])) {
      console.log('РАЗБРОС:', li[0]);
      console.log('  АТАКА:', li[1].slice(0, 230));
      const pos0 = await p.evaluate(() => JSON.stringify(Table._dbg().sc.tokens.map(t => [t.name, Math.round(t.x), Math.round(t.y)])));
      await step('undo', () => p.click('[data-tundo] >> nth=0'));
      console.log(
        '  позиции до и после отмены:',
        pos0,
        await p.evaluate(() => JSON.stringify(Table._dbg().sc.tokens.map(t => [t.name, Math.round(t.x), Math.round(t.y)])))
      );
      break;
    }
  }
  await p.evaluate(() => {
    const sc = Table._dbg().sc;
    sc.tokens[1].x -= sc.grid.size * 6;
  });
  await p.mouse.click(sx, sy);
  await p.waitForTimeout(500);
  // столкновение: стена сразу за целью, удар булавой
  await p.evaluate(() => {
    const { sc } = Table._dbg(),
      g = sc.tokens[1],
      a = sc.tokens[0];
    const dir = Math.sign(g.x - a.x) || 1;
    const wx = dir > 0 ? g.x + g.size * sc.grid.size + sc.grid.size * 0.05 : g.x - sc.grid.size * 0.05;
    sc.walls.push({ x1: wx, y1: g.y - 400, x2: wx, y2: g.y + 400 });
  });
  await p.evaluate(() => {
    document.querySelector('.tb-rare').open = true;
  });
  await step('cov', () => p.selectOption('[data-ttgcov]', 'through'));
  await step('covdr', async () => {
    await p.fill('[data-ttgcovdr]', '3');
    await p.dispatchEvent('[data-ttgcovdr]', 'change');
  });
  i = await idx('Mace');
  for (let k = 0; k < 6; k++) {
    await p.evaluate(() => {
      Table._dbg().sc.tokens[1].man = 'aoa_strong';
    });
    await step('atk', () => p.click(`[data-tatk="${i}"]`));
    await p.waitForTimeout(400);
    const li = await p.$eval('.tb-alog li', y => y.innerText.replace(/\n+/g, ' / ').slice(8, 620));
    if (/Отбрасывание/.test(li)) {
      console.log('БУЛАВА:', li);
      break;
    }
  }
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
