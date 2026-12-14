const { chromium } = require('playwright');
const O = __dirname + '/n1/';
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
  await step('new', () => p.click('[data-pick="new"]'));
  await step('g', () => p.click('[data-sysgo="gurps4"]'));
  await p.waitForTimeout(1500);
  await p.evaluate(async () => {
    state.char.name = 'Грок';
    state.char.data.money = 500;
    await api.charSave(state.char);
  });
  await step('home', () => p.click('#goHome'));
  await step('table', () => p.click('[data-mnuhsec="play"]').then(() => p.click('#mmhPane [data-go2="table"]')));
  await p.waitForTimeout(900);
  await step('left', () => p.click('[data-tui="left"]'));
  await step('addg', () => p.click('[data-taddc] >> text=Грок'));
  await step('stat', () => p.click('button:has-text("Статист")'));
  await step('left', () => p.click('[data-tui="left"]'));
  await p.waitForTimeout(400);
  // статист выбран: сундук
  // сундук и торговец — во вкладке «Ресурсы и бой» окна «Настройки токена» (tok-ui.js откроет ее по полю)
  await step('loot open', () => p.$('[data-tloot]'));
  await step('loot', () => p.fill('[data-tloot]', 'Зелье | 2 | 50\nКлюч | 1'));
  await p.locator('[data-tloot]').dispatchEvent('change');
  await p.waitForTimeout(400);
  await step('sell', () => p.click('[data-tlgive="0|1"]'));
  await p.waitForTimeout(500);
  console.log('toast:', await p.textContent('#toast'));
  console.log(
    'грок:',
    await p.evaluate(async () => {
      const l = await api.charList();
      const c = await api.charLoad(l.find(x => x.name === 'Грок').id);
      return JSON.stringify([c.data.money, c.data.equip.map(e => e.name)]);
    })
  );
  // цель GURPS: выбрать токен Грока кликом по холсту
  const T = await p.evaluate(async () => {
    const st = await Parts.load('table', 'scenes');
    const sc = st.scenes.find(s => s.id === st.active);
    return sc.tokens.map(t => ({ n: t.name, pc: !!t.charId, x: t.x, y: t.y, s: t.size, id: t.id }));
  });
  console.log(JSON.stringify(T));

  const pt = async (wx, wy) =>
    p.evaluate(
      ([wx, wy]) => {
        const { view } = Table._dbg(),
          r = document.querySelector('.tb-cv').getBoundingClientRect();
        return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
      },
      [wx, wy]
    );
  // токен ставится в середину вида: все места на карте считаются от токена Грока
  const G0 = T.find(t => t.pc);
  let [gx, gy] = await pt(G0.x + 35, G0.y + 35);
  await p.mouse.click(gx, gy);
  await p.waitForTimeout(400);
  console.log('target box:', await p.$$eval('[data-ttgt]', x => x.length));
  await step('tgt', () => p.selectOption('[data-ttgt]', { index: 1 }));
  await p.waitForTimeout(300);
  // строка дальности — в мини-листе (раньше — во вкладке «Токен» боковой панели)
  console.log(
    await p.evaluate(
      () =>
        ([...document.querySelectorAll('.mns-b, .tb-r')]
          .map(x => x.innerText)
          .join('\n')
          .match(/До цели[^\n]*/) || [''])[0]
    )
  );
  await step('ttb', () => p.click('[data-ttb="r"]'));
  console.log('basket:', await p.textContent('#bskBtn'));
  // меню токена правой кнопкой
  await p.mouse.click(gx, gy, { button: 'right' });
  await p.waitForTimeout(300);
  // правый щелчок открывает круговое меню токена; редкие действия — в «Еще»
  await step('more', () => p.click('.tb-hud [data-hud="more"]'));
  console.log('menu items:', await p.$$eval('.tb-hud [data-hmore]', x => x.map(y => y.textContent.trim()).join(' | ')));
  await step('lock', () => p.click('.tb-hud [data-hmore="lock"]'));
  await p.mouse.move(gx, gy);
  await p.mouse.down();
  await p.mouse.move(gx + 200, gy, { steps: 4 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  console.log('locked stays:', await p.evaluate(() => Table._dbg().sc.tokens[0].x));
  await p.mouse.click(gx, gy, { button: 'right' });
  await step('more', () => p.click('.tb-hud [data-hud="more"]'));
  await step('unlock', () => p.click('.tb-hud [data-hmore="lock"]'));
  // зона-триггер: прямоугольник и сообщение
  await step('draw', () => p.click('[data-ttool="draw"]'));
  await step('rect', () => p.selectOption('[data-tsel="draw"]', 'rect'));
  let [ax, ay] = await pt(G0.x + 280, G0.y - 40),
    [bx, by] = await pt(G0.x + 560, G0.y + 260);
  await p.mouse.move(ax, ay);
  await p.mouse.down();
  await p.mouse.move(bx, by, { steps: 4 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  await step('zone', () => p.click('summary:has-text("Зона-триггер")'));
  await step('trig', () => p.selectOption('[data-td="trig"]', 'msg'));
  await p.waitForTimeout(300);
  await step('msg', () => p.fill('[data-td="tmsg"]', 'Щелкает плита'));
  await p.locator('[data-td="tmsg"]').dispatchEvent('change');
  await step('sel', () => p.click('[data-ttool="select"]'));
  [gx, gy] = await pt(G0.x + 35, G0.y + 35);
  let [zx, zy] = await pt(G0.x + 385, G0.y + 105);
  await p.mouse.move(gx, gy);
  await p.mouse.down();
  await p.mouse.move(zx, zy, { steps: 6 });
  await p.mouse.up();
  await p.waitForTimeout(400);
  console.log('zone toast:', await p.textContent('#toast'), '| token x:', await p.evaluate(() => Table._dbg().sc.tokens[0].x));
  await p.screenshot({ path: O + 'tbl.png' });
  // лор: тип, закладка, история
  await step('home', () => p.click('#goHome'));
  await step('lore', () => p.click('[data-mnuhsec="world"]'));
  await step('nb', () => p.click('[data-lnb="campaign"]'));
  await step('np', () => p.click('[data-lnp]'));
  await step('pt', () => p.selectOption('[data-lf="ptype"]', 'shop'));
  await p.waitForTimeout(300);
  await step('pf', () => p.fill('[data-lpf="0"]', 'Гнисис Велотри'));
  await p.locator('[data-lpf="0"]').dispatchEvent('change');
  await step('view', () => p.click('[data-ledit="0"]'));
  await step('mark', () => p.click('[data-lmark]'));
  await p.waitForTimeout(300);
  console.log(
    'lore:',
    await p.$$eval('.lr-pf dd', x => x.map(y => y.textContent).join()),
    '| bm:',
    await p.$$eval('.lr-bm button', x => x.length),
    '| hist btns:',
    await p.$$eval('[data-lhist]', x => x.length)
  );
  // календарь: событие и луна; подтверждение броска
  await step('home', () => p.click('#goHome'));
  await step('open', () => p.click('.copen >> text=Сартас'));
  await p.waitForTimeout(800);
  await step('sheet', () => p.click('[data-tab="sheet"]'));
  const tabs = await p.$$eval('.stabs button', b => b.map(x => x.textContent.trim()));
  for (const t of tabs) {
    await p.click(`.stabs >> text=${t}`).catch(() => {});
    await p.waitForTimeout(150);
    if (await p.$('[data-calevadd]')) break;
  }
  if (await p.$('summary:has-text("События и луны")')) {
    await step('evo', () => p.click('summary:has-text("События и луны")'));
    // поля события и луны — в окне (askForm)
    await step('eva', () => p.click('[data-calevadd]'));
    await step('evt', () => p.fill('.ask-form [data-askf="text"]', 'Ярмарка'));
    await p.evaluate(() => {
      const d = document.querySelector('.ask-form [data-askf="d"]');
      d.value = Number(d.value) + 1;
    });
    await step('evok', () => p.click('.ask-form [data-ask="1"]'));
    await p.waitForTimeout(400);
    // блок остается раскрытым после добавления (точечное обновление): раскрыть, только если закрыт
    await p.evaluate(() =>
      [...document.querySelectorAll('details')]
        .filter(x => /События и луны/.test((x.querySelector('summary') || {}).textContent || ''))
        .forEach(x => (x.open = true))
    );
    await step('ma', () => p.click('[data-calmadd]'));
    await step('mn', () => p.fill('.ask-form [data-askf="name"]', 'Массер'));
    await step('mok', () => p.click('.ask-form [data-ask="1"]'));
    await p.waitForTimeout(400);
    await step('+8', () => p.click('[data-cal="8"]'));
    await step('+8', () => p.click('[data-cal="8"]'));
    await step('+8', () => p.click('[data-cal="8"]'));
    await p.waitForTimeout(300);
    console.log(
      'calendar:',
      await p.evaluate(() => JSON.stringify([state.char.calendar.events, state.char.calendar.moons])),
      '| toast:',
      await p.textContent('#toast'),
      '| today:',
      (await p.$('.cal-ev-now')) ? await p.textContent('.cal-ev-now') : '-'
    );
  } else console.log('calendar widget not found on tabs', tabs.join());
  await p.evaluate(() => {
    window.ROLL_CONFIRM = true;
  });
  await step('s0', () => p.click('.stabs button >> nth=0'));
  for (const t of tabs) {
    await p.click(`.stabs >> text=${t}`).catch(() => {});
    if (await p.$('[data-wroll], [data-roll]')) break;
  }
  await step('roll', () => p.click('[data-wroll], [data-roll] >> nth=0'));
  await p.waitForTimeout(300);
  console.log('confirm:', (await p.$('#rcGo')) ? (await p.textContent('#mdl')).slice(0, 80) : 'нет окна');
  if (await p.$('#rcGo')) await step('go', () => p.click('#rcGo'));
  await p.waitForTimeout(300);
  console.log('rolled:', (await p.textContent('#dTotal')).slice(0, 40));
  console.log(errs.join('\n'));
  await b.close();
})();
