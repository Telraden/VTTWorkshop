import { G$ } from './reg.js';
import { needIn } from './lazy.js';
import { Net } from './data-io.js';
// Экран «Стол»: какой стол открыть и что с ним делать, когда данные поменяли в другом окне (вынесено из app.js 27.12.2026).
// Сам стол — ленивый модуль table.js.
// VTT Workshop © Sardor Isakhodjaev
// состояние сети — у оболочки: копия в net.js отстает, и подключившийся видел свой стол с кнопками ведущего (27.12.2026)
const netNow = () => (Net.has('status') ? Net.send('status').catch(() => null) : null);
// cv — место экрана, camp — заданная кампания; enterTable.last — кампания стола, открытая в этой вкладке; own — после своего стола (хлебные крошки)
async function enterTable(cv, camp, own) {
  const ns = await netNow();
  if (!cv.isConnected) return;
  const host = ns && ns.host && ns.host.on;
  // заданная кампания, иначе та, что была открыта в этой вкладке, иначе кампания идущей игры
  const tc = camp ?? enterTable.last ?? ((host && ns.host.campId) || undefined);
  if (tc !== undefined) enterTable.last = tc;
  // игрок в сетевой игре: стол ведущего с правами игрока (свои сцены вернутся, когда он отключится)
  return needIn(cv, 'table', ({ Table }) =>
    ns && ns.client && ns.client.on && !host && Table.openNet ? Table.openNet(cv) : Table.open(cv, tc).then(r => (own(), r))
  );
}
// Стол уже на экране: он обновляется на месте, а не собирается заново (решение автора 27.12.2026: «стол не собирается заново —
// вот над этим бы поработать»). Холст, вид карты, выделение, окна и 3D остаются. Полная сборка — только когда стола на экране
// нет, выбрана другая кампания или свой стол сменился столом ведущего (вход в игру и выход из нее).
// camp — заданная кампания, nav — переход на «Стол» (сцены и персонажи перечитываются с диска); без него — общая перерисовка
// экрана (отдых, передача вещи, покупка…): данные в памяти уже новые. Ответ true — собирать нечего
async function renewTable(camp, nav) {
  const X = G$.Table && G$.Table.now ? G$.Table : null,
    ts = X && X.now().ts,
    here = () => ts.root && ts.root.isConnected && ts.root.id === 'cv' && !!ts.root.querySelector('.tb');
  if (!ts || !X.reread || !ts.sc || !here()) return false;
  const ns = await netNow(),
    cl = !!(ns && ns.client && ns.client.on && !(ns.host && ns.host.on));
  if (!here() || cl !== !!ts.netp) return false;
  if (!cl && camp !== undefined && camp !== null && camp !== (X.now().store.camp || '')) return false;
  if (nav) {
    const sid = ts.sc.id;
    await (cl ? X.netFresh() : X.reread(camp ?? undefined));
    if (!here()) return true;
    if (ts.sc.id !== sid) X.kit.fit();
  }
  ts.dirtyVis = true;
  X.kit.panel();
  X.kit.draw();
  X.kit.push();
  return true;
}
export { enterTable, renewTable };
