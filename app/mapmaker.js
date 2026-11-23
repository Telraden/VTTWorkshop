import { G$, reg } from './reg.js';
import { $, Parts, askText, esc, icon, toast, uid } from './util.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Maps: () => Maps });
// Карты: векторный редактор карт мира, регионов, батлмап и подземелий. Слои; области (суша, вода, лес, горы…),
// линии (реки с сужением, дороги, границы, стены), подземелье клетками (комнаты сливаются, стены — их контур),
// двери, значки (кистью — россыпью), подписи. Выгрузка SVG (слои Inkscape), PNG и на стол (карта, сетка, стены, двери).
// Хранение — kv «maps» частями (Parts): оглавление и по файлу на карту.
// VTT Workshop © Sardor Isakhodjaev
const Maps = (() => {
  // ---------- виды карт и оформление (только холодная палитра) ----------
  const KINDS = {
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
  const DSTYLE = {
    paper: { name: 'Бумага', bg: '#e6edf0', floor: '#f7fafb', wall: '#16222a', hatch: '#51636c', grid: '#9fb3bd' },
    blue: { name: 'Чертеж', bg: '#123047', floor: '#1b4664', wall: '#d6eef8', hatch: '#5d8fae', grid: '#5d8fae' },
    night: { name: 'Ночь', bg: '#0b1216', floor: '#22333c', wall: '#9fe8e0', hatch: '#2f4a52', grid: '#3d5961' },
  };
  // области: заливка, обводка, узор
  const AREAS = {
    land: { name: 'Суша', fill: '#6f8b95', stroke: '#24363f', coast: true },
    water: { name: 'Вода, озеро', fill: '#1f5670', stroke: '#9fd6e8', water: true },
    forest: { name: 'Лес', fill: '#2f6560', stroke: '#1d403d', pat: 'forest' },
    mountains: { name: 'Горы', fill: '#8aa0aa', stroke: '#3a4d56', pat: 'mount' },
    hills: { name: 'Холмы', fill: '#7d979f', stroke: '#3a4d56', pat: 'hill' },
    swamp: { name: 'Болото', fill: '#4b6e6c', stroke: '#2a4544', pat: 'swamp' },
    snow: { name: 'Снег, лед', fill: '#d3e3ea', stroke: '#8fb0bf' },
    plain: { name: 'Равнина', fill: '#88a4ab', stroke: '#3a4d56', pat: 'grass' },
    floor: { name: 'Пол, площадка', fill: '#a9bcc4', stroke: '#2b3b43' },
    shadow: { name: 'Тень, яма', fill: '#0c161b', stroke: 'none', op: 0.55 },
  };
  // линии: цвет, ширина, пунктир; river — с сужением к истоку
  const LINES = {
    river: { name: 'Река', color: '#3d86a6', w: 8, taper: true },
    road: { name: 'Дорога', color: '#c8d7de', w: 3 },
    trail: { name: 'Тропа', color: '#c8d7de', w: 2, dash: '6 6' },
    border: { name: 'Граница', color: '#9fd6e8', w: 2.5, dash: '14 6 3 6' },
    wall: { name: 'Стена простая', color: '#16222a', w: 6, wall: true },
    stone: { name: 'Стена каменная', color: '#2b3a42', w: 12, wall: true, inner: { color: '#8a9ba3', w: 6, dash: '10 3' } },
    brick: { name: 'Стена кирпичная', color: '#3a4b54', w: 10, wall: true, inner: { color: '#6f838c', w: 8, dash: '2 7' } },
    palisade: { name: 'Частокол', color: '#4d6068', w: 9, wall: true, dash: '7 3', cap: 'round' },
    fence: { name: 'Забор (не стена)', color: '#7a8f97', w: 3, dash: '2 10', posts: true },
    hedge: {
      name: 'Живая изгородь',
      color: '#2f6560',
      w: 14,
      wall: true,
      dash: '0.1 12',
      cap: 'round',
      inner: { color: '#3d7a74', w: 9, dash: '0.1 12', cap: 'round' },
    },
    cliff: { name: 'Скала, обрыв', color: '#24363f', w: 5, wall: true, ticks: true },
    coast: { name: 'Берег', color: '#9fd6e8', w: 2 },
  };
  // материалы пола: красятся участками по полуклеткам (прямоугольник или кисть); узор — id в PATS
  const MATS = {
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
  // уровни высоты: тень и обрыв растут с уровнем
  const ELEV = [1, 2, 3, 4, 5];
  // значки: viewBox 0 0 100 100, цвет — currentColor и вторая краска var(--mm2)
  const SPR = {
    mountain: [
      'Гора',
      'Местность',
      '<path d="M8 86 L42 22 L56 46 L64 34 L92 86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M42 22 L48 54 L40 70 M64 34 L66 52" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    peak: [
      'Пик',
      'Местность',
      '<path d="M14 88 L50 10 L86 88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M38 36 L50 10 L62 36 L54 32 L50 40 L45 32 Z" fill="#e8f2f6" stroke="currentColor" stroke-width="2.5"/>',
    ],
    hill: [
      'Холм',
      'Местность',
      '<path d="M8 80 Q50 18 92 80" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M30 62 Q42 50 54 58" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    volcano: [
      'Вулкан',
      'Местность',
      '<path d="M8 88 L38 34 L62 34 L92 88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M42 30 Q40 18 48 12 M54 30 Q58 16 52 8" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    tree: [
      'Дерево',
      'Местность',
      '<circle cx="50" cy="40" r="28" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M50 68 V92" stroke="currentColor" stroke-width="6"/>',
    ],
    pine: [
      'Ель',
      'Местность',
      '<path d="M50 8 L78 76 L22 76 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M50 76 V94" stroke="currentColor" stroke-width="6"/>',
    ],
    bush: [
      'Куст',
      'Местность',
      '<path d="M14 74 Q10 50 30 50 Q32 30 52 36 Q70 28 76 48 Q94 52 86 74 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    rock: [
      'Камень',
      'Местность',
      '<path d="M14 78 L24 46 L46 30 L72 38 L88 66 L74 82 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M46 30 L50 56 L74 82 M24 46 L50 56" fill="none" stroke="currentColor" stroke-width="2.5"/>',
    ],
    reeds: [
      'Камыш',
      'Местность',
      '<path d="M30 90 Q28 50 20 30 M45 90 Q46 46 44 18 M60 90 Q62 54 72 34 M75 90 Q74 66 84 52" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    ],
    capital: [
      'Столица',
      'Поселения',
      '<circle cx="50" cy="50" r="30" fill="var(--mm2)" stroke="currentColor" stroke-width="5"/><path d="M50 30 L56 44 L71 44 L59 53 L64 68 L50 59 L36 68 L41 53 L29 44 L44 44 Z" fill="currentColor"/>',
    ],
    city: [
      'Город',
      'Поселения',
      '<path d="M14 86 V48 L28 36 L42 48 V30 L56 18 L70 30 V44 L86 56 V86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    town: ['Поселок', 'Поселения', '<circle cx="50" cy="50" r="20" fill="var(--mm2)" stroke="currentColor" stroke-width="6"/>'],
    village: [
      'Деревня',
      'Поселения',
      '<path d="M20 84 V54 L40 38 L60 54 V84 Z M56 84 V62 L70 50 L84 62 V84 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    castle: [
      'Замок',
      'Поселения',
      '<path d="M12 88 V34 H24 V44 H34 V34 H46 V44 H54 V34 H66 V44 H76 V34 H88 V88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M42 88 V66 Q50 56 58 66 V88" fill="currentColor"/>',
    ],
    tower: [
      'Башня',
      'Поселения',
      '<path d="M34 90 V30 H28 V14 H38 V22 H46 V14 H54 V22 H62 V14 H72 V30 H66 V90 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><rect x="45" y="40" width="10" height="16" fill="currentColor"/>',
    ],
    ruins: [
      'Руины',
      'Поселения',
      '<path d="M12 88 V44 H24 V60 H34 V30 H46 V88 Z M58 88 V54 H70 V40 H82 V88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    temple: [
      'Храм',
      'Поселения',
      '<path d="M10 40 L50 14 L90 40 Z M18 86 H82 M24 44 V80 M40 44 V80 M60 44 V80 M76 44 V80" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    camp: [
      'Лагерь',
      'Поселения',
      '<path d="M12 84 L42 24 L72 84 Z M42 24 L42 84 M58 84 L76 50 L90 84" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    port: [
      'Порт',
      'Поселения',
      '<path d="M50 14 V86 M30 30 H70 M18 62 Q24 86 50 86 Q76 86 82 62" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><circle cx="50" cy="14" r="7" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/>',
    ],
    cave: [
      'Пещера',
      'Поселения',
      '<path d="M10 86 Q14 24 50 20 Q86 24 90 86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M32 86 Q34 50 50 48 Q66 50 68 86 Z" fill="currentColor"/>',
    ],
    stairs: [
      'Лестница',
      'Подземелье',
      '<rect x="14" y="14" width="72" height="72" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M14 30 H86 M14 44 H86 M14 58 H86 M14 72 H86" stroke="currentColor" stroke-width="4"/>',
    ],
    chest: [
      'Сундук',
      'Подземелье',
      '<rect x="14" y="34" width="72" height="44" rx="4" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M14 50 H86" stroke="currentColor" stroke-width="4"/><rect x="44" y="44" width="12" height="14" fill="currentColor"/>',
    ],
    column: [
      'Колонна',
      'Подземелье',
      '<circle cx="50" cy="50" r="30" fill="var(--mm2)" stroke="currentColor" stroke-width="5"/><circle cx="50" cy="50" r="16" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    statue: [
      'Статуя',
      'Подземелье',
      '<rect x="22" y="22" width="56" height="56" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><circle cx="50" cy="42" r="10" fill="currentColor"/><path d="M34 70 Q50 48 66 70" fill="currentColor"/>',
    ],
    altar: [
      'Алтарь',
      'Подземелье',
      '<rect x="14" y="34" width="72" height="32" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M50 40 V60 M42 48 H58" stroke="currentColor" stroke-width="4"/>',
    ],
    table: [
      'Стол',
      'Подземелье',
      '<rect x="16" y="28" width="68" height="44" rx="3" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><circle cx="10" cy="50" r="6" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="90" cy="50" r="6" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    bed: [
      'Кровать',
      'Подземелье',
      '<rect x="22" y="10" width="56" height="80" rx="4" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><rect x="30" y="16" width="40" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    barrel: [
      'Бочка',
      'Подземелье',
      '<circle cx="50" cy="50" r="32" fill="var(--mm2)" stroke="currentColor" stroke-width="5"/><circle cx="50" cy="50" r="20" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="50" r="5" fill="currentColor"/>',
    ],
    crate: [
      'Ящик',
      'Подземелье',
      '<rect x="18" y="18" width="64" height="64" fill="var(--mm2)" stroke="currentColor" stroke-width="5"/><path d="M18 18 L82 82 M82 18 L18 82" stroke="currentColor" stroke-width="3"/>',
    ],
    well: [
      'Колодец',
      'Подземелье',
      '<circle cx="50" cy="50" r="32" fill="var(--mm2)" stroke="currentColor" stroke-width="6"/><circle cx="50" cy="50" r="18" fill="currentColor"/>',
    ],
    trap: [
      'Ловушка',
      'Подземелье',
      '<rect x="16" y="16" width="68" height="68" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="8 6"/><path d="M30 30 L70 70 M70 30 L30 70" stroke="currentColor" stroke-width="5"/>',
    ],
    torch: [
      'Факел',
      'Подземелье',
      '<circle cx="50" cy="50" r="12" fill="currentColor"/><circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="4 6"/>',
    ],
    skull: [
      'Логово',
      'Отметки',
      '<path d="M24 50 Q24 18 50 18 Q76 18 76 50 Q76 62 66 66 V80 H34 V66 Q24 62 24 50 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><circle cx="40" cy="48" r="7" fill="currentColor"/><circle cx="60" cy="48" r="7" fill="currentColor"/>',
    ],
    flag: [
      'Флаг',
      'Отметки',
      '<path d="M26 90 V10" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><path d="M30 12 H80 L68 28 L80 44 H30 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    mark: [
      'Отметка X',
      'Отметки',
      '<path d="M22 22 L78 78 M78 22 L22 78" stroke="currentColor" stroke-width="12" stroke-linecap="round"/>',
    ],
    // горы и вулканы
    range: [
      'Горная гряда',
      'Горы',
      '<path d="M4 86 L26 40 L38 58 L54 22 L70 52 L80 38 L96 86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M54 22 L58 50 L50 66 M26 40 L28 60" fill="none" stroke="currentColor" stroke-width="2.5"/>',
    ],
    snowpeak: [
      'Снежная гора',
      'Горы',
      '<path d="M8 88 L50 14 L92 88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M34 42 L50 14 L66 42 L58 38 L50 48 L42 38 Z" fill="#eef6f9" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M50 48 L46 70" stroke="currentColor" stroke-width="2.5"/>',
    ],
    mesa: [
      'Плато, меса',
      'Горы',
      '<path d="M6 84 L22 40 H78 L94 84 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M22 40 L30 52 H70 L78 40 M36 52 L32 84 M64 52 L68 84" fill="none" stroke="currentColor" stroke-width="2.5"/>',
    ],
    crag: [
      'Утес',
      'Горы',
      '<path d="M18 90 L28 30 L44 12 L62 26 L70 50 L84 90 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M44 12 L48 46 L36 70 M62 26 L58 56" fill="none" stroke="currentColor" stroke-width="2.5"/>',
    ],
    volcano2: [
      'Вулкан с дымом',
      'Горы',
      '<path d="M6 90 L36 40 L64 40 L94 90 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M40 40 Q48 52 56 40 M44 66 L50 48 L54 62" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="44" cy="24" r="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="58" cy="14" r="9" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    caldera: [
      'Кальдера',
      'Горы',
      '<path d="M4 86 L30 36 Q50 52 70 36 L96 86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><ellipse cx="50" cy="40" rx="20" ry="7" fill="currentColor"/>',
    ],
    // деревья
    oak: [
      'Дуб',
      'Деревья',
      '<path d="M50 12 Q74 10 80 32 Q96 42 84 60 Q78 76 58 72 Q50 80 40 72 Q18 76 14 58 Q4 40 22 30 Q28 10 50 12 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M50 72 V94 M50 82 L40 74 M50 80 L60 72" stroke="currentColor" stroke-width="5" fill="none"/>',
    ],
    birch: [
      'Береза',
      'Деревья',
      '<ellipse cx="50" cy="38" rx="20" ry="30" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M50 60 V94" stroke="currentColor" stroke-width="5"/><path d="M47 74 H53 M47 84 H53" stroke="var(--mm2)" stroke-width="2"/>',
    ],
    fir: [
      'Пихта',
      'Деревья',
      '<path d="M50 4 L66 34 H58 L74 60 H62 L80 84 H20 L38 60 H26 L42 34 H34 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M50 84 V96" stroke="currentColor" stroke-width="6"/>',
    ],
    palm: [
      'Пальма',
      'Деревья',
      '<path d="M52 94 Q48 66 54 38" fill="none" stroke="currentColor" stroke-width="6"/><path d="M54 38 Q36 22 14 32 Q34 30 54 38 Q42 12 22 8 Q46 14 54 38 Q66 12 86 12 Q66 20 54 38 Q78 26 92 40 Q72 34 54 38 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>',
    ],
    willow: [
      'Ива',
      'Деревья',
      '<path d="M50 10 Q86 12 84 46 L84 78 M74 40 V84 M62 44 V80 M38 44 V80 M26 40 V84 M16 46 V78 Q14 12 50 10" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><path d="M50 30 V94" stroke="currentColor" stroke-width="5"/>',
    ],
    deadtree: [
      'Сухое дерево',
      'Деревья',
      '<path d="M50 94 V50 L32 26 M50 62 L70 34 L78 20 M70 34 L84 36 M32 26 L22 24 M32 26 L30 12 M50 50 L46 30" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    ],
    stump: [
      'Пень',
      'Деревья',
      '<ellipse cx="50" cy="50" rx="30" ry="26" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><ellipse cx="50" cy="50" rx="18" ry="15" fill="none" stroke="currentColor" stroke-width="2.5"/><ellipse cx="50" cy="50" rx="7" ry="6" fill="none" stroke="currentColor" stroke-width="2"/>',
    ],
    log: [
      'Бревно',
      'Деревья',
      '<rect x="10" y="38" width="76" height="24" rx="12" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><ellipse cx="80" cy="50" rx="8" ry="12" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    // природа и объекты
    boulders: [
      'Валуны',
      'Местность',
      '<path d="M8 80 L14 56 L32 48 L46 60 L44 82 Z M44 82 L52 54 L72 44 L90 60 L86 84 Z M30 46 L40 28 L58 26 L64 42" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    crystal: [
      'Кристаллы',
      'Местность',
      '<path d="M30 90 L22 50 L34 26 L44 52 L40 90 Z M44 90 L46 40 L58 10 L68 42 L62 90 Z M62 90 L68 60 L80 46 L84 70 L76 90 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>',
    ],
    mushroom: [
      'Грибы',
      'Местность',
      '<path d="M18 52 Q18 24 46 24 Q74 24 74 52 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M40 52 V84 H52 V52" fill="none" stroke="currentColor" stroke-width="4"/><path d="M62 70 Q62 58 74 58 Q86 58 86 70 Z M71 70 V86 H77 V70" fill="var(--mm2)" stroke="currentColor" stroke-width="3"/>',
    ],
    stalagmite: [
      'Сталагмит',
      'Местность',
      '<path d="M30 90 L44 22 L54 90 Z M54 90 L66 44 L76 90 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
    ],
    bridge: [
      'Мост',
      'Поселения',
      '<rect x="8" y="34" width="84" height="32" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M22 34 V66 M36 34 V66 M50 34 V66 M64 34 V66 M78 34 V66" stroke="currentColor" stroke-width="2.5"/>',
    ],
    gate: [
      'Ворота',
      'Поселения',
      '<path d="M10 88 V30 H28 V88 M72 88 V30 H90 V88" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M28 88 V50 Q50 26 72 50 V88" fill="none" stroke="currentColor" stroke-width="4"/><path d="M38 88 V52 M50 88 V44 M62 88 V52" stroke="currentColor" stroke-width="2.5"/>',
    ],
    tent: [
      'Шатер',
      'Поселения',
      '<path d="M8 86 L50 16 L92 86 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M50 16 V86 M40 86 L50 56 L60 86" fill="none" stroke="currentColor" stroke-width="3"/>',
    ],
    campfire: [
      'Костер',
      'Местность',
      '<path d="M18 80 L82 64 M18 64 L82 80" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M50 20 Q66 40 58 58 Q50 66 42 58 Q34 40 50 20 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3.5"/>',
    ],
    boat: [
      'Лодка',
      'Поселения',
      '<path d="M8 50 Q50 18 92 50 Q50 82 8 50 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M34 40 V60 M66 40 V60" stroke="currentColor" stroke-width="3"/>',
    ],
    ship: [
      'Корабль',
      'Поселения',
      '<path d="M10 66 H90 L76 88 H24 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M50 10 V66" stroke="currentColor" stroke-width="4"/><path d="M52 14 L80 56 H52 Z M48 22 L24 56 H48 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
    ],
    grave: [
      'Могила',
      'Отметки',
      '<path d="M30 88 V34 Q30 16 50 16 Q70 16 70 34 V88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4"/><path d="M50 30 V62 M40 42 H60" stroke="currentColor" stroke-width="4"/>',
    ],
    obelisk: [
      'Обелиск',
      'Отметки',
      '<path d="M40 88 L44 22 L50 10 L56 22 L60 88 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M30 88 H70" stroke="currentColor" stroke-width="5"/>',
    ],
    portal: [
      'Портал',
      'Отметки',
      '<ellipse cx="50" cy="50" rx="30" ry="40" fill="var(--mm2)" stroke="currentColor" stroke-width="5"/><ellipse cx="50" cy="50" rx="18" ry="27" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 5"/>',
    ],
    signpost: [
      'Указатель',
      'Отметки',
      '<path d="M46 92 V10" stroke="currentColor" stroke-width="6"/><path d="M50 18 H82 L90 26 L82 34 H50 Z M42 44 H14 L6 52 L14 60 H42 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>',
    ],
    compass: [
      'Роза ветров',
      'Отметки',
      '<circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" stroke-width="3"/><path d="M50 4 L58 50 L50 96 L42 50 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3"/><path d="M4 50 L50 42 L96 50 L50 58 Z" fill="var(--mm2)" stroke="currentColor" stroke-width="3"/><path d="M50 4 L58 50 L42 50 Z" fill="currentColor"/>',
    ],
  };
  const LABELS = {
    title: { name: 'Название карты', size: 64, caps: true, ls: 8, color: '#e9f2f5', weight: 700 },
    region: { name: 'Область, страна', size: 34, caps: true, ls: 6, color: '#dbe9ee', weight: 600 },
    place: { name: 'Место', size: 20, color: '#eef5f7', weight: 500 },
    water: { name: 'Вода', size: 26, italic: true, ls: 3, color: '#aedbec', weight: 500 },
    note: { name: 'Подпись на плане', size: 16, color: '#16222a', weight: 600, light: true },
  };
  const TOOLS = [
    ['select', 'Выбор и перенос', 'u-select', 'V'],
    ['pan', 'Сдвиг карты', 'u-pan', 'H'],
    ['area', 'Область: щелчки — многоугольник, ведение — от руки', 'u-builder-map', 'A'],
    ['line', 'Линия: река, дорога, граница, стена', 'quill', 'L'],
    ['floor', 'Пол и материалы: красить участки карты (Alt — стереть)', 'u-builder-scene', 'F'],
    ['height', 'Высота: возвышения и плато уровнями 1–5 (Alt — стереть)', 'levelup', 'G'],
    ['room', 'Комната: прямоугольник по сетке (Alt — стереть)', 'template', 'R'],
    ['brush', 'Кисть подземелья: коридоры и пещеры (Alt — стереть)', 'texts', 'B'],
    ['door', 'Дверь на стене комнаты', 'shield', 'D'],
    ['sprite', 'Значок: щелчок — один, ведение — россыпью', 'u-loot', 'S'],
    ['text', 'Подпись', 'journal', 'T'],
    ['erase', 'Убрать предмет', 'delete', 'E'],
  ];

  // ---------- состояние ----------
  let root = null,
    store = null, // { maps: [...] }
    M = null, // открытая карта
    view = { x: 0, y: 0, s: 1 },
    tool = 'select',
    opt = {
      area: 'land',
      line: 'river',
      sprite: 'mountain',
      label: 'place',
      smooth: true,
      spriteSize: 48,
      scatter: 0.6,
      brush: 1,
      mat: 'tile',
      elev: 1,
      pmode: 'rect',
    },
    sel = null, // id выбранного предмета
    draft = null, // рисуемый предмет
    hist = [],
    redo = [],
    saveT = 0;
  // назначение слоя под инструмент: при выборе инструмента редактор сам переходит на свой слой (если он есть)
  const ROLE = {
    area: ['terrain'],
    floor: ['dungeon', 'terrain'],
    height: ['dungeon', 'terrain'],
    line: ['lines'],
    room: ['dungeon'],
    brush: ['dungeon'],
    door: ['dungeon'],
    sprite: ['icons'],
    text: ['labels'],
  };
  function layerFor(t) {
    const want = ROLE[t];
    if (!M || !want) return;
    const cur = M.layers.find(l => l.id === M.active);
    // текущий слой подходит или он свой (без назначения): остаемся на нем
    if (cur && (!cur.role || want.includes(cur.role))) return;
    for (const r of want) {
      const L = M.layers.find(l => l.role === r && l.visible !== false && !l.locked);
      if (L) {
        if (L.id !== M.active) toast('Слой: ' + L.name);
        M.active = L.id;
        return;
      }
    }
  }
  const layer = () => (M && (M.layers.find(l => l.id === M.active) || M.layers[0])) || null;
  const step = (m = M) => m.cell / 2; // шаг клеток подземелья — полклетки
  const snap = v => Math.round(v / step()) * step();

  async function load() {
    store = (await Parts.load('maps', 'maps')) || { maps: [] };
    store.maps = store.maps || [];
  }
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (M) M.updated = new Date().toISOString();
      Parts.save('maps', 'maps', store).catch(e => toast('Карта не сохранилась: ' + (e.message || e), 'bad'));
    }, 400);
  }
  // снимок до изменения: отмена и повтор (Ctrl+Z, Ctrl+Y)
  function snapshot() {
    hist.push(JSON.stringify(M));
    if (hist.length > 60) hist.shift();
    redo = [];
  }
  function undoStep(back) {
    const from = back ? hist : redo,
      to = back ? redo : hist;
    if (!from.length) return;
    to.push(JSON.stringify(M));
    const prev = JSON.parse(from.pop()),
      i = store.maps.findIndex(m => m.id === M.id);
    store.maps[i] = M = prev;
    sel = null;
    persist();
    paint();
    side();
  }

  function newMap(kind, name) {
    const K = KINDS[kind],
      m = {
        id: uid(),
        name: name || K.name,
        kind,
        w: K.w,
        h: K.h,
        cell: K.cell,
        grid: { type: K.grid, show: K.grid !== 'none', alpha: kind === 'dungeon' ? 0.5 : 0.18 },
        bg: K.bg,
        dstyle: 'paper',
        layers: K.layers.map(([n, role]) => ({
          id: uid(),
          name: n,
          role,
          visible: true,
          locked: false,
          opacity: 1,
          items: [],
          cells: [],
          mat: {},
          elev: {},
        })),
        updated: new Date().toISOString(),
      };
    m.active = m.layers[0].id;
    return m;
  }

  // ---------- геометрия ----------
  // сглаженный путь: Catmull-Rom → кубические кривые
  function smoothD(P, closed) {
    if (P.length < 3) return P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
    const n = P.length,
      at = i => (closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p0 = at(i - 1),
        p1 = at(i),
        p2 = at(i + 1),
        p3 = at(i + 2);
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
        c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + (closed ? ' Z' : '');
  }
  const polyD = (P, closed) => P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
  const pathD = (it, closed) => (it.smooth !== false ? smoothD(it.pts, closed) : polyD(it.pts, closed));
  // точки сглаженной линии (для реки с сужением)
  function sample(P, per = 8) {
    if (P.length < 3) return P.slice();
    const out = [],
      n = P.length,
      at = i => P[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n - 1; i++) {
      const p0 = at(i - 1),
        p1 = at(i),
        p2 = at(i + 1),
        p3 = at(i + 2);
      for (let k = 0; k < per; k++) {
        const t = k / per,
          t2 = t * t,
          t3 = t2 * t;
        out.push(
          [0, 1].map(
            j =>
              0.5 *
              (2 * p1[j] +
                (-p0[j] + p2[j]) * t +
                (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
                (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)
          )
        );
      }
    }
    out.push(P[n - 1]);
    return out;
  }
  // река: многоугольник, ширина растет от истока (первая точка) к устью
  function taperD(P, w) {
    const S = sample(P),
      L = [],
      R = [];
    S.forEach((p, i) => {
      const a = S[Math.max(0, i - 1)],
        b = S[Math.min(S.length - 1, i + 1)],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy) || 1,
        hw = (w / 2) * (0.25 + 0.75 * (i / (S.length - 1 || 1)));
      L.push([p[0] - (dy / len) * hw, p[1] + (dx / len) * hw]);
      R.push([p[0] + (dy / len) * hw, p[1] - (dx / len) * hw]);
    });
    return polyD([...L, ...R.reverse()], true);
  }
  // упрощение линии от руки (Рамер — Дуглас — Пекер)
  function simplify(P, eps) {
    if (P.length < 3) return P;
    const [a, b] = [P[0], P[P.length - 1]];
    let far = 0,
      fi = 0;
    for (let i = 1; i < P.length - 1; i++) {
      const p = P[i],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(dx, dy) || 1);
      if (d > far) {
        far = d;
        fi = i;
      }
    }
    if (far <= eps) return [a, b];
    return [...simplify(P.slice(0, fi + 1), eps).slice(0, -1), ...simplify(P.slice(fi), eps)];
  }

  // ---------- подземелье: клетки → контур ----------
  const ck = (i, j) => i + ',' + j;
  // контуры закрашенных клеток: обход границы, отрезки одного направления сливаются. Возвращает петли точек.
  function loops(cells, s) {
    const S = new Set(cells),
      E = new Map(); // начало → [конец…]
    const add = (a, b) => {
      const k = a.join(',');
      if (!E.has(k)) E.set(k, []);
      E.get(k).push(b);
    };
    for (const c of S) {
      const [i, j] = c.split(',').map(Number),
        x = i * s,
        y = j * s;
      // обход по часовой стрелке: внешний контур и дыры получают разные направления
      if (!S.has(ck(i, j - 1))) add([x, y], [x + s, y]);
      if (!S.has(ck(i + 1, j))) add([x + s, y], [x + s, y + s]);
      if (!S.has(ck(i, j + 1))) add([x + s, y + s], [x, y + s]);
      if (!S.has(ck(i - 1, j))) add([x, y + s], [x, y]);
    }
    const out = [];
    while (E.size) {
      const [k0, ends] = E.entries().next().value,
        start = k0.split(',').map(Number),
        P = [start];
      let cur = ends.pop();
      if (!ends.length) E.delete(k0);
      let guard = 0;
      while (cur && cur.join(',') !== k0 && guard++ < 100000) {
        P.push(cur);
        const k = cur.join(','),
          nx = E.get(k);
        if (!nx) break;
        cur = nx.pop();
        if (!nx.length) E.delete(k);
      }
      // убрать промежуточные точки на прямых
      const Q = P.filter((p, i) => {
        const a = P[(i - 1 + P.length) % P.length],
          b = P[(i + 1) % P.length];
        return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
      });
      if (Q.length >= 3) out.push(Q);
    }
    return out;
  }
  // стены подземелья отрезками (для стола): границы клеток, кроме мест под дверями
  function wallSegs(L, allDoors) {
    const s = step(),
      S = new Set(L.cells || []),
      doors = allDoors || L.items.filter(x => x.t === 'door'),
      under = (x1, y1, x2, y2) =>
        doors.some(d => {
          const mx = (x1 + x2) / 2,
            my = (y1 + y2) / 2;
          return d.v
            ? x1 === x2 && Math.abs(mx - d.x) < 1 && Math.abs(my - d.y) < M.cell / 2
            : y1 === y2 && Math.abs(my - d.y) < 1 && Math.abs(mx - d.x) < M.cell / 2;
        }),
      out = [];
    for (const c of S) {
      const [i, j] = c.split(',').map(Number),
        x = i * s,
        y = j * s;
      const E = [
        [ck(i, j - 1), x, y, x + s, y],
        [ck(i + 1, j), x + s, y, x + s, y + s],
        [ck(i, j + 1), x, y + s, x + s, y + s],
        [ck(i - 1, j), x, y, x, y + s],
      ];
      for (const [n, x1, y1, x2, y2] of E) if (!S.has(n) && !under(x1, y1, x2, y2)) out.push([x1, y1, x2, y2]);
    }
    // слить соседние отрезки на одной прямой
    const key = a => a.join(','),
      H = out.filter(e => e[1] === e[3]).sort((a, b) => a[1] - b[1] || a[0] - b[0]),
      V = out.filter(e => e[0] === e[2]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      merged = [];
    for (const list of [H, V]) {
      let cur = null;
      for (const e of list) {
        if (cur && cur[2] === e[0] && cur[3] === e[1] && (cur[1] === cur[3] ? e[1] === e[3] : e[0] === e[2]))
          cur = [cur[0], cur[1], e[2], e[3]];
        else {
          if (cur) merged.push(cur);
          cur = e.slice();
        }
      }
      if (cur) merged.push(cur);
    }
    void key;
    return merged;
  }
  // материал или высота на клетках: map ключ клетки → значение; v = null стирает
  function paintMap(L, field, x1, y1, x2, y2, v) {
    const s = step(),
      Mp = (L[field] = L[field] || {}),
      i1 = Math.floor(Math.min(x1, x2) / s),
      i2 = Math.ceil(Math.max(x1, x2) / s),
      j1 = Math.floor(Math.min(y1, y2) / s),
      j2 = Math.ceil(Math.max(y1, y2) / s);
    for (let i = i1; i < i2; i++)
      for (let j = j1; j < j2; j++)
        if (i >= 0 && j >= 0 && i * s < M.w && j * s < M.h) {
          if (v === null || v === undefined || v === 0) delete Mp[ck(i, j)];
          else Mp[ck(i, j)] = v;
        }
  }
  // клетки по значению: { значение: [ключи] }
  function groups(Mp) {
    const g = {};
    for (const [k, v] of Object.entries(Mp || {})) (g[v] = g[v] || []).push(k);
    return g;
  }
  // полы: каждый материал — слитный контур с заливкой и узором
  function matSVG(L, m) {
    const G = groups(L.mat);
    return Object.entries(G)
      .map(([mid, cells]) => {
        const A = MATS[mid];
        if (!A) return '';
        const d = loops(cells, step(m))
          .map(P => polyD(P, true))
          .join(' ');
        return `<path d="${d}" fill="${A.fill}"/>${A.pat ? `<path d="${d}" fill="url(#mm-p-${A.pat})"/>` : ''}<path d="${d}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.2"/>`;
      })
      .join('');
  }
  // высоты: уровни снизу вверх; у каждого — тень вниз-вправо, светлее заливка, кромка обрыва и отметка уровня
  function elevSVG(L, m) {
    const G = groups(L.elev),
      s = step(m);
    let out = '';
    for (const lv of ELEV) {
      // уровень N включает все клетки с высотой ≥ N: плато лежат друг на друге
      const cells = Object.entries(G)
        .filter(([v]) => Number(v) >= lv)
        .flatMap(([, c]) => c);
      if (!cells.length) continue;
      const P = loops(cells, s),
        d = P.map(p => polyD(p, true)).join(' '),
        sh = 3 + lv * 2;
      out += `<path d="${d}" transform="translate(${sh} ${sh})" fill="#000" fill-opacity=".28"/><path d="${d}" fill="#dff1f6" fill-opacity="${0.05 + lv * 0.035}" stroke="#0e1a20" stroke-opacity=".7" stroke-width="${1.5 + lv * 0.6}" stroke-linejoin="round"/>`;
      // отметка уровня — в верхнем левом углу каждого плато
      for (const p of P) {
        const x = Math.min(...p.map(q => q[0])),
          y = Math.min(...p.map(q => q[1]));
        out += `<text x="${x + 6}" y="${y + 14}" font-family="Roboto, 'Segoe UI', sans-serif" font-size="12" font-weight="700" fill="#eef6f9" stroke="#0e1a20" stroke-width="3" paint-order="stroke">+${lv}</text>`;
      }
    }
    return out;
  }
  function paintCells(L, x1, y1, x2, y2, on) {
    const s = step(),
      S = new Set(L.cells || []),
      i1 = Math.floor(Math.min(x1, x2) / s),
      i2 = Math.ceil(Math.max(x1, x2) / s),
      j1 = Math.floor(Math.min(y1, y2) / s),
      j2 = Math.ceil(Math.max(y1, y2) / s);
    for (let i = i1; i < i2; i++)
      for (let j = j1; j < j2; j++)
        if (i >= 0 && j >= 0 && i * s < M.w && j * s < M.h) {
          if (on) S.add(ck(i, j));
          else S.delete(ck(i, j));
        }
    L.cells = [...S];
  }

  // ---------- SVG ----------
  const PATS = st => `
    <pattern id="mm-p-forest" width="22" height="20" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="4.5" fill="#24504c" stroke="#173533" stroke-width="1"/><circle cx="17" cy="15" r="4.5" fill="#24504c" stroke="#173533" stroke-width="1"/></pattern>
    <pattern id="mm-p-mount" width="30" height="22" patternUnits="userSpaceOnUse"><path d="M3 18 L11 6 L19 18 M15 18 L22 9 L29 18" fill="none" stroke="#3a4d56" stroke-width="1.6"/></pattern>
    <pattern id="mm-p-hill" width="26" height="18" patternUnits="userSpaceOnUse"><path d="M2 14 Q9 4 16 14" fill="none" stroke="#3a4d56" stroke-width="1.5"/></pattern>
    <pattern id="mm-p-swamp" width="20" height="14" patternUnits="userSpaceOnUse"><path d="M2 10 H9 M12 4 H18 M5 7 V11 M15 1 V5" stroke="#9fd6e8" stroke-width="1.2" opacity=".6"/></pattern>
    <pattern id="mm-p-grass" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M4 12 l2 -4 l2 4 M12 6 l2 -4 l2 4" fill="none" stroke="#5f7c84" stroke-width="1.1"/></pattern>
    <pattern id="mm-p-tile" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0 H20 V20" fill="none" stroke="#5d6f78" stroke-width="1.4"/></pattern>
    <pattern id="mm-p-brick" width="24" height="16" patternUnits="userSpaceOnUse"><path d="M0 0 H24 M0 8 H24 M6 0 V8 M18 8 V16" fill="none" stroke="#4f626b" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-planks" width="40" height="10" patternUnits="userSpaceOnUse"><path d="M0 0 H40 M28 0 V10" fill="none" stroke="#56696f" stroke-width="1.2"/></pattern>
    <pattern id="mm-p-veins" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M0 18 Q20 8 34 22 T60 30 M10 60 Q24 44 44 50" fill="none" stroke="#a9bcc5" stroke-width="1"/><path d="M0 0 H60 V60" fill="none" stroke="#b9cad2" stroke-width="1"/></pattern>
    <pattern id="mm-p-carpet" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 1 L15 8 L8 15 L1 8 Z" fill="none" stroke="#5a80a8" stroke-width="1.2"/></pattern>
    <pattern id="mm-p-dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1.1" fill="#4b5c62"/><circle cx="10" cy="10" r="0.9" fill="#4b5c62"/></pattern>
    <pattern id="mm-p-rubble" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M2 6 L6 2 L10 5 L7 9 Z M13 14 L18 12 L20 17 L15 20 Z M4 16 L8 15 L8 19 Z" fill="#6c7d84" stroke="#4b5c62" stroke-width=".8"/></pattern>
    <pattern id="mm-p-waves" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 8 Q7 3 14 8 T28 8" fill="none" stroke="#9fd6e8" stroke-opacity=".45" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-cracks" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M4 10 L18 20 L16 34 M18 20 L36 16 L46 26 M26 44 L36 34" fill="none" stroke="#9ab8c6" stroke-width="1.1"/></pattern>
    <pattern id="mm-p-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V9" stroke="${st.hatch}" stroke-width="2"/></pattern>`;
  // описания значков не меняются: собираются один раз
  let SPR_DEFS = '';
  const spriteDefs = () => SPR_DEFS || (SPR_DEFS = spriteDefsNow());
  const spriteDefsNow = () =>
    Object.entries(SPR)
      .map(([id, [, , body]]) => `<symbol id="mm-s-${id}" viewBox="0 0 100 100">${body}</symbol>`)
      .join('');
  function gridSVG(m, clipId, color) {
    const g = m.grid || {};
    if (!g.show || g.type === 'none') return '';
    const c = m.cell,
      col = color || '#cfe7ef',
      a = g.alpha ?? 0.2;
    if (g.type === 'hex') {
      // шестиугольники «острым верхом»: ширина √3·r, шаг по высоте 1.5·r
      const r = c / Math.sqrt(3),
        w = c,
        h = 1.5 * r;
      let d = '';
      for (let row = 0, y = 0; y < m.h + r; row++, y += h)
        for (let x = (row % 2) * (w / 2); x < m.w + w; x += w) {
          const cx = x,
            cy = y;
          d += `M${cx.toFixed(1)} ${(cy - r).toFixed(1)}l${(w / 2).toFixed(1)} ${(r / 2).toFixed(1)}v${r.toFixed(1)}l${(-w / 2).toFixed(1)} ${(r / 2).toFixed(1)}`;
        }
      return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
    }
    let d = '';
    for (let x = c; x < m.w; x += c) d += `M${x} 0V${m.h}`;
    for (let y = c; y < m.h; y += c) d += `M0 ${y}H${m.w}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
  }
  function itemSVG(it, m, edit) {
    const id = edit ? ` data-id="${it.id}"` : '';
    if (it.t === 'area') {
      const A = AREAS[it.kind] || AREAS.land,
        d = pathD(it, true),
        fill = it.fill || A.fill;
      let s = '';
      // береговая линия: полосы воды вокруг суши под заливкой
      if (A.coast)
        s += [26, 16, 8]
          .map(
            (w, i) =>
              `<path d="${d}" fill="none" stroke="#9fd6e8" stroke-opacity="${[0.1, 0.18, 0.35][i]}" stroke-width="${w}" stroke-linejoin="round"/>`
          )
          .join('');
      if (it.elev) s += `<path d="${d}" transform="translate(${it.elev * 3} ${it.elev * 3})" fill="#000" fill-opacity=".3"/>`;
      s += `<path d="${d}" fill="${fill}"${A.op ? ` fill-opacity="${A.op}"` : ''} stroke="${A.stroke}" stroke-width="${A.stroke === 'none' ? 0 : 1.6}" stroke-linejoin="round"/>`;
      if (A.pat) s += `<path d="${d}" fill="url(#mm-p-${A.pat})" stroke="none"/>`;
      // у воды — светлая полоса вдоль берега изнутри
      if (A.water)
        s += `<clipPath id="mm-c-${it.id}"><path d="${d}"/></clipPath><path d="${d}" fill="none" stroke="#9fd6e8" stroke-opacity=".3" stroke-width="10" clip-path="url(#mm-c-${it.id})"/>`;
      return `<g${id}>${s}</g>`;
    }
    if (it.t === 'line') {
      const Ln = LINES[it.kind] || LINES.road,
        w = it.w || (Ln.w * m.cell) / 50, // ширина по умолчанию — в масштабе клетки карты
        col = it.color || Ln.color;
      if (Ln.taper && it.pts.length > 1)
        return `<g${id}><path d="${taperD(it.pts, w)}" fill="${col}" stroke="${col}" stroke-width="1" stroke-linejoin="round"/></g>`;
      const dd = pathD(it, false),
        cap = Ln.cap || (Ln.dash ? 'butt' : 'round');
      let extra = '';
      if (Ln.inner)
        extra += `<path d="${dd}" fill="none" stroke="${Ln.inner.color}" stroke-width="${(Ln.inner.w * w) / Ln.w}" stroke-linecap="${Ln.inner.cap || 'butt'}" stroke-linejoin="round" stroke-dasharray="${Ln.inner.dash}"/>`;
      if (Ln.posts) extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="${w} ${w * 7}"/>`;
      if (Ln.ticks)
        extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="1.5 7" transform="translate(${w} ${w})" stroke-opacity=".7"/>`;
      return `<g${id}><path d="${dd}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"${Ln.dash ? ` stroke-dasharray="${Ln.dash}"` : ''}/>${extra}${
        edit ? `<path d="${pathD(it, false)}" fill="none" stroke="transparent" stroke-width="${Math.max(14, w + 8)}"/>` : ''
      }</g>`;
    }
    if (it.t === 'sprite') {
      const z = it.size || 48,
        col = it.color || (m.kind === 'dungeon' ? DSTYLE[m.dstyle || 'paper'].wall : '#1d2c33'),
        c2 = it.fill || (m.kind === 'dungeon' ? DSTYLE[m.dstyle || 'paper'].floor : '#a9c0c9');
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})" style="color:${col};--mm2:${c2}"><use href="#mm-s-${it.s}" x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}"/></g>`;
    }
    if (it.t === 'door') {
      const st = DSTYLE[m.dstyle || 'paper'],
        L = m.cell * 0.8,
        T = m.cell * 0.22;
      return `<g${id} transform="translate(${it.x} ${it.y}) rotate(${it.v ? 90 : 0})"><rect x="${-L / 2}" y="${-T / 2}" width="${L}" height="${T}" fill="${st.floor}" stroke="${st.wall}" stroke-width="2.5"/></g>`;
    }
    if (it.t === 'label') {
      const T = LABELS[it.kind] || LABELS.place,
        size = it.size || T.size,
        col = it.color || T.color,
        halo = T.light ? '#f7fafb' : '#0d1a20';
      return `<text${id} x="${it.x.toFixed(1)}" y="${it.y.toFixed(1)}" transform="rotate(${it.rot || 0} ${it.x.toFixed(1)} ${it.y.toFixed(1)})" text-anchor="middle" dominant-baseline="middle" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${size}" font-weight="${T.weight || 500}"${T.italic ? ' font-style="italic"' : ''} letter-spacing="${T.ls || 0}" fill="${col}" stroke="${halo}" stroke-opacity=".55" stroke-width="${Math.max(2, size / 10)}" paint-order="stroke" stroke-linejoin="round">${esc(T.caps ? String(it.text).toUpperCase() : it.text)}</text>`;
    }
    return '';
  }
  // слой подземелья: штриховка вокруг, пол, сетка по полу, стены
  // part: 'under' — штриховка, тень и пол; 'over' — сетка по полу и стены (поверх материалов и высот)
  function dungeonSVG(L, m, part) {
    if (!(L.cells || []).length) return '';
    const st = DSTYLE[m.dstyle || 'paper'],
      d = loops(L.cells, step(m))
        .map(P => polyD(P, true))
        .join(' '),
      cid = 'mm-f-' + L.id;
    if (part === 'over')
      return `${gridSVG({ ...m, grid: { ...m.grid, show: true, type: 'square' } }, cid, st.grid)}
      <path d="${d}" fill="none" stroke="${st.wall}" stroke-width="${Math.max(3, m.cell / 9)}" stroke-linejoin="miter"/>`;
    return `<clipPath id="${cid}"><path d="${d}" fill-rule="nonzero"/></clipPath>
      <path d="${d}" fill="none" stroke="url(#mm-p-hatch)" stroke-width="${m.cell * 0.9}" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="${m.cell * 0.35}" stroke-linejoin="round"/>
      <path d="${d}" fill="${st.floor}" fill-rule="nonzero"/>`;
  }
  // карта целиком. opt.edit — с id для выбора; opt.inkscape — слои Inkscape; opt.noGrid — без общей сетки
  function svgOf(m, o = {}) {
    const st = DSTYLE[m.dstyle || 'paper'],
      bg = m.kind === 'dungeon' ? st.bg : m.bg;
    const layers = m.layers
      .filter(L => L.visible !== false || o.edit)
      .map(L => {
        const body =
          dungeonSVG(L, m, 'under') +
          matSVG(L, m) +
          elevSVG(L, m) +
          dungeonSVG(L, m, 'over') +
          L.items.map(it => itemSVG(it, m, o.edit)).join('');
        const attrs = o.inkscape ? ` inkscape:groupmode="layer" inkscape:label="${esc(L.name)}"` : ` data-layer="${L.id}"`;
        const hid = L.visible === false ? ' style="display:none"' : '';
        return `<g id="layer-${L.id}"${attrs}${hid}${L.opacity < 1 ? ` opacity="${L.opacity}"` : ''}>${body}</g>`;
      })
      .join('');
    const grid = m.kind === 'dungeon' || o.noGrid ? '' : gridSVG(m);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${
      o.inkscape ? ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"' : ''
    } viewBox="0 0 ${m.w} ${m.h}" width="${o.w || m.w}" height="${o.h || m.h}"><defs>${PATS(st)}${spriteDefs()}</defs>\
<rect width="${m.w}" height="${m.h}" fill="${bg}"/>${layers}${grid ? `<g${o.inkscape ? ' inkscape:groupmode="layer" inkscape:label="Сетка"' : ''}>${grid}</g>` : ''}</svg>`;
  }

  // ---------- экран: список карт ----------
  async function open(el) {
    root = el;
    await load();
    M = null;
    list();
  }
  function thumb(m) {
    return svgOf(m, { w: 240, h: Math.round((240 * m.h) / m.w) });
  }
  function list() {
    const L = [...store.maps].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
    root.innerHTML = `<div class="mm-list"><section class="blk"><div class="row between gap"><h2>Карты <span class="badge">${L.length}</span></h2></div>
      <p class="muted">Векторные карты: мир и регионы, боевые карты, подземелья. Слои, области, реки и дороги, комнаты по сетке, значки и подписи. Готовую карту можно выгрузить в SVG (слои открываются в Inkscape), PNG или сразу на стол.</p>
      <h3>Новая карта</h3><div class="sgrid tiles">${Object.entries(KINDS)
        .map(
          ([k, K]) =>
            `<button type="button" class="sys" data-mmnew="${k}">${icon(k === 'dungeon' ? 'template' : k === 'battle' ? 'u-table' : 'map')}<b>${K.name}</b><small>${
              {
                world: 'Материки, моря, горы, страны и границы',
                region: 'Край, королевство или остров; сетка шестиугольников',
                battle: 'Поле боя по клеткам: местность, объекты, стены',
                dungeon: 'Комнаты и коридоры по сетке, двери; стены уходят на стол',
              }[k]
            }</small></button>`
        )
        .join('')}</div>
      ${
        L.length
          ? `<h3>Мои карты</h3><div class="mm-cards">${L.map(
              m => `<article class="mm-card"><button type="button" class="mm-th" data-mmopen="${m.id}" title="Открыть">${thumb(m)}</button>
        <div class="mm-cap"><b>${esc(m.name)}</b><small class="muted">${KINDS[m.kind].name} · ${Math.round(m.w / m.cell)}×${Math.round(m.h / m.cell)} кл.</small></div>
        <div class="row gap"><button type="button" class="x" data-mmcopy="${m.id}" title="Копия">${icon('copy')}</button><button type="button" class="x" data-mmdel="${m.id}" title="Удалить">${icon('delete')}</button></div></article>`
            ).join('')}</div>`
          : ''
      }
      </section></div>`;
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      const ds = b.dataset;
      if (ds.mmnew) {
        const n = await askText('Название карты', KINDS[ds.mmnew].name);
        if (n === null || n === undefined) return;
        const m = newMap(ds.mmnew, String(n).trim() || KINDS[ds.mmnew].name);
        store.maps.push(m);
        persist();
        return edit(m.id);
      }
      if (ds.mmopen) return edit(ds.mmopen);
      if (ds.mmcopy) {
        const m = JSON.parse(JSON.stringify(store.maps.find(x => x.id === ds.mmcopy)));
        m.id = uid();
        m.layers.forEach(L => {
          const nid = uid();
          if (m.active === L.id) m.active = nid;
          L.id = nid;
        });
        m.name += ' (копия)';
        store.maps.push(m);
        persist();
        return list();
      }
      if (ds.mmdel) {
        const m = store.maps.find(x => x.id === ds.mmdel);
        if (!confirm(`Удалить карту «${m.name}»? Это необратимо.`)) return;
        store.maps = store.maps.filter(x => x !== m);
        persist();
        return list();
      }
    };
  }

  // ---------- экран: редактор ----------
  function edit(id) {
    attachKeys();
    M = store.maps.find(m => m.id === id);
    if (!M) return list();
    hist = [];
    redo = [];
    sel = null;
    draft = null;
    tool = M.kind === 'dungeon' ? 'room' : M.kind === 'battle' ? 'floor' : 'area';
    if (M.kind === 'battle') opt.area = 'plain';
    // размер значка по умолчанию — в масштабе клетки (на карте мира значки крупнее, чем на батлмапе)
    opt.spriteSize = Math.round(M.cell * (M.kind === 'world' || M.kind === 'region' ? 1.2 : 0.9));
    root.innerHTML = `<div class="mm"><aside class="mm-tools">${TOOLS.map(
      ([k, t, ic, key]) => `<button type="button" class="mm-tool" data-mmt="${k}" title="${esc(t)} (${key})">${icon(ic)}</button>`
    ).join(
      ''
    )}<span class="sp"></span><button type="button" class="mm-tool" data-mmundo="1" title="Отменить (Ctrl+Z)">${icon('undo')}</button><button type="button" class="mm-tool" data-mmredo="1" title="Повторить (Ctrl+Y)">${icon('redo')}</button><button type="button" class="mm-tool" data-mmfit="1" title="Вся карта">${icon('search')}</button></aside>
      <section class="mm-stage"><div class="mm-opts"></div><div class="mm-cv"><svg class="mm-svg"></svg></div></section>
      <aside class="mm-side"></aside></div>`;
    const cv = $('.mm-cv', root);
    bindStage(cv);
    root.onclick = onClick;
    root.onchange = root.oninput = onField;
    paint();
    fit();
    side();
    tools();
  }
  const svgEl = () => $('.mm-svg', root);
  // перерисовка склеивается в одну за кадр: при ведении кистью или переносе мышь шлет десятки событий
  let paintQ = 0;
  function paint() {
    if (paintQ) return;
    paintQ = requestAnimationFrame(() => {
      paintQ = 0;
      paintNow();
    });
  }
  function paintNow() {
    const s = svgEl();
    if (!s || !M) return;
    const html = svgOf(M, { edit: true });
    // содержимое без внешнего <svg>: размер и сдвиг задаются viewBox на месте
    s.innerHTML = html.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '') + '<g class="mm-tmp"></g><g class="mm-selbox"></g>';
    s.setAttribute('viewBox', `${view.x} ${view.y} ${(s.clientWidth || 800) / view.s} ${(s.clientHeight || 600) / view.s}`);
    selBox();
    tmp();
  }
  function setView() {
    const s = svgEl();
    if (s) s.setAttribute('viewBox', `${view.x} ${view.y} ${(s.clientWidth || 800) / view.s} ${(s.clientHeight || 600) / view.s}`);
  }
  function fit() {
    const s = svgEl();
    if (!s) return;
    const W = s.clientWidth || 800,
      H = s.clientHeight || 600;
    view.s = Math.min(W / M.w, H / M.h) * 0.95;
    view.x = -(W / view.s - M.w) / 2;
    view.y = -(H / view.s - M.h) / 2;
    setView();
  }
  // параметры текущего инструмента — строка над картой
  function tools() {
    root.querySelectorAll('[data-mmt]').forEach(b => b.classList.toggle('on', b.dataset.mmt === tool));
    const o = $('.mm-opts', root),
      sel2 = (k, obj, cur) =>
        `<select data-mmo="${k}">${Object.entries(obj)
          .map(([id, v]) => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(v.name || v[0])}</option>`)
          .join('')}</select>`;
    const T = TOOLS.find(t => t[0] === tool);
    let h = `<b>${esc(T[1].split(':')[0])}</b>`;
    if (tool === 'area')
      h += `${sel2('area', AREAS, opt.area)}<label class="chk"><input type="checkbox" data-mmo="smooth"${opt.smooth ? ' checked' : ''}><span>Сглаживать</span></label><span class="muted small">Щелчки — точки, двойной щелчок или Enter — замкнуть; ведение с зажатой кнопкой — от руки</span>`;
    if (tool === 'line')
      h += `${sel2('line', LINES, opt.line)}<label class="chk"><input type="checkbox" data-mmo="smooth"${opt.smooth ? ' checked' : ''}><span>Сглаживать</span></label><span class="muted small">Река рисуется от истока к устью: к устью шире</span>`;
    const pm = `<select data-mmo="pmode"><option value="rect"${opt.pmode === 'rect' ? ' selected' : ''}>Прямоугольником</option><option value="brush"${opt.pmode === 'brush' ? ' selected' : ''}>Кистью</option></select>`;
    if (tool === 'floor')
      h += `${sel2('mat', MATS, opt.mat)}${pm}${opt.pmode === 'brush' ? `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="10" step="0.5" data-mmo="brush" value="${opt.brush}"></label>` : ''}<span class="muted small">По полуклеткам; один материал сливается в общий участок. Alt — стереть</span>`;
    if (tool === 'height')
      h += `<select data-mmo="elev">${ELEV.map(v => `<option value="${v}"${opt.elev === v ? ' selected' : ''}>Уровень +${v}</option>`).join('')}</select>${pm}${opt.pmode === 'brush' ? `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="10" step="0.5" data-mmo="brush" value="${opt.brush}"></label>` : ''}<span class="muted small">Уровни ложатся друг на друга: тень и обрыв растут с высотой. Alt — стереть</span>`;
    if (tool === 'room')
      h += `<span class="muted small">Прямоугольник по полуклеткам; комнаты сливаются, стены — по контуру. Alt — стереть.</span>${dstyle()}`;
    if (tool === 'brush')
      h += `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="6" step="0.5" data-mmo="brush" value="${opt.brush}"></label><span class="muted small">Alt — стереть</span>${dstyle()}`;
    if (tool === 'door')
      h += '<span class="muted small">Щелчок у стены комнаты ставит дверь, повторный — убирает. На столе дверь открывается.</span>';
    if (tool === 'sprite')
      h += `<label class="f inl">Размер<input type="number" min="12" max="400" step="4" data-mmo="spriteSize" value="${opt.spriteSize}"></label><label class="f inl">Густота<input type="range" min="0.2" max="1.5" step="0.1" data-mmo="scatter" value="${opt.scatter}"></label><span class="muted small">Значок выбирается справа</span>`;
    if (tool === 'text') h += sel2('label', LABELS, opt.label);
    if (tool === 'select') h += '<span class="muted small">Щелчок — выбрать, перетаскивание — перенести, Delete — убрать</span>';
    if (tool === 'pan') h += '<span class="muted small">Колесо — масштаб, правая или средняя кнопка — сдвиг в любом инструменте</span>';
    o.innerHTML = h;
  }
  const dstyle = () =>
    `<label class="f inl">Стиль<select data-mmo="dstyle">${Object.entries(DSTYLE)
      .map(([k, v]) => `<option value="${k}"${(M.dstyle || 'paper') === k ? ' selected' : ''}>${v.name}</option>`)
      .join('')}</select></label>`;
  // правая панель: карта, слои, значки, свойства выбранного
  function side() {
    const el = $('.mm-side', root);
    if (!el) return;
    const it = sel && findItem(sel);
    const cats = [...new Set(Object.values(SPR).map(s => s[1]))];
    el.innerHTML = `<div class="mm-blk"><div class="row gap between"><button type="button" class="btn ghost sm" data-mmback="1">${icon('chevron')}Все карты</button></div>
      <label class="f">Название<input data-mmm="name" value="${esc(M.name)}"></label>
      <div class="grid2 small"><label class="f">Ширина, кл.<input type="number" min="4" max="400" data-mmm="cw" value="${Math.round(M.w / M.cell)}"></label><label class="f">Высота, кл.<input type="number" min="4" max="400" data-mmm="ch" value="${Math.round(M.h / M.cell)}"></label></div>
      <div class="grid2 small"><label class="f">Сетка<select data-mmm="grid">${[
        ['square', 'Квадраты'],
        ['hex', 'Шестиугольники'],
        ['none', 'Без сетки'],
      ]
        .map(([k, n]) => `<option value="${k}"${M.grid.type === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label>
      ${M.kind === 'dungeon' ? '' : `<label class="f">Фон<input type="color" data-mmm="bg" value="${M.bg}"></label>`}</div>
      <div class="row gap"><button type="button" class="btn sm" data-mmex="table">${icon('u-table')}На стол</button><button type="button" class="btn ghost sm" data-mmex="png">PNG</button><button type="button" class="btn ghost sm" data-mmex="svg">SVG</button></div></div>
      <div class="mm-blk"><div class="row between"><h4>Слои</h4><button type="button" class="x" data-mmladd="1" title="Новый слой">${icon('plus')}</button></div>
      <ul class="mm-layers">${[...M.layers]
        .reverse()
        .map(
          L => `<li class="${L.id === M.active ? 'on' : ''}" data-mml="${L.id}"><button type="button" class="x" data-mmlvis="${L.id}" title="${L.visible === false ? 'Показать' : 'Скрыть'}">${icon(L.visible === false ? 'close' : 'vision')}</button>\
<button type="button" class="mm-ln" data-mmlact="${L.id}" title="Сделать текущим; двойной щелчок — переименовать">${esc(L.name)}<small>${L.items.length + (L.cells || []).length + Object.keys(L.mat || {}).length + Object.keys(L.elev || {}).length ? ` · ${L.items.length}${(L.cells || []).length || Object.keys(L.mat || {}).length || Object.keys(L.elev || {}).length ? ' + участки' : ''}` : ''}</small></button>\
<button type="button" class="x" data-mmlup="${L.id}" title="Выше">▲</button><button type="button" class="x" data-mmldn="${L.id}" title="Ниже">▼</button><button type="button" class="x" data-mmllock="${L.id}" title="${L.locked ? 'Открыть для правки' : 'Закрыть от правки'}">${L.locked ? '🔒' : '·'}</button><button type="button" class="x" data-mmldel="${L.id}" title="Удалить слой">${icon('delete')}</button></li>`
        )
        .join('')}</ul></div>
      ${
        it
          ? `<div class="mm-blk"><h4>Выбрано: ${esc(itemName(it))}</h4>${props(it)}<div class="row gap"><button type="button" class="btn ghost sm" data-mmdup="1">Копия</button><button type="button" class="btn ghost sm" data-mmup="1">Выше</button><button type="button" class="btn ghost sm" data-mmdn="1">Ниже</button><button type="button" class="btn danger sm" data-mmdelit="1">Убрать</button></div></div>`
          : ''
      }
      <div class="mm-blk"><h4>Значки</h4>${cats
        .map(
          c =>
            `<div class="mm-sprh muted small">${c}</div><div class="mm-sprs">${Object.entries(SPR)
              .filter(([, v]) => v[1] === c)
              .map(
                ([k, v]) =>
                  `<button type="button" class="mm-spr${opt.sprite === k && tool === 'sprite' ? ' on' : ''}" data-mmspr="${k}" title="${v[0]}"><svg viewBox="0 0 100 100" style="color:#1d2c33;--mm2:#a9c0c9">${v[2]}</svg></button>`
              )
              .join('')}</div>`
        )
        .join('')}</div>`;
  }
  function itemName(it) {
    if (it.t === 'area') return (AREAS[it.kind] || {}).name || 'Область';
    if (it.t === 'line') return (LINES[it.kind] || {}).name || 'Линия';
    if (it.t === 'sprite') return (SPR[it.s] || [])[0] || 'Значок';
    if (it.t === 'label') return 'Подпись';
    if (it.t === 'door') return 'Дверь';
    return it.t;
  }
  function props(it) {
    const f = (k, l, v, type = 'number', ex = '') =>
      `<label class="f">${l}<input type="${type}" data-mmp="${k}" value="${esc(v ?? '')}"${ex}></label>`;
    if (it.t === 'area')
      return `<label class="f">Вид<select data-mmp="kind">${Object.entries(AREAS)
        .map(([k, v]) => `<option value="${k}"${it.kind === k ? ' selected' : ''}>${v.name}</option>`)
        .join(
          ''
        )}</select></label>${f('fill', 'Свой цвет заливки', it.fill || (AREAS[it.kind] || AREAS.land).fill, 'color')}${f('elev', 'Высота (тень), 0–5', it.elev || 0, 'number', ' min="0" max="5" step="1"')}<label class="chk"><input type="checkbox" data-mmp="smooth"${it.smooth !== false ? ' checked' : ''}><span>Сглаживать</span></label>`;
    if (it.t === 'line')
      return `<label class="f">Вид<select data-mmp="kind">${Object.entries(LINES)
        .map(([k, v]) => `<option value="${k}"${it.kind === k ? ' selected' : ''}>${v.name}</option>`)
        .join(
          ''
        )}</select></label>${f('w', 'Ширина', it.w || Math.round((((LINES[it.kind] || LINES.road).w * M.cell) / 50) * 2) / 2, 'number', ' min="1" max="80" step="0.5"')}${f('color', 'Цвет', it.color || (LINES[it.kind] || LINES.road).color, 'color')}<label class="chk"><input type="checkbox" data-mmp="smooth"${it.smooth !== false ? ' checked' : ''}><span>Сглаживать</span></label>`;
    if (it.t === 'sprite')
      return `${f('size', 'Размер', it.size || 48, 'number', ' min="8" max="600" step="2"')}${f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="15"')}${f('color', 'Цвет линий', it.color || '#1d2c33', 'color')}${f('fill', 'Цвет заливки', it.fill || '#a9c0c9', 'color')}`;
    if (it.t === 'label')
      return `${f('text', 'Текст', it.text, 'text')}<label class="f">Вид<select data-mmp="kind">${Object.entries(LABELS)
        .map(([k, v]) => `<option value="${k}"${it.kind === k ? ' selected' : ''}>${v.name}</option>`)
        .join(
          ''
        )}</select></label>${f('size', 'Кегль', it.size || (LABELS[it.kind] || LABELS.place).size, 'number', ' min="6" max="300"')}${f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="5"')}${f('color', 'Цвет', it.color || (LABELS[it.kind] || LABELS.place).color, 'color')}`;
    return '';
  }
  function findItem(id) {
    for (const L of M.layers) {
      const it = L.items.find(x => x.id === id);
      if (it) return it;
    }
    return null;
  }
  const layerOf = id => M.layers.find(L => L.items.some(x => x.id === id));
  function selBox() {
    const g = $('.mm-selbox', root);
    if (!g) return;
    g.innerHTML = '';
    if (!sel) return;
    const el = svgEl().querySelector(`[data-id="${sel}"]`);
    if (!el || !el.getBBox) return;
    try {
      const b = el.getBBox(),
        p = 6 / view.s;
      g.innerHTML = `<rect x="${b.x - p}" y="${b.y - p}" width="${b.width + 2 * p}" height="${b.height + 2 * p}" fill="none" stroke="#34d6c8" stroke-width="${2 / view.s}" stroke-dasharray="${6 / view.s} ${4 / view.s}"/>`;
    } catch (e) {
      /* элемент вне экрана: рамки нет */
    }
  }
  // временный предмет (рисуется сейчас)
  function tmp() {
    const g = $('.mm-tmp', root);
    if (!g) return;
    if (!draft) return void (g.innerHTML = '');
    const w = 2 / view.s;
    if (draft.t === 'rect') {
      const [x1, y1, x2, y2] = draft.r;
      g.innerHTML = `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" fill="${draft.erase ? '#ef4a5f' : '#34d6c8'}" fill-opacity=".18" stroke="${draft.erase ? '#ef4a5f' : '#34d6c8'}" stroke-width="${w}"/>`;
      return;
    }
    const P = draft.hover ? [...draft.pts, draft.hover] : draft.pts;
    if (!P.length) return void (g.innerHTML = '');
    g.innerHTML =
      itemSVG({ ...draft, pts: P, id: 'tmp' }, M, false) +
      `<path d="${polyD(P, false)}" fill="none" stroke="#34d6c8" stroke-width="${w}" stroke-dasharray="${4 / view.s}"/>${P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${3 / view.s}" fill="#34d6c8"/>`).join('')}`;
  }

  // ---------- мышь и клавиатура ----------
  let drag = null;
  function toMap(e) {
    const s = svgEl(),
      r = s.getBoundingClientRect();
    return [view.x + (e.clientX - r.left) / view.s, view.y + (e.clientY - r.top) / view.s];
  }
  function canEdit() {
    const L = layer();
    if (L && L.locked) {
      toast(`Слой «${L.name}» закрыт от правки`, 'bad');
      return false;
    }
    // в скрытый слой не рисуем: нарисованное не было бы видно
    if (L && L.visible === false) {
      toast(`Слой «${L.name}» скрыт: покажи его или выбери другой`, 'bad');
      return false;
    }
    return !!L;
  }
  function addItem(it) {
    if (!canEdit()) return null;
    snapshot();
    it.id = uid();
    layer().items.push(it);
    persist();
    return it;
  }
  function finishDraft() {
    if (!draft) return;
    const d = draft;
    draft = null;
    const pts = d.free ? simplify(d.pts, 2.5 / view.s + 1) : d.pts;
    if (d.t === 'area' && pts.length >= 3) addItem({ t: 'area', kind: d.kind, pts, smooth: d.smooth });
    if (d.t === 'line' && pts.length >= 2) addItem({ t: 'line', kind: d.kind, pts, smooth: d.smooth });
    paint();
    side();
  }
  function bindStage(cv) {
    cv.oncontextmenu = e => e.preventDefault();
    cv.onwheel = e => {
      e.preventDefault();
      const [mx, my] = toMap(e),
        k = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      view.s = Math.max(0.05, Math.min(8, view.s * k));
      const s = svgEl(),
        r = s.getBoundingClientRect();
      view.x = mx - (e.clientX - r.left) / view.s;
      view.y = my - (e.clientY - r.top) / view.s;
      setView();
      selBox();
      tmp();
    };
    cv.onpointerdown = e => {
      const p = toMap(e);
      cv.setPointerCapture(e.pointerId);
      // сдвиг: инструмент «Сдвиг», средняя или правая кнопка, пробел
      if (tool === 'pan' || e.button === 1 || e.button === 2 || spaceDown) {
        drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
        return;
      }
      if (e.button !== 0) return;
      const hitId = ((e.target.closest && e.target.closest('[data-id]')) || {}).dataset?.id;
      if (tool === 'select') {
        sel = hitId || null;
        if (sel) {
          const L = layerOf(sel);
          if (L && L.locked) {
            sel = null;
            toast(`Слой «${L.name}» закрыт от правки`, 'bad');
          } else drag = { move: true, from: p, moved: false };
        }
        side();
        return selBox();
      }
      if (tool === 'erase') {
        if (!hitId) return;
        const L = layerOf(hitId);
        if (L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        snapshot();
        L.items = L.items.filter(x => x.id !== hitId);
        if (sel === hitId) sel = null;
        persist();
        paint();
        return side();
      }
      if (tool === 'area' || tool === 'line') {
        if (!canEdit()) return;
        if (!draft) draft = { t: tool, kind: tool === 'area' ? opt.area : opt.line, pts: [p], smooth: opt.smooth, free: false };
        else draft.pts.push(p);
        drag = { draw: true, from: p, n: draft.pts.length };
        return tmp();
      }
      if (tool === 'floor' || tool === 'height') {
        if (!canEdit()) return;
        const field = tool === 'floor' ? 'mat' : 'elev',
          val = e.altKey ? null : tool === 'floor' ? opt.mat : opt.elev;
        if (opt.pmode === 'brush') {
          snapshot();
          drag = { paint: true, field, val };
          paintAt(p, field, val);
          return paint();
        }
        const a = [snap(p[0]), snap(p[1])];
        draft = { t: 'rect', r: [...a, ...a], erase: e.altKey, field, val };
        drag = { room: true, field, val };
        return tmp();
      }
      if (tool === 'room') {
        if (!canEdit()) return;
        const a = [snap(p[0]), snap(p[1])];
        draft = { t: 'rect', r: [...a, ...a], erase: e.altKey };
        drag = { room: true };
        return tmp();
      }
      if (tool === 'brush') {
        if (!canEdit()) return;
        snapshot();
        drag = { brush: true, erase: e.altKey };
        brushAt(p, e.altKey);
        return paint();
      }
      if (tool === 'door') {
        if (!canEdit()) return;
        return toggleDoor(p);
      }
      if (tool === 'sprite') {
        if (!canEdit()) return;
        snapshot();
        placeSprite(p);
        drag = { scatter: true, last: p };
        persist();
        return paint();
      }
      if (tool === 'text') {
        if (!canEdit()) return;
        askText('Подпись', '').then(t => {
          if (!t) return;
          const it = addItem({ t: 'label', kind: opt.label, text: String(t), x: p[0], y: p[1] });
          if (it) sel = it.id;
          paint();
          side();
        });
      }
    };
    cv.onpointermove = e => {
      const p = toMap(e);
      if (drag && drag.pan) {
        view.x = drag.vx - (e.clientX - drag.sx) / view.s;
        view.y = drag.vy - (e.clientY - drag.sy) / view.s;
        setView();
        return;
      }
      if (drag && drag.move && sel) {
        const dx = p[0] - drag.from[0],
          dy = p[1] - drag.from[1];
        if (!dx && !dy) return;
        if (!drag.moved) snapshot();
        drag.from = p;
        drag.moved = true;
        moveItem(findItem(sel), dx, dy);
        paint();
        return;
      }
      if (drag && drag.draw && draft) {
        // ведение с зажатой кнопкой — рисование от руки
        const last = draft.pts[draft.pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 4 / view.s) {
          draft.free = true;
          draft.pts.push(p);
          tmp();
        }
        return;
      }
      if (drag && drag.room && draft) {
        draft.r[2] = snap(p[0]);
        draft.r[3] = snap(p[1]);
        return tmp();
      }
      if (drag && drag.paint) {
        paintAt(p, drag.field, drag.val);
        return paint();
      }
      if (drag && drag.brush) {
        brushAt(p, drag.erase);
        return paint();
      }
      if (drag && drag.scatter) {
        const gap = (opt.spriteSize * 0.9) / opt.scatter;
        if (Math.hypot(p[0] - drag.last[0], p[1] - drag.last[1]) > gap) {
          placeSprite(p, true);
          drag.last = p;
          paint();
        }
        return;
      }
      if (draft && (draft.t === 'area' || draft.t === 'line')) {
        draft.hover = p;
        tmp();
      }
    };
    cv.onpointerup = e => {
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.move) {
        if (d.moved) persist();
        side();
      }
      if (d.draw && draft && draft.free) finishDraft();
      if (d.room && draft) {
        const [x1, y1, x2, y2] = draft.r;
        draft = null;
        if (x1 !== x2 && y1 !== y2) {
          snapshot();
          if (d.field) paintMap(layer(), d.field, x1, y1, x2, y2, d.val);
          else paintCells(layer(), x1, y1, x2, y2, !d.erase && !e.altKey);
          persist();
        }
        paint();
        side();
      }
      if (d.brush || d.scatter || d.paint) {
        persist();
        side();
      }
    };
    cv.ondblclick = () => {
      if (draft && (draft.t === 'area' || draft.t === 'line')) {
        draft.pts.pop(); // второй щелчок двойного добавил лишнюю точку
        draft.hover = null;
        finishDraft();
      }
    };
  }
  let spaceDown = false;
  function onKey(e) {
    if (!root || !root.isConnected) return (document.removeEventListener('keydown', onKey), document.removeEventListener('keyup', onKeyUp));
    if (!M) return; // список карт: клавиши редактора не нужны, но обработчик остается
    if (e.target.closest && e.target.closest('input, textarea, select, .mdl')) return;
    if (e.key === ' ') {
      spaceDown = true;
      e.preventDefault(); // пробел — сдвиг карты, а не нажатие кнопки в фокусе и не прокрутка
    }
    if ((e.ctrlKey || e.metaKey) && /^[zя]$/i.test(e.key)) {
      e.preventDefault();
      return undoStep(!e.shiftKey);
    }
    if ((e.ctrlKey || e.metaKey) && /^[yн]$/i.test(e.key)) {
      e.preventDefault();
      return undoStep(false);
    }
    if (e.key === 'Enter' && draft) return finishDraft();
    if (e.key === 'Escape') {
      if (draft) {
        draft = null;
        return tmp();
      }
      sel = null;
      selBox();
      return side();
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
      const L = layerOf(sel);
      if (!L || L.locked) return;
      snapshot();
      L.items = L.items.filter(x => x.id !== sel);
      sel = null;
      persist();
      paint();
      return side();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(),
      ru = { м: 'v', р: 'h', ф: 'a', д: 'l', к: 'r', и: 'b', в: 'd', ы: 's', е: 't', у: 'e', а: 'f', п: 'g' },
      T = TOOLS.find(t => t[3].toLowerCase() === (ru[k] || k));
    if (T) {
      tool = T[0];
      layerFor(tool);
      draft = null;
      tmp();
      tools();
      side();
    }
  }
  const onKeyUp = e => {
    if (e.key === ' ') spaceDown = false;
  };
  function moveItem(it, dx, dy) {
    if (!it) return;
    if (it.pts) it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy]);
    else {
      it.x += dx;
      it.y += dy;
    }
  }
  function paintAt(p, field, val) {
    const r = (opt.brush * M.cell) / 2;
    paintMap(layer(), field, p[0] - r, p[1] - r, p[0] + r, p[1] + r, val);
  }
  function brushAt(p, erase) {
    const r = (opt.brush * M.cell) / 2;
    paintCells(layer(), p[0] - r, p[1] - r, p[0] + r, p[1] + r, !erase);
  }
  function placeSprite(p, jitter) {
    const z = opt.spriteSize * (jitter ? 0.8 + Math.random() * 0.4 : 1),
      j = jitter ? opt.spriteSize * 0.3 : 0;
    layer().items.push({
      id: uid(),
      t: 'sprite',
      s: opt.sprite,
      x: p[0] + (Math.random() - 0.5) * j,
      y: p[1] + (Math.random() - 0.5) * j,
      size: Math.round(z),
    });
  }
  // дверь — на ближайшем ребре клеточной сетки (по полной клетке), повторный щелчок убирает
  function toggleDoor(p) {
    if (!canEdit()) return;
    const s = step(),
      gx = Math.round(p[0] / s) * s,
      gy = Math.round(p[1] / s) * s,
      v = Math.abs(p[0] - gx) < Math.abs(p[1] - gy), // ближе к вертикальной линии — дверь в вертикальной стене
      x = v ? gx : Math.round(p[0] / s) * s,
      y = v ? Math.round(p[1] / s) * s : gy;
    snapshot();
    const L = layer(),
      had = L.items.find(d => d.t === 'door' && Math.abs(d.x - x) < 1 && Math.abs(d.y - y) < 1);
    if (had) L.items = L.items.filter(d => d !== had);
    else L.items.push({ id: uid(), t: 'door', x, y, v });
    persist();
    paint();
    side();
  }

  // ---------- нажатия и поля панелей ----------
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.mmt) {
      tool = ds.mmt;
      layerFor(tool);
      draft = null;
      tmp();
      tools();
      return side();
    }
    if (ds.mmundo) return undoStep(true);
    if (ds.mmredo) return undoStep(false);
    if (ds.mmfit) return (fit(), selBox());
    if (ds.mmback) {
      M = null;
      return list();
    }
    if (ds.mmspr) {
      opt.sprite = ds.mmspr;
      tool = 'sprite';
      layerFor(tool);
      tools();
      return side();
    }
    if (ds.mmlact) {
      if (M.active === ds.mmlact && e.detail === 2) {
        const L = M.layers.find(x => x.id === ds.mmlact),
          n = await askText('Название слоя', L.name);
        if (n) {
          L.name = String(n).trim() || L.name;
          persist();
        }
      }
      M.active = ds.mmlact;
      return side();
    }
    if (ds.mmlvis) {
      const L = M.layers.find(x => x.id === ds.mmlvis);
      L.visible = L.visible === false;
      persist();
      paint();
      return side();
    }
    if (ds.mmllock) {
      const L = M.layers.find(x => x.id === ds.mmllock);
      L.locked = !L.locked;
      persist();
      return side();
    }
    if (ds.mmlup || ds.mmldn) {
      const i = M.layers.findIndex(x => x.id === (ds.mmlup || ds.mmldn)),
        j = i + (ds.mmlup ? 1 : -1);
      if (j < 0 || j >= M.layers.length) return;
      snapshot();
      [M.layers[i], M.layers[j]] = [M.layers[j], M.layers[i]];
      persist();
      paint();
      return side();
    }
    if (ds.mmladd) {
      const n = await askText('Название слоя', 'Новый слой');
      if (!n) return;
      snapshot();
      const L = {
        id: uid(),
        name: String(n).trim() || 'Слой',
        visible: true,
        locked: false,
        opacity: 1,
        items: [],
        cells: [],
        mat: {},
        elev: {},
      };
      M.layers.push(L);
      M.active = L.id;
      persist();
      return side();
    }
    if (ds.mmldel) {
      if (M.layers.length < 2) return toast('Хотя бы один слой должен остаться', 'bad');
      const L = M.layers.find(x => x.id === ds.mmldel);
      if (
        (L.items.length || (L.cells || []).length || Object.keys(L.mat || {}).length || Object.keys(L.elev || {}).length) &&
        !confirm(`Удалить слой «${L.name}» вместе с содержимым?`)
      )
        return;
      snapshot();
      M.layers = M.layers.filter(x => x !== L);
      if (M.active === L.id) M.active = M.layers[M.layers.length - 1].id;
      persist();
      paint();
      return side();
    }
    const it = sel && findItem(sel);
    if (it && (ds.mmdelit || ds.mmdup || ds.mmup || ds.mmdn)) {
      const L = layerOf(sel);
      if (L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
      snapshot();
      if (ds.mmdelit) {
        L.items = L.items.filter(x => x !== it);
        sel = null;
      }
      if (ds.mmdup) {
        const c = JSON.parse(JSON.stringify(it));
        c.id = uid();
        moveItem(c, M.cell / 2, M.cell / 2);
        L.items.push(c);
        sel = c.id;
      }
      if (ds.mmup || ds.mmdn) {
        const i = L.items.indexOf(it),
          j = i + (ds.mmup ? 1 : -1);
        if (j >= 0 && j < L.items.length) [L.items[i], L.items[j]] = [L.items[j], L.items[i]];
      }
      persist();
      paint();
      return side();
    }
    if (ds.mmex) return exportMap(ds.mmex);
  }
  function onField(e) {
    const t = e.target,
      ds = t.dataset || {};
    if (ds.mmo) {
      const v = t.type === 'checkbox' ? t.checked : t.type === 'number' || t.type === 'range' ? Number(t.value) : t.value;
      if (ds.mmo === 'dstyle') {
        if (e.type !== 'change') return;
        snapshot();
        M.dstyle = v;
        persist();
        return paint();
      }
      opt[ds.mmo] = ds.mmo === 'elev' ? Number(v) : v;
      if (ds.mmo === 'pmode') tools();
      return;
    }
    if (ds.mmm) {
      if (e.type !== 'change' && ds.mmm !== 'name') return;
      if (ds.mmm === 'name') M.name = t.value;
      else {
        snapshot();
        if (ds.mmm === 'cw') M.w = Math.max(4, Math.min(400, Number(t.value) || 4)) * M.cell;
        if (ds.mmm === 'ch') M.h = Math.max(4, Math.min(400, Number(t.value) || 4)) * M.cell;
        if (ds.mmm === 'grid') {
          M.grid.type = t.value;
          M.grid.show = t.value !== 'none';
        }
        if (ds.mmm === 'bg') M.bg = t.value;
        paint();
      }
      return persist();
    }
    if (ds.mmp && sel) {
      const it = findItem(sel);
      if (!it) return;
      const LL = layerOf(sel);
      if (LL && LL.locked) return toast(`Слой «${LL.name}» закрыт от правки`, 'bad');
      if (e.type === 'change' || t.type === 'color' || t.type === 'text') {
        if (!t._snap) {
          snapshot();
          t._snap = true;
        }
        const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
        it[ds.mmp] = v;
        persist();
        paint();
        if (e.type === 'change' && t.tagName === 'SELECT') side();
      }
    }
  }

  // ---------- выгрузка ----------
  const fileName = ext => (M.name || 'Карта').replace(/[\\/:*?"<>|]+/g, '_') + '.' + ext;
  // картинка карты: SVG → холст → PNG. Шрифт подписей внутри картинки — системный (Roboto, если установлен)
  function toPng(scale, noGrid) {
    return new Promise((res, rej) => {
      const W = Math.round(M.w * scale),
        H = Math.round(M.h * scale),
        svg = svgOf(M, { w: W, h: H, noGrid }),
        img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        c.getContext('2d').drawImage(img, 0, 0, W, H);
        res(c.toDataURL('image/png'));
      };
      img.onerror = () => rej(new Error('не удалось собрать картинку карты'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  async function exportMap(kind) {
    try {
      return await exportNow(kind);
    } catch (e) {
      toast('Карта не сохранена: ' + (e.message || e), 'bad');
    }
  }
  async function exportNow(kind) {
    if (kind === 'svg') {
      const f = await api.saveText(fileName('svg'), '<?xml version="1.0" encoding="UTF-8"?>\n' + svgOf(M, { inkscape: true }));
      if (f) toast('SVG сохранен: слои откроются в Inkscape');
      return;
    }
    if (kind === 'png') {
      const scale = Math.min(2, 8000 / Math.max(M.w, M.h));
      const f = await api.saveDataUrl(fileName('png'), await toPng(scale));
      if (f) toast('PNG сохранен');
      return;
    }
    if (kind === 'table') return toTable();
  }
  // на стол: новая сцена с картинкой карты, сеткой по размеру клетки стола и стенами (стены подземелья, линии «Стена», двери)
  // отрезок стены без участков под дверями: дверь лежит на отрезке (близко к нему и вдоль него) — вырезается ее ширина
  function cutDoors(a, b, doors) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy);
    if (!len) return [];
    let parts = [[0, 1]];
    for (const d of doors) {
      const t = ((d.x - a[0]) * dx + (d.y - a[1]) * dy) / (len * len),
        dist = Math.abs((d.x - a[0]) * dy - (d.y - a[1]) * dx) / len,
        along = d.v ? Math.abs(dy) > Math.abs(dx) : Math.abs(dx) >= Math.abs(dy);
      if (!along || dist > M.cell * 0.3 || t < -0.5 || t > 1.5) continue;
      const h = M.cell / 2 / len,
        lo = t - h,
        hi = t + h;
      parts = parts.flatMap(([p, q]) =>
        hi <= p || lo >= q ? [[p, q]] : [lo > p ? [p, lo] : null, hi < q ? [hi, q] : null].filter(Boolean)
      );
    }
    return parts.filter(([p, q]) => (q - p) * len > 1).map(([p, q]) => [a[0] + dx * p, a[1] + dy * p, a[0] + dx * q, a[1] + dy * q]);
  }
  async function toTable() {
    try {
      return await toTableNow();
    } catch (e) {
      toast('Карта не перенесена на стол: ' + (e.message || e), 'bad');
    }
  }
  async function toTableNow() {
    const TCELL = 70,
      scale = Math.min(TCELL / M.cell, 8000 / Math.max(M.w, M.h)),
      png = await toPng(scale, true),
      S = (await Parts.load('table', 'scenes')) || { scenes: [], active: null },
      k = scale;
    const walls = [],
      // двери всех видимых слоев: разрывают и стены подземелья, и линии-стены
      doorsAll = M.layers.filter(L => L.visible !== false).flatMap(L => L.items.filter(x => x.t === 'door'));
    for (const L of M.layers) {
      if (L.visible === false) continue;
      if ((L.cells || []).length)
        for (const [x1, y1, x2, y2] of wallSegs(L, doorsAll)) walls.push({ x1: x1 * k, y1: y1 * k, x2: x2 * k, y2: y2 * k });
      for (const it of L.items) {
        if (it.t === 'door') {
          const h = (M.cell / 2) * k;
          walls.push(
            it.v
              ? { x1: it.x * k, y1: it.y * k - h, x2: it.x * k, y2: it.y * k + h, door: true }
              : { x1: it.x * k - h, y1: it.y * k, x2: it.x * k + h, y2: it.y * k, door: true }
          );
        }
        if (it.t === 'line' && (LINES[it.kind] || {}).wall) {
          const P = it.smooth !== false ? sample(it.pts, 4) : it.pts;
          for (let i = 1; i < P.length; i++)
            for (const [x1, y1, x2, y2] of cutDoors(P[i - 1], P[i], doorsAll))
              walls.push({ x1: x1 * k, y1: y1 * k, x2: x2 * k, y2: y2 * k });
        }
      }
    }
    const sc = {
      id: uid(),
      name: M.name,
      map: png,
      w: Math.round(M.w * k),
      h: Math.round(M.h * k),
      bg: '#0d1418',
      grid: {
        size: Math.round(M.cell * k),
        type: M.grid.type === 'none' ? 'none' : M.grid.type,
        color: '#9fe8e0',
        alpha: M.kind === 'dungeon' ? 0 : 0.18,
        unit: 1.5,
        unitName: 'м',
      },
      darkness: M.kind === 'dungeon' ? 0.85 : 0,
      fog: M.kind === 'dungeon' || M.kind === 'battle',
      walls,
      lights: [],
      drawings: [],
      tokens: [],
      combat: { on: false, round: 1, mode: 'pass', list: [], active: null },
      explored: null,
    };
    S.scenes.push(sc);
    S.active = sc.id;
    await Parts.save('table', 'scenes', S);
    toast(
      `На столе новая сцена «${sc.name}»${walls.length ? `: стен ${walls.filter(w => !w.door).length}, дверей ${walls.filter(w => w.door).length}` : ''}`
    );
    if (G$.go) G$.go('table');
  }

  function attachKeys() {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKeyUp);
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
  }
  return {
    open: async el => {
      attachKeys();
      return open(el);
    },
    svgOf,
    loops,
    wallSegs,
    newMap,
    _dbg: () => ({ M, store, view, tool, opt }),
  };
})();

export { Maps };
