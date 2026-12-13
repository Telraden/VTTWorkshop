import { G$, reg } from './reg.js';
import { $, Parts, askText, esc, icon, toast, uid, askOk } from './util.js';
import { rnd, genDungeon, genCave, chambers, riverPath, hexAt, hexXY, hexLine, hexSteps, wobble } from './mapmaker-gen.js';
import { LEVELS, assignPurposes } from './mapmaker-levels.js';
import { furnishLevel, furnishOne, floorsOf } from './mapmaker-furnish.js';
import { genForest, genTown, ROOFS } from './mapmaker-outdoor.js';
import { MapNest } from './map-nest.js';
import { heightOf } from './map-3d-height.js';
import { fmtNum, scaleBarSVG, COMPASS, compassSVG, PAPER, printPlan, printHTML } from './mapmaker-scale.js';
// символы Картографа (тела SVG значков game-icons): app/assets/mapmaker/sprites.json — { id: [название, раздел, тело] },
// viewBox 0 0 100 100; собирает tools/icon-open.js. Без файла Картограф работает, но без встроенных символов
const SPR_P = 'assets/mapmaker/sprites.json';
const SPR_FILE = await (window.api && window.api.assetJson ? window.api.assetJson(SPR_P) : fetch(SPR_P).then(r => r.json())).catch(
  () => ({})
);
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
  // узоры полупрозрачные (темные и светлые штрихи): ложатся на любой цвет заливки
  const AREAS = {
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
  const SHAPES = {
    pts: 'Точки и от руки',
    rect: 'Прямоугольник',
    ellipse: 'Эллипс, круг',
    poly: 'Многоугольник',
    star: 'Звезда',
    blob: 'Остров, клякса',
    brush: 'Кистью',
  };
  // быстрые цвета: холодные и нейтральные (любой другой — через поле цвета)
  const SWATCH = [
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
  const LINES = {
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
  // стиль подземелья карты с ее своими цветами пола, стен и фона
  const dst = m => ({ ...DSTYLE[m.dstyle || 'paper'], ...(m.dcol || {}) });
  // цвета значков по умолчанию: в подземелье — цвета стиля
  // ассеты (app/assets-index.json, собирает tools/assets-import.py): группа → стиль → картинки
  const ASSET_DATA = new Map();
  let ASSETS = null;
  const AGROUP = {
    props: 'Мебель и обстановка',
    lights: 'Источники света',
    rubble: 'Обломки',
    vfx: 'Эффекты',
    kits: 'Наборы городов и мира',
  };
  const ASTYLE = {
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
  (api.assetJson ? api.assetJson('assets/assets-index.json') : fetch('assets/assets-index.json').then(r => r.json()))
    .then(j => (ASSETS = j || {}))
    .catch(() => (ASSETS = {}));
  // наборы (tools/kits-import.py): набор → ракурс → раздел; русские названия разделов и предметов — kits.json
  let KITS = {};
  (api.assetJson ? api.assetJson('assets/kits/kits.json') : fetch('assets/kits/kits.json').then(r => r.json()))
    .then(j => (KITS = j || {}))
    .catch(() => (KITS = {}));
  // текстуры для кисти «Пол» и узора областей (tools/textures-import.py): материалы, а не предметы
  const TEXREG = new Map();
  let TEXS = [];
  (api.assetJson ? api.assetJson('assets/textures.json') : fetch('assets/textures.json').then(r => r.json()))
    .then(j => {
      TEXS = Array.isArray(j) ? j : [];
      for (const t of TEXS) TEXREG.set(t.id, t);
    })
    .catch(() => (TEXS = []));
  const VIEWN = { iso: 'изометрия (3/4)', top: 'вид сверху' };
  // размер предмета при установке: своя цифра «клеток», иначе по самому предмету — как на столе (мебель, свет, обломки: по таблице
  // Props), у картинок наборов — по размеру картинки (около 72 пикселей на клетку), чтобы мебель не сжималась в одну клетку
  const ADIM = new Map();
  function loadDim(src) {
    if (!src || ADIM.has(src)) return;
    const im = new Image();
    im.onload = () => ADIM.set(src, [im.naturalWidth, im.naturalHeight]);
    im.src = 'assets/' + src;
  }
  // место предмета по таблице обстановки: [клеток по ширине, по высоте] или null
  const propAt = src => {
    const P = String(src).split('/'),
      n = P[P.length - 1].replace(/\.webp$/, '');
    return G$.Props && G$.Props.propOf
      ? G$.Props.propOf(P[0] === 'lights' ? 'light-' + n : P[0] === 'rubble' ? 'rubble' : P[0] === 'props' ? n : '')
      : null;
  };
  const assetAr = src => {
    const pr = propAt(src);
    return pr ? { pid: pr[0], ...(pr[2][0] !== pr[2][1] ? { ar: Math.round((pr[2][0] / pr[2][1]) * 1000) / 1000 } : {}) } : {};
  };
  // картинка предмета: размеры (для подбора по форме)
  const dimsOf = src =>
    ADIM.has(src)
      ? Promise.resolve(ADIM.get(src))
      : new Promise(ok => {
          const im = new Image();
          im.onload = () => {
            ADIM.set(src, [im.naturalWidth, im.naturalHeight]);
            ok(ADIM.get(src));
          };
          im.onerror = () => ok(null);
          im.src = 'assets/' + src;
        });
  // место предмета в клетках: по таблице обстановки (id предмета запоминается в pid), иначе по размеру картинки
  async function footOf(it) {
    const pr = (it.pid && G$.Props && G$.Props.propOf(it.pid)) || propAt(it.src);
    if (pr) return pr[2];
    const d = await dimsOf(it.src);
    return d ? [d[0] / 72, d[1] / 72] : [1, 1];
  }
  // тот же по смыслу предмет в другом ракурсе: вернуться к своему рисунку по pid (точно), иначе ближайший по форме и размеру
  // (названий у картинок наборов нет, поэтому «кровать → кровать» ищется по месту предмета: 1×2 клетки — вытянутая картинка и т. д.)
  async function nearestAlt(it, v) {
    const L = altList(it.src, v);
    if (!L.length) return null;
    if (v === 'art' && it.pid) {
      const hit = L.find(p => (propAt(p) || [])[0] === it.pid);
      if (hit) return { src: hit, exact: true };
    }
    const [fw, fh] = await footOf(it),
      C = L.slice(0, 120),
      sizes = await Promise.all(C.map(async p => (v === 'top' ? await dimsOf(p) : (propAt(p) || [])[2] && propAt(p)[2].map(x => x * 72))));
    let best = null,
      bs = Infinity;
    C.forEach((p, i) => {
      const d = sizes[i];
      if (!d) return;
      const w = d[0] / 72,
        h = d[1] / 72,
        sc = Math.abs(Math.log(w / h / (fw / fh))) + 0.25 * Math.abs(Math.log(Math.max(w, h) / Math.max(fw, fh)));
      if (sc < bs) [bs, best] = [sc, p];
    });
    return best ? { src: best, exact: false } : null;
  }
  function assetSize(src) {
    const c = Number(opt.assetCells);
    if (c > 0) return Math.round(M.cell * c);
    const pr = propAt(src);
    if (pr) return Math.round(Math.max(pr[2][0], pr[2][1]) * M.cell);
    const d = ADIM.get(src);
    if (d) return Math.round(M.cell * Math.min(8, Math.max(0.5, Math.max(d[0], d[1]) / 72)));
    return M.cell;
  }
  const assetName = src => {
    const P = String(src || '').split('/');
    if (P[0] === 'kits') {
      const K = KITS[P[1]] || {},
        sec = ((K.views || {})[P[2]] || {})[P[3]] || P[3];
      return ((K.items || {})[P.slice(1).join('/')] || sec) + ' · ' + (K.name || P[1]);
    }
    const n = P[P.length - 1].replace(/\.webp$/, ''),
      it = G$.Props && G$.Props.propOf ? G$.Props.propOf(P[0] === 'lights' ? 'light-' + n : n) : null;
    return (it ? it[1] : n) + (P.length > 2 ? ' · ' + (ASTYLE[P[1]] || P[1]) : '');
  };
  // Ракурс мебели, света и обломков, как на столе: «рисунок» (3/4) — картинки групп props, lights, rubble; «сверху» — картинки
  // наборов городов kits/<набор>/top/<раздел>. Набор по стилю предмета (как у обстановки на столе).
  const KIT_OF = {
    wood: 'humans',
    human: 'humans',
    orc: 'orcs',
    undead: 'undead',
    nelf: 'nelf',
    belf: 'belf',
    draenei: 'draenei',
    goblin: 'goblins',
    stone: 'dwarves',
    dwarf: 'dwarves',
  };
  const SECOF = { props: ['furniture'], lights: ['lights'] };
  // группы с картинками «рисунок»; у обломков своих видов сверху нет, переключатель ракурса им не показывается
  const ART_G = ['props', 'lights', 'rubble'];
  const GOFSEC = { furniture: 'props', lights: 'lights' };
  const kitName = k => (KITS[k] || {}).name || k;
  const viewOf = src => (/^kits\/[^/]+\/top\//.test(src) ? 'top' : 'art');
  const groupOf = src => {
    const P = String(src || '').split('/');
    return P[0] === 'kits' ? GOFSEC[P[3]] || '' : ART_G.includes(P[0]) ? P[0] : '';
  };
  const topKits = g =>
    [
      ...new Set(
        ((ASSETS || {}).kits || [])
          .filter(p => p.split('/')[2] === 'top' && (SECOF[g] || []).includes(p.split('/')[3]))
          .map(p => p.split('/')[1])
      ),
    ].sort((a, b) => kitName(a).localeCompare(kitName(b), 'ru'));
  const topList = (g, kit) =>
    ((ASSETS || {}).kits || []).filter(p => p.startsWith(`kits/${kit}/top/`) && (SECOF[g] || []).includes(p.split('/')[3]));
  // подходящие картинки в другом ракурсе: для «сверху» — набор по стилю предмета, для «рисунка» — стиль набора
  function altList(src, v) {
    const g = groupOf(src),
      P = String(src || '').split('/');
    if (!g) return [];
    if (v === 'top') {
      const kit = P[0] === 'kits' ? P[1] : KIT_OF[P[1]] || topKits(g)[0];
      return topList(g, kit);
    }
    const st = P[0] === 'kits' ? Object.keys(KIT_OF).find(k => KIT_OF[k] === P[1]) : P[1];
    const L = (ASSETS || {})[g] || [];
    return L.filter(p => g === 'rubble' || p.split('/')[1] === st);
  }
  const ARTV = { art: 'Рисунок (3/4)', top: 'Сверху' };
  const viewSeg = (cur, attr, title) =>
    `<div class="mm-seg" role="group" aria-label="Ракурс" title="${esc(title)}">${['art', 'top'].map(v => `<button type="button" class="${cur === v ? 'on' : ''}" ${attr}="${v}">${ARTV[v]}</button>`).join('')}</div>`;
  // группа «Наборы»: выбор набора, ракурса и раздела
  function kitsBlock() {
    const L = ASSETS.kits || [],
      part = (p, i) => p.split('/')[i],
      kits = [...new Set(L.map(p => part(p, 1)))].sort((a, b) =>
        String((KITS[a] || {}).name || a).localeCompare(String((KITS[b] || {}).name || b), 'ru')
      ),
      kit = kits.includes(opt.akit) ? opt.akit : kits[0] || '',
      inKit = L.filter(p => part(p, 1) === kit),
      views = [...new Set(inKit.map(p => part(p, 2)))],
      view = views.includes(opt.aview) ? opt.aview : views.includes('top') ? 'top' : views[0] || '',
      inView = inKit.filter(p => part(p, 2) === view),
      secs = [...new Set(inView.map(p => part(p, 3)))],
      SN = ((KITS[kit] || {}).views || {})[view] || {},
      secName = k => SN[k] || (k === 'misc' ? 'Прочее' : k),
      sec = secs.includes(opt.asec) ? opt.asec : secs.find(k => k !== 'misc') || secs[0] || '',
      shown = inView.filter(p => part(p, 3) === sec),
      sel = (ds, arr, cur, name, lab) =>
        `<select data-${ds}="1" aria-label="${lab}">${arr.map(k => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(name(k))}</option>`).join('')}</select>`;
    return `${sel('mmak', kits, kit, k => (KITS[k] || {}).name || k, 'Набор')}${views.length > 1 ? sel('mmav', views, view, k => VIEWN[k] || k, 'Ракурс') : ''}${sel(
      'mmasec',
      secs.sort((a, b) => (a === 'misc') - (b === 'misc') || secName(a).localeCompare(secName(b), 'ru')),
      sec,
      secName,
      'Раздел'
    )}</div><div class="mm-sprs mm-assets">${shown
      .map(
        p =>
          `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" title="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
      )
      .join('')}</div></div>`;
  }
  function assetsBlock() {
    if (!ASSETS) return '';
    const g = opt.agroup || 'props',
      L = ASSETS[g] || [],
      styles = [...new Set(L.map(p => (p.split('/').length > 2 ? p.split('/')[1] : '')))],
      st = styles.includes(opt.astyle) ? opt.astyle : styles[0] || '',
      shown = L.filter(p => (p.split('/').length > 2 ? p.split('/')[1] : '') === st);
    const gsel = `<div class="mm-blk"><h4>Ассеты</h4><div class="row gap wrap"><select data-mmag="1" aria-label="Группа">${Object.entries(
      AGROUP
    )
      .filter(([k]) => (ASSETS[k] || []).length)
      .map(([k, n]) => `<option value="${k}"${k === g ? ' selected' : ''}>${n}</option>`)
      .join('')}</select>`;
    if (g === 'kits') return gsel + kitsBlock();
    // мебель, свет и обломки: рисунок (3/4) или сверху (картинки наборов городов)
    if (SECOF[g] && opt.pview === 'top') {
      const kits = topKits(g),
        kit = kits.includes(opt.pkit)
          ? opt.pkit
          : KIT_OF[opt.astyle] && kits.includes(KIT_OF[opt.astyle])
            ? KIT_OF[opt.astyle]
            : kits[0] || '';
      return `${gsel}</div>${viewSeg('top', 'data-mmpv', 'Как предмет выглядит на карте: рисунок (3/4) или вид сверху')}<div class="row gap wrap"><select data-mmpk="1" aria-label="Набор">${kits.map(k => `<option value="${esc(k)}"${k === kit ? ' selected' : ''}>${esc(kitName(k))}</option>`).join('')}</select><label class="f small" title="Размер при установке, клеток">клеток<input type="number" min="0.25" max="20" step="0.25" data-mmac="1" value="${opt.assetCells || ''}" placeholder="авто" style="width:4.5rem"></label></div><div class="mm-sprs mm-assets">${topList(
        g,
        kit
      )
        .map(
          p =>
            `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" title="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
        )
        .join('')}</div></div>`;
    }
    return `${gsel}${g === 'rubble' ? '</div><p class="small muted">У обломков нет вида сверху: картинки одни для всех ракурсов.</p><div class="row gap wrap">' : ''}${SECOF[g] ? '</div>' + viewSeg('art', 'data-mmpv', 'Как предмет выглядит на карте: рисунок (3/4) или вид сверху') + '<div class="row gap wrap">' : ''}${
      styles.length > 1
        ? `<select data-mmas="1" aria-label="Стиль">${styles.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${esc(ASTYLE[k] || k)}</option>`).join('')}</select>`
        : ''
    }<label class="f small" title="Размер при установке, клеток">клеток<input type="number" min="0.25" max="20" step="0.25" data-mmac="1" value="${opt.assetCells || ''}" placeholder="авто" style="width:4rem"></label></div><div class="mm-sprs mm-assets">${shown
      .map(
        p =>
          `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" title="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
      )
      .join('')}</div></div>`;
  }
  const sprDef = m => (m.kind === 'dungeon' ? { color: dst(m).wall, fill: dst(m).floor } : { color: '#1d2c33', fill: '#a9c0c9' });
  // материал пола: встроенный или свой узор (u_…) с его фоном
  const matOf = id =>
    MATS[id] ||
    (lib().pat[id] && { name: lib().pat[id].name, fill: lib().pat[id].fill || '#a9bcc4', pat: id }) ||
    (TEXREG.has(id) && { name: TEXREG.get(id).name, fill: '#7f8f96', pat: id, tex: true });
  // уровни высоты: тень и обрыв растут с уровнем
  const ELEV = [1, 2, 3, 4, 5];
  // значки: viewBox 0 0 100 100, цвет — currentColor и вторая краска var(--mm2)
  const SPR = SPR_FILE;
  const LABELS = {
    title: { name: 'Название карты', size: 64, caps: true, ls: 8, color: '#e9f2f5', weight: 700 },
    region: { name: 'Область, страна', size: 34, caps: true, ls: 6, color: '#dbe9ee', weight: 600 },
    place: { name: 'Место', size: 20, color: '#eef5f7', weight: 500 },
    water: { name: 'Вода', size: 26, italic: true, ls: 3, color: '#aedbec', weight: 500 },
    note: { name: 'Подпись на плане', size: 16, color: '#16222a', weight: 600, light: true },
  };
  const TOOLS = [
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
      smode: 'scatter', // россыпь или цепочка вдоль линии
      srot: 0, // случайный поворот значка, ±градусов
      svar: 20, // разброс размера в россыпи, %
      brush: 1,
      mat: 'tile',
      elev: 1,
      pmode: 'rect',
      shape: 'pts', // форма области или линии: SHAPES
      sides: 6, // углов у многоугольника и лучей у звезды
      bshape: 'round', // кисть: круглая или квадратная
      abw: 2, // кисть области: ширина, клеток
      amode: 'join', // новая область той же местности: join — продолжает кусок, over — отдельно поверх
      rshape: 'rect', // комната: прямоугольная или круглая
      rrad: 0, // скругление углов прямоугольной комнаты, клеток
      deco: 'scale', // что ставит инструмент «Масштаб»: линейку или розу ветров одного из видов (COMPASS)
      decoCells: 5, // длина линейки масштаба, клеток
      decoK: 1, // крупность линейки: толщина и подписи
      decoSize: 3, // размер розы ветров, клеток
      // генератор подземелья (см. genDungeon, genCave); seed пустое — случайное
      gen: {
        kind: 'rooms',
        size: 'm',
        rooms: 'mid',
        rsize: 'normal',
        clen: 'normal',
        cw: 1,
        layout: 'branch',
        doors: 'mid',
        shapes: ['square', 'rough', 'round'],
        rough: 0,
        level: '', // тип уровня (LEVELS): настройки, назначение комнат, полы и свет
        hub: '', // центральный зал
        loops: '', // петли: пусто — по плану
        ruin: 0, // заброшенность 0–3
        light: '', // свет: пусто — по уровню
        furn: '',
        seed: '',
      },
      genOpen: false, // блок генератора в правой панели раскрыт
      col: {}, // выбранные цвета до нанесения: ключ «инструмент:вид» → { fill, stroke, color, w }
    },
    genLast = null, // { base } — снимок карты до последней генерации: «Еще раз» возвращается к нему
    clip = null, // скопированный предмет (Ctrl+C)
    boolOp = null, // { op: add|cut, id } — ждем щелчок по второй области
    hoverP = null, // точка под мышью: контур кисти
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
    asset: ['icons'],
    text: ['labels'],
    deco: ['labels', 'icons'],
    route: ['lines'],
    river: ['lines'],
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
  // записать отложенное сохранение сразу (уход к списку, другое окно)
  async function flush() {
    if (!store || !saveT) return;
    clearTimeout(saveT);
    saveT = null;
    if (M) M.updated = new Date().toISOString();
    await Parts.save('maps', 'maps', store).catch(() => {});
  }
  function persist() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      if (M) M.updated = new Date().toISOString();
      Parts.save('maps', 'maps', store).catch(e => toast('Карта не сохранилась: ' + (e.message || e), 'bad'));
    }, 400);
  }
  // снимок до изменения: отмена и повтор (Ctrl+Z, Ctrl+Y)
  function snapshot() {
    hist.push(JSON.stringify(M));
    if (hist.length > 60) hist.shift();
    redo = [];
    genLast = null; // после любой правки «Еще раз» уже не переделывает генерацию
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
    boolOp = null;
    lastFurn = null;
    genLast = null;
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
        tex: kind === 'world' || kind === 'region' ? 0.6 : 0, // фактура бумаги поверх карты (сила 0–1)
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
  // контрольные точки отрезка i → i+1: Catmull-Rom (как кубическая кривая) или рычаги узла.
  // hd — рычаги узлов { номер: [вход x, вход y, выход x, выход y] } относительно самого узла
  function ctrlOf(P, closed, i, hd) {
    const n = P.length,
      at = j => (closed ? P[(j + n) % n] : P[Math.max(0, Math.min(n - 1, j))]),
      p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2),
      h1 = hd && hd[closed ? (i + n) % n : i],
      h2 = hd && hd[closed ? (i + 1 + n) % n : i + 1];
    return [
      h1 ? [p1[0] + h1[2], p1[1] + h1[3]] : [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
      h2 ? [p2[0] + h2[0], p2[1] + h2[1]] : [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
    ];
  }
  // рычаги узла i, какие сейчас (свои или по сглаживанию): [вход, выход] относительно узла; у концов линии — один
  function handlesOf(P, closed, i, hd) {
    const n = P.length,
      q = P[i],
      out = closed || i < n - 1 ? ctrlOf(P, closed, i, hd)[0] : null,
      inn = closed || i > 0 ? ctrlOf(P, closed, i - 1, hd)[1] : null;
    return [inn && [inn[0] - q[0], inn[1] - q[1]], out && [out[0] - q[0], out[1] - q[1]]];
  }
  // сглаженный путь: Catmull-Rom → кубические кривые; с рычагами — по ним
  function smoothD(P, closed, hd) {
    if (P.length < 3) return P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
    const n = P.length;
    let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [c1, c2] = ctrlOf(P, closed, i, hd),
        p2 = P[(i + 1) % n];
      d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d + (closed ? ' Z' : '');
  }
  // точки кривой с рычагами (кубические кривые по ctrlOf); seg — номер отрезка каждой точки
  function sampleB(P, per = 8, closed, hd, seg) {
    const n = P.length,
      out = [];
    if (n < 2) return P.slice();
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [c1, c2] = ctrlOf(P, closed, i, hd),
        a = P[i],
        b = P[(i + 1) % n];
      for (let k = 0; k < per; k++) {
        const t = k / per,
          u = 1 - t;
        out.push([0, 1].map(j => u * u * u * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * b[j]));
        if (seg) seg.push(i);
      }
    }
    if (!closed) {
      out.push(P[n - 1]);
      if (seg) seg.push(n - 2);
    }
    return out;
  }
  // рычаги учитываются, пока у фигуры нет изрезанности (у нее точки другие)
  const hdOf = it => (!it.rough && it.hd && Object.keys(it.hd).length ? it.hd : null);
  // номера рычагов при вставке (by = 1) и удалении (by = −1) точки at
  const hdShift = (it, at, by) => {
    if (!it.hd) return;
    const o = {};
    for (const [k, v] of Object.entries(it.hd)) {
      const i = Number(k);
      if (by < 0 && i === at) continue;
      o[i >= at ? i + by : i] = v;
    }
    it.hd = o;
  };
  const polyD = (P, closed) => P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ') + (closed ? ' Z' : '');
  const pathD = (it, closed) => (it.smooth !== false ? smoothD(ptsOf(it, closed), closed, hdOf(it)) : polyD(ptsOf(it, closed), closed));
  // точки сглаженной линии (для реки с сужением и стен на столе); closed — с замыканием без излома
  function sample(P, per = 8, closed) {
    if (closed && P.length >= 3) {
      const n = P.length,
        S = sample([P[n - 1], ...P, P[0], P[1]], per);
      return S.slice(per, per * (n + 1) + 1);
    }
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
  function taperD(P, w, hd) {
    const S = hd ? sampleB(P, 8, false, hd) : sample(P),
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
  // обстановка комнаты по теме (по мотивам Dungeon Alchemist, без генеративного ИИ — простые правила):
  // где ставить: wall — у стен, corner — в углы, inner — внутри с плотностью, rows — рядами через клетку,
  // center — один предмет в середине, head — один у дальней стены
  const ROOM_THEMES = {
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
  // расставить значки в прямоугольнике комнаты; возвращает id группы (для «Перегенерировать»; у генератора — свой)
  function furnish(x1, y1, x2, y2, theme, seed, round, gid = 'f' + uid()) {
    const T = ROOM_THEMES[theme];
    if (!T) return null;
    const c = M.cell,
      ax = Math.min(x1, x2),
      ay = Math.min(y1, y2),
      cols = Math.max(1, Math.round(Math.abs(x2 - x1) / c)),
      rows = Math.max(1, Math.round(Math.abs(y2 - y1) / c)),
      R = rnd(seed),
      used = new Set(),
      L = M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || layer(),
      put = (i, j, spr, z = 1, rot = 0) => {
        if (i < 0 || j < 0 || i >= cols || j >= rows || used.has(i + ',' + j)) return;
        // в круглой комнате клетка должна лежать внутри овала (центр клетки)
        if (round && ((i + 0.5 - cols / 2) / (cols / 2)) ** 2 + ((j + 0.5 - rows / 2) / (rows / 2)) ** 2 > 0.78) return;
        used.add(i + ',' + j);
        L.items.push({
          id: uid(),
          t: 'sprite',
          s: spr,
          x: ax + (i + 0.5) * c,
          y: ay + (j + 0.5) * c,
          size: Math.round(c * 0.8 * z),
          ...(rot ? { rot } : {}),
          furn: gid,
        });
      },
      wall = [],
      inner = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const edge = i === 0 || j === 0 || i === cols - 1 || j === rows - 1,
          corner = (i === 0 || i === cols - 1) && (j === 0 || j === rows - 1);
        if (edge && !corner) wall.push([i, j, j === 0 ? 0 : j === rows - 1 ? 180 : i === 0 ? -90 : 90]);
        else if (!edge) inner.push([i, j]);
      }
    for (const [spr, where, dens, z] of T[1]) {
      if (where === 'corner')
        [
          [0, 0],
          [cols - 1, 0],
          [0, rows - 1],
          [cols - 1, rows - 1],
        ].forEach(([i, j]) => put(i, j, spr, z));
      if (where === 'wall') wall.forEach(([i, j, r]) => R() < dens && put(i, j, spr, z, r));
      if (where === 'inner') inner.forEach(([i, j]) => R() < dens && put(i, j, spr, z));
      if (where === 'rows') inner.forEach(([i, j]) => i % 2 === 1 && j % 2 === 1 && put(i, j, spr, z));
      if (where === 'cols') inner.forEach(([i, j]) => (i === 1 || i === cols - 2) && j % 2 === 1 && put(i, j, spr, z));
      if (where === 'center') put(Math.floor(cols / 2), Math.floor(rows / 2), spr, z);
      if (where === 'head') put(Math.floor(cols / 2), rows > 2 ? 1 : 0, spr, z);
    }
    return used.size ? gid : null;
  }
  // нарисованная комната: картинки по назначению (house-gen.js), форма — по клеткам пола слоя
  function furnishDrawn(x1, y1, x2, y2, type, seed, round, gid = 'f' + uid()) {
    const H = G$.HouseGen,
      P = G$.Props;
    if (!H || !P || !H.TYPES[type]) return null;
    const L = M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || layer(),
      doors = M.layers.flatMap(X => X.items.filter(x => x.t === 'door')).map(d => ({ x: d.x, y: d.y })),
      pad = round ? M.cell * 0.2 : 0,
      rect = [Math.min(x1, x2) + pad, Math.min(y1, y2) + pad, Math.max(x1, x2) - pad, Math.max(y1, y2) - pad],
      items = furnishOne({ type, rect, cell: M.cell, style: 'stone', doors, seed, gid, Props: P, HouseGen: H, uid });
    L.items.push(...items);
    return items.length ? gid : null;
  }
  let lastFurn = null; // { r: [x1, y1, x2, y2], theme, gid } — последняя обставленная комната
  function refurnish() {
    if (!lastFurn) return;
    snapshot();
    for (const L of M.layers) L.items = L.items.filter(x => x.furn !== lastFurn.gid);
    lastFurn.gid = String(lastFurn.theme).startsWith('purpose:')
      ? furnishDrawn(...lastFurn.r, lastFurn.theme.slice(8), uid(), lastFurn.round)
      : furnish(...lastFurn.r, lastFurn.theme, uid(), lastFurn.round);
    persist();
    paint();
    side();
  }
  // изрезанность края: середины отрезков смещаются поперек, с каждым шагом мельче (уровни 1–3)
  function roughen(P, lvl, seed, closed) {
    if (!lvl || P.length < 2) return P;
    const R = rnd(seed);
    let Q = P;
    for (let k = 0; k < Math.min(3, lvl); k++) {
      const out = [],
        n = Q.length,
        segs = closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = Q[i],
          b = Q[(i + 1) % n],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          len = Math.hypot(dx, dy);
        out.push(a);
        if (len < 8) continue;
        const off = (R() - 0.5) * len * 0.32;
        out.push([(a[0] + b[0]) / 2 - (dy / len) * off, (a[1] + b[1]) / 2 + (dx / len) * off]);
      }
      if (!closed) out.push(Q[n - 1]);
      Q = out;
    }
    return Q;
  }
  // точки предмета для отрисовки: с изрезанностью, если она задана
  const ptsOf = (it, closed) => (it.rough ? roughen(it.pts, it.rough, it.seed || it.id, closed) : it.pts);
  // контуры области: основной и дополнительные кольца (дыры и отдельные куски после объединения и вычитания)
  const ringsOf = it => [
    it.smooth !== false ? (hdOf(it) ? sampleB(ptsOf(it, true), 6, true, hdOf(it)) : sample(ptsOf(it, true), 6, true)) : ptsOf(it, true),
    ...(it.rings || []),
  ];
  const areaD = it => [pathD(it, true), ...(it.rings || []).map(r => (it.smooth !== false ? smoothD(r, true) : polyD(r, true)))].join(' ');
  // объединение и вычитание областей (как в Owlbear Rodeo): обе фигуры растеризуются на сетку,
  // по ней марширующими квадратами строится новый контур и упрощается. Точность — около 1/400 размера.
  // a может отсутствовать (мазок кисти сам по себе); b — область или мазок { brush: { pts, w } };
  // op: add — объединить, cut — вычесть, and — пересечение (есть ли общее); px — размер точки растра в единицах карты
  function areaBool(a, b, op, px) {
    const RA = a ? ringsOf(a) : [],
      BR = b.brush,
      RB = BR ? [] : ringsOf(b),
      all = [...RA, ...RB].flat();
    if (BR) BR.pts.forEach(p => all.push([p[0] - BR.w / 2, p[1] - BR.w / 2], [p[0] + BR.w / 2, p[1] + BR.w / 2]));
    const x0 = Math.min(...all.map(p => p[0])),
      y0 = Math.min(...all.map(p => p[1])),
      x1 = Math.max(...all.map(p => p[0])),
      y1 = Math.max(...all.map(p => p[1])),
      span = Math.max(1, x1 - x0, y1 - y0),
      k = Math.min(px ? 1 / px : 400 / span, 2400 / span),
      W = Math.ceil((x1 - x0) * k) + 4,
      H = Math.ceil((y1 - y0) * k) + 4,
      cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d'),
      fillR = R => {
        c.beginPath();
        for (const r of R) r.forEach((p, i) => c[i ? 'lineTo' : 'moveTo']((p[0] - x0) * k + 2, (p[1] - y0) * k + 2));
        c.fill('evenodd');
      };
    c.fillStyle = '#fff';
    c.strokeStyle = '#fff';
    if (RA.length) fillR(RA);
    if (RA.length || op !== 'cut')
      c.globalCompositeOperation = op === 'cut' ? 'destination-out' : op === 'and' ? 'destination-in' : 'source-over';
    if (BR) {
      c.lineWidth = BR.w * k;
      c.lineCap = c.lineJoin = 'round';
      c.beginPath();
      BR.pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo']((p[0] - x0) * k + 2, (p[1] - y0) * k + 2));
      if (BR.pts.length === 1) c.lineTo((BR.pts[0][0] - x0) * k + 2.01, (BR.pts[0][1] - y0) * k + 2);
      c.stroke();
    } else fillR(RB);
    const pxd = c.getImageData(0, 0, W, H).data,
      on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && pxd[(y * W + x) * 4 + 3] > 127;
    // марширующие квадраты: отрезки между серединами ребер клеток, потом склейка в кольца
    const segs = new Map(),
      key = (x, y) => x * 2 + ',' + y * 2,
      add = (p, q) => {
        segs.set(key(...p), q);
      };
    for (let y = -1; y < H; y++)
      for (let x = -1; x < W; x++) {
        const s = (on(x, y) ? 8 : 0) | (on(x + 1, y) ? 4 : 0) | (on(x + 1, y + 1) ? 2 : 0) | (on(x, y + 1) ? 1 : 0);
        const T = [x + 0.5, y],
          R = [x + 1, y + 0.5],
          B = [x + 0.5, y + 1],
          L = [x, y + 0.5];
        // направление отрезка: заполненное всегда справа по ходу, тогда концы склеиваются однозначно
        const E = {
          1: [[L, B]],
          2: [[B, R]],
          3: [[L, R]],
          4: [[R, T]],
          5: [
            [L, B],
            [R, T],
          ],
          6: [[B, T]],
          7: [[L, T]],
          8: [[T, L]],
          9: [[T, B]],
          10: [
            [T, L],
            [B, R],
          ],
          11: [[T, R]],
          12: [[R, L]],
          13: [[R, B]],
          14: [[B, L]],
        }[s];
        if (E) for (const [p, q] of E) add(p, q);
      }
    const rings = [];
    while (segs.size) {
      const [k0, q0] = segs.entries().next().value,
        start = k0.split(',').map(v => Number(v) / 2),
        ring = [start];
      segs.delete(k0);
      let q = q0;
      for (let guard = 0; guard < 200000; guard++) {
        const kk = key(...q);
        if (kk === k0 || !segs.has(kk)) break;
        ring.push(q);
        const nx = segs.get(kk);
        segs.delete(kk);
        q = nx;
      }
      if (ring.length > 3) rings.push(simplifyRing(ring, 0.9).map(p => [round1((p[0] - 2) / k + x0), round1((p[1] - 2) / k + y0)]));
    }
    const area = r => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2);
    const R = rings.filter(r => r.length >= 3 && area(r) > 4 / (k * k)).sort((p, q) => area(q) - area(p));
    return R.length ? R : null;
  }
  const round1 = v => Math.round(v * 10) / 10;
  // упрощение кольца (Рамер — Дуглас — Пекер) с замыканием
  function simplifyRing(P, eps) {
    const rdp = (a, b) => {
      let m = -1,
        mi = -1;
      const [x1, y1] = P[a],
        [x2, y2] = P[b],
        L = Math.hypot(x2 - x1, y2 - y1) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((x2 - x1) * (y1 - P[i][1]) - (x1 - P[i][0]) * (y2 - y1)) / L;
        if (d > m) ((m = d), (mi = i));
      }
      return m > eps ? [...rdp(a, mi).slice(0, -1), ...rdp(mi, b)] : [P[a], P[b]];
    };
    const h = Math.floor(P.length / 2);
    return [...rdp(0, h).slice(0, -1), ...rdp(h, P.length - 1).slice(0, -1)];
  }
  // фигура по двум точкам ведения: a — начало (у многоугольника, звезды и кляксы — центр), b — где сейчас мышь
  function shapePts(shape, a, b, sides, sq, seed) {
    let [x1, y1] = a,
      [x2, y2] = b;
    if (shape === 'rect' || shape === 'ellipse') {
      if (sq) {
        const m = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
        x2 = x1 + Math.sign(x2 - x1 || 1) * m;
        y2 = y1 + Math.sign(y2 - y1 || 1) * m;
      }
      if (shape === 'rect')
        return [
          [x1, y1],
          [x2, y1],
          [x2, y2],
          [x1, y2],
        ];
      const cx = (x1 + x2) / 2,
        cy = (y1 + y2) / 2,
        rx = Math.abs(x2 - x1) / 2,
        ry = Math.abs(y2 - y1) / 2;
      return Array.from({ length: 16 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 8), cy + ry * Math.sin((i * Math.PI) / 8)]);
    }
    const r = Math.hypot(x2 - x1, y2 - y1),
      a0 = Math.atan2(y2 - y1, x2 - x1),
      n = Math.max(3, Math.min(24, sides | 0));
    if (shape === 'poly')
      return Array.from({ length: n }, (_, i) => [
        x1 + r * Math.cos(a0 + (i * 2 * Math.PI) / n),
        y1 + r * Math.sin(a0 + (i * 2 * Math.PI) / n),
      ]);
    if (shape === 'star')
      return Array.from({ length: n * 2 }, (_, i) => {
        const rr = i % 2 ? r * 0.45 : r,
          t = a0 + (i * Math.PI) / n;
        return [x1 + rr * Math.cos(t), y1 + rr * Math.sin(t)];
      });
    // клякса: неровный круг из 14 точек, неровность повторяется по зерну
    const R = rnd(seed || 'blob');
    return Array.from({ length: 14 }, (_, i) => {
      const t = a0 + (i * 2 * Math.PI) / 14,
        rr = r * (0.62 + 0.38 * R());
      return [x1 + rr * Math.cos(t), y1 + rr * Math.sin(t)];
    });
  }
  // клетки участка: прямоугольник по полуклеткам (rad — скругление углов, px) или овал (клетки с центром внутри овала)
  function cellsIn(x1, y1, x2, y2, round, rad = 0) {
    const s = step(),
      i1 = Math.floor(Math.min(x1, x2) / s),
      i2 = Math.ceil(Math.max(x1, x2) / s),
      j1 = Math.floor(Math.min(y1, y2) / s),
      j2 = Math.ceil(Math.max(y1, y2) / s),
      cx = (x1 + x2) / 2,
      cy = (y1 + y2) / 2,
      rx = Math.abs(x2 - x1) / 2 || 1,
      ry = Math.abs(y2 - y1) / 2 || 1,
      out = [];
    for (let i = i1; i < i2; i++)
      for (let j = j1; j < j2; j++) {
        if (i < 0 || j < 0 || i * s >= M.w || j * s >= M.h) continue;
        if (round && ((i * s + s / 2 - cx) / rx) ** 2 + ((j * s + s / 2 - cy) / ry) ** 2 > 1) continue;
        if (rad > 0 && !round && outCorner(i * s + s / 2 - cx, j * s + s / 2 - cy, rx, ry, rad)) continue;
        out.push(ck(i, j));
      }
    // маленькая круглая кисть: хотя бы клетка под центром
    if (round && !out.length) {
      const i = Math.floor(cx / s),
        j = Math.floor(cy / s);
      if (i >= 0 && j >= 0 && i * s < M.w && j * s < M.h) out.push(ck(i, j));
    }
    return out;
  }

  // точка (от середины прямоугольника rx×ry) вне скругленного угла радиуса rad
  function outCorner(dx, dy, rx, ry, rad) {
    const r = Math.min(rad, rx, ry),
      ex = Math.abs(dx) - (rx - r),
      ey = Math.abs(dy) - (ry - r);
    return ex > 0 && ey > 0 && ex * ex + ey * ey > r * r;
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
  function paintMap(L, field, x1, y1, x2, y2, v, round) {
    const Mp = (L[field] = L[field] || {});
    for (const k of cellsIn(x1, y1, x2, y2, round)) {
      if (v === null || v === undefined || v === 0) delete Mp[k];
      else Mp[k] = v;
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
      .map(([val, cells]) => {
        // значение клетки: «материал» или «материал|#цвет» (свой оттенок)
        const [mid, tint] = String(val).split('|'),
          A = matOf(mid);
        if (!A) return '';
        const d = loops(cells, step(m))
          .map(P => polyD(P, true))
          .join(' ');
        // узор пола в масштабе карты («Узоры ×»), как у областей
        const pk = Math.round((Number(m.patK) || 1) * 100) / 100,
          pid = `mm-pk-${A.pat}-${String(pk).replace('.', '_')}`,
          pat = !A.pat
            ? ''
            : pk !== 1
              ? `<defs><pattern id="${pid}" href="#mm-p-${A.pat}" patternTransform="scale(${pk})"/></defs><path d="${d}" fill="url(#${pid})"/>`
              : `<path d="${d}" fill="url(#mm-p-${A.pat})"/>`;
        return `<path d="${d}" fill="${tint || A.fill}"/>${pat}<path d="${d}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.2"/>`;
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
  function paintCells(L, x1, y1, x2, y2, on, round, rad) {
    const S = new Set(L.cells || []);
    for (const k of cellsIn(x1, y1, x2, y2, round, rad)) {
      if (on) S.add(k);
      else S.delete(k);
    }
    L.cells = [...S];
  }

  // ---------- SVG ----------
  // штриховка «старая школа»: пучки из трех коротких штрихов под случайным углом (рисуется один раз, повторяемо)
  const OLD_HATCH = (() => {
    const R = rnd('hatch');
    let d = '';
    for (let k = 0; k < 11; k++) {
      const cx = 7 + R() * 26,
        cy = 7 + R() * 26,
        a = R() * Math.PI,
        ux = Math.cos(a),
        uy = Math.sin(a);
      for (let t = -1; t <= 1; t++) {
        const ox = cx - uy * t * 2.3,
          oy = cy + ux * t * 2.3;
        d += `M${(ox - ux * 4.5).toFixed(1)} ${(oy - uy * 4.5).toFixed(1)}L${(ox + ux * 4.5).toFixed(1)} ${(oy + uy * 4.5).toFixed(1)}`;
      }
    }
    return d;
  })();
  // Узоры природы — россыпью: крупная плитка, в ней значки по сетке со случайным сдвигом, размером, отражением и пропусками
  // (зерно постоянное: карта всегда рисуется одинаково). Значки у края плитки повторяются с другой стороны — стык не виден.
  // Плитки, кирпич, доски, ковер и штриховка остаются ровными: им повтор к месту.
  const SCATTER = {
    forest: {
      c: [15, 13],
      n: [12, 12],
      j: 0.8,
      p: 0.88,
      s: [0.7, 1.25],
      st: [
        [3, '<circle r="5.5" fill="#000" fill-opacity=".22"/><circle cx="-1.4" cy="-1.4" r="2.6" fill="#fff" fill-opacity=".14"/>'],
        [1, '<circle r="3" fill="#000" fill-opacity=".16"/>'],
      ],
    },
    pines: {
      c: [12, 12],
      n: [14, 14],
      j: 0.7,
      p: 0.85,
      s: [0.75, 1.3],
      flip: 1,
      st: [[1, '<path d="M0 -5 L5 5 H-5 Z" fill="#000" fill-opacity=".26"/><path d="M0 -5 L2.5 5 H5 Z" fill="#fff" fill-opacity=".1"/>']],
    },
    mount: {
      c: [21, 17],
      n: [9, 9],
      j: 0.75,
      p: 0.62,
      s: [0.6, 1.35],
      flip: 1,
      st: [
        [
          3,
          '<path d="M0 -8 L8 6 H0 Z" fill="#000" fill-opacity=".16"/><path d="M-9 6 L0 -8 L8 6" fill="none" stroke="#000" stroke-opacity=".42" stroke-width="1.6" stroke-linejoin="round"/><path d="M-2 -5 L0 -8 L2 -5" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.4"/>',
        ],
        [
          2,
          '<path d="M0 -5 L6 5 H0 Z" fill="#000" fill-opacity=".14"/><path d="M-6 5 L0 -5 L6 5" fill="none" stroke="#000" stroke-opacity=".38" stroke-width="1.4" stroke-linejoin="round"/>',
        ],
      ],
    },
    hill: {
      c: [17, 12],
      n: [11, 13],
      j: 0.75,
      p: 0.8,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [
          2,
          '<path d="M-7 4 Q0 -7 7 4" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.5"/><path d="M7 4 Q0 -3 0 4 Z" fill="#000" fill-opacity=".1"/>',
        ],
        [1, '<path d="M-5 3 Q0 -4 5 3" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.2"/>'],
      ],
    },
    swamp: {
      c: [14, 11],
      n: [13, 15],
      j: 0.8,
      p: 0.75,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [
          2,
          '<path d="M-4 3 H4" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/><path d="M-1 3 V-2 M1 3 L2 -1" stroke="#000" stroke-opacity=".35" stroke-width="1"/>',
        ],
        [1, '<path d="M-4 1 H4" stroke="#fff" stroke-opacity=".3" stroke-width="1.2"/>'],
      ],
    },
    grass: {
      c: [11, 11],
      n: [16, 16],
      j: 0.85,
      p: 0.7,
      s: [0.7, 1.3],
      flip: 1,
      st: [
        [1, '<path d="M-2 2 l2 -4 l2 4" fill="none" stroke="#000" stroke-opacity=".24" stroke-width="1.1"/>'],
        [1, '<path d="M-3 2 l1.5 -3 l1.5 3 M0 2 l1.5 -3.5 l1.5 3.5" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1"/>'],
      ],
    },
    rubble: {
      c: [13, 13],
      n: [13, 13],
      j: 0.8,
      p: 0.7,
      s: [0.6, 1.4],
      rot: 1,
      st: [
        [1, '<path d="M-4 0 L0 -4 L4 -1 L1 3 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
        [1, '<path d="M-3 -1 L2 -3 L4 2 L-1 4 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
        [1, '<path d="M-2 -2 L2 -2 L2 2 Z" fill="#000" fill-opacity=".18" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>'],
      ],
    },
    dots: {
      c: [8, 8],
      n: [20, 20],
      j: 0.9,
      p: 0.75,
      s: [0.6, 1.4],
      st: [
        [3, '<circle r="1.1" fill="#000" fill-opacity=".28"/>'],
        [1, '<circle r=".7" fill="#fff" fill-opacity=".3"/>'],
      ],
    },
  };
  const SCATTER_DEFS = Object.entries(SCATTER)
    .map(([id, o]) => {
      const R = rnd('pat-' + id),
        [cw, ch] = o.c,
        [cols, rows] = o.n,
        W = cw * cols,
        H = ch * rows,
        tot = o.st.reduce((n, x) => n + x[0], 0),
        L = [];
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          if (R() > o.p) continue;
          const x = (c + 0.5 + (R() - 0.5) * o.j) * cw,
            y = (r + 0.5 + (R() - 0.5) * o.j) * ch,
            k = o.s[0] + R() * (o.s[1] - o.s[0]);
          let w = R() * tot,
            st = o.st[0][1];
          for (const [wt, b] of o.st)
            if ((w -= wt) < 0) {
              st = b;
              break;
            }
          const fl = o.flip && R() < 0.5 ? -1 : 1,
            ro = o.rot ? Math.round(R() * 360) : 0;
          L.push([y, x, k, fl, ro, st]);
        }
      // нижние рисуются позже: горы и холмы перекрывают задние
      L.sort((p, q) => p[0] - q[0]);
      const pad = Math.max(cw, ch) * 1.2,
        body = L.flatMap(([y, x, k, fl, ro, st]) => {
          const xs = [x, ...(x < pad ? [x + W] : []), ...(x > W - pad ? [x - W] : [])],
            ys = [y, ...(y < pad ? [y + H] : []), ...(y > H - pad ? [y - H] : [])];
          return xs.flatMap(xx =>
            ys.map(
              yy =>
                `<g transform="translate(${xx.toFixed(1)} ${yy.toFixed(1)})${ro ? ` rotate(${ro})` : ''} scale(${(k * fl).toFixed(2)} ${k.toFixed(2)})">${st}</g>`
            )
          );
        }).join('');
      return `<pattern id="mm-p-${id}" width="${W}" height="${H}" patternUnits="userSpaceOnUse">${body}</pattern>`;
    })
    .join('');
  const PATS = st => `${SCATTER_DEFS}
    <pattern id="mm-p-rows" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)"><path d="M0 4 H16 M0 12 H16" stroke="#000" stroke-opacity=".16" stroke-width="2"/><path d="M0 8 H16" stroke="#fff" stroke-opacity=".12" stroke-width="1"/></pattern>
    <pattern id="mm-p-blocks" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M2 2 h8 v6 h-8 Z M13 2 h9 v9 h-9 Z M2 12 h6 v10 h-6 Z M11 14 h11 v8 h-11 Z" fill="#000" fill-opacity=".2" stroke="#000" stroke-opacity=".35" stroke-width=".8"/></pattern>
    <pattern id="mm-p-tile" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0 H20 V20" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.4"/><path d="M1.5 1.5 H18" stroke="#fff" stroke-opacity=".16" stroke-width="1"/></pattern>
    <pattern id="mm-p-brick" width="24" height="16" patternUnits="userSpaceOnUse"><path d="M0 0 H24 M0 8 H24 M6 0 V8 M18 8 V16" fill="none" stroke="#000" stroke-opacity=".32" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-planks" width="40" height="10" patternUnits="userSpaceOnUse"><path d="M0 0 H40 M28 0 V10" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.2"/><path d="M4 5 H18" stroke="#000" stroke-opacity=".1" stroke-width="1"/></pattern>
    <pattern id="mm-p-veins" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M0 18 Q20 8 34 22 T60 30 M10 60 Q24 44 44 50" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="1"/><path d="M0 0 H60 V60" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="1"/></pattern>
    <pattern id="mm-p-carpet" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M8 1 L15 8 L8 15 L1 8 Z" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/><circle cx="8" cy="8" r="1.4" fill="#fff" fill-opacity=".25"/></pattern>
    <pattern id="mm-p-waves" width="28" height="14" patternUnits="userSpaceOnUse"><path d="M0 8 Q7 3 14 8 T28 8" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.3"/></pattern>
    <pattern id="mm-p-cracks" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M4 10 L18 20 L16 34 M18 20 L36 16 L46 26 M26 44 L36 34" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="1.1"/></pattern>
    <pattern id="mm-p-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V9" stroke="${st.hatch}" stroke-width="2"/></pattern>
    <pattern id="mm-p-hatch-cross" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 V9 M0 0 H9" stroke="${st.hatch}" stroke-width="1.4"/></pattern>
    <pattern id="mm-p-hatch-old" width="40" height="40" patternUnits="userSpaceOnUse"><path d="${OLD_HATCH}" stroke="${st.hatch}" stroke-width="1.3" stroke-linecap="round"/></pattern>
    <filter id="mm-tex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .5 -.12"/></filter>
    <pattern id="mm-p-tex" width="256" height="256" patternUnits="userSpaceOnUse"><rect width="256" height="256" filter="url(#mm-tex)"/></pattern>`;
  // описания значков не меняются: собираются один раз
  let SPR_DEFS = '';
  // свои шаблоны пользователя — общие для всех карт: lib.spr — значки, lib.pat — узоры
  // { name, cat, vb: [x, y, w, h] — участок карты, с которого снят шаблон, body — SVG, fill — фон узора }
  const lib = () => {
    if (!store) return { spr: {}, pat: {} };
    store.lib = store.lib || {};
    store.lib.spr = store.lib.spr || {};
    store.lib.pat = store.lib.pat || {};
    return store.lib;
  };
  const userDefs = () => {
    const L = lib();
    return (
      Object.entries(L.spr)
        .map(([k, v]) => `<symbol id="mm-s-${k}" viewBox="${v.vb.join(' ')}">${v.body}</symbol>`)
        .join('') +
      Object.entries(L.pat)
        .map(
          ([k, v]) =>
            `<pattern id="mm-p-${k}" patternUnits="userSpaceOnUse" width="${v.vb[2]}" height="${v.vb[3]}" viewBox="${v.vb.join(' ')}">${v.body}</pattern>`
        )
        .join('')
    );
  };
  // текстуры, которые есть на карте (в материалах пола и узорах областей): замощение 2×2 с отражением — швов нет
  const texUsed = m => {
    if (!TEXREG.size) return [];
    const ids = new Set(JSON.stringify(m.layers || []).match(/tx_[a-z0-9_]+/g) || []);
    return [...ids].filter(id => TEXREG.has(id));
  };
  const texDefs = m => {
    return texUsed(m)
      .map(id => {
        const t = TEXREG.get(id),
          // готовые плитки — клетка пола 2,5 клетки карты; зеркалимые — крупнее, чтобы отражение не бросалось в глаза
          S = m.cell * (t.tile === 'plain' ? 2.5 : 4),
          ar = t.ar || 1,
          w = ar >= 1 ? S : S * ar,
          h = ar >= 1 ? S / ar : S,
          href = esc(ASSET_DATA.get(t.src) || 'assets/' + t.src),
          im = tr =>
            `<image href="${href}" x="0" y="0" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="none"${tr ? ` transform="${tr}"` : ''}/>`,
          W2 = (2 * w).toFixed(2),
          H2 = (2 * h).toFixed(2);
        if (t.tile === 'plain')
          return `<pattern id="mm-p-${id}" patternUnits="userSpaceOnUse" width="${w.toFixed(2)}" height="${h.toFixed(2)}">${im('')}</pattern>`;
        return `<pattern id="mm-p-${id}" patternUnits="userSpaceOnUse" width="${W2}" height="${H2}">${im('')}${im(`translate(${W2} 0) scale(-1 1)`)}${im(`translate(0 ${H2}) scale(1 -1)`)}${im(`translate(${W2} ${H2}) scale(-1 -1)`)}</pattern>`;
      })
      .join('');
  };
  const sprName = id => (SPR[id] || [])[0] || (lib().spr[id] || {}).name;
  const spriteDefs = () => (SPR_DEFS || (SPR_DEFS = spriteDefsNow())) + userDefs();
  const spriteDefsNow = () =>
    Object.entries(SPR)
      .map(([id, [, , body]]) => `<symbol id="mm-s-${id}" viewBox="0 0 100 100">${body}</symbol>`)
      .join('');
  function gridSVG(m, clipId, color) {
    const g = m.grid || {};
    if (!g.show || g.type === 'none') return '';
    const c = m.cell,
      col = color || '#cfe7ef',
      a = g.alpha ?? 0.2,
      clip = clipId ? ` clip-path="url(#${clipId})"` : '';
    // большая карта: сетка плиткой-узором (путь через каждую клетку на сотнях тысяч клеток слишком велик)
    if ((m.w / c) * (m.h / c) > 40000) {
      const id = `mm-grid-${g.type}-${Math.round(c * 10)}`;
      let pt;
      if (g.type === 'hex') {
        const r = c / Math.sqrt(3),
          w = c,
          H = 3 * r,
          half = (cx, cy) => `M${cx} ${cy - r}l${w / 2} ${r / 2}v${r}l${-w / 2} ${r / 2}`;
        pt = `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${w}" height="${H}"><path d="${half(0, 0)}${half(0, H)}${half(w / 2, 1.5 * r)}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"/></pattern>`;
      } else
        pt = `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c}" height="${c}"><path d="M0 0V${c}M${c} 0V${c}M0 0H${c}M0 ${c}H${c}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1"/></pattern>`;
      return `<defs>${pt}</defs><rect width="${m.w}" height="${m.h}" fill="url(#${id})" pointer-events="none"${clip}/>`;
    }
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
      return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1" pointer-events="none"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
    }
    let d = '';
    for (let x = c; x < m.w; x += c) d += `M${x} 0V${m.h}`;
    for (let y = c; y < m.h; y += c) d += `M0 ${y}H${m.w}`;
    return `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${a}" stroke-width="1" pointer-events="none"${clipId ? ` clip-path="url(#${clipId})"` : ''}/>`;
  }
  // сколько в клетке (на карте мира и региона — пока не задано пользователем) и в чем
  const tactical = m => m.kind === 'battle' || m.kind === 'dungeon';
  const unitOf = m => ({ v: Number(m.unit ?? (tactical(m) ? 1.5 : 0)) || 0, n: m.unitName || (tactical(m) ? 'м' : 'км') });
  function itemSVG(it, m, edit, nums) {
    const id = edit ? ` data-id="${it.id}"` : '';
    if (it.t === 'room') {
      if (!m.nums) return '';
      const z = it.size || Math.max(18, m.cell * 0.7),
        st = dst(m);
      return `<g${id} class="mm-room" transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})"><rect x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}" rx="${z * 0.22}" fill="${st.wall}" fill-opacity=".88" stroke="${st.floor}" stroke-width="${z * 0.06}"/><text text-anchor="middle" dominant-baseline="central" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${z * 0.56}" font-weight="700" fill="${st.floor}">${(nums && nums.get(it.id)) || '?'}</text></g>`;
    }
    if (it.t === 'scale' || it.t === 'compass') {
      const D = sprDef(m),
        col = it.color || D.color,
        fill = it.fill || D.fill;
      return it.t === 'scale' ? scaleBarSVG(it, m, unitOf(m), col, fill, id) : compassSVG(it, col, fill, id);
    }
    if (it.t === 'area') {
      const A = AREAS[it.kind] || AREAS.land,
        d = it.rings ? areaD(it) : pathD(it, true),
        fr = it.rings ? ' fill-rule="evenodd" clip-rule="evenodd"' : '',
        fill = it.fill || A.fill,
        stroke = it.stroke || A.stroke,
        sw = it.sw ?? (A.stroke === 'none' ? 0 : 1.6),
        op = it.op ?? A.op ?? 1,
        cid = `mm-c-${it.id}`,
        clip = `<clipPath id="${cid}"><path d="${d}"${fr}/></clipPath>`;
      let s = '';
      // береговая линия: полосы воды вокруг суши под заливкой
      if (A.coast)
        s += [30, 18, 9]
          .map(
            (w, i) =>
              `<path d="${d}" fill="none" stroke="#9fd6e8" stroke-opacity="${[0.08, 0.16, 0.32][i]}" stroke-width="${w}" stroke-linejoin="round"/>`
          )
          .join('');
      if (it.elev) s += `<path d="${d}"${fr} transform="translate(${it.elev * 3} ${it.elev * 3})" fill="#000" fill-opacity=".3"/>`;
      s += `<g${op < 1 ? ` opacity="${op}"` : ''}><path d="${d}"${fr} fill="${fill}"/>`;
      const pat = it.pat === 'none' ? '' : it.pat || A.pat;
      if (pat) {
        const pk = Math.round((Number(it.pk) || 1) * (Number(m.patK) || 1) * 100) / 100;
        if (pk !== 1) {
          // узор того же рисунка, увеличенный: свой pattern ссылается на общий
          const pid = `mm-pk-${pat}-${String(pk).replace('.', '_')}`;
          s += `<defs><pattern id="${pid}" href="#mm-p-${pat}" patternTransform="scale(${pk})"/></defs><path d="${d}"${fr} fill="url(#${pid})" stroke="none"/>`;
        } else s += `<path d="${d}"${fr} fill="url(#mm-p-${pat})" stroke="none"/>`;
      }
      // объем: темнее у края изнутри, светлый блик сверху слева
      if (A.shade)
        s += `${clip}<g clip-path="url(#${cid})"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="16" stroke-linejoin="round"/><path d="${d}" transform="translate(-3 -3)" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="5" stroke-linejoin="round"/></g>`;
      // у воды — светлая полоса вдоль берега и рябь кругами внутрь
      if (A.water)
        s += `${clip}<g clip-path="url(#${cid})" fill="none" stroke="#9fd6e8" stroke-linejoin="round"><path d="${d}" stroke-opacity=".32" stroke-width="10"/><path d="${d}" stroke-opacity=".16" stroke-width="30" stroke-dasharray="18 10"/><path d="${d}" stroke-opacity=".08" stroke-width="56" stroke-dasharray="30 22"/></g>`;
      if (sw > 0 && stroke !== 'none') s += `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      s += '</g>';
      return `<g${id}>${s}</g>`;
    }
    if (it.t === 'line') {
      const Ln = LINES[it.kind] || LINES.road,
        w = it.w || (Ln.w * m.cell) / 50, // ширина по умолчанию — в масштабе клетки карты
        col = it.color || Ln.color,
        op = it.op ?? Ln.op ?? 1,
        oa = op < 1 ? ` opacity="${op}"` : '';
      if (Ln.taper && it.pts.length > 1 && !it.closed) {
        const P = ptsOf(it, false);
        return `<g${id}${oa}><path d="${taperD(P, w, hdOf(it))}" fill="${col}" stroke="${col}" stroke-width="1" stroke-linejoin="round"/><path d="${taperD(P, w * 0.35, hdOf(it))}" fill="#fff" fill-opacity=".18"/></g>`;
      }
      const dd = pathD(it, !!it.closed),
        cap = Ln.cap || (Ln.dash ? 'butt' : 'round');
      let extra = '';
      // у дороги — темная обочина под полотном
      const casing = Ln.casing
        ? `<path d="${dd}" fill="none" stroke="${Ln.casing}" stroke-opacity=".7" stroke-width="${w * 2}" stroke-linecap="round" stroke-linejoin="round"/>`
        : '';
      if (Ln.inner)
        extra += `<path d="${dd}" fill="none" stroke="${Ln.inner.color}" stroke-width="${(Ln.inner.w * w) / Ln.w}" stroke-linecap="${Ln.inner.cap || 'butt'}" stroke-linejoin="round" stroke-dasharray="${Ln.inner.dash}"/>`;
      if (Ln.posts) extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="${w} ${w * 7}"/>`;
      if (Ln.ticks)
        extra += `<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w * 3}" stroke-dasharray="1.5 7" transform="translate(${w} ${w})" stroke-opacity=".7"/>`;
      return `<g${id}${oa}>${casing}<path d="${dd}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"${Ln.dash ? ` stroke-dasharray="${Ln.dash}"` : ''}/>${extra}${
        edit ? `<path d="${dd}" fill="none" stroke="transparent" stroke-width="${Math.max(14, w + 8)}"/>` : ''
      }</g>`;
    }
    if (it.t === 'sprite') {
      const z = it.size || 48,
        D = sprDef(m),
        col = it.color || D.color,
        c2 = it.fill || D.fill,
        op = it.op ?? 1;
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})${it.flip ? ' scale(-1 1)' : ''}" style="color:${col};--mm2:${c2}"${op < 1 ? ` opacity="${op}"` : ''}><use href="#mm-s-${it.s}" x="${-z / 2}" y="${-z / 2}" width="${z}" height="${z}"/></g>`;
    }
    // ассет (картинка из app/assets: мебель, свет, обломки, эффекты по стилям); при выгрузке — встроенной картинкой
    if (it.t === 'asset') {
      // коробка предмета: size — длинная сторона, ar — отношение сторон «клеток по ширине / по высоте» (у мебели из таблицы
      // обстановки); картинка вписывается в коробку без искажения (meet), поэтому предмет не вылезает за свое место
      const z = it.size || m.cell,
        ar = Number(it.ar) > 0 ? Number(it.ar) : 1,
        bw = z * Math.min(1, ar),
        bh = z * Math.min(1, 1 / ar),
        href = ASSET_DATA.get(it.src) || 'assets/' + it.src;
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)}) rotate(${it.rot || 0})${it.flip ? ' scale(-1 1)' : ''}"${(it.op ?? 1) < 1 ? ` opacity="${it.op}"` : ''}><image href="${esc(href)}" x="${(-bw / 2).toFixed(1)}" y="${(-bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" preserveAspectRatio="xMidYMid meet"/></g>`;
    }
    if (it.t === 'door') {
      const st = dst(m),
        L = m.cell * 0.8,
        T = m.cell * 0.22;
      return `<g${id} transform="translate(${it.x} ${it.y}) rotate(${it.v ? 90 : 0})"><rect x="${-L / 2}" y="${-T / 2}" width="${L}" height="${T}" fill="${st.floor}" stroke="${st.wall}" stroke-width="2.5"/></g>`;
    }
    if (it.t === 'pin') {
      const z = it.size || Math.max(30, m.cell * 0.9),
        { p, title } = loreOf(it),
        tip = p
          ? (p.html || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 200)
          : '';
      return `<g${id} transform="translate(${it.x.toFixed(1)} ${it.y.toFixed(1)})"><title>${esc(title)}${tip ? ' — ' + esc(tip) : ''}</title><path d="M0 0 C${-z * 0.12} ${-z * 0.35} ${-z * 0.42} ${-z * 0.5} ${-z * 0.42} ${-z * 0.82} A${z * 0.42} ${z * 0.42} 0 1 1 ${z * 0.42} ${-z * 0.82} C${z * 0.42} ${-z * 0.5} ${z * 0.12} ${-z * 0.35} 0 0Z" fill="${it.color || '#2aa7c9'}" stroke="#0d1a20" stroke-width="1.5"/><circle cy="${-z * 0.82}" r="${z * 0.16}" fill="#e6f3f7"/><text y="${-z * 1.4}" text-anchor="middle" font-family="Roboto, 'Segoe UI', sans-serif" font-size="${z * 0.5}" font-weight="600" fill="#0d1a20" stroke="#f7fafb" stroke-opacity=".8" stroke-width="${z * 0.1}" paint-order="stroke">${esc(title)}</text></g>`;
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
  // вид подземелья: штриховка вокруг, тень у стен, стены «от руки» (дрожание 0–3), скругленные углы.
  // Общий для карты (m.dlook), у слоя может быть свой (L.dlook). По умолчанию — как было до настроек.
  const LOOK = { hatch: 'lines', shadow: 'hard', rough: 0, round: false };
  const HATCH = { lines: 'Косые линии', cross: 'Сетка', old: 'Старая школа', none: 'Без штриховки' };
  const SHADOW = { hard: 'Полоса у стен', soft: 'Мягкая тень', none: 'Без тени' };
  const lookOf = (L, m) => ({ ...LOOK, ...(m.dlook || {}), ...(L.dlook || {}) });
  // замкнутая ломаная со скругленными углами: у каждого угла кривая радиусом до r (не больше половины соседних сторон)
  function roundD(P, r) {
    const n = P.length,
      f = q => q[0].toFixed(1) + ' ' + q[1].toFixed(1),
      to = (a, b, k) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [a[0] + ((b[0] - a[0]) * k) / L, a[1] + ((b[1] - a[1]) * k) / L];
      };
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = P[(i - 1 + n) % n],
        p = P[i],
        b = P[(i + 1) % n],
        k = Math.min(r, Math.hypot(p[0] - a[0], p[1] - a[1]) / 2, Math.hypot(b[0] - p[0], b[1] - p[1]) / 2);
      d += `${i ? 'L' : 'M'}${f(to(p, a, k))} Q${f(p)} ${f(to(p, b, k))} `;
    }
    return d + 'Z';
  }
  // контур пола слоя; salt — другое дрожание для второго, «карандашного» штриха
  function outlineD(L, m, look, salt = '') {
    const s = step(m),
      P = loops(L.cells, s);
    if (look.rough) return P.map((p, i) => smoothD(wobble(p, s * 0.08 * look.rough, s, L.id + salt + i, true), true)).join(' ');
    // ступеньки полуклеток сначала спрямляются в наклонные отрезки, потом углы скругляются
    if (look.round) return P.map(p => roundD(simplifyRing([...p, p[0]], s * 0.75), m.cell * 0.75)).join(' ');
    return P.map(p => polyD(p, true)).join(' ');
  }
  // слой подземелья: штриховка вокруг, пол, сетка по полу, стены
  // part: 'under' — штриховка, тень и пол; 'over' — мягкая тень, сетка по полу и стены (поверх материалов и высот)
  function dungeonSVG(L, m, part) {
    if (!(L.cells || []).length) return '';
    const st = dst(m),
      look = lookOf(L, m),
      d = outlineD(L, m, look),
      cid = 'mm-f-' + L.id,
      ww = Math.max(3, m.cell / 9),
      join = look.rough || look.round ? 'round' : 'miter';
    if (part === 'over') {
      const soft =
          look.shadow === 'soft'
            ? `<g clip-path="url(#${cid})"><path d="${d}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="${m.cell * 0.45}" filter="url(#mm-blur)"/></g>`
            : '',
        // второй тонкий штрих рядом с основным — как набросок карандашом
        sketch = look.rough
          ? `<path d="${outlineD(L, m, look, '~')}" fill="none" stroke="${st.wall}" stroke-opacity=".55" stroke-width="${ww * 0.35}" stroke-linejoin="round"/>`
          : '';
      return `${soft}${gridSVG({ ...m, grid: { ...m.grid, show: true, type: 'square' } }, cid, st.grid)}
      <path d="${d}" fill="none" stroke="${st.wall}" stroke-width="${ww}" stroke-linejoin="${join}"/>${sketch}`;
    }
    const hatch =
        look.hatch === 'none'
          ? ''
          : `<path d="${d}" fill="none" stroke="url(#mm-p-hatch${look.hatch === 'lines' ? '' : '-' + look.hatch})" stroke-width="${m.cell * 0.9}" stroke-linejoin="round"/>`,
      shadow =
        look.shadow === 'hard'
          ? `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="${m.cell * 0.35}" stroke-linejoin="round"/>`
          : look.shadow === 'soft'
            ? `<path d="${d}" fill="#000" fill-opacity=".45" transform="translate(${m.cell * 0.12} ${m.cell * 0.12})" filter="url(#mm-blur)"/>`
            : '';
    return `<clipPath id="${cid}"><path d="${d}" fill-rule="nonzero"/></clipPath>${hatch}${shadow}
      <path d="${d}" fill="${st.floor}" fill-rule="nonzero"/>`;
  }
  // только для ведущего: метки лора и номера комнат не уходят на стол и в печать для игроков
  const GM_ONLY = new Set(['pin', 'room']);
  // номера комнат по порядку предметов на карте (слои снизу вверх)
  const roomNums = m => new Map(m.layers.flatMap(L => L.items.filter(it => it.t === 'room')).map((it, i) => [it.id, i + 1]));
  // карта целиком. opt.edit — с id для выбора; opt.inkscape — слои Inkscape; opt.noGrid — без общей сетки (на стол);
  // opt.noGrid и opt.players — без отметок ведущего (GM_ONLY)
  function svgOf(m, o = {}) {
    const st = dst(m),
      bg = m.kind === 'dungeon' ? st.bg : m.bg,
      nums = roomNums(m),
      gm = !(o.noGrid || o.players);
    const layers = m.layers
      .filter(L => L.visible !== false || o.edit)
      .map(L => {
        const body =
          dungeonSVG(L, m, 'under') +
          matSVG(L, m) +
          elevSVG(L, m) +
          dungeonSVG(L, m, 'over') +
          L.items
            .filter(it => gm || !GM_ONLY.has(it.t))
            .map(it => itemSVG(it, m, o.edit, nums))
            .join('');
        const attrs = o.inkscape ? ` inkscape:groupmode="layer" inkscape:label="${esc(L.name)}"` : ` data-layer="${L.id}"`;
        const hid = L.visible === false ? ' style="display:none"' : '';
        return `<g id="layer-${L.id}"${attrs}${hid}${L.opacity < 1 ? ` opacity="${L.opacity}"` : ''}>${body}</g>`;
      })
      .join('');
    const grid = m.kind === 'dungeon' || o.noGrid ? '' : gridSVG(m);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"${
      o.inkscape ? ' xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"' : ''
    } viewBox="0 0 ${m.w} ${m.h}" width="${o.w || m.w}" height="${o.h || m.h}"><defs>${PATS(st)}${spriteDefs()}${texDefs(m)}<filter id="mm-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(m.cell * 0.12).toFixed(1)}"/></filter></defs>\
<rect width="${m.w}" height="${m.h}" fill="${bg}"/>${layers}${
      m.tex ? `<rect width="${m.w}" height="${m.h}" fill="url(#mm-p-tex)" opacity="${m.tex}" pointer-events="none"/>` : ''
    }${grid ? `<g${o.inkscape ? ' inkscape:groupmode="layer" inkscape:label="Сетка"' : ''}>${grid}</g>` : ''}</svg>`;
  }

  // ---------- экран: список карт ----------
  async function open(el) {
    root = el;
    // недописанное сохранение пишется сразу, иначе перечитанный с диска список потерял бы последний шаг
    await flush();
    await load();
    M = null;
    list();
  }
  function thumb(m) {
    return svgOf(m, { w: 240, h: Math.round((240 * m.h) / m.w) });
  }
  function list() {
    const L = [...store.maps].sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
    root.innerHTML = `<div class="mm-list"><section class="blk"><div class="row between gap"><h2>Картограф <span class="badge">${L.length}</span></h2></div>
      <p class="muted">Карты мира, регионов, боевые карты и подземелья. Готовую карту можно сохранить картинкой или перенести на стол.</p>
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
        <div class="mm-cap"><b>${esc(m.name)}</b><small class="muted">${KINDS[m.kind].name} · ${Math.round(m.w / m.cell)}×${Math.round(m.h / m.cell)} кл.${
          m.parent && MapNest.byId(store.maps, m.parent) ? ' · в «' + esc(MapNest.byId(store.maps, m.parent).name) + '»' : ''
        }</small></div>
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
        // у копии нет родителя и связей: иначе у одной дочерней карты было бы два родителя
        delete m.parent;
        for (const L of m.layers) for (const x of L.items || []) delete x.child;
        store.maps.push(m);
        persist();
        return list();
      }
      if (ds.mmdel) {
        const m = store.maps.find(x => x.id === ds.mmdel);
        if (!(await askOk(`Удалить карту «${m.name}»? Это необратимо.`))) return;
        store.maps = store.maps.filter(x => x !== m);
        MapNest.forget(store.maps, m.id);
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
    boolOp = null;
    lastFurn = null;
    genLast = null;
    tool = M.kind === 'dungeon' ? 'room' : M.kind === 'battle' ? 'floor' : 'area';
    if (M.kind === 'battle') opt.area = 'plain';
    // размер значка по умолчанию — в масштабе клетки (на карте мира значки крупнее, чем на батлмапе)
    opt.spriteSize = Math.round(M.cell * (M.kind === 'world' || M.kind === 'region' ? 1.2 : 0.9));
    root.innerHTML = `<div class="mm"><aside class="mm-tools">${TOOLS.map(
      ([k, t, ic, key]) => `<button type="button" class="mm-tool" data-mmt="${k}" title="${esc(t)} (${key})">${icon(ic)}</button>`
    ).join(
      ''
    )}<span class="sp"></span><button type="button" class="mm-tool" data-mmundo="1" title="Отменить (Ctrl+Z)">${icon('undo')}</button><button type="button" class="mm-tool" data-mmredo="1" title="Повторить (Ctrl+Y)">${icon('redo')}</button><button type="button" class="mm-tool" data-mmfit="1" title="Вся карта">${icon('search')}</button></aside>
      <section class="mm-stage"><div class="mm-opts"></div><div class="mm-cv"><svg class="mm-svg"></svg><div class="mm-hint"></div></div></section>
      <aside class="mm-side"></aside></div>`;
    const cv = $('.mm-cv', root);
    bindStage(cv);
    root.onclick = onClick;
    // слои: порядок меняется перетаскиванием строки (кнопки ▲▼ остаются для клавиатуры)
    let dragL = null;
    root.ondragstart = e => {
      const li = e.target.closest && e.target.closest('.mm-layers li[data-mml]');
      if (!li) return;
      dragL = li.dataset.mml;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragL);
    };
    root.ondragover = e => {
      const li = dragL && e.target.closest && e.target.closest('.mm-layers li[data-mml]');
      root.querySelectorAll('.mm-layers li.dropto').forEach(x => x !== li && x.classList.remove('dropto'));
      if (!li || li.dataset.mml === dragL) return;
      e.preventDefault();
      li.classList.add('dropto');
    };
    root.ondragend = () => {
      dragL = null;
      root.querySelectorAll('.mm-layers li.dropto').forEach(x => x.classList.remove('dropto'));
    };
    root.ondrop = e => {
      const li = dragL && e.target.closest && e.target.closest('.mm-layers li[data-mml]');
      if (!li || li.dataset.mml === dragL) return;
      e.preventDefault();
      layerMove(dragL, li.dataset.mml);
      dragL = null;
    };
    root.onchange = root.oninput = onField;
    // правый щелчок по своему значку или узору — удалить шаблон
    root.oncontextmenu = e => {
      const b = e.target.closest('[data-mmspr^="u_"], [data-mmupat]');
      if (!b) return;
      e.preventDefault();
      delTpl(b.dataset.mmupat ? 'pat' : 'spr', b.dataset.mmupat || b.dataset.mmspr);
    };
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
  // цвета до нанесения: свои у каждого вида области, линии, подписи и материала
  const colKey = () =>
    tool === 'area'
      ? 'area:' + opt.area
      : tool === 'line'
        ? 'line:' + opt.line
        : tool === 'sprite'
          ? 'sprite'
          : tool === 'text'
            ? 'label:' + opt.label
            : tool === 'floor'
              ? 'mat:' + opt.mat
              : '';
  function colDef(k) {
    const [t, id] = k.split(':');
    if (t === 'area') {
      const A = AREAS[id] || AREAS.land;
      return { fill: A.fill, stroke: A.stroke === 'none' ? '#0e1a20' : A.stroke };
    }
    if (t === 'line') return { color: (LINES[id] || LINES.road).color };
    if (t === 'sprite') return sprDef(M);
    if (t === 'label') return { color: (LABELS[id] || LABELS.place).color };
    if (t === 'mat') return { fill: (matOf(id) || MATS.tile).fill };
    return {};
  }
  const colNow = k => ({ ...colDef(k), ...(opt.col[k] || {}) });
  const picked = () => ({ ...(opt.col[colKey()] || {}) });
  // главный цвет предмета: его меняют быстрые цвета
  const mainOf = t => (t === 'line' || t === 'label' || t === 'text' ? 'color' : 'fill');
  const swatches = () =>
    `<span class="mm-sw" title="Быстрые цвета">${SWATCH.map(c => `<button type="button" data-mmsw="${c}" style="background:${c}" title="${c}"></button>`).join('')}</span>`;
  const colIn = (k, label, key) =>
    `<label class="f inl">${label}<input type="color" data-mmc="${key}" value="${colNow(k)[key] || '#000000'}"></label>`;
  // параметры текущего инструмента — строка над картой
  function tools() {
    root.querySelectorAll('[data-mmt]').forEach(b => b.classList.toggle('on', b.dataset.mmt === tool));
    const o = $('.mm-opts', root),
      sel2 = (k, obj, cur) =>
        `<select data-mmo="${k}">${Object.entries(obj)
          .map(
            ([id, v]) => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.name || v[0])}</option>`
          )
          .join('')}</select>`,
      ck2 = (k, label) =>
        `<label class="chk"><input type="checkbox" data-mmo="${k}"${opt[k] ? ' checked' : ''}><span>${label}</span></label>`,
      num = (k, label, ex) => `<label class="f inl">${label}<input type="number" data-mmo="${k}" value="${opt[k]}"${ex}></label>`,
      hint = t => ((hintText = t), ''),
      key = colKey(),
      // кнопка-значок есть всегда (пока цвета вида не меняли — неактивна): строка не переносится посреди рисования
      // и карта под мышью не сдвигается; узкая — строка инструмента на 1440 помещается в одну линию
      reset = key
        ? `<button type="button" class="x" data-mmcreset="1" title="Цвета по умолчанию: вернуть цвета этого вида" aria-label="Цвета по умолчанию"${opt.col[key] ? '' : ' disabled'}>${icon('undo')}</button>`
        : '';
    const T = TOOLS.find(t => t[0] === tool);
    let h = `<b>${esc(T[1].split(':')[0])}</b>`,
      hintText = '';
    const shapeOpts = () => {
      let s = sel2(
        'shape',
        tool === 'line' ? Object.fromEntries(Object.entries(SHAPES).filter(([k]) => k !== 'blob' && k !== 'brush')) : SHAPES,
        opt.shape
      );
      if (tool === 'area') {
        if (opt.shape === 'brush')
          s += `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="40" step="0.5" data-mmo="abw" value="${opt.abw}"></label>`;
        s += `<select data-mmo="amode" title="Что делать, если новая область касается такой же"><option value="join"${opt.amode !== 'over' ? ' selected' : ''}>Продолжать кусок</option><option value="over"${opt.amode === 'over' ? ' selected' : ''}>Поверх отдельно</option></select>`;
      }
      if (opt.shape === 'poly' || opt.shape === 'star')
        s += num('sides', opt.shape === 'star' ? 'Лучей' : 'Углов', ' min="3" max="24" step="1"');
      if (opt.shape === 'pts') s += ck2('smooth', 'Сглаживать');
      return s;
    };
    const shapeHint = () =>
      tool === 'area' && opt.shape === 'brush'
        ? 'Веди кистью: мазок той же местности продолжает кусок, общий контур один. Alt — стереть эту местность. «Поверх отдельно» — новый кусок своим контуром'
        : opt.shape === 'pts'
          ? 'Щелкай, чтобы ставить точки; двойной щелчок или Enter — готово. Можно рисовать от руки, не отпуская кнопку'
          : opt.shape === 'rect' || opt.shape === 'ellipse'
            ? 'Тяни от одного угла к другому. С Shift получится квадрат или круг'
            : 'Тяни от центра наружу: чем дальше, тем больше; куда тянешь — туда и повернется';
    if (tool === 'area')
      h += `${sel2('area', AREAS, opt.area)}${shapeOpts()}<label class="f inl">Узор${patSelect('data-mmo="apat"', opt.apat || '')}</label>${colIn(key, 'Заливка', 'fill')}${colIn(key, 'Обводка', 'stroke')}${swatches()}${reset}${hint(shapeHint())}`;
    if (tool === 'line')
      h += `${sel2('line', LINES, opt.line)}${shapeOpts()}${colIn(key, 'Цвет', 'color')}<label class="f inl">Ширина<input type="number" min="0" max="80" step="0.5" data-mmc="w" value="${(opt.col[key] || {}).w || ''}" placeholder="авто"></label>${swatches()}${reset}${hint(
        opt.line === 'river' && opt.shape === 'pts' ? 'Рисуй реку от истока к устью — к устью она станет шире' : shapeHint()
      )}`;
    const pm = `<select data-mmo="pmode"><option value="rect"${opt.pmode === 'rect' ? ' selected' : ''}>Прямоугольником</option><option value="ellipse"${opt.pmode === 'ellipse' ? ' selected' : ''}>Овалом</option><option value="brush"${opt.pmode === 'brush' ? ' selected' : ''}>Кистью</option></select>`;
    const br = (max = 10) =>
      `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="${max}" step="0.5" data-mmo="brush" value="${opt.brush}"></label><select data-mmo="bshape"><option value="round"${opt.bshape === 'round' ? ' selected' : ''}>Круглая</option><option value="square"${opt.bshape === 'square' ? ' selected' : ''}>Квадратная</option></select>`;
    if (tool === 'floor')
      h += `${matSelect()}${pm}${opt.pmode === 'brush' ? br() : ''}${colIn(key, 'Оттенок', 'fill')}${swatches()}${reset}${hint('С Alt — стирать')}`;
    if (tool === 'height')
      h += `<select data-mmo="elev">${ELEV.map(v => `<option value="${v}"${opt.elev === v ? ' selected' : ''}>Уровень +${v}</option>`).join('')}</select>${pm}${
        opt.pmode === 'brush' ? br() : ''
      }${hint('Каждый следующий уровень выше предыдущего, тень и обрыв растут. С Alt — стирать')}`;
    if (tool === 'room')
      h += `<select data-mmo="furn" title="Обставить новую комнату значками по теме"><option value="">Без обстановки</option><optgroup label="Картинки по назначению">${Object.entries(
        G$.HouseGen ? G$.HouseGen.TYPES : {}
      )
        .map(([k, v]) => `<option value="purpose:${k}"${opt.furn === 'purpose:' + k ? ' selected' : ''}>${v[0]}</option>`)
        .join('')}</optgroup><optgroup label="Значки">${Object.entries(ROOM_THEMES)
        .map(([k, v]) => `<option value="${k}"${opt.furn === k ? ' selected' : ''}>${v[0]}</option>`)
        .join(
          ''
        )}</optgroup></select>${lastFurn ? '<button type="button" class="btn ghost sm" data-mmrefurn="1" title="Расставить обстановку последней комнаты заново">Перегенерировать</button>' : ''}<select data-mmo="rshape"><option value="rect"${opt.rshape === 'rect' ? ' selected' : ''}>Прямоугольная</option><option value="ellipse"${opt.rshape === 'ellipse' ? ' selected' : ''}>Круглая</option></select>${
        opt.rshape === 'rect'
          ? num('rrad', 'Скругление углов, кл.', ' min="0" max="10" step="0.5" title="Радиус скругления углов комнаты"')
          : ''
      }${dstyle()}${hint(
        M.nums
          ? 'Соседние комнаты сливаются в одну, стены идут по краю. Новая комната получает номер. С Alt — стирать'
          : 'Соседние комнаты сливаются в одну, стены идут по краю. С Alt — стирать'
      )}`;
    if (tool === 'deco')
      h += `<select data-mmo="deco"><option value="scale"${opt.deco === 'scale' ? ' selected' : ''}>Линейка масштаба</option>${Object.entries(
        COMPASS
      )
        .map(([k, n]) => `<option value="${k}"${opt.deco === k ? ' selected' : ''}>Роза ветров: ${n.toLowerCase()}</option>`)
        .join('')}</select>${
        opt.deco === 'scale'
          ? `${num('decoCells', 'Длина, кл.', ' min="1" max="100" step="1"')}${num('decoK', 'Крупность ×', ' min="0.5" max="10" step="0.5"')}${hint(`Клетка карты — ${unitText()}: поменять можно справа, в свойствах карты. Щелкни, где начнется линейка`)}`
          : `${num('decoSize', 'Размер, кл.', ' min="1" max="40" step="0.5"')}${hint('Щелкни, куда поставить розу ветров. Повернуть и изменить размер можно и потом, в свойствах')}`
      }`;
    if (tool === 'route') h += routeOpts(hint);
    if (tool === 'river')
      h += hint(
        hasElev()
          ? 'Щелкни у истока: вода стечет по высотам вниз до края карты или до низины. Получится обычная линия-река'
          : 'Сначала подними местность инструментом «Высота»: река стекает с высоких уровней на низкие'
      );
    if (tool === 'brush') h += `${br(6)}${dstyle()}${hint('С Alt — стирать')}`;
    if (tool === 'door') h += hint('Щелкни у стены комнаты — появится дверь, щелкни еще раз — уберется. На столе ее можно будет открыть.');
    if (tool === 'sprite')
      h += `<label class="f inl">Размер<input type="number" min="12" max="4000" step="4" data-mmo="spriteSize" value="${opt.spriteSize}"></label><label class="f inl">Густота<input type="range" min="0.2" max="1.5" step="0.1" data-mmo="scatter" value="${opt.scatter}"></label><select data-mmo="smode" title="Как ставить значки, если тянуть мышь"><option value="scatter"${opt.smode !== 'path' ? ' selected' : ''}>Россыпью</option><option value="path"${opt.smode === 'path' ? ' selected' : ''}>Цепочкой вдоль линии</option></select><label class="f inl" title="Каждый значок повернется на случайный угол в этих пределах">Поворот ±<input type="number" min="0" max="180" step="15" data-mmo="srot" value="${opt.srot || 0}"></label><label class="f inl" title="Насколько значки в россыпи различаются по размеру">Размер ±%<input type="number" min="0" max="60" step="5" data-mmo="svar" value="${opt.svar ?? 20}"></label>${colIn(key, 'Линии', 'color')}${colIn(key, 'Заливка', 'fill')}${swatches()}${reset}${hint(opt.smode === 'path' ? 'Значок выбери справа. Веди мышью — значки встанут цепочкой по линии: забор, деревья вдоль дороги, камни берега' : 'Значок выбери справа. Щелчок ставит один, если вести мышью — рассыплются несколько')}`;
    if (tool === 'asset')
      h += hint(
        opt.asset
          ? 'Щелчок ставит выбранный ассет. Размер и стиль — в разделе «Ассеты» справа; у поставленного — размер и поворот в свойствах'
          : 'Выбери картинку в разделе «Ассеты» справа'
      );
    if (tool === 'text') h += `${sel2('label', LABELS, opt.label)}${colIn(key, 'Цвет', 'color')}${swatches()}${reset}`;
    if (tool === 'select')
      h += `${sel && findItem(sel) ? swatches() : ''}${hint(
        'Тяни предмет, чтобы переместить. У линии или области можно тянуть точки, «+» или двойной щелчок по контуру добавляет точку, Alt+щелчок убирает; у выбранной точки — рычаги изгиба (Alt — одна сторона, Alt+щелчок по рычагу — сброс). Ctrl+C и Ctrl+V — копировать и вставить, Ctrl+D — копия, Delete — удалить'
      )}`;
    if (tool === 'grab') h += hint('Обведи рамкой то, что нарисовал, — сохранится как твой значок или узор');
    if (tool === 'pin')
      h += hint('Щелкни по карте и выбери страницу лора. Потом щелчок по метке в режиме выбора покажет начало страницы и откроет ее');
    if (tool === 'pan')
      h += hint('Колесо — приблизить или отдалить. Правой или средней кнопкой мыши карту можно двигать в любом инструменте');
    o.innerHTML = h;
    // подсказка — строкой внизу холста: панель над картой не меняет высоту, холст не прыгает
    const hb = $('.mm-hint', root);
    if (hb) hb.textContent = hintText;
  }
  const unitText = () => {
    const u = unitOf(M);
    return u.v ? `${fmtNum(u.v)} ${u.n}` : 'пока не задано';
  };
  const hasElev = () => M.layers.some(L => Object.keys(L.elev || {}).length);
  // путь по гексам: сколько в гексе и темп в день вводит пользователь; итог рисуемого пути — в [data-mmroute]
  function routeOpts(hint) {
    if (M.grid.type !== 'hex') return hint('Путь по гексам — для карты с сеткой шестиугольников: сетку можно поменять справа');
    const u = unitOf(M);
    return `<label class="f inl">Гекс =<input type="number" min="0" step="any" data-mmm="unit" value="${u.v || ''}" placeholder="?"></label><input class="mm-un" data-mmm="unitName" value="${esc(u.n)}" title="Единица расстояния"><label class="f inl" title="Сколько отряд проходит за день — по правилам твоей игры">В день, ${u.v ? esc(u.n) : 'гексов'}<input type="number" min="0" step="any" data-mmm="pace" value="${M.pace || ''}" placeholder="?"></label><b class="mm-route" data-mmroute="1">${draft && draft.route ? routeInfo(draft.pts) : ''}</b>${hint(
      'Щелкай по гексам пути; двойной щелчок или Enter — готово. Выбранная линия на этой карте тоже показывает гексы и дни'
    )}`;
  }
  // итог пути: гексы, расстояние (если задано, сколько в гексе) и дни (если задан темп)
  function routeInfo(P) {
    const n = hexSteps(P, M.cell),
      u = unitOf(M),
      pace = Number(M.pace) || 0;
    let s = `Гексов: ${n}`;
    if (u.v) s += ` · ${fmtNum(n * u.v)} ${u.n}`;
    if (pace > 0) s += ` · дней: ${fmtNum(Math.round(((u.v ? n * u.v : n) / pace) * 10) / 10)}`;
    return s;
  }
  const hexSnap = p => hexXY(hexAt(p[0], p[1], M.cell), M.cell);
  const dstyle = () => {
    const st = dst(M);
    return `<label class="f inl">Стиль<select data-mmo="dstyle">${Object.entries(DSTYLE)
      .map(([k, v]) => `<option value="${k}"${(M.dstyle || 'paper') === k ? ' selected' : ''}>${v.name}</option>`)
      .join(
        ''
      )}</select></label><label class="f inl">Пол<input type="color" data-mmd="floor" value="${st.floor}"></label><label class="f inl">Стены<input type="color" data-mmd="wall" value="${st.wall}"></label><label class="f inl">Фон<input type="color" data-mmd="bg" value="${st.bg}"></label>`;
  };
  // правая панель: карта, слои, значки, свойства выбранного
  // ---------- вложенные карты («матрешка»): мир → материк → зона → подробная карта ----------
  // хлебные крошки «Мир › Материк › Зона»: щелчок открывает эту карту
  function crumbsHTML() {
    const C = MapNest.chain(store.maps, M.id);
    if (C.length < 2 && !MapNest.children(store.maps, M.id).length) return '';
    const kids = MapNest.children(store.maps, M.id);
    return `<nav class="mm-crumbs" aria-label="Вложенность карт">${C.map((m, i) =>
      i === C.length - 1
        ? `<b>${esc(m.name)}</b>`
        : `<button type="button" class="mm-crumb" data-mmcrumb="${esc(m.id)}">${esc(m.name)}</button>`
    ).join('<span class="muted"> › </span>')}${
      kids.length
        ? `<div class="small muted">Вложены: ${kids.map(k => `<button type="button" class="mm-crumb" data-mmcrumb="${esc(k.id)}">${esc(k.name)}</button>`).join(', ')}</div>`
        : ''
    }</nav>`;
  }
  // блок «Вложенная карта» у выбранного предмета: открыть, связать с картой, создать новую, снять связь
  function nestBlock(it) {
    const cur = it.child && MapNest.byId(store.maps, it.child);
    if (cur)
      return `<div class="mm-blk-in mm-nest"><label class="small muted">Вложенная карта</label><div class="row gap"><b>${esc(cur.name)}</b></div><div class="row gap wrap"><button type="button" class="btn sm" data-mmnest="open">Открыть</button><button type="button" class="btn ghost sm" data-mmnest="unlink" title="Связь снимется, карты останутся">Убрать связь</button></div><p class="small muted">Двойной щелчок по этому предмету тоже открывает карту.</p></div>`;
    const free = store.maps.filter(m => MapNest.canLink(store.maps, M.id, m.id).ok);
    return `<div class="mm-blk-in mm-nest"><label class="small muted">Вложенная карта</label>${
      free.length
        ? `<div class="row gap wrap"><select data-mmnestmap="1" aria-label="Существующая карта">${free.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select><button type="button" class="btn ghost sm" data-mmnest="link">Связать</button></div>`
        : ''
    }<div class="row gap wrap"><select data-mmnestkind="1" aria-label="Вид новой карты">${Object.entries(KINDS)
      .map(([k, K]) => `<option value="${k}"${k === (MapNest.KIND_NEXT[M.kind] || 'battle') ? ' selected' : ''}>${esc(K.name)}</option>`)
      .join(
        ''
      )}</select><button type="button" class="btn sm" data-mmnest="new" title="Создать карту и привязать к этому предмету">Создать вложенную</button></div></div>`;
  }
  // отметка связанных предметов на карте: пунктирное кольцо и значок «⤵» (только в редакторе, в выгрузку не попадает)
  function nestMarks() {
    if (!M) return '';
    return MapNest.linksOf(store.maps, M)
      .map(l => {
        const [x1, y1, x2, y2] = l.anchor.box,
          p = 5 / view.s,
          r = 9 / view.s;
        return `<g class="mm-nestmark" pointer-events="none"><rect x="${x1 - p}" y="${y1 - p}" width="${x2 - x1 + 2 * p}" height="${y2 - y1 + 2 * p}" rx="${p}" fill="none" stroke="#f0c36a" stroke-width="${1.6 / view.s}" stroke-dasharray="${5 / view.s} ${4 / view.s}"/><circle cx="${x2 + p}" cy="${y1 - p}" r="${r}" fill="#f0c36a" stroke="#0e1a20" stroke-width="${1 / view.s}"/><text x="${x2 + p}" y="${y1 - p}" font-size="${12 / view.s}" text-anchor="middle" dominant-baseline="central" fill="#0e1a20">⤵</text></g>`;
      })
      .join('');
  }
  // открыть другую карту редактором (с записью текущей)
  async function gotoMap(id) {
    if (!MapNest.byId(store.maps, id)) return;
    await flush();
    edit(id);
  }
  function side() {
    const el = $('.mm-side', root);
    if (!el) return;
    const it = sel && findItem(sel);
    el.innerHTML = `<div class="mm-blk"><div class="row gap between"><button type="button" class="btn ghost sm" data-mmback="1" title="Назад к списку карт">${icon('u-chevron-left')}Все карты</button>${
      M.parent && MapNest.byId(store.maps, M.parent)
        ? `<button type="button" class="btn ghost sm" data-mmnestup="1" title="К родительской карте: ${esc(MapNest.byId(store.maps, M.parent).name)}">↑ Вверх</button>`
        : ''
    }</div>${crumbsHTML()}</div>${genBlock()}<div class="mm-blk">
      <label class="f">Название<input data-mmm="name" value="${esc(M.name)}"></label>
      <div class="grid2 small"><label class="f">Ширина, кл.<input type="number" min="4" max="2000" data-mmm="cw" value="${Math.round(M.w / M.cell)}"></label><label class="f">Высота, кл.<input type="number" min="4" max="2000" data-mmm="ch" value="${Math.round(M.h / M.cell)}"></label></div>
      <div class="grid2 small"><label class="f">Сетка<select data-mmm="grid">${[
        ['square', 'Квадраты'],
        ['hex', 'Гексы'],
        ['none', 'Без сетки'],
      ]
        .map(([k, n]) => `<option value="${k}"${M.grid.type === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label>
      ${M.kind === 'dungeon' ? '' : `<label class="f">Фон<input type="color" data-mmm="bg" value="${M.bg}"></label>`}</div>
      <label class="f">Фактура бумаги<input type="range" min="0" max="1" step="0.1" data-mmm="tex" value="${M.tex || 0}"></label>
      <label class="f" title="Размер узоров леса, гор и воды на всей карте">Масштаб узоров<input type="number" min="0.1" max="100" step="0.1" data-mmm="patK" value="${M.patK || 1}"></label>
      <div class="grid2 small"><label class="f" title="Сколько в одной клетке: по этому числу линейка масштаба и путь по гексам считают расстояние">Размер клетки<input type="number" min="0" step="any" data-mmm="unit" value="${unitOf(M).v || ''}" placeholder="не задано"></label><label class="f">Единица<input data-mmm="unitName" value="${esc(unitOf(M).n)}"></label></div>
      <div class="row gap mm-exp"><button type="button" class="btn sm" data-mmex="table">${icon('u-table')}На стол</button><button type="button" class="btn ghost sm" data-mmex="png">PNG</button><button type="button" class="btn ghost sm" data-mmex="svg">SVG</button><button type="button" class="btn ghost sm" data-mmex="print" title="Печать в настоящем масштабе: клетка — дюйм или 25 мм, на нескольких листах">${icon('u-print')}Печать</button><button type="button" class="btn ghost sm" data-mmex="3d" title="Трехмерный вид карты: рельеф из гор, холмов и воды, наклон, поворот и масштаб (map-3d.js)">3D</button></div></div>
      ${lookBlock()}${keyBlock()}
      <div class="mm-blk"><div class="row between"><h4>Слои</h4><button type="button" class="x" data-mmladd="1" title="Новый слой">${icon('plus')}</button></div>
      <ul class="mm-layers">${[...M.layers]
        .reverse()
        .map(
          L => `<li class="${L.id === M.active ? 'on' : ''}" data-mml="${L.id}" draggable="true" title="Перетащи, чтобы поменять порядок слоев"><button type="button" class="x" data-mmlvis="${L.id}" title="${L.visible === false ? 'Показать' : 'Скрыть'}">${icon(L.visible === false ? 'close' : 'vision')}</button>\
<button type="button" class="mm-ln" data-mmlact="${L.id}" title="Сделать текущим; двойной щелчок — переименовать">${esc(L.name)}<small>${L.items.length + (L.cells || []).length + Object.keys(L.mat || {}).length + Object.keys(L.elev || {}).length ? ` · ${L.items.length}${(L.cells || []).length || Object.keys(L.mat || {}).length || Object.keys(L.elev || {}).length ? ' + участки' : ''}` : ''}</small></button>\
<button type="button" class="x" data-mmlup="${L.id}" title="Выше">▲</button><button type="button" class="x" data-mmldn="${L.id}" title="Ниже">▼</button><button type="button" class="x" data-mmllock="${L.id}" title="${L.locked ? 'Слой закрыт от правки: нажми, чтобы открыть' : 'Слой открыт: нажми, чтобы закрыть от правки'}">${icon(L.locked ? 'u-lock' : 'u-unlock')}</button><button type="button" class="x" data-mmldel="${L.id}" title="Удалить слой">${icon('delete')}</button></li>`
        )
        .join('')}</ul></div>
      ${
        it
          ? `<div class="mm-blk"><h4>Выбрано: ${esc(itemName(it))}</h4>${props(it)}${['area', 'pin', 'sprite', 'asset', 'label'].includes(it.t) ? nestBlock(it) : ''}<div class="row gap"><button type="button" class="btn ghost sm" data-mmdup="1">Копия</button><button type="button" class="btn ghost sm" data-mmup="1">Выше</button><button type="button" class="btn ghost sm" data-mmdn="1">Ниже</button><button type="button" class="btn danger sm" data-mmdelit="1">Убрать</button></div>${
              it.t !== 'door'
                ? `<button type="button" class="btn ghost sm" data-mmtplit="1" title="Сделать из этого предмета свой значок или узор">Сохранить как значок или узор</button>`
                : ''
            }</div>`
          : ''
      }
      ${texBlock(it)}${assetsBlock()}
      <div class="mm-blk mm-sprblk" data-mmkeep="spr"></div>
      ${
        Object.keys(lib().pat).length
          ? `<div class="mm-blk"><h4>Мои узоры</h4><p class="muted small">Щелкни, чтобы залить узором выбранную область или красить им пол. Правый щелчок — удалить узор.</p>${Object.entries(
              userPatGroups()
            )
              .map(
                ([g, L]) =>
                  `<div class="mm-sprh muted small">${esc(g)}</div><div class="mm-sprs">${L.map(([k, n]) => {
                    const v = lib().pat[k],
                      w = v.vb[2] * 2,
                      hh = v.vb[3] * 2;
                    return `<button type="button" class="mm-spr own${opt.mat === k && tool === 'floor' ? ' on' : ''}" data-mmupat="${k}" title="${esc(n)}"><svg viewBox="0 0 ${w} ${hh}" preserveAspectRatio="xMidYMid slice"><rect width="${w}" height="${hh}" fill="${v.fill || '#a9bcc4'}"/><rect width="${w}" height="${hh}" fill="url(#mm-p-${k})"/></svg></button>`;
                  }).join('')}</div>`
              )
              .join('')}</div>`
          : ''
      }`;
    sprBlock(el);
    sprFilter();
  }
  // блок «Значки» — сотни картинок SVG: собирается один раз (и заново, только когда меняются свои значки),
  // при перерисовке боковой панели переносится готовым узлом; меняется лишь выделение текущего значка
  let sprNode = null,
    sprKey = '';
  function sprBlock(el) {
    const slot = el.querySelector('[data-mmkeep="spr"]');
    if (!slot) return;
    const key = Object.keys(lib().spr).join(',');
    if (!sprNode || sprKey !== key) {
      sprKey = key;
      sprNode = document.createElement('div');
      sprNode.className = 'mm-blk mm-sprblk';
      sprNode.innerHTML = `<div class="row between"><h4>Значки</h4><button type="button" class="btn ghost sm" data-mmt="grab" title="Обвести рамкой нарисованное и сохранить своим значком или узором">Свой значок</button></div><input class="mm-sq" data-mmsq="1" type="search" placeholder="Найти значок" value="">${sprCats()
        .map(
          c =>
            `<div class="mm-sprh muted small">${esc(c)}</div><div class="mm-sprs">${sprIn(c)
              .map(
                ([k, name, svg, own]) =>
                  `<button type="button" class="mm-spr${own ? ' own' : ''}" data-mmspr="${k}" title="${esc(name)}${own ? ' (свой; правый щелчок — удалить)' : ''}">${svg}</button>`
              )
              .join('')}</div>`
        )
        .join('')}`;
    }
    const q = sprNode.querySelector('.mm-sq');
    if (q && q.value !== sprQ && document.activeElement !== q) q.value = sprQ;
    for (const b of sprNode.querySelectorAll('.mm-spr.on')) b.classList.remove('on');
    if (tool === 'sprite' && opt.sprite) {
      const b = sprNode.querySelector(`[data-mmspr="${CSS.escape(opt.sprite)}"]`);
      if (b) b.classList.add('on');
    }
    slot.replaceWith(sprNode);
  }
  // категории значков: встроенные, затем свои новые
  // строка поиска по значкам (как поиск ассетов в Dungeondraft): по названию и категории
  let sprQ = '';
  function sprFilter() {
    const q = sprQ.trim().toLowerCase();
    for (const box of root.querySelectorAll('.mm-sprs')) {
      const h = box.previousElementSibling,
        cat = (h ? h.textContent : '').toLowerCase();
      let n = 0;
      for (const b of box.querySelectorAll('.mm-spr')) {
        const hit = !q || b.title.toLowerCase().includes(q) || cat.includes(q);
        b.hidden = !hit;
        if (hit) n++;
      }
      box.hidden = !n;
      if (h) h.hidden = !n;
    }
  }
  const sprCats = () => [...new Set([...Object.values(SPR).map(s => s[1]), ...Object.values(lib().spr).map(v => v.cat)])];
  // значки категории: [id, название, картинка, свой ли]
  const sprIn = c => [
    ...Object.entries(SPR)
      .filter(([, v]) => v[1] === c)
      .map(([k, v]) => [k, v[0], `<svg viewBox="0 0 100 100" style="color:#1d2c33;--mm2:#a9c0c9">${v[2]}</svg>`, false]),
    ...Object.entries(lib().spr)
      .filter(([, v]) => v.cat === c)
      .map(([k, v]) => [k, v.name, `<svg viewBox="0 0 100 100"><use href="#mm-s-${k}" width="100" height="100"/></svg>`, true]),
  ];
  function itemName(it) {
    if (it.t === 'area') return (AREAS[it.kind] || {}).name || 'Область';
    if (it.t === 'line') return (LINES[it.kind] || {}).name || 'Линия';
    if (it.t === 'sprite') return sprName(it.s) || 'Значок';
    if (it.t === 'asset') return assetName(it.src);
    if (it.t === 'label') return 'Подпись';
    if (it.t === 'door') return 'Дверь';
    if (it.t === 'pin') return 'Метка лора';
    if (it.t === 'room') return 'Комната ' + (roomNums(M).get(it.id) || '');
    if (it.t === 'scale') return 'Линейка масштаба';
    if (it.t === 'compass') return 'Роза ветров';
    return it.t;
  }
  function props(it) {
    const f = (k, l, v, type = 'number', ex = '') =>
        `<label class="f">${l}<input type="${type}" data-mmp="${k}" value="${esc(v ?? '')}"${ex}></label>`,
      kinds = (obj, cur) =>
        `<label class="f">Вид<select data-mmp="kind">${Object.entries(obj)
          .map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${v.name}</option>`)
          .join('')}</select></label>`,
      chk = (k, l, on) => `<label class="chk"><input type="checkbox" data-mmp="${k}"${on ? ' checked' : ''}><span>${l}</span></label>`,
      opac = v => f('op', 'Прозрачность', v ?? 1, 'range', ' min="0.1" max="1" step="0.05"'),
      rough = () =>
        `<label class="f">${it.t === 'line' ? 'Извилистость' : 'Неровный край'}<select data-mmp="rough">${[
          'нет',
          'слабая',
          'средняя',
          'сильная',
        ]
          .map((n, i) => `<option value="${i}"${(it.rough || 0) === i ? ' selected' : ''}>${n}</option>`)
          .join('')}</select></label>`,
      // поворот, размер, отражение — для фигур из точек и значков
      tf = `<div class="mm-tf"><span class="muted small">Повернуть, размер, отразить</span><div class="row gap">${[
        ['rl', '⟲ 15°', 'Повернуть против часовой'],
        ['rr', '⟳ 15°', 'Повернуть по часовой'],
        ['dn', '−10%', 'Меньше'],
        ['up', '+10%', 'Больше'],
        ['fh', '⇋', 'Отразить слева направо'],
        ...(it.pts ? [['fv', '⇅', 'Отразить сверху вниз']] : []),
      ]
        .map(([k, l, t]) => `<button type="button" class="btn ghost sm" data-mmtf="${k}" title="${t}">${l}</button>`)
        .join('')}</div></div>`,
      grid2 = (...x) => `<div class="grid2 small">${x.join('')}</div>`;
    if (it.t === 'area') {
      const A = AREAS[it.kind] || AREAS.land;
      return `${kinds(AREAS, it.kind)}${grid2(`<label class="f">Узор${patSelect('data-mmp="pat"', it.pat || '')}</label>`, f('pk', 'Масштаб узора ×', it.pk || 1, 'number', ' min="0.1" max="100" step="0.1"'))}${grid2(
        f('fill', 'Заливка', it.fill || A.fill, 'color'),
        f('stroke', 'Обводка', it.stroke || (A.stroke === 'none' ? '#0e1a20' : A.stroke), 'color')
      )}${grid2(
        f('sw', 'Толщина обводки', it.sw ?? (A.stroke === 'none' ? 0 : 1.6), 'number', ' min="0" max="40" step="0.5"'),
        f('elev', 'Высота (тень), 0–5', it.elev || 0, 'number', ' min="0" max="5" step="1"')
      )}${opac(it.op ?? A.op)}${rough()}${chk('smooth', 'Сглаживать углы', it.smooth !== false)}<p class="muted small">Точек: ${it.pts.length}${it.rings ? `, еще контуров: ${it.rings.length}` : ''}. Тяни точки на карте, «+» добавляет новую.</p>${tf}<div class="mm-tf"><span class="muted small">С другой областью</span><div class="row gap"><button type="button" class="btn ghost sm" data-mmbool="add" title="Слить с другой областью в одну: щелкни по ней после этой кнопки">Объединить</button><button type="button" class="btn ghost sm" data-mmbool="cut" title="Вырезать из этой области другую: щелкни по ней после этой кнопки (озеро в острове, поляна в лесу)">Вычесть</button></div></div>`;
    }
    if (it.t === 'line') {
      const Ln = LINES[it.kind] || LINES.road;
      return `${kinds(LINES, it.kind)}${grid2(
        f('color', 'Цвет', it.color || Ln.color, 'color'),
        f('w', 'Ширина', it.w || Math.round(((Ln.w * M.cell) / 50) * 2) / 2, 'number', ' min="0.5" max="80" step="0.5"')
      )}${opac(it.op ?? Ln.op)}${rough()}${chk('smooth', 'Сглаживать (кривая)', it.smooth !== false)}${chk('closed', 'Замкнуть', !!it.closed)}<p class="muted small">Точек: ${it.pts.length}. Тяни точки на карте, «+» добавляет новую.</p>${
        M.grid.type === 'hex' ? `<p class="small"><b>${routeInfo(it.pts)}</b></p>` : ''
      }${tf}`;
    }
    if (it.t === 'room') {
      const { p, title } = loreOf(it);
      return `${f('note', 'Заметка (видит только ведущий)', it.note, 'text')}<div class="row gap"><button type="button" class="btn ghost sm" data-mmrlink="${it.id}">${it.page ? 'Другая страница лора' : 'Связать с лором'}</button>${
        it.page && p ? `<button type="button" class="btn sm" data-mmropen="${it.id}">${esc(title)}</button>` : ''
      }</div>${f('size', 'Размер номера', it.size || Math.round(Math.max(18, M.cell * 0.7)), 'number', ' min="10" max="200" step="2"')}`;
    }
    if (it.t === 'scale' || it.t === 'compass') {
      const D = sprDef(M),
        cols = grid2(f('color', 'Линии', it.color || D.color, 'color'), f('fill', 'Заливка', it.fill || D.fill, 'color'));
      if (it.t === 'scale')
        return `${grid2(f('cells', 'Длина, клеток', it.cells || 5, 'number', ' min="1" max="100" step="1"'), f('k', 'Крупность ×', it.k || 1, 'number', ' min="0.5" max="10" step="0.5"'))}<p class="muted small">Клетка карты — ${unitText()}: поменять можно в свойствах карты.</p>${cols}`;
      return `<label class="f">Вид<select data-mmp="style">${Object.entries(COMPASS)
        .map(([k, n]) => `<option value="${k}"${(it.style || 'arrow') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label>${grid2(
        f('size', 'Размер', it.size || 120, 'number', ' min="20" max="4000" step="10"'),
        f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="5"')
      )}${cols}${tf}`;
    }
    if (it.t === 'asset') {
      // ракурс: рисунок (3/4) или сверху, и замена картинки другой из той же группы и стиля
      const cv = viewOf(it.src),
        alts = groupOf(it.src) ? altList(it.src, cv).slice(0, 36) : [],
        other = groupOf(it.src) && altList(it.src, cv === 'top' ? 'art' : 'top').length;
      return `${grid2(f('size', 'Размер', it.size || M.cell, 'number', ' min="8" max="4000" step="2"'), f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="5"'))}${opac(it.op)}${
        groupOf(it.src)
          ? `<div class="mm-blk-in"><label class="small muted">Ракурс</label>${other ? viewSeg(cv, 'data-mmiv', 'Показать этот предмет в другом ракурсе') : groupOf(it.src) === 'rubble' ? '<p class="small muted">У обломков нет вида сверху: картинки одни для всех ракурсов.</p>' : ''}<div class="mm-sprs mm-assets">${alts
              .map(
                p =>
                  `<button type="button" class="mm-spr${it.src === p ? ' on' : ''}" data-mmswap="${esc(p)}" title="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
              )
              .join('')}</div></div>`
          : ''
      }${tf}`;
    }
    if (it.t === 'sprite') {
      const D = sprDef(M);
      return `${grid2(f('size', 'Размер', it.size || 48, 'number', ' min="8" max="4000" step="2"'), f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="15"'))}${grid2(
        f('color', 'Линии', it.color || D.color, 'color'),
        f('fill', 'Заливка', it.fill || D.fill, 'color')
      )}${opac(it.op)}${tf}`;
    }
    if (it.t === 'label') {
      const T = LABELS[it.kind] || LABELS.place;
      return `${f('text', 'Текст', it.text, 'text')}${kinds(LABELS, it.kind)}${grid2(
        f('size', 'Размер шрифта', it.size || T.size, 'number', ' min="6" max="300"'),
        f('rot', 'Поворот, °', it.rot || 0, 'number', ' min="-180" max="180" step="5"')
      )}${f('color', 'Цвет', it.color || T.color, 'color')}`;
    }
    if (it.t === 'pin') {
      const { b, p, title } = loreOf(it),
        txt = p
          ? (p.html || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          : '';
      return `<p><b>${esc(title)}</b>${b ? ` <small class="muted">${esc(b.name)}</small>` : ''}</p>${
        p
          ? `<p class="small">${esc(txt.slice(0, 280))}${txt.length > 280 ? '…' : txt ? '' : '<span class="muted">Страница пока пустая.</span>'}</p>`
          : '<p class="muted small">Страница не найдена: возможно, ее удалили.</p>'
      }<div class="row gap">${p ? '<button type="button" class="btn sm" data-mmpin="open">Открыть страницу</button>' : ''}<button type="button" class="btn ghost sm" data-mmpin="re">Другая страница</button></div>${grid2(
        f('size', 'Размер', it.size || Math.round(Math.max(30, M.cell * 0.9)), 'number', ' min="10" max="300" step="2"'),
        f('color', 'Цвет', it.color || '#2aa7c9', 'color')
      )}`;
    }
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
  const isClosed = it => it.t === 'area' || !!it.closed;
  // рамка элемента в координатах карты: getBBox не учитывает transform самого элемента (значки, подписи, розы ветров)
  function boxOf(el) {
    const b = el.getBBox(),
      t = el.transform && el.transform.baseVal.consolidate();
    if (!t) return b;
    const { a, b: mb, c, d, e, f } = t.matrix,
      P = [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x, b.y + b.height],
        [b.x + b.width, b.y + b.height],
      ].map(([x, y]) => [a * x + c * y + e, mb * x + d * y + f]),
      xs = P.map(q => q[0]),
      ys = P.map(q => q[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }
  function selBox() {
    const g = $('.mm-selbox', root);
    if (!g) return;
    g.innerHTML = nestMarks();
    if (!sel) return;
    const el = svgEl().querySelector(`[data-id="${sel}"]`);
    if (!el || !el.getBBox) return;
    let h = '';
    try {
      const b = boxOf(el),
        p = 6 / view.s;
      h = `<rect x="${b.x - p}" y="${b.y - p}" width="${b.width + 2 * p}" height="${b.height + 2 * p}" fill="none" stroke="#34d6c8" stroke-width="${2 / view.s}" stroke-dasharray="${6 / view.s} ${4 / view.s}" pointer-events="none"/>`;
    } catch (e) {
      /* элемент вне экрана: рамки нет */
    }
    // точки линии или области: тянуть — двигать, «+» между ними — новая точка
    const it = findItem(sel);
    if (it && it.pts && tool === 'select') {
      const r = 5.5 / view.s,
        P = it.pts,
        n = P.length,
        segs = isClosed(it) ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = P[i],
          b = P[(i + 1) % n],
          mx = (a[0] + b[0]) / 2,
          my = (a[1] + b[1]) / 2;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) * view.s < 26) continue; // короткий отрезок: «+» мешал бы точкам
        h += `<g class="mm-vins" data-vins="${i}"><circle cx="${mx}" cy="${my}" r="${r * 0.9}" fill="#0e1a20" fill-opacity=".75" stroke="#34d6c8" stroke-width="${1.2 / view.s}"/><path d="M${mx - r * 0.5} ${my} H${mx + r * 0.5} M${mx} ${my - r * 0.5} V${my + r * 0.5}" stroke="#9fe8e0" stroke-width="${1.4 / view.s}"/></g>`;
      }
      // рычаги выбранного узла: тянуть — изгиб, Alt — одна сторона отдельно, Alt+щелчок — снова по сглаживанию
      if (vsel && vsel.id === it.id && vsel.i < n && it.smooth !== false && !it.rough) {
        const q = P[vsel.i],
          H = handlesOf(P, isClosed(it), vsel.i, it.hd),
          own = it.hd && it.hd[vsel.i];
        H.forEach((v, k) => {
          if (!v) return;
          const x = q[0] + v[0],
            y = q[1] + v[1];
          h += `<line x1="${q[0]}" y1="${q[1]}" x2="${x}" y2="${y}" stroke="${own ? '#5fb8ff' : '#9fe8e0'}" stroke-width="${1.6 / view.s}" pointer-events="none"/><circle class="mm-vh" data-vh="${vsel.i}|${k}" cx="${x}" cy="${y}" r="${r * 0.8}" fill="${own ? '#5fb8ff' : '#0e1a20'}" stroke="#5fb8ff" stroke-width="${1.6 / view.s}"><title>Рычаг изгиба: тяни. Alt — двигать одну сторону, Alt+щелчок — убрать свой изгиб</title></circle>`;
        });
      }
      h += P.map(
        (q, i) =>
          `<circle class="mm-vtx${vsel && vsel.id === it.id && vsel.i === i ? ' on' : ''}" data-vtx="${i}" cx="${q[0]}" cy="${q[1]}" r="${r}" fill="${vsel && vsel.id === it.id && vsel.i === i ? '#5fb8ff' : '#eef6f9'}" stroke="#1f8f86" stroke-width="${2 / view.s}"/>`
      ).join('');
    }
    g.innerHTML = nestMarks() + h;
  }
  // предмет-фигура из черновика ведения
  function shapeItem(d) {
    const pts = shapePts(d.shape, d.a, d.b, opt.sides, d.sq, d.seed),
      curve = d.shape === 'ellipse' || d.shape === 'blob',
      it = { t: d.of, kind: d.kind, pts, smooth: curve, ...d.col };
    if (d.of === 'line') it.closed = true;
    if (d.shape === 'blob') {
      it.rough = 1;
      it.seed = d.seed;
    }
    return it;
  }
  // временный предмет (рисуется сейчас) и контур кисти под мышью
  function tmp() {
    const g = $('.mm-tmp', root);
    if (!g) return;
    const w = 2 / view.s;
    if (!draft) {
      const ab = tool === 'area' && opt.shape === 'brush',
        br = hoverP && (ab || tool === 'brush' || ((tool === 'floor' || tool === 'height') && opt.pmode === 'brush'));
      if (!br) return void (g.firstChild && (g.innerHTML = ''));
      // курсор кисти — постоянный элемент: на каждое движение меняются только атрибуты (без разбора разметки в SVG)
      const r = ((ab ? Number(opt.abw) || 2 : opt.brush) * M.cell) / 2,
        [x, y] = hoverP,
        tag = opt.bshape === 'square' ? 'rect' : 'circle';
      let c = g.firstChild;
      if (!c || g.childNodes.length !== 1 || c.nodeName !== tag || !c.classList || !c.classList.contains('mm-bcur')) {
        g.innerHTML = '';
        c = document.createElementNS('http://www.w3.org/2000/svg', tag);
        c.setAttribute('class', 'mm-bcur');
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', '#34d6c8');
        c.setAttribute('pointer-events', 'none');
        g.appendChild(c);
      }
      c.setAttribute('stroke-width', w);
      if (tag === 'rect') {
        c.setAttribute('x', x - r);
        c.setAttribute('y', y - r);
        c.setAttribute('width', 2 * r);
        c.setAttribute('height', 2 * r);
      } else {
        c.setAttribute('cx', x);
        c.setAttribute('cy', y);
        c.setAttribute('r', r);
      }
      return;
    }
    if (draft.t === 'rect') {
      const [x1, y1, x2, y2] = draft.r,
        c = draft.erase ? '#ef4a5f' : '#34d6c8',
        a = `fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="${w}"`;
      g.innerHTML = draft.round
        ? `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.abs(x2 - x1) / 2}" ry="${Math.abs(y2 - y1) / 2}" ${a}/>`
        : `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" rx="${draft.rad || 0}" ${a}/>`;
      return;
    }
    if (draft.t === 'abrush') {
      const c = draft.erase ? '#ef4a5f' : draft.col.fill || (AREAS[draft.kind] || {}).fill || '#34d6c8';
      g.innerHTML = `<path d="${polyD(draft.pts.length > 1 ? draft.pts : [draft.pts[0], [draft.pts[0][0] + 0.01, draft.pts[0][1]]], false)}" fill="none" stroke="${c}" stroke-opacity=".55" stroke-width="${draft.w}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
      return;
    }
    if (draft.t === 'shape') {
      const it = shapeItem(draft);
      g.innerHTML =
        itemSVG({ ...it, id: 'tmp' }, M, false) +
        `<path d="${polyD(it.pts, true)}" fill="none" stroke="#34d6c8" stroke-width="${w}" stroke-dasharray="${4 / view.s}"/>`;
      return;
    }
    const P = draft.hover ? [...draft.pts, draft.hover] : draft.pts;
    if (!P.length) return void (g.innerHTML = '');
    if (draft.route) {
      const r = $('[data-mmroute]', root);
      if (r) r.textContent = routeInfo(P);
    }
    g.innerHTML =
      (draft.route ? routeHexes(P, w) : '') +
      itemSVG({ ...draft, pts: P, id: 'tmp' }, M, false) +
      `<path d="${polyD(P, false)}" fill="none" stroke="#34d6c8" stroke-width="${w}" stroke-dasharray="${4 / view.s}"/>${P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${3 / view.s}" fill="#34d6c8"/>`).join('')}`;
  }

  // ---------- мышь и клавиатура ----------
  let drag = null;
  // выбранный узел линии или области: у него видны рычаги изгиба
  let vsel = null;
  function toMap(e) {
    const s = svgEl(),
      m = s.getScreenCTM && s.getScreenCTM();
    // точный пересчет через матрицу экрана: верно, даже если размер холста поменялся после setView
    if (m) {
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return [q.x, q.y];
    }
    const r = s.getBoundingClientRect();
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
  // «вид» области: все, кроме формы — местность, цвета, узор (у сливаемых он одинаковый)
  const areaLook = x =>
    JSON.stringify(
      Object.entries(x)
        .filter(([k]) => !['id', 'pts', 'rings', 'smooth', 'rough', 'seed', 'hd'].includes(k))
        .sort(([a], [b]) => (a < b ? -1 : 1))
    );
  const bboxOf = it => {
    const P = [...it.pts, ...(it.rings || []).flat()];
    return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
  };
  const boxHit = (A, B, pad = 0) => A[0] - pad <= B[2] && B[0] - pad <= A[2] && A[1] - pad <= B[3] && B[1] - pad <= A[3];
  // новая область, касающаяся такой же на этом слое, сливается с ней в один кусок с общим контуром
  function joinSame(it) {
    const L = layer(),
      lk = areaLook(it),
      px = M.cell / 8,
      bb = bboxOf(it),
      same = L.items.filter(
        x => x !== it && x.t === 'area' && x.pts && areaLook(x) === lk && boxHit(bboxOf(x), bb, px) && areaBool(x, it, 'and', px)
      );
    if (!same.length) return null;
    const host = same[0];
    for (const x of [it, ...same.slice(1)]) {
      const R = areaBool(host, x, 'add', px);
      if (!R) continue;
      host.pts = R[0];
      if (R.length > 1) host.rings = R.slice(1);
      else delete host.rings;
      delete host.rough;
      delete host.hd;
      host.smooth = true;
      L.items = L.items.filter(y => y !== x);
    }
    if (sel === it.id) sel = host.id;
    persist();
    return host;
  }
  // мазок кисти области: новый кусок (сливается с такой же местностью) или стирание этой местности (Alt)
  function brushArea(d) {
    if (!canEdit() || !d.pts.length) return;
    const st = { brush: { pts: d.pts, w: d.w } },
      px = Math.min(M.cell / 8, d.w / 8);
    if (d.erase) {
      const L = layer(),
        sb = bboxOf({
          pts: d.pts.flatMap(p => [
            [p[0] - d.w / 2, p[1] - d.w / 2],
            [p[0] + d.w / 2, p[1] + d.w / 2],
          ]),
        }),
        hit = L.items.filter(x => x.t === 'area' && x.pts && x.kind === d.kind && boxHit(bboxOf(x), sb) && areaBool(x, st, 'and', px));
      if (!hit.length) return toast('Здесь нет этой местности на текущем слое');
      snapshot();
      for (const x of hit) {
        const R = areaBool(x, st, 'cut', px);
        if (!R) L.items = L.items.filter(y => y !== x);
        else {
          x.pts = R[0];
          if (R.length > 1) x.rings = R.slice(1);
          else delete x.rings;
          delete x.rough;
          delete x.hd;
          x.smooth = true;
        }
      }
      return persist();
    }
    const R = areaBool(null, st, 'add', px);
    if (!R) return;
    const it = addItem({ t: 'area', kind: d.kind, pts: R[0], ...(R.length > 1 ? { rings: R.slice(1) } : {}), smooth: true, ...d.col });
    if (!it) return;
    sel = null;
    if (opt.amode !== 'over') joinSame(it);
  }
  function addItem(it) {
    if (!canEdit()) return null;
    snapshot();
    it.id = uid();
    layer().items.push(it);
    persist();
    return it;
  }
  // выбранные до нанесения цвета (пустая ширина — по виду линии)
  function drawCol() {
    const c = picked();
    if (!c.w) delete c.w;
    if (tool === 'area' && opt.apat) c.pat = opt.apat;
    return c;
  }
  function finishDraft() {
    if (!draft) return;
    const d = draft;
    draft = null;
    const pts = d.free ? simplify(d.pts, 2.5 / view.s + 1) : d.pts;
    if (d.t === 'area' && pts.length >= 3) {
      const it = addItem({ t: 'area', kind: d.kind, pts, smooth: d.smooth, ...d.col });
      if (it && opt.amode !== 'over') joinSame(it);
    }
    if (d.t === 'line' && pts.length >= 2) {
      const it = addItem({ t: 'line', kind: d.kind, pts, smooth: d.smooth, ...d.col });
      if (it && d.route) {
        sel = it.id;
        toast(routeInfo(pts));
      }
    }
    paint();
    side();
  }
  const brushMode = () => tool === 'brush' || ((tool === 'floor' || tool === 'height') && opt.pmode === 'brush');
  function bindStage(cv) {
    // размер холста поменялся (панели, окно) — viewBox под новый размер без сдвига масштаба
    if (window.ResizeObserver && !cv._ro) {
      cv._ro = new ResizeObserver(() => setView());
      cv._ro.observe(cv);
    }
    cv.oncontextmenu = e => e.preventDefault();
    cv.onwheel = e => {
      e.preventDefault();
      const [mx, my] = toMap(e),
        k = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      view.s = Math.max(0.002, Math.min(64, view.s * k));
      const s = svgEl(),
        r = s.getBoundingClientRect();
      view.x = mx - (e.clientX - r.left) / view.s;
      view.y = my - (e.clientY - r.top) / view.s;
      setView();
      selBox();
      tmp();
    };
    let lastDown = null;
    cv.onpointerdown = e => {
      const p = toMap(e),
        now = Date.now(),
        dbl = !!lastDown && now - lastDown.t < 450 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 6;
      lastDown = dbl ? null : { t: now, x: e.clientX, y: e.clientY };
      cv.setPointerCapture(e.pointerId);
      // сдвиг: инструмент «Сдвиг», средняя или правая кнопка, пробел
      if (tool === 'pan' || e.button === 1 || e.button === 2 || spaceDown) {
        drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y };
        return;
      }
      if (e.button !== 0) return;
      const hitId = ((e.target.closest && e.target.closest('[data-id]')) || {}).dataset?.id;
      // двойной щелчок по предмету с вложенной картой — открыть ее
      if (dbl && !draft) {
        const L1 = hitId ? findItem(hitId) : null,
          lk = (L1 && L1.child && MapNest.byId(store.maps, L1.child) && { child: L1.child }) || MapNest.hitLink(store.maps, M, p[0], p[1]);
        if (lk) {
          drag = null;
          return void gotoMap(lk.child);
        }
      }
      if (tool === 'select') {
        // двойной щелчок по контуру выбранной фигуры — новая точка
        if (dbl && e.button === 0 && !(e.target.closest && e.target.closest('[data-vtx], [data-vh]')) && insertOnContour(p)) return;
        // щелчок рядом с контуром выбранной фигуры (снаружи) не снимает выбор: первый щелчок двойного
        if (
          !hitId &&
          sel &&
          e.button === 0 &&
          !(e.target.closest && e.target.closest('[data-vtx], [data-vins], [data-vh]')) &&
          insertOnContour(p, true)
        )
          return;
        // точки выбранной линии или области
        const vt = e.target.closest && e.target.closest('[data-vtx], [data-vins], [data-vh]'),
          cur = sel && findItem(sel);
        if (vt && cur && cur.pts) {
          const L = layerOf(sel);
          if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
          if (vt.dataset.vh !== undefined) {
            const [i, k] = vt.dataset.vh.split('|').map(Number);
            if (e.altKey && cur.hd && cur.hd[i]) {
              snapshot();
              delete cur.hd[i];
              persist();
              paint();
              return side();
            }
            drag = { vh: i, side: k, moved: false };
            return;
          }
          if (vt.dataset.vtx !== undefined) {
            const i = Number(vt.dataset.vtx);
            if (e.altKey) {
              if (cur.pts.length <= (isClosed(cur) ? 3 : 2)) return toast('Меньше точек у этой фигуры быть не может', 'bad');
              snapshot();
              cur.pts.splice(i, 1);
              hdShift(cur, i, -1);
              vsel = null;
              persist();
              paint();
              return side();
            }
            drag = { vtx: i, moved: false };
            vsel = { id: cur.id, i };
            paint();
            return;
          }
          const i = Number(vt.dataset.vins),
            a = cur.pts[i],
            b = cur.pts[(i + 1) % cur.pts.length];
          snapshot();
          cur.pts.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
          hdShift(cur, i + 1, 1);
          vsel = { id: cur.id, i: i + 1 };
          drag = { vtx: i + 1, moved: true };
          paint();
          return side();
        }
        // ожидается вторая область для объединения или вычитания
        if (boolOp) {
          const A = findItem(boolOp.id),
            B = hitId && findItem(hitId),
            op = boolOp.op;
          boolOp = null;
          if (A && B && B !== A && B.t === 'area') {
            const R = areaBool(A, B, op);
            if (!R && op === 'cut') return toast('Вторая область закрывает первую целиком — ничего не останется', 'bad');
            if (!R) return toast('Не получилось построить контур', 'bad');
            snapshot();
            A.pts = R[0];
            if (R.length > 1) A.rings = R.slice(1);
            else delete A.rings;
            delete A.rough;
            const L = layerOf(B.id);
            if (L) L.items = L.items.filter(x => x !== B);
            sel = A.id;
            persist();
            paint();
            toast(op === 'cut' ? 'Вычтено' : 'Объединено');
            tools();
            side();
            return selBox();
          }
          toast('Нужно щелкнуть по другой области', 'bad');
        }
        sel = hitId || null;
        if (sel) {
          const L = layerOf(sel);
          if (L && L.locked) {
            sel = null;
            toast(`Слой «${L.name}» закрыт от правки`, 'bad');
          } else drag = { move: true, from: p, moved: false };
        }
        tools();
        side();
        return selBox();
      }
      // шаблон: рамка без привязки к сетке
      if (tool === 'grab') {
        draft = { t: 'rect', r: [...p, ...p] };
        drag = { grab: true };
        return tmp();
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
        const kind = tool === 'area' ? opt.area : opt.line,
          shape = tool === 'line' && opt.shape === 'blob' ? 'ellipse' : opt.shape;
        // кисть области: мазок, потом слияние с такой же местностью
        if (tool === 'area' && shape === 'brush') {
          draft = { t: 'abrush', kind, pts: [p], w: (Number(opt.abw) || 2) * M.cell, erase: e.altKey, col: drawCol() };
          drag = { abrush: true };
          return tmp();
        }
        // фигура: ведение от угла до угла или от центра
        if (shape !== 'pts' && !draft) {
          draft = { t: 'shape', of: tool, kind, shape, a: p, b: p, sq: e.shiftKey, seed: uid(), col: drawCol() };
          drag = { shape: true };
          return tmp();
        }
        if (!draft) draft = { t: tool, kind, pts: [p], smooth: opt.smooth, free: false, col: drawCol() };
        else draft.pts.push(p);
        drag = { draw: true, from: p, n: draft.pts.length };
        return tmp();
      }
      if (tool === 'floor' || tool === 'height') {
        if (!canEdit()) return;
        const field = tool === 'floor' ? 'mat' : 'elev',
          tint = tool === 'floor' && (opt.col['mat:' + opt.mat] || {}).fill,
          val = e.altKey
            ? null
            : tool === 'floor'
              ? tint && tint !== colDef('mat:' + opt.mat).fill
                ? opt.mat + '|' + tint
                : opt.mat
              : opt.elev;
        if (opt.pmode === 'brush') {
          snapshot();
          drag = { paint: true, field, val };
          paintAt(p, field, val);
          return paint();
        }
        const a = [snap(p[0]), snap(p[1])];
        draft = { t: 'rect', r: [...a, ...a], erase: e.altKey, field, val, round: opt.pmode === 'ellipse' };
        drag = { room: true, field, val };
        return tmp();
      }
      if (tool === 'room') {
        if (!canEdit()) return;
        const a = [snap(p[0]), snap(p[1])],
          round = opt.rshape === 'ellipse';
        draft = { t: 'rect', r: [...a, ...a], erase: e.altKey, round, rad: round ? 0 : (Number(opt.rrad) || 0) * M.cell };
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
      if (tool === 'asset' && opt.asset) {
        if (!canEdit()) return;
        snapshot();
        const it = addItem({ t: 'asset', src: opt.asset, x: p[0], y: p[1], size: assetSize(opt.asset), ...assetAr(opt.asset) });
        if (it) sel = it.id;
        persist();
        paint();
        return side();
      }
      if (tool === 'sprite') {
        if (!canEdit()) return;
        snapshot();
        placeSprite(p);
        drag = { scatter: true, last: p };
        persist();
        return paint();
      }
      if (tool === 'deco') {
        if (!canEdit()) return;
        const it = addItem(
          opt.deco === 'scale'
            ? { t: 'scale', x: p[0], y: p[1], cells: Math.max(1, Math.round(Number(opt.decoCells) || 5)), k: Number(opt.decoK) || 1 }
            : { t: 'compass', x: p[0], y: p[1], size: Math.round(M.cell * (Number(opt.decoSize) || 3)), style: opt.deco }
        );
        if (it) sel = it.id;
        paint();
        return side();
      }
      // путь по гексам: точки встают в середины гексов; черновик — обычная линия-тропа
      if (tool === 'route') {
        if (M.grid.type !== 'hex') return toast('Путь по гексам — для карты с сеткой шестиугольников', 'bad');
        if (!canEdit()) return;
        const q = hexSnap(p),
          end = draft && draft.pts[draft.pts.length - 1];
        if (!draft) draft = { t: 'line', kind: 'trail', pts: [q], smooth: false, free: false, col: {}, route: true };
        else if (Math.hypot(end[0] - q[0], end[1] - q[1]) > 1) draft.pts.push(q);
        return tmp();
      }
      if (tool === 'river') {
        if (!canEdit()) return;
        return riverFrom(p);
      }
      if (tool === 'pin') {
        if (!canEdit()) return;
        askLorePage().then(r => {
          if (!r) return;
          const it = addItem({ t: 'pin', ...r, x: p[0], y: p[1] });
          if (it) sel = it.id;
          paint();
          side();
        });
        return;
      }
      if (tool === 'text') {
        if (!canEdit()) return;
        const col = drawCol();
        askText('Подпись', '').then(t => {
          if (!t) return;
          const it = addItem({ t: 'label', kind: opt.label, text: String(t), x: p[0], y: p[1], ...col });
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
      if (drag && drag.vh !== undefined && sel) {
        const it = findItem(sel);
        if (!it) return;
        if (!drag.moved) snapshot();
        drag.moved = true;
        const i = drag.vh,
          q = it.pts[i],
          H = handlesOf(it.pts, isClosed(it), i, it.hd),
          v = [p[0] - q[0], p[1] - q[1]],
          other = H[1 - drag.side];
        let o = other;
        // по умолчанию узел гладкий: вторая сторона поворачивается напротив, со своей длиной
        if (other && !e.altKey) {
          const L0 = Math.hypot(...other),
            Lv = Math.hypot(...v) || 1;
          o = [(-v[0] / Lv) * L0, (-v[1] / Lv) * L0];
        }
        const inn = drag.side === 0 ? v : o || [0, 0],
          out = drag.side === 1 ? v : o || [0, 0];
        it.hd = { ...(it.hd || {}), [i]: [...inn, ...out].map(x => Math.round(x * 10) / 10) };
        return paint();
      }
      if (drag && drag.vtx !== undefined && sel) {
        const it = findItem(sel);
        if (!it) return;
        if (!drag.moved) snapshot();
        drag.moved = true;
        // Shift — точка к сетке полуклеток
        it.pts[drag.vtx] = e.shiftKey ? [snap(p[0]), snap(p[1])] : p;
        return paint();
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
      if (drag && drag.shape && draft) {
        draft.b = p;
        draft.sq = e.shiftKey;
        return tmp();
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
      if (drag && drag.grab && draft) {
        draft.r[2] = p[0];
        draft.r[3] = p[1];
        return tmp();
      }
      if (drag && drag.room && draft) {
        draft.r[2] = snap(p[0]);
        draft.r[3] = snap(p[1]);
        return tmp();
      }
      if (drag && drag.paint) {
        hoverP = p;
        paintAt(p, drag.field, drag.val);
        return paint();
      }
      if (drag && drag.abrush && draft) {
        hoverP = p;
        const q = draft.pts[draft.pts.length - 1];
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) > draft.w / 8) draft.pts.push(p);
        return tmp();
      }
      if (drag && drag.brush) {
        hoverP = p;
        brushAt(p, drag.erase);
        return paint();
      }
      if (drag && drag.scatter) {
        const gap = (opt.spriteSize * 0.9) / opt.scatter;
        if (opt.smode === 'path') {
          // цепочка: значки ровно через шаг вдоль пути мыши, повернуты по ходу
          let d = Math.hypot(p[0] - drag.last[0], p[1] - drag.last[1]);
          if (d < gap) return;
          const ux = (p[0] - drag.last[0]) / d,
            uy = (p[1] - drag.last[1]) / d,
            dir = (Math.atan2(uy, ux) * 180) / Math.PI;
          while (d >= gap) {
            drag.last = [drag.last[0] + ux * gap, drag.last[1] + uy * gap];
            placeSprite(drag.last, true, dir);
            d -= gap;
          }
          return paint();
        }
        if (Math.hypot(p[0] - drag.last[0], p[1] - drag.last[1]) > gap) {
          placeSprite(p, true);
          drag.last = p;
          paint();
        }
        return;
      }
      if (draft && (draft.t === 'area' || draft.t === 'line')) {
        draft.hover = draft.route ? hexSnap(p) : p;
        return tmp();
      }
      if (brushMode()) {
        hoverP = p;
        tmp();
      }
    };
    cv.onpointerleave = () => {
      if (hoverP && !drag) {
        hoverP = null;
        tmp();
      }
    };
    cv.onpointerup = e => {
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.abrush && draft) {
        const dr = draft;
        draft = null;
        brushArea(dr);
        paint();
        tmp();
        return side();
      }
      if (d.move || d.vtx !== undefined || d.vh !== undefined) {
        if (d.moved) persist();
        side();
      }
      if (d.shape && draft) {
        const dr = draft;
        draft = null;
        // щелчок без ведения — не фигура
        if (Math.hypot(dr.b[0] - dr.a[0], dr.b[1] - dr.a[1]) * view.s > 4) {
          const it = addItem(shapeItem(dr));
          if (it) sel = it.id;
          if (it && it.t === 'area' && opt.amode !== 'over') {
            const j = joinSame(it);
            if (j) sel = j.id;
          }
        }
        paint();
        side();
      }
      if (d.grab && draft) {
        const r = draft.r;
        draft = null;
        tmp();
        saveTpl(...r);
      }
      if (d.draw && draft && draft.free) finishDraft();
      if (d.room && draft) {
        const [x1, y1, x2, y2] = draft.r,
          { round, rad } = draft;
        draft = null;
        if (x1 !== x2 && y1 !== y2) {
          snapshot();
          const L = layer(),
            add = !d.erase && !e.altKey;
          if (d.field) paintMap(L, d.field, x1, y1, x2, y2, d.val, round);
          else {
            paintCells(L, x1, y1, x2, y2, add, round, rad);
            if (!add) dropRooms(L);
            // при включенных номерах новая комната получает свой номер
            else if (M.nums) L.items.push({ id: uid(), t: 'room', x: (x1 + x2) / 2, y: (y1 + y2) / 2 });
          }
          if (!d.field && !d.erase && !e.altKey && String(opt.furn).startsWith('purpose:')) {
            const gid = furnishDrawn(x1, y1, x2, y2, opt.furn.slice(8), uid(), round);
            lastFurn = gid ? { r: [x1, y1, x2, y2], theme: opt.furn, gid, round } : null;
            tools();
          } else if (!d.field && !d.erase && !e.altKey && opt.furn && ROOM_THEMES[opt.furn]) {
            const gid = furnish(x1, y1, x2, y2, opt.furn, uid(), round);
            lastFurn = gid ? { r: [x1, y1, x2, y2], theme: opt.furn, gid, round } : null;
            tools();
          }
          persist();
        }
        paint();
        side();
      }
      if (d.brush || d.scatter || d.paint) {
        if (d.brush && d.erase) dropRooms(layer());
        persist();
        side();
      }
    };
    cv.ondblclick = e => {
      if (draft && (draft.t === 'area' || draft.t === 'line')) {
        if (!draft.route) draft.pts.pop(); // второй щелчок двойного добавил лишнюю точку (в пути по гексам — нет: тот же гекс)
        draft.hover = null;
        finishDraft();
        return;
      }
    };
  }
  // новая точка на контуре выбранной линии или области там, где дважды щелкнули; false — щелчок не у контура
  function insertOnContour(p, dry) {
    const it = tool === 'select' && sel && findItem(sel);
    if (!it || !it.pts || it.pts.length < 2) return false;
    const L = layerOf(sel);
    if (L && L.locked) return false;
    const cl = isClosed(it),
      seg = [],
      S = it.smooth !== false ? sampleB(it.pts, 24, cl, it.hd, seg) : [];
    let best = -1,
      bd = Infinity,
      bq = null;
    if (it.smooth === false) {
      // ломаная: ближайшая точка на отрезках
      const n = it.pts.length;
      for (let i = 0; i < (cl ? n : n - 1); i++) {
        const a = it.pts[i],
          b = it.pts[(i + 1) % n],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))),
          q = [a[0] + dx * t, a[1] + dy * t],
          dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < bd) [bd, best, bq] = [dd, i, q];
      }
    } else
      S.forEach((q, k) => {
        const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < bd) [bd, best, bq] = [dd, seg[k], q];
      });
    if (best < 0 || bd * view.s > 14) return false;
    if (dry) return true;
    snapshot();
    it.pts.splice(
      best + 1,
      0,
      bq.map(v => Math.round(v * 10) / 10)
    );
    hdShift(it, best + 1, 1);
    vsel = { id: it.id, i: best + 1 };
    persist();
    paint();
    side();
    toast('Новая точка');
    return true;
  }
  let spaceDown = false;
  // копия предмета в текущий слой, со сдвигом на полклетки
  function pasteItem(src) {
    if (!src || !canEdit()) return;
    snapshot();
    const c = JSON.parse(JSON.stringify(src));
    c.id = uid();
    if (c.seed) c.seed = uid();
    moveItem(c, M.cell / 2, M.cell / 2);
    layer().items.push(c);
    sel = c.id;
    clip = c;
    persist();
    paint();
    tools();
    side();
  }
  function onKey(e) {
    if (!root || !root.isConnected) return (document.removeEventListener('keydown', onKey), document.removeEventListener('keyup', onKeyUp));
    if (!M) return; // список карт: клавиши редактора не нужны, но обработчик остается
    if (e.target.closest && e.target.closest('input, textarea, select, .mdl')) return;
    if (e.key === ' ') {
      spaceDown = true;
      e.preventDefault(); // пробел — сдвиг карты, а не нажатие кнопки в фокусе и не прокрутка
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
      e.preventDefault();
      return undoStep(!e.shiftKey);
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
      e.preventDefault();
      return undoStep(false);
    }
    // копирование по клавише на месте (KeyC), а не по букве: работает и в русской раскладке
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && sel && findItem(sel)) {
      e.preventDefault();
      clip = JSON.parse(JSON.stringify(findItem(sel)));
      return toast('Скопировано: ' + itemName(clip));
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyV' && clip) {
      e.preventDefault();
      return pasteItem(clip);
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD' && sel) {
      e.preventDefault();
      return pasteItem(findItem(sel));
    }
    if (e.key === 'Enter' && draft) return finishDraft();
    if (e.key === 'Escape') {
      if (boolOp) {
        boolOp = null;
        return toast('Объединение или вычитание отменено');
      }
      if (draft) {
        draft = null;
        return tmp();
      }
      sel = null;
      selBox();
      tools();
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
      tools();
      return side();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(),
      ru = {
        м: 'v',
        р: 'h',
        ф: 'a',
        д: 'l',
        к: 'r',
        и: 'b',
        в: 'd',
        ы: 's',
        е: 't',
        у: 'e',
        а: 'f',
        п: 'g',
        л: 'k',
        ь: 'm',
        т: 'n',
        з: 'p',
        ц: 'w',
      },
      T = TOOLS.find(t => t[3].toLowerCase() === (ru[k] || k));
    if (T) setTool(T[0]);
  }
  function setTool(t) {
    tool = t;
    boolOp = null;
    layerFor(tool);
    draft = null;
    hoverP = null;
    tmp();
    tools();
    side();
    selBox();
  }
  const onKeyUp = e => {
    if (e.key === ' ') spaceDown = false;
  };
  // поворот, размер и отражение вокруг середины предмета
  function transform(it, k) {
    if (it.pts) {
      const xs = it.pts.map(p => p[0]),
        ys = it.pts.map(p => p[1]),
        cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2,
        a = ((k === 'rl' ? -15 : 15) * Math.PI) / 180,
        z = k === 'up' ? 1.1 : 1 / 1.1;
      const f = ([x, y]) => {
        const dx = x - cx,
          dy = y - cy;
        if (k === 'rl' || k === 'rr') return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
        if (k === 'fh') return [cx - dx, y];
        if (k === 'fv') return [x, cy - dy];
        return [cx + dx * z, cy + dy * z];
      };
      it.pts = it.pts.map(f);
      if (it.rings) it.rings = it.rings.map(r => r.map(f));
      // рычаги — векторы: тот же поворот, отражение, размер без сдвига
      if (it.hd)
        for (const [k2, v] of Object.entries(it.hd)) {
          const g = (x, y) => {
            const [a2, b2] = f([cx + x, cy + y]);
            return [a2 - cx, b2 - cy];
          };
          it.hd[k2] = [...g(v[0], v[1]), ...g(v[2], v[3])];
        }
      return;
    }
    if (k === 'rl' || k === 'rr') it.rot = (((it.rot || 0) + (k === 'rl' ? -15 : 15) + 540) % 360) - 180;
    if (it.t === 'scale' && (k === 'up' || k === 'dn')) {
      it.k = Math.round(Math.max(0.5, Math.min(10, (Number(it.k) || 1) * (k === 'up' ? 1.25 : 0.8))) * 100) / 100;
      return;
    }
    if (k === 'up' || k === 'dn') {
      const base = it.size || (it.t === 'label' ? (LABELS[it.kind] || LABELS.place).size : 48);
      it.size = Math.max(6, Math.round(base * (k === 'up' ? 1.1 : 1 / 1.1)));
    }
    if (k === 'fh') it.flip = !it.flip;
  }
  function moveItem(it, dx, dy) {
    if (!it) return;
    if (it.pts) {
      it.pts = it.pts.map(p => [p[0] + dx, p[1] + dy]);
      if (it.rings) it.rings = it.rings.map(r => r.map(p => [p[0] + dx, p[1] + dy]));
    } else {
      it.x += dx;
      it.y += dy;
    }
  }
  function paintAt(p, field, val) {
    const r = (opt.brush * M.cell) / 2;
    paintMap(layer(), field, p[0] - r, p[1] - r, p[0] + r, p[1] + r, val, opt.bshape !== 'square');
  }
  function brushAt(p, erase) {
    const r = (opt.brush * M.cell) / 2;
    paintCells(layer(), p[0] - r, p[1] - r, p[0] + r, p[1] + r, !erase, opt.bshape !== 'square');
  }
  // значок: в россыпи — случайный сдвиг и размер (как кисть рассеивания в Dungeondraft и Wonderdraft),
  // в цепочке — точно по линии и повернут по ее направлению (dir); случайный поворот ± opt.srot
  function placeSprite(p, jitter, dir) {
    const path = opt.smode === 'path',
      v = Math.max(0, Math.min(60, Number(opt.svar ?? 20))) / 100,
      z = opt.spriteSize * (jitter && !path ? 1 - v + Math.random() * 2 * v : 1),
      j = jitter && !path ? opt.spriteSize * 0.3 : 0,
      rr = Number(opt.srot) || 0,
      rot = Math.round((path && dir !== undefined ? dir : 0) + (rr ? (Math.random() * 2 - 1) * rr : 0));
    layer().items.push({
      id: uid(),
      t: 'sprite',
      s: opt.sprite,
      x: p[0] + (Math.random() - 0.5) * j,
      y: p[1] + (Math.random() - 0.5) * j,
      size: Math.round(z),
      ...(rot ? { rot: ((rot + 540) % 360) - 180 } : {}),
      ...drawCol(),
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

  // ---------- генератор подземелья ----------
  const GEN_SIZE = { s: [26, 18], m: [38, 26], l: [56, 40] }; // размер подземелья, клеток
  // поля генератора: [подпись, варианты, только для комнат (не для пещеры)]
  const GEN_OPTS = {
    kind: ['Вид', { rooms: 'Комнаты и коридоры', cave: 'Пещера', forest: 'Лесная поляна', town: 'Улица города' }],
    size: ['Размер', { s: 'Малое', m: 'Среднее', l: 'Большое' }],
    level: ['Тип уровня', { '': 'Свой', ...Object.fromEntries(Object.entries(LEVELS).map(([k, v]) => [k, v.name])) }, true],
    rooms: ['Комнат', { few: 'Мало', mid: 'Средне', many: 'Много' }],
    rsize: ['Комнаты', { tight: 'Тесные', normal: 'Обычные', wide: 'Просторные' }, true],
    clen: ['Коридоры', { short: 'Короткие', normal: 'Обычные', long: 'Длинные' }, true],
    cw: ['Ширина коридора', { 1: '1 клетка', 2: '2 клетки' }, true],
    layout: ['План', { straight: 'Прямо', branch: 'С развилками', winding: 'Извилисто' }, true],
    doors: ['Двери', { none: 'Нет', few: 'Мало', mid: 'Средне', many: 'Много' }, true],
    rough: ['Неровность стен', { 0: 'Нет', 1: 'Слабая', 2: 'Средняя', 3: 'Сильная' }],
    hub: ['Центральный зал', { '': 'Нет', on: 'Есть' }, true],
    loops: ['Петли', { '': 'По плану', 0: 'Нет', 0.15: 'Мало', 0.3: 'Средне', 0.5: 'Много' }, true],
    ruin: ['Заброшенность', { 0: 'Нет', 1: 'Слабая', 2: 'Средняя', 3: 'Сильная' }],
    light: ['Свет', { '': 'По уровню', none: 'Нет', few: 'Мало', many: 'Много' }],
  };
  const GEN_SHAPES = {
    square: 'Квадратные',
    rough: 'Неровные',
    round: 'Круглые',
    cross: 'Крест',
    ell: 'Г-образные',
    hall: 'Залы с колоннами',
  };
  function genBlock() {
    if (!tactical(M)) return '';
    const g = opt.gen,
      cave = g.kind === 'cave',
      outdoor = g.kind === 'forest' || g.kind === 'town',
      head = `<div class="row between"><h4>${icon('u-dungeon-generate')}Создать карту</h4><button type="button" class="x" data-mmgenfold="1" title="${opt.genOpen ? 'Свернуть' : 'Развернуть'}">${opt.genOpen ? '▲' : '▼'}</button></div>`;
    if (!opt.genOpen) return `<div class="mm-blk mm-gen">${head}</div>`;
    const field = (k, [label, vals, onlyRooms]) =>
        (onlyRooms && (cave || outdoor)) || (outdoor && ['rough', 'ruin', 'light', 'level'].includes(k))
          ? ''
          : `<label class="f">${k === 'rooms' && cave ? 'Пустот' : k === 'rooms' && outdoor ? 'Густота' : label}<select data-mmg="${k}">${Object.entries(
              vals
            )
              .map(([v, n]) => `<option value="${v}"${String(g[k]) === v ? ' selected' : ''}>${n}</option>`)
              .join('')}</select></label>`,
      themes = Object.entries(ROOM_THEMES)
        .map(([k, v]) => `<option value="${k}"${g.furn === k ? ' selected' : ''}>${v[0]}</option>`)
        .join('');
    return `<div class="mm-blk mm-gen">${head}<div class="grid2 small">${Object.entries(GEN_OPTS)
      .map(([k, v]) => field(k, v))
      .join('')}</div>${
      cave || outdoor
        ? ''
        : `<div class="mm-gsh"><span class="muted small">Формы комнат</span>${Object.entries(GEN_SHAPES)
            .map(
              ([k, n]) =>
                `<label class="chk"><input type="checkbox" data-mmgs="${k}"${g.shapes.includes(k) ? ' checked' : ''}><span>${n}</span></label>`
            )
            .join('')}</div>`
    }${
      outdoor
        ? `<div class="grid2 small"><label class="f" title="Одно и то же зерно с теми же настройками дает ту же карту">Зерно<input data-mmg="seed" value="${esc(g.seed)}" placeholder="случайное"></label></div>`
        : ''
    }<div class="grid2 small"${outdoor ? ' style="display:none"' : ''}><label class="f">Обстановка<select data-mmg="furn"><option value="">Без обстановки</option><option value="purpose"${
      g.furn === 'purpose' ? ' selected' : ''
    }>По назначению комнат (картинки)</option><option value="random"${
      g.furn === 'random' ? ' selected' : ''
    }>Случайная</option><optgroup label="Картинки, по правилам">${['wood', 'stone', 'scifi', 'orc', 'belf', 'nelf', 'goblin', 'draenei']
      .map(k => `<option value="art:${k}"${g.furn === 'art:' + k ? ' selected' : ''}>Мебель: ${esc(ASTYLE[k])}</option>`)
      .join(
        ''
      )}</optgroup><optgroup label="Значки">${themes}</optgroup></select></label><label class="f" title="Одно и то же зерно с теми же настройками дает ту же карту">Зерно<input data-mmg="seed" value="${esc(
      g.seed
    )}" placeholder="случайное"></label></div>
      <div class="row gap"><button type="button" class="btn sm" data-mmgen="new">${icon('u-dungeon-generate')}Создать</button>${
        genLast
          ? '<button type="button" class="btn ghost sm" data-mmgen="again" title="Та же генерация с новым зерном">Еще раз</button>'
          : ''
      }${genLast ? '<button type="button" class="btn ghost sm" data-mmgen="undo" title="Вернуть карту к виду до генерации">Отменить</button>' : ''}${genLast ? `<span class="muted small">зерно ${esc(genLast.seed)}</span>` : ''}</div>
      <p class="muted small">Получатся обычные комнаты, коридоры и двери на слое подземелья: их можно править всеми инструментами. Ctrl+Z убирает все сразу.</p></div>`;
  }
  // слой для генерации: текущий, если он подземелья или свой; иначе слой подземелья карты (layerFor); нет — null
  function genLayer() {
    layerFor('room');
    const L = layer();
    return !L.role || L.role === 'dungeon' ? L : null;
  }
  // на боевой карте слоя подземелья нет: новый над землей
  function addDungeonLayer() {
    const L = {
        id: uid(),
        name: 'Подземелье',
        role: 'dungeon',
        visible: true,
        locked: false,
        opacity: 1,
        items: [],
        cells: [],
        mat: {},
        elev: {},
      },
      at = M.layers.findIndex(l => l.role === 'terrain');
    M.layers.splice(at + 1, 0, L);
    M.active = L.id;
    return L;
  }
  // генерация: клетки, двери и номера комнат на слое подземелья, обстановка — на слое обстановки.
  // Вся генерация — один шаг отмены; «Еще раз» возвращает карту к снимку до генерации и создает заново с новым зерном.
  async function generate(again) {
    const g = opt.gen;
    if (again && genLast) {
      M = JSON.parse(genLast.base);
      store.maps[store.maps.findIndex(m => m.id === M.id)] = M;
    } else {
      const L0 = genLayer();
      if (L0 && !canEdit()) return;
      if (L0 && (L0.cells || []).length && !(await askOk(`На слое «${L0.name}» уже есть подземелье. Заменить его новым?`))) return;
      snapshot();
      genLast = { base: hist[hist.length - 1] };
    }
    const [w, h] = GEN_SIZE[g.size] || GEN_SIZE.m,
      seed = again || !String(g.seed).trim() ? String(Math.floor(Math.random() * 1e6)) : String(g.seed).trim();
    if (g.kind === 'forest' || g.kind === 'town') return generateOutdoor(g, w, h, seed);
    const L = genLayer() || addDungeonLayer(),
      grew = M.w < w * M.cell || M.h < h * M.cell,
      R = (g.kind === 'cave' ? genCave : genDungeon)({ ...g, w, h, seed }),
      s = step();
    M.w = Math.max(M.w, w * M.cell);
    M.h = Math.max(M.h, h * M.cell);
    // подземелье посередине карты, со сдвигом на целые клетки (2 полуклетки)
    const ox = 2 * Math.floor((M.w / M.cell - w) / 2),
      oy = 2 * Math.floor((M.h / M.cell - h) / 2);
    L.cells = R.cells.map(([i, j]) => ck(i + ox, j + oy));
    L.items = L.items.filter(it => it.t !== 'door' && it.t !== 'room');
    for (const d of R.doors) L.items.push({ id: uid(), t: 'door', x: (d.x + ox) * s, y: (d.y + oy) * s, v: d.v });
    const rooms = genRooms(R.rooms, g.kind === 'cave', ox, oy),
      lvl = LEVELS[g.level] ? g.level : g.furn === 'purpose' ? (g.kind === 'cave' ? 'lair' : 'fortress') : '',
      purposes = g.kind === 'cave' || !lvl ? [] : assignPurposes(R.rooms, lvl, seed);
    rooms.forEach(r => (r.purpose = purposes[r.meta.i] || ''));
    M.nums = true;
    for (const r of rooms) L.items.push({ id: uid(), t: 'room', x: (r.rect[0] + r.rect[2]) / 2, y: (r.rect[1] + r.rect[3]) / 2 });
    // обстановка генератора — группы «fg:…» (у ручной в номере двоеточия не бывает); закрытые слои не трогаются
    for (const X of M.layers) if (!X.locked) X.items = X.items.filter(it => !String(it.furn || '').startsWith('fg:'));
    // материалы пола: комнаты по назначению, коридоры — общий для уровня
    L.mat = {};
    const floorSet = new Set(L.cells);
    if (lvl && g.floors !== false) L.mat = floorsOf({ level: lvl, floor: floorSet, rooms, s });
    if (g.furn === 'purpose') await furnishPurpose(rooms, g, seed, floorSet, lvl, ox, oy, g.kind === 'cave');
    else if (g.furn) furnishRooms(rooms, g, seed, floorSet);
    genLast.seed = seed;
    sel = null;
    lastFurn = null;
    persist();
    paint();
    if (grew) fit();
    tools();
    side();
    toast(
      `Готово: ${g.kind === 'cave' ? 'залов' : 'комнат'} ${rooms.length}, дверей ${R.doors.length}${grew ? `. Карта стала ${w}×${h} клеток` : ''}`
    );
  }
  // комнаты генератора → прямоугольники в px по порядку чтения (сверху вниз полосами по 4 клетки, слева направо)
  function genRooms(list, cave, ox, oy) {
    const s = step(),
      out = list.map((r, i) => {
        if (cave) {
          const cx = (r.i + ox + 0.5) * s,
            cy = (r.j + oy + 0.5) * s,
            d = r.d * s,
            c = M.cell;
          // зал пещеры для расстановки: круг как прямоугольник в клетках карты без сдвига
          return {
            rect: [cx - d, cy - d, cx + d, cy + d],
            round: true,
            meta: {
              i,
              x: (cx - d - ox * s) / c,
              y: (cy - d - oy * s) / c,
              w: (2 * d) / c,
              h: (2 * d) / c,
              shape: 'round',
              round: true,
              hub: false,
              deg: 2,
              pillars: [],
            },
          };
        }
        return {
          rect: [(r.x * 2 + ox) * s, (r.y * 2 + oy) * s, ((r.x + r.w) * 2 + ox) * s, ((r.y + r.h) * 2 + oy) * s],
          round: r.round,
          meta: { ...r, i },
        };
      });
    return out.sort(byReading(r => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2]));
  }
  const byReading = xy => (a, b) => {
    const [ax, ay] = xy(a),
      [bx, by] = xy(b),
      band = M.cell * 4;
    return Math.floor(ay / band) - Math.floor(by / band) || ax - bx;
  };
  // обстановка комнат генератора: тема одна для всех, случайная или пещерная; значки только на полу
  // обстановка картинками (ассеты) по правилам генератора помещений (house-gen.js): кровать к стене, стулья вокруг стола,
  // у дверей проход; тип комнаты — по размеру (большие — залы и казармы, маленькие — кладовые и кельи)
  const DUNGEON_ROOMS = ['storage', 'barracks', 'library', 'temple', 'smithy', 'kitchen', 'bedroom', 'study', 'throne'];
  function furnishArt(rooms, g, seed) {
    const H = G$.HouseGen,
      P = G$.Props;
    if (!H || !P) return;
    const R = rnd(seed + 'a'),
      style = g.furn.slice(4),
      L = M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || layer(),
      doors = M.layers.flatMap(X => X.items.filter(x => x.t === 'door')).map(d => ({ x: d.x, y: d.y })),
      byArea = [...rooms].sort(
        (a, b) => (b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1]) - (a.rect[2] - a.rect[0]) * (a.rect[3] - a.rect[1])
      );
    byArea.forEach((r, i) => {
      const area = ((r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1])) / (M.cell * M.cell),
        type =
          i === 0 && area > 30
            ? 'throne'
            : area < 9
              ? R() < 0.5
                ? 'storage'
                : 'bedroom'
              : DUNGEON_ROOMS[Math.floor(R() * DUNGEON_ROOMS.length)],
        gid = 'fg:' + uid(),
        T = H.furnishRoom(type, r.rect, M.cell, { style, doors, seed: seed + ':' + i });
      for (const t of T) {
        const src = P.srcs(t.prop)[0].replace(/^assets\//, ''),
          z = Math.max(t.prop.w || 1, t.prop.h || 1) * M.cell;
        L.items.push({
          id: uid(),
          t: 'asset',
          src,
          x: t.x + (t.size * M.cell) / 2,
          y: t.y + (t.size * M.cell) / 2,
          size: Math.round(z),
          pid: t.prop.id,
          ...((t.prop.w || 1) !== (t.prop.h || 1) ? { ar: Math.round(((t.prop.w || 1) / (t.prop.h || 1)) * 1000) / 1000 } : {}),
          ...(t.face ? { rot: ((t.face + 180) % 360) - 180 } : {}),
          furn: gid,
        });
      }
    });
  }
  // обстановка «по назначению»: мебель, колонны, декор, свет и следы разрушения (mapmaker-furnish.js)
  async function furnishPurpose(rooms, g, seed, floor, lvl, ox, oy, cave) {
    const H = G$.HouseGen,
      P = G$.Props;
    if (!H || !P) return;
    const L = M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || layer(),
      doors = M.layers.flatMap(X => X.items.filter(x => x.t === 'door')).map(d => ({ x: d.x, y: d.y })),
      style = g.style || 'stone';
    const items = await furnishLevel({
      rooms,
      doors,
      cell: M.cell,
      s: step(),
      floor,
      ox,
      oy,
      seed,
      level: lvl,
      ruin: g.ruin,
      light: g.light,
      style,
      Props: P,
      HouseGen: H,
      dims: dimsOf,
      uid,
      caveDecor: cave,
    });
    L.items.push(...items);
  }
  // лесная поляна и улица города: земля — материалами текстур на слое земли, деревья, крыши и прочее — предметами слоя объектов
  async function generateOutdoor(g, w, h, seed) {
    const c = M.cell,
      T = M.layers.find(l => l.role === 'terrain') || layer(),
      O = M.layers.find(l => l.role === 'icons') || layer(),
      dens = { few: 0.6, mid: 1, many: 1.4 }[g.rooms] || 1;
    M.w = w * c;
    M.h = h * c;
    const roofs = {};
    if (g.kind === 'town')
      for (const f of ROOFS) roofs['kits/nature/top/' + f + '.webp'] = (await dimsOf('kits/nature/top/' + f + '.webp')) || [160, 128];
    const R = g.kind === 'forest' ? genForest({ w, h, seed, density: dens }) : genTown({ w, h, seed, density: dens, roofs });
    T.mat = R.mats;
    T.cells = [];
    const gid = 'fg:' + uid();
    for (const X of M.layers) if (!X.locked) X.items = X.items.filter(it => !String(it.furn || '').startsWith('fg:'));
    // сначала земля, крыши и стволы, потом кусты и деревья: порядок слоя — порядок отрисовки
    const order = { roof: 0, well: 0, log: 0, barrel: 1, plant: 2, tree: 3 };
    for (const o of [...R.objs].sort((a, b) => (order[a.kind] ?? 1) - (order[b.kind] ?? 1))) {
      const long = Math.max(o.w, o.h);
      O.items.push({
        id: uid(),
        t: 'asset',
        src: o.file,
        x: Math.round(o.x * c),
        y: Math.round(o.y * c),
        size: Math.round(long * c),
        ...(Math.abs(o.w - o.h) > 0.02 ? { ar: Math.round((o.w / o.h) * 1000) / 1000 } : {}),
        ...(o.rot ? { rot: o.rot } : {}),
        furn: gid,
      });
    }
    const P = G$.Props;
    for (const l of R.lamps || []) {
      const src = P && P.srcs({ id: 'light-lamppost', mat: 'neutral' })[0];
      if (src)
        O.items.push({
          id: uid(),
          t: 'asset',
          src: src.replace(/^assets\//, ''),
          x: Math.round(l.x * c),
          y: Math.round(l.y * c),
          size: Math.round(c),
          pid: 'light-lamppost',
          furn: gid,
        });
    }
    genLast.seed = seed;
    sel = null;
    lastFurn = null;
    persist();
    paint();
    fit();
    tools();
    side();
    toast(g.kind === 'forest' ? `Готово: лесная поляна ${w}×${h} клеток` : `Готово: улица города ${w}×${h} клеток, домов ${R.houses}`);
  }
  // «Отменить»: карта до генерации (то же, что «Еще раз» делает перед новой)
  function undoGen() {
    if (!genLast) return;
    M = JSON.parse(genLast.base);
    store.maps[store.maps.findIndex(m => m.id === M.id)] = M;
    genLast = null;
    sel = null;
    lastFurn = null;
    persist();
    paint();
    tools();
    side();
    toast('Карта возвращена к виду до генерации');
  }
  function furnishRooms(rooms, g, seed, floor) {
    if (String(g.furn).startsWith('art:')) return furnishArt(rooms, g, seed);
    const R = rnd(seed + 'f'),
      list = Object.keys(ROOM_THEMES).filter(k => k !== 'cave'),
      s = step();
    rooms.forEach((r, i) => {
      const theme = g.furn !== 'random' ? g.furn : g.kind === 'cave' ? 'cave' : list[Math.floor(R() * list.length)];
      furnish(...r.rect, theme, seed + ':' + i, r.round, 'fg:' + uid());
    });
    for (const L of M.layers)
      L.items = L.items.filter(it => !String(it.furn || '').startsWith('fg:') || floor.has(ck(Math.floor(it.x / s), Math.floor(it.y / s))));
  }

  // ---------- вид подземелья ----------
  function lookBlock() {
    const L = layer();
    if (M.kind !== 'dungeon' && !M.layers.some(l => (l.cells || []).length)) return '';
    const lk = lookOf(L, M),
      sel = (k, label, obj) =>
        `<label class="f">${label}<select data-mmdl="${k}">${Object.entries(obj)
          .map(([v, n]) => `<option value="${v}"${String(lk[k]) === v ? ' selected' : ''}>${n}</option>`)
          .join('')}</select></label>`;
    return `<div class="mm-blk mm-look"><h4>Вид подземелья</h4><div class="grid2 small">${sel('hatch', 'Штриховка вокруг', HATCH)}${sel(
      'shadow',
      'Тень у стен',
      SHADOW
    )}${sel('rough', 'Стены от руки', { 0: 'Нет', 1: 'Слегка', 2: 'Заметно', 3: 'Сильно' })}<label class="chk"><input type="checkbox" data-mmdl="round"${
      lk.round ? ' checked' : ''
    }><span>Скруглять углы</span></label></div>${
      (L.cells || []).length
        ? `<label class="chk" title="Иначе вид общий для всей карты"><input type="checkbox" data-mmdlown="1"${L.dlook ? ' checked' : ''}><span>Свой вид у слоя «${esc(L.name)}»</span></label>`
        : ''
    }</div>`;
  }
  function onLook(t, ds) {
    snapshot();
    const L = layer();
    if (ds.mmdlown) {
      if (t.checked) L.dlook = { ...lookOf(L, M) };
      else delete L.dlook;
    } else {
      const to = L.dlook || (M.dlook = M.dlook || {});
      to[ds.mmdl] = ds.mmdl === 'round' ? t.checked : ds.mmdl === 'rough' ? Number(t.value) : t.value;
    }
    persist();
    paint();
    side();
  }

  // ---------- номера комнат и ключ ----------
  const roomsOf = () => M.layers.flatMap(L => L.items.filter(it => it.t === 'room'));
  function keyBlock() {
    const R = roomsOf();
    if (!tactical(M) && !R.length) return '';
    return `<div class="mm-blk mm-key"><div class="row between"><h4>Комнаты</h4><label class="chk"><input type="checkbox" data-mmnums="1"${
      M.nums ? ' checked' : ''
    }><span>Номера комнат</span></label></div>${
      R.length
        ? `<ol class="mm-keyl">${R.map(
            (it, i) =>
              `<li${it.id === sel ? ' class="on"' : ''}><button type="button" class="mm-kn" data-mmrsel="${it.id}" title="Выбрать на карте">${i + 1}</button><input data-mmrn="${it.id}" value="${esc(
                it.note || ''
              )}" placeholder="Что здесь"><button type="button" class="x" data-mmrlink="${it.id}" title="${it.page ? 'Другая страница лора' : 'Связать со страницей лора'}">${icon('u-link')}</button>${
                it.page
                  ? `<button type="button" class="mm-klink" data-mmropen="${it.id}" title="Открыть страницу лора">${esc(loreOf(it).title)}</button>`
                  : ''
              }</li>`
          ).join(
            ''
          )}</ol><div class="row gap"><button type="button" class="btn ghost sm" data-mmrenum="1" title="Номера по порядку чтения: сверху вниз, слева направо">Перенумеровать по порядку</button></div>`
        : M.nums
          ? '<p class="muted small">Новые комнаты получат номера сами.</p>'
          : ''
    }<p class="muted small">Номера и заметки видит только ведущий: на стол и в печать для игроков они не попадают.</p></div>`;
  }
  // номера для уже нарисованного подземелья: по залам (места дальше всего от стен) каждого слоя с клетками
  function autoRooms() {
    const s = step(),
      W = Math.ceil(M.w / s),
      H = Math.ceil(M.h / s);
    for (const L of M.layers) {
      if (!(L.cells || []).length) continue;
      const F = new Uint8Array(W * H);
      for (const k of L.cells) {
        const [i, j] = k.split(',').map(Number);
        if (i >= 0 && j >= 0 && i < W && j < H) F[j * W + i] = 1;
      }
      const list = chambers(F, W, H).map(c => ({ x: (c.i + 0.5) * s, y: (c.j + 0.5) * s }));
      for (const c of list.sort(byReading(r => [r.x, r.y]))) L.items.push({ id: uid(), t: 'room', ...c });
    }
  }
  // после стирания клеток: номер комнаты, под которым пола не осталось, убирается
  function dropRooms(L) {
    const S = new Set(L.cells || []),
      s = step();
    L.items = L.items.filter(it => it.t !== 'room' || S.has(ck(Math.floor(it.x / s), Math.floor(it.y / s))));
  }
  // кнопки ключа: выбрать номер на карте, связать с лором, открыть страницу лора
  async function roomAct(ds) {
    const it = findItem(ds.mmrsel || ds.mmrlink || ds.mmropen);
    if (!it) return;
    if (ds.mmropen) return G$.go && G$.go('lore', { loreBook: it.book, lorePage: it.page });
    if (ds.mmrsel) {
      sel = it.id;
      return setTool('select');
    }
    const r = await askLorePage();
    if (!r) return;
    snapshot();
    Object.assign(it, r);
    persist();
    side();
  }
  function renumber() {
    snapshot();
    for (const L of M.layers) {
      const R = L.items.filter(it => it.t === 'room').sort(byReading(r => [r.x, r.y]));
      L.items = [...L.items.filter(it => it.t !== 'room'), ...R];
    }
    persist();
    paint();
    side();
  }
  const legendOf = () => roomsOf().map((it, i) => [i + 1, [it.note, it.page && loreOf(it).title].filter(Boolean).join(' — ')]);

  // ---------- река по высотам и путь по гексам ----------
  // уровень полуклетки — наибольший из видимых слоев; исток — щелчок; итог — обычная линия «Река» (исток узкий)
  function riverFrom(p) {
    if (!hasElev()) return toast('Сначала подними местность инструментом «Высота»', 'bad');
    const s = step(),
      W = Math.ceil(M.w / s),
      H = Math.ceil(M.h / s),
      lv = new Map();
    for (const L of M.layers)
      if (L.visible !== false) for (const [k, v] of Object.entries(L.elev || {})) lv.set(k, Math.max(lv.get(k) || 0, Number(v) || 0));
    const start = [Math.max(0, Math.min(W - 1, Math.floor(p[0] / s))), Math.max(0, Math.min(H - 1, Math.floor(p[1] / s)))],
      { path, end } = riverPath((i, j) => lv.get(ck(i, j)) || 0, W, H, start, uid());
    if (path.length < 3) return toast('Отсюда реке некуда течь: щелкни выше или дальше от края', 'bad');
    const P = simplify(
      path.map(([i, j]) => [(i + 0.5) * s, (j + 0.5) * s]),
      s * 0.7
    );
    // у края карты река доходит до самой кромки
    if (end === 'edge') {
      const q = P[P.length - 1],
        d = [q[0], M.w - q[0], q[1], M.h - q[1]],
        k = d.indexOf(Math.min(...d));
      P[P.length - 1] = k === 0 ? [0, q[1]] : k === 1 ? [M.w, q[1]] : k === 2 ? [q[0], 0] : [q[0], M.h];
    }
    const it = addItem({ t: 'line', kind: 'river', pts: wobble(P, s * 0.3, M.cell * 1.5, 'r' + uid(), false), smooth: true });
    if (!it) return;
    sel = it.id;
    paint();
    side();
    toast(end === 'edge' ? 'Река дошла до края карты' : 'Река закончилась в низине: там может быть озеро');
  }
  // гексы рисуемого пути — подсветкой
  function routeHexes(P, w) {
    const c = M.cell,
      r = c / Math.sqrt(3),
      seen = new Set();
    let d = '';
    for (let i = 0; i < P.length; i++) {
      const H = i ? hexLine(hexAt(...P[i - 1], c), hexAt(...P[i], c)) : [hexAt(...P[0], c)];
      for (const h of H) {
        if (seen.has(h.join())) continue;
        seen.add(h.join());
        const [x, y] = hexXY(h, c);
        d +=
          Array.from(
            { length: 6 },
            (_, k) =>
              `${k ? 'L' : 'M'}${(x + r * Math.sin((k * Math.PI) / 3)).toFixed(1)} ${(y - r * Math.cos((k * Math.PI) / 3)).toFixed(1)}`
          ).join('') + 'Z';
      }
    }
    return `<path d="${d}" fill="#34d6c8" fill-opacity=".16" stroke="#34d6c8" stroke-width="${w}" pointer-events="none"/>`;
  }

  // ---------- печать в масштабе ----------
  // нарисованная часть карты (px) по целым клеткам с полем в клетку: печать без пустых листов по краям; пусто — null
  function contentBox() {
    // границы копятся сразу (без массивов и Math.min(...): на большой карте аргументов миллионы — RangeError)
    const s = step();
    let x0 = Infinity,
      y0 = Infinity,
      x1m = -Infinity,
      y1m = -Infinity;
    const add = (x1, y1, x2, y2) => {
      x0 = Math.min(x0, x1, x2);
      y0 = Math.min(y0, y1, y2);
      x1m = Math.max(x1m, x1, x2);
      y1m = Math.max(y1m, y1, y2);
    };
    for (const L of M.layers) {
      if (L.visible === false) continue;
      for (const k of [...(L.cells || []), ...Object.keys(L.mat || {}), ...Object.keys(L.elev || {})]) {
        const [i, j] = k.split(',').map(Number);
        add(i * s, j * s, (i + 1) * s, (j + 1) * s);
      }
      for (const it of L.items) {
        if (it.pts) for (const [x, y] of [...it.pts, ...(it.rings || []).flat()]) add(x, y, x, y);
        else if (it.t === 'scale') add(it.x, it.y, it.x + (it.cells || 5) * M.cell, it.y + M.cell * Math.max(1, Number(it.k) || 1));
        else {
          const r = (it.size || M.cell) / 2,
            w = it.t === 'label' ? Math.max(r, (String(it.text).length * (it.size || 20) * 0.6) / 2) : r;
          add(it.x - w, it.y - r, it.x + w, it.y + r);
        }
      }
    }
    if (x0 === Infinity) return null;
    const c = M.cell;
    return [
      Math.max(0, Math.floor(x0 / c) - 1) * c,
      Math.max(0, Math.floor(y0 / c) - 1) * c,
      Math.min(M.w, (Math.ceil(x1m / c) + 1) * c),
      Math.min(M.h, (Math.ceil(y1m / c) + 1) * c),
    ];
  }
  // раскладка печати по настройкам окна: вся карта или только нарисованное
  function planOf(o) {
    const k = o.mm / M.cell,
      [x0, y0, x1, y1] = (o.crop && contentBox()) || [0, 0, M.w, M.h];
    return printPlan({
      W: (x1 - x0) * k,
      H: (y1 - y0) * k,
      ox: x0 * k,
      oy: y0 * k,
      MW: M.w * k,
      MH: M.h * k,
      paper: o.paper,
      land: o.land,
      overlap: o.overlap,
    });
  }
  // окно настроек печати: клетка (дюйм или 25 мм), бумага, положение, нахлест, для игроков; ответ — настройки или null
  function askPrint() {
    return new Promise(res => {
      const o = document.createElement('div'),
        cols = Math.round(M.w / M.cell),
        rows = Math.round(M.h / M.cell);
      o.className = 'mdl ask';
      o.innerHTML = `<div class="mdl-b mm-tpl mm-print"><h3>Печать в масштабе</h3><p class="muted small">Карта ${cols}×${rows} клеток разложится на листы. Первый лист — как собрать и проверить масштаб.</p>
        <div class="grid2 small"><label class="f">Клетка<select data-pr="mm"><option value="25.4">1 дюйм (25,4 мм)</option><option value="25">25 мм</option></select></label>
        <label class="f">Бумага<select data-pr="paper">${Object.entries(PAPER)
          .map(([k, v]) => `<option value="${k}">${v[0]}</option>`)
          .join('')}</select></label>
        <label class="f">Положение<select data-pr="land"><option value="">Книжное</option><option value="1">Альбомное</option></select></label>
        <label class="f">Нахлест, мм<input type="number" data-pr="overlap" min="0" max="40" step="1" value="10"></label></div>
        <label class="chk"><input type="checkbox" data-pr="crop" checked><span>Только нарисованное: без пустых листов по краям</span></label>
        <label class="chk"><input type="checkbox" data-pr="players"><span>Для игроков: без номеров комнат и меток лора</span></label>
        <p class="muted small mm-prn"></p>
        <div class="row gap"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn ghost sm" data-ask="paper">На принтер</button><button type="button" class="btn sm" data-ask="pdf">PDF</button></div></div>`;
      document.body.appendChild(o);
      // фокус внутрь окна: иначе Esc уходит кнопке «Печать», которая осталась в фокусе за окном
      (o.querySelector('select, input, button') || o).focus();
      const val = k => o.querySelector(`[data-pr="${k}"]`),
        read = () => ({
          mm: Number(val('mm').value),
          paper: val('paper').value,
          land: !!val('land').value,
          overlap: Math.max(0, Number(val('overlap').value) || 0),
          crop: val('crop').checked,
          players: val('players').checked,
        }),
        // сколько выйдет листов — сразу при смене настроек
        count = () => {
          const P = planOf(read());
          o.querySelector('.mm-prn').textContent = `Листов с картой: ${P.pages.length} (${P.cols} × ${P.rows}) и лист сборки.`;
        },
        done = v => {
          o.remove();
          res(v);
        };
      count();
      o.addEventListener('change', count);
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-ask]');
        if (b) return done(b.dataset.ask === '0' ? null : { ...read(), to: b.dataset.ask });
        if (e.target === o) done(null);
      });
      o.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          done(null);
        }
      });
    });
  }
  // листы печати во #print (как печать листа персонажа): картинка карты одна на все листы (SVG по ссылке blob:)
  async function printMap(o) {
    const url = URL.createObjectURL(new Blob([svgOf(M, { players: o.players })], { type: 'image/svg+xml' })),
      P = planOf(o),
      pr = $('#print') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print' })),
      st = document.createElement('style');
    pr.innerHTML = printHTML(url, P, { title: M.name, cellMm: o.mm, inch: o.mm === 25.4, legend: o.players ? [] : legendOf() });
    await Promise.all([...pr.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    st.id = 'pstyle';
    st.textContent = `@page { size: ${P.name}${P.land ? ' landscape' : ''}; margin: 0; }`;
    document.head.appendChild(st);
    document.body.classList.add('printing', 'mmprint');
    try {
      if (o.to === 'paper') await api.printPaper();
      else if (await api.printPdf({ name: M.name, canvas: true, where: G$.SaveDirs ? G$.SaveDirs.where('map') : null }))
        toast(`PDF сохранен: листов ${P.pages.length + 1}`);
    } finally {
      document.body.classList.remove('printing', 'mmprint');
      pr.innerHTML = '';
      st.remove();
      URL.revokeObjectURL(url);
    }
  }

  // ---------- свои шаблоны: значки и узоры ----------
  const PAT_NAMES = {
    forest: 'Лес',
    pines: 'Хвоя',
    mount: 'Горы',
    hill: 'Холмы',
    swamp: 'Болото',
    grass: 'Трава',
    rows: 'Пашня',
    blocks: 'Застройка',
    tile: 'Плитка',
    brick: 'Кирпич',
    planks: 'Доски',
    veins: 'Прожилки',
    carpet: 'Ковер',
    dots: 'Крапинки',
    rubble: 'Щебень',
    waves: 'Волны',
    cracks: 'Трещины',
  };
  // свои узоры по категориям: { категория: [[id, название]] }
  function userPatGroups() {
    const g = {};
    for (const [k, v] of Object.entries(lib().pat)) (g[v.cat || 'Мои узоры'] = g[v.cat || 'Мои узоры'] || []).push([k, v.name]);
    return g;
  }
  const optOf = (k, n, cur) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(n)}</option>`;
  const userOptgroups = cur =>
    Object.entries(userPatGroups())
      .map(([g, L]) => `<optgroup label="${esc(g)}">${L.map(([k, n]) => optOf(k, n, cur)).join('')}</optgroup>`)
      .join('');
  function patSelect(attr, cur) {
    return `<select ${attr}>${optOf('', 'По виду', cur)}${optOf('none', 'Без узора', cur)}<optgroup label="Встроенные">${Object.entries(
      PAT_NAMES
    )
      .map(([k, n]) => optOf(k, n, cur))
      .join('')}</optgroup>${userOptgroups(cur)}${texOptgroups(cur)}</select>`;
  }
  // текстуры по разделам: <optgroup> в списках материалов и узоров
  const texCats = () => [...new Set(TEXS.map(t => t.cat))];
  const texOptgroups = cur =>
    texCats()
      .map(
        c =>
          `<optgroup label="Текстуры: ${esc(c)}">${TEXS.filter(t => t.cat === c)
            .map(t => optOf(t.id, t.name, cur))
            .join('')}</optgroup>`
      )
      .join('');
  // выбор текстуры с превью: раздел и плитки; kind — куда пишется: mat (кисть пола), apat (узор новых областей), ipat (узор выбранной области)
  function texPicker(kind, cur) {
    if (!TEXS.length) return '';
    const cats = texCats(),
      cat = cats.includes(opt.texcat) ? opt.texcat : cats.includes((TEXREG.get(cur) || {}).cat) ? TEXREG.get(cur).cat : cats[0];
    return `<details class="mm-tex" open><summary>Текстуры (картинки)</summary><select data-mmtexcat="${kind}" aria-label="Раздел текстур">${cats
      .map(c => `<option value="${esc(c)}"${c === cat ? ' selected' : ''}>${esc(c)}</option>`)
      .join('')}</select><div class="mm-sprs mm-texs">${TEXS.filter(t => t.cat === cat)
      .map(
        t =>
          `<button type="button" class="mm-spr${cur === t.id ? ' on' : ''}" data-mmtex="${t.id}" data-mmtexk="${kind}" title="${esc(t.name)}"><img src="assets/${esc(t.src)}" alt="${esc(t.name)}" loading="lazy"></button>`
      )
      .join('')}</div></details>`;
  }
  // боковая панель: текстуры для кисти «Пол», узора новых областей и узора выбранной области
  const texBlock = it => {
    if (it && it.t === 'area') return `<div class="mm-blk"><h4>Текстура области</h4>${texPicker('ipat', it.pat || '')}</div>`;
    if (tool === 'floor') return `<div class="mm-blk"><h4>Текстура пола</h4>${texPicker('mat', opt.mat)}</div>`;
    if (tool === 'area') return `<div class="mm-blk"><h4>Текстура области</h4>${texPicker('apat', opt.apat || '')}</div>`;
    return '';
  };
  const matSelect = () =>
    `<select data-mmo="mat"><optgroup label="Материалы">${Object.entries(MATS)
      .map(([k, v]) => optOf(k, v.name, opt.mat))
      .join('')}</optgroup>${userOptgroups(opt.mat)}${texOptgroups(opt.mat)}</select>`;
  // категории для сохранения: у значков — встроенные и свои, у узоров — свои
  const tplCats = kind =>
    kind === 'spr'
      ? [...new Set([...Object.values(SPR).map(s => s[1]), ...Object.values(lib().spr).map(v => v.cat)])]
      : [...new Set(['Мои узоры', ...Object.values(lib().pat).map(v => v.cat)])];
  // окно сохранения шаблона: название, значок или узор, категория (своя — новой строкой)
  // метка лора (как метки в LegendKeeper): выбор страницы лора с поиском
  const loreOf = it => {
    const L = G$.Lore,
      b = L && L.book && L.book(it.book),
      p = b && (b.pages || []).find(x => x.id === it.page);
    return { b, p, title: (p && p.title) || it.title || 'Страница лора' };
  };
  async function askLorePage() {
    const L = G$.Lore;
    if (!L) return null;
    await L.ensure();
    const all = L.books()
      .map(x => L.book(x.id) || x)
      .flatMap(b => (b.pages || []).map(p => ({ b, p })));
    if (!all.length) {
      toast('В лоре пока нет страниц: сначала создай страницу в разделе «Лор»', 'bad');
      return null;
    }
    return new Promise(res => {
      const o = document.createElement('div');
      o.className = 'mdl ask';
      o.innerHTML = `<div class="mdl-b mm-tpl"><h3>Метка лора</h3><p class="muted small">Выбери страницу: щелчок по метке на карте покажет ее начало и откроет ее.</p>
        <input class="tpl-name" type="search" placeholder="Найти страницу"><ul class="mm-lp"></ul>
        <div class="row gap"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button></div></div>`;
      document.body.appendChild(o);
      const q = o.querySelector('.tpl-name'),
        list = () => {
          const s = q.value.trim().toLowerCase();
          o.querySelector('.mm-lp').innerHTML =
            all
              .filter(x => !s || x.p.title.toLowerCase().includes(s))
              .slice(0, 60)
              .map(
                (x, i) =>
                  `<li><button type="button" data-lp="${all.indexOf(x)}"><b>${esc(x.p.title)}</b><small class="muted">${esc(x.b.name)}</small></button></li>`
              )
              .join('') || '<li class="muted">Ничего не нашлось.</li>';
        },
        done = v => {
          o.remove();
          res(v);
        };
      list();
      q.focus();
      q.oninput = list;
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-lp]');
        if (b) {
          const x = all[Number(b.dataset.lp)];
          return done({ book: x.b.id, page: x.p.id, title: x.p.title });
        }
        if (e.target.closest('[data-ask]') || e.target === o) done(null);
      });
      o.addEventListener('keydown', e => e.key === 'Escape' && done(null));
    });
  }
  function askTpl(n) {
    return new Promise(res => {
      const o = document.createElement('div');
      o.className = 'mdl ask';
      let kind = 'spr';
      const catSel = () =>
        `<select class="tpl-cat">${tplCats(kind)
          .map(c => `<option value="${esc(c)}">${esc(c)}</option>`)
          .join('')}<option value="__new">Новая категория…</option></select>`;
      o.innerHTML = `<div class="mdl-b mm-tpl"><h3>Сохранить как значок или узор</h3><p class="muted small">Предметов в рамке: ${n}. Шаблон общий для всех карт.</p>
        <label class="f">Название<input class="tpl-name" value="Мой шаблон"></label>
        <div class="row gap"><label class="chk"><input type="radio" name="tplk" value="spr" checked><span>Значок</span></label><label class="chk"><input type="radio" name="tplk" value="pat"><span>Узор (повторяется по площади)</span></label></div>
        <label class="f">Категория<span class="tpl-cats">${catSel()}</span></label>
        <label class="f tpl-newl" hidden>Название новой категории<input class="tpl-new"></label>
        <div class="row gap"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">Сохранить</button></div></div>`;
      document.body.appendChild(o);
      const q = s => o.querySelector(s),
        done = v => {
          o.remove();
          res(v);
        },
        ok = () => {
          const cat = q('.tpl-cat').value === '__new' ? q('.tpl-new').value.trim() : q('.tpl-cat').value;
          if (!cat) return toast('Впиши название новой категории', 'bad');
          done({ name: q('.tpl-name').value.trim() || 'Мой шаблон', kind, cat });
        };
      q('.tpl-name').focus();
      q('.tpl-name').select();
      o.addEventListener('change', e => {
        if (e.target.name === 'tplk') {
          kind = e.target.value;
          q('.tpl-cats').innerHTML = catSel();
        }
        q('.tpl-newl').hidden = q('.tpl-cat').value !== '__new';
      });
      o.addEventListener('click', e => {
        const b = e.target.closest('[data-ask]');
        if (b) return b.dataset.ask === '1' ? ok() : done(null);
        if (e.target === o) done(null);
      });
      o.addEventListener('keydown', e => {
        if (e.key === 'Enter') ok();
        if (e.key === 'Escape') {
          e.stopPropagation();
          done(null);
        }
      });
    });
  }
  // шаблон из предметов в рамке (или из одного выбранного): участок карты становится значком или узором
  async function saveTpl(x1, y1, x2, y2, only) {
    const r = [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)];
    const s = svgEl();
    let list = only ? [only] : [];
    if (!only) {
      if (r[2] < 4 || r[3] < 4) return;
      // предмет попадает в шаблон, если середина его рамки внутри участка
      for (const L of M.layers) {
        if (L.visible === false) continue;
        for (const it of L.items) {
          if (it.t === 'door') continue;
          const el = s.querySelector(`[data-id="${it.id}"]`);
          if (!el || !el.getBBox) continue;
          const b = boxOf(el),
            cx = b.x + b.width / 2,
            cy = b.y + b.height / 2;
          if (cx >= r[0] && cx <= r[0] + r[2] && cy >= r[1] && cy <= r[1] + r[3]) list.push(it);
        }
      }
    }
    if (!list.length) return toast('В рамку ничего не попало. Сначала нарисуй значок, потом обведи его рамкой', 'bad');
    const a = await askTpl(list.length);
    if (!a) return;
    const key = 'u_' + uid(),
      // у вырезок свои имена: не путаются с вырезками самих предметов на карте
      body = list
        .map(it => itemSVG(it, M, false))
        .join('')
        .replace(/mm-c-/g, `mm-c-${key}-`);
    const t = { name: a.name, cat: a.cat, vb: r.map(v => Math.round(v * 10) / 10), body };
    if (a.kind === 'pat') t.fill = '#a9bcc4';
    lib()[a.kind][key] = t;
    persist();
    if (a.kind === 'spr') opt.sprite = key;
    else opt.mat = key;
    toast(`${a.kind === 'spr' ? 'Значок' : 'Узор'} «${a.name}» сохранен в «${a.cat}»`);
    paint();
    tools();
    side();
  }
  // рамка выбранного предмета с полями: для шаблона из одного предмета
  function selRect() {
    const el = sel && svgEl().querySelector(`[data-id="${sel}"]`);
    if (!el || !el.getBBox) return null;
    const b = boxOf(el),
      p = 2;
    return [b.x - p, b.y - p, b.x + b.width + p, b.y + b.height + p];
  }
  async function delTpl(kind, key) {
    const t = lib()[kind][key];
    if (!t) return;
    const used = store.maps.filter(m =>
      m.layers.some(
        L => L.items.some(it => it.s === key || it.pat === key) || Object.values(L.mat || {}).some(v => String(v).split('|')[0] === key)
      )
    ).length;
    if (
      !(await askOk(
        `Удалить ${kind === 'spr' ? 'значок' : 'узор'} «${t.name}»?${used ? ` Он есть на картах: ${used} — там он пропадет.` : ''}`
      ))
    )
      return;
    delete lib()[kind][key];
    if (opt.sprite === key) opt.sprite = 'mountain';
    if (opt.mat === key) opt.mat = 'tile';
    persist();
    paint();
    tools();
    side();
  }

  // ---------- нажатия и поля панелей ----------
  // слой id встает на место слоя to (остальные сдвигаются); одна запись в истории отмены
  function layerMove(id, to) {
    const i = M.layers.findIndex(x => x.id === id),
      j = M.layers.findIndex(x => x.id === to);
    if (i < 0 || j < 0 || i === j) return false;
    snapshot();
    const [L] = M.layers.splice(i, 1);
    M.layers.splice(j, 0, L);
    persist();
    paint();
    side();
    return true;
  }
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.mmt) return setTool(ds.mmt);
    if (ds.mmrefurn) return refurnish();
    if (ds.mmgenfold) {
      opt.genOpen = !opt.genOpen;
      return side();
    }
    if (ds.mmgen === 'undo') return undoGen();
    if (ds.mmgen) return generate(ds.mmgen === 'again');
    if (ds.mmrenum) return renumber();
    if (ds.mmrsel || ds.mmrlink || ds.mmropen) return roomAct(ds);
    if (ds.mmpin && sel) {
      const it = findItem(sel);
      if (!it) return;
      if (ds.mmpin === 'open') return G$.go && G$.go('lore', { loreBook: it.book, lorePage: it.page });
      const r = await askLorePage();
      if (!r) return;
      snapshot();
      Object.assign(it, r);
      persist();
      paint();
      return side();
    }
    if (ds.mmbool && sel) {
      boolOp = { op: ds.mmbool, id: sel };
      const ht =
        ds.mmbool === 'cut'
          ? 'Щелкни по области, которую нужно вырезать из выбранной'
          : 'Щелкни по области, которую нужно слить с выбранной';
      const hb = root.querySelector('.mm-hint');
      if (hb) hb.textContent = ht;
      return toast(ht);
    }
    if (ds.mmtplit && sel) {
      const r = selRect();
      return r && saveTpl(...r, findItem(sel));
    }
    // свой узор: выбранной области — заливкой, иначе — материалом пола
    if (ds.mmupat) {
      const cur = sel && findItem(sel);
      if (cur && cur.t === 'area') {
        const L = layerOf(sel);
        if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        snapshot();
        cur.pat = ds.mmupat;
        persist();
        paint();
        return side();
      }
      opt.mat = ds.mmupat;
      return setTool('floor');
    }
    // быстрый цвет: выбранному предмету (инструмент «Выбор») или будущему предмету
    if (ds.mmsw) {
      const cur = tool === 'select' && sel && findItem(sel);
      if (cur) {
        const L = layerOf(sel);
        if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        snapshot();
        cur[mainOf(cur.t)] = ds.mmsw;
        persist();
        paint();
        return side();
      }
      const k = colKey();
      if (!k) return;
      opt.col[k] = { ...(opt.col[k] || {}), [mainOf(tool)]: ds.mmsw };
      return tools();
    }
    if (ds.mmcreset) {
      delete opt.col[colKey()];
      return tools();
    }
    if (ds.mmtf && sel) {
      const cur = findItem(sel),
        L = layerOf(sel);
      if (!cur) return;
      if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
      snapshot();
      transform(cur, ds.mmtf);
      persist();
      paint();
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
      return setTool('sprite');
    }
    if (ds.mmcrumb) return gotoMap(ds.mmcrumb);
    if (ds.mmnestup) return gotoMap(M.parent);
    if (ds.mmnest && sel) {
      const it = findItem(sel);
      if (!it) return;
      if (ds.mmnest === 'open') return gotoMap(it.child);
      if (ds.mmnest === 'unlink') {
        snapshot();
        MapNest.unlink(store.maps, M.id, it.id);
        persist();
        return (side(), paint());
      }
      if (ds.mmnest === 'link') {
        const cid = ($('[data-mmnestmap]', root) || {}).value,
          r = MapNest.link(store.maps, M.id, it.id, cid);
        if (!r.ok) return toast(r.why, 'bad');
        snapshot();
        persist();
        toast(`Связано: «${MapNest.byId(store.maps, cid).name}»`);
        return (side(), paint());
      }
      if (ds.mmnest === 'new') {
        const kind = ($('[data-mmnestkind]', root) || {}).value || 'battle',
          def = it.name || it.title || itemName(it),
          n = await askText('Название вложенной карты', String(def || KINDS[kind].name).slice(0, 60));
        if (n === null || n === undefined) return;
        const m = newMap(kind, String(n).trim() || KINDS[kind].name);
        store.maps.push(m);
        const r = MapNest.link(store.maps, M.id, it.id, m.id);
        if (!r.ok) {
          store.maps = store.maps.filter(x => x !== m);
          return toast(r.why, 'bad');
        }
        snapshot();
        persist();
        toast(`Создана «${m.name}» и привязана`);
        return (side(), paint());
      }
      return;
    }
    if (ds.mmasset) {
      opt.asset = ds.mmasset;
      loadDim(opt.asset);
      return setTool('asset');
    }
    // ракурс в панели «Ассеты» и у выбранного предмета
    if (ds.mmpv) {
      opt.pview = ds.mmpv;
      return side();
    }
    if (ds.mmiv && sel) {
      const it = findItem(sel),
        r = it ? await nearestAlt(it, ds.mmiv) : null;
      if (!it || !r) return;
      snapshot();
      if (!it.pid && propAt(it.src)) it.pid = propAt(it.src)[0];
      // та же роль: если сейчас картинка набора с тем же номером раздела — берется первая подходящая
      it.src = r.src;
      persist();
      paint();
      if (!r.exact) toast('Точного варианта нет — подобран ближайший');
      return side();
    }
    if (ds.mmswap && sel) {
      const it = findItem(sel);
      if (!it) return;
      snapshot();
      it.src = ds.mmswap;
      persist();
      paint();
      return side();
    }
    // текстура: кисть пола, узор новых областей или узор выбранной области
    if (ds.mmtex) {
      if (ds.mmtexk === 'mat') opt.mat = ds.mmtex;
      else if (ds.mmtexk === 'apat') opt.apat = ds.mmtex;
      else if (ds.mmtexk === 'ipat' && sel) {
        const it = findItem(sel),
          LL = layerOf(sel);
        if (!it) return;
        if (LL && LL.locked) return toast(`Слой «${LL.name}» закрыт от правки`, 'bad');
        snapshot();
        it.pat = ds.mmtex;
        persist();
        paint();
      }
      if (ds.mmtexk !== 'ipat') tools();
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
        !(await askOk(`Удалить слой «${L.name}» вместе с содержимым?`))
      )
        return;
      snapshot();
      M.layers = M.layers.filter(x => x !== L);
      if (M.active === L.id) M.active = M.layers[M.layers.length - 1].id;
      if (sel && !findItem(sel)) sel = null;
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
      ds = t.dataset || {},
      num = t.type === 'number' || t.type === 'range';
    // поиск значка: прячем лишние кнопки и пустые категории, без перерисовки панели
    if (ds.mmsq) {
      sprQ = t.value;
      return sprFilter();
    }
    // раздел текстур в выборе материала
    if (ds.mmtexcat) {
      opt.texcat = t.value;
      return side();
    }
    // ассеты: группа, стиль, размер при установке
    if (ds.mmpk) {
      opt.pkit = t.value;
      return side();
    }
    if (ds.mmag || ds.mmas || ds.mmac || ds.mmak || ds.mmav || ds.mmasec) {
      if (ds.mmag) opt.agroup = t.value;
      if (ds.mmas) opt.astyle = t.value;
      if (ds.mmak) opt.akit = t.value;
      if (ds.mmav) opt.aview = t.value;
      if (ds.mmasec) opt.asec = t.value;
      if (ds.mmac) opt.assetCells = Number(t.value) > 0 ? Math.max(0.25, Number(t.value)) : '';
      if (e.type === 'change' && !ds.mmac) side();
      return;
    }
    // настройки генератора: только запоминаются; вид (комнаты или пещера) меняет набор полей
    if (ds.mmg) {
      opt.gen[ds.mmg] = ds.mmg === 'cw' || ds.mmg === 'rough' || ds.mmg === 'ruin' ? Number(t.value) : t.value;
      // тип уровня подставляет настройки комнат, формы, свет и заброшенность; дальше их можно менять по одному
      if (ds.mmg === 'level' && LEVELS[t.value]) {
        const Lv = LEVELS[t.value],
          near = (v, list) => String(list.map(Number).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)));
        Object.assign(opt.gen, Lv.p, {
          hub: Lv.p.hub ? 'on' : '',
          loops: near(Lv.p.loops ?? 0.3, [0, 0.15, 0.3, 0.5]),
          shapes: [...new Set(Lv.p.shapes)],
          ruin: Lv.ruin,
          light: '',
          furn: 'purpose',
        });
        side();
      }
      if (ds.mmg === 'kind' && e.type === 'change') side();
      return;
    }
    if (ds.mmgs) {
      if (e.type !== 'change') return;
      const S = new Set(opt.gen.shapes);
      if (t.checked) S.add(ds.mmgs);
      else if (S.size > 1) S.delete(ds.mmgs);
      else t.checked = true; // хотя бы одна форма комнат
      opt.gen.shapes = Object.keys(GEN_SHAPES).filter(k => S.has(k));
      return;
    }
    if (ds.mmdl || ds.mmdlown) return e.type === 'change' && onLook(t, ds);
    if (ds.mmnums) {
      if (e.type !== 'change') return;
      snapshot();
      M.nums = t.checked;
      if (M.nums && !roomsOf().length) autoRooms();
      persist();
      paint();
      tools();
      return side();
    }
    // заметка комнаты в ключе: один шаг отмены на всю правку поля
    if (ds.mmrn) {
      const it = findItem(ds.mmrn);
      if (!it) return;
      if (!t._snap) {
        snapshot();
        t._snap = true;
      }
      it.note = t.value;
      return persist();
    }
    if (ds.mmo) {
      const v = t.type === 'checkbox' ? t.checked : num ? Number(t.value) : t.value;
      if (ds.mmo === 'dstyle') {
        if (e.type !== 'change') return;
        snapshot();
        M.dstyle = v;
        delete M.dcol; // у нового стиля — его цвета
        persist();
        paint();
        return tools();
      }
      opt[ds.mmo] = ds.mmo === 'elev' ? Number(v) : v;
      // смена вида или формы меняет набор полей и цвета вида
      if (e.type === 'change' && ['pmode', 'shape', 'area', 'line', 'label', 'mat', 'smode', 'furn', 'rshape', 'deco'].includes(ds.mmo))
        tools();
      return;
    }
    // цвет и ширина до нанесения: запоминаются для этого вида
    if (ds.mmc) {
      const k = colKey();
      if (!k) return;
      const c = { ...(opt.col[k] || {}) };
      if (ds.mmc === 'w') {
        if (Number(t.value) > 0) c.w = Number(t.value);
        else delete c.w;
      } else c[ds.mmc] = t.value;
      opt.col[k] = c;
      const rb = $('[data-mmcreset]', root);
      if (rb) rb.disabled = false;
      else if (e.type === 'change') tools();
      return;
    }
    // свои цвета подземелья: пол, стены, фон
    if (ds.mmd) {
      if (!t._snap) {
        snapshot();
        t._snap = true;
      }
      M.dcol = { ...(M.dcol || {}), [ds.mmd]: t.value };
      persist();
      return paint();
    }
    if (ds.mmm) {
      if (e.type !== 'change' && ds.mmm !== 'name' && ds.mmm !== 'tex') return;
      if (ds.mmm === 'name') M.name = t.value;
      else if (ds.mmm === 'tex') {
        if (!t._snap) {
          snapshot();
          t._snap = true;
        }
        M.tex = Number(t.value);
        paint();
      } else {
        snapshot();
        if (ds.mmm === 'cw') M.w = Math.max(4, Math.min(2000, Number(t.value) || 4)) * M.cell;
        if (ds.mmm === 'ch') M.h = Math.max(4, Math.min(2000, Number(t.value) || 4)) * M.cell;
        if (ds.mmm === 'patK') {
          if (Number(t.value) > 0 && Number(t.value) !== 1) M.patK = Number(t.value);
          else delete M.patK;
        }
        if (ds.mmm === 'grid') {
          M.grid.type = t.value;
          M.grid.show = t.value !== 'none';
        }
        if (ds.mmm === 'bg') M.bg = t.value;
        // масштаб клетки и темп пути: пустое поле — не задано
        if (ds.mmm === 'unit' || ds.mmm === 'pace') {
          if (t.value === '' || !(Number(t.value) > 0)) delete M[ds.mmm];
          else M[ds.mmm] = Number(t.value);
        }
        if (ds.mmm === 'unitName') M.unitName = t.value.trim();
        paint();
        // эти поля есть и справа, и в строке пути по гексам: перерисовывается другая панель, фокус в этой не теряется
        if (['unit', 'unitName', 'pace'].includes(ds.mmm)) {
          if (t.closest('.mm-side')) tools();
          else side();
        }
      }
      return persist();
    }
    if (ds.mmp && sel) {
      const it = findItem(sel);
      if (!it) return;
      const LL = layerOf(sel);
      if (LL && LL.locked) return toast(`Слой «${LL.name}» закрыт от правки`, 'bad');
      if (e.type === 'change' || t.type === 'color' || t.type === 'text' || t.type === 'range') {
        if (!t._snap) {
          snapshot();
          t._snap = true;
        }
        const v = t.type === 'checkbox' ? t.checked : num || ds.mmp === 'rough' ? Number(t.value) : t.value;
        it[ds.mmp] = v;
        if (ds.mmp === 'rough' && v && !it.seed) it.seed = uid();
        persist();
        paint();
        if (e.type === 'change' && (t.tagName === 'SELECT' || t.type === 'checkbox')) side();
      }
    }
  }
  // ---------- выгрузка ----------
  const fileName = ext => (M.name || 'Карта').replace(/[\\/:*?"<>|]+/g, '_') + '.' + ext;
  // картинка карты: SVG → холст → PNG. Шрифт подписей внутри картинки — системный (Roboto, если установлен)
  async function inlineAssets() {
    const need = new Set([
      ...M.layers.flatMap(L => L.items.filter(x => x.t === 'asset').map(x => x.src)),
      ...texUsed(M).map(id => TEXREG.get(id).src),
    ]);
    for (const src of need) {
      if (ASSET_DATA.has(src)) continue;
      try {
        // картинка ассета через холст: так работает и в браузере, и в приложении (file://)
        const im = new Image();
        await new Promise((ok, no) => {
          im.onload = ok;
          im.onerror = no;
          im.src = 'assets/' + src;
        });
        const cv = document.createElement('canvas');
        cv.width = im.naturalWidth;
        cv.height = im.naturalHeight;
        cv.getContext('2d').drawImage(im, 0, 0);
        ASSET_DATA.set(src, cv.toDataURL('image/webp', 0.9));
      } catch {
        /* нет файла — останется ссылкой */
      }
    }
  }
  // type — формат картинки: PNG для выгрузки; на стол — WebP (большая карта с текстурами в PNG весит десятки мегабайт)
  async function toPng(scale, noGrid, type = 'image/png', q = 0.92) {
    await inlineAssets();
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
        res(c.toDataURL(type, q));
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
      const f = await api.saveText(
        fileName('svg'),
        '<?xml version="1.0" encoding="UTF-8"?>\n' + svgOf(M, { inkscape: true }),
        G$.SaveDirs ? G$.SaveDirs.where('map') : null
      );
      if (f) toast('SVG сохранен: слои откроются в Inkscape');
      return;
    }
    if (kind === 'png') {
      const scale = Math.min(2, 8000 / Math.max(M.w, M.h));
      const f = await api.saveDataUrl(fileName('png'), await toPng(scale), G$.SaveDirs ? G$.SaveDirs.where('map') : null);
      if (f) toast('PNG сохранен');
      return;
    }
    if (kind === 'table') return toTable();
    if (kind === '3d') return G$.Map3D && G$.Map3D.fromMap(M, s => toPng(s));
    if (kind === 'print') {
      const o = await askPrint();
      if (o) await printMap(o);
    }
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
  // сцена стола для карты id без перехода на стол (вложенные карты: «+» и «−» на столе); сцену кладет в список вызывающий
  async function sceneOf(id) {
    await load();
    const m = store.maps.find(x => x.id === id);
    if (!m) return null;
    const keep = M;
    M = m;
    try {
      return await buildScene();
    } finally {
      M = keep;
    }
  }
  async function toTableNow() {
    // недописанное сохранение стола — сначала на диск: иначе оно записалось бы позже и стерло новую сцену
    if (G$.Table && G$.Table.flush) await G$.Table.flush();
    const S = (await Parts.load('table', 'scenes')) || { scenes: [], active: null },
      sc = await buildScene();
    // сцена — в кампании, открытой на столе: стол с кампанией показывает только ее сцены, и новая карта на него не попадала
    // (стол уже открывали — его текущая кампания, она может быть еще не записана; иначе — записанная)
    let live;
    try {
      live = G$.Table && G$.Table.now && G$.Table.now().store;
    } catch (e) {
      live = null;
    }
    sc.camp = (live ? live.camp : S.camp) || '';
    // карта — сразу файлом (vttimg://), как у стола (table.js bigToFile): в данных сцены короткая ссылка
    if (window.api && window.api.imgExt) sc.map = await window.api.imgExt(sc.map).catch(() => sc.map);
    S.scenes.push(sc);
    S.active = sc.id;
    await Parts.save('table', 'scenes', S);
    toast(
      `На столе новая сцена «${sc.name}»${sc.walls.length ? `: стен ${sc.walls.filter(w => !w.door).length}, дверей ${sc.walls.filter(w => w.door).length}` : ''}`
    );
    if (G$.go) G$.go('table', { tableCamp: sc.camp });
  }
  async function buildScene() {
    const TCELL = 70,
      scale = Math.min(TCELL / M.cell, 8000 / Math.max(M.w, M.h)),
      png = await toPng(scale, true, 'image/webp'),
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
          // замкнутая стена (круглая башня, прямоугольник) — с отрезком от последней точки к первой
          const B = ptsOf(it, !!it.closed),
            P =
              it.smooth !== false
                ? hdOf(it)
                  ? sampleB(B, 4, !!it.closed, hdOf(it))
                  : sample(B, 4, !!it.closed)
                : it.closed
                  ? [...B, B[0]]
                  : B;
          for (let i = 1; i < P.length; i++)
            for (const [x1, y1, x2, y2] of cutDoors(P[i - 1], P[i], doorsAll))
              walls.push({
                x1: x1 * k,
                y1: y1 * k,
                x2: x2 * k,
                y2: y2 * k,
                ...(LINES[it.kind].tall ? { b: 0, t: LINES[it.kind].tall } : {}),
              });
        }
      }
    }
    const sc = {
      id: uid(),
      // связь сцены с картой (вложенные карты: стол переходит между сценами, не плодя дубли)
      mapId: M.id,
      mapK: k,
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
      // сетка высот для 3D-вида (map-3d-height.js): игрок получает рельеф вместе со сценой
      hgt: heightOf(M, areaD),
    };
    return sc;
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
    flush,
    sceneOf,
    svgOf,
    inline: inlineAssets,
    toPng,
    loops,
    areaD,
    wallSegs,
    newMap,
    _dbg: () => ({ M, store, view, tool, opt, sel, areaBool, steps: hist.length, paintNow, setView }),
  };
})();

export { Maps };
