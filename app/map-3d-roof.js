// 3D: крыши над домами (часть map-3d-table.js и mapmaker-3d.js; находки по 3D Canvas, решение автора 26.12.2026, код свой).
// Крышу никто не рисует: дом — это место, куда с улицы не попасть, не пройдя сквозь стену. Стены ложатся на мелкую сетку, улица
// заливается от края карты, остальное делится на дома. Высота ската — расстояние до края дома, отсюда ребра и конек сами собой.
// Крыша снимается, когда в доме выбранный токен (у игрока — его токен). VTT Workshop © Sardor Isakhodjaev
const ROOFS = { tile: ['Черепица', 0xa9583f], slate: ['Сланец', 0x5d7183], thatch: ['Солома', 0xb99a55], wood: ['Доски', 0x7a5a41] };
const roofOpts = v =>
  Object.entries({ '': ['Нет'], ...ROOFS })
    .map(([k, [n]]) => `<option value="${k}"${(v || '') === k ? ' selected' : ''}>${n}</option>`)
    .join('');
const PAD = 4, // поле вокруг карты и выступ крыши за стену, в мелких клетках
  MAX = 420;

// дома карты: { W, H, k, id — номер дома в каждой мелкой клетке (0 — улица), d — расстояние до края, L — [{ box, out }] }
// walls: [{ x1, y1, x2, y2, kind, b, t }] в точках карты; full — высота обычной стены: низкая ограда дома не замыкает
function houses(walls, { w, h, cell, full }) {
  const k = Math.min(4 / cell, MAX / Math.max(w, h)),
    W = Math.ceil(w * k) + PAD * 2 + 2,
    H = Math.ceil(h * k) + PAD * 2 + 2,
    N = W * H,
    c = document.createElement('canvas'),
    g = c.getContext('2d', { willReadFrequently: true });
  c.width = W;
  c.height = H;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.translate(PAD + 1, PAD + 1);
  g.beginPath();
  for (const q of walls) {
    if (q.kind === 'invis' || (q.t != null && q.t < full * 0.6) || (q.b || 0) > full * 0.6) continue;
    g.moveTo(q.x1 * k, q.y1 * k);
    g.lineTo(q.x2 * k, q.y2 * k);
  }
  g.stroke();
  const a = g.getImageData(0, 0, W, H).data,
    wall = i => a[i * 4 + 3] > 90,
    q = new Int32Array(N),
    out = new Uint8Array(N);
  // обход соседей: go(откуда, что пройдено, можно ли)
  const flood = (from, seen, mark, can) => {
    let a0 = 0,
      b0 = 0;
    q[b0++] = from;
    seen[from] = mark;
    while (a0 < b0) {
      const i = q[a0++],
        x = i % W;
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
        if (j >= 0 && j < N && !seen[j] && can(j)) {
          seen[j] = mark;
          q[b0++] = j;
        }
    }
    return b0;
  };
  flood(0, out, 1, i => !wall(i));
  // расстояние (в мелких клетках, по большей стороне) до клетки, где at
  const dist = at => {
    const d = new Uint16Array(N);
    for (let i = 0; i < N; i++) d[i] = at(i) ? 0 : 999;
    const see = (i, x, L) => {
      for (const [dx, o] of L) if (x + dx >= 0 && x + dx < W && i + o >= 0 && i + o < N) d[i] = Math.min(d[i], d[i + o] + 1);
    };
    const A = [
        [-1, -1],
        [0, -W],
        [-1, -W - 1],
        [1, -W + 1],
      ],
      B = A.map(([x, o]) => [-x, -o]);
    for (let i = 0; i < N; i++) if (d[i]) see(i, i % W, A);
    for (let i = N - 1; i >= 0; i--) if (d[i]) see(i, i % W, B);
    return d;
  };
  const near = dist(i => !out[i] && !wall(i)),
    id = new Uint16Array(N),
    L = [];
  for (let i = 0; i < N; i++) {
    if (id[i] || near[i] > PAD) continue;
    const n = flood(i, id, L.length + 1, j => near[j] <= PAD),
      z = { n: 0, box: [W, H, 0, 0] };
    for (let e = 0; e < n; e++) {
      const x = q[e] % W,
        y = Math.floor(q[e] / W);
      if (!near[q[e]]) z.n++;
      z.box = [Math.min(z.box[0], x), Math.min(z.box[1], y), Math.max(z.box[2], x), Math.max(z.box[3], y)];
    }
    // щель между стенами — не дом
    z.ok = z.n >= 2 * (cell * k) ** 2;
    L.push(z);
  }
  const d = far(W, H, i => !id[i]),
    at = (x, y) => {
      const i = Math.floor(x * k) + PAD + 1,
        j = Math.floor(y * k) + PAD + 1;
      return i >= 0 && j >= 0 && i < W && j < H ? id[j * W + i] : 0;
    };
  return { W, H, k, id, d, L, at, px: i => (i - PAD - 1) / k };
}

// расстояние по прямой до ближайшей клетки, где at (в два прохода, ближайшая клетка передается соседям)
function far(W, H, at) {
  const N = W * H,
    dx = new Int16Array(N),
    dy = new Int16Array(N),
    len = i => dx[i] * dx[i] + dy[i] * dy[i];
  for (let i = 0; i < N; i++) dx[i] = dy[i] = at(i) ? 0 : 9999;
  const see = (i, x, y, a, b) => {
    if (x + a < 0 || x + a >= W || y + b < 0 || y + b >= H) return;
    const j = i + b * W + a,
      u = dx[j] + a,
      v = dy[j] + b;
    if (dx[j] < 9000 && u * u + v * v < len(i)) {
      dx[i] = u;
      dy[i] = v;
    }
  };
  const row = (y, s) => {
    for (let x = 0; x < W; x++) for (const [a, b] of [[-1, 0], [-1, -s], [0, -s], [1, -s]]) see(y * W + x, x, y, a, b); // prettier-ignore
    for (let x = W - 1; x >= 0; x--) see(y * W + x, x, y, 1, 0);
  };
  for (let y = 0; y < H; y++) row(y, 1);
  for (let y = H - 1; y >= 0; y--) row(y, -1);
  return Float32Array.from({ length: N }, (_, i) => Math.sqrt(len(i)));
}

function makeRoofs(S) {
  const T = S.T,
    root = new T.Group(),
    M = [];
  let R = null,
    sig = '',
    seen = '';
  S.scene.add(root);
  const clear = () => {
    for (const m of M.splice(0)) {
      if (!m) continue;
      root.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
  };
  function build(kind, cell, H) {
    clear();
    const { W, id, d, L, px } = R,
      step = 1 / R.k,
      cap = Math.round(3.5 * cell * R.k),
      edge = cell * 0.12;
    L.forEach((z, n) => {
      if (!z.ok) return M.push(null);
      const [x0, y0, x1, y1] = z.box,
        base = Math.max(...[px(x0), px((x0 + x1) / 2), px(x1)].flatMap(x => [px(y0), px((y0 + y1) / 2), px(y1)].map(y => S.hAt(x, y)))) + H,
        v = [],
        col = [],
        // высота угла: по меньшему расстоянию вокруг него, стык ровный
        up = (x, y) => {
          let m = 999;
          for (const i of [(y - 1) * W + x - 1, (y - 1) * W + x, y * W + x - 1, y * W + x]) m = Math.min(m, id[i] === n + 1 ? d[i] : 0);
          return base + Math.min(m, cap) * step * 0.55 + step * 0.2;
        },
        // точки сетки дома; край карниза сглажен: у косой и круглой стены он не ступеньками
        V = new Map(),
        at = (x, y) => {
          const key = y * (W + 1) + x;
          if (!V.has(key)) V.set(key, { p: [px(x), up(x, y), px(y)], n: [] });
          return V.get(key);
        },
        link = (a, b) => (a.n.push(b), b.n.push(a)),
        inn = (x, y) => id[y * W + x] === n + 1,
        tri = (P, s) => {
          for (const p of P) v.push(...p);
          for (let i = 0; i < 3; i++) col.push(s, s, s);
        };
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          if (!inn(x, y)) continue;
          if (!inn(x - 1, y)) link(at(x, y), at(x, y + 1));
          if (!inn(x + 1, y)) link(at(x + 1, y), at(x + 1, y + 1));
          if (!inn(x, y - 1)) link(at(x, y), at(x + 1, y));
          if (!inn(x, y + 1)) link(at(x, y + 1), at(x + 1, y + 1));
        }
      for (let k = 0; k < 6; k++) {
        const E = [...V.values()].map(q => [q, [0, 2].map(c => q.p[c] / 2 + q.n.reduce((m, z) => m + z.p[c], 0) / q.n.length / 2)]);
        for (const [q, [u, v2]] of E) [q.p[0], q.p[2]] = [u, v2];
      }
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = y * W + x;
          if (!inn(x, y)) continue;
          const [A, B, C, D] = [at(x, y).p, at(x + 1, y).p, at(x + 1, y + 1).p, at(x, y + 1).p],
            // ряды черепицы идут вдоль края, через один темнее
            s = (Math.round(d[i]) % 2 ? 1 : 0.82) * (0.94 + (((x * 7 + y * 13) % 5) / 5) * 0.1);
          if (Math.abs(A[1] - C[1]) <= Math.abs(B[1] - D[1])) (tri([A, D, C], s), tri([A, C, B], s));
          else (tri([A, D, B], s), tri([D, C, B], s));
          const low = p => [p[0], p[1] - edge, p[2]],
            side = (p, r) => (tri([p, low(p), low(r)], 0.55), tri([p, low(r), r], 0.55));
          if (id[i - 1] !== n + 1) side(A, D);
          if (id[i + 1] !== n + 1) side(C, B);
          if (id[i - W] !== n + 1) side(B, A);
          if (id[i + W] !== n + 1) side(D, C);
        }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
      m.castShadow = m.receiveShadow = true;
      m.userData.col = ROOFS[kind][1];
      // точки улицы вокруг дома: по ним видно, разведан ли он
      z.out = [];
      for (let i = 0; i <= 6; i++)
        for (const [x, y] of [
          [x0 + ((x1 - x0) * i) / 6, y0 - 2],
          [x0 + ((x1 - x0) * i) / 6, y1 + 2],
          [x0 - 2, y0 + ((y1 - y0) * i) / 6],
          [x1 + 2, y0 + ((y1 - y0) * i) / 6],
        ])
          z.out.push([px(x), px(y)]);
      root.add(m);
      M.push(m);
    });
  }
  // q: { kind — вид крыши, walls, w, h, cell, H, ins — [[x, y]] чьи дома открыть, off — крыши убраны, lum(x, y) → 0…1 или −1 }
  // ответ: функция «стена у открытого дома» — такую стену показывают низкой
  function sync(q) {
    if (!ROOFS[q.kind]) {
      if (sig) S.shadow();
      clear();
      R = null;
      sig = seen = '';
      return null;
    }
    const s = JSON.stringify([
      q.kind,
      q.w,
      q.h,
      q.cell,
      q.H,
      q.ground,
      q.walls.map(z => [z.x1, z.y1, z.x2, z.y2, z.kind === 'invis', z.b, z.t]),
    ]);
    if (s !== sig) {
      sig = s;
      R = houses(q.walls, { w: q.w, h: q.h, cell: q.cell, full: q.H });
      build(q.kind, q.cell, q.H);
      seen = '';
    }
    const open = new Set(q.ins.map(p => R.at(...p)).filter(Boolean)),
      now = [];
    M.forEach((m, i) => {
      if (!m) return;
      const l = q.lum ? Math.max(...R.L[i].out.map(p => q.lum(...p))) : 1;
      m.visible = !q.off && !open.has(i + 1) && l >= 0;
      m.material.color.set(m.userData.col).multiplyScalar(Math.pow(Math.max(0, l), 2.2));
      now.push(m.visible, Math.round(l * 50));
    });
    if (seen !== now.join()) {
      seen = now.join();
      S.shadow();
    }
    if (q.off || !open.size) return null;
    return w => open.has(R.at((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2));
  }
  S.onEnd(clear);
  return { sync, state: () => M.filter(Boolean).map(m => m.visible) };
}
export { makeRoofs, houses, roofOpts, ROOFS };
