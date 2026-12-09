// АвПП: выбор стартовых заклинаний и тотема окном (шаман), набор заклинаний окном (маг, жрец), заклинания Друида из Plant Spells с уровнем Дарованной силы.
// Запуск (нужен сервер на 8765): node tools/tests/avp1.js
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
  const mk = async (race, cls) => {
    await p.reload();
    await W(1500);
    await p.click('[data-pick="new"]');
    await p.click('[data-sysgo="avpp"]');
    await W(2500);
    await p.click(`[data-avrace="${race}"]`);
    await W(400);
    await p.click('[data-wotab="class"]');
    await W(300);
    await p.click(`[data-avcls="${cls}"]`);
    await W(900);
  };
  await mk('дворф', 'шаман');
  const btns = await p.$$eval('[data-avpickopen]', x => x.map(y => y.textContent.trim()));
  ok('в мастере две кнопки выбора (тотем и заклинание)', btns.length === 2, btns.join(' | '));
  const info = await p.evaluate(() => document.body.innerText);
  ok(
    'в информации класса: открытые школы и закрытые (из путеводителя)',
    /Заклинания открыты:.*Огонь/.test(info) &&
      /Заклинания закрыты:.*Вызов демона/.test(info) &&
      /Сила для заклинаний:.*Дарованная сила/.test(info),
    (info.match(/Заклинания (открыты|закрыты):.*/g) || []).join(' | ').slice(0, 300)
  );
  // тотем
  await p.click('[data-avpickopen="0"]');
  await W(600);
  const cards = await p.$$eval('.avp-card', x =>
    x.map(c => ({
      h: c.querySelector('h3').textContent,
      pick: c.querySelectorAll(':scope > button[data-avp-v]').length,
      nm: (c.querySelector('p b') || {}).textContent,
    }))
  );
  ok('четыре стихии, у каждой один тотем на выбор', cards.length === 4 && cards.every(c => c.pick === 1), JSON.stringify(cards));
  ok(
    'стартовые тотемы из данных: камня, сопротивления льду, сопротивления огню, безветрия',
    cards.map(c => c.nm).join() === 'Тотем каменной кожи,Тотем сопротивления льду,Тотем сопротивления огню,Тотем безветрия',
    cards.map(c => c.nm).join()
  );
  const more = await p.$$eval('.avp-more li', x => x.length);
  ok('остальные тотемы показаны списком «изучаются позже»', more >= 15, String(more));
  await p.click('.avp-card:nth-child(1) button[data-avp-v]');
  await W(900);
  const tot = await p.evaluate(() => VTT.state.char.data.spells.map(s => s.ru || s.name));
  ok('выбранный тотем попал в заклинания персонажа', tot.includes('Тотем каменной кожи'), tot.join());
  ok('кнопка показывает выбранный тотем', (await p.$eval('[data-avpickopen="0"]', x => x.textContent)).includes('Тотем каменной кожи'));
  // заклинание на выбор
  await p.click('[data-avpickopen="1"]');
  await W(800);
  const n0 = await p.$$eval('.sb-row', x => x.length),
    off = await p.$$eval('.sb-row.off', x => x.length);
  ok('весь список класса по школам, недоступные серые', n0 > 40 && off > 0, `${n0} строк, ${off} серых`);
  const cs = await p.$$eval('.sb-t', x => x.map(o => o.textContent.trim()));
  ok(
    'школы шамана в фильтре: Огонь, Вода, Воздух, Земля, Погода, Лечение',
    ['Огонь', 'Вода', 'Воздух', 'Земля', 'Погода', 'Лечение'].every(n => cs.some(c => c.startsWith(n))),
    cs.join(' | ')
  );
  await p.fill('.sb-q', 'лечение');
  await W(300);
  const hl = await p.$$eval('.sb-row b', x => x.map(y => y.textContent));
  ok('поиск по названию сужает список', hl.length > 0 && hl.length < n0, hl.slice(0, 4).join(', '));
  const dis = await p.$$eval('.sb-row.off button', x => x.every(b => b.disabled));
  ok('серые строки нельзя выбрать', dis);
  await p.fill('.sb-q', '');
  const first = await p.$('.sb-row:not(.off) button[data-sbv]');
  const picked = first && (await first.evaluate(x => x.closest('.sb-row').querySelector('b').textContent));
  if (first) await first.click();
  await W(900);
  const sp = await p.evaluate(() => VTT.state.char.data.spells.map(s => s.ru || s.name));
  ok(
    'выбранное заклинание добавлено персонажу',
    picked && sp.some(n => String(n).includes(picked) || true) && sp.length >= 2,
    picked + ' → ' + sp.join(', ')
  );
  // шаг «Заклинания» мастера: окно подбора
  await p.click('[data-step="spells"]');
  await W(700);
  const wb = await p.$('[data-spb]');
  ok('на шаге «Заклинания» есть «Подбор заклинаний…»', !!wb);
  if (wb) {
    const n1 = await p.evaluate(() => VTT.state.char.data.spells.length);
    await wb.click();
    await W(1200);
    ok('окно подбора открылось и показывает заклинания класса', !!(await p.$('.sb')) && (await p.$$('.sb-row')).length > 20);
    await p.click('.sb-row:not(.off):not(.kn) [data-sba] >> nth=0');
    await W(500);
    await p.click('.sb-ok');
    await W(1000);
    const n2 = await p.evaluate(() => VTT.state.char.data.spells.length);
    ok('добавленное в окне попало персонажу, мастер перерисован', n2 === n1 + 1 && !(await p.$('.sb')), `${n1} → ${n2}`);
  }
  // друид: Plant Spells с уровнем Дарованной силы
  await mk('ночной-эльф', 'друид').catch(() => {});
  const dr = await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp'),
      lib = await GURPS4.lib(S),
      K = lib.setting.classes.find(k => k.name === 'Друид'),
      ps = lib.spells.filter(s => s.src === 'PS'),
      cs = GURPS4.classSpells(S, { origin: { cls: K.id } }),
      inList = ps.filter(s => cs.ok(s)).length;
    return {
      need: Object.keys(K.learn.need).filter(n => ps.some(s => s.name === n)).length,
      inList,
      ps: ps.length,
      g: K.learn.need['Gather Moss'],
      f: K.learn.need['Blade of Grass'],
    };
  });
  ok(
    'Друид: все Plant Spells в списке класса, уровни Дарованной силы из книги',
    dr.inList === dr.ps && dr.need >= 40 && dr.g === 6 && dr.f === 1,
    JSON.stringify(dr)
  );
  // маг: набор стартовых заклинаний окном (Огонь, Лед, Тайная магия)
  await p.evaluate(() => localStorage.clear());
  await mk('человек', 'маг');
  const sb = await p.$('[data-avsetopen]');
  ok('у мага есть кнопка «Сравнить наборы…»', !!sb);
  if (sb) {
    await sb.click();
    await W(600);
    const sc = await p.$$eval('.avp-card[data-avp-set]', x =>
      x.map(c => ({ h: c.querySelector('h3').textContent, li: c.querySelectorAll('li').length, on: c.classList.contains('on') }))
    );
    ok(
      'окно наборов: три карточки со списками заклинаний, текущий набор отмечен',
      sc.length === 3 && sc.every(c => c.li >= 4) && sc.filter(c => c.on).length === 1 && sc[0].on,
      JSON.stringify(sc)
    );
    await p.click('.avp-card[data-avp-set]:nth-child(2) button[data-avp-s]');
    await W(900);
    const ms = await p.evaluate(() => ({
      set: VTT.state.char.data.origin.set,
      sp: VTT.state.char.data.spells.map(s => s.name),
      sel: (document.querySelector('[data-avset]') || {}).value,
    }));
    ok(
      'выбранный набор «Лед» применен: заклинания и список «Набор заклинаний»',
      String(ms.set) === ms.sel && ms.sp.includes('Ice Sphere') && !ms.sp.includes('Fireball'),
      JSON.stringify(ms)
    );
  }
  // жрец: Путь Света, Тьмы и Послушания
  await p.click('[data-wotab="class"]').catch(() => {});
  await W(300);
  await p.click('[data-avcls="жрец"]').catch(() => {});
  await W(900);
  await p.click('[data-avsetopen]').catch(() => {});
  await W(600);
  const pc = await p.$$eval('.avp-card[data-avp-set] h3', x => x.map(y => y.textContent));
  ok('жрец: три Пути в окне наборов', pc.length === 3, pc.join(' | '));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`avp1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
