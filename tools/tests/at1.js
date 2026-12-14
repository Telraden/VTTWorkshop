const { chromium } = require('playwright');
const O = __dirname + '/at1/';
require('fs').mkdirSync(O, { recursive: true });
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
  for (const sys of ['gurps4', 'dnd2024', 'pf2e']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click(`[data-sysgo="${sys}"]`));
    await p.waitForTimeout(1800);
    await p.evaluate(async sys => {
      const S = state.sys,
        E = Sys.eng(S),
        L = S.lib.equipment;
      const it = L.find(x => /^(Broadsword|Longsword)$/.test(x.name));
      E.take(S, state.char, { raw: it, type: 'item' });
      if (sys === 'gurps4') {
        const sk = S.lib.skills.find(x => x.name === 'Broadsword');
        E.take(S, state.char, { raw: sk, type: 'skill' });
        state.char.data.skills[0].points = 8;
      }
      if (sys === 'pf2e') {
        state.char.data.equip.forEach(e => (e.worn = true));
      }
      state.char.name = 'Боец ' + sys;
      await api.charSave(state.char);
    }, sys);
  }
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Боец gurps4', 'Боец dnd2024', 'Боец pf2e']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
  await step('stat', () => p.click('button:has-text("Статист")'));
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const { sc } = Table._dbg();
    const st = sc.tokens.find(t => !t.charId);
    st.hp = { v: 40, max: 40 };
    st.ac = 5;
    st.def = '';
    st.dr = 1;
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
  const toks = await p.evaluate(() => Table._dbg().sc.tokens.map(t => [t.name, t.x, t.y, !!t.charId]));
  for (const [name, x, y, pc] of toks.filter(t => t[3])) {
    const [sx, sy] = await pt(x + 35, y + 35);
    await p.mouse.click(sx, sy);
    await p.waitForTimeout(700);
    // щелчок только выбирает токен (0.047a): мини-лист с целью и атаками — кнопкой «Мини-лист» справа
    if ((await p.$('[data-tmini]')) && !(await p.$('.mns'))) (await p.click('[data-tmini]').catch(() => {}), await p.waitForTimeout(500));
    if (!(await p.$('[data-ttgt]'))) {
      await p.waitForTimeout(1500);
      await p.mouse.click(sx, sy);
      await p.waitForTimeout(500);
    }
    await step('tgt ' + name, () => p.selectOption('[data-ttgt]', { label: 'Статист 1' }));
    await p.waitForTimeout(400);
    const n = await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim()).join(' | '));
    console.log(name, 'атаки:', n);
    for (let k = 0; k < 4; k++) {
      await step('atk', () => p.click('[data-tatk] >> nth=-1'));
      await p.waitForTimeout(250);
    }
    console.log(
      '  статист хиты:',
      await p.evaluate(() => Table._dbg().sc.tokens.find(t => !t.charId).hp.v),
      '|',
      await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(0, 260))
    );
  }
  if (await p.$('[data-tundo]')) {
    const h0 = await p.evaluate(() => Table._dbg().sc.tokens.find(t => !t.charId).hp.v);
    // с 0.043b у промаха PF2e тоже есть «Отменить» (возвращает действие); урон проверяем на попадании
    await step('undo', () => p.click('.tb-alog li:not(:has-text("промах")) [data-tundo] >> nth=0'));
    await p.waitForTimeout(300);
    console.log('undo:', h0, '->', await p.evaluate(() => Table._dbg().sc.tokens.find(t => !t.charId).hp.v));
  }
  // персонаж по персонажу: D&D бьет GURPS-бойца (урон на лист)
  await p.screenshot({ path: O + 'atk.png' });
  console.log(errs.join('\n'));
  await b.close();
})();
