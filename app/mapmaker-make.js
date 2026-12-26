import { LEVELS, assignPurposes } from './mapmaker-levels.js';
import { $, askOk, esc, icon, toast, uid } from './util.js';
import { ASTYLE, ROOM_THEMES } from './mapmaker-data.js';
import { chambers, genCave, genDungeon, hexAt, hexLine, hexXY, riverPath, rnd, wobble } from './mapmaker-gen.js';
import { floorsOf, furnishLevel } from './mapmaker-furnish.js';
import { G$ } from './reg.js';
import { ROOFS, genForest, genTown } from './mapmaker-outdoor.js';
import { PAPER, printHTML, printPlan } from './mapmaker-scale.js';
// Картограф: генератор подземелья и местности, обстановка комнат, номера комнат и ключ, реки и маршруты, печать
// VTT Workshop © Sardor Isakhodjaev. Вынесено из mapmaker.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeMMake(X) {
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
    mess: ['Беспорядок', { 0: 'Нет', 1: 'Легкий', 2: 'Заметный', 3: 'Погром' }],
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
    if (!X.tactical(X.M)) return '';
    const g = X.opt.gen,
      cave = g.kind === 'cave',
      outdoor = g.kind === 'forest' || g.kind === 'town',
      head = `<div class="row between"><h4>${icon('u-dungeon-generate')}Создать карту</h4><button type="button" class="x" data-mmgenfold="1" data-tip="${X.opt.genOpen ? 'Свернуть' : 'Развернуть'}">${X.opt.genOpen ? '▲' : '▼'}</button></div>`;
    if (!X.opt.genOpen) return `<div class="mm-blk mm-gen">${head}</div>`;
    const field = (k, [label, vals, onlyRooms]) =>
        (onlyRooms && (cave || outdoor)) || (outdoor && ['rough', 'ruin', 'mess', 'light', 'level'].includes(k))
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
        ? `<div class="grid2 small"><label class="f">Зерно<input data-mmg="seed" value="${esc(g.seed)}" placeholder="случайное"></label></div>`
        : ''
    }<div class="grid2 small"${outdoor ? ' style="display:none"' : ''}><label class="f">Обстановка<select data-mmg="furn"><option value="">Без обстановки</option><option value="purpose"${
      g.furn === 'purpose' ? ' selected' : ''
    }>По назначению комнат (картинки)</option><option value="random"${
      g.furn === 'random' ? ' selected' : ''
    }>Случайная</option><optgroup label="Картинки, по правилам">${['wood', 'stone', 'scifi', 'orc', 'belf', 'nelf', 'goblin', 'draenei']
      .map(k => `<option value="art:${k}"${g.furn === 'art:' + k ? ' selected' : ''}>Мебель: ${esc(ASTYLE[k])}</option>`)
      .join(
        ''
      )}</optgroup><optgroup label="Значки">${themes}</optgroup></select></label><label class="f">Зерно<input data-mmg="seed" value="${esc(
      g.seed
    )}" placeholder="случайное"></label></div>
      <div class="row gap"><button type="button" class="btn sm" data-mmgen="new">${icon('u-dungeon-generate')}Создать</button>${
        X.genLast ? '<button type="button" class="btn ghost sm" data-mmgen="again">Еще раз</button>' : ''
      }${X.genLast ? '<button type="button" class="btn ghost sm ico-lead" data-mmgen="undo">' + icon('u-undo-attack') + 'Отменить</button>' : ''}${X.genLast ? `<span class="muted small">зерно ${esc(X.genLast.seed)}</span>` : ''}</div>
      <p class="muted small">Получатся обычные комнаты, коридоры и двери на слое подземелья: их можно править всеми инструментами. Ctrl+Z убирает все сразу.</p></div>`;
  }
  // слой для генерации: текущий, если он подземелья или свой; иначе слой подземелья карты (layerFor); нет — null
  function genLayer() {
    X.layerFor('room');
    const L = X.layer();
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
      at = X.M.layers.findIndex(l => l.role === 'terrain');
    X.M.layers.splice(at + 1, 0, L);
    X.M.active = L.id;
    return L;
  }
  // генерация: клетки, двери и номера комнат на слое подземелья, обстановка — на слое обстановки.
  // Вся генерация — один шаг отмены; «Еще раз» возвращает карту к снимку до генерации и создает заново с новым зерном.
  async function generate(again) {
    const g = X.opt.gen;
    if (again && X.genLast) {
      X.M = JSON.parse(X.genLast.base);
      X.store.maps[X.store.maps.findIndex(m => m.id === X.M.id)] = X.M;
    } else {
      const L0 = genLayer();
      if (L0 && !X.canEdit()) return;
      if (L0 && (L0.cells || []).length && !(await askOk(`На слое «${L0.name}» уже есть подземелье. Заменить его новым?`))) return;
      X.snapshot();
      X.genLast = { base: X.hist[X.hist.length - 1] };
    }
    const [w, h] = GEN_SIZE[g.size] || GEN_SIZE.m,
      seed = again || !String(g.seed).trim() ? String(Math.floor(Math.random() * 1e6)) : String(g.seed).trim();
    if (g.kind === 'forest' || g.kind === 'town') return generateOutdoor(g, w, h, seed);
    const L = genLayer() || addDungeonLayer(),
      grew = X.M.w < w * X.M.cell || X.M.h < h * X.M.cell,
      R = (g.kind === 'cave' ? genCave : genDungeon)({ ...g, w, h, seed }),
      s = X.step();
    X.M.w = Math.max(X.M.w, w * X.M.cell);
    X.M.h = Math.max(X.M.h, h * X.M.cell);
    // подземелье посередине карты, со сдвигом на целые клетки (2 полуклетки)
    const ox = 2 * Math.floor((X.M.w / X.M.cell - w) / 2),
      oy = 2 * Math.floor((X.M.h / X.M.cell - h) / 2);
    L.cells = R.cells.map(([i, j]) => X.ck(i + ox, j + oy));
    L.items = L.items.filter(it => it.t !== 'door' && it.t !== 'room');
    for (const d of R.doors) L.items.push({ id: uid(), t: 'door', x: (d.x + ox) * s, y: (d.y + oy) * s, v: d.v });
    const rooms = genRooms(R.rooms, g.kind === 'cave', ox, oy),
      lvl = LEVELS[g.level] ? g.level : g.furn === 'purpose' ? (g.kind === 'cave' ? 'lair' : 'fortress') : '',
      purposes = g.kind === 'cave' || !lvl ? [] : assignPurposes(R.rooms, lvl, seed);
    rooms.forEach(r => (r.purpose = purposes[r.meta.i] || ''));
    X.M.nums = true;
    for (const r of rooms) L.items.push({ id: uid(), t: 'room', x: (r.rect[0] + r.rect[2]) / 2, y: (r.rect[1] + r.rect[3]) / 2 });
    // обстановка генератора — группы «fg:…» (у ручной в номере двоеточия не бывает); закрытые слои не трогаются
    for (const Ly of X.M.layers) if (!Ly.locked) Ly.items = Ly.items.filter(it => !String(it.furn || '').startsWith('fg:'));
    // материалы пола: комнаты по назначению, коридоры — общий для уровня
    L.mat = {};
    const floorSet = new Set(L.cells);
    if (lvl && g.floors !== false) L.mat = floorsOf({ level: lvl, floor: floorSet, rooms, s });
    if (g.furn === 'purpose') await furnishPurpose(rooms, g, seed, floorSet, lvl, ox, oy, g.kind === 'cave');
    else if (g.furn) furnishRooms(rooms, g, seed, floorSet);
    X.genLast.seed = seed;
    X.sel = null;
    X.lastFurn = null;
    X.persist();
    X.paint();
    if (grew) X.fit();
    X.tools();
    X.side();
    toast(
      `Готово: ${g.kind === 'cave' ? 'залов' : 'комнат'} ${rooms.length}, дверей ${R.doors.length}${grew ? `. Карта стала ${w}×${h} клеток` : ''}`
    );
  }
  // комнаты генератора → прямоугольники в px по порядку чтения (сверху вниз полосами по 4 клетки, слева направо)
  function genRooms(list, cave, ox, oy) {
    const s = X.step(),
      out = list.map((r, i) => {
        if (cave) {
          const cx = (r.i + ox + 0.5) * s,
            cy = (r.j + oy + 0.5) * s,
            d = r.d * s,
            c = X.M.cell;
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
      band = X.M.cell * 4;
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
      L = X.M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || X.layer(),
      doors = X.M.layers.flatMap(Ly => Ly.items.filter(x => x.t === 'door')).map(d => ({ x: d.x, y: d.y })),
      byArea = [...rooms].sort(
        (a, b) => (b.rect[2] - b.rect[0]) * (b.rect[3] - b.rect[1]) - (a.rect[2] - a.rect[0]) * (a.rect[3] - a.rect[1])
      );
    byArea.forEach((r, i) => {
      const area = ((r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1])) / (X.M.cell * X.M.cell),
        type =
          i === 0 && area > 30
            ? 'throne'
            : area < 9
              ? R() < 0.5
                ? 'storage'
                : 'bedroom'
              : DUNGEON_ROOMS[Math.floor(R() * DUNGEON_ROOMS.length)],
        gid = 'fg:' + uid(),
        T = H.furnishRoom(type, r.rect, X.M.cell, { style, doors, seed: seed + ':' + i });
      for (const t of T) {
        const src = P.srcs(t.prop)[0].replace(/^assets\//, ''),
          z = Math.max(t.prop.w || 1, t.prop.h || 1) * X.M.cell;
        L.items.push({
          id: uid(),
          t: 'asset',
          src,
          x: t.x + (t.size * X.M.cell) / 2,
          y: t.y + (t.size * X.M.cell) / 2,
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
    const L = X.M.layers.find(l => !l.locked && /Обстановк|Объект|Значк/i.test(l.name)) || X.layer(),
      doors = X.M.layers.flatMap(Ly => Ly.items.filter(x => x.t === 'door')).map(d => ({ x: d.x, y: d.y })),
      style = g.style || 'stone';
    const items = await furnishLevel({
      rooms,
      doors,
      cell: X.M.cell,
      s: X.step(),
      floor,
      ox,
      oy,
      seed,
      level: lvl,
      ruin: g.ruin,
      mess: g.mess,
      light: g.light,
      style,
      Props: P,
      HouseGen: H,
      dims: X.dimsOf,
      uid,
      caveDecor: cave,
    });
    L.items.push(...items);
  }
  // лесная поляна и улица города: земля — материалами текстур на слое земли, деревья, крыши и прочее — предметами слоя объектов
  async function generateOutdoor(g, w, h, seed) {
    const c = X.M.cell,
      T = X.M.layers.find(l => l.role === 'terrain') || X.layer(),
      O = X.M.layers.find(l => l.role === 'icons') || X.layer(),
      dens = { few: 0.6, mid: 1, many: 1.4 }[g.rooms] || 1;
    X.M.w = w * c;
    X.M.h = h * c;
    const roofs = {};
    if (g.kind === 'town')
      for (const f of ROOFS) roofs['kits/nature/top/' + f + '.webp'] = (await X.dimsOf('kits/nature/top/' + f + '.webp')) || [160, 128];
    const R = g.kind === 'forest' ? genForest({ w, h, seed, density: dens }) : genTown({ w, h, seed, density: dens, roofs });
    T.mat = R.mats;
    T.cells = [];
    const gid = 'fg:' + uid();
    for (const Ly of X.M.layers) if (!Ly.locked) Ly.items = Ly.items.filter(it => !String(it.furn || '').startsWith('fg:'));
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
    X.genLast.seed = seed;
    X.sel = null;
    X.lastFurn = null;
    X.persist();
    X.paint();
    X.fit();
    X.tools();
    X.side();
    toast(g.kind === 'forest' ? `Готово: лесная поляна ${w}×${h} клеток` : `Готово: улица города ${w}×${h} клеток, домов ${R.houses}`);
  }
  // «Отменить»: карта до генерации (то же, что «Еще раз» делает перед новой)
  function undoGen() {
    if (!X.genLast) return;
    X.M = JSON.parse(X.genLast.base);
    X.store.maps[X.store.maps.findIndex(m => m.id === X.M.id)] = X.M;
    X.genLast = null;
    X.sel = null;
    X.lastFurn = null;
    X.persist();
    X.paint();
    X.tools();
    X.side();
    toast('Карта возвращена к виду до генерации');
  }
  function furnishRooms(rooms, g, seed, floor) {
    if (String(g.furn).startsWith('art:')) return furnishArt(rooms, g, seed);
    const R = rnd(seed + 'f'),
      list = Object.keys(ROOM_THEMES).filter(k => k !== 'cave'),
      s = X.step();
    rooms.forEach((r, i) => {
      const theme = g.furn !== 'random' ? g.furn : g.kind === 'cave' ? 'cave' : list[Math.floor(R() * list.length)];
      X.furnish(...r.rect, theme, seed + ':' + i, r.round, 'fg:' + uid());
    });
    for (const L of X.M.layers)
      L.items = L.items.filter(
        it => !String(it.furn || '').startsWith('fg:') || floor.has(X.ck(Math.floor(it.x / s), Math.floor(it.y / s)))
      );
  }

  // ---------- вид подземелья ----------
  function lookBlock() {
    const L = X.layer();
    if (X.M.kind !== 'dungeon' && !X.M.layers.some(l => (l.cells || []).length)) return '';
    const lk = X.lookOf(L, X.M),
      sel = (k, label, obj) =>
        `<label class="f">${label}<select data-mmdl="${k}">${Object.entries(obj)
          .map(([v, n]) => `<option value="${v}"${String(lk[k]) === v ? ' selected' : ''}>${n}</option>`)
          .join('')}</select></label>`;
    return `<div class="mm-blk mm-look"><h4>Вид подземелья</h4><div class="grid2 small">${sel('hatch', 'Штриховка вокруг', X.HATCH)}${sel(
      'shadow',
      'Тень у стен',
      X.SHADOW
    )}${sel('rough', 'Стены от руки', { 0: 'Нет', 1: 'Слегка', 2: 'Заметно', 3: 'Сильно' })}<label class="chk"><input type="checkbox" data-mmdl="round"${
      lk.round ? ' checked' : ''
    }><span>Скруглять углы</span></label></div>${
      (L.cells || []).length
        ? `<label class="chk"><input type="checkbox" data-mmdlown="1"${L.dlook ? ' checked' : ''}><span>Свой вид у слоя «${esc(L.name)}»</span></label>`
        : ''
    }</div>`;
  }
  function onLook(t, ds) {
    X.snapshot();
    const L = X.layer();
    if (ds.mmdlown) {
      if (t.checked) L.dlook = { ...X.lookOf(L, X.M) };
      else delete L.dlook;
    } else {
      const to = L.dlook || (X.M.dlook = X.M.dlook || {});
      to[ds.mmdl] = ds.mmdl === 'round' ? t.checked : ds.mmdl === 'rough' ? Number(t.value) : t.value;
    }
    X.persist();
    X.paint();
    X.side();
  }

  // ---------- номера комнат и ключ ----------
  const roomsOf = () => X.M.layers.flatMap(L => L.items.filter(it => it.t === 'room'));
  function keyBlock() {
    const R = roomsOf();
    if (!X.tactical(X.M) && !R.length) return '';
    return `<div class="mm-blk mm-key"><div class="row between"><h4>Комнаты</h4><label class="chk"><input type="checkbox" data-mmnums="1"${
      X.M.nums ? ' checked' : ''
    }><span>Номера комнат</span></label></div>${
      R.length
        ? `<ol class="mm-keyl">${R.map(
            (it, i) =>
              `<li${it.id === X.sel ? ' class="on"' : ''}><button type="button" class="mm-kn" data-mmrsel="${it.id}" data-tip="Выбрать на карте">${i + 1}</button><input data-mmrn="${it.id}" value="${esc(
                it.note || ''
              )}" placeholder="Что здесь"><button type="button" class="x" data-mmrlink="${it.id}" data-tip="${it.page ? 'Другая страница лора' : 'Связать со страницей лора'}" aria-label="${it.page ? 'Другая страница лора' : 'Связать со страницей лора'}">${icon('u-link')}</button>${
                it.page
                  ? `<button type="button" class="mm-klink" data-mmropen="${it.id}" data-tip="Открыть страницу лора">${esc(X.loreOf(it).title)}</button>`
                  : ''
              }</li>`
          ).join(
            ''
          )}</ol><div class="row gap"><button type="button" class="btn ghost sm" data-mmrenum="1">Перенумеровать по порядку</button></div>`
        : X.M.nums
          ? '<p class="muted small">Новые комнаты получат номера сами.</p>'
          : ''
    }<p class="muted small">Номера и заметки видит только ведущий: на стол и в печать для игроков они не попадают.</p></div>`;
  }
  // номера для уже нарисованного подземелья: по залам (места дальше всего от стен) каждого слоя с клетками
  function autoRooms() {
    const s = X.step(),
      W = Math.ceil(X.M.w / s),
      H = Math.ceil(X.M.h / s);
    for (const L of X.M.layers) {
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
      s = X.step();
    L.items = L.items.filter(it => it.t !== 'room' || S.has(X.ck(Math.floor(it.x / s), Math.floor(it.y / s))));
  }
  // кнопки ключа: выбрать номер на карте, связать с лором, открыть страницу лора
  async function roomAct(ds) {
    const it = X.findItem(ds.mmrsel || ds.mmrlink || ds.mmropen);
    if (!it) return;
    if (ds.mmropen) return G$.go && G$.go('lore', { loreBook: it.book, lorePage: it.page });
    if (ds.mmrsel) {
      X.sel = it.id;
      return X.setTool('select');
    }
    const r = await X.askLorePage();
    if (!r) return;
    X.snapshot();
    Object.assign(it, r);
    X.persist();
    X.side();
  }
  function renumber() {
    X.snapshot();
    for (const L of X.M.layers) {
      const R = L.items.filter(it => it.t === 'room').sort(byReading(r => [r.x, r.y]));
      L.items = [...L.items.filter(it => it.t !== 'room'), ...R];
    }
    X.persist();
    X.paint();
    X.side();
  }
  const legendOf = () => roomsOf().map((it, i) => [i + 1, [it.note, it.page && X.loreOf(it).title].filter(Boolean).join(' — ')]);

  // ---------- река по высотам и путь по гексам ----------
  // уровень полуклетки — наибольший из видимых слоев; исток — щелчок; итог — обычная линия «Река» (исток узкий)
  function riverFrom(p) {
    if (!X.hasElev()) return toast('Сначала подними местность инструментом «Высота»', 'bad');
    const s = X.step(),
      W = Math.ceil(X.M.w / s),
      H = Math.ceil(X.M.h / s),
      lv = new Map();
    for (const L of X.M.layers)
      if (L.visible !== false)
        for (const [k, v] of Object.entries(L.elev || {})) lv.set(k, lv.has(k) ? Math.max(lv.get(k), Number(v) || 0) : Number(v) || 0);
    const start = [Math.max(0, Math.min(W - 1, Math.floor(p[0] / s))), Math.max(0, Math.min(H - 1, Math.floor(p[1] / s)))],
      { path, end } = riverPath((i, j) => lv.get(X.ck(i, j)) || 0, W, H, start, uid());
    if (path.length < 3) return toast('Отсюда реке некуда течь: щелкни выше или дальше от края', 'bad');
    const P = X.simplify(
      path.map(([i, j]) => [(i + 0.5) * s, (j + 0.5) * s]),
      s * 0.7
    );
    // у края карты река доходит до самой кромки
    if (end === 'edge') {
      const q = P[P.length - 1],
        d = [q[0], X.M.w - q[0], q[1], X.M.h - q[1]],
        k = d.indexOf(Math.min(...d));
      P[P.length - 1] = k === 0 ? [0, q[1]] : k === 1 ? [X.M.w, q[1]] : k === 2 ? [q[0], 0] : [q[0], X.M.h];
    }
    const it = X.addItem({ t: 'line', kind: 'river', pts: wobble(P, s * 0.3, X.M.cell * 1.5, 'r' + uid(), false), smooth: true });
    if (!it) return;
    X.sel = it.id;
    X.paint();
    X.side();
    toast(end === 'edge' ? 'Река дошла до края карты' : 'Река закончилась в низине: там может быть озеро');
  }
  // гексы рисуемого пути — подсветкой
  function routeHexes(P, w) {
    const c = X.M.cell,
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
    const s = X.step();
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
    for (const L of X.M.layers) {
      if (L.visible === false) continue;
      for (const k of [...(L.cells || []), ...Object.keys(L.mat || {}), ...Object.keys(L.elev || {})]) {
        const [i, j] = k.split(',').map(Number);
        add(i * s, j * s, (i + 1) * s, (j + 1) * s);
      }
      for (const it of L.items) {
        if (it.pts) for (const [x, y] of [...it.pts, ...(it.rings || []).flat()]) add(x, y, x, y);
        else if (it.t === 'scale') add(it.x, it.y, it.x + (it.cells || 5) * X.M.cell, it.y + X.M.cell * Math.max(1, Number(it.k) || 1));
        else {
          const r = (it.size || X.M.cell) / 2,
            w = it.t === 'label' ? Math.max(r, (String(it.text).length * (it.size || 20) * 0.6) / 2) : r;
          add(it.x - w, it.y - r, it.x + w, it.y + r);
        }
      }
    }
    if (x0 === Infinity) return null;
    const c = X.M.cell;
    return [
      Math.max(0, Math.floor(x0 / c) - 1) * c,
      Math.max(0, Math.floor(y0 / c) - 1) * c,
      Math.min(X.M.w, (Math.ceil(x1m / c) + 1) * c),
      Math.min(X.M.h, (Math.ceil(y1m / c) + 1) * c),
    ];
  }
  // раскладка печати по настройкам окна: вся карта или только нарисованное
  function planOf(o) {
    const k = o.mm / X.M.cell,
      [x0, y0, x1, y1] = (o.crop && contentBox()) || [0, 0, X.M.w, X.M.h];
    return printPlan({
      W: (x1 - x0) * k,
      H: (y1 - y0) * k,
      ox: x0 * k,
      oy: y0 * k,
      MW: X.M.w * k,
      MH: X.M.h * k,
      paper: o.paper,
      land: o.land,
      overlap: o.overlap,
    });
  }
  // окно настроек печати: клетка (дюйм или 25 мм), бумага, положение, нахлест, для игроков; ответ — настройки или null
  function askPrint() {
    return new Promise(res => {
      const o = document.createElement('div'),
        cols = Math.round(X.M.w / X.M.cell),
        rows = Math.round(X.M.h / X.M.cell);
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
    const url = URL.createObjectURL(new Blob([X.svgOf(X.M, { players: o.players })], { type: 'image/svg+xml' })),
      P = planOf(o),
      pr = $('#print') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print' })),
      st = document.createElement('style');
    pr.morphHTML = printHTML(url, P, { title: X.M.name, cellMm: o.mm, inch: o.mm === 25.4, legend: o.players ? [] : legendOf() });
    await Promise.all([...pr.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    st.id = 'pstyle';
    st.textContent = `@page { size: ${P.name}${P.land ? ' landscape' : ''}; margin: 0; }`;
    document.head.appendChild(st);
    document.body.classList.add('printing', 'mmprint');
    try {
      if (o.to === 'paper') await api.printPaper();
      else if (await api.printPdf({ name: X.M.name, canvas: true, where: G$.SaveDirs ? G$.SaveDirs.where('map') : null }))
        toast(`PDF сохранен: листов ${P.pages.length + 1}`);
    } finally {
      document.body.classList.remove('printing', 'mmprint');
      pr.innerHTML = '';
      st.remove();
      URL.revokeObjectURL(url);
    }
  }

  return {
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
  };
}
export { makeMMake };
