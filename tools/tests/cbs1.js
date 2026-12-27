// База партии (camp-base.js; решение автора 26.12.2026 «Camp: лагерь или крепость партии да»): постройка за деньги казны и по
// сроку, нехватка денег, отмена с возвратом, улучшение, занятия, время по календарю кампании и без него, что видит игрок,
// ленивая загрузка, окно на 390 и 1440. Запуск: сервер на 8765, node tools/tests/cbs1.js [--shots <папка>].
// VTT Workshop © Sardor Isakhodjaev
const { chromium } = require('playwright');
const SH = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0,
  bad = 0;
const ok = (name, c, info) => {
  n++;
  if (!c) bad++;
  console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 300) : ''));
};
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  const ev = (f, a) => p.evaluate(f, a);
  await ev(async () => {
    window.Z = ms => new Promise(r => setTimeout(r, ms));
    const S = await VTT.Sys.get('gurps4');
    await api.charSave({ id: 'cb-h', name: 'Бруно', system: 'gurps4', data: VTT.Sys.eng(S).blank(S) });
    const { CalEdit } = await import('./cal-edit.js');
    await Lore.ensure();
    const B = Lore.newCampaign('Застава', 'gurps4');
    B.cal = JSON.parse(JSON.stringify((await CalEdit.presets()).find(x => x[0] === 'tes')[2]));
    Lore.save();
    await Lore.flush();
    window.CID = B.id;
    await api.kvSet('cal:' + B.id, { y: 201, m: 7, d: 17, h: 8, log: [], stamp: Date.now(), events: [] });
    await go('table', { tableCamp: B.id });
    await Z(1500);
    const { Party } = await import('./party.js');
    window.PT = Party;
    await Party.load();
    const P = Party.of(B.id);
    P.members = ['cb-h'];
    P.cash = { amount: 500, unit: '$' };
    await Party.save();
    window.BS = () => Party.of(window.CID).base;
    window.Q = s => document.querySelector('#mdl ' + s);
    window.ADD = async (k, o) => {
      if (!Q(`[data-cbadd="${k}"]`)) await CB('add|' + k);
      const f = Q(`[data-cbadd="${k}"]`);
      for (const [n, v] of Object.entries(o)) f.elements[n].value = v;
      f.requestSubmit();
      await Z(300);
    };
    window.XCL = async () => (Q('[data-cb="add|"]').click(), await Z(350));
    window.CB = async s => (Q(`[data-cb^="${s}"]`).click(), await Z(350));
  });
  ok('модуль базы при открытии стола не загружен', !(await ev(() => window.__vttLazy.loaded().includes('campBase'))));
  await ev(async () => {
    const x = document.createElement('button');
    x.dataset.tbase = '1';
    document.body.append(x);
    x.click();
    await Z(900);
    x.remove();
  });
  ok('кнопка «База» открывает окно', await ev(() => !!Q('.cb-body h2')));
  let r = await ev(async () => {
    const st = () => ({
      forms: document.querySelectorAll('#mdl [data-cbadd]').length,
      gold: [...document.querySelectorAll('#mdl .btn:not(.ghost)')].map(x => x.innerText.trim()),
      foc: (document.activeElement || {}).name || '',
    });
    const a = st();
    await CB('add|room');
    const b = st();
    await CB('add|job');
    const c = st();
    await XCL();
    return { a, b, c, d: st() };
  });
  ok(
    'формы — по кнопкам «Постройка» и «Занятие», открыта одна, золотая кнопка одна',
    !r.a.forms && !r.d.forms && r.b.forms === 1 && r.c.forms === 1 && r.b.foc === 'name' && r.c.foc === 'who' && [r.a, r.b, r.c, r.d].every(x => x.gold.length === 1), // prettier-ignore
    r
  );
  if (SH) {
    await ev(() => CB('add|room'));
    await p.screenshot({ path: SH + '/cbs-form.png' });
    await ev(() => XCL());
  }
  r = await ev(async () => {
    await ADD('room', { name: 'Кузница', cost: '300', days: '2,5' });
    await ADD('room', { name: 'Стена', cost: '1000', days: '10' });
    return BS().rooms.map(x => [x.name, x.cost, x.days, x.st]);
  });
  ok('постройки добавлены замыслом', JSON.stringify(r) === '[["Кузница",300,2.5,"plan"],["Стена",1000,10,"plan"]]', r);
  if (SH) await p.screenshot({ path: SH + '/cbs-plan.png' });
  r = await ev(async () => {
    await CB('go|' + BS().rooms[1].id);
    return { st: BS().rooms[1].st, cash: PT.of(CID).cash.amount };
  });
  ok('денег не хватает — стройка не начинается', r.st === 'plan' && r.cash === 500, r);
  r = await ev(async () => {
    await CB('go|' + BS().rooms[0].id);
    const a = { st: BS().rooms[0].st, cash: PT.of(CID).cash.amount };
    await CB('stop|' + BS().rooms[0].id);
    const b2 = { st: BS().rooms[0].st, cash: PT.of(CID).cash.amount };
    await CB('go|' + BS().rooms[0].id);
    return { a, b2 };
  });
  ok('оплата из казны, отмена возвращает деньги', r.a.st === 'work' && r.a.cash === 200 && r.b2.st === 'plan' && r.b2.cash === 500, r);
  await ev(() => ADD('job', { who: 'cb-h', what: 'Чинит доспех', days: '1' }));
  // сутки по календарю
  const pass = h =>
    ev(async h => {
      await VTT.Table.kit.travel.addHours(h);
      const { bus } = await import('./reg.js');
      bus.emit('timePass', { min: h * 60, src: 'skip' });
      await Z(1300);
      document.querySelectorAll('#mdl [data-mclose]').length;
      return { room: [BS().rooms[0].st, BS().rooms[0].left, BS().rooms[0].lvl], job: BS().jobs[0].st };
    }, h);
  r = await pass(24);
  ok('сутки прошли: занятие готово, стройка идет', r.job === 'done' && r.room[0] === 'work' && Math.abs(r.room[1] - 1.5) < 0.01, r);
  await ev(async () => {
    if (!Q('.cb-body')) await (await window.__vttLazy.need('campBase')).CampBase.open();
    await Z(500);
  });
  if (SH) await p.screenshot({ path: SH + '/cbs-work.png' });
  r = await pass(48);
  ok('срок вышел: построено, уровень 1', r.room[0] === 'done' && r.room[2] === 1, r);
  r = await ev(async () => {
    const { CampBase } = await window.__vttLazy.need('campBase');
    await CampBase.open();
    await Z(500);
    const x = BS().rooms[0];
    await CB('open|' + x.id);
    const set = async (k, v) => {
      const i = Q(`[data-cbf="${x.id}|${k}"]`);
      i.value = v;
      i.dispatchEvent(new Event('change', { bubbles: true }));
      await Z(300);
    };
    await set('use', 'Ремонт без похода в город');
    await set('cost', '50');
    await set('days', '0');
    await CB('go|' + x.id);
    return { x, cash: PT.of(CID).cash.amount };
  });
  ok('улучшение без срока готово сразу', r.x.lvl === 2 && r.x.st === 'done' && r.cash === 150, r);
  // игрок
  r = await ev(async () => {
    const { CampBase } = await window.__vttLazy.need('campBase'),
      P = PT.of(CID),
      no = CampBase.pub(P, () => 'Бруно');
    P.base.show = true;
    const y = CampBase.pub(P, () => 'Бруно');
    return { no, y, s: JSON.stringify(y), h: CampBase.pubHtml(y) };
  });
  ok('без разрешения игрок базы не видит', r.no === null);
  ok('игрок видит готовое без цен и замыслов', /Кузница/.test(r.s) && !/Стена|cost|1000/.test(r.s) && /ур\. 2/.test(r.h), r.y);
  // размеры
  for (const w of [1440, 390]) {
    await p.setViewportSize({ width: w, height: 844 });
    await p.waitForTimeout(400);
    r = await ev(() => {
      const m = Q('.cb-body').parentElement;
      return { sw: m.scrollWidth, cw: m.clientWidth, over: [...m.querySelectorAll('*')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > m.getBoundingClientRect().right + 1).map(e => e.className).slice(0, 4) }; // prettier-ignore
    });
    ok(w + ': окно без лишней ширины', r.sw <= r.cw + 1 && !r.over.length, r);
    if (SH) await p.screenshot({ path: `${SH}/cbs-${w}.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  // без кампании — счет прошедших дней
  r = await ev(async () => {
    VTT.Modal && VTT.Modal.close();
    document.querySelector('[data-mclose]')?.click();
    await go('table', { tableCamp: '' });
    await Z(1200);
    window.CID = '';
    const ts = VTT.Table.now().ts;
    if (ts.store.camp) return { camp: ts.store.camp };
    const { CampBase } = await window.__vttLazy.need('campBase');
    await CampBase.open();
    await Z(400);
    await ADD('job', { what: 'Ждет весны', days: '2' });
    const { bus } = await import('./reg.js');
    bus.emit('timePass', { min: 1440, src: 'skip' });
    await Z(1200);
    const a = BS().jobs[0].left;
    bus.emit('timePass', { min: 1440, src: 'skip' });
    await Z(1200);
    return { a, b: BS().jobs[0].st };
  });
  ok('без кампании срок считает прошедшее время', Math.abs(r.a - 1) < 0.01 && r.b === 'done', r);
  ok('ошибок страницы нет', !errs.length, errs);
  console.log(`${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
