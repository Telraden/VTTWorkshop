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
  for (const nm of ['Нападающий', 'Защитник']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click('[data-sysgo="fom2"]'));
    await p.waitForTimeout(1500);
    await p.evaluate(async nm => {
      const c = state.char;
      c.name = nm;
      c.data.main = ['Драка'];
      c.attacks = [{ id: 'a1', name: 'Длинный клинок', skill: 'Драка', rating: 2, bonus: 0 }];
      await api.charSave(c);
    }, nm);
  }
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Нападающий', 'Защитник']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
  await step('stat', () => p.click('button:has-text("Статист")'));
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(500);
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Защитник' }));
  await p.waitForTimeout(500);
  console.log(
    'поля:',
    await p.$$eval('.tb-menu label.f, .tb-tgt > div label.f', x => x.map(y => y.firstChild.textContent).join(' | ')),
    '| атаки:',
    await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim()).join(' | '))
  );
  // остальные поля токена — в окне «Настройки токена»
  console.log('поля, окно настроек:', await require('./tok-ui').cfgFields(p));
  console.log('защита по умолчанию:', await p.$eval('[data-ttfd]', s => s.value));
  await step('def', () => p.selectOption('[data-ttfd]', 'Драка'));
  await p.evaluate(async () => {
    const c = Object.values(Table._dbg().chars).find(x => x.name === 'Защитник');
    c.items = (c.items || []).concat([{ id: 'arm1', cat: 'Доспехи', name: 'Кольчуга', rating: 2 }]);
    c.data.fate = 2;
    await api.charSave(c);
  });
  const last = async () => p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 520));
  const st = async () =>
    p.evaluate(async () => {
      const l = await api.charList();
      const c = await api.charLoad(l.find(x => x.name === 'Защитник').id);
      return JSON.stringify([c.data.tracks.phys, c.data.tracks.armorP, c.data.fate]);
    });
  await step('atk', () => p.click('[data-tatk] >> nth=0'));
  await p.waitForTimeout(300);
  console.log('атака:', await last());
  console.log(' цель [стресс, броня, жетоны]:', await st());
  for (const k of ['armR', 'armD', 'armD', 'ginv', 'ainv']) {
    await step(k, () => p.click(`[data-tfadj$="|${k}"]`));
    await p.waitForTimeout(300);
    console.log(k, '→', (await p.textContent('#toast')).slice(0, 60), '|', (await last()).split(' / ').slice(2).join(' / ').slice(0, 300));
    console.log(' цель:', await st());
  }
  await step('undo', () => p.click('[data-tundo] >> nth=0'));
  await p.waitForTimeout(300);
  console.log('после отмены:', await st());
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
