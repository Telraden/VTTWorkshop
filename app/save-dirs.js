// Куда сохранять файлы на компьютере (раскладка по папкам; путь строит main.js, savePath).
// Корень (по умолчанию «Документы\VTT Workshop», меняется в настройках) → кампания (без кампании — «Общее») →
// вид файла → группы из самого приложения:
//   Персонажи / «Персонажи игроков» или «НПС и враги» / папка персонажа на столе
//   Листы PDF / имя персонажа;  Токены / имя персонажа или «Без персонажа»
//   Карты и картинки / Картограф;  Сцены / папка сцены;  Лор / папка записи;  Хроника и тексты / год-месяц
//   Чат / год-месяц;  Таблицы;  Шаблоны листов;  Резервные копии — общая папка вне кампаний
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';

const book = id => (id && G$.Lore && G$.Lore.book ? G$.Lore.book(id) : null);
// кампания: явная, у персонажа, у открытого стола, выбранная на главной
function campOf(o = {}) {
  if (o.camp) return o.camp;
  const c = o.char;
  if (c) {
    const B = book(c.campId);
    if (B) return B.name;
    if (c.campaign) return c.campaign;
  }
  const B = book(o.campId);
  if (B) return B.name;
  const T = G$.Table && G$.Table._dbg ? G$.Table._dbg() : null;
  if (T && T.ts && T.ts.root && T.ts.root.isConnected && T.store && T.store.camp) {
    const B2 = book(T.store.camp);
    if (B2) return B2.name;
  }
  const H = G$.homeState;
  if (H && H.camp && H.camp !== '-') return H.camp;
  const st = G$.state;
  if (st && st.char) {
    const B3 = book(st.char.campId);
    if (B3) return B3.name;
    if (st.char.campaign) return st.char.campaign;
  }
  return '';
}
// папка элемента в списках стола (персонажи, сцены, журнал): store.dirs[kind]
function dirName(kind, id) {
  const T = G$.Table && G$.Table._dbg ? G$.Table._dbg() : null,
    D = T && T.store && T.store.dirs && T.store.dirs[kind];
  if (!D || !id) return '';
  const fid = (D.of || {})[id],
    f = fid && (D.f || []).find(x => x.id === fid);
  return f ? f.name : '';
}
const ym = () => new Date().toISOString().slice(0, 7);
const npcOf = c => !!(c && (c.npc || (c.tags || []).some(t => /враг|нпс|npc/i.test(t))));
// where для api: kind — вид файла (char, pdf, token, map, scene, lore, chron, chat, table, sheet, img, backup)
function where(kind, o = {}) {
  const c = o.char || null,
    sub = [];
  if (kind === 'char') {
    sub.push(npcOf(c) ? 'НПС и враги' : 'Персонажи игроков');
    const d = c && dirName('actors', c.id);
    if (d) sub.push(d);
  } else if (kind === 'pdf' || kind === 'token') {
    sub.push((c && c.name) || o.name || (kind === 'token' ? 'Без персонажа' : 'Без имени'));
  } else if (kind === 'map') sub.push('Картограф');
  else if (kind === 'scene') {
    const d = dirName('scenes', o.id);
    if (d) sub.push(d);
  } else if (kind === 'lore') {
    const d = o.group || dirName('journal', o.id);
    if (d) sub.push(d);
  } else if (kind === 'chron' || kind === 'chat') sub.push(ym());
  return { camp: campOf(o), kind, sub };
}
const SaveDirs = { where, campOf, dirName };
reg({ SaveDirs: () => SaveDirs });
export { SaveDirs };
