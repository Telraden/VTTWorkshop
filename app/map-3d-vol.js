// 3D-стол: области заклинаний объемом (часть map-3d-table.js; находки по 3D Canvas и Volumetric Templates, решение автора
// 26.12.2026, код свой). Область с «Объемом» — шар, конус, луч или куб на своей высоте, без него — низкая дымка по земле.
// У стихии свой рисунок и ход: огонь поднимается, лед мерцает, молния бьется, дым и тьма клубятся. Край ровно там, где
// считается попадание (table-tpl.js). Кадры идут, только пока область на экране; без видеокарты рисунок стоит.
// VTT Workshop © Sardor Isakhodjaev
// ход рисунка: [подъем, скорость, резкость, плотность]
const MOVE = {
  fire: [1.6, 1, 1.4, 0.62],
  frost: [0.1, 0.35, 2.2, 0.4],
  lightning: [0.2, 3.2, 5, 0.42],
  acid: [0.5, 0.6, 1.6, 0.5],
  smoke: [0.5, 0.4, 1, 0.6],
  shadow: [0.3, 0.4, 1, 0.66],
  death: [0.3, 0.3, 1, 0.68],
  water: [-0.6, 0.7, 1.8, 0.42],
  blood: [-0.5, 0.5, 1.8, 0.5],
};
const VERT = 'varying vec3 p, n, e; void main() { vec4 w = modelMatrix * vec4(position, 1.0); p = w.xyz; n = normalize(mat3(modelMatrix) * normal); e = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }'; // prettier-ignore
const FRAG = `uniform vec3 a, b; uniform vec4 m; uniform float t, c, k; varying vec3 p, n, e;
float h(vec3 q) { q = fract(q * 0.3183 + 0.1); q *= 17.0; return fract(q.x * q.y * q.z * (q.x + q.y + q.z)); }
float s(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() { vec3 q = p / c * 1.7; q.y -= t * m.x; q.xz += t * 0.13 * m.y;
float v = s(q) * 0.62 + s(q * 2.3 + t * 0.4 * m.y) * 0.38;
v = m.z > 4.0 ? pow(1.0 - abs(v - 0.5) * 2.0, m.z * 2.0) : pow(v, m.z);
float r = pow(1.0 - abs(dot(normalize(n), normalize(e))), 2.0);
gl_FragColor = vec4(mix(b, a, clamp(v * 1.05 + r * 0.1 - 0.12, 0.0, 1.0)), k * clamp(0.16 + v * m.w + r * 0.35, 0.0, 0.85));
#include <colorspace_fragment>
}`;
const hex = s => {
  const [r, g, b] = s.split(',').map(Number);
  return (r << 16) | (g << 8) | b;
};
function makeVols(S, ELEM) {
  const T = S.T,
    root = new T.Group(),
    all = new Map(),
    still = S.soft || matchMedia('(prefers-reduced-motion: reduce)').matches,
    CONE = Math.atan(0.5),
    geo = {
      circle: new T.SphereGeometry(1, 40, 24),
      dome: new T.CylinderGeometry(1, 1, 1, 48, 1, false).translate(0, 0.5, 0),
      // конус острием в начале, вдоль оси x; дальний край — часть сферы, как у плоского шаблона
      cone: new T.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, CONE).rotateZ(-Math.PI / 2),
      side: new T.ConeGeometry(Math.sin(CONE), Math.cos(CONE), 32, 1, true).rotateZ(Math.PI / 2).translate(Math.cos(CONE) / 2, 0, 0),
      box: new T.BoxGeometry(1, 1, 1),
    };
  S.scene.add(root);
  let raf = 0,
    dead = false;
  function tick() {
    raf = 0;
    if (dead || !all.size || still || S.weak || document.hidden) return;
    const t = performance.now() / 1000;
    for (const m of all.values()) m.mat.uniforms.t.value = t % 1000;
    S.ask();
    raf = setTimeout(tick, 50);
  }
  function kill(id) {
    const m = all.get(id);
    all.delete(id);
    root.remove(m.g);
    m.mat.dispose();
    if (m.own) m.own.dispose();
  }
  // плоская область конуса: сектор толщиной 1, острие в начале
  function wedge() {
    const s = new T.Shape();
    s.moveTo(0, 0);
    s.absarc(0, 0, 1, -CONE, CONE, false);
    s.lineTo(0, 0);
    return new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2);
  }
  function build(q) {
    const E = ELEM[q.el],
      [c0, c1] = E
        ? q.el === 'magic'
          ? [0xffe6ff, 0x9a6cff]
          : [hex(E[1][0]), hex(E[1][1])]
        : [0xffffff, new T.Color(q.color || '#34d6c8').getHex()],
      mv = MOVE[q.el] || [0.25, 0.5, 1.3, 0.4],
      mat = new T.ShaderMaterial({
        uniforms: {
          a: { value: new T.Color(c0) },
          b: { value: new T.Color(c1) },
          m: { value: new T.Vector4(...mv) },
          t: { value: 7 },
          c: { value: q.cell },
          k: { value: E ? 1 : 0.6 },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: E && E[2] === 'lighter' && !['acid', 'water'].includes(q.el) ? T.CustomBlending : T.NormalBlending,
        blendSrc: T.SrcAlphaFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      }), // prettier-ignore
      g = new T.Group(),
      out = { g, mat },
      add = (ge, x, y, z, sx, sy, sz, ry) => {
        const m = new T.Mesh(ge, mat);
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        m.rotation.y = ry || 0;
        m.renderOrder = 4;
        g.add(m);
      },
      [x1, y1, x2, y2] = q.pts,
      L = Math.max(1, Math.hypot(x2 - x1, y2 - y1)),
      ry = -Math.atan2(y2 - y1, x2 - x1),
      low = q.cell * 0.35,
      y = q.vol ? q.y : S.hAt(x1, y1);
    if (q.shape === 'circle') {
      if (q.vol) add(geo.circle, x1, y, y1, L, L, L);
      else add(geo.dome, x1, y, y1, L, low, L);
    } else if (q.shape === 'cone') {
      if (q.vol) for (const k of ['cone', 'side']) add(geo[k], x1, y, y1, L, L, L, ry);
      else add((out.own = wedge()), x1, y, y1, L, low, L, ry);
    } else if (q.shape === 'beam') {
      const h = q.vol ? q.cell : low;
      add(geo.box, (x1 + x2) / 2, q.vol ? y : y + h / 2, (y1 + y2) / 2, L, h, q.cell, ry);
    } else if (q.shape === 'square') {
      const d = Math.max(1, Math.abs(x2 - x1), Math.abs(y2 - y1)),
        h = q.vol ? d : low;
      add(geo.box, x1 + ((x2 < x1 ? -1 : 1) * d) / 2, y + h / 2, y1 + ((y2 < y1 ? -1 : 1) * d) / 2, d, h, d);
    }
    root.add(g);
    return out;
  }
  S.onEnd(() => {
    dead = true;
    clearTimeout(raf);
    for (const id of [...all.keys()]) kill(id);
    for (const g of Object.values(geo)) g.dispose();
  });
  return {
    // list: [{ id, shape, pts, color, el, vol, y — высота середины, cell }]
    sync(list) {
      const live = new Set(list.map(q => q.id));
      for (const id of [...all.keys()]) if (!live.has(id)) kill(id);
      for (const q of list) {
        const sig = JSON.stringify(q),
          m = all.get(q.id);
        if (m && m.sig === sig) continue;
        if (m) kill(q.id);
        const n = build(q);
        n.sig = sig;
        all.set(q.id, n);
      }
      if (all.size && !raf) tick();
      S.ask();
    },
    count: () => all.size,
  };
}
export { makeVols };
