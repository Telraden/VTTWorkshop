import { G$, reg } from './reg.js';
import { $, Parts, askText, esc, icon, toast, uid, askOk } from './util.js';
import { handlesOf, sampleB, hdOf, polyD, sample, ptsOf, ringsOf, areaD } from './mapmaker-geom.js';
import { rnd, hexAt, hexXY, hexSteps } from './mapmaker-gen.js';

import { furnishOne } from './mapmaker-furnish.js';

import { MapNest } from './map-nest.js';
import { KINDS, DSTYLE, AREAS, SHAPES, SWATCH, LINES, MATS, AGROUP, ASTYLE, LABELS, TOOLS, ROOM_THEMES } from './mapmaker-data.js';
import { heightOf, metersOf } from './map-3d-height.js';
import { Terrain } from './terrain.js';
import { fmtNum, COMPASS } from './mapmaker-scale.js';

import { makeMEvents } from './mapmaker-events.js';
import { makeMMake } from './mapmaker-make.js';
import { makeMStage } from './mapmaker-stage.js';
import { makeMSvg } from './mapmaker-svg.js';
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
  // стиль подземелья карты с ее своими цветами пола, стен и фона
  const dst = m => ({ ...DSTYLE[m.dstyle || 'paper'], ...(m.dcol || {}) });
  // цвета значков по умолчанию: в подземелье — цвета стиля
  // ассеты (app/assets-index.json, собирает tools/assets-import.py): группа → стиль → картинки
  const ASSET_DATA = new Map();
  let ASSETS = null;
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
    `<div class="mm-seg" role="group" aria-label="Ракурс" data-tip="${esc(title)}">${['art', 'top'].map(v => `<button type="button" class="${cur === v ? 'on' : ''}" ${attr}="${v}">${ARTV[v]}</button>`).join('')}</div>`;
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
          `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" data-tip="${esc(assetName(p))}" aria-label="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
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
      return `${gsel}</div>${viewSeg('top', 'data-mmpv', 'Как предмет выглядит на карте: рисунок (3/4) или вид сверху')}<div class="row gap wrap"><select data-mmpk="1" aria-label="Набор">${kits.map(k => `<option value="${esc(k)}"${k === kit ? ' selected' : ''}>${esc(kitName(k))}</option>`).join('')}</select><label class="f small">клеток<input type="number" min="0.25" max="20" step="0.25" data-mmac="1" value="${opt.assetCells || ''}" placeholder="авто" style="width:4.5rem"></label></div><div class="mm-sprs mm-assets">${topList(
        g,
        kit
      )
        .map(
          p =>
            `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" data-tip="${esc(assetName(p))}" aria-label="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
        )
        .join('')}</div></div>`;
    }
    return `${gsel}${g === 'rubble' ? '</div><p class="small muted">У обломков нет вида сверху: картинки одни для всех ракурсов.</p><div class="row gap wrap">' : ''}${SECOF[g] ? '</div>' + viewSeg('art', 'data-mmpv', 'Как предмет выглядит на карте: рисунок (3/4) или вид сверху') + '<div class="row gap wrap">' : ''}${
      styles.length > 1
        ? `<select data-mmas="1" aria-label="Стиль">${styles.map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${esc(ASTYLE[k] || k)}</option>`).join('')}</select>`
        : ''
    }<label class="f small">клеток<input type="number" min="0.25" max="20" step="0.25" data-mmac="1" value="${opt.assetCells || ''}" placeholder="авто" style="width:4rem"></label></div><div class="mm-sprs mm-assets">${shown
      .map(
        p =>
          `<button type="button" class="mm-spr${opt.asset === p && tool === 'asset' ? ' on' : ''}" data-mmasset="${esc(p)}" data-tip="${esc(assetName(p))}" aria-label="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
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
  // уровни «Высоты»: выше земли до +10, ниже (ямы, овраги, русла) до −5
  const ELEV = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    ELEV_DN = [1, 2, 3, 4, 5],
    ELEV_ALL = [...ELEV_DN.map(v => -v).reverse(), ...ELEV];
  // значки: viewBox 0 0 100 100, цвет — currentColor и вторая краска var(--mm2)
  const SPR = SPR_FILE;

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
  // Картограф: отрисовка карты в SVG — материалы, высоты, узоры и россыпь, значки и текстуры, сетка, предметы, подземелье, номера комнат — в mapmaker-svg.js
  const $MSvg = {
    get ASSET_DATA() {
      return ASSET_DATA;
    },
    get ELEV() {
      return ELEV;
    },
    get ELEV_DN() {
      return ELEV_DN;
    },
    get SPR() {
      return SPR;
    },
    get TEXREG() {
      return TEXREG;
    },
    get cellsIn() {
      return cellsIn;
    },
    get dst() {
      return dst;
    },
    get loops() {
      return loops;
    },
    get loreOf() {
      return loreOf;
    },
    get matOf() {
      return matOf;
    },
    get simplifyRing() {
      return simplifyRing;
    },
    get sprDef() {
      return sprDef;
    },
    get step() {
      return step;
    },
    get store() {
      return store;
    },
    get taperD() {
      return taperD;
    },
  };
  const { paintMap, paintCells, lib, sprName, tactical, unitOf, itemSVG, HATCH, SHADOW, lookOf, roomNums, svgOf, texUsed } =
    makeMSvg($MSvg);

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
              m => `<article class="mm-card"><button type="button" class="mm-th" data-mmopen="${m.id}" data-tip="Открыть" aria-label="Открыть">${thumb(m)}</button>
        <div class="mm-cap"><b>${esc(m.name)}</b><small class="muted">${KINDS[m.kind].name} · ${Math.round(m.w / m.cell)}×${Math.round(m.h / m.cell)} кл.${
          m.parent && MapNest.byId(store.maps, m.parent) ? ' · в «' + esc(MapNest.byId(store.maps, m.parent).name) + '»' : ''
        }</small></div>
        <div class="row gap"><button type="button" class="x" data-mmcopy="${m.id}" data-tip="Копия" aria-label="Копия">${icon('copy')}</button><button type="button" class="x" data-mmdel="${m.id}" data-tip="Удалить" aria-label="Удалить">${icon('delete')}</button></div></article>`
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
      ([k, t, ic, key]) =>
        `<button type="button" class="mm-tool" data-mmt="${k}" data-tip="${esc(t)} (${key})" aria-label="${esc(t)} (${key})">${icon(ic)}</button>`
    ).join(
      ''
    )}<span class="sp"></span><button type="button" class="mm-tool" data-mmundo="1" data-tip="Отменить (Ctrl+Z)" aria-label="Отменить">${icon('undo')}</button><button type="button" class="mm-tool" data-mmredo="1" data-tip="Повторить (Ctrl+Y)" aria-label="Повторить">${icon('redo')}</button><button type="button" class="mm-tool" data-mmfit="1" data-tip="Вся карта" aria-label="Вся карта">${icon('search')}</button></aside>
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
    `<span class="mm-sw" data-tip="Быстрые цвета">${SWATCH.map(c => `<button type="button" data-mmsw="${c}" style="background:${c}" data-tip="${c}" aria-label="${c}"></button>`).join('')}</span>`;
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
        ? `<button type="button" class="x" data-mmcreset="1" data-tip="Цвета по умолчанию: вернуть цвета этого вида" aria-label="Цвета по умолчанию"${opt.col[key] ? '' : ' disabled'}>${icon('undo')}</button>`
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
        s += `<select data-mmo="amode" data-tip="Что делать, если новая область касается такой же" aria-label="Что делать, если новая область касается такой же"><option value="join"${opt.amode !== 'over' ? ' selected' : ''}>Продолжать кусок</option><option value="over"${opt.amode === 'over' ? ' selected' : ''}>Поверх отдельно</option></select>`;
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
      h += `<select data-mmo="elev">${ELEV_ALL.map(v => `<option value="${v}"${opt.elev === v ? ' selected' : ''}>Уровень ${v > 0 ? '+' + v : '−' + -v}</option>`).join('')}</select>${pm}${
        opt.pmode === 'brush' ? br() : ''
      }${hint('Каждый следующий уровень выше предыдущего, тень и обрыв растут; уровни ниже нуля — ямы и овраги. С Alt — стирать')}`;
    if (tool === 'room')
      h += `<select data-mmo="furn" data-tip="Обставить новую комнату значками по теме" aria-label="Обставить новую комнату значками по теме"><option value="">Без обстановки</option><optgroup label="Картинки по назначению">${Object.entries(
        G$.HouseGen ? G$.HouseGen.TYPES : {}
      )
        .map(([k, v]) => `<option value="purpose:${k}"${opt.furn === 'purpose:' + k ? ' selected' : ''}>${v[0]}</option>`)
        .join('')}</optgroup><optgroup label="Значки">${Object.entries(ROOM_THEMES)
        .map(([k, v]) => `<option value="${k}"${opt.furn === k ? ' selected' : ''}>${v[0]}</option>`)
        .join(
          ''
        )}</optgroup></select>${lastFurn ? '<button type="button" class="btn ghost sm" data-mmrefurn="1">Перегенерировать</button>' : ''}<select data-mmo="rshape"><option value="rect"${opt.rshape === 'rect' ? ' selected' : ''}>Прямоугольная</option><option value="ellipse"${opt.rshape === 'ellipse' ? ' selected' : ''}>Круглая</option></select>${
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
      h += `<label class="f inl">Размер<input type="number" min="12" max="4000" step="4" data-mmo="spriteSize" value="${opt.spriteSize}"></label><label class="f inl">Густота<input type="range" min="0.2" max="1.5" step="0.1" data-mmo="scatter" value="${opt.scatter}"></label><select data-mmo="smode" data-tip="Как ставить значки, если тянуть мышь" aria-label="Как ставить значки, если тянуть мышь"><option value="scatter"${opt.smode !== 'path' ? ' selected' : ''}>Россыпью</option><option value="path"${opt.smode === 'path' ? ' selected' : ''}>Цепочкой вдоль линии</option></select><label class="f inl">Поворот ±<input type="number" min="0" max="180" step="15" data-mmo="srot" value="${opt.srot || 0}"></label><label class="f inl">Размер ±%<input type="number" min="0" max="60" step="5" data-mmo="svar" value="${opt.svar ?? 20}"></label>${colIn(key, 'Линии', 'color')}${colIn(key, 'Заливка', 'fill')}${swatches()}${reset}${hint(opt.smode === 'path' ? 'Значок выбери справа. Веди мышью — значки встанут цепочкой по линии: забор, деревья вдоль дороги, камни берега' : 'Значок выбери справа. Щелчок ставит один, если вести мышью — рассыплются несколько')}`;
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
    return `<label class="f inl">Гекс =<input type="number" min="0" step="any" data-mmm="unit" value="${u.v || ''}" placeholder="?"></label><input class="mm-un" data-mmm="unitName" value="${esc(u.n)}" data-tip="Единица расстояния" aria-label="Единица расстояния"><label class="f inl" data-tip="Сколько отряд проходит за день — по правилам твоей игры">В день, ${u.v ? esc(u.n) : 'гексов'}<input type="number" min="0" step="any" data-mmm="pace" value="${M.pace || ''}" placeholder="?"></label><b class="mm-route" data-mmroute="1">${draft && draft.route ? routeInfo(draft.pts) : ''}</b>${hint(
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
      return `<div class="mm-blk-in mm-nest"><label class="small muted">Вложенная карта</label><div class="row gap"><b>${esc(cur.name)}</b></div><div class="row gap wrap"><button type="button" class="btn sm" data-mmnest="open">Открыть</button><button type="button" class="btn ghost sm" data-mmnest="unlink" data-tip="Связь снимется, карты останутся">Убрать связь</button></div><p class="small muted">Двойной щелчок по этому предмету тоже открывает карту.</p></div>`;
    const free = store.maps.filter(m => MapNest.canLink(store.maps, M.id, m.id).ok);
    return `<div class="mm-blk-in mm-nest"><label class="small muted">Вложенная карта</label>${
      free.length
        ? `<div class="row gap wrap"><select data-mmnestmap="1" aria-label="Существующая карта">${free.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select><button type="button" class="btn ghost sm" data-mmnest="link">Связать</button></div>`
        : ''
    }<div class="row gap wrap"><select data-mmnestkind="1" aria-label="Вид новой карты">${Object.entries(KINDS)
      .map(([k, K]) => `<option value="${k}"${k === (MapNest.KIND_NEXT[M.kind] || 'battle') ? ' selected' : ''}>${esc(K.name)}</option>`)
      .join('')}</select><button type="button" class="btn sm" data-mmnest="new">Создать вложенную</button></div></div>`;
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
    el.innerHTML = `<div class="mm-blk"><div class="row gap between"><button type="button" class="btn ghost sm" data-mmback="1">${icon('u-chevron-left')}Все карты</button>${
      M.parent && MapNest.byId(store.maps, M.parent) ? `<button type="button" class="btn ghost sm" data-mmnestup="1">↑ Вверх</button>` : ''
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
      <label class="f">Масштаб узоров<input type="number" min="0.1" max="100" step="0.1" data-mmm="patK" value="${M.patK || 1}"></label>
      <div class="grid2 small"><label class="f">Размер клетки<input type="number" min="0" step="any" data-mmm="unit" value="${unitOf(M).v || ''}" placeholder="не задано"></label><label class="f">Единица<input data-mmm="unitName" value="${esc(unitOf(M).n)}"></label></div>
      <label class="chk"><input type="checkbox" data-mmm="ter3d"${M.ter3d ? ' checked' : ''}><span>Рельеф у сцены</span></label>${
        M.ter3d
          ? `<label class="f">Один уровень «Высоты», м<input type="number" min="0.1" max="100" step="0.1" data-mmm="lvM" value="${M.lvM || 1.5}"></label>`
          : ''
      }
      <div class="row gap mm-exp"><button type="button" class="btn sm" data-mmex="table">${icon('u-table')}На стол</button><button type="button" class="btn ghost sm" data-mmex="png">PNG</button><button type="button" class="btn ghost sm" data-mmex="svg">SVG</button><button type="button" class="btn ghost sm" data-mmex="print">${icon('u-print')}Печать</button><button type="button" class="btn ghost sm" data-mmex="3d" data-tip="Трехмерный вид карты: рельеф из гор, холмов и воды, наклон, поворот и масштаб (map-3d.js)" aria-label="Трехмерный вид карты: рельеф из гор, холмов и воды, наклон, поворот и масштаб (map-3d.js)">3D</button></div></div>
      ${lookBlock()}${keyBlock()}
      <div class="mm-blk"><div class="row between"><h4>Слои</h4><button type="button" class="x" data-mmladd="1" data-tip="Новый слой" aria-label="Новый слой">${icon('plus')}</button></div>
      <ul class="mm-layers">${[...M.layers]
        .reverse()
        .map(
          L => `<li class="${L.id === M.active ? 'on' : ''}" data-mml="${L.id}" draggable="true" data-tip="Перетащи, чтобы поменять порядок слоев"><button type="button" class="x" data-mmlvis="${L.id}" data-tip="${L.visible === false ? 'Показать' : 'Скрыть'}" aria-label="${L.visible === false ? 'Показать' : 'Скрыть'}">${icon(L.visible === false ? 'close' : 'vision')}</button>\
<button type="button" class="mm-ln" data-mmlact="${L.id}" data-tip="Сделать текущим; двойной щелчок — переименовать">${esc(L.name)}<small>${L.items.length + (L.cells || []).length + Object.keys(L.mat || {}).length + Object.keys(L.elev || {}).length ? ` · ${L.items.length}${(L.cells || []).length || Object.keys(L.mat || {}).length || Object.keys(L.elev || {}).length ? ' + участки' : ''}` : ''}</small></button>\
<button type="button" class="x" data-mmlup="${L.id}" data-tip="Выше" aria-label="Выше">▲</button><button type="button" class="x" data-mmldn="${L.id}" data-tip="Ниже" aria-label="Ниже">▼</button><button type="button" class="x" data-mmllock="${L.id}" data-tip="${L.locked ? 'Слой закрыт от правки: нажми, чтобы открыть' : 'Слой открыт: нажми, чтобы закрыть от правки'}" aria-label="${L.locked ? 'Слой закрыт от правки: нажми, чтобы открыть' : 'Слой открыт: нажми, чтобы закрыть от правки'}">${icon(L.locked ? 'u-lock' : 'u-unlock')}</button><button type="button" class="x" data-mmldel="${L.id}" data-tip="Удалить слой" aria-label="Удалить слой">${icon('delete')}</button></li>`
        )
        .join('')}</ul></div>
      ${
        it
          ? `<div class="mm-blk"><h4>Выбрано: ${esc(itemName(it))}</h4>${props(it)}${['area', 'pin', 'sprite', 'asset', 'label'].includes(it.t) ? nestBlock(it) : ''}<div class="row gap"><button type="button" class="btn ghost sm" data-mmdup="1">Копия</button><button type="button" class="btn ghost sm" data-mmup="1">Выше</button><button type="button" class="btn ghost sm" data-mmdn="1">Ниже</button><button type="button" class="btn danger sm" data-mmdelit="1">Убрать</button></div>${
              it.t !== 'door' ? `<button type="button" class="btn ghost sm" data-mmtplit="1">Сохранить как значок или узор</button>` : ''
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
                    return `<button type="button" class="mm-spr own${opt.mat === k && tool === 'floor' ? ' on' : ''}" data-mmupat="${k}" data-tip="${esc(n)}" aria-label="${esc(n)}"><svg viewBox="0 0 ${w} ${hh}" preserveAspectRatio="xMidYMid slice"><rect width="${w}" height="${hh}" fill="${v.fill || '#a9bcc4'}"/><rect width="${w}" height="${hh}" fill="url(#mm-p-${k})"/></svg></button>`;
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
      sprNode.innerHTML = `<div class="row between"><h4>Значки</h4><button type="button" class="btn ghost sm" data-mmt="grab">Свой значок</button></div><input class="mm-sq" data-mmsq="1" type="search" placeholder="Найти значок" value="">${sprCats()
        .map(
          c =>
            `<div class="mm-sprh muted small">${esc(c)}</div><div class="mm-sprs">${sprIn(c)
              .map(
                ([k, name, svg, own]) =>
                  `<button type="button" class="mm-spr${own ? ' own' : ''}" data-mmspr="${k}" data-tip="${esc(name)}${own ? ' (свой; правый щелчок — удалить)' : ''}">${svg}</button>`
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
        const hit = !q || (b.dataset.tip || b.title || '').toLowerCase().includes(q) || cat.includes(q);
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
        .map(([k, l, t]) => `<button type="button" class="btn ghost sm" data-mmtf="${k}" data-tip="${t}">${l}</button>`)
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
      )}${opac(it.op ?? A.op)}${rough()}${chk('smooth', 'Сглаживать углы', it.smooth !== false)}<p class="muted small">Точек: ${it.pts.length}${it.rings ? `, еще контуров: ${it.rings.length}` : ''}. Тяни точки на карте, «+» добавляет новую.</p>${tf}<div class="mm-tf"><span class="muted small">С другой областью</span><div class="row gap"><button type="button" class="btn ghost sm" data-mmbool="add" data-tip="Слить с другой областью в одну: щелкни по ней после этой кнопки">Объединить</button><button type="button" class="btn ghost sm" data-mmbool="cut" data-tip="Вырезать из этой области другую: щелкни по ней после этой кнопки (озеро в острове, поляна в лесу)">Вычесть</button></div></div>`;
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
                  `<button type="button" class="mm-spr${it.src === p ? ' on' : ''}" data-mmswap="${esc(p)}" data-tip="${esc(assetName(p))}" aria-label="${esc(assetName(p))}"><img src="assets/${esc(p)}" alt="" loading="lazy"></button>`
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
  // Картограф: холст — указатель (рисование, выбор, перетаскивание, кисть), клавиши, вставка, перенос и двери — в mapmaker-stage.js
  const $MStage = {
    get M() {
      return M;
    },
    get addItem() {
      return addItem;
    },
    get areaBool() {
      return areaBool;
    },
    get askLorePage() {
      return askLorePage;
    },
    get assetAr() {
      return assetAr;
    },
    get assetSize() {
      return assetSize;
    },
    get boolOp() {
      return boolOp;
    },
    set boolOp(v) {
      boolOp = v;
    },
    get brushArea() {
      return brushArea;
    },
    get brushMode() {
      return brushMode;
    },
    get canEdit() {
      return canEdit;
    },
    get clip() {
      return clip;
    },
    set clip(v) {
      clip = v;
    },
    get colDef() {
      return colDef;
    },
    get draft() {
      return draft;
    },
    set draft(v) {
      draft = v;
    },
    get drag() {
      return drag;
    },
    set drag(v) {
      drag = v;
    },
    get drawCol() {
      return drawCol;
    },
    get dropRooms() {
      return dropRooms;
    },
    get findItem() {
      return findItem;
    },
    get finishDraft() {
      return finishDraft;
    },
    get furnish() {
      return furnish;
    },
    get furnishDrawn() {
      return furnishDrawn;
    },
    get gotoMap() {
      return gotoMap;
    },
    get hexSnap() {
      return hexSnap;
    },
    get hoverP() {
      return hoverP;
    },
    set hoverP(v) {
      hoverP = v;
    },
    get isClosed() {
      return isClosed;
    },
    get itemName() {
      return itemName;
    },
    get joinSame() {
      return joinSame;
    },
    get lastFurn() {
      return lastFurn;
    },
    set lastFurn(v) {
      lastFurn = v;
    },
    get layer() {
      return layer;
    },
    get layerFor() {
      return layerFor;
    },
    get layerOf() {
      return layerOf;
    },
    get opt() {
      return opt;
    },
    get paint() {
      return paint;
    },
    get paintCells() {
      return paintCells;
    },
    get paintMap() {
      return paintMap;
    },
    get persist() {
      return persist;
    },
    get riverFrom() {
      return riverFrom;
    },
    get root() {
      return root;
    },
    get saveTpl() {
      return saveTpl;
    },
    get sel() {
      return sel;
    },
    set sel(v) {
      sel = v;
    },
    get selBox() {
      return selBox;
    },
    get setView() {
      return setView;
    },
    get shapeItem() {
      return shapeItem;
    },
    get side() {
      return side;
    },
    get snap() {
      return snap;
    },
    get snapshot() {
      return snapshot;
    },
    get step() {
      return step;
    },
    get store() {
      return store;
    },
    get svgEl() {
      return svgEl;
    },
    get tmp() {
      return tmp;
    },
    get toMap() {
      return toMap;
    },
    get tool() {
      return tool;
    },
    set tool(v) {
      tool = v;
    },
    get tools() {
      return tools;
    },
    get undoStep() {
      return undoStep;
    },
    get view() {
      return view;
    },
    get vsel() {
      return vsel;
    },
    set vsel(v) {
      vsel = v;
    },
  };
  const { bindStage, onKey, setTool, onKeyUp, transform, moveItem } = makeMStage($MStage);

  // ---------- генератор подземелья ----------
  // Картограф: генератор подземелья и местности, обстановка комнат, номера комнат и ключ, реки и маршруты, печать — в mapmaker-make.js
  const $MMake = {
    get HATCH() {
      return HATCH;
    },
    get M() {
      return M;
    },
    set M(v) {
      M = v;
    },
    get SHADOW() {
      return SHADOW;
    },
    get addItem() {
      return addItem;
    },
    get askLorePage() {
      return askLorePage;
    },
    get canEdit() {
      return canEdit;
    },
    get ck() {
      return ck;
    },
    get dimsOf() {
      return dimsOf;
    },
    get findItem() {
      return findItem;
    },
    get fit() {
      return fit;
    },
    get furnish() {
      return furnish;
    },
    get genLast() {
      return genLast;
    },
    set genLast(v) {
      genLast = v;
    },
    get hasElev() {
      return hasElev;
    },
    get hist() {
      return hist;
    },
    get lastFurn() {
      return lastFurn;
    },
    set lastFurn(v) {
      lastFurn = v;
    },
    get layer() {
      return layer;
    },
    get layerFor() {
      return layerFor;
    },
    get lookOf() {
      return lookOf;
    },
    get loreOf() {
      return loreOf;
    },
    get opt() {
      return opt;
    },
    get paint() {
      return paint;
    },
    get persist() {
      return persist;
    },
    get sel() {
      return sel;
    },
    set sel(v) {
      sel = v;
    },
    get setTool() {
      return setTool;
    },
    get side() {
      return side;
    },
    get simplify() {
      return simplify;
    },
    get snapshot() {
      return snapshot;
    },
    get step() {
      return step;
    },
    get store() {
      return store;
    },
    get svgOf() {
      return svgOf;
    },
    get tactical() {
      return tactical;
    },
    get tools() {
      return tools;
    },
  };
  const {
    GEN_SHAPES,
    genBlock,
    generate,
    undoGen,
    lookBlock,
    onLook,
    roomsOf,
    keyBlock,
    autoRooms,
    dropRooms,
    roomAct,
    renumber,
    riverFrom,
    routeHexes,
    askPrint,
    printMap,
  } = makeMMake($MMake);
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
          `<button type="button" class="mm-spr${cur === t.id ? ' on' : ''}" data-mmtex="${t.id}" data-mmtexk="${kind}" data-tip="${esc(t.name)}" aria-label="${esc(t.name)}"><img src="assets/${esc(t.src)}" alt="${esc(t.name)}" loading="lazy"></button>`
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
  // Картограф: нажатия и поля боковой панели (onClick, onField) — в mapmaker-events.js
  const $MEvents = {
    get GEN_SHAPES() {
      return GEN_SHAPES;
    },
    get M() {
      return M;
    },
    set M(v) {
      M = v;
    },
    get askLorePage() {
      return askLorePage;
    },
    get autoRooms() {
      return autoRooms;
    },
    get boolOp() {
      return boolOp;
    },
    set boolOp(v) {
      boolOp = v;
    },
    get colKey() {
      return colKey;
    },
    get exportMap() {
      return exportMap;
    },
    get findItem() {
      return findItem;
    },
    get fit() {
      return fit;
    },
    get generate() {
      return generate;
    },
    get gotoMap() {
      return gotoMap;
    },
    get itemName() {
      return itemName;
    },
    get layerOf() {
      return layerOf;
    },
    get list() {
      return list;
    },
    get loadDim() {
      return loadDim;
    },
    get mainOf() {
      return mainOf;
    },
    get moveItem() {
      return moveItem;
    },
    get nearestAlt() {
      return nearestAlt;
    },
    get newMap() {
      return newMap;
    },
    get onLook() {
      return onLook;
    },
    get opt() {
      return opt;
    },
    get paint() {
      return paint;
    },
    get persist() {
      return persist;
    },
    get propAt() {
      return propAt;
    },
    get refurnish() {
      return refurnish;
    },
    get renumber() {
      return renumber;
    },
    get roomAct() {
      return roomAct;
    },
    get roomsOf() {
      return roomsOf;
    },
    get root() {
      return root;
    },
    get saveTpl() {
      return saveTpl;
    },
    get sel() {
      return sel;
    },
    set sel(v) {
      sel = v;
    },
    get selBox() {
      return selBox;
    },
    get selRect() {
      return selRect;
    },
    get setTool() {
      return setTool;
    },
    get side() {
      return side;
    },
    get snapshot() {
      return snapshot;
    },
    get sprFilter() {
      return sprFilter;
    },
    get sprQ() {
      return sprQ;
    },
    set sprQ(v) {
      sprQ = v;
    },
    get store() {
      return store;
    },
    get tool() {
      return tool;
    },
    get tools() {
      return tools;
    },
    get transform() {
      return transform;
    },
    get undoGen() {
      return undoGen;
    },
    get undoStep() {
      return undoStep;
    },
  };
  const { onClick, onField } = makeMEvents($MEvents);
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
    // рельеф у сцены (флажок карты): высота земли в метрах через полклетки стола (terrain.js)
    if (M.ter3d) {
      const f = metersOf(M, areaD, M.lvM);
      Terrain.put(sc, f ? Terrain.fromFn(sc, (x, y) => f(x / k, y / k)) : Terrain.blank(sc));
    }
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
