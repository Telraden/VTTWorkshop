import { reg } from './reg.js';
import { $, HTM, cleanHTML, esc, h, icon, uid, escLayer } from './util.js';
import { TS } from './table-state.js';
import { Sys } from './systems.js';
import { Lore } from './lore.js';
import { Secrets } from './lore-secrets.js';
import { RichEdit } from './rich-edit.js';
import { makeViews } from './chron-views.js';
import { Sound } from './sound.js';
import { ENC, judge } from './encounter-rules.js';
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
    enc: ['Бюджет встречи', 'u-builder-encounter'],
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
  // заметки — общий редактор (0.046): списки, чек-листы, таблицы; прежний простой текст (c.text) становится абзацами
  const notesBody = c =>
    `${RichEdit.bar({ keys: ['chk', 'table'] })}<div class="rx gms-ed" data-rx="at" data-gc="text" contenteditable="true" spellcheck="true" lang="ru" role="textbox" aria-multiline="true" aria-label="Заметки сессии" data-ph="Что важно помнить в этой сессии">${
      c.html != null ? cleanHTML(c.html) : RichEdit.fromText(c.text)
    }</div>`;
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
  // бюджет встречи (D&D, PF2e): уровни — у персонажей кампании (можно поправить), противники — строки «сколько × класс/уровень»
  const ENC_SYS = { dnd2024: 'D&D 5.5e', pf2e: 'Pathfinder 2e' };
  async function encParty(c) {
    const b = book(),
      list = (await api.charList()).filter(x => (!b || Lore.inCamp(x, b)) && ENC[x.system]);
    const sys = c.sys && ENC[c.sys] ? c.sys : (list[0] && list[0].system) || 'dnd2024';
    return { sys, lv: list.filter(x => x.system === sys).map(x => Number(x.peek && x.peek.lvl) || 1) };
  }
  async function encBody(c) {
    const P = await encParty(c),
      R = ENC[P.sys],
      lv = c.lv
        ? String(c.lv)
            .split(/[\s,;]+/)
            .map(Number)
            .filter(n => n > 0)
        : P.lv,
      pl = Number(c.pl) || (lv.length ? Math.round(lv.reduce((a, b) => a + b, 0) / lv.length) : 1),
      foes = c.foes && c.foes.length ? c.foes : [{ n: 1, v: R.unit === 'cr' ? '1' : String(pl) }],
      J = lv.length ? judge(R, lv, pl, foes) : null,
      word = J
        ? J.at < 0
          ? `выше порога «${R.levels[R.levels.length - 1]}»`
          : R.levels[J.at] + (J.at || R.unit !== 'cr' ? '' : ' или легче')
        : '';
    return HTM`<div class="row gap"><select data-gc="sys">${Object.entries(ENC_SYS)
      .map(([k, n]) => `<option value="${k}"${k === P.sys ? ' selected' : ''}>${n}</option>`)
      .join(
        ''
      )}</select>      <label class="f" title="Уровни персонажей через запятую; пусто — по персонажам кампании">Уровни<input data-gc="lv" value="${esc(c.lv || '')}" placeholder="${esc(P.lv.join(', ') || 'нет персонажей')}"></label>${
      R.partyLevel
        ? `<label class="f">Уровень партии<input type="number" min="-1" max="25" data-gc="pl" value="${esc(c.pl || '')}" placeholder="${pl}"></label>`
        : ''
    }</div>      <table class="g-sk"><tr><th>Сколько</th><th>${R.unitRu}</th><th>Опыт</th><th></th></tr>${foes
      .map((f, i) => {
        const x = R.xp(f.v, pl);
        return HTM`<tr><td><input type="number" min="0" max="99" data-gc="fn" data-i="${i}" value="${esc(f.n)}"></td>            <td><select data-gc="fv" data-i="${i}">${R.opts.map(o => `<option${String(f.v) === o ? ' selected' : ''}>${o}</option>`).join('')}</select></td>            <td>${x == null ? 'вне таблицы' : (x * (Number(f.n) || 0)).toLocaleString('ru-RU')}</td>            <td><button type="button" class="x" data-gk="fdel" data-i="${i}" title="Убрать">${icon('close')}</button></td></tr>`;
      })
      .join('')}</table><button type="button" class="btn ghost sm" data-gk="fadd">${icon('plus')}Противник</button>${
      J ? HTML_SUM(R, J, word) : '<p class="muted small">Нет уровней персонажей: впиши их в поле «Уровни».</p>'
    }<p class="muted small">${esc(R.note)} Источник: ${esc(R.src)}.</p>`;
  }
  const HTML_SUM = (R, J, word) =>
    `<p><b>Опыт: ${J.total.toLocaleString('ru-RU')}</b> — ${esc(word)}${J.off ? ` (вне таблицы: ${J.off})` : ''}</p><p class="small">${R.levels
      .map((n, k) => `${n}: ${J.B[k].toLocaleString('ru-RU')}`)
      .join(' · ')}</p>`;
  const BODY = {
    enc: () => '<p class="muted small">Загрузка…</p>',
    lore: loreBody,
    gen: genBody,
    notes: notesBody,
    party: () => '<p class="muted small">Загрузка…</p>',
    sound: () => '',
  };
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
      if (c.kind === 'enc') encBody(c).then(html => b.isConnected && (b.innerHTML = html));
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
    if (k === 'fadd') (c.foes = c.foes || [{ n: 1, v: '1' }]).push({ n: 1, v: c.foes[c.foes.length - 1].v });
    if (k === 'fdel' && c.foes) c.foes.splice(Number(b.dataset.i), 1);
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
    if (c && t.dataset.gc === 'sys') {
      c.sys = t.value;
      delete c.foes;
      delete c.pl;
    }
    if (c && (t.dataset.gc === 'lv' || t.dataset.gc === 'pl')) c[t.dataset.gc] = t.value.trim();
    if (c && (t.dataset.gc === 'fn' || t.dataset.gc === 'fv')) {
      const R = ENC[c.sys] || ENC.dnd2024;
      c.foes = c.foes && c.foes.length ? c.foes : [{ n: 1, v: R.unit === 'cr' ? '1' : String(Number(c.pl) || 1) }];
      const f = c.foes[Number(t.dataset.i)];
      if (f) f[t.dataset.gc === 'fn' ? 'n' : 'v'] = t.dataset.gc === 'fn' ? Math.max(0, Number(t.value) || 0) : t.value;
    }
    if (c && c.kind === 'enc') {
      save();
      return draw();
    }
    save();
    if (t.tagName === 'SELECT') draw();
  }
  function onInput(e) {
    const c = cardOf(e.target);
    if (c && e.target.dataset.gc === 'text') {
      if (e.target.isContentEditable) {
        c.html = e.target.innerHTML;
        c.text = RichEdit.plainOf(c.html);
      } else c.text = e.target.value;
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
    escLayer(
      () => el,
      () => close(),
      { stop: true }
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
