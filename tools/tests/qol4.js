// Удобства 0.036h, часть 2 — стол и ведущий: напоминания в начале хода, таймер хода, таблицы, случайные имена у токена и НИП,
// итоги сессии, заготовки сцены, избранное в окне персонажа, журнал боев.
// Запуск (нужен сервер на 8765): node tools/tests/qol4.js
const { chromium } = require('playwright');
const BASE = (process.env.VTT_URL || 'http://localhost:8765').replace(/\/index\.html$/, '') + '/index.html';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const res = [],
    errs = [];
  const ok = (name, cond, info = '') => {
    res.push({ name, ok: !!cond });
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  p.on('pageerror', e => errs.push('PE ' + e.message));
  p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(5000);
  const wait = ms => p.waitForTimeout(ms);
  const tab = async k => {
    if (!(await p.$eval(`[data-tpane="${k}"]`, x => !x.hidden))) await p.click(`[data-ttab="${k}"]`);
    await wait(200);
  };
  const closeMdl = async () => {
    await p.evaluate(() => document.querySelectorAll('#mdl, .cs-win').forEach(x => x.remove()));
    await wait(100);
  };
  const chat = () => p.evaluate(() => Chat.msgs.map(m => ({ who: m.who, text: m.text, vis: m.vis, kind: m.kind })));
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  // поля выбранного токена — в окнах «Настройки токена» и мини-листе (tok-ui.js открывает нужное)
  require('./tok-ui').tokUI(p);
  await p.reload();
  await wait(1500);
  try {
    // ---------- персонаж GURPS с луком и колчаном, кампания с идущей сессией ----------
    await p.evaluate(async () => {
      const S = await Sys.get('gurps4'),
        E = Sys.eng(S),
        c = { id: 'qa', name: 'Лучница', system: 'gurps4', data: E.blank(S) };
      E.take(S, c, { raw: S.lib.equipment.find(x => x.name === 'Longbow'), type: 'item' });
      E.take(S, c, { raw: S.lib.skills.find(x => x.name === 'Bow'), type: 'skill' });
      const bow = c.data.equip[0];
      bow.uid = bow.uid || 'bow1';
      c.data.equip.push({ id: 'q1', uid: 'q1', name: 'Колчан', qty: 1, equipped: true, mag: { cap: 20, cur: 2, wpn: bow.uid } });
      bow.loaded = 'q1';
      c.data.conds = [
        { id: 'burning', n: 0, rounds: 0 },
        { id: 'stun', n: 0, rounds: 1 },
      ];
      await api.charSave(c);
      await Lore.ensure();
      const B = Lore.newCampaign('Проба пера', 'gurps4');
      B.chron = {
        sess: [
          { id: 's1', n: 1, title: 'Сессия 1', date: '2026-11-29', status: 'playing', t0: Date.now() - 60000, min: 0, html: '', gm: '' },
        ],
      };
      Lore.save();
      await Lore.flush();
      window.__camp = B.id;
    });
    const camp = await p.evaluate(() => window.__camp);
    await p.evaluate(async id => (await go('table', { tableCamp: id }), VTT.Table.openAll()), camp);
    await wait(2000);
    await p.evaluate(async () => {
      const K = Table.kit,
        sc = Table._dbg().sc;
      await K.need(['qa']);
      sc.tokens.push({ id: 't1', name: 'Лучница', charId: 'qa', size: 1, x: 280, y: 280, vision: { dark: 0 }, light: { dim: 0 } });
      sc.tokens.push({
        id: 't2',
        name: 'Гоблин',
        size: 1,
        x: 420,
        y: 280,
        hp: { v: 0, max: 6 },
        conds: [{ id: 'bleeding', n: 0, rounds: 3 }],
        vision: { dark: 0 },
        light: { dim: 0 },
      });
      K.save();
      K.panel();
      K.draw();
    });
    await wait(400);
    // ---------- настройки стола ----------
    await tab('settings');
    ok(
      'настройки стола: «Напоминания в начале хода» и таймер',
      (await p.$('.tb-set [data-qset="remind"]')) && (await p.$('.tb-set [data-qset="timer"]'))
    );
    ok(
      'напоминания включены по умолчанию, таймер выключен',
      (await p.$eval('.tb-set [data-qset="remind"]', x => x.checked)) && !(await p.$eval('.tb-set [data-qset="timer"]', x => x.checked))
    );
    // ---------- 3. напоминания ----------
    const N = await p.evaluate(() => Turn.notes(Table._dbg().sc.tokens[0]).map(x => x[0]));
    ok(
      'напоминание: состояние с уроном каждый ход',
      N.some(s => /Горит — действует каждый ход/.test(s)),
      N.join(' | ')
    );
    ok(
      'напоминание: состояние, которое заканчивается',
      N.some(s => /Оглушен — последний раунд/.test(s))
    );
    ok(
      'напоминание: мало выстрелов у заряженного оружия',
      N.some(s => /мало выстрелов — 2 из 20/.test(s))
    );
    const N2 = await p.evaluate(() => Turn.notes(Table._dbg().sc.tokens[1]).map(x => x[0]));
    ok(
      'напоминание статиста: срок состояния и хиты на нуле',
      N2.some(s => /Кровотечение — осталось раундов: 3/.test(s)) && N2.some(s => /Хиты на нуле/.test(s)),
      N2.join(' | ')
    );
    await tab('combat');
    ok('таймер: выключен — строки во вкладке «Бой» нет', !(await p.$('[data-ttimer]')));
    await p.click('[data-tcstart]');
    await wait(900);
    const c0 = (await chat()).length;
    await p.evaluate(() => {
      const sc = Table._dbg().sc;
      sc.combat.mode = 'init';
      sc.combat.list.forEach((x, i) => (x.init = 10 - i));
      sc.combat.active = null;
      Table.kit.panel();
    });
    await p.click('[data-tcnext]');
    await wait(1100);
    let M = await chat();
    const act = await p.evaluate(() => Table._dbg().sc.combat.active);
    const mine = M.slice(c0).filter(m => /^Ход: /.test(m.who || ''));
    ok('напоминание: в начале хода запись в чате', mine.length === 1 && mine[0].kind === 'sys', JSON.stringify(mine).slice(0, 160));
    ok(
      'напоминание: заметка у токена, мышь не перехватывает',
      (await p.$('.turn-note')) && (await p.$eval('.turn-note', x => getComputedStyle(x).pointerEvents)) === 'none'
    );
    ok(
      'напоминание: о персонаже — по режиму чата, о статисте — только ведущему',
      mine[0].vis === (act === 't1' ? 'open' : 'gm'),
      act + ' ' + mine[0].vis
    );
    await p.click('[data-tcnext]');
    await wait(1100);
    M = await chat();
    const mine2 = M.slice(c0).filter(m => /^Ход: /.test(m.who || ''));
    ok(
      'напоминание: следующий ход — следующая запись, для статиста видна только ведущему',
      mine2.length === 2 && mine2.some(m => m.who === 'Ход: Гоблин' && m.vis === 'gm')
    );
    // выключить
    await p.evaluate(() => Qol.set('remind', false));
    await p.click('[data-tcnext]');
    await wait(1100);
    ok(
      'напоминание: выключенное не пишет',
      (await chat()).slice(c0).filter(m => /^Ход: /.test(m.who || '')).length === 2 && !(await p.$('.turn-note'))
    );
    await p.evaluate(() => Qol.set('remind', true));
    // ---------- 7. таймер ----------
    await p.evaluate(() => {
      Qol.set('timerSec', 10);
      Qol.set('timer', true);
    });
    await wait(700);
    ok('таймер: строка во вкладке «Бой»', await p.$('.tb-cb [data-ttimer]'));
    await p.click('[data-tcnext]');
    await wait(1300);
    const t1 = await p.$eval('[data-ttimer] .tt-n', x => x.textContent);
    ok('таймер: отсчет идет с начала хода', /^0:(0\d|10)$/.test(t1), t1);
    const actB = await p.evaluate(() => Table._dbg().sc.combat.active);
    await p.evaluate(() => (Turn._tm.t0 = Date.now() - 11000));
    await wait(700);
    ok(
      'таймер: время вышло — мягкая подсветка',
      (await p.$eval('[data-ttimer]', x => x.classList.contains('over'))) &&
        /время вышло/.test(await p.$eval('[data-ttimer] .tt-n', x => x.textContent))
    );
    ok('таймер: ход сам не заканчивается', (await p.evaluate(() => Table._dbg().sc.combat.active)) === actB);
    await p.click('[data-qol="timerReset"]');
    await wait(500);
    ok('таймер: «заново» сбрасывает отсчет', !(await p.$eval('[data-ttimer]', x => x.classList.contains('over'))));
    ok('таймер: звук — из эффектов окна «Звук», по умолчанию без звука', (await p.evaluate(() => Qol.get('timerSnd'))) === '');
    await p.evaluate(() => Qol.set('timer', false));
    await wait(600);
    ok('таймер: выключается настройкой', !(await p.$('[data-ttimer]')));
    // шпаргалка со стола
    await p.click('.tb-cb [data-qol="cheat"]');
    await wait(500);
    ok('шпаргалка: со стола открывается по системе кампании', (await p.$eval('.cs-body', x => x.dataset.cseng)) === 'gurps4');
    await closeMdl();
    // ---------- имя токена ----------
    await p.evaluate(() => {
      const d = Table._dbg();
      d.ts.sel = d.sc.tokens[1];
      Table.kit.panel();
    });
    await tab('token');
    await wait(400);
    ok('имя: кнопка у имени токена', await p.$('.tb-r input[data-tt="name"] + .ng-b'));
    await p.click('.tb-r input[data-tt="name"] + .ng-b');
    await wait(500);
    const tn = await p.evaluate(() => Table._dbg().sc.tokens[1].name);
    ok('имя: токен получил случайное имя', tn && tn !== 'Гоблин', tn);
    // ---------- закончить бой: журнал боев ----------
    await p.evaluate(() => {
      const sc = Table._dbg().sc;
      sc.tokens[1].conds.push({ id: 'dead', n: 0, rounds: 0 });
      sc.combat.round = 3;
    });
    await wait(600);
    await tab('combat');
    await p.click('[data-tcend]');
    await wait(1200);
    const log = await p.evaluate(() => Turn.log());
    ok(
      'журнал боев: запись с раундами, участниками и поверженными',
      log.length === 1 && log[0].rounds === 3 && log[0].who.length === 2 && log[0].down.length === 1,
      JSON.stringify(log).slice(0, 200)
    );
    // ---------- 5. таблицы ----------
    await tab('journal');
    ok(
      'таблицы и итоги: кнопки во вкладке «Журналы»',
      (await p.$('.tb-jr [data-qol="tables"]')) && (await p.$('.tb-jr [data-qol="recap"]'))
    );
    await p.click('.tb-jr [data-qol="tables"]');
    await wait(500);
    ok('таблицы: пустое состояние с подсказкой', /Таблиц пока нет/.test(await p.$eval('.rt-side', x => x.textContent)));
    for (const n of ['Встречи', 'Добыча', 'Погода', 'Слухи']) {
      await p.click(`[data-rt="starter"][data-n="${n}"]`);
      await wait(150);
    }
    const st = await p.evaluate(() => RTables.data.tables.map(t => [t.name, t.rows]));
    ok(
      'таблицы: четыре заготовки с нейтральными названиями, строки помечены как примеры',
      st.length === 4 && st.every(([, r]) => r.split('\n').every(l => /Пример:/.test(l)))
    );
    await p.evaluate(() => {
      const T = RTables.data.tables;
      T[2].rows = '1 | ясно';
      T[0].rows = '5 | Патруль, погода: [[Погода]], число: [1d1+2]\n0 | никогда';
      T[1].mode = 'range';
      T[1].dice = '1d2';
      T[1].rows = '1-2 | находка\n3 - 9 | не выпадет\nсломанная строка';
    });
    const before = (await chat()).length;
    await p.evaluate(() => (Dice.vis = 'gm'));
    await p.click('.rt-l li:first-child [data-rt="roll"]');
    await wait(500);
    // итог остается в окне, в чат — кнопкой (замечание автора 27.12.2026)
    ok('таблицы: бросок из окна сам в чат не пишет', (await chat()).length === before);
    await p.click('.rt-res [data-rt="tell"]');
    await wait(400);
    M = await chat();
    const tm = M[M.length - 1];
    ok('таблицы: веса, вложенная таблица и кубы в строке', tm.text === 'Патруль, погода: ясно, число: 3', tm.text);
    ok('таблицы: итог в чате с режимом видимости чата', M.length === before + 1 && tm.who === 'Таблица: Встречи' && tm.vis === 'gm');
    await p.evaluate(() => (Dice.vis = 'open'));
    const rg = await p.evaluate(() => Array.from({ length: 20 }, () => RTables.pick(RTables.data.tables[1])));
    ok(
      'таблицы: диапазоны кубов',
      rg.every(s => /^\((1|2)\) находка$/.test(s)),
      rg[0]
    );
    ok('таблицы: нераспознанная строка названа', (await p.evaluate(() => RTables.parse(RTables.data.tables[1]).bad.join())) === '3');
    const csv = await p.evaluate(() => RTables.toCsv(RTables.data.tables[0]));
    const back = await p.evaluate(c => RTables.fromCsv('Мои встречи.csv', 'вес;текст\r\n' + c + '\r\n1-3;Диапазон'), csv);
    ok(
      'таблицы: CSV туда и обратно',
      /^5;"Патруль/.test(csv) && back.name === 'Мои встречи' && back.rows.split('\n').length === 3 && back.mode === 'range',
      back.rows
    );
    // экспорт JSON и импорт через заглушки файлов
    const exp = await p.evaluate(async () => {
      let saved = null;
      const os = api.saveText,
        oo = api.openText;
      api.saveText = async (n, t) => (saved = { n, t });
      document.querySelector('[data-rt="expall"]').click();
      await new Promise(r => setTimeout(r, 200));
      const n0 = RTables.data.tables.length;
      api.openText = async () => ({ name: 'x.json', text: saved.t });
      document.querySelector('[data-rt="imp"]').click();
      await new Promise(r => setTimeout(r, 400));
      api.saveText = os;
      api.openText = oo;
      return { name: saved.n, kind: JSON.parse(saved.t).kind, n0, n1: RTables.data.tables.length };
    });
    ok('таблицы: экспорт и импорт JSON', exp.kind === 'rtables' && exp.n1 === exp.n0 * 2, JSON.stringify(exp));
    await p.fill('[data-rtf="name"]', 'Своя');
    await wait(400);
    ok(
      'таблицы: правка сохраняется в kv rtables',
      (await p.evaluate(() => api.kvGet('rtables', null))).tables.some(t => t.name === 'Своя')
    );
    await closeMdl();
    await p.evaluate(() => go('home'));
    await wait(900);
    // «Таблицы» — в разделе «Компендиум» новой главной (меню app-menu.js): плитка раздела
    await p.click('[data-mnuhsec="comp"]');
    await wait(300);
    ok('таблицы: плитка в разделе «Компендиум» главной', await p.$('#mmhPane [data-mnusub="comp|tables"]'));
    await p.click('#mmhPane [data-mnusub="comp|tables"]');
    await wait(400);
    ok('таблицы: с главной открываются в одно нажатие', await p.$('#mdl .rt'));
    await closeMdl();
    // ---------- 8. итоги сессии ----------
    await p.evaluate(() => {
      rollAny({ kind: 'gurps', target: 16, title: 'Лук', who: 'Лучница' });
      document.querySelector('#dice').hidden = true;
    });
    await p.evaluate(async () => {
      await Chat.add({ kind: 'roll', who: 'Лучница', title: 'Выстрел', total: 3, verdict: 'Критический успех', vis: 'open' });
      await Chat.add({
        kind: 'roll',
        who: 'Лучница',
        title: 'Старый бросок',
        total: 18,
        verdict: 'Критический провал',
        vis: 'open',
        t: Date.now() - 3600e3 * 5,
      });
    });
    await p.evaluate(id => go('chron', { chronBook: id, chronSec: 'sess', chronCur: 's1' }), camp);
    await wait(1500);
    ok('итоги: кнопка на странице сессии', await p.$('[data-qol="recap"][data-sess="s1"]'));
    await p.click('[data-qol="recap"][data-sess="s1"]');
    await wait(700);
    const dr = await p.$eval('.rc-t', x => x.value);
    ok(
      'итоги: участники и бой с раундами и поверженными',
      /Участники: .*Лучница/.test(dr) && /раундов 3/.test(dr) && /повержены: \S+/.test(dr),
      dr.slice(0, 300)
    );
    ok(
      'итоги: критические броски по итогу системы, только с отметки начала сессии',
      /Выстрел — Критический успех/.test(dr) && !/Старый бросок/.test(dr)
    );
    ok('итоги: броски по таблицам и честная строка про опыт', /Случайные таблицы:/.test(dr) && /записей о выдаче нет/.test(dr));
    ok('итоги: ничего не сохранено само', (await p.evaluate(id => Lore.book(id).chron.sess[0].html, camp)) === '');
    await p.fill('.rc-t', dr + '\nСвоя правка ведущего');
    await p.click('[data-rc="save"]');
    await wait(900);
    const html = await p.evaluate(id => Lore.book(id).chron.sess.find(x => x.id === 's1').html, camp);
    ok('итоги: после «Сохранить» текст с правкой лежит в итогах сессии', /Своя правка ведущего/.test(html) && /<p>Итоги сессии/.test(html));
    ok(
      'итоги: страница сессии показывает сохраненный текст',
      /Своя правка ведущего/.test(await p.$eval('.ch-ed', x => x.textContent).catch(() => ''))
    );
    // имя НИП в хронике
    await p.evaluate(async id => (await go('table', { tableCamp: id }), VTT.Table.openAll()), camp);
    await wait(1800);
    // ---------- 9. заготовки сцены ----------
    await tab('scenes');
    await p.click('[data-tsctab="main"]');
    await wait(200);
    await p.click('.tb-scpre > summary');
    await wait(300);
    const names = await p.$$eval('.sp-l li b', L => L.map(x => x.textContent));
    ok(
      'заготовки: четыре встроенные',
      ['Ночь под открытым небом', 'Подземелье с факелами', 'Помещение днем', 'Туманное утро'].every(n => names.includes(n)),
      names.join(', ')
    );
    ok('заготовки: пустое состояние своих', /Своих заготовок пока нет/.test(await p.$eval('.sp-box', x => x.textContent)));
    ok(
      'заготовки: встроенные собраны только из настроек сцены, без чисел света',
      await p.evaluate(() => ScenePresets.BUILTIN.every(b => !('defLight' in b.v) && !('defSight' in b.v)))
    );
    await p.click('[data-qol="spApply"][data-id="b-dungeon"]');
    await wait(500);
    let sc = await p.evaluate(() => JSON.parse(JSON.stringify(Table._dbg().sc, (k, v) => (k === 'explored' ? undefined : v))));
    ok('заготовки: «Подземелье» — полная темнота без общего света', sc.darkness === 1 && sc.globalLight === false && sc.fog === true);
    await p.click('[data-qol="spApply"][data-id="b-mist"]');
    await wait(500);
    sc = await p.evaluate(() => JSON.parse(JSON.stringify(Table._dbg().sc, (k, v) => (k === 'explored' ? undefined : v))));
    ok(
      'заготовки: «Туманное утро» — погода «туман»',
      sc.weather && sc.weather.kind === 'fog' && sc.darkness === 0.2 && sc.globalLight === true
    );
    ok('заготовки: токены и стены не тронуты', sc.tokens.length === 2);
    // своя заготовка
    await p.evaluate(() => {
      window.__ownDialogs = true;
      const s = Table._dbg().sc;
      s.darkness = 0.45;
      s.weather = { kind: 'snow', n: 0.3 };
    });
    await p.click('[data-qol="spSave"]');
    await wait(300);
    await p.fill('.ask-in', 'Снежный вечер');
    await p.keyboard.press('Enter');
    await wait(500);
    ok(
      'заготовки: своя сохранена в kv scene-presets',
      (await p.evaluate(() => api.kvGet('scene-presets', []))).some(x => x.name === 'Снежный вечер' && x.v.darkness === 0.45)
    );
    await p.click('[data-qol="spApply"][data-id="b-room"]');
    await wait(400);
    // на другую сцену
    await p.evaluate(() => {
      const d = Table._dbg(),
        K = Table.kit,
        s = K.blankScene('Вторая');
      s.camp = d.store.camp;
      d.store.scenes.push(s);
      window.__s2 = s.id;
      const own = ScenePresets.all().find(x => x.name === 'Снежный вечер');
      ScenePresets.apply(own.id, s);
    });
    await wait(400);
    const s2 = await p.evaluate(() => Table._dbg().store.scenes.find(s => s.id === window.__s2));
    ok('заготовки: своя применяется к любой сцене', s2.darkness === 0.45 && s2.weather.kind === 'snow');
    // ---------- избранное в окне персонажа ----------
    await p.evaluate(async () => {
      await api.kvSet('favs', {
        qa: [
          {
            k: 'w:Лук',
            name: 'Лук',
            val: '12',
            tab: '',
            hot: { kind: 'roll', spec: { kind: 'gurps', target: 12, title: 'Лук' }, name: 'Лук', charId: 'qa' },
          },
        ],
      });
    });
    await p.reload();
    await wait(1500);
    await p.evaluate(async id => (await go('table', { tableCamp: id }), VTT.Table.openAll()), camp);
    await wait(1800);
    await p.evaluate(() => Quick.win('qa'));
    await wait(900);
    ok('избранное: блок в плавающем окне персонажа', await p.$('.qwin .fav-q [data-favrun]'));
    const r0 = await p.evaluate(() => rollLog.length);
    await p.click('.qwin .fav-q [data-favrun]');
    await wait(600);
    ok(
      'избранное: бросок из окна персонажа',
      (await p.evaluate(() => rollLog.length)) === r0 + 1 && (await p.evaluate(() => rollLog[0].title)) === 'Лук'
    );
    await p.evaluate(() => {
      document.querySelector('#dice').hidden = true;
      Quick.winClose('qa');
    });
    // ---------- узкий экран ----------
    await p.setViewportSize({ width: 390, height: 800 });
    await p.evaluate(() => Qol.run('tables'));
    await wait(500);
    ok(
      '390 px: окно таблиц в одну колонку, без горизонтальной прокрутки',
      (await p.evaluate(() => document.documentElement.scrollWidth)) <= 392 &&
        (await p.$eval('.rt', x => getComputedStyle(x).gridTemplateColumns.split(' ').length)) === 1
    );
    await closeMdl();
    await p.evaluate(() => Qol.run('recap'));
    await wait(600);
    ok('390 px: окно итогов помещается', (await p.$eval('#mdl .mdl-b', x => x.getBoundingClientRect().width)) <= 390);
    await closeMdl();
  } catch (e) {
    ok('сценарий дошел до конца', false, e.message.split('\n')[0]);
  }
  ok('нет ошибок в консоли', !errs.length, errs.slice(0, 4).join(' | '));
  const bad = res.filter(r => !r.ok);
  console.log(`\nqol4: ${res.length - bad.length} из ${res.length} OK`);
  await b.close();
  process.exit(bad.length ? 1 : 0);
})();
