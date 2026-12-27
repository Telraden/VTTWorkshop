import { G$, reg } from './reg.js';
import { $, $$, HTM, Parts, cleanHTML, esc, h, icon, uid, escLayer, toast } from './util.js';
import { TS } from './table-state.js';
import { Sys } from './systems.js';
import { Lore } from './lore.js';
import { Secrets } from './lore-secrets.js';
import { RichEdit } from './rich-edit.js';
import { makeViews } from './chron-views.js';
import { Sound } from './sound.js';
import { ENC, judge } from './encounter-rules.js';
import { Enc } from './table-enc.js';
import { Bst } from './bestiary-net.js';
import { need } from './lazy.js';
import { RTables } from './rtables.js';
import { CardGrid } from './card-grid.js';
import { WinFloat } from './win-float.js';
import { Morph } from './ui-morph.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ GmScreen: () => GmScreen });
// Экран ведущего (Ctrl+G или кнопка в шапке). Панели: Сессия, Отряд, Связи, Бой, Звук, Справка, Заготовки; в каждой — карточки,
// которые сворачиваются, перетаскиваются за заголовок и тянутся за правый нижний угол (card-grid.js).
// Кампания — открытого стола, иначе режима «Подготовка» (G$.Prep.camp() или событие 'prep-camp'), иначе выбранная здесь.
// Раскладка (панель, карточки, их размер и настройки) — kv gm:<id кампании>, без кампании — gm:-; последняя выбранная
// кампания — kv gmscreen. Тексты заметок (сессии, личные, свои шпаргалки) лежат в книге кампании, в заметках доски
// ведущего (chron.notes, поле gms: 'sess' | 'own' | 'cheat'): один источник, игрокам по сети не уходят (net-lore.js
// chron.notes не отдает). Прежний текст карточки «Заметки сессии» (поля html и text в kv) переносится туда при первом
// открытии и в kv остается. Заготовки — ссылки на сцены, встречи, записи бестиария и страницы лора, своего хранилища нет.
// Правка поля не перерисовывает экран; выбор и кнопки перерисовывают только свою карточку.
// В окне игроков (?player=) экрана нет.
// VTT Workshop © Sardor Isakhodjaev
// стили экрана и сетки карточек — своим файлом перед ux-look.css (index.html не трогаем: его правят другие части)
if (!document.querySelector('link[href="css/gmscreen.css"]')) {
  const l = document.createElement('link'),
    look = document.querySelector('link[href="css/ux-look.css"]');
  l.rel = 'stylesheet';
  l.href = 'css/gmscreen.css';
  if (look) look.before(l);
  else document.head.appendChild(l);
}
// окно экрана — общий механизм плавающих окон (win-float.js): тащится за верхнюю строку, тянется за края и уголок, не заходит под
// шапку; место и размер помнятся у каждой кампании, двойной щелчок по верхней строке — как было
WinFloat.register({ name: 'gmscreen', sel: '#gmscreen', head: '.gms-top', key: 'gmscreen', camp: true, min: [360, 320] });
const GmScreen = (() => {
  const PLAYER = /[?&]player=/.test(location.search);
  const PANELS = [
    ['sess', 'Сессия', 'u-notes'],
    ['party', 'Отряд', 'u-party'],
    ['rels', 'Связи', 'u-relationships'],
    ['fight', 'Бой', 'initiative'],
    ['sound', 'Звук', 'u-music'],
    ['ref', 'Справка', 'shield'],
    ['prep', 'Заготовки', 'package'],
  ];
  // вид карточки: название, значок, панель по умолчанию, подсказка в списке «Добавить»
  const KINDS = {
    snote: ['Заметки сессии', 'u-notes', 'sess'],
    own: ['Личные заметки', 'journal', 'sess'],
    gen: ['Генератор', 'dice', 'sess'],
    party: ['Сводка отряда', 'u-party', 'party'],
    rels: ['Связи и отношения', 'u-relationships', 'rels'],
    enc: ['Бюджет встречи', 'u-builder-encounter', 'fight'],
    tenc: ['Встречи стола', 'initiative', 'fight'],
    sound: ['Звук', 'u-music', 'sound'],
    cheat: ['Шпаргалки', 'shield', 'ref'],
    lore: ['Страница лора', 'u-lore', 'ref'],
    prep: ['Заготовки', 'package', 'prep'],
    rgen: ['Генераторы', 'dice', 'prep'],
  };
  const DEF = {
    sess: ['snote', 'own', 'gen'],
    party: ['party'],
    rels: ['rels'],
    fight: ['tenc', 'enc'],
    sound: ['sound'],
    ref: ['cheat', 'lore'],
    prep: ['prep', 'rgen'],
  };
  const NOTE_KIND = { snote: 'sess', own: 'own', cheat: 'cheat' };
  // случайная строка таблицы генератора — та же функция, что в хронике; книга кампании не меняется
  const { pickRow } = makeViews({});
  let el = null,
    camp = '',
    L = null,
    saveT,
    grid = null,
    watchT = 0;
  const rolls = {};
  const keyOf = id => 'gm:' + (id || '-');
  const camps = () => Lore.books().filter(b => b.kind === 'campaign');
  const book = () => (camp ? Lore.book(camp) : null);
  // доска связей — на всю ширину панели и выше обычной карточки
  const mk = kind => ({ id: uid(), kind, panel: KINDS[kind][2], ...(kind === 'rels' ? { w: 9, h: 640 } : {}) });
  const blank = () => ({ v: 4, tab: 'sess', cards: PANELS.flatMap(([p]) => DEF[p].map(mk)) });
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      saveT = null;
      api.kvSet(keyOf(camp), L);
    }, 250);
  };
  // раскладка 1 (до 14.12.2026): карточки без панелей, «notes» — заметки сессии; данные карточек не теряются.
  // Раскладка 2 (до 20.12.2026): без панели «Связи» — ее карточка добавляется, остальное как было.
  // Раскладка 3 (до 21.12.2026): без карточки «Генераторы» в «Заготовках» — она добавляется
  function upgrade(x) {
    x = x || blank();
    if (x.v === 4) return x;
    if (x.v === 3) {
      if (!x.cards.some(c => c.kind === 'rgen')) x.cards.push(mk('rgen'));
      x.v = 4;
      return x;
    }
    if (x.v === 2) {
      for (const k of ['rels', 'rgen']) if (!x.cards.some(c => c.kind === k)) x.cards.push(mk(k));
      x.v = 4;
      return x;
    }
    x.cards = (x.cards || [])
      .map(c => ({ ...c, kind: c.kind === 'notes' ? 'snote' : c.kind }))
      .filter(c => KINDS[c.kind])
      .map(c => ({ ...c, panel: KINDS[c.kind][2] }));
    // новые карточки по умолчанию — тех видов, которых у ведущего еще нет
    for (const [p] of PANELS) x.cards.push(...DEF[p].filter(k => !x.cards.some(c => c.kind === k)).map(mk));
    x.v = 4;
    x.tab = 'sess';
    return x;
  }

  // ---------- кампания ----------
  // стол открыт у ведущего — его кампания; режим «Подготовка» — его кампания; иначе null (выбор на экране)
  const tableOn = () => !!(TS.root && TS.root.isConnected && TS.store && !TS.player && !TS.netp);
  let prepCamp = null;
  function srcCamp() {
    if (tableOn()) return { id: TS.store.camp || '', from: 'table' };
    const P = G$.Prep;
    if (P && (!P.on || P.on()) && P.camp) {
      const id = P.camp();
      if (id != null) return { id, from: 'prep' };
    }
    if (prepCamp != null) return { id: prepCamp, from: 'prep' };
    return null;
  }
  async function pickCamp() {
    const ids = camps().map(b => b.id),
      s = srcCamp();
    if (s) return s.id && ids.includes(s.id) ? s.id : '';
    const last = (await api.kvGet('gmscreen', null)) || {};
    return [last.camp, ids[0]].find(x => x && ids.includes(x)) || '';
  }
  async function useCamp(id) {
    camp = id;
    L = upgrade(await api.kvGet(keyOf(id), null));
    if (!PANELS.some(p => p[0] === L.tab)) L.tab = 'sess';
    if (!srcCamp()) api.kvSet('gmscreen', { camp: id });
    moveOldNotes();
  }
  async function switchCamp(id) {
    clearTimeout(saveT);
    saveT = null;
    await api.kvSet(keyOf(camp), L);
    await useCamp(id);
    draw();
  }

  // ---------- заметки в книге кампании ----------
  const notesOf = B => {
    const d = (B.chron = B.chron || {});
    return (d.notes = d.notes || []);
  };
  const noteGet = c => {
    const B = book();
    return B && c.note ? notesOf(B).find(n => n.id === c.note) || null : null;
  };
  function noteNew(c, txt = {}) {
    const B = book();
    if (!B) return null;
    const n = {
      id: uid(),
      gms: NOTE_KIND[c.kind] || 'sess',
      title: KINDS[c.kind][0],
      color: c.kind === 'own' ? '#9b8cff' : '#34d6c8',
      text: '',
      ...txt,
    };
    notesOf(B).push(n);
    c.note = n.id;
    Lore.save();
    save();
    return n;
  }
  // прежний текст карточки «Заметки сессии» (kv) — в книгу кампании, если его там еще нет; в kv он остается
  function moveOldNotes() {
    if (!book()) return;
    for (const c of L.cards)
      if (NOTE_KIND[c.kind] && !c.note && ((c.html && RichEdit.plainOf(c.html).trim()) || (c.text && c.text.trim())))
        noteNew(c, {
          html: c.html != null ? cleanHTML(c.html) : RichEdit.fromText(c.text),
          text: c.text || RichEdit.plainOf(c.html || ''),
        });
  }
  const noteHtml = n => (n ? (n.html != null ? cleanHTML(n.html) : RichEdit.fromText(n.text || '')) : '');

  // ---------- карточки ----------
  // страницы кампании и ее сеттинга
  function pagesOf(b) {
    const par = b && b.parent ? Lore.book(b.parent) : null;
    return [b, par].filter(Boolean).flatMap(x => (x.pages || []).map(p => ({ b: x, p })));
  }
  // игрокам — как кнопка «Игрокам» в «Лоре»: без закрытых секретов, без ссылок; «только ведущему» — одна картинка
  // стол — ленивый модуль: показ игрокам загружает его (lazy.js)
  async function showPage(b, p) {
    const T = G$.Table || (await need('table')).Table;
    if (!T) return;
    const hid = Secrets.count(p).closed;
    T.handout({
      title: p.title,
      img: p.img,
      html: p.gm ? '' : Secrets.expand(p, 'players').replace(/<a [^>]*>([^<]*)<\/a>/g, '$1'),
    });
    toast(
      p.gm
        ? 'Показана только картинка: страница помечена «только ведущему»'
        : 'Отправлено в окно игроков' + (hid ? `; закрытых секретов не видно: ${hid}` : '')
    );
  }
  function loreBody(c) {
    const L2 = pagesOf(book()),
      cur = L2.find(x => x.p.id === c.page) || L2[0];
    if (!L2.length) return '<p class="muted small">В кампании нет страниц лора.</p>';
    return HTM`<div class="gms-row"><select data-gc="page" aria-label="Страница">${L2.map(
      x =>
        `<option value="${x.p.id}"${x === cur ? ' selected' : ''}>${esc(x.p.title || 'Без названия')}${x.b !== book() ? ' (сеттинг)' : ''}</option>`
    ).join('')}</select><button type="button" class="btn ghost sm" data-gk="lopen">${icon('u-edit')}Открыть</button>\
      <button type="button" class="btn ghost sm" data-gk="lshow">${icon('u-show')}Показать игрокам</button></div><div class="gms-page">${
        // экран видит только ведущий: секреты показаны с подписью, без кнопок открытия
        cleanHTML(Secrets.expand(cur.p, 'gmview')) || '<p class="muted">Страница пуста.</p>'
      }</div>`;
  }
  function genBody(c) {
    const G = ((book() || {}).chron || {}).gens || [],
      i = Math.min(Number(c.gen) || 0, G.length - 1);
    if (!G.length) return '<p class="muted small">В хронике кампании нет таблиц генераторов.</p>';
    return HTM`<div class="gms-row"><select data-gc="gen" aria-label="Таблица">${G.map(
      (g, j) => `<option value="${j}"${j === i ? ' selected' : ''}>${esc(g.name || 'Таблица')}</option>`
    ).join('')}</select><button type="button" class="btn sm" data-gk="roll" data-n="1">${icon('dice')}Бросить</button>\
      <button type="button" class="btn ghost sm" data-gk="roll" data-n="3">×3</button></div>${
        rolls[c.id] ? `<p class="ch-gres" aria-live="polite">${rolls[c.id].map(esc).join('<br>')}</p>` : ''
      }`;
  }
  // заметки — общий редактор: списки, чек-листы, таблицы
  const PH = {
    snote: 'Что важно помнить в этой сессии',
    own: 'Только для тебя: игроки это не видят',
    cheat: 'Свое: правила дома, цифры, имена',
  };
  function notesBody(c) {
    const n = noteGet(c),
      B = book(),
      S = ((B || {}).chron || {}).sess || [],
      html = n ? noteHtml(n) : B ? '' : c.html != null ? cleanHTML(c.html) : RichEdit.fromText(c.text);
    return `${
      c.kind === 'snote' && S.length
        ? `<label class="f gms-sess">Сессия<select data-gc="sess"><option value="">— не выбрана —</option>${S.map(
            s =>
              `<option value="${esc(s.id)}"${n && n.sess === s.id ? ' selected' : ''}>${esc((s.n ? '№' + s.n + ' ' : '') + (s.title || 'Сессия'))}</option>`
          ).join('')}</select></label>`
        : ''
    }${RichEdit.bar({ keys: ['chk', 'table'] })}<div class="rx gms-ed" data-rx="at" data-gc="text" contenteditable="true" spellcheck="true" lang="ru" role="textbox" aria-multiline="true" aria-label="${esc(KINDS[c.kind][0])}" data-ph="${esc(PH[c.kind] || '')}">${html}</div>${
      c.kind === 'own' ? '<p class="muted small gms-hint">Видишь только ты: по сети игрокам не уходит.</p>' : ''
    }${B ? '' : '<p class="muted small gms-hint">Без кампании заметка хранится только на этом экране.</p>'}`;
  }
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
    return HTM`<div class="gms-row"><select data-gc="sys" aria-label="Система">${Object.entries(ENC_SYS)
      .map(([k, n]) => `<option value="${k}"${k === P.sys ? ' selected' : ''}>${n}</option>`)
      .join(
        ''
      )}</select><label class="f" data-tip="Уровни персонажей через запятую; пусто — по персонажам кампании">Уровни<input data-gc="lv" value="${esc(c.lv || '')}" placeholder="${esc(P.lv.join(', ') || 'нет персонажей')}"></label>${
      R.partyLevel
        ? `<label class="f">Уровень партии<input type="number" min="-1" max="25" data-gc="pl" value="${esc(c.pl || '')}" placeholder="${pl}"></label>`
        : ''
    }</div><table class="g-sk"><tr><th>Сколько</th><th>${R.unitRu}</th><th>Опыт</th><th></th></tr>${foes
      .map((f, i) => {
        const x = R.xp(f.v, pl);
        return HTM`<tr><td><input type="number" min="0" max="99" data-gc="fn" data-i="${i}" value="${esc(f.n)}" aria-label="Сколько"></td><td><select data-gc="fv" data-i="${i}" aria-label="${esc(R.unitRu)}">${R.opts.map(o => `<option${String(f.v) === o ? ' selected' : ''}>${o}</option>`).join('')}</select></td><td>${x == null ? 'вне таблицы' : (x * (Number(f.n) || 0)).toLocaleString('ru-RU')}</td><td><button type="button" class="x" data-gk="fdel" data-i="${i}" data-tip="Убрать" aria-label="Убрать противника">${icon('close')}</button></td></tr>`;
      })
      .join('')}</table><button type="button" class="btn ghost sm" data-gk="fadd">${icon('plus')}Противник</button>${
      J ? HTML_SUM(R, J, word) : '<p class="muted small">Нет уровней персонажей: впиши их в поле «Уровни».</p>'
    }<p class="muted small">${esc(R.note)} Источник: ${esc(R.src)}.</p>`;
  }
  const HTML_SUM = (R, J, word) =>
    `<p><b>Опыт: ${J.total.toLocaleString('ru-RU')}</b> — ${esc(word)}${J.off ? ` (вне таблицы: ${J.off})` : ''}</p><p class="small">${R.levels
      .map((n, k) => `${n}: ${J.B[k].toLocaleString('ru-RU')}`)
      .join(' · ')}</p>`;
  // встречи открытой сцены стола: какая идет, переход к другой, новая
  function tencBody() {
    if (!tableOn() || !TS.sc)
      return `<p class="muted small">Встречи живут на сценах стола. Открой стол, чтобы переключать их отсюда.</p><button type="button" class="btn ghost sm" data-gk="gotable">${icon('u-table')}Открыть стол</button>`;
    const C = TS.sc.combat || {},
      names = (C.list || []).map(x => {
        const t = (TS.sc.tokens || []).find(k => k.id === (x.id || x.tok));
        return (t && t.name) || x.name || '';
      });
    return HTM`<p class="small">Сцена: <b>${esc(TS.sc.name || 'Сцена')}</b></p><ul class="gms-list">${Enc.list()
      .map(
        e =>
          `<li${e.cur ? ' class="on"' : ''}><span>${esc(e.name)}<small class="muted"> — ${e.combat.on ? 'идет, раунд ' + e.combat.round : (e.combat.list || []).length ? 'остановлена' : 'не начата'}${(e.combat.list || []).length ? ', участников ' + e.combat.list.length : ''}</small></span>${
            e.cur
              ? '<small class="gms-tag">сейчас</small>'
              : `<button type="button" class="btn ghost sm" data-gk="tgo" data-id="${esc(e.id)}">Перейти</button>`
          }</li>`
      )
      .join('')}</ul>${
      names.filter(Boolean).length ? `<p class="small muted">В очереди: ${names.filter(Boolean).map(esc).join(', ')}</p>` : ''
    }<button type="button" class="btn ghost sm" data-gk="tadd">${icon('plus')}Новая встреча</button>`;
  }
  // шпаргалки: закрепленное в Компендиуме (шпаргалка системы кампании), таблицы ведущего, свое
  async function cheatBody(c) {
    const { Cheat } = await need('cheat'),
      B = book(),
      eng = c.eng || Cheat.engOf(B && B.sys) || 'gurps4',
      P = await Cheat.pinnedOf(eng),
      D = await RTables.load(),
      mine = (c.rt || []).map(id => D.tables.find(t => t.id === id)).filter(Boolean),
      rest = D.tables.filter(t => !mine.includes(t));
    return HTM`<h4 class="gms-h">Закреплено в шпаргалке <small class="muted">${P.n || ''}</small></h4><div class="gms-row"><select data-gc="eng" aria-label="Система шпаргалки">${[
      ['gurps4', 'GURPS'],
      ['dnd2024', 'D&D 5.5e'],
      ['pf2e', 'PF2e'],
      ['fate-fom2', 'FoM2'],
    ]
      .map(([k, n]) => `<option value="${k}"${k === eng ? ' selected' : ''}>${n}</option>`)
      .join('')}</select><button type="button" class="btn ghost sm" data-gk="cheat">${icon('shield')}Шпаргалка</button></div>${
      P.n
        ? `<div class="gms-pins cs-body">${P.html}</div>`
        : '<p class="muted small">Ничего не закреплено. В окне шпаргалки булавка у строки добавит ее сюда.</p>'
    }<h4 class="gms-h">Таблицы ведущего</h4>${
      mine.length
        ? `<ul class="gms-list">${mine
            .map(
              t =>
                `<li><span>${esc(t.name)}</span><button type="button" class="btn ghost sm" data-gk="rtroll" data-id="${esc(t.id)}">${icon('dice')}Бросить</button><button type="button" class="x" data-gk="rtdel" data-id="${esc(t.id)}" data-tip="Убрать из шпаргалок" aria-label="Убрать таблицу ${esc(t.name)}">${icon('close')}</button></li>${
                  rolls[c.id + t.id]
                    ? `<li class="ch-gres" aria-live="polite">${rolls[c.id + t.id].map(esc).join('<br>')} <button type="button" class="btn ghost sm" data-gk="rttell" data-id="${esc(t.id)}">${icon('u-chat')}В чат</button></li>`
                    : ''
                }`
            )
            .join('')}</ul>`
        : ''
    }${
      rest.length
        ? `<label class="f">Закрепить таблицу<select data-gc="rtadd"><option value="">— выбрать —</option>${rest.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>`
        : D.tables.length
          ? ''
          : '<p class="muted small">Таблиц ведущего нет: их заводят в «Инструментах» → «Таблицы».</p>'
    }<h4 class="gms-h">Свое</h4>${notesBody(c)}`;
  }
  // ---------- заготовки ----------
  const PT = { scene: 'Сцена', enc: 'Встреча', bst: 'Существо', page: 'Страница', ho: 'Раздатка' };
  async function scenesAll() {
    const st = tableOn() ? TS.store : (await Parts.load('table', 'scenes')) || { scenes: [] };
    return (st.scenes || []).filter(s => (s.camp || '') === (camp || ''));
  }
  async function prepSrc() {
    const S = await scenesAll(),
      P = pagesOf(book()),
      out = { scene: [], enc: [], bst: [], page: [], ho: [] };
    for (const s of S) {
      out.scene.push({ id: s.id, name: s.name || 'Сцена', s });
      for (const e of Enc.list(s)) if (e.id) out.enc.push({ id: s.id + '|' + e.id, name: (s.name || 'Сцена') + ' — ' + e.name, s, e });
    }
    for (const x of P) {
      const it = { id: x.p.id, name: x.p.title || 'Без названия', b: x.b, p: x.p };
      if (Bst.isEntry(x.p) && !Bst.isNote(x.p)) out.bst.push(it);
      else if (x.p.cat === 'Раздаточные') out.ho.push(it);
      else if (!x.p.own) out.page.push(it);
    }
    return out;
  }
  async function prepBody(c) {
    const src = await prepSrc(),
      items = (c.items || []).map(i => ({ i, x: (src[i.t] || []).find(y => y.id === i.id) })),
      t = PT[c.addT] ? c.addT : 'scene',
      left = src[t].filter(x => !(c.items || []).some(i => i.t === t && i.id === x.id));
    const act = (i, x) => {
      if (!x) return '<small class="muted">нет в кампании</small>';
      const b = [];
      if (i.t === 'scene' || i.t === 'enc' || i.t === 'bst')
        b.push(`<button type="button" class="btn sm" data-gk="ptable">${icon('u-table')}На стол</button>`);
      if (i.t === 'bst' || i.t === 'page' || i.t === 'ho')
        b.push(`<button type="button" class="btn ghost sm" data-gk="pshow">${icon('u-show')}Показать игрокам</button>`);
      if (i.t === 'page' || i.t === 'ho' || i.t === 'bst')
        b.push(
          `<button type="button" class="x" data-gk="popen" data-tip="Открыть запись окном" aria-label="Открыть ${esc(x.name)}">${icon('u-edit')}</button>`
        );
      return b.join('');
    };
    return HTM`${
      items.length
        ? `<ul class="gms-list gms-prep">${items
            .map(
              ({ i, x }) =>
                `<li data-pi="${esc(i.t + ':' + i.id)}"><span><small class="gms-tag">${PT[i.t]}</small> ${esc(x ? x.name : '(удалено)')}</span><span class="gms-acts">${act(i, x)}<button type="button" class="x" data-gk="pdel" data-tip="Убрать из заготовок (сама запись остается)" aria-label="Убрать из заготовок">${icon('close')}</button></span></li>`
            )
            .join('')}</ul>`
        : '<p class="muted small">Заготовок нет. Добавь сцены, встречи, существ, страницы и раздатки, которые понадобятся в сессии: они останутся на своих местах, здесь — только быстрый доступ.</p>'
    }<div class="gms-row gms-padd"><select data-gc="addT" aria-label="Что добавить">${Object.entries(PT)
      .map(([k, n]) => `<option value="${k}"${k === t ? ' selected' : ''}>${n}</option>`)
      .join('')}</select><select data-gc="padd" aria-label="Запись"><option value="">${
      left.length ? '— добавить —' : t === 'scene' || t === 'enc' ? '— нет сцен кампании —' : '— нечего добавить —'
    }</option>${left.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></div>`;
  }
  // сцена на столе: стол открыт — перейти; закрыт — сделать ее текущей и открыть стол кампании
  async function toScene(id) {
    const T = G$.Table && G$.Table.kit;
    if (tableOn()) {
      const s = TS.store.scenes.find(x => x.id === id);
      if (s && s !== TS.sc && T && T.goScene) T.goScene(s);
      return true;
    }
    const st = await Parts.load('table', 'scenes');
    if (!st || !(st.scenes || []).some(x => x.id === id)) return (toast('Сцены больше нет', 'bad'), false);
    st.active = id;
    await Parts.save('table', 'scenes', st);
    await G$.go('table', { tableCamp: camp });
    return true;
  }
  async function prepAct(c, k, li) {
    const [t, id] = li.dataset.pi.split(/:(.*)/s),
      src = await prepSrc(),
      x = (src[t] || []).find(y => y.id === id);
    if (k === 'pdel') {
      c.items = (c.items || []).filter(i => !(i.t === t && i.id === id));
      save();
      return drawCard(c);
    }
    if (!x) return toast('Записи больше нет', 'bad');
    if (k === 'ptable') {
      if (t === 'scene') return toScene(x.id);
      if (t === 'enc') {
        if (!(await toScene(x.s.id))) return;
        const go = () => {
          if (!TS.sc || TS.sc.id !== x.s.id) return;
          if (Enc.go(x.e.id)) {
            const T = G$.Table.kit;
            T.save();
            T.panel();
            T.draw();
          }
          toast('На столе: ' + x.name);
          drawKind('tenc');
        };
        return tableOn() ? go() : setTimeout(go, 900);
      }
      if (t === 'bst') {
        // закрытый стол откроется сам; экран ведущего уходит, чтобы карту было видно
        const from = camp,
          { NpcAdd: N } = await need('npcadd');
        close();
        return N.place({ k: 'bst', id: x.id, npc: Bst.kindOf(x.p) === 'npc' }, { camp: from });
      }
    }
    if (k === 'pshow') return showPage(x.b, x.p);
    if (k === 'popen') return G$.LoreWin && G$.LoreWin.open({ book: x.b.id, id: x.p.id });
  }

  const BODY = {
    lore: loreBody,
    gen: genBody,
    snote: notesBody,
    own: notesBody,
    tenc: tencBody,
    sound: () => '',
    rels: () => '<p class="muted small">Загрузка…</p>',
    rgen: () => '<p class="muted small">Загрузка…</p>',
  };
  const ASYNC = { party: partyRows, enc: encBody, cheat: cheatBody, prep: prepBody };
  const cardHtml = c => {
    const [n, ic] = KINDS[c.kind],
      body = BODY[c.kind] ? BODY[c.kind](c) : '<p class="muted small">Загрузка…</p>';
    return HTM`<section class="gms-card${c.fold ? ' fold' : ''}" data-cid="${c.id}" data-cgid="${c.id}" data-kind="${c.kind}" aria-label="${esc(n)}">\
      <header data-cgh="1" data-tip="Перетащи за заголовок, чтобы поставить карточку в другое место (Alt+стрелки)">${icon(ic)}<b>${n}</b><span class="sp"></span>\
      <button type="button" class="x" data-gk="fold" aria-expanded="${!c.fold}" data-tip="${c.fold ? 'Развернуть' : 'Свернуть'}" aria-label="${c.fold ? 'Развернуть' : 'Свернуть'}: ${esc(n)}">${icon(c.fold ? 'u-chevron-down' : 'u-chevron-up')}</button>\
      <button type="button" class="x" data-gk="del" data-tip="${NOTE_KIND[c.kind] ? 'Убрать карточку (текст остается на доске ведущего в хронике)' : 'Убрать карточку'}" aria-label="Убрать карточку ${esc(n)}">${icon('close')}</button></header>\
      <div class="gms-b"${c.fold ? ' hidden' : ''}>${body}</div>${c.fold ? '' : CardGrid.handle()}</section>`;
  };
  // содержимое, которое ставится после вставки (звук, асинхронные карточки)
  function mount(c) {
    const s = el && $(`[data-cid="${c.id}"]`, el),
      b = s && $('.gms-b', s);
    if (!b || c.fold) return;
    if (c.kind === 'sound') Sound.mount(b);
    // доска связей — ленивый модуль (gm-rels.js): сама рисует и сохраняет, карточка заново не строится
    if (c.kind === 'rels')
      need('gmrels')
        .then(({ GmRels }) => b.isConnected && GmRels.mount(b, { camp, card: c, save }))
        .catch(e => b.isConnected && (b.innerHTML = `<p class="muted small">Не получилось: ${esc(e.message || e)}</p>`));
    // генераторы ведущего — ленивый модуль (rgen.js), те же, что в окне «Таблицы»
    if (c.kind === 'rgen')
      need('rgen')
        .then(({ RGen }) => b.isConnected && RGen.mount(b, { camp }))
        .catch(e => b.isConnected && (b.innerHTML = `<p class="muted small">Не получилось: ${esc(e.message || e)}</p>`));
    if (ASYNC[c.kind])
      ASYNC[c.kind](c)
        .then(html => {
          if (!b.isConnected) return;
          b.morphHTML = html;
        })
        .catch(e => b.isConnected && (b.innerHTML = `<p class="muted small">Не получилось: ${esc(e.message || e)}</p>`));
  }
  const gridApply = c => {
    const s = $(`[data-cid="${c.id}"]`, el);
    if (s && grid) grid.apply(s, { w: c.w || 1, h: c.fold ? 0 : c.h || 0 });
  };
  // одна карточка заново (кнопки и выбор в ней), остальные и поля ввода не трогаются
  function drawCard(c) {
    const s = el && $(`[data-cid="${c.id}"]`, el);
    if (!s) return;
    const a = document.activeElement,
      back = a && s.contains(a) ? (a.dataset.gk ? `[data-gk="${a.dataset.gk}"]` : a.dataset.gc ? `[data-gc="${a.dataset.gc}"]` : '') : '';
    // поле в фокусе сначала отдает свое изменение (change при потере фокуса), потом карточка рисуется заново
    if (back) a.blur();
    const s2 = el && $(`[data-cid="${c.id}"]`, el);
    if (!s2 || !s2.parentNode) return;
    s2.outerHTML = cardHtml(c);
    gridApply(c);
    mount(c);
    if (back) {
      const f = $(`[data-cid="${c.id}"] ${back}`, el);
      if (f) f.focus();
    }
  }
  const drawKind = k => L && L.cards.filter(c => c.kind === k && c.panel === L.tab).forEach(drawCard);

  // ---------- окно ----------
  const cardsOf = p => L.cards.filter(c => c.panel === p && KINDS[c.kind]);
  function topHtml() {
    const s = srcCamp(),
      B = book(),
      C = camps();
    return HTM`<div class="gms-top"><h2>${icon('u-dashboard')} Экран ведущего</h2>${
      s
        ? `<span class="gms-camp" data-tip="${s.from === 'table' ? 'Кампания открытого стола' : 'Кампания режима «Подготовка»'}">${icon('u-campaign')}<b>${esc(B ? B.name : 'Без кампании')}</b><small class="muted">${s.from === 'table' ? 'со стола' : 'подготовка'}</small></span>`
        : `<label class="f gms-cs">Кампания<select data-gs="camp"><option value="">— без кампании —</option>${C.map(
            b => `<option value="${b.id}"${b.id === camp ? ' selected' : ''}>${esc(b.name)}</option>`
          ).join('')}</select></label>`
    }<span class="sp"></span><button type="button" class="btn sm" data-gk="npa" data-tip="Список откроется рядом с картой, экран ведущего уйдет (Ctrl+G — вернуть)">${icon('u-token-npc')}Тварь или НИП на стол</button><label class="f gms-add">Добавить карточку<select data-gs="add"><option value="">— выбрать —</option>${Object.entries(
      KINDS
    )
      .map(([k, [n]]) => `<option value="${k}">${n}</option>`)
      .join(
        ''
      )}</select></label><button type="button" class="x" data-gk="close" data-tip="Закрыть (Esc)" aria-label="Закрыть экран ведущего">${icon('close')}</button></div>`;
  }
  function tabsHtml() {
    return `<div class="gms-tabs" role="tablist" aria-label="Панели экрана ведущего">${PANELS.map(
      ([k, n, ic]) =>
        `<button type="button" role="tab" id="gms-t-${k}" class="gms-tab" data-gtab="${k}" aria-selected="${k === L.tab}" aria-controls="gms-p" tabindex="${k === L.tab ? 0 : -1}">${icon(ic)}<span>${n}</span><small>${cardsOf(k).length || ''}</small></button>`
    ).join('')}</div>`;
  }
  const nodeOf = html => {
    const t = document.createElement('template');
    t.innerHTML = html;
    return t.content.firstElementChild;
  };
  function draw() {
    if (!el) return;
    const cards = cardsOf(L.tab);
    const gridHtml = HTM`<div class="gms-grid" id="gms-p" role="tabpanel" aria-labelledby="gms-t-${L.tab}">${
      cards.map(cardHtml).join('') ||
      '<p class="muted gms-empty">В этой панели карточек нет. Добавь нужные сверху: «Добавить карточку».</p>'
    }</div>`;
    const top0 = el.querySelector(':scope > .gms-top'),
      tabs0 = el.querySelector(':scope > .gms-tabs'),
      g0 = el.querySelector(':scope > .gms-grid');
    if (top0 && tabs0 && g0) {
      // окно уже открыто: шапка и вкладки — сверкой (не мигают, фокус на вкладке остается), сетка карточек — новая:
      // у панели свои карточки, доска связей и звук монтируются заново, обработчики CardGrid — на новый узел
      Morph.adopt(top0, nodeOf(topHtml()));
      Morph.adopt(tabs0, nodeOf(tabsHtml()));
      g0.replaceWith(nodeOf(gridHtml));
    } else el.morphHTML = HTM`${topHtml()}${tabsHtml()}${gridHtml}`;
    const g = $('.gms-grid', el);
    grid = CardGrid.bind(g, {
      onMove(id, before) {
        const c = L.cards.find(x => x.id === id);
        if (!c) return;
        L.cards.splice(L.cards.indexOf(c), 1);
        const j = before ? L.cards.findIndex(x => x.id === before) : -1;
        if (j < 0) {
          // в конец панели: после последней карточки этой панели
          const last = cardsOf(L.tab).pop();
          L.cards.splice(last ? L.cards.indexOf(last) + 1 : L.cards.length, 0, c);
        } else L.cards.splice(j, 0, c);
        save();
      },
      onSize(id, s) {
        const c = L.cards.find(x => x.id === id);
        if (!c) return;
        c.w = s.w > 1 ? s.w : undefined;
        c.h = s.h || undefined;
        save();
      },
    });
    cards.forEach(c => (gridApply(c), mount(c)));
  }
  const cardOf = t => {
    const s = t.closest('[data-cid]');
    return s ? L.cards.find(c => c.id === s.dataset.cid) : null;
  };
  // кнопки карточек
  async function onClick(e) {
    const tb = e.target.closest('[data-gtab]');
    if (tb) {
      L.tab = tb.dataset.gtab;
      save();
      draw();
      const f = $(`[data-gtab="${L.tab}"]`, el);
      if (f) f.focus();
      return;
    }
    const b = e.target.closest('[data-gk]');
    if (!b) return;
    const k = b.dataset.gk,
      c = cardOf(b);
    if (k === 'close') return close();
    if (k === 'npa') {
      const from = camp;
      close();
      return G$.NpcAdd.open({ camp: from, tab: 'ready' });
    }
    if (k === 'gotable') return G$.go('table', camp ? { tableCamp: camp } : {});
    if (!c) return;
    if (k === 'del') {
      L.cards.splice(L.cards.indexOf(c), 1);
      save();
      const s = $(`[data-cid="${c.id}"]`, el),
        nx = s && (s.nextElementSibling || s.previousElementSibling);
      if (s) s.remove();
      if (!cardsOf(L.tab).length) draw();
      else if (nx) ($('[data-gk="fold"]', nx) || nx).focus();
      $$('.gms-tab small', el).forEach((x, i) => (x.textContent = cardsOf(PANELS[i][0]).length || ''));
      return;
    }
    if (k === 'fold') {
      c.fold = !c.fold || undefined;
      save();
      return drawCard(c);
    }
    if (k === 'fadd') (c.foes = c.foes || [{ n: 1, v: '1' }]).push({ n: 1, v: c.foes[c.foes.length - 1].v });
    if (k === 'fdel' && c.foes) c.foes.splice(Number(b.dataset.i), 1);
    if (k === 'roll') {
      const G = ((book() || {}).chron || {}).gens || [],
        g = G[Math.min(Number(c.gen) || 0, G.length - 1)];
      if (g) rolls[c.id] = Array.from({ length: Number(b.dataset.n) || 1 }, () => pickRow(g.rows));
    }
    if (k === 'lopen' || k === 'lshow') {
      const L2 = pagesOf(book()),
        x = L2.find(y => y.p.id === c.page) || L2[0];
      if (!x) return;
      if (k === 'lshow') return showPage(x.b, x.p);
      return G$.LoreWin && G$.LoreWin.open({ book: x.b.id, id: x.p.id });
    }
    if (k === 'tgo' || k === 'tadd') {
      if (!tableOn()) return drawCard(c);
      if (k === 'tgo') Enc.go(b.dataset.id);
      else Enc.add();
      const T = G$.Table.kit;
      T.save();
      T.panel();
      T.draw();
    }
    if (k === 'cheat')
      return need('cheat').then(({ Cheat }) => Cheat.open(null, null, c.eng || Cheat.engOf((book() || {}).sys) || 'gurps4'));
    if (k === 'rtroll') {
      const out = await RTables.roll(b.dataset.id, 1, false);
      if (out) rolls[c.id + b.dataset.id] = out;
    }
    if (k === 'rttell') {
      const t = RTables.data.tables.find(x => x.id === b.dataset.id);
      if (t && rolls[c.id + t.id]) await RTables.tell(t.name, rolls[c.id + t.id]);
      return toast('Отправлено в чат');
    }
    if (k === 'rtdel') c.rt = (c.rt || []).filter(x => x !== b.dataset.id);
    if (k === 'ptable' || k === 'pshow' || k === 'popen' || k === 'pdel') {
      const li = b.closest('[data-pi]');
      return li && prepAct(c, k, li);
    }
    save();
    drawCard(c);
  }
  async function onChange(e) {
    const t = e.target,
      c = cardOf(t);
    if (t.dataset.gs === 'camp') return switchCamp(t.value);
    if (t.dataset.gs === 'add' && KINDS[t.value]) {
      const n = mk(t.value);
      n.panel = L.tab;
      L.cards.push(n);
      save();
      draw();
      const f = $(`[data-cid="${n.id}"] [data-gk="fold"]`, el);
      if (f) f.focus();
      return;
    }
    if (!c) return;
    const g = t.dataset.gc;
    // поля доски связей обрабатывает она сама
    if (g === 'text' || c.kind === 'rels' || c.kind === 'rgen') return;
    if (g === 'page') c.page = t.value;
    if (g === 'gen') c.gen = Number(t.value) || 0;
    if (g === 'eng') c.eng = t.value;
    if (g === 'rtadd' && t.value) (c.rt = c.rt || []).push(t.value);
    if (g === 'addT') c.addT = t.value;
    if (g === 'padd' && t.value) (c.items = c.items || []).push({ t: PT[c.addT] ? c.addT : 'scene', id: t.value });
    if (g === 'sess') {
      const n = noteGet(c) || noteNew(c);
      if (n) {
        n.sess = t.value || undefined;
        Lore.save();
      }
      return;
    }
    if (g === 'sys') {
      c.sys = t.value;
      delete c.foes;
      delete c.pl;
    }
    if (g === 'lv' || g === 'pl') c[g] = t.value.trim();
    if (g === 'fn' || g === 'fv') {
      const R = ENC[c.sys] || ENC.dnd2024;
      c.foes = c.foes && c.foes.length ? c.foes : [{ n: 1, v: R.unit === 'cr' ? '1' : String(Number(c.pl) || 1) }];
      const f = c.foes[Number(t.dataset.i)];
      if (f) f[g === 'fn' ? 'n' : 'v'] = g === 'fn' ? Math.max(0, Number(t.value) || 0) : t.value;
    }
    save();
    drawCard(c);
  }
  // текст заметки: в книгу кампании (без кампании — в раскладку экрана); перерисовки нет
  let loreT = 0;
  function onInput(e) {
    const c = cardOf(e.target);
    if (!c || e.target.dataset.gc !== 'text' || !e.target.isContentEditable) return;
    const html = e.target.innerHTML,
      text = RichEdit.plainOf(html);
    if (book()) {
      const n = noteGet(c) || noteNew(c);
      n.html = html;
      n.text = text;
      n.t = Date.now();
      clearTimeout(loreT);
      loreT = setTimeout(() => ((loreT = 0), Lore.save()), 300);
    } else {
      c.html = html;
      c.text = text;
      save();
    }
  }
  // буквы в полях ввода не уходят горячим клавишам приложения и стола (I, K, J, Y, P, T и др.)
  function onKey(e) {
    const a = e.target;
    if (!(a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) {
      // стрелки по закладкам панелей
      const tb = a.closest && a.closest('[data-gtab]');
      if (tb && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
        e.preventDefault();
        const i = PANELS.findIndex(p => p[0] === tb.dataset.gtab),
          j =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? PANELS.length - 1
                : (i + (e.key === 'ArrowRight' ? 1 : -1) + PANELS.length) % PANELS.length;
        const nb = $(`[data-gtab="${PANELS[j][0]}"]`, el);
        if (nb) nb.click();
      }
      return;
    }
    if (e.key === 'Escape' || e.key === 'Tab' || e.ctrlKey || e.metaKey) return;
    e.stopPropagation();
  }
  // открытие идет с ожиданиями: второй Ctrl+G за это время не должен создать второй экран
  let opening = false;
  async function open() {
    if (PLAYER || el || opening || document.body.classList.contains('is-netp')) return;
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
    el.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    draw();
    // стол открыли или сменили кампанию стола, пока экран открыт: экран идет за ним
    watchT = setInterval(() => {
      if (!el) return;
      const s = srcCamp();
      if (s && s.id !== camp && !opening) switchCamp(camps().some(b => b.id === s.id) ? s.id : '');
    }, 1000);
    const f = $(`[data-gtab="${L.tab}"]`, el);
    if (f) f.focus();
  }
  function close() {
    if (!el) return;
    clearTimeout(saveT);
    saveT = null;
    if (loreT) (clearTimeout(loreT), (loreT = 0), Lore.save());
    G$.GmRels.flush();
    api.kvSet(keyOf(camp), L);
    clearInterval(watchT);
    el.remove();
    el = null;
    grid = null;
    const b = $('#gmsBtn');
    if (b && b.offsetParent) b.focus();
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
    // режим «Подготовка» сообщает кампанию событием (detail: { camp }; camp null — режим закрыт)
    document.addEventListener('prep-camp', e => {
      const d = (e && e.detail) || {};
      prepCamp = d.camp == null ? null : String(d.camp);
      if (el && !tableOn() && prepCamp != null && prepCamp !== camp) switchCamp(prepCamp);
      else if (el) draw();
    });
    // Esc закрывает экран, если поверх нет другого окна (оно закроется своим обработчиком)
    escLayer(
      () => el,
      () => close(),
      { stop: true, map: true }
    );
  }
  // записать недописанное сразу (уход из окна)
  const flush = async () => {
    G$.GmRels.flush();
    if (loreT) {
      clearTimeout(loreT);
      loreT = 0;
      Lore.save();
    }
    if (!saveT) return;
    clearTimeout(saveT);
    saveT = null;
    await api.kvSet(keyOf(camp), L);
  };
  return { open, close, toggle, flush, isOpen: () => !!el, camp: () => camp, PANELS, KINDS };
})();

export { GmScreen };
