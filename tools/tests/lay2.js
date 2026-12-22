// «Макет» после пересмотра (14.12.2026): «Оформление» — часть «Макета» (вкладки «Оформление» нет, прежний адрес ведет туда),
// понятные подписи редактора («Дублировать здесь», «Убрать с листа», «Блок на другой вкладке», «Скопировать туда»,
// «Перенести туда»), группа «Текст и картинки», вкладка листа «На всю ширину», экраны шире 1180 px на широком экране,
// блок «Очки» GURPS сразу под атрибутами (готовые макеты и разовый перенос у персонажа). Нужен сервер на 8765.
const { chromium } = require('playwright');
let n = 0,
  bad = 0;
const ok = (name, v, x = '') => {
  n++;
  if (!v) bad++;
  console.log((v ? 'OK   ' : 'FAIL ') + name + (v ? '' : ' ' + x));
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());
  p.setDefaultTimeout(8000);
  const W = (ms = 500) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // ---- готовые макеты GURPS: «Очки» сразу под атрибутами ----
  const sy = await p.evaluate(async () => {
    const S = await api.sysGet('gurps4');
    return S.templates
      .filter(t => t.kind === 'screen')
      .map(t => {
        const L = t.pages[0].items,
          a = L.find(i => i.type === 'gurps.attrs'),
          pt = L.find(i => i.type === 'gurps.points');
        return [t.id, !pt ? 'нет' : pt.y === a.y + a.h ? 'под атрибутами' : 'y' + pt.y];
      });
  });
  ok(
    'готовые макеты: «Очки» под атрибутами или нет вовсе',
    sy.every(([, v]) => (v !== 'нет' ? v === 'под атрибутами' : true)) && sy.filter(([, v]) => v === 'под атрибутами').length >= 3,
    JSON.stringify(sy)
  );
  // ---- новый персонаж GURPS ----
  await p.evaluate(() => VTT.go('home'));
  await W(800);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="gurps4"]');
  await W(2200);
  const id = await p.evaluate(async () => {
    const c = state.char;
    c.name = 'Макетов';
    c.view = 'tabs'; // прежний вид листа: по умолчанию с 20.12.2026 «Новый»
    GURPS4.setPhase(c.data, 'play');
    delete c.wiz;
    await api.charSave(c);
    return c.id;
  });
  const nt = await p.evaluate(() => {
    const L = state.char.tpl.screen.pages[0].items,
      a = L.find(i => i.type === 'gurps.attrs'),
      pt = L.find(i => i.type === 'gurps.points');
    return pt && pt.y === a.y + a.h;
  });
  ok('новый лист: «Очки» сразу под атрибутами', nt);
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
  await W(1500);
  ok(
    'просмотр листа: большого блока «Очки» нет (очки в полосе шапки)',
    !(await p.$('.tg .w[data-wid] .w-in > section.blk > h3:text-is("Очки")'))
  );
  // ---- разовый перенос: «Очки» последним → под атрибуты; поставленный выше конца — на месте ----
  const mg = await p.evaluate(async id => {
    const c = await api.charLoad(id);
    const pg = c.tpl.screen.pages[0],
      pt = pg.items.find(i => i.type === 'gurps.points');
    const last = Math.max(...pg.items.map(i => i.y + i.h));
    pt.y = last + 2;
    delete c.migPts;
    delete c.schema; // файл прежней версии: номера схемы нет
    await api.charSave(c);
    const c2 = JSON.parse(JSON.stringify(c));
    c2.id = id + 'b';
    const pg2 = c2.tpl.screen.pages[0],
      p2 = pg2.items.find(i => i.type === 'gurps.points'),
      t2 = pg2.items.find(i => i.type === 'gurps.texts');
    p2.y = t2.y;
    t2.y = t2.y + 20;
    await api.charSave(c2);
    const r = [];
    for (const x of [id, id + 'b']) {
      const C = await api.charLoad(x);
      VTT.ensureTpl(C, await api.sysGet('gurps4'));
      const L = C.tpl.screen.pages[0].items,
        a = L.find(i => i.type === 'gurps.attrs'),
        P = L.find(i => i.type === 'gurps.points');
      r.push([P.y === a.y + a.h, P.y, C.migPts]);
    }
    return r;
  }, id);
  ok('перенос: «Очки» в самом низу → под атрибуты', mg[0][0] && mg[0][2], JSON.stringify(mg));
  ok('перенос: «Очки», поставленные выше конца, остаются на месте', !mg[1][0] && mg[1][2], JSON.stringify(mg));
  // ---- вкладки персонажа: «Оформление» — в «Макете» ----
  const tabs = await p.evaluate(() => [...document.querySelectorAll('[data-tab]')].map(x => x.dataset.tab).join(','));
  ok('вкладки: Лист, Создание, Backstory, Хроника, Макет, Экспорт', tabs === 'sheet,wizard,texts,chron,layout,export', tabs);
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'look' }), id);
  await W(1500);
  const lk = await p.evaluate(() => ({
    tab: state.tab,
    part: state.layPart,
    h2: (document.querySelector('.ted-look-c section.blk h2') || {}).textContent,
    seg: [...document.querySelectorAll('.ted-l > .ted-seg:first-child button')]
      .map(x => x.textContent + (x.classList.contains('on') ? '*' : ''))
      .join('|'),
    on: (document.querySelector('[data-tab].on') || {}).dataset,
  }));
  ok(
    'прежний адрес «Оформление» ведет в «Макет» → «Оформление»',
    lk.tab === 'layout' && lk.part === 'look' && lk.h2 === 'Оформление',
    JSON.stringify(lk)
  );
  ok('переключатель частей: Экран, Печать, Оформление', lk.seg === 'Экран|Печать|Оформление*', lk.seg);
  await p.click('.ted-seg [data-kind="screen"]');
  await W(1200);
  const ed = await p.evaluate(() => ({
    seg: [...document.querySelectorAll('.ted-l > .ted-seg:first-child button')]
      .map(x => x.textContent + (x.classList.contains('on') ? '*' : ''))
      .join('|'),
    grp: [...document.querySelectorAll('.pal-g > summary')].map(x => x.firstChild.textContent.trim()),
  }));
  ok('в «Экран» — тот же переключатель', ed.seg === 'Экран*|Печать|Оформление', ed.seg);
  ok(
    'группа блоков «Текст и картинки» (не «Оформление»)',
    ed.grp.includes('Текст и картинки') && !ed.grp.includes('Оформление'),
    ed.grp.join(',')
  );
  // ---- подписи у выбранного блока ----
  await p.click('.ted-c .w[data-wid] >> nth=1');
  await W(400);
  const lb = await p.evaluate(() => ({
    act: [...document.querySelectorAll('.ted-r .ted-act button')].map(x => x.textContent.trim()),
    sum: [...document.querySelectorAll('.ted-r summary')].map(x => x.textContent.trim()),
    cp: [...document.querySelectorAll('.ted-r .copyto button')].map(x => x.textContent.trim()),
  }));
  ok('у блока: «Дублировать здесь» и «Убрать с листа»', lb.act.join('|') === 'Дублировать здесь|Убрать с листа', lb.act.join('|'));
  ok(
    '«Блок на другой вкладке»: «Скопировать туда», «Перенести туда»',
    lb.sum.includes('Блок на другой вкладке') && lb.cp.join('|') === 'Скопировать туда|Перенести туда',
    JSON.stringify(lb)
  );
  await p.click('.ted-c .w[data-wid] >> nth=1', { button: 'right' });
  await W(200);
  const cx = await p.evaluate(() => [...document.querySelectorAll('.ted-ctx button')].map(x => x.textContent.trim()));
  ok(
    'меню правого щелчка: «Дублировать здесь», «Убрать с листа»',
    cx.includes('Дублировать здесь') && cx.includes('Убрать с листа'),
    cx.join('|')
  );
  await p.keyboard.press('Escape');
  // ---- вкладка «На всю ширину» ----
  await p.evaluate(() => document.querySelectorAll('.ted-ctx').forEach(x => x.remove()));
  await p.click('.ted-bar .stab.on');
  await W(300);
  await p.check('[data-pgk="wide"]');
  await W(600);
  const wd = await p.evaluate(() => state.char.tpl.screen.pages[0].wide);
  ok('«На всю ширину» записано у вкладки', wd === true, String(wd));
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
  await W(1500);
  const ww = await p.evaluate(() => ({
    f: document.body.classList.contains('f-pgwide'),
    w: Math.round(document.querySelector('main').getBoundingClientRect().width),
  }));
  ok('лист с вкладкой «На всю ширину» — во всю ширину окна', ww.f && ww.w >= 1880, JSON.stringify(ww));
  // ---- готовые макеты: схема, пояснение в подсказке, без пометки «сетка» ----
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'layout' }), id);
  await W(1500);
  if (!(await p.$('[data-tedk="lib"][open]'))) await p.click('[data-tedk="lib"] > summary');
  await W(800);
  const lib = await p.evaluate(() => {
    const L = [...document.querySelectorAll('.lib-row .lib-b')];
    return {
      n: L.length,
      pv: L.filter(b => b.querySelector('svg.lib-pv rect')).length,
      grid: L.filter(b => /сетка|· A4/.test(b.textContent)).length,
      tips: L.filter(b => (b.title || b.dataset.tip || '').length > 10).length,
      def: L.filter(b => /По умолчанию/.test(b.textContent)).length,
    };
  });
  ok(
    'готовые макеты: у каждого схема и подсказка, «сетка» не пишется, один «По умолчанию»',
    lib.n >= 7 && lib.pv === lib.n && !lib.grid && lib.tips === lib.n && lib.def === 1,
    JSON.stringify(lib)
  );
  // ---- кнопки шапки персонажа: порядок, скрытие, «Сбросить к стандартному» ----
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'layout' }), id);
  await W(1500);
  await p.click('[data-topui] summary');
  await p.uncheck('[data-tbv="act:undo"]');
  await W(800);
  await p.click('[data-tbm="tab:wizard"][data-d="-1"]');
  await W(800);
  const tb = await p.evaluate(() => ({
    ui: state.char.tpl.screen.ui,
    lay: document.querySelector('[data-tbv="tab:layout"]').disabled,
  }));
  ok('в «Макете»: «Макет» нельзя спрятать', tb.lay, JSON.stringify(tb));
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), id);
  await W(1500);
  const tv = await p.evaluate(() => ({
    undo: getComputedStyle(document.querySelector('#topAct [data-act="undo"]')).display,
    first: document.querySelector('#topAct > *').dataset.tab,
  }));
  ok('на листе: «Отменить» спрятана, «Создание» первой', tv.undo === 'none' && tv.first === 'wizard', JSON.stringify(tv));
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'layout' }), id);
  await W(1500);
  await p.click('[data-tbreset]');
  await W(800);
  const tr = await p.evaluate(() => ({
    ui: state.char.tpl.screen.ui,
    undo: getComputedStyle(document.querySelector('#topAct [data-act="undo"]')).display,
    first: document.querySelector('#topAct > *').dataset.tab,
  }));
  ok('«Сбросить к стандартному» — прежний порядок, все видно', !tr.ui && tr.undo !== 'none' && tr.first === 'sheet', JSON.stringify(tr));
  // ---- эмблемы класса и расы: в поле слева, блоком на листе или нигде ----
  await p.evaluate(() => VTT.go('home'));
  await W(700);
  await p.click('[data-pick="new"]');
  await p.click('[data-sysgo="avpp"]');
  await W(2200);
  const aid = await p.evaluate(async () => {
    const c = state.char;
    c.name = 'Эмблемов';
    c.view = 'tabs'; // прежний вид листа: по умолчанию с 20.12.2026 «Новый»
    c.data.origin = { race: 'человек', cls: 'воин' };
    GURPS4.applyOrigin(state.sys, c.data);
    GURPS4.setPhase(c.data, 'play');
    delete c.wiz;
    await api.charSave(c);
    return c.id;
  });
  const emb = async () => {
    await p.evaluate(id => VTT.go('char', { charId: id, tab: 'sheet' }), aid);
    await W(1500);
    return p.evaluate(() => ({ side: !!document.querySelector('.side-art'), blk: document.querySelectorAll('.tg .w-emb figure').length }));
  };
  const e0 = await emb();
  ok('эмблемы: прежний макет — в поле слева', e0.side && !e0.blk, JSON.stringify(e0));
  await p.evaluate(async id => {
    const c = await api.charLoad(id);
    const pg = c.tpl.screen.pages[0];
    pg.items.push({ id: 'embx', type: 'emblems', x: 9, y: 0, w: 3, h: 6, p: {} });
    await api.charSave(c);
  }, aid);
  await p.evaluate(() => (state.char = null));
  const e1 = await emb();
  ok('эмблемы: блок на листе — две картинки, в поле их нет', !e1.side && e1.blk === 2, JSON.stringify(e1));
  await p.evaluate(async id => {
    const c = await api.charLoad(id);
    c.tpl.screen.pages[0].items = c.tpl.screen.pages[0].items.filter(i => i.type !== 'emblems');
    c.tpl.screen.sideArt = false;
    await api.charSave(c);
  }, aid);
  await p.evaluate(() => (state.char = null));
  const e2 = await emb();
  ok('эмблемы: «в поле слева» снято, блока нет — эмблем нет', !e2.side && !e2.blk, JSON.stringify(e2));
  await p.evaluate(id => VTT.go('char', { charId: id, tab: 'layout' }), aid);
  await W(1500);
  const pal = await p.evaluate(() => ({
    add: !!document.querySelector('.pal-i[data-add="emblems"]'),
    chk: document.querySelector('[data-tk="sideArt"]') && document.querySelector('[data-tk="sideArt"]').checked,
  }));
  ok('редактор: блок «Эмблемы класса и расы» и галочка «в поле слева» (снята)', pal.add && pal.chk === false, JSON.stringify(pal));
  await p.evaluate(id => api.charDelete(id), aid);
  // ---- ширина экранов ----
  await p.evaluate(() => VTT.go('about'));
  await W(1000);
  const st = await p.evaluate(() => ({
    main: Math.round(document.querySelector('main').getBoundingClientRect().width),
    wrap: Math.round(document.querySelector('.set-wrap').getBoundingClientRect().width),
  }));
  ok('1920: экран шире 1180 px, настройки не шире 1100 px справа от групп', st.main > 1600 && st.wrap <= 1100 + 260, JSON.stringify(st));
  await p.setViewportSize({ width: 1440, height: 900 });
  await W(500);
  const s14 = await p.evaluate(() => Math.round(document.querySelector('main').getBoundingClientRect().width));
  ok('1440: ширина прежняя (до 1180 px)', s14 <= 1180, String(s14));
  await p.evaluate(async id => {
    await api.charDelete(id);
    await api.charDelete(id + 'b');
  }, id);
  ok('без ошибок на странице', !errs.length, errs.join('; '));
  console.log(`lay2: ${n - bad} из ${n}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
