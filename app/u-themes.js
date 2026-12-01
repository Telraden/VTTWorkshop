import { G$, reg } from './reg.js';
// Оформление: темы и цвета листа и интерфейса, шрифты
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Темы листа (дизайн-система, атрибут data-sheet)
const THEMES = [
  { id: 'sea-night', name: 'Морская ночь' },
  { id: 'silver', name: 'Серебро' },
  { id: 'crimson', name: 'Алый' },
  { id: 'depth', name: 'Глубина' },
  { id: 'light', name: 'Светлая' },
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
    name: 'АвПП: как в путеводителе',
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
    name: 'Воин: сталь',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0b1118',
      panel: '#121b26',
      'panel-2': '#1a2634',
      line: '#2a3a4d',
      frame: '#6f8aa8',
      title: '#c9d6e6',
      accent: '#8fb3d9',
      mana: '#5aa0e0',
    },
  },
  {
    id: 'p-paladin',
    name: 'Паладин: серебро и лазурь',
    group: 'Классы',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#0a121c',
      panel: '#101c2b',
      'panel-2': '#17283c',
      line: '#28405c',
      frame: '#9fc4e8',
      title: '#e3f0ff',
      accent: '#9fd3ff',
      mana: '#6bb6ff',
    },
  },
  {
    id: 'p-mage',
    name: 'Маг: аркана',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a0c1c',
      panel: '#11142b',
      'panel-2': '#191e3d',
      line: '#2b3263',
      frame: '#7f8cff',
      title: '#d9dcff',
      accent: '#8c9bff',
      mana: '#5f7bff',
    },
  },
  {
    id: 'p-priest',
    name: 'Жрец: лунный свет',
    group: 'Классы',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#0c1218',
      panel: '#131c25',
      'panel-2': '#1b2733',
      line: '#2e4052',
      frame: '#b9d3e6',
      title: '#eef6fc',
      accent: '#cfe8ff',
      mana: '#8cc8f5',
    },
  },
  {
    id: 'p-druid',
    name: 'Друид: лес',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#07130f',
      panel: '#0d1e18',
      'panel-2': '#132a22',
      line: '#1f4336',
      frame: '#4fbf95',
      title: '#d5f5e6',
      accent: '#3ddc97',
      mana: '#38bdf8',
    },
  },
  {
    id: 'p-hunter',
    name: 'Охотник: хвоя',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#081412',
      panel: '#0e1f1c',
      'panel-2': '#152c28',
      line: '#234740',
      frame: '#5cc9a7',
      title: '#d9f3ea',
      accent: '#5cc9a7',
      mana: '#49b6d6',
    },
  },
  {
    id: 'p-rogue',
    name: 'Разбойник: тень',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a0d12',
      panel: '#11161d',
      'panel-2': '#19202a',
      line: '#2a3441',
      frame: '#7f8ea3',
      title: '#d5dde8',
      accent: '#93a4bb',
      mana: '#6f9cc9',
    },
  },
  {
    id: 'p-shaman',
    name: 'Шаман: шторм',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#06121b',
      panel: '#0b1d2b',
      'panel-2': '#11293c',
      line: '#1d425d',
      frame: '#38bdf8',
      title: '#d6f1ff',
      accent: '#38bdf8',
      mana: '#2dd4bf',
    },
  },
  {
    id: 'p-warlock',
    name: 'Чернокнижник: скверна',
    group: 'Классы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0d0a1a',
      panel: '#151129',
      'panel-2': '#1e183a',
      line: '#33295e',
      frame: '#a98bff',
      title: '#e5dcff',
      accent: '#a98bff',
      mana: '#4ade80',
    },
  },
  {
    id: 'p-monk',
    name: 'Монах: нефрит',
    group: 'Классы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#061414',
      panel: '#0b2020',
      'panel-2': '#112d2d',
      line: '#1c4848',
      frame: '#2dd4bf',
      title: '#d3f7f1',
      accent: '#2dd4bf',
      mana: '#5eead4',
    },
  },
  {
    id: 'p-human',
    name: 'Люди: лазурь',
    group: 'Народы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#081320',
      panel: '#0e1e30',
      'panel-2': '#152a42',
      line: '#234263',
      frame: '#5aa9e6',
      title: '#dcecfb',
      accent: '#5aa9e6',
      mana: '#7cc4ff',
    },
  },
  {
    id: 'p-elf',
    name: 'Эльфы: лунное серебро',
    group: 'Народы',
    base: 'silver',
    preset: true,
    colors: {
      bg: '#0b0f1c',
      panel: '#12182b',
      'panel-2': '#1a223d',
      line: '#2c3861',
      frame: '#b3b9f5',
      title: '#ecedff',
      accent: '#b3b9f5',
      mana: '#8fd3ff',
    },
  },
  {
    id: 'p-dwarf',
    name: 'Дворфы: лед и сталь',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0b1216',
      panel: '#121d23',
      'panel-2': '#1a2931',
      line: '#2c434f',
      frame: '#8fb8c9',
      title: '#dcebf1',
      accent: '#8fd0e3',
      mana: '#63b3d1',
    },
  },
  {
    id: 'p-gnome',
    name: 'Гномы: бирюза',
    group: 'Народы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#06141a',
      panel: '#0b2029',
      'panel-2': '#112d39',
      line: '#1b4858',
      frame: '#22d3ee',
      title: '#d2f6fc',
      accent: '#22d3ee',
      mana: '#67e8f9',
    },
  },
  {
    id: 'p-orc',
    name: 'Орки: болотная зелень',
    group: 'Народы',
    base: 'depth',
    preset: true,
    colors: {
      bg: '#0a130d',
      panel: '#111f15',
      'panel-2': '#182b1e',
      line: '#27462f',
      frame: '#6fbf7f',
      title: '#dcf2e0',
      accent: '#6fbf7f',
      mana: '#4fb7a8',
    },
  },
  {
    id: 'p-undead',
    name: 'Нежить: могильный холод',
    group: 'Народы',
    base: 'sea-night',
    preset: true,
    colors: {
      bg: '#0a1012',
      panel: '#11191c',
      'panel-2': '#192428',
      line: '#2a3b40',
      frame: '#86a8a4',
      title: '#d8e6e3',
      accent: '#9fd1c7',
      mana: '#7aa7c7',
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
// меню раскрасок листа: attr — data-атрибут выбора (theme-pick во «Экспорте», wtheme в мастере), del — крестик у своих тем
const sheetThemeMenu = (curId, attr, del = false) => {
  const btn = (t, on, pick = true) =>
    `<${pick ? 'button type="button"' : 'span'} class="theme${on ? ' on' : ''}"${pick ? ` data-${attr}="${t.id}"` : ''} data-sheet="${sheetTheme(t.id)}"${
      t.colors
        ? ` style="${Object.entries(t.colors)
            .filter(([k]) => SH_KEYS.some(x => x[0] === k))
            .map(([k, v]) => `--sh-${k}:${v}`)
            .join(';')}"`
        : ''
    }><span class="sw"></span>${String(t.name).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])}${
      pick && del && t.colors && !t.preset ? `<span class="x" data-utdel="${t.id}" title="Удалить тему">×</span>` : ''
    }</${pick ? 'button' : 'span'}>`;
  const L = allThemes(),
    cur = L.find(t => t.id === (curId || 'sea-night')) || L[0];
  return themeMenu(
    btn(cur, false, false),
    L.map(t => ({ group: themeGroup(t), html: btn(t, t.id === cur.id) })),
    'Тема листа'
  );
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
  return `<details class="thm-menu"><summary title="${title}: выбрать из списка">${cur}<span class="thm-caret" aria-hidden="true">▾</span></summary><div class="thm-pop">${G.map(
    ([g, L]) => `<div class="thm-g"><b>${g}</b><div class="themes">${L.join('')}</div></div>`
  ).join('')}</div></details>`;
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
].map(([id, name]) => ({ id, name, src: `assets/sheet-bg/${id}.webp`, group: id.startsWith('class-') ? 'Классы' : 'Народы' }));
const bgCss = v => {
  if (!v) return '';
  if (String(v).startsWith('g:')) return (BACKDROPS.find(x => 'g:' + x.id === v) || {}).css || '';
  return `url("${v}") center / cover no-repeat`;
};
// Фон листа: картинка персонажа под листом (затемнение 0…1), как подложка; блоки листа становятся полупрозрачными
function setBg(img, dim) {
  const b = document.body;
  if (!bgCss(img)) {
    b.classList.remove('has-bg');
    b.style.removeProperty('--sheet-bgimg');
    b.style.removeProperty('--sheet-bgdim');
    return;
  }
  b.classList.add('has-bg');
  b.style.setProperty('--sheet-bgimg', bgCss(img));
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
function applyColors(col) {
  const st = document.body.style;
  SH_KEYS.forEach(([k]) => st.removeProperty('--sh-' + k));
  st.removeProperty('--sh-on-accent');
  if (!col) return;
  for (const [k, v] of Object.entries(col)) if (v && SH_KEYS.some(x => x[0] === k)) st.setProperty('--sh-' + k, v);
  if (col.accent) st.setProperty('--sh-on-accent', lum(col.accent) > 0.35 ? '#061214' : '#ffffff');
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
  el.dataset.sheet = sheetTheme(id || 'sea-night');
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
function setTheme(id, colors) {
  if (id) document.body.dataset.sheet = sheetTheme(id);
  else {
    delete document.body.dataset.sheet;
    setBg(null);
  }
  const u = themeOf(id);
  applyColors(id ? (u || colors ? { ...(u ? u.colors : {}), ...(colors || {}) } : null) : null);
}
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
  // свой фон интерфейса: рисованная картина фона не ставится (она темная и спорила бы со своим цветом)
  document.documentElement.classList.toggle('ui-own-bg', !!(col && col.bg));
  if (!col) return;
  const set = (k, v) => v && st.setProperty('--c-' + k, v),
    c = { ...col };
  // свой фон: шапка, полоса вкладок и панели берут оттенок от него (если свои цвета панелей не заданы),
  // а текст остается читаемым — при слабом контрасте берется светлый или темный
  if (hexRgb(c.bg)) {
    const cs = getComputedStyle(document.documentElement),
      base = k => cs.getPropertyValue('--c-' + k).trim(),
      dk = lum(c.bg) < 0.3,
      to = dk ? '#ffffff' : '#000000',
      cr = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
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
  if (c.line) set('line-strong', mixHex(c.line, c.text || '#ffffff', 0.15));
  if (c['text-2'] && c.bg) set('text-3', mixHex(c['text-2'], c.bg, 0.4));
  if (c.turquoise) {
    set('turquoise-strong', mixHex(c.turquoise, '#ffffff', 0.25));
    set('turquoise-deep', mixHex(c.turquoise, '#000000', 0.45));
    set('turquoise-tint', tintHex(c.turquoise, 0.12));
    set('selection', tintHex(c.turquoise, 0.2));
    set('focus', mixHex(c.turquoise, '#ffffff', 0.45));
    set('on-accent', lum(c.turquoise) > 0.35 ? '#061214' : '#ffffff');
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
    name: 'Базовый (черно-белый)',
    dark: {
      bg: '#0e0e10',
      'panel-1': '#16161a',
      'panel-2': '#202024',
      line: '#3a3a40',
      text: '#f0f0f2',
      'text-2': '#a8a8ae',
      turquoise: '#e4e4e8',
      sea: '#9c9ca4',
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
    name: 'Черно-белый: сталь',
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
    name: 'Черно-белый: лед',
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
    name: 'Черно-белый: лазурь',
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
    name: 'АвПП: как в путеводителе',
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
  fav: { name: 'One of my favorites', dark: {}, light: {} },
};
const presetCols = k => (UI_PRESETS[k] || UI_PRESETS.base)[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'];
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
