// Уровень 0 у черт с уровнями из gmentor: Магичность 0 остается 0 (5 очков), уровень 1 — 15 очков, черта без <levels> —
// уровень 1. Выгрузка в gmentor и повторный разбор сохраняют уровень 0. GURPS и АвПП (одно ядро).
// Запуск (нужен сервер на 8765): node tools/tests/mg0.js
const { chromium } = require('playwright');
const XML = `<!--?xml version="1.0" encoding="UTF8" ?-->
<character version="2"><profile><name>Уровень ноль</name><tech_level>3</tech_level></profile><total_points>100</total_points>
<st>10</st><dx>10</dx><iq>10</iq><ht>10</ht><advantage_list>
<advantage version="2"><name>Magery</name><name-loc>Магичность</name-loc><base_points>5</base_points><points_per_level>10</points_per_level><levels>0</levels><reference>B66</reference></advantage>
<advantage version="2"><name>Acute Vision</name><name-loc>Острое зрение</name-loc><points_per_level>2</points_per_level><levels>1</levels><reference>B35</reference></advantage>
<advantage version="2"><name>Hard to Kill</name><name-loc>Трудно убить</name-loc><points_per_level>2</points_per_level><reference>B58</reference></advantage>
</advantage_list><skill_list></skill_list><spell_list></spell_list><equipment_list></equipment_list></character>`;
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage(),
    errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  // обмен GCS и GMentor — ленивый модуль (app/lazy.js, gcs): проверка зовет его методы напрямую
  await p.waitForFunction(() => window.VTT && VTT.Lazy, null, { timeout: 30000 }).then(() => p.evaluate(() => VTT.Lazy.need('gcs')));
  await p.waitForTimeout(1200);
  const out = await p.evaluate(async x => {
    const R = [],
      eq = (name, got, want) => R.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
    for (const sys of ['gurps4', 'avpp']) {
      const S = await Sys.get(sys);
      await GURPS4.lib(S);
      const pick = d => Object.fromEntries(['Magery', 'Acute Vision', 'Hard to Kill'].map(n => [n, d.traits.find(t => t.name === n)]));
      const d = GURPS4.fromGMX(S, x).data,
        T = pick(d);
      eq(`${sys}: Магичность — уровень 0`, T.Magery.levels, 0);
      eq(`${sys}: Магичность 0 — 5 очков`, GURPS4.traitCost(T.Magery), 5);
      eq(`${sys}: Острое зрение 1 — 2 очка`, GURPS4.traitCost(T['Acute Vision']), 2);
      eq(`${sys}: без <levels> — уровень 1`, T['Hard to Kill'].levels, 1);
      // выгрузка в gmentor и повторный разбор
      const xml = GURPS4.toGMX(S, { name: 'Уровень ноль', system: sys, data: d });
      eq(`${sys}: в выгрузке <levels>0</levels> у Магичности`, /<name>Magery<\/name>[\s\S]*?<levels>0<\/levels>/.test(xml), true);
      const T2 = pick(GURPS4.fromGMX(S, xml).data);
      eq(`${sys}: после повторного разбора Магичность 0 и 5 очков`, [T2.Magery.levels, GURPS4.traitCost(T2.Magery)], [0, 5]);
      // Магичность 1 из файла — 15 очков (уровень 1 не теряется)
      const d1 = GURPS4.fromGMX(S, x.replace('<levels>0</levels>', '<levels>1</levels>')).data;
      eq(`${sys}: Магичность 1 — 15 очков`, GURPS4.traitCost(pick(d1).Magery), 15);
    }
    return R;
  }, XML);
  for (const r of out)
    console.log(r.ok ? 'OK  ' : 'FAIL', r.name, r.ok ? '' : `получено ${JSON.stringify(r.got)}, ждали ${JSON.stringify(r.want)}`);
  if (errs.length) console.log('FAIL ошибки страницы:', errs.slice(0, 3).join(' | '));
  const bad = out.filter(r => !r.ok).length + (errs.length ? 1 : 0);
  console.log(`mg0: ${out.length - out.filter(r => !r.ok).length} из ${out.length}${bad ? ' — ЕСТЬ ПРОВАЛЫ' : ' OK'}`);
  await b.close();
  process.exit(bad ? 1 : 0);
})();
