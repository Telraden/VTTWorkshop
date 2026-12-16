import { G$, reg } from './reg.js';
import { toast } from './util.js';
import { sysCap, capOf } from './sys-ui.js';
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
  // общий инвентарь: устаревшие названия предметов АвПП заменяются, когда система загружена (один раз на запись)
  const G = G$.GURPS4;
  if (G && G.renameList && sysCap(G._S, 'renames') && G._S.lib && p.nameMig !== 1) {
    G.renameList(
      G._S,
      p.stash.filter(e => e && e.it && capOf(e.sys, 'renames')).map(e => e.it)
    );
    p.nameMig = 1;
  }
  // деньги АвПП разделены на 10 (0.042g): цены вещей общего инвентаря — один раз
  if (G && G.coinDiv && sysCap(G._S, 'coins') && G._S.lib && p.coinMig !== 1) {
    p.stash.filter(e => e && e.it && capOf(e.sys, 'coins')).forEach(e => G.coinDiv(G._S, e.it));
    p.coinMig = 1;
  }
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
// перечитать с диска (партию могли поменять в другом окне): сначала дописать свое
async function reload() {
  await chain;
  data = null;
  loading = null;
  return load();
}
let chain = Promise.resolve(),
  bad = false;
// запись по очереди; после записи — рассылка игрокам (если идет сетевая игра)
function save() {
  const snap = JSON.parse(JSON.stringify(data || {}));
  // сбой записи — сообщение (прежде только консоль): данные остаются в памяти и запишутся при следующей перемене
  chain = chain
    .then(() => api.kvSet('party', snap))
    .then(() => {
      if (bad) toast('Партия сохранена: прежний сбой записи исправлен', 'ok');
      bad = false;
    })
    .catch(e => {
      console.error(e);
      if (!bad)
        toast(
          'Не удалось сохранить партию: ' +
            String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '') +
            '. Изменения пока только в памяти',
          'err'
        );
      bad = true;
    });
  if (G$.Net && G$.Net.partyChanged) G$.Net.partyChanged();
  return chain;
}
const Party = {
  load,
  reload,
  of,
  adopt,
  save,
  get loaded() {
    return !!data;
  },
};
reg({ Party: () => Party });
export { Party };
