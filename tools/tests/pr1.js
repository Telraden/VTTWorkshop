const { chromium } = require('playwright');
const O = __dirname + '/pr1/';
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
  for (const nm of ['Атакующий', 'Защитник']) {
    await step('home', () => p.click('#goHome'));
    await step('new', () => p.click('[data-pick="new"]'));
    await step('g', () => p.click('[data-sysgo="gurps4"]'));
    await p.waitForTimeout(1600);
    await p.evaluate(async nm => {
      const S = state.sys,
        E = Sys.eng(S),
        L = S.lib;
      for (const n of ['Broadsword', 'Medium Shield']) E.take(S, state.char, { raw: L.equipment.find(x => x.name === n), type: 'item' });
      for (const n of ['Broadsword', 'Shield']) E.take(S, state.char, { raw: L.skills.find(x => x.name === n), type: 'skill' });
      state.char.data.skills.forEach(s => (s.points = nm === 'Атакующий' ? 16 : 8));
      state.char.name = nm;
      await api.charSave(state.char);
    }, nm);
  }
  console.log(
    'def:',
    await p.evaluate(() => JSON.stringify(GURPS4.defOf(state.sys, state.char.data))),
    '| wound skull cut 8 dr2:',
    await p.evaluate(() => JSON.stringify(GURPS4.wound(8, 'cut', 2, 'skull', 10))),
    '| limb imp 12:',
    await p.evaluate(() => JSON.stringify(GURPS4.wound(12, 'imp', 0, 'limb', 10)))
  );
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Атакующий', 'Защитник']) await step('add', () => p.click(`[data-taddc] >> text=${n}`));
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(400);
  const pt = async (wx, wy) =>
    p.evaluate(
      ([wx, wy]) => {
        const { view } = Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
      },
      [wx, wy]
    );
  const a = await p.evaluate(() => {
    const t = Table._dbg().sc.tokens.find(t => t.name === 'Атакующий');
    return [t.x + 35, t.y + 35];
  });
  const [sx, sy] = await pt(...a);
  await p.mouse.click(sx, sy);
  await p.waitForTimeout(600);
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Защитник' }));
  await p.waitForTimeout(300);
  const seen = new Set();
  for (const d of ['auto', 'parry', 'block', 'dodge']) {
    await step('d', () => p.selectOption('[data-ttd]', d));
    for (let k = 0; k < 3; k++) {
      // каждая атака — как в новом ходу защитника: блок раз за ход и −4 за повторное парирование (B375–376) здесь не проверяются
      await p.evaluate(async () => {
        const { TS } = await import('./table-state.js');
        for (const t of TS.sc.tokens) if (t.mod) delete t.mod.turn;
        // и свежий защитник: раны с потерей сознания (новая автоматика) здесь тоже не проверяются
        for (const c of Object.values(TS.chars || {}))
          if (c && c.name === 'Защитник' && c.data) {
            c.data.hpLost = 0;
            c.data.fpLost = 0;
            c.data.conds = [];
          }
      });
      await step('atk', () => p.click('[data-tatk] >> nth=0'));
      await p.waitForTimeout(150);
      const l = await p.$eval('.tb-alog li', x => x.innerText);
      const m = l.match(/Защита цели \([^)]*\)[^.]*\./);
      if (m) seen.add(d + ': ' + m[0]);
    }
  }
  console.log([...seen].join('\n'));
  await step('loc', () => p.selectOption('[data-ttl]', 'skull'));
  await step('d', () => p.selectOption('[data-ttd]', 'none'));
  for (let k = 0; k < 3; k++) await step('atk', () => p.click('[data-tatk] >> nth=0'));
  console.log(await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(0, 330)));
  console.log(errs.join('\n'));
  await b.close();
})();
