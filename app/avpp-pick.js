// Выбор стартовых заклинаний и тотема АвПП окном (мастер создания, шаг «Концепция»):
// - заклинание «на выбор» — весь список класса по школам, поиск, уровень при одном очке, цена и требования (с Дарованной силой
//   или Магичностью персонажа); недоступные показаны серыми с причиной;
// - тотем посвящения — четыре стихии, у каждой один начальный тотем (`rules.startTotem` в данных сеттинга); остальные
//   тотемы стихии показаны списком «изучаются позже».
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, esc } from './util.js';
import { COL_RU } from './spell-cols.js';

const ELEM_RU = { Земли: 'Земля', Огня: 'Огонь', Воды: 'Вода', Воздуха: 'Воздух' };
// стартовый тотем стихии: из данных сеттинга, иначе первый без требований к уровню силы
function startOf(X, set, elem) {
  const R = ((X || {}).rules || {}).startTotem || {},
    L = set.list.filter(t => t.elem === elem && !t.ds);
  return L.find(t => t.name === R[elem]) || L[0] || null;
}
function totemModal(o) {
  const { S, set, cur, done } = o,
    X = (S.lib || {}).setting,
    R = G$.Rules,
    els = [...new Set(set.list.map(t => t.elem))],
    note = (((X || {}).rules || {}).startTotem || {}).note || '';
  const cards = els
    .map(el => {
      const st = startOf(X, set, el),
        rest = set.list.filter(t => t.elem === el && t !== st);
      return HTM`<section class="avp-card${st && cur === st.name ? ' on' : ''}"><h3>${esc(ELEM_RU[el] || el)}</h3>\
        ${st ? `<p><b>${esc(st.name)}</b></p><p class="small">${esc(st.text)}</p><button type="button" class="btn" data-avp-v="${esc(st.name)}">${cur === st.name ? 'Выбрано' : 'Выбрать'}</button>` : '<p class="muted">Нет тотема.</p>'}\
        <details class="avp-more"><summary>Остальные тотемы стихии: ${rest.length}</summary><ul class="small muted">${rest
          .map(t => `<li><b>${esc(t.name)}</b>${t.ds ? ` (с Дарованной силы ${t.ds})` : ''} — ${esc(t.text)}</li>`)
          .join('')}</ul><p class="small muted">Изучаются позже, по ходу игры.</p></details></section>`;
    })
    .join('');
  const box = R.modal(
    HTM`<h2>Тотем посвящения</h2><p class="small muted">${esc(note || 'Первый тотем шаман делает при посвящении и выбирает стихию.')}</p><div class="avp-grid">${cards}</div>`,
    'wide avp'
  );
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-avp-v]');
    if (!b) return;
    const m = box.closest('#mdl');
    if (m) m.remove();
    done(b.dataset.avpV);
  });
}
function spellModal(o) {
  if (!G$.SpellBrowse) return;
  G$.SpellBrowse.open({ S: o.S, d: o.d, mode: 'pick', set: o.set, cur: o.cur, done: o.done, title: 'Заклинание на выбор' });
}
// o: { S, d, set, cur, done(value) }
function open(o) {
  if (!G$.Rules || !G$.Rules.modal || !o || !o.set) return;
  return o.set.choose === 'totem' ? totemModal(o) : spellModal(o);
}
// подпись на кнопке мастера: что выбрано
function label(S, set, cur) {
  if (!cur) return 'Выбрать…';
  if (set.choose === 'totem') return cur;
  const s = ((S.lib || {}).spells || []).find(x => x.id === cur);
  return s ? (G$.GURPS4.ruName ? G$.GURPS4.ruName(S, 'p', s) : s.name) : 'Выбрать…';
}
// строки «Заклинания класса» для карточки класса: чем платит сила, какие школы открыты, что закрыто (путеводитель АвПП)
function learnInfo(K) {
  const L = (K && K.learn) || null;
  if (!L) return [];
  const cols = [...new Set(L.colleges || [])].map(c => COL_RU[c] || c),
    out = [];
  if (L.power) out.push(['Сила для заклинаний', `${L.power}; нужный уровень каждого заклинания показан в окне выбора`]);
  const open = [
    cols.length ? 'школы: ' + cols.join(', ') : '',
    (L.spells || []).length ? `отдельные заклинания (${L.spells.length})` : '',
    L.like ? 'контроль элементалей' : '',
  ].filter(Boolean);
  if (open.length) out.push(['Заклинания открыты', open.join('; ') + (L.note ? '. ' + L.note : '')]);
  if (L.locked) out.push(['Заклинания закрыты', L.locked]);
  if ((L.techs || []).length) {
    out.push(['Техники заклинаний', (L.techsRu || L.techs).join(', ') + (L.techsNote ? '. ' + L.techsNote : '')]);
  }
  return out;
}
const AvPick = { open, label, startOf, learnInfo };
reg({ AvPick: () => AvPick });
export { AvPick };
