import { three } from './map-3d.js';
import { load, geometry, materials } from './map-3d-models.js';
import { figKey } from './fig-src.js';
// Живая фигурка поверх своей картинки (fig-pic.js). Один холст на приложение, поверх картинки и мимо щелчков: события
// получает сама картинка, поэтому щелчок по портрету работает как раньше, а протяжка щелчком не считается.
// Ракурс — как у картинки (tools/blender/kit.py, thumbs), поэтому подмена не видна. VTT Workshop © Sardor Isakhodjaev
const V0 = [2, 1.4, 5],
  geos = new Map(),
  calm = matchMedia('(prefers-reduced-motion: reduce)');
let G = null, // { T, R, cv, scene, cam, body }
  A = null; // { im, key, yaw, tilt, drag, moved, over, out }

async function stage() {
  if (G) return G;
  const T = await three(),
    cv = document.createElement('canvas');
  cv.className = 'fig3-cv';
  cv.setAttribute('aria-hidden', 'true');
  const R = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true }),
    scene = new T.Scene(),
    sun = new T.DirectionalLight(0xffffff, 3),
    body = new T.Mesh(new T.BufferGeometry(), materials(T));
  sun.position.set(3, 6, 5);
  scene.add(new T.HemisphereLight(0xdfe9f5, 0x8a939c, 2), sun, body);
  return (G = { T, R, cv, scene, body, cam: new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30) });
}
// картинка ничем не прикрыта: иначе холст лег бы поверх шапки или окна
function open(im) {
  const r = im.getBoundingClientRect();
  return [0.1, 0.9].every(x => [0.1, 0.9].every(y => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === im));
}
function free() {
  if (!A) return;
  A.im.classList.remove('fig3-on');
  A = null;
  G.cv.remove();
}
function frame() {
  if (!A) return;
  const { im } = A,
    r = im.getBoundingClientRect();
  if (!im.isConnected || figKey(im.getAttribute('src')) !== A.key || !r.width || (!A.drag && !open(im))) return free();
  if (A.out) {
    const k = calm.matches ? 0 : 0.78;
    A.yaw *= k;
    A.tilt *= k;
    if (Math.abs(A.yaw) + Math.abs(A.tilt) < 0.01) return free();
  }
  const { R, cv, cam, body, scene } = G,
    m = Math.min(r.width, r.height),
    d = Math.min(devicePixelRatio || 1, 2);
  if (R.getPixelRatio() !== d) R.setPixelRatio(d);
  if (cv.clientWidth !== Math.round(r.width) || cv.clientHeight !== Math.round(r.height))
    R.setSize(Math.round(r.width), Math.round(r.height));
  Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px' });
  const h = A.size / 2 / m;
  Object.assign(cam, { left: -r.width * h, right: r.width * h, top: r.height * h, bottom: -r.height * h });
  cam.updateProjectionMatrix();
  const L = Math.hypot(...V0),
    p = Math.asin(V0[1] / L) + A.tilt,
    a = Math.atan2(V0[0], V0[2]);
  cam.position.set(A.mid.x + Math.sin(a) * Math.cos(p) * L, A.mid.y + Math.sin(p) * L, Math.cos(a) * Math.cos(p) * L);
  cam.lookAt(A.mid.x, A.mid.y, 0);
  body.rotation.y = A.yaw;
  R.render(scene, cam);
  im.classList.add('fig3-on');
  requestAnimationFrame(frame);
}
async function take(im, e) {
  if (A && A.im === im) {
    A.out = false;
    if (e.type === 'pointerdown') grab(e);
    return;
  }
  const key = figKey(im.getAttribute('src'));
  im._fig3 = true; // палец мог отпустить картинку, пока набор читался
  const off = () => (im._fig3 = false);
  addEventListener('pointerup', off, { once: true });
  const [, set] = await Promise.all([stage(), load('figures')]);
  removeEventListener('pointerup', off);
  if (!set[key] || !im.isConnected || !(im.matches(':hover') || im._fig3)) return;
  free();
  if (!geos.has(key)) {
    const g = geometry(G.T, set[key]);
    g.computeBoundingBox();
    geos.set(key, g);
  }
  G.body.geometry = geos.get(key);
  const b = G.body.geometry.boundingBox;
  A = { im, key, yaw: 0, tilt: 0, size: Math.max(b.max.y - b.min.y, b.max.x - b.min.x, 0.5) * 1.14, mid: { x: (b.max.x + b.min.x) / 2, y: (b.max.y + b.min.y) / 2 } }; // prettier-ignore
  document.body.appendChild(G.cv);
  if (e.type === 'pointerdown' && im._fig3) grab(e);
  frame();
}
const grab = e => Object.assign(A, { drag: { id: e.pointerId, x: e.clientX, y: e.clientY }, moved: 0, out: false });
addEventListener('pointermove', e => {
  if (!A) return;
  const q = A.drag;
  if (!q) {
    if (e.target !== A.im) A.out = true;
    return;
  }
  if (e.pointerId !== q.id) return;
  const dx = e.clientX - q.x,
    dy = e.clientY - q.y;
  A.moved += Math.abs(dx) + Math.abs(dy);
  A.yaw += dx * 0.012;
  A.tilt = Math.max(-0.5, Math.min(0.9, A.tilt + dy * 0.006));
  Object.assign(q, { x: e.clientX, y: e.clientY });
});
function drop(e) {
  if (!A || !A.drag || e.pointerId !== A.drag.id) return;
  A.drag = null;
  if (A.moved > 5) addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, true), 60);
  // полный оборот назад не раскручивается
  A.yaw = Math.atan2(Math.sin(A.yaw), Math.cos(A.yaw));
  if (e.pointerType !== 'mouse' || e.target !== A.im) A.out = true;
}
const stop = e => (e.stopPropagation(), e.preventDefault());
addEventListener('pointerup', drop);
addEventListener('pointercancel', drop);
document.documentElement.addEventListener('pointerleave', () => A && !A.drag && (A.out = true));
const FigView = { take, state: () => A && { yaw: A.yaw, tilt: A.tilt, key: A.key } };
export { FigView };
