// Выбор стартовых заклинаний и тотема АвПП окном (мастер создания, шаг «Концепция»):
// - заклинание «на выбор» — весь список класса по школам, поиск, уровень при одном очке, цена и требования (с Дарованной силой
//   или Магичностью персонажа); недоступные показаны серыми с причиной;
// - тотем посвящения — четыре стихии, у каждой один начальный тотем (`rules.startTotem` в данных сеттинга); остальные
//   тотемы стихии показаны списком «изучаются позже».
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, esc } from './util.js';
import { COL_RU, SCL_RU } from './spell-cols.js';

const ELEM_RU = { Земли: 'Земля', Огня: 'Огонь', Воды: 'Вода', Воздуха: 'Воздух' };
const nice = s => String(s || '').replace(/\s*\(.*\)$/, '');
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
  const { S, d, set, cur, done } = o,
    G = G$.GURPS4,
    R = G$.Rules,
    CS = G.classSpells(S, d),
    K = G.calc(d),
    lib = (S.lib || {}).spells || [];
  // кандидаты: весь список класса; набор с «школами» — еще и его школы и добавки
  const inSet = s => (set.colleges || []).some(c => String(s.college).includes(c)) || (set.extra || []).includes(s.name);
  const L = lib
    .filter(s => (CS ? CS.ok(s) : true) || inSet(s))
    .map(s => {
      let lv = null,
        pre = { ok: true, txt: '' };
      try {
        lv = G.skillLevel(d, { ...s, points: set.pts || 1, _spell: true }, K).lvl;
        pre = G.spellPre(S, d, K, s);
      } catch (er) {
        /* запись без нужных полей — без уровня и требований */
      }
      const cols = (s.college || []).map(String),
        mine = CS && CS.colleges ? cols.find(c => CS.colleges.includes(c)) : '';
      return { s, lv, pre, cols, col: mine || cols[0] || '', ru: G.ruName ? G.ruName(S, 'p', s) : s.name };
    })
    .sort((a, b) => (COL_RU[a.col] || a.col).localeCompare(COL_RU[b.col] || b.col, 'ru') || a.ru.localeCompare(b.ru, 'ru'));
  const cols = {};
  L.forEach(x => x.cols.forEach(c => (cols[c] = (cols[c] || 0) + 1)));
  const st = { q: '', col: '' };
  const box = R.modal(
    HTM`<h2>Заклинание на выбор</h2><p class="small muted">Весь список заклинаний класса. Серые — пока недоступны: причина написана под названием.</p>\
      <div class="row gap"><input type="search" class="avp-q" placeholder="Поиск по названию" aria-label="Поиск"><label class="f sm"><select class="avp-c"><option value="">Все школы (${L.length})</option>${Object.keys(
        cols
      )
        .sort((a, b) => (COL_RU[a] || a).localeCompare(COL_RU[b] || b, 'ru'))
        .map(c => `<option value="${esc(c)}">${esc(COL_RU[c] || c)} (${cols[c]})</option>`)
        .join('')}</select></label></div><ul class="avp-list"></ul>`,
    'wide avp'
  );
  const ul = box.querySelector('.avp-list'),
    draw = () => {
      const q = st.q.toLowerCase(),
        P = L.filter(x => (!st.col || x.cols.includes(st.col)) && (!q || (x.ru + ' ' + x.s.name).toLowerCase().includes(q))).slice(0, 300);
      ul.innerHTML = P.map(x => {
        const bad = x.pre.ok === false;
        return `<li class="avp-row${bad ? ' off' : ''}${cur === x.s.id ? ' on' : ''}"><div><b>${esc(x.ru)}</b> <small class="muted">${esc(nice(x.s.name) === x.ru ? '' : x.s.name)}</small><br><small class="muted">${esc(x.cols.map(c => COL_RU[c] || c).join(' и ') || '—')} · ${esc(SCL_RU[String(x.s.spell_class || '').split(/[;/ ]/)[0]] || x.s.spell_class || '')} · ${/vh/i.test(x.s.difficulty || '') ? 'очень трудное' : 'трудное'} · цена ${esc(x.s.casting_cost || '—')}${x.lv != null ? ' · уровень ' + x.lv : ''}</small>${
          x.pre.txt ? `<br><small class="${bad ? 'bad' : 'muted'}">Нужно: ${esc(x.pre.txt)}${bad ? ' — не выполнено' : ''}</small>` : ''
        }</div><button type="button" class="btn ghost sm" data-avp-v="${esc(x.s.id)}"${bad ? ' disabled' : ''}>${cur === x.s.id ? 'Выбрано' : 'Выбрать'}</button></li>`;
      }).join('');
      if (!P.length) ul.innerHTML = '<li class="muted">Ничего не найдено.</li>';
    };
  draw();
  box.querySelector('.avp-q').addEventListener('input', e => {
    st.q = e.target.value;
    draw();
  });
  box.querySelector('.avp-c').addEventListener('change', e => {
    st.col = e.target.value;
    draw();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-avp-v]');
    if (!b || b.disabled) return;
    const m = box.closest('#mdl');
    if (m) m.remove();
    done(b.dataset.avpV);
  });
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
  return out;
}
const AvPick = { open, label, startOf, learnInfo };
reg({ AvPick: () => AvPick });
export { AvPick };
