// key5: горячие клавиши персонажа I K J Y P (hotkeys.js, решение автора 14.12.2026): по физической кнопке (и на русской
// раскладке), на главной, в листе и на столе; не в полях ввода и не при открытом меню; метка стола — теперь G; в справке F1.
// Запуск (нужен сервер на 8765): node tools/tests/key5.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log((c ? 'OK   ' : 'FAIL ') + name + ' ' + (info === '' ? '' : String(info).slice(0, 300)));
  };
  const W = (ms = 400) => p.waitForTimeout(ms);
  const view = () => p.evaluate(() => VTT.state.view);
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const key = async (code, ms = 1200) => {
    await blur();
    await p.keyboard.press(code);
    await W(ms);
  };
  const toastTxt = () => p.evaluate(() => [...document.querySelectorAll('.toast, #toast, .tst')].map(x => x.textContent).join(' | '));
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  // персонажи GURPS и АвПП
  const mk = async (sys, name) => {
    await p.evaluate(() => VTT.go('home'));
    await W(500);
    await p.click('[data-pick="new"]');
    await p.click(`[data-sysgo="${sys}"]`);
    await W(2200);
    return p.evaluate(async nm => {
      VTT.state.char.name = nm;
      await api.charSave(VTT.state.char);
      return VTT.state.char.id;
    }, name);
  };
  const avp = await mk('avpp', 'Ремесленник');
  const gid = await mk('gurps4', 'Боец');
  // Боец — в прежнем виде листа (с 20.12.2026 по умолчанию «Новый»): I показывает «Инвентарь», повторное I возвращает прежний
  await p.evaluate(async id => {
    const c = await api.charLoad(id);
    c.view = 'tabs';
    await api.charSave(c);
    if (VTT.state.char && VTT.state.char.id === id) VTT.state.char.view = 'tabs';
  }, gid);
  await p.evaluate(() => VTT.go('home'));
  await W(800);
  // I на главной: последний открытый (Боец) в виде «Инвентарь»; еще раз — обратно на главную, вид листа прежний
  await key('KeyI', 1800);
  const inv = await p.evaluate(() => ({
    v: VTT.state.view,
    id: VTT.state.char && VTT.state.char.id,
    w: VTT.state.char && VTT.state.char.view,
    cur: (document.querySelector('.wv-cur') || {}).textContent,
  }));
  ok(
    'I на главной — лист последнего персонажа в виде «Инвентарь»',
    inv.v === 'char' && inv.id === gid && inv.w !== 'tabs' && !!inv.cur,
    JSON.stringify(inv)
  );
  await key('KeyI', 1500);
  const bk = await p.evaluate(async id => ({ v: VTT.state.view, w: (await api.charLoad(id)).view || '' }), gid);
  ok('I еще раз — обратно на главную, вид листа прежний', bk.v === 'home' && bk.w === 'tabs', JSON.stringify(bk));
  // Y — «Навыки»
  await key('KeyY', 1800);
  const sk = await p.evaluate(() => [VTT.state.view, (document.querySelector('.stab.on[data-ptab], .wv-tab.on') || {}).textContent]);
  ok('Y — вкладка «Навыки» листа', sk[0] === 'char' && /Навык/.test(sk[1] || ''), JSON.stringify(sk));
  // K и P у GURPS без ремесла и заклинаний — подсказка
  await key('KeyK', 700);
  ok('K без ремесла — подсказка', /нет ремесла/.test(await toastTxt()), await toastTxt());
  await key('KeyP', 700);
  ok('P без заклинаний — подсказка', /нет заклинаний/.test(await toastTxt()), await toastTxt());
  // J вне стола — «Хроника» персонажа
  await key('KeyJ', 1200);
  ok('J вне стола — «Хроника» персонажа', (await p.evaluate(() => VTT.state.tab)) === 'chron');
  // в поле ввода клавиша не срабатывает
  await p.evaluate(() => VTT.go('char', { charId: VTT.state.char.id, tab: 'texts' }));
  await W(900);
  const inp = await p.$('main input:not([type]), main input[type="text"], main textarea');
  if (inp) {
    await inp.focus();
    await p.keyboard.press('KeyI');
    await W(700);
    ok('в поле ввода I печатает букву, лист не меняется', (await p.evaluate(() => VTT.state.tab)) === 'texts');
  } else ok('поле ввода для проверки найдено', false);
  // открытое меню (Tab) — клавиша не срабатывает
  await blur();
  await p.keyboard.press('Tab');
  await p.waitForSelector('#mainMenu', { timeout: 3000 }).catch(() => null);
  await p.keyboard.press('KeyJ');
  await W(600);
  ok('при открытом меню J не срабатывает', (await p.evaluate(() => VTT.state.tab)) === 'texts' && !!(await p.$('#mainMenu')));
  await p.keyboard.press('Escape');
  await W(300);
  // русская раскладка: код KeyY, буква «н»
  await p.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyY', key: 'н', bubbles: true })));
  await W(1500);
  ok('русская раскладка (Н) — тоже «Навыки»', (await p.evaluate(() => VTT.state.tab)) === 'sheet');
  // K у персонажа АвПП — книга профессий
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), avp);
  await W(1500);
  await key('KeyK', 1500);
  ok('K у персонажа АвПП — книга профессий', await p.evaluate(() => !!(VTT.ProfWin && document.querySelector('.bf-win'))));
  // повторное нажатие той же клавиши закрывает книгу, без ошибки (замечание автора 15.12.2026: падало на contains)
  await blur();
  await key('KeyK', 900);
  const k2 = await toastTxt();
  ok('K еще раз — книга профессий закрыта, без ошибки', !(await p.$('.bf-win')) && !/Failed|contains|Node/.test(k2), k2);
  await key('KeyK', 900);
  ok('K в третий раз — снова открыта', !!(await p.$('.bf-win')));
  await key('KeyK', 900);
  ok('K в четвертый раз — закрыта', !(await p.$('.bf-win')));
  // P у персонажа GURPS с заклинанием: открыть, еще раз — закрыть
  await p.evaluate(async id => {
    const c = await api.charLoad(id),
      S = await Sys.get('gurps4'),
      sp = JSON.parse(JSON.stringify((await GURPS4.lib(S)).spells.find(x => x.name === 'Light' || x.en === 'Light')));
    delete sp.src;
    sp.points = 1;
    c.data.spells.push(sp);
    await api.charSave(c);
    await VTT.go('char', { charId: id, tab: 'sheet' });
  }, gid);
  await W(1500);
  await blur();
  await key('KeyP', 1200);
  ok('P у персонажа с заклинанием — книга заклинаний', !!(await p.$('.bf-win')));
  await blur();
  await key('KeyP', 900);
  const p2 = await toastTxt();
  ok('P еще раз — книга заклинаний закрыта, без ошибки', !(await p.$('.bf-win')) && !/Failed|contains|Node/.test(p2), p2);
  // J и Y еще раз: вкладка остается, ошибок нет
  for (const [k, t] of [
    ['KeyJ', 'chron'],
    ['KeyY', 'sheet'],
  ]) {
    await key(k, 900);
    await key(k, 900);
    const tt = await toastTxt();
    ok(`${k.slice(3)} дважды — без ошибки`, (await p.evaluate(() => VTT.state.tab)) === t && !/Failed|contains|Node/.test(tt), tt);
  }
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), avp);
  await W(1000);
  // стол: J — «Журналы», G — метка, P — уже не метка
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.mouse.move(700, 450);
  await key('KeyJ', 800);
  ok('на столе J — вкладка «Журналы»', await p.$('[data-ttab="journal"].on'));
  await key('KeyG', 400);
  ok('на столе G — метка для игроков', (await p.evaluate(() => VTT.Table._dbg().ts.tool)) === 'ping');
  await key('KeyV', 300);
  await key('KeyP', 900);
  ok('на столе P — не метка (книга заклинаний персонажа)', (await p.evaluate(() => VTT.Table._dbg().ts.tool)) !== 'ping');
  // справка F1
  await p.keyboard.press('Escape');
  await blur();
  await p.keyboard.press('F1');
  await W(700);
  const help = await p.evaluate(() => (document.querySelector('#mdl') || document.body).textContent);
  ok(
    'F1: I, K, J, Y, P и G — метка — в справке',
    /Инвентарь; еще раз/.test(help) && /Книга заклинаний/.test(help) && /GМетка/.test(help.replace(/\s+/g, ''))
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nkey5: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
