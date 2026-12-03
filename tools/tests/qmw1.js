// Мини-лист персонажа (окно на столе, quick-more.js): раздел «Заряды и количество» остается открытым после «+» и «−», поиск навыка не теряет
// текст и фокус при перерисовке, у предметов без названия — запасное имя, а не пустая строка. Запуск (нужен сервер на 8765): node tools/tests/qmw1.js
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
  p.setDefaultTimeout(6000);
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2000);
  const id = await p.evaluate(async () => {
    const c = VTT.state.char,
      D = c.data;
    delete c.wiz;
    c.name = 'Мини';
    D.equip = [
      { id: 'a', name: 'Стрела', qty: 5 },
      { id: 'b', name: '', description: 'Свиток без названия', qty: 2 },
      { id: 'c', name: '', qty: 3 },
      { id: 'd', name: 'Фляга', qty: 1 },
    ];
    D.skills = [
      { name: 'Волшебство', points: 4, difficulty: 'iq/h' },
      { name: 'Воля', points: 2, difficulty: 'iq/h' },
      { name: 'Бег', points: 1, difficulty: 'ht/a' },
    ];
    await api.charSave(c);
    return c.id;
  });
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  await p.evaluate(async cid => {
    const { TS } = await import('./table-state.js');
    TS.chars = TS.chars || {};
    TS.chars[cid] = VTT.state.char;
    await VTT.Quick.win(cid);
  }, id);
  await W(1200);
  ok('окно персонажа открылось', !!(await p.$('.qwin')));
  const names = await p.$$eval('.qwin .qm-eq > span:first-child', x => x.map(y => y.textContent.trim()));
  ok('в «Заряды и количество» нет безымянных строк', names.length >= 4 && names.every(n => n.length > 0), JSON.stringify(names));
  ok(
    'имя из description и запасное «Предмет без названия»',
    names.some(n => /Свиток без названия/.test(n)) && names.some(n => /Предмет без названия/.test(n)),
    JSON.stringify(names)
  );
  // раздел открыт и остается после «+»
  const sec = async () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.qwin details.qw-more')].map(d => d.querySelector('summary b').textContent + ':' + d.open)
    );
  await p.evaluate(() => {
    const d = [...document.querySelectorAll('.qwin details.qw-more')].find(x => /Заряды/.test(x.textContent));
    d.open = true;
  });
  await W(300);
  await p.click('.qwin [data-qeq$="|1"] >> nth=0');
  await W(700);
  const s1 = await sec();
  ok(
    '«Заряды и количество» остается открытым после «+»',
    s1.some(x => /Заряды.*:true/.test(x)),
    JSON.stringify(s1)
  );
  ok('количество выросло', (await p.evaluate(() => VTT.state.char.data.equip[0].qty)) === 6);
  await p.click('.qwin [data-qeq$="|-1"] >> nth=0');
  await W(700);
  ok(
    'и после «−»',
    (await sec()).some(x => /Заряды.*:true/.test(x))
  );
  // закрытый остается закрытым
  await p.evaluate(() => {
    const d = [...document.querySelectorAll('.qwin details.qw-more')].find(x => /Навыки/.test(x.textContent));
    d.open = true;
  });
  await W(200);
  await p.evaluate(() => {
    const d = [...document.querySelectorAll('.qwin details.qw-more')].find(x => /Навыки/.test(x.textContent));
    d.open = false;
  });
  await W(200);
  await p.click('.qwin [data-qeq$="|1"] >> nth=0');
  await W(700);
  ok(
    'закрытый раздел «Навыки» остается закрытым',
    (await sec()).some(x => /Навыки.*:false/.test(x)),
    JSON.stringify(await sec())
  );
  // поиск: текст и фокус переживают перерисовку
  await p.evaluate(() => {
    const d = [...document.querySelectorAll('.qwin details.qw-more')].find(x => /Навыки/.test(x.textContent));
    d.open = true;
  });
  await W(300);
  await p.click('.qwin [data-qmfind]');
  await p.keyboard.type('вол');
  await W(200);
  const vis = () => p.$$eval('.qwin .qm-sk', x => x.filter(y => !y.hidden).map(y => y.textContent.slice(0, 12)));
  ok('поиск «вол» оставил Волшебство и Волю', (await vis()).length === 2, JSON.stringify(await vis()));
  await p.evaluate(id2 => document.dispatchEvent(new CustomEvent('vtt-char', { detail: { id: id2, char: VTT.state.char } })), id);
  await W(700);
  const f = await p.evaluate(() => ({
    v: (document.querySelector('.qwin [data-qmfind]') || {}).value,
    focus: document.activeElement && document.activeElement.matches('[data-qmfind]'),
  }));
  ok('после перерисовки текст поиска на месте', f.v === 'вол', JSON.stringify(f));
  ok('фокус в поле поиска сохранился', f.focus === true, JSON.stringify(f));
  await p.keyboard.type('ш');
  await W(200);
  ok('можно продолжать печатать («волш» → Волшебство)', (await vis()).length === 1);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`qmw1: ${good} из ${res.length}`);
  await p.screenshot({ path: 'tools/tests/out/qmw1.png' }).catch(() => {});
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
