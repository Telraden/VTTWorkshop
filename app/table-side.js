import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, $, $$, esc, icon, uiIcon } from './util.js';
import { tbIcon } from './table-pop.js';
// Стол: правая боковая панель, как в Foundry — полоска значков-вкладок и панель активной вкладки.
// Вкладки: чат, бой, сцены, персонажи, выбранный токен, журналы, справочник, музыка, настройки стола.
// Содержимое вкладок «Бой», «Сцены» и «Токен» рисует table-panels.js (panel()); здесь — остальные вкладки и переключение.
// VTT Workshop © Sardor Isakhodjaev
const TABS = [
  ['chat', 'Чат: броски и сообщения', 'u-chat'],
  ['combat', 'Бой: очередь хода и инициатива', 'u-initiative'],
  ['scenes', 'Сцены: список, что видят игроки, настройки сцены', 'u-scene'],
  ['actors', 'Персонажи: окно персонажа, перетащить на карту', 'u-characters'],
  ['token', 'Выбранное: токен, свет, рисунок или стена — свойства, цель и атака', 'u-token'],
  ['journal', 'Журналы: записи кампании, хроника, нити и часы', 'journal'],
  ['comp', 'Справочник правил', 'u-compendium'],
  ['music', 'Музыка: плейлисты и громкость', 'u-music'],
  ['settings', 'Настройки стола', 'u-settings'],
];
const PLAYER_TABS = new Set(['chat', 'combat']);
// стол игрока в сетевой игре (полный интерфейс, права игрока)
const NETP_TABS = new Set(['chat', 'combat', 'token', 'comp', 'music', 'settings']);
function makeSide(T) {
  const { ui } = TS;
  ui.tab = ui.tab || 'token';
  // портреты для списка персонажей: список с диска их не несет — читаются один раз
  const pics = new Map();
  function html() {
    return HTM`<aside class="tb-side" aria-label="Боковая панель стола"><nav class="tb-tabs" role="tablist">${TABS.filter(([k]) =>
      TS.netp ? NETP_TABS.has(k) : !TS.player || PLAYER_TABS.has(k)
    )
      .map(
        ([k, n, ic]) =>
          `<button type="button" role="tab" class="tb-tab${ui.tab === k ? ' on' : ''}" data-ttab="${k}" title="${esc(n)}" aria-label="${esc(n)}" aria-selected="${ui.tab === k}">${uiIcon(ic)}</button>`
      )
      .join(
        ''
      )}<span class="sp"></span><button type="button" class="tb-tab tb-fold${ui.right ? ' on' : ''}" data-tui="right" title="Свернуть или развернуть боковую панель" aria-label="Свернуть или развернуть боковую панель">${icon(
      'u-collapse'
    )}</button></nav>\
      <div class="tb-panes">\
      <div class="tb-pane tb-pchat" data-tpane="chat" hidden></div>\
      <div class="tb-pane tb-cb" data-tpane="combat" hidden></div>\
      <div class="tb-pane tb-scp" data-tpane="scenes" hidden></div>\
      <div class="tb-pane tb-act" data-tpane="actors" hidden></div>\
      <div class="tb-pane tb-r" data-tpane="token" hidden></div>\
      <div class="tb-pane tb-jr" data-tpane="journal" hidden></div>\
      <div class="tb-pane tb-cp" data-tpane="comp" hidden></div>\
      <div class="tb-pane tb-mus" data-tpane="music" hidden><div class="snd"></div></div>\
      <div class="tb-pane tb-set" data-tpane="settings" hidden></div>\
      </div></aside>`;
  }
  const pane = k => TS.root && $(`[data-tpane="${k}"]`, TS.root);
  // показать вкладку k (повторное нажатие на открытую вкладку сворачивает панель)
  function show(k, opt = {}) {
    if (!TS.root) return;
    if (k && ui.tab === k && ui.right && opt.toggle) return fold(false);
    if (k) ui.tab = k;
    if (!opt.keepFold) ui.right = true;
    sync();
  }
  function fold(on = !ui.right) {
    ui.right = on;
    sync();
    setTimeout(T.draw, 30);
  }
  function sync() {
    const tb = TS.root && $('.tb', TS.root);
    if (!tb) return;
    tb.classList.toggle('no-r', !ui.right);
    $$('[data-ttab]', TS.root).forEach(b => {
      const on = b.dataset.ttab === ui.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on);
    });
    const f = $('[data-tui="right"]', TS.root);
    if (f) f.classList.toggle('on', ui.right);
    $$('[data-tpane]', TS.root).forEach(p => (p.hidden = !ui.right || p.dataset.tpane !== ui.tab));
    const P = pane(ui.tab);
    if (!P || !ui.right) return;
    if (ui.tab === 'chat' && G$.Chat) G$.Chat.dock(P);
    if (ui.tab === 'music' && G$.Sound) G$.Sound.mountMusic($('.snd', P));
    render(ui.tab);
  }
  // ---------- вкладки ----------
  const initials = n =>
    esc(
      (n || '?')
        .split(/\s+/)
        .map(w => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    );
  function actorsHTML() {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      all = TS.roster || [],
      L = B && ui.actCamp !== false ? all.filter(c => G$.Lore.inCamp(c, B)) : all,
      q = (ui.actQ || '').toLowerCase(),
      F = q ? L.filter(c => (c.name || '').toLowerCase().includes(q)) : L,
      on = new Set(TS.sc.tokens.map(t => t.charId).filter(Boolean)),
      sn = id => ((G$.SYSLIST || []).find(x => x.id === id) || {}).name || id || '';
    const miss = F.filter(c => !pics.has(c.id) && !TS.chars[c.id]);
    if (miss.length)
      Promise.all(miss.map(c => api.charLoad(c.id).then(x => pics.set(c.id, (x && x.portrait) || '')))).then(() => render('actors'));
    return HTM`<h3>Персонажи</h3><div class="row gap"><input type="search" data-tactq="1" value="${esc(ui.actQ || '')}" placeholder="Найти по имени" aria-label="Найти персонажа">${
      B
        ? `<label class="chk small" title="Показывать только персонажей выбранной кампании"><input type="checkbox" data-tactcamp="1"${ui.actCamp !== false ? ' checked' : ''}><span>Кампания</span></label>`
        : ''
    }</div>\
      <p class="small muted">Щелчок — окно персонажа с бросками. Перетащи на карту — поставить токен.</p>\
      <ul class="tb-actors">${
        F.map(c => {
          const pic = (TS.chars[c.id] && TS.chars[c.id].portrait) || pics.get(c.id) || '';
          return HTML_ACTOR(c, pic, on.has(c.id), sn(c.system), initials);
        }).join('') || '<li class="muted small">Нет персонажей</li>'
      }</ul>`;
  }
  const HTML_ACTOR = (c, pic, here, sys, ini) =>
    HTM`<li><button type="button" class="tb-actor" draggable="true" data-tactor="${c.id}" title="Открыть окно персонажа; перетащи на карту, чтобы поставить токен">\
      <span class="ava">${pic ? `<img src="${esc(pic)}" alt="">` : ini(c.name)}</span><span class="tb-an"><b>${esc(c.name || 'Без имени')}</b><small class="muted">${esc(sys)}${
        here ? ' · на сцене' : ''
      }</small></span></button>\
      <button type="button" class="x" data-tactadd="${c.id}" title="Поставить токен в центр карты" aria-label="Поставить токен">${icon('plus')}</button>\
      <button type="button" class="x" data-tactsheet="${c.id}" title="Открыть полный лист в отдельном окне (стол остается)" aria-label="Полный лист">${icon('sheet')}</button></li>`;
  function journalHTML() {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      q = (ui.jrQ || '').toLowerCase(),
      P = B ? (B.pages || []).filter(p => !q || (p.title || '').toLowerCase().includes(q)).slice(0, 80) : [];
    return HTM`<h3>Журналы</h3><div class="row gap wrap tb-qol"><button type="button" class="btn ghost sm" data-qol="tables" title="Случайные таблицы: бросок уходит в чат">${icon('dice')}Таблицы</button>\
      <button type="button" class="btn ghost sm" data-qol="recap" title="Черновик итогов из чата и боев с начала сессии">${icon('texts')}Собрать итоги сессии</button></div>${
        B
          ? HTM`<p class="small muted">Кампания: ${esc(B.name)}</p><div class="row gap"><button type="button" class="btn ghost sm" data-tjchron="1">${icon('u-chronicle')}Хроника кампании</button>\
            <button type="button" class="btn ghost sm" data-tjlore="1">${icon('u-lore')}Лор кампании</button></div>\
            <input type="search" data-tjq="1" value="${esc(ui.jrQ || '')}" placeholder="Найти запись" aria-label="Найти запись">\
            <ul class="tb-jl">${
              P.map(
                p =>
                  HTM`<li><button type="button" data-tjopen="${esc(p.id)}" title="Открыть запись в лоре">${icon(p.gm ? 'u-lore-secret' : 'u-file')}<span>${esc(
                    p.title || 'Без названия'
                  )}</span></button></li>`
              ).join('') || '<li class="muted small">Записей нет</li>'
            }</ul>`
          : `<p class="muted small">Выбери кампанию во вкладке «Сцены», чтобы видеть ее записи и хронику.</p><button type="button" class="btn ghost sm" data-tjlore="1">${icon('u-lore')}Открыть лор</button>`
      }<div data-tjextra="1">${T.questsHTML ? T.questsHTML() + T.clocksHTML() : ''}</div>`;
  }
  function compHTML() {
    return HTM`<h3>Справочник</h3><p class="small muted">Поиск по правилам системы сцены: навыки, черты, снаряжение, заклинания, состояния.</p>\
      <div class="row gap"><input type="search" data-tcq="1" value="${esc(ui.cpQ || '')}" placeholder="Что найти" aria-label="Что найти в справочнике">\
      <button type="button" class="btn sm" data-tcomp="1">${icon('u-search')}Найти</button></div>\
      <p><button type="button" class="btn ghost sm" data-tcomp="0">${icon('u-compendium')}Открыть справочник целиком</button></p>`;
  }
  function settingsHTML() {
    const ch = (k, n, t, def = true) =>
      `<label class="chk" title="${esc(t)}"><input type="checkbox" data-tset="${k}"${(ui[k] ?? def) ? ' checked' : ''}><span>${n}</span></label>`;
    return HTM`<h3>Настройки стола</h3>\
      ${ch('autoTok', 'Выбор токена открывает его свойства', 'Щелчок по токену переключает боковую панель на вкладку «Токен» (кроме чата и музыки)')}\
      ${ch('hint', 'Подсказка по мыши внизу карты', 'Строка с подсказкой: как двигать карту, выбирать, ставить цель')}\
      ${ch('hot', 'Панель быстрых действий внизу', 'Ячейки 1–0 для бросков и макросов, наборы колесом мыши')}\
      ${ch('hudOn', 'Правый щелчок по токену — круговое меню', 'Без него правый щелчок открывает прежнее короткое меню токена')}\
      ${ch('fade', 'Интерфейс гаснет без наведения', 'Боковые панели и панель быстрых действий становятся прозрачнее, пока над ними нет мыши; при наведении возвращаются', false)}\
      ${G$.Qol ? G$.Qol.tableSettingsHtml() : ''}\
      <h4>Окно игроков</h4><p class="small muted">Что видят игроки — во вкладке «Сцены»: глаз у сцены и «Позвать всех сюда».</p>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tplayer="1">${tbIcon('u-player-window', 'export')}Открыть окно игроков</button>\
      <button type="button" class="btn ghost sm" data-tcurtain="1">${tbIcon('u-curtain')}Занавес</button></div>\
      <h4>Клавиши</h4><p class="small muted">V — выбор, T — цель над токеном, Alt — все токены, R — линейка, W — стены, D — рисование, L — свет, S — звуки на карте, F — туман, N — заметка, P — метка. 1…0 — ячейки панели внизу, Shift+цифра — набор ячеек. Ctrl+Z — отменить.</p>`;
  }
  // перерисовать вкладку (кроме той, где сейчас набирают текст)
  function render(k = ui.tab) {
    const P = pane(k);
    if (!P || P.hidden) return;
    if (P.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    if (k === 'actors') P.innerHTML = actorsHTML();
    if (k === 'journal') P.innerHTML = journalHTML();
    if (k === 'comp' && !P.innerHTML) P.innerHTML = compHTML();
    if (k === 'settings') P.innerHTML = settingsHTML();
  }
  // ---------- нажатия и поля ----------
  async function onClick(b) {
    const d = b.dataset;
    if (d.ttab) {
      show(d.ttab, { toggle: true });
      return true;
    }
    if (d.tui === 'right') {
      fold();
      return true;
    }
    if (d.tactor) {
      if (G$.Quick) G$.Quick.win(d.tactor);
      return true;
    }
    if (d.tactadd) {
      await T.need([d.tactadd]);
      const c = TS.chars[d.tactadd];
      if (c) T.multi.dropAdd(c.id, '', ...T.viewCenter());
      return true;
    }
    if (d.tactsheet) {
      // лист — в отдельном окне: стол остается открытым, броски с листа приходят в чат стола
      if (G$.flushAll) await G$.flushAll({ final: false });
      const c = (TS.roster || []).find(x => x.id === d.tactsheet);
      api.winOpen({ view: 'char', charId: d.tactsheet, tab: 'sheet', title: (c && c.name) || 'Лист' });
      return true;
    }
    if (d.tjchron) {
      G$.go('chron', { chronBook: TS.store.camp });
      return true;
    }
    if (d.tjlore) {
      G$.go('lore', TS.store.camp ? { loreBook: TS.store.camp } : {});
      return true;
    }
    if (d.tjopen) {
      G$.go('lore', { loreBook: TS.store.camp, lorePage: d.tjopen });
      return true;
    }
    if (d.tcomp !== undefined) {
      const q = d.tcomp === '1' ? ui.cpQ || '' : '',
        B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
        sys = (B && B.sys) || TS.sc.csys || '';
      if (G$.Rules) G$.Rules.compendium(q, '', sys ? { sys: sys === 'avpp' ? 'avpp' : sys } : {});
      return true;
    }
    return false;
  }
  function onField(t, fin) {
    const d = t.dataset;
    if (d.tset) {
      ui[d.tset] = t.checked;
      saveUi();
      T.layout();
      return true;
    }
    if (d.tactq !== undefined) {
      ui.actQ = t.value;
      const P = pane('actors'),
        q = t.value.toLowerCase();
      if (P) $$('.tb-actors li', P).forEach(li => (li.hidden = !!q && !li.textContent.toLowerCase().includes(q)));
      return true;
    }
    if (d.tactcamp) {
      ui.actCamp = t.checked;
      render('actors');
      return true;
    }
    if (d.tjq !== undefined) {
      ui.jrQ = t.value;
      const P = pane('journal'),
        q = t.value.toLowerCase();
      if (P) $$('.tb-jl li', P).forEach(li => (li.hidden = !!q && !li.textContent.toLowerCase().includes(q)));
      return true;
    }
    if (d.tcq !== undefined) {
      ui.cpQ = t.value;
      if (fin && t.value.trim() && G$.Rules) {
        const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
          sys = (B && B.sys) || TS.sc.csys || '';
        G$.Rules.compendium(t.value.trim(), '', sys ? { sys } : {});
      }
      return true;
    }
    return false;
  }
  // настройки стола переживают перезапуск
  const UI_KEYS = ['autoTok', 'hint', 'hot', 'hudOn', 'fade', 'tab', 'right', 'actCamp', 'scTab', 'scFold'];
  function saveUi() {
    try {
      localStorage.setItem('vtt:tableUi', JSON.stringify(Object.fromEntries(UI_KEYS.map(k => [k, ui[k]]))));
    } catch (e) {
      /* без хранилища настройки живут до закрытия */
    }
  }
  function loadUi() {
    try {
      const o = JSON.parse(localStorage.getItem('vtt:tableUi') || 'null');
      if (o) for (const k of UI_KEYS) if (o[k] !== undefined && o[k] !== null) ui[k] = o[k];
    } catch (e) {
      /* по умолчанию */
    }
  }
  // чат и другие модули просят открыть вкладку
  document.addEventListener('vtt-side', e => TS.root && TS.root.isConnected && !TS.player && show(e.detail));
  return { html, show, fold, sync, render, onClick, onField, saveUi, loadUi, TABS };
}
export { makeSide };
