import { reg } from './reg.js';
import { $, HTM, cleanHTML, esc, h, icon, uid } from './util.js';
import { TS } from './table-state.js';
import { Sys } from './systems.js';
import { Lore } from './lore.js';
import { Secrets } from './lore-secrets.js';
import { makeViews } from './chron-views.js';
import { Sound } from './sound.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GmScreen: () => GmScreen });
// Экран ведущего (Ctrl+G или кнопка в шапке): окно поверх приложения с карточками, которые ведущий выбирает сам —
// страница лора, генератор из хроники, заметки, звук, сводка отряда. Набор, порядок и содержимое карточек
// хранятся у кампании (kv gm:<id кампании>, без кампании — gm:-); последняя кампания — kv gmscreen.
// В окне игроков (?player=) экрана нет.
// VTT Workshop © Sardor Isakhodjaev
const GmScreen = (() => {
  const PLAYER = /[?&]player=/.test(location.search);
  const KINDS = {
    notes: ['Заметки сессии', 'u-notes'],
    party: ['Сводка отряда', 'u-party'],
    sound: ['Звук', 'u-music'],
    lore: ['Страница лора', 'u-lore'],
    gen: ['Генератор', 'dice'],
  };
  // случайная строка таблицы генератора — та же функция, что в хронике; книга кампании не меняется
  const { pickRow } = makeViews({});
  let el = null,
    camp = '',
    L = null,
    saveT;
  const rolls = {};
  const keyOf = id => 'gm:' + (id || '-');
  const camps = () => Lore.books().filter(b => b.kind === 'campaign');
  const book = () => (camp ? Lore.book(camp) : null);
  const blank = () => ({ cards: ['notes', 'party', 'sound'].map(kind => ({ id: uid(), kind })) });
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      api.kvSet(keyOf(camp), L);
    }, 250);
  };

  // ---------- кампания и раскладка ----------
  // какая кампания: последняя открытая здесь, иначе кампания сцены стола, иначе первая
  async function pickCamp() {
    const ids = camps().map(b => b.id),
      last = (await api.kvGet('gmscreen', null)) || {};
    return [last.camp, TS.sc && TS.sc.camp, ids[0]].find(x => x && ids.includes(x)) || '';
  }
  async function useCamp(id) {
    camp = id;
    L = (await api.kvGet(keyOf(id), null)) || blank();
    L.cards = L.cards || [];
    api.kvSet('gmscreen', { camp: id });
  }

  // ---------- карточки ----------
  // страницы кампании и ее сеттинга
  function pagesOf(b) {
    const par = b && b.parent ? Lore.book(b.parent) : null;
    return [b, par].filter(Boolean).flatMap(x => (x.pages || []).map(p => ({ b: x, p })));
  }
  function loreBody(c) {
    const L2 = pagesOf(book()),
      cur = L2.find(x => x.p.id === c.page) || L2[0];
    if (!L2.length) return '<p class="muted small">В кампании нет страниц лора.</p>';
    return HTM`<select data-gc="page">${L2.map(
      x =>
        `<option value="${x.p.id}"${x === cur ? ' selected' : ''}>${esc(x.p.title || 'Без названия')}${x.b !== book() ? ' (сеттинг)' : ''}</option>`
    ).join('')}</select><div class="gms-page">${
      // экран видит только ведущий: секреты показаны с подписью, без кнопок открытия
      cleanHTML(Secrets.expand(cur.p, 'gmview')) || '<p class="muted">Страница пуста.</p>'
    }</div>`;
  }
  function genBody(c) {
    const G = ((book() || {}).chron || {}).gens || [],
      i = Math.min(Number(c.gen) || 0, G.length - 1);
    if (!G.length) return '<p class="muted small">В хронике кампании нет таблиц генераторов.</p>';
    return HTM`<div class="row gap"><select data-gc="gen">${G.map(
      (g, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${esc(g.name || 'Таблица')}</option>`
    ).join('')}</select><button type="button" class="btn sm" data-gk="roll" data-n="1">${icon('dice')}Бросить</button>\
      <button type="button" class="btn ghost sm" data-gk="roll" data-n="3">×3</button></div>${
        rolls[c.id] ? `<p class="ch-gres">${rolls[c.id].map(esc).join('<br>')}</p>` : ''
      }`;
  }
  const notesBody = c => `<textarea rows="8" data-gc="text" placeholder="Что важно помнить в этой сессии">${esc(c.text || '')}</textarea>`;
  // сводка отряда: персонажи кампании и их хиты (первая полоска движка); чего нет — «—»
  async function partyRows() {
    const b = book(),
      list = (await api.charList()).filter(c => !b || Lore.inCamp(c, b)),
      rows = [];
    for (const x of list) {
      const c = await api.charLoad(x.id),
        S = c && (await Sys.get(c.system)),
        E = S && Sys.eng(S);
      let hp = null;
      try {
        hp = E && E.bars ? E.bars(S, c.data)[0] : null;
      } catch (e) {
        hp = null;
      }
      rows.push(
        `<tr><td>${esc(x.name || 'Без имени')}</td><td>${hp && hp.max ? `${hp.v} / ${hp.max}` : '—'}</td><td>${x.peek && x.peek.lvl ? x.peek.lvl : '—'}</td></tr>`
      );
    }
    return rows.length
      ? `<table class="g-sk"><tr><th>Кто</th><th>Хиты</th><th>Уровень</th></tr>${rows.join('')}</table>${
          b ? '' : '<p class="muted small">Кампании нет — показаны все персонажи.</p>'
        }`
      : '<p class="muted small">У кампании нет персонажей.</p>';
  }
  const BODY = { lore: loreBody, gen: genBody, notes: notesBody, party: () => '<p class="muted small">Загрузка…</p>', sound: () => '' };
  const card = (c, i, n) =>
    HTM`<section class="gms-card${c.kind === 'lore' ? ' wide' : ''}" data-cid="${c.id}"><header>${icon(KINDS[c.kind][1])}<b>${KINDS[c.kind][0]}</b>\
      <span class="sp"></span><button type="button" class="x" data-gk="left" title="Раньше"${i ? '' : ' disabled'}>${icon('u-chevron-left')}</button>\
      <button type="button" class="x" data-gk="right" title="Позже"${i < n - 1 ? '' : ' disabled'}>${icon('u-chevron-right')}</button>\
      <button type="button" class="x" data-gk="del" title="Убрать карточку">${icon('close')}</button></header>\
      <div class="gms-b">${BODY[c.kind](c)}</div></section>`;

  // ---------- окно ----------
  function draw() {
    const C = camps(),
      cards = L.cards.filter(c => KINDS[c.kind]);
    el.innerHTML = HTM`<div class="gms-top"><h2>${icon('u-dashboard')} Экран ведущего</h2>\
      <label class="f">Кампания<select data-gs="camp"><option value="">— без кампании —</option>${C.map(
        b => `<option value="${b.id}"${b.id === camp ? ' selected' : ''}>${esc(b.name)}</option>`
      ).join(
        ''
      )}</select></label><label class="f">Добавить карточку<select data-gs="add"><option value="">— выбрать —</option>${Object.entries(
        KINDS
      )
        .map(([k, [n]]) => `<option value="${k}">${n}</option>`)
        .join('')}</select>\
      </label><span class="sp"></span><button type="button" class="x" data-gk="close" title="Закрыть (Esc)">${icon('close')}</button></div>\
      <div class="gms-grid">${cards.map((c, i) => card(c, i, cards.length)).join('') || '<p class="muted">Карточек нет. Добавь нужные сверху.</p>'}</div>`;
    for (const c of cards) {
      const b = $(`[data-cid="${c.id}"] .gms-b`, el);
      if (c.kind === 'sound') Sound.mount(b);
      if (c.kind === 'party') partyRows().then(html => b.isConnected && (b.innerHTML = html));
    }
  }
  const cardOf = t => {
    const s = t.closest('[data-cid]');
    return s ? L.cards.find(c => c.id === s.dataset.cid) : null;
  };
  // кнопки карточек: порядок, убрать, бросок генератора
  function onClick(e) {
    const b = e.target.closest('[data-gk]');
    if (!b) return;
    const k = b.dataset.gk,
      c = cardOf(b),
      i = c ? L.cards.indexOf(c) : -1;
    if (k === 'close') return close();
    if (k === 'del') L.cards.splice(i, 1);
    if (k === 'left' || k === 'right') {
      const j = i + (k === 'left' ? -1 : 1);
      if (j < 0 || j >= L.cards.length) return;
      [L.cards[i], L.cards[j]] = [L.cards[j], L.cards[i]];
    }
    if (k === 'roll') {
      const G = ((book() || {}).chron || {}).gens || [],
        g = G[Math.min(Number(c.gen) || 0, G.length - 1)];
      if (g) rolls[c.id] = Array.from({ length: Number(b.dataset.n) || 1 }, () => pickRow(g.rows));
    }
    save();
    draw();
  }
  async function onChange(e) {
    const t = e.target,
      c = cardOf(t);
    if (t.dataset.gs === 'camp') {
      clearTimeout(saveT);
      await api.kvSet(keyOf(camp), L);
      await useCamp(t.value);
      return draw();
    }
    if (t.dataset.gs === 'add' && KINDS[t.value]) {
      L.cards.push({ id: uid(), kind: t.value });
      save();
      return draw();
    }
    if (c && t.dataset.gc === 'page') c.page = t.value;
    if (c && t.dataset.gc === 'gen') c.gen = Number(t.value) || 0;
    save();
    if (t.tagName === 'SELECT') draw();
  }
  function onInput(e) {
    const c = cardOf(e.target);
    if (c && e.target.dataset.gc === 'text') {
      c.text = e.target.value;
      save();
    }
  }
  // открытие идет с ожиданиями: второй Ctrl+G за это время не должен создать второй экран
  let opening = false;
  async function open() {
    if (PLAYER || el || opening) return;
    opening = true;
    try {
      await Lore.ensure();
      await useCamp(await pickCamp());
    } finally {
      opening = false;
    }
    if (el) return;
    el = h('<div class="gms" id="gmscreen" role="dialog" aria-label="Экран ведущего"></div>');
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('input', onInput);
    document.body.appendChild(el);
    draw();
  }
  function close() {
    if (!el) return;
    clearTimeout(saveT);
    api.kvSet(keyOf(camp), L);
    el.remove();
    el = null;
  }
  const toggle = () => (el ? close() : open());

  if (PLAYER) {
    const b = $('#gmsBtn');
    if (b) b.remove();
  } else {
    document.addEventListener('click', e => e.target.closest('#gmsBtn') && toggle());
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyG') {
        e.preventDefault();
        toggle();
      }
    });
    // Esc закрывает экран, если поверх нет другого окна (оно закроется своим обработчиком)
    document.addEventListener(
      'keydown',
      e => {
        if (e.key === 'Escape' && el && !document.querySelector('#mdl, .mdl, #jump, #findBar')) {
          e.stopImmediatePropagation();
          close();
        }
      },
      true
    );
  }
  // записать недописанное сразу (уход из окна)
  const flush = async () => {
    if (!saveT) return;
    clearTimeout(saveT);
    saveT = null;
    await api.kvSet(keyOf(camp), L);
  };
  return { open, close, toggle, flush, isOpen: () => !!el };
})();

export { GmScreen };
