import { toast } from './util.js';
import { areaD } from './mapmaker-geom.js';
import { makeStage, barHtml, barAct, memo, memoSet, lowKey, lowOf } from './map-3d.js';
import { makeSolids } from './map-3d-solid.js';
import { G$ } from './reg.js';
import { makeWater, waterOf } from './map-3d-water.js';
import { makeRoofs } from './map-3d-roof.js';
import { objsOf, raised } from './map-3d-kinds.js';
import { heightOf, metersOf, reliefFn } from './map-3d-height.js';
// Картограф в 3D (решение автора 23.12.2026: «смену режима в том же редакторе карт»): переключатель «3D» на холсте.
// Редактор тот же: инструменты, выбор, точки контура, отмена. Обычный холст (svg) остается под объемным видом:
//  — картинка земли — та же разметка карты без поднятых предметов, снимается заново после правки;
//  — черновик, рамка выбора и точки контура — второй слой на земле;
//  — точку карты дает луч (at), а элемент под мышью ищется в svg: его на миг подвигают так, чтобы точка стала в середину
//    холста (target). Поэтому mapmaker-stage.js про 3D почти ничего не знает.
// VTT Workshop © Sardor Isakhodjaev
function makeM3D(X, Y) {
  let st = null, // { S, W, sig, box }
    want = false,
    busy = false,
    last = [0, 0],
    grab = null,
    hitId = '',
    picT = 0,
    picRun = false,
    picBig = false,
    overRun = false,
    overAgain = false,
    camT = 0;
  const loadImg = src =>
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error('картинка карты не собралась'));
      i.src = src;
    });
  const svgUrl = s => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  // клетка боевой карты и подземелья — 1,5 м (как у сцены стола); у мира и региона рельеф условный
  const local = M => M.kind === 'battle' || M.kind === 'dungeon';
  function part(k, sig, f) {
    if (st.sig[k] === sig) return;
    st.sig[k] = sig;
    f();
  }
  // ---------- картинка земли ----------
  // пока правят — небольшая и сразу, после паузы — четкая
  function picSoon() {
    if (picRun || picT) return;
    picT = setTimeout(pic, X.drag ? 140 : 30);
  }
  async function pic() {
    picT = 0;
    const s0 = st,
      M = X.M;
    if (!s0 || !M) return;
    const quick = !!X.drag || !picBig,
      big = Math.max(M.w, M.h),
      k = (s0.S.soft ? 1024 : quick ? 1536 : 4096) / big,
      svg = Y.svgOf(M, { w: Math.round(M.w * k), h: Math.round(M.h * k), players: false, skip: raised }),
      key = svg.length + '|' + quick + '|' + svg;
    if (s0.pic === key) return;
    picRun = true;
    try {
      const im = await loadImg(svgUrl(svg));
      if (st === s0) {
        s0.pic = key;
        s0.S.picture(im, M.bg);
      }
    } catch (e) {
      console.warn('mapmaker-3d', e);
    }
    picRun = false;
    if (st !== s0) return;
    if (quick && !s0.S.soft) {
      clearTimeout(s0.bigT);
      s0.bigT = setTimeout(() => {
        picBig = !X.drag;
        pic().finally(() => (picBig = false));
      }, 500);
    }
    if (s0.dirty) {
      s0.dirty = false;
      picSoon();
    }
  }
  // ---------- слой правки: черновик, рамка, точки контура ----------
  async function over() {
    if (!st) return;
    if (overRun) return void (overAgain = true);
    overRun = true;
    const s0 = st,
      M = X.M,
      c = s0.S.over.c,
      svg = X.svgEl(),
      g = [...svg.querySelectorAll('.mm-tmp, .mm-selbox')].map(q => q.innerHTML).join(''),
      defs = /url\(#/.test(g) ? (svg.querySelector('defs') || {}).outerHTML || '' : '';
    try {
      const key = g + '|' + M.w + '|' + c.canvas.width;
      if (s0.over !== key) {
        const im = g
          ? await loadImg(
              svgUrl(
                `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${M.w} ${M.h}" width="${c.canvas.width}" height="${c.canvas.height}">${defs}${g}</svg>`
              )
            )
          : null;
        if (st === s0) {
          s0.over = key;
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.clearRect(0, 0, c.canvas.width, c.canvas.height);
          if (im) c.drawImage(im, 0, 0, c.canvas.width, c.canvas.height);
          s0.S.marked();
        }
      }
    } catch (e) {
      /* черновик с неполной разметкой: следующий кадр нарисует */
    }
    overRun = false;
    if (overAgain) {
      overAgain = false;
      over();
    }
  }
  // ---------- земля, стены, предметы ----------
  function bodies() {
    const { S, W } = st,
      M = X.M,
      vis = M.layers.filter(L => L.visible !== false),
      el = JSON.stringify([M.id, M.w, M.h, M.kind, M.lvM, vis.map(L => [L.elev, L.items.filter(it => it.t === 'area')])]);
    part('ground', el, () => {
      const f = local(M) ? metersOf(M, areaD, M.lvM) : reliefFn(heightOf(M, areaD), M.w, M.h),
        k = local(M) ? M.cell / 1.5 : 1;
      S.ground(M.w, M.h, f && ((x, y) => f(x, y) * k));
      st.sig.walls = st.sig.objs = st.over = '';
    });
    const L = Y.wallsOf(1).map(w => ({ ...w, kind: w.door ? 'door' : 'wall', b: null, t: w.t == null ? null : (w.t * M.cell) / 1.5 })),
      low = lowOf(M),
      H = (2.5 * M.cell) / 1.5;
    part('walls', JSON.stringify([low, L]), () => W.setWalls(L, { cell: M.cell, H, low }));
    st.R.sync({ kind: M.roof3, walls: L, w: M.w, h: M.h, cell: M.cell, H, ground: st.sig.ground, ins: [], off: low });
    // пока тянут мышью, маска воды прежняя
    if (!X.drag)
      part(
        'wat',
        el + JSON.stringify([M.cell, vis.map(Ly => [Ly.mat, Ly.cells, Ly.items.filter(it => it.t === 'line' || it.t === 'asset')])]),
        () => {
          const c = waterOf(M);
          st.H2O.set(c, c ? 'w' + (st.wn = (st.wn || 0) + 1) : '', M.cell);
        }
      );
    const O = objsOf(M);
    part('objs', JSON.stringify(O), () => W.setObjs(O, M.cell));
  }
  function view() {
    if (!st || !X.svgEl()) return;
    const s = X.svgEl(),
      v = X.view;
    st.S.look({ cx: v.x + s.clientWidth / 2 / v.s, cy: v.y + s.clientHeight / 2 / v.s, s: v.s });
    over();
  }
  function paint() {
    if (!st) return;
    bodies();
    view();
    if (picRun) st.dirty = true;
    else picSoon();
  }
  // ---------- мышь ----------
  function at(e) {
    if (!st) return last;
    const D = X.drag;
    if (D && D.pan) return last;
    // предмет несут за то место, за которое взяли
    if (D && D.move && grab) {
      const p = st.S.onPlane(e, grab.y);
      return (last = [p[0] + grab.dx, p[1] + grab.dy]);
    }
    const g = st.S.onGround(e);
    last = [g[0], g[1]];
    if (D || e.type !== 'pointerdown') return last;
    hitId = '';
    grab = { y: g[2], dx: 0, dy: 0 };
    if (['select', 'erase'].includes(X.tool)) {
      const q = st.W.pick(e, { walls: true, objs: true }),
        c = st.S.cam.position,
        id = q && (q.wall ? q.wall.id : q.obj.id);
      if (id && q.d < Math.hypot(c.x - g[0], c.y - g[2], c.z - g[1])) {
        hitId = id;
        const p = st.S.onPlane(e, q.y);
        grab = { y: q.y, dx: 0, dy: 0 };
        last = [p[0], p[1]];
      }
    }
    return last;
  }
  // элемент разметки карты в точке p
  function target(p) {
    const s = X.svgEl();
    // точки контура выбранной фигуры важнее стены, на которой лежат
    const r = s.getBoundingClientRect(),
      vb = s.getAttribute('viewBox'),
      w = r.width / X.view.s,
      h = r.height / X.view.s;
    s.setAttribute('viewBox', `${p[0] - w / 2} ${p[1] - h / 2} ${w} ${h}`);
    const el = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find(q => s.contains(q));
    s.setAttribute('viewBox', vb);
    if (el && el.closest('[data-vtx], [data-vins], [data-vh]')) return el;
    return (hitId && s.querySelector(`[data-id="${CSS.escape(hitId)}"]`)) || el || s;
  }
  function camSave() {
    clearTimeout(camT);
    camT = setTimeout(() => st && memoSet({ yaw: st.S.v.yaw, pitch: st.S.v.pitch }), 300);
  }
  // правая кнопка поворачивает и наклоняет; средняя, пробел и «Сдвиг» двигают карту
  function drag(D, e) {
    const { S } = st,
      dx = e.clientX - (D.px ?? D.sx),
      dy = e.clientY - (D.py ?? D.sy);
    D.px = e.clientX;
    D.py = e.clientY;
    if (e.buttons & 2) {
      S.turn(-dx * 0.006, dy * 0.005);
      return camSave();
    }
    const s = Math.sin(S.v.yaw),
      c = Math.cos(S.v.yaw),
      f = dy / Math.sin(S.v.pitch);
    X.view.x -= (dx * c + f * s) / X.view.s;
    X.view.y -= (-dx * s + f * c) / X.view.s;
    X.setView();
  }
  // масштаб — к середине экрана
  function zoom(k) {
    const s = X.svgEl(),
      v = X.view,
      cx = v.x + s.clientWidth / 2 / v.s,
      cy = v.y + s.clientHeight / 2 / v.s;
    v.s = Math.max(0.002, Math.min(64, v.s * k));
    v.x = cx - s.clientWidth / 2 / v.s;
    v.y = cy - s.clientHeight / 2 / v.s;
    X.setView();
    X.selBox();
    X.tmp();
    over();
  }
  // ---------- включить и выключить ----------
  function stop() {
    if (!st) return;
    clearTimeout(st.bigT);
    clearTimeout(picT);
    picT = 0;
    picRun = false;
    st.S.end();
    st.box.classList.remove('d3-on');
    st = null;
  }
  async function start(box) {
    if (busy || st) return;
    busy = true;
    try {
      const m = memo();
      await Y.inline();
      const S = await makeStage(box, { yaw: m.yaw, pitch: m.pitch });
      if (!want || !box.isConnected) return S.end();
      st = { S, W: makeSolids(S), R: makeRoofs(S), H2O: makeWater(S, () => !!(G$.Qol && G$.Qol.still())), sig: {}, box, pic: '', over: '' };
      box.classList.add('d3-on');
      X.paint();
    } catch (e) {
      want = false;
      stop();
      toast('3D не включилось: ' + (e.message || e), 'bad');
    } finally {
      busy = false;
      sync(box);
    }
  }
  function sync(box) {
    const el = box.querySelector('.tb-3d');
    if (!el) return;
    el.classList.toggle('on', !!st);
    el.querySelector('[data-m3d]').setAttribute('aria-pressed', String(!!st));
    el.querySelector('[data-m3="walls"]').setAttribute('aria-pressed', String(lowOf(X.M)));
  }
  async function toggle(box) {
    want = !want;
    if (want) await start(box);
    else stop();
    sync(box);
  }
  // кнопки на холсте; редактор открыт заново — прежний объемный вид закрыт
  function mount(box) {
    if (st && (st.box !== box || !st.S.el.isConnected)) stop();
    if (st) st.sig = {};
    let el = box.querySelector('.tb-3d');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tb-3d';
      el.dataset.mkeep = '1';
      el.innerHTML = `<button type="button" class="tb-ib" data-m3d="1" aria-pressed="false" data-tip="Объемный вид: правка та же. Правая кнопка мыши поворачивает, колесо меняет масштаб">3D</button>${barHtml(lowOf(X.M))}`;
      for (const k of ['pointerdown', 'pointerup', 'pointermove', 'wheel', 'dblclick']) el.addEventListener(k, e => e.stopPropagation());
      el.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        e.stopPropagation();
        if (b.dataset.m3d) return toggle(box);
        if (!st) return;
        if (b.dataset.m3 === 'walls') {
          memoSet({ [lowKey(X.M)]: !lowOf(X.M) });
          sync(box);
          return bodies();
        }
        barAct(st.S, b.dataset.m3);
        camSave();
      });
      box.appendChild(el);
    }
    sync(box);
    if (want && !st) start(box);
  }
  return {
    get on() {
      return !!st;
    },
    mount,
    paint,
    view,
    over,
    at,
    target,
    drag,
    zoom,
    stop,
    _st: () => st,
  };
}
export { makeM3D };
