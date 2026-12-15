import { G$, reg } from './reg.js';
import { PickWin } from './pick-win.js';
// Оформление: темы и цвета листа и интерфейса, шрифты
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Темы листа (дизайн-система, атрибут data-sheet)
const THEMES = [
  { id: 'sea-night', name: 'Морская ночь' },
  { id: 'silver', name: 'Серебро' },
  { id: 'crimson', name: 'Алый' },
  { id: 'depth', name: 'Глубина' },
  { id: 'light', name: 'Светлая' },
  // «Дневник» (решение автора 12.12.2026): бумага, обложка и отделка из design/diary, стили — css/diary.css
  { id: 'diary-a', name: 'Дневник: пергамент и бронза' },
  { id: 'diary-b', name: 'Дневник: ледяной фолиант' },
  { id: 'diary-c', name: 'Дневник: походный' },
  { id: 'auto', name: 'Как приложение' },
];
// свои цвета листа: ключи совпадают с токенами --sh-*
const SH_KEYS = [
  ['bg', 'Фон'],
  ['panel', 'Блоки'],
  ['panel-2', 'Поля и кнопки'],
  ['line', 'Линии'],
  ['frame', 'Рамки'],
  ['text', 'Текст'],
  ['text-2', 'Подписи'],
  ['title', 'Заголовки'],
  ['accent', 'Акцент'],
  ['mana', 'Мана'],
  ['danger', 'Стресс и опасность'],
];
// Готовые схемы по классам и народам и сочетания цветов: устроены как свои темы (основа + цвета), но встроены и не удаляются.
// Схемы классов и народов — в холодной палитре; «Сочетания» (черный и золото, серебро и золото, черный и алый…) добавлены по просьбе пользователя.
const PRESET_THEMES = [
  // схема путеводителя АвПП: темная, с золотом WoW
  {
    id: 'p-avpp',
    name: 'АвПП',
    hint: 'Почти черный фон, золотой акцент, как в путеводителе АвПП',
    group: 'Основные',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0a0b0f',
      panel: '#11141b',
      'panel-2': '#1d1a12',
      line: '#3a3426',
      frame: '#c9a227',
      text: '#e8e2d0',
      'text-2': '#a59f8c',
      title: '#ffd100',
      accent: '#ffd100',
      mana: '#3fc7eb',
      danger: '#b3261e',
    },
  },
  {
    id: 'p-warrior',
    name: 'Воин: бронза и сталь',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#181614',
      panel: '#2b251e',
      'panel-2': '#3b3126',
      line: '#5a4936',
      frame: '#8f9bab',
      title: '#f0e2cf',
      accent: '#C69B6D',
      mana: '#5aa0e0',
      danger: '#d6453d',
    },
  },
  {
    id: 'p-paladin',
    name: 'Паладин: розовый и золотой свет',
    group: 'Классы',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#1d141c',
      panel: '#35212d',
      'panel-2': '#482c3c',
      line: '#6f4258',
      frame: '#f1c75b',
      title: '#fff0c2',
      accent: '#F48CBA',
      mana: '#7fc4ff',
    },
  },
  {
    id: 'p-mage',
    name: 'Маг: синий и фиолетовый',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0f1322',
      panel: '#191e3a',
      'panel-2': '#21284e',
      line: '#323b76',
      frame: '#9b7bff',
      title: '#dbe6ff',
      accent: '#6d7cff',
      mana: '#3fc7eb',
    },
  },
  {
    id: 'p-priest',
    name: 'Жрец: белый и золотой',
    group: 'Классы',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#14161d',
      panel: '#232530',
      'panel-2': '#2f323f',
      line: '#474a5e',
      frame: '#f2d58b',
      title: '#ffffff',
      accent: '#F3F4FA',
      mana: '#b48cff',
    },
  },
  {
    id: 'p-druid',
    name: 'Друид: янтарь и листва',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#1e130a',
      panel: '#371f0a',
      'panel-2': '#4b280a',
      line: '#743b0a',
      frame: '#4fbf6a',
      title: '#ffe2c4',
      accent: '#FF7C0A',
      mana: '#7c9bff',
    },
  },
  {
    id: 'p-hunter',
    name: 'Охотник: хвоя',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#161b14',
      panel: '#262f1e',
      'panel-2': '#344027',
      line: '#4e6138',
      frame: '#a9824f',
      title: '#e4f2cc',
      accent: '#AAD372',
      mana: '#5cc9a7',
    },
  },
  {
    id: 'p-rogue',
    name: 'Разбойник: желтая тень',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#1a1b11',
      panel: '#2f2f18',
      'panel-2': '#403f1d',
      line: '#625f28',
      frame: '#7f8ea3',
      title: '#fffbc2',
      accent: '#FFF468',
      mana: '#8be04f',
      danger: '#e0453f',
    },
  },
  {
    id: 'p-shaman',
    name: 'Шаман: шторм и огонь',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a1522',
      panel: '#0f2339',
      'panel-2': '#142f4c',
      line: '#1c4672',
      frame: '#e0873a',
      title: '#d6e8ff',
      accent: '#3a96f5',
      mana: '#38bdf8',
      danger: '#e0453f',
    },
  },
  {
    id: 'p-warlock',
    name: 'Чернокнижник: скверна, пламя и пурпур',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#110e1e',
      panel: '#1d1532',
      'panel-2': '#261b42',
      line: '#392762',
      frame: '#9b6bd6',
      title: '#e5dcff',
      accent: '#7de04f',
      mana: '#a98bff',
      danger: '#e0453f',
    },
  },
  {
    id: 'p-spellbreaker',
    name: 'Разрушитель чар: багрянец и золото',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#180c0e',
      panel: '#2b1012',
      'panel-2': '#3b1415',
      line: '#5b1b1b',
      frame: '#9a7b3a',
      title: '#e9cf90',
      accent: '#e0453f',
      mana: '#e0b04a',
    },
  },
  {
    id: 'p-monk',
    name: 'Монах: нефрит',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#041c17',
      panel: '#043124',
      'panel-2': '#03422e',
      line: '#026443',
      frame: '#2dd4bf',
      title: '#d3f7f1',
      accent: '#2dd4bf',
      mana: '#5eead4',
    },
  },
  {
    id: 'p-human',
    name: 'Люди: синь Штормграда',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0b111d',
      panel: '#101b2f',
      'panel-2': '#15233e',
      line: '#1e335c',
      frame: '#d9b84a',
      title: '#e6efff',
      accent: '#4a6fe0',
      mana: '#6fb7ee',
    },
  },
  {
    id: 'p-dwarf',
    name: 'Дворфы: бронза и горн',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#17120e',
      panel: '#291d12',
      'panel-2': '#372515',
      line: '#54371c',
      frame: '#B87333',
      title: '#f6dcc0',
      accent: '#d9863a',
      mana: '#e8a85a',
      danger: '#e0453f',
    },
  },
  {
    id: 'p-nightelf',
    name: 'Ночные эльфы: лунный фиолет',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#12101e',
      panel: '#1f1932',
      'panel-2': '#2a2142',
      line: '#403062',
      frame: '#6f8fe0',
      title: '#e6dcff',
      accent: '#a37be8',
      mana: '#7ca6ff',
    },
  },
  {
    id: 'p-gnome',
    name: 'Гномы: розовая латунь',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#1a101a',
      panel: '#2f1929',
      'panel-2': '#402036',
      line: '#632e4f',
      frame: '#d95fa6',
      title: '#ffd9ee',
      accent: '#f0a030',
      mana: '#2fd0e0',
    },
  },
  {
    id: 'p-draenei',
    name: 'Дренеи: свет наару',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#101921',
      panel: '#1a2a38',
      'panel-2': '#23394a',
      line: '#34556f',
      frame: '#b48cff',
      title: '#e3f2ff',
      accent: '#7cc4f5',
      mana: '#b48cff',
    },
  },
  {
    id: 'p-elf',
    name: 'Высшие эльфы: лазурь и золото',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0c161f',
      panel: '#132533',
      'panel-2': '#183144',
      line: '#244966',
      frame: '#e0b84a',
      title: '#fff0c2',
      accent: '#3cc7e8',
      mana: '#4ac0e8',
    },
  },
  {
    id: 'p-orc',
    name: 'Орки: зелень Орды',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0c160e',
      panel: '#132512',
      'panel-2': '#193015',
      line: '#25481b',
      frame: '#aa6342',
      title: '#e0f2d0',
      accent: '#5fa83a',
      mana: '#d0702d',
      danger: '#d6453d',
    },
  },
  {
    id: 'p-undead',
    name: 'Отрекшиеся: пепел и яд',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#111119',
      panel: '#1d1b27',
      'panel-2': '#262333',
      line: '#39334b',
      frame: '#7fbf6a',
      title: '#e4dcf2',
      accent: '#8fa8b0',
      mana: '#7fd0a8',
    },
  },
  {
    id: 'p-tauren',
    name: 'Таурены: охра Мулгора',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#14100e',
      panel: '#231911',
      'panel-2': '#302114',
      line: '#49301a',
      frame: '#d9b86a',
      title: '#f0dcc0',
      accent: '#c8563a',
      mana: '#7ac07a',
    },
  },
  {
    id: 'p-troll',
    name: 'Тролли: бирюза и вуду',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#091718',
      panel: '#0d2626',
      'panel-2': '#103332',
      line: '#164c4a',
      frame: '#d6453d',
      title: '#d2f6f2',
      accent: '#2aa0b0',
      mana: '#e0a040',
    },
  },
  {
    id: 'p-bloodelf',
    name: 'Эльфы крови: багрянец и золото',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#180c0e',
      panel: '#2b1012',
      'panel-2': '#3b1415',
      line: '#5b1b1b',
      frame: '#f0d060',
      title: '#ffe2a8',
      accent: '#d6306a',
      mana: '#7de04f',
    },
  },
  {
    id: 'p-goblin',
    name: 'Гоблины: яд и золото',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#121a0f',
      panel: '#1f2d14',
      'panel-2': '#2a3c18',
      line: '#405b1f',
      frame: '#e0b030',
      title: '#f1f7c8',
      accent: '#c8e03a',
      mana: '#f08a2a',
    },
  },
  {
    id: 'p-halfelf',
    name: 'Полуэльфы: янтарь и лазурь',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#1c1814',
      panel: '#32291d',
      'panel-2': '#453725',
      line: '#6a5335',
      frame: '#e8b26a',
      title: '#fbe9cf',
      accent: '#6cc4a8',
      mana: '#7ccfe0',
    },
  },
  {
    id: 'p-dragon',
    name: 'Юные драконы: изумруд и золото',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0b1c17',
      panel: '#113024',
      'panel-2': '#15412f',
      line: '#1f6345',
      frame: '#e0b84a',
      title: '#d9f7e8',
      accent: '#3fd68f',
      mana: '#e0b84a',
    },
  },
  {
    id: 'p-black-gold',
    name: 'Черный и золото',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a0a0b',
      panel: '#131315',
      'panel-2': '#1c1c20',
      line: '#34301f',
      frame: '#c9a646',
      title: '#f3e2a6',
      accent: '#d4af37',
      mana: '#5aa0e0',
    },
  },
  {
    id: 'p-silver-gold',
    name: 'Серебро и золото',
    group: 'Сочетания',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#101216',
      panel: '#191c22',
      'panel-2': '#23272f',
      line: '#4a4a44',
      frame: '#c8ccd4',
      title: '#f5e9bf',
      accent: '#d9b84a',
      mana: '#8cc8f5',
    },
  },
  {
    id: 'p-black-red',
    name: 'Черный и алый',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0b0909',
      panel: '#151011',
      'panel-2': '#1f1618',
      line: '#3d2024',
      frame: '#c0303a',
      title: '#f1c9cc',
      accent: '#e23b47',
      mana: '#6f9cc9',
    },
  },
  {
    id: 'p-black-silver',
    name: 'Черный и серебро',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a0b0c',
      panel: '#121416',
      'panel-2': '#1b1e21',
      line: '#33383d',
      frame: '#b9c0c8',
      title: '#eef1f4',
      accent: '#c7ced6',
      mana: '#7cc4ff',
    },
  },
  {
    id: 'p-black-emerald',
    name: 'Черный и изумруд',
    group: 'Сочетания',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#080b0a',
      panel: '#0f1513',
      'panel-2': '#161f1c',
      line: '#1f3a31',
      frame: '#2fb382',
      title: '#cdeedd',
      accent: '#34d399',
      mana: '#38bdf8',
    },
  },
  {
    id: 'p-black-purple',
    name: 'Черный и пурпур',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0b090d',
      panel: '#141017',
      'panel-2': '#1d1722',
      line: '#34264a',
      frame: '#9b6bd6',
      title: '#e6d8fa',
      accent: '#a970ff',
      mana: '#6f9cc9',
    },
  },
  {
    id: 'p-blue-gold',
    name: 'Синий и золото',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#07101f',
      panel: '#0d1a30',
      'panel-2': '#142642',
      line: '#2a3f63',
      frame: '#c9a646',
      title: '#f3e2a6',
      accent: '#d4af37',
      mana: '#5aa9e6',
    },
  },
  {
    id: 'p-red-gold',
    name: 'Алый и золото',
    group: 'Сочетания',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#140809',
      panel: '#200d10',
      'panel-2': '#2d1317',
      line: '#4a2a22',
      frame: '#c9a646',
      title: '#f6dfa8',
      accent: '#d4af37',
      mana: '#6f9cc9',
    },
  },
];
let USER_THEMES = [];
// своя или готовая тема по id
const themeOf = id => USER_THEMES.find(t => t.id === id) || PRESET_THEMES.find(t => t.id === id);
// все темы для выбора: встроенные, готовые по классам и народам, свои
const allThemes = () => [...THEMES, ...PRESET_THEMES, ...USER_THEMES];
// группа раскраски листа для меню: основные, классы, народы, сочетания, свои
const themeGroup = t => (t.group ? t.group : t.colors && !t.preset ? 'Мои темы' : 'Основные');
// выбор раскраски листа: кнопка с текущей, по щелчку — окно выбора с превью (pick-win.js) по группам.
// attr — data-атрибут выбора (theme-pick во «Экспорте», wtheme в мастере), del — крестик у своих тем.
// Карточки — themeCard в цветах самой схемы (как в «Оформлении листа»); обработчики выбора у экранов прежние
const sheetThemeMenu = (curId, attr, del = false) => {
  const e = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const vars = t =>
    Object.fromEntries(
      Object.entries(t.colors || {})
        .filter(([k]) => SH_KEYS.some(x => x[0] === k))
        .map(([k, v]) => ['sh-' + k, v])
    );
  const L = allThemes(),
    cur = L.find(t => t.id === (curId || 'sea-night')) || L[0];
  const card = t =>
    themeCard({
      name: t.name,
      on: t.id === cur.id,
      attrs: `data-${attr}="${e(t.id)}" data-sheet="${e(sheetTheme(t.id))}"`,
      vars: vars(t),
      extra:
        del && t.colors && !t.preset
          ? `<span class="x" data-utdel="${e(t.id)}" data-tip="Удалить тему" aria-label="Удалить тему ${e(t.name)}">×</span>`
          : '',
    });
  const G = [];
  for (const t of L) {
    const g = themeGroup(t);
    let x = G.find(y => y.name === g);
    if (!x) G.push((x = { name: g, items: [] }));
    x.items.push(card(t));
  }
  const st = Object.entries(vars(cur))
    .map(([k, v]) => `--${k}:${String(v).replace(/[<>"&;]/g, '')}`)
    .join(';');
  return PickWin.html({
    title: 'Тема листа',
    cur: `<span class="pkw-cur" data-sheet="${e(sheetTheme(cur.id))}"${st ? ` style="${st}"` : ''}><span class="pkw-sw" aria-hidden="true"></span>${e(cur.name)}</span>`,
    groups: G,
  });
};
// меню раскрасок: кнопка с текущей (cur — готовая разметка кнопки), по щелчку — раскраски по группам.
// items — [{ group, html }] в нужном порядке; кнопки внутри несут свои data-атрибуты, обработчики прежние
const themeMenu = (cur, items, title = 'Раскраска') => {
  const G = [];
  for (const it of items) {
    let g = G.find(x => x[0] === it.group);
    if (!g) G.push((g = [it.group, []]));
    g[1].push(it.html);
  }
  return `<details class="thm-menu"><summary data-tip="${title}: выбрать из списка">${cur}<span class="thm-caret" aria-hidden="true">▾</span></summary><div class="thm-pop">${G.map(
    ([g, L]) => `<div class="thm-g"><b>${g}</b><div class="themes">${L.join('')}</div></div>`
  ).join('')}</div></details>`;
};
// карточка схемы с превью — общая для «Оформления листа» (side-panel.js) и раскраски интерфейса (settings.js): фон, блок
// с заголовком и двумя строками текста, кружок акцента — в цветах самой схемы. vars — { 'sh-bg': '#…', … } в style;
// attrs — data-атрибуты выбора (обработчики у вызывающих); extra — разметка после имени (крестик своей темы)
const themeCard = ({ name, on = false, attrs = '', vars = {}, extra = '' }) => {
  const st = Object.entries(vars)
    .filter(([, v]) => v)
    .map(([k, v]) => `--${k}:${String(v).replace(/[<>"&;]/g, '')}`)
    .join(';');
  return `<button type="button" class="chs-card${on ? ' on' : ''}" ${attrs} aria-pressed="${!!on}"${st ? ` style="${st}"` : ''}><span class="tp" aria-hidden="true"><span class="tp-b"><i class="tp-h"></i><i class="tp-t"></i><i class="tp-t s"></i></span><i class="tp-a"></i></span><span class="tn">${String(
    name
  ).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])}</span>${extra}</button>`;
};
// Готовые фоны листа: рисуются градиентами, картинок не требуют. Значение фона персонажа — «g:<id>» или своя картинка.
const BACKDROPS = [
  {
    id: 'deep',
    name: 'Глубина',
    css: 'radial-gradient(120% 90% at 15% 10%, #12506b 0%, transparent 55%), radial-gradient(90% 80% at 90% 85%, #0e3a5c 0%, transparent 60%), linear-gradient(160deg, #04121c, #071a2a 60%, #03090f)',
  },
  {
    id: 'aurora',
    name: 'Сияние',
    css: 'radial-gradient(70% 50% at 20% 0%, rgba(45,212,191,.55) 0%, transparent 70%), radial-gradient(60% 45% at 75% 5%, rgba(99,102,241,.5) 0%, transparent 70%), linear-gradient(180deg, #05101a, #06141f 55%, #02070c)',
  },
  {
    id: 'arcane',
    name: 'Аркана',
    css: 'radial-gradient(80% 70% at 85% 15%, rgba(124,108,255,.55) 0%, transparent 60%), radial-gradient(70% 60% at 10% 90%, rgba(56,189,248,.35) 0%, transparent 65%), linear-gradient(150deg, #0a0a1e, #10122e 60%, #05050f)',
  },
  {
    id: 'frost',
    name: 'Иней',
    css: 'radial-gradient(100% 80% at 50% 0%, rgba(207,232,255,.4) 0%, transparent 60%), linear-gradient(180deg, #0d1a26, #12283a 50%, #091521)',
  },
  {
    id: 'forest',
    name: 'Чаща',
    css: 'radial-gradient(90% 70% at 10% 20%, rgba(61,220,151,.38) 0%, transparent 60%), radial-gradient(70% 60% at 95% 80%, rgba(34,150,160,.4) 0%, transparent 65%), linear-gradient(170deg, #05130f, #0a211a 55%, #030a08)',
  },
  {
    id: 'storm',
    name: 'Шторм',
    css: 'linear-gradient(115deg, transparent 0 40%, rgba(56,189,248,.16) 40% 42%, transparent 42% 100%), radial-gradient(90% 70% at 70% 10%, rgba(71,117,163,.55) 0%, transparent 65%), linear-gradient(180deg, #0a121b, #101c2a 55%, #05090e)',
  },
  {
    id: 'void',
    name: 'Бездна',
    css: 'radial-gradient(60% 50% at 50% 45%, rgba(169,139,255,.3) 0%, transparent 70%), radial-gradient(120% 100% at 50% 50%, transparent 55%, #000 100%), linear-gradient(180deg, #07070f, #0b0b18)',
  },
  {
    id: 'tide',
    name: 'Прилив',
    css: 'repeating-linear-gradient(175deg, rgba(34,211,238,.07) 0 2px, transparent 2px 46px), radial-gradient(100% 70% at 30% 100%, rgba(34,211,238,.4) 0%, transparent 60%), linear-gradient(180deg, #04131a, #072330 60%, #041118)',
  },
];
// Рисованные фоны листа (assets/sheet-bg): по классам и народам АвПП, но выбрать можно любому персонажу любой системы
const SHEET_ART = [
  ['class-warrior', 'Воин'],
  ['class-paladin', 'Паладин'],
  ['class-hunter', 'Охотник'],
  ['class-rogue', 'Разбойник'],
  ['class-priest', 'Жрец'],
  ['class-shaman', 'Шаман'],
  ['class-mage', 'Маг'],
  ['class-warlock', 'Чернокнижник'],
  ['class-druid', 'Друид'],
  ['class-spellbreaker', 'Разрушитель чар'],
  ['race-human', 'Человек'],
  ['race-dwarf', 'Дворф'],
  ['race-gnome', 'Гном'],
  ['race-night-elf', 'Ночной эльф'],
  ['race-high-elf', 'Высший эльф'],
  ['race-half-elf', 'Полуэльф'],
  ['race-draenei', 'Дреней'],
  ['race-orc', 'Орк'],
  ['race-troll', 'Тролль'],
  ['race-tauren', 'Таурен'],
  ['race-forsaken', 'Отрекшийся'],
  ['race-blood-elf', 'Эльф крови'],
  ['race-goblin', 'Гоблин'],
  ['race-young-dragon', 'Юный дракон'],
].map(([id, name]) => ({
  id,
  name,
  src: `assets/sheet-bg/${id}.webp`,
  thumb: `assets/sheet-bg/thumb/${id}.webp`,
  group: id.startsWith('class-') ? 'Классы' : 'Народы',
}));
const bgCss = v => {
  if (!v) return '';
  if (String(v).startsWith('g:')) return (BACKDROPS.find(x => 'g:' + x.id === v) || {}).css || '';
  return `url("${v}") center / cover no-repeat`;
};
// Фон листа: картинка персонажа под листом (затемнение 0…1), как подложка; блоки листа становятся полупрозрачными
// холодные варианты встроенных фонов (assets/sheet-bg/<имя>-cold.webp) — рисованные картинки во весь кадр: паладин и все народы.
// Холодные полосы девяти классов (836×188, растянутые до 2490×546, размытые, с черными полосами) убраны 11.12.2026 по решению
// автора: у этих классов «Холодная» палитра показывает оригинал, а автофон берет холодный фон народа
const BG_COLD = new Set([
  'class-paladin',
  ...[
    'human',
    'dwarf',
    'gnome',
    'night-elf',
    'high-elf',
    'half-elf',
    'draenei',
    'orc',
    'troll',
    'tauren',
    'forsaken',
    'blood-elf',
    'goblin',
    'young-dragon',
  ].map(x => 'race-' + x),
]);
// путь холодного варианта встроенного фона или '' (своя картинка, градиент, фон без холодного варианта)
const bgColdFile = src => {
  const m = /^assets\/sheet-bg\/([\w-]+)\.webp$/.exec(String(src || ''));
  return m && BG_COLD.has(m[1]) ? `assets/sheet-bg/${m[1]}-cold.webp` : '';
};
const bgPalFile = (src, pal) => (pal === 'cold' && bgColdFile(src)) || src;
function setBg(img, dim, pal) {
  const b = document.body;
  if (!bgCss(img)) {
    b.classList.remove('has-bg');
    b.style.removeProperty('--sheet-bgimg');
    b.style.removeProperty('--sheet-bgdim');
    return;
  }
  b.classList.add('has-bg');
  // палитра фона: 'cold' — наш холодный вариант картинки (файл *-cold.webp), иначе оригинал
  b.style.setProperty('--sheet-bgimg', bgCss(bgPalFile(img, pal)));
  b.style.setProperty('--sheet-bgdim', String(dim == null ? 0.4 : dim));
}
// картинка фона ужимается до 1920 px по длинной стороне: файл персонажа не разрастается
const shrinkImg = (src, max = 1920) =>
  new Promise(res => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height)),
        cv = document.createElement('canvas');
      cv.width = Math.round(im.width * k);
      cv.height = Math.round(im.height * k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      res(cv.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = () => res(src);
    im.src = src;
  });
const lum = hex => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const n = parseInt(m[1], 16),
    c = [n >> 16, (n >> 8) & 255, n & 255].map(v => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
// контраст двух цветов (#rrggbb) по WCAG
const cr = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
// цвет from, сдвинутый к to ровно настолько, чтобы контраст с каждым из фонов был не ниже need
function fitContrast(from, to, grounds, need) {
  if (!hexRgb(from)) return from;
  for (let k = 0; k <= 1.0001; k += 0.02) {
    const v = mixHex(from, to, Math.min(1, k));
    if (grounds.every(g => cr(v, g) >= need)) return v;
  }
  return to;
}
// надпись на кнопке цвета акцента: темная, белая или черная — какая контрастнее (0.043b; прежний порог яркости 0,35
// давал 4,3:1 на золоте); черная — только если заметно контрастнее темной
const onAccent = ac => ['#061214', '#ffffff', '#000000'].reduce((m, x) => (cr(x, ac) > cr(m, ac) + 0.3 ? x : m));
function applyColors(col) {
  const st = document.body.style;
  SH_KEYS.forEach(([k]) => st.removeProperty('--sh-' + k));
  st.removeProperty('--sh-on-accent');
  if (!col) return;
  for (const [k, v] of Object.entries(col)) if (v && SH_KEYS.some(x => x[0] === k)) st.setProperty('--sh-' + k, v);
  if (col.accent) st.setProperty('--sh-on-accent', onAccent(col.accent));
}
const OLD_THEME = { sea: 'sea-night', ash: 'sea-night', dwemer: 'depth', parchment: 'light', frost: 'silver' };
const sheetTheme = id => {
  if (id === 'auto') return document.documentElement.dataset.theme === 'light' ? 'light' : 'sea-night';
  const u = themeOf(id);
  if (u) return sheetTheme(u.base);
  return THEMES.some(t => t.id === id) ? id : OLD_THEME[id] || 'sea-night';
};
// значения цветов темы с учетом своих цветов (для палитры)
function shVars(id, colors) {
  const el = document.createElement('div');
  el.dataset.sheet = lookSheet(sheetTheme(id || 'sea-night'), id || 'sea-night', colors);
  el.style.display = 'none';
  const u = themeOf(id),
    col = { ...(u ? u.colors : {}), ...(colors || {}) };
  for (const [k, v] of Object.entries(col)) if (v) el.style.setProperty('--sh-' + k, v);
  document.body.appendChild(el);
  const cs = getComputedStyle(el),
    out = {};
  SH_KEYS.forEach(([k]) => (out[k] = cs.getPropertyValue('--sh-' + k).trim()));
  el.remove();
  return out;
}
// при виде «Дневник» лист с темой по умолчанию (Морская ночь или «Как приложение») и без своих цветов берет тот же вид
const skinSheet = (id, colors) => {
  const sk = document.documentElement.dataset.skin;
  return sk && (id === 'sea-night' || id === 'auto') && !(colors && Object.keys(colors).length) ? sk : id;
};
// Вид оформления «Кованый», «Тихий» или «Мягкий» с золотым акцентом (ui-look.js): лист с темой по умолчанию
// («Морская ночь» или «Как приложение») и без своих цветов — в тех же цветах, тема листа 'forged' или 'forged-light'
// (assets/tokens/sheet-themes.css). Тему, выбранную пользователем (c.themeSet), это не трогает; бирюзовый акцент,
// «Старый интерфейс», своя раскраска приложения и «Дневник» — прежняя «Морская ночь» (решение автора 14.12.2026).
const lookGold = () => {
  const b = document.body,
    h = document.documentElement;
  return (
    !!b &&
    /\blook-(forged|quiet|soft)\b/.test(b.className) &&
    !b.classList.contains('old-ui') &&
    !b.classList.contains('acc-teal') &&
    !h.classList.contains('ui-mine') &&
    !h.dataset.skin
  );
};
const ownTheme = id => {
  const c = G$.state && G$.state.char;
  return !!(c && c.themeSet && (c.theme || 'sea-night') === id);
};
// при светлой теме приложения — светлый вариант 'forged-light' («Как приложение» в светлой теме — тоже)
const lookSheet = (sh, id, colors) =>
  (sh === 'sea-night' || (sh === 'light' && id === 'auto')) &&
  (id === 'sea-night' || id === 'auto') &&
  !(colors && Object.keys(colors).length) &&
  !ownTheme(id) &&
  lookGold()
    ? document.documentElement.dataset.theme === 'light'
      ? 'forged-light'
      : 'forged'
    : sh;
let lastTheme = null;
function setTheme(id, colors) {
  lastTheme = [id, colors];
  if (id) id = skinSheet(id, colors);
  if (id) document.body.dataset.sheet = lookSheet(sheetTheme(id), id, colors);
  else {
    delete document.body.dataset.sheet;
    setBg(null);
  }
  const u = themeOf(id);
  applyColors(id ? (u || colors ? { ...(u ? u.colors : {}), ...(colors || {}) } : null) : null);
}
// вид оформления или акцент сменили — открытый лист берет новые цвета
if (typeof document !== 'undefined')
  document.addEventListener('ui-look', () => {
    if (lastTheme && document.body.dataset.sheet) setTheme(lastTheme[0], lastTheme[1]);
  });
// тема приложения: темная или светлая
function appTheme(t) {
  if (t) {
    try {
      localStorage.setItem('vtt:appTheme', t);
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  } else {
    try {
      t = localStorage.getItem('vtt:appTheme');
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  }
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
  // открытый лист с темой по умолчанию — сразу в цветах новой темы приложения (в том же кадре, без мигания)
  if (lastTheme && document.body && document.body.dataset.sheet) setTheme(lastTheme[0], lastTheme[1]);
}
appTheme();
// свои цвета интерфейса (поверх темной или светлой темы); производные оттенки считаются сами
// Шрифты приложения: интерфейс, заголовки и текст. По умолчанию везде Roboto (лежит в приложении, assets/fonts);
// свой выбор хранится на этом компьютере.
// Значение 'theme' — шрифты оформления (Inter, Cormorant Unicase, Alegreya). Листы персонажей берут эти шрифты, пока у персонажа не заданы свои.
const TNR = '"Times New Roman", Times, serif';
const ROBOTO = '"Roboto", "Segoe UI", sans-serif';
// force — шрифты приложения идут и поверх шрифтов оформления листов персонажей (боковое меню, заголовки, текст листа)
const UI_FONT_DEF = { ui: ROBOTO, head: ROBOTO, body: ROBOTO, force: true };
let cvFontCache = '';
function applyUiFonts(f) {
  const st = document.documentElement.style,
    v = { ...UI_FONT_DEF, ...(f || {}) };
  for (const [k, css] of [
    ['ui', '--font-ui'],
    ['head', '--font-display'],
    ['body', '--font-body'],
  ])
    if (v[k] === 'theme') st.removeProperty(css);
    else st.setProperty(css, v[k]);
  // свой шрифт выбран: новый вид (css/ux-look.css) не ставит шрифты своего вида
  let mine = false;
  try {
    mine = !!localStorage.getItem('vtt:uifont');
  } catch (e) {
    mine = false;
  }
  document.documentElement.classList.toggle('ui-fmine', mine);
  cvFontCache = '';
}
function uiFonts(f) {
  if (f !== undefined) {
    try {
      if (f) localStorage.setItem('vtt:uifont', JSON.stringify(f));
      else localStorage.removeItem('vtt:uifont');
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    applyUiFonts(f);
    return f;
  }
  try {
    return { ...UI_FONT_DEF, ...(JSON.parse(localStorage.getItem('vtt:uifont') || 'null') || {}) };
  } catch (e) {
    return { ...UI_FONT_DEF };
  }
}
applyUiFonts(uiFonts());
// шрифт для надписей на полотне (стол, карта связей, значки состояний) — тот же, что у интерфейса
const cvFont = () =>
  cvFontCache || (cvFontCache = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif');
// шрифты и кегли листа персонажа: c.font = { head, body, num, text (пт), hk (% заголовков), zoom (% всего листа) }
const SH_FONTS = [
  ['', 'Как в приложении'],
  ['"Roboto", "Segoe UI", sans-serif', 'Roboto'],
  ['"Alegreya", Georgia, serif', 'Alegreya'],
  ['"Philosopher", Georgia, serif', 'Philosopher'],
  ['"Cormorant Unicase", Georgia, serif', 'Cormorant Unicase'],
  ['"Ruslan Display", Georgia, serif', 'Ruslan Display'],
  ['"Inter", "Segoe UI", sans-serif', 'Inter'],
  ['"Times New Roman", Times, serif', 'Times New Roman'],
  ['Georgia, serif', 'Georgia'],
  ['"Palatino Linotype", "Book Antiqua", Palatino, serif', 'Palatino'],
  ['Garamond, serif', 'Garamond'],
  ['Cambria, Georgia, serif', 'Cambria'],
  ['Calibri, "Segoe UI", sans-serif', 'Calibri'],
  ['Arial, Helvetica, sans-serif', 'Arial'],
  ['"Segoe UI", system-ui, sans-serif', 'Segoe UI'],
  ['Verdana, sans-serif', 'Verdana'],
  ['"Trebuchet MS", sans-serif', 'Trebuchet MS'],
  ['Consolas, "Courier New", monospace', 'Consolas'],
];
// Шрифты, установленные в системе (api.fonts: реестр шрифтов Windows через главный процесс). Список читается один раз
// при запуске; до ответа в выборе только встроенные и обычные шрифты.
let SYS_FONTS = [];
const sysFontsReady = (async () => {
  try {
    if (typeof api !== 'undefined' && api.fonts) SYS_FONTS = (await api.fonts()) || [];
  } catch (e) {
    SYS_FONTS = [];
  }
  return SYS_FONTS;
})();
// все шрифты для выбора: [значение font-family, название]; без пункта «Как в приложении»
function fontChoices() {
  const have = new Set(SH_FONTS.map(x => x[1]));
  return [...SH_FONTS.slice(1), ...SYS_FONTS.filter(f => !have.has(f)).map(f => [`"${f.replace(/"/g, '')}", "Roboto", sans-serif`, f])];
}
const fontName = v => {
  const f = SH_FONTS.find(x => x[0] === v);
  return f
    ? f[1]
    : String(v || '')
        .split(',')[0]
        .replace(/"/g, '');
};
function applyFont(el, f, zoom = false) {
  if (!el) return;
  const st = el.style,
    set = (k, v) => (v ? st.setProperty(k, v) : st.removeProperty(k));
  f = f || {};
  // шрифт всего приложения поверх шрифтов листа: у листа остаются только кегли и масштаб
  if (uiFonts().force) f = { ...f, head: '', body: '', num: '' };
  set('--serif', f.head);
  set('--font-display', f.head);
  set('--body', f.body);
  set('--font-body', f.body);
  set('--font', f.num);
  set('--font-ui', f.num);
  set('--sh-fs-text', f.text ? ((Number(f.text) * 4) / 3).toFixed(2) + 'px' : '');
  set('--sh-hk', f.hk ? String(Number(f.hk) / 100) : '');
  st.zoom = zoom && f.zoom && Number(f.zoom) !== 100 ? String(Number(f.zoom) / 100) : '';
  el.classList.toggle('shfont', !!(f.head || f.body || f.num || f.text || f.hk));
}

const UI_KEYS = [
  ['bg', 'Фон'],
  ['panel-1', 'Панели'],
  ['panel-2', 'Поля и кнопки'],
  ['line', 'Линии'],
  ['text', 'Текст'],
  ['text-2', 'Подписи'],
  ['turquoise', 'Акцент'],
  ['sea', 'Второй акцент'],
  ['crimson', 'Опасность'],
  ['mana', 'Мана'],
  ['success', 'Успех'],
];
const hexRgb = h => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const rgbHex = a =>
  '#' +
  a
    .map(v =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');
const mixHex = (a, b, k) => {
  const x = hexRgb(a),
    y = hexRgb(b);
  return x && y ? rgbHex(x.map((v, i) => v + (y[i] - v) * k)) : a;
};
const tintHex = (a, al) => {
  const x = hexRgb(a);
  return x ? `rgba(${x.join(',')},${al})` : a;
};
function applyUiColors(col) {
  const st = document.documentElement.style,
    all = [
      'bg',
      'panel-1',
      'panel-2',
      'panel-3',
      'line',
      'line-strong',
      'text',
      'text-2',
      'text-3',
      'turquoise',
      'turquoise-strong',
      'turquoise-deep',
      'turquoise-tint',
      'sea',
      'sea-strong',
      'sea-tint',
      'crimson',
      'crimson-fill',
      'crimson-strong',
      'crimson-deep',
      'crimson-tint',
      'mana',
      'mana-tint',
      'success',
      'success-tint',
      'selection',
      'focus',
      'on-accent',
    ];
  all.forEach(k => st.removeProperty('--c-' + k));
  // своя раскраска выбрана (в том числе готовая): новый вид (css/ux-look.css) не ставит свою палитру по умолчанию
  document.documentElement.classList.toggle('ui-mine', !!uiColors());
  // свой фон интерфейса: рисованная картина фона не ставится (она темная и спорила бы со своим цветом)
  document.documentElement.classList.toggle('ui-own-bg', !!(col && col.bg));
  // вид оформления «Дневник» (css/diary.css); тот же ключ читает theme-boot.js до первой отрисовки
  const skin = col && /^diary-[abc]$/.test(col.skin || '') ? col.skin : '';
  if (skin) document.documentElement.dataset.skin = skin;
  else delete document.documentElement.dataset.skin;
  // своя раскраска или «Дневник» меняют тему листа по умолчанию (lookSheet) — открытый лист сразу перекрашивается
  if (lastTheme && document.body && document.body.dataset.sheet) setTheme(lastTheme[0], lastTheme[1]);
  if (!col) return;
  const set = (k, v) => v && st.setProperty('--c-' + k, v),
    c = { ...col };
  // свой фон: шапка, полоса вкладок и панели берут оттенок от него (если свои цвета панелей не заданы),
  // а текст остается читаемым — при слабом контрасте берется светлый или темный
  const cs = getComputedStyle(document.documentElement),
    base = k => cs.getPropertyValue('--c-' + k).trim();
  if (hexRgb(c.bg)) {
    const dk = lum(c.bg) < 0.3,
      to = dk ? '#ffffff' : '#000000';
    if (!c['panel-1']) c['panel-1'] = mixHex(c.bg, to, 0.05);
    if (!c['panel-2']) c['panel-2'] = mixHex(c.bg, to, 0.1);
    if (!c.line) c.line = mixHex(c.bg, to, 0.18);
    const t = c.text || base('text');
    if (!c.text && !(hexRgb(t) && cr(t, c.bg) >= 4.5)) c.text = dk ? '#e8f0f4' : '#0c1a22';
    const t2 = c['text-2'] || base('text-2');
    if (!c['text-2'] && !(hexRgb(t2) && cr(t2, c.bg) >= 3)) c['text-2'] = mixHex(c.text || t, c.bg, 0.3);
  }
  UI_KEYS.forEach(([k]) => set(k, c[k]));
  if (c['panel-2']) set('panel-3', mixHex(c['panel-2'], c.text || '#ffffff', 0.06));
  // 0.043b: приглушенный текст и сильные линии — не бледнее порога контраста с фоном и панелями (WCAG AA: текст 4,5:1,
  // рамки 3:1). Сначала прежняя смесь, при слабом контрасте она сдвигается к цвету текста
  const pick = k => (hexRgb(c[k]) ? c[k] : hexRgb(base(k)) ? base(k) : ''),
    grounds = ['bg', 'panel-1', 'panel-2'].map(pick).filter(Boolean),
    ink = pick('text') || '#ffffff';
  if (c.line) set('line-strong', fitContrast(mixHex(c.line, ink, 0.15), ink, grounds, 3));
  if (c['text-2'] && (c.bg || pick('bg'))) set('text-3', fitContrast(mixHex(c['text-2'], c.bg || pick('bg'), 0.4), ink, grounds, 4.5));
  if (c.turquoise) {
    set('turquoise-strong', mixHex(c.turquoise, '#ffffff', 0.25));
    set('turquoise-deep', mixHex(c.turquoise, '#000000', 0.45));
    set('turquoise-tint', tintHex(c.turquoise, 0.12));
    set('selection', tintHex(c.turquoise, 0.2));
    set('focus', mixHex(c.turquoise, '#ffffff', 0.45));
    set('on-accent', onAccent(c.turquoise));
  }
  if (c.sea) {
    set('sea-strong', mixHex(c.sea, '#ffffff', 0.2));
    set('sea-tint', tintHex(c.sea, 0.14));
  }
  if (c.crimson) {
    set('crimson-fill', mixHex(c.crimson, '#000000', 0.2));
    set('crimson-strong', mixHex(c.crimson, '#000000', 0.1));
    set('crimson-deep', mixHex(c.crimson, '#000000', 0.45));
    set('crimson-tint', tintHex(c.crimson, 0.14));
  }
  if (c.mana) set('mana-tint', tintHex(c.mana, 0.16));
  if (c.success) set('success-tint', tintHex(c.success, 0.13));
}
const uiKey = () => 'vtt:uiColors:' + (document.documentElement.dataset.theme || 'dark');
// готовые раскраски: «Базовый» — черно-белая (по умолчанию у всех, пока не выбрано другое), «One of my favorites» — прежняя
// бирюзовая (цвета style.css без замен). Опасность, мана и успех в обеих — свои (по ним читается смысл)
const UI_PRESETS = {
  base: {
    name: 'Черно-белая',
    hint: 'Темно-серый фон, белый акцент: спокойная основа по умолчанию',
    // темная основа с легким холодным (сине-сланцевым) оттенком вместо нейтрально-серой — решение автора 11.12.2026
    dark: {
      bg: '#0d1114',
      'panel-1': '#141a1f',
      'panel-2': '#1d252c',
      line: '#36424c',
      text: '#eef2f5',
      'text-2': '#a7b2bb',
      turquoise: '#e2e9ef',
      sea: '#98a6b2',
    },
    light: {
      bg: '#f3f3f4',
      'panel-1': '#ffffff',
      'panel-2': '#e9e9eb',
      line: '#cfcfd4',
      text: '#121214',
      'text-2': '#55555c',
      turquoise: '#2a2a2e',
      sea: '#66666e',
    },
  },
  steel: {
    name: 'Сталь',
    hint: 'Черный фон, серо-синий акцент',
    dark: {
      bg: '#0e0f11',
      'panel-1': '#16181b',
      'panel-2': '#202328',
      line: '#383d45',
      text: '#eef0f3',
      'text-2': '#a3a9b2',
      turquoise: '#b9c6d6',
      sea: '#7f8a99',
    },
    light: {
      bg: '#f2f3f5',
      'panel-1': '#ffffff',
      'panel-2': '#e7e9ed',
      line: '#cbd0d8',
      text: '#111317',
      'text-2': '#525862',
      turquoise: '#3d4b5e',
      sea: '#6b7686',
    },
  },
  ice: {
    name: 'Лед',
    hint: 'Черный фон, светло-голубой акцент',
    dark: {
      bg: '#0d0f11',
      'panel-1': '#15181b',
      'panel-2': '#1e2226',
      line: '#353c44',
      text: '#eef2f5',
      'text-2': '#a0aab3',
      turquoise: '#bfe3f2',
      sea: '#8fb4c4',
    },
    light: {
      bg: '#f2f4f5',
      'panel-1': '#ffffff',
      'panel-2': '#e6eaec',
      line: '#c9d1d6',
      text: '#101315',
      'text-2': '#4f5960',
      turquoise: '#2b6f8c',
      sea: '#5b8597',
    },
  },
  azure: {
    name: 'Лазурь',
    hint: 'Черный фон, ярко-синий акцент',
    dark: {
      bg: '#0e0e10',
      'panel-1': '#16161a',
      'panel-2': '#202024',
      line: '#3a3a40',
      text: '#f0f0f2',
      'text-2': '#a8a8ae',
      turquoise: '#8fc2ff',
      sea: '#9c9ca4',
    },
    light: {
      bg: '#f3f3f4',
      'panel-1': '#ffffff',
      'panel-2': '#e9e9eb',
      line: '#cfcfd4',
      text: '#121214',
      'text-2': '#55555c',
      turquoise: '#1f5fae',
      sea: '#66666e',
    },
  },
  avpp: {
    name: 'АвПП',
    hint: 'Почти черный фон, золотой акцент, как в путеводителе АвПП',
    dark: {
      bg: '#0a0b0f',
      'panel-1': '#11141b',
      'panel-2': '#1d1a12',
      line: '#3a3426',
      text: '#e8e2d0',
      'text-2': '#a59f8c',
      turquoise: '#ffd100',
      sea: '#c9a227',
    },
    light: {
      bg: '#f6f1e3',
      'panel-1': '#fffaf0',
      'panel-2': '#ece3cc',
      line: '#cdbf9c',
      text: '#1f1a10',
      'text-2': '#6b5f45',
      turquoise: '#9a7400',
      sea: '#7a5c12',
    },
  },
  // «Дневник» (решение автора 12.12.2026): три вида на выбор. skin — вид оформления (html[data-skin], css/diary.css):
  // бумага под блоками, обложка за ними в темной теме, уголки; листы персонажей с темой по умолчанию берут тот же вид
  'diary-a': {
    name: 'Пергамент и бронза',
    hint: 'Коричневый пергамент, бронзовый акцент, рисованные рамки дневника',
    dark: {
      skin: 'diary-a',
      bg: '#1b130c',
      'panel-1': '#261a10',
      'panel-2': '#322316',
      line: '#5e4426',
      text: '#f2e3c4',
      'text-2': '#c8ad82',
      turquoise: '#d8a24a',
      sea: '#b88442',
    },
    light: {
      skin: 'diary-a',
      bg: '#efd9ae',
      'panel-1': '#f6e6c6',
      'panel-2': '#e6cc9a',
      line: '#b08a55',
      text: '#2a1a0b',
      'text-2': '#5b4126',
      turquoise: '#7a2a16',
      sea: '#8a5a22',
    },
  },
  'diary-b': {
    name: 'Ледяной фолиант',
    hint: 'Темно-синий фон, бирюзовый акцент, рисованные рамки дневника',
    dark: {
      skin: 'diary-b',
      bg: '#0b1420',
      'panel-1': '#111d2c',
      'panel-2': '#182838',
      line: '#2f4a63',
      text: '#e4eef6',
      'text-2': '#a6bccf',
      turquoise: '#7fd6dc',
      sea: '#8fb4d8',
    },
    light: {
      skin: 'diary-b',
      bg: '#d3dee8',
      'panel-1': '#e3ebf2',
      'panel-2': '#c3d2de',
      line: '#8199ad',
      text: '#0d1d2e',
      'text-2': '#33495e',
      turquoise: '#12606e',
      sea: '#2e5679',
    },
  },
  'diary-c': {
    name: 'Походный дневник',
    hint: 'Серый холст, голубой акцент, рисованные рамки дневника',
    dark: {
      skin: 'diary-c',
      bg: '#16181a',
      'panel-1': '#1f2225',
      'panel-2': '#2a2e32',
      line: '#464b51',
      text: '#ecebe7',
      'text-2': '#b2b0aa',
      turquoise: '#a9c1da',
      sea: '#8f9aa6',
    },
    light: {
      skin: 'diary-c',
      bg: '#dcdad5',
      'panel-1': '#e8e6e1',
      'panel-2': '#cdcac3',
      line: '#8f8b82',
      text: '#1d1f22',
      'text-2': '#45484d',
      turquoise: '#2c4a6b',
      sea: '#565a60',
    },
  },
  fav: { name: 'Бирюзовая (прежняя)', hint: 'Прежние цвета приложения: сине-зеленый фон, бирюзовый акцент', dark: {}, light: {} },
};
const presetCols = k => (UI_PRESETS[k] || UI_PRESETS.base)[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'];
// цвета «One of my favorites» для превью: у нее своих цветов нет, это цвета assets/tokens/colors.css (и акцент светлой из style.css)
const UI_FAV_PREV = {
  dark: { bg: '#121b22', 'panel-1': '#18232b', line: '#2e3e49', text: '#e8eef2', 'text-2': '#b3c1c9', turquoise: '#3fbfb3' },
  light: { bg: '#ffffff', 'panel-1': '#f5f7f8', line: '#d3dbdf', text: '#0a0d0f', 'text-2': '#4b5a61', turquoise: '#09706a' },
};
// раскраска интерфейса → переменные карточки-превью (themeCard): чего нет в схеме, берется как у «One of my favorites»,
// панель от своего фона — тем же сдвигом, что в applyUiColors
const uiCardVars = (col, mode) => {
  const m = (mode || document.documentElement.dataset.theme) === 'light' ? 'light' : 'dark',
    c = { ...UI_FAV_PREV[m], ...(col || {}) };
  if (col && hexRgb(col.bg) && !col['panel-1']) c['panel-1'] = mixHex(col.bg, lum(col.bg) < 0.3 ? '#ffffff' : '#000000', 0.05);
  return {
    'sh-bg': c.bg,
    'sh-panel': c['panel-1'],
    'sh-line': c.line,
    'sh-frame': c.line,
    'sh-title': c.text,
    'sh-text': c.text,
    'sh-text-2': c['text-2'],
    'sh-accent': c.turquoise,
  };
};
// какая раскраска сейчас: без своих цветов — «Базовый», пустые свои — «One of my favorites», иначе — свои
const uiPreset = () => {
  const c = uiColors();
  if (!c) return 'base';
  if (!Object.keys(c).length) return 'fav';
  const same = (a, b) =>
    Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => String(a[k]).toLowerCase() === String(b[k]).toLowerCase());
  return Object.keys(UI_PRESETS).find(k => k !== 'fav' && k !== 'base' && same(c, presetCols(k))) || '';
};
// цвета, которые действуют: свои или «Базовый»
const uiEffective = () => uiColors() || presetCols('base');
function uiColors(col) {
  if (col !== undefined) {
    try {
      if (col) localStorage.setItem(uiKey(), JSON.stringify(col));
      else localStorage.removeItem(uiKey());
    } catch (e) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
    applyUiColors(col || presetCols('base'));
    return col;
  }
  try {
    return JSON.parse(localStorage.getItem(uiKey()) || 'null');
  } catch (e) {
    return null;
  }
}
applyUiColors(uiEffective());
function uiVars() {
  const cs = getComputedStyle(document.documentElement),
    o = {};
  UI_KEYS.forEach(([k]) => (o[k] = cs.getPropertyValue('--c-' + k).trim()));
  return o;
}
document.addEventListener('click', e => {
  if (e.target.closest('#appTheme')) {
    appTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    applyUiColors(uiEffective());
    if (typeof G$.render === 'function' && typeof G$.state !== 'undefined' && G$.state.view === 'char') G$.render();
  }
});
reg({ USER_THEMES: () => USER_THEMES }, { USER_THEMES: v => (USER_THEMES = v) });
export {
  sheetThemeMenu,
  themeGroup,
  themeMenu,
  themeCard,
  uiCardVars,
  bgColdFile,
  UI_PRESETS,
  uiPreset,
  uiEffective,
  presetCols,
  BACKDROPS,
  SHEET_ART,
  bgCss,
  OLD_THEME,
  PRESET_THEMES,
  allThemes,
  setBg,
  shrinkImg,
  themeOf,
  SH_FONTS,
  SH_KEYS,
  THEMES,
  TNR,
  UI_FONT_DEF,
  UI_KEYS,
  USER_THEMES,
  appTheme,
  applyColors,
  applyFont,
  applyUiColors,
  applyUiFonts,
  cvFont,
  cvFontCache,
  fontName,
  fontChoices,
  sysFontsReady,
  hexRgb,
  lum,
  mixHex,
  rgbHex,
  setTheme,
  shVars,
  sheetTheme,
  tintHex,
  uiColors,
  uiFonts,
  uiKey,
  uiVars,
};
