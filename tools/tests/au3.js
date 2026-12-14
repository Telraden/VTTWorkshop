// Исправления по третьему аудиту 12.12.2026 (notes/audit-3-2026-12-12.md): замок черт шаблона в полном окне правки (уровень,
// категории, режим «Текст», цена), пункт «Вся группа — расовый шаблон», Esc с вопросом, проверка типов в режиме «Текст»,
// сравнение у требований (compare), id записи после «Текста».
// Запуск (нужен сервер на 8765): node tools/tests/au3.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1440, height: 900 } }),
    errs = [],
    res = [];
  const ok = (name, cond, info = '') => {
    res.push(!!cond);
    console.log(cond ? 'OK  ' : 'FAIL', name, info);
  };
  let dlg = 'dismiss',
    dlgSeen = 0;
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => (dlgSeen++, dlg === 'accept' ? d.accept() : d.dismiss()));
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(async () => {
    const A = await VTT.Sys.get('avpp'),
      L = await GURPS4.lib(A);
    A.lib = A.lib || L;
    const d = {
      total: 250,
      tl: 3,
      attrs: {},
      traits: [],
      skills: [],
      spells: [],
      equip: [],
      conds: [],
      origin: { race: 'эльф-крови', cls: 'паладин' },
    };
    GURPS4.applyOrigin(A, d);
    const fit = JSON.parse(JSON.stringify(L.traits.find(t => t.name === 'Fit')));
    delete fit.src;
    fit.group = 'Мои';
    d.traits.push(fit);
    GURPS4.calc(d);
    await api.charSave({ id: 'au3', name: 'Аудит три', system: 'avpp', data: d, updated: Date.now() });
  });
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await p.evaluate(() => VTT.go('char', { charId: 'au3', tab: 'sheet' }));
  await W(1500);
  const tabs = await p.$$eval('.stabs button', x => x.map(y => y.dataset.ptab).filter(Boolean));
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(300);
    if (await p.$('[data-grec^="t|"]')) break;
  }
  const data = () => p.evaluate(async () => (await api.charLoad('au3')).data);
  const d0 = await data();
  const iRes = d0.traits.findIndex(t => /Energy Reserve/.test(t.name)),
    iFit = d0.traits.findIndex(t => t.name === 'Fit');
  const r0 = d0.traits[iRes];
  ok(
    'у паладина есть запертая уровневая черта «Запас сил»',
    iRes >= 0 && r0.tpl === 'class',
    JSON.stringify({ tpl: r0 && r0.tpl, lv0: r0 && r0.lv0 })
  );
  const openPen = async i => {
    const sel = `[data-grec="t|${i}"]`;
    await p.$eval(sel, el => el.scrollIntoView({ block: 'center' }));
    await p.hover(sel);
    await p.click(`${sel} .gy-pen`, { force: true });
    await W(500);
  };
  // ---------- уровень не ниже шаблонного ----------
  await openPen(iRes);
  ok('окно запертой черты: пояснение о замке', !!(await p.$('.gx-full .gy-lock')));
  const lvTxt = () => p.$eval('.gx-full [data-gxlv="-1"] + b', x => x.textContent).catch(() => '');
  const lvA = await lvTxt();
  await p.click('.gx-full [data-gxlv="-1"]');
  await W(200);
  const lvB = await lvTxt();
  ok('«−» в окне не опускает ниже уровня шаблона', lvA === lvB, `${lvA} → ${lvB}`);
  // ---------- режим «Текст»: снять метку, цену и отметку шаблона ----------
  await p.click('.gx-full [data-gymode="text"]');
  await W(200);
  const js = JSON.parse(await p.inputValue('[data-gyjson]'));
  ok('«Текст»: в записи есть id', !!js.id, js.id);
  const hack = { ...js, base_points: 99, points_per_level: 99, tags: [], mods: [] };
  delete hack.tpl;
  delete hack.tplOwn;
  delete hack.lv0;
  delete hack.id;
  await p.fill('[data-gyjson]', JSON.stringify(hack, null, 2));
  await p.click('.gx-full [data-gxok]');
  await W(700);
  const r1 = (await data()).traits[iRes];
  ok(
    'после «Текста» у запертой черты прежние отметка, метка, цена и id',
    r1.tpl === r0.tpl &&
      (r1.tags || []).some(x => /^Класс: /.test(x)) &&
      r1.base_points === r0.base_points &&
      r1.points_per_level === r0.points_per_level &&
      r1.id === r0.id,
    JSON.stringify({ tpl: r1.tpl, tags: r1.tags, bp: r1.base_points, id: r1.id })
  );
  // ---------- поле «Категории» ----------
  await openPen(iRes);
  const tagIn = await p.$('.gx-full [data-gxx="tags"]');
  if (tagIn) {
    await tagIn.fill('Advantage');
    await tagIn.dispatchEvent('input');
    await tagIn.dispatchEvent('change');
  }
  await p.click('.gx-full [data-gxok]');
  await W(700);
  const r2 = (await data()).traits[iRes];
  ok('поле «Категории» не снимает метку «Класс: …»', !!tagIn && (r2.tags || []).some(x => /^Класс: /.test(x)), JSON.stringify(r2.tags));
  // ---------- типы в режиме «Текст» ----------
  await openPen(iFit);
  await p.click('.gx-full [data-gymode="text"]');
  await W(200);
  const jf = JSON.parse(await p.inputValue('[data-gyjson]'));
  await p.fill('[data-gyjson]', JSON.stringify({ ...jf, tags: 'x' }));
  await p.click('.gx-full [data-gymode="simple"]');
  await W(200);
  const err = await p.$eval('.gy-err', x => x.textContent).catch(() => '');
  ok('«Текст»: tags строкой — ошибка, окно не сломано', /tags/.test(err) && !!(await p.$('[data-gyjson]')), err);
  // ---------- Esc с вопросом ----------
  await p.fill('[data-gyjson]', JSON.stringify({ ...jf, notes: 'правка' }));
  dlg = 'dismiss';
  dlgSeen = 0;
  await p.keyboard.press('Escape');
  await W(300);
  ok('Esc при правке спрашивает; «Нет» — окно на месте', dlgSeen === 1 && !!(await p.$('.gx-full')), String(dlgSeen));
  dlg = 'accept';
  await p.keyboard.press('Escape');
  await W(300);
  ok('Esc и «Закрыть» — окно закрыто, правка не сохранена', !(await p.$('.gx-full')) && !(await data()).traits[iFit].notes);
  await openPen(iFit);
  dlgSeen = 0;
  await p.keyboard.press('Escape');
  await W(300);
  ok('Esc без правок закрывает без вопроса', dlgSeen === 0 && !(await p.$('.gx-full')));
  // ---------- меню: «Вся группа — расовый шаблон» ----------
  const menu = async i => {
    const sel = `[data-grec="t|${i}"]`;
    await p.$eval(sel, el => el.scrollIntoView({ block: 'center' }));
    await W(300);
    await p.click(sel, { button: 'right', position: { x: 40, y: 10 } });
    await W(250);
    const m = await p.$$eval('.gx-menu [data-gxa]', x => x.map(y => y.dataset.gxa));
    await p.keyboard.press('Escape');
    await W(150);
    return m;
  };
  // запертая черта — первой: второе меню подряд иногда не открывается, а пустое меню прошло бы проверку
  const mR = await menu(iRes);
  await p.mouse.click(5, 5);
  await W(300);
  const mF = await menu(iFit);
  ok('меню запертой черты: нет «Вся группа — расовый шаблон»', mR.includes('edit') && !mR.includes('raceg'), mR.join(','));
  ok('меню своей черты в своей группе: пункт есть', mF.includes('raceg'), mF.join(','));
  // ---------- compare у требований и бонусов ----------
  const cmp = await p.evaluate(async () => {
    const X = await import('./gurps-edit-fields.js');
    const w = { prereqs: { prereqs: [{ type: 'skill_prereq', name: { compare: 'is', qualifier: 'Brawling' }, level: {} }] } };
    X.setPath(w, 'prereqs.prereqs.0.level.qualifier', 14);
    const v = { features: [{ type: 'skill_bonus', specialization: {} }] };
    X.setPath(v, 'features.0.specialization.qualifier', 'Pistol');
    return [w.prereqs.prereqs[0].level, v.features[0].specialization];
  });
  ok(
    'уровень требования — «не ниже», уточнение — «равно»',
    cmp[0].compare === 'at_least' && cmp[0].qualifier === 14 && cmp[1].compare === 'is',
    JSON.stringify(cmp)
  );
  const lvl = await p.evaluate(async () => {
    const Y = await import('./gurps-edit-full.js');
    const w = { name: 'x' };
    return [Y.textApply(w, '{"name":"x","levels":"abc"}'), Y.textApply(w, '{"name":"x","points":"4","weapons":[]}')];
  });
  ok('«Текст»: уровни не числом — ошибка, число строкой — можно', /levels/.test(lvl[0]) && lvl[1] === '', JSON.stringify(lvl));
  // ---------- лавка: класс и хват оружия, материал доспеха GURPS ----------
  const gk = await p.evaluate(async () => {
    const K = await import('./gurps-gear-kind.js'),
      S = await VTT.Sys.get('gurps4'),
      L = await GURPS4.lib(S),
      by = n => L.equipment.find(e => e.name.startsWith(n)),
      g = n => K.gearOf(by(n), S) || {};
    return {
      pistol: ['Auto Pistol', 'Derringer', 'Flintlock Pistol', 'Holdout Pistol'].map(n => g(n).hands),
      rifle: g('Assault Carbine').hands,
      back: g('Backsword').w,
      axe: g('Small Throwing Axe').w,
      lance: g('Lance').w,
      mats: L.equipment.filter(e => e.dr && e.dr.length && K.gearOf(e, S) && K.gearOf(e, S).mat).length,
    };
  });
  ok(
    'лавка: пистолеты — одной рукой, карабин — двумя; «Меч с обухом» — меч, метательный топорик — топор, копье всадника — копья',
    gk.pistol.every(x => x === 'one') &&
      gk.rifle === 'two' &&
      gk.back.includes('sword') &&
      !gk.back.includes('fist') &&
      gk.axe.includes('axe') &&
      gk.lance.includes('spear'),
    JSON.stringify(gk)
  );
  ok('лавка GURPS: у доспехов есть материал для фильтра «Доспех»', gk.mats >= 30, String(gk.mats));
  // ---------- пол по полю «Пол», ресурс паладина по-русски ----------
  const sx = await p.evaluate(() =>
    ['Мать', 'Мадам', 'Мужчина/женщина', 'men', 'girl', 'boy', 'Пол: ж', 'мужской', 'Женщина'].map(GURPS4.sexWord)
  );
  ok('пол: целые слова', sx.join() === 'f,f,,m,f,m,f,m,f', sx.join());
  const rs = await p.evaluate(async () => {
    const d = (await api.charLoad('au3')).data;
    d.res = (d.res || []).map(r => (r.rsv ? { ...r, name: 'Holy Power', v: 0 } : r));
    GURPS4.calc(d);
    return d.res.filter(r => r.rsv).map(r => r.name + ' ' + r.v);
  });
  ok('Запас сил паладина — «Сила Света», прежний «Holy Power» стал им же, остаток сохранен', rs.join() === 'Сила Света 0', rs.join());
  // ---------- «Название» у черты сеттинга: английское, «Название рус.» — русское; хранение прежнее (name — рус., en — англ.) ----------
  await p.evaluate(() => VTT.go('char', { charId: 'au3', tab: 'sheet' }));
  await W(1200);
  for (const t of tabs) {
    await p.click(`.stabs [data-ptab="${t}"]`).catch(() => {});
    await W(300);
    if (await p.$('[data-grec^="t|"]')) break;
  }
  const dE = await data(),
    iCR = dE.traits.findIndex(t => t.name === 'Боевые рефлексы' && t.en === 'Combat Reflexes');
  await openPen(iCR);
  const nf = await p.evaluate(() => {
    const d = document.querySelector('.gx-full');
    const lab = x => (x ? x.closest('label').querySelector('span').textContent + '=' + x.value : '');
    return [lab(d.querySelector('[data-gxx="en"]')), lab(d.querySelector('[data-gxx="name"]'))].join(' | ');
  });
  ok(
    'черта АвПП: «Название» — английское, «Название рус.» — русское',
    nf === 'Название=Combat Reflexes | Название рус.=Боевые рефлексы',
    nf
  );
  await p.fill('.gx-full [data-gxx="en"]', 'Combat Reflexes X');
  await p.dispatchEvent('.gx-full [data-gxx="en"]', 'change');
  await p.click('.gx-full [data-gxok]');
  await W(500);
  const cr = (await data()).traits[iCR];
  ok(
    'правка английского названия пишется в en, русское имя прежнее',
    cr.en === 'Combat Reflexes X' && cr.name === 'Боевые рефлексы' && !cr.ru,
    JSON.stringify([cr.en, cr.name, cr.ru])
  );
  // ---------- «Базовый: одна страница»: без растянутого пустого блока; нетронутая копия прежнего вида переносится ----------
  const one = await p.evaluate(async () => {
    const S = await VTT.Sys.get('gurps4'),
      t = S.templates.find(x => x.id === 'gurps-one'),
      it = t.pages[0].items;
    return { pts: it.some(i => i.type === 'gurps.points'), hero: it.find(i => i.type === 'gurps.hero').w, rev: S.tplRev };
  });
  ok(
    // с 2e1453f9 (решение автора 14.12.2026) блок «Очки» снова в готовых макетах — под атрибутами
    '«Одна страница»: имя во всю ширину, блок «Очки» под атрибутами',
    one.pts && one.hero === 12 && one.rev >= 3,
    JSON.stringify(one)
  );
  // ---------- узкий экран: шапка свернута, «▾» разворачивает, выбор помнится; имя на «Основе» один раз ----------
  // та же страница (localStorage с персонажем), окно уже
  const pn = p;
  await pn.setViewportSize({ width: 390, height: 844 });
  await pn.goto('http://localhost:8765/index.html');
  await pn.evaluate(() => {
    localStorage.removeItem('vtt:headMin');
    localStorage.removeItem('vtt:ptsBar');
  });
  await pn.reload();
  await pn.waitForTimeout(1500);
  await pn.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await pn.evaluate(async () => {
    // прежний вид «Одной страницы» у персонажа: при открытии становится новым
    const c = await api.charLoad('au3'),
      S = await VTT.Sys.get('gurps4'),
      old = JSON.parse(JSON.parse(JSON.stringify(S.prevTemplates.byId['gurps-one'])).pop());
    const t = { id: 'x', name: 'Базовый: одна страница', kind: 'screen', mode: 'grid', cols: 12, row: 40, pages: [] };
    t.pages = old.map(([title, bg, bgi, items], n) => ({
      id: 'p' + n,
      title,
      items: items.map(([type, x, y, w, h, pp], k) => ({
        id: 'i' + k,
        type,
        x,
        y,
        w,
        h,
        p: Object.fromEntries((pp ? pp.split('&') : []).map(s => [s.split('=')[0], JSON.parse(s.slice(s.indexOf('=') + 1))])),
      })),
    }));
    c.tpl = { ...(c.tpl || {}), screen: t };
    c.tplRev = 1;
    await api.charSave(c);
  });
  // перезапуск: персонаж читается заново из сохранения, перенос макета — при открытии
  await pn.reload();
  await pn.waitForTimeout(1500);
  await pn.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  await pn.evaluate(() => VTT.go('char', { charId: 'au3', tab: 'sheet' }));
  await pn.waitForTimeout(1500);
  const n1 = await pn.evaluate(() => ({
    min: document.querySelector('.shead').classList.contains('sh-min'),
    rs: getComputedStyle(document.querySelector('.shead > .sh-rs')).display,
    pts: !!document.querySelector('.sh-ptsmin'),
    h1: [...document.querySelectorAll('.w-h1')].filter(x => x.offsetWidth > 2).length,
    nm: !!document.querySelector('.shead .sh-nm b'),
  }));
  ok(
    '390: шапка свернута, очки значком, имя в шапке и не повторяется на листе',
    n1.min && n1.rs === 'none' && n1.pts && !n1.h1 && n1.nm,
    JSON.stringify(n1)
  );
  const mig = await pn.evaluate(async () => {
    // перенос делается при открытии, в сохранение попадает с ближайшей записью персонажа
    const c = VTT.state.char;
    return { rev: c.tplRev, pts: c.tpl.screen.pages[0].items.some(i => i.type === 'gurps.points') };
  });
  ok('нетронутая копия прежней «Одной страницы» получила новый вид', mig.rev >= 3 && mig.pts, JSON.stringify(mig));
  await pn.click('.shead .sh-fold');
  await pn.waitForTimeout(300);
  await pn.evaluate(() => VTT.go('char', { charId: 'au3', tab: 'sheet' }));
  await pn.waitForTimeout(1200);
  const n2 = await pn.evaluate(() => ({
    min: document.querySelector('.shead').classList.contains('sh-min'),
    key: localStorage.getItem('vtt:headMin'),
    ex: document.querySelector('.shead .sh-fold').getAttribute('aria-expanded'),
  }));
  ok('«▾» разворачивает шапку, выбор помнится после перерисовки', !n2.min && n2.key === '0' && n2.ex === 'true', JSON.stringify(n2));
  await pn.setViewportSize({ width: 1440, height: 900 });
  // ---------- неизвестная вкладка персонажа — лист ----------
  await p.evaluate(() => VTT.go('char', { charId: 'au3', tab: 'journal' }));
  await W(1200);
  ok(
    'неизвестная вкладка (старая ссылка) открывает лист, а не пустой экран',
    (await p.evaluate(() => VTT.state.tab)) === 'sheet' && !!(await p.$('.stabs'))
  );
  ok('без ошибок страницы', !errs.length, errs.join(' | '));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(`au3: ${n} из ${res.length}`);
  process.exit(n === res.length ? 0 : 1);
})();
