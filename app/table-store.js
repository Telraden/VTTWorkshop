// Столы кампаний — у каждой кампании свое хранилище сцен (решение автора 14.12.2026).
// На диске: «table-c-<кампания>» (и «table-c-none» — сцены без кампании) — оглавление и сцены частями (Parts),
// в оглавлении — свои у кампании active, plScene, curtain, plPull, mnsMode (последняя сцена, «Занавес», сцена игроков).
// Общее для всех кампаний (папки списков dirs и прочее) и список кампаний — в «tables» ({ v, camps, camp, shared }).
// Для остального кода стол по-прежнему один: Parts.load('table', 'scenes') отдает все сцены всех кампаний одним объектом
// (camp — открытая кампания, поля кампании — ее, byCamp — поля остальных), Parts.save('table', …) раскладывает сцены
// по s.camp в хранилища кампаний и пишет только измененные части. Так Картограф «На стол», сеть, экран ведущего и
// записи лора работают без своих правок.
// Перенос: прежнее общее хранилище «table» читается при первом открытии (и снова, если его вернули из резервной копии —
// в нем нет пометки movedAt), сцены раскладываются по кампаниям, записанное сверяется (число сцен и частей), и только
// потом в «table» ставится пометка movedAt. Само «table» с частями остается резервом: удаляется только по слову автора.
// VTT Workshop © Sardor Isakhodjaev
import { Parts } from './util-base.js';
import { reg } from './reg.js';

const REG = 'tables',
  OLD = 'table',
  // поля оглавления, свои у каждой кампании
  PER = ['active', 'plScene', 'curtain', 'plPull', 'mnsMode'],
  keyOf = camp => 'table-c-' + (camp ? String(camp) : 'none'),
  campOf = s => (s && s.camp) || '';
// объект стола (все сцены) → объекты хранилищ кампаний, прочитанные вместе с ним: Parts помнит у них, что записано
const SUBS = new WeakMap();
let migr = null;

const pickPer = o => {
  const m = {};
  for (const k of PER) if (o && o[k] !== undefined) m[k] = o[k];
  return m;
};
// прочитать прежнее общее хранилище в обход подмены
async function oldLoad() {
  const ix = await api.kvGet(OLD, null);
  if (!ix || !Array.isArray(ix.parts)) return ix ? { ix, scenes: ix.scenes || [] } : null;
  const got = await Promise.all(ix.parts.map(id => api.kvGet(OLD + '-' + id, null)));
  return { ix, scenes: got.filter(Boolean) };
}
// перенос «table» → хранилища кампаний. Повторный запуск не дублирует: сцены пишутся под своими id
async function migrate() {
  const O = await oldLoad();
  if (!O || O.ix.movedAt) return null;
  const reg0 = (await api.kvGet(REG, null)) || { v: 1, camps: [], camp: '', shared: {} },
    by = new Map();
  for (const s of O.scenes) {
    const c = campOf(s);
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(s);
  }
  const cur = O.ix.camp || '';
  if (!by.has(cur)) by.set(cur, []);
  const shared = { ...(reg0.shared || {}) };
  for (const [k, v] of Object.entries(O.ix)) if (!PER.includes(k) && !['parts', 'scenes', 'camp', 'movedAt'].includes(k)) shared[k] = v;
  for (const [c, L] of by) {
    const ids = new Set(L.map(s => s.id)),
      prev = await Parts.load(keyOf(c), 'scenes'),
      sub = prev || { scenes: [] };
    // сцены прежнего хранилища заменяют свои копии (возврат резервной копии), остальные сцены кампании остаются
    sub.scenes = [...sub.scenes.filter(s => !ids.has(s.id)), ...L];
    const per = {};
    if (c === cur) Object.assign(per, pickPer(O.ix));
    else {
      if (ids.has(O.ix.active)) per.active = O.ix.active;
      if (O.ix.plScene && ids.has(O.ix.plScene)) per.plScene = O.ix.plScene;
    }
    for (const k of PER) if (per[k] !== undefined) sub[k] = per[k];
    if (!sub.active && L[0]) sub.active = L[0].id;
    await Parts.saveNow(keyOf(c), 'scenes', sub);
  }
  // сверка: в каждом хранилище есть все его сцены, части читаются
  let n = 0;
  for (const [c, L] of by) {
    const ix = await api.kvGet(keyOf(c), null);
    if (!ix || !Array.isArray(ix.parts)) throw new Error('Перенос стола: хранилище кампании не записалось');
    for (const s of L) {
      if (!ix.parts.includes(s.id) || !(await api.kvGet(keyOf(c) + '-' + s.id, null)))
        throw new Error('Перенос стола: сцена «' + (s.name || s.id) + '» не записалась');
      n++;
    }
  }
  if (n !== O.scenes.length) throw new Error('Перенос стола: число сцен не сошлось');
  const camps = [...new Set([...(reg0.camps || []), ...by.keys()])];
  await api.kvSet(REG, { v: 1, camps, camp: cur, shared });
  await api.kvSet(OLD, { ...O.ix, movedAt: new Date().toISOString(), movedTo: camps.map(keyOf) });
  return { scenes: n, camps: camps.length };
}
const ensure = () => {
  if (!migr)
    migr = migrate().catch(e => {
      migr = null;
      throw e;
    });
  return migr.then(r => {
    // пометка могла пропасть (возврат резервной копии в этом сеансе) — проверить при следующем чтении
    migr = null;
    return r;
  });
};

async function load() {
  await ensure();
  const R = await api.kvGet(REG, null);
  if (!R) return null;
  const camps = R.camps || [],
    subs = new Map(),
    got = await Promise.all(camps.map(c => Parts.load(keyOf(c), 'scenes')));
  camps.forEach((c, i) => subs.set(c, got[i] || { scenes: [] }));
  const camp = R.camp || '',
    o = { ...(R.shared || {}), scenes: [], camp, byCamp: {} };
  for (const [c, sub] of subs) {
    // сцена без пометки кампании в хранилище кампании — этой кампании
    for (const s of sub.scenes || []) if (campOf(s) !== c) s.camp = c;
    o.scenes.push(...(sub.scenes || []));
    if (c === camp) Object.assign(o, pickPer(sub));
    else o.byCamp[c] = pickPer(sub);
  }
  SUBS.set(o, subs);
  return o;
}
async function save(o) {
  await ensure();
  let subs = SUBS.get(o);
  if (!subs) SUBS.set(o, (subs = new Map()));
  const camp = o.camp || '',
    by = new Map([...subs.keys()].map(c => [c, []]));
  for (const s of o.scenes || []) {
    const c = campOf(s);
    if (!by.has(c)) by.set(c, []);
    by.get(c).push(s);
  }
  if (!by.has(camp)) by.set(camp, []);
  const jobs = [];
  let n = 0;
  for (const [c, L] of by) {
    let sub = subs.get(c);
    if (!sub) {
      // кампания, которой не было у этого объекта: на диске ее хранилище могло появиться без него
      sub = (await Parts.load(keyOf(c), 'scenes')) || { scenes: [] };
      const mine = new Set(L.map(s => s.id));
      L.push(...sub.scenes.filter(s => !mine.has(s.id)));
      subs.set(c, sub);
    }
    sub.scenes = L;
    const per = c === camp ? pickPer(o) : (o.byCamp || {})[c];
    if (per) {
      for (const k of PER) delete sub[k];
      Object.assign(sub, per);
    }
    jobs.push(Parts.saveNow(keyOf(c), 'scenes', sub).then(k => (n += k)));
  }
  await Promise.all(jobs);
  // список кампаний, открытая кампания и общие поля: запись только при изменении (слиянием со списком на диске)
  const shared = {};
  for (const [k, v] of Object.entries(o)) if (!PER.includes(k) && !['scenes', 'camp', 'byCamp'].includes(k)) shared[k] = v;
  const R = (await api.kvGet(REG, null)) || { v: 1, camps: [] },
    camps = [...new Set([...(R.camps || []), ...by.keys()])],
    nr = { v: 1, camps, camp, shared };
  if (JSON.stringify(nr) !== JSON.stringify({ v: R.v, camps: R.camps, camp: R.camp, shared: R.shared })) {
    await api.kvSet(REG, nr);
    n++;
  }
  return n;
}
// смена кампании на открытом столе: поля прежней кампании — в byCamp, поля новой — наверх
function switchCamp(o, id) {
  const was = o.camp || '';
  id = id || '';
  if (was === id) return;
  o.byCamp = o.byCamp || {};
  o.byCamp[was] = pickPer(o);
  for (const k of PER) delete o[k];
  Object.assign(o, o.byCamp[id] || {});
  delete o.byCamp[id];
  o.camp = id;
}
// сцены другой кампании для «Взять из другой кампании» (только чтение)
async function campScenes(camp) {
  await ensure();
  const sub = await Parts.load(keyOf(camp), 'scenes');
  return (sub && sub.scenes) || [];
}
async function camps() {
  await ensure();
  const R = await api.kvGet(REG, null);
  return (R && R.camps) || [];
}
Parts.virt.table = { load, save };
const TableStore = { keyOf, switchCamp, campScenes, camps, migrate: ensure, PER };
reg({ TableStore: () => TableStore });
export { TableStore };
