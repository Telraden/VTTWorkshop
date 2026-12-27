// Замечания автора 27.12.2026. 1) «Таб начинает при нажатии на какую-то кнопку между кнопками прыгание давать, а не меню»: после
// щелчка по кнопке, флажку, списку, в плавающем окне и после закрытия окна Tab открывает меню; в поле ввода, в окне посреди экрана и
// в обходе, начатом Shift+Tab, ходит по полям. 2) «Не везде работает закрытие окон через нажатие в пустое или другое место»:
// каждое окно закрывается щелчком мимо (ui-outside.js), кнопка рядом его не закрывает, на карте стола остаются окна, с которыми
// играют; набранное в форме не пропадает. Запуск (нужен сервер на 8765): node tools/tests/out1.js
/* global VTT */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, c, x = '') => {
    res.push(!!c);
    console.log(c ? 'OK  ' : 'FAIL', name, c ? '' : typeof x === 'string' ? x : JSON.stringify(x));
  };
  p.on('pageerror', e => errs.push(e.message));
  const W = ms => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  const cid = await p.evaluate(async () => {
    const S = await api.sysGet('avpp'),
      c = { id: 'out1-c', name: 'Проверка', system: 'avpp', data: VTT.ENGINES.gurps4.blank(S) };
    await api.charSave(c);
    return c.id;
  });
  const has = s => p.evaluate(q => [...document.querySelectorAll(q)].some(x => !x.hidden && x.getClientRects().length > 0), s);
  // точка экрана, где нет ни кнопки, ни окна: на столе — вне карты или на ней
  const spot = map =>
    p.evaluate(map => {
      const cv = VTT.Table && VTT.Table._dbg ? (VTT.Table._dbg().ts || {}).cv : null;
      for (let y = innerHeight - 30; y > 110; y -= 14)
        for (let x = 12; x < innerWidth - 12; x += 22) {
          const t = document.elementFromPoint(x, y);
          if (!t || (map ? t !== cv : t === cv)) continue;
          if (t.closest('button,a,input,select,textarea,label,summary,[role],[draggable],[tabindex="0"],.qwin,.mns,.tkc,.tcal,.chat,.quick,.bsk,#rcWin,#tray,#dice,#gmscreen,.cp-side,.ch-side,header') && !map) continue; // prettier-ignore
          if (t.closest('.mdl') || (!map && getComputedStyle(t).cursor === 'pointer')) continue;
          return [x, y];
        }
      return null;
    }, map);
  const out = async map => {
    const s = await spot(map);
    if (!s) return false;
    await p.mouse.click(s[0], s[1]);
    await W(350);
    return true;
  };
  const wins = [
    ['шпаргалка', '.cs-win', () => VTT.Cheat.open()],
    ['экран ведущего', '#gmscreen', () => VTT.GmScreen.open()],
    ['бестиарий', '.bst-win', () => VTT.Bestiary.open({ mode: 'copy' })],
    ['окно персонажа', '.qwin[data-qcid]', id => VTT.Quick.win(id)],
    ['быстрый лист', '#quick', () => VTT.Quick.toggle(true)],
    ['книга заклинаний', '.bf-win', id => VTT.SpellBook.open(id)],
    ['лоток кубов', '#tray', () => document.querySelector('#trayBtn') ? document.querySelector('#trayBtn').click() : VTT.Act.run('tray')], // prettier-ignore
    ['модификаторы броска', '#bsk', () => document.querySelector('#bskBtn').click()],
  ];
  const open = async ([n, sel, fn]) => {
    const e = await p.evaluate(`(async () => { try { await (${fn})('${cid}'); } catch (e) { return e.message; } return ''; })()`);
    await W(700);
    const on = await has(sel);
    ok(`${n}: открыто`, on, e);
    return on;
  };
  const shut = sel =>
    p.evaluate(q => {
      if (q === '#gmscreen') return VTT.GmScreen.close();
      if (q === '#quick') return VTT.Quick.toggle(false);
      document
        .querySelectorAll(q)
        .forEach(x => (x.id === 'tray' ? (x.hidden = true) : (x.querySelector('.x') || { click: () => x.remove() }).click()));
    }, sel);
  // ---------- 1. окна на экране лора ----------
  await p.evaluate(() => VTT.go('lore'));
  await W(1200);
  for (const w of wins) {
    if (!(await open(w))) continue;
    const s = await out(false);
    ok(`${w[0]}: щелчок в пустое место закрывает`, s && !(await has(w[1])), s ? 'осталось' : 'нет пустого места');
    if (await has(w[1])) await shut(w[1]);
    await W(150);
  }
  // кнопка рядом окно не закрывает
  await open(wins[0]);
  const btn = await p.evaluate(() => {
    const L = [...document.querySelectorAll('#view button')].filter(x => {
      const r = x.getBoundingClientRect(),
        t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width && t && x.contains(t);
    });
    if (!L.length) return null;
    L[0].addEventListener('click', e => (e.stopImmediatePropagation(), e.preventDefault()), { capture: true, once: true });
    const r = L[0].getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  if (btn) await p.mouse.click(btn[0], btn[1]);
  await W(300);
  ok('кнопка экрана рядом шпаргалку не закрывает', btn && (await has('.cs-win')));
  // два окна: щелчок закрывает по одному, начиная с верхнего
  await open(wins[2]);
  await out(false);
  ok('два окна: первый щелчок закрывает верхнее', !(await has('.bst-win')) && (await has('.cs-win')));
  await out(false);
  ok('второй — следующее', !(await has('.cs-win')));
  // ---------- 2. окна посреди экрана ----------
  const mid = async (name, make) => {
    await p.evaluate(make);
    await W(400);
    const was = await has('.mdl');
    await p.mouse.click(6, 893);
    await W(400);
    ok(`${name}: щелчок по затемнению закрывает`, was && !(await has('.mdl')), { was });
    await p.evaluate(() => document.querySelectorAll('.mdl').forEach(x => x.remove()));
  };
  await mid('общее окно', () => VTT.Modal.open('<h2>Проверка</h2>'));
  // окно без своего разбора щелчка: только Esc и кнопки (так устроены выбор файла, метка лора, печать карты)
  const bare = f => `(() => {
    const o = document.createElement('div');
    o.className = 'mdl ask';
    o.innerHTML = '<div class="mdl-b" role="dialog"><h3>Проверка</h3><input class="t"></div>';
    document.body.appendChild(o);
    o.querySelector('input').focus();
    const k = e => { if (e.key === 'Escape') { document.removeEventListener('keydown', k, true); o.remove(); } };
    document.addEventListener('keydown', k, true);
    ${f}
  })()`;
  await mid('окно, где закрывает только Esc', bare(''));
  await p.evaluate(bare(''));
  await p.keyboard.type('абв');
  await p.mouse.click(6, 893);
  await W(300);
  ok('набранное в форме не пропадает: окно осталось', await has('.mdl.ask'));
  await p.keyboard.press('Escape');
  await p.evaluate(() => document.querySelectorAll('.mdl').forEach(x => x.remove()));
  // само меню: щелчок между кнопками
  await p.keyboard.press('Tab');
  await W(500);
  const m0 = await has('#mainMenu');
  await p.mouse.click(720, 885);
  await W(300);
  ok('меню: щелчок в пустое место закрывает', m0 && !(await has('#mainMenu')), { m0 });
  // ---------- 3. стол: карта ----------
  await p.evaluate(() => VTT.go('table'));
  await W(2500);
  const tid = await p.evaluate(cid => {
    const { ts } = VTT.Table._dbg();
    ts.sc.tokens.push({ id: 'o1', name: 'Проверка', charId: cid, x: 140, y: 140, size: 1 });
    VTT.Table._dbg().drawNow();
    return 'o1';
  }, cid);
  const tok = `VTT.Table._dbg().ts.sc.tokens.find(t => t.id === '${tid}')`;
  const T = [
    ['шпаргалка', '.cs-win', '() => VTT.Cheat.open()', false],
    ['настройки токена', '.tkc', `() => VTT.TokCfg.open(${tok})`, false],
    ['окно персонажа', '.qwin[data-qcid]', 'id => VTT.Quick.win(id)', true],
    ['экран ведущего', '#gmscreen', '() => VTT.GmScreen.open()', true],
  ];
  for (const w of T) {
    if (!(await open(w))) continue;
    const s = await out(true);
    const on = await has(w[1]);
    ok(`стол: ${w[0]} по щелчку на карте ${w[3] ? 'остается' : 'закрывается'}`, s && on === w[3], { s, on });
    if (on) await shut(w[1]);
    await W(200);
  }
  // сдвиг карты мышью — не щелчок
  await open(T[0]);
  const s = await spot(true);
  await p.mouse.move(s[0], s[1]);
  await p.mouse.down();
  await p.mouse.move(s[0] + 60, s[1] - 30, { steps: 5 });
  await p.mouse.up();
  await W(300);
  ok('стол: перетаскивание карты шпаргалку не закрывает', await has('.cs-win'));
  await shut('.cs-win');
  // ---------- 4. Tab ----------
  const menu = () => has('#mainMenu');
  const tab = async (name, want) => {
    await p.keyboard.press('Tab');
    await W(450);
    const m = await menu();
    ok(`Tab: ${name} — ${want ? 'меню' : 'по полям'}`, m === want, await p.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
    if (m) await p.keyboard.press('Escape');
    await W(250);
  };
  // свои узлы на экране: кнопка, флажок, список, поле
  await p.evaluate(() => VTT.go('lore'));
  await W(1000);
  await p.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'o1box';
    d.style.cssText = 'position:fixed;left:40%;top:45%;z-index:50;background:#223;padding:12px';
    d.innerHTML =
      '<button type="button" id="o1b">кнопка</button><input type="checkbox" id="o1c"><input type="range" id="o1r"><input id="o1i"><input id="o1i2"><button type="button" id="o1b2">еще</button><button type="button">3</button>';
    document.getElementById('view').append(d);
  });
  for (const [id, n] of [
    ['o1b', 'после щелчка по кнопке'],
    ['o1c', 'после щелчка по флажку'],
    ['o1r', 'после щелчка по ползунку'],
  ]) {
    await p.click('#' + id);
    await tab(n, true);
    await tab(n + ', еще раз', true);
  }
  await p.click('#o1i');
  await tab('в поле ввода', false);
  ok('Tab из поля — в следующее поле', await p.evaluate(() => document.activeElement.id === 'o1i2'));
  await tab('дальше по форме', false);
  await p.keyboard.press('Enter');
  await tab('после Enter на кнопке формы', true);
  await p.click('#o1i');
  await p.keyboard.press('Tab');
  await p.click('#o1b');
  await tab('поле, потом щелчок по кнопке', true);
  // окно посреди экрана: Tab внутри; закрыли — снова меню
  await p.click('#o1b');
  await p.evaluate(() => VTT.Modal.open('<h2>Окно</h2><button type="button">раз</button><button type="button">два</button>'));
  await W(200);
  await tab('в окне посреди экрана', false);
  await p.keyboard.press('Escape');
  await W(250);
  await tab('окно закрыли, фокус вернулся на кнопку', true);
  // плавающее окно: щелчок по его кнопке
  await p.evaluate(() => VTT.Cheat.open());
  await W(600);
  await p.evaluate(() => document.querySelector('.cs-win button').focus());
  await tab('кнопка плавающего окна', true);
  await p.keyboard.press('Shift+Tab');
  await tab('обход, начатый Shift+Tab', false);
  ok('ошибок страницы нет', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`out1: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})().catch(e => (console.error(e), process.exit(1)));
