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
  await p.click('[data-go2="mass"]');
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
    eq('элементов в справочнике', (await api.assetJson('data/masscombat.json')).length, 104);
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
