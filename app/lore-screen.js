// Экран «Лор»: библиотека книг, книга с разделами и страницами, правка, граф связей (вынесено из lore.js 20.12.2026,
// аудит 7: экран грузится при первом открытии лора, данные лора — lore.js — при запуске). I — внутреннее lore.js
// (данные db, состояние экрана st, ссылки и шаблоны): экран берет их оттуда, своих данных у него нет.
// VTT Workshop © Sardor Isakhodjaev

import { Morph } from './ui-morph.js';
import { HTM, $, esc, icon } from './util.js';
import { icoSrc } from './icons.js';
import { normQ, smartHit } from './util-base.js';
import { makeEvents } from './lore-events.js';
import { makeViews } from './lore-views.js';
import { makeLoreGraph } from './lore-graph.js';
import { Secrets } from './lore-secrets.js';

import { LoreHist } from './lore-hist.js';

// копия книги кампании из сетевой игры: пометка с ведущим и временем; правки в ней заменятся при следующей игре
const netTag = b =>
  b && b.net
    ? `<span class="lr-net" data-tip="Копия от ведущего${b.net.gm ? ' «' + esc(b.net.gm) + '»' : ''}, обновлена ${new Date(b.net.t || Date.now()).toLocaleString('ru-RU')}. Своя правка здесь заменится его версией при следующей игре.">копия от ведущего${b.net.gm ? ' ' + esc(b.net.gm) : ''}</span>`
    : '';
export async function openLore(I, root, opts = {}) {
  const {
    CATS,
    KINDS,
    PT,
    TPL,
    backlinks,
    book,
    catRu,
    findAny,
    htmlToMd,
    inCamp,
    kids,
    lastOf,
    linkMentions,
    linkSoft,
    linkify,
    load,
    mentions,
    newBook,
    newPage,
    page,
    parentOf,
    persist,
    plain,
    relink,
    saveUi,
    scrub,
    softLinks,
    softOf,
    st,
    targets,
    ui,
  } = I;
  if (!I.loaded) await load();
  // без указания книги открывается библиотека: крупные плитки сеттингов и кампаний
  st.home = !(opts.book || opts.page);
  if (opts.book) st.book = opts.book;
  if (opts.page) {
    st.page = opts.page;
    st.edit = false;
    st.graph = false;
  }
  if (!book()) st.book = I.db.books[0] ? I.db.books[0].id : null;
  const chars = await api.charList();
  if (!I.uiLoaded) {
    I.uiLoaded = true;
    const u = (await api.kvGet('lore:ui', null)) || {};
    for (const k of ['scroll', 'last', 'cat', 'wy']) ui[k] = u[k] && typeof u[k] === 'object' ? u[k] : {};
    st.fold = new Set(Array.isArray(u.fold) ? u.fold : []);
  }
  // список страниц перерисовывается целиком: прокрутка списка, открытая страница и раздел помнятся по книге
  let shown = { book: null, page: null, graph: false };
  const narrow = () => matchMedia('(max-width: 900px)').matches;
  const draw = () => {
    const L0 = $('.lr-l', root);
    if (L0 && shown.book && L0.offsetParent && !narrow()) ui.scroll[shown.book] = L0.scrollTop;
    if (L0 && shown.book && narrow() && !shown.page && !shown.graph) ui.wy[shown.book] = Math.round(scrollY);
    const was = shown;
    draw0();
    const b = book(),
      L = $('.lr-l', root);
    shown = { book: L && b ? b.id : null, page: L ? st.page : null, graph: !!(L && st.graph) };
    if (!L) return;
    if (st.page) ui.last[b.id] = st.page;
    ui.cat[b.id] = st.cat;
    ui.fold = [...st.fold];
    L.scrollTop = ui.scroll[b.id] || 0;
    L.onscroll = () => {
      if (narrow() || shown.book !== b.id) return;
      ui.scroll[b.id] = L.scrollTop;
      saveUi();
    };
    const changed = st.page !== was.page || b.id !== was.book || shown.graph !== was.graph;
    if (changed && !narrow()) {
      // открытая страница видна в списке: если она за краем — список прокручивается к ней
      const on = $('.lr-list .on', L);
      if (on) {
        const r = on.getBoundingClientRect(),
          c = L.getBoundingClientRect();
        if (r.top < c.top || r.bottom > c.bottom) L.scrollTop += r.top - c.top - c.height / 3;
      }
    }
    if (changed && narrow()) {
      // узкий экран: открытая страница вместо списка, наверху; назад — к тому же месту списка
      if (st.page || st.graph) {
        const m = $('.lr-m', root),
          top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 52;
        if (m) scrollTo(0, Math.max(0, m.getBoundingClientRect().top + scrollY - top - 8));
      } else if (was.page || was.graph) scrollTo(0, ui.wy[b.id] || 0);
    }
    saveUi();
  };
  const draw0 = () => {
    const b = book();
    if (!b) {
      Morph.html(
        root,
        HTM`<section class="blk lr-empty"><h2>Лор</h2><p class="lr-intro">Здесь хранится все о мире и кампаниях: места, персонажи ведущего, фракции, сессии и раздаточные материалы. \
          Чтобы сослаться на другую страницу, напиши ее название в двойных квадратных скобках: [[Название]]. Любую страницу можно найти через компендиум (Ctrl+Q), а картинку или текст — показать игрокам на втором экране.</p>
      <div \
          class="row gap frow">\
          <button type="button" class="btn" data-lnb="campaign">${icon('plus')}Кампания</button><button type="button" class="btn ghost" data-lnb="setting">${icon('plus')}\
          Мир</button>\
          <button type="button" class="btn ghost" data-limp="1">${icon('import')}Из файла</button><button type="button" class="btn ghost" data-lmd="1">${icon('import')}Из Obsidian или Notion</button><button type="button" class="btn ghost" data-lstd="1">${icon('journal')}\
          Готовые \
          справочники миров</button>\
          </div></section>`
      );
      return;
    }
    // значки: раздела — по его названию, книги — свой (b.icon из библиотеки значков) или по виду книги
    const CAT_IC = [
      [/мир|обзор|вселен|космо|план/i, 'planet'],
      [/народ|рас[аы]|существ|бестиар|монстр/i, 'dna'],
      [/истори|хрон|летопис|времен/i, 'u-timeline'],
      [/географ|континент|провинц|мест|регион|карт|город/i, 'map'],
      [/бог|религ|культ|пантеон/i, 'light'],
      [/фракц|сил[ыа]|орден|гильд|дом|полит/i, 'u-faction'],
      [/маги|чар|школ/i, 'u-magic'],
      [/персон|нип|герои/i, 'u-characters'],
      [/сесси|журнал|приключ/i, 'quill'],
      [/предмет|артефакт|снаряж/i, 'backpack'],
      [/хоумрул|правил/i, 'scales'],
      [/квест|задани/i, 'u-quest'],
      [/лор|знани/i, 'u-lore'],
    ];
    const catIcon = c => icon((CAT_IC.find(([re]) => re.test(c || '')) || [0, 'texts'])[1]);
    const bIcon = (x, cls = '') =>
      x.icon ? `<img class="ico lr-ic ${cls}" src="${icoSrc(x.icon)}" alt="">` : icon(x.kind === 'setting' ? 'planet' : 'u-campaign', cls);
    // библиотека в два шага: сначала крупные плитки сеттингов, затем у выбранного сеттинга — «Лор» и «Кампании»
    const tile = (x, big) =>
      HTM`<button type="button" class="lr-tile${big ? ' big' : ''}" data-lgo="${x.id}"${x.kind !== 'setting' ? ` draggable="true" data-bdrag="${x.id}"` : ` data-bdrop="${x.id}"`}>\
        ${bIcon(x)}${bIcon(x, 'lr-bg')}<b>${esc(x.name)}</b><small>${x.pages.length} стр.${
          x.kind === 'setting' && kids(x).length ? ' · кампаний: ' + kids(x).length : ''
        }</small></button>`;
    if (st.home === 'set' && b.kind === 'setting') {
      const K = kids(b);
      Morph.html(
        root,
        HTM`<section class="blk lr-home"><div class="row between"><h2><button type="button" class="btn ghost sm" data-lhome="1" data-tip="Ко всем мирам" aria-label="Ко всем мирам">←</button> ${esc(b.name)}</h2>\
          <button type="button" class="x" data-lbook="1" data-tip="Книга: название, описание, файл" aria-label="Книга: название, описание, файл">${icon('settings')}</button></div>
        <div class="lr-tiles lr-two"><button type="button" class="lr-tile big" data-lopen="camps">${icon('u-campaigns')}${icon('u-campaigns', 'lr-bg')}<b>Кампании</b><small>${
          K.length ? 'всего: ' + K.length : 'пока нет'
        } · сессии, НИП, раздаточные материалы</small></button>\
          <button type="button" class="lr-tile big" data-lopen="lore">${icon('u-lore')}${icon('u-lore', 'lr-bg')}<b>Лор</b><small>${b.pages.length} стр.${
            b.cats && b.cats.length ? ' · ' + esc(b.cats.slice(0, 5).join(', ')) : ''
          }</small></button></div>
        ${
          st.camps
            ? `<h3>Кампании мира</h3><div class="lr-tiles">${K.map(x => tile(x)).join('')}<button type="button" class="lr-tile add" data-lnb="campaign">${icon('plus')}<b>Новая кампания</b><small>появится в библиотеке; вложить в мир — перетащить на его плитку</small></button></div>`
            : ''
        }</section>`
      );
      return;
    }
    if (st.home) {
      const SS = I.db.books.filter(x => x.kind === 'setting'),
        fr = I.db.books.filter(x => x.kind !== 'setting' && !parentOf(x));
      Morph.html(
        root,
        HTM`<section class="blk lr-home"><div class="row between"><h2>Библиотека лора</h2><span class="row gap frow">\
          <button type="button" class="btn sm" data-lnb="setting">${icon('plus')}Мир</button><button type="button" class="btn ghost sm" data-lnb="campaign">${icon('plus')}Кампания</button>\
          <button type="button" class="btn ghost sm" data-limp="1">${icon('import')}Из файла</button><button type="button" class="btn ghost sm" data-lmd="1">${icon('import')}Из Obsidian или Notion</button>\
          <button type="button" class="btn ghost sm" data-lzip="all">${icon('export')}Весь лор в .zip</button><button type="button" class="btn ghost sm" data-lstd="1">${icon('journal')}Готовые справки</button></span></div>
        ${SS.length ? `<h3>Миры</h3><div class="lr-tiles">${SS.map(x => tile(x, true)).join('')}</div>` : ''}
        <h3 data-bdrop="">Кампании без мира</h3>${
          fr.length
            ? `<div class="lr-tiles">${fr.map(x => tile(x)).join('')}</div>`
            : '<p class="muted small">Здесь появятся кампании, у которых не выбран мир.</p>'
        }
        <p class="muted small">Выбери мир, чтобы открыть его кампании и лор. Кампанию можно перетащить на плитку мира.</p></section>`
      );
      return;
    }
    const q = normQ(st.q.trim()),
      p = page();
    const match = x =>
      (!st.cat || x.cat === st.cat) &&
      (!q || smartHit(x.title + ' ' + (x.aliases || []).join(' ') + ' ' + (x.tags || []).join(' '), q) || normQ(plain(x.html)).includes(q));
    const sorter =
      st.sort === 'new'
        ? (x, y) => (y.updated || '').localeCompare(x.updated || '')
        : st.sort === 'manual'
          ? (x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.title.localeCompare(y.title, 'ru')
          : (x, y) => x.title.localeCompare(y.title, 'ru');
    // дерево страниц: вложенные страницы под родителем; при поиске — плоский список совпадений
    const flat = !!q,
      M = b.pages.filter(match),
      ids = new Set(M.map(x => x.id));
    const childrenOf = id => M.filter(x => (x.parent || '') === id || (!flat && id === '' && x.parent && !ids.has(x.parent))).sort(sorter);
    const row = (x, lvl) => {
      const ch = flat ? [] : M.filter(y => y.parent === x.id),
        open = !st.fold.has(x.id);
      return HTM`<li style="--lvl:${lvl}" draggable="true" data-pdrag="${x.id}"><button type="button" data-lp="${x.id}" class="${x.id === st.page ? 'on' : ''}">${
        ch.length ? `<span class="lr-tw" data-lfold="${x.id}">${open ? '▾' : '▸'}</span>` : '<span class="lr-tw"></span>'
      }\
        ${x.img ? `<img src="${x.img}" alt="">` : ''}<span>\
        <b>${esc(x.title)}</b><small>${x.ptype && PT[x.ptype] ? esc(PT[x.ptype][0]) + ' · ' : ''}${(b.marks || []).includes(x.id) ? '★ ' : ''}${esc(x.cat)}${x.gm ? ' · ведущему' : ''}\
        ${ch.length ? ' · ' + ch.length + ' влож.' : ''}</small>\
        </span></button><button type="button" class="lr-add" data-lnpin="${x.id}" data-tip="Новая страница внутри «${esc(x.title)}»" aria-label="Новая страница внутри «${esc(x.title)}»">+</button></li>${
          open
            ? ch
                .sort(sorter)
                .map(y => row(y, lvl + 1))
                .join('')
            : ''
        }`;
    };
    const list = flat
      ? M.sort(sorter)
          .map(x => row(x, 0))
          .join('')
      : childrenOf('')
          .map(x => row(x, 0))
          .join('');
    Morph.html(
      root,
      HTM`<div class="lr lr3${p || st.graph || st.tbl.on ? ' lr-open' : ''}">
      <div class="lr-top blk frow"><button type="button" class="btn ghost sm" data-lhome="1">← Библиотека</button>\
        <button type="button" class="lr-icb" data-lico="1" data-tip="Значок книги: свой или из библиотеки значков">${bIcon(b)}</button><b class="lr-bt">${esc(b.name)}</b>${netTag(b)}\
        <button type="button" class="btn ghost sm${st.graph ? ' on' : ''}" data-lgraph="${st.graph ? 0 : 1}">${icon('u-lore-graph')}Связи</button>\
        <button type="button" class="btn ghost sm${st.tbl.on ? ' on' : ''}" data-ltbl="${st.tbl.on ? 0 : 1}">${icon('u-table')}Таблица</button>\
        <nav class="lr-tabs" aria-label="Разделы">\
        <button type="button" data-lcat=""${!st.cat ? ' class="on"' : ''}>Все <small>${b.pages.length}</small></button>${b.cats
          .map(
            c =>
              `<button type="button" data-lcat="${esc(c)}" data-cdrop="${esc(c)}"${st.cat === c ? ' class="on"' : ''}>${catIcon(c)}${esc(catRu(c))} <small>${b.pages.filter(x => x.cat === c).length}</small></button>`
          )
          .join('')}</nav>${
          (b.kind === 'setting' ? kids(b) : []).length
            ? `<span class="lr-camps"><small class="muted">Кампании:</small>${kids(b)
                .map(k => `<button type="button" data-lgo="${k.id}">${bIcon(k)}${esc(k.name)}</button>`)
                .join('')}</span>`
            : ''
        }</div>
      <aside class="lr-l blk"><div class="row between"><b class="lr-bt">${esc(b.name)}</b><button type="button" class="x" data-lbook="1" data-tip="Книга: \
        название, мир, описание, файл" aria-label="Книга: \
        название, мир, описание, файл">${icon('settings')}</button>\
        </div>
        ${
          parentOf(b)
            ? HTM`<p class="small muted">в мире <a href="#" class="lk" data-lgo="${parentOf(b).id}">${esc(parentOf(b).name)}</a>\
              </p>`
            : ''
        }\
        
        \
        <input class="lr-q" type="search" placeholder="Поиск по книге" value="${esc(st.q)}">

        \
        <div class="row gap">\
        <button type="button" class="btn sm" data-lnp="1">${icon('plus')}Страница${st.cat ? ': ' + esc(st.cat) : ''}</button>\
        <select class="lr-sort" data-tip="Порядок" aria-label="Порядок"><option value="az"${st.sort === 'az' ? ' selected' : ''}>А–Я</option>\
        <option value="new"${st.sort === 'new' ? ' selected' : ''}>Сначала новые</option>\
        <option value="manual"${st.sort === 'manual' ? ' selected' : ''}>Вручную</option></select></div>
        ${
          st.sort === 'manual'
            ? '<p class="muted small lr-hint">Страницы можно перетаскивать, чтобы поменять порядок, или бросить на раздел, чтобы перенести туда.</p>'
            : '<p class="muted small lr-hint">Страницу можно перетащить на раздел.</p>'
        }\
        
        \
        ${
          (b.marks || []).length
            ? `<div class="lr-bm">${b.marks
                .map(id => b.pages.find(x => x.id === id))
                .filter(Boolean)
                .map(x => `<button type="button" data-lbm="${x.id}">★ ${esc(x.title)}</button>`)
                .join('')}</div>`
            : ''
        }
        \
        <ul class="lr-list">${list || '<li class="muted">Страниц нет. Создай первую или поменяй поиск.</li>'}</ul>\
        </aside>
      <section class="lr-m blk">${
        p || st.graph || st.tbl.on ? '<button type="button" class="btn ghost sm lr-back" data-lback="1">← Список страниц</button>' : ''
      }${st.graph ? LG.html(b) : st.tbl.on && !(p && st.edit) ? tableHTML(b, M) : p ? pageHTML(b, p, chars) : bookHTML(b, chars)}</section></div>`
    );
    if (st.graph) LG.mount($('.lg-box', root), b);
    else if (p && st.edit) {
      const ed = $('.lr-ed', root);
      ed.oninput = () => {
        LoreHist.before(p);
        Secrets.store(p, ed);
        p.updated = new Date().toISOString();
        persist();
      };
    }
  };
  // таблица страниц (как база данных Notion): строки — страницы раздела (и поиска), столбцы — поля типа, метки, дата
  const tableHTML = (b, M) => {
    const T = st.tbl,
      rows = M.filter(x => (!T.type || (x.ptype || '') === T.type) && (!T.tag || (x.tags || []).includes(T.tag))),
      tags = [...new Set(M.flatMap(x => x.tags || []))].sort((x, y) => x.localeCompare(y, 'ru')),
      F = T.type ? (PT[T.type] || PT[''])[1] : [],
      val = (x, k) =>
        k === 'title'
          ? x.title || ''
          : k === 'type'
            ? (PT[x.ptype || ''] || PT[''])[0]
            : k === 'tags'
              ? (x.tags || []).join(', ')
              : k === 'upd'
                ? x.updated || ''
                : ((x.pf || {})[x.ptype || ''] || [])[Number(k.slice(1))] || '';
    rows.sort((x, y) => T.dir * String(val(x, T.sort)).localeCompare(String(val(y, T.sort)), 'ru', { numeric: true }));
    const cols = [
      ['title', 'Название'],
      ...(T.type ? [] : [['type', 'Тип']]),
      ...F.map((f, i) => ['f' + i, f]),
      ['tags', 'Метки'],
      ['upd', 'Изменено'],
    ];
    const th = ([k, n]) =>
      `<th scope="col" aria-sort="${T.sort === k ? (T.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-ltsort="${k}" data-tip="Сортировать">${esc(n)}${T.sort === k ? (T.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
    const td = (x, [k]) =>
      k === 'title'
        ? `<td><a href="#" class="lk" data-lp2="${x.id}">${esc(x.title || 'Без названия')}</a>${x.gm ? ' <small class="muted">ведущему</small>' : ''}</td>`
        : k === 'type'
          ? `<td>${esc(val(x, k))}</td>`
          : k === 'upd'
            ? `<td class="small muted">${x.updated && !isNaN(new Date(x.updated)) ? new Date(x.updated).toLocaleDateString('ru-RU') : '—'}</td>`
            : k === 'tags'
              ? `<td><input data-ltg="${x.id}" value="${esc(val(x, k))}" aria-label="Метки: ${esc(x.title)}"></td>`
              : `<td><input data-ltf="${x.id}|${k.slice(1)}" value="${esc(val(x, k))}" aria-label="${esc(F[Number(k.slice(1))])}: ${esc(x.title)}"></td>`;
    return HTM`<div class="lr-h"><h2>Таблица страниц${st.cat ? ': ' + esc(catRu(st.cat)) : ''}</h2></div>\
      <div class="row gap wrap lr-tf"><label class="f">Тип<select data-ltt="type"><option value="">все типы</option>${Object.entries(PT)
        .map(([k, v]) => `<option value="${k || '-'}"${T.type === k && T.type ? ' selected' : ''}>${esc(v[0])}</option>`)
        .join('')}</select></label><label class="f">Метка<select data-ltt="tag"><option value="">все</option>${tags
        .map(t => `<option${T.tag === t ? ' selected' : ''}>${esc(t)}</option>`)
        .join(
          ''
        )}</select></label><span class="muted small">Строк: ${rows.length}. Поля можно править прямо в ячейке; щелчок по заголовку — сортировка.</span></div>\
      ${
        rows.length
          ? `<div class="lr-tblw"><table class="rx-tbl lr-tbl"><thead><tr>${cols.map(th).join('')}</tr></thead><tbody>${rows
              .map(x => `<tr data-ltr="${x.id}">${cols.map(c => td(x, c)).join('')}</tr>`)
              .join('')}</tbody></table></div>`
          : '<p class="muted">Таких страниц нет. Поменяй тип, метку, раздел или поиск.</p>'
      }`;
  };
  // Лор: вид страницы и вид книги (чтение и правка, поля типов страниц, ссылки, персонажи кампании) — в lore-views.js
  const $Views = {
    get KINDS() {
      return KINDS;
    },
    get PT() {
      return PT;
    },
    get backlinks() {
      return backlinks;
    },
    get mentions() {
      return mentions;
    },
    get linkMentions() {
      return linkMentions;
    },
    get db() {
      return I.db;
    },
    get inCamp() {
      return inCamp;
    },
    get kids() {
      return kids;
    },
    get linkify() {
      return linkify;
    },
    get st() {
      return st;
    },
    get TPL() {
      return TPL;
    },
    softOf,
    softLinks,
  };
  const { pageHTML, bookHTML } = makeViews($Views);
  // страница другой книги (из графа): переключить книгу и открыть
  const openAt = (bid, pid) => {
    const bk = I.db.books.find(x => x.id === bid),
      pg = bk && bk.pages.find(x => x.id === pid);
    if (!pg) return;
    st.book = bk.id;
    st.home = false;
    st.cat = '';
    go(pg);
  };
  // Лор: граф ссылок — в lore-graph.js
  const LG = makeLoreGraph({
    get db() {
      return I.db;
    },
    st,
    PT,
    findAny,
    targets,
    persist,
    openAt,
    plain,
  });
  const go = (pg, edit = false, nohist = false) => {
    if ((pg ? pg.id : null) !== st.page) st.mentOn = false;
    st.page = pg ? pg.id : null;
    st.edit = edit;
    st.graph = false;
    if (pg) st.tbl.on = false;
    if (pg && !nohist) {
      st.hist = (st.hist || []).slice(0, (st.hi ?? -1) + 1);
      if (st.hist[st.hist.length - 1] !== pg.id) st.hist.push(pg.id);
      st.hi = st.hist.length - 1;
    }
    draw();
  };
  // Лор: обработчики — нажатия, перетаскивание страниц и книг, ввод и изменения полей — в lore-events.js
  const $Events = {
    get CATS() {
      return CATS;
    },
    get book() {
      return book;
    },
    get db() {
      return I.db;
    },
    get draw() {
      return draw;
    },
    get findAny() {
      return findAny;
    },
    get plain() {
      return plain;
    },
    get go() {
      return go;
    },
    get htmlToMd() {
      return htmlToMd;
    },
    get linkify() {
      return linkify;
    },
    get newBook() {
      return newBook;
    },
    get newPage() {
      return newPage;
    },
    get open() {
      return open;
    },
    get page() {
      return page;
    },
    get parentOf() {
      return parentOf;
    },
    get persist() {
      return persist;
    },
    get relink() {
      return relink;
    },
    get root() {
      return root;
    },
    get scrub() {
      return scrub;
    },
    get st() {
      return st;
    },
    get linkMentions() {
      return linkMentions;
    },
    get openAt() {
      return openAt;
    },
    get lastOf() {
      return lastOf;
    },
    get PT() {
      return PT;
    },
    get TPL() {
      return TPL;
    },
    mentions,
    linkSoft,
  };
  const {} = makeEvents($Events);
  draw();
}
