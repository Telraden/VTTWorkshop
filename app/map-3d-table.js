import { TS, layerOf } from './table-state.js';
import { G$ } from './reg.js';
import { Parts, toast } from './util.js';
import { Map3D } from './map-3d.js';
import { heightOf } from './map-3d-height.js';
import { areaD } from './mapmaker-geom.js';
import { MapNest } from './map-nest.js';
import { Terrain } from './terrain.js';
// Стол: кнопка «3D» на сцене, сделанной из карты Картографа (поле mapId). Обычный вид — по умолчанию, 3D открывается
// окном только по кнопке и закрывается ею же (или Esc). Окно — только просмотр, и у ведущего, и у игрока.
// Игроку показывается то же, что на его столе: картинка карты под непрозрачным туманом, только видимые ему токены,
// маршрут партии — только пока партия в пути (как в table-travel.js). Метки лора ведущего в картинку сцены не попадают.
// Рельеф — сетка высот сцены sc.hgt (ее пишет buildScene в mapmaker.js); у прежних сцен ведущий ее досчитывает из карты.
// VTT Workshop © Sardor Isakhodjaev
const kit = () => G$.Table && G$.Table.kit;
const hud = () => TS.root && TS.root.querySelector('.tb-3d');
let busy = false;
// токен виден этому участнику: правило слоя «токены» из table-draw.js и table-player.js
function seen(t) {
  const T = kit();
  if (!TS.player) return true;
  if (t.hidden || layerOf(t, true) !== 'tok') return false;
  return !!(t.charId || t.pc || !T.fogOn() || T.seesToken(t));
}
// у ведущего на прежней сцене — сетка высот из карты Картографа (и запись в сцену, чтобы она дошла до игроков)
async function hgtOf(sc) {
  if (sc.hgt !== undefined || TS.player || !sc.mapId) return sc.hgt || null;
  const st = await Parts.load('maps', 'maps').catch(() => null),
    m = st && MapNest.byId(st.maps || [], sc.mapId);
  if (!m) return null;
  let h = null;
  try {
    h = heightOf(m, areaD);
  } catch (e) {
    h = null;
  }
  sc.hgt = h;
  const T = kit();
  if (T && T.save) T.save();
  return h;
}
async function show() {
  const sc = TS.sc,
    T = kit();
  if (!sc || !T || busy) return;
  if (Map3D.isOpen()) return Map3D.close();
  busy = true;
  try {
    const hgt = await hgtOf(sc),
      fogShown = TS.player && T.fogOn() && TS.fogC,
      toks = (sc.tokens || []).filter(seen),
      routes = [];
    for (const t of toks) {
      const v = t.party && t.tv;
      if (!v || !(v.route || []).length || (TS.player && !v.on)) continue;
      routes.push([T.tc(t), ...v.route]);
    }
    // метки — токены слоя «токены» (обстановка и детали карты остаются картинкой)
    const marks = toks
      .filter(t => layerOf(t, true) === 'tok')
      .map(t => {
        const [x, y] = T.tc(t);
        return { x, y, z: Number(t.elev) || 0, name: t.name || 'Токен', pc: !!(t.charId || t.pc || t.party) };
      });
    // рельеф сцены включен (terrain.js) — он и в настоящем масштабе: px сцены на единицу высоты
    const tg = Terrain.grid(sc),
      ter = tg ? { g: tg, pxu: (Number(sc.grid.size) || 70) / (Number(sc.grid.unit) || 1) } : null;
    await Map3D.open({
      title: sc.name,
      img: sc.map ? T.img(sc.map) : null,
      w: sc.w,
      h: sc.h,
      hgt,
      ter,
      fog: fogShown ? TS.fogC : null,
      marks,
      routes,
      note:
        hgt || ter || TS.player
          ? ''
          : 'У карты этой сцены нет рельефа: горы, холмы и вода из Картографа поднимут и опустят местность; или включи «Рельеф (3D)» в настройках сцены.',
      onClose: sync,
    });
    sync();
  } catch (e) {
    toast('3D-вид не открылся: ' + (e.message || e), 'bad');
  } finally {
    busy = false;
  }
}
function sync() {
  const b = hud() && hud().querySelector('button');
  if (b) b.setAttribute('aria-pressed', Map3D.isOpen() ? 'true' : 'false');
}
// над панелью быстрых действий и нижней шторкой узкого экрана (как блок вложенных карт в map-nest-table.js)
function place(el) {
  const holder = el.parentElement;
  if (!holder) return;
  const H = holder.getBoundingClientRect(),
    x1 = H.left + 12,
    x2 = H.left + 12 + (el.offsetWidth || 48);
  let b = 12;
  for (const o of (el.closest('.tb') || holder).querySelectorAll('.tb-hot, .tb-side')) {
    const cs = getComputedStyle(o);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !/absolute|fixed/.test(cs.position)) continue;
    const r = o.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= x1 || r.left >= x2 || r.bottom < H.bottom - 40) continue;
    b = Math.max(b, Math.round(H.bottom - r.top + 8));
  }
  b = Math.min(b, Math.round(H.height * 0.7));
  if (el.style.bottom !== b + 'px') el.style.bottom = b + 'px';
}
function mount() {
  const root = TS.root,
    sc = TS.sc;
  if (!root || !sc || !((sc.map && (sc.mapId || sc.hgt)) || Terrain.on(sc))) {
    const h = hud();
    if (h) h.remove();
    return;
  }
  const holder = root.querySelector('.tb-c');
  if (!holder) return;
  if (hud()) return place(hud());
  const el = document.createElement('div');
  el.className = 'tb-3d';
  el.innerHTML =
    '<button type="button" class="tb-ib" data-m3d="1" aria-pressed="false" data-tip="Трехмерный вид карты: наклон, поворот и масштаб. Обычный вид остается по умолчанию." aria-label="Трехмерный вид карты: наклон, поворот и масштаб. Обычный вид остается по умолчанию.">3D</button>';
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('click', e => e.target.closest('[data-m3d]') && show());
  holder.appendChild(el);
  place(el);
  sync();
}
setInterval(mount, 600);
const Map3DTable = { show, mount, seen };
export { Map3DTable };
