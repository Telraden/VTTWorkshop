// Текущий маневр GURPS (Basic Set, с. 363–366) — один выбор в листе, мини-листе и строке трекера инициативы.
// Маневр живет на токене персонажа на открытой сцене стола (t.man); все места показывают и меняют одно и то же.
import { G$, reg } from './reg.js';
import { esc, toast } from './util.js';
import { TS } from './table-state.js';
import { MAN, manText } from './combat.js';

// токены персонажа на текущей сцене (или один токен по номеру)
const toksOf = (charId, tokId) => (TS.sc ? TS.sc.tokens.filter(t => (tokId ? t.id === tokId : charId && t.charId === charId)) : []);
const manOf = (charId, tokId) => {
  const t = toksOf(charId, tokId)[0];
  return t ? t.man || '' : null;
};
// выпадающий список: charId — персонаж (лист, мини-лист), tokId — токен (трекер). Без токена на сцене — ничего
function manPickHTML(charId, tokId = '', cls = '') {
  const cur = manOf(charId, tokId);
  if (cur === null) return '';
  return `<select class="man-pick ${cls}" data-cman="${esc(tokId ? 't:' + tokId : 'c:' + charId)}" data-tip="Текущий маневр (Basic Set, с. 363–366)" aria-label="Маневр">${Object.entries(
    MAN
  )
    .map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''} data-tip="${esc(manText(k))}">${esc(v[0])}</option>`)
    .join('')}</select>`;
}
function setMan(key, v) {
  const [kind, id] = [key.slice(0, 1), key.slice(2)],
    L = kind === 't' ? toksOf('', id) : toksOf(id);
  if (!L.length) return toast('Токена персонажа нет на открытой сцене стола', 'bad');
  for (const t of L) {
    if (v) t.man = v;
    else delete t.man;
  }
  const T = G$.Table && G$.Table.kit;
  if (T && T.save) T.save();
  if (T && T.draw) T.draw();
  if (T && T.panel && TS.sel && L.includes(TS.sel)) T.panel();
  if (v && manText(v)) toast(`${L[0].name || 'Токен'}: ${MAN[v][0]} — ${manText(v)}`);
  // остальные места с этим же маневром показывают новый выбор
  document.querySelectorAll('select[data-cman]').forEach(s => {
    const k = s.dataset.cman;
    if (
      k === key ||
      (k.startsWith('c:') && L.some(t => t.charId === k.slice(2))) ||
      (k.startsWith('t:') && L.some(t => t.id === k.slice(2)))
    )
      s.value = v;
  });
}
document.addEventListener('change', e => {
  const s = e.target.closest && e.target.closest('select[data-cman]');
  if (!s) return;
  e.stopPropagation();
  setMan(s.dataset.cman, s.value);
});

// лист и мини-лист подключены раньше стола — берут выбор маневра через реестр
reg({ ManPick: () => ({ html: manPickHTML, of: manOf, set: setMan }) });
export { manPickHTML, manOf, setMan };
