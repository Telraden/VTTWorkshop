// АвПП и GURPS: названия и ступени после закрытия плана (09.12.2026) — ступени ядов (Смертельный — Подмастерье, остальные — Ученик),
// английские ключи АвПП по WoW (Jeweler's Kit, Feral Charge, Windfury Attack), у черт рас и классов английский ключ есть у всех,
// русские названия 12 заклинаний по русской «Магии» (Пир дураков, Прыжки по облакам, Контроль элементаля, Обостренный слух…),
// списки заклинаний лора по алфавиту.
// Запуск (нужен сервер на 8765): node tools/tests/avn1.js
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
    const S = await Sys.get('avpp');
    S.lib = null;
    const L = await GURPS4.lib(S),
      X = L.setting,
      cat = (await import('./avpp-craft.js')).Craft.catalog(S),
      tier = n => (cat.find(x => x.name === n) || {}).tier;
    out.poison = ['Быстродействующий яд', 'Смертельный яд', 'Калечащий яд', 'Дурманящий яд', 'Быстродействующий яд II'].map(tier);
    const it = id => X.items.find(x => x.id === id) || L.equipment.find(x => x.id === id) || {};
    out.jew = it('av-t8').en;
    const ab = n => (X.abilities.find(a => a.name === n) || {}).en;
    out.feral = ab('Звериная атака (облик медведя)');
    out.wind = ab('Двойной удар ветра');
    out.noEn = [...X.races.flatMap(r => r.traits), ...X.classes.flatMap(k => k.traits), ...X.classes.flatMap(k => k.skills), ...X.abilities]
      .filter(t => !t.en)
      .map(t => t.name);
    const sp = n => GURPS4.ruName(S, 'p', { name: n });
    out.ru = [
      "Fool's Banquet",
      'Cloud Vaulting',
      'Beast Soother',
      'Cloud Walking',
      'Control Air Elemental',
      'Keen Hearing',
      'Keen Vision',
    ].map(sp);
    // то же в GURPS
    const S4 = await Sys.get('gurps4');
    await GURPS4.lib(S4);
    out.ru4 = ['Control Fire Elemental', 'Keen Touch', 'Keen Taste and Smell'].map(n => GURPS4.ruName(S4, 'p', { name: n }));
    // лор: rev, новые имена, списки «A (B); C (D)» по алфавиту
    const j = await (await fetch('lore/avpp.json')).json(),
      txt = JSON.stringify(j);
    out.rev = j.rev;
    out.old = [
      'Пир дурака (',
      'Прыжок по облакам',
      'Власть над элементалем',
      'Острый слух (Keen',
      'Хождение по облакам',
      'Успокоение зверя',
    ].filter(s => txt.includes(s));
    out.poisLore = (txt.match(/<p>Смертельный яд<\/p><p><i>Deadly Poison<\/i><\/p><div>([^<]*)<\/div>/) || [])[1];
    let bad = 0,
      n = 0;
    for (const pg of j.pages || []) {
      for (const m of String(pg.html || pg.text || '').matchAll(/<p>([^<]*?)<\/p>/g)) {
        if (!/Контроль элементаля|Обостренн|Прыжки по облакам|Ходьба по облакам|Пир дураков/.test(m[1]) || !m[1].includes('; ')) continue;
        n++;
        const it2 = m[1].split('; ');
        if ([...it2].sort((a, c) => a.localeCompare(c, 'ru')).join('; ') !== m[1]) bad++;
      }
    }
    out.lists = { n, bad };
    return out;
  });
  ok(
    'ступени ядов: Ученик, Подмастерье (Смертельный), Ученик, Ученик; II — Ученик',
    JSON.stringify(r.poison) === '[0,1,0,0,0]',
    JSON.stringify(r.poison)
  );
  ok("Набор ювелира — Jeweler's Kit (WoW 20815)", r.jew === "Jeweler's Kit", r.jew);
  ok('Звериная атака — Feral Charge (Bear Form)', r.feral === 'Feral Charge (Bear Form)', r.feral);
  ok('Двойной удар ветра — Windfury Attack', r.wind === 'Windfury Attack', r.wind);
  ok('у всех черт рас и классов, навыков классов и умений есть английский ключ', !r.noEn.length, r.noEn.join(', '));
  ok(
    'АвПП: русские названия по «Магии»',
    r.ru.join() ===
      'Пир дураков,Прыжки по облакам,Успокоить зверя,Ходьба по облакам,Контроль элементаля воздуха,Обостренный слух,Обостренное зрение',
    r.ru.join()
  );
  ok('GURPS: те же названия', r.ru4.join() === 'Контроль элементаля огня,Обостренное осязание,Обостренные вкус и обоняние', r.ru4.join());
  ok('лор: rev 20+, старых названий нет', r.rev >= 20 && !r.old.length, r.rev + ' ' + r.old.join(', '));
  ok('лор: у Смертельного яда ступень Подмастерье', /Подмастерье/.test(r.poisLore || ''), r.poisLore);
  ok('лор: списки заклинаний с новыми названиями — по алфавиту', r.lists.n >= 8 && !r.lists.bad, JSON.stringify(r.lists));
  ok('без ошибок страницы', !errs.length, errs.join('; '));
  const good = res.filter(Boolean).length;
  console.log(`avn1: ${good} из ${res.length}`);
  await b.close();
  process.exit(good === res.length ? 0 : 1);
})();
