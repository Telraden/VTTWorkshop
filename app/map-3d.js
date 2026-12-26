// 3D-сцена карты: общий движок стола (map-3d-table.js) и Картографа (mapmaker-3d.js). Работает прямо на месте обычного
// вида, а не отдельным окном (решение автора 23.12.2026: «чтобы полноценно работало, смену режима в том же редакторе карт»).
// Единицы — точки карты (x — вправо, z — вниз по карте, y — вверх). Земля — две сетки: картинка карты (свет и тени) и
// поверх нее прозрачный слой разметки (сетка, туман, линейка), который рисует тот, кто открыл сцену.
// Камера идет за обычным видом look({ cx, cy, s }): точка карты в середине экрана и масштаб; свои у нее только поворот и наклон.
// Тела (стены, дома, деревья) — map-3d-solid.js, фигурки токенов — map-3d-tok.js. three.js (MIT, vendor/three) грузится
// только при первом включении 3D: слабому компьютеру обычный вид ничего не стоит.
// VTT Workshop © Sardor Isakhodjaev
let THREE = null;
const three = async () => THREE || (THREE = await import('./vendor/three/three.module.js'));
const DEG = Math.PI / 180,
  FOV = 34,
  PITCH = [24 * DEG, 88 * DEG];
// отрисовка процессором: без теней и с мелкой картинкой
let slow = false; // видеокарта не успевает (до закрытия приложения): без теней, облегченные модели
const SOFT = /swiftshader|llvmpipe|software|basic render/i;

async function makeStage(holder, o = {}) {
  const T = await three();
  let R;
  try {
    R = new T.WebGLRenderer({ antialias: true, powerPreference: 'default' });
  } catch (e) {
    throw new Error('видеокарта или драйвер не поддерживает WebGL');
  }
  const gl = R.getContext(),
    inf = gl.getExtension('WEBGL_debug_renderer_info'),
    soft = SOFT.test(String((inf && gl.getParameter(inf.UNMASKED_RENDERER_WEBGL)) || '')),
    maxT = R.capabilities.maxTextureSize || 4096,
    el = R.domElement;
  el.className = 'm3d-cv';
  el.dataset.mkeep = '1';
  holder.insertBefore(el, o.before || null);
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, soft || slow ? 1 : 1.5));
  R.setClearColor(0x070c10, 1);
  R.shadowMap.enabled = !soft;
  R.shadowMap.type = T.PCFShadowMap;
  R.shadowMap.autoUpdate = false;
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(FOV, 1, 1, 50000),
    hooks = [],
    weakL = [],
    trash = [];
  // свет подобран так, что ровная земля выходит того же цвета, что и картинка в обычном виде
  scene.add(new T.HemisphereLight(0xf2f7ff, 0x8a98a4, 1.75));
  const sun = new T.DirectionalLight(0xffffff, 2.1);
  sun.castShadow = !soft && !slow;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 2;
  scene.add(sun, sun.target);

  // ---------- земля ----------
  const G = { w: 1000, h: 1000, a: null, nw: 2, nh: 2, lo: 0, hi: 0 };
  const texOf = c => {
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy());
    return t;
  };
  const matB = new T.MeshLambertMaterial({ color: 0xffffff }),
    // слой разметки — сразу цвета холста, без пересчета: так холст копируется в текстуру внутри видеокарты (1 мс, а не 30)
    matO = new T.ShaderMaterial({
      uniforms: { map: { value: null } },
      vertexShader:
        'varying vec2 u; void main() { u = vec2(uv.x, 1.0 - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 u; void main() { gl_FragColor = texture2D(map, u); }',
      transparent: true,
      premultipliedAlpha: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    matS = new T.MeshLambertMaterial({ color: 0x24323b, side: T.DoubleSide }),
    base = new T.Mesh(new T.BufferGeometry(), matB),
    mark = new T.Mesh(base.geometry, matO),
    edge = new T.Mesh(new T.BufferGeometry(), matS);
  base.receiveShadow = true;
  mark.renderOrder = 1;
  scene.add(base, mark, edge);
  let oT = null; // текстура слоя разметки
  const oc = document.createElement('canvas'),
    octx = oc.getContext('2d');
  // высота земли в точке карты (точки карты); за краем — как у края
  function hAt(x, y) {
    if (!G.a) return 0;
    const fx = Math.max(0, Math.min(G.nw - 1, (x / G.w) * (G.nw - 1))),
      fy = Math.max(0, Math.min(G.nh - 1, (y / G.h) * (G.nh - 1))),
      i = Math.min(G.nw - 2, Math.floor(fx)),
      j = Math.min(G.nh - 2, Math.floor(fy)),
      a = fx - i,
      b = fy - j,
      k = j * G.nw + i,
      A = G.a;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + G.nw] * (1 - a) + A[k + G.nw + 1] * a) * b;
  }
  // земля w × h; f(x, y) — высота в точках карты или null (ровно)
  // солнце: без часа — с северо-запада, как тени на картах; с часом (улица, время кампании) — с востока через юг на запад.
  // Тень накрывает всю карту. Ночью светит луна с прежнего места
  let hour = null;
  function light() {
    const w = G.w,
      h = G.h,
      r = Math.hypot(w, h) / 2 + G.hi - G.lo,
      sc = sun.shadow.camera,
      a = hour != null && hour > 5 && hour < 20 ? (Math.PI * (hour - 5)) / 15 : null,
      d = a == null ? [-0.75, 1.3, -0.6] : [Math.cos(a) * 1.3, 0.5 + Math.sin(a) * 0.9, 0.55];
    sun.position.set(w / 2 + r * d[0], r * d[1], h / 2 + r * d[2]);
    sun.target.position.set(w / 2, 0, h / 2);
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 4 });
    sc.updateProjectionMatrix();
  }
  // v — час 0…24 или пусто
  function sunAt(v) {
    if (v === hour) return;
    hour = v;
    light();
    shadow();
  }
  function ground(w, h, f) {
    const resized = G.w !== w || G.h !== h;
    Object.assign(G, { w, h, a: null, nw: 2, nh: 2, lo: 0, hi: 0 });
    if (f) {
      const n = soft ? 120 : 220,
        k = n / Math.max(w, h);
      G.nw = Math.max(8, Math.round(w * k));
      G.nh = Math.max(8, Math.round(h * k));
      const a = new Float32Array(G.nw * G.nh);
      for (let j = 0; j < G.nh; j++)
        for (let i = 0; i < G.nw; i++) {
          const v = f((i * w) / (G.nw - 1), (j * h) / (G.nh - 1)) || 0;
          a[j * G.nw + i] = v;
          if (v < G.lo) G.lo = v;
          if (v > G.hi) G.hi = v;
        }
      if (G.hi - G.lo > 0.5) G.a = a;
      else Object.assign(G, { nw: 2, nh: 2, lo: 0, hi: 0 });
    }
    const g = new T.PlaneGeometry(w, h, G.nw - 1, G.nh - 1);
    g.rotateX(-Math.PI / 2);
    g.translate(w / 2, 0, h / 2);
    const p = g.attributes.position;
    if (G.a) for (let i = 0; i < p.count; i++) p.setY(i, G.a[i]);
    g.computeVertexNormals();
    base.geometry.dispose();
    base.geometry = mark.geometry = g;
    // борт: карта лежит плитой, края рельефа закрыты
    const floor = G.lo - Math.max(w, h) * 0.012,
      rim = [];
    for (let i = 0; i < G.nw; i++) rim.push(i);
    for (let j = 1; j < G.nh; j++) rim.push(j * G.nw + G.nw - 1);
    for (let i = G.nw - 2; i >= 0; i--) rim.push((G.nh - 1) * G.nw + i);
    for (let j = G.nh - 2; j >= 0; j--) rim.push(j * G.nw);
    const v = [],
      ix = [];
    rim.forEach((q, i) => {
      v.push(p.getX(q), p.getY(q), p.getZ(q), p.getX(q), floor, p.getZ(q));
      if (i) ix.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
    });
    const e = new T.BufferGeometry();
    e.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    e.setIndex(ix);
    e.computeVertexNormals();
    edge.geometry.dispose();
    edge.geometry = e;
    light();
    if (resized || !oT) {
      const k = Math.min(3, (soft ? 1024 : 2048) / Math.max(w, h));
      oc.width = Math.max(2, Math.round(w * k));
      oc.height = Math.max(2, Math.round(h * k));
      if (oT) oT.dispose();
      oT = new T.CanvasTexture(oc);
      Object.assign(oT, { flipY: false, premultiplyAlpha: true, generateMipmaps: false, minFilter: T.LinearFilter });
      oT.anisotropy = R.capabilities.getMaxAnisotropy();
      matO.uniforms.map.value = oT;
    }
    shadow();
  }
  // картинка земли: картинка или холст; fix(ctx, k) — поправить ее до отрисовки (k — точек холста на точку карты)
  function picture(img, bg, fix) {
    const big = Math.max(G.w, G.h),
      src = img ? Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height) : 64,
      k = Math.min(src, soft ? 2048 : 6144, maxT) / big,
      c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(G.w * k));
    c.height = Math.max(2, Math.round(G.h * k));
    const g = c.getContext('2d');
    g.fillStyle = bg || '#0d1418';
    g.fillRect(0, 0, c.width, c.height);
    if (img) g.drawImage(img, 0, 0, c.width, c.height);
    if (img && fix) fix(g, k);
    if (matB.map) matB.map.dispose();
    matB.map = texOf(c);
    matB.needsUpdate = true;
    ask();
  }
  // слой разметки: рисует хозяин на холсте over.c (k — точек холста на точку карты), потом marked()
  const over = {
    c: octx,
    get k() {
      return oc.width / G.w;
    },
  };
  function marked() {
    if (oT) oT.needsUpdate = true;
    ask();
  }

  // ---------- камера ----------
  const v = { cx: 500, cy: 500, s: 1, yaw: o.yaw || 0, pitch: Math.max(PITCH[0], Math.min(PITCH[1], o.pitch || 52 * DEG)) };
  let W = 1,
    H = 1,
    raf = 0,
    dead = false;
  function place() {
    v.pitch = Math.max(PITCH[0], Math.min(PITCH[1], v.pitch));
    const d = H / (2 * v.s * Math.tan((FOV * DEG) / 2)),
      cp = Math.cos(v.pitch),
      ty = hAt(v.cx, v.cy);
    cam.position.set(v.cx + Math.sin(v.yaw) * cp * d, ty + Math.sin(v.pitch) * d, v.cy + Math.cos(v.yaw) * cp * d);
    // камера не уходит под холм
    const min = hAt(cam.position.x, cam.position.z) + d * 0.04;
    if (cam.position.y < min) cam.position.y = min;
    cam.near = Math.max(0.5, d / 60);
    cam.far = d + Math.hypot(G.w, G.h) * 2.5 + 1000;
    cam.lookAt(v.cx, ty, v.cy);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  function look(q) {
    if (q.cx === v.cx && q.cy === v.cy && q.s === v.s && !v.dirty) return;
    Object.assign(v, q, { dirty: false });
    place();
    ask();
  }
  const turn = (dy, dp) => {
    v.yaw = Math.atan2(Math.sin(v.yaw + dy), Math.cos(v.yaw + dy));
    v.pitch += dp;
    place();
    ask();
  };
  function fit() {
    W = el.clientWidth || 800;
    H = el.clientHeight || 500;
    R.setSize(W, H, false);
    cam.aspect = W / H;
    place();
    ask();
  }
  function frame() {
    raf = 0;
    if (dead) return;
    for (const f of hooks) f(v, cam);
    R.render(scene, cam);
    pace();
  }
  // кадр — только по просьбе: в покое видеокарта не занята
  function ask() {
    if (raf || dead) return;
    askT = performance.now();
    raf = requestAnimationFrame(frame);
  }
  // кадр ждет видеокарту: половина из 24 последних дольше 60 мс от просьбы — вид упрощается сам, один раз
  let askT = 0,
    lags = [];
  function pace() {
    if (soft || slow || document.hidden) return;
    lags.push(performance.now() - askT);
    if (lags.length < 24) return;
    const mid = lags.sort((a, b) => a - b)[12];
    lags = [];
    if (mid > 60) weaken();
  }
  function weaken() {
    slow = S.weak = true;
    sun.castShadow = false;
    R.setPixelRatio(1);
    fit();
    for (const f of weakL) f();
  }
  function shadow() {
    R.shadowMap.needsUpdate = true;
    ask();
  }

  // ---------- луч мыши ----------
  const rc = new T.Raycaster();
  function ray(e) {
    const r = el.getBoundingClientRect();
    rc.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam);
    return rc;
  }
  // точка луча на высоте y; у горизонта — далеко, но не в бесконечности
  function onPlane(e, y) {
    const { origin: a, direction: d } = ray(e).ray,
      far = Math.max(G.w, G.h) * 4;
    let t = d.y < -1e-4 ? (y - a.y) / d.y : far;
    if (t < 0 || t > far) t = far;
    return [a.x + d.x * t, a.z + d.z * t, y];
  }
  // точка луча на земле с учетом рельефа: [x, y, высота]
  function onGround(e) {
    if (!G.a) return onPlane(e, 0);
    const { origin: a, direction: d } = ray(e).ray;
    if (d.y >= -1e-4) return onPlane(e, 0);
    const at = t => a.y + d.y * t - hAt(a.x + d.x * t, a.z + d.z * t),
      t0 = Math.max(0, (G.hi + 1 - a.y) / d.y),
      t1 = (G.lo - 1 - a.y) / d.y,
      n = Math.max(2, Math.min(600, Math.ceil(((t1 - t0) * Math.hypot(d.x, d.z)) / (G.w / G.nw / 2))));
    let p = t0;
    for (let i = 1; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n;
      if (at(t) <= 0) {
        let lo = p,
          hi = t;
        for (let k = 0; k < 14; k++) {
          const m = (lo + hi) / 2;
          if (at(m) > 0) lo = m;
          else hi = m;
        }
        const x = a.x + d.x * hi,
          y = a.z + d.z * hi;
        return [x, y, hAt(x, y)];
      }
      p = t;
    }
    return onPlane(e, G.lo);
  }
  // точка карты (up — над землей) → точка экрана внутри холста; null — позади камеры
  const V3 = new T.Vector3();
  function project(x, y, up = 0) {
    V3.set(x, hAt(x, y) + up, y).project(cam);
    return V3.z > 1 ? null : [((V3.x + 1) / 2) * W, ((1 - V3.y) / 2) * H];
  }

  const ro = new ResizeObserver(fit);
  ro.observe(el);
  fit();
  const S = {
    T,
    R,
    el,
    soft,
    weak: slow, // облегченный вид
    weaken,
    onWeak: f => weakL.push(f),
    scene,
    cam,
    sun,
    sunAt,
    G,
    v,
    over,
    hAt,
    ground,
    picture,
    marked,
    look,
    turn,
    ray,
    onPlane,
    onGround,
    project,
    texOf,
    ask,
    shadow,
    frame,
    onFrame: f => hooks.push(f),
    onEnd: f => trash.push(f),
    end() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const f of trash) f();
      for (const m of [base, edge]) m.geometry.dispose();
      if (matB.map) matB.map.dispose();
      if (oT) oT.dispose();
      for (const m of [matB, matO, matS]) m.dispose();
      R.dispose();
      R.forceContextLoss();
      el.remove();
    },
  };
  return S;
}

// ---------- кнопки камеры: одни у стола и у Картографа ----------
const BTN = [
  ['left', 'Повернуть влево', '⟲'],
  ['right', 'Повернуть вправо', '⟳'],
  ['down', 'Наклонить ниже', '∠'],
  ['top', 'Вид сверху и обратно', '▦'],
];
const barHtml = low =>
  `<div class="m3d-b" role="group" aria-label="Камера 3D">${BTN.map(
    ([k, n, s]) => `<button type="button" class="tb-ib" data-m3="${k}" data-tip="${n}" aria-label="${n}">${s}</button>`
  ).join(
    ''
  )}<button type="button" class="tb-ib" data-m3="walls" aria-pressed="${!!low}" data-tip="Низкие стены: видно, что за ними">Низкие стены</button></div>`;
let was = 52 * DEG; // наклон до «Вида сверху»
function barAct(st, k) {
  if (k === 'left' || k === 'right') st.turn((k === 'left' ? 1 : -1) * 30 * DEG, 0);
  if (k === 'down') st.turn(0, st.v.pitch - 12 * DEG < PITCH[0] ? 62 * DEG - st.v.pitch : -12 * DEG);
  if (k === 'top') {
    const up = st.v.pitch > 80 * DEG;
    if (!up) was = st.v.pitch;
    st.turn(up ? 0 : -st.v.yaw, (up ? was : PITCH[1]) - st.v.pitch);
  }
}
// что помнится на этом компьютере: поворот, наклон, низкие стены
const KEY = 'vtt:3d';
const memo = () => {
  try {
    return { low: true, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch (e) {
    return { low: true };
  }
};
const memoSet = p => localStorage.setItem(KEY, JSON.stringify({ ...memo(), ...p }));

export { makeStage, barHtml, barAct, memo, memoSet };
