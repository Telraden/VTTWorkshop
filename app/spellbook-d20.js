// Книга заклинаний D&D 5.5e (SRD) и PF2e (ORC) на общем каркасе book-frame.js — та же книга, что у GURPS и АвПП (spellbook.js),
// решение автора 22.12.2026 («все делаем»). Справа закладки по кругам (D&D) или рангам (PF2e), заговоры и фокусные отдельно;
// на странице — заклинания значками, внизу карточка: свойства, описание с переводом и кнопка «Сотворить».
// Сотворение — общий код окна персонажа (SpellCast5.ctl и SpellCast5.click в spell-cast-d20.js): ячейка или очко фокуса
// списываются сами, атака заклинанием бросается. Данные — только записи библиотеки системы (открытый контент), своих чисел нет.
// Открывается той же кнопкой data-sbook (BookFrame подбирает книгу по системе персонажа: alt: 'spells') и клавишей P.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon, smartHit } from './util.js';
import { BookFrame } from './book-frame.js';
import { Chars } from './data-io.js';
import { sysEngine } from './sys-ui.js';
import { Sel } from './ui-select.js';
import { trDesc, trHigher, trFind } from './tr-view.js';

const SC = () => G$.SpellCast5;
const d20 = ch => !!ch && ['dnd2024', 'pf2e'].includes(sysEngine(ch.system));
// цвет рамки значка — только для вида: школа D&D или первая традиция PF2e
const TINT = {
  Evocation: 'fire',
  Abjuration: 'holy',
  Necromancy: 'shadow',
  Illusion: 'arcane',
  Enchantment: 'arcane',
  Divination: 'frost',
  Conjuration: 'nature',
  Transmutation: 'nature',
  arcane: 'arcane',
  divine: 'holy',
  occult: 'shadow',
  primal: 'nature',
};
const TRAD = { arcane: 'Тайная', divine: 'Божественная', occult: 'Оккультная', primal: 'Природная' };
const SAVE = { fortitude: 'Стойкость', reflex: 'Реакция', will: 'Воля' };
// расчет и заклинания персонажа из библиотеки: x = { E, D, K, kind, SP } или null
const X = c => (c.ch && c.S && SC() ? SC().ctx(c.S, c.ch) : null);
const lvlOf = (x, s) => (x.kind === 'dnd' ? Number(s.level) || 0 : s.cantrip ? 0 : Number(s.rank) || 0);
// закладка заклинания: 'c' — заговоры, 'f' — фокусные (PF2e), иначе номер круга или ранга
const tabOf = (x, s) => (x.kind === 'pf2' && s.focus && !s.cantrip ? 'f' : lvlOf(x, s) ? String(lvlOf(x, s)) : 'c');
const unit = x => (x.kind === 'dnd' ? 'круг' : 'ранг');
const nmOf = (c, x, s) => (x.E.nm ? x.E.nm(c.S, 'spells', s) : s.name);
const tintOf = s => TINT[s.school] || TINT[(s.trad || [])[0]] || '';
const schoolOf = (x, s) =>
  x.kind === 'dnd' ? (x.E.schoolRu ? x.E.schoolRu(s.school) : s.school) || '' : (s.trad || []).map(t => TRAD[t] || t).join(', ');
// неподготовленные заклинания D&D (галочка листа, D.unprep): в книге остаются, но приглушены и не творятся
const unprep = (x, s) => x.kind === 'dnd' && !!s.level && (x.D.unprep || []).includes(s.id);

function listOf(c, x) {
  const st = c.st;
  return x.SP.filter(s => st.tab === 'all' || !st.tab || tabOf(x, s) === st.tab)
    .filter(s => !st.q || smartHit([nmOf(c, x, s), s.name, schoolOf(x, s), (s.traits || []).join(' '), trFind(s)].join(' '), st.q))
    .sort((a, b) => lvlOf(x, a) - lvlOf(x, b) || nmOf(c, x, a).localeCompare(nmOf(c, x, b), 'ru'));
}
function tabs(c) {
  const x = X(c);
  if (!x || !x.SP.length) return [];
  const n = {};
  x.SP.forEach(s => (n[tabOf(x, s)] = (n[tabOf(x, s)] || 0) + 1));
  const num = k => `<b class="sb5-tn" aria-hidden="true">${k}</b>`;
  return [
    { k: 'all', label: 'Все', ic: icon('u-spellbook'), n: x.SP.length },
    ...(n.c ? [{ k: 'c', label: 'Заговоры', ic: num('0'), n: n.c }] : []),
    ...Object.keys(n)
      .filter(k => /^\d+$/.test(k))
      .sort((a, b) => a - b)
      .map(k => ({ k, label: `${k} ${unit(x)}`, ic: num(k), n: n[k] })),
    ...(n.f ? [{ k: 'f', label: 'Фокусные', ic: num('Ф'), n: n.f }] : []),
  ];
}
function bar(c, x) {
  return `<div class="sb-bar frow"><input type="search" class="sb-q" data-sbq value="${esc(c.st.q || '')}" placeholder="Найти заклинание" aria-label="Поиск по заклинаниям персонажа"><span class="sp"></span><span class="sb-pools small">${esc(
    SC().head(x)
  )}</span></div>`;
}
function cell(c, x, s) {
  const on = c.st.sel === s.id,
    lv = lvlOf(x, s),
    foc = x.kind === 'pf2' && s.focus && !s.cantrip,
    sub = [schoolOf(x, s), foc ? 'фокус' : '', s.conc ? 'концентрация' : '', s.ritual ? 'ритуал' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="bf-cell sb-cell${on ? ' on' : ''}${unprep(x, s) ? ' off' : ''}" data-sbsel="${esc(s.id)}" data-sch="${esc(
    tintOf(s)
  )}" aria-pressed="${on}"><span class="bf-ic">${icon('u-spellbook')}</span><span class="bf-tx"><b>${esc(nmOf(c, x, s))}</b><small>${esc(sub)}</small></span><em class="bf-lv" data-tip="${
    lv ? `${lv} ${unit(x)}` : 'Заговор'
  }">${lv || '∞'}</em></button>`;
}
function card(c, x) {
  const s = c.st.sel != null ? x.SP.find(q => q.id === c.st.sel) : null;
  if (!s) return '<p class="muted small sb-hint">Выбери заклинание: карточка и сотворение появятся здесь. Двойной щелчок — сотворить.</p>';
  const lv = lvlOf(x, s),
    row = (t, v) => (v ? `<div><dt>${t}</dt><dd>${esc(String(v))}</dd></div>` : ''),
    area = s.area && s.area.type ? `${s.area.type} ${s.area.value || ''}`.trim() : '',
    props =
      x.kind === 'dnd'
        ? row('Круг', lv ? String(lv) : 'заговор') +
          row('Школа', schoolOf(x, s)) +
          row('Время', s.time) +
          row('Дистанция', s.range) +
          row('Компоненты', (s.comp || []).join(', ') + (s.mat ? ` (${s.mat})` : '')) +
          row('Длительность', s.dur) +
          row('Концентрация', s.conc ? 'да' : '') +
          row('Ритуал', s.ritual ? 'да' : '')
        : row('Ранг', s.cantrip ? 'заговор' : String(lv)) +
          row('Традиции', schoolOf(x, s)) +
          row('Действия', s.time) +
          row('Дистанция', s.range) +
          row('Область', area) +
          row('Цели', s.target) +
          row('Длительность', s.dur) +
          row('Спасбросок', s.save ? (SAVE[s.save] || s.save) + (s.basic ? ' (простой)' : '') : '') +
          row('Признаки', (s.traits || []).map(t => (x.E.trait ? x.E.trait(t) : t)).join(', '));
  return `<div class="sb-card" data-sch="${esc(tintOf(s))}"><div class="sb-ch"><span class="bf-ic">${icon('u-spellbook')}</span><span class="sb-cn">${esc(
    nmOf(c, x, s)
  )}${s.ruName && s.name !== nmOf(c, x, s) ? ` <small lang="en">${esc(s.name)}</small>` : ''}</span><span class="sb-ctl sp-ctl">${
    unprep(x, s) ? '<span class="muted small">не подготовлено</span>' : SC().ctl(c.S, c.ch, x, s)
  }</span></div><dl class="sb-dl">${props}</dl><div class="sb-desc">${trDesc(s) || '<p class="muted">Описания нет.</p>'}${trHigher(s)}</div></div>`;
}
function view(c) {
  if (!c.ch) return '<p class="muted bf-empty">Персонаж не найден.</p>';
  const x = X(c);
  if (!x) return '<p class="muted bf-empty">Система персонажа не загрузилась.</p>';
  if (!x.SP.length)
    return '<p class="muted bf-empty">Заклинаний пока нет. Их добавляют во вкладке «Заклинания» листа (кнопка «Добавить заклинание»).</p>';
  if (c.st.sel != null && !x.SP.some(s => s.id === c.st.sel)) c.st.sel = null;
  const L = listOf(c, x);
  return (
    bar(c, x) +
    (L.length
      ? c.pager(L, s => cell(c, x, s), { h: 54 })
      : '<div class="bf-gw"><p class="muted bf-empty">Ничего не найдено. Попробуй другое слово.</p></div>') +
    `<div class="sb-cardw">${card(c, x)}</div>`
  );
}
// выбрать без перерисовки страницы (двойной щелчок попадает в ту же кнопку)
function pick(c, id) {
  if (id != null && c.st.sel === id && c.view.querySelector('.sb-card')) return;
  c.st.sel = id;
  c.view.querySelectorAll('.sb-cell').forEach(b => {
    const on = b.dataset.sbsel === id;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });
  const w = c.view.querySelector('.sb-cardw'),
    x = X(c);
  if (w && x) w.morphHTML = card(c, x);
}
const castBtn = c => c.view.querySelector('.sb-card [data-sc5]:not([disabled])');
// «Сотворить»: расход пишет общий код, сохранение — общий канал персонажа (книга перерисуется по событию char)
function cast(c, b) {
  if (SC().click(c.S, c.ch, b)) Chars.commit(c.ch, 'spell');
}
BookFrame.register({
  id: 'spells5',
  alt: 'spells',
  label: 'Заклинания',
  title: 'Книга заклинаний',
  icon: 'u-spellbook',
  can: d20,
  tabs,
  view,
  click(e, c) {
    const k = e.target.closest('[data-sc5]');
    if (k) return (cast(c, k), true);
    const b = e.target.closest('[data-sbsel]');
    if (b) {
      const id = b.dataset.sbsel;
      // второй щелчок двойного отменяет снятие (двойной щелчок — сотворить)
      if (Sel.wait() || e.detail !== 1 || c.st.sel !== id) return (pick(c, id), true);
      Sel.soon(() => c.st.sel === id && c.view.isConnected && pick(c, null));
      return true;
    }
    if (c.st.sel != null && e.target.closest('.bf-grid') && Sel.blank(e, '.sb-cell')) return (pick(c, null), true);
    return false;
  },
  dbl(e, c) {
    Sel.wait();
    const b = e.target.closest('[data-sbsel]');
    if (!b) return;
    pick(c, b.dataset.sbsel);
    const r = castBtn(c);
    if (r) cast(c, r);
  },
  input(e, c) {
    if (!e.target.matches('[data-sbq]')) return;
    c.st.q = e.target.value.trim();
    c.st.page = 0;
    c.redraw();
  },
  key(e, c) {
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
        pick(c, n.dataset.sbsel);
      }
      return true;
    }
    if (e.key === 'Enter' && e.ctrlKey) {
      e.preventDefault();
      pick(c, b.dataset.sbsel);
      const r = castBtn(c);
      if (r) cast(c, r);
      return true;
    }
    return false;
  },
});
const SpellBook5 = { can: d20 };
reg({ SpellBook5: () => SpellBook5 });
export { SpellBook5 };
