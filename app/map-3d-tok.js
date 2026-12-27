// 3D карты: токены — картонные фигурки на подставке (решение автора 23.12.2026). Картинку карточки рисует стол
// (тот же код, что и обычный токен: портрет, полоски, состояния, маневр), здесь — подставка, ножка и поворот к камере.
// Взятая фигурка приподнимается над картой, как в Tabletop Simulator: видно, что ее несут и куда она встанет.
// Токен с выбранной фигуркой (token-fig.js) стоит моделью: ткань — цвета стороны, полоски и значки — над головой.
// VTT Workshop © Sardor Isakhodjaev
import { load, geometry, materials } from './map-3d-models.js';
const UP = 1.3, // запас карточки над портретом (доля размера токена): пять полосок и подпись маневра (при 0,62 третья полоска обрезалась, 27.12.2026)
  SIDE = 1.5, // ширина карточки в размерах токена: полоски шире портрета
  PX = 220; // точек картинки на размер токена

function makeTokens(S) {
  const T = S.T,
    root = new T.Group(),
    disc = new T.CylinderGeometry(0.33, 0.37, 0.06, 28).translate(0, 0.03, 0),
    card = new T.PlaneGeometry(SIDE, 1 + UP).translate(0, (1 + UP) / 2, 0),
    pin = new T.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, 0.5, 0),
    geos = new Map(), // собранные фигурки
    all = new Map();
  let last = null,
    figs = null; // набор фигурок: читается, когда на столе есть хоть одна
  S.scene.add(root);
  // фигурка за домом или стеной просвечивает силуэтом цвета стороны. Свои видимые точки фигурка метит в трафарете (stencil),
  // поэтому сама на себе и на соседях силуэт не проступает
  const own = m => Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilZPass: T.ReplaceStencilOp });
  const ghost = p =>
    new T.MeshBasicMaterial({
      ...p,
      transparent: true,
      opacity: 0.4,
      depthFunc: T.GreaterDepth,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: T.NotEqualStencilFunc,
      side: T.DoubleSide,
    });
  function make() {
    const c = document.createElement('canvas');
    c.width = Math.round(SIDE * PX);
    c.height = Math.round((1 + UP) * PX);
    const map = S.texOf(c),
      g = new T.Group(),
      m = {
        g,
        c,
        map,
        base: new T.Mesh(disc, own(new T.MeshLambertMaterial())),
        face: new T.Mesh(card, own(new T.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.08, side: T.DoubleSide }))),
        veil: new T.Mesh(card, ghost({ map, alphaTest: 0.08 })),
        pin: new T.Mesh(pin, new T.MeshBasicMaterial({ color: 0x9fc4d6 })),
        sig: '',
      };
    m.base.castShadow = m.base.receiveShadow = m.face.castShadow = true;
    m.face.rotation.order = 'YXZ';
    m.face.renderOrder = 2;
    m.veil.renderOrder = 3;
    m.face.add(m.veil);
    g.add(m.base, m.face);
    root.add(g, m.pin);
    return m;
  }
  // модель вместо карточки: m.fig — ключ, m.body — тело; пока набор читается, стоит карточка
  function setFig(m, key) {
    if (key && !figs) {
      figs = {};
      load('figures')
        .then(o => {
          figs = o;
          if (last) sync(last);
        })
        .catch(e => console.warn('map-3d-tok', e));
    }
    const k = key && figs[key] ? key : '';
    if (m.fig === k) return false;
    if (m.body) {
      m.g.remove(m.body);
      for (const q of [...m.body.material, m.shade.material]) q.dispose();
      m.body = null;
    }
    m.fig = k;
    m.lie = undefined;
    m.face.castShadow = !k;
    if (!k) return true;
    if (!geos.has(k)) geos.set(k, geometry(T, figs[k], { own: true }));
    m.body = new T.Mesh(geos.get(k), materials(T).map(own));
    m.shade = new T.Mesh(geos.get(k), ghost({}));
    m.shade.renderOrder = 3;
    m.body.add(m.shade);
    m.body.castShadow = true;
    m.body.receiveShadow = true;
    m.body.position.y = 0.06;
    m.body.scale.setScalar(0.92);
    m.g.add(m.body);
    return true;
  }
  function kill(id) {
    const m = all.get(id);
    all.delete(id);
    root.remove(m.g, m.pin);
    setFig(m, '');
    m.map.dispose();
    for (const q of [m.base, m.face, m.veil, m.pin]) q.material.dispose();
  }
  // list: [{ id, x, y — середина, s — размер, up — над землей (точки карты), lift — несут, col, sig, draw(ctx, k),
  // fig — фигурка, face — куда смотрит (градусы от верха карты; пусто — к камере), dim — скрытый от игроков }]
  function sync(list) {
    last = list;
    const live = new Set(list.map(q => q.id));
    for (const id of [...all.keys()]) if (!live.has(id)) kill(id);
    let moved = false;
    for (const q of list) {
      let m = all.get(q.id);
      if (!m) all.set(q.id, (m = make()));
      const y0 = S.hAt(q.x, q.y),
        up = q.up + (q.lift ? q.s * 0.35 : 0),
        pos = [q.x, y0 + up, q.y, q.s].join();
      if (m.pos !== pos) {
        m.pos = pos;
        m.g.position.set(q.x, y0 + up, q.y);
        m.g.scale.setScalar(q.s);
        m.pin.visible = up > 1;
        m.pin.position.set(q.x, y0, q.y);
        m.pin.scale.set(q.s, Math.max(1, up), q.s);
        moved = true;
      }
      m.base.material.color.set(q.col);
      if (setFig(m, q.fig)) m.sig = '';
      if (m.body) {
        m.face3 = q.face;
        const op = q.ghost ? 0.28 : q.dim ? 0.45 : 1;
        m.body.material[3].color.set(q.col);
        m.shade.material.color.set(q.col);
        for (const z of m.body.material) if (z.opacity !== op) Object.assign(z, { transparent: op < 1, opacity: op, needsUpdate: true });
        m.body.castShadow = !q.ghost;
        if (m.lie !== !!q.lie) {
          m.lie = !!q.lie;
          m.body.rotation.set(m.lie ? -Math.PI / 2 : 0, 0, 0, 'YXZ');
          moved = true;
        }
        if (m.dir !== q.face) {
          m.dir = q.face;
          moved = true;
        }
      }
      if (m.sig !== q.sig) {
        m.sig = q.sig;
        const x = m.c.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, m.c.width, m.c.height);
        // начало — левый верхний угол токена
        x.setTransform(PX / q.s, 0, 0, PX / q.s, ((SIDE - 1) / 2) * PX, UP * PX);
        q.draw(x, PX / q.s, !!m.fig);
        m.map.needsUpdate = true;
        moved = true;
      }
    }
    if (moved) S.shadow();
    else S.ask();
  }
  // к камере; чем круче взгляд сверху, тем сильнее карточка откинута назад: портрет не сплющивается
  S.onFrame(v => {
    // глазами токена полоски вдвое мельче: фигурки рядом
    const f = S.inEye() ? 0.45 : 1,
      back = -Math.min(1.45, v.pitch * 0.55 + Math.max(0, v.pitch - 1) * 1.6);
    for (const m of all.values()) {
      m.face.rotation.set(back, v.yaw, 0);
      // полоски над фигуркой: край «токен — полоски» карточки держится у макушки при любом наклоне
      const up = m.fig ? (m.lie ? 0.55 : figs[m.fig].box[4] * 0.92 + 0.03) : 0;
      if (m.fig) {
        m.face.scale.setScalar(f);
        m.face.position.set(-Math.sin(v.yaw) * Math.sin(back) * f, up - Math.cos(back) * f, -Math.cos(v.yaw) * Math.sin(back) * f);
      } else m.face.position.set(0, 0.06, 0);
      if (!m.body) continue;
      const a = (m.body.rotation.y = m.face3 == null ? v.yaw : Math.PI - (m.face3 * Math.PI) / 180);
      // лежит на спине серединой в своей клетке
      if (m.lie) m.body.position.set(Math.sin(a) * 0.4, 0.2, Math.cos(a) * 0.4);
      else m.body.position.set(0, 0.06, 0);
    }
  });
  function pick(e) {
    const h = S.ray(e).intersectObjects(
      [...all.values()].flatMap(m => (m.body ? [m.base, m.body] : [m.base, m.face])),
      false
    );
    for (const q of h) {
      // пустые поля карточки не ловят мышь
      if (q.uv && q.object.geometry === card && (q.uv.y > 1 / (1 + UP) || Math.abs(q.uv.x - 0.5) > 0.45 / SIDE)) continue;
      for (const [id, m] of all)
        if (m.base === q.object || m.face === q.object || m.body === q.object)
          return { d: q.distance, id, x: q.point.x, y: q.point.y, z: q.point.z };
    }
    return null;
  }
  S.onEnd(() => {
    for (const id of [...all.keys()]) kill(id);
    for (const g of [disc, card, pin, ...geos.values()]) g.dispose();
  });
  return { sync, pick, ids: () => [...all.keys()], at: id => all.get(id) };
}
export { makeTokens };
