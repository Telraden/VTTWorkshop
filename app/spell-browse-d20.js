// Подбор заклинаний D&D 5.5e и PF2e окном: поиск, плашки кругов (D&D) или рангов (PF2e), вкладки традиций (PF2e), фильтры
// (школа, время сотворения, концентрация, ритуал, «доступно классу и уровню»), «Только известные», строка — название, круг, школа,
// время, дистанция, длительность, урон; «+ Добавить» кладет заклинание персонажу. Открытый только для SRD и ORC контента.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { HTM, esc, toast } from './util.js';
import { pfU, trDesc, trFind, trHigher } from './tr-view.js';

const SCHOOLS = {
  Abjuration: 'Ограждение',
  Conjuration: 'Вызов',
  Divination: 'Прорицание',
  Enchantment: 'Очарование',
  Evocation: 'Воплощение',
  Illusion: 'Иллюзия',
  Necromancy: 'Некромантия',
  Transmutation: 'Преобразование',
};
const TRAD = { arcane: 'Тайная', divine: 'Божественная', occult: 'Оккультная', primal: 'Природная' };
const CH = 100;
// подписи по-русски: D&D — словари движка, PF2e — действия цифрами
const ruT = (E, pf, v) => {
  const t = String(v || '');
  if (!t) return '—';
  if (pf) return /^[123]$/.test(t) ? t + ' дейст.' : /^reaction$/i.test(t) ? 'реакция' : /^free$/i.test(t) ? 'свободное' : t;
  return (E.timeRu && E.timeRu(t)) || t;
};
const ruR = (E, pf, v) => (v ? (pf ? pfU(v) : (E.rangeRu && E.rangeRu(v)) || String(v)) : '—');
const ruD = (E, pf, v) => (v ? (pf ? pfU(v) : (E.durRu && E.durRu(v)) || String(v)) : '—');
// урон: D&D — первая строка по ячейкам или по уровню персонажа, PF2e — кости и тип
const fxOf = (E, pf, s) => {
  const x = s.dmg;
  if (!x) return '';
  if (pf) return (Array.isArray(x) ? x : []).map(a => `${a[0]} ${((G$.PF2 && G$.PF2.dtRu) || (t => t))(a[1])}`).join(' + ');
  const dice = Object.values(x.slot || {})[0] || Object.values(x.char || {})[0] || '';
  return [dice, (E.dmgRu && E.dmgRu(x.type)) || x.type].filter(Boolean).join(' ');
};
function open(o) {
  const S = o.S,
    d = o.d || (o.c && o.c.data),
    pf = o.kind === 'pf2',
    E = pf ? G$.PF2 : G$.DND;
  if (!d || !S.lib || !E) return;
  const lib = S.lib.spells || [],
    nameOf = s => {
      try {
        return (E.nm ? E.nm(S, 'spells', s) : '') || s.name;
      } catch (e) {
        return s.name;
      }
    },
    known = () => new Set(d.spells || []);
  // что доступно: D&D — заклинания классов персонажа не выше его кругов
  let classes = [],
    maxL = 99;
  if (!pf) {
    try {
      const k = E.calc(S, d);
      classes = (k.cast || []).map(x => x.id);
      maxL = Math.max(0, ...(k.slots || []).map((n, i) => (n ? i + 1 : 0)), ...(k.pact || []).map((n, i) => (n ? i + 1 : 0)));
    } catch (e) {
      classes = [];
    }
  }
  const lvOf = s => (pf ? (s.cantrip ? 0 : Number(s.rank) || 1) : Number(s.level) || 0),
    availOk = s => (pf ? true : classes.length > 0 && s.classes.some(c => classes.includes(c)) && lvOf(s) <= maxL),
    rows = lib.map(s => ({ s, ru: nameOf(s), lv: lvOf(s) }));
  const st = { q: '', lv: '', trad: '', sch: '', time: '', av: !pf && classes.length ? 'mine' : '', conc: '', kn: '', n: CH };
  const title = o.title || 'Подбор заклинаний',
    schools = [...new Set(lib.map(s => s.school).filter(Boolean))].sort((a, b) => (SCHOOLS[a] || a).localeCompare(SCHOOLS[b] || b, 'ru')),
    times = [...new Set(lib.map(s => String(s.time || '')).filter(Boolean))]
      .sort((a, b) => a.length - b.length || a.localeCompare(b))
      .slice(0, 40),
    maxLv = Math.max(...rows.map(r => r.lv));
  const box = G$.Modal.open(
    HTM`<h2>${esc(title)}</h2>\
      <div class="sb-top"><input type="search" class="sb-q" placeholder="Название, школа, метка…" aria-label="Поиск заклинаний"></div>\
      <div class="sb-tabs sb-lv" role="tablist"></div>\
      ${pf ? '<div class="sb-tabs sb-tr" role="tablist"></div>' : ''}\
      <button type="button" class="btn ghost sm sb-fb" aria-expanded="false">Отбор: ${pf ? 'время, известные' : 'школа, время, доступность'}…<b class="sb-fn"></b></button>\
      <div class="sb-flt row gap">\
      ${pf ? '' : `<label class="sb-l">Школа<select class="sb-sch"><option value="">Любая</option>${schools.map(x => `<option value="${esc(x)}">${esc(SCHOOLS[x] || x)}</option>`).join('')}</select></label>`}\
      <label class="sb-l">Время<select class="sb-tm"><option value="">Любое</option>${times.map(x => `<option value="${esc(x)}">${esc(ruT(E, pf, x))}</option>`).join('')}</select></label>\
      ${pf ? '' : '<label class="sb-l">Концентрация и ритуал<select class="sb-cr"><option value="">Любые</option><option value="c">Концентрация</option><option value="r">Ритуал</option><option value="n">Без концентрации</option></select></label>'}\
      ${pf ? '' : `<label class="sb-l">Доступность<select class="sb-av"><option value="mine"${st.av === 'mine' ? ' selected' : ''}>Доступные персонажу</option><option value=""${st.av === 'mine' ? '' : ' selected'}>Все заклинания</option></select></label>`}\
      <label class="sb-l">Известные<select class="sb-kn"><option value="">Все</option><option value="only">Только известные</option><option value="hide">Скрыть известные</option></select></label>\
      </div>\
      <p class="small muted sb-note"></p>\
      <ul class="sb-list"></ul><div class="row gap sb-foot"><span class="muted small sb-n"></span><span class="sp"></span><button type="button" class="btn ghost sm sb-more" hidden>Показать еще</button><button type="button" class="btn sb-ok">Готово</button></div>`,
    'wide sb'
  );
  const $ = s => box.querySelector(s),
    list = $('.sb-list');
  const pass = (r, except = '') => {
    const s = r.s,
      q = st.q.trim().toLowerCase();
    if (st.av === 'mine' && !availOk(s)) return false;
    if (
      q &&
      !(r.ru + ' ' + s.name + ' ' + (s.school || '') + ' ' + (SCHOOLS[s.school] || '') + ' ' + (s.traits || []).join(' ') + ' ' + trFind(s))
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (except !== 'lv' && st.lv !== '' && r.lv !== Number(st.lv)) return false;
    if (pf && st.trad && !(s.trad || []).includes(st.trad)) return false;
    if (st.sch && s.school !== st.sch) return false;
    if (st.time && String(s.time || '') !== st.time) return false;
    if (st.conc === 'c' && !s.conc) return false;
    if (st.conc === 'r' && !s.ritual) return false;
    if (st.conc === 'n' && s.conc) return false;
    if (st.kn) {
      const k = known().has(s.id);
      if ((st.kn === 'only') !== k) return false;
    }
    return true;
  };
  const draw = () => {
    // плашки: Все · заговоры · круги (по текущим остальным фильтрам)
    const base = rows.filter(r => pass(r, 'lv')),
      cnt = {};
    base.forEach(r => (cnt[r.lv] = (cnt[r.lv] || 0) + 1));
    $('.sb-lv').morphHTML =
      `<button type="button" role="tab" class="sb-t${st.lv === '' ? ' on' : ''}" data-sbl="">Все <small>${base.length}</small></button>` +
      Array.from({ length: maxLv + 1 }, (_, i) => i)
        .filter(i => cnt[i])
        .map(
          i =>
            `<button type="button" role="tab" class="sb-t${st.lv === String(i) ? ' on' : ''}" data-sbl="${i}">${i === 0 ? 'Заговоры' : pf ? 'Ранг ' + i : i + ' круг'} <small>${cnt[i]}</small></button>`
        )
        .join('');
    if (pf)
      $('.sb-tr').morphHTML =
        `<button type="button" class="sb-t${st.trad ? '' : ' on'}" data-sbr="">Все традиции</button>` +
        Object.keys(TRAD)
          .map(k => `<button type="button" class="sb-t${st.trad === k ? ' on' : ''}" data-sbr="${k}">${TRAD[k]}</button>`)
          .join('');
    const P = rows.filter(r => pass(r)).sort((a, b) => a.lv - b.lv || a.ru.localeCompare(b.ru, 'ru')),
      kn = known(),
      show = P.slice(0, st.n);
    let last = -1,
      html = '';
    for (const r of show) {
      const s = r.s,
        k = kn.has(s.id);
      if (st.lv === '' && r.lv !== last) {
        last = r.lv;
        html += `<li class="sb-h">${r.lv === 0 ? 'Заговоры' : pf ? 'Ранг ' + r.lv : r.lv + ' круг'}</li>`;
      }
      const fx = fxOf(E, pf, s);
      html += `<li class="sb-row${k ? ' kn' : ''}"><div class="sb-nm"><b>${esc(r.ru)}</b> <small class="muted">${esc(r.ru === s.name ? s.ruName || '' : r.ru.includes(s.name) ? '' : s.name)}</small>${s.conc ? ' <small class="muted" data-tip="Концентрация" aria-label="Концентрация">К</small>' : ''}${s.ritual ? ' <small class="muted" data-tip="Ритуал" aria-label="Ритуал">Р</small>' : ''}<br><small class="muted">${esc(
        pf ? (s.trad || []).map(x => TRAD[x] || x).join(', ') || (s.focus ? 'фокус' : '—') : SCHOOLS[s.school] || s.school || '—'
      )} · время ${esc(ruT(E, pf, s.time))} · дистанция ${esc(ruR(E, pf, s.range))} · ${esc(ruD(E, pf, s.dur))}</small>${
        // описание: перевод книги (lib/tr) с кнопкой «Оригинал», без перевода — английский текст
        s.desc ? `<details class="sb-ds"><summary class="small muted">Описание</summary>${trDesc(s)}${trHigher(s)}</details>` : ''
      }</div><span class="sb-chip lv" data-tip="${pf ? 'Ранг' : 'Круг'}">${r.lv === 0 ? '0' : r.lv}</span><span class="sb-chip fx">${esc(fx || '—')}</span>${
        k
          ? '<span class="sb-known">✓ известно</span>'
          : `<button type="button" class="btn ghost sm" data-sba="${esc(s.id)}">+ Добавить</button>`
      }</li>`;
    }
    Morph.html(list, html || '<li class="muted sb-empty">Ничего не найдено. Измени поиск или фильтры.</li>');
    $('.sb-more').hidden = P.length <= st.n;
    $('.sb-n').textContent = `Найдено: ${P.length}`;
    $('.sb-note').textContent =
      st.av === 'mine' ? `Показаны заклинания твоих классов до ${maxL} круга. «Все заклинания» снимает ограничение.` : '';
  };
  draw();
  const ch = (sel, k) =>
    $(sel) &&
    $(sel).addEventListener('change', e => {
      st[k] = e.target.value;
      st.n = CH;
      draw();
    });
  ch('.sb-sch', 'sch');
  ch('.sb-tm', 'time');
  ch('.sb-cr', 'conc');
  ch('.sb-av', 'av');
  ch('.sb-kn', 'kn');
  // поиск: список перерисовывается через 120 мс после последней буквы
  let qT = 0;
  $('.sb-q').addEventListener('input', e => {
    st.q = e.target.value;
    st.n = CH;
    clearTimeout(qT);
    qT = setTimeout(() => box.isConnected && draw(), 120);
  });
  // «+ Добавить»: меняется только строка этого заклинания (весь список — при следующем поиске или фильтре)
  const rowKnown = a => {
    const li = a.closest('li');
    if (!li) return draw();
    if (st.kn === 'hide') return li.remove();
    li.classList.add('kn');
    a.outerHTML = '<span class="sb-known">✓ известно</span>';
  };
  // узкий экран: отборы свернуты под кнопку (решение автора 26.12.2026); на кнопке — сколько отборов изменено
  const fSel = [...box.querySelectorAll('.sb-flt select')].map(x => [x, x.value]);
  box.querySelector('.sb-flt').addEventListener('change', () => {
    const n = fSel.filter(([x, v]) => x.value !== v).length;
    $('.sb-fn').textContent = n ? ` (${n})` : '';
  });
  $('.sb-fb').addEventListener('click', e => {
    const on = $('.sb-flt').classList.toggle('open');
    e.currentTarget.setAttribute('aria-expanded', String(on));
  });
  box.addEventListener('click', e => {
    const l = e.target.closest('[data-sbl]');
    if (l) {
      st.lv = l.dataset.sbl;
      st.n = CH;
      return draw();
    }
    const t = e.target.closest('[data-sbr]');
    if (t) {
      st.trad = t.dataset.sbr;
      st.n = CH;
      return draw();
    }
    if (e.target.closest('.sb-more')) {
      st.n += CH;
      return draw();
    }
    const a = e.target.closest('[data-sba]');
    if (a) {
      const s = lib.find(x => x.id === a.dataset.sba);
      if (!s) return;
      (d.spells = d.spells || []).push(s.id);
      rowKnown(a);
      toast(`Добавлено: ${nameOf(s)}`);
      if (o.after) o.after(s);
      return;
    }
    if (e.target.closest('.sb-ok')) {
      G$.Modal.shut(box);
      if (o.close) o.close();
    }
  });
  $('.sb-q').focus();
  return box;
}
const SpellBrowse5 = { open };
reg({ SpellBrowse5: () => SpellBrowse5 });
export { SpellBrowse5 };
