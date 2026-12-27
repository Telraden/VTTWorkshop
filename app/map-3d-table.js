import { TS, layerOf, netMine } from './table-state.js';
import { Dock } from './table-dock.js';
import { G$ } from './reg.js';
import { Parts, toast, escLayer } from './util.js';
import { makeStage, barHtml, barAct, memo, memoSet, lowKey, lowOf } from './map-3d.js';
import { makeSolids } from './map-3d-solid.js';
import { makeTokens } from './map-3d-tok.js';
import { makeFloor } from './map-3d-floor.js';
import { makeCam, btnHtml } from './map-3d-cam.js';
import { makeFly } from './map-3d-fly.js';
import { makeWater, waterUrl } from './map-3d-water.js';
import { makeVols } from './map-3d-vol.js';
import { makeRoofs } from './map-3d-roof.js';
import { makeAir, has as inAir } from './map-3d-air.js';
import { Conds } from './conds.js';
import { Vfx } from './table-vfx.js';
import { objsOf, kindOf, propModel } from './map-3d-kinds.js';
import { heightOf, reliefFn } from './map-3d-height.js';
import { areaD } from './mapmaker-geom.js';
import { MapNest } from './map-nest.js';
import { Terrain } from './terrain.js';
import { Doors } from './table-doors.js';
import { TableProps } from './table-props.js';
import { sideColor } from './token-side.js';
import { figOf } from './token-fig.js';
import { Facing } from './table-facing.js';
// Стол в 3D (решение автора 23.12.2026): переключатель «3D» на самом столе, у каждого свой, по умолчанию обычный вид.
// Это тот же стол, а не окно просмотра: ход, линейка, цели, меню токена, кисти и туман работают тем же кодом. Как устроено:
//  — TS.d3 — мост: пока он есть, drawNow (table-draw.js) отдает кадр сюда, toWorld спрашивает точку карты под мышью здесь;
//  — 3D-холст лежит под полотном стола; полотно прозрачное, ловит мышь и показывает погоду, подписи линейки и «Паузу»;
//  — разметку земли (сетка, рисунки, туман, кольца, линейка, метки) рисует та же drawNow на холсте слоя (map-3d.js, over);
//  — токены — фигурки (map-3d-tok.js), стены, двери, дома, деревья и обстановка — тела (map-3d-solid.js).
// Камера берется из обычного вида TS.view (середина экрана и масштаб), поэтому «показать все», слежение и метки работают сами.
// Игрок видит ровно то же, что на обычном столе: чужие токены — по правилу seen, неразведанные стены и предметы не строятся.
// VTT Workshop © Sardor Isakhodjaev
const kit = () => G$.Table && G$.Table.kit;
const hud = () => TS.root && TS.root.querySelector('.tb-3d');
let st = null, // сцена 3D: { S, W, P — тела и фигурки, sig — что уже построено }
  fail = false, // 3D не запустилось: само больше не пробует, только по кнопке
  busy = false;
// У каждой сцены свой вид (просьба автора 26.12.2026: «3д сцены и 2д сцены в 1 кампейне»): sc.v3 ставит ведущий кнопкой «3D»,
// он сохраняется в сцене и уходит игрокам. Игрок может переключить вид у себя: его выбор помнится для этой сцены, пока
// ведущий не поменял ее вид
const own = sc => (memo().own || {})[sc.id];
const viewOf = sc => {
  if (!sc || fail) return false;
  const o = TS.player && own(sc);
  return o && o[1] === !!sc.v3 ? o[0] : !!sc.v3;
};
// токен виден этому участнику: правило слоя «токены» из table-draw.js и table-player.js
function seen(t) {
  const T = kit(),
    L = layerOf(t, true);
  if (L === 'gm' && TS.preview) return false;
  if (!TS.player && !TS.preview) return true;
  if (TS.player && (t.hidden || L === 'gm')) return false;
  return !!(t.charId || t.pc || !T.fogOn() || T.seesToken(t));
}
const pxu = sc => (Number(sc.grid.size) || 70) / (Number(sc.grid.unit) || 1);
// высота стены, у которой своя не задана: обычный этаж, около 2,5 м (8 футов) — только для вида
const LEN = [
  [/^м/i, 2.5],
  [/^(ф|ft)/i, 8],
  [/^(ярд|yd)/i, 2.7],
];
function wallH(sc) {
  const q = LEN.find(([re]) => re.test(sc.grid.unitName || '')),
    cell = Number(sc.grid.size) || 70;
  return Math.max(cell * 0.8, Math.min(cell * 3, q ? q[1] * pxu(sc) : cell * 1.6));
}
// у ведущего на прежней сцене рельеф и предметы досчитываются из карты Картографа и пишутся в сцену (дойдут и до игроков)
async function fill(sc) {
  if (TS.player || TS.netp || !sc.mapId || (sc.hgt !== undefined && sc.obj3 && sc.wat !== undefined)) return;
  const L = await Parts.load('maps', 'maps').catch(() => null),
    m = L && MapNest.byId(L.maps || [], sc.mapId);
  if (!m) return;
  if (sc.hgt === undefined)
    try {
      sc.hgt = heightOf(m, areaD);
    } catch (e) {
      sc.hgt = null;
    }
  if (sc.wat === undefined) sc.wat = waterUrl(m);
  if (!sc.obj3) sc.obj3 = objsOf(m, sc.mapK || 1);
  const T = kit();
  if (T && T.save) T.save(false, true);
}
const num = v => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));

// поднятая решетка уходит вверх, опущенная — в пол: от нее остается край
function lift(w, { b, t }, H) {
  const u = Doors.share(w) * 0.9,
    lo = b || 0,
    hi = t == null ? H : t;
  return w.mv === 'up' ? { b: lo + (hi - lo) * u || null, t: hi + (hi - lo) * u } : { b, t: hi - (hi - lo) * u };
}
// погода и огонь; рисунок «только ведущему» у игрока дает рамку, как в обычном виде (table-fx.js)
function air(sc, T) {
  const w = sc.weather,
    d = w && w.area && (sc.drawings || []).find(q => q.id === w.area),
    M = w && inAir(w.kind) && T.indoorMask ? T.indoorMask() : null;
  if (M) M._v = [sc.id, (sc.walls || []).length, st.sig.walls ? st.sig.walls.length : 0].join();
  st.A.weather(w, d ? T.bbox(d) : [0, 0, sc.w, sc.h], T.cell(), M);
}

// крыши: дом выбранного или несомого токена открыт, у игрока — дом его персонажа, у окна для телевизора — дома героев
function roof(sc, T, L, low, ground) {
  const D = TS.drag || {},
    all = TS.player || TS.preview,
    my = t => (TS.player && TS.net ? t.charId === TS.netChar || netMine(t) : t.charId || t.pc),
    who = all ? sc.tokens.filter(my) : [TS.sel, ...(TS.multi || []), D.tok],
    eye = sc.tokens.find(t => t.id === Cam.eyeId()),
    // дверь считается закрытой: проем дома не размыкает
    walls = L.map(q => (q.ref && q.ref.door ? { ...q, x1: q.ref.x1, y1: q.ref.y1, x2: q.ref.x2, y2: q.ref.y2, b: null, t: null } : q));
  return st.R.sync({
    kind: sc.roof3,
    walls,
    w: sc.w,
    h: sc.h,
    cell: T.cell(),
    H: wallH(sc),
    ground,
    ins: [...who, eye].filter(t => t && t.x != null).map(t => T.tc(t)),
    off: low,
    lum: st.lum,
  });
}

// ---------- что построить ----------
function wallsOf(sc, T) {
  const k = pxu(sc),
    pl = TS.player || TS.preview,
    out = [],
    hb = o => ({ b: num(o.b) == null ? null : num(o.b) * k, t: num(o.t) == null ? null : num(o.t) * k }),
    sel = TS.player ? [] : TS.selWall ? [TS.selWall, ...(TS.selWalls || [])] : [];
  for (const w of sc.walls || []) {
    if (w.kind === 'invis' && pl) continue;
    const secret = w.door && w.secret && !w.open,
      tall = w.door && (w.mv === 'up' || w.mv === 'down'),
      [x1, y1, x2, y2] = w.door && !tall ? Doors.leaf(w) : [w.x1, w.y1, w.x2, w.y2];
    out.push({
      x1,
      y1,
      x2,
      y2,
      kind: secret && pl ? 'wall' : w.door ? 'door' : w.kind || 'wall',
      ...(tall ? lift(w, hb(w), wallH(sc)) : hb(w)),
      tex: w.mat && w.kind !== 'invis' ? `walls/${w.mat}.webp` : '',
      th: w.mat && Number(w.thick) ? (Number(w.thick) / 36) * T.cell() : 0,
      col: sel.includes(w) ? 0x5ee8dc : secret && !pl ? 0x6b8fc9 : undefined,
      ref: w,
    });
  }
  // рисунки «закрывает обзор» — тоже стены по контуру
  for (const d of sc.drawings || []) {
    if (!d.blocks || d.broken || d.type === 'text' || (d.gm && pl)) continue;
    const { pts, closed } = T.shapePts(d),
      P = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
    for (let i = 1; i < P.length; i++) out.push({ x1: P[i - 1][0], y1: P[i - 1][1], x2: P[i][0], y2: P[i][1], kind: 'wall', ...hb(d) });
  }
  return out;
}
// предмет обстановки поднимается: есть картинка, он не опрокинут и не лежит на полу
function propOf(t) {
  if (!t.prop || t.prop.flip) return null;
  const m = propModel(t.prop.id, t.prop.mat);
  if (m) return { m, src: t.prop.id + '/' + (t.prop.mat || ''), k: 'model', h: 1 };
  const { im, top } = TableProps.look(t);
  if (!im) return null;
  const src = decodeURI(im.src || '').replace(/^.*?assets\//, ''),
    K = kindOf(src);
  if (!K && /^(props|lights|kits)\//.test(src)) return null;
  return { im, src, k: top ? (K && K.k !== 'stand' ? K.k : 'stack') : 'stand', h: (K && K.h) || 0.6 };
}
function objList(sc, T) {
  const cell = T.cell(),
    L = (sc.obj3 || []).slice();
  for (const t of sc.tokens) {
    const p = t.prop && (!t.hidden || !TS.player) && (layerOf(t, true) !== 'gm' || !(TS.player || TS.preview)) && propOf(t);
    if (!p) continue;
    const [x, y] = T.tc(t),
      [w, h] = TableProps.dims(t.prop, cell),
      m = Math.max(w, h);
    L.push({
      id: t.id,
      s: p.src,
      img: p.im,
      m: p.m || null,
      k: p.k,
      ht: p.h * cell,
      x,
      y,
      w: p.k === 'stand' ? m : w,
      h: p.k === 'stand' ? m : h,
      r: Number(t.face) || 0,
      ref: t,
    });
  }
  // переходы: лестница, люк, портал, проход — моделью в своей клетке (table-links.js)
  for (const l of sc.links || [])
    if (!l.flat && !(l.hidden && (TS.player || TS.preview)))
      L.push({
        id: 'link-' + l.id,
        s: 'mark/' + (l.k || 'stairs'),
        m: { set: 'map', n: l.k || 'stairs' },
        k: 'model',
        ht: cell,
        x: l.x,
        y: l.y,
        w: cell,
        h: cell,
        r: Number(l.r) || 0,
      });
  return L;
}
// фигуркой стоит: обычный токен слоев «токены» и «ведущий»; вещи на полу, слои карты и переднего плана лежат картинкой
const stands = t => (t.prop ? !!propOf(t) : !t.ground && ['tok', 'gm'].includes(layerOf(t, true)));

function tokList(sc, T) {
  const cell = T.cell(),
    k = pxu(sc),
    drag = TS.drag && (TS.drag.tok || TS.drag.netTok),
    group = (TS.drag && TS.drag.tok && TS.drag.group) || [];
  return sc.tokens
    .filter(t => !t.prop && stands(t) && seen(t) && t.id !== Cam.eyeId())
    .map(t => {
      const [x, y] = T.tc(t),
        s = t.size * cell,
        ch = t.charId && TS.chars[t.charId],
        im = T.img(t.img || (ch && ((ch.token && ch.token.img) || ch.portrait))),
        { x: _x, y: _y, face: _f, attXY: _a, ...rest } = t;
      return {
        id: t.id,
        x,
        y,
        s,
        up: Math.max(0, (Number(t.elev) || 0) * k),
        lift: t === drag || group.some(g => g.q === t),
        col: sideColor(t, TS.player),
        fig: figOf(t),
        face: Facing.has(t) ? Facing.f(t) : null,
        dim: !!t.hidden,
        ...pose(ch ? ch.data : t),
        sig: JSON.stringify([
          rest,
          s,
          T.tokenBars(t),
          im ? im.src.length + '|' + im.src.slice(-40) : '',
          ch && ch.data && ch.data.conds,
          ch && ch.rev,
          t === TS.sel,
          sc.combat.on && sc.combat.active === t.id,
          [TS.player, TS.netp, sc.hpWords, sc.allyBars, sc.manVis],
          st.tick,
        ]),
        draw: (c, px, bare) => card(t, c, px, s, T, bare),
      };
    });
}
// упавший лежит, невидимый прозрачен (кому он не виден, тому токен и не придет)
const DOWN = ['prone', 'unconscious', 'dead', 'dying'];
const pose = d => ({ lie: DOWN.some(k => Conds.has(d || {}, k)), ghost: Conds.has(d || {}, 'invisible') });
// карточка фигурки: тот же рисунок токена; полоски и значки — как у токена около 74 точек на экране
function card(t, c, px, s, T, bare) {
  const V = TS.view,
    X = TS.ctx,
    k = (74 * Math.sqrt(Math.max(1, Number(t.size) || 1))) / s;
  c.translate(-t.x, -t.y);
  TS.d3.card = true;
  TS.d3.bare = !!bare;
  TS.ctx = c;
  TS.view = { x: -t.x * k, y: -t.y * k, s: k };
  try {
    T.drawToken(t);
  } finally {
    TS.d3.card = TS.d3.bare = false;
    TS.ctx = X;
    TS.view = V;
  }
}

// области заклинаний: поставленные и та, которую тянут (линейка — не область)
function volsOf(sc, T) {
  const L = (sc.templates || []).filter(t => t.shape !== 'line');
  if (TS.measure && TS.mShape !== 'line' && !(TS.drag && TS.drag.tok))
    L.push({ id: '~', shape: TS.mShape, pts: [...TS.measure], color: TS.style.color, ...T.tpl.props() });
  return L.map((t, i) => ({
    id: t.id || 't' + i,
    shape: t.shape,
    pts: t.pts,
    color: t.color,
    el: t.el,
    vol: t.vol,
    y: t.vol ? T.tpl.z0(t) * pxu(sc) : 0,
    cell: T.cell(),
  }));
}

// ---------- кадр ----------
// яркость места по туману: −1 — не разведано; без тумана — по темноте сцены
function shadeOf(sc, T) {
  const all = TS.player || TS.preview,
    fog = T.fogOn() && (all || TS.gmFog),
    TV = G$.TableVision,
    c = fog ? TS.fogC : !T.fogOn() && TV && TV.darkOnly ? TV.darkOnly() : null;
  if (!c || !c.width) return null;
  const { width: w, height: h } = c,
    d = c.getContext('2d').getImageData(0, 0, w, h).data,
    f = all ? 1 : fog ? 0.55 : 0.6;
  return (x, y) => {
    const i = Math.max(0, Math.min(w - 1, Math.floor((x / sc.w) * w))),
      j = Math.max(0, Math.min(h - 1, Math.floor((y / sc.h) * h))),
      a = d[(j * w + i) * 4 + 3];
    return all && fog && a > 250 ? -1 : 1 - (a / 255) * f;
  };
}
// этаж под открытым: только у ведущего и по галочке «ниже»
const under = T => (!TS.player && !TS.preview && TS.ui.below ? [-1, -2, -3].map(d => T.floorNext(d)).filter(Boolean) : []);
function floors(L, T, low) {
  st.F = st.F || [];
  while (st.F.length < L.length) {
    const F = makeFloor(st.S);
    st.F.push(F);
    st.S.onEnd(() => F.end());
  }
  let drop = 0;
  st.F.forEach((F, i) => (L[i] ? floor(F, L[i], (drop += wallH(L[i])), T, low, !!L[i + 1]) : F.hide()));
}
function floor(F, lo, drop, T, low, open) {
  const src = lo.map3 || lo.map;
  F.set({
    sc: lo,
    drop,
    open,
    src,
    im: (src && T.img(src)) || null,
    H: wallH(lo),
    cell: T.cell(),
    low,
    walls: wallsOf(lo, T),
    objs: objList(lo, T),
    toks: tokList(lo, T),
  });
}
// построенное раньше не трогаем: у каждой части своя подпись
function part(k, sig, f) {
  if (st.sig[k] === sig) return false;
  st.sig[k] = sig;
  f();
  return true;
}
let camOnly = false,
  camT = 0;
function paint(drawNow) {
  // перешли на сцену с обычным видом
  if (!viewOf(TS.sc)) {
    stop();
    return drawNow();
  }
  const T = kit(),
    sc = TS.sc,
    cv = TS.cv,
    { S, W, P } = st,
    w = cv.clientWidth,
    h = cv.clientHeight,
    dpr = window.devicePixelRatio || 1,
    V = TS.view,
    ctx = TS.ctx,
    c = S.over.c;
  if (!w || !h) return;
  part('fill', sc.id, () => fill(sc).then(() => st && kit().draw()));
  const ter = Terrain.grid(sc),
    hz = !ter && sc.hgt ? 'h' + sc.hgt.d.length + sc.hgt.d.slice(0, 40) : '',
    ground = [sc.id, sc.w, sc.h, Terrain.sig(sc), hz, pxu(sc)].join('|');
  part('ground', ground, () => {
    let f = null;
    if (ter && !ter.flat) f = (x, y) => Terrain.hAt(ter, x, y) * pxu(sc);
    else if (hz) f = reliefFn(sc.hgt, sc.w, sc.h);
    S.ground(sc.w, sc.h, f);
    st.sig.pic = st.sig.walls = st.sig.objs = '';
    st.P.sync([]);
  });
  const src = sc.map3 || sc.map,
    im = src && T.img(src);
  const lo = under(T);
  part('pic', [src ? src.length + src.slice(-40) : '', !!im, sc.bg, !!lo.length].join('|'), () =>
    S.picture(im || null, sc.bg || '#0d1418', null, !!lo.length)
  );
  const wim = sc.wat ? T.img(sc.wat) : null;
  if (!sc.wat || wim)
    part('wat', [ground, sc.wat ? sc.wat.length + sc.wat.slice(-60) : ''].join('|'), () => st.H2O.set(wim, st.sig.wat, T.cell()));
  // повернуть или сдвинуть карту — разметка та же, рисовать ее заново не нужно
  Cam.look();
  S.look({ cx: (w / 2 - V.x) / V.s, cy: (h / 2 - V.y) / V.s, s: V.s });
  st.say = st.say || [];
  if (!camOnly || !st.drawn) {
    st.say = [];
    const vis = TS.dirtyVis,
      k = S.over.k;
    TS.cv = {
      clientWidth: sc.w * V.s,
      clientHeight: sc.h * V.s,
      width: c.canvas.width,
      height: c.canvas.height,
      parentElement: cv.parentElement,
      isConnected: true,
      style: {},
      getBoundingClientRect: () => cv.getBoundingClientRect(),
    };
    TS.ctx = c;
    TS.view = { x: 0, y: 0, s: V.s };
    TS.d3.pass = k / V.s;
    // нижний этаж в 3D стоит на своей высоте, бледные метки его токенов на полу не нужны
    const below = TS.ui.below;
    TS.ui.below = false;
    try {
      drawNow();
    } finally {
      TS.d3.pass = 0;
      TS.ui.below = below;
      TS.cv = cv;
      TS.ctx = ctx;
      TS.view = V;
    }
    S.marked();
    st.drawn = true;
    const L = wallsOf(sc, T),
      low = lowOf(sc) && !Cam.eyeId(),
      open = roof(sc, T, L, low, ground);
    if (open) for (const q of L) if (open(q)) q.low = true;
    part(
      'walls',
      JSON.stringify([
        low,
        L.map(q =>
          [q.x1, q.y1, q.x2, q.y2, q.kind, q.low, q.b, q.t, q.tex, q.th, q.col].map(v => (typeof v === 'number' ? Math.round(v * 10) : v))
        ),
      ]),
      () => W.setWalls(L, { cell: T.cell(), H: wallH(sc), low })
    );
    const O = objList(sc, T);
    part('objs', JSON.stringify(O.map(q => [q.s, q.x, q.y, q.w, q.h, q.r, q.f])), () => W.setObjs(O, T.cell()));
    shade(vis, sc, T);
    P.sync(tokList(sc, T));
    floors(lo, T, low);
    st.V.sync(volsOf(sc, T));
    air(sc, T);
    Cam.follow();
  }
  // поверх 3D: погода на весь экран, подписи линейки, «Пауза»
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const wx = sc.weather;
  if (wx && wx.kind && !wx.area && !inAir(wx.kind)) {
    const s = Math.max(w / sc.w, h / sc.h);
    TS.view = { x: 0, y: 0, s };
    ctx.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    try {
      T.fx.over();
    } finally {
      TS.view = V;
    }
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const [x, y, txt] of st.say) {
    const q = S.project(x, y, T.cell() * 0.3);
    if (!q) continue;
    ctx.font = '600 15px Roboto, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(5,8,10,.82)';
    ctx.beginPath();
    ctx.roundRect(q[0] + 12, q[1] - 30, tw + 16, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#e9eff1';
    ctx.fillText(txt, q[0] + 20, q[1] - 17);
  }
  T.drawPause();
}
// туман на стенах и предметах: при ходе токена — не чаще раза в 150 мс
let shT = 0;
function shade(vis, sc, T) {
  const mode = [
      sc.id,
      T.fogOn(),
      TS.gmFog,
      TS.preview,
      TS.player,
      TS.fogC && TS.fogC.width,
      sc.darkness,
      sc._sun,
      sc.outdoor && sc._hour,
    ].join('|'),
    fresh = st.sig.shade !== mode;
  if (!fresh && !vis) return;
  st.sig.shade = mode;
  const hr = sc.outdoor && sc._sun != null ? String(sc._hour).split(':').map(Number) : [NaN];
  st.S.sunAt(Number.isFinite(hr[0]) ? hr[0] + (hr[1] || 0) / 60 : null);
  const go = () => {
    shT = 0;
    if (!st || TS.sc !== sc) return;
    st.lum = shadeOf(sc, T);
    st.W.shade(st.lum);
    roof(sc, T, wallsOf(sc, T), lowOf(sc) && !Cam.eyeId(), st.sig.ground);
  };
  if (fresh) go();
  else if (!shT) shT = setTimeout(go, 150);
}

// ---------- мышь ----------
let last = [0, 0],
  grab = null; // за что взялись: высота и сдвиг от точки под мышью до середины токена
const Fly = makeFly({ S: () => st && st.S, T: kit, cam: () => cam(), eye: () => Cam.eyeId() });
const Cam = makeCam({ busy: () => Fly.on(), S: () => st && st.S, T: kit, cam: () => cam(), seen, k: pxu, sync: () => sync() });
escLayer(
  () => (Cam.eyeId() ? hud() : null),
  () => Cam.leave(),
  { out: false }
);
escLayer(
  () => (Fly.on() && TS.root ? TS.cv.parentElement : null),
  () => Fly.stop(),
  { out: false }
);
const near = (w, x, y) => {
  const dx = w.x2 - w.x1,
    dy = w.y2 - w.y1,
    t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1)));
  return [w.x1 + dx * t, w.y1 + dy * t];
};
const fix = v => Math.round(v * 1000) / 1000;
function world(e) {
  const { S, W, P } = st,
    D = TS.drag,
    T = kit();
  if (D && D.pan) return last;
  if (D && grab && (D.tok || D.netTok || D.light || D.walls || D.mdraw || D.snd)) {
    const p = S.onPlane(e, grab.y);
    return (last = [fix(p[0] + grab.dx), fix(p[1] + grab.dy)]);
  }
  const g = S.onGround(e);
  let at = [g[0], g[1]];
  grab = null;
  // выбор фигурки, двери, обстановки — тем, что видно под мышью; кисти, рисунки и линейка работают по земле
  const pickable =
    !D && (TS.player || e.type === 'drop' || ['select', 'target'].includes(TS.tool) || (TS.tool === 'walls' && e.button === 2));
  if (pickable) {
    const t = TS.tool === 'walls' ? null : P.pick(e),
      q = W.pick(e, { walls: true, objs: true }),
      gd = Math.hypot(S.cam.position.x - g[0], S.cam.position.y - g[2], S.cam.position.z - g[1]);
    let hit = null;
    if (t && !(q && q.wall && q.d < t.d - T.cell() * 0.2)) {
      const k = TS.sc.tokens.find(z => z.id === t.id);
      if (k) hit = { p: T.tc(k), q: t };
    } else if (q && q.d < gd) {
      if (q.obj && q.obj.ref) hit = { p: T.tc(q.obj.ref), q };
      else if (q.wall && q.wall.x1 != null) {
        const w = q.wall;
        hit = { p: w.door && !e.shiftKey ? [(w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2] : near(w, q.x, q.z), q };
      }
    }
    if (hit) {
      at = hit.p;
      grab = { y: hit.q.y, dx: at[0] - hit.q.x, dy: at[1] - hit.q.z };
      const p = S.onPlane(e, grab.y);
      grab.dx = at[0] - p[0];
      grab.dy = at[1] - p[1];
    }
  }
  if (!grab) grab = { y: g[2], dx: 0, dy: 0 };
  return (last = [fix(at[0]), fix(at[1])]);
}
function cam() {
  camOnly = true;
  kit().drawNow();
  camOnly = false;
  // значки, меню и полоска быстрых кнопок становятся на место обычной перерисовкой, когда камера остановилась
  clearTimeout(camT);
  camT = setTimeout(() => {
    if (!st) return;
    if (!st.S.inEye()) memoSet({ yaw: st.S.v.yaw, pitch: st.S.v.pitch });
    kit().draw();
  }, 90);
}
// правая кнопка поворачивает и наклоняет, остальные способы сдвига двигают карту за мышью
function drag(D, e) {
  const { S } = st,
    dx = e.clientX - (D.px ?? D.sx),
    dy = e.clientY - (D.py ?? D.sy);
  D.px = e.clientX;
  D.py = e.clientY;
  if (S.inEye()) S.turn(dx * 0.004, -dy * 0.004);
  else if (e.buttons & 2) S.turn(-dx * 0.006, dy * 0.005);
  else {
    const s = Math.sin(S.v.yaw),
      c = Math.cos(S.v.yaw),
      f = dy / Math.sin(S.v.pitch);
    TS.view.x += dx * c + f * s;
    TS.view.y += -dx * s + f * c;
  }
  cam();
}

// ---------- включить и выключить ----------
function stop() {
  if (!st) return;
  const s = st;
  Cam.end();
  st = null;
  TS.d3 = null;
  clearTimeout(camT);
  s.box.classList.remove('d3-on');
  s.S.end();
  const h = hud();
  if (h) h.classList.remove('on');
}
async function start() {
  if (busy || st || !TS.sc || !TS.cv) return;
  busy = true;
  try {
    const box = TS.cv.parentElement,
      m = memo();
    await fill(TS.sc);
    const S = await makeStage(box, { before: TS.cv, yaw: m.yaw, pitch: m.pitch });
    if (!viewOf(TS.sc) || !TS.cv || TS.cv.parentElement !== box) return S.end();
    // окно игрока: полотно не занимает блок целиком
    if (TS.cv.classList.contains('full')) Object.assign(S.el.style, { top: TS.cv.offsetTop + 'px', height: '100vh' });
    st = {
      S,
      W: makeSolids(S),
      P: makeTokens(S),
      V: makeVols(S, Vfx.ELEM),
      R: makeRoofs(S),
      H2O: makeWater(S, () => !!(G$.Qol && G$.Qol.still())),
      A: makeAir(S, () => !!(G$.Qol && G$.Qol.still())),
      sig: {},
      box,
      tick: 0,
    };
    st.W.onFires(L => st && st.A.flames(L));
    box.classList.add('d3-on');
    TS.d3 = {
      air: inAir,
      pass: 0,
      card: false,
      paint,
      stands,
      world,
      drag,
      say: (x, y, txt) => st.say.push([x, y, txt]),
      scr: (x, y, up) => S.project(x, y, up) || [-9999, -9999],
    };
    // значки состояний и картинки обстановки догружаются — карточки фигурок рисуются еще раз
    for (const ms of [400, 1500])
      setTimeout(() => {
        if (!st || st.S !== S) return;
        st.tick++;
        kit().draw();
      }, ms);
    kit().draw();
  } catch (e) {
    fail = true;
    stop();
    toast('3D не включилось: ' + (e.message || e), 'bad');
  } finally {
    busy = false;
    sync();
  }
}
async function show(on = !st) {
  const sc = TS.sc;
  if (!sc) return;
  fail = false;
  if (TS.player) {
    const L = Object.entries(memo().own || {}).filter(([k]) => k !== sc.id);
    memoSet({ own: Object.fromEntries([...L.slice(-60), [sc.id, [!!on, !!sc.v3]]]) });
  } else {
    if (on) sc.v3 = true;
    else delete sc.v3;
    kit().save(false, true);
  }
  if (on) await start();
  else {
    stop();
    if (kit()) kit().draw();
  }
  sync();
}
function sync() {
  const h = hud();
  if (!h) return;
  h.classList.toggle('on', !!st);
  h.querySelector('[data-m3d]').setAttribute('aria-pressed', String(!!st));
  for (const [k, on] of [
    ['walls', lowOf(TS.sc)],
    ['follow', memo().follow],
    ['eye', Cam.eyeId()],
  ])
    h.querySelector(`[data-m3="${k}"]`).setAttribute('aria-pressed', String(!!on));
}
function act(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.m3d) return show();
  if (!st) return;
  if (b.dataset.m3 === 'fly') return Fly.open(b);
  if (['follow', 'eye'].includes(b.dataset.m3)) return Cam.act(b.dataset.m3);
  if (b.dataset.m3 === 'walls') {
    memoSet({ [lowKey(TS.sc)]: !lowOf(TS.sc) });
    sync();
    return kit().draw();
  }
  barAct(st.S, b.dataset.m3);
  cam();
}
// над панелью быстрых действий и нижней шторкой узкого экрана (как блок вложенных карт в map-nest-table.js)
function place(el) {
  const holder = el.parentElement;
  if (!holder) return;
  const H = holder.getBoundingClientRect();
  // узкий экран: справа под шапкой стола — внизу там карты, шторка и блок вложенных карт
  if (matchMedia('(max-width: 600px)').matches) {
    const q = holder.querySelector('.tb-top'),
      fl = q && q.querySelector('.tb-fl:not(:empty)'),
      low = Math.max(...[q, fl].map(z => (z && z.offsetHeight ? z.getBoundingClientRect().bottom - H.top : 0))),
      y = Math.round(low) + 8 + 'px';
    if (el.style.top !== y) Object.assign(el.style, { top: y, bottom: 'auto' });
    return;
  }
  if (el.style.top) el.style.top = '';
  if (el.style.bottom) el.style.bottom = '';
  // место внизу карты — table-dock.js
  Dock.soon();
}
function mount() {
  // ушли со стола или стол собран заново — прежняя сцена 3D закрывается и, если включена, строится на новом месте
  if (st && (!st.S.el.isConnected || !TS.cv || TS.cv.parentElement !== st.box)) stop();
  const root = TS.root;
  if (!root || !root.isConnected || !TS.sc || !TS.cv) return;
  if (viewOf(TS.sc)) start();
  else if (st) {
    stop();
    kit().draw();
  }
  const holder = TS.cv.parentElement;
  if (!holder) return;
  if (hud()) return place(hud());
  const el = document.createElement('div');
  // окно у телевизора остается без кнопок: переключатель виден, пока мышь над окном
  el.className = 'tb-3d' + (TS.player && !TS.net ? ' tv' : '');
  el.dataset.mkeep = '1';
  el.innerHTML = `<button type="button" class="tb-ib" data-m3d="1" aria-pressed="false" data-tip="${TS.player ? 'Объемный вид только на твоем экране' : 'Объемный вид этой сцены: у тебя и у игроков'}. Правая кнопка мыши поворачивает, колесо меняет масштаб">3D</button>${barHtml(lowOf(TS.sc), btnHtml() + Fly.btn())}`;
  for (const k of ['pointerdown', 'pointerup', 'wheel']) el.addEventListener(k, e => e.stopPropagation());
  el.addEventListener('click', act);
  holder.appendChild(el);
  place(el);
  sync();
}
setInterval(mount, 600);
// сменилась сцена (сам ведущий, зона перехода, «позвать всех», стол по сети) — вид новой сцены включается сразу
let lastId = '';
setInterval(() => {
  Fly.recv();
  const id = TS.sc ? TS.sc.id : '';
  if (id === lastId) return;
  lastId = id;
  mount();
}, 120);
const Map3DTable = { fly: Fly, show, mount, seen, stop, isOn: () => !!st, _st: () => st };
export { Map3DTable };
