// Всплывающий текст над токеном (как в Foundry при уроне и состояниях): «−7», «+3», «Шок», «Без сознания».
// Ведущий кладет запись в сцену (sc._flt, живет несколько секунд) — у игроков она всплывает со следующей сценой.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { TS } from './table-state.js';

const LIVE = 4000,
  seen = new Set();
function show(f) {
  if (!TS.cv || !TS.sc || seen.has(f.id)) return;
  seen.add(f.id);
  const t = TS.sc.tokens.find(x => x.id === f.tid);
  if (!t || (t.hidden && TS.player)) return;
  const K = G$.Table && G$.Table.kit,
    cell = TS.sc.grid.size,
    c = K && K.tc ? K.tc(t) : [t.x + ((t.size || 1) * cell) / 2, t.y + ((t.size || 1) * cell) / 2],
    r = TS.cv.getBoundingClientRect(),
    x = r.left + c[0] * TS.view.s + TS.view.x,
    y = r.top + c[1] * TS.view.s + TS.view.y - ((t.size || 1) * cell * TS.view.s) / 2;
  const el = document.createElement('div');
  el.className = 'tb-float';
  el.textContent = f.text;
  el.style.cssText = `left:${x}px;top:${y}px;color:${f.color || '#fff'}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}
// текст над токеном: у себя сразу, игрокам — со сценой
function float(t, text, color) {
  if (!t || !text || !TS.sc) return;
  const f = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    tid: t.id,
    text: String(text).slice(0, 40),
    color,
    at: Date.now(),
  };
  show(f);
  if (!TS.player) {
    TS.sc._flt = [...(TS.sc._flt || []).filter(x => Date.now() - x.at < LIVE), f];
  }
}
// у игроков (и в другом окне): новые записи сцены
setInterval(() => {
  const L = TS.sc && TS.sc._flt;
  if (!L || !TS.root || !TS.root.isConnected) return;
  for (const f of L) if (Date.now() - f.at < LIVE) show(f);
}, 300);
// состояние наложено или снято — его название над токеном (holder — данные персонажа или сам статист)
const tokOf = h =>
  TS.sc && TS.sc.tokens.find(t => t === h || (t.charId && TS.chars && TS.chars[t.charId] && TS.chars[t.charId].data === h));
if (G$.bus) {
  G$.bus.on('condAdd', e => {
    const t = tokOf(e.h);
    if (t && TS.root && TS.root.isConnected) float(t, e.name || e.id, '#ffd166');
  });
  G$.bus.on('condRemove', e => {
    const t = tokOf(e.h),
      C = G$.Conds,
      nm = C ? (C.def(C.eng(t && t.charId && TS.chars[t.charId] ? TS.chars[t.charId].system : TS.sc && TS.sc.csys), e.id) || {}).name : '';
    if (t && TS.root && TS.root.isConnected) float(t, '− ' + (nm || e.id), '#9fb3bf');
  });
}
const TableFloat = { float };
reg({ TableFloat: () => TableFloat });
export { TableFloat };
