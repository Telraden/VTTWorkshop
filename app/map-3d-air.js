// 3D-стол: погода и живой огонь (часть map-3d-table.js; находки по 3D Canvas, решение автора 26.12.2026, код свой).
// Капли и хлопья летят в объеме вокруг того места, куда смотрит камера, и прячутся за домами; положение каждой считает
// видеокарта по времени, поэтому процессор свободен и сцена стола заново не рисуется. Под крышей погоды нет: маска
// помещений — та же, что у обычного вида (T.indoorMask). Облака, призраки и стая — рисунком поверх экрана (table-fx.js).
// Огонь — у светильников с пламенем (map-3d-solid.js, fires). VTT Workshop © Sardor Isakhodjaev
// вид: [штук, скорость вниз, вбок, длина следа, ширина, цвет, непрозрачность, качание] — в клетках и клетках в секунду
const KINDS = {
  rain: [2200, 15, 1.2, 0.7, 0.018, 0x9fd4ff, 0.55, 0],
  storm: [3200, 19, 5, 0.9, 0.02, 0x9fd4ff, 0.6, 0],
  hail: [1400, 13, 1, 0.12, 0.06, 0xdceeff, 0.85, 0],
  snow: [1800, 1.1, 0.3, 0, 0.055, 0xf2f8ff, 0.9, 0.5],
  blizzard: [3000, 2.6, 7, 0.12, 0.055, 0xf2f8ff, 0.85, 0.8],
  ash: [1400, 0.7, 0.4, 0, 0.05, 0x8d979f, 0.8, 0.6],
  dust: [1600, 0.2, 8, 0.7, 0.03, 0xbecddc, 0.4, 0.5],
  wind: [500, 0, 9, 1.6, 0.015, 0xc8e1f0, 0.35, 0.3],
  sparks: [500, -1.6, 0.5, 0, 0.05, 0xffb35c, 0.95, 0.5],
  flies: [160, 0, 0.1, 0, 0.09, 0x96ffdc, 0.9, 1.4],
  fog: [150, 0, 0.25, 0, 2.6, 0xcfe3ee, 0.1, 0.3],
};
const HOT = new Set(['sparks', 'flies']),
  HIGH = { fog: 1.2, dust: 2.5, flies: 2, wind: 3 }; // высота слоя в клетках; прочее — весь столб
const VERT = `attribute vec4 a; uniform vec3 o, box, vel; uniform vec4 lim, look; uniform vec2 size; uniform float t, sw, n, lo, amp, blink; uniform sampler2D roof; varying vec2 q; varying float k;
void main() { q = position.xy * 2.0; k = 1.0;
vec3 p = a.xyz * box + vel * t * (0.8 + 0.4 * a.w);
p.xz += sw * vec2(sin(t * (0.7 + a.w) + a.x * 40.0), cos(t * (0.6 + a.y) + a.z * 40.0));
if (amp > 0.0) p.y += amp * sin(t * (0.5 + a.w) + a.y * 40.0);
vec3 c = o - vec3(box.x, 0.0, box.z) * 0.5; p = mod(p - c, box) + c;
if (a.w * 1.0 > n || p.x < lim.x || p.z < lim.y || p.x > lim.z || p.z > lim.w) k = 0.0;
if (texture2D(roof, vec2(p.x / look.x, p.z / look.y)).a > 0.5) k = 0.0;
if (blink > 0.0) k *= 0.35 + 0.65 * abs(sin(t * 2.0 + a.x * 30.0));
vec3 e = cameraPosition - p; float d = length(e); e /= d; if (d < look.z) k *= max(0.0, d / look.z * 1.3 - 0.3);
vec3 u = length(vel) > 0.01 ? normalize(vel) : vec3(0.0, 1.0, 0.0), s = normalize(cross(u, e)), r = size.y > 0.0 ? u : normalize(cross(e, s));
vec3 w = p + s * position.x * size.x + r * position.y * (size.y > 0.0 ? size.y : size.x);
gl_Position = k > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`;
const FRAG = `uniform vec3 col; uniform float op, soft; varying vec2 q; varying float k;
void main() { float d = soft > 0.0 ? 1.0 - dot(q, q) : 1.0 - q.x * q.x; if (d <= 0.0) discard;
gl_FragColor = vec4(col, op * k * (soft > 0.0 ? (soft > 1.5 ? d * d : smoothstep(0.0, 0.6, d)) : d * (1.0 - 0.6 * abs(q.y))));
#include <colorspace_fragment>
}`;
// пламя: лист лицом к камере, язык рвется кверху
const FV = `attribute vec4 a; uniform float t; varying vec2 q; varying float s;
void main() { q = position.xy * 2.0; s = a.x * 3.1 + a.z * 1.7; vec3 e = cameraPosition - a.xyz; e.y = 0.0; e = normalize(e);
vec3 r = vec3(e.z, 0.0, -e.x), w = a.xyz + r * position.x * a.w * 1.5 + vec3(0.0, (position.y + 0.32) * a.w * 2.4, 0.0) + e * a.w * 0.12;
gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
const FF = `uniform float t; varying vec2 q; varying float s;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float v(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { float y = q.y * 0.5 + 0.5, m = v(vec2(q.x * 2.0 + s, y * 3.0 - t * 2.6 + s)) * 0.65 + v(vec2(q.x * 5.0 - s, y * 6.0 - t * 4.4)) * 0.35;
float x = q.x + (m - 0.5) * 0.9 * y, w = 0.62 * sqrt(max(0.0, y * 4.0)) * (1.0 - y); w = min(w, 0.6 * (1.0 - y * 0.85));
float d = 1.0 - abs(x) / max(0.02, w) - y * m * 0.7; if (d <= 0.0) discard;
gl_FragColor = vec4(mix(vec3(1.0, 0.32, 0.05), vec3(1.0, 0.86, 0.45), clamp(d * 1.5 - y * 0.4, 0.0, 1.0)), clamp(d * 2.5, 0.0, 0.92));
}`;

function makeAir(S, still) {
  const T = S.T,
    quad = new T.PlaneGeometry(1, 1),
    // слабому компьютеру — вчетверо меньше
    few = () => (S.soft || S.weak ? 0.25 : 1),
    blank = new T.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  let W = null, // { mesh, kind, u }
    F = null,
    raf = 0,
    dead = false,
    flash = 0,
    roofT = null;
  const inst = (a, mat, order) => {
    const g = new T.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('a', new T.InstancedBufferAttribute(a, 4));
    g.instanceCount = a.length / 4;
    const m = new T.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    S.scene.add(m);
    return m;
  };
  const drop = q => {
    if (!q) return;
    S.scene.remove(q.mesh);
    q.mesh.geometry.dispose();
    q.mesh.material.dispose();
  };
  const now = () => (performance.now() / 1000) % 5000;
  function tick() {
    raf = 0;
    if (dead || (!W && !F) || document.hidden || !S.el.isConnected) return;
    const t = now();
    if (F) F.u.t.value = t;
    if (W) {
      W.u.t.value = t;
      // молния: короткая вспышка света всей сцены
      if (W.kind === 'storm' && Math.random() < 0.0333 * (0.05 + 0.9 * W.freq)) flash = t;
      const f = flash && t >= flash && t - flash < 0.22 ? 1 - (t - flash) / 0.22 : 0;
      S.sun.intensity = S.sun0 * (1 + f * 1.6);
    }
    S.ask();
    if (!still()) raf = setTimeout(tick, S.soft ? 120 : 33);
  }
  const kick = () => raf || tick();
  document.addEventListener('visibilitychange', kick);
  S.sun0 = S.sun.intensity;
  // w — погода сцены; b — рамка [x0, y0, x1, y1]; cell — клетка; mask — холст помещений или null
  function weather(w, b, cell, mask) {
    const K = w && KINDS[w.kind];
    if (!K) {
      drop(W);
      if (W) S.sun.intensity = S.sun0;
      W = null;
      return;
    }
    if (!W || W.kind !== w.kind || W.few !== few()) {
      drop(W);
      const n = Math.max(20, Math.round(K[0] * few())),
        a = Float32Array.from({ length: n * 4 }, Math.random),
        v = (x, y) => ({ value: new T.Vector3(x, y, 0) }),
        u = {
          o: v(0, 0),
          box: v(1, 1),
          vel: v(0, 0),
          lim: { value: new T.Vector4() },
          look: { value: new T.Vector4(1, 1, 1, 1) },
          size: { value: new T.Vector2() },
          t: { value: 7 },
          sw: { value: 0 },
          n: { value: 1 },
          lo: { value: 0 },
          amp: { value: 0 },
          blink: { value: w.kind === 'flies' ? 1 : 0 },
          roof: { value: blank },
          col: { value: new T.Color(K[5]) },
          op: { value: K[6] },
          soft: { value: K[3] ? 0 : w.kind === 'fog' ? 2 : 1 },
        },
        mat = new T.ShaderMaterial({
          uniforms: u,
          vertexShader: VERT,
          fragmentShader: FRAG,
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
          blending: HOT.has(w.kind) ? T.AdditiveBlending : T.NormalBlending,
        });
      W = { mesh: inst(a, mat, 6), kind: w.kind, few: few(), u };
    }
    const u = W.u,
      wind = Math.max(0, Math.min(1, Number(w.wind) || 0));
    W.cell = cell;
    W.freq = Math.max(0, Math.min(1, Number(w.freq ?? 0.3)));
    u.vel.value.set((K[2] + wind * 8 * Math.sign(K[2] || 1)) * cell, -K[1] * cell, K[2] * 0.25 * cell);
    u.size.value.set(K[4] * cell, K[3] * cell);
    u.sw.value = K[7] * cell;
    u.amp.value = w.kind === 'flies' ? 0.5 * cell : 0;
    u.n.value = Math.max(0.1, Math.min(1, (Number(w.n) || 0.5) * 1.2));
    u.lim.value.set(...b);
    u.look.value.set(S.G.w, S.G.h, cell * 5, 1);
    if (mask && W.mask !== mask.width + '|' + mask._v) {
      W.mask = mask.width + '|' + mask._v;
      if (roofT) roofT.dispose();
      roofT = new T.CanvasTexture(mask);
      Object.assign(roofT, { flipY: false, generateMipmaps: false, minFilter: T.LinearFilter });
    }
    u.roof.value = mask && roofT ? roofT : blank;
    kick();
  }
  // объем вокруг места, куда смотрит камера; из глаз — вокруг головы
  S.onFrame((v, cam) => {
    if (!W) return;
    const c = W.cell,
      d = S.inEye()
        ? c * 14
        : Math.min(Math.hypot(cam.position.x - v.cx, cam.position.y, cam.position.z - v.cy) * 1.25, Math.max(S.G.w, S.G.h) * 1.4),
      h = HIGH[W.kind] ? HIGH[W.kind] * c : Math.max(c * 5, d * 0.45),
      x = S.inEye() ? cam.position.x : v.cx,
      y = S.inEye() ? cam.position.z : v.cy;
    W.u.box.value.set(d, h, d);
    W.u.o.value.set(x, S.hAt(x, y), y);
    // далеко — капли крупнее, иначе они тоньше точки экрана
    const K = KINDS[W.kind],
      z = W.kind === 'fog' ? 1 : Math.max(1, d / (c * 16));
    W.u.size.value.set(K[4] * c * z, K[3] * c * Math.sqrt(z));
  });
  // list: [{ x, y (высота), z, s — размер }]
  let sigF = '';
  function flames(list) {
    const sig = JSON.stringify(list.map(q => [q.x, q.y, q.z, q.s].map(Math.round)));
    if (sig === sigF) return;
    sigF = sig;
    drop(F);
    F = null;
    if (!list.length) return;
    const u = { t: { value: 3 } },
      mat = new T.ShaderMaterial({ uniforms: u, vertexShader: FV, fragmentShader: FF, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }); // prettier-ignore
    F = { mesh: inst(new Float32Array(list.flatMap(q => [q.x, q.y, q.z, q.s])), mat, 5), u, n: list.length };
    kick();
  }
  S.onEnd(() => {
    dead = true;
    clearTimeout(raf);
    document.removeEventListener('visibilitychange', kick);
    drop(W);
    drop(F);
    quad.dispose();
    blank.dispose();
    if (roofT) roofT.dispose();
  });
  return { weather, flames, state: () => ({ kind: W && W.kind, n: W && W.mesh.geometry.instanceCount, fires: F ? F.n : 0, run: !!raf }) };
}
const has = k => !!KINDS[k];
export { makeAir, has };
