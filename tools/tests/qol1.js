const { chromium } = require('playwright');
require('./oldview');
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
  for (const nm of ['Лучник', 'Латник']) {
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
          if (x) GURPS4.take(S, c, { raw: x, type: 'item' });
          return !!x;
        },
        Sk = (n, pts) => {
          const x = L.skills.find(e => e.name === n);
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          d.skills[d.skills.length - 1].points = pts;
        };
      if (nm === 'Лучник') {
        Sk('Bow', 8);
        Sk('Broadsword', 4);
        window.__ok = [It('Longbow'), It('Broadsword'), It('Hip Quiver')];
        d.equip.push({ id: 'q2', name: 'Запасной колчан', qty: 1, weight: '1 lb', value: 0, equipped: true });
      } else {
        Sk('Broadsword', 8);
        window.__ok = [It('Mail Shirt'), It('Pot-Helm'), It('Broadsword')];
      }
      await api.charSave(c);
    }, nm);
    console.log(nm, await p.evaluate(() => JSON.stringify(window.__ok)));
  }
  // лист лучника: сделать колчаны магазинами, привязать, зарядить, выстрел, переложить
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  console.log(
    'СП латника:',
    await p.evaluate(() => JSON.stringify(GURPS4.calc(state.char.data).dr)),
    '| от дробящего торс:',
    await p.evaluate(() => GURPS4.drAt(state.char.data, 'torso', 'cr'))
  );
  await step('home', () => p.click('#goHome'));
  await step('open', () => p.click('.copen >> text=Лучник'));
  await p.waitForTimeout(900);
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.dataset.ptab));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await p.waitForTimeout(200);
    if (await p.$('[data-am-box]')) break;
  }
  const open = async () => {
    if (!(await p.$('[data-am-box][open]'))) await p.click('[data-am-box] summary').catch(() => {});
    await p.waitForTimeout(200);
  };
  await open();
  await step('mk1', async () => {
    await p.selectOption('#amNewI', {
      label: await p.$$eval('#amNewI option', O => O.map(o => o.label).find(t => /колчан/i.test(t) && !/Запасной/.test(t))),
    });
    await p.fill('#amNewC', '20');
    await p.click('[data-am="mk|"]');
  });
  await open();
  await step('mk2', async () => {
    await p.selectOption('#amNewI', { label: 'Запасной колчан' });
    await p.fill('#amNewC', '20');
    await p.click('[data-am="mk|"]');
  });
  await open();
  await step('load', () => p.click('[data-am^="load|"]'));
  await open();
  console.log('после зарядки:', await p.$eval('.am-in', x => x.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  await step('n', () => p.fill('[data-am-n]', '3'));
  await step('shot', () => p.click('[data-am^="shot|"]'));
  console.log('выстрел:', await p.textContent('#toast'));
  await open();
  await step('mv', async () => {
    await p.fill('#amMvN', '5');
    await p.selectOption('#amMvA', { index: 1 });
    await p.selectOption('#amMvB', { index: 0 });
    await p.click('[data-am="move|"]');
  });
  console.log(
    'переложить:',
    await p.textContent('#toast'),
    '|',
    await p.evaluate(() => JSON.stringify(state.char.data.equip.filter(x => x.mag).map(x => [x.name, x.mag.cur, x.mag.cap])))
  );
  await p.waitForTimeout(700);
  // стол: выстрел по латнику с маневрами
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Лучник', 'Латник']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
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
  await step('tgt', () => p.selectOption('[data-ttgt]', { label: 'Латник' }));
  await p.waitForTimeout(400);
  console.log(
    'атаки:',
    await p.$$eval('[data-tatk]', x => x.map(y => y.textContent.trim()).join(' | ')),
    '| поля:',
    await p.$$eval('.tb-menu label.f, .tb-tgt > div label.f', x => x.map(y => y.firstChild.textContent).join(' | '))
  );
  // остальные поля токена — в окне «Настройки токена»
  console.log('поля, окно настроек:', await require('./tok-ui').cfgFields(p));
  await step('shots', async () => {
    await p.fill('[data-ttshots]', '2');
    await p.dispatchEvent('[data-ttshots]', 'change');
  });
  await step('man', () => p.selectOption('[data-ttman="a"]', 'aoa_det'));
  await step('mang', () => p.selectOption('[data-ttman="g"]', 'aoa_strong'));
  const bow = await p.$$eval('[data-tatk]', x => x.findIndex(y => /Longbow/.test(y.textContent + ' ' + (y.dataset.tip || y.title))));
  for (let k = 0; k < 3; k++) {
    await step('atk', () => p.click(`[data-tatk="${bow}"]`));
    await p.waitForTimeout(300);
    console.log(' ', await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 400)));
  }
  console.log(
    'магазин после 3 атак по 2:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const c = await api.charLoad(l.find(x => x.name === 'Лучник').id);
      return JSON.stringify(c.data.equip.filter(x => x.mag).map(x => [x.name, x.mag.cur]));
    })
  );
  console.log(
    'у стола:',
    await p.$$eval('.tb-ammo', x => x.map(y => y.innerText.replace(/\s+/g, ' ')).join(' ; ')),
    '| редкие поля свернуты:',
    await p.$eval('.tb-rare', x => !x.open),
    '| видимых полей:',
    await p.$$eval('.tb-menu label.f, .tb-tgt > div label.f', x => x.filter(y => y.offsetParent).length)
  );
  await step('swap', () => p.click('[data-tmag]'));
  await p.waitForTimeout(400);
  console.log(
    'смена:',
    await p.textContent('#toast'),
    '|',
    await p.$$eval('.tb-ammo', x => x.map(y => y.innerText.replace(/\s+/g, ' ')).join(' ; '))
  );
  await step('undo', () => p.click('[data-tundo] >> nth=0'));
  await p.waitForTimeout(400);
  console.log(
    'после отмены:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const c = await api.charLoad(l.find(x => x.name === 'Лучник').id);
      return JSON.stringify(c.data.equip.filter(x => x.mag).map(x => [x.name, x.mag.cur]));
    })
  );
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
