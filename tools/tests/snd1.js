// Звук ведущего и экран ведущего: файл из tools/tests/fixtures/beep.wav, обстановка, громкость и выключение, эффект по кнопке
// и по Alt+1, обстановка боя, действие «Звук» у зоны-триггера; экран ведущего по Ctrl+G — карточки, порядок после
// перезагрузки, Esc, нет в окне игроков.
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/snd1.js; адрес — VTT_URL (по умолчанию 8765)
const path = require('path');
const { chromium } = require('playwright');
const URL0 = process.env.VTT_URL || 'http://localhost:8765/index.html',
  WAV = path.join(__dirname, 'fixtures', 'beep.wav');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }),
    p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(),
    errs = [];
  let fails = 0;
  const ok = (name, cond, info = '') => {
    if (!cond) fails++;
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  const snd = () => p.evaluate(() => VTT.Sound.state());
  p.on('pageerror', e => errs.push(e.message));
  p.setDefaultTimeout(5000);
  await p.goto(URL0);
  await p.evaluate(() => (localStorage.clear(), indexedDB.deleteDatabase('forge-audio')));
  await p.reload();
  await p.waitForTimeout(1500);
  try {
    // ---------- окно «Звук» с кнопки стола ----------
    await p.click('[data-mnuhsec="table"]').then(() => p.click('[data-go2="table"]'));
    await p.waitForTimeout(900);
    // 0.037: звук — вкладка «Музыка» боковой панели, оттуда — все настройки
    await p.click('[data-ttab="music"]');
    await p.click('[data-sndopen]');
    ok('кнопка стола открывает окно «Звук»', await p.isVisible('#mdl .snd'));
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-sk="files"]')]);
    await fc.setFiles(WAV);
    await p.waitForTimeout(500);
    const files = await p.evaluate(() => VTT.Sound.data.files.map(f => f.name + '|' + f.src.split(':')[0]));
    ok('файл добавлен (в браузере — IndexedDB)', files.length === 1 && files[0] === 'beep|idb', files.join());
    // набор обстановки с одной дорожкой
    await p.click('[data-sk="newset"]');
    await p.click('[data-sk="addtr"]');
    const setId = await p.evaluate(() => VTT.Sound.data.sets[0].id);
    await p.click(`.snd-set [data-sk="set"][data-id="${setId}"]`);
    await p.waitForTimeout(400);
    let s = await snd();
    ok('обстановка играет', s.playing === setId && s.live.length === 1, JSON.stringify(s));
    // громкость и выключение
    await p.$eval('#mdl [data-sv="vol"]', el => {
      el.value = '0.5';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    s = await snd();
    ok('общая громкость меняется', s.vol === 0.5 && s.gain === 0.5, JSON.stringify(s));
    await p.click('#mdl [data-sk="mute"]');
    s = await snd();
    ok('звук выключается', s.mute === true && s.gain === 0);
    await p.click('#mdl [data-sk="mute"]');
    // эффект: кнопка и Alt+1
    await p.click('[data-sk="newfx"]');
    const fxId = await p.evaluate(() => VTT.Sound.data.fx[0].id);
    await p.selectOption(`[data-sv="fxkey"][data-id="${fxId}"]`, '1');
    await p.click(`.snd-row [data-sk="fx"][data-id="${fxId}"]`);
    await p.waitForTimeout(500);
    s = await snd();
    ok('эффект по кнопке играет без ошибок', s.last && s.last.id === fxId && !s.last.err, JSON.stringify(s.last));
    // саундпад: группа своего эффекта и встроенные звуки по группам
    await p.selectOption(`[data-sv="fxcat"][data-id="${fxId}"]`, 'magic');
    const pad = await p.evaluate(() => {
      const d = document.createElement('div');
      d.className = 'snd';
      document.body.appendChild(d);
      VTT.Sound.mount(d);
      const g = [...d.querySelectorAll('.snd-pg')].map(x => [x.querySelector('small').textContent, x.querySelectorAll('button').length]);
      d.remove();
      return { cat: VTT.Sound.data.fx[0].cat, g };
    });
    ok(
      'саундпад: свой эффект в выбранной группе, встроенные звуки по группам',
      pad.cat === 'magic' && pad.g.some(([n, c]) => n === 'Магия' && c === 10) && pad.g.some(([n]) => n === 'Огнестрельное оружие'),
      JSON.stringify(pad)
    );
    // обстановка боя: второй набор
    await p.click('[data-sk="newset"]');
    const fightId = await p.evaluate(() => VTT.Sound.data.sets[1].id);
    await p.click(`.snd-set [data-sk="addtr"][data-id="${fightId}"]`);
    await p.selectOption('[data-sv="combat"]', fightId);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok('Esc закрывает окно «Звук»', !(await p.$('#mdl')));
    const t0 = (await snd()).last.t;
    await p.keyboard.press('Alt+1');
    await p.waitForTimeout(300);
    ok('Alt+1 играет эффект', (await snd()).last.t > t0);
    await p.evaluate(() => (VTT.Table._dbg().sc.combat.on = true));
    await p.waitForTimeout(1300);
    ok('начало боя включает обстановку боя', (await snd()).playing === fightId);
    await p.evaluate(() => (VTT.Table._dbg().sc.combat.on = false));
    await p.waitForTimeout(1300);
    ok('конец боя возвращает прежнюю обстановку', (await snd()).playing === setId);

    // ---------- зона-триггер «Звук» ----------
    await p.click('[data-tui="left"]');
    await p.click('button:has-text("Статист")');
    await p.click('[data-tui="left"]');
    await p.waitForTimeout(300);
    const pt = (wx, wy) =>
      p.evaluate(
        ([wx, wy]) => {
          const { view } = VTT.Table._dbg(),
            r = document.querySelector('.tb-cv').getBoundingClientRect();
          return [r.x + view.x + wx * view.s, r.y + view.y + wy * view.s];
        },
        [wx, wy]
      );
    await p.click('[data-ttool="draw"]');
    await p.selectOption('[data-tsel="draw"]', 'rect');
    const [ax, ay] = await pt(420, 100),
      [bx, by] = await pt(700, 400);
    await p.mouse.move(ax, ay);
    await p.mouse.down();
    await p.mouse.move(bx, by, { steps: 4 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    // 0.037: свойства рисунка — во вкладке «Выбранное» боковой панели
    if (await p.$eval('[data-tpane="token"]', x => x.hidden)) await p.click('[data-ttab="token"]');
    await p.click('summary:has-text("Зона-триггер")');
    await p.selectOption('[data-td="trig"]', 'snd');
    await p.waitForTimeout(300);
    await p.selectOption('[data-td="tsnd"]', 'fx:' + fxId);
    await p.click('[data-ttool="select"]');
    const tk = await p.evaluate(() => {
        const t = VTT.Table._dbg().sc.tokens[0];
        return [t.x + (t.size * 70) / 2, t.y + (t.size * 70) / 2];
      }),
      [gx, gy] = await pt(...tk),
      [zx, zy] = await pt(560, 250),
      t1 = (await snd()).last.t;
    await p.mouse.move(gx, gy);
    await p.mouse.down();
    await p.mouse.move(zx, zy, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(500);
    s = await snd();
    ok('зона-триггер включает звук', s.last.id === fxId && s.last.t > t1, JSON.stringify(s.last));

    // ---------- экран ведущего ----------
    await p.evaluate(() => {
      const c = VTT.Lore.newCampaign('Проверка звука');
      c.pages = c.pages || [];
      c.pages.push({ id: 'pg1', title: 'Таверна', html: '<p>Тихая таверна у реки</p>' });
      c.chron = { gens: [{ name: 'Погода', rows: 'Дождь\nСолнце' }] };
      VTT.Lore.save();
    });
    await p.waitForTimeout(600);
    await p.click('#goHome');
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+g');
    await p.waitForTimeout(500);
    const kinds = () => p.$$eval('#gmscreen .gms-card', L => L.map(x => x.querySelector('header b').textContent));
    ok('Ctrl+G открывает экран ведущего', await p.isVisible('#gmscreen'));
    ok('по умолчанию: заметки, отряд, звук', (await kinds()).join() === 'Заметки сессии,Сводка отряда,Звук', (await kinds()).join());
    // без кампании — все персонажи; хиты берутся у движка системы
    await p.selectOption('[data-gs="camp"]', '');
    await p.waitForTimeout(1500);
    const party = await p.textContent('#gmscreen .gms-card:nth-child(2)'),
      nChars = await p.evaluate(async () => (await api.charList()).length);
    ok('сводка отряда: хиты персонажей', nChars ? /\d+ \/ \d+/.test(party) : /нет персонажей/.test(party), party.slice(0, 120));
    await p.selectOption('[data-gs="camp"]', { label: 'Проверка звука' });
    await p.waitForTimeout(400);
    await p.selectOption('[data-gs="add"]', 'lore');
    await p.selectOption('[data-gs="add"]', 'gen');
    await p.waitForTimeout(300);
    ok('карточка лора показывает страницу', /Тихая таверна/.test(await p.textContent('#gmscreen')));
    await p.click('#gmscreen .gms-card:last-child [data-gk="roll"][data-n="1"]');
    ok('генератор бросает', /Дождь|Солнце/.test(await p.textContent('#gmscreen .gms-card:last-child .ch-gres')));
    await p.fill('#gmscreen [data-gc="text"]', 'Не забыть про ключ');
    await p.click('#gmscreen .gms-card:first-child [data-gk="del"]');
    await p.click('#gmscreen .gms-card:last-child [data-gk="left"]');
    const before = (await kinds()).join();
    ok('карточки добавляются, убираются и двигаются', before === 'Сводка отряда,Звук,Генератор,Страница лора', before);
    await p.click('#gmscreen .gms-card:nth-child(2) [data-sk="fx"]');
    ok('звук работает из карточки', (await snd()).last.id === fxId);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    ok('Esc закрывает экран ведущего', !(await p.$('#gmscreen')));
    await p.reload();
    await p.waitForTimeout(1500);
    await p.click('#gmsBtn');
    await p.waitForTimeout(600);
    ok('раскладка кампании сохраняется после перезагрузки', (await kinds()).join() === before, (await kinds()).join());
    await p.keyboard.press('Control+g');
    await p.waitForTimeout(200);
    ok('Ctrl+G закрывает экран', !(await p.$('#gmscreen')));
    // окно игроков
    await p.goto(URL0 + '?player=1');
    await p.waitForTimeout(1200);
    await p.keyboard.press('Control+g');
    await p.waitForTimeout(400);
    ok('в окне игроков экрана ведущего нет', !(await p.$('#gmscreen')) && !(await p.$('#gmsBtn')));
  } catch (e) {
    fails++;
    console.log('STEP', e.message.split('\n')[0]);
  }
  errs.forEach(e => console.log('PE', e));
  console.log(fails || errs.length ? `ИТОГ: ошибок ${fails + errs.length}` : 'ИТОГ: все проверки пройдены');
  await b.close();
  process.exit(fails || errs.length ? 1 : 0);
})();
