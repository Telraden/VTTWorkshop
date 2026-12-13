// Массовый бой: правила, сверенные с GURPS Mass Combat 27.11.2026 (страницы — по копии книги пользователя).
// Запуск (нужен сервер: node tools/tests/serve.js): node tools/tests/mc3.js; адрес — VTT_URL (по умолчанию 8765)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('PE ' + e.message + ' @' + (e.stack || '').split('\n')[1]));
  p.on('console', m => m.type() === 'error' && errs.push('CE ' + m.text()));
  p.on('dialog', d => d.accept());
  await p.goto(process.env.VTT_URL || 'http://localhost:8765/index.html');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(900);
  await p.click('[data-mnuhsec="tools"]').then(() => p.click('[data-go2="mass"]'));
  await p.waitForTimeout(600);
  const res = await p.evaluate(async () => {
    const out = [],
      eq = (name, got, want) => out.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want }),
      db = Mass._db(),
      U = (n, ts, x = {}) => ({
        n,
        ts,
        sup: false,
        cls: [],
        neu: [],
        tr: 0,
        wt: '1',
        mob: 'Пешком',
        raise: 0,
        maint: 0,
        tl: 3,
        dbl: false,
        qty: 1,
        own: true,
        ...x,
      }),
      redraw = () => {
        const t = document.querySelector('[data-mb="terrain"]');
        t.value = db.battle.terrain;
        t.dispatchEvent(new Event('change', { bubbles: true }));
      },
      fresh = () => {
        const B = db.battle;
        Object.assign(B, { round: 0, over: '', cas: { a: 0, b: 0 }, pb: 0, pbSide: '', log: [], after: null, pursued: false });
        Object.assign(B, {
          meet: false,
          river: false,
          night: false,
          weather: false,
          surp: '',
          surp0: '',
          ambush: '',
          kind: 'field',
          terrain: 'Равнинный',
          revolt: {},
          fanBlock: {},
          revoltDone: false,
        });
        B.side.a = { st: 'atk', risk: 0, hero: 0, db: 0, spec: 0, desp: false };
        B.side.b = { st: 'def', risk: 0, hero: 0, db: 0, spec: 0, desp: false };
        return B;
      };
    db.armies = [
      { id: 'x', name: 'Икс', skill: 12, units: [U('Пехота', 40), U('Разведчики', 10, { cls: ['Разв'] })] },
      { id: 'y', name: 'Игрек', skill: 12, units: [U('Пехота', 50)] },
    ];
    db.battle.a = 'x';
    db.battle.b = 'y';
    let B = fresh();
    // ограничения стратегий (с. 50–54)
    B.meet = true;
    B.side.a.st = 'datk';
    eq('встречный бой: Взвешенная атака запрещена (с. 50)', /встречном/.test(Mass.stratErr(B)), true);
    B = fresh();
    B.side.b = { ...B.side.b, st: 'ddef', db: 2 };
    eq('Взвешенная защита с бонусом в первом раунде можно', Mass.stratErr(B), '');
    B.round = 1;
    eq('Взвешенная защита во втором раунде нельзя (с. 52)', /первом раунде/.test(Mass.stratErr(B)), true);
    B = fresh();
    B.side.a.desp = true;
    eq('отчаянная без перевеса потерь 25% нельзя (с. 54)', /25%/.test(Mass.stratErr(B)), true);
    B.cas.a = 30;
    eq('отчаянная при потерях 30% против 0% можно', Mass.stratErr(B), '');
    B = fresh();
    B.surp = 'a';
    eq('застигнутые врасплох: только Восстановление строя или Полное отступление (с. 51)', /врасплох/.test(Mass.stratErr(B)), true);
    B.side.a.st = 'rally';
    eq('застигнутые врасплох: Восстановление строя можно', Mass.stratErr(B), '');
    B.surp = '';
    eq('Восстановление строя без «врасплох» нельзя (с. 52)', /только застигнутые/.test(Mass.stratErr(B)), true);
    B = fresh();
    B.ambush = 'a';
    B.side.a.st = 'def';
    eq('засада: защита в первом раунде нельзя (с. 51)', /засаду/.test(Mass.stratErr(B)), true);
    // переправа: СО атакующей пехоты вдвое меньше, разведчики без инженеров тоже (с. 46)
    B = fresh();
    B.river = true;
    eq('переправа: атакующий 25 вместо 50', Mass.basics(B).sa.ts, 25);
    B.side.a.st = 'def';
    B.side.b.st = 'atk';
    eq('переправа: штраф у той стороны, что атакует', [Mass.basics(B).sa.ts, Mass.basics(B).sb.ts], [50, 25]);
    // ночные существа днем вдвое слабее (с. 14)
    B = fresh();
    db.armies[1].units[0].f = { nightc: true };
    eq('ночные существа днем 25, ночью 50', [Mass.basics(B).sb.ts, Mass.basics({ ...B, night: true }).sb.ts], [25, 50]);
    db.armies[1].units[0].f = {};
    // превосходство разведки: в базовый модификатор не входит, рейду дает +1 (с. 46, 53)
    B = fresh();
    const bs = Mass.basics(B);
    eq('превосходство разведки +3 у Икс, базовый без него', [bs.a.sup['Разв'], bs.a.total], [3, 0]);
    // обе стороны на переговорах — пауза без потерь (с. 53)
    B = fresh();
    B.side.a.st = B.side.b.st = 'parl';
    redraw();
    document.querySelector('[data-mround]').click();
    eq('Переговоры с обеих сторон: раунд прошел, потерь нет', [B.round, B.cas.a, B.cas.b, B.over], [1, 0, 0, '']);
    // стоянка на поле: −5% до уменьшения вдвое (с. 58)
    B = fresh();
    B.over = 'Победа: Икс — тест.';
    B.after = { a: 15, b: 60 };
    B.afterRaw = 35;
    redraw();
    document.querySelector('[data-mpurs="4"]').click();
    eq('остались на поле: 35% − 5% = 30%, после боя 15%', [B.afterRaw, B.after.a], [30, 15]);
    const EL = await api.assetJson('data/masscombat.json');
    eq('элементов в справочнике (сверено с английским оригиналом: 116)', EL.length, 116);
    // ---------- 29.11.2026: передвижение (с. 39–40, 69) ----------
    eq('скорость: механизированные ТУ8 без дорог 60 + 2 × 15 = 90 (с. 39)', Mass.mobSpeed('Мех', 8, 'off').land, 90);
    eq(
      'скорость: моторизованные ТУ7 по хорошей дороге 120 + 30 = 150, по грунтовой 60 (с. 39)',
      [Mass.mobSpeed('Мотор', 7, 'good').land, Mass.mobSpeed('Мотор', 6, 'dirt').land],
      [150, 60]
    );
    eq('скорость: морские ТУ6 — 160 + 3 × 40 = 280 (с. 40)', Mass.mobSpeed('Море', 6, 'good').water, 280);
    eq('радиус МВ ТУ8 — 100 × 4 = 400 миль (с. 40)', Mass.mobSpeed('МВ', 8, 'good').radius, 400);
    const rich = { units: [U('Пехота', 1, { qty: 3 }), U('Рыцари', 5, { mob: 'Кон', qty: 2 }), U('Шар', 1, { mob: '0' })] };
    eq('пример книги: пешие и ездовые по дорогам — 20 миль в день (с. 40)', Mass.armySpeed(rich, { road: 'good' }).land, 20);
    eq(
      'марш-бросок ×1,5, с гражданскими ×0,5, без дорог 10 (с. 40)',
      [
        Mass.armySpeed(rich, { road: 'good', fm: true }).land,
        Mass.armySpeed(rich, { road: 'good', civ: true }).land,
        Mass.armySpeed(rich, { road: 'off' }).land,
      ],
      [30, 10, 10]
    );
    eq(
      'ночью без дорог вдвое медленнее, нет безопасности ×2 (с. 40)',
      [Mass.armySpeed(rich, { road: 'off', night: true }).land, Mass.armySpeed(rich, { road: 'good', nosec: true }).land],
      [5, 40]
    );
    eq('без своего хода — в списке на перевозку', Mass.armySpeed(rich, {}).carried, ['Шар']);
    const mA = { units: [] };
    Mass._rand(() => 0);
    Mass.marchDay(mA, 10);
    Mass.marchDay(mA, 10);
    const l3 = Mass.marchDay(mA, 10).line;
    eq('марш-бросок: день 3 — Администрация +1 (с. 40)', /День 3: Администрация 11 \(\+1\)/.test(l3), true);
    Mass._rand(() => 0.999);
    const cf = Mass.marchDay({ units: [] }, 10);
    eq('марш-бросок: критический провал — 10% потерь (с. 40)', cf.lost, 10);
    // ---------- особенности (с. 10–14, 16) ----------
    eq('ховеркрафт +80% (с. 12)', Mass.costMul(U('Х', 1, { f: { hover: true } }), 2), 1.8);
    eq(
      'фанатики: Элитные +100% к созданию вместо +200% (с. 16)',
      [Mass.costMul(U('Ф', 1, { qt: 'elite', f: { fan: true } }), 2), Mass.costMul(U('Э', 1, { qt: 'elite' }), 2)],
      [2, 3]
    );
    const mc = Mass.sum(
      {
        units: [
          U('Наемники', 1, { raise: 60000, maint: 12000, f: { merc: 'short' } }),
          U('Ополчение', 1, { raise: 60000, maint: 12000, f: { mil: 'near' } }),
        ],
      },
      null
    );
    eq('наемники: создание 0, плата 1,5 содержания; ополчение у дома — содержание 0 (с. 12–13)', [mc.raise, mc.maint], [60000, 18000]);
    eq(
      'роспуск: 2 элемента по $60К на своей земле — $24К, в кампании — 0 (с. 20)',
      [Mass.disbandPay(U('П', 1, { raise: 60000 }), 2, true), Mass.disbandPay(U('П', 1, { raise: 60000 }), 2, false)],
      [24000, 0]
    );
    // нелояльные: 30% СО — мятеж при 3d ≤ 5 (с. 11)
    B = fresh();
    db.armies[0].units = [U('Пехота', 70), U('Рабы', 30, { f: { disl: true } })];
    eq('нелояльные 30% СО: цель мятежа 5 (с. 11)', Mass.revoltTarget(Mass.sum(db.armies[0], B, 'a')), 5);
    Mass._rand(() => 0);
    redraw();
    document.querySelector('[data-mrevolt]').click();
    eq(
      'мятеж: нелояльные переходят к врагу — 70 против 80 (с. 11)',
      [B.revolt.a, Mass.basics(B).sa.ts, Mass.basics(B).sb.ts],
      [true, 70, 80]
    );
    // несдержанные: +1 в первом раунде при Атаке (с. 12)
    B = fresh();
    db.armies[0].units = [U('Пехота', 40), U('Берсерки', 10, { f: { imp: true } })];
    redraw();
    document.querySelector('[data-mround]').click();
    eq('несдержанные 20%: +1 к Атаке в первом раунде (с. 12)', /несдержанные \+1/.test(B.log[0].lines.join(' ')), true);
    // фанатики: провал Лидерства — Полное отступление не выбрано (с. 11)
    B = fresh();
    db.armies[0].units = [U('Пехота', 40), U('Фанатики', 10, { f: { fan: true } })];
    B.side.a.st = 'fr';
    Mass._rand(() => 0.999);
    redraw();
    document.querySelector('[data-mround]').click();
    eq('фанатики: провал Лидерства — раунда нет, отступление запрещено (с. 11)', [B.round, /Фанатики/.test(Mass.stratErr(B))], [0, true]);
    Mass._rand(null);
    // переправа: 5 × СО инженеров элементов без штрафа (с. 46)
    B = fresh();
    db.armies[0].units = [U('Пехота', 10, { qty: 4 }), U('Саперы', 0.4, { cls: ['Инж'] })];
    B.river = true;
    eq('переправа: инженеры СО 0,4 проводят 2 элемента — 0,4 + 2 × 10 + 2 × 5 = 30,4', Math.round(Mass.basics(B).sa.ts * 10) / 10, 30.4);
    // флагман — элемент УВ в водном бою (с. 11); ховеркрафт воюет у берега (с. 12); корабль конца ТУ5 — СО ½ (с. 34)
    B = fresh();
    B.kind = 'ocean';
    db.armies[0].units = [U('Фрегат', 100, { mob: 'Море', cls: ['Вод'], f: { flag: true } })];
    eq('флагман в океане: УВ = 100', Mass.basics(B).sa.cls['УВ'], 100);
    B.kind = 'coast';
    db.armies[1].units = [U('Ховер', 20, { mob: 'Мотор', tl: 7, f: { hover: true } }), U('Пехота', 50)];
    eq('ховеркрафт у берега идет в СО, пехота — нет', Mass.basics(B).sb.ts, 20);
    const ship = { ...EL.find(e => e.n === 'Крупный боевой корабль'), tlNow: 6, late5: true };
    eq('корабль конца ТУ5: 40 000 → 20 000 (с. 34)', Mass.unitTS(ship, null), 20000);
    // пленные (с. 59): 5 сдавшихся элементов по 10 человек при потерях 60% — 20 пленных
    B = fresh();
    B.after = { a: 15, b: 60 };
    db.armies[1].units = [U('Пехота', 5, { qty: 10 })];
    eq('пленные: 5 × 10 × (1 − 60%) = 20 (с. 59)', Mass.prisoners(B, Mass.basics(B), 'b', 5, 10).men, 20);
    db.armies = [];
    db.battle = fresh();
    return out;
  });
  const bad = res.filter(r => !r.ok);
  bad.forEach(r => console.log('НЕ ТАК:', r.name, 'получено', JSON.stringify(r.got), 'нужно', JSON.stringify(r.want)));
  console.log(`mc3: ${res.length - bad.length} из ${res.length} OK`);
  console.log(errs.join('\n'));
  await b.close();
  process.exit(bad.length || errs.length ? 1 : 0);
})();
