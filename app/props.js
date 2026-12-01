import { uid } from './util.js';
import { reg } from './reg.js';
// Обстановка на карте: столы, стулья, кровати, шкафы, сундуки и прочее — токены с отметкой prop ({ id, mat, flip }).
// Картинка: app/assets/props/<стиль>/<предмет>.webp (свет — assets/lights/<стиль>, обломки — assets/rubble); нет — подписанная заглушка.
// Перевернутый стол или лавка — низкое укрытие: под токеном появляется низкая стена его материала (table-props в table.js).
// Расстановка комнаты: по типу комнаты подбирает обстановку вдоль стен и в середине прямоугольника.
// Запросы для генерации картинок — design/tex/PROMPTS.md.
// VTT Workshop © Sardor Isakhodjaev
const PM = {
  wood: 'дерево',
  stone: 'камень',
  scifi: 'будущее',
  orc: 'орки',
  belf: 'эльфы крови',
  nelf: 'ночные эльфы',
  goblin: 'гоблины',
  draenei: 'дренеи',
  // стили источников света
  human: 'люди',
  undead: 'нежить',
  neutral: 'простой',
};
// стили мебели и стили источников света (у каждого предмета — картинка в каждом стиле)
const FURN = ['wood', 'stone', 'scifi', 'orc', 'belf', 'nelf', 'goblin', 'draenei'];
const LSTY = ['neutral', 'human', 'orc', 'belf', 'nelf', 'goblin', 'undead', 'draenei'];
// обломки: вид (картинка app/assets/rubble/<вид>.webp)
const RUB = {
  stone: 'камень',
  brick: 'кирпич',
  planks: 'доски',
  logs: 'бревна',
  metal: 'металл',
  ruins: 'руины',
  bones: 'кости',
  ice: 'лед',
  lava: 'лава',
  gold: 'золотая руда',
  emerald: 'зеленые кристаллы',
  amethyst: 'фиолетовые кристаллы',
  battle: 'после битвы',
  cart: 'разбитая телега',
  mine: 'шахта',
  dungeon: 'подземелье',
};
// [id, название, ширина и глубина в клетках, материалы, свойства: cont — открывается, flip — можно перевернуть, low — высота укрытия в долях клетки]
const PROPS = [
  ['table', 'Стол', [2, 1], FURN, { flip: 1 }],
  ['round-table', 'Круглый стол', [1.5, 1.5], FURN, { flip: 1 }],
  ['desk', 'Письменный стол', [1.5, 1], FURN, { flip: 1, cont: 1 }],
  ['counter', 'Стойка', [3, 0.75], FURN, {}],
  ['chair', 'Стул', [0.5, 0.5], FURN, { flip: 1 }],
  ['stool', 'Табурет', [0.5, 0.5], FURN, { flip: 1 }],
  ['bench', 'Лавка', [2, 0.5], FURN, { flip: 1 }],
  ['armchair', 'Кресло', [1, 1], FURN, {}],
  ['bed', 'Кровать', [1, 2], FURN, {}],
  ['bunk', 'Двухъярусная кровать', [1, 2], FURN, {}],
  ['nightstand', 'Тумба', [0.5, 0.5], FURN, { cont: 1 }],
  ['wardrobe', 'Шкаф', [1.5, 0.75], FURN, { cont: 1 }],
  ['bookshelf', 'Книжная полка', [1.5, 0.5], FURN, { cont: 1 }],
  ['chest', 'Сундук', [1, 0.75], FURN, { cont: 1 }],
  ['barrel', 'Бочка', [0.75, 0.75], FURN, { cont: 1 }],
  ['crate', 'Ящик', [1, 1], FURN, { cont: 1 }],
  ['sack', 'Мешок', [0.5, 0.5], FURN, { cont: 1 }],
  ['rack', 'Стойка с оружием', [1.5, 0.5], FURN, { cont: 1 }],
  ['anvil', 'Наковальня', [1, 0.5], FURN, {}],
  ['workbench', 'Верстак', [2, 1], FURN, { cont: 1 }],
  ['fireplace', 'Камин', [2, 0.75], FURN, {}],
  ['stove', 'Печь', [1, 1], FURN, {}],
  ['cauldron', 'Котел', [1, 1], FURN, {}],
  ['altar', 'Алтарь', [2, 1], FURN, {}],
  ['throne', 'Трон', [1.5, 1.5], FURN, {}],
  ['rug', 'Ковер', [2, 3], FURN, {}],
  ['console', 'Пульт', [2, 1], FURN, {}],
  ['locker', 'Шкафчик', [1, 0.5], FURN, { cont: 1 }],
  ['terminal', 'Терминал', [1, 0.5], FURN, {}],
  ['capsule', 'Спальная капсула', [1, 2], FURN, {}],
  ['privy', 'Уборная (стульчак)', [1, 1], FURN, {}],
  ['washtub', 'Лохань', [1, 1], FURN, {}],
  // свет: [яркий, тусклый] радиус в клетках — для рисунка света на карте (не правила)
  ['light-torch-wall', 'Факел на стене', [0.5, 0.5], LSTY, { light: [2, 4] }],
  ['light-torch-banner', 'Факел со знаменем', [0.75, 0.75], LSTY, { light: [2, 4] }],
  ['light-torch-stand', 'Факел на подставке', [0.5, 0.5], LSTY, { light: [2, 4] }],
  ['light-brazier-small', 'Малая жаровня', [0.75, 0.75], LSTY, { light: [2, 5] }],
  ['light-brazier', 'Жаровня', [1, 1], LSTY, { light: [3, 6] }],
  ['light-lantern-hang', 'Подвесной фонарь', [0.5, 0.5], LSTY, { light: [2, 4] }],
  ['light-lamppost-banner', 'Фонарный столб со знаменем', [1, 1], LSTY, { light: [3, 6] }],
  ['light-lamppost', 'Фонарный столб', [1, 1], LSTY, { light: [3, 6] }],
  ['light-lantern-stand', 'Фонарь на подставке', [0.75, 0.75], LSTY, { light: [2, 5] }],
  ['light-chandelier', 'Люстра', [1.5, 1.5], LSTY, { light: [4, 8] }],
  ['light-campfire-small', 'Небольшой костер', [1, 1], LSTY, { light: [3, 6] }],
  ['light-firepit', 'Очаг в кольце камней', [1, 1], LSTY, { light: [3, 6] }],
  ['light-firepit-big', 'Большой очаг', [1.5, 1.5], LSTY, { light: [4, 8] }],
  ['light-bonfire', 'Большой костер', [2, 2], LSTY, { light: [5, 10] }],
  // обломки — низкое укрытие
  ['rubble', 'Обломки', [1.5, 1.5], Object.keys(RUB), { cover: 1 }],
];
const propOf = id => PROPS.find(p => p[0] === id) || null;
// картинки: несколько вариантов имени, первый найденный
function srcs(p) {
  // картинки по группам и стилям: assets/props/<стиль>/<предмет>, assets/lights/<стиль>/<вид>, assets/rubble/<вид>
  if (p.id === 'rubble') return [`assets/rubble/${p.mat || 'stone'}.webp`];
  const st = p.mat || 'wood';
  if (p.id.startsWith('light-')) return [`assets/lights/${st}/${p.id.slice(6)}.webp`, `assets/lights/neutral/${p.id.slice(6)}.webp`];
  return [`assets/props/${st}/${p.id}.webp`, `assets/props/wood/${p.id}.webp`];
}
// новый предмет обстановки (токен) в точке x, y (левый верхний угол клетки)
function make(id, x, y, opt = {}) {
  const P = propOf(id);
  if (!P) return null;
  const [w, h] = P[2],
    mat = opt.mat && P[3].includes(opt.mat) ? opt.mat : P[3][0];
  return {
    id: uid(),
    name: P[1],
    x,
    y,
    size: Math.max(w, h),
    layer: 'map',
    face: opt.face || 0,
    prop: { id, mat, w, h },
    ...(P[4].cont && opt.cont !== false ? { cont: true, items: [] } : {}),
  };
}
// что ставить в комнату: [у стен], [в середине]
const ROOMS = {
  tavern: [
    'Таверна',
    ['counter', 'barrel', 'barrel', 'fireplace', 'bench', 'crate'],
    ['table', 'round-table', 'chair', 'chair', 'chair', 'chair', 'stool', 'stool'],
  ],
  bedroom: ['Спальня', ['bed', 'nightstand', 'wardrobe', 'chest'], ['rug', 'chair']],
  barracks: ['Казарма', ['bunk', 'bunk', 'bunk', 'chest', 'chest', 'rack'], ['table', 'bench']],
  kitchen: ['Кухня', ['stove', 'counter', 'barrel', 'crate', 'sack'], ['table', 'stool', 'stool']],
  study: ['Кабинет', ['bookshelf', 'bookshelf', 'wardrobe'], ['desk', 'chair', 'armchair', 'rug']],
  library: ['Библиотека', ['bookshelf', 'bookshelf', 'bookshelf', 'bookshelf', 'bookshelf'], ['table', 'chair', 'chair', 'armchair']],
  storage: ['Кладовая', ['crate', 'crate', 'barrel', 'barrel', 'sack', 'sack', 'chest'], ['crate']],
  smithy: ['Кузница', ['workbench', 'rack', 'barrel', 'stove'], ['anvil']],
  hall: ['Тронный зал', ['fireplace'], ['throne', 'rug']],
  temple: ['Храм', ['bench', 'bench'], ['altar', 'rug']],
  bridge: ['Рубка (будущее)', ['console', 'terminal', 'locker'], ['console', 'chair', 'chair']],
  quarters: ['Каюта (будущее)', ['capsule', 'locker'], ['terminal']],
};
// расставить: прямоугольник [x0, y0, x1, y1] в точках карты, c — клетка; материал — первый подходящий из mats
function furnish(kind, [x0, y0, x1, y1], c, mats = []) {
  const R = ROOMS[kind];
  if (!R) return [];
  const out = [],
    busy = [],
    rnd = (a, b) => a + Math.random() * (b - a),
    free = (x, y, w, h) =>
      x >= x0 && y >= y0 && x + w <= x1 && y + h <= y1 && !busy.some(b => x < b[2] && x + w > b[0] && y < b[3] && y + h > b[1]),
    mat = P => mats.find(m => P[3].includes(m)) || P[3][Math.floor(Math.random() * P[3].length)],
    put = (id, x, y, face) => {
      const P = propOf(id),
        rot = face === 90 || face === 270,
        w = (rot ? P[2][1] : P[2][0]) * c,
        h = (rot ? P[2][0] : P[2][1]) * c;
      if (!free(x, y, w, h)) return false;
      busy.push([x - c * 0.1, y - c * 0.1, x + w + c * 0.1, y + h + c * 0.1]);
      const S = Math.max(P[2][0], P[2][1]) * c,
        t = make(id, x + w / 2 - S / 2, y + h / 2 - S / 2, { mat: mat(P), face });
      out.push(t);
      return true;
    };
  // у стен: по кругу верх, право, низ, лево; лицом в комнату
  for (const id of R[1]) {
    const P = propOf(id);
    for (let k = 0; k < 40; k++) {
      const side = Math.floor(rnd(0, 4)),
        face = [180, 270, 0, 90][side],
        rot = face === 90 || face === 270,
        w = (rot ? P[2][1] : P[2][0]) * c,
        h = (rot ? P[2][0] : P[2][1]) * c,
        x = side === 1 ? x1 - w : side === 3 ? x0 : rnd(x0, x1 - w),
        y = side === 0 ? y0 : side === 2 ? y1 - h : rnd(y0, y1 - h);
      if (put(id, Math.round(x / (c / 4)) * (c / 4), Math.round(y / (c / 4)) * (c / 4), face)) break;
    }
  }
  // в середине: с отступом от стен в клетку
  for (const id of R[2]) {
    const P = propOf(id);
    for (let k = 0; k < 40; k++) {
      const face = Math.random() < 0.5 ? 0 : 90,
        rot = face === 90,
        w = (rot ? P[2][1] : P[2][0]) * c,
        h = (rot ? P[2][0] : P[2][1]) * c,
        x = rnd(x0 + c, Math.max(x0 + c, x1 - c - w)),
        y = rnd(y0 + c, Math.max(y0 + c, y1 - c - h));
      if (put(id, Math.round(x / (c / 4)) * (c / 4), Math.round(y / (c / 4)) * (c / 4), face)) break;
    }
  }
  return out;
}
const Props = { PM, RUB, FURN, LSTY, PROPS, ROOMS, propOf, srcs, make, furnish };
reg({ Props: () => Props });
export { Props };
