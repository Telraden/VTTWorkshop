// 3D карты: токены — картонные фигурки на подставке (решение автора 23.12.2026). Картинку карточки рисует стол
// (тот же код, что и обычный токен: портрет, полоски, состояния, маневр), здесь — подставка, ножка и поворот к камере.
// Взятая фигурка приподнимается над картой, как в Tabletop Simulator: видно, что ее несут и куда она встанет.
// VTT Workshop © Sardor Isakhodjaev
const UP = 0.62, // запас карточки над портретом (доля размера токена): полоски и подпись маневра
  SIDE = 1.5, // ширина карточки в размерах токена: полоски шире портрета
  PX = 220; // точек картинки на размер токена

function makeTokens(S) {
  const T = S.T,
    root = new T.Group(),
    disc = new T.CylinderGeometry(0.33, 0.37, 0.06, 28).translate(0, 0.03, 0),
    card = new T.PlaneGeometry(SIDE, 1 + UP).translate(0, (1 + UP) / 2, 0),
    pin = new T.CylinderGeometry(0.02, 0.02, 1, 6).translate(0, 0.5, 0),
    all = new Map();
  S.scene.add(root);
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
        base: new T.Mesh(disc, new T.MeshLambertMaterial()),
        face: new T.Mesh(card, new T.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.08, side: T.DoubleSide })),
        pin: new T.Mesh(pin, new T.MeshBasicMaterial({ color: 0x9fc4d6 })),
        sig: '',
      };
    m.base.castShadow = m.base.receiveShadow = m.face.castShadow = true;
    m.face.rotation.order = 'YXZ';
    m.face.renderOrder = 2;
    g.add(m.base, m.face);
    root.add(g, m.pin);
    return m;
  }
  function kill(id) {
    const m = all.get(id);
    all.delete(id);
    root.remove(m.g, m.pin);
    m.map.dispose();
    for (const q of [m.base, m.face, m.pin]) q.material.dispose();
  }
  // list: [{ id, x, y — середина, s — размер, up — над землей (точки карты), lift — несут, col, sig, draw(ctx, k) }]
  function sync(list) {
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
      if (m.sig !== q.sig) {
        m.sig = q.sig;
        const x = m.c.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, m.c.width, m.c.height);
        // начало — левый верхний угол токена
        x.setTransform(PX / q.s, 0, 0, PX / q.s, ((SIDE - 1) / 2) * PX, UP * PX);
        q.draw(x, PX / q.s);
        m.map.needsUpdate = true;
        moved = true;
      }
    }
    if (moved) S.shadow();
    else S.ask();
  }
  // к камере; чем круче взгляд сверху, тем сильнее карточка откинута назад: портрет не сплющивается
  S.onFrame(v => {
    const back = -Math.min(1.45, v.pitch * 0.55 + Math.max(0, v.pitch - 1) * 1.6);
    for (const m of all.values()) {
      m.face.rotation.set(back, v.yaw, 0);
      m.face.position.y = 0.06;
    }
  });
  function pick(e) {
    const h = S.ray(e).intersectObjects(
      [...all.values()].flatMap(m => [m.base, m.face]),
      false
    );
    for (const q of h) {
      // пустые поля карточки не ловят мышь
      if (q.uv && q.object.geometry === card && (q.uv.y > 1 / (1 + UP) || Math.abs(q.uv.x - 0.5) > 0.45 / SIDE)) continue;
      for (const [id, m] of all)
        if (m.base === q.object || m.face === q.object) return { d: q.distance, id, x: q.point.x, y: q.point.y, z: q.point.z };
    }
    return null;
  }
  S.onEnd(() => {
    for (const id of [...all.keys()]) kill(id);
    for (const g of [disc, card, pin]) g.dispose();
  });
  return { sync, pick, ids: () => [...all.keys()], at: id => all.get(id) };
}
export { makeTokens };
