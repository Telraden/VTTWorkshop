const { chromium } = require('playwright');
const O = __dirname + '/rc1/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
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
  for (const sys of ['gurps4', 'dnd2024', 'pf2e']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(1800);
    await step('quick', () => p.keyboard.press('Control+b'));
    await p.waitForTimeout(700);
    console.log(
      sys,
      'quick len:',
      await p.$eval('#quick', x => x.innerText.length),
      'btns:',
      await p.$$eval('#quick button', x => x.length)
    );
    if (sys !== 'gurps4') {
      await step('hp', () => p.click('#quick [data-qdhp="1"]'));
      await p.waitForTimeout(300);
      console.log('  hp lost:', await p.evaluate(() => state.char.data.hp.lost));
    }
    await step('quick', () =>
      p.evaluate(() => {
        const x = document.querySelector('#quick [data-qx]');
        x && x.click();
      })
    );
    if (sys === 'gurps4') {
      await p.evaluate(() => {
        window.ROLL_CONFIRM = true;
      });
      // персонаж считается созданным: лист новичка с незаконченным мастером закрыт (проверка правил создания)
      await p.evaluate(async () => {
        delete state.char.wiz;
        await api.charSave(state.char);
      });
      await step('sheet', () => p.click('[data-tab="sheet"]'));
      await p.waitForTimeout(400);
      await step('roll', () => p.click('#view [data-wroll] >> nth=0'));
      await p.waitForTimeout(300);
      console.log('  confirm:', (await p.textContent('#rcWin')).replace(/\s+/g, ' ').slice(0, 90));
      await step('mod', () => p.fill('#rcMod', '-2'));
      await step('go', () => p.click('#rcGo'));
      await p.waitForTimeout(300);
      console.log('  rolled:', await p.textContent('#dTotal'));
      await p.evaluate(() => {
        window.ROLL_CONFIRM = false;
      });
      await step('close', () => p.click('#dClose'));
    }
  }
  await step('home', () => p.click('#goHome'));
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(500);
  await p.evaluate(async () => {
    const db = Mass._db();
    const U = (n, ts, cls, sup, mob) => ({
      n,
      ts,
      sup: !!sup,
      cls,
      neu: [],
      tr: 0,
      wt: '1',
      mob: mob || 'Пешком',
      raise: 0,
      maint: 0,
      tl: 3,
      dbl: false,
      qty: 1,
      own: true,
    });
    db.armies = [
      {
        id: 'r',
        name: 'Осаждающие',
        skill: 12,
        units: [U('Пехота', 100, []), U('Артиллерия', 50, ['Арт'], true), U('Кавалерия', 60, ['Кав'])],
      },
      { id: 's', name: 'Гарнизон', skill: 12, units: [U('Пехота', 60, [])] },
    ];
    db.battle.a = 'r';
    db.battle.b = 's';
    await api.kvSet('mass', db);
  });
  await step('home', () => p.click('#goHome'));
  await step('mass', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]')));
  await p.waitForTimeout(500);
  const f = async () =>
    p.evaluate(() => {
      const b = Mass.basics(Mass._db().battle);
      return JSON.stringify({ a: b.sa.ts, b: b.sb.ts, supA: b.a.sup });
    });
  console.log('field:', await f());
  await step('kind', () => p.selectOption('[data-mb="kind"]', 'siege'));
  await p.waitForTimeout(300);
  console.log('siege:', await f());
  await step('sb', () => p.selectOption('[data-ms="b|st"]', 'atk'));
  await step('round', () => p.click('[data-mround]'));
  console.log('restricted:', await p.textContent('#toast'));
  await step('sb', () => p.selectOption('[data-ms="b|st"]', 'ddef'));
  await step('sa', () => p.selectOption('[data-ms="a|st"]', 'datk'));
  await step('round', () => p.click('[data-mround]'));
  console.log(await p.$eval('.ms-log', x => x.innerText.split('\n').filter(Boolean).slice(0, 2).join(' / ').slice(0, 200)));
  await step('kind', () => p.selectOption('[data-mb="kind"]', 'ocean'));
  await p.waitForTimeout(300);
  console.log('ocean:', await f());
  console.log(errs.join('\n'));
  await b.close();
})();
