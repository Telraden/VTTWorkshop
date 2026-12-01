// Материалы стен, покрытия пола и картинки для них.
// СП и ЕЖ стен — таблица «Doors and Walls» (GURPS Basic Set, с. 558; за гекс или 10 кв. футов стены). Материалов, которых
// там нет (глина, стекло, композиты, будущие), числа не придумываются: СП и ЕЖ такой стены вводит ведущий.
// Картинки (текстуры стен и пола, спрайты эффектов) лежат в app/assets/tex и app/assets/vfx; нет файла — стол рисует заглушку.
// Запросы для генерации картинок и требования к ним — design/tex/PROMPTS.md.
// VTT Workshop © Sardor Isakhodjaev
// [id, название, эпоха, варианты толщины: [подпись, толщина в дюймах, СП, ЕЖ]]
const MATS = [
  ['clay', 'Глина, саман', 'старина', []],
  ['wattle', 'Плетень с обмазкой', 'старина', []],
  [
    'wood',
    'Дерево',
    'старина',
    [
      ['1″', 1, 1, 23],
      ['2″', 2, 2, 29],
      ['3″', 3, 3, 33],
      ['6″', 6, 6, 42],
      ['12″', 12, 12, 54],
    ],
  ],
  [
    'brick',
    'Кирпич',
    'старина',
    [
      ['3″', 3, 8, 54],
      ['6″', 6, 16, 67],
      ['9″', 9, 24, 77],
      ['18″', 18, 48, 97],
    ],
  ],
  [
    'stone',
    'Камень',
    'старина',
    [
      ['1 фут', 12, 156, 94],
      ['3 фута', 36, 468, 135],
      ['8 футов', 96, 1250, 188],
    ],
  ],
  ['wallboard', 'Гипсокартон', 'современность', [['1/2″', 0.5, 1, 18]]],
  ['glass', 'Стекло', 'современность', []],
  [
    'concrete',
    'Железобетон',
    'современность',
    [
      ['8″', 8, 96, 80],
      ['2 фута', 24, 288, 115],
      ['5 футов', 60, 720, 156],
    ],
  ],
  [
    'steel',
    'Сталь (мягкая)',
    'современность',
    [
      ['1/8″', 0.125, 7, 30],
      ['1/4″', 0.25, 14, 38],
      ['1/2″', 0.5, 28, 47],
      ['1″', 1, 56, 60],
      ['2″', 2, 112, 75],
    ],
  ],
  ['fieldstone', 'Полевой камень', 'старина', []],
  ['rubblestone', 'Бутовый камень', 'старина', []],
  ['sandstone', 'Песчаник', 'старина', []],
  ['marble', 'Мрамор', 'старина', []],
  ['logs', 'Бревна', 'старина', []],
  ['darkwood', 'Темное дерево с оковкой', 'старина', []],
  ['ruins', 'Древняя кладка', 'старина', []],
  ['gothic', 'Готическая кладка', 'старина', []],
  ['ice', 'Лед', 'старина', []],
  ['lava', 'Вулканический камень', 'старина', []],
  ['bone', 'Кость', 'старина', []],
  ['copper', 'Медь с патиной', 'старина', []],
  ['ornate', 'Отделанный металл', 'старина', []],
  ['composite', 'Композитная броня', 'будущее', []],
  ['alloy', 'Сверхпрочный сплав', 'будущее', []],
  ['force', 'Силовое поле', 'будущее', []],
  ['human', 'Люди', 'стили', []],
  ['dwarf', 'Дворфы', 'стили', []],
  ['orc', 'Орки', 'стили', []],
  ['belf', 'Эльфы крови', 'стили', []],
  ['nelf', 'Ночные эльфы', 'стили', []],
  ['goblin', 'Гоблины', 'стили', []],
  ['undead', 'Нежить', 'стили', []],
  ['draenei', 'Дренеи', 'стили', []],
  ['void', 'Бездна', 'стили', []],
  ['fel', 'Скверна', 'стили', []],
  ['scifi', 'Будущее', 'стили', []],
];
const matOf = id => MATS.find(m => m[0] === id) || null;
// СП и ЕЖ стены: по таблице (материал и толщина) или введенные ведущим
function stats(w) {
  const M = matOf(w.mat),
    v = M && M[3].find(x => x[1] === Number(w.thick));
  if (v) return { dr: v[2], hp: v[3], book: true };
  return { dr: w.dr ?? null, hp: w.hp ?? null, book: false };
}
// покрытие пола у рисунка-области
const FLOORS = [
  ['', 'нет (цвет заливки)'],
  ['wood', 'доски'],
  ['stone', 'каменные плиты'],
  ['cobble', 'булыжник'],
  ['tiles', 'мраморная плитка'],
  ['brick', 'кирпич'],
  ['ornate', 'узорные плиты'],
  ['dirt', 'земля'],
  ['sand', 'песок'],
  ['metal', 'металлический пол'],
];
// полы стилей: по 6 плиток (у дренеев 8) — floor-<стиль>-<номер>
const FLOOR_STYLES = [
  ['human', 'Люди', 6],
  ['dwarf', 'Дворфы', 6],
  ['orc', 'Орки', 6],
  ['belf', 'Эльфы крови', 6],
  ['nelf', 'Ночные эльфы', 6],
  ['goblin', 'Гоблины', 6],
  ['undead', 'Нежить', 6],
  ['draenei', 'Дренеи', 8],
  ['void', 'Бездна', 6],
  ['fel', 'Скверна', 6],
  ['scifi', 'Будущее', 6],
];
for (const [k, n, c] of FLOOR_STYLES) for (let i = 1; i <= c; i++) FLOORS.push([`${k}-${i}`, `${n}: ${i}`]);
// картинки: загружаются один раз; нет файла — null (без повторных попыток)
const IMG = new Map();
// какие картинки есть (assets/assets-index.json): нет в списке — не запрашивается (без ошибок 404)
let HAVE = null;
(typeof api !== 'undefined' && api.assetJson ? api.assetJson('assets/assets-index.json') : Promise.reject())
  .then(j => {
    HAVE = new Set(
      Object.values(j || {})
        .flat()
        .map(p => 'assets/' + p)
    );
    document.dispatchEvent(new CustomEvent('vtt-tex'));
  })
  .catch(() => (HAVE = null));
// картинки наборов с видом сверху (мебель и свет): для выбора вида предмета обстановки
const kitTops = (kit = '') =>
  HAVE
    ? [...HAVE]
        .filter(p => /^assets\/kits\/[^/]+\/top\/(furniture|lights|decor)\//.test(p) && (!kit || p.startsWith(`assets/kits/${kit}/`)))
        .sort()
    : [];
function tex(path) {
  if (!HAVE || !HAVE.has(path)) return null;
  let r = IMG.get(path);
  if (!r) {
    const i = new Image();
    r = { i, ok: false, bad: false };
    i.onload = () => {
      r.ok = true;
      document.dispatchEvent(new CustomEvent('vtt-tex'));
    };
    i.onerror = () => (r.bad = true);
    i.src = path;
    IMG.set(path, r);
  }
  return r.ok ? r.i : null;
}
// картинки по группам: assets/walls/<материал>, assets/floors/<вид> или <стиль>/<номер>, assets/vfx/<стихия>
const wallTex = id => (id ? tex(`assets/walls/${id}.webp`) : null);
const floorTex = id => (id ? tex(`assets/floors/${String(id).replace(/-(\d+)$/, '/$1')}.webp`) : null);
const vfxTex = el => (el ? tex(`assets/vfx/${el}.webp`) : null);
// узор для заливки (повтор картинки); кешируется на контекст
const PAT = new WeakMap();
function pattern(c, im) {
  let m = PAT.get(c);
  if (!m) PAT.set(c, (m = new Map()));
  if (!m.has(im)) m.set(im, c.createPattern(im, 'repeat'));
  return m.get(im);
}
export { MATS, FLOORS, matOf, stats, tex, kitTops, wallTex, floorTex, vfxTex, pattern };
