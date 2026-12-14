// Стол: рельеф сцены (terrain.js) — включение у сцены, сетка из карты Картографа и кисть «Рельеф» ведущего.
// По умолчанию сцена плоская; рельеф включается флажком в настройках сцены («Зрение и туман») или первым мазком кисти.
// Кисть: поднять, опустить (на шаг за мазок, мягкий край), задать высоту, выровнять по точке начала мазка, сгладить.
// Пока выбрана кисть, высоты показаны цветом поверх карты, под курсором — высота земли. Ctrl+Z отменяет мазки
// (правки записываются в сцену перед шагом истории, table.js save). T — доступ к состоянию и функциям стола.
// VTT Workshop © Sardor Isakhodjaev
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Parts, toast } from './util.js';
import { Terrain } from './terrain.js';
import { metersOf } from './map-3d-height.js';
import { MapNest } from './map-nest.js';

// метры → единицы сцены (футы, если сетка в футах; иначе считаем метрами)
const perM = sc => (/^(фт|фут|ft|feet|foot)/i.test(String((sc.grid && sc.grid.unitName) || '').trim()) ? 1 / 0.3048 : 1);
const fmt = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU');

// сетка из карты Картографа, с которой сделана сцена (sc.mapId, масштаб sc.mapK); null — карты нет или на ней нечего поднимать
async function fromMap(sc) {
  if (!sc.mapId || !G$.Maps) return null;
  const st = await Parts.load('maps', 'maps').catch(() => null),
    m = st && MapNest.byId(st.maps || [], sc.mapId);
  if (!m) return null;
  const f = metersOf(m, G$.Maps.areaD, m.lvM),
    k = Number(sc.mapK) || sc.w / (m.w || sc.w),
    u = perM(sc);
  return f ? Terrain.fromFn(sc, (x, y) => f(x / k, y / k) * u) : null;
}
// включить рельеф сцены: прежние правки остаются; новой сцене — из карты Картографа или ровная земля
async function enable(sc, T) {
  if (sc.ter && sc.terD) {
    sc.ter.on = true;
  } else {
    const g = (await fromMap(sc).catch(() => null)) || Terrain.blank(sc);
    Terrain.put(sc, g);
    toast(sc.mapId && !g.flat ? 'Рельеф взят из карты Картографа' : 'Рельеф включен: земля ровная, высоты задает кисть «Рельеф» (H)');
  }
  done(sc, T);
}
function disable(sc, T) {
  if (sc.ter) sc.ter.on = false;
  done(sc, T);
}
// пересчитать из карты (ручные правки пропадают; Ctrl+Z возвращает)
async function remap(sc, T) {
  const g = await fromMap(sc).catch(() => null);
  if (!g) return toast('У этой сцены нет карты Картографа с рельефом', 'bad');
  Terrain.put(sc, g);
  toast('Рельеф пересчитан из карты. Ctrl+Z — вернуть');
  done(sc, T);
}
function flatten(sc, T) {
  Terrain.put(sc, Terrain.blank(sc));
  toast('Земля выровнена. Ctrl+Z — вернуть');
  done(sc, T);
}
function done(sc, T) {
  if (sc === TS.sc) TS.dirtyVis = true;
  if (T) {
    T.save();
    T.panel();
    T.draw();
  }
}

// строки настроек сцены (раздел «Зрение и туман», table-vision.js settingsHtml)
function settingsHtml(sc) {
  const on = Terrain.on(sc),
    u = (sc.grid && sc.grid.unitName) || '';
  let lo = '',
    g = on && Terrain.grid(sc);
  if (g) lo = g.flat ? `земля ровная, ${fmt(g.lo)} ${u}` : `от ${fmt(g.lo)} до ${fmt(g.hi)} ${u}`;
  return HTM`<label class="chk" title="Высота земли сцены: холмы закрывают обзор и свет, токены стоят на земле, 3D-вид — в настоящем масштабе. Выключено — сцена плоская, как раньше"><input type="checkbox" data-tvis="ter"${on ? ' checked' : ''}><span>Рельеф (3D)</span></label>${
    on
      ? HTM`<p class="small muted" data-terinfo="1">Высоты: ${lo}. Правка — кисть «Рельеф» (H).</p><div class="row gap">${
          sc.mapId
            ? '<button type="button" class="btn ghost sm" data-tvis="terMap" title="Заново из областей и уровней «Высоты» Картографа; ручные правки пропадут">Из карты</button>'
            : ''
        }<button type="button" class="btn ghost sm" data-tvis="terFlat">Выровнять все</button></div>`
      : ''
  }`;
}
// поле или кнопка настроек; true — обработано
function onSettings(t, sc, T) {
  const k = t && t.dataset && t.dataset.tvis;
  if (k === 'ter') {
    if (t.checked) enable(sc, T);
    else disable(sc, T);
    return true;
  }
  if (k === 'terMap') return (remap(sc, T), true);
  if (k === 'terFlat') return (flatten(sc, T), true);
  return false;
}

// ---------- кисть ----------
const MODES = [
  ['up', 'Поднять'],
  ['down', 'Опустить'],
  ['set', 'Задать высоту'],
  ['flat', 'Выровнять'],
  ['smooth', 'Сгладить'],
];
function makeTerrainTool(T) {
  const B = (TS.terBrush = TS.terBrush || { mode: 'up', r: 1.5, step: 1.5, val: 0 }),
    cell = () => T.cell(),
    brushR = () => Math.max(0.25, Number(B.r) || 1) * cell();
  let cur = null; // курсор в координатах сцены
  // нажатие: рельеф выключен — включается (кисть — явное действие ведущего)
  function down(x, y, e) {
    const sc = TS.sc;
    if (!Terrain.on(sc)) {
      enable(sc, T);
      return null;
    }
    const mode = e && e.shiftKey && (B.mode === 'up' || B.mode === 'down') ? (B.mode === 'up' ? 'down' : 'up') : B.mode,
      d = { terTool: true, b: { mode, step: B.step, val: mode === 'flat' ? Terrain.at(sc, x, y) : B.val }, last: [x, y] };
    TS.histLab = 'правка рельефа';
    paint(d, x, y);
    return d;
  }
  // мазок по пути: точки через треть радиуса, чтобы край не был зубчатым
  function paint(d, x, y) {
    const [x0, y0] = d.last,
      r = brushR(),
      n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / Math.max(4, r / 3)));
    let ch = false;
    for (let i = 1; i <= n; i++) ch = Terrain.dab(TS.sc, x0 + ((x - x0) * i) / n, y0 + ((y - y0) * i) / n, r, d.b) || ch;
    if (n === 1 && x === x0 && y === y0) ch = Terrain.dab(TS.sc, x, y, r, d.b) || ch;
    d.last = [x, y];
    if (ch) {
      TS.dirtyVis = true;
      T.draw();
    }
  }
  function move(d, x, y) {
    cur = [x, y];
    paint(d, x, y);
  }
  function up() {
    Terrain.commit(TS.sc);
    TS.dirtyVis = true;
    T.save();
    T.panel();
  }
  function hover(x, y) {
    cur = [x, y];
    T.draw();
  }
  // высоты цветом под токенами: холодная шкала от темно-синего (низко) к светлой бирюзе (высоко)
  let OV = null;
  function under() {
    if (TS.player || TS.tool !== 'ter' || !Terrain.on(TS.sc)) return;
    const g = Terrain.grid(TS.sc);
    if (!g) return;
    if (!OV || OV.v !== g.v || OV.c.width !== g.w || OV.c.height !== g.h) {
      const c = OV && OV.c.width === g.w && OV.c.height === g.h ? OV.c : document.createElement('canvas');
      c.width = g.w;
      c.height = g.h;
      const x = c.getContext('2d'),
        im = x.createImageData(g.w, g.h),
        span = Math.max(1, g.hi - g.lo);
      for (let i = 0; i < g.a.length; i++) {
        const f = g.flat ? 0.4 : (g.a[i] - g.lo) / span,
          o = i * 4;
        im.data[o] = Math.round(20 + 180 * f);
        im.data[o + 1] = Math.round(70 + 170 * f);
        im.data[o + 2] = Math.round(140 + 100 * f);
        im.data[o + 3] = 120;
      }
      x.putImageData(im, 0, 0);
      OV = { v: g.v, c };
    }
    const c = TS.ctx;
    c.save();
    c.imageSmoothingEnabled = true;
    c.drawImage(OV.c, -g.s / 2, -g.s / 2, g.w * g.s, g.h * g.s);
    c.restore();
  }
  // круг кисти и высота земли под курсором
  function cursor() {
    if (TS.player || TS.tool !== 'ter' || !cur) return;
    const c = TS.ctx,
      k = 1 / TS.view.s,
      [x, y] = cur;
    c.save();
    c.strokeStyle = B.mode === 'down' ? '#7fb4ff' : '#5ee8dc';
    c.lineWidth = 2 * k;
    c.setLineDash([6 * k, 4 * k]);
    c.beginPath();
    c.arc(x, y, brushR(), 0, 7);
    c.stroke();
    if (Terrain.on(TS.sc)) {
      const txt = `${fmt(Terrain.at(TS.sc, x, y))} ${(TS.sc.grid && TS.sc.grid.unitName) || ''}`.trim();
      c.setLineDash([]);
      c.font = `600 ${13 * k}px Roboto, "Segoe UI", sans-serif`;
      c.textBaseline = 'bottom';
      const w = c.measureText(txt).width + 10 * k;
      c.fillStyle = 'rgba(8,30,44,.9)';
      c.fillRect(x + 12 * k, y - 26 * k, w, 20 * k);
      c.fillStyle = '#eaf6ff';
      c.fillText(txt, x + 17 * k, y - 9 * k);
    }
    c.restore();
  }
  function subBar(sel, tip) {
    const num = (key, title, v, min, max, step) =>
      HTM`<label class="tb-dd" title="${title}"><small>${title}</small><input type="number" min="${min}" max="${max}" step="${step}" data-tterv="${key}" value="${v}" style="width:4.5rem"></label>`;
    const u = (TS.sc && TS.sc.grid && TS.sc.grid.unitName) || '';
    return (
      sel('termode', MODES, B.mode, 'Кисть') +
      num('r', 'Радиус, кл.', B.r, 0.5, 30, 0.5) +
      (B.mode === 'up' || B.mode === 'down' ? num('step', `Шаг, ${u}`, B.step, 0.1, 100, 0.5) : '') +
      (B.mode === 'set' ? num('val', `Высота, ${u}`, B.val, -300, 300, 0.5) : '') +
      tip(
        'Рельеф сцены: высота земли. «Поднять» и «Опустить» меняют землю на шаг за мазок, с мягким краем (Shift — наоборот); «Задать высоту» ставит ровную площадку нужной высоты; «Выровнять» — по высоте там, где начат мазок; «Сгладить» убирает ступеньки. Холмы закрывают обзор и свет, токены стоят на земле. Первый мазок включает рельеф у сцены. Ctrl+Z — отменить.'
      )
    );
  }
  // поля строки кисти (table-events.js передает change)
  function onBar(t) {
    if (t.dataset.tsel === 'termode') {
      B.mode = t.value;
      T.setTool('ter');
      return true;
    }
    const k = t.dataset.tterv;
    if (!k) return false;
    const v = Number(t.value);
    if (!isFinite(v)) return true;
    B[k] = k === 'r' ? Math.max(0.5, Math.min(30, v)) : k === 'step' ? Math.max(0.1, v) : v;
    T.draw();
    return true;
  }
  return { down, move, up, hover, under, cursor, subBar, onBar };
}

const TerrainTable = { enable, disable, remap, flatten, fromMap, settingsHtml, onSettings, perM };
export { TerrainTable, makeTerrainTool };
