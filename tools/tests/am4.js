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
  for (const nm of ['Мечник', 'Кольчужник']) {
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
      const It = n => GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === n), type: 'item' });
      GURPS4.take(S, c, { raw: L.skills.find(e => e.name === 'Broadsword'), type: 'skill' });
      d.skills[0].points = nm === 'Мечник' ? 24 : 2;
      It('Broadsword');
      if (nm === 'Мечник') d.attrs.st = 6;
      else {
        It('Mail Shirt');
        d.attrs.ht = -3;
      }
      await api.charSave(c);
    }, nm);
  }
  console.log('свойства цели:', await p.evaluate(() => JSON.stringify(GURPS4.targetProps(state.char.data, 'torso'))));
  // листы: новые виды в списке шаблонов
  await step('lay', () => p.click('[data-tab="layout"]'));
  console.log(
    'виды листа:',
    await p.evaluate(() =>
      state.sys.templates
        .filter(t => /inv|short/.test(t.id))
        .map(t => t.name)
        .join(' | ')
    )
  );
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Мечник', 'Кольчужник']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Кольчужник' }));
  await p.waitForTimeout(400);
  const last = async () => await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 620));
  await step('feint', () => p.selectOption('[data-ttman="a"]', 'feint'));
  await step('atk', () => p.click('[data-tatk="0"]'));
  console.log('ФИНТ:', await last());
  await step('aoa2', () => p.selectOption('[data-ttman="a"]', 'aoa_double'));
  const n0 = await p.$$eval('.tb-alog li', x => x.length);
  await step('atk', () => p.click('[data-tatk="0"]'));
  await p.waitForTimeout(700);
  console.log('ДВОЙНАЯ: записей прибавилось', (await p.$$eval('.tb-alog li', x => x.length)) - n0);
  console.log(' ', await last());
  await step('thr', () => p.selectOption('[data-ttman="a"]', 'aoa_strong'));
  for (let k = 0; k < 3; k++) {
    await step('atk', () => p.click('[data-tatk="1"]'));
    await p.waitForTimeout(300);
  }
  console.log('ДРОБЯЩИЙ ПО КОЛЬЧУГЕ:', await last());
  console.log(
    'состояния цели:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const c = await api.charLoad(l.find(x => x.name === 'Кольчужник').id);
      return JSON.stringify([(c.data.conds || []).map(x => x.id), c.data.hpLost]);
    })
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
