// Чистые расчеты без браузера и сервера (аудит 4, п. 7): модули, которые не трогают страницу, проверяются прямо в node.
// Календарь (cal-calc.js), названия GURPS (gurps-names.js), поправки Basic Set и «Магии» (gurps-bs.js), класс оружия и хват
// (gurps-gear-kind.js), школы заклинаний (spell-cols.js), генератор Картографа (mapmaker-gen.js). Данные — библиотеки систем из app/systems.
// Запуск: npm run calc (или node tools/tests/calc-node.js). Секунды, без Playwright.
// модули app/*.js — ES-модули без "type": "module" в package.json: предупреждение node о повторном разборе не нужно
process.removeAllListeners('warning');
const path = require('path'),
  fs = require('fs'),
  { pathToFileURL } = require('url');
const APP = path.join(__dirname, '..', '..', 'app');
const imp = m => import(pathToFileURL(path.join(APP, m)).href);
const lib = (s, f) => JSON.parse(fs.readFileSync(path.join(APP, 'systems', s, 'lib', f), 'utf8'));
let ok = 0,
  bad = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`ОШИБКА ${name}\n   ждали: ${w}\n   стало: ${g}`);
  }
};
(async () => {
  // календарь: 12 месяцев по 30 дней, неделя 7 дней, високосный день во втором месяце раз в 4 года (условный календарь проверки)
  const C = await imp('cal-calc.js');
  const K = {
    months: Array.from({ length: 12 }, (_, i) => ['М' + (i + 1), 30]),
    week: ['1', '2', '3', '4', '5', '6', '7'],
    leap: { m: 1, every: 4, d: 1 },
  };
  eq('длина месяца, обычный год', C.mdays(K, 1, 3), 30);
  eq('длина месяца, високосный год', C.mdays(K, 1, 4), 31);
  eq('номер дня', C.dayIndex(K, { y: 1, m: 1, d: 5 }), 34);
  eq('плюс 25 часов', C.addHours(K, { y: 1, m: 0, d: 30, h: 23 }, 25), { y: 1, m: 1, d: 2, h: 0 });
  eq('минус 10 минут через полночь', C.addHours(K, { y: 2, m: 0, d: 1, h: 0 }, -1 / 6), { y: 1, m: 11, d: 30, h: 23, min: 50 });
  eq('время с минутами', C.hm({ h: 8, min: 5 }), '08:05');
  eq(
    'день недели идет по кругу',
    [0, 7, 14].map(d => C.wdOf(K, { y: 1, m: 0, d: d + 1 })),
    ['1', '1', '1']
  );

  // названия GURPS: один словарь типов урона (решение автора 12.12.2026)
  const N = await imp('gurps-names.js');
  eq('imp', N.dmgName('imp'), 'проникающий');
  eq('pi+', N.dmgName('pi+'), 'сильно пробивающий');
  eq('коды урона в тексте', N.codesRu('Урон замах sw+3 cr, 4d pi'), 'Урон замах+3 дроб., 4d пробив.');
  eq('пол', ['Женщина', 'муж', 'Мать', '', 'Мужчина/женщина'].map(N.sexWord), ['f', 'm', 'f', '', '']);

  // поправки к библиотеке GCS: записи не теряются, у заклинаний требования по «Магии»
  const B = await imp('gurps-bs.js');
  const T = lib('gurps4', 'traits.json'),
    TL = Array.isArray(T) ? T : Object.values(T);
  // убирается только лишняя Neurological Disorder (Crippling): у B144 три степени — Mild, Severe, Overwhelming
  const TF = new Set(B.bsFix(JSON.parse(JSON.stringify(TL))).map(t => t.name));
  eq(
    'поправки черт убирают только лишнюю запись',
    [...new Set(TL.map(t => t.name))].filter(n => !TF.has(n)),
    ['Neurological Disorder (Crippling)']
  );
  const arr = x => (Array.isArray(x) ? x : Object.values(x));
  const SL = [...arr(lib('gurps4', 'spells.json')), ...arr(lib('gurps4', 'spells-plant.json'))];
  const fixed = B.spFix(JSON.parse(JSON.stringify(SL)));
  eq('поправки заклинаний не теряют записей', fixed.length, SL.length);
  eq(
    'все поправки заклинаний находят запись',
    B.spFixNames().filter(n => !fixed.some(s => s.name === n)),
    []
  );

  // класс оружия и хват по записи библиотеки GURPS (B271–B276)
  const G = await imp('gurps-gear-kind.js');
  const E = lib('gurps4', 'equipment.json'),
    EL = Array.isArray(E) ? E : Object.values(E);
  const by = n => EL.find(x => x.name === n);
  const kind = n => {
    const g = G.gearOf(by(n), null);
    return g ? [g.w.join(','), g.hands] : null;
  };
  eq('Broadsword', kind('Broadsword'), ['sword', 'one']);
  eq('Longbow', kind('Longbow'), ['bow', 'two']);
  eq('Spear (метательное тоже, B276)', kind('Spear'), ['throw,spear', 'both']);
  eq('Large Knife (метательный тоже, B276)', kind('Large Knife'), ['throw,knife', 'one']);

  // школы заклинаний по-русски: у каждой школы библиотеки есть название
  const S = await imp('spell-cols.js');
  const cols = [...new Set(SL.flatMap(s => s.college || []))];
  eq(
    'школы без русского названия',
    cols.filter(c => !S.COL_RU[c]),
    []
  );

  // генератор Картографа: одно зерно — одно подземелье
  const M = await imp('mapmaker-gen.js');
  const dun = seed => JSON.stringify(M.genDungeon({ w: 30, h: 20, seed, rooms: 6 })).length;
  eq('подземелье по зерну повторяется', dun(42), dun(42));
  eq('подземелье не пустое', dun(42) > 1000, true);

  // привязка токенов к сетке (grid-snap.js): гексы «острым верхом» как у стола и Картографа, квадраты, сдвиг сетки
  const GS = await imp('grid-snap.js');
  const hx = { type: 'hex', size: 60 },
    r1 = v => v.map(n => Math.round(n * 10) / 10);
  // гекс 60: шаг ряда 1.5·60/√3 ≈ 51.96, нечетный ряд сдвинут на 30
  eq('гекс: центр в четном ряду', r1(GS.cellCenter(hx, 125, 8)), [120, 0]);
  eq('гекс: центр в нечетном ряду', r1(GS.cellCenter(hx, 95, 50)), [90, 52]);
  eq('гекс: токен 1 клетки — в центр гекса', r1(GS.snapTok(hx, 1, 70, 30)), [60, 22]);
  eq('гекс со сдвигом сетки', r1(GS.cellCenter({ ...hx, ox: 10, oy: 5 }, 131, 12)), [130, 5]);
  const sq = { type: 'square', size: 50 };
  eq('квадрат: токен 1 — в клетку', GS.snapTok(sq, 1, 62, 38), [50, 50]);
  eq('квадрат: токен 2 — на угол', GS.snapTok(sq, 2, 62, 38), [50, 50]);
  eq('квадрат: сдвиг сетки', GS.snapTok({ ...sq, ox: 20, oy: 10 }, 1, 62, 38), [70, 60]);
  eq('квадрат: «центр или угол»', GS.snapTok({ ...sq, snap: 'both' }, 1, 30, 30), [25, 25]);
  eq(
    'без привязки и Shift',
    [GS.snapTok({ ...sq, snap: 'none' }, 1, 33, 44), GS.snapTok(sq, 1, 33, 44, true)],
    [
      [33, 44],
      [33, 44],
    ]
  );

  // картинки из данных в файлы (main-img.js): большая карта (20 МБ base64) не переполняет стек, как прежнее регулярное выражение
  const { extImages } = require(path.join(__dirname, '..', '..', 'main-img.js'));
  const big = 'A'.repeat(20e6),
    seen = [];
  const out = extImages(
    JSON.stringify({ bg: 'data:image/png;base64,' + big, fog: { explored: 'data:image/png;base64,' + big } }),
    (t, b) => {
      seen.push([t, b.length]);
      return 'x.' + t;
    }
  );
  eq(
    'картинка 20 МБ в файл, маска тумана на месте',
    [seen, out.slice(0, 24), out.includes('"explored":"data:image/png;base64,AAAA'), out.length - big.length],
    [[['png', 20e6]], '{"bg":"vttimg://i/x.png"', true, 69]
  );
  eq(
    'короткая и чужая картинки остаются',
    extImages('"data:image/png;base64,AAAA" data:image/svg;base64,' + 'A'.repeat(2000), () => 'x'),
    '"data:image/png;base64,AAAA" data:image/svg;base64,' + 'A'.repeat(2000)
  );
  eq(
    'две картинки подряд',
    extImages('[data:image/jpg;base64,' + 'B'.repeat(1100) + ',data:image/webp;base64,' + 'C'.repeat(1100) + ']', t => 'f.' + t),
    '[vttimg://i/f.jpg,vttimg://i/f.webp]'
  );

  console.log(bad ? `calc-node: ${ok} из ${ok + bad}, ЕСТЬ ОШИБКИ` : `calc-node: ${ok} из ${ok} OK`);
  process.exitCode = bad ? 1 : 0;
})().catch(e => {
  console.log('calc-node: сбой', e.stack);
  process.exitCode = 1;
});
