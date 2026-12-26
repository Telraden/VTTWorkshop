// 3D карты: модели из Blender (решение автора 26.12.2026: «моделирование всего можно через тот же блендер»). Наборы —
// assets/models/<набор>.bin, собирает tools/blender/build.py: figures (фигурки персонажей), nature (деревья, дома, лагерь,
// склеп), furniture (мебель и светильники). У nature и furniture есть облегченный вариант -lite: слабый компьютер и карта
// с сотнями деревьев. Набор читается один раз и только тогда, когда на карте есть предмет из него.
// Одна модель служит всем стилям: у граней слоты (дерево, оковка, ткань…), цвета слотов стиля — PAL.
// VTT Workshop © Sardor Isakhodjaev
const sets = new Map(); // имя файла → Promise({ имя модели: запись })
// цвета слотов по стилю — по картинкам props/<стиль> и lights/<стиль>
const PAL = {
  wood: { cloth: '5d6b7b' },
  stone: { wood: '938c80', wood2: '736d64', cloth: '8a8378', metal: '7d776d', iron: '6a655c', gold: 'a59c8c', stone: '938c80' },
  scifi: { wood: '7b8796', wood2: '3b4552', cloth: '2f6480', metal: 'a9b6c2', iron: '505c6a', gold: 'e08a2c', stone: '7b8796', stone2: '3b4552', linen: 'cfe0ea', glow: '39e0ea' },
  orc: { wood: '7d4f2c', wood2: '4b3a30', cloth: '93301f', iron: '5b5048', gold: 'd9c08c', linen: 'c9ab84' },
  belf: { wood: '7d1f1c', wood2: 'c98d3e', cloth: '93201c', metal: 'e0b060', iron: 'c98d3e', gold: 'f0c878', stone: 'c9a878', stone2: 'c98d3e', fire: 'ff5a34', glow: 'ff5040' },
  nelf: { wood: '7a5a44', wood2: '584034', cloth: '5a3fa8', metal: '9a8fc0', iron: '6b5a6e', gold: '8f9cf0', linen: 'd8cfe4', fire: '6a8cff', glow: '9fb8ff' },
  goblin: { wood: '7a5530', wood2: '57504a', cloth: '9a2f1e', metal: 'd8a024', iron: '5c5650', gold: 'e8b430', fire: '9cf03a', glow: 'b8f04a' },
  draenei: { wood: '6d5a8c', wood2: 'b98a58', cloth: '4b34c0', metal: 'd0a878', iron: '8a6a5c', gold: '8f8cff', stone: '8c7f9c', stone2: 'b98a58', fire: '7a6cff', glow: '9c8cff' },
  neutral: {},
  human: { cloth: '274a8c', iron: '6a5a4c' },
  undead: { wood2: '4e4438', cloth: '4b3a5c', iron: '56503f', fire: '8cf03a', glow: 'c0f04a' },
}; // prettier-ignore
const HOT = new Set(['fire', 'glow']); // светятся сами: без света и теней

function parse(buf) {
  const n = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    v0 = 4 + n,
    i0 = v0 + head.reduce((s, m) => s + m.v[1], 0) * 12,
    o = {};
  for (const m of head) o[m.n] = { ...m, at: v0 + m.v[0] * 12, ix: new Uint16Array(buf, i0 + m.i[0] * 2, m.i[1]), buf, tris: m.i[1] / 3 };
  return o;
}
function load(set, lite) {
  const f = set + (lite && set !== 'figures' ? '-lite' : '');
  if (!sets.has(f))
    sets.set(
      f,
      fetch(`assets/models/${f}.bin`)
        .then(r => (r.ok || !r.status ? r.arrayBuffer() : Promise.reject(new Error('набор моделей ' + f + ' не найден'))))
        .then(parse)
        .catch(e => {
          sets.delete(f);
          throw e;
        })
    );
  return sets.get(f);
}
// геометрия модели m в цветах стиля. Группы: 0 — тело, 1 — огонь и стекло фонаря, 2 — скаты (картинка предмета сверху),
// 3 — ткань, которую красит хозяин (o.own). o.mir — отражение; o.pic — место картинки в клетках модели [ширина, глубина]
function geometry(T, m, o = {}) {
  const src = new DataView(m.buf, m.at, m.v[1] * 12),
    pal = o.pal || {},
    map = new Map(),
    P = [],
    N = [],
    C = [],
    U = [],
    G = [[], [], [], []],
    col = new T.Color(),
    q = m.k / 32767,
    mx = o.mir ? -1 : 1;
  m.s.forEach(([slot, hex, a, n], si) => {
    const g = HOT.has(slot) ? 1 : slot === 'roof' ? 2 : slot === 'cloth' && o.own ? 3 : 0,
      L = G[g];
    col.set(g > 1 ? '#ffffff' : '#' + (pal[slot] || hex));
    for (let i = a; i < a + n; i++) {
      const v = m.ix[i],
        key = v * 64 + si;
      let k = map.get(key);
      if (k === undefined) {
        map.set(key, (k = P.length / 3));
        const b = v * 12,
          x = src.getInt16(b, true) * q,
          z = src.getInt16(b + 4, true) * q,
          l = g === 1 ? 1 : Math.pow(src.getUint8(b + 11) / 255, 2.2);
        P.push(x * mx, src.getInt16(b + 2, true) * q, z);
        N.push((src.getInt8(b + 8) / 127) * mx, src.getInt8(b + 9) / 127, src.getInt8(b + 10) / 127);
        C.push(col.r * l, col.g * l, col.b * l);
        U.push(o.pic ? 0.5 + x / o.pic[0] : 0, o.pic ? 0.5 - z / o.pic[1] : 0);
      }
      L.push(k);
    }
    // отраженная модель: обход граней наоборот
    if (o.mir) for (let i = L.length - n; i < L.length; i += 3) [L[i + 1], L[i + 2]] = [L[i + 2], L[i + 1]];
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(N, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  if (o.pic) geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  geo.setIndex(G.flat());
  let at = 0;
  G.forEach((L, i) => {
    if (L.length) geo.addGroup(at, L.length, i);
    at += L.length;
  });
  return geo;
}
// материалы под группы; map — картинка скатов
const materials = (T, map) => [
  new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  new T.MeshLambertMaterial({ vertexColors: true, map: map || null, side: T.DoubleSide }),
  new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
];
export { load, geometry, materials, PAL };
