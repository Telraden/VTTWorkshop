import { makeSolids } from './map-3d-solid.js';
import { makeTokens } from './map-3d-tok.js';
// 3D-стол: нижний этаж под открытым (по мотивам Levels, свой код). Включает ведущий галочкой «ниже» у этажей сцены.
// Этаж ниже строится теми же стенами, предметами и фигурками, только опущен на высоту этажа. Видно его там, где картинка
// верхнего этажа прозрачна (провал, двор вокруг дома); у сплошной картинки пол становится полупрозрачным.
// VTT Workshop © Sardor Isakhodjaev
function makeFloor(S) {
  const T = S.T,
    root = new T.Group(),
    mat = new T.MeshLambertMaterial({ color: 0xb4bcc4, alphaTest: 0.5 }),
    land = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat),
    sig = {};
  let drop = 0;
  S.scene.add(root);
  S.unders.push(root);
  root.add(land);
  land.receiveShadow = true;
  // те же правила построения, но своя земля: ровная, на высоту этажа ниже
  const D = Object.create(S, {
      scene: { value: root },
      hAt: { value: () => -drop },
      G: { value: { a: null } },
    }),
    W = makeSolids(D),
    P = makeTokens(D);
  const part = (k, v, f) => {
    if (sig[k] === v) return;
    sig[k] = v;
    f();
  };
  // open — ниже есть еще этаж: провал в картинке остается провалом
  function picture(sc, im, open) {
    const k = Math.min(1, 2048 / Math.max(sc.w, sc.h)),
      c = document.createElement('canvas'),
      g = c.getContext('2d');
    c.width = Math.max(2, Math.round(sc.w * k));
    c.height = Math.max(2, Math.round(sc.h * k));
    g.fillStyle = sc.bg || '#0d1418';
    if (!open || !im) g.fillRect(0, 0, c.width, c.height);
    if (im) g.drawImage(im, 0, 0, c.width, c.height);
    if (mat.map) mat.map.dispose();
    mat.map = S.texOf(c);
    mat.needsUpdate = true;
  }
  return {
    // q: { sc, im, drop — насколько ниже открытого, H — высота этажа, cell, low, walls, objs, toks }
    set(q) {
      const { sc } = q;
      part('land', [sc.id, sc.w, sc.h, q.drop].join('|'), () => {
        drop = q.drop;
        land.scale.set(sc.w, 1, sc.h);
        land.position.set(sc.w / 2, -drop, sc.h / 2);
        sig.walls = sig.objs = '';
        P.sync([]);
      });
      part('pic', [sc.id, q.src ? q.src.length + q.src.slice(-40) : '', !!q.im, sc.bg, q.open].join('|'), () => picture(sc, q.im, q.open));
      part('walls', JSON.stringify([q.low, q.walls.map(({ ref, ...w }) => w)]), () => W.setWalls(q.walls, q));
      part('objs', JSON.stringify(q.objs.map(o => [o.s, o.x, o.y, o.w, o.h, o.r, o.f])), () => W.setObjs(q.objs, q.cell));
      P.sync(q.toks);
      root.visible = true;
    },
    hide() {
      if (!root.visible) return;
      root.visible = false;
      S.shadow();
    },
    end() {
      land.geometry.dispose();
      if (mat.map) mat.map.dispose();
      mat.dispose();
    },
    root,
    ids: P.ids,
    count: W.count,
  };
}
export { makeFloor };
