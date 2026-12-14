// Статисты из заготовки: /mook <имя заготовки> берет защиты, СП, теги и стойкость из нее; значения сцены для /mook без заготовки;
// «Обновить из заготовки»; конструктор врагов кладет в заготовку теги (нежить → слабость к Свету у АвПП).
// Запуск (нужен сервер на 8765): node tools/tests/mook1.js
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
  const W = (ms = 400) => p.waitForTimeout(ms);
  await p.goto('http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await W(1500);
  await p.evaluate(() => document.querySelector('#wnCard') && document.querySelector('#wnCard').remove());
  // ---------- конструктор врагов: заготовка с тегом ----------
  await p.click('#goHome').catch(() => {});
  await W(500);
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-foe]'));
  await p.waitForSelector('[data-fm="tpl"]');
  await p.selectOption('[data-fm="sys"]', 'avpp');
  await W(300);
  await p.selectOption('[data-fm="tpl"]', 'skeleton');
  await W(300);
  await p.click('[data-fmgo="mook"]');
  await W(800);
  const kv = await p.evaluate(async () =>
    (await VTT.TableStore.mooksGet(await VTT.TableStore.curCamp())).map(m => ({
      name: m.name,
      tags: m.tok.tags,
      def: m.tok.def,
      dr: m.tok.dr,
    }))
  );
  ok(
    'заготовка «Скелет» из конструктора врагов хранит тег «нежить»',
    kv.length === 1 && (kv[0].tags || []).includes('нежить'),
    JSON.stringify(kv)
  );
  // ---------- стол ----------
  await p.evaluate(() => VTT.go('table'));
  await W(1500);
  const r = await p.evaluate(async () => {
    const { TS } = await import('./table-state.js'),
      K = VTT.Table.kit,
      out = {};
    TS.mooks = [
      {
        id: 'mk1',
        name: 'Тестовый орк',
        tok: { hp: { v: 9, max: 9 }, def: 8, par: 9, dr: 2, vuln: 2, tags: ['нежить'], dmul: 'half', pfweak: 3, pfres: 2, side: 'enemy' },
      },
    ];
    TS.sc.csys = 'gurps4';
    TS.sc.mookDef = { name: 'Статист', hp: 3, def: 7, dr: 1 };
    const n0 = TS.sc.tokens.length;
    K.command('/mook Тестовый орк 15');
    const t = TS.sc.tokens[TS.sc.tokens.length - 1];
    out.fromTpl = TS.sc.tokens.length === n0 + 1 &&
      t && {
        hp: t.hp,
        def: t.def,
        par: t.par,
        dr: t.dr,
        vuln: t.vuln,
        tags: t.tags,
        dmul: t.dmul,
        pfweak: t.pfweak,
        pfres: t.pfres,
        from: t.from,
      };
    // начало названия
    K.command('/mook Тестовый');
    out.prefix = TS.sc.tokens[TS.sc.tokens.length - 1].from === 'mk1';
    // без заготовки: значения сцены
    K.command('/mook Неведомый 5');
    const u = TS.sc.tokens[TS.sc.tokens.length - 1];
    out.plain = { name: u.name, hp: u.hp, def: u.def, dr: u.dr, from: u.from };
    // заготовку поменяли → «Обновить из заготовки»
    TS.mooks[0].tok.def = 11;
    TS.mooks[0].tok.dr = 4;
    delete TS.mooks[0].tok.vuln;
    const before = { def: t.def, dr: t.dr };
    out.n = K.multi.syncMook(t);
    out.sync = { def: t.def, dr: t.dr, vuln: t.vuln, hp: t.hp, before };
    out.nomatch = K.multi.syncMook(u);
    TS.sel = t;
    return out;
  });
  ok(
    '/mook по имени заготовки: защиты, СП, теги и стойкость из заготовки, хиты 15',
    r.fromTpl && r.fromTpl.def === 8 && r.fromTpl.par === 9 && r.fromTpl.dr === 2 && r.fromTpl.hp.max === 15 && r.fromTpl.from === 'mk1',
    JSON.stringify(r.fromTpl)
  );
  ok(
    'перенесены уязвимость, D&D-стойкость, слабость и сопротивление PF2e, теги',
    r.fromTpl.vuln === 2 &&
      r.fromTpl.dmul === 'half' &&
      r.fromTpl.pfweak === 3 &&
      r.fromTpl.pfres === 2 &&
      (r.fromTpl.tags || []).includes('нежить')
  );
  ok('начало названия тоже находит заготовку', r.prefix === true);
  ok(
    '/mook без заготовки: защита и СП из значений сцены, хиты из команды',
    r.plain.def === 7 && r.plain.dr === 1 && r.plain.hp.max === 5 && !r.plain.from,
    JSON.stringify(r.plain)
  );
  ok(
    '«Обновить из заготовки»: защита и СП пересчитаны, снятая уязвимость убрана, хиты прежние',
    r.sync.def === 11 && r.sync.dr === 4 && r.sync.vuln === undefined && r.sync.hp.max === 15,
    JSON.stringify(r.sync)
  );
  ok('у статиста без заготовки обновлять нечего (−1)', r.nomatch === -1);
  // кнопка «Обновить из заготовки» — внизу окна «Настройки токена» (token-cfg.js, P.mook; раньше — в боковой панели)
  const has = await p.evaluate(async () => {
    const K = VTT.Table.kit,
      { TS } = await import('./table-state.js');
    for (const t of TS.sc.tokens) {
      if (!K.tokCfg.open(t, 'main')) continue;
      await new Promise(r => setTimeout(r, 80));
      const b = document.querySelector('.tkc .tkc-f [data-tmooksync]');
      if (b) {
        const name = t.name;
        K.tokCfg.close();
        return name;
      }
    }
    K.tokCfg.close();
    return '';
  });
  ok('в окне «Настройки токена» есть «Обновить из заготовки»', !!has, has);
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`mook1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
