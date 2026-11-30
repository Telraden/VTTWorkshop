const { chromium } = require('playwright');
const O = __dirname + '/av3/';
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
  await step('new', () => p.click('[data-pick="new"]'));
  await p.waitForTimeout(300);
  await p.screenshot({ path: O + 'pick.png' });
  await step('g', () => p.click('[data-sysgo="avpp"]'));
  await p.waitForTimeout(1800);
  await step('origin', () => p.click('.wz-s[data-step="name"]'));
  await step('race', () => p.click('[data-avrace="юный-дракон"]'));
  await p.waitForTimeout(400);
  console.log('dragon', await p.evaluate(() => GURPS4.calc(state.char.data).pts.spent));
  await step('opt', () => p.selectOption('[data-avopt]', '1'));
  await p.waitForTimeout(400);
  console.log('dragon green', await p.evaluate(() => GURPS4.calc(state.char.data).pts.spent + ' iq ' + GURPS4.calc(state.char.data).iq));
  await step('race', () => p.click('[data-avrace="эльф-крови"]'));
  await step('ctab', () => p.click('[data-wotab="class"]'));
  await step('cls', () => p.click('[data-avcls="маг"]'));
  await p.waitForTimeout(300);
  await step('set', () => p.selectOption('[data-avset]', '2'));
  await p.waitForTimeout(400);
  console.log(
    await p.evaluate(() =>
      JSON.stringify(
        state.char.data.spells.map(s => [s.name, s.difficulty, (s.college || []).join(), String(s.local_notes || '').slice(0, 60)])
      )
    )
  );
  await p.evaluate(async () => {
    const S = state.sys,
      c = state.char,
      d = c.data;
    const add = n => {
      const it = S.lib.equipment.find(x => x.name === n);
      const o = JSON.parse(JSON.stringify(it));
      o.qty = 1;
      o.equipped = true;
      d.equip.push(o);
    };
    ['Клеймор', 'Булава', 'Огненный жезл', 'Одноручный рассекатель чар'].forEach(add);
    await api.charSave(c);
  });
  console.log(
    await p.evaluate(() =>
      JSON.stringify(
        GURPS4.weapons(state.char.data)
          .map(w => [w.name || w.item, w.usage, w.level ?? w.lvl, w.skill || w.by, w.damage || w.dmg])
          .slice(0, 12)
      )
    )
  );
  console.log(
    await p.evaluate(() => {
      const L = state.sys.lib;
      return JSON.stringify({
        traitsS: L.traits.filter(t => t.src === 'S').length,
        skillsS: L.skills.filter(t => t.src === 'S').map(s => s.name + (s.tech ? '*' : '')),
        items: L.equipment.filter(e => e.src === 'S').length,
        tplN: state.sys.templates.length,
      });
    })
  );
  for (const s of ['traits', 'skills', 'spells', 'equip', 'done']) {
    await step('s ' + s, () => p.click(`[data-step="${s}"] >> nth=0`));
    await p.waitForTimeout(300);
  }
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  await p.waitForTimeout(600);
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
  for (const t of tabs) {
    await step('t ' + t, () => p.click(`.stabs >> text=${t}`));
  }
  await p.screenshot({ path: O + 'sheet.png', fullPage: true });
  console.log(errs.join('\n'));
  await b.close();
})();
