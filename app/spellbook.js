// Книга заклинаний GURPS и АвПП (как в WoW): окно поверх экрана на общем каркасе book-frame.js. Справа закладки по школам,
// которые есть у персонажа, на странице — заклинания значками в рамке цвета школы урона, внизу страницы со стрелками.
// Поиск по названию и фильтры: вид заклинания, только атакующие, список (пул). Щелчок — карточка заклинания внизу
// (школа, цена, время, длительность, описание и текст книги) с теми же кнопками сотворения, энергии и ресурса «⚡», что в
// листе (SpellCast.controls: бросок, урон, списание — общий код). Двойной щелчок — сотворить, правая кнопка — меню записи,
// как в листе (описание, изменить, порядок, убрать). Вкладка «Заклинания» листа остается как была.
// Открывается кнопкой с data-sbook (вкладка «Заклинания» листа, окно персонажа на столе).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon, smartHit } from './util.js';
import { BookFrame } from './book-frame.js';
import { COL_RU, SCL_RU, sclRu, spRu, resRu } from './spell-cols.js';
import { BookView } from './book-view.js';
import { gurpsy, chCap } from './sys-ui.js';
import { Sel } from './ui-select.js';

const G = () => G$.GURPS4;
const SC = () => G$.SpellCast;
// цвет рамки значка: школа урона АвПП (путеводитель 10.3); у GURPS — по школе заклинания, только для вида
const COL_TINT = {
  Fire: 'fire',
  Water: 'frost',
  Air: 'nature',
  Weather: 'nature',
  Earth: 'nature',
  Plant: 'nature',
  Animal: 'nature',
  Healing: 'holy',
  'Light & Darkness': 'holy',
  Necromancy: 'shadow',
  'Mind Control': 'shadow',
  Gate: 'arcane',
  Meta: 'arcane',
  Enchantment: 'arcane',
};
const SCH_RU = { fire: 'Огонь', frost: 'Лед', nature: 'Природа', arcane: 'Тайная магия', shadow: 'Тьма', holy: 'Свет', phys: 'Физическая' };
const schoolOf = (s, ch) => {
  const AS = G$.AvSchools,
    av = chCap(ch, 'schools') && AS ? AS.spellSchool(s, ch) : '';
  if (av) return { k: av, av: 1 };
  return { k: COL_TINT[(s.college || [])[0]] || '', av: 0 };
};
const schoolName = id => {
  const L = (G$.AvSchools && G$.AvSchools.list()) || [];
  return (L.find(x => x.id === id) || {}).name || SCH_RU[id] || '';
};
const ruOf = (S, s) => (G().ruName && G().ruName(S, 'p', s)) || s.name;
const descText = (S, s) => [...new Set([s.local_notes, s.notes, s.text, G().descOf(S, s)].filter(Boolean).map(String))].join('\n\n');
const lvlOf = (D, s, K) => G().skillLevel(D, { ...s, _spell: true }, K).lvl;
const isAtk = s => !!(G$.SpellDmg && G$.SpellDmg.spellDmg(s));
// все заклинания персонажа с номером в D.spells, по выбранной школе и фильтрам
function listOf(c) {
  const { D, S, st } = c,
    all = (D.spells || []).map((s, ix) => ({ s, ix })).filter(x => x.s);
  return all
    .filter(x => st.tab === 'all' || !st.tab || (x.s.college || []).map(String).includes(st.tab))
    .filter(x => !st.cls || String(x.s.spell_class || '').includes(st.cls))
    .filter(x => !st.atk || isAtk(x.s))
    .filter(x => st.pool == null || st.pool === '*' || (x.s.pool || '') === st.pool)
    .filter(x => !st.q || smartHit([ruOf(S, x.s), x.s.name, (x.s.college || []).map(k => COL_RU[k] || k).join(' ')].join(' '), st.q))
    .sort((a, b) => ruOf(S, a.s).localeCompare(ruOf(S, b.s), 'ru'));
}
function tabs(c) {
  const { D, S } = c;
  if (!S || !G()) return [];
  const n = {};
  (D.spells || []).forEach(s => s && (s.college || []).forEach(k => (n[k] = (n[k] || 0) + 1)));
  return [
    { k: 'all', label: 'Все', ic: icon('u-spellbook'), n: (D.spells || []).filter(Boolean).length },
    ...Object.keys(n)
      .sort((a, b) => (COL_RU[a] || a).localeCompare(COL_RU[b] || b, 'ru'))
      .map(k => ({ k, label: COL_RU[k] || k, ic: G().iconOf(S, 'p', { name: '', college: [k] }), n: n[k] })),
  ];
}
// запасы: ЕУ и счетчики персонажа, которыми платятся заклинания (только показать; править — в листе)
function pools(c) {
  const { D } = c,
    K = G().calc(D),
    fp = `<span class="sb-res" data-tip="Единицы усталости"><small>ЕУ</small> <b>${K.fpCur != null ? K.fpCur : K.fp}</b>/${K.fp}</span>`,
    rs = (D.res || [])
      .filter(r => r.rsv)
      .map(
        r =>
          `<span class="sb-res" style="--rc:${G().resColor ? G().resColor(r.name) : '#7aa7ff'}"><small>${esc(r.name)}</small> <b>${Number(r.v) || 0}</b>/${esc(String(r.max))}</span>`
      )
      .join('');
  return fp + rs;
}
function bar(c) {
  const { D, st } = c,
    L = (D.spells || []).filter(Boolean),
    kinds = [
      ...new Set(
        L.flatMap(s => String(s.spell_class || '').split(/\/|;\s*|\s+or\s+/))
          .map(x => x.trim())
          .filter(k => SCL_RU[k])
      ),
    ],
    P = D.pools || [];
  return (
    `<div class="sb-bar frow"><input type="search" class="sb-q" data-sbq value="${esc(st.q || '')}" placeholder="Найти заклинание" aria-label="Поиск по заклинаниям персонажа">` +
    (kinds.length > 1
      ? `<select data-sbcls aria-label="Вид заклинания"><option value="">Все виды</option>${kinds
          .map(k => `<option value="${esc(k)}"${st.cls === k ? ' selected' : ''}>${esc(SCL_RU[k])}</option>`)
          .join('')}</select>`
      : '') +
    (P.length
      ? `<select data-sbpool aria-label="Список заклинаний"><option value="*">Все списки</option><option value=""${st.pool === '' ? ' selected' : ''}>Общий список</option>${P.map(
          p => `<option value="${esc(p.id)}"${st.pool === p.id ? ' selected' : ''}>${esc(p.name)}</option>`
        ).join('')}</select>`
      : '') +
    (L.some(isAtk)
      ? `<label class="chk small"><input type="checkbox" data-sbatk${st.atk ? ' checked' : ''}><span>Атакующие</span></label>`
      : '') +
    `<span class="sp"></span><span class="sb-pools">${pools(c)}</span></div>`
  );
}
function cell(c, x) {
  const { D, S, st, ch } = c,
    s = x.s,
    sc = schoolOf(s, ch),
    K = G().calc(D),
    lv = lvlOf(D, s, K),
    sub = [sclRu(s.spell_class), sc.av ? schoolName(sc.k) : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="bf-cell sb-cell${st.sel === x.ix ? ' on' : ''}${lv == null ? ' off' : ''}" data-sbsel="${x.ix}" data-grec="p|${x.ix}" data-sch="${esc(
    sc.k
  )}" aria-pressed="${st.sel === x.ix}"><span class="bf-ic">${G().iconOf(S, 'p', s)}</span><span class="bf-tx"><b data-tip="${esc(descText(S, s))}">${esc(ruOf(S, s))}</b><small>${esc(
    sub
  )}</small></span><em class="bf-lv" data-tip="${lv == null ? 'Не выучено: нет нужного уровня или требований' : 'Бросок сотворения'}">${lv == null ? '—' : lv}</em></button>`;
}
// карточка выбранного заклинания: свойства, кнопки сотворения (общий код листа) и описание с текстом книги
function card(c) {
  const { D, S, st, ch } = c,
    s = st.sel != null ? (D.spells || [])[st.sel] : null;
  if (!s)
    return `<p class="muted small sb-hint">Выбери заклинание: карточка и сотворение появятся здесь. Двойной щелчок — сотворить сразу.</p>`;
  const ix = st.sel,
    sc = schoolOf(s, ch),
    K = G().calc(D),
    lv = lvlOf(D, s, K),
    row = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(v)}</dd></div>` : ''),
    ds = descText(S, s),
    fb = ds
      ? ds
          .split(/\n{2,}/)
          .map(p => `<p>${esc(p)}</p>`)
          .join('')
      : '<p class="muted">Описания нет.</p>';
  return `<div class="sb-card" data-grec="p|${ix}" data-sch="${esc(sc.k)}"><div class="sb-ch"><span class="bf-ic">${G().iconOf(S, 'p', s)}</span><span class="sb-cn">${G().nameHtml(
    S,
    'p',
    s
  )}</span><span class="sb-ctl">${lv == null ? '<span class="muted small">не выучено</span>' : SC() ? SC().controls(S, ch, s, ix) : ''}</span></div><dl class="sb-dl">${row(
    'Школа',
    (s.college || []).map(k => COL_RU[k] || k).join(', ')
  )}${row('Школа урона', sc.av ? schoolName(sc.k) : '')}${row('Вид', sclRu(s.spell_class))}${row('Сопротивление', resRu(s.resist))}${row('Цена', spRu(s.casting_cost))}${row(
    'Поддержание',
    spRu(s.maintenance_cost)
  )}${row('Время', spRu(s.casting_time))}${row('Длительность', spRu(s.duration))}${row('Очки', String(s.points || 0))}</dl>${
    SC() && (D.pools || []).length ? `<div class="sb-pool small">Список: ${SC().poolSel(ch, s, ix)}</div>` : ''
  }<div class="sb-desc">${BookView.block({ ref: s.reference, en: s.name, ru: ruOf(S, s), spell: true }, fb)}</div></div>`;
}
function view(c) {
  if (!c.ch) return '<p class="muted bf-empty">Персонаж не найден.</p>';
  if (!c.S || !G()) return '<p class="muted bf-empty">Система персонажа не загрузилась.</p>';
  const all = (c.D.spells || []).filter(Boolean);
  if (!all.length)
    return `<p class="muted bf-empty">Заклинаний пока нет. Их добавляют во вкладке «Заклинания» листа (кнопка «Добавить заклинание»).</p>`;
  const L = listOf(c);
  if (c.st.sel != null && !(c.D.spells || [])[c.st.sel]) c.st.sel = null;
  return (
    bar(c) +
    (L.length
      ? c.pager(L, x => cell(c, x), { h: 54 })
      : '<div class="bf-gw"><p class="muted bf-empty">Ничего не найдено. Сними фильтры или попробуй другое слово.</p></div>') +
    `<div class="sb-cardw">${card(c)}</div>`
  );
}
// выбрать без перерисовки страницы (двойной щелчок попадает в ту же кнопку)
// тот же выбор карточку не перерисовывает: вложенная энергия в поле остается до сотворения
function pick(c, ix) {
  if (ix != null && c.st.sel === ix && c.view.querySelector(`.sb-card[data-grec="p|${ix}"]`)) return;
  c.st.sel = ix;
  c.view.querySelectorAll('.sb-cell').forEach(b => {
    const on = Number(b.dataset.sbsel) === ix;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  const w = c.view.querySelector('.sb-cardw');
  if (w) w.morphHTML = card(c);
}
const castBtn = c => c.view.querySelector('.sb-card .sp-ctl button.roll:not(.sp-atk)');
BookFrame.register({
  id: 'spells',
  label: 'Заклинания',
  title: 'Книга заклинаний',
  icon: 'u-spellbook',
  can: ch => !!ch && gurpsy(ch.system),
  tabs,
  view,
  click(e, c) {
    const b = e.target.closest('[data-sbsel]');
    // повторный щелчок мышью по выбранному (не второй щелчок двойного, не Enter) и щелчок по пустому месту страницы —
    // снять выбор (ui-select.js, решение автора 15.12.2026)
    if (b) {
      const ix = Number(b.dataset.sbsel);
      // второй щелчок двойного отменяет снятие (двойной щелчок — сотворить)
      if (Sel.wait() || e.detail !== 1 || c.st.sel !== ix) return (pick(c, ix), true);
      Sel.soon(() => c.st.sel === ix && c.view.isConnected && pick(c, null));
      return true;
    }
    if (c.st.sel != null && e.target.closest('.bf-grid') && Sel.blank(e, '.sb-cell')) return (pick(c, null), true);
    return false;
  },
  dbl(e, c) {
    Sel.wait();
    const b = e.target.closest('[data-sbsel]');
    if (!b) return;
    pick(c, Number(b.dataset.sbsel));
    const r = castBtn(c);
    if (r) r.click();
  },
  // меню записи, как в листе: описание, изменить, дублировать, порядок, убрать
  menu(e, c) {
    const el = e.target.closest('[data-grec]');
    if (!el || e.target.closest('input, select, textarea') || !G$.SysUi.get('gurps4').recMenu) return;
    G$.SysUi.get('gurps4').recMenu(e, el, c.S, c.ch, () => SC() && SC().persist(c.ch));
  },
  input(e, c) {
    if (!e.target.matches('[data-sbq]')) return;
    c.st.q = e.target.value.trim();
    c.st.page = 0;
    c.redraw();
  },
  change(e, c) {
    const t = e.target;
    if (t.matches('[data-sbcls]')) c.st.cls = t.value;
    else if (t.matches('[data-sbpool]')) c.st.pool = t.value;
    else if (t.matches('[data-sbatk]')) c.st.atk = t.checked;
    else return;
    c.st.page = 0;
    c.redraw();
  },
  key(e, c) {
    // стрелки по значкам страницы, Enter на выбранном — сотворить
    const b = e.target.closest && e.target.closest('.sb-cell');
    if (!b) {
      if (e.key === 'Escape' && e.target.matches('[data-sbq]') && e.target.value) {
        e.stopPropagation();
        c.st.q = '';
        c.redraw();
        return true;
      }
      return false;
    }
    const L = [...c.view.querySelectorAll('.sb-cell')],
      i = L.indexOf(b),
      cols = Number(getComputedStyle(c.view.querySelector('.bf-grid')).getPropertyValue('--bf-cols')) || 1,
      d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (d) {
      const n = L[i + d];
      if (n) {
        e.preventDefault();
        n.focus();
        pick(c, Number(n.dataset.sbsel));
      }
      return true;
    }
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      pick(c, Number(b.dataset.sbsel));
      const r = castBtn(c);
      if (r) r.click();
      return true;
    }
    return false;
  },
});
// кнопка «Книга заклинаний» (лист, окно персонажа)
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-sbook]');
  if (!b) return;
  e.preventDefault();
  BookFrame.open('spells', { cid: b.dataset.cid || b.dataset.sbook, opener: b });
});
const SpellBook = { open: (cid, o = {}) => BookFrame.open('spells', { cid, ...o }) };
reg({ SpellBook: () => SpellBook });
export { SpellBook };
