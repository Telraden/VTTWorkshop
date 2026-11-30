import { G$, reg } from './reg.js';
// Партия кампании (по мотивам «Партии» PF2e в Foundry): состав (персонажи, которых добавили в партию сами игроки
// или ведущий) и общий инвентарь. Хранится отдельно от сцен — ключ «party», по записи на кампанию
// (ключ записи — id книги кампании, '' — без кампании). Токен «Партия» на любой сцене кампании открывает ту же партию.
// Ведущий в сетевой игре рассылает состав и общий инвентарь игрокам после каждой перемены.

let data = null,
  loading = null;
async function load() {
  if (data) return data;
  if (!loading) loading = api.kvGet('party', null).then(d => (data = d && typeof d === 'object' ? d : {}));
  return loading;
}
// запись кампании (синхронно: после load)
function of(camp) {
  if (!data) data = {};
  const k = camp || '';
  const p = (data[k] = data[k] || {});
  p.members = Array.isArray(p.members) ? p.members : [];
  p.stash = Array.isArray(p.stash) ? p.stash : [];
  return p;
}
// перенос общего инвентаря из прежнего места (стол, до 0.038a) — один раз
function adopt(old) {
  if (!old || typeof old !== 'object') return false;
  let moved = false;
  for (const [k, L] of Object.entries(old))
    if (Array.isArray(L) && L.length) {
      of(k).stash.push(...L);
      moved = true;
    }
  return moved;
}
let chain = Promise.resolve();
// запись по очереди; после записи — рассылка игрокам (если идет сетевая игра)
function save() {
  const snap = JSON.parse(JSON.stringify(data || {}));
  chain = chain.then(() => api.kvSet('party', snap)).catch(e => console.error(e));
  if (G$.Net && G$.Net.partyChanged) G$.Net.partyChanged();
  return chain;
}
const Party = {
  load,
  of,
  adopt,
  save,
  get loaded() {
    return !!data;
  },
};
reg({ Party: () => Party });
export { Party };
