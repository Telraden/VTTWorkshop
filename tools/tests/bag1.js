// bag1: сумки в духе WoW и Bagnon (app/bag-bar.js, просьба автора 16.12.2026): ряд значков у правого нижнего края в листе,
// окно сумки по щелчку, «Весь инвентарь» без надетого (шапка «Инвентарь <имя>», места сверху, вес и деньги внизу, пустые
// ячейки), клавиша B (и не в поле ввода), выбор и его снятие (повтор, пустое место), Delete с «Вернуть» и Ctrl+Z,
// перетаскивание в другую сумку, меню настроек, место окна помнится, 390 px, светлая тема, стол игрока (B у игрока — сумки,
// у ведущего — «Разрушение»). Снимки — notes/bag-bar-shots/.
// Запуск (нужен сервер на 8765): node tools/tests/bag1.js
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const SHOTS = path.join(__dirname, '..', '..', 'notes', 'bag-bar-shots');
fs.mkdirSync(SHOTS, { recursive: true });
(async () => {
  const b = await chromium.launch();
  let n = 0,
    bad = 0;
  const ok = (name, c, info = '') => {
    n++;
    if (!c) bad++;
    console.log(
      (c ? 'OK   ' : 'FAIL ') + name + (c ? '' : ' ' + String(typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 400))
    );
  };
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message + ' @ ' + String(e.stack).split('\n').slice(1, 3).join(' ')));
  const W = (ms = 400) => p.waitForTimeout(ms);
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  const shot = async (name, el) => {
    const f = path.join(SHOTS, name + '.png');
    if (el) await (await p.$(el)).screenshot({ path: f });
    else await p.screenshot({ path: f });
  };
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1200);
  // персонаж АвПП: надетые шлем и меч, лишняя руда при себе, зелья (3 шт.), рюкзак и котомка с вещами
  const id = await p.evaluate(async () => {
    const S = await Sys.get('avpp'),
      L = (await GURPS4.lib(S)).equipment,
      d = GURPS4.blank(S),
      c = {
        id: 'bag-1',
        system: 'avpp',
        name: 'Гаррошка',
        data: d,
        texts: [],
        facts: [{ k: 'Пол', v: 'женский' }],
        items: [],
        attacks: [],
        journal: [],
        fields: {},
      };
    d.origin = { race: 'орк' };
    d.raceName = 'Орк';
    d.money = 1234;
    const add = (nm, o = {}) => {
      GURPS4.take(S, c, { raw: L.find(x => x.name === nm), type: 'item' });
      const e = d.equip[d.equip.length - 1];
      e.uid = e.uid || e.id + '-' + Math.random().toString(36).slice(2, 7);
      Object.assign(e, o);
      return e;
    };
    add('Палаш', { worn: true, hand: 'r' });
    add('Бригантинный шлем', { worn: true });
    add('Слабое лечебное зелье', { qty: 3, worn: false });
    add('Медная руда', { qty: 5, worn: false });
    const bag = add('Рюкзак', { box: true });
    add('Лечебное зелье', { inside: bag.uid, qty: 2 });
    add('Железная руда', { inside: bag.uid, qty: 4 });
    const q = add('Короткий лук', { inside: bag.uid, worn: false });
    if (S.lib.setting && S.lib.setting.rules && S.lib.setting.rules.grades) q.grade = { q: 'blue' };
    const bag2 = add('Рюкзак', { box: true, ru: 'Котомка' });
    add('Железная руда', { inside: bag2.uid, qty: 1 });
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
  await W(1800);
  // сначала «Карточка»: в «Инвентаре» ряд сумок не показан (решение автора 26.12.2026)
  await p.evaluate(() => [...document.querySelectorAll('#view [data-ptab]')].find(x => /Карточка/.test(x.textContent)).click());
  await W(700);
  // ряд сумок
  const bar = await p.evaluate(() => {
    const el = document.querySelector('#bagBar');
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    return {
      n: el.querySelectorAll('[data-bbag]').length,
      labs: [...el.querySelectorAll('[data-bbag]')].map(x => x.getAttribute('aria-label')),
      tips: [...el.querySelectorAll('[data-bbag]')].every(x => x.dataset.tip && x.getAttribute('aria-label')),
      right: innerWidth - r.right,
      bottom: innerHeight - r.bottom,
    };
  });
  ok('в листе виден ряд: две сумки и «Весь инвентарь»', bar && bar.n === 3, bar);
  ok('ряд у правого нижнего края', bar && bar.right < 40 && bar.bottom < 60, bar);
  ok('у значков ряда есть название и подсказка', bar && bar.tips, bar);
  await shot('sheet-1440-dark-bar');
  // окно сумки
  const bagId = await p.evaluate(() => document.querySelector('#bagBar [data-bbag]:not([data-bbag="all"])').dataset.bbag);
  await p.click(`#bagBar [data-bbag="${bagId}"]`);
  await W(500);
  const w1 = await p.evaluate(k => {
    const w = document.querySelector(`.bgw[data-bag="${k}"]`);
    if (!w) return null;
    return {
      t: w.querySelector('.bgw-t').textContent,
      items: w.querySelectorAll('.bgw-c[data-bi]').length,
      empty: w.querySelectorAll('.bgw-c.empty').length,
      q: [...w.querySelectorAll('.bgw-q')].map(x => x.textContent),
      set: !!w.querySelector('[data-bgset]'),
      x: !!w.querySelector('[data-bgx]'),
      all: !!w.querySelector('[data-bgall]'),
      wf: VTT.WinFloat.of(w),
      qf: !!w.querySelector('.bgw-c.bb-qf.q-blue'),
    };
  }, bagId);
  ok('щелчок по сумке — окно «Рюкзак» с тремя вещами', w1 && /Рюкзак/.test(w1.t) && w1.items === 3, w1);
  ok('в окне пустые ячейки, число штук в углу', w1 && w1.empty > 0 && w1.q.includes('2') && w1.q.includes('4'), w1);
  ok('рамка по качеству у вещи с качеством', w1 && w1.qf, w1);
  ok('в шапке: закрыть, настройки, «Весь инвентарь»', w1 && w1.set && w1.x && w1.all, w1);
  ok('окно на общем механизме плавающих окон', w1 && w1.wf === 'bags', w1);
  // выбор: щелчок, повтор снимает, пустое место снимает
  const cell = `.bgw[data-bag="${bagId}"] .bgw-c[data-bi]`;
  await p.click(cell);
  await W(250);
  const s1 = await p.evaluate(() => VTT.BagBar._st().sel);
  await p.click(cell);
  await W(250);
  const s2 = await p.evaluate(() => VTT.BagBar._st().sel);
  ok('щелчок выбирает, повторный снимает выбор', !!s1 && !s2, [s1, s2]);
  await p.click(cell);
  await W(250);
  const eb = await p.$(`.bgw[data-bag="${bagId}"] .bgw-c.empty`);
  await eb.click();
  await W(250);
  ok('щелчок по пустой ячейке снимает выбор', !(await p.evaluate(() => VTT.BagBar._st().sel)));
  // Delete с «Вернуть» и Ctrl+Z
  await p.click(cell);
  await W(250);
  const nm = await p.evaluate(() => VTT.BagBar._st().sel.name);
  await p.keyboard.press('Delete');
  await W(600);
  const del = await p.evaluate(
    async ([id, nm]) => {
      const c = await api.charLoad(id);
      return { has: c.data.equip.some(e => e.name === nm), toast: document.querySelector('#toast').textContent };
    },
    [id, nm]
  );
  ok('Delete удаляет выбранную вещь, в сообщении «Вернуть»', !del.has && /Удален/.test(del.toast) && /Вернуть/.test(del.toast), del);
  await p.keyboard.press('Control+z');
  await W(700);
  const und = await p.evaluate(async ([id, nm]) => (await api.charLoad(id)).data.equip.some(e => e.name === nm), [id, nm]);
  ok('Ctrl+Z возвращает вещь', und);
  // перетаскивание в «Котомку»
  const bag2 = await p.evaluate(
    k => [...document.querySelectorAll('#bagBar [data-bbag]')].map(x => x.dataset.bbag).find(x => x !== k && x !== 'all'),
    bagId
  );
  const before = await p.evaluate(k => document.querySelectorAll(`.bgw[data-bag="${k}"] .bgw-c[data-bi]`).length, bagId);
  await p.dragAndDrop(cell, `#bagBar [data-bbag="${bag2}"]`);
  await W(700);
  const mv = await p.evaluate(
    async ([id, k1, k2]) => {
      const c = await api.charLoad(id);
      return { in1: c.data.equip.filter(e => e.inside === k1).length, in2: c.data.equip.filter(e => e.inside === k2).length };
    },
    [id, bagId, bag2]
  );
  ok('перетаскивание на значок «Котомки» кладет вещь в нее', mv.in1 === before - 1 && mv.in2 === 2, [before, mv]);
  // меню настроек сумки
  await p.click(`.bgw[data-bag="${bagId}"] [data-bgset]`);
  await W(400);
  const mn = await p.evaluate(
    k => [...document.querySelectorAll(`.bgw[data-bag="${k}"] .bgw-menu .bgw-mi`)].map(x => x.textContent.replace(/^[✓●]/, '')),
    bagId
  );
  ok(
    'меню сумки: переименовать, сбросить, порядок, пустые ячейки, лист',
    ['Переименовать…', 'Сбросить сумку', 'Как в листе', 'По названию', 'Пустые ячейки', 'Открыть «Инвентарь» листа'].every(t =>
      mn.includes(t)
    ),
    mn
  );
  await shot('bag-settings-menu', `.bgw[data-bag="${bagId}"]`);
  await p.keyboard.press('Escape');
  await W(300);
  ok(
    'Esc закрывает меню, окно остается',
    await p.evaluate(k => !!document.querySelector(`.bgw[data-bag="${k}"]`) && !document.querySelector('.bgw-menu'), bagId)
  );
  // «Весь инвентарь»
  await p.click(`.bgw[data-bag="${bagId}"] [data-bgall]`);
  await W(600);
  const all = await p.evaluate(() => {
    const w = document.querySelector('.bgw[data-bag="all"]');
    if (!w) return null;
    return {
      t: w.querySelector('.bgw-t').textContent,
      names: [...w.querySelectorAll('.bgw-c[data-bi]')].map(x => x.getAttribute('aria-label')),
      row: w.querySelectorAll('.bgw-row [data-bgp]').length,
      foot: w.querySelector('.bgw-f').textContent,
      money: !!w.querySelector('.bgw-money'),
      empty: w.querySelectorAll('.bgw-c.empty').length,
    };
  });
  ok('«Весь инвентарь»: шапка «Инвентарь Гаррошка»', all && all.t === 'Инвентарь Гаррошка', all);
  ok(
    '«Весь инвентарь» без надетого (палаш, шлем) и без самих сумок',
    all && !all.names.some(x => /Палаш|шлем|Рюкзак|Котомка/i.test(x)) && all.names.length === 6,
    all
  );
  ok(
    'вверху места (при себе и две сумки), внизу вес, нагрузка и деньги',
    all && all.row === 3 && /нагрузка/.test(all.foot) && all.money,
    all
  );
  ok('в «Весь инвентарь» есть пустые темные ячейки', all && all.empty > 0, all);
  await shot('all-inventory', '.bgw[data-bag="all"]');
  // место окна помнится: перетащить за заголовок, закрыть, открыть
  const hb = await (await p.$('.bgw[data-bag="all"] .bgw-t')).boundingBox();
  await p.mouse.move(hb.x + 20, hb.y + hb.height / 2);
  await p.mouse.down();
  await p.mouse.move(hb.x - 300, hb.y + 40, { steps: 8 });
  await p.mouse.up();
  await W(300);
  const pos1 = await p.evaluate(() => {
    const r = document.querySelector('.bgw[data-bag="all"]').getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top)];
  });
  await p.click('.bgw[data-bag="all"] [data-bgx]');
  await W(300);
  await p.click('#bagBar [data-bbag="all"]');
  await W(600);
  const pos2 = await p.evaluate(() => {
    const r = document.querySelector('.bgw[data-bag="all"]').getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top)];
  });
  ok('место окна запомнилось после закрытия', Math.abs(pos1[0] - pos2[0]) < 3 && Math.abs(pos1[1] - pos2[1]) < 3, [pos1, pos2]);
  await shot('sheet-1440-dark');
  // клавиша B: закрыть все, открыть все сумки
  await blur();
  await p.keyboard.press('KeyB');
  await W(500);
  ok('B закрывает все окна сумок', (await p.evaluate(() => VTT.BagBar._st().open.length)) === 0);
  await p.keyboard.press('KeyB');
  await W(900);
  const opened = await p.evaluate(() => VTT.BagBar._st().open);
  ok('B открывает все сумки', opened.length === 2 && !opened.includes('all'), opened);
  const ov = await p.evaluate(() => {
    const R = [...document.querySelectorAll('.bgw')].map(w => w.getBoundingClientRect());
    return R.length === 2 && !(R[0].left < R[1].right && R[0].right > R[1].left && R[0].top < R[1].bottom && R[0].bottom > R[1].top);
  });
  ok('открытые клавишей окна не лежат друг на друге', ov);
  await shot('sheet-1440-dark-bags');
  await p.keyboard.press('KeyB');
  await W(400);
  // в поле ввода B не срабатывает
  await p.evaluate(() => {
    const i = document.createElement('input');
    i.id = '__bagInp';
    i.style.cssText = 'position:fixed;left:10px;top:200px;z-index:99';
    document.body.appendChild(i);
    i.focus();
  });
  await p.keyboard.press('KeyB');
  await W(500);
  const inp = await p.evaluate(() => ({ v: document.querySelector('#__bagInp').value, open: VTT.BagBar._st().open.length }));
  ok('в поле ввода B печатает букву, сумки не открываются', inp.v === 'b' && inp.open === 0, inp);
  await p.evaluate(() => document.querySelector('#__bagInp').remove());
  // Shift+B — не наша клавиша
  await blur();
  await p.keyboard.press('Shift+KeyB');
  await W(400);
  ok('Shift+B не открывает сумки', (await p.evaluate(() => VTT.BagBar._st().open.length)) === 0);
  // светлая тема
  await p.evaluate(() => {
    localStorage.setItem('vtt:appTheme', 'light');
    document.documentElement.dataset.theme = 'light';
  });
  await p.keyboard.press('KeyB');
  await W(500);
  await p.click('#bagBar [data-bbag="all"]');
  await W(500);
  const lt = await p.evaluate(() => {
    const w = document.querySelector('.bgw[data-bag="all"]'),
      bg = getComputedStyle(w).backgroundColor,
      tx = getComputedStyle(w.querySelector('.bgw-t')).color,
      L = s => {
        const k = /^color\(/.test(s) ? 1 : 255,
          m = s
            .replace(/^color\(srgb/, '')
            .match(/[\d.]+/g)
            .map(Number)
            .slice(0, 3)
            .map(v => v / k)
            .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
      },
      a = L(bg),
      c = L(tx);
    return { bg, tx, ratio: (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05), light: a > 0.5 };
  });
  ok('светлая тема: окно светлое, текст читается (контраст не ниже 4,5)', lt.light && lt.ratio >= 4.5, lt);
  await shot('sheet-1440-light');
  await p.keyboard.press('KeyB');
  await p.evaluate(() => {
    localStorage.setItem('vtt:appTheme', 'dark');
    delete document.documentElement.dataset.theme;
  });
  // 390 px
  await p.setViewportSize({ width: 390, height: 844 });
  await W(800);
  await p.click('#bagBar [data-bbag="all"]');
  await W(700);
  const ph = await p.evaluate(() => {
    const w = document.querySelector('.bgw[data-bag="all"]').getBoundingClientRect(),
      br = document.querySelector('#bagBar').getBoundingClientRect(),
      bn = document.querySelector('#mnuBnav');
    const bnr = bn && bn.getClientRects().length ? bn.getBoundingClientRect() : null;
    return {
      inside: w.left >= 0 && w.right <= innerWidth && w.top >= 0 && w.bottom <= innerHeight,
      barIn: br.left >= 0 && br.right <= innerWidth,
      aboveNav: !bnr || br.bottom <= bnr.top + 1,
      wide: document.documentElement.scrollWidth <= innerWidth,
    };
  });
  ok('390: окно и ряд на экране, ряд над нижней панелью, страница не шире экрана', ph.inside && ph.barIn && ph.aboveNav && ph.wide, ph);
  await shot('sheet-390');
  await p.keyboard.press('Escape');
  await W(300);
  await p.setViewportSize({ width: 1440, height: 900 });
  await W(500);
  // настройка «Клавиша B открывает: весь инвентарь»
  await p.click('#bagBar [data-bbag="all"]');
  await W(500);
  await p.click('.bgw[data-bag="all"] [data-bgset]');
  await W(300);
  // меню настроек: строки не наезжают друг на друга, подпись — во второй колонке (замечание автора 20.12.2026, снимок с наложением)
  const mg = await p.evaluate(() => {
    const w = document.querySelector('.bgw[data-bag="all"]');
    // окно пониже: меню не помещается целиком и прокручивается, строки при этом не сжимаются
    w.style.height = '260px';
    const m = w.querySelector('.bgw-menu'),
      R = [...m.children].map(x => x.getBoundingClientRect()),
      over = R.slice(1).filter((r, i) => r.top < R[i].bottom - 0.5).length,
      bad = [...m.querySelectorAll('.bgw-mi')].filter(b => {
        const sp = b.lastElementChild.getBoundingClientRect();
        return sp.left < b.getBoundingClientRect().left + 20 || sp.height > 24;
      }).length;
    w.style.height = '';
    return { over, bad, n: R.length };
  });
  ok('меню сумок: строки не наезжают, подписи в одну строку', mg.n > 8 && !mg.over && !mg.bad, JSON.stringify(mg));
  await p.click('.bgw[data-bag="all"] [data-bgm="key"][data-v="all"]');
  await W(300);
  await p.click('.bgw[data-bag="all"] [data-bgx]');
  await W(300);
  await blur();
  await p.keyboard.press('KeyB');
  await W(600);
  const ko = await p.evaluate(() => VTT.BagBar._st().open);
  ok('настройка «Клавиша B открывает: весь инвентарь» работает', ko.length === 1 && ko[0] === 'all', ko);
  await p.keyboard.press('KeyB');
  await W(300);
  // стол: ведущий — B остается «Разрушением», сумок без выбранного токена нет
  await p.evaluate(() => VTT.go('table'));
  await W(1800);
  await p.mouse.move(700, 450);
  await p.keyboard.press('KeyB');
  await W(500);
  const gm = await p.evaluate(() => ({
    tool: VTT.Table._dbg().ts.tool,
    open: VTT.BagBar._st().open.length,
    bar: !!document.querySelector('#bagBar:not([hidden])'),
  }));
  ok(
    'стол ведущего: B — «Разрушение», сумки не открываются, ряда нет без выбранного токена',
    gm.tool === 'break' && !gm.open && !gm.bar,
    gm
  );
  await p.keyboard.press('KeyV');
  // стол игрока сетевой игры (как plr1: api.netStatus и api.netTableLast подменены)
  const payload = await p.evaluate(async id => {
    const D = VTT.Table._dbg(),
      sc = JSON.parse(JSON.stringify(D.sc)),
      g = sc.grid.size;
    sc.tokens.push({ id: 'bt-hero', name: 'Гаррошка', charId: id, x: g * 3, y: g * 3, size: 1 });
    return { scene: sc, chars: { [id]: await api.charLoad(id) } };
  }, id);
  // у игрока — свои настройки и места окон (в этой проверке хранилище у страниц общее)
  await p.evaluate(() =>
    Object.keys(localStorage)
      .filter(k => k === 'vtt:bags' || k.startsWith('vtt:wf:bag:'))
      .forEach(k => localStorage.removeItem(k))
  );
  const np = await ctx.newPage();
  np.on('pageerror', e => errs.push('игрок: ' + e.message));
  await np.goto('http://localhost:8765/index.html');
  await np.waitForTimeout(1500);
  await np.evaluate(
    async ([P, id]) => {
      api.netStatus = async () => ({
        client: { on: true, charId: id, perms: { sheet: true, move: true }, name: 'Вася', color: '#34d6c8', gm: 'Мастер', players: [] },
      });
      api.netTableLast = async () => JSON.parse(JSON.stringify(P));
      api.netMove = () => {};
      api.netPatch = () => {};
      await VTT.go('table');
      await new Promise(r => setTimeout(r, 600));
      await VTT.Table.openNet(document.querySelector('#cv'));
    },
    [payload, id]
  );
  await np.waitForTimeout(2000);
  const pl = await np.evaluate(() => ({
    dbg: { nc: VTT.Table._dbg().ts.netChar, view: VTT.state.view, chars: Object.keys(VTT.Table._dbg().chars || {}) },
    bar: !!document.querySelector('#bagBar:not([hidden])'),
    n: document.querySelectorAll('#bagBar [data-bbag]').length,
    netp: VTT.Table._dbg().ts.netp,
  }));
  ok('стол игрока: ряд сумок его персонажа виден', pl.bar && pl.n === 3 && pl.netp, pl);
  await np.mouse.move(700, 450);
  await np.keyboard.press('KeyB');
  await np.waitForTimeout(900);
  const po = await np.evaluate(() => ({ open: VTT.BagBar._st().open, tool: VTT.Table._dbg().ts.tool }));
  ok('стол игрока: B открывает сумки', po.open.length >= 1 && po.tool !== 'break', po);
  await np.click('#bagBar [data-bbag="all"]');
  await np.waitForTimeout(700);
  const pIn = await np.evaluate(() => {
    const w = document.querySelector('.bgw[data-bag="all"]'),
      cv = document.querySelector('#cv section.tb-c').getBoundingClientRect(),
      br = document.querySelector('#bagBar').getBoundingClientRect();
    return { all: !!w, barInMap: br.right <= cv.right + 1 && br.bottom <= cv.bottom + 1 };
  });
  ok('стол игрока: «Весь инвентарь» открывается, ряд в углу карты', pIn.all && pIn.barInMap, pIn);
  const pov = await np.evaluate(() => {
    const R = [...document.querySelectorAll('.bgw')].map(w => w.getBoundingClientRect());
    return R.every((a, i) => R.every((b, j) => i === j || !(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)));
  });
  ok('стол игрока: окна сумок не лежат друг на друге', pov);
  await np.screenshot({ path: path.join(SHOTS, 'table-player-bags.png') });
  await np.keyboard.press('KeyB');
  await np.waitForTimeout(400);
  ok('стол игрока: B еще раз закрывает', (await np.evaluate(() => VTT.BagBar._st().open.length)) === 0);
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  console.log(`\nbag1: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
