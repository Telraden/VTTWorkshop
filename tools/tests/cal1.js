// Календарь на столе (задача З, 0.041): окно «Календарь» (app/table-cal.js), минуты в календаре кампании, луны Тамриэля,
// пропуск времени ведущим, события по щелчку на день, «скрыто от игроков», Ctrl+Z в окне, окно игрока только для чтения.
// Луны Тамриэля (Skyrim Lunar Calendar by LeftoverPat): Массер и Секунда, цикл 24 дня; полнолуние Массера с 17 Последнего зерна 201,
// у Секунды на день раньше; новолуние Массера 30 Последнего зерна; снова полнолуние 11 Огня очага.
// Запуск: сервер на 8765 (node tools/tests/serve.js), затем node tools/tests/cal1.js. Снимки: _cal-gm.png и _cal-player.png в корне.
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const path = require('path');
const BASE = 'http://localhost:8765/index.html';
const OUT = path.join(__dirname, '..', '..');
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''));
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  const h = await ctx.newPage();
  h.on('pageerror', e => errs.push('ведущий: ' + e.message));
  h.on('console', m => m.type() === 'error' && errs.push('ведущий CE: ' + m.text()));
  const W = (ms = 400) => h.waitForTimeout(ms);
  await h.goto(BASE);
  await h.evaluate(() => localStorage.clear());
  await h.reload();
  await W(1500);
  // ---------- короткие дни недели (замечание автора 27.12.2026: «ну пн пт чт») ----------
  const wds = await h.evaluate(async () => {
    const { wdShorts } = await import('./cal-calc.js');
    return [
      ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'],
      ['Moonday', 'Toilday', 'Wealday', 'Oathday', 'Fireday', 'Starday', 'Sunday'],
      ['1-й день декады', '2-й день декады', '10-й день декады'],
      ['День Луны', 'День Земли', 'День Огня'],
      ['Солнцедень', 'Солнцеворот', 'Лунодень'],
    ].map(w => wdShorts(w).join(' '));
  });
  ok('дни недели: Пн Вт Ср Чт Пт Сб Вс', wds[0] === 'Пн Вт Ср Чт Пт Сб Вс', wds[0]);
  ok('свои дни недели сокращены различимо', wds[1] === 'Moo Toi Wea Oat Fir Sta Sun' && wds[2] === '1-й 2-й 10-й' && wds.slice(3).every(x => new Set(x.split(' ')).size === 3), wds.slice(1)); // prettier-ignore
  // ---------- расчеты: фазы лун Тамриэля по готовому календарю ----------
  const calc = await h.evaluate(async () => {
    const C = await import('./cal-calc.js'),
      { CalEdit } = await import('./cal-edit.js'),
      P = await CalEdit.presets(),
      K = (P.find(x => x[0] === 'tes') || [])[2];
    if (!K) return null;
    const at = (m, d) => ({ y: 201, m, d, h: 8 }),
      ph = (t, i) => C.phase(K, t, K.moons[i]);
    const plus = C.addHours(K, { y: 201, m: 7, d: 17, h: 8 }, 1 / 6),
      wrap = C.addHours(K, { y: 201, m: 11, d: 31, h: 23, min: 55 }, 10 / 60),
      back = C.addHours(K, { y: 201, m: 0, d: 1, h: 0, min: 5 }, -10 / 60);
    return {
      name: K.name,
      moons: K.moons.map(m => m.name + ' ' + m.cycle),
      m16: [ph(at(7, 16), 0), ph(at(7, 16), 1)],
      m17: [ph(at(7, 17), 0), ph(at(7, 17), 1)],
      m19: [ph(at(7, 19), 0), ph(at(7, 19), 1)],
      m20: ph(at(7, 20), 0),
      m30: ph(at(7, 30), 0),
      h11: ph(at(8, 11), 0),
      plus: [plus.h, plus.min, C.hm(plus)],
      wrap: [wrap.y, wrap.m, wrap.d, C.hm(wrap)],
      back: [back.y, back.m, back.d, C.hm(back)],
      old: C.hm({ h: 7 }),
    };
  });
  ok(
    'Тамриэль: Массер и Секунда, цикл 24 дня',
    calc && calc.name === 'Тамриэль' && calc.moons.join() === 'Массер 24,Секунда 24',
    calc && calc.moons
  );
  ok('17 Последнего зерна 201: полнолуние у обеих лун', calc && calc.m17.join() === 'Полнолуние,Полнолуние', calc && calc.m17);
  ok(
    '16 Последнего зерна: Секунда уже полная, Массер еще нет',
    calc && calc.m16[1] === 'Полнолуние' && calc.m16[0] !== 'Полнолуние',
    calc && calc.m16
  );
  ok(
    '19-го последний полный день Массера, 20-го убывает',
    calc && calc.m19[0] === 'Полнолуние' && calc.m19[1] !== 'Полнолуние' && calc.m20 === 'Убывающая луна',
    calc && [calc.m19, calc.m20]
  );
  ok('30 Последнего зерна: новолуние Массера', calc && calc.m30 === 'Новолуние', calc && calc.m30);
  ok('11 Огня очага: снова полнолуние Массера', calc && calc.h11 === 'Полнолуние', calc && calc.h11);
  ok('+10 мин — 08:10, а не дробный час', calc && calc.plus[0] === 8 && calc.plus[1] === 10 && calc.plus[2] === '08:10', calc && calc.plus);
  ok(
    'минуты через полночь и Новый год, вперед и назад; старое время без минут — 07:00',
    calc && calc.wrap.join() === '202,0,1,00:05' && calc.back.join() === '200,11,31,23:55' && calc.old === '07:00',
    calc && [calc.wrap, calc.back, calc.old]
  );
  // ---------- кампания с календарем Тамриэля, стол ----------
  const camp = await h.evaluate(async () => {
    const { CalEdit } = await import('./cal-edit.js'),
      K = (await CalEdit.presets()).find(x => x[0] === 'tes')[2];
    await Lore.ensure();
    const B = Lore.newCampaign('Небесный край', 'fom2');
    B.cal = JSON.parse(JSON.stringify(K));
    Lore.save();
    await Lore.flush();
    await api.kvSet('cal:' + B.id, {
      y: 201,
      m: 7,
      d: 17,
      h: 8,
      log: [],
      stamp: Date.now(),
      events: [
        { d: 18, m: 7, text: 'Ярмарка в Вайтране' },
        { d: 20, m: 7, y: 201, text: 'Засада у моста', hid: 1 },
      ],
    });
    return B.id;
  });
  await h.evaluate(async id => (await go('table', { tableCamp: id }), VTT.Table.openAll && VTT.Table.openAll()), camp);
  await W(2000);
  const rail = await h.$('.tb-rail [data-tcalopen]');
  ok('кнопка «Календарь» на полосе инструментов', !!rail);
  await h.click('.tb-rail [data-tcalopen]');
  await W(800);
  const kv = () => h.evaluate(async id => api.kvGet('cal:' + id, null), camp);
  const win = () =>
    h.evaluate(() => {
      const el = document.querySelector('.tcal');
      if (!el) return null;
      return {
        name: el.querySelector('.tcal-nm').textContent,
        clock: (el.querySelector('.tcal-clock') || {}).textContent || '',
        now: (el.querySelector('.tcal-now') || {}).innerText || '',
        moons: [...el.querySelectorAll('.tcal-mn')].map(x => x.innerText.replace(/\s+/g, ' ').trim()),
        icons: el.querySelectorAll('.tcal-mn svg').length,
        today: (el.querySelector('.tcal-c.now b') || {}).textContent || '',
        evDays: [...el.querySelectorAll('.tcal-c.ev b')].map(x => x.textContent),
        cells: el.querySelectorAll('.tcal-c:not(.tcal-e)').length,
        up: [...el.querySelectorAll('.tcal-up li')].map(x => x.innerText),
        skips: [...el.querySelectorAll('[data-tcalskip]')].map(x => x.textContent),
        nav: (el.querySelector('.tcal-nav b') || {}).textContent || '',
      };
    });
  let w = await win();
  ok('окно: название календаря и часы', w && w.name === 'Тамриэль' && w.clock === '08:00', w && [w.name, w.clock]);
  ok('окно: дата с эрой', w && /17 Последнего зерна 3Э 201/.test(w.now), w && w.now);
  ok('окно: луны со значком и фазой', w && w.icons === 2 && w.moons.join(' | ') === 'Массер Полнолуние | Секунда Полнолуние', w && w.moons);
  ok(
    'окно: сетка месяца, сегодня 17, дни событий 18 и 20',
    w && w.cells === 31 && w.today === '17' && w.evDays.join() === '18,20',
    w && [w.cells, w.today, w.evDays]
  );
  ok(
    'окно: ближайшие события по порядку',
    w && /Ярмарка в Вайтране/.test(w.up[0]) && /Засада у моста/.test(w.up[1]) && /скрыто/.test(w.up[1]),
    w && w.up
  );
  ok('окно: кнопки пропуска у ведущего', w && w.skips.join() === '+1 мин,+10 мин,+1 ч,+8 ч,+12 ч,+1 сутки', w && w.skips);
  // ---------- игрокам: календарь без скрытых событий ----------
  const pub = await h.evaluate(async () => (await import('./table-state.js')).TS.calPub);
  ok(
    'игрокам уходит календарь без скрытого события',
    pub &&
      pub.K.name === 'Тамриэль' &&
      pub.t.events.length === 1 &&
      pub.t.events[0].text === 'Ярмарка в Вайтране' &&
      !JSON.stringify(pub).includes('Засада'),
    pub && pub.t.events
  );
  // ---------- пропуск времени ----------
  await h.evaluate(async () => {
    const { bus } = await import('./reg.js');
    window.__tp = [];
    bus.on('timePass', d => window.__tp.push(d.min));
  });
  const skip = async lbl => {
    await h.click(`.tcal [data-tcalskip]:text-is("${lbl}")`);
    await W(700);
  };
  await skip('+10 мин');
  let k = await kv();
  ok('+10 мин: 08:10 в календаре кампании', k.h === 8 && k.min === 10 && (await win()).clock === '08:10', [k.h, k.min]);
  await skip('+1 мин');
  await skip('+1 ч');
  k = await kv();
  ok('+1 мин и +1 ч: 09:11', k.h === 9 && k.min === 11 && (await win()).clock === '09:11', [k.h, k.min]);
  await h.click('.tcal [data-tcalto="7"]');
  await W(700);
  k = await kv();
  w = await win();
  ok(
    '«Утро»: 18-е, 07:00, «Наступило: Ярмарка»',
    k.d === 18 && k.h === 7 && !k.min && w.today === '18' && /Наступило: Ярмарка в Вайтране/.test(await h.textContent('#toast')),
    [k.d, k.h, k.min, await h.textContent('#toast')]
  );
  const tp = await h.evaluate(() => window.__tp);
  ok('каждый пропуск — событие timePass с минутами (сроки состояний)', tp.join() === '10,1,60,1309', tp);
  // свое время: 90 минут
  const shift = async (n, u) => {
    await h.selectOption('.tcal [data-tcalu]', u);
    await h.fill('.tcal [data-tcaln]', n);
    await h.press('.tcal [data-tcaln]', 'Enter');
    await W(800);
  };
  await shift('90', 'min');
  k = await kv();
  ok('поле числа 90 мин (Enter): 08:30', k.h === 8 && k.min === 30, [k.h, k.min]);
  await shift('7', 'd');
  k = await kv();
  w = await win();
  ok('7 дн.: 25-е, окно идет за датой', k.d === 25 && k.m === 7 && w.today === '25', [k.d, k.m, w.today]);
  // темнота сцены по часам кампании: строка с минутами
  const sky = await h.evaluate(async () => {
    const { TS } = await import('./table-state.js');
    TS.sc.outdoor = true;
    await VTT.Table.kit.syncSun();
    return [TS.sc._hour, VTT.Table.kit.sunLine ? VTT.Table.kit.sunLine() : ''];
  });
  ok('сцена на улице берет время с минутами', sky[0] === '08:30', sky);
  // ---------- события по щелчку на день ----------
  await h.click('.tcal [data-tcalday="27"]');
  await W(300);
  await h.fill('.tcal [data-tcalnew]', 'Тайный сбор');
  await h.check('.tcal [data-tcalnewh]');
  await h.click('.tcal [data-tcalevadd]');
  await W(700);
  k = await kv();
  const ev27 = (k.events || []).find(e => e.text === 'Тайный сбор');
  ok('событие на день 27: в этом году, скрыто от игроков', ev27 && ev27.d === 27 && ev27.m === 7 && ev27.y === 201 && ev27.hid === 1, ev27);
  // день остался выбранным: правка его событий открыта
  ok('после добавления день 27 остается открытым', !!(await h.$('.tcal [data-tcalnew]')));
  await h.fill('.tcal [data-tcalnew]', 'Пир у ярла');
  await h.check('.tcal [data-tcalnewy]');
  await h.focus('.tcal [data-tcalnew]');
  await h.keyboard.press('Enter');
  await W(700);
  k = await kv();
  const pir = (k.events || []).find(e => e.text === 'Пир у ярла');
  ok('второе событие по Enter: каждый год, видно игрокам', pir && !pir.y && !pir.hid, pir);
  // правка: текст и «скрыто»
  const ix = (k.events || []).findIndex(e => e.text === 'Пир у ярла');
  await h.fill(`.tcal [data-tcalevt="${ix}"]`, 'Пир у ярла Балгруфа');
  // уход из поля — как у человека: change один раз
  await h.$eval(`.tcal [data-tcalevt="${ix}"]`, e => e.blur());
  await W(700);
  await h.check(`.tcal [data-tcalevh="${ix}"]`);
  await W(700);
  k = await kv();
  ok('правка события: текст и «скрыто от игроков»', k.events[ix].text === 'Пир у ярла Балгруфа' && k.events[ix].hid === 1, k.events[ix]);
  // Ctrl+Z в окне — отмена последней правки календаря
  await h.focus('.tcal [data-tcalundo]');
  await h.keyboard.press('Control+z');
  await W(800);
  k = await kv();
  ok('Ctrl+Z в окне: «скрыто» снято, текст остался', k.events[ix].text === 'Пир у ярла Балгруфа' && !k.events[ix].hid, k.events[ix]);
  await h.click('.tcal [data-tcalundo]');
  await W(800);
  k = await kv();
  ok('«Вернуть»: прежний текст', k.events[ix].text === 'Пир у ярла', k.events[ix]);
  // удалить
  await h.click('.tcal [data-tcalday="27"]').catch(() => {});
  await W(300);
  if (!(await h.$(`.tcal [data-tcalevdel="${ix}"]`))) await h.click('.tcal [data-tcalday="27"]');
  await W(300);
  await h.click(`.tcal [data-tcalevdel="${ix}"]`);
  await W(700);
  k = await kv();
  ok(
    'событие убрано',
    !(k.events || []).some(e => /Пир у ярла/.test(e.text)),
    (k.events || []).map(e => e.text)
  );
  // «Вернуть» по шагам назад: удаление, два новых события, пропуск 7 дней — снова 18-е, 08:30
  for (let i = 0; i < 4; i++) {
    await h.click('.tcal [data-tcalundo]');
    await W(700);
  }
  k = await kv();
  ok(
    '«Вернуть» ×4: снова 18-е, 08:30, новых событий нет',
    k.d === 18 && k.h === 8 && k.min === 30 && !(k.events || []).some(e => /Пир|Тайный/.test(e.text)),
    [k.d, k.h, k.min, (k.events || []).map(e => e.text)]
  );
  // назад и месяцы с годами (20.12.2026)
  await shift('−2', 'h');
  k = await kv();
  ok('−2 ч: 06:30 того же дня', k.d === 18 && k.h === 6 && k.min === 30, [k.d, k.h, k.min]);
  await shift('2', 'mo');
  k = await kv();
  ok('2 мес.: 18-е через два месяца', k.d === 18 && k.m === 9 && k.y === 201 && k.h === 6, [k.y, k.m, k.d, k.h]);
  await shift('-1', 'y');
  k = await kv();
  ok('−1 г.: тот же день год назад', k.d === 18 && k.m === 9 && k.y === 200, [k.y, k.m, k.d]);
  await shift('1', 'y');
  await shift('-2', 'mo');
  k = await kv();
  ok('обратно: 18 Последнего зерна 201, 06:30', k.d === 18 && k.m === 7 && k.y === 201 && k.h === 6 && k.min === 30, [
    k.y,
    k.m,
    k.d,
    k.h,
    k.min,
  ]);
  const tp2 = await h.evaluate(() => window.__tp.slice(-5));
  ok(
    'назад время не «проходит»: без timePass',
    tp2.every(m => m > 0),
    tp2
  );
  await shift('2', 'h');
  // ---------- часы внизу карты ----------
  const clk = () =>
    h.evaluate(() => {
      const el = document.querySelector('.tb-clock');
      return (
        el && {
          hidden: el.hidden,
          t: (el.querySelector('.tclk-t') || {}).textContent,
          day: (el.querySelector('.tclk-day') || {}).textContent,
          moons: el.querySelectorAll('.tclk-m svg').length,
          quick: [...el.querySelectorAll('[data-tclkh]')].map(b => b.textContent),
          sun: !!el.querySelector('[data-tclksun]'),
        }
      );
    });
  let c = await clk();
  ok(
    'часы: время, дата, две луны, кнопки ведущего',
    c &&
      !c.hidden &&
      c.t === '08:30' &&
      /18 Последнего зерна 201/.test(c.day) &&
      c.moons === 2 &&
      c.quick.join() === '+10 мин,+1 ч,+1 сут.' &&
      c.sun,
    c
  );
  await h.click('.tb-clock [data-tclkh="1"]');
  await W(800);
  c = await clk();
  ok('часы: +1 ч — 09:30 и в окне тоже', c.t === '09:30' && (await win()).clock === '09:30', [c.t]);
  await h.click('.tb-clock [data-tclkh="1"]');
  await W(800);
  await shift('-2', 'h');
  k = await kv();
  ok('часы: снова 08:30', k.d === 18 && k.h === 8 && k.min === 30, [k.d, k.h, k.min]);
  // «?» на полосе инструментов: окно по нажатию, Esc закрывает
  await h.click('.tb-rail [data-thelp]');
  await W(200);
  const hb = await h.evaluate(() => {
    const x = document.querySelector('#tbHintFull');
    return x && !x.hidden && /Мышь и клавиши/.test(x.textContent);
  });
  await h.keyboard.press('Escape');
  await W(200);
  ok('«?»: окно по нажатию, Esc закрывает', hb && (await h.evaluate(() => document.querySelector('#tbHintFull').hidden)));

  // листание месяцев
  await h.click('.tcal [data-tcalm="1"]');
  await W(300);
  w = await win();
  ok(
    'следующий месяц: Огня очага, 11-е со значком полнолуния',
    /Огня очага · 3Э 201/.test(w.nav) && !!(await h.$('.tcal [data-tcalday="11"] svg')),
    w.nav
  );
  await h.click('.tcal [data-tcalm="0"]');
  await W(300);
  await h.click('.tcal [data-tcalday="20"]');
  await W(300);
  await h.evaluate(() => (document.querySelector('.tcal-b').scrollTop = 0));
  await h.screenshot({ path: path.join(OUT, '_cal-gm.png') });
  // ---------- игрок: окно только для чтения, без скрытых событий ----------
  const payload = await h.evaluate(async () => {
    const D = VTT.Table._dbg(),
      { TS } = await import('./table-state.js');
    return { scene: JSON.parse(JSON.stringify(D.sc)), chars: {}, cal: JSON.parse(JSON.stringify(TS.calPub)) };
  });
  const np = await ctx.newPage();
  np.on('pageerror', e => errs.push('игрок: ' + e.message));
  await np.goto(BASE);
  await np.waitForTimeout(1200);
  await np.evaluate(async P => {
    api.netStatus = async () => ({
      client: { on: true, charId: '', perms: { sheet: true, move: true }, name: 'Вася', color: '#34d6c8', gm: 'Мастер', players: [] },
    });
    api.netTableLast = async () => JSON.parse(JSON.stringify(P));
    await VTT.go('table');
    await new Promise(r => setTimeout(r, 600));
    await VTT.Table.openNet(document.querySelector('#cv'));
  }, payload);
  await np.waitForTimeout(1500);
  ok('игрок: кнопка «Календарь» есть', !!(await np.$('.tb-rail [data-tcalopen]')));
  await np.click('.tb-rail [data-tcalopen]');
  await np.waitForTimeout(600);
  const pw = await np.evaluate(() => {
    const el = document.querySelector('.tcal');
    return (
      el && {
        clock: el.querySelector('.tcal-clock').textContent,
        text: el.innerText,
        skips: el.querySelectorAll('[data-tcalskip], [data-tcalask], [data-tcalundo]').length,
        evDays: [...el.querySelectorAll('.tcal-c.ev b')].map(x => x.textContent),
        moons: el.querySelectorAll('.tcal-mn svg').length,
      }
    );
  });
  ok(
    'игрок: часы, дата и луны те же',
    pw && pw.clock === '08:30' && pw.moons === 2 && /18 Последнего зерна/.test(pw.text),
    pw && [pw.clock, pw.moons]
  );
  ok('игрок: без кнопок пропуска и «Вернуть»', pw && pw.skips === 0, pw && pw.skips);
  const pc = await np.evaluate(() => {
    const el = document.querySelector('.tb-clock');
    return (
      el && {
        on: !el.hidden,
        t: (el.querySelector('.tclk-t') || {}).textContent,
        q: el.querySelectorAll('[data-tclkh], [data-tclksun]').length,
      }
    );
  });
  ok('игрок: часы внизу — то же время, без кнопок', pc && pc.on && pc.t === '08:30' && pc.q === 0, pc);
  ok(
    'игрок: скрытых событий нет',
    pw && !/Засада|Тайный сбор/.test(pw.text) && /Ярмарка в Вайтране/.test(pw.text) && !pw.evDays.includes('20'),
    pw && pw.evDays
  );
  await np.click('.tcal [data-tcalday="22"]').catch(() => {});
  await np.waitForTimeout(300);
  ok('игрок: щелчок по дню не открывает правку', !(await np.$('.tcal [data-tcalnew]')));
  // ведущий пропускает время — игрок получает новое со сценой
  await h.click('.tcal [data-tcalskip]:text-is("+1 ч")');
  await W(900);
  const p2 = await h.evaluate(async () => {
    const D = VTT.Table._dbg(),
      { TS } = await import('./table-state.js');
    return { scene: JSON.parse(JSON.stringify(D.sc)), chars: {}, cal: JSON.parse(JSON.stringify(TS.calPub)) };
  });
  await np.evaluate(async P => {
    api.netTableLast = async () => JSON.parse(JSON.stringify(P));
    await VTT.Table.openNet(document.querySelector('#cv'));
  }, p2);
  await np.waitForTimeout(1200);
  if (!(await np.$('.tcal'))) await np.click('.tb-rail [data-tcalopen]');
  await np.waitForTimeout(500);
  ok(
    'игрок: новое время ведущего',
    (await np.textContent('.tcal .tcal-clock').catch(() => '')) === '09:30',
    await np.textContent('.tcal .tcal-clock').catch(() => '')
  );
  await np.screenshot({ path: path.join(OUT, '_cal-player.png') });
  // уход со стола закрывает окно
  await h.evaluate(() => VTT.go('home'));
  await W(500);
  ok('уход со стола закрывает окно', !(await h.$('.tcal')));
  ok('без ошибок на страницах', !errs.length, errs.slice(0, 5));
  console.log(`\n${n - bad}/${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
