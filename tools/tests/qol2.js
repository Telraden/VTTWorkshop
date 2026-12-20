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
  for (const nm of ['Стрелок', 'Латник']) {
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
          return d.equip[d.equip.length - 1];
        },
        Sk = (n, sp, pts) => {
          const x = L.skills.find(e => e.name === n && (!sp || e.specialization === sp));
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          d.skills[d.skills.length - 1].points = pts;
        };
      if (nm === 'Стрелок') {
        Sk('Guns', 'Pistol', 16);
        {
          const x = L.skills.find(e => e.name === 'Fast-Draw');
          GURPS4.take(S, c, { raw: x, type: 'skill' });
          const k = d.skills[d.skills.length - 1];
          k.points = 40;
          k.specialization = 'Ammo';
        }
        Sk('Bow', null, 16);
        const w = It('Auto Pistol, .40'),
          bw = It('Longbow');
        const id = w.uid || w.id,
          bid = bw.uid || bw.id;
        d.equip.push(
          { id: 'm1', name: 'Магазин 1', qty: 1, weight: '0 lb', value: 0, equipped: true, mag: { cap: 15, cur: 2, wpn: id } },
          {
            id: 'm2',
            name: 'Магазин HP',
            qty: 1,
            weight: '0 lb',
            value: 0,
            equipped: true,
            mag: { cap: 15, cur: 15, wpn: id, kind: 'hp' },
          },
          {
            id: 'q1',
            name: 'Колчан',
            qty: 1,
            weight: '0 lb',
            value: 0,
            equipped: true,
            mag: { cap: 20, cur: 20, wpn: bid, kind: 'bodkin' },
          }
        );
        w.loaded = 'm1';
        bw.loaded = 'q1';
      } else It('Mail Shirt');
      await api.charSave(c);
    }, nm);
  }
  // лист: колонка «Тип» и запрет смешивания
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
  if (!(await p.$('[data-am-box][open]'))) await p.click('[data-am-box] summary').catch(() => {});
  await p.waitForTimeout(200);
  console.log('лист:', await p.$$eval('.am-in', x => x.map(y => y.innerText.replace(/\s+/g, ' ').slice(0, 110)).join(' || ')));
  console.log(
    'типы в списке:',
    await p.$$eval('[data-am-f$="|kind"] >> nth=0 >> option', o => o.map(x => x.textContent).join(', ')).catch(e => '?')
  );
  await step('mv', async () => {
    await p.fill('#amMvN', '3');
    await p.selectOption('#amMvA', 'm2');
    await p.selectOption('#amMvB', 'm1');
    await p.click('[data-am="move|"]');
  });
  console.log('переложить HP в обычные:', await p.textContent('#toast'));
  await p.waitForTimeout(600);
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  for (const n of ['Стрелок', 'Латник']) await step('add ' + n, () => p.click(`[data-taddc] >> text=${n}`));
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
  await p.evaluate(() => {
    const sc = Table._dbg().sc;
    sc.combat.on = true;
    sc.combat.round = 1;
  });
  const am = async () => p.$$eval('.tb-ammo', x => x.map(y => y.innerText.replace(/\s+/g, ' ')).join(' ; '));
  const idx = async re =>
    p.$$eval('[data-tatk]', (x, s) => x.findIndex(y => new RegExp(s).test(y.textContent + ' ' + (y.dataset.tip || y.title))), re);
  const atk = async re => {
    const i = await idx(re);
    await step('atk', () => p.click(`[data-tatk="${i}"]`));
    await p.waitForTimeout(350);
    return (
      (await p.textContent('#toast')).slice(0, 120) +
      ' || ' +
      (await p.$eval('.tb-alog li', x => x.innerText.replace(/\n+/g, ' / ').slice(8, 330)).catch(() => ''))
    );
  };
  const tick = async () => {
    await p.evaluate(() => {});
    // «Раунд» — во вкладке «Бой» боковой панели; после него назад к вкладке токена
    await step('combat', () => p.click('[data-ttab="combat"]'));
    await step('round', () => p.click('[data-tcround]'));
    await step('token', () => p.click('[data-ttab="token"]'));
    await p.waitForTimeout(400);
  };
  console.log('до:', await am());
  console.log('выстрел обычными:', await atk('Pistol'));
  await step('swap', () => p.click('[data-tmag] >> nth=0'));
  console.log(
    'смена в бою:',
    await p.textContent('#toast'),
    '|',
    await am(),
    '| маневр:',
    await p.evaluate(() => Table._dbg().sc.tokens[0].man)
  );
  console.log('атака во время перезарядки:', (await atk('Pistol')).slice(0, 90));
  await tick();
  console.log('раунд 2:', await am(), '| маневр', await p.evaluate(() => Table._dbg().sc.tokens[0].man));
  await tick();
  await p.waitForTimeout(500);
  console.log('раунд 3:', await am(), '|', await p.textContent('#toast'));
  await tick();
  console.log('выстрел HP:', await atk('Pistol'));
  console.log('лук 1:', await atk('Longbow'));
  console.log('лук сразу снова:', (await atk('Longbow')).slice(0, 80));
  console.log(await am());
  await tick();
  await tick();
  await p.waitForTimeout(400);
  console.log('через 2 раунда:', await am());
  await tick();
  console.log('лук 2:', (await atk('Longbow')).slice(0, 200));
  await step('now', () => p.click('[data-tmagnow]'));
  console.log('готово сейчас:', await p.textContent('#toast'));
  await p.evaluate(async () => {
    const c = Object.values(Table._dbg().chars).find(x => x.name === 'Стрелок');
    Conds.add('gurps4', c.data, 'stun');
  });
  console.log('оглушенный атакует:', (await atk('Pistol')).slice(0, 80));
  console.log(errs.length ? errs.join('\n') : 'OK');
  await b.close();
})();
