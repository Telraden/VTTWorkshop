// Союзник-бес АвПП (шаблон allies.json): черта «Союзник: бес (25%, постоянно)» и сам бес как персонаж.
// Цена союзника — Basic Set B36: 25% очков героя — 1 очко, частота «постоянно» ×4, итого 4; бюджет беса — 25% от базы 150 = 37 очков.
// Запуск: node tools/tests/ally1.js (нужен сервер на 8765).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 1400, height: 1000 } }),
    errs = [],
    out = [];
  p.on('pageerror', e => errs.push(e.message));
  const eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(2000);
  const r = await p.evaluate(async () => {
    const S = await Sys.get('avpp');
    S.lib = null;
    const G = Sys.eng(S);
    await G.lib(S);
    const res = {},
      cl = o => JSON.parse(JSON.stringify(o)),
      T = () => cl(S.lib.traits.find(x => x.name === 'Союзник: бес (25%, постоянно)'));
    const t = T();
    res.always = G.traitCost(t);
    res.en = t.en;
    // частота и сила — по одному выбору в группе
    const set = (t, pw, fr) => {
      t.mods.forEach(m => {
        if (m.grp === 'Сила союзника') m.on = m.name === pw;
        if (m.grp === 'Частота появления') m.on = m.name === fr;
      });
      return G.traitCost(t);
    };
    res.f15 = set(T(), '25% очков героя', 'Появляется почти всегда (15-)');
    res.f12 = set(T(), '25% очков героя', 'Появляется часто (12-)');
    res.p50 = set(T(), '50% очков героя', 'Появляется постоянно');
    res.rare = set(T(), '25% очков героя', 'Появляется редко (6-)'); // 1 × ½ = ½, округление вверх
    // стандартный Ally из библиотеки GURPS дает ту же цену
    const A = cl(S.lib.traits.find(x => /^Ally \(/.test(x.name)));
    A.mods.forEach(m => (m.on = /^25% of/.test(m.name) || m.name === 'Появляется постоянно'));
    res.libAlly = G.traitCost(A);
    // класс чернокнижника: «12-, призываемый» стоит 4
    const K = S.lib.setting.classes.find(k => k.id === 'чернокнижник');
    res.warlock = K.traits.find(x => /^Союзник: бес/.test(x.name)).pts;
    // бес как персонаж
    const R = G.buildAlly(S, 'бес'),
      C = G.calc(R.d),
      W = G.weapons(R.d, C);
    res.budget = R.budget;
    res.base = R.base;
    res.spent = C.pts.spent;
    res.pts = {
      attrs: C.pts.attrs,
      adv: C.pts.adv,
      dis: C.pts.dis,
      quirk: C.pts.quirk,
      skills: C.pts.skills,
      left: C.pts.left,
      start: C.pts.start,
    };
    res.miss = R.miss;
    res.attrs = [C.st, C.dx, C.iq, C.ht, C.hp, C.will, C.per, C.fp, C.move, C.dodge];
    res.sm = R.d.sm;
    res.bolt = W.filter(w => w.ranged).map(w => [w.item, w.skill, w.damage]);
    res.tags = R.tags;
    res.nTr = R.d.traits.length;
    res.nSk = R.d.skills.length;
    // предел недостатков АвПП (−75, причуды −5): у беса счет по порогам книги не нарушен
    res.allyLim = [R.dlimit, R.qlimit, R.d.dlimit, R.d.qlimit];
    res.limits = [S.lib.setting.rules.points, S.lib.setting.rules.dlimit, S.lib.setting.rules.qlimit];
    res.disCount = C.pts.disCount;
    // школа Огонь у стрелы и сопротивление Огню 5 у беса
    const { AvSchools } = await import('./avpp-schools.js');
    const ch = { system: 'avpp', data: R.d, tags: R.tags };
    res.school = AvSchools.schoolOf({}, { item: 'Огненная стрела' }, ch);
    res.fireRes = AvSchools.targetVs({}, ch, 'fire').res;
    // файл gmentor
    const xml = G.toGMX(S, { id: 'x', name: 'Бес', system: 'avpp', data: R.d });
    res.gmx = [
      /<total_points>37<\/total_points>/.test(xml),
      /<st>6<\/st><dx>12<\/dx><iq>11<\/iq><ht>10<\/ht>/.test(xml),
      /<sm>-2<\/sm>/.test(xml),
    ];
    // конструктор врагов
    const { FoeMaker } = await import('./foe-maker.js');
    const F = FoeMaker.TPL.find(x => x.ally === 'бес');
    res.foe = !!F && F.g === 'Союзники АвПП';
    // GURPS без сеттинга союзников не имеет
    const S4 = await Sys.get('gurps4');
    await Sys.eng(S4).lib(S4);
    res.g4 = (S4.lib.setting || {}).allies || null;
    return res;
  });
  // окно «Конструктор врагов»: АвПП → шаблон «Бес» → блок и создание союзника
  await p.evaluate(() => FoeMaker.open());
  await p.waitForSelector('[data-fm="sys"]');
  await p.selectOption('[data-fm="sys"]', 'avpp');
  await p.waitForTimeout(800);
  await p.selectOption('[data-fm="tpl"]', 'ally-бес');
  await p.waitForTimeout(800);
  const ui = await p.evaluate(() => (document.querySelector('.fm-r') || {}).innerText || '');
  eq(
    'окно: бес, 37 из 150, 37 потрачено',
    [/Бес/.test(ui), /37 из базы 150/.test(ui), /37 потрачено/.test(ui), /Огненная стрела/.test(ui)],
    [true, true, true, true]
  );
  await p.click('[data-fmgo="char"]');
  await p.waitForTimeout(800);
  const ch = await p.evaluate(async () => {
    const L = await api.charList();
    const e = L.find(x => x.name === 'Бес'),
      c = e && (await api.charLoad(e.id));
    return c ? { sys: c.system, tags: c.tags, total: c.data.total, npc: c.npc } : null;
  });
  eq('создан персонаж-союзник', ch, { sys: 'avpp', tags: ['Союзник', 'демон', 'бес'], total: 37, npc: true });
  eq('цена «Союзник: бес (25%, постоянно)» = 4', r.always, 4);
  eq('английский ключ', r.en, 'Ally: Imp (25%, Constantly)');
  eq('15- = 3', r.f15, 3);
  eq('12- = 2', r.f12, 2);
  eq('50%, постоянно = 8', r.p50, 8);
  eq('6- = 1 (½ вверх)', r.rare, 1);
  eq('Ally из библиотеки GURPS, 25% постоянно = 4', r.libAlly, 4);
  eq('чернокнижник: бес 12-, призываемый = 4', r.warlock, 4);
  eq('база сеттинга 150', r.base, 150);
  eq('бюджет беса 25% от 150 = 37', r.budget, 37);
  eq('потрачено 37 очков', r.spent, 37);
  eq('очки по статьям', r.pts, { attrs: 20, adv: 37, dis: -30, quirk: 0, skills: 10, left: 0, start: 37 });
  eq('все записи из библиотеки', r.miss, []);
  eq('СЛ ЛВ ИН ЗД ЕЖ Воля Восп ЕУ Ход Уклонение', r.attrs, [6, 12, 11, 10, 8, 11, 11, 10, 5, 8]);
  eq('модификатор размера −2', r.sm, -2);
  eq('Огненная стрела 2d burn, навык 14', r.bolt, [['Огненная стрела', 14, '2d burn']]);
  eq('9 черт и 3 навыка', [r.nTr, r.nSk], [9, 3]);
  eq('метки', r.tags, ['Союзник', 'демон', 'бес']);
  eq('правила АвПП 150 / −75 / −5', r.limits, [150, -75, -5]);
  eq('пределы союзника: 25% от −75 и −5 = −18 и −1', r.allyLim, [-18, -1, -18, -1]);
  eq('недостатки шаблона беса (−30 и СЛ 6) расовые: в личные не входят', [r.pts.dis, r.disCount >= r.allyLim[0]], [-30, true]);
  eq('личные недостатки беса 0', r.disCount, 0);
  eq('школа стрелы — огонь', r.school, 'fire');
  eq('сопротивление огню 5', r.fireRes, 5);
  eq('gmentor: 37 очков, атрибуты, размер', r.gmx, [true, true, true]);
  eq('шаблон в конструкторе врагов', r.foe, true);
  eq('в чистом GURPS союзников сеттинга нет', r.g4, null);
  for (const x of out)
    console.log((x.ok ? 'OK   ' : 'FAIL ') + x.name + (x.ok ? '' : `: ${JSON.stringify(x.got)} вместо ${JSON.stringify(x.want)}`));
  if (errs.length) console.log('ошибки страницы:', errs);
  const bad = out.filter(x => !x.ok).length + errs.length;
  console.log(`ally1: ${out.length - out.filter(x => !x.ok).length} из ${out.length} ${bad ? 'ЕСТЬ ОШИБКИ' : 'OK'}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
