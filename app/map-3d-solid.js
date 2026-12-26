// 3D карты: тела — стены, двери, окна и поднятые предметы (часть map-3d.js). Все одинаковое рисуется одной пачкой
// (InstancedMesh), поэтому сотни стен и деревьев стоят мало. Стена режется на куски около клетки: туман закрывает ее кусками.
// VTT Workshop © Sardor Isakhodjaev
import { kindOf, modelOf } from './map-3d-kinds.js';
import { load, geometry, materials, PAL } from './map-3d-models.js';

const COL = { wall: 0x93a1ac, door: 0x8a6443, window: 0x93a1ac, glass: 0x9fdcf5, invis: 0x5fb4ff, secret: 0x6b8fc9 };

function makeSolids(S) {
  const T = S.T,
    root = new T.Group(),
    box = new T.BoxGeometry(1, 1, 1),
    flat = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    card = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    pole = new T.CylinderGeometry(0.5, 0.65, 1, 7).translate(0, 0.5, 0),
    texs = new Map(),
    Mx = new T.Matrix4(),
    Q = new T.Quaternion(),
    E = new T.Euler(),
    P = new T.Vector3(),
    Z = new T.Vector3(),
    C = new T.Color();
  const geos = new Map(); // собранные модели: правка карты не собирает их заново
  let walls = [],
    objs = [],
    lastSet = null,
    shadeF = null;
  S.scene.add(root);
  const drop = L => {
    for (const m of L) {
      root.remove(m.mesh);
      m.mesh.dispose();
      if (!m.mats) m.mesh.material.dispose();
      if (m.own) m.mesh.geometry.dispose();
      if (m.mats) for (const q of m.mats) q.dispose();
    }
  };
  // картинка → текстура (один раз); ждет загрузки сама
  function texture(key, img) {
    let t = texs.get(key);
    if (t) return t;
    t = { map: null, ar: 1, wait: [] };
    texs.set(key, t);
    const set = im => {
      const c = document.createElement('canvas'),
        w = im.naturalWidth || im.width,
        h = im.naturalHeight || im.height,
        k = Math.min(1, 512 / Math.max(w, h));
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height);
      // пустые строки снизу: стоячий рисунок опускается на них, чтобы не висел над полом
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let y = c.height - 1;
      const bare = r => {
        for (let i = r * c.width * 4 + 3; i < (r + 1) * c.width * 4; i += 4) if (d[i] > 100) return false;
        return true;
      };
      while (y > 0 && bare(y)) y--;
      t.pad = 1 - (y + 1) / c.height;
      t.c = c;
      t.map = S.texOf(c);
      t.ar = w / h;
      for (const f of t.wait.splice(0)) f();
      S.shadow();
    };
    if (img) set(img);
    else {
      const i = new Image();
      i.onload = () => set(i);
      i.src = 'assets/' + key;
    }
    return t;
  }
  // скаты дома: у картинки сверху прозрачные углы закрашены ее средним цветом, иначе по краям крыши дыры
  function roofMap(t) {
    if (t.roof) return t.roof;
    const c = document.createElement('canvas'),
      g = c.getContext('2d'),
      d = t.c.getContext('2d').getImageData(0, 0, t.c.width, t.c.height).data,
      s = [0, 0, 0, 0];
    for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200) for (let j = 0; j < 4; j++) s[j] += j < 3 ? d[i + j] : 1;
    c.width = t.c.width;
    c.height = t.c.height;
    g.fillStyle = `rgb(${s.slice(0, 3).map(v => Math.round((v / (s[3] || 1)) * 0.8))})`;
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(t.c, 0, 0);
    return (t.roof = S.texOf(c));
  }
  function batch(list, L, geo, mat, own) {
    if (!L.length) return;
    const mesh = new T.InstancedMesh(geo, mat, L.length);
    mesh.castShadow = mesh.receiveShadow = !mat.transparent;
    mesh.frustumCulled = false;
    const b = { mesh, L, own };
    mesh.userData.b = b;
    root.add(mesh);
    list.push(b);
    return b;
  }
  const put = (m, i, x, y, z, ry, sx, sy, sz) =>
    m.setMatrixAt(i, Mx.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), Z.set(sx, sy, sz)));
  // яркость места: −1 — спрятано (не разведано), иначе 0…1
  const lum = (x, y) => (shadeF ? shadeF(x, y) : 1);
  const paint = (m, i, col, l) => m.setColorAt(i, C.set(col).multiplyScalar(Math.pow(Math.max(0, l), 2.2)));

  // ---------- стены ----------
  // list: [{ x1, y1, x2, y2, kind, b, t (точки карты, пусто — от земли и до высоты H), col, tex, th, ref }]
  function setWalls(list, { cell, H, low }) {
    drop(walls);
    walls = [];
    const by = new Map(),
      add = (key, p) => (by.has(key) ? by.get(key).push(p) : by.set(key, [p])),
      cut = Math.min(cell * 0.9, H * 0.45);
    for (const w of list) {
      const dx = w.x2 - w.x1,
        dy = w.y2 - w.y1,
        L = Math.hypot(dx, dy);
      if (L < 0.5) continue;
      const n = w.kind === 'door' ? 1 : Math.max(1, Math.round(L / cell)),
        th = w.th || cell * (w.kind === 'door' ? 0.1 : 0.14),
        gm = S.hAt((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2),
        hung = w.b > 0;
      for (let i = 0; i < n; i++) {
        const a = i / n,
          b = (i + 1) / n,
          p = a2 => [w.x1 + dx * a2, w.y1 + dy * a2],
          [ax, ay] = p(a),
          [bx, by2] = p(b),
          [cx, cy] = p((a + b) / 2),
          g = [S.hAt(ax, ay), S.hAt(bx, by2), S.hAt(cx, cy)],
          // концы стены чуть длиннее: углы смыкаются
          e0 = i ? 0.6 : th / 2,
          e1 = i < n - 1 ? 0.6 : th / 2,
          top0 = w.t != null ? gm + w.t : Math.max(...g) + H,
          bot = hung ? gm + w.b : Math.min(...g) - 1,
          top = low || w.low ? Math.min(top0, Math.max(...g) + cut) : top0;
        if (top - bot < 1) continue;
        const q = {
          x: cx + ((e1 - e0) / 2) * (dx / L),
          y: cy + ((e1 - e0) / 2) * (dy / L),
          len: L / n + e0 + e1,
          a: -Math.atan2(dy, dx),
          nx: -dy / L,
          ny: dx / L,
          bot,
          top,
          th,
          w: w.ref || w,
          col: w.col ?? COL[w.kind] ?? COL.wall,
        };
        if (w.kind === 'window') {
          const m = bot + (top - bot) * 0.42;
          add('wall', { ...q, top: m });
          add('glass', { ...q, bot: m, th: th * 0.5, col: COL.glass });
        } else add(w.kind === 'invis' ? 'invis' : w.tex ? 'tex:' + w.tex : 'wall', q);
      }
    }
    for (const [key, L] of by) {
      const clear = key === 'glass' || key === 'invis',
        mat = new T.MeshLambertMaterial(clear ? { transparent: true, opacity: key === 'glass' ? 0.35 : 0.16, depthWrite: false } : {}),
        b = batch(walls, L, box, mat);
      if (key.startsWith('tex:')) {
        const t = texture(key.slice(4)),
          on = () => {
            mat.map = t.map;
            mat.needsUpdate = true;
            for (const q of L) q.col = 0xffffff;
            if (walls.includes(b)) shadeWalls();
          };
        if (t.map) on();
        else t.wait.push(on);
      }
      b.pad = cell * 0.3;
    }
    shadeWalls();
    S.shadow();
  }
  function shadeWalls() {
    for (const b of walls) {
      b.L.forEach((q, i) => {
        const l = Math.max(lum(q.x + q.nx * b.pad, q.y + q.ny * b.pad), lum(q.x - q.nx * b.pad, q.y - q.ny * b.pad)),
          k = l < 0 ? 0 : 1;
        put(b.mesh, i, q.x, (q.bot + q.top) / 2, q.y, q.a, q.len * k, (q.top - q.bot) * k, q.th * k);
        paint(b.mesh, i, q.col, l);
      });
      done(b);
    }
  }
  function done(b) {
    b.mesh.instanceMatrix.needsUpdate = true;
    if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    b.mesh.boundingSphere = null;
  }

  // ---------- предметы ----------
  // слои одной картинки: у ската крыши каждый слой уже, а картинка на нем остается на месте (aK — доля картинки)
  function layerMat(map, cutUv) {
    const m = new T.MeshLambertMaterial({ map, alphaTest: 0.45, side: T.DoubleSide });
    if (cutUv)
      m.onBeforeCompile = s => {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aK;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (uv - 0.5) * aK + 0.5;');
      };
    return m;
  }
  // слои вида: [{ y (0…1 высоты), kx, ky, l (яркость) }]
  function layersOf(k, wide) {
    const o = [];
    if (k === 'tree')
      // крона: слои повернуты каждый по-своему (a), иначе края листьев складываются в вертикальные ребра
      for (let i = 0; i < 14; i++) {
        const t = i / 13;
        o.push({
          y: 0.32 + t * 0.6 + (i % 3) * 0.025,
          kx: 0.98 * Math.sqrt(1 - Math.pow(t * 1.5 - 0.55, 2) * 0.72),
          l: 0.5 + 0.5 * t,
          a: i === 13 ? 0 : i * 2.4,
        });
      }
    else if (k === 'roof') {
      for (let i = 0; i < 8; i++) o.push({ y: (i / 8) * 0.55, kx: 0.9, ky: 0.9, l: 0.42 });
      for (let i = 0; i < 16; i++) {
        const c = 1 - (i / 15) * 0.94,
          e = 1 - (i / 15) * 0.12;
        o.push({ y: 0.55 + (i / 15) * 0.45, kx: wide ? e : c, ky: wide ? c : e, l: 1 });
      }
    } else for (let i = 0; i < 12; i++) o.push({ y: (i + 1) / 12, kx: 1, l: i < 11 ? 0.45 + i * 0.02 : 1 });
    for (const q of o) if (q.ky == null) q.ky = q.kx;
    return o;
  }
  // list: [{ id, s — картинка (или img и s — ключ), x, y, w, h, r (градусы), f, k — вид, ht — высота в точках, ref }]
  // модели из набора: одна пачка на картинку и отражение. Набор не прочитался — предметы строятся прежним способом
  const BUDGET = 700000; // граней на карте: больше — облегченный набор
  let gen = 0;
  async function setModels(L, cell, g0) {
    const lite0 = S.soft || S.weak,
      by = new Map();
    for (const o of L) {
      const key = [o.m.set, o.m.n, o.m.st, o.s, o.f ? 1 : 0].join('|');
      if (by.has(key)) by.get(key).push(o);
      else by.set(key, [o]);
    }
    const names = [...new Set(L.map(o => o.m.set))];
    let sets;
    try {
      sets = await Promise.all(names.map(n => load(n, lite0)));
      const M = o => sets[names.indexOf(o.m.set)][o.m.n];
      if (!lite0 && L.reduce((n, o) => n + ((M(o) || {}).tris || 0), 0) > BUDGET) sets = await Promise.all(names.map(n => load(n, true)));
    } catch (e) {
      console.warn('map-3d', e);
      if (g0 === gen)
        setObjs(
          L.map(({ m, ...q }) => ({ ...q, m: null })),
          cell,
          true
        );
      return;
    }
    if (g0 !== gen) return;
    for (const A of by.values()) {
      const o0 = A[0],
        m = sets[names.indexOf(o0.m.set)][o0.m.n],
        roof = o0.m.n.startsWith('roofs/');
      if (!m) continue;
      const t = o0.s.startsWith('kits/') ? texture(o0.s, o0.img) : null,
        make = () => {
          if (A.dead) return;
          const ar = t ? t.ar : 1,
            // у домов длинная сторона картинки — 4 клетки модели, у прочего из набора природы — 1
            pic = roof ? [4 * Math.min(1, ar), 4 * Math.min(1, 1 / ar)] : null,
            mats = materials(T, roof ? roofMap(t) : null);
          for (const o of A) {
            o.t = t || { ar: 1 };
            const [w, h] = t ? fitBox(o) : [o.w, o.h];
            o.k3 = t ? Math.max(w, h) / (roof ? 4 : 1) : w / o.m.w;
            // мебель и факел значком карты: целиком в место значка
            if (o.m.set === 'furniture' && o.s.startsWith('mark/')) o.k3 = w / Math.max(1, m.k * 1.6);
          }
          const gk = [o0.m.set, o0.m.n, o0.m.st, !!o0.f, m.tris, pic].join('|');
          if (!geos.has(gk)) geos.set(gk, geometry(T, m, { pal: PAL[o0.m.st], mir: !!o0.f, pic }));
          const b = batch(objs, A, geos.get(gk), mats);
          b.model = m;
          b.mats = mats;
          shadeObjs();
          S.shadow();
        };
      pend.push(A);
      if (!t || t.map) make();
      else t.wait.push(make);
    }
  }
  const WIDE = { table: 2, 'round-table': 1.5, desk: 1.5, counter: 3, chair: 0.5, stool: 0.5, bench: 2, nightstand: 0.5, wardrobe: 1.5, bookshelf: 1.5, barrel: 0.75, sack: 0.5, rack: 1.5, workbench: 2, fireplace: 2, altar: 2, throne: 1.5, console: 2, 'light-torch-wall': 0.5, 'light-torch-banner': 0.75, 'light-torch-stand': 0.5, 'light-brazier-small': 0.75, 'light-lantern-hang': 0.5, 'light-lantern-stand': 0.75, 'light-chandelier': 1.5, 'light-firepit-big': 1.5, 'light-bonfire': 2 }; // prettier-ignore
  function setObjs(all, cell, add) {
    if (!add) {
      drop(objs);
      objs = [];
      gen++;
    }
    const by = new Map(),
      list = [],
      mod = [];
    for (const q of all) {
      const m = q.m === undefined ? modelOf(q.s) : q.m;
      if (m) mod.push({ ...q, m: { ...m, w: WIDE[m.n] || 1 } });
      else list.push(q);
    }
    if (mod.length) setModels(mod, cell, gen);
    for (const q of list) {
      const K = q.k ? { k: q.k, h: 0 } : kindOf(q.s);
      if (!K) continue;
      const t = texture(q.s, q.img),
        o = { ...q, k: K.k, ht: q.ht || K.h * cell, t };
      const key = K.k + '|' + q.s;
      if (by.has(key)) by.get(key).push(o);
      else by.set(key, [o]);
    }
    const trunks = [];
    for (const L of by.values()) {
      const t = L[0].t,
        make = () => {
          if (!objs || L.dead) return;
          const k = L[0].k;
          if (k === 'stand') {
            const b = batch(objs, L, card, new T.MeshBasicMaterial({ map: t.map, alphaTest: 0.4, side: T.DoubleSide }));
            b.stand = true;
          } else {
            const wide = (([w, h]) => w >= h)(fitBox(L[0])),
              lay = layersOf(k, wide),
              A = L.flatMap(o => lay.map(q => ({ o, q }))),
              geo = flat.clone();
            geo.setAttribute(
              'aK',
              new T.InstancedBufferAttribute(new Float32Array(A.flatMap(({ q }) => (k === 'roof' ? [q.kx, q.ky] : [1, 1]))), 2)
            );
            batch(objs, A, geo, layerMat(t.map, true), true);
          }
          shadeObjs();
          S.shadow();
        };
      if (L[0].k === 'tree') trunks.push(...L);
      if (t.map) make();
      else t.wait.push(make);
      pend.push(L);
    }
    if (trunks.length) batch(objs, trunks, pole, new T.MeshLambertMaterial({ color: 0x6b523c })).trunk = true;
    shadeObjs();
    S.shadow();
  }
  let pend = [];
  // место картинки внутри коробки предмета (вписана без искажения)
  const fitBox = o => {
    const ar = o.t.ar || 1;
    return o.w / o.h > ar ? [o.h * ar, o.h] : [o.w, o.w / ar];
  };
  function lumObj(o) {
    if (!shadeF) return 1;
    const d = 0.35;
    return Math.max(lum(o.x, o.y), lum(o.x - o.w * d, o.y), lum(o.x + o.w * d, o.y), lum(o.x, o.y - o.h * d), lum(o.x, o.y + o.h * d));
  }
  // пламя: середина и низ светящихся граней (группа 1) у предметов с огнем: светильники, очаг, костер
  function fireOf(b) {
    if (b.fire !== undefined) return b.fire;
    b.fire = null;
    const g = b.mesh.geometry,
      q = g.groups.find(z => z.materialIndex === 1);
    if (!q || b.L[0].m.n.startsWith('roofs/') || !b.model.s.some(z => z[0] === 'fire')) return null;
    const p = g.attributes.position,
      B = new T.Box3();
    for (let i = q.start; i < q.start + q.count; i++) B.expandByPoint(P.fromBufferAttribute(p, g.index.getX(i)));
    return (b.fire = [
      (B.min.x + B.max.x) / 2,
      B.min.y,
      (B.min.z + B.max.z) / 2,
      Math.max(0.1, (B.max.x - B.min.x) * 0.55, (B.max.y - B.min.y) * 0.62),
    ]);
  }
  function fires() {
    const out = [];
    for (const b of objs) {
      const f = b.model && fireOf(b);
      if (!f) continue;
      b.L.forEach((o, i) => {
        b.mesh.getMatrixAt(i, Mx);
        if (Math.abs(Mx.determinant()) < 1e-6) return;
        P.set(f[0], f[1], f[2]).applyMatrix4(Mx);
        out.push({ x: P.x, y: P.y, z: P.z, s: f[3] * o.k3 });
      });
    }
    return out;
  }
  let lit = null;
  function shadeObjs() {
    for (const b of objs) {
      b.L.forEach((it, i) => {
        const o = it.o || it,
          l = lumObj(o),
          on = l < 0 ? 0 : 1,
          [w, h] = fitBox(o),
          g = S.hAt(o.x, o.y),
          r = (-(o.r || 0) * Math.PI) / 180;
        if (b.model) {
          // дом на склоне стоит по нижнему углу: стена не висит в воздухе
          const q = Math.min(o.w, o.h) * 0.35,
            y = S.G.a && o.k3 * 4 > 0 && o.m.n.startsWith('roofs/') ? Math.min(g, S.hAt(o.x - q, o.y - q), S.hAt(o.x + q, o.y - q), S.hAt(o.x - q, o.y + q), S.hAt(o.x + q, o.y + q)) : g; // prettier-ignore
          put(b.mesh, i, o.x, y, o.y, r, o.k3 * on, o.k3 * on, o.k3 * on);
        } else if (b.trunk) put(b.mesh, i, o.x, g - 1, o.y, 0, o.w * 0.1 * on, o.ht * 0.6 * on, o.w * 0.1 * on);
        else if (b.stand) put(b.mesh, i, o.x, g - (o.t.pad || 0) * h, o.y, S.v.yaw, w * (o.f ? -1 : 1) * on, h * on, on);
        else put(b.mesh, i, o.x, g + it.q.y * o.ht, o.y, r + (it.q.a || 0), w * it.q.kx * (o.f ? -1 : 1) * on, on, h * it.q.ky * on);
        paint(b.mesh, i, b.trunk ? 0x6b523c : 0xffffff, l * (it.q ? it.q.l : 1));
      });
      done(b);
    }
    if (lit) lit(fires());
  }
  // рисунки 3/4 поворачиваются лицом к камере
  let yaw = null;
  S.onFrame(v => {
    if (v.yaw === yaw) return;
    yaw = v.yaw;
    if (objs.some(b => b.stand)) shadeObjs();
  });

  // что под лучом: { d — расстояние, y — высота, wall | obj, x, z }
  function pick(e, what) {
    const L = [...(what.walls ? walls : []), ...(what.objs ? objs : [])].map(b => b.mesh);
    if (!L.length) return null;
    const h = S.ray(e).intersectObjects(L, false)[0];
    if (!h) return null;
    const b = h.object.userData.b,
      q = b.L[h.instanceId];
    return { d: h.distance, x: h.point.x, y: h.point.y, z: h.point.z, ...(walls.includes(b) ? { wall: q.w } : { obj: q.o || q }) };
  }
  // компьютер не успевает (map-3d.js, slow): те же предметы — облегченными моделями
  S.onWeak(() => {
    if (!lastSet) return;
    for (const L of pend) L.dead = true;
    pend = [];
    setObjs(...lastSet);
  });
  S.onEnd(() => {
    for (const L of pend) L.dead = true;
    drop(walls);
    drop(objs);
    for (const g of [box, flat, card, pole, ...geos.values()]) g.dispose();
    gen++;
    for (const t of texs.values()) for (const k of ['map', 'roof']) if (t[k]) t[k].dispose();
  });
  return {
    setWalls,
    onFires: f => (lit = f),
    setObjs: (list, cell) => {
      lastSet = [list, cell];
      for (const L of pend) L.dead = true;
      pend = [];
      setObjs(list, cell);
    },
    // f(x, y) → −1 (не разведано) или яркость 0…1; null — все видно
    shade(f) {
      shadeF = f;
      shadeWalls();
      shadeObjs();
      S.shadow();
    },
    pick,
    count: () => ({
      walls: walls.reduce((n, b) => n + b.L.length, 0),
      objs: objs.filter(b => !b.trunk).reduce((n, b) => n + new Set(b.L.map(q => q.o || q)).size, 0),
    }),
    shown: () => {
      let n = 0;
      for (const b of walls)
        for (let i = 0; i < b.L.length; i++) {
          b.mesh.getMatrixAt(i, Mx);
          if (Math.abs(Mx.determinant()) > 1e-6) n++;
        }
      return n;
    },
  };
}
export { makeSolids };
