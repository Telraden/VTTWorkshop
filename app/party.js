import { G$, reg } from './reg.js';
import { toast } from './util.js';
import { sysCap, capOf } from './sys-ui.js';
import { Schema } from './char-schema.js';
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
  // разовые переносы общего инвентаря — по номеру схемы p.schema (char-schema.js; шаги ниже)
  Schema.up('party', p, G$.GURPS4);
  return p;
}
// Переносы общего инвентаря (документ 'party'): ждут (ready), пока загружена система с нужным признаком (АвПП).
{
  const cap = k => G => !!(G && G._S && G._S.lib && sysCap(G._S, k));
  // устаревшие названия предметов АвПП
  Schema.add('party', {
    id: 'names',
    legacy: p => p.nameMig === 1,
    ready: cap('renames'),
    run(p, G) {
      G.renameList(
        G._S,
        p.stash.filter(e => e && e.it && capOf(e.sys, 'renames')).map(e => e.it)
      );
      p.nameMig = 1;
    },
  });
  // деньги АвПП разделены на 10 (0.042g): цены вещей общего инвентаря
  Schema.add('party', {
    id: 'coins10',
    legacy: p => p.coinMig === 1,
    ready: cap('coins'),
    run(p, G) {
      p.stash.filter(e => e && e.it && capOf(e.sys, 'coins')).forEach(e => G.coinDiv(G._S, e.it));
      p.coinMig = 1;
    },
  });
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
// партия вместе с персонажами и ответом на запрос игрока — одной операцией главного процесса (main.js data:tx,
// журнал): вещь не окажется и у персонажа, и в общем инвентаре после сбоя посередине (внешний аудит 2, п. 1).
// Ошибка — наружу (вызывающий отвечает игроку отказом и перечитывает партию); more — [{ char }], done — { rid, ok, text }
function saveTx(more = [], done = null) {
  const snap = JSON.parse(JSON.stringify(data || {}));
  const run = () => api.dataTx([{ kv: 'party', v: snap }, ...more], done);
  const p = chain.then(run, run);
  chain = p.then(
    () => {
      if (bad) toast('Партия сохранена: прежний сбой записи исправлен', 'ok');
      bad = false;
    },
    () => {}
  );
  if (G$.Net && G$.Net.partyChanged)
    p.then(
      () => G$.Net.partyChanged(),
      () => {}
    );
  return p;
}
// запрос игрока (вещи, партия): ответ пишется вместе с данными (net-done.js) — повтор после перезапуска ведущего
// не выполнится второй раз. Сбой записи — партия перечитывается с диска (в памяти — прежняя), ошибка — наружу
const reqTx = (e, more, text) =>
  saveTx(more, { rid: e.rid, ok: true, text }).catch(err =>
    reload().then(
      () => Promise.reject(err),
      () => Promise.reject(err)
    )
  );
const Party = {
  load,
  reqTx,
  reload,
  of,
  adopt,
  save,
  saveTx,
  get loaded() {
    return !!data;
  },
};
reg({ Party: () => Party });
export { Party };
