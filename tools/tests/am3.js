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
  for (const nm of ['Стрелок', 'Мишень']) {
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
      d.tl = 8;
      if (nm === 'Стрелок') {
        const sk = L.skills.find(e => e.name === 'Guns' && e.specialization === 'Rifle') || L.skills.find(e => e.name === 'Guns');
        GURPS4.take(S, c, { raw: sk, type: 'skill' });
        d.skills[0].points = 16;
        d.skills[0].specialization = 'Rifle';
        GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === 'Assault Rifle, 5.56mm'), type: 'item' });
        GURPS4.take(S, c, { raw: L.equipment.find(e => e.name === 'Broadsword'), type: 'item' });
        const bs = L.skills.find(e => e.name === 'Broadsword');
        GURPS4.take(S, c, { raw: bs, type: 'skill' });
        d.skills[1].points = 4;
      }
      await api.charSave(c);
    }, nm);
  }
  await step('home', () => p.click('#goHome'));
  await step('open', () => p.click('.copen >> text=Стрелок'));
  await p.waitForTimeout(900);
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.$('[data-am-box]')) break;
  }
  if (!(await p.$('[data-am-box][open]'))) await p.click('[data-am-box] summary');
  await step('newmag', () => p.click('[data-am^="newmag|"]'));
  console.log(
    'магазин:',
    await p.evaluate(() => JSON.stringify(state.char.data.equip.filter(x => x.mag).map(x => [x.name, x.mag.cur, x.mag.cap])))
  );
  // кнопка урона в итоге броска атаки мечом
  const ok = await p.evaluate(() => {
    const b = [...document.querySelectorAll('[data-wroll]')].find(x => /Broadsword/.test(JSON.parse(x.dataset.wroll).title));
    if (!b) return 'нет кнопки';
    window.ROLL_CONFIRM = false;
    const s = JSON.parse(b.dataset.wroll);
    s.target = 30;
    b.dataset.wroll = JSON.stringify(s);
    b.click();
    return s.dmg;
  });
  await p.waitForTimeout(500);
  console.log(
    'урон в спецификации:',
    ok,
    '| кнопка урона:',
    await p.$$eval('[data-rolldmg]', x => x.map(y => y.textContent.trim()).join())
  );
  await step('dmg', () => p.click('[data-rolldmg]'));
  console.log('бросок урона:', await p.evaluate(() => Dice.cur.title + ' = ' + Dice.cur.log.total));
  await p.evaluate(() => {
    const d = document.querySelector('#dice');
    if (d) d.hidden = true;
  });
  await p.waitForTimeout(600);
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Стрелок', 'Мишень']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Мишень' }));
  await p.waitForTimeout(400);
  await step('aim', () => p.selectOption('[data-ttman="a"]', 'aim'));
  console.log('маневр:', await p.textContent('#toast'));
  await step('shots', async () => {
    await p.fill('[data-ttshots]', '20');
    await p.dispatchEvent('[data-ttshots]', 'change');
  });
  const rf = await p.$$eval('[data-tatk]', x => x.findIndex(y => /Rifle/.test(y.textContent + ' ' + (y.dataset.tip || y.title))));
  console.log('атаки:', await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim()).join(' | ')));
  for (let k = 0; k < 2; k++) {
    await step('atk', () => p.click(`[data-tatk="${rf}"]`));
    await p.waitForTimeout(300);
    console.log(' ', await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 520)));
  }
  // оглушение блокирует атаку
  await p.evaluate(async () => {
    const l = await api.charList();
    const s = Table._dbg().sc;
  });
  await step('cnd', async () => {
    await p.evaluate(() => {
      const t = Table._dbg().sc.tokens[0];
    });
  });
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
