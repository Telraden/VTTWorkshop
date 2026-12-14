import { TS } from './table-state.js';
import { HTM, esc, icon, uid } from './util.js';
// Стол: несколько боевых встреч на одной сцене и переключение между ними (как список встреч в Foundry).
// Идущая встреча живет в sc.combat (его читают трекер, лента игроков, звук, правила движения); остальные лежат в
// sc.encs = [{ id, name, combat }] — у текущей combat пуст, ее id в sc.enc. У старых сцен списка нет: встреча одна.
// VTT Workshop © Sardor Isakhodjaev
const blank = () => ({ on: false, round: 1, mode: 'pass', list: [], active: null });
// список встреч для показа; сцена при этом не меняется
function list(sc = TS.sc) {
  if (!sc) return [];
  if (!Array.isArray(sc.encs) || !sc.encs.length) return [{ id: '', name: 'Встреча 1', cur: true, combat: sc.combat }];
  return sc.encs.map(e => ({ id: e.id, name: e.name, cur: e.id === sc.enc, combat: e.id === sc.enc ? sc.combat : e.combat || blank() }));
}
// завести список (первая запись — текущая встреча)
function ensure(sc = TS.sc) {
  if (!Array.isArray(sc.encs) || !sc.encs.length) {
    const id = uid();
    sc.encs = [{ id, name: 'Встреча 1', combat: null }];
    sc.enc = id;
  }
  if (!sc.encs.some(e => e.id === sc.enc)) {
    const e = sc.encs.find(x => !x.combat) || sc.encs[0];
    sc.enc = e.id;
    if (e.combat) {
      sc.combat = e.combat;
      e.combat = null;
    }
  }
  return sc.encs;
}
// перейти к встрече: текущая откладывается как есть (раунд, очередь, чей ход)
function go(id, sc = TS.sc) {
  if (!Array.isArray(sc.encs)) return false;
  ensure(sc);
  const to = sc.encs.find(e => e.id === id),
    cur = sc.encs.find(e => e.id === sc.enc);
  if (!to || to === cur) return false;
  if (cur) cur.combat = sc.combat;
  sc.combat = to.combat || blank();
  to.combat = null;
  sc.enc = to.id;
  return true;
}
function add(name, sc = TS.sc) {
  ensure(sc);
  const e = { id: uid(), name: name || 'Встреча ' + (sc.encs.length + 1), combat: blank() };
  sc.encs.push(e);
  go(e.id, sc);
  return e;
}
// следующая или предыдущая по кругу
function cycle(dir, sc = TS.sc) {
  const L = list(sc);
  if (L.length < 2) return false;
  const i = L.findIndex(e => e.cur);
  return go(L[(i + dir + L.length) % L.length].id, sc);
}
function rename(id, name, sc = TS.sc) {
  ensure(sc);
  const e = sc.encs.find(x => x.id === (id || sc.enc));
  if (e && name) e.name = name;
  return !!e;
}
// убрать встречу; последняя не убирается, а очищается
function remove(id, sc = TS.sc) {
  ensure(sc);
  id = id || sc.enc;
  if (sc.encs.length < 2) {
    sc.combat = blank();
    return true;
  }
  if (id === sc.enc) {
    const i = sc.encs.findIndex(e => e.id === id);
    go(sc.encs[i ? i - 1 : 1].id, sc);
  }
  sc.encs = sc.encs.filter(e => e.id !== id);
  return true;
}
const stateOf = c => (c.on ? `идет, раунд ${c.round}` : (c.list || []).length ? 'остановлена' : 'не начата');
// строка выбора встречи во вкладке «Бой»
function barHTML(sc = TS.sc) {
  const L = list(sc),
    many = L.length > 1;
  return HTM`<div class="tb-enc" role="group" aria-label="Боевые встречи">\
    <button type="button" class="x" data-tenc="prev" data-tip="Предыдущая встреча"${many ? '' : ' disabled'} aria-label="Предыдущая встреча">${icon('u-chevron-left')}</button>\
    <select data-tencsel="1" data-tip="Боевая встреча: у каждой своя очередь хода и свой раунд" aria-label="Боевая встреча">${L.map(
      e =>
        `<option value="${esc(e.id)}"${e.cur ? ' selected' : ''}>${esc(e.name)} — ${stateOf(e.combat)}${(e.combat.list || []).length ? ', участников ' + e.combat.list.length : ''}</option>`
    ).join('')}</select>\
    <button type="button" class="x" data-tenc="next" data-tip="Следующая встреча"${many ? '' : ' disabled'} aria-label="Следующая встреча">${icon('u-chevron-right')}</button>\
    <button type="button" class="x" data-tenc="add" data-tip="Новая встреча: текущая остается как есть, к ней можно вернуться" aria-label="Новая встреча">${icon('plus')}</button>\
    <button type="button" class="x" data-tenc="ren" data-tip="Переименовать встречу" aria-label="Переименовать встречу">${icon('u-edit')}</button>\
    <button type="button" class="x" data-tenc="del" data-tip="${many ? 'Убрать эту встречу' : 'Очистить встречу'}" aria-label="Убрать встречу">${icon('delete')}</button></div>`;
}
const Enc = { list, ensure, go, add, cycle, rename, remove, barHTML, blank };
export { Enc };
