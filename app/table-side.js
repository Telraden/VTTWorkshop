import { TS, keysText } from './table-state.js';
import { G$ } from './reg.js';
import { Morph } from './ui-morph.js';
import { HTM, $, $$, esc, icon, toast, uiIcon } from './util.js';
import { Pop, tbIcon } from './table-pop.js';
import { CalEdit } from './cal-edit.js';
import { Dir } from './dir-list.js';
import { Party } from './party.js';
import { PNotes } from './party-notes.js';
import { Chars, Net } from './data-io.js';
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
// «Журналы» у игрока — только записки партии (party-notes.js)
const NETP_TABS = new Set(['chat', 'combat', 'actors', 'token', 'journal', 'comp', 'music', 'settings']);
function makeSide(T) {
  const { ui } = TS;
  ui.tab = ui.tab || 'token';
  // папки и поиск во вкладках «Персонажи» и «Журналы» (dir-list.js); папки хранятся вместе со столом
  Dir.on('actors', { store: () => TS.store, save: () => T.save(), render: () => render('actors'), q: v => (ui.actQ = v) });
  Dir.on('journal', { store: () => TS.store, save: () => T.save(), render: () => render('journal'), q: v => (ui.jrQ = v) });
  // портреты для списка персонажей: список с диска их не несет — читаются один раз
  const pics = new Map();
  function html() {
    return HTM`<aside class="tb-side" aria-label="Боковая панель стола"><button type="button" class="tb-grip" data-tgrip="1" data-tip="Потяни, чтобы поменять высоту панели; щелчок — ниже или выше" aria-label="Высота нижней панели"><span></span></button><nav class="tb-tabs" role="tablist">${TABS.filter(
      ([k]) => (TS.netp ? NETP_TABS.has(k) : !TS.player || PLAYER_TABS.has(k))
    )
      .map(
        ([k, n, ic]) =>
          `<button type="button" role="tab" class="tb-tab${ui.tab === k ? ' on' : ''}" data-ttab="${k}" data-tip="${esc(n)}" aria-label="${esc(n)}" aria-selected="${ui.tab === k}">${uiIcon(ic)}</button>`
      )
      .join(
        ''
      )}<span class="sp"></span><button type="button" class="tb-tab tb-fold${ui.right ? ' on' : ''}" data-tui="right" data-tip="Свернуть или развернуть боковую панель" aria-label="Свернуть или развернуть боковую панель">${icon(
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
    if (ui.sheetH) tb.style.setProperty('--sheet-h', ui.sheetH + '%');
    // телефон: настоящая высота нижней шторки — колонка инструментов кончается над ней, а не уходит под нее (ux-table.css)
    const side = $('.tb-side', tb);
    if (side && !side._tbsH && typeof ResizeObserver !== 'undefined') {
      side._tbsH = new ResizeObserver(() => tb.style.setProperty('--tbs-h', side.offsetHeight + 'px'));
      side._tbsH.observe(side);
    }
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
  // вкладка «Персонажи» (как каталог Foundry): создать, импорт, папки, поиск; сверху — партия кампании
  function actorsHTML() {
    // игрок сетевой игры: только свой персонаж и «Поставить на стол» (токен ставит ведущий)
    if (TS.netp) {
      // свой персонаж: данные стола несут его только вместе с токеном на сцене — иначе берется своя копия
      if (TS.netChar && !TS.chars[TS.netChar] && !mineLoading && !(TS.myChar && TS.myChar.id === TS.netChar)) {
        mineLoading = true;
        api.charLoad(TS.netChar).then(x => {
          mineLoading = false;
          if (x) ((TS.myChar = x), render('actors'));
        });
      }
      const c = TS.netChar && (TS.chars[TS.netChar] || (TS.myChar && TS.myChar.id === TS.netChar ? TS.myChar : null)),
        here = c && TS.sc.tokens.some(t => t.charId === c.id);
      return HTM`<h3>Персонаж</h3>${
        c
          ? HTM`<div class="tb-actor-me"><span class="ava">${c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : esc((c.name || '?')[0])}</span><b>${esc(c.name || 'Без имени')}</b></div>${
              here
                ? '<p class="small muted">Твой токен уже на этой сцене.</p>'
                : `<button type="button" class="btn" data-tactplace="1">${icon('plus')}Поставить на стол</button><p class="small muted">Токен появится в центре экрана. У ведущего должна быть открыта эта же сцена.</p>`
            }`
          : '<p class="small muted">Персонаж еще не выбран: возьми одного из персонажей игры или принеси своего.</p>'
      }${netPickHTML()}`;
    }
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      all = TS.roster || [],
      L = B && ui.actCamp !== false ? all.filter(c => G$.Lore.inCamp(c, B)) : all,
      on = new Set(TS.sc.tokens.map(t => t.charId).filter(Boolean)),
      sn = id => ((G$.SYSLIST || []).find(x => x.id === id) || {}).name || id || '',
      P = Party.loaded ? Party.of(TS.store.camp || '') : { members: [], stash: [] };
    if (!Party.loaded) Party.load().then(() => render('actors'));
    const miss = L.filter(c => !pics.has(c.id) && !TS.chars[c.id]);
    if (miss.length)
      Promise.all(miss.map(c => api.charLoad(c.id).then(x => pics.set(c.id, (x && x.portrait) || '')))).then(() => render('actors'));
    const name = id => (all.find(c => c.id === id) || TS.chars[id] || {}).name || 'Персонаж';
    const party = HTM`<div class="tb-party"><div class="row between"><b>${icon('u-party')}Партия</b><span class="row gap"><button type="button" class="btn ghost sm" data-taddp="1">${icon('u-party-stash')}Токен</button></span></div>${
      P.members.length
        ? `<div class="tb-pmem">${P.members.map(id => `<span class="chip">${G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(all.find(c => c.id === id) || TS.chars[id]) : ''}${esc(name(id))}<button type="button" class="x" data-tactpart="${esc(id)}" data-on="0" data-tip="Убрать из партии" aria-label="Убрать из партии">×</button></span>`).join('')}</div>`
        : '<p class="small muted">В партии никого: «+ в партию» у персонажа ниже.</p>'
    }<small class="muted">Общий инвентарь: ${P.stash.length} ${P.stash.length === 1 ? 'вещь' : 'вещей'} (открывается с токена партии)</small></div>`;
    return HTM`<h3>Персонажи</h3>${party}${Dir.html('actors', {
      items: L.map(c => {
        const pic = (TS.chars[c.id] && TS.chars[c.id].portrait) || pics.get(c.id) || '';
        return {
          id: c.id,
          name: c.name || '',
          html: HTML_ACTOR(c, pic, on.has(c.id), sn(c.system), initials, P.members.includes(c.id)).replace(/^<li>|<\/li>$/g, ''),
        };
      }),
      create: `<button type="button" class="btn sm" data-tactnew="1">${icon('plus')}Создать</button><button type="button" class="btn ghost sm" data-tactimp="1">${icon('import')}Импорт</button>`,
      extra: B
        ? `<label class="chk small"><input type="checkbox" data-tactcamp="1"${ui.actCamp !== false ? ' checked' : ''}><span>Кампания</span></label>`
        : '',
      q: ui.actQ || '',
      ph: 'Найти по имени',
      empty: 'Нет персонажей',
    })}<p class="small muted">Щелчок — окно с бросками. Перетащи на карту — поставить токен, на папку — положить в нее.</p>`;
  }
  // игрок: персонажи игры, которых ведущий ему открыл (взять), и свои персонажи из этого приложения (принести ведущему)
  let netSt = null,
    myChars = null,
    mineLoading = false;
  function netPickHTML() {
    if (!netSt) {
      netSt = {};
      Promise.all([Net.has('status') ? Net.send('status') : null, api.charList()]).then(([st, L]) => {
        netSt = (st && st.client) || {};
        myChars = (L || []).filter(c => !c.net || c.netMine);
        render('actors');
        setTimeout(() => (netSt = null), 3000);
      });
      return '';
    }
    const all = (netSt.chars || []).filter(c => c.id !== netSt.charId),
      game = all.filter(c => !c.limited),
      others = all.filter(c => c.limited),
      // уже принесенный в эту игру (копия у ведущего, есть в списке игры) второй раз не предлагается; принесенный
      // в прошлую игру, которого ведущий сейчас не показывает, — снова можно принести (замечание автора 20.12.2026:
      // после перезапуска свои персонажи пропадали отовсюду)
      inGame = new Set([netSt.charId, ...(netSt.chars || []).filter(c => !c.limited).map(c => c.id)]),
      mine = (myChars || []).filter(c => !c.netMine || !inGame.has(c.id));
    const look = c =>
      `<details class="tb-look"><summary><span class="ava">${c.pic ? `<img src="${esc(c.pic)}" alt="">` : ''}</span><b>${esc(c.name)}</b></summary>${
        (c.look || []).length
          ? `<div class="av-rfacts small">${c.look.map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}</div>`
          : '<p class="small muted">Описания внешности нет.</p>'
      }</details>`;
    return HTM`${
      game.length
        ? HTM`<h4>Персонажи игры</h4><ul class="tb-plist">${game
            .map(
              c =>
                `<li><span>${esc(c.name)}</span>${c.taken ? `<small class="muted">у ${esc(c.taken)}</small>` : `<button type="button" class="btn ghost sm" data-tactpick="${esc(c.id)}">Взять</button>`}</li>`
            )
            .join('')}</ul>`
        : ''
    }${others.length ? `<h4>Персонажи других игроков</h4><div class="tb-looks">${others.map(look).join('')}</div>` : ''}<h4>Свои персонажи</h4>${
      mine.length
        ? HTM`<ul class="tb-plist">${mine
            .map(
              c =>
                `<li><span>${esc(c.name || 'Без имени')}</span><button type="button" class="btn ghost sm" data-tactup="${esc(c.id)}" data-tip="Отдать ведущему: персонаж ляжет в кампанию игры и станет твоим">Принести в игру</button></li>`
            )
            .join('')}</ul>`
        : '<p class="small muted">В этом приложении своих персонажей нет — создай нового или импортируй файл.</p>'
    }<div class="row gap tb-pimp"><button type="button" class="btn ghost sm" data-tactimp="1" data-tip="Файл персонажа: GCS, GMentor, Pathbuilder, VTT Workshop">${icon('u-import')}Импорт</button>\
      <button type="button" class="btn ghost sm" data-tactnew="1">${icon('plus')}Новый персонаж</button></div>`;
  }
  const HTML_ACTOR = (c, pic, here, sys, ini, inParty) =>
    HTM`<li><button type="button" class="tb-actor" draggable="true" data-tactor="${c.id}" data-tip="Открыть окно персонажа; перетащи на карту, чтобы поставить токен">\
      <span class="ava">${pic ? `<img src="${esc(pic)}" alt="">` : ini(c.name)}</span><span class="tb-an"><b>${esc(c.name || 'Без имени')}</b><small class="muted">${G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(c) : ''}${esc(sys)}${
        here ? ' · на сцене' : ''
      }</small></span></button>\
      <button type="button" class="x${inParty ? ' on' : ''}" data-tactpart="${c.id}" data-on="${inParty ? 0 : 1}" data-tip="${inParty ? 'В партии. Щелчок — убрать' : 'Добавить в партию кампании'}" aria-label="Партия">${icon('u-party')}</button>\
      <button type="button" class="x" data-tactadd="${c.id}" data-tip="Поставить токен в центр карты" aria-label="Поставить токен">${icon('plus')}</button>\
      <button type="button" class="x${c.netAccess && c.netAccess.mode && c.netAccess.mode !== 'hidden' ? ' on' : ''}" data-tactacc="${c.id}" data-tip="${esc(accTitle(c))}" aria-label="Кто из игроков видит и берет">${uiIcon('u-lock-doors')}</button>      <button type="button" class="x" data-tactsheet="${c.id}" data-tip="Открыть полный лист в отдельном окне (стол остается)" aria-label="Полный лист">${icon('sheet')}</button></li>`;
  // доступ игроков сетевой игры к персонажу (c.netAccess): без пометки — НИП ведущего (игрокам не виден, 20.12.2026) /
  // все видят и берут (mode all) / только выбранные по нику / скрыт
  const accTitle = c => {
    const A = c.netAccess || {};
    return !A.mode || A.mode === 'hidden'
      ? 'НИП: игроки не видят и не могут взять. Щелчок — выдать игроку'
      : A.mode === 'owners'
        ? `Закреплен за: ${(A.who || []).join(', ') || 'никем'}; другим игрокам видны только портрет и внешность. Щелчок — изменить`
        : 'Игроки: видят все, взять может любой. Щелчок — изменить';
  };
  // вкладка «Журналы»: записи кампании с папками и поиском, создать запись; ниже — таблицы, итоги, нити и часы
  // записки партии: игроку за столом ведущего — видимые ему; ведущему — все записки кампании; копия без связи — для чтения
  let pnReady = false,
    pnKey = '';
  PNotes.onRedraw(() => render('journal'));
  function journalHTML() {
    if (!pnReady) {
      pnReady = true;
      PNotes.loadNet()
        .then(() => PNotes.whoAmI(TS.netp))
        .then(() => render('journal'));
    } else
      PNotes.whoAmI(TS.netp).then(m => {
        const k = m.role + (m.live ? 1 : 0) + m.players.join();
        if (k !== pnKey) ((pnKey = k), render('journal'));
      });
    // бестиарий (bestiary.js): существа и НПС кампании, игроку — открытое ведущим и записи игроков
    const bst = `<p><button type="button" class="btn ghost sm" data-bstopen="1">${icon('u-builder-npc')}Бестиарий</button></p>`;
    if (TS.netp) return HTM`<h3>Журналы</h3>${bst}${PNotes.panel('', true)}`;
    return journalHTML0() + PNotes.panel(TS.store.camp, false) + (TS.store.camp ? '' : PNotes.copyPanel());
  }
  function journalHTML0() {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      P = B ? B.pages || [] : [];
    return HTM`<h3>Журналы</h3>${
      B
        ? Dir.html('journal', {
            items: P.map(p => ({
              id: p.id,
              name: p.title || '',
              html: HTM`<button type="button" class="tb-jp" data-tjopen="${esc(p.id)}" draggable="true" data-tip="Открыть запись в лоре. Перетащи на карту — заметка со ссылкой на нее">${icon(p.gm ? 'u-lore-secret' : 'u-file')}<span>${esc(p.title || 'Без названия')}</span></button>`,
            })),
            create: `<button type="button" class="btn sm" data-tjnew="1" data-tip="Новая запись кампании (только ведущему, пока не откроешь)">${icon('plus')}Запись</button>`,
            extra: `<button type="button" class="btn ghost sm" data-tjchron="1">${icon('u-chronicle')}Хроника</button><button type="button" class="btn ghost sm" data-bstopen="1">${icon('u-builder-npc')}Бестиарий</button>`,
            q: ui.jrQ || '',
            ph: 'Найти запись',
            empty: 'Записей нет',
          })
        : `<p class="muted small">Выбери кампанию в списке сцен, чтобы видеть ее записи и хронику.</p><button type="button" class="btn ghost sm" data-tjlore="1">${icon('u-lore')}Открыть лор</button>`
    }<div class="row gap wrap tb-qol"><button type="button" class="btn ghost sm" data-qol="tables">${icon('dice')}Таблицы</button><button type="button" class="btn ghost sm" data-qol="recap">${icon('texts')}Итоги сессии</button></div><div data-tjextra="1">${T.questsHTML ? T.questsHTML() + T.clocksHTML() : ''}</div>`;
  }
  function compHTML() {
    return HTM`<h3>Справочник</h3><p class="small muted">Поиск по правилам системы сцены: навыки, черты, снаряжение, заклинания, состояния.</p>\
      <div class="row gap"><input type="search" data-tcq="1" value="${esc(ui.cpQ || '')}" placeholder="Что найти" aria-label="Что найти в справочнике">\
      <button type="button" class="btn sm" data-tcomp="1">${icon('u-search')}Найти</button></div>\
      <p><button type="button" class="btn ghost sm" data-tcomp="0">${icon('u-compendium')}Открыть справочник целиком</button></p>${G$.TableRef ? G$.TableRef.html(() => render('comp')) : ''}`;
  }
  // схема света GURPS у кампании (gurps-light.js): только ведущему и только в кампании GURPS или АвПП
  function gLightHTML() {
    const GL = G$.GLight;
    if (TS.player || TS.netp || !GL || !TS.sc || !GL.gurpsCamp(TS.sc)) return '';
    const v = GL.mode(TS.sc) === 'b574' ? 'b574' : '';
    return HTM`<h4>Свет GURPS</h4><label class="f" data-tip="Простое (с. 394): свет в виду дает −3. По таблице (с. 574): штраф зависит от освещения и расстояния до источника">Как темнота меняет броски атаки<select data-tglight="1">${[
      ['', 'Простое правило (с. 394)'],
      ['b574', 'По таблице освещенности (с. 574)'],
    ]
      .map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`)
      .join('')}</select></label><p class="small muted">${
      GL.campBook(TS.sc) ? 'Для всей кампании.' : 'Для сцен без кампании.'
    } Общий штраф сцены по таблице — в настройках сцены.</p>`;
  }
  // вид мини-листа (mini-sheet.js): по умолчанию у кампании задает ведущий, свой выбор пользователя важнее
  function miniHTML() {
    const M = T.mini;
    if (!M) return '';
    const opt = cur => M.MODES.map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${n}</option>`).join(''),
      cn = (M.MODES.find(x => x[0] === M.campMode()) || [0, ''])[1].toLowerCase();
    return HTM`<h4>Мини-лист</h4>${
      TS.player || TS.netp
        ? ''
        : `<label class="f">Вид по умолчанию${
            TS.sc && TS.sc.camp ? ' у кампании' : ''
          }<select data-tmns="camp">${opt(M.campMode())}</select></label>`
    }<label class="f">Мой вид<select data-tmns="me"><option value="">как у кампании (${esc(cn)})</option>${opt(
      M.userMode()
    )}</select></label>`;
  }
  function settingsHTML() {
    const ch = (k, n, t, def = true) =>
      `<label class="chk" data-tip="${esc(t)}"><input type="checkbox" data-tset="${k}"${(ui[k] ?? def) ? ' checked' : ''}><span>${n}</span></label>`;
    // меню ведущего (как в Foundry): все частые окна в одном месте
    const gb = (k, ic, n, t) => `<button type="button" class="btn ghost sm" data-tgmm="${k}" data-tip="${esc(t)}">${icon(ic)}${n}</button>`;
    const gm = TS.player
      ? ''
      : HTM`<div class="tb-gmm"><div class="tb-gmv"><b>VTT Workshop</b><small class="muted">версия ${esc((G$.APP && G$.APP.version) || '')}</small></div>
        <h4>Настройки</h4><div class="tb-gmb">${gb('app', 'u-settings', 'Настройки приложения', 'Тема, шрифты, броски, клавиши, папка данных')}${gb('cal', 'u-timeline', 'Календарь кампании', 'Месяцы, дни недели, праздники, високосный день, эра')}${gb('net', 'u-party', 'Игроки и приглашение', 'Сетевая игра: адрес для игроков, разрешения')}${gb('home', 'u-home', 'На главную', 'Список персонажей и кампаний')}</div>
        <h4>Справка</h4><div class="tb-gmb">${gb('help', 'u-compendium', 'Справка и клавиши', 'Горячие клавиши и подсказки (F1)')}${gb('tour', 'u-play', 'Обучение', 'Короткий тур по экрану')}${gb('new', 'u-scroll', 'Что нового', 'Изменения по версиям')}</div></div>`;
    return HTM`${gm}<h3>Настройки стола</h3>\
      ${ch('autoTok', 'Щелчок по токену открывает мини-лист', 'Окно у токена: ресурсы, цель, атаки, состояния, описание. Выключено — мини-лист двойным щелчком или кнопкой', false)}\
      ${miniHTML()}\
      ${ch('clock', 'Часы календаря внизу карты', 'Время, дата и луны кампании; щелчок — календарь. У ведущего — быстрый сдвиг времени и свет по времени суток')}\
      ${ch('hint', 'Кнопка «?» на полосе инструментов', 'Мышь, клавиши и пояснение текущего инструмента — по нажатию')}\
      ${ch('hot', 'Панель быстрых действий внизу', 'Ячейки 1–0 для бросков и макросов, наборы колесом мыши')}\
      ${TS.player || TS.netp ? '' : ch('hudOn', 'Правый щелчок по токену — круговое меню', 'Без него правый щелчок открывает прежнее короткое меню токена')}\
      ${ch('fade', 'Интерфейс гаснет без наведения', 'Боковые панели и панель быстрых действий становятся прозрачнее, пока над ними нет мыши; при наведении возвращаются', false)}\
      ${G$.Qol ? G$.Qol.tableSettingsHtml(!TS.player) : ''}\
      ${gLightHTML()}\
      ${
        TS.netp || TS.player
          ? ''
          : `<h4>Окно игроков</h4><p class="small muted">Что видят игроки — во вкладке «Сцены»: глаз у сцены и «Позвать всех сюда».</p><div class="row gap"><button type="button" class="btn ghost sm" data-tplayer="1">${tbIcon('u-player-window', 'export')}Открыть окно игроков</button><button type="button" class="btn ghost sm" data-tcurtain="1">${tbIcon('u-curtain')}Занавес</button></div>`
      }\
      <h4>Клавиши</h4><p class="small muted">${esc(keysText())}</p>`;
  }
  // перерисовать вкладку (кроме той, где сейчас набирают текст)
  function render(k = ui.tab) {
    const P = pane(k);
    if (!P || P.hidden) return;
    if (k !== 'comp' && P.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    // точечно (ui-morph.js): прежние узлы остаются, меняется только изменившееся
    if (k === 'actors') Morph.html(P, actorsHTML());
    if (k === 'journal') Morph.html(P, journalHTML());
    if (k === 'comp') Morph.html(P, compHTML());
    if (k === 'settings') Morph.html(P, settingsHTML());
  }
  // телефон: ручка нижней шторки — потянуть меняет высоту (25–85% экрана стола), щелчок — 40% или 75%
  document.addEventListener('pointerdown', e => {
    const g = e.button === 0 && e.target.closest && e.target.closest('.tb-grip');
    if (!g || !TS.root || !TS.root.contains(g)) return;
    const tb = g.closest('.tb'),
      R = tb.getBoundingClientRect(),
      y0 = e.clientY;
    let moved = false;
    e.preventDefault();
    const setH = v => {
      ui.sheetH = Math.round(Math.max(25, Math.min(85, v)));
      tb.style.setProperty('--sheet-h', ui.sheetH + '%');
    };
    const mv = ev => {
      if (Math.abs(ev.clientY - y0) > 4) moved = true;
      if (moved) setH(((R.bottom - ev.clientY) / R.height) * 100);
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
      if (!moved) {
        if (!ui.right) return show();
        setH((ui.sheetH || 40) > 55 ? 40 : 75);
      }
      saveUi();
      setTimeout(T.draw, 30);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  // ---------- нажатия и поля ----------
  async function onClick(b) {
    const d = b.dataset;
    if (d.tgrip) return true;
    if ((d.pnnew || d.pnopen || d.pntrash) && (await PNotes.click({ target: b }, TS.store.camp, !!TS.netp))) return true;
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
    if (d.tactpick) {
      await Net.send('pick', d.tactpick);
      netSt = null;
      setTimeout(() => render('actors'), 600);
      return true;
    }
    // игрок без своих персонажей: импорт из файла и создание — сразу отсюда (замечание автора 20.12.2026)
    if (d.tactimp) {
      const f = await api.openText(['json', 'gcs', 'xml']);
      if (f && G$.importChar && (await G$.importChar(f))) toast('Персонаж загружен: «Принести в игру» — отдать его ведущему');
      netSt = null;
      render('actors');
      return true;
    }
    if (d.tactnew) {
      await G$.go('home');
      const b = await new Promise(r => {
        const t0 = Date.now(),
          f = () =>
            document.querySelector('[data-pick="new"]') || Date.now() - t0 > 3000
              ? r(document.querySelector('[data-pick="new"]'))
              : setTimeout(f, 100);
        f();
      });
      if (b) b.click();
      return true;
    }
    if (d.tactup) {
      const ok = Net.has('upload') && (await Net.send('upload', d.tactup));
      toast(ok ? 'Персонаж отправлен ведущему' : 'Не отправилось: нет связи с игрой', ok ? '' : 'bad');
      netSt = null;
      setTimeout(() => render('actors'), 1200);
      return true;
    }
    if (d.tactplace) {
      const [x, y] = T.viewCenter();
      if (Net.has('zone')) Net.send('zone', { id: `place:${Math.round(x)},${Math.round(y)}`, sid: TS.sc.id });
      toast('Просьба поставить токен ушла ведущему');
      return true;
    }
    if (d.tactadd) {
      await T.need([d.tactadd]);
      const c = TS.chars[d.tactadd];
      if (c) T.multi.dropAdd(c.id, '', ...T.viewCenter());
      return true;
    }
    // в партию или из нее
    if (d.tactpart) {
      await Party.load();
      const M = Party.of(TS.store.camp || '').members,
        id = d.tactpart;
      if (d.on === '1' && !M.includes(id)) M.push(id);
      if (d.on === '0' && M.includes(id)) M.splice(M.indexOf(id), 1);
      await Party.save();
      render('actors');
      return true;
    }
    // создать или импортировать персонажа — на главной (там выбор системы и кампании)
    if (d.tactnew || d.tactimp) {
      const camp = TS.store.camp;
      await G$.go('home');
      setTimeout(() => {
        const q = d.tactimp
          ? document.getElementById('imp')
          : (camp && document.querySelector(`[data-hnew="${camp}"]`)) || document.querySelector('[data-pick="new"]');
        if (q) q.click();
      }, 150);
      return true;
    }
    if (d.tactacc) {
      const ch = TS.chars[d.tactacc] || (await api.charLoad(d.tactacc));
      if (!ch) return true;
      const A = ch.netAccess || { mode: '', who: [] },
        st = Net.has('status') ? await Net.send('status').catch(() => null) : null,
        online = ((st && st.host && st.host.players) || []).map(p => p.name).filter(Boolean),
        names = [...new Set([...online, ...(A.who || [])])];
      const html = HTM`<div class="tb-acc"><label class="chk"><input type="radio" name="tacc" value="npc"${!A.mode || A.mode === 'hidden' ? ' checked' : ''}><span>НИП: только ведущему, игроки не видят и не берут</span></label>        <label class="chk"><input type="radio" name="tacc" value="all"${A.mode === 'all' ? ' checked' : ''}><span>Видят все игроки, взять может любой</span></label>        <label class="chk"><input type="radio" name="tacc" value="owners"${A.mode === 'owners' ? ' checked' : ''}><span>Закреплен за выбранными игроками: они берут и правят, остальные видят только портрет и внешность</span></label>        <div class="tb-acc-who">${names
        .map(
          n =>
            `<label class="chk"><input type="checkbox" data-taccwho="${esc(n)}"${(A.who || []).includes(n) ? ' checked' : ''}><span>${esc(n)}${online.includes(n) ? '' : ' <small class="muted">(не в игре)</small>'}</span></label>`
        )
        .join(
          ''
        )}<input data-taccnew="1" placeholder="Ник игрока" aria-label="Ник игрока" style="max-width:12rem"></div>        <div class="row gap"><button type="button" class="btn sm" data-taccok="1">Сохранить</button></div>        <p class="small muted">Игрок может взять только доступных ему персонажей.</p></div>`;
      const box = Pop.open(b, html, { title: 'Игроки: ' + (ch.name || 'персонаж'), id: 'acc-' + ch.id });
      if (box)
        box.addEventListener('click', async e => {
          if (!e.target.closest('[data-taccok]')) return;
          const mode = (box.querySelector('input[name="tacc"]:checked') || {}).value || 'npc',
            who = [...box.querySelectorAll('[data-taccwho]:checked')].map(x => x.dataset.taccwho),
            extra = String((box.querySelector('[data-taccnew]') || {}).value || '').trim();
          if (extra) who.push(extra.slice(0, 40));
          // ники самого хозяина (self, net-main.js) остаются: по ним без ключа приложения персонажа не взять
          ch.netAccess =
            mode === 'npc' ? undefined : { mode, who: mode === 'all' ? [] : [...new Set(who)], ...(A.self ? { self: A.self } : {}) };
          if (!ch.netAccess) delete ch.netAccess;
          await Chars.save(ch);
          const r = (TS.roster || []).find(x => x.id === ch.id);
          if (r) r.netAccess = ch.netAccess;
          if (Net.has('access')) Net.send('access');
          Pop.close();
          render('actors');
          toast(
            mode === 'all'
              ? 'Персонаж доступен всем игрокам'
              : mode === 'npc'
                ? 'НИП: игроки его не видят'
                : `Персонаж выдан: ${who.join(', ') || 'никому'}`
          );
        });
      return true;
    }
    if (d.tactsheet) {
      // лист — вкладкой в фоне: стол остается открытым (в окно лист выносится из меню вкладки), броски с листа приходят в чат стола
      if (G$.flushAll) await G$.flushAll({ final: false });
      const c = (TS.roster || []).find(x => x.id === d.tactsheet),
        s = { view: 'char', charId: d.tactsheet, tab: 'sheet', title: (c && c.name) || 'Лист' };
      if (G$.Tabs && G$.Tabs.openBg) G$.Tabs.openBg(s);
      else api.winOpen(s);
      return true;
    }
    // хроника и весь «Лор» — вкладкой в фоне: стол остается на месте
    if (d.tjchron) {
      if (G$.flushAll) await G$.flushAll({ final: false });
      const s = { view: 'chron', chronBook: TS.store.camp, title: 'Хроника' };
      if (G$.Tabs && G$.Tabs.openBg) G$.Tabs.openBg(s);
      else api.winOpen(s);
      return true;
    }
    // меню ведущего
    if (d.tgmm && ['app', 'cal', 'net', 'home', 'help', 'tour', 'new'].includes(d.tgmm)) {
      const k = d.tgmm;
      if (k === 'app') G$.go('about');
      if (k === 'net') G$.go('net');
      if (k === 'home') G$.go('home');
      if (k === 'cal') CalEdit.open(TS.store.camp);
      if (k === 'help') document.getElementById('helpBtn') && document.getElementById('helpBtn').click();
      if (k === 'tour' || k === 'new') {
        const q = document.createElement('button');
        q.dataset.qol = k === 'tour' ? 'tour' : 'whatsnew';
        q.hidden = true;
        document.body.appendChild(q);
        q.click();
        q.remove();
      }
      return true;
    }
    if (d.tjlore) {
      if (G$.flushAll) await G$.flushAll({ final: false });
      const s = { view: 'lore', ...(TS.store.camp ? { loreBook: TS.store.camp } : {}), title: 'Лор' };
      if (G$.Tabs && G$.Tabs.openBg) G$.Tabs.openBg(s);
      else api.winOpen(s);
      return true;
    }
    // новая запись кампании: скрыта от игроков, открывается окном с редактором поверх стола
    if (d.tjnew) {
      const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp);
      if (!B) return true;
      G$.Lore.openWindow({ book: B.id, new: { title: 'Новая запись', cat: 'Журнал', gm: true } });
      return true;
    }
    if (d.tjopen) {
      G$.Lore.openWindow({ book: TS.store.camp, id: d.tjopen });
      return true;
    }
    if (d.tcomp !== undefined) {
      const q = d.tcomp === '1' ? ui.cpQ || '' : '',
        B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
        sys = (B && B.sys) || TS.sc.csys || '';
      if (G$.Rules) G$.Rules.compendium(q, '', sys ? { sys } : {});
      return true;
    }
    return false;
  }
  function onField(t, fin) {
    const d = t.dataset;
    if (d.tmns && T.mini) {
      if (d.tmns === 'camp') T.mini.setCampMode(t.value);
      else T.mini.setUserMode(t.value);
      render('settings');
      return true;
    }
    if (d.tglight) {
      // схема — в книге кампании; в сцены кампании копируется для игроков в сетевой игре и для старых сцен
      const v = t.value === 'b574' ? 'b574' : '',
        camp = TS.sc.camp || '',
        B = G$.GLight.campBook(TS.sc);
      if (B) {
        B.gLight = v || 'simple';
        G$.Lore.save();
      }
      for (const s of TS.store.scenes)
        if ((s.camp || '') === camp) {
          if (!v) delete s.gLight;
          else {
            s.gLight = 'b574';
            // начальный общий штраф сцены — по ее темноте (100% = −10)
            if (s.gAmb == null) s.gAmb = -Math.round(10 * (Number(s.darkness) || 0));
          }
        }
      TS.dirtyVis = true;
      T.save();
      render('settings');
      T.panel();
      T.draw();
      return true;
    }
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
  const UI_KEYS = ['autoTok', 'hint', 'clock', 'hot', 'hudOn', 'fade', 'tab', 'right', 'actCamp', 'scTab', 'scFold', 'sheetH'];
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
