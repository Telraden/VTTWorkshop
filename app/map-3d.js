import { reg } from './reg.js';
import { esc, toast } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { heightOf, heightArr, metersOf } from './map-3d-height.js';
import { areaD } from './mapmaker-geom.js';
import { Terrain } from './terrain.js';
// 3D-вид карты (решение автора 13.12.2026): картинка карты ложится на рельеф из сетки высот (map-3d-height.js),
// камера наклоняется, вращается и приближается. Метки (токены) и маршрут путешествия — поверх рельефа.
// Сначала только вид: без света по времени суток и теней. Библиотека three.js (MIT) лежит в vendor/three
// и загружается только при открытии окна, поэтому слабому компьютеру обычный вид ничего не стоит.
// Окно — только просмотр: правки остаются в обычном виде. Что показать, решает тот, кто открывает (map-3d-table.js:
// игроку — с туманом и без скрытых токенов, как на столе).
// VTT Workshop © Sardor Isakhodjaev
let THREE = null;
const three = async () => THREE || (THREE = await import('./vendor/three/three.module.js'));
const DEG = Math.PI / 180;
const PITCH = [12 * DEG, 89 * DEG];
let cur = null; // открытое окно: { o, close }

// картинка → готовая к отрисовке (Image ждет загрузки). Предел 75 с: у игрока картинку отдает ведущий, и связь
// может замолкнуть — тогда окно 3D открывается без текстуры, а не ждет вечно (аудит «с пристрастием», п. 2)
const IMG_WAIT = 75000;
function ready(src) {
  if (!src) return Promise.resolve(null);
  const lim = p => Promise.race([p, new Promise(r => setTimeout(() => r(null), IMG_WAIT))]);
  if (typeof src !== 'string') {
    if (!(src instanceof HTMLImageElement) || (src.complete && src.naturalWidth)) return Promise.resolve(src);
    return lim(
      new Promise(r => {
        src.addEventListener('load', () => r(src), { once: true });
        src.addEventListener('error', () => r(null), { once: true });
      })
    );
  }
  return lim(
    new Promise(r => {
      const im = new Image();
      im.onload = () => r(im);
      im.onerror = () => r(null);
      im.src = src;
    })
  );
}
// холст текстуры: карта, поверх — туман игрока (непрозрачный, как на столе у игрока)
function texCanvas(img, fog, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h)),
    c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w * k));
  c.height = Math.max(2, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#0d1418';
  g.fillRect(0, 0, c.width, c.height);
  if (img) g.drawImage(img, 0, 0, c.width, c.height);
  if (fog) g.drawImage(fog, 0, 0, c.width, c.height);
  return c;
}
// значок метки: кружок и имя на темной плашке
function markCanvas(name, col) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d'),
    f = '600 26px Roboto, "Segoe UI", sans-serif';
  g.font = f;
  const tw = Math.min(360, Math.ceil(g.measureText(name).width));
  c.width = tw + 64;
  c.height = 48;
  g.font = f;
  g.fillStyle = 'rgba(13, 20, 24, .82)';
  g.beginPath();
  g.roundRect(2, 4, c.width - 4, 40, 20);
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.arc(24, 24, 11, 0, 7);
  g.fill();
  g.fillStyle = '#eef6f9';
  g.textBaseline = 'middle';
  g.fillText(name, 44, 25, tw);
  return c;
}

// сетка высот рельефа → высоты в узлах плоскости gw × gh, растянутой ровно на W × H (узлы сетки идут через s и выходят за край)
function terNodes(g, W, H) {
  const a = new Float32Array(g.w * g.h);
  for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) a[j * g.w + i] = Terrain.hAt(g, (i * W) / (g.w - 1), (j * H) / (g.h - 1));
  return a;
}
// o: { title, img, w, h, hgt, ter: { g, pxu }, fog, marks: [{ x, y, z, name, pc }], routes: [[[x, y]…]], note }
async function open(o) {
  close();
  const ov = document.createElement('div');
  ov.className = 'm3d-o';
  ov.innerHTML = `<div class="m3d">
  <div class="m3d-h"><h2>3D: ${esc(o.title || 'карта')}</h2><span class="sp"></span>
    <div class="m3d-b" role="group" aria-label="Камера">
      <button type="button" class="btn ghost sm" data-m3="left" data-tip="Повернуть карту влево (стрелка влево)" aria-label="Повернуть карту влево (стрелка влево)">⟲</button>
      <button type="button" class="btn ghost sm" data-m3="right" data-tip="Повернуть карту вправо (стрелка вправо)" aria-label="Повернуть карту вправо (стрелка вправо)">⟳</button>
      <button type="button" class="btn ghost sm" data-m3="down">Наклон +</button>
      <button type="button" class="btn ghost sm" data-m3="up">Наклон −</button>
      <button type="button" class="btn ghost sm" data-m3="in" data-tip="Приблизить (+ или колесо мыши)" aria-label="Приблизить (+ или колесо мыши)">+</button>
      <button type="button" class="btn ghost sm" data-m3="out" data-tip="Отдалить (− или колесо мыши)" aria-label="Отдалить (− или колесо мыши)">−</button>
      <button type="button" class="btn ghost sm" data-m3="top">Сверху</button>
      <button type="button" class="btn ghost sm" data-m3="reset">Сбросить</button>
      <label class="m3d-ex">Рельеф <input type="range" min="0" max="3" step="0.1" value="1" data-m3ex data-nopct aria-label="Высота рельефа" aria-valuetext="×1"><output data-m3exv>×1</output></label>
    </div>
    <button type="button" class="btn sm" data-m3="close">Обычный вид</button>
  </div>
  <div class="m3d-c" tabindex="0" aria-label="Трехмерный вид карты: стрелки поворачивают и наклоняют, плюс и минус меняют масштаб"><p class="m3d-wait">Готовлю 3D-вид…</p></div>
  <p class="m3d-f small muted">Тяни мышью, чтобы повернуть и наклонить карту. Правой кнопкой или с Shift карта сдвигается, колесо меняет масштаб.${
    o.note ? ' ' + esc(o.note) : ''
  }</p>
</div>`;
  document.body.appendChild(ov);
  const box = ov.firstElementChild,
    holder = box.querySelector('.m3d-c');
  dlgOpen(ov, box);
  const st = { alive: true, raf: 0, dispose: [] };
  const fin = () => {
    if (!st.alive) return;
    st.alive = false;
    cancelAnimationFrame(st.raf);
    for (const f of st.dispose)
      try {
        f();
      } catch (e) {
        /* окно уже закрыто */
      }
    ov.remove();
    dlgClose(ov);
    if (cur && cur.o === ov) cur = null;
    if (o.onClose) o.onClose();
  };
  cur = { o: ov, close: fin };
  ov.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      fin();
    }
  });
  box.querySelector('[data-m3="close"]').addEventListener('click', fin);
  holder.focus({ preventScroll: true });
  let T;
  try {
    T = await three();
  } catch (e) {
    fin();
    return toast('3D-вид не загрузился: ' + (e.message || e), 'bad');
  }
  if (!st.alive) return;
  let R;
  try {
    R = new T.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 1.5, powerPreference: 'default' });
  } catch (e) {
    fin();
    return toast('3D-вид недоступен: видеокарта или драйвер не поддерживает WebGL. Карта осталась в обычном виде.', 'bad');
  }
  st.dispose.push(() => {
    R.dispose();
    R.forceContextLoss();
  });
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  R.setClearColor(0x0d1418, 1);
  const img = await ready(o.img);
  if (!st.alive) return;
  holder.innerHTML = '';
  holder.appendChild(R.domElement);
  R.domElement.className = 'm3d-cv';

  // ---------- сцена ----------
  const W = o.w || (img && img.naturalWidth) || 1000,
    H = o.h || (img && img.naturalHeight) || 1000,
    S = 1000 / Math.max(W, H), // карта — 1000 единиц по длинной стороне
    PW = W * S,
    PH = H * S,
    // рельеф сцены в настоящем масштабе (terrain.js): o.ter = { g — сетка высот в единицах сцены, pxu — px на единицу };
    // иначе — условная сетка 0…1 (map-3d-height.js)
    tg = o.ter && o.ter.g,
    hs = tg ? terNodes(tg, W, H) : heightArr(o.hgt),
    gw = tg ? tg.w : hs ? o.hgt.w : 2,
    gh = tg ? tg.h : hs ? o.hgt.h : 2,
    HMAX = tg ? o.ter.pxu * S : 80; // высота рельефа при «Рельеф ×1»: условная — 8% длинной стороны, сцены — как есть
  let ex = 1;
  const scene = new T.Scene();
  scene.fog = new T.Fog(0x0d1418, 1800, 4200);
  const geo = new T.PlaneGeometry(PW, PH, gw - 1, gh - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const lift = () => {
    if (!hs) return;
    // вершины PlaneGeometry идут строками сверху вниз, как и сетка высот
    for (let i = 0; i < pos.count; i++) pos.setY(i, hs[i] * HMAX * ex);
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };
  lift();
  const texC = texCanvas(img, o.fog, W, H, Math.min(4096, R.capabilities.maxTextureSize || 4096)),
    tex = new T.CanvasTexture(texC);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());
  const mat = new T.MeshLambertMaterial({ map: tex });
  const ground = new T.Mesh(geo, mat);
  scene.add(ground);
  // простой свет, чтобы склоны читались (тени и время суток — потом)
  scene.add(new T.HemisphereLight(0xeaf4ff, 0x2a3a44, 1.05));
  // низкое солнце с северо-запада: склоны к нему светлее, от него темнее
  const sun = new T.DirectionalLight(0xffffff, 2.1);
  sun.position.set(-800, 450, -350);
  scene.add(sun);
  st.dispose.push(() => {
    geo.dispose();
    mat.dispose();
    tex.dispose();
  });
  // высота рельефа в точке карты (координаты сцены стола или Картографа)
  const hAt = (x, y) => {
    if (!hs) return 0;
    const fx = Math.max(0, Math.min(gw - 1, (x / W) * (gw - 1))),
      fy = Math.max(0, Math.min(gh - 1, (y / H) * (gh - 1))),
      i = Math.floor(fx),
      j = Math.floor(fy),
      a = fx - i,
      b = fy - j,
      i2 = Math.min(gw - 1, i + 1),
      j2 = Math.min(gh - 1, j + 1),
      v = (hs[j * gw + i] * (1 - a) + hs[j * gw + i2] * a) * (1 - b) + (hs[j2 * gw + i] * (1 - a) + hs[j2 * gw + i2] * a) * b;
    return v * HMAX * ex;
  };
  const P3 = (x, y, up = 0) => new T.Vector3(x * S - PW / 2, hAt(x, y) + up, y * S - PH / 2);

  // ---------- метки и маршрут ----------
  const over = new T.Group();
  scene.add(over);
  const marks = (o.marks || []).filter(m => isFinite(m.x) && isFinite(m.y));
  const routes = (o.routes || []).filter(r => r && r.length > 1);
  function overlay() {
    for (const ch of [...over.children]) {
      over.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) {
        if (ch.material.map) ch.material.map.dispose();
        ch.material.dispose();
      }
    }
    for (const m of marks) {
      const col = m.pc ? '#3fd6c6' : '#7fb4ff',
        c = markCanvas(String(m.name || 'Метка').slice(0, 40), col),
        t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
      const hgt = 18,
        p = P3(m.x, m.y, 26 + (tg && m.z ? m.z * HMAX * ex : 0));
      sp.scale.set((hgt * c.width) / c.height, hgt, 1);
      sp.center.set(24 / c.width, 0);
      sp.position.copy(p);
      sp.renderOrder = 3;
      over.add(sp);
      // ножка от земли до значка
      const g = new T.BufferGeometry().setFromPoints([P3(m.x, m.y, 0), p]);
      over.add(new T.Line(g, new T.LineBasicMaterial({ color: col })));
    }
    for (const r of routes) {
      // точки маршрута по рельефу через каждые ~6 единиц, чтобы линия не уходила под холмы
      const pts = [];
      for (let i = 1; i < r.length; i++) {
        const [x1, y1] = r[i - 1],
          [x2, y2] = r[i],
          n = Math.max(1, Math.ceil((Math.hypot(x2 - x1, y2 - y1) * S) / 6));
        for (let k = i === 1 ? 0 : 1; k <= n; k++) pts.push(P3(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n, 2.5));
      }
      const path = new T.CurvePath();
      for (let i = 1; i < pts.length; i++) path.add(new T.LineCurve3(pts[i - 1], pts[i]));
      const tube = new T.Mesh(
        new T.TubeGeometry(path, Math.min(2000, pts.length * 2), 1.6, 5, false),
        new T.MeshBasicMaterial({ color: 0x5fd4e6 })
      );
      tube.renderOrder = 2;
      over.add(tube);
      for (const [x, y] of r.slice(1)) {
        const d = new T.Mesh(new T.SphereGeometry(3.2, 10, 8), new T.MeshBasicMaterial({ color: 0x5fd4e6 }));
        d.position.copy(P3(x, y, 2.5));
        over.add(d);
      }
    }
  }
  overlay();
  st.dispose.push(() => {
    marks.length = 0;
    routes.length = 0;
    overlay();
  });

  // ---------- камера ----------
  const cam = new T.PerspectiveCamera(45, 1, 1, 8000);
  const start = { yaw: 0, pitch: 55 * DEG, dist: Math.max(PW, PH) * 1.05, tx: 0, tz: 0 };
  const v = { ...start };
  const place = () => {
    v.pitch = Math.max(PITCH[0], Math.min(PITCH[1], v.pitch));
    v.dist = Math.max(60, Math.min(Math.max(PW, PH) * 2.6, v.dist));
    v.tx = Math.max(-PW / 2, Math.min(PW / 2, v.tx));
    v.tz = Math.max(-PH / 2, Math.min(PH / 2, v.tz));
    const cp = Math.cos(v.pitch);
    cam.position.set(v.tx + Math.sin(v.yaw) * cp * v.dist, Math.sin(v.pitch) * v.dist, v.tz + Math.cos(v.yaw) * cp * v.dist);
    // у вида почти сверху «верх» камеры — север карты (с учетом поворота), иначе lookAt вырождается
    if (v.pitch > 88 * DEG) cam.up.set(-Math.sin(v.yaw), 0, -Math.cos(v.yaw));
    else cam.up.set(0, 1, 0);
    cam.lookAt(v.tx, 0, v.tz);
    ask();
  };
  function frame() {
    st.raf = 0;
    if (!st.alive) return;
    R.render(scene, cam);
  }
  // отрисовка только по изменению: в покое окно не тратит видеокарту
  function ask() {
    if (!st.raf && st.alive) st.raf = requestAnimationFrame(frame);
  }
  const fit = () => {
    const w = holder.clientWidth || 800,
      h = holder.clientHeight || 500;
    R.setSize(w, h, false);
    R.domElement.style.width = w + 'px';
    R.domElement.style.height = h + 'px';
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    ask();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(holder);
  st.dispose.push(() => ro.disconnect());
  fit();
  // начальное удаление: карта целиком по ширине окна (на узком экране камера дальше)
  start.dist = v.dist = Math.max(PW, PH) * Math.max(1.05, 1.25 / Math.max(0.3, cam.aspect));
  place();

  // ---------- управление ----------
  const cv = R.domElement;
  let drag = null;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey || e.button === 1 };
    cv.setPointerCapture(e.pointerId);
    holder.focus({ preventScroll: true });
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.pan) {
      // сдвиг по земле: в осях камеры, на расстояние, пропорциональное удалению
      const k = (v.dist / (holder.clientHeight || 500)) * 1.1,
        s = Math.sin(v.yaw),
        c = Math.cos(v.yaw);
      v.tx -= (dx * c + dy * s) * k;
      v.tz -= (-dx * s + dy * c) * k;
    } else {
      v.yaw -= dx * 0.006;
      v.pitch += dy * 0.005;
    }
    place();
  });
  const up = () => (drag = null);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      v.dist *= Math.pow(1.0015, e.deltaY);
      place();
    },
    { passive: false }
  );
  const act = {
    left: () => (v.yaw += 15 * DEG),
    right: () => (v.yaw -= 15 * DEG),
    up: () => (v.pitch += 8 * DEG),
    down: () => (v.pitch -= 8 * DEG),
    in: () => (v.dist /= 1.25),
    out: () => (v.dist *= 1.25),
    top: () => Object.assign(v, { yaw: 0, pitch: PITCH[1] }),
    reset: () => Object.assign(v, start),
  };
  box.querySelector('.m3d-b').addEventListener('click', e => {
    const b = e.target.closest('[data-m3]');
    if (!b || !act[b.dataset.m3]) return;
    act[b.dataset.m3]();
    place();
  });
  holder.addEventListener('keydown', e => {
    const k = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
      '+': 'in',
      '=': 'in',
      '-': 'out',
      Home: 'reset',
    }[e.key];
    if (!k) return;
    e.preventDefault();
    act[k]();
    place();
  });
  const exIn = box.querySelector('[data-m3ex]');
  if (!hs) {
    exIn.disabled = true;
    exIn.closest('label').title = 'У этой карты нет рельефа: подними горы, холмы или уровни в Картографе';
  }
  exIn.addEventListener('input', () => {
    ex = Number(exIn.value) || 0;
    const t = '×' + String(ex).replace('.', ',');
    exIn.setAttribute('aria-valuetext', t);
    box.querySelector('[data-m3exv]').textContent = t;
    lift();
    overlay();
    ask();
  });
  cur.dbg = { v, place, scene, cam, R, hs, marks: () => marks.length, routes: () => routes.length };
  return cur;
}
function close() {
  if (cur) cur.close();
}
const isOpen = () => !!(cur && cur.o.isConnected);

// 3D из карты Картографа (ведущий, окно редактора): картинка — с отметками ведущего, рельеф — из областей карты
async function fromMap(M, png) {
  if (!M) return;
  let img = null;
  try {
    img = await png(Math.min(1, 4096 / Math.max(M.w, M.h)));
  } catch (e) {
    return toast('Не удалось собрать картинку карты: ' + (e.message || e), 'bad');
  }
  const hgt = heightOf(M, areaD);
  // рельеф у сцены включен (флажок карты): настоящий масштаб — клетка стола 1,5 м, уровень — M.lvM метров
  let ter = null;
  if (M.ter3d) {
    const f = metersOf(M, areaD, M.lvM),
      pseudo = { w: M.w, h: M.h, grid: { size: M.cell } };
    ter = { g: f ? Terrain.fromFn(pseudo, f) : Terrain.blank(pseudo), pxu: M.cell / 1.5 };
  }
  return open({
    title: M.name,
    img,
    w: M.w,
    h: M.h,
    hgt,
    ter,
    note:
      hgt || (ter && !ter.g.flat)
        ? ''
        : 'Рельефа на этой карте нет: добавь области «Горы», «Холмы» или «Вода», и они поднимутся или опустятся.',
  });
}

const Map3D = { open, close, isOpen, fromMap, _cur: () => cur };
reg({ Map3D: () => Map3D });
export { Map3D };
