// Подбор заклинаний GURPS и АвПП окном: поиск, вкладки школ с числами, фильтры (вид, сложность, доступность, требования,
// известные), строки по школам с уровнем при одном очке, ценой, временем и причиной, почему нельзя. Режимы:
//   add  — добавляет заклинания персонажу (окно остается открытым, можно набрать несколько), список можно задать: o.pool;
//   pick — выбор одного заклинания (стартовое заклинание класса АвПП): o.done(id).
// Доступность: у класса сеттинга — список класса, и нужна магическая черта (Магичность, Дарованная сила, Magery, Power Investiture).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { Morph } from './ui-morph.js';
import { HTM, clone, esc, toast, uid } from './util.js';
import { COL_RU, SCL_RU, spRu } from './spell-cols.js';
import { BookView } from './book-view.js';

const MAGIC_TR = /^(magery|power investiture|дарованная сила|магичность)/i;
const DF = { h: 'Трудное', vh: 'Очень трудное' };
const CH = 120;
function open(o) {
  const G = G$.GURPS4,
    S = o.S,
    d = o.d || (o.c && o.c.data);
  if (!G || !d || !S.lib) return;
  const K = G.calc(d),
    lib = S.lib.spells || [],
    cs = G.classSpells ? G.classSpells(S, d) : null,
    magic = (d.traits || []).some(t => MAGIC_TR.test(String(t.en || '')) || MAGIC_TR.test(String(t.name || ''))),
    inSet = s => !o.set || (o.set.colleges || []).some(c => String(s.college).includes(c)) || (o.set.extra || []).includes(s.name),
    nameOf = s => (G.ruName ? G.ruName(S, 'p', s) : s.name),
    known = () => new Set((d.spells || []).map(s => s.name)),
    memo = new Map();
  // уровень при одном очке и требования — считаются по требованию (900 заклинаний сразу не нужны)
  const info = s => {
    let m = memo.get(s.id);
    if (!m) {
      m = { lv: null, pre: { ok: true, txt: '' } };
      try {
        m.lv = G.skillLevel(d, { ...s, points: (o.set && o.set.pts) || 1, _spell: true }, K).lvl;
        m.pre = G.spellPre(S, d, K, s);
      } catch (e) {
        /* запись без нужных полей — без уровня и требований */
      }
      memo.set(s.id, m);
    }
    return m;
  };
  const avail = s => magic && (!cs || cs.ok(s) || (o.set && inSet(s) && !!o.set.choose));
  const rows = lib.map(s => {
    const cols = (s.college || []).map(String);
    return {
      s,
      ru: nameOf(s),
      cols,
      col: (cols.find(c => cs && cs.colleges && cs.colleges.includes(c)) || cols[0] || '').toString(),
      scl: String(s.spell_class || '').split(/[;/ ]/)[0],
      df: /vh/i.test(s.difficulty || '') ? 'vh' : 'h',
    };
  });
  const st = { q: '', col: '', scl: '', df: '', av: magic && o.mode !== 'all' ? 'mine' : '', pre: '', kn: '', n: CH };
  if (o.mode === 'pick') st.av = 'mine';
  const colCnt = {},
    sclCnt = {};
  rows.forEach(r => {
    r.cols.forEach(c => (colCnt[c] = (colCnt[c] || 0) + 1));
    if (r.scl) sclCnt[r.scl] = (sclCnt[r.scl] || 0) + 1;
  });
  const title = o.title || (o.mode === 'pick' ? 'Заклинание на выбор' : o.pool ? 'Добавить в список' : 'Подбор заклинаний'),
    box = G$.Modal.open(
      HTM`<h2>${esc(title)}</h2>\
        <div class="sb-top"><input type="search" class="sb-q" placeholder="Название, школа, вид…" aria-label="Поиск заклинаний"></div>\
        <div class="sb-tabs" role="tablist"></div>\
        <button type="button" class="btn ghost sm sb-fb" aria-expanded="false">Отбор: вид, сложность, доступность…<b class="sb-fn"></b></button>\
        <div class="sb-flt row gap">\
        <label class="sb-l">Вид<select class="sb-scl"><option value="">Любой</option>${Object.keys(sclCnt)
          .sort((a, b) => (SCL_RU[a] || a).localeCompare(SCL_RU[b] || b, 'ru'))
          .map(c => `<option value="${esc(c)}">${esc(SCL_RU[c] || c)} (${sclCnt[c]})</option>`)
          .join('')}</select></label>\
        <label class="sb-l">Сложность<select class="sb-df"><option value="">Любая</option><option value="h">Трудное</option><option value="vh">Очень трудное</option></select></label>\
        <label class="sb-l">Доступность<select class="sb-av"><option value="mine"${st.av === 'mine' ? ' selected' : ''}>Доступные персонажу</option><option value=""${st.av === 'mine' ? '' : ' selected'}>Все заклинания</option></select></label>\
        <label class="sb-l">Требования<select class="sb-pre"><option value="">Любые</option><option value="ok">Выполнены</option><option value="no">Не выполнены</option></select></label>\
        ${o.mode === 'pick' ? '' : '<label class="sb-l">Известные<select class="sb-kn"><option value="">Все</option><option value="only">Только известные</option><option value="hide">Скрыть известные</option></select></label>'}\
        </div>\
        <p class="small muted sb-note"></p>\
        <ul class="sb-list"></ul><div class="sb-tech"></div><div class="row gap sb-foot"><span class="muted small sb-n"></span><span class="sp"></span><button type="button" class="btn ghost sm sb-more" hidden>Показать еще</button>${o.mode === 'pick' ? '' : '<button type="button" class="btn sb-ok">Готово</button>'}</div>`,
      'wide sb'
    ),
    $ = s => box.querySelector(s),
    list = $('.sb-list');
  // полный текст статей из книг пользователя (book-view.js) — для поиска по описанию; строится в фоне при первом поиске
  const bookQ = () =>
    st.q.trim()
      ? BookView.searchIndex(
          rows.map(r => ({ ref: r.s.reference, en: r.s.name, ru: r.ru, spell: true })),
          () => draw()
        ) || {}
      : {};
  let BQ = {};
  const pass = (r, except = '') => {
    const s = r.s,
      q = st.q.trim().toLowerCase();
    if (o.mode === 'pick' && !(avail(s) || (o.set && inSet(s)))) return false;
    if (st.av === 'mine' && !avail(s) && o.mode !== 'pick') return false;
    if (
      q &&
      !(
        r.ru +
        ' ' +
        s.name +
        ' ' +
        r.cols.map(c => COL_RU[c] || c).join(' ') +
        ' ' +
        ((G.descOf && G.descOf(S, s)) || '') +
        ' ' +
        (BQ[BookView.baseName(s.name)] || '')
      )
        .toLowerCase()
        .includes(q)
    )
      return false;
    if (except !== 'col' && st.col && !r.cols.includes(st.col)) return false;
    if (st.scl && r.scl !== st.scl) return false;
    if (st.df && r.df !== st.df) return false;
    if (st.kn) {
      const k = known().has(s.name);
      if ((st.kn === 'only') !== k) return false;
    }
    if (st.pre) {
      const ok = info(s).pre.ok !== false;
      if ((st.pre === 'ok') !== ok) return false;
    }
    return true;
  };
  const drawTabs = () => {
    const base = rows.filter(r => pass(r, 'col')),
      cnt = {};
    base.forEach(r => r.cols.forEach(c => (cnt[c] = (cnt[c] || 0) + 1)));
    const ks = Object.keys(cnt).sort((a, b) => (COL_RU[a] || a).localeCompare(COL_RU[b] || b, 'ru'));
    $('.sb-tabs').morphHTML =
      `<button type="button" role="tab" class="sb-t${st.col ? '' : ' on'}" data-sbt="">Все <small>${base.length}</small></button>` +
      ks
        .map(
          c =>
            `<button type="button" role="tab" class="sb-t${st.col === c ? ' on' : ''}" data-sbt="${esc(c)}">${esc(COL_RU[c] || c)} <small>${cnt[c]}</small></button>`
        )
        .join('');
  };
  // техники заклинаний класса (learn.techs, Plant Spells): строка на технику, «+» добавляет в навыки как технику от заклинания-родителя
  const techs = () => {
    const L = (cs && cs.cls && cs.cls.learn && cs.cls.learn.techs) || [];
    if (!L.length || o.mode === 'pick') return [];
    return (S.lib.skills || []).filter(x => x.tech && L.includes(x.name));
  };
  const drawTech = () => {
    const T = techs(),
      box2 = $('.sb-tech');
    if (!box2) return;
    box2.hidden = !T.length;
    if (!T.length) return (box2.innerHTML = '');
    const have = new Set((d.skills || []).filter(x => x.tech).map(x => x.name)),
      sp = new Set((d.spells || []).flatMap(x => [x.name, x.en].filter(Boolean)));
    box2.morphHTML =
      `<h4>Техники класса</h4><p class="small muted">Техника не выше уровня заклинания-родителя: сначала выучи его.</p><ul class="sb-list">` +
      T.map(t => {
        const par = (t.default || {}).name,
          ok = sp.has(par),
          pr = (S.lib.spells || []).find(x => x.name === par),
          pn = pr ? nameOf(pr) : par;
        return `<li class="sb-trow${ok ? '' : ' off'}${have.has(t.name) ? ' kn' : ''}"><div class="sb-nm"><b>${esc(t.ru || t.name)}</b> <small class="muted">${esc(t.ru ? t.name : '')}</small><br><small class="${ok ? 'muted' : 'bad'}">От заклинания: ${esc(pn)}${ok ? '' : ' — его пока нет у персонажа'}</small></div>${
          have.has(t.name)
            ? '<span class="sb-known">✓ известно</span>'
            : `<button type="button" class="btn ghost sm" data-sbtech="${esc(t.id)}"${ok ? '' : ' disabled'}>+ Добавить</button>`
        }</li>`;
      }).join('') +
      '</ul>';
  };
  const draw = () => {
    BQ = bookQ();
    drawTech();
    drawTabs();
    const P = rows
        .filter(r => pass(r))
        .sort((a, b) => (COL_RU[a.col] || a.col).localeCompare(COL_RU[b.col] || b.col, 'ru') || a.ru.localeCompare(b.ru, 'ru')),
      kn = known(),
      show = P.slice(0, st.n);
    let last = null,
      html = '';
    for (const r of show) {
      const s = r.s,
        m = info(s),
        bad = m.pre.ok === false || (o.mode === 'pick' && !avail(s)),
        isKnown = kn.has(s.name);
      if (!st.col && r.col !== last) {
        last = r.col;
        html += `<li class="sb-h">${esc(COL_RU[r.col] || r.col || 'Без школы')}</li>`;
      }
      const act =
        o.mode === 'pick'
          ? `<button type="button" class="btn ghost sm" data-sbv="${esc(s.id)}"${bad ? ' disabled' : ''}>${o.cur === s.id ? 'Выбрано' : 'Выбрать'}</button>`
          : isKnown
            ? '<span class="sb-known">✓ известно</span>'
            : `<button type="button" class="btn ghost sm" data-sba="${esc(s.id)}"${bad && st.av === 'mine' ? '' : ''}>+ Добавить</button>`;
      html += `<li class="sb-row${bad ? ' off' : ''}${isKnown ? ' kn' : ''}"><div class="sb-nm"><b>${esc(r.ru)}</b> <small class="muted">${esc(r.ru === s.name ? '' : s.name)}</small><br><small class="muted">${esc(r.cols.map(c => COL_RU[c] || c).join(' и ') || '—')} · ${esc(SCL_RU[r.scl] || r.scl || '—')} · цена ${esc(spRu(s.casting_cost) || '—')} · время ${esc(spRu(s.casting_time) || '—')}${s.duration && s.duration !== '-' ? ' · ' + esc(spRu(s.duration)) : ''}</small>${
        m.pre.txt ? `<br><small class="${bad ? 'bad' : 'muted'}">Нужно: ${esc(m.pre.txt)}${bad ? ' — не выполнено' : ''}</small>` : ''
      }<details class="sb-d"><summary class="small">Описание</summary>${BookView.block(
        { ref: s.reference, en: s.name, ru: r.ru, spell: true },
        `<p class="small">${esc((G.descOf && G.descOf(S, s)) || '')}</p>`
      )}</details></div><span class="sb-chip" data-tip="${DF[r.df]}">${r.df === 'vh' ? 'ОТ' : 'Т'}</span><span class="sb-chip lv" data-tip="Уровень при ${(o.set && o.set.pts) || 1} оч.">${m.lv != null ? m.lv : '—'}</span>${act}</li>`;
    }
    Morph.html(list, html || '<li class="muted sb-empty">Ничего не найдено. Измени поиск или фильтры.</li>');
    $('.sb-more').hidden = P.length <= st.n;
    $('.sb-n').textContent = `Найдено: ${P.length}` + (magic ? '' : ' · у персонажа нет Магичности или другой магической черты');
    $('.sb-note').textContent =
      st.av === 'mine' && cs && cs.cls
        ? `Показаны заклинания класса «${cs.cls.name}» и то, что доступно по магическим чертам. «Все заклинания» снимает ограничение.`
        : st.av === 'mine'
          ? 'Показаны заклинания, доступные персонажу по магическим чертам. «Все заклинания» снимает ограничение.'
          : '';
  };
  draw();
  const ch = (sel, k) =>
    $(sel) &&
    $(sel).addEventListener('change', e => {
      st[k] = e.target.value;
      st.n = CH;
      draw();
    });
  ch('.sb-scl', 'scl');
  ch('.sb-df', 'df');
  ch('.sb-av', 'av');
  ch('.sb-pre', 'pre');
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
    const t = e.target.closest('[data-sbt]');
    if (t) {
      st.col = t.dataset.sbt;
      st.n = CH;
      return draw();
    }
    if (e.target.closest('.sb-more')) {
      st.n += CH;
      return draw();
    }
    const v = e.target.closest('[data-sbv]');
    if (v && !v.disabled) {
      G$.Modal.shut(box);
      return o.done && o.done(v.dataset.sbv);
    }
    const tb = e.target.closest('[data-sbtech]');
    if (tb && !tb.disabled) {
      const t = techs().find(x => x.id === tb.dataset.sbtech);
      if (!t) return;
      const x = clone(t);
      delete x.src;
      x.id = uid();
      x.points = 1;
      (d.skills = d.skills || []).push(x);
      toast(`Добавлена техника: ${t.ru || t.name}`);
      if (o.after) o.after(x);
      return draw();
    }
    const a = e.target.closest('[data-sba]');
    if (a) {
      const s = lib.find(x => x.id === a.dataset.sba);
      if (!s) return;
      const x = clone(s);
      delete x.src;
      x.id = uid();
      x.points = 1;
      if (o.pool) x.pool = o.pool;
      (d.spells = d.spells || []).push(x);
      const was = G.applyReplace ? G.applyReplace(d, 'spells', x) : '';
      if (was) toast(`Заменено: ${was} → ${nameOf(s)}`);
      memo.clear();
      // замена (applyReplace) меняет другие строки — тогда весь список
      if (was) draw();
      else rowKnown(a);
      toast(`Добавлено: ${nameOf(s)}`);
      if (o.after) o.after(x);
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
const SpellBrowse = { open };
reg({ SpellBrowse: () => SpellBrowse });
export { SpellBrowse };
