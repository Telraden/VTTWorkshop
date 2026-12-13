// Картограф: данные без логики — виды карт, стили подземелья, области, фигуры, линии, материалы пола, группы ассетов,
// подписи, инструменты, темы комнат. Вынесено из mapmaker.js (аудит 4, п. 5: крупные файлы, 14.12.2026).
// VTT Workshop © Sardor Isakhodjaev
// ---------- виды карт и оформление (только холодная палитра) ----------
export const KINDS = {
  world: {
    name: 'Мир',
    w: 3200,
    h: 2000,
    cell: 80,
    grid: 'none',
    bg: '#173a4d',
    layers: [
      ['Суша', 'terrain'],
      ['Реки и дороги', 'lines'],
      ['Значки', 'icons'],
      ['Подписи', 'labels'],
    ],
  },
  region: {
    name: 'Регион',
    w: 2400,
    h: 1600,
    cell: 60,
    grid: 'hex',
    bg: '#1d4459',
    layers: [
      ['Суша', 'terrain'],
      ['Реки и дороги', 'lines'],
      ['Значки', 'icons'],
      ['Подписи', 'labels'],
    ],
  },
  battle: {
    name: 'Боевая карта',
    w: 30 * 50,
    h: 20 * 50,
    cell: 50,
    grid: 'square',
    bg: '#41585e',
    layers: [
      ['Земля', 'terrain'],
      ['Объекты', 'icons'],
      ['Стены', 'lines'],
      ['Подписи', 'labels'],
    ],
  },
  dungeon: {
    name: 'Подземелье',
    w: 40 * 40,
    h: 28 * 40,
    cell: 40,
    grid: 'square',
    bg: '#e6edf0',
    layers: [
      ['Подземелье', 'dungeon'],
      ['Обстановка', 'icons'],
      ['Подписи', 'labels'],
    ],
  },
};
// стили подземелья: фон, пол, стены, штриховка вокруг, сетка
export const DSTYLE = {
  paper: { name: 'Бумага', bg: '#e6edf0', floor: '#f7fafb', wall: '#16222a', hatch: '#51636c', grid: '#9fb3bd' },
  blue: { name: 'Чертеж', bg: '#123047', floor: '#1b4664', wall: '#d6eef8', hatch: '#5d8fae', grid: '#5d8fae' },
  night: { name: 'Ночь', bg: '#0b1216', floor: '#22333c', wall: '#9fe8e0', hatch: '#2f4a52', grid: '#3d5961' },
};
// области: заливка, обводка, узор
// узоры полупрозрачные (темные и светлые штрихи): ложатся на любой цвет заливки
export const AREAS = {
  land: { name: 'Суша', fill: '#6f8b95', stroke: '#24363f', coast: true, shade: true },
  water: { name: 'Вода, озеро', fill: '#1f5670', stroke: '#9fd6e8', water: true },
  sea: { name: 'Море, глубина', fill: '#143f55', stroke: 'none', water: true },
  forest: { name: 'Лес', fill: '#2f6560', stroke: '#1d403d', pat: 'forest', shade: true },
  pines: { name: 'Хвойный лес', fill: '#2a5a5a', stroke: '#1a3a3b', pat: 'pines', shade: true },
  mountains: { name: 'Горы', fill: '#8aa0aa', stroke: '#3a4d56', pat: 'mount', shade: true },
  hills: { name: 'Холмы', fill: '#7d979f', stroke: '#3a4d56', pat: 'hill' },
  swamp: { name: 'Болото', fill: '#4b6e6c', stroke: '#2a4544', pat: 'swamp' },
  snow: { name: 'Снег, лед', fill: '#d3e3ea', stroke: '#8fb0bf', pat: 'cracks' },
  plain: { name: 'Равнина', fill: '#88a4ab', stroke: '#3a4d56', pat: 'grass' },
  fields: { name: 'Поля, пашня', fill: '#93acb1', stroke: '#4a5f67', pat: 'rows' },
  waste: { name: 'Пустошь, пустыня', fill: '#b3c3c7', stroke: '#6c8088', pat: 'dots' },
  town: { name: 'Застройка', fill: '#9fb2ba', stroke: '#2b3b43', pat: 'blocks' },
  floor: { name: 'Пол, площадка', fill: '#a9bcc4', stroke: '#2b3b43' },
  shadow: { name: 'Тень, яма', fill: '#0c161b', stroke: 'none', op: 0.55 },
  shape: { name: 'Фигура (свой цвет)', fill: '#5aa9d6', stroke: '#123047' },
};
// формы для областей и линий: точки (и от руки) или фигура ведением мыши
export const SHAPES = {
  pts: 'Точки и от руки',
  rect: 'Прямоугольник',
  ellipse: 'Эллипс, круг',
  poly: 'Многоугольник',
  star: 'Звезда',
  blob: 'Остров, клякса',
  brush: 'Кистью',
};
// быстрые цвета: холодные и нейтральные (любой другой — через поле цвета)
export const SWATCH = [
  '#0e1a20',
  '#2b3b43',
  '#5f747d',
  '#a9bcc4',
  '#eef5f7',
  '#143f55',
  '#1f5670',
  '#3d86a6',
  '#5aa9d6',
  '#9fd6e8',
  '#1d403d',
  '#2f6560',
  '#3fbfb3',
  '#5d7d7a',
  '#8fb5a8',
  '#35587d',
  '#4f6fa8',
  '#7d8fc4',
  '#b3c1e6',
  '#d3e3ea',
];
// линии: цвет, ширина, пунктир; river — с сужением к истоку
export const LINES = {
  river: { name: 'Река', color: '#3d86a6', w: 8, taper: true },
  road: { name: 'Дорога', color: '#c8d7de', w: 3, casing: '#2b3b43' },
  trail: { name: 'Тропа', color: '#c8d7de', w: 2, dash: '6 6' },
  border: { name: 'Граница', color: '#9fd6e8', w: 2.5, dash: '14 6 3 6' },
  wall: { name: 'Стена простая', color: '#16222a', w: 6, wall: true },
  stone: { name: 'Стена каменная', color: '#2b3a42', w: 12, wall: true, inner: { color: '#8a9ba3', w: 6, dash: '10 3' } },
  brick: { name: 'Стена кирпичная', color: '#3a4b54', w: 10, wall: true, inner: { color: '#6f838c', w: 8, dash: '2 7' } },
  palisade: { name: 'Частокол', color: '#4d6068', w: 9, wall: true, dash: '7 3', cap: 'round' },
  // tall — высота на столе, м (стол считает клетку за 1,5 м): забор и изгородь не закрывают обзор тому, чьи глаза выше
  fence: { name: 'Забор (низкая стена)', color: '#7a8f97', w: 3, dash: '2 10', posts: true, wall: true, tall: 1 },
  hedge: {
    name: 'Живая изгородь',
    color: '#2f6560',
    w: 14,
    wall: true,
    tall: 1.2,
    dash: '0.1 12',
    cap: 'round',
    inner: { color: '#3d7a74', w: 9, dash: '0.1 12', cap: 'round' },
  },
  cliff: { name: 'Скала, обрыв', color: '#24363f', w: 5, wall: true, ticks: true },
  coast: { name: 'Берег', color: '#9fd6e8', w: 2 },
  contour: { name: 'Изолиния рельефа', color: '#24363f', w: 1.5, op: 0.6 },
  custom: { name: 'Линия (свой цвет)', color: '#5aa9d6', w: 3 },
};
// материалы пола: красятся участками по полуклеткам (прямоугольник или кисть); узор — id в PATS
export const MATS = {
  tile: { name: 'Каменная плитка', fill: '#9aabb3', pat: 'tile' },
  cobble: { name: 'Брусчатка', fill: '#8597a0', pat: 'brick' },
  planks: { name: 'Доски', fill: '#7f949c', pat: 'planks' },
  marble: { name: 'Мрамор', fill: '#dfe9ee', pat: 'veins' },
  carpet: { name: 'Ковер', fill: '#35587d', pat: 'carpet' },
  dirt: { name: 'Земля', fill: '#6d7f83', pat: 'dots' },
  grass: { name: 'Трава', fill: '#5d7d7a', pat: 'grass' },
  sand: { name: 'Песок', fill: '#b9c8cc', pat: 'dots' },
  rubble: { name: 'Щебень', fill: '#8a9aa1', pat: 'rubble' },
  shallow: { name: 'Мелководье', fill: '#3f7f97', pat: 'waves' },
  deep: { name: 'Глубокая вода', fill: '#1f5670', pat: 'waves' },
  ice: { name: 'Лед', fill: '#cfe2ea', pat: 'cracks' },
  void: { name: 'Пропасть', fill: '#05090b', pat: '' },
};

export const AGROUP = {
  props: 'Мебель и обстановка',
  lights: 'Источники света',
  rubble: 'Обломки',
  vfx: 'Эффекты',
  kits: 'Наборы городов и мира',
};
export const ASTYLE = {
  wood: 'дерево',
  stone: 'камень',
  scifi: 'будущее',
  orc: 'орки',
  belf: 'эльфы крови',
  nelf: 'ночные эльфы',
  goblin: 'гоблины',
  draenei: 'дренеи',
  human: 'люди',
  undead: 'нежить',
  neutral: 'простой',
  dwarf: 'дворфы',
  void: 'бездна',
  fel: 'скверна',
  '': 'общие',
};

export const LABELS = {
  title: { name: 'Название карты', size: 64, caps: true, ls: 8, color: '#e9f2f5', weight: 700 },
  region: { name: 'Область, страна', size: 34, caps: true, ls: 6, color: '#dbe9ee', weight: 600 },
  place: { name: 'Место', size: 20, color: '#eef5f7', weight: 500 },
  water: { name: 'Вода', size: 26, italic: true, ls: 3, color: '#aedbec', weight: 500 },
  note: { name: 'Подпись на плане', size: 16, color: '#16222a', weight: 600, light: true },
};
export const TOOLS = [
  ['select', 'Выбрать и передвинуть', 'u-select', 'V'],
  ['pan', 'Сдвиг карты', 'u-pan', 'H'],
  ['area', 'Область: суша, вода, лес, фигуры', 'u-builder-map', 'A'],
  ['line', 'Линия: река, дорога, граница, стена', 'quill', 'L'],
  ['floor', 'Пол: раскрасить участки карты камнем, травой, водой… (с Alt — стереть)', 'u-builder-scene', 'F'],
  ['height', 'Высота: холмы и обрывы, уровни от 1 до 5 (с Alt — стереть)', 'levelup', 'G'],
  ['room', 'Комната: прямоугольная или круглая, по сетке (с Alt — стереть)', 'template', 'R'],
  ['brush', 'Кисть подземелья: коридоры и пещеры (с Alt — стереть)', 'texts', 'B'],
  ['door', 'Дверь на стене комнаты', 'shield', 'D'],
  ['sprite', 'Значок: щелчок ставит один, если тянуть — рассыпает несколько', 'u-loot', 'S'],
  ['asset', 'Ассет: мебель, свет, обломки, эффекты по стилям (раздел «Ассеты» справа)', 'u-image', 'I'],
  ['text', 'Подпись', 'journal', 'T'],
  ['grab', 'Свой значок или узор: обвести нарисованное рамкой и сохранить', 'copy', 'K'],
  ['pin', 'Метка лора: место на карте со ссылкой на страницу лора', 'u-lore', 'M'],
  ['deco', 'Масштаб и роза ветров: щелчок ставит на карту', 'u-compass-rose', 'N'],
  ['route', 'Путь по гексам: сколько гексов и дней пути', 'u-hex-path', 'P'],
  ['river', 'Река по высотам: щелкни у истока — вода стечет вниз', 'u-river-flow', 'W'],
  ['erase', 'Ластик: убрать предмет', 'delete', 'E'],
];

export const ROOM_THEMES = {
  tavern: [
    'Таверна',
    [
      ['table', 'rows', 0, 1.3],
      ['barrel', 'wall', 0.3],
      ['crate', 'wall', 0.15],
      ['torch', 'corner'],
    ],
  ],
  barracks: [
    'Казарма',
    [
      ['bed', 'wall', 0.55, 1.1],
      ['chest', 'wall', 0.15],
      ['table', 'center', 0, 1.2],
      ['torch', 'corner'],
    ],
  ],
  crypt: [
    'Склеп',
    [
      ['grave', 'rows', 0],
      ['statue', 'corner'],
      ['torch', 'wall', 0.12],
      ['skull', 'inner', 0.03],
    ],
  ],
  temple: [
    'Храм',
    [
      ['altar', 'head', 0, 1.3],
      ['column', 'cols', 0],
      ['statue', 'corner'],
      ['torch', 'wall', 0.15],
    ],
  ],
  treasury: [
    'Сокровищница',
    [
      ['chest', 'inner', 0.3],
      ['crate', 'wall', 0.25],
      ['statue', 'corner'],
      ['trap', 'inner', 0.04],
    ],
  ],
  storage: [
    'Склад',
    [
      ['crate', 'inner', 0.3],
      ['barrel', 'inner', 0.2],
      ['barrel', 'wall', 0.3],
    ],
  ],
  cave: [
    'Пещера',
    [
      ['stalagmite', 'inner', 0.14],
      ['boulders', 'inner', 0.08],
      ['mushroom', 'inner', 0.08],
      ['crystal', 'wall', 0.1],
      ['skull', 'inner', 0.03],
    ],
  ],
};
