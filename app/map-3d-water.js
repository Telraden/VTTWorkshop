import { ptsOf, sample, sampleB, hdOf, areaD } from './mapmaker-geom.js';
import { AREAS, LINES } from './mapmaker-data.js';
import { raised } from './map-3d-kinds.js';
// 3D: живая вода (по мотивам 3D Canvas, решение автора 26.12.2026, код свой). Где на карте вода, знает Картограф: области «Вода» и
// «Море», реки. Маска воды — небольшая картинка в сцене (sc.wat), ее получают и игроки. Поверх картинки земли идет рябь: блики
// и пена у берега. Цвет воды остается от карты, туман и рисунки лежат выше. VTT Workshop © Sardor Isakhodjaev
const SIZE = 640;
// маска воды карты Картографа: холст (белое — вода) или null; суша, пол и настил поверх воды ее закрывают
function waterOf(m) {
  if (!m || !m.w || !m.h) return null;
  const k = SIZE / Math.max(m.w, m.h),
    c = document.createElement('canvas'),
    g = c.getContext('2d', { willReadFrequently: true }),
    sea = m.kind === 'world' || m.kind === 'region';
  c.width = Math.max(8, Math.round(m.w * k));
  c.height = Math.max(8, Math.round(m.h * k));
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  let any = sea;
  if (sea) g.fillRect(0, 0, m.w, m.h);
  const wet = on => (g.globalCompositeOperation = on ? 'source-over' : 'destination-out'),
    half = (m.cell || 50) / 2;
  for (const L of m.layers || []) {
    if (L.visible === false) continue;
    if (any) {
      wet(false);
      for (const key of new Set([...Object.keys(L.mat || {}), ...(Array.isArray(L.cells) ? L.cells : Object.keys(L.cells || {}))])) {
        const [i, j] = String(key).split(',').map(Number);
        if (Number.isFinite(i) && Number.isFinite(j)) g.fillRect(i * half, j * half, half, half);
      }
    }
    for (const it of L.items || []) {
      const A = it.t === 'area' && AREAS[it.kind],
        line = it.t === 'line' && LINES[it.kind];
      if (A && it.pts && it.pts.length > 2) {
        if (!A.water && !any) continue;
        any = any || !!A.water;
        wet(!!A.water);
        g.fill(new Path2D(areaD(it)), it.rings ? 'evenodd' : 'nonzero');
      } else if (line && line.taper && it.pts && it.pts.length > 1) {
        const P = hdOf(it) ? sampleB(it.pts, 8, !!it.closed, hdOf(it)) : sample(ptsOf(it), 8),
          w = Number(it.w) || (line.w * (m.cell || 50)) / 50;
        any = true;
        wet(true);
        for (let i = 1; i < P.length; i++) {
          g.lineWidth = w * (it.closed ? 1 : 0.25 + (0.75 * i) / P.length);
          g.beginPath();
          g.moveTo(...P[i - 1]);
          g.lineTo(...P[i]);
          g.stroke();
        }
      } else if (any && it.t === 'asset' && !raised(it)) {
        // мост, плот, причал — картинкой на земле: под ними ряби нет
        const a = Number(it.ar) || 1,
          w = (a >= 1 ? it.size : it.size * a) * 0.9,
          h = (a >= 1 ? it.size / a : it.size) * 0.9;
        wet(false);
        g.save();
        g.translate(it.x, it.y);
        g.rotate(((Number(it.rot) || 0) * Math.PI) / 180);
        g.fillRect(-w / 2, -h / 2, w, h);
        g.restore();
      }
    }
  }
  if (!any) return null;
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
  return n > 20 ? c : null;
}
// то же строкой для сцены стола; сбой не мешает отправке карты на стол
function waterUrl(m) {
  try {
    const c = waterOf(m);
    return c ? c.toDataURL('image/png') : null;
  } catch (e) {
    console.warn('map-3d-water', e);
    return null;
  }
}

const VERT =
  'varying vec2 q, u; uniform vec2 size; void main() { q = position.xz; u = q / size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FRAG = `uniform sampler2D map; uniform float t, cell; uniform vec2 px; varying vec2 q, u;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float w(vec2 v) { return texture2D(map, v).a; }
void main() { float m = w(u); if (m < 0.3) discard;
vec2 p = q / cell;
float a = n(p * 1.5 + vec2(t * 0.22, t * 0.13)), b = n(p * 1.9 - vec2(t * 0.17, t * 0.24) + a * 0.8),
 r = pow(1.0 - abs(a + b - 1.0), 18.0), far = smoothstep(0.0, 0.35, 1.0 - fwidth(p.x + p.y));
float s = 0.0; for (int i = 0; i < 8; i++) { float g = float(i) * 0.7854; s += w(u + vec2(cos(g), sin(g)) * px); }
float shore = 1.0 - s / 8.0, foam = smoothstep(0.35, 0.9, shore * 1.9 + 0.35 * sin(t * 0.9 + a * 9.0) * step(0.02, shore) + (b - 0.5) * 0.5) * step(0.02, shore);
float dark = n(p * 0.45 + vec2(-t * 0.05, t * 0.04));
vec3 c = mix(vec3(0.02, 0.12, 0.2), vec3(0.72, 0.93, 1.0), clamp(r * far + foam, 0.0, 1.0));
gl_FragColor = vec4(c, m * clamp(0.22 * dark * (1.0 - r) + r * 0.26 * far + foam * 0.3, 0.0, 0.6));
#include <colorspace_fragment>
}`;
// still() — «Без анимаций»: вода есть, но стоит
function makeWater(S, still) {
  const T = S.T;
  let mesh = null,
    U = null,
    raf = 0,
    dead = false,
    key = '';
  function drop() {
    if (!mesh) return;
    S.scene.remove(mesh);
    mesh.material.dispose();
    U.map.value.dispose();
    mesh = U = null;
  }
  function tick() {
    raf = 0;
    if (dead || !mesh || document.hidden || !S.el.isConnected) return;
    U.t.value = (performance.now() / 1000) % 4000;
    S.ask();
    if (!still()) raf = setTimeout(tick, S.soft || S.weak ? 160 : 40);
  }
  const kick = () => raf || tick();
  document.addEventListener('visibilitychange', kick);
  // img — маска (картинка или холст) или null; k — подпись маски; cell — клетка
  function set(img, k, cell) {
    if (key !== k || !img !== !mesh) {
      key = k;
      drop();
      if (img) {
        const c = document.createElement('canvas'),
          g = c.getContext('2d');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        g.filter = 'blur(1.5px)';
        g.drawImage(img, 0, 0, c.width, c.height);
        const t = new T.CanvasTexture(c);
        Object.assign(t, { flipY: false, generateMipmaps: false, minFilter: T.LinearFilter });
        U = {
          map: { value: t },
          t: { value: 5 },
          cell: { value: cell },
          size: { value: new T.Vector2(S.G.w, S.G.h) },
          px: { value: new T.Vector2((cell * 0.28) / S.G.w, (cell * 0.28) / S.G.h) },
        };
        mesh = new T.Mesh(
          S.land(),
          new T.ShaderMaterial({
            uniforms: U,
            vertexShader: VERT,
            fragmentShader: FRAG,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          })
        );
        mesh.renderOrder = 0.5;
        S.scene.add(mesh);
        kick();
      }
    }
    if (!mesh) return;
    // земля построена заново — рябь ложится на новую
    mesh.geometry = S.land();
    kick();
  }
  S.onEnd(() => {
    dead = true;
    clearTimeout(raf);
    document.removeEventListener('visibilitychange', kick);
    drop();
  });
  return { set, on: () => !!mesh, run: () => !!raf };
}
export { makeWater, waterOf, waterUrl };
