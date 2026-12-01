// Ссылки-броски в текстах (как OtF в GURPS Game Aid): [[ЛВ]], [[Уклонение -1]], [[+2 прицел]] в корзину, неизвестное имя;
// проверка страха (правило 14, Невозмутимый, состояние при провале), кнопка в листе; реестр команд чата.
// Запуск (нужен сервер на 8765): node tools/tests/otf1.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  const W = (ms = 600) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  // персонаж GURPS: ЛВ 12, Воля 15, навык Скрытность
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S);
    const sk = JSON.parse(JSON.stringify(L.skills.find(s => s.name === 'Stealth')));
    delete sk.src;
    sk.points = 4;
    const d = { total: 200, tl: 3, attrs: { dx: 2, will: 5 }, traits: [], skills: [sk], spells: [], equip: [], conds: [] };
    const ch = { id: 'otf-c', name: 'Проба', system: 'gurps4', data: d };
    VTT.state.view = 'char';
    VTT.state.char = ch;
    window.__ch = ch;
    const box = document.createElement('div');
    box.id = 'otfBox';
    box.textContent = 'Тест [[ЛВ]] и [[Уклонение -1]], [[Stealth]], [[+2 прицел]], [[Полет на драконе]], [[/r 1d6|кубик]]';
    document.body.appendChild(box);
  });
  await W(500);
  const btns = await p.$$eval('#otfBox .rl', L => L.map(x => (x.dataset.otf ? 'o:' : 'r:') + (x.dataset.otf || x.dataset.rl)));
  ok('ссылки распознаны (5 своих и 1 бросок)', btns.length === 6 && btns.filter(x => x.startsWith('o:')).length === 5, btns.join(' | '));
  const lastLog = () => p.evaluate(() => VTT.rollLog[0] || null);
  const n0 = await p.evaluate(() => VTT.rollLog.length);
  await p.click('#otfBox [data-otf="ЛВ"]');
  await W(400);
  let L = await lastLog();
  const K = await p.evaluate(() => GURPS4.calc(__ch.data));
  ok(
    '[[ЛВ]] — бросок против ЛВ персонажа',
    L && (await p.evaluate(() => VTT.rollLog.length)) > n0 && String(JSON.stringify(L)).includes(String(K.dx)),
    JSON.stringify(L).slice(0, 160)
  );
  await p.click('#otfBox [data-otf="Уклонение -1"]');
  await W(400);
  L = await lastLog();
  const dg = await p.evaluate(async () => GURPS4.defOf(await VTT.Sys.get('gurps4'), __ch.data).dodge);
  ok(
    '[[Уклонение -1]] — защита с поправкой',
    L && /Уклонение/.test(L.title) && String(L.total).endsWith('/' + (dg - 1)),
    JSON.stringify(L).slice(0, 200) + ' уклонение ' + dg
  );
  await p.click('#otfBox [data-otf="Stealth"]');
  await W(400);
  L = await lastLog();
  ok('[[Stealth]] — навык по имени', L && /Stealth/.test(JSON.stringify(L)), JSON.stringify(L).slice(0, 160));
  const nB = await p.evaluate(() => VTT.Basket.items.length);
  await p.click('#otfBox [data-otf="+2 прицел"]');
  await W(300);
  const bi = await p.evaluate(() => VTT.Basket.items.map(x => [x.name || x.n, x.v]));
  ok('[[+2 прицел]] — в корзину', bi.length === nB + 1 && bi.some(x => /прицел/.test(x[0]) && Number(x[1]) === 2), JSON.stringify(bi));
  await p.evaluate(() => (VTT.Basket.items.length = 0));
  const n1 = await p.evaluate(() => VTT.rollLog.length);
  await p.click('#otfBox [data-otf="Полет на драконе"]');
  await W(300);
  ok('неизвестное имя — без броска', (await p.evaluate(() => VTT.rollLog.length)) === n1);
  // проверка страха: Воля 15 → считается 13; кубики 14 (провал на 1), затем 3d = 9 → итог 10 — оглушение
  const fr = await p.evaluate(async () => {
    const real = Math.random,
      q = [5, 5, 4, 3, 3, 3].map(x => (x - 1) / 6 + 0.01);
    Math.random = () => (q.length ? q.shift() : real());
    const n = VTT.rollLog.length;
    VTT.Fright.check(__ch, 0, '');
    Math.random = real;
    const L = VTT.rollLog.slice(0, 1);
    await new Promise(r => setTimeout(r, 400));
    return {
      cnt: L.length,
      s: JSON.stringify(L),
      conds: __ch.data.conds.map(c => c.id),
      chat: VTT.Chat.msgs
        .slice(-1)
        .map(m => m.text)
        .join(''),
    };
  });
  ok('страх: воля выше 13 считается 13', /13/.test(fr.s) && /правило 14/.test(fr.s), fr.s.slice(0, 200));
  ok(
    'страх: провал — запись в чат и оглушение',
    /Провал проверки страха/.test(fr.chat) && fr.conds.includes('stun'),
    fr.chat.slice(0, 120) + ' ' + fr.conds
  );
  const imm = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      t = L.traits.find(x => x.name === 'Unfazeable');
    if (!t) return 'нет черты';
    const x = JSON.parse(JSON.stringify(t));
    delete x.src;
    const ch = {
      id: 'otf-u',
      name: 'Спокойный',
      system: 'gurps4',
      data: { total: 100, attrs: {}, traits: [x], skills: [], spells: [], equip: [], conds: [] },
    };
    const n = VTT.rollLog.length;
    VTT.Fright.check(ch, -5, '');
    return VTT.rollLog.length - n;
  });
  ok('страх: Невозмутимый — без броска', imm === 0, String(imm));
  // кнопка в листе GURPS открывает окно проверки страха
  await p.reload();
  await W(1500);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await W(2200);
  await p.evaluate(async () => {
    state.char.name = 'Страхолюд';
    await api.charSave(state.char);
  });
  await p.click('#goHome');
  await W(500);
  await p.click('.copen >> text=Страхолюд');
  await W(900);
  await p.click('[data-tab="sheet"]');
  await W(1500);
  for (const t of await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab))) {
    if (await p.$('[data-gfright]')) break;
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(250);
  }
  const fb = await p.$('[data-gfright]');
  if (fb) {
    await fb.click();
    await W(400);
  }
  ok('кнопка «Проверка страха» в листе', fb && (await p.$('#mdl [data-frgo]')), '');
  await p.keyboard.press('Escape');
  // реестр команд: справка и поиск
  const cm = await p.evaluate(() => {
    const C = VTT.Commands;
    return { fc: !!C.find('fc'), hp: !!C.find('hp'), help: String(C.help ? C.help() : '').length };
  });
  ok('команды: /fc и /hp в реестре, есть справка', cm.fc && cm.hp && cm.help > 50, JSON.stringify(cm));
  // новые команды: /mod в корзину, /dr по открытому листу, цепочка с /wait, /sound по имени, /rolltable без таблицы
  const cx = await p.evaluate(async () => {
    const C = VTT.Commands;
    VTT.Basket.items.length = 0;
    await C.run('/mod +3 подготовка');
    const bm = VTT.Basket.items.map(x => [x.name || x.n, Number(x.v)]);
    VTT.Basket.items.length = 0;
    const n0 = VTT.Chat.msgs.length;
    await C.run('/dr череп');
    await new Promise(r => setTimeout(r, 200));
    const dr = VTT.Chat.msgs
      .slice(n0)
      .map(m => m.text)
      .join(' ');
    const t0 = Date.now();
    await C.run('/mod +1 a\n/wait 300\n/mod +1 b');
    const dt = Date.now() - t0,
      chain = VTT.Basket.items.length;
    VTT.Basket.items.length = 0;
    const snd = await VTT.Sound.playName('взрыв');
    return { bm, dr, dt, chain, snd, all: ['dr', 'mod', 'rolltable', 'anim', 'wait', 'sound'].every(k => C.find(k)) };
  });
  ok(
    '/mod +3 — в корзину',
    cx.bm.some(x => /подготовка/.test(x[0]) && x[1] === 3),
    JSON.stringify(cx.bm)
  );
  ok('/dr череп — СП персонажа в чат', /СП, череп/.test(cx.dr) && /Страхолюд: СП \d/.test(cx.dr), cx.dr);
  ok('цепочка команд с /wait 300', cx.chain === 2 && cx.dt >= 280, JSON.stringify({ dt: cx.dt, n: cx.chain }));
  ok('/sound — встроенный звук по имени', !!cx.snd, String(cx.snd));
  ok('все новые команды в реестре', cx.all);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`otf1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
