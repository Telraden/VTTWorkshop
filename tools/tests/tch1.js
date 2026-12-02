// Техники Plant Spells: родитель — заклинание персонажа, уровень = уровень заклинания + поправка (потолок — родитель), цена = цена родителя + надбавка.
// Запуск (нужен сервер на 8765): node tools/tests/tch1.js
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
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const out = {};
    for (const sys of ['gurps4', 'avpp']) {
      const S = await VTT.Sys.get(sys);
      S.lib = null;
      const L = await GURPS4.lib(S),
        T = L.skills.filter(s => s.tech && /Plant Spells/.test(s.reference || ''));
      const gm = L.spells.find(s => s.name === 'Gather Moss'),
        wa = L.spells.find(s => s.name === 'Wooden Arm');
      const d = { total: 150, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [], conds: [] };
      const sp = JSON.parse(JSON.stringify(wa));
      sp.points = 4;
      d.spells.push(sp);
      const t = JSON.parse(JSON.stringify(T.find(x => x.name === 'Branch Fingers')));
      t.points = 1;
      d.skills.push(t);
      const C = GURPS4.calc(d);
      const par = GURPS4.skillLevel(d, { ...sp, _spell: true }, C).lvl,
        lv = GURPS4.skillLevel(d, t, C).lvl;
      t.points = 8;
      const cap = GURPS4.skillLevel(d, t, GURPS4.calc(d)).lvl;
      const none = GURPS4.skillLevel({ ...d, spells: [] }, t, C).lvl;
      out[sys] = { n: T.map(x => x.name), par, lv, cap, none, hasGM: !!gm };
    }
    return out;
  });
  for (const k of ['gurps4', 'avpp']) {
    const o = r[k];
    ok(`[${k}] в библиотеке 5 техник Plant Spells`, o.n.length === 5, o.n.join());
    ok(`[${k}] уровень техники = родитель −2 (+0 за 1 очко, Hard)`, o.lv === o.par - 2, JSON.stringify(o));
    ok(`[${k}] потолок — уровень родителя`, o.cap === o.par, JSON.stringify(o));
    ok(`[${k}] без заклинания-родителя уровня нет`, o.none == null);
  }
  // друид АвПП: техники класса в окне подбора заклинаний, «+» только при заклинании-родителе
  await p.evaluate(async () => {
    const S = await VTT.Sys.get('avpp');
    S.lib = null;
    await GURPS4.lib(S);
    window.__S = S;
    const c = {
      id: 'tch-d',
      name: 'Друид',
      system: 'avpp',
      data: { total: 150, tl: 3, attrs: {}, origin: { cls: 'друид' }, traits: [], skills: [], spells: [], equip: [], conds: [] },
    };
    window.__c = c;
    VTT.SpellBrowse.open({ S, c, mode: 'add' });
  });
  await p.waitForTimeout(700);
  const rowsT = await p.$$eval('.sb-tech .sb-trow', x => x.map(y => y.innerText.replace(/\n/g, ' ')));
  ok('друид: в окне подбора блок «Техники класса» из 4 техник', rowsT.length === 4, rowsT.join(' | ').slice(0, 200));
  ok('без заклинания-родителя «+ Добавить» недоступно', (await p.$$eval('.sb-tech [data-sbtech]:not([disabled])', x => x.length)) === 0);
  await p.evaluate(async () => {
    const S = window.__S,
      wa = S.lib.spells.find(s => s.name === 'Wooden Arm'),
      x = JSON.parse(JSON.stringify(wa));
    x.points = 2;
    window.__c.data.spells.push(x);
  });
  await p.evaluate(() => (document.querySelector('#mdl') || { remove() {} }).remove());
  await p.evaluate(() => VTT.SpellBrowse.open({ S: window.__S, c: window.__c, mode: 'add' }));
  await p.waitForTimeout(600);
  const en = await p.$$eval('.sb-tech [data-sbtech]:not([disabled])', x => x.length);
  ok('с Wooden Arm доступна «Ветвистые пальцы»', en === 1, String(en));
  await p.click('.sb-tech [data-sbtech]:not([disabled])');
  await p.waitForTimeout(400);
  const sk = await p.evaluate(() => window.__c.data.skills.map(s => s.name + ':' + !!s.tech));
  ok('техника добавлена в навыки как техника', sk.join() === 'Branch Fingers:true', sk.join());
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`tch1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
