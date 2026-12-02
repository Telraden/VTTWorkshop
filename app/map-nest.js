// Вложенные карты («матрешка»): мир → материк → зона → подробная карта. Связь хранится в самих картах:
// у предмета карты (область, метка, значок, подпись, ассет) поле child — id дочерней карты; у дочерней — parent (id родителя).
// Чистые функции над списком карт (store.maps): их используют Картограф (mapmaker.js) и стол (map-nest-table.js).
// У карты не больше одного родителя; цикл (карта выше по цепочке не может стать дочерней) запрещен.
// VTT Workshop © Sardor Isakhodjaev
const items = m => ((m && m.layers) || []).flatMap(L => L.items || []);
const byId = (maps, id) => (maps || []).find(m => m.id === id) || null;
// цепочка от самой верхней карты до этой: [мир, материк, зона]
function chain(maps, id) {
  const out = [],
    seen = new Set();
  let m = byId(maps, id);
  while (m && !seen.has(m.id)) {
    out.unshift(m);
    seen.add(m.id);
    m = m.parent ? byId(maps, m.parent) : null;
  }
  return out;
}
const children = (maps, id) => (maps || []).filter(m => m.parent === id);
// можно ли сделать карту childId вложенной в parentId: { ok, why }
function canLink(maps, parentId, childId) {
  const P = byId(maps, parentId),
    C = byId(maps, childId);
  if (!P || !C) return { ok: false, why: 'Карта не найдена' };
  if (parentId === childId) return { ok: false, why: 'Карта не может быть вложена в саму себя' };
  if (chain(maps, parentId).some(m => m.id === childId)) return { ok: false, why: `Цикл: «${C.name}» стоит выше «${P.name}» в цепочке` };
  if (C.parent && C.parent !== parentId && byId(maps, C.parent))
    return { ok: false, why: `«${C.name}» уже вложена в «${byId(maps, C.parent).name}»` };
  return { ok: true, why: '' };
}
// рамка предмета и его якорь: области — по точкам, остальное — вокруг точки x, y
function anchorOf(m, it) {
  if (it.pts && it.pts.length) {
    const P = [...it.pts, ...(it.rings || []).flat()],
      x1 = Math.min(...P.map(p => p[0])),
      y1 = Math.min(...P.map(p => p[1])),
      x2 = Math.max(...P.map(p => p[0])),
      y2 = Math.max(...P.map(p => p[1]));
    return { x: (x1 + x2) / 2, y: (y1 + y2) / 2, box: [x1, y1, x2, y2] };
  }
  const r = (it.size || (m && m.cell) || 40) / 2;
  return { x: it.x || 0, y: it.y || 0, box: [(it.x || 0) - r, (it.y || 0) - r, (it.x || 0) + r, (it.y || 0) + r] };
}
// предметы карты со связью: [{ item, child, anchor }]; связь с несуществующей картой не считается
function linksOf(maps, m) {
  return items(m)
    .filter(it => it.child && byId(maps, it.child))
    .map(it => ({ item: it, child: it.child, anchor: anchorOf(m, it) }));
}
// какая связь под точкой (x, y карты): внутри рамки с запасом, ближайшая по центру; иначе null
function hitLink(maps, m, x, y, pad = 0) {
  let best = null,
    bd = Infinity;
  for (const l of linksOf(maps, m)) {
    const [x1, y1, x2, y2] = l.anchor.box,
      p = Math.max(pad, ((x2 - x1 + y2 - y1) / 2) * 0.1);
    if (x < x1 - p || x > x2 + p || y < y1 - p || y > y2 + p) continue;
    const d = Math.hypot(l.anchor.x - x, l.anchor.y - y);
    if (d < bd) [bd, best] = [d, l];
  }
  return best;
}
// связать предмет карты parentId с дочерней картой; прежняя связь этого предмета снимается
function link(maps, parentId, itemId, childId) {
  const P = byId(maps, parentId),
    it = items(P).find(x => x.id === itemId);
  if (!it) return { ok: false, why: 'Предмет не найден' };
  if (it.child === childId) return { ok: true, why: '' };
  const c = canLink(maps, parentId, childId);
  if (!c.ok) return c;
  if (it.child) unlink(maps, parentId, itemId);
  it.child = childId;
  byId(maps, childId).parent = parentId;
  return { ok: true, why: '' };
}
// убрать связь предмета; карты остаются, у дочерней снимается родитель, если других связей с ней у этой карты нет
function unlink(maps, parentId, itemId) {
  const P = byId(maps, parentId),
    it = items(P).find(x => x.id === itemId);
  if (!it || !it.child) return false;
  const cid = it.child;
  delete it.child;
  const C = byId(maps, cid);
  if (C && C.parent === parentId && !items(P).some(x => x.child === cid)) delete C.parent;
  return true;
}
// карта удалена: связи с ней и родитель у ее дочерних снимаются, сами карты остаются
function forget(maps, id) {
  for (const m of maps) {
    for (const it of items(m)) if (it.child === id) delete it.child;
    if (m.parent === id) delete m.parent;
  }
}
// вид дочерней карты по умолчанию: мир → регион → боевая карта → подземелье
const KIND_NEXT = { world: 'region', region: 'battle', battle: 'dungeon', dungeon: 'dungeon' };
const MapNest = { items, byId, chain, children, canLink, anchorOf, linksOf, hitLink, link, unlink, forget, KIND_NEXT };
export { MapNest };
