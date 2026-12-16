const { chromium } = require('playwright');
const O = __dirname + '/smoke/';
require('fs').mkdirSync(O, { recursive: true });
(async () => {
  const b = await chromium.launch();
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const p = await (await b.newContext({ viewport: vp })).newPage();
    const errs = [];
    const tag = vp.width;
    p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
    p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
    p.on('dialog', d => d.accept('Тест'));
    await p.goto('http://localhost:8765/index.html');
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.waitForTimeout(900);
    await p.evaluate(() => {
      window.print = () => {};
    });
    const step = async (name, fn) => {
      try {
        await fn();
        await p.waitForTimeout(250);
      } catch (e) {
        errs.push('STEP ' + name + ': ' + e.message.split('\n')[0]);
      }
    };
    // 17.12.2026: на узком экране (до 700 px) шапка одним рядом, не влезшие кнопки — в «⋯» (menu-row1.js):
    // кнопку, которой не видно, нажимаем через «⋯», как это сделал бы человек
    const tap = async sel => {
      const el = p.locator(sel).first();
      if (await el.isVisible()) return el.click();
      const lab = await el.evaluate(k =>
        k.classList.contains('mnu-ovh')
          ? (k.getAttribute('aria-label') || k.getAttribute('title') || k.textContent || '').trim().split('\n')[0]
          : null
      );
      if (lab == null) throw new Error('кнопки не видно и ее нет в «⋯»: ' + sel);
      await p.click('[data-mnuovf]');
      await p.locator('.mnu-bmenu [role=menuitem]', { hasText: lab }).first().click();
    };
    const shot = async n => p.screenshot({ path: O + tag + '_' + n + '.png' });
    // FoM2 char: all tabs, sheet subtabs, wizard steps
    await step('open', () => p.click('.copen'));
    for (const t of ['sheet', 'wizard', 'texts', 'layout', 'export']) {
      await step('tab ' + t, () => tap(`[data-tab="${t}"]`));
      await shot('fom_' + t);
    }
    await step('sheet', () => tap('[data-tab="sheet"]'));
    const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
    for (const t of tabs) {
      await step('sub ' + t, () => p.click(`.stabs >> text=${t}`));
    }
    await step('wizard', () => tap('[data-tab="wizard"]'));
    for (const s of ['name', 'aspects', 'sign', 'race', 'skills', 'stunts', 'gear', 'done']) {
      await step('wz ' + s, () => p.click(`[data-step="${s}"] >> nth=0`));
    }
    await step('choices', () => tap('[data-act="choices"]'));
    await step('esc', () => p.keyboard.press('Escape'));
    await step('grow', () => tap('[data-act="grow"]'));
    await step('esc2', () => p.keyboard.press('Escape'));
    await step('quick', () => p.keyboard.press('Control+b'));
    await shot('quick');
    await step('quick2', () => p.keyboard.press('Control+b'));
    await step('comp', () => p.keyboard.press('Control+q'));
    await step('compq', () => p.fill('.cp-q', 'огонь'));
    await step('esc3', () => p.keyboard.press('Escape'));
    await step('f1', () => p.keyboard.press('F1'));
    await step('esc4', () => p.keyboard.press('Escape'));
    await step('dice', () => tap('#trayBtn'));
    await shot('tray');
    await step('esc5', () => p.keyboard.press('Escape'));
    // home tools
    for (const g of ['table', 'lore', 'gurps']) {
      await step('home', () => p.click('#goHome'));
      await step('go ' + g, () =>
        p
          .click(`[data-mnuhsec="${g === 'lore' ? 'world' : g === 'table' ? 'play' : 'tools'}"]`)
          .then(() => (g === 'lore' ? null : p.click(`#mmhPane [data-go2="${g}"]`)))
      );
      await shot('v_' + g);
    }
    // 14.12.2026: «Системы и пакеты» — группа в настройках, «Настройки» на Home — только шестерня в шапке
    await step('home', () => p.click('#goHome'));
    await step('settings', () => tap('#setBtn'));
    await shot('settings');
    await step('go systems', () => p.click('[data-setg="systems"]').then(() => p.click('#sysSet [data-go="systems"]')));
    await shot('v_systems');
    // GURPS char
    await step('home', () => p.click('#goHome'));
    await step('newg', () => p.click('[data-pick="new"]'));
    await step('sysg', () => p.click('[data-sysgo="gurps4"]'));
    await p.waitForTimeout(1200);
    for (const s of ['name', 'attrs', 'traits', 'skills', 'spells', 'equip', 'done']) {
      await step('gwz ' + s, () => p.click(`[data-step="${s}"] >> nth=0`));
      await p.waitForTimeout(400);
    }
    await step('gsheet', () => tap('[data-tab="sheet"]'));
    const gt = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
    for (const t of gt) {
      await step('gsub ' + t, () => p.click(`.stabs >> text=${t}`));
    }
    for (const t of ['texts', 'layout', 'export']) {
      await step('gtab ' + t, () => tap(`[data-tab="${t}"]`));
      await shot('g_' + t);
    }
    await step('gquick', () => p.keyboard.press('Control+b'));
    await shot('gquick');
    await step('gquick2', () => p.keyboard.press('Control+b'));
    await step('gchoices', () => tap('[data-act="choices"]'));
    await shot('gchoices');
    await step('esc6', () => p.keyboard.press('Escape'));
    // builder both systems
    await step('home', () => p.click('#goHome'));
    await step('bld', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-pick="builder"]')));
    await step('bld2', () => p.click('[data-sysgo="fom2"]'));
    await p.waitForTimeout(600);
    await shot('bld_fom');
    await step('home', () => p.click('#goHome'));
    await step('bldg', () => p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-pick="builder"]')));
    await step('bldg2', () => p.click('[data-sysgo="gurps4"]'));
    await p.waitForTimeout(600);
    await step('theme', () => tap('#appTheme'));
    await step('home', () => p.click('#goHome'));
    await shot('home_light');
    console.log(tag, errs.length ? errs : 'OK');
    await p.close();
  }
  await b.close();
})();
