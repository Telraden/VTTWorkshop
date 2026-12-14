import { TS, tField, combatOrder, enterScene, layerOf, layRow, netMine, can } from './table-state.js';
import { G$, bus } from './reg.js';
import { Morph } from './ui-morph.js';
import { HTM, $, clone, esc, icon, imgX, rollExpr, sign, toast, uid, roll3d6 } from './util.js';
import { Dir } from './dir-list.js';
import { PHASES } from './table-sky.js';
import { HouseGen } from './house-gen.js';
import { MATS, FLOORS, matOf, stats, kitTops } from './wall-mats.js';
import { TableProps } from './table-props.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { d20, dF, fTxt } from './combat.js';
import { SIDES, combatSide, sideDef, sideName } from './token-side.js';
// инициатива в трекере: у GURPS ключ очереди — скорость ×100 с долями ЛВ и случая, показывается базовая скорость
const initShow = r => (r.init == null ? '' : r.gk ? String(Math.floor(Number(r.init)) / 100) : String(r.init));
import { Enc } from './table-enc.js';
import { Pop, tbIcon } from './table-pop.js';
import { bagOf, takeOut, putTo, stashPut, qtyOf } from './inv-move.js';
import { Party } from './party.js';
import { actorOf } from './actor.js';
import { ENC } from './encounter-rules.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
import { PtsGrant } from './pts-grant.js';
// Стол: панели — список сцен, настройки сцены, панель токена, бой, добавление на сцену, этажи, передача предметов, опыт, командная строка,
// квесты, встречный бросок, счетчики раунда.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makePanels(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const atkLogHTML = (...a) => T.atkLogHTML(...a),
    cell = (...a) => T.cell(...a),
    draw = (...a) => T.draw(...a),
    engOf = (...a) => T.engOf(...a),
    needThen = (...a) => T.needThen(...a),
    push = (...a) => T.push(...a),
    reloadDone = (...a) => T.reloadDone(...a),
    save = (...a) => T.save(...a),
    targetBox = (...a) => T.targetBox(...a),
    tc = (...a) => T.tc(...a),
    tokLight = (...a) => T.tokLight(...a),
    tokVision = (...a) => T.tokVision(...a);
  // постоянные объекты стола
  const { chars, ui } = TS;
  // папки и поиск во вкладке «Сцены» (dir-list.js); папки хранятся вместе со сценами стола
  Dir.on('scenes', { store: () => TS.store, save: () => save(), render: () => panel(), q: v => (ui.scQ = v) });
  // подпись хитов статиста: в GURPS это единицы жизни
  const hpName = () => (TS.sc && G$.Sys && G$.Sys.engineOf(TS.sc.csys) === 'gurps4' ? 'Хиты (ЕЖ)' : 'Хиты');
  // ---------- панели ----------
  // стол делится по кампаниям: у сцены есть кампания (книга лора), в списке видны сцены выбранной
  const campBooks = () => (typeof G$.Lore !== 'undefined' ? G$.Lore.books().filter(b => b.kind === 'campaign') : []);
  const inCampScene = s => (s.camp || '') === (TS.store.camp || '');
  function sceneList() {
    const CB = campBooks(),
      B = TS.store.camp && G$.Lore.book(TS.store.camp),
      sn = B && B.sys && (G$.SYSLIST || []).find(x => x.id === B.sys);
    // карточка сцены: миниатюра карты, название, у игроков ли она; глаз, «позвать всех», настройки
    const card = s => {
      const pl = plScene() === s,
        vis = s.plVis || pl,
        th = sceneThumb(s);
      return {
        id: s.id,
        name: s.name,
        html: HTM`<div class="tb-sc${s === TS.sc ? ' on' : ''}${pl ? ' pl' : ''}"${th ? ` style="--th:url('${th}')"` : ''}><button type="button" class="tb-scgo" data-tscene="${s.id}" title="Перейти на сцену">${esc(s.name)}${
          pl ? ` <small class="tb-plnow" title="Эту сцену сейчас видят игроки">${icon('u-show-players')}у игроков</small>` : ''
        }</button><span class="tb-scx"><button type="button" class="x" data-tsvis="${s.id}" aria-pressed="${!!s.plVis}" title="${
          s.plVis ? 'Игроки могут выбрать эту сцену сами. Щелчок — скрыть' : 'Игроки не могут выбрать эту сцену сами. Щелчок — разрешить'
        }">${tbIcon(vis ? 'u-show' : 'u-hide')}</button><button type="button" class="x" data-tspull="${s.id}" title="Позвать всех сюда: игроки переходят на эту сцену">${icon('u-teleport')}</button><button type="button" class="x" data-tsset="${s.id}" title="Настройки сцены">${icon('u-settings')}</button><button type="button" class="x tb-scrm" data-tsrm="${s.id}" title="Удалить сцену">${icon('u-delete')}</button></span></div>`,
      };
    };
    return HTM`${
      CB.length
        ? `<label class="f tb-camp">Кампания<select data-tcamp="1"><option value="">Без кампании</option>${CB.map(b => `<option value="${b.id}"${TS.store.camp === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>${B && B.sys ? `<p class="small muted">Система: ${esc(sn ? sn.name : B.sys)}</p>` : ''}`
        : ''
    }${Dir.html('scenes', {
      items: TS.store.scenes.filter(inCampScene).map(card),
      create: `<button type="button" class="btn sm" data-tsnew="1">${icon('plus')}Сцена</button>`,
      extra: `<button type="button" class="btn ghost sm" data-tuvtt="1" title="Карта Universal VTT (.dd2vtt, .df2vtt, .uvtt) со стенами, дверями и светом. Окна станут дверями">${icon('u-map-import-uvtt')}UVTT</button>`,
      q: ui.scQ || '',
      ph: 'Найти сцену',
      empty: 'Сцен нет',
    })}${scenePlayers()}${atmoHTML()}`;
  }
  // материал и толщина стены: СП и ЕЖ по таблице Basic Set (с. 558) или свои, если материала в таблице нет
  function wallMatHTML(w) {
    const M = matOf(w.mat),
      S = stats(w);
    return HTM`<div class="grid2 small"><label class="f">Материал<select data-twm="mat"><option value="">не задан</option>${[
      'старина',
      'современность',
      'будущее',
      'стили',
    ]
      .map(
        era =>
          `<optgroup label="${era}">${MATS.filter(m => m[2] === era)
            .map(m => `<option value="${m[0]}"${w.mat === m[0] ? ' selected' : ''}>${m[1]}</option>`)
            .join('')}</optgroup>`
      )
      .join('')}</select></label>${
      M && M[3].length
        ? `<label class="f">Толщина<select data-twm="thick">${M[3].map(x => `<option value="${x[1]}"${Number(w.thick) === x[1] ? ' selected' : ''}>${x[0]}</option>`).join('')}</select></label>`
        : M
          ? `<label class="f" title="Толщина в дюймах (для рисунка стены)">Толщина, ″<input type="number" min="0" step="0.5" data-twm="thick" value="${esc(w.thick ?? '')}"></label>`
          : ''
    }</div>${
      M
        ? S.book
          ? `<p class="small tb-wst">СП <b>${S.dr}</b>, ЕЖ <b>${S.hp}</b> <span class="muted">· Basic Set, с. 558</span></p>`
          : `<div class="grid2 small"><label class="f" title="Этого материала нет в таблице книги: СП задает ведущий">СП<input type="number" min="0" data-twm="dr" value="${esc(w.dr ?? '')}" placeholder="ведущий"></label><label class="f">ЕЖ<input type="number" min="0" data-twm="hp" value="${esc(w.hp ?? '')}" placeholder="ведущий"></label></div>`
        : ''
    }`;
  }
  // время суток одним щелчком: темнота и ее оттенок (холодные тона); общий свет гаснет, когда темнота выше порога
  const phaseOf = sc => (PHASES.find(([, , v]) => Math.abs((Number(sc.darkness) || 0) - v.darkness) < 0.03) || [])[0] || '';
  function atmoHTML() {
    const sc = TS.sc,
      w = sc.weather || {},
      ph = phaseOf(sc),
      wn = (T.fx.WEATHER.find(x => x[0] === (w.kind || '')) || ['', 'нет'])[1],
      rng = (k, n, def, t) =>
        `<label class="f" title="${t}">${n}<input type="range" min="0" max="1" step="0.05" data-twx="${k}" value="${w[k] ?? def}"${w.kind ? '' : ' disabled'}></label>`;
    return HTM`<details class="tb-menu tb-fold tb-atmo" data-fold="atmo"${
      // на узком экране по умолчанию свернута, чтобы список сцен был виден
      (TS.ui.fold || {}).atmo === false || ((TS.ui.fold || {}).atmo === undefined && innerWidth < 700) ? '' : ' open'
    }><summary>Атмосфера: ${esc(ph ? PHASES.find(x => x[0] === ph)[1] : 'своя')}${w.kind ? ', ' + esc(wn) : ''}</summary><div>
      <div class="tb-atmo-ph" role="group" aria-label="Время суток">${PHASES.map(
        ([k, n]) =>
          `<button type="button" class="btn ghost sm${ph === k ? ' on' : ''}" data-tphase="${k}" aria-pressed="${ph === k}">${n}</button>`
      ).join('')}</div>
      <div class="grid2 small"><label class="f">Погода<select data-twx="kind">${opts(T.fx.WEATHER, w.kind)}</select></label>${rng('n', 'Сила', 0.5, 'Сколько дождя, снега, тумана')}${rng('wind', 'Ветер', 0, 'Насколько ветер сносит частицы вбок')}${rng('freq', 'Частота', 0.5, 'Как часто порывы ветра и молнии')}</div></div></details>`;
  }
  // миниатюра карты сцены: уменьшенная копия считается один раз и хранится, пока не сменится карта
  const thumbs = new Map();
  function sceneThumb(s) {
    if (!s.map || typeof s.map !== 'string') return '';
    const k = s.id + '|' + s.map.length + '|' + s.map.slice(-24),
      c = thumbs.get(s.id);
    if (c && c.k === k) return c.url;
    if (c && c.k === k + ':wait') return '';
    thumbs.set(s.id, { k: k + ':wait', url: '' });
    const i = imgX();
    i.onload = () => {
      try {
        const cv = document.createElement('canvas'),
          w = 240,
          hh = Math.max(1, Math.round((i.height / i.width) * w));
        cv.width = w;
        cv.height = Math.min(hh, 160);
        cv.getContext('2d').drawImage(i, 0, (cv.height - hh) / 2, w, hh);
        thumbs.set(s.id, { k, url: cv.toDataURL('image/jpeg', 0.7) });
        if (ui.tab === 'scenes') panel();
      } catch {
        thumbs.set(s.id, { k, url: '' });
      }
    };
    i.onerror = () => thumbs.set(s.id, { k, url: '' });
    i.src = s.map;
    return '';
  }
  // какую сцену показывает окно игроков: выбранную ведущим («Позвать всех сюда») или ту, где сейчас ведущий
  const plScene = () => (TS.store.plScene && TS.store.scenes.find(s => s.id === TS.store.plScene)) || TS.sc;
  function scenePlayers() {
    const P = plScene();
    return HTM`<p class="small tb-plsc">${icon('u-show-players')}Окно игроков: <b>${esc(P ? P.name : '—')}</b>${
      TS.store.plScene && P !== TS.sc
        ? ' <button type="button" class="btn ghost sm" data-tsfollow="1" title="Окно игроков снова показывает ту сцену, где ведущий">Следовать за мной</button>'
        : ' <small class="muted">(следует за ведущим)</small>'
    }</p>`;
  }
  // настройки сцены — вкладками внутри вкладки «Сцены»: основное, сетка, зрение и туман, свет и темнота, музыка сцены
  const SC_TABS = [
    ['main', 'Основное', 'Название, карта, движение, этажи, окно игроков'],
    ['grid', 'Сетка', 'Размер сцены и клетки, вид сетки, диагонали'],
    ['vis', 'Зрение и туман', 'Что видят токены, туман войны, двери'],
    ['light', 'Свет и темнота', 'Темнота и ее оттенок, общий свет, погода'],
    ['music', 'Музыка сцены', 'Плейлист и обстановка, которые включаются вместе со сценой'],
  ];
  function scMain() {
    const gurps = gurpsy(TS.sc.csys) || TS.sc.tokens.some(t => t.charId && chars[t.charId] && gurpsy(chars[t.charId].system));
    return HTM`<label class="f">Название<input data-ts="name" value="${esc(TS.sc.name)}"></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tmap="1">${icon('map')}Карта…</button>${
        TS.sc.map ? '<button type="button" class="btn ghost sm" data-tmapx="1">Убрать карту</button>' : ''
      }</div>\
      <label class="f">Движение токенов<select data-ts="moveRule">${opts(
        [
          ['', 'свободно'],
          ['warn', 'в бою — предупреждать о чужом ходе'],
          ['turn', 'в бою — только чей ход'],
          ['none', 'остановлено'],
        ],
        TS.sc.moveRule
      )}</select></label>\
      <label class="f" title="Какой набор состояний у токенов без листа">Состояния статистов<select data-tcsys="1">${opts(
        [
          ['', 'Общие'],
          ['dnd2024', 'D&D 5.5e'],
          ['pf2e', 'Pathfinder 2e'],
          ['gurps4', 'GURPS'],
        ],
        TS.sc.csys
      )}</select></label>\
      <label class="chk" title="При хитах 0 и ниже токен получает состояние «Без сознания» и пропускает ход"><input type="checkbox" data-ts="autoDown"${TS.sc.autoDown ? ' checked' : ''}><span>Повержен автоматически</span></label>\
      <label class="chk" title="Имена под токенами крупнее"><input type="checkbox" data-ts="bigLabels"${TS.sc.bigLabels ? ' checked' : ''}><span>Крупные подписи</span></label>\
      <label class="chk" title="Токен проходит через стену или препятствие не выше половины своего роста"><input type="checkbox" data-ts="vault"${TS.sc.vault !== false ? ' checked' : ''}><span>Перелезать через низкие стены</span></label>\
      <details class="tb-face-set"><summary>Направление взгляда</summary>\
      <p class="muted small">Поворот: Ctrl+колесо над токеном или перетаскивание.</p>\
      <label class="chk" title="GURPS и АвПП: атака из бокового гекса — защита −2, из заднего — защиты нет; удар вбок или назад — Wild Swing (Basic Set, с. 388–391)"><input type="checkbox" data-ts="facing"${TS.sc.facing !== false ? ' checked' : ''}><span>Правила направления в атаке</span></label>\
      <label class="f" title="Токен видит только то, что перед ним. С Peripheral Vision обзор шире, с 360° Vision — во все стороны">Зрение по направлению<select data-ts="faceVis">${[
        ['gurps', 'у GURPS и АвПП'],
        ['all', 'у всех систем'],
        ['off', 'выключено'],
      ]
        .map(
          ([k, n]) =>
            `<option value="${k}"${(TS.sc.faceVis === true ? 'all' : TS.sc.faceVis === false ? 'off' : TS.sc.faceVis || 'gurps') === k ? ' selected' : ''}>${n}</option>`
        )
        .join('')}</select></label>\
      <label class="f sm" title="Как показывать обстановку на сцене: рисунками или схемой сверху">Обстановка<select data-ts="propView"><option value=""${TS.sc.propView === 'top' ? '' : ' selected'}>рисунки</option><option value="top"${TS.sc.propView === 'top' ? ' selected' : ''}>сверху (схема)</option></select></label>      <label class="chk" title="Перетаскивание токена поворачивает его по ходу движения"><input type="checkbox" data-ts="faceMove"${TS.sc.faceMove !== false ? ' checked' : ''}><span>Поворот по ходу</span></label>\
      <label class="f" title="Кольцо вокруг токена: зеленое — видит, желтое — защита со штрафом, красное — слепая зона">Круг обзора<select data-ts="faceRing">${opts(
        [
          ['', 'у GURPS и АвПП'],
          ['all', 'у всех систем'],
          ['off', 'выключен'],
        ],
        TS.sc.faceRing || ''
      )}</select></label>\
      <label class="chk" title="Показывать досягаемость оружия ближнего боя у выбранного токена"><input type="checkbox" data-ts="reach"${TS.sc.reach !== false ? ' checked' : ''}><span>Досягаемость оружия у выбранного</span></label></details>\
      <details class="tb-face-set"><summary>Подсказки и метки боя</summary>\
      \
      <label class="chk" title="Имя, здоровье, состояния, высота и расстояние до выбранного при наведении мыши"><input type="checkbox" data-ts="tips"${TS.sc.tips !== false ? ' checked' : ''}><span>Подсказка у токена при наведении</span></label>\
      <label class="chk" title="Пунктирный круг там, где ходящий начал ход, и линия до него"><input type="checkbox" data-ts="turnStart"${TS.sc.turnStart !== false ? ' checked' : ''}><span>Метка начала хода</span></label>\
      <label class="f" title="Пятна под токеном, когда у него падают хиты">Пятна под ранеными<select data-ts="splat">${opts(
        [
          ['', 'нет'],
          ['on', 'синие'],
          ['ink', 'чернильные'],
          ['frost', 'иней'],
        ],
        TS.sc.splat || ''
      )}</select></label>${(TS.sc.splats || []).length ? `<button type="button" class="btn ghost sm" data-tsplatclr="1">Убрать пятна (${TS.sc.splats.length})</button>` : ''}<div class="row gap small tb-tagsel" title="Выделить все токены сцены с этим тегом"><input data-tseltagq placeholder="тег" list="tbTags" style="max-width:9rem"><datalist id="tbTags">${[
        ...new Set(
          TS.sc.tokens.flatMap(q =>
            String(q.tags || '')
              .split(',')
              .map(s => s.trim())
              .filter(Boolean)
          )
        ),
      ]
        .map(s => `<option value="${esc(s)}">`)
        .join('')}</datalist><button type="button" class="btn ghost sm" data-tseltag="1">Выбрать по тегу</button></div></details>\
      <div class="grid2 small"><label class="f" title="Сцены с одним названием здания — этажи одного места">Здание (для этажей)<input data-ts="stack" value="${esc(TS.sc.stack || '')}" placeholder="например, Башня"></label>\
      <label class="f">Этаж<input type="number" data-tfloor="1" value="${Number(TS.sc.floor) || 0}"></label></div>\
      <details class="tb-menu"${gurps ? ' open' : ''}><summary>Правила GURPS</summary><div>\
      <label class="f" title="Какой таблицей считать штраф за дальность">Таблица дальности<select data-ts="rangeTable">${opts(
        [
          ['', 'Basic Set, с. 550'],
          ['mh2', 'полосы: до 5 — 0, до 20 — −3, до 100 — −7, до 500 — −11, дальше −15'],
          ['ten', '−1 за каждые 10 ярдов'],
        ],
        TS.sc.rangeTable
      )}</select></label>\
      <label class="chk" title="В ближнем бою к попаданию учитывается разница размеров цели и атакующего, а не размер цели"><input type="checkbox" data-ts="relSM"${TS.sc.relSM ? ' checked' : ''}><span>Ближний бой: разница размеров</span></label>\
      <label class="f" title="Подпись маневра и перезарядки под токеном в окне игроков">Маневр видят<select data-ts="manVis">${opts(
        [
          ['', 'все, подробно'],
          ['general', 'все, без вида тотальной атаки и защиты'],
          ['nofeint', 'все, финт показан как атака'],
          ['gm', 'только ведущий'],
        ],
        TS.sc.manVis
      )}</select></label></div></details>${playersHTML()}`;
  }
  function scGrid() {
    const g = TS.sc.grid;
    return HTM`<div class="grid2 small">\
      <label class="f">Ширина, клеток<input type="number" min="5" data-tsz="w" value="${Math.round(TS.sc.w / g.size)}"></label>\
      <label class="f">Высота, клеток<input type="number" min="5" data-tsz="h" value="${Math.round(TS.sc.h / g.size)}"></label>\
      <label class="f" title="Подгони под сетку на картинке карты">Клетка, px<input type="number" min="20" data-tg="size" value="${g.size}"></label>\
      <label class="f">Сетка<select data-tg="type">${opts(
        [
          ['square', 'Квадраты'],
          ['hex', 'Шестиугольники'],
          ['none', 'Без сетки'],
        ],
        g.type
      )}</select></label>\
      <label class="f" title="Сдвиг сетки вправо под клетки на картинке карты; сетка видна сразу">Сдвиг сетки X, px<input type="number" step="1" data-tg="ox" value="${Number(g.ox) || 0}"></label>\
      <label class="f" title="Сдвиг сетки вниз под клетки на картинке карты">Сдвиг сетки Y, px<input type="number" step="1" data-tg="oy" value="${Number(g.oy) || 0}"></label>\
      <label class="f" title="Куда встает токен после перетаскивания. Shift при перетаскивании — без привязки">Привязка токенов<select data-tg="snap">${opts(
        [
          ['center', g.type === 'hex' ? 'В центр гекса' : 'В центр клетки'],
          ...(g.type === 'hex' ? [] : [['both', 'В центр или на угол']]),
          ['none', 'Без привязки'],
        ],
        g.snap || 'center'
      )}</select></label>\
      <label class="f" title="Сколько единиц расстояния в одной клетке">Клетка =<input type="number" step="0.5" data-tg="unit" value="${g.unit}"></label>\
      <label class="f" title="м, фт, ярд — как подписывать расстояния">Единица<input data-tg="unitName" value="${esc(g.unitName)}"></label></div>\
      <label class="f">Видимость сетки<input type="range" min="0" max="0.6" step="0.02" data-tg="alpha" value="${g.alpha}"></label>\
      <label class="f" title="Как линейка считает ход по диагонали">Диагонали<select data-tdiag="1">${opts(
        [
          ['cheb', 'Каждая клетка — 1 (D&D 5.5e)'],
          ['alt', '1-2-1 (Pathfinder)'],
          ['euclid', 'По прямой'],
        ],
        (TS.sc.grid || {}).diag || 'cheb'
      )}</select></label>`;
  }
  const scVis = () =>
    G$.TableVision
      ? G$.TableVision.settingsHtml(TS.sc, 'vis')
      : `<label class="chk"><input type="checkbox" data-ts="fog"${TS.sc.fog ? ' checked' : ''}><span>Туман войны</span></label><label class="chk"><input type="checkbox" data-ts="fogMan"${TS.sc.fogMan ? ' checked' : ''}><span>Туман вручную</span></label><button type="button" class="btn ghost sm" data-tfogreset="1">Сбросить разведанное</button>`;
  const scLight = () =>
    HTM`<label class="chk" title="Освещение меняется по часу в календаре кампании: днем светло, ночью темно"><input type="checkbox" data-ts="outdoor"${TS.sc.outdoor ? ' checked' : ''}><span>Сцена на улице</span></label>${
      TS.sc.outdoor ? `<p class="small muted" data-tsun="1">${esc(T.sunLine())}</p>` : ''
    }${
      G$.TableVision
        ? G$.TableVision.settingsHtml(TS.sc, 'light')
        : `<label class="f">Темнота сцены<input type="range" min="0" max="1" step="0.05" data-ts="darkness" value="${TS.sc.darkness}"></label>`
    }${weatherHTML()}`;
  const scMusic = () =>
    G$.Sound && G$.Sound.sceneMusicHtml ? G$.Sound.sceneMusicHtml(TS.sc) : '<p class="small muted">Звук в этом окне недоступен.</p>';
  function sceneProps() {
    const tab = SC_TABS.some(x => x[0] === ui.scTab) ? ui.scTab : 'main',
      body =
        { main: scMain, grid: scGrid, vis: scVis, light: scLight, music: scMusic }[tab]() +
        // заготовки сцены (scene-presets.js) — в конце раздела «Основное»
        (tab === 'main' && G$.ScenePresets
          ? '<details class="tb-menu tb-scpre"><summary>Заготовки сцены</summary><div>' + G$.ScenePresets.html() + '</div></details>'
          : '');
    return HTM`<details class="pickbox tb-scset" open><summary>Настройки сцены</summary>\
      <div class="tb-sctabs" role="tablist" aria-label="Разделы настроек сцены">${SC_TABS.map(
        ([k, n, t]) =>
          `<button type="button" role="tab" class="tb-sctab${k === tab ? ' on' : ''}" data-tsctab="${k}" aria-selected="${k === tab}" title="${esc(t)}">${n}</button>`
      ).join('')}</div><div class="tb-scbody" data-scbody="${tab}" role="tabpanel">${body}</div></details>`;
  }
  // выпадающий список из пар [значение, подпись]
  const opts = (L, cur) => L.map(([k, n]) => `<option value="${k}"${(cur || '') === k ? ' selected' : ''}>${n}</option>`).join('');
  // свечение и живой свет: цвет, мерцание или пульс, скорость и сила
  function lightFxHTML(l) {
    const F = T.fx;
    return HTM`<div class="grid2 small"><label class="f" title="Свечение на карте; холодные оттенки">Свечение<select data-tlx="color">${opts(F.GLOW, l.color)}</select></label>\
      <label class="f">Свет<select data-tlx="anim">${opts(F.ANIM, l.anim)}</select></label>${
        l.anim
          ? HTM`<label class="f">Скорость<input type="range" min="0.2" max="3" step="0.1" data-tl="aSpeed" value="${l.aSpeed ?? 1}"></label>\
            <label class="f">Сила<input type="range" min="0" max="1" step="0.05" data-tl="aStr" value="${l.aStr ?? 0.5}"></label>`
          : ''
      }</div>`;
  }
  // свет по таблице GURPS (Basic Set, с. 574; схема сцены «по таблице освещенности»): штраф на 1 ярде и мерцание
  function gLightHTML(l) {
    const GL = G$.GLight;
    if (!GL || GL.mode(TS.sc) !== 'b574') return '';
    const cur = l.gp === '' || l.gp == null ? '' : String(l.gp);
    return HTM`<div class="grid2 small"><label class="f" title="Штраф на 1 ярде по таблице с. 574; дальше он растет с расстоянием. Задан — радиусы света считаются из него">Свет GURPS<select data-tlx="gp">${opts(
      [['', 'нет'], ...GL.SRC],
      cur
    )}</select></label>\
      <label class="f" title="Мерцающий свет и тени: еще −1…−3 (с. 574)">Мерцание<select data-tlx="flk">${opts(
        [
          ['', 'нет'],
          ['1', '−1'],
          ['2', '−2'],
          ['3', '−3'],
        ],
        l.flk ? String(l.flk) : ''
      )}</select></label></div>`;
  }
  // трудная местность и «пока внутри» у рисунка
  function roughHTML(d) {
    const L = Conds.list(Conds.eng(TS.sc.csys));
    return HTM`<label class="chk" title="Линейка при перемещении токена считает клетки внутри вдвое (с правилом диагоналей сцены)"><input type="checkbox" data-td="rough"${d.rough ? ' checked' : ''}><span>Трудная местность</span></label>\
      <label class="chk" title="Для путешествия по правилам, где она есть (PF2e: путь втрое медленнее вместо вдвое)"><input type="checkbox" data-td="rough2"${d.rough2 ? ' checked' : ''}><span>Очень трудная (в пути)</span></label>\
      <label class="f" title="Токен, вошедший в рисунок, получает состояние; вышел — оно снимается">Пока внутри — состояние<select data-tdstay="1"><option value="">нет</option>${L.map(
        c => `<option value="${esc(c.id)}"${d.stay === c.id ? ' selected' : ''}>${esc(c.name)}</option>`
      ).join('')}</select></label>`;
  }
  // погода: вид, сила, где идет (вся сцена или рисунок)
  function weatherHTML() {
    const w = TS.sc.weather || {},
      D = (TS.sc.drawings || []).filter(d => d.type !== 'text');
    return HTM`<details class="tb-menu"${w.kind ? ' open' : ''}><summary>Погода</summary><div><div class="grid2 small">\
      <label class="f">Погода<select data-twx="kind">${opts(T.fx.WEATHER, w.kind)}</select></label>\
      <label class="f">Сила<input type="range" min="0.1" max="1" step="0.05" data-twx="n" value="${w.n ?? 0.5}"></label>\
      <label class="f" title="Насколько ветер сносит частицы вбок">Ветер<input type="range" min="0" max="1" step="0.05" data-twx="wind" value="${w.wind ?? 0}"></label>\
      <label class="f" title="Как часто порывы ветра и молнии">Частота<input type="range" min="0" max="1" step="0.05" data-twx="freq" value="${w.freq ?? 0.5}"></label></div>\
      <label class="f">Где<select data-twx="area"><option value="">вся сцена</option>${D.map(
        (d, i) => `<option value="${d.id}"${w.area === d.id ? ' selected' : ''}>${esc(d.name || `Рисунок ${i + 1}`)}</option>`
      ).join(
        ''
      )}</select></label><label class="f" title="Каждый новый день календаря кампании погода выбирается по времени года и климату">По календарю<select data-ts="autoWx">${opts(
        [
          ['', 'нет, вручную'],
          ['temperate', 'умеренный климат'],
          ['cold', 'холодный'],
          ['arid', 'засушливый'],
          ['tropical', 'тропический'],
        ],
        TS.sc.autoWx || ''
      )}</select></label><p class="small muted">Видна и игрокам. В скрытом окне не рисуется.</p></div></details>${
        TS.store.camp
          ? `<div class="row gap wrap tb-skip"><small class="muted">Время кампании:</small>${[
              [1 / 6, '+10 мин'],
              [1, '+1 ч'],
              [8, '+8 ч'],
              [24, '+сутки'],
            ]
              .map(
                ([h, n]) =>
                  `<button type="button" class="btn ghost sm" data-tskip="${h}" title="Сдвинуть календарь кампании для всех">${n}</button>`
              )
              .join('')}</div>`
          : ''
      }`;
  }
  // окно игроков: здоровье противников словами, лента хода, занавес
  function playersHTML() {
    const cu = TS.store.curtain || {};
    return HTM`<details class="tb-menu"><summary>Окно игроков</summary><div>\
      <label class="f" title="Что игроки видят о здоровье противников: по умолчанию ничего, только арт. Словами — цел, ранен, тяжело ранен, при смерти, повержен">Здоровье противников<select data-ts="hpWords">${opts(
        [
          ['', 'не показывать, только арт'],
          ['bars', 'полосками без чисел'],
          ['on', 'словами'],
          ['combat', 'словами, только в бою'],
          ['seg', 'полосой из 4 делений'],
          ['segc', 'полосой из 4 делений, только в бою'],
        ],
        TS.sc.hpWords
      )}</select></label>\
      <label class="f" title="Окно игроков у телевизора держит токен в центре экрана">Окно игроков следит<select data-ts="follow">${opts(
        [
          ['', 'ни за кем'],
          ['active', 'за ходящим в бою'],
          ...TS.sc.tokens.filter(t => !t.hidden).map(t => [t.id, 'за «' + (t.name || 'токен') + '»']),
        ],
        TS.sc.follow || ''
      )}</select></label>\
      <label class="chk"><input type="checkbox" data-ts="ribbon"${TS.sc.ribbon !== false ? ' checked' : ''}><span>Лента очереди хода в бою</span></label>\
      <label class="chk"><input type="checkbox" data-tcuron="1"${cu.on ? ' checked' : ''}><span>Занавес</span></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tcurimg="1">Картинка занавеса…</button>${
        cu.img ? '<button type="button" class="btn ghost sm" data-tcurimgx="1">Без картинки</button>' : ''
      }</div><p class="small muted">${cu.img ? 'Занавес — картинка.' : 'Без картинки занавес — ровный экран с названием сцены.'}</p></div></details>`;
  }
  // поля токена по частям: из них собираются боковая панель и окно «Настройки токена» (token-cfg.js); поля те же (data-tt и др.),
  // разбирают их обычные обработчики стола
  function tokParts(t) {
    const ch = t.charId && chars[t.charId],
      V = tokVision(t),
      L = tokLight(t),
      unit = esc(TS.sc.grid.unitName || ''),
      gurps = (ch && gurpsy(ch.system)) || (!ch && gurpsy(TS.sc.csys)),
      P = {};
    P.name = HTM`<label class="f">Имя<input data-tt="name" value="${esc(t.name)}"></label>`;
    P.side = HTM`<label class="f" title="Цвет кольца на карте. Скрытого игроки видят как нейтрала">Сторона<select data-tt="side" aria-label="Сторона"><option value="" title="По умолчанию: персонаж — союзник, остальные — враг">Авто: ${sideName(sideDef(t)).toLowerCase()}</option>${SIDES.map(
      ([k, n]) => `<option value="${k}"${t.side === k ? ' selected' : ''}>${n}</option>`
    ).join('')}</select></label>`;
    P.hp = ch
      ? ''
      : TS.netp
        ? `<p class="small muted">${esc((T.hpWord && T.hpWord(t)) || '')}</p>`
        : HTM`<label class="f">${hpName()}<input type="number" data-thp="v" value="${t.hp ? t.hp.v : ''}"></label><label class="f">Макс.<input type="number" data-thp="max" value="${t.hp ? t.hp.max : ''}"></label>`;
    P.hidden = `<label class="chk"><input type="checkbox" data-tt="hidden"${t.hidden ? ' checked' : ''}><span>Скрыт от игроков</span></label>`;
    P.layer = TS.player ? '' : layRow(layerOf(t, true));
    P.conds = `<h4>Состояния</h4>${Conds.chips(Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : t, { rounds: true })}`;
    P.main = `<div class="grid2 small">${P.name}${P.side}${P.hp}</div>${P.hidden}${P.layer}${P.conds}`;
    P.size = HTM`<div class="grid2 small">
      <label class="f" title="0,5 — крошечное существо (меньше клетки)">Размер, клеток<input type="number" min="0.5" step="0.5" max="6" data-tt="size" value="${t.size}"></label>
      <label class="f" title="Насколько токен выше пола: летит, стоит на ящике, на балконе">Над полом, ${unit}<input type="number" step="0.5" data-th="elev" value="${t.elev ?? ''}" placeholder="0"></label>
      <label class="f" title="Пусто — по размеру. Глаза — на этой высоте над полом">Рост, ${unit}<input type="number" step="0.5" min="0" data-th="h" value="${t.h ?? ''}" placeholder="${T.tokH({ size: t.size })}"></label></div>`;
    const TV = G$.TableVision;
    P.pc = ch
      ? ''
      : `<label class="chk"><input type="checkbox" data-tt="pc"${t.pc ? ' checked' : ''}><span>Видит как игрок (открывает туман)</span></label>`;
    P.sight = TV
      ? TV.tokenVisionHtml(t, 'vis').replace('<h4>Зрение и свет</h4>', '')
      : `<div class="grid2 small"><label class="f">Зрение в темноте<input type="number" min="0" data-tv="dark" value="${V.dark}"></label></div>`;
    P.light = TV
      ? TV.tokenVisionHtml(t, 'light').replace('<h4>Зрение и свет</h4>', '')
      : `<div class="grid2 small"><label class="f">Свет, клеток<input type="number" min="0" data-tlt="dim" value="${L.dim}"></label></div>`;
    P.aura = auraHTML(t);
    P.vis =
      (TV
        ? TV.tokenVisionHtml(t).replace('<h4>Зрение и свет</h4>', '')
        : `<div class="grid2 small"><label class="f">Зрение в темноте<input type="number" min="0" data-tv="dark" value="${V.dark}"></label><label class="f">Свет, клеток<input type="number" min="0" data-tlt="dim" value="${L.dim}"></label></div>`) +
      P.aura +
      P.pc;
    P.bars = ch
      ? ''
      : HTM`<div class="grid2 small"><label class="f" title="Полоска 2: мана, броня — что нужно">Синяя<input type="number" data-tb2="v" value="${t.b2 ? t.b2.v : ''}"></label><label class="f">Макс.<input type="number" data-tb2="max" value="${t.b2 ? t.b2.max : ''}"></label><label class="f" title="Полоска 3: что нужно">Зеленая<input type="number" data-tb3="v" value="${t.b3 ? t.b3.v : ''}"></label><label class="f">Макс.<input type="number" data-tb3="max" value="${t.b3 ? t.b3.max : ''}"></label></div>`;
    P.fcov = gurps
      ? HTM`<label class="f" title="GURPS, осколки: случайная часть тела за укрытием — осколок попадает в укрытие (Basic Set, с. 414)">Укрытие<select data-tt="fcov">${[
          ['', 'нет'],
          ['low', 'низкое: ноги, пах, торс наполовину'],
          ['high', 'по грудь: еще и торс'],
        ]
          .map(([k, n]) => `<option value="${k}"${(t.fcov || '') === k ? ' selected' : ''}>${n}</option>`)
          .join(
            ''
          )}</select></label><label class="f" title="СП преграды плюс четверть ее ЕЖ (Basic Set, с. 408, 559). Пусто — осколок в закрытую часть тела остановлен">СП укрытия<input type="number" min="0" data-tt="fcovdr" value="${esc(t.fcovdr ?? '')}" placeholder="останавливает"></label>`
      : '';
    P.loot = ch
      ? ''
      : HTM`<label class="f">Товары и добыча: «название | кол-во | цена» по строке<textarea rows="4" data-tloot="1" placeholder="Зелье лечения | 3 | 50">${esc(
          (t.loot || []).map(x => [x.name, x.qty, x.price].join(' | ')).join('\n')
        )}</textarea></label>${
          (t.loot || []).length
            ? HTM`<label class="f">Кому<select data-tlwho="1">${
                Object.values(chars)
                  .filter(c => TS.sc.tokens.some(q => q.charId === c.id))
                  .map(c => `<option value="${c.id}"${t.lootWho === c.id ? ' selected' : ''}>${esc(c.name || 'Без имени')}</option>`)
                  .join('') || '<option value="">нет персонажей на сцене</option>'
              }</select></label><ul class="tb-loot">${t.loot
                .map(
                  (x, i) =>
                    HTM`<li><span>${esc(x.name)} <small class="muted">×${x.qty}${x.price ? ' · ' + x.price : ''}</small></span><span class="row"><button type="button" class="btn ghost sm" data-tlgive="${i}|0" title="Отдать бесплатно">Отдать</button>${
                      x.price
                        ? `<button type="button" class="btn ghost sm" data-tlgive="${i}|1" title="Списать цену с денег персонажа">Продать</button>`
                        : ''
                    }</span></li>`
                )
                .join('')}</ul>`
            : ''
        }`;
    P.boss = `<label class="chk" title="Полоса здоровья вверху стола у всех (игроки видят полосу без чисел, пока токен не скрыт)"><input type="checkbox" data-tt="boss"${t.boss ? ' checked' : ''}><span>Босс: полоса вверху стола</span></label>`;
    P.anon = HTM`<label class="chk" title="Игроки видят подставное имя (по умолчанию «Неизвестный»); настоящее имя к ним не уходит"><input type="checkbox" data-tt="anon"${t.anon ? ' checked' : ''}><span>Имя скрыто от игроков</span></label>${t.anon ? HTM`<label class="f">Имя для игроков<input data-tt="anonName" value="${esc(t.anonName || '')}" placeholder="Неизвестный"></label>` : ''}`;
    P.xp = xpField(t, ch);
    P.tags = HTM`<label class="f" title="Метки через запятую: по ним можно выбрать все такие токены (настройки сцены)">Теги<input data-tt="tags" value="${esc(t.tags || '')}" placeholder="стража, второй этаж"></label>`;
    P.snd = HTM`<label class="f" title="Эффект из окна «Звук»: играет в начале хода этого токена (и у игроков)">Звук в его ход<select data-tt="snd"><option value="">без звука</option>${(
      (G$.Sound && G$.Sound.data && G$.Sound.data.fx) ||
      []
    )
      .map(f => `<option value="${esc(f.id)}"${t.snd === f.id ? ' selected' : ''}>${esc(f.name || 'Эффект')}</option>`)
      .join('')}</select></label>`;
    P.att = `<div class="row gap wrap small" title="Свет и рисунки рядом с токеном двигаются вместе с ним"><span class="muted">Привязано: ${(t.att || []).length}</span><button type="button" class="btn ghost sm" data-tatt="add">Привязать соседнее</button>${(t.att || []).length ? '<button type="button" class="btn ghost sm" data-tatt="clear">Отвязать</button>' : ''}</div>`;
    P.img = `<div class="row gap wrap"><button type="button" class="btn ghost sm" data-timglib="1">Картинка из библиотеки</button><button type="button" class="btn ghost sm" data-timg="1">Картинка с диска…</button><button type="button" class="btn ghost sm" data-ttok="1" title="Собрать токен: форма, рамка, цвета, подпись">Мастерская токенов</button></div>`;
    P.more = `${P.boss}${P.anon}${P.xp}${P.tags}${P.snd}${P.att}${P.img}`;
    // заготовки статистов: сохранить токен и обновить из заготовки
    P.mook = ch
      ? ''
      : '<button type="button" class="btn ghost sm" data-tmooksave="1" title="Сохранить токен как заготовку для «Добавить на сцену»">Сохранить заготовкой</button>' +
        (t.from && (TS.mooks || []).some(m => m.id === t.from)
          ? '<button type="button" class="btn ghost sm" data-tmooksync="1" title="Пересчитать защиты, уязвимости и теги из заготовки, по которой сделан статист: хиты и состояния не меняются">Обновить из заготовки</button>'
          : '');
    // игровое: цель и атака, предметы в руках, передача вещей, стресс и мана FoM2 (мини-лист и боковая панель)
    P.tgt = ch && engOf(t) && engOf(t).strikeList ? targetBox(t) : '';
    P.give = ch ? giveHTML(t, ch) : '';
    P.use = ch && G$.ItemUse ? G$.ItemUse.tokenList(t, ch) : '';
    P.fom =
      ch && ch.system === 'fom2'
        ? '<div class="row gap"><button type="button" class="btn ghost sm" data-tres="phys:1">Стресс +1</button><button type="button" class="btn ghost sm" data-tres="phys:-1">Стресс −1</button><button type="button" class="btn ghost sm" data-tres="mana:1">Мана −1</button><button type="button" class="btn ghost sm" data-tres="mana:-1">Мана +1</button></div>'
        : '';
    return P;
  }
  // токены сцены кнопками — выбор с клавиатуры (полотно стола фокуса не получает): Enter — выбрать (как щелчок),
  // стрелки — двигать выбранный, Shift+F10 или клавиша меню — круговое меню токена
  function tokListHTML() {
    const L = TS.sc.tokens.filter(t => !t.ground && !t.prop && !(TS.player && t.hidden) && (!TS.player || TS.netp));
    if (!L.length) return '';
    return HTM`<details class="tb-menu tb-fold tb-toks" data-fold="toks"${(TS.ui.fold || {}).toks === false ? '' : ' open'}><summary>Токены сцены <small class="muted">${L.length}</small></summary><p class="small muted">Enter — выбрать, стрелки — сдвинуть выбранный, Shift+F10 — меню токена.</p><ul class="tb-toklist" role="list">${L.map(
      t =>
        `<li><button type="button" class="tb-tokpick" data-ttokpick="${esc(t.id)}" aria-keyshortcuts="Shift+F10"${t.hidden ? ' title="Скрыт от игроков"' : ''}>${esc((T.shownName ? T.shownName(t) : t.name) || 'Токен')}${t.hidden ? ' <small class="muted">(скрыт)</small>' : ''}</button></li>`
    ).join('')}</ul></details>`;
  }
  function tokenPanel() {
    // несколько выбранных источников света или стен (table-input.js): сколько и «Убрать выбранные»
    const grp = (k, cur, L) => (cur && (TS[k] || []).includes(cur) ? TS[k].filter(q => L.includes(q)) : []);
    const gL = grp('selLights', TS.selLight, TS.sc.lights),
      gW = TS.selLight ? [] : grp('selWalls', TS.selWall, TS.sc.walls);
    if (gL.length > 1 || gW.length > 1)
      return HTM`<h3>${gL.length > 1 ? 'Свет' : 'Стены'}: выбрано ${gL.length || gW.length}</h3><p class="small muted">Тяни любой выбранный — сдвинется вся группа. Shift+щелчок добавляет или убирает, Esc снимает выбор, Delete убирает выбранные, Ctrl+Z возвращает.</p>        <div class="row gap"><button type="button" class="btn danger sm" data-tgrpdel="${gL.length > 1 ? 'l' : 'w'}">${icon('delete')}Убрать выбранные</button></div>`;
    if (TS.selLight)
      return HTM`<h3>Свет</h3><div class="grid2 small"><label class="f">Ярко, клеток<input type="number" min="0" data-tl="bright" value="${TS.selLight.bright}">\
        </label><label class="f">Сумрак, клеток<input type="number" min="0" data-tl="dim" value="${TS.selLight.dim}"></label>\
        <label class="f" title="Пусто — свет не зависит от высоты стен">Высота, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="elev" value="${TS.selLight.elev ?? ''}" placeholder="любая"></label>\
        </div>${gLightHTML(TS.selLight)}${lightFxHTML(TS.selLight)}<button type="button" class="btn ghost sm" data-tldel="1">Убрать свет</button>`;
    if (TS.selWall && !TS.sc.walls.includes(TS.selWall)) TS.selWall = null;
    // звук на карте (инструмент «Звуки»)
    if (TS.tool === 'sound' && T.amb) {
      const h = T.amb.panelHTML();
      if (h) return h;
      return '<p class="muted">Щелкни по карте, чтобы поставить звук, или по значку звука, чтобы выбрать его.</p>';
    }
    if (TS.selWall && !TS.sel && !TS.selDraw) {
      const w = TS.selWall,
        TV = G$.TableVision,
        K = TV ? TV.WALL_KINDS : [],
        kind = TV ? TV.wallKind(w) : w.door ? 'door' : '',
        kd = K.find(x => x[0] === kind) || ['', w.door ? 'Дверь' : 'Стена', ''];
      return HTM`<h3>${esc(kd[1])}</h3>\
        <label class="f">Вид<select data-twkind="1" aria-label="Вид стены">${K.map(([k, n]) => `<option value="${k}"${k === kind ? ' selected' : ''}>${n}</option>`).join('')}</select></label>${
          kd[2] ? `<p class="muted small" data-twdesc="1">${esc(kd[1])}: ${esc(kd[2])}.</p>` : ''
        }${w.door ? `<label class="chk"><input type="checkbox" data-tw="open"${w.open ? ' checked' : ''}><span>Открыта</span></label>` : ''}${
          w.secret
            ? `<div class="row gap"><button type="button" class="btn ghost sm" data-twreveal="1" title="Дверь станет обычной: игроки увидят ее значок и то, что за ней, когда она открыта">${tbIcon('u-show')}Показать игрокам</button></div>`
            : ''
        }\
        <div class="grid2 small">\
        <label class="f" title="Пусто — от самого низа">Низ, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="b" value="${w.b ?? ''}" placeholder="пол"></label>\
        <label class="f" title="Пусто — до самого верха">Верх, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="t" value="${w.t ?? ''}" placeholder="потолок"></label></div>\
        ${wallMatHTML(w)}\
        <div class="row gap"><button type="button" class="btn danger sm" data-twdel="1">${icon('delete')}Убрать</button></div>`;
    }
    if (TS.selDraw) {
      const d = TS.selDraw;
      return HTM`<h3>Рисунок</h3>${layRow(layerOf(d, false))}${
        d.type === 'text'
          ? HTM`<label class="f">Текст<input data-td="text" value="${esc(d.text || '')}"></label><label class="f">Размер<input type="number" min="8" max="200" data-td="size" \
            value="${d.size || 28}">\
            </label>`
          : ''
      }\
        
      \
        <div class="grid2 small">\
        <label class="f">Цвет<input type="color" data-td="color" value="${d.color}"></label><label class="f">Толщина<input type="number" min="1" max="40" data-td="width" \
        value="${d.width}">\
        </label></div>
      ${
        d.type !== 'text'
          ? HTM`<label class="chk"><input type="checkbox" data-td="fill"${d.fill ? ' checked' : ''}><span>Заливка</span></label><label class="f small" title="Покрытие пола в этой области">Покрытие<select data-td="pat">${FLOORS.map(([k, n]) => `<option value="${k}"${(d.pat || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>\
            <label class="chk"><input type="checkbox" data-td="blocks"${d.blocks ? ' checked' : ''}><span>Перекрывает обзор и проход</span>\
            </label>${
              d.blocks
                ? `<div class="grid2 small"><label class="f" title="Пусто — от пола">Низ, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="b" value="${d.b ?? ''}" placeholder="пол"></label><label class="f" title="Пусто — до потолка: закрывает все">Высота предмета (верх), ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="t" value="${d.t ?? ''}" placeholder="потолок"></label></div>`
                : ''
            }`
          : ''
      }\
        <label \
        class="chk">\
        <input type="checkbox" data-td="gm"${d.gm ? ' checked' : ''}><span>Только ведущему</span></label>${d.type !== 'text' ? roughHTML(d) : ''}${d.type !== 'text' && d.type !== 'free' && d.type !== 'line' ? furnHTML() : ''}
      ${
        d.type !== 'text'
          ? `<div class="row gap tb-zarea"><label class="f sm" title="Темнее внутри области: пещера или подвал на открытой карте">Затемнение внутри<select data-td="zdark">${[
              ['', 'нет'],
              ['0.35', 'сумрак'],
              ['0.6', 'темно'],
              ['0.85', 'тьма'],
            ]
              .map(([k, n]) => `<option value="${k}"${String(d.zdark || '') === k ? ' selected' : ''}>${n}</option>`)
              .join(
                ''
              )}</select></label><label class="chk sm" title="Под крышей: дождь, снег и туман сцены здесь не идут"><input type="checkbox" data-td="znowx"${d.znowx ? ' checked' : ''}><span>Без погоды</span></label></div>\
            <label class="chk" title="Под потолком — помещение: нет дневного и лунного света и погоды, свет дня заходит только через открытые края. Игроки видят потолок сверху, пока их токен не войдет под него. Лучше рисовать на слое «Передний план»"><input type="checkbox" data-td="roof"${d.roof ? ' checked' : ''}><span>Потолок (помещение)</span></label>`
          : ''
      }
      <details class="tb-menu"${d.trig ? ' open' : ''}>\
        <summary>Зона-триггер</summary><div><label class="f">Название зоны<input data-td="name" value="${esc(d.name || '')}">\
        </label><label class="f" title="Повод: вход токена, начало его хода внутри, каждый новый раунд, таймер или щелчок игрока по зоне">Когда<select data-td="when">${[
          ['', 'токен входит'],
          ['exit', 'токен выходит'],
          ['turn', 'начинается ход токена внутри'],
          ['turnEnd', 'кончается ход токена внутри'],
          ['round', 'новый раунд (все внутри)'],
          ['timer', 'по таймеру'],
          ['click', 'игрок щелкает по зоне'],
        ]
          .map(([k, n]) => `<option value="${k}"${(d.when || '') === k ? ' selected' : ''}>${n}</option>`)
          .join('')}</select></label>${
          d.when === 'timer'
            ? `<label class="f">Каждые, секунд<input type="number" min="5" step="5" data-td="tsec" value="${esc(d.tsec || 60)}"></label>`
            : ''
        }<label class="f" title="Пауза перед действием, секунд">Задержка, с<input type="number" min="0" step="1" data-td="tdelay" value="${esc(d.tdelay || '')}" placeholder="сразу"></label><label class="f">Действие<select data-td="trig">${[
          ['', 'ничего'],
          ['msg', 'показать сообщение'],
          ['tp', 'перенести в другую зону'],
          ['reveal', 'показать скрытые токены в зоне'],
          ['doors', 'открыть или закрыть двери в зоне'],
          ['hurt', 'нанести урон'],
          ['snd', 'включить звук'],
          ['table', 'бросить по случайной таблице'],
          ['scene', 'перейти на другую сцену'],
        ]
          .map(([k, n]) => `<option value="${k}"${(d.trig || '') === k ? ' selected' : ''}>${n}</option>`)
          .join('')}</select>\
        </label>
        ${
          d.trig === 'msg'
            ? HTM`<label class="f">Текст<textarea rows="2" data-td="tmsg">${esc(d.tmsg || '')}</textarea></label><label class="chk small">\
              <input type="checkbox" data-td="tshow"${d.tshow ? ' checked' : ''}><span>показать и игрокам</span></label>`
            : ''
        }\
        
        \
        ${
          d.trig === 'tp'
            ? HTM`<label class="f">Куда<select data-td="tto"><option value="">— зона —</option>${TS.sc.drawings
                .filter(z => z !== d && z.name)
                .map(z => `<option value="${z.id}"${d.tto === z.id ? ' selected' : ''}>${esc(z.name)}</option>`)
                .join('')}\
              </select>\
              </label>`
            : ''
        }\
        
        \
        ${
          (d.trig === 'snd' && G$.Sound ? G$.Sound.zoneField(d) : '') +
          (d.trig === 'table'
            ? HTM`<label class="f">Таблица<select data-td="ttab"><option value="">— таблица —</option>${(
                (G$.RTables && G$.RTables.data && G$.RTables.data.tables) ||
                []
              )
                .map(x => `<option value="${esc(x.id)}"${d.ttab === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
                .join('')}</select></label>`
            : '') +
          (d.trig === 'scene'
            ? HTM`<label class="f">Сцена<select data-td="tscn"><option value="">— сцена —</option>${TS.store.scenes
                .filter(s => s !== TS.sc)
                .map(s => `<option value="${esc(s.id)}"${d.tscn === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
                .join('')}</select></label>`
            : '') +
          (d.trig === 'hurt'
            ? `<label class="f">Урон (число или 2d6+1)<input data-td="thurt" value="${esc(d.thurt || '1d6')}"></label>`
            : '')
        }\
        
        \
        ${
          d.trig
            ? HTM`<label class="chk small"><input type="checkbox" data-td="tonce"${d.tonce ? ' checked' : ''}><span>только один раз</span>\
              </label><label class="chk small"><input type="checkbox" data-td="tpc"${d.tpc ? ' checked' : ''}><span>только персонажи игроков</span>\
              </label>${d.tdone ? '<button type="button" class="btn ghost sm" data-tzreset="1">Включить снова</button>' : ''}`
            : ''
        }\
        </div>\
        </details>
      <div class="row gap"><button type="button" class="btn ghost sm" data-tdup="1">${icon('copy')}Копировать</button>\
        <button type="button" class="btn danger sm" data-tddel="1">${icon('delete')}Убрать</button></div>`;
    }
    if (!TS.sel)
      return `<p class="muted tb-empty">Щелкни по токену, свету, стене или рисунку, чтобы увидеть свойства. Shift+щелчок или рамка — выбрать несколько.</p>${tokListHTML()}`;
    const t = TS.sel,
      ch = t.charId && chars[t.charId];
    if (t.party) return partyHTML(t);
    if (t.prop) return propHTML(t);
    if (t.ground) return groundHTML(t);
    const gh = T.multi.groupHTML();
    if (gh) return gh;
    // свойства токена — в мини-листе у токена и окне «Настройки токена» (mini-sheet.js, token-cfg.js); здесь — имя и кнопки
    return HTM`<h3>${esc(t.name)}</h3>${(TS.tgts || []).includes(t.id) ? '<p class="small tb-tgts">Отмечен целью (T)</p>' : ''}\
      <p class="small muted">${
        TS.player
          ? 'Ресурсы, цель, атаки и состояния своего персонажа — в мини-листе у токена; правый щелчок по своему токену — его меню.'
          : 'Ресурсы, цель, атаки и состояния — в мини-листе у токена; имя, вид, зрение, свет и полоски — в настройках токена.'
      }</p>\
      <div class="row gap wrap tb-tokbtn">${
        !TS.player || t.charId || can('mini', t)
          ? `<button type="button" class="btn sm" data-tmini="1">${icon('sheet')}Мини-лист</button>`
          : ''
      }${
        can('look', t) ? `<button type="button" class="btn ghost sm" data-tcfg="1">${icon('u-settings')}Настройки токена</button>` : ''
      }${ch && (!TS.player || ch.id === TS.netChar) ? `<button type="button" class="btn ghost sm" data-topen="${ch.id}">Полный лист</button>` : ''}${
        TS.player
          ? ''
          : `<button type="button" class="btn ghost sm" data-bstfrom="1" title="Занести в бестиарий кампании: статист — заготовкой, персонаж — его листом (bestiary.js)">${icon('u-builder-npc')}В бестиарий</button><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать</button>`
      }</div>`;
  }
  // участники боя одной группы: при «Общая инициатива одинаковым» статисты с одним именем (без номера) и стороной идут одной строкой,
  // одним броском и одним ходом; без настройки группа — сам участник
  const initKey = r => {
    const t = TS.sc.tokens.find(q => q.id === r.tid);
    return TS.sc.sharedInit && t && !t.charId && !t.pc ? 'g|' + T.multi.baseName(t.name) + '|' + (r.side || '') : 'o|' + r.tid;
  };
  function initGroup(tid) {
    const C = TS.sc.combat,
      r = C.list.find(x => x.tid === tid);
    if (!r) return [];
    const k = initKey(r);
    return k[0] === 'o' ? [r] : C.list.filter(x => initKey(x) === k);
  }
  // подписи сторон в трекере короче значений (значения остаются прежними: по ним считаются ленты и группы)
  const SIDE_RU = [
    ['Игроки', 'Игрок'],
    ['Противники', 'Враг'],
    ['Третьи', 'Нейтральный'],
  ];
  function combatPanel() {
    const C = TS.sc.combat;
    // игрок сетевой игры: бой начинает и ведет ведущий — у игрока только шпаргалка
    if (!C.on && TS.netp)
      return HTM`<h3>Бой</h3><p class="muted small tb-empty">Бой еще не начат: его начинает ведущий. Когда начнется, здесь будет очередь хода и кнопка «Закончить ход».</p>        <div class="row gap"><button type="button" class="btn ghost sm" data-qol="cheat" title="Маневры, модификаторы и состояния системы на одном экране">${icon('shield')}Шпаргалка боя</button></div>`;
    if (!C.on)
      return HTM`${Enc.barHTML()}<h3>Бой</h3><p class="muted small tb-empty">Начни бой, и все токены сцены встанут в очередь. Добавить один токен: правый щелчок по нему → «В бой».</p>\
        <div class="row gap"><button type="button" class="btn" data-tcstart="1">${tbIcon('u-initiative', 'initiative')}Начать бой</button>\
        <button type="button" class="btn ghost sm" data-tcaddsel="1" title="Начать бой только с выбранными токенами">${tbIcon('u-to-combat', 'plus')}Бой с выбранными</button></div>\
        <div class="row gap"><button type="button" class="btn ghost sm" data-tgroup="1" title="Одна проверка сразу всем персонажам сцены">${icon('dice')}Групповой бросок</button>\
        <button type="button" class="btn ghost sm" data-txp="1" title="Выдать очки или опыт персонажам сцены и партии: сколько — впишешь сам">${icon('plus')}Выдать очки</button>\
        <button type="button" class="btn ghost sm" data-qol="cheat" title="Маневры, модификаторы и состояния системы на одном экране">${icon('shield')}Шпаргалка боя</button></div>`;
    // состояния участника — значками-масками (цвет состояния), подсказка — название
    const cnds = t => {
      const ch = t.charId && chars[t.charId],
        H = ch ? ch.data : t,
        eng = Conds.eng(ch ? ch.system : TS.sc.csys);
      return (H.conds || [])
        .map(c => {
          const d = Conds.def(eng, c.id);
          return d && d.name
            ? `<span class="tb-cnd" style="--cc:${esc(d.color || '')}" title="${esc(d.name + (d.max ? ' ' + (c.n || 1) : ''))}">${Conds.symHtml(d)}</span>`
            : '';
        })
        .join('');
    };
    const all = combatOrder().map(c => ({ ...c, t: TS.sc.tokens.find(t => t.id === c.tid) })),
      seen = new Set(),
      rows = [];
    for (const r of all) {
      const k = initKey(r);
      if (seen.has(k)) continue;
      seen.add(k);
      const mem = k[0] === 'o' ? [r] : all.filter(x => initKey(x) === k);
      rows.push({ ...r, mem });
    }
    const sys = TS.sysCache,
      full = !!ui.initFull,
      down = r => r.mem.every(m => m.t && T.multi.isDown(m.t)),
      pic = t => {
        const ch = t.charId && chars[t.charId],
          src = t.img || (ch && ((ch.token && ch.token.img) || ch.portrait));
        return src
          ? `<img src="${esc(src)}" alt="" loading="lazy">`
          : `<span>${esc(
              String(t.name || '?')
                .split(/\s+/)
                .map(w => w[0] || '')
                .slice(0, 2)
                .join('')
                .toUpperCase()
            )}</span>`;
      },
      // малый значок класса АвПП у персонажа токена
      ci = t => {
        const ch = t && t.charId && chars[t.charId];
        return ch && G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(ch) : '';
      },
      // тонкая полоска хитов в короткой строке трекера (как на токене: первая полоска)
      hpLine = t => {
        const b = (T.tokenBars ? T.tokenBars(t) : [])[0];
        if (!b || !(Number(b.max) > 0)) return '';
        const p = Math.max(0, Math.min(100, Math.round(((Number(b.v) || 0) / Number(b.max)) * 100)));
        return `<span class="tb-ct-hp" title="${esc(String(b.v))} из ${esc(String(b.max))}" aria-hidden="true"><i style="width:${p}%"></i></span>`;
      },
      ib = (k, id, ic, title, on = false) =>
        `<button type="button" class="x${on ? ' on' : ''}" data-${k}="${id}" title="${title}" aria-label="${title}">${ic}</button>`;
    // как трекер Foundry: сверху раунд и броски, строка — портрет, имя, значки и инициатива, внизу — ходы и раунды
    // у игрока в сетевой игре — трекер без кнопок ведущего: свои строки (бросок, инициатива) и «Закончить ход» в свой ход
    const NP = !!TS.netp,
      mineRow = r => !NP || r.mem.some(m => netMine(m.t)),
      actT = C.active && TS.sc.tokens.find(q => q.id === C.active);
    if (NP)
      return HTM`<div class="tb-ct-h"><h3>Раунд ${C.round}</h3><span class="sp"></span></div>${G$.Turn ? G$.Turn.timerHtml() : ''}
      <ul class="tb-init tb-ct">${rows
        .filter(r => !r.t.hidden)
        .map(r => {
          const many = r.mem.length > 1,
            act = r.mem.some(m => m.tid === C.active),
            my = mineRow(r),
            nm = many ? `${T.multi.baseName(r.t.name)} ×${r.mem.length}` : r.t.name || 'Токен';
          return HTM`<li data-tcrow="${r.tid}" class="${act ? 'on' : ''}${r.mem.every(m => m.acted) ? ' done' : ''}${down(r) ? ' down' : ''}${my ? ' mine' : ''}"${act ? ' aria-current="true"' : ''}><button type="button" class="tb-ct-pic" data-tcgo="${r.tid}" title="Показать токен на карте">${pic(r.t)}</button><div class="tb-ct-n"><span class="tb-ct-nm">${esc(nm)}</span>${my && !many && T.gurpsTok(r.t) ? `<div class="tb-ct-man">${(G$.ManPick ? G$.ManPick.html : () => '')('', r.tid, 'sm')}</div>` : ''}<div class="tb-ct-i">${many ? '' : ci(r.t)}${ib('tcping', r.tid, tbIcon('u-ping'), 'Показать всем: метка на токене')}${r.t ? `<span class="tb-cnds">${cnds(r.t)}</span>` : ''}</div></div><div class="tb-ct-v">${
            r.init == null || r.init === ''
              ? my
                ? ib('tcroll', r.tid, icon('dice'), 'Бросок инициативы')
                : '<span class="muted">—</span>'
              : my
                ? `<input type="number" step="any" data-tcinit="${r.tid}" value="${esc(initShow(r))}" title="${r.gk ? 'Базовая скорость (при равенстве ходит тот, у кого выше ЛВ)' : 'Инициатива'}" aria-label="Инициатива">`
                : `<b>${esc(initShow(r))}</b>`
          }</div></li>`;
        })
        .join('')}</ul>${
        actT && netMine(actT)
          ? '<div class="tb-ct-nav"><button type="button" class="btn sm" data-tcnext="1" title="Отметить ход сделанным: ведущий передаст его дальше">Закончить ход</button></div>'
          : `<p class="muted small">${actT ? 'Сейчас ходит: ' + esc(actT.hidden ? 'кто-то' : actT.name || 'токен') : 'Ход еще не передан'}</p>`
      }`;
    return HTM`${Enc.barHTML()}<div class="tb-ct-h"><button type="button" class="x" data-tcprevr="1" title="Раунд назад" aria-label="Раунд назад">${icon('u-chevron-left')}</button><h3>Раунд ${C.round}</h3><button type="button" class="x" data-tcround="1" title="Следующий раунд: счетчики состояний уменьшаются" aria-label="Следующий раунд">${icon('u-chevron-right')}</button><span class="sp"></span>${
      C.mode === 'init'
        ? `<button type="button" class="x" data-tcrollall="1" title="Бросить инициативу всем, у кого ее нет" aria-label="Бросить всем">${icon('dice')}</button><button type="button" class="x" data-tcrollnpc="1" title="Бросить инициативу статистам" aria-label="Бросить статистам">${tbIcon('u-token', 'dice')}</button>`
        : ''
    }<button type="button" class="x" data-tcaddsel="1" title="Добавить в бой выбранные токены" aria-label="Добавить выбранных">${tbIcon('u-to-combat', 'plus')}</button></div>${G$.Turn ? G$.Turn.timerHtml() : ''}
      <ul class="tb-init tb-ct${full ? '' : ' cmp'}" aria-label="Очередь хода">${rows
        .map(r => {
          const many = r.mem.length > 1,
            act = r.mem.some(m => m.tid === C.active),
            dn = down(r),
            nm = many ? `${T.multi.baseName(r.t.name)} ×${r.mem.length}` : r.t.name || 'Токен';
          return HTM`<li data-tcrow="${r.tid}" class="${act ? 'on' : ''}${r.mem.every(m => m.acted) ? ' done' : ''}${dn ? ' down' : ''}${r.t.hidden ? ' hid' : ''}"${act ? ' aria-current="true"' : ''}><button type="button" class="tb-ct-pic" data-tcgo="${r.tid}" title="Показать токен на карте">${pic(r.t)}</button><div class="tb-ct-n"><button type="button" class="tb-ct-nm" data-tcact="${r.tid}" title="${esc((many ? r.mem.map(m => m.t.name).join(', ') + '. ' : '') + (act ? 'Сейчас его ход' : 'Передать ход'))}">${esc(nm)}</button>${full ? '' : hpLine(r.t)}<div class="tb-ct-i">${many ? '' : ci(r.t)}${ib('tchide', r.tid, tbIcon(r.t.hidden ? 'u-hide' : 'u-show'), r.t.hidden ? 'Скрыт от игроков — показать' : 'Спрятать от игроков', r.t.hidden)}${ib('tcdown', r.tid, '<b class="tb-ct-sk">☠</b>', dn ? 'Повержен — вернуть в бой' : 'Отметить поверженным', dn)}${ib('tcping', r.tid, tbIcon('u-ping'), 'Показать всем: метка на токене')}${
            C.mode === 'init' && act && !r.delayed
              ? ib('tcdelay', r.tid, '⏸', 'Отложить ход: ход переходит дальше, этот участник вступит, когда захочет')
              : ''
          }${r.delayed ? ib('tcjoin', r.tid, '▶', 'Вступить сейчас: ходит перед текущим', true) : ''}${ib('tcdel', r.tid, '×', 'Убрать из боя')}${r.t ? `<span class="tb-cnds">${cnds(r.t)}</span>` : ''}</div>${
            !many && T.gurpsTok(r.t) ? `<div class="tb-ct-man">${(G$.ManPick ? G$.ManPick.html : () => '')('', r.tid, 'sm')}</div>` : ''
          }${
            full
              ? `<div class="tb-ct-f"><select data-tcside="${r.tid}" title="Сторона в бою" aria-label="Сторона">${SIDE_RU.map(([v, n]) => `<option value="${v}"${r.side === v ? ' selected' : ''}>${n}</option>`).join('')}</select>${
                  r.t.charId && sys && (TS.chars[r.t.charId] || {}).system === 'fom2'
                    ? `<select data-tcsk="${r.tid}">${sys.skills.map(s => `<option${(r.skill || 'Внимательность') === s.name ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`
                    : `<input type="number" class="tb-mod" data-tcmod="${r.tid}" value="${r.mod ?? ''}" placeholder="±" title="${r.t.charId ? 'Модификатор к броску инициативы (сверх числа с листа)' : 'Модификатор к броску инициативы; у статиста GURPS — его базовая скорость'}">`
                }</div>`
              : ''
          }${
            many
              ? `<details class="tb-gmem"><summary>Состав</summary><div>${r.mem.map(m => `<button type="button" class="btn ghost sm" data-tcpick="${m.tid}" title="Выбрать токен">${esc(m.t.name || 'Токен')}</button>`).join('')}</div></details>`
              : ''
          }</div><div class="tb-ct-v">${
            r.init == null || r.init === ''
              ? ib('tcroll', r.tid, icon('dice'), 'Бросок инициативы' + (many ? ' (один на группу)' : ''))
              : `<input type="number" data-tcinit="${r.tid}" value="${esc(initShow(r))}" step="any" title="${r.gk ? 'Базовая скорость' : 'Инициатива'}: впиши сам или очисти и брось кубиком" aria-label="Инициатива">`
          }</div></li>`;
        })
        .join('')}</ul>
      <div class="tb-ct-nav"><button type="button" class="x" data-tcprev="1" title="Вернуть ход предыдущему (PageUp)" aria-label="Ход назад">${icon('u-chevron-left')}</button><button type="button" class="btn sm" data-tcnext="1" title="${C.active ? 'Отметить ход сделанным и передать следующему (PageDown)' : 'Ход еще никому не передан: начать с первого в очереди (PageDown)'}">${
        !C.active ? 'Начать с первого' : C.mode === 'init' ? 'Следующий' : 'Завершить ход'
      }</button><button type="button" class="btn ghost sm" data-tcend="1" title="Закончить бой: очередь и раунды сбросятся">${icon('close')}Закончить бой</button></div>
      <details class="tb-menu tb-fold tb-ct-set" data-fold="ctset"${(TS.ui.fold || {}).ctset ? ' open' : ''}><summary>Настройки боя и общие броски</summary><div>
      <label class="f">Порядок<select data-tcmode="1"><option value="pass"${C.mode === 'pass' ? ' selected' : ''}>Передача хода</option><option value="init"${C.mode === 'init' ? ' selected' : ''}>По инициативе</option></select></label>
      <label class="chk small" title="Статисты с одним именем ходят вместе: одна строка и один бросок на всех"><input type="checkbox" data-ts="sharedInit"${TS.sc.sharedInit ? ' checked' : ''}><span>Общая инициатива одинаковым</span></label>
      <label class="chk small" title="В начале хода ходящий токен выбирается сам (свойства и атаки — справа)"><input type="checkbox" data-ts="selTurn"${TS.sc.selTurn !== false ? ' checked' : ''}><span>Выбирать ходящего</span></label>
      <label class="chk small" title="Цели (T) запоминаются у токена в конце его хода и возвращаются в его следующий ход"><input type="checkbox" data-ts="keepTgt"${TS.sc.keepTgt !== false ? ' checked' : ''}><span>Цели по ходам</span></label>
      ${
        G$.Sound && G$.Sound.sets
          ? `<label class="f sm" title="Обстановка из окна «Звук» включается, когда начинается бой">Музыка боя<select data-ts="cmus"><option value="">без музыки</option>${G$.Sound.sets()
              .map(s => `<option value="${esc(s.id)}"${TS.sc.cmus === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
              .join('')}</select></label>`
          : ''
      }
      <label class="chk small" title="Сторона и модификатор броска в каждой строке"><input type="checkbox" data-tinitfull="1"${full ? ' checked' : ''}><span>Сторона и модификатор в строках</span></label>
      <div class="row gap wrap"><button type="button" class="btn ghost sm" data-tgroup="1" title="Одна проверка сразу всем персонажам сцены">${icon('dice')}Групповой бросок</button><button type="button" class="btn ghost sm" data-txp="1" title="Выдать очки или опыт персонажам сцены и партии: сколько — впишешь сам">${icon('plus')}Выдать очки</button><button type="button" class="btn ghost sm" data-qol="cheat" title="Маневры, модификаторы и состояния системы на одном экране">${icon('shield')}Шпаргалка боя</button></div></div></details>`;
  }
  // расстановка обстановки в комнате-области
  // обставить область по типу комнаты или построить в ней дом (house-gen.js)
  const opt2 = (L, cur) => L.map(([k, n]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const furnHTML = () =>
    `<details class="tb-menu tb-fold" data-fold="furn"${(TS.ui.fold || {}).furn ? ' open' : ''}><summary>Обставить комнату или построить дом</summary><div>
      <div class="row gap wrap"><select data-tfurnk="1" aria-label="Тип комнаты">${opt2(
        Object.entries(HouseGen.TYPES).map(([k, v]) => [k, v[0]]),
        TS.furnK || 'hall'
      )}</select><select data-tfurns="1" aria-label="Стиль мебели">${opt2(
        T.props.FURN.map(k => [k, T.props.PM[k]]),
        TS.furnS || 'wood'
      )}</select><button type="button" class="btn sm" data-tfurn="1">Обставить</button></div>
      <div class="row gap wrap"><select data-thousek="1" aria-label="Здание">${opt2(
        Object.entries(HouseGen.HOUSES).map(([k, v]) => [k, v[0]]),
        TS.houseK || 'house'
      )}</select><select data-thousew="1" aria-label="Стены">${opt2(
        T.wallMats.MATS.map(m => [m[0], m[1]]),
        TS.houseW || 'wood'
      )}</select><button type="button" class="btn sm" data-thouse="1" title="Область станет домом: комнаты, стены, двери, полы и мебель по комнатам">Построить дом</button></div>
      <p class="small muted">Кровать — изголовьем к стене, стулья — вокруг стола, проходы у дверей свободны. Ctrl+Z — отменить.</p></div></details>`;
  // предмет обстановки: материал (меняет картинку), перевернуть, открывается ли, содержимое
  function propHTML(t) {
    const P = T.props.propOf(t.prop.id),
      M = T.props.PM;
    return HTM`<h3>${esc(t.name)}</h3>${layRow(layerOf(t, true))}
      <div class="grid2 small"><label class="f">Название<input data-tt="name" value="${esc(t.name)}"></label><label class="f">Материал<select data-tpmat="1">${(P
        ? P[3]
        : [t.prop.mat]
      )
        .map(m => `<option value="${m}"${t.prop.mat === m ? ' selected' : ''}>${esc(M[m] || T.props.RUB[m] || m)}</option>`)
        .join('')}</select></label></div>
      <div class="row gap wrap">${
        P && P[4].flip
          ? `<button type="button" class="btn ghost sm" data-tflip="1" title="Перевернутый — низкое укрытие вдоль него">${t.prop.flip ? 'Поставить' : 'Перевернуть'}</button>`
          : ''
      }<label class="chk" title="Щелчок по предмету открывает его содержимое: можно взять вещи (лут)"><input type="checkbox" data-tt="cont"${t.cont ? ' checked' : ''}><span>Открывается</span></label><label class="f sm" title="Рисунок предмета или схема для вида сверху">Вид<select data-tpview="1"><option value=""${t.prop.view ? '' : ' selected'}>как на сцене</option><option value="art"${t.prop.view === 'art' ? ' selected' : ''}>рисунок</option><option value="top"${t.prop.view === 'top' ? ' selected' : ''}>сверху</option></select></label><label class="chk" title="Если снять, предмет ставится точно туда, где его отпустили. Разово — Shift при перетаскивании"><input type="checkbox" data-tt="snapg"${t.free ? '' : ' checked'}><span>Привязка к сетке</span></label></div>
      ${t.cont ? contHTML(t) : ''}${topPick(t)}
      <p class="small muted">Повернуть — Ctrl+колесо над предметом.</p>
      <div class="row gap tb-tokbtn"><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать</button></div>`;
  }
  // вид сверху: картинки наборов городов (мебель, свет, декор) — набор по стилю предмета, можно сменить
  function topPick(t) {
    const p = t.prop;
    if ((p.view || TS.sc.propView || 'art') !== 'top') return '';
    const kits = [...new Set(kitTops().map(x => x.split('/')[2]))],
      kit = TS.ui.topKit && kits.includes(TS.ui.topKit) ? TS.ui.topKit : TableProps.KIT_OF[p.mat] || kits[0] || '',
      L = kitTops(kit);
    return `<details class="tb-fold tb-tops"${p.top ? '' : ' open'}><summary>Картинка сверху${p.top ? '' : ' (сейчас схема)'}</summary><div>
      <label class="f sm">Набор<select data-tptopkit="1">${kits.map(k => `<option${k === kit ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
      <div class="tb-topg"><button type="button" class="tb-topi${p.top ? '' : ' on'}" data-tptop="" title="Схема (без картинки)">схема</button>${L.map(
        s =>
          `<button type="button" class="tb-topi${p.top === s ? ' on' : ''}" data-tptop="${esc(s)}" title="${esc(s.split('/').slice(2).join(' / '))}"><img src="${esc(s)}" alt="" loading="lazy"></button>`
      ).join('')}</div></div></details>`;
  }
  // содержимое контейнера: вещи целиком и строки «название | кол-во | цена»
  function contHTML(t) {
    const I = t.items || [];
    return HTM`<div class="tb-cont"><h4>Внутри</h4>${
      I.length
        ? `<ul class="ti-l">${I.map((x, i) => `<li><span>${esc(x.it.name || 'Предмет')}${Number(x.it.qty) > 1 ? ' <small class="muted">×' + x.it.qty + '</small>' : ''}</span><button type="button" class="x" data-tcontx="${i}" title="Убрать из контейнера" aria-label="Убрать">×</button></li>`).join('')}</ul>`
        : ''
    }<label class="f small">Еще вещи: «название | кол-во | цена» по строке<textarea rows="3" data-tloot="1" placeholder="Зелье лечения | 2 | 50">${esc(
      (t.loot || []).map(x => [x.name, x.qty, x.price].join(' | ')).join('\n')
    )}</textarea></label><p class="small muted">Вещь персонажа кладется сюда из его панели: «Передать предмет» → этот контейнер.</p></div>`;
  }
  // вещь на полу
  function groundHTML(t) {
    const it = t.ground.it;
    return HTM`<h3>${esc(it.name || 'Предмет')}${Number(it.qty) > 1 ? ' ×' + it.qty : ''}</h3><p class="small muted">Лежит на полу. Щелчок по ней — поднять или убрать в контейнер рядом.</p>
      <div class="row gap tb-tokbtn"><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать</button></div>`;
  }
  function addPanel() {
    const B = TS.store.camp && typeof G$.Lore !== 'undefined' && G$.Lore.book(TS.store.camp),
      list = TS.roster.filter(c => !B || G$.Lore.inCamp(c, B)),
      K = T.multi.sceneKind(),
      D = TS.sc.mookDef || {},
      DEF = T.multi.DEF[K],
      ARM = T.multi.ARM[K],
      M = TS.mooks || [];
    return HTM`<h3>Добавить на сцену${B ? ' <small class="muted">персонажи кампании</small>' : ''}</h3>\
      <p class="small muted">Щелчок — в центр видимой части карты; можно перетащить на нужное место.</p><ul class="tb-chars">${
        list
          .map(
            c =>
              `<li><button type="button" draggable="true" data-taddc="${c.id}" title="Щелкни или перетащи на карту"><span class="ava">${esc(
                (c.name || '?')
                  .split(/\s+/)
                  .map(w => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()
              )}</span>${G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(c) : ''}${esc(c.name || 'Без имени')}</button></li>`
          )
          .join('') || '<li class="muted">Нет персонажей</li>'
      }\
      </ul>\
      <div class="row gap tb-addn"><button type="button" class="btn ghost sm" data-taddn="1" title="Добавить статистов: сколько — в поле справа">${icon('plus')}Статист</button>\
      <label class="tb-n" title="Сколько статистов добавить за раз">×<input type="number" min="1" max="50" data-taddnn="1" value="${esc(String(TS.addN || 1))}" aria-label="Сколько статистов"></label>\
      <button type="button" class="btn ghost sm" data-taddp="1" title="Токен партии с общим инвентарем кампании">${icon('u-party-stash')}Партия</button><button type="button" class="btn ghost sm" data-tfoe="1" title="Конструктор врагов GURPS и АвПП">${icon('shield')}Враг</button></div>\n      <details class="tb-menu tb-fold" data-fold="props"${(TS.ui.fold || {}).props ? ' open' : ''}><summary>Обстановка</summary><div class="tb-props">${T.props.PROPS.map(p => `<button type="button" class="btn ghost sm" data-tpropadd="${p[0]}" title="Поставить на слой карты">${esc(p[1])}</button>`).join('')}</div></details>\
      <details class="tb-menu"><summary>Новые статисты этой сцены</summary><div class="grid2 small">\
      <label class="f">Имя<input data-tmd="name" value="${esc(D.name || '')}" placeholder="Статист"></label>\
      <label class="f">${hpName()}<input type="number" min="1" data-tmd="hp" value="${esc(String(D.hp ?? ''))}" placeholder="3"></label>\
      <label class="f" title="Записывается статисту в поле «${DEF[1]}»">${DEF[1]}<input type="number" data-tmd="def" value="${esc(String(D.def ?? ''))}" placeholder="нет"></label>${
        ARM
          ? `<label class="f">${ARM[1]}<input type="number" min="0" data-tmd="dr" value="${esc(String(D.dr ?? ''))}" placeholder="0"></label>`
          : ''
      }</div></details>${
        M.length
          ? HTM`<h4>Заготовки статистов</h4><ul class="tb-chars tb-mooks">${M.map(
              m =>
                HTM`<li><button type="button" draggable="true" data-tmook="${m.id}" title="Добавить (сколько — поле «×» выше) или перетащить на карту">${esc(m.name)}${
                  m.tok.hp ? ` <small class="muted">хиты ${m.tok.hp.max}</small>` : ''
                }</button><button type="button" class="x" data-tmookx="${m.id}" title="Удалить заготовку" aria-label="Удалить заготовку">×</button></li>`
            ).join('')}</ul>`
          : ''
      }`;
  }
  // активные сюжетные нити кампании поверх стола (по мотивам трекера Forien's Quest Log): цели отмечаются прямо здесь
  // этажи (по мотивам Levels): сцены одной кампании с одинаковым «зданием» — этажи; переход кнопками, токен переносится на те же координаты
  const floors = () =>
    TS.sc.stack
      ? TS.store.scenes
          .filter(s => s.stack === TS.sc.stack && (s.camp || '') === (TS.sc.camp || ''))
          .sort((a, b) => (Number(a.floor) || 0) - (Number(b.floor) || 0))
      : [];
  const floorNext = d => {
    const F = floors(),
      i = F.indexOf(TS.sc);
    return F[i + d] || null;
  };
  function goScene(s) {
    enterScene(s);
    save();
    panel();
    needThen();
    floorBar();
    fit();
    T.syncSun();
  }
  function floorBar() {
    const el = $('.tb-fl', TS.root);
    if (!el) return;
    const F = floors();
    el.innerHTML =
      F.length > 1
        ? HTM`<button type="button" class="tb-ib" data-tflgo="1" title="Этаж выше"${floorNext(1) ? '' : ' disabled'}>▲</button>\
          <span class="small" title="${esc(TS.sc.stack)}">этаж ${Number(TS.sc.floor) || 0}</span><button type="button" class="tb-ib" data-tflgo="-1" title="Этаж \
          ниже"${floorNext(-1) ? '' : ' disabled'}>▼</button>\
          <label class="chk small" title="Показывать бледными токены этажа ниже"><input type="checkbox" data-tbelow="1"${ui.below ? ' checked' : ''}>\
          <span>ниже</span></label>`
        : '';
  }
  // передача предмета между персонажами на сцене (по мотивам обмена в Item Piles)
  // (сумка, «достать n штук», выдача в другую систему — inv-move.js)
  function giveHTML(t, ch) {
    const bag = bagOf(ch),
      others = TS.sc.tokens.filter(q => q !== t && q.charId && chars[q.charId] && q.charId !== t.charId),
      conts = T.items.near(t);
    if (!bag.length) return '';
    return HTM`<details class="tb-menu"><summary>Передать предмет</summary><div><label class="f">Что<select data-tgvi="1" aria-label="Что передать">${bag
      .map((x, i) => `<option value="${i}">${esc(x.name || 'Предмет')}${Number(x.qty) > 1 ? ' ×' + x.qty : ''}</option>`)
      .join('')}\
      </select></label>\
      <div class="row gap"><label class="f">Сколько<input type="number" min="1" value="1" data-tgvn="1" style="width:5rem" title="Сколько"></label>\
      <label class="f">Кому<select data-tgvw="1" aria-label="Кому передать">${others
        .map(q => `<option value="${q.charId}">${esc(q.name || chars[q.charId].name)}</option>`)
        .join(
          ''
        )}<option value="@floor">на пол рядом</option>${conts.map(q => `<option value="@c:${esc(q.id)}">в «${esc(q.name || 'контейнер')}»</option>`).join('')}</select></label>\
      <button type="button" class="btn ghost sm" data-tgive="1">Передать</button></div></div></details>`;
  }
  async function give(t) {
    const ch = chars[t.charId],
      to = chars[(tField('[data-tgvw]') || {}).value],
      bag = bagOf(ch),
      i = Number((tField('[data-tgvi]') || {}).value),
      it = bag[i];
    if (!to || !it) return;
    const n = Number((tField('[data-tgvn]') || {}).value) || 1,
      snap = clone({ data: ch.data, items: ch.items }),
      copy = takeOut(bag, i, n);
    if (!(await putTo(to, copy, ch.system))) {
      ch.data = snap.data;
      if (snap.items !== undefined) ch.items = snap.items;
      return toast('Предмет из другой системы: добавь его на листе вручную', 'bad');
    }
    await Chars.save(ch);
    await Chars.save(to);
    panel();
    toast(`${ch.name} → ${to.name}: ${it.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
  }
  // партия кампании (party.js): состав и общий инвентарь, одни и те же на всех сценах кампании
  const partyOf = () => Party.of(TS.store.camp || ''),
    stashOf = () => partyOf().stash,
    onScene = () => [...new Set(TS.sc.tokens.filter(q => q.charId && chars[q.charId]).map(q => chars[q.charId]))];
  // состав партии: кто в ней, убрать; добавить персонажа со сцены
  function membersHTML() {
    const M = partyOf().members,
      add = onScene().filter(c => !M.includes(c.id));
    return HTM`<h4>${icon('u-party-overview')}Состав <small class="muted">${M.length}</small></h4>${
      M.length
        ? HTM`<ul class="tb-loot">${M.map(
            id =>
              HTM`<li><span>${G$.GURPS4 && G$.GURPS4.avClassIco ? G$.GURPS4.avClassIco(chars[id]) : ''}${esc((chars[id] && chars[id].name) || 'Персонаж не на этой сцене')}</span>\
                <button type="button" class="btn ghost sm" data-tpmdel="${esc(id)}" title="Убрать из партии">Убрать</button></li>`
          ).join('')}</ul>`
        : '<p class="muted small">В партии пока никого. Игроки добавляют персонажей на экране «Сетевая игра», ведущий — здесь.</p>'
    }${
      add.length
        ? HTM`<div class="row gap"><select data-tpmw="1" style="flex:1">${add
            .map(c => `<option value="${esc(c.id)}">${esc(c.name || 'Без имени')}</option>`)
            .join('')}</select><button type="button" class="btn ghost sm" data-tpmadd="1">В партию</button></div>`
        : ''
    }`;
  }
  async function partyMember(id, on) {
    const M = partyOf().members;
    if (!id) return;
    if (on && !M.includes(id)) M.push(id);
    if (!on && M.includes(id)) M.splice(M.indexOf(id), 1);
    await Party.save();
    panel();
  }
  // сводка партии: у каждого — ЕЖ, ЕУ, ход, базовый груз и свой груз; на всех — грузоподъемность (сумма БГ по уровням
  // нагрузки Basic Set, с. 17: ×1, ×2, ×3, ×6, ×10), вес общего инвентаря и скорость партии (по самому медленному)
  function partySumHTML() {
    const M = partyOf()
      .members.map(id => chars[id])
      .filter(Boolean);
    if (!M.length) return '';
    const G = G$.GURPS4,
      lb = w => (G && G.lbs ? G.lbs(w) || 0 : Number(w) || 0),
      R = M.map(ch => {
        if (!G || !/gurps|avpp/.test(ch.system || '') || !ch.data) return { ch };
        try {
          const K = G.calc(ch.data),
            D = ch.data;
          return { ch, K, hp: [K.hp - (D.hpLost || 0), K.hp], fp: [K.fp - (D.fpLost || 0), K.fp] };
        } catch (e) {
          return { ch };
        }
      }),
      GR = R.filter(r => r.K),
      bl = GR.reduce((s, r) => s + (Number(r.K.bl) || 0), 0),
      own = GR.reduce((s, r) => s + (Number(r.K.wt) || 0), 0),
      stash = stashOf()
        .filter(e => !e.sys || /gurps|avpp/.test(e.sys))
        .reduce((s, e) => s + lb(e.it.weight) * qtyOf(e.it), 0),
      slow = GR.length ? Math.min(...GR.map(r => Number(r.K.move) || 0)) : null,
      f = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU'),
      LV = [
        ['без нагрузки', 1],
        ['легкая', 2],
        ['средняя', 3],
        ['тяжелая', 6],
        ['сверхтяжелая', 10],
      ];
    const rows = R.map(
      r =>
        `<tr><td>${esc(r.ch.name || 'Без имени')}</td>${
          r.K
            ? `<td>${r.hp[0]}/${r.hp[1]}</td><td>${r.fp[0]}/${r.fp[1]}</td><td>${r.K.move}</td><td>${f(r.K.bl)}</td><td>${f(r.K.wt || 0)}</td>`
            : '<td colspan="5" class="muted">другая система</td>'
        }</tr>`
    ).join('');
    return `<h4>${icon('u-party-overview')}Сводка</h4><table class="tb-psum small"><thead><tr><th>Персонаж</th><th title="Единицы жизни">ЕЖ</th><th title="Единицы усталости">ЕУ</th><th title="Ход с учетом нагрузки">Ход</th><th title="Базовый груз, фунты">БГ</th><th title="Несет сам, фунты">Груз</th></tr></thead><tbody>${rows}</tbody></table>${
      GR.length
        ? `<p class="small">Скорость партии: <b>${slow}</b> (самый медленный). Общий БГ: <b>${f(bl)}</b> фнт.; несут сами: ${f(own)} фнт.; в общем инвентаре: <b>${f(stash)}</b> фнт.</p><p class="small muted">Сколько партия унесет вместе (сумма БГ): ${LV.map(([n, k]) => `${n} — до ${f(bl * k)}`).join('; ')} фнт.</p>`
        : ''
    }`;
  }
  function partyHTML(t) {
    const L = stashOf(),
      P = onScene(),
      who = P.map(c => `<option value="${c.id}"${TS.partyWho === c.id ? ' selected' : ''}>${esc(c.name || 'Без имени')}</option>`).join(''),
      me = P.find(c => c.id === TS.partyWho) || P[0],
      bag = me ? bagOf(me) : [];
    return HTM`<h3>${esc(t.name)}</h3><p class="muted">Партия${TS.store.camp ? ' этой кампании' : ''}: состав и общий инвентарь на всех сценах. Игроки в сетевой игре тоже их видят.</p>\
      <label class="f">Имя<input data-tt="name" value="${esc(t.name)}"></label>\
      ${membersHTML()}${partySumHTML()}\
      <h4>${icon('u-party-stash')}В общем инвентаре <small class="muted">${L.length}</small></h4>${
        L.length
          ? HTM`<ul class="tb-loot">${L.map(
              (e, i) =>
                HTM`<li><span>${esc(e.it.name || 'Предмет')} <small class="muted">×${qtyOf(e.it)}${e.by ? ' · положил ' + esc(e.by) : ''}</small></span>\
                  <span class="row"><button type="button" class="btn ghost sm" data-tpc="sell|${i}" title="Продать по цене из данных (доля цены — в настройках казны): деньги идут в казну">Продать</button><button type="button" class="btn ghost sm" data-tptake="${i}" title="Отдать выбранному ниже персонажу">Взять</button></span></li>`
            ).join('')}</ul>`
          : '<p class="muted small">Пока пусто.</p>'
      }\
      ${
        P.length
          ? HTM`<div class="grid2 small"><label class="f">Персонаж<select data-tpwho="1">${who}</select></label>\
            <label class="f">Сколько<input type="number" min="1" value="${esc(String(TS.partyN || 1))}" data-tpn="1"></label></div>${
              bag.length
                ? HTM`<div class="row gap"><select data-tpi="1" style="flex:1">${bag
                    .map(
                      (x, i) =>
                        `<option value="${i}"${String(TS.partyItem) === String(i) ? ' selected' : ''}>${esc(x.name || 'Предмет')}${qtyOf(x) > 1 ? ' ×' + qtyOf(x) : ''}</option>`
                    )
                    .join('')}</select><button type="button" class="btn ghost sm" data-tpput="1">Положить</button></div>`
                : `<p class="muted small">У ${esc(me.name || 'персонажа')} нечего положить.</p>`
            }`
          : '<p class="muted small">Поставь на сцену токены персонажей, чтобы класть и брать.</p>'
      }\
      ${G$.PartyMoney ? G$.PartyMoney.html() : ''}${G$.TravelSupply ? G$.TravelSupply.html() : ''}\
      ${T.travel.html(t)}\
      <div class="row gap"><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать токен</button></div>\
      <p class="muted small">Убрать токен можно спокойно: инвентарь останется у кампании.</p>`;
  }
  // опыт за противника (D&D: класс опасности, PF2e: уровень существа): по таблице бюджета встречи, нужен для «Опыт за побежденных» в «После боя»
  function xpField(t, ch) {
    const R = !ch && ENC[TS.sc.csys];
    if (!R) return '';
    return HTM`<label class="f" title="${esc(R.src)}. Нужно для строки «Опыт за побежденных» после боя">${R.unitRu} (опыт за него)<select data-tt="xpv"><option value="">нет</option>${R.opts
      .map(
        o =>
          `<option value="${esc(o)}"${String(t.xpv ?? '') === o ? ' selected' : ''}>${esc(o)}${R.xp(o, 0) != null && R.unit === 'cr' ? ' · ' + R.xp(o, 0) + ' опыта' : ''}</option>`
      )
      .join('')}</select></label>`;
  }
  // положить: предмет уходит от персонажа в общий инвентарь
  async function partyPut() {
    const ch = chars[(tField('[data-tpwho]') || {}).value],
      i = Number((tField('[data-tpi]') || {}).value),
      bag = ch && bagOf(ch);
    if (!bag || !bag[i]) return;
    const copy = takeOut(bag, i, (tField('[data-tpn]') || {}).value);
    stashPut(stashOf(), copy, ch.system, ch.name);
    // сначала пишется партия, потом персонаж: при сбое между ними вещь не пропадет
    await Party.save();
    await Chars.save(ch);
    TS.partyItem = null; // список вещей персонажа сдвинулся
    panel();
    toast(`${ch.name} → общий инвентарь: ${copy.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
  }
  // взять: предмет из общего инвентаря уходит персонажу (той же системы — целиком, иначе по названию, количеству и цене)
  // запись, которую сейчас берут: повторный щелчок до конца записи персонажа не выдает вещь второй раз
  const taking = new Set();
  async function partyTake(k) {
    const L = stashOf(),
      e = L[k],
      ch = chars[(tField('[data-tpwho]') || {}).value];
    if (!e || taking.has(e)) return;
    if (!ch) return toast('Выбери персонажа: он должен стоять на сцене', 'bad');
    taking.add(e);
    try {
      await takeTo(L, e, ch);
    } finally {
      taking.delete(e);
    }
  }
  async function takeTo(L, e, ch) {
    const n = Math.max(1, Math.min(qtyOf(e.it), Number((tField('[data-tpn]') || {}).value) || 1)),
      snap = clone({ data: ch.data, items: ch.items }); // у Fate предметы в ch.items, у остальных — в ch.data
    if (!(await putTo(ch, { ...e.it, qty: n }, e.sys))) return toast('Предмет из другой системы: добавь его на листе вручную', 'bad');
    // из общего инвентаря — только когда персонаж записан: при сбое лист откатывается, вещь остается в общем
    try {
      await Chars.save(ch);
    } catch (err) {
      console.error(err);
      ch.data = snap.data;
      if (snap.items === undefined) delete ch.items;
      else ch.items = snap.items;
      return toast('Персонаж не записан: предмет остался в общем инвентаре', 'bad');
    }
    // список мог поменяться, пока шла запись: ищем ту же запись, а не номер
    const at = L.indexOf(e);
    if (at >= 0) {
      if (n >= qtyOf(e.it)) L.splice(at, 1);
      else e.it.qty = qtyOf(e.it) - n;
    }
    await Party.save();
    panel();
    toast(`Общий инвентарь → ${ch.name}: ${e.it.name || 'предмет'}${n > 1 ? ' ×' + n : ''}`);
    if (G$.CampLog)
      G$.CampLog.add('loot', `${ch.name}: ${e.it.name || 'предмет'}${n > 1 ? ' ×' + n : ''} из общего инвентаря`, {
        who: ch.name,
        item: e.it.name,
      });
  }
  // раздача опыта (по мотивам Monk's TokenBar): GURPS и АвПП — очки персонажа в журнал выдач, D&D — опыт на листе, остальные — счетчик опыта
  // сколько — вписывает ведущий (поле пустое, если число не пришло из «После боя»); кому — персонажи сцены и партии кампании:
  // один, выбранные или все; до записи — подтверждение «кому и сколько» (pts-grant.js)
  function xpDialog(anchor, preset = {}) {
    const scene = onScene(),
      P = [
        ...new Set([
          ...scene,
          ...partyOf()
            .members.map(id => chars[id])
            .filter(Boolean),
        ]),
      ];
    if (!P.length) return toast('На сцене и в партии нет персонажей', 'bad');
    const on = new Set((preset.ids || scene.map(c => c.id)).filter(id => P.some(c => c.id === id)));
    if (!on.size) P.forEach(c => on.add(c.id));
    const cur = c => {
        const K = PtsGrant.kindOf(c);
        return K.have + ' ' + (K.k === 'pts' ? 'очков персонажа' : 'опыта');
      },
      box = Pop.open(
        anchor,
        HTM`<div class="row gap"><label class="f">Сколько<input type="number" step="1" id="xpN" value="${Number(preset.n) || ''}" placeholder="впиши число" style="width:7rem"></label>          <label class="f" style="flex:1">За что<input id="xpWhy" value="${esc(preset.why ? 'Опыт ' + preset.why : 'Заработано')}" maxlength="80"></label></div>          <label class="chk small"><input type="checkbox" id="xpSplit"${preset.split ? ' checked' : ''}><span>поделить поровну (иначе каждому столько)</span></label>          <p class="small muted">Кому: <button type="button" class="btn ghost sm" data-xpall="1">всем</button> <button type="button" class="btn ghost sm" data-xpall="0">никому</button> · отмечено <b id="xpCnt">${on.size}</b> из ${P.length}</p>          <table class="g-sk">${P.map(
          c =>
            HTM`<tr><td><label class="chk small"><input type="checkbox" data-xpc="${c.id}"${on.has(c.id) ? ' checked' : ''}><span>${esc(c.name || 'Без имени')}</span></label></td><td class="muted">${cur(c)}${scene.includes(c) ? '' : ' · не на сцене'}</td></tr>`
        ).join(
          ''
        )}</table>          <div class="row gap pop-act"><button type="button" class="btn" id="xpGo">Выдать…</button><span class="small muted">перед записью спросит, кому и сколько</span></div>`,
        { title: 'Выдать очки и опыт', id: 'xp' }
      );
    if (!box) return;
    const cnt = () => (box.querySelector('#xpCnt').textContent = box.querySelectorAll('[data-xpc]:checked').length);
    box.addEventListener('change', cnt);
    box.addEventListener('click', e => {
      const a = e.target.closest('[data-xpall]');
      if (!a) return;
      box.querySelectorAll('[data-xpc]').forEach(x => (x.checked = a.dataset.xpall === '1'));
      cnt();
    });
    const go = async () => {
      const list = [...box.querySelectorAll('[data-xpc]:checked')].map(x => chars[x.dataset.xpc]).filter(Boolean),
        total = PtsGrant.num(box.querySelector('#xpN').value);
      if (!total) return toast('Впиши, сколько выдать (не ноль)', 'bad');
      if (!list.length) return toast('Отметь, кому выдать', 'bad');
      const n = PtsGrant.each(total, list.length, box.querySelector('#xpSplit').checked);
      if (!n) return toast(`Поровну на ${list.length} не выходит и по 1`, 'bad');
      const why = box.querySelector('#xpWhy').value.trim() || 'Заработано';
      if (!(await PtsGrant.give(list, n, why))) return;
      Pop.close();
      toast(`Выдано: по ${n > 0 ? '+' : ''}${n} — ${list.length} персонажам`);
    };
    box.querySelector('#xpGo').onclick = go;
    box.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault();
        go();
      }
    });
  }
  // ауры токена (по мотивам модуля Token Auras): до двух кругов или квадратов вокруг токена; радиус — от края токена, в единицах сцены
  function auraHTML(t) {
    const A = t.auras || [],
      row = (a, i) =>
        HTM`<div class="tb-aura"><b>Аура ${i + 1}</b><div class="grid2 small">\
          <label class="f">Радиус, ${esc(TS.sc.grid.unitName || '')}<input type="number" min="0" step="0.5" data-tau="${i}|r" value="${a.r ?? ''}" placeholder="нет"></label>\
          <label class="f">Цвет<input type="color" data-tau="${i}|color" value="${a.color || '#3fbfd9'}"></label>\
          <label class="f">Прозрачность<input type="range" min="0.05" max="0.8" step="0.05" data-tau="${i}|op" value="${a.op ?? 0.25}"></label>\
          <label class="f">Видна<select data-tau="${i}|who"><option value="">всем</option><option value="gm"${a.who === 'gm' ? ' selected' : ''}>только ведущему</option></select></label></div>\
          <label class="chk small"><input type="checkbox" data-tau="${i}|sq"${a.sq ? ' checked' : ''}><span>Квадратом (по клеткам)</span></label></div>`;
    return HTM`<details class="tb-menu tb-fold" data-fold="aura"${A.some(a => a.r) || (TS.ui.fold || {}).aura ? ' open' : ''}><summary>Ауры</summary><div>${[0, 1].map(i => row(A[i] || {}, i)).join('')}\
      <p class="muted small">Например, радиус заклинания, зона страха или свет факела для глаз ведущего.</p></div></details>`;
  }
  // хиты токена: статисту — число в его хитах, персонажу — урон через движок системы (лечение — на листе)
  // n > 0 — лечение (у персонажа — через тот же расчет урона с обратным знаком; FoM2 лечится на листе). quiet — без сообщения
  // последствия раны GURPS (пороги ЕЖ, ярость берсерка, сознание, смерть) — в чат
  const woundLog = (t, lines) => {
    if (lines && lines.length && G$.Chat)
      G$.Chat.add({
        kind: 'sys',
        who: t.name || 'Токен',
        text: lines.join(String.fromCharCode(10)),
        vis: t.charId && !t.hidden ? 'open' : 'gm',
      });
  };
  const gurpsScene = () => gurpsy(TS.sc.csys);
  // Единый путь урона (как документ и хуки Foundry): preDamage (можно поправить или отменить) → травма персонажу или
  // статисту → последствия (GURPS и АвПП: шок, пороги ЕЖ, сознание, смерть) → «повержен» → число над токеном → damage.
  // inj — уже посчитанная травма (после СП и множителей). o: { track: 'fp', crit, noShock, acted, noSave, quiet, gurps, shockX }
  // shockX = 2 — шок вдвое (дробящий в пах мужчине, Basic Set, с. 399)
  function injure(t, inj, o = {}) {
    const A = actorOf(t),
      ev = { t, inj: Math.max(0, Math.round(Number(inj) || 0)), o };
    if (!ev.inj || bus.emit('preDamage', ev) === false || !ev.inj) return [];
    inj = ev.inj;
    if (TS.netp && t._pv) return netAsk(t, -inj);
    let lines = [];
    if (A.ch) {
      const E = engOf(t),
        S = G$.Sys.now(A.ch.system);
      if (!E || !E.hurt) return [];
      const r = E.hurt(S, A.ch.data, inj, o.track || (o.crit ? { crit: o.crit } : undefined));
      if (Array.isArray(r)) lines = r;
      else if (r === 'dead') lines.push('Мгновенная смерть: остаток урона после 0 хитов не меньше максимума хитов (SRD 5.2).');
      if (A.gurps && o.track !== 'fp' && !o.noShock && G$.GURPS4)
        G$.GURPS4.shock(A.ch.data, inj, (A.hp() || {}).max || 10, A.ch.data.traits, !!o.acted, o.shockX);
      if (!o.noSave) Chars.save(A.ch);
    } else if (t.hp && t.hp.max) {
      const hb = Number(t.hp.v) || 0;
      // GURPS и АвПП: ЕЖ статиста уходят ниже нуля (пороги −1×ЕЖ … −5×ЕЖ, Basic Set, с. 419)
      // атака или взрыв по правилам GURPS (o.gurps) — тоже, даже если у сцены система не задана
      const gu = A.gurps || gurpsScene() || !!o.gurps;
      t.hp.v = gu ? Math.max(-10 * t.hp.max, hb - inj) : Math.max(0, hb - inj);
      if (gu && G$.GURPS4) {
        if (!o.noShock) G$.GURPS4.shock(t, inj, t.hp.max, [], !!o.acted, o.shockX);
        lines = G$.GURPS4.hpEffects(t, { hp: { cur: t.hp.v, max: t.hp.max }, before: hb, ht: Number(t.ht) || 10 });
      }
    } else return [];
    T.multi.autoDown();
    if (G$.TableFloat) G$.TableFloat.float(t, '−' + inj, '#ff6b6b');
    bus.emit('damage', { t, inj, lines, o });
    if (!o.noSave) {
      save();
      push();
      panel();
      draw();
    }
    return lines;
  }
  // Игрок по сети, чужой токен без данных (аудит 5, п. 2: у врага игрок видит только арт): хитов и СП цели у игрока нет —
  // урон или лечение уходит ведущему просьбой с числом, посчитанным здесь; ведущий решает сам (net.js applyPatch, est)
  function netAsk(t, n) {
    n = Math.round(Number(n) || 0);
    if (!n || !TS.sc || !Net.has('patch')) return [];
    Net.send('patch', { sid: TS.sc.id, tokenId: t.id, hp: n, f: { est: 1 }, log: TS.lastAtk || '' });
    if (G$.TableFloat) G$.TableFloat.float(t, (n < 0 ? '−' : '+') + Math.abs(n), n < 0 ? '#ff6b6b' : '#5fe39a');
    return [`${t.name || 'Цель'}: ${n < 0 ? 'урон ' + -n : 'лечение ' + n} — решает ведущий`];
  }
  // o — дополнительные условия урона для injure (например, shockX)
  function hpTok(t, n, quiet, o) {
    if (TS.netp && t._pv) {
      const L = netAsk(t, n);
      return quiet || !L.length ? null : toast(L[0]);
    }
    const ch = t.charId && chars[t.charId];
    // урон — единым путем; у сетевого игрока свой персонаж правится в полном листе (ниже)
    if (n < 0 && !(TS.netp && ch && t.charId === TS.netChar)) {
      const E0 = ch && engOf(t);
      if (ch ? E0 && E0.hurt : t.hp && t.hp.max) {
        woundLog(t, injure(t, -n, o));
        if (quiet) return null;
        const hp = actorOf(t).hp();
        return toast(`${actorOf(t).name}: урон ${-n}${hp ? `, ${hp.cur} из ${hp.max}` : ''}`);
      }
    }
    if (!ch && t.hp && t.hp.max) {
      const before = Number(t.hp.v) || 0;
      // GURPS: у статиста ЕЖ уходят ниже нуля (пороги −1×ЕЖ … −5×ЕЖ, Basic Set, с. 419)
      t.hp.v = Math.max(gurpsScene() ? -10 * t.hp.max : 0, Math.min(t.hp.max, before + n));
      if (gurpsScene() && G$.GURPS4 && G$.GURPS4.hpEffects)
        woundLog(t, G$.GURPS4.hpEffects(t, { hp: { cur: t.hp.v, max: t.hp.max }, before, ht: Number(t.ht) || 10, roll: n < 0 }));
      T.multi.autoDown();
      if (n > 0 && G$.TableFloat) G$.TableFloat.float(t, '+' + n, '#5fe39a');
      save();
      panel();
      draw();
      return quiet ? null : toast(`${t.name}: ${n > 0 ? 'лечение ' + n + ', ' : ''}${t.hp.v} из ${t.hp.max}`);
    }
    const E = ch && engOf(t);
    // игрок: свой персонаж — правка в полный лист (у стола урезанная копия, ее запись отбрасывается); дальше лист
    // уходит ведущему обычной синхронизацией персонажа
    if (TS.netp && ch && t.charId === TS.netChar && E && E.hurt && (n < 0 || !E.fate)) {
      api.charLoad(t.charId).then(full => {
        if (!full || !full.data) return;
        woundLog(t, E.hurt(G$.Sys.now(full.system), full.data, -n));
        E.hurt(G$.Sys.now(ch.system), ch.data, -n);
        Chars.save(full);
        panel();
        draw();
      });
      return quiet ? null : toast(`${ch.name}: ${n < 0 ? 'урон ' + -n : 'лечение ' + n}`);
    }
    if (ch && E && E.hurt && (n < 0 || !E.fate)) {
      const res = E.hurt(G$.Sys.now(ch.system), ch.data, -n);
      if (Array.isArray(res)) woundLog(t, res);
      T.multi.autoDown();
      Chars.save(ch);
      save();
      push();
      panel();
      draw();
      return quiet ? null : toast(`${ch.name}: ${n < 0 ? 'урон ' + -n : 'лечение ' + n}`);
    }
    if (quiet) return null;
    if (!ch) return toast(`У «${t.name || 'токена'}» не заданы хиты: задай их в панели токена`, 'bad');
    return toast('Стресс FoM2 снимается на листе', 'bad');
  }
  // командная строка стола (по мотивам чат-команд GURPS Game Aid): /r 2d6+3 — бросок, /hp −5 — хиты выбранного
  // статиста или урон персонажу, /fp −2 — ЕУ персонажа GURPS, /status Шок — поставить или снять состояние,
  // /mook Орк 12 — новый статист с хитами
  const HELP = 'Команды: /r 2d6+3, /hp -5, /fp -2, /status Шок, /mook Орк 12';
  function command(txt) {
    const m = /^\/(\w+)\s*(.*)$/.exec(txt.trim());
    if (!m) return toast(HELP, 'bad');
    if (m[1] === 'help' || m[1] === '?') return toast(HELP);
    if (m[1] === 'fp') {
      const n = Number(m[2].replace('−', '-')),
        ch = TS.sel && TS.sel.charId && chars[TS.sel.charId];
      if (!ch || !n) return toast('Выбери токен персонажа GURPS и укажи число: /fp -2', 'bad');
      if (Conds.eng(ch.system) !== 'gurps4') return toast('ЕУ есть только у персонажей GURPS', 'bad');
      ch.data.fpLost = Math.max(0, (Number(ch.data.fpLost) || 0) - n);
      Chars.save(ch);
      push();
      panel();
      draw();
      return toast(`${ch.name}: ЕУ ${n > 0 ? '+' + n : n}`);
    }
    if (m[1] === 'status' || m[1] === 'st') {
      if (!TS.sel) return toast('Сначала выбери токен', 'bad');
      const ch = TS.sel.charId && chars[TS.sel.charId],
        eng = Conds.eng(ch ? ch.system : TS.sc.csys),
        h = ch ? ch.data : TS.sel,
        [, q, lvl] = /^(.*?)\s*(\d+)?$/.exec(m[2].trim()),
        L = Conds.list(eng),
        s = q.toLowerCase();
      if (!s) return toast('Состояния: ' + L.map(x => x.name).join(', '));
      const d = L.find(x => x.name.toLowerCase() === s || x.id === s) || L.find(x => x.name.toLowerCase().startsWith(s));
      if (!d) return toast(`Нет состояния «${q}». Список: /status без названия`, 'bad');
      let msg;
      if (lvl) {
        const c = Conds.add(eng, h, d.id);
        if (d.max) c.n = Math.max(1, Math.min(d.max, Number(lvl)));
        msg = `${d.name}${d.max ? ' ' + c.n : ''}: поставлено`;
      } else if (Conds.has(h, d.id)) {
        Conds.remove(h, d.id);
        msg = `${d.name}: снято`;
      } else {
        Conds.add(eng, h, d.id);
        msg = `${d.name}: поставлено`;
      }
      if (ch) Chars.save(ch);
      save();
      panel();
      draw();
      return toast(`${(ch && ch.name) || TS.sel.name || 'Токен'} — ${msg}`);
    }
    if (m[1] === 'mook') {
      const [, name, hp] = /^(.*?)\s*(\d+)?$/.exec(m[2].trim()),
        n = Number(hp) || 0,
        // имя совпало с заготовкой (конструктор врагов, «Сохранить заготовкой»): защиты, СП, теги и стойкость берутся из нее, хиты можно задать
        tpl = T.multi && T.multi.findMook ? T.multi.findMook(name) : null;
      if (tpl) {
        const made = T.multi.addMooks(1, null, tpl);
        if (n && made && made[0]) made[0].hp = { v: n, max: n };
        save();
        return toast(`Добавлен статист «${tpl.name}» из заготовки${n ? `, хиты ${n}` : ''}`);
      }
      // защита и СП новых статистов сцены («Новые статисты этой сцены») подставляются сами: уклонение/КД и СП/броня по системе сцены
      const dflt = {};
      try {
        const b = T.multi.mookBase();
        for (const k of ['def', 'ac', 'fdef', 'dr', 'farm']) if (b[k] !== undefined) dflt[k] = b[k];
      } catch (e) {
        /* без значений сцены — как раньше */
      }
      addToken({ name: name || 'Статист', ...dflt, ...(n ? { hp: { v: n, max: n } } : {}) });
      return toast(`Добавлен статист «${name || 'Статист'}»${n ? `, хиты ${n}` : ''}`);
    }
    if (m[1] === 'r' || m[1] === 'roll') {
      try {
        const r = rollExpr(m[2]);
        return toast(`${m[2]} = ${r.total}`);
      } catch (e) {
        return toast('Не понял выражение: ' + m[2], 'bad');
      }
    }
    if (m[1] === 'hp') {
      const n = Number(m[2].replace('−', '-'));
      if (!TS.sel || !n) return toast('Выбери токен и укажи число: /hp -5', 'bad');
      return hpTok(TS.sel, n);
    }
    toast(HELP, 'bad');
  }
  // часы прогресса кампании (раздел хроники «Оракул и часы»): закрасить долю прямо со стола, показать игрокам
  function clocksHTML() {
    const C = G$.Chron && TS.store.camp ? G$.Chron.clocks(TS.store.camp) : [];
    if (!C.length) return '';
    return HTM`<section class="tb-box"><details class="tb-menu"${ui.clocks ? ' open' : ''} data-tckopen="1"><summary>${icon('u-progress-clock')}Часы прогресса (${C.length})</summary>      <div class="tb-cks">${C.map(
      c =>
        HTM`<div class="tb-ck">${G$.Chron.clockSVG(c, 40)}<span><b>${esc(c.name)}</b><small class="muted">${c.fill || 0} из ${c.seg}</small></span>            <span class="row"><button type="button" class="x" data-tck="${esc(c.id)}|-1" title="Стереть долю">−</button><button type="button" class="x" data-tck="${esc(c.id)}|1" title="Закрасить долю">+</button>            <button type="button" class="x" data-tckshow="${esc(c.id)}" title="Показать игрокам">${icon('vision')}</button></span></div>`
    ).join('')}</div></details></section>`;
  }
  function questsHTML() {
    const B = TS.store.camp && typeof G$.Lore !== 'undefined' && G$.Lore.book(TS.store.camp),
      TH = B && B.chron ? (B.chron.threads || []).filter(x => x.status === 'active') : [];
    if (!TH.length) return '';
    return HTM`<section class="tb-box"><details class="tb-menu"${ui.quests ? ' open' : ''} data-tqopen="1"><summary>Активные нити (${TH.length})</summary>\
      <div>${TH.map(
        x =>
          HTM`<div class="tb-q"><b>${esc(x.title)}</b>${(x.goals || [])
            .map(
              (g, i) =>
                HTM`<label class="chk small"><input type="checkbox" data-tqg="${x.id}|${i}"${g.done ? ' checked' : ''}><span>${esc(g.t)}</span>\
                  </label>`
            )
            .join('')}\
            ${x.reward ? `<small class="muted">Награда: ${esc(x.reward)}</small>` : ''}</div>`
      ).join('')}\
      </div>\
      </details></section>`;
  }
  // встречный бросок двух токенов (по мотивам Monk's TokenBar): у каждого своя проверка, сравниваются итоги
  // компактное окно у кнопки: два значения и «Бросить»; правило сравнения — под «Подробнее»
  function versus(t, anchor) {
    const g = TS.sc.tokens.find(q => q.id === t.tgt);
    if (!g) return toast('Сначала выбери цель', 'bad');
    const side = q => {
        const ch = q.charId && chars[q.charId];
        return { q, ch, L: ch ? G$.Sys.checks(ch) : [] };
      },
      A = side(t),
      D = side(g),
      kind = (A.L[0] || D.L[0] || {}).kind || 'd20',
      pick = (S, k) =>
        S.L.length
          ? HTM`<label class="f">${esc(S.q.name || 'Токен')}<select data-vs="${k}">${S.L.map(
              c => `<option value="${esc(c.name)}">${esc(c.name)} ${kind === 'gurps' ? c.v : sign(c.v)}</option>`
            ).join('')}</select></label>`
          : HTM`<label class="f">${esc(S.q.name || 'Токен')}: значение<input type="number" data-vs="${k}" value="${kind === 'gurps' ? 10 : 0}"></label>`,
      box = Pop.open(
        anchor,
        HTM`<div class="grid2 small">${pick(A, 'a')}${pick(D, 'b')}</div><div class="row gap"><button type="button" class="btn" data-vsgo="1">${icon('dice')}Бросить</button></div><div data-vsout="1"></div>${Pop.more(
          `<p class="small muted">${
            kind === 'gurps'
              ? 'GURPS, быстрое состязание: побеждает тот, у кого запас успеха больше (или провал меньше).'
              : kind === 'fate'
                ? 'Fate: 4dF + навык у каждого, разница — сдвиги.'
                : 'd20 + модификатор у каждого, побеждает больший итог.'
          }</p>`
        )}`,
        { title: 'Встречный бросок', id: 'vs' }
      );
    if (!box) return;
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-vsgo]')) return;
      const one = (S, k) => {
        const el = $(`[data-vs="${k}"]`, box),
          c = S.L.find(x => x.name === el.value),
          v = c ? c.v : Number(el.value) || 0,
          nm = (S.q.name || 'Токен') + (c ? ' (' + c.name + ')' : '');
        if (kind === 'gurps') {
          const r = roll3d6();
          return { nm, score: v - r, txt: `3d6 = ${r} против ${v}: ${v - r >= 0 ? 'успех на ' + (v - r) : 'провал на ' + (r - v)}` };
        }
        if (kind === 'fate') {
          const d = dF(),
            s = d.reduce((n, x) => n + x, 0) + v;
          return { nm, score: s, txt: `4dF ${fTxt(d)} ${sign(v)} = ${sign(s)}` };
        }
        const r = d20();
        return { nm, score: r + v, txt: `d20 = ${r} ${sign(v)} = ${r + v}` };
      };
      const x = one(A, 'a'),
        y = one(D, 'b'),
        df = x.score - y.score;
      $('[data-vsout]', box).innerHTML = HTM`<p>${esc(x.nm)}: ${esc(x.txt)}</p><p>${esc(y.nm)}: ${esc(y.txt)}</p><p><b>${
        df === 0 ? 'Ничья' : 'Победа: ' + esc(df > 0 ? x.nm : y.nm) + ', разница ' + Math.abs(df)
      }</b>\
        </p>`;
    });
  }
  // раскрытые блоки настроек остаются раскрытыми после пересборки
  const fill = (el, html) => {
    if (!el) return;
    const was = new Set([...el.querySelectorAll('details[open] > summary')].map(x => x.textContent));
    Morph.html(el, html); // точечно (ui-morph.js)
    el.querySelectorAll('details > summary').forEach(x => was.has(x.textContent) && (x.parentElement.open = true));
  };
  // во вкладке «Токен» в бою — строка хода: раунд, кто ходит, «Следующий», переход к очереди
  function combatStrip() {
    const C = TS.sc.combat;
    if (!C.on) return '';
    const a = C.active && TS.sc.tokens.find(t => t.id === C.active);
    // ходит скрытый (у игрока его нет на сцене) — «ход ведущего», а не пустое место
    const who = a ? esc(a.name || 'токен') : C.active ? 'ход ведущего' : '';
    return HTM`<div class="tb-cstrip">${icon('u-initiative')}<span>Раунд ${C.round}${who ? ` · ${a ? 'ходит ' : ''}<b>${who}</b>` : ''}</span>\
      <button type="button" class="btn ghost sm" data-tcnext2="1" title="Передать ход следующему">${C.active ? 'Следующий' : 'Начать с первого'}</button>\
      <button type="button" class="x" data-ttab="combat" title="Очередь хода (вкладка «Бой»)">${icon('u-turn-ribbon')}</button></div>`;
  }
  function panel() {
    // поле с недописанным значением при пересборке теряет фокус и шлет change: пусть это случится до пересборки,
    // а не посреди нее (иначе вложенная пересборка ломает внешнюю — NotFoundError в innerHTML)
    const fa = document.activeElement;
    if (
      fa &&
      TS.root &&
      TS.root.contains(fa) &&
      /^(INPUT|TEXTAREA|SELECT)$/.test(fa.tagName) &&
      fa.closest('.tb-r, .tb-cb, .tb-scp, .tb-l')
    )
      fa.blur();
    const sn = $('.tb-scn', TS.root);
    if (sn) sn.textContent = TS.sc ? TS.sc.name : '';
    // вкладка «Токен»: свойства выбранного, цель и атака, журнал атак, командная строка
    fill(
      $('.tb-r', TS.root),
      HTM`${combatStrip()}<section class="tb-box">${tokenPanel()}</section><section class="tb-box">${atkLogHTML()}</section>\
        <section class="tb-box"><input data-tcmd="1" placeholder="/r 2d6+3 · /hp -5 · /help" title="Команда и Enter. /help — список команд" aria-label="Команда стола"></section>`
    );
    // вкладка «Бой»
    // журнал атак — и во вкладке «Бой» (свернут; «Отменить последнюю атаку» без выбранного токена)
    const alog = TS.netp ? '' : atkLogHTML();
    fill(
      $('.tb-cb', TS.root),
      `<section class="tb-box">${combatPanel()}</section>${
        alog
          ? `<section class="tb-box"><details class="tb-menu tb-fold tb-cb-log" data-fold="cblog"${(TS.ui.fold || {}).cblog ? ' open' : ''}><summary>Журнал атак</summary><div>${alog
              .replace('<h3>Журнал атак</h3>', '')
              .replace(/class="tb-alog"/g, 'class="tb-calog"')
              .replace(/data-t(undolast|undo|alclr|fadj)=/g, 'data-tc$1=')}</div></details></section>`
          : ''
      }`
    );
    // вкладка «Сцены»: кампания, сцены, что видят игроки, настройки сцены
    if (T.snav) T.snav.paint();
    // вкладка «Сцены»: список сцен с папками; настройки текущей сцены — отдельным видом (шестеренка у сцены)
    fill(
      $('.tb-scp', TS.root),
      ui.scView === 'set'
        ? `<section class="tb-box"><div class="tb-scback"><button type="button" class="btn ghost sm" data-tsback="1">${icon('u-chevron-left')}Сцены</button><b>${esc(TS.sc.name)}</b></div>${sceneProps()}</section>`
        : `<section class="tb-box">${sceneList()}${ui.scBoth ? sceneProps() : ''}</section>`
    );
    // выдвижная панель «Добавить на сцену»
    fill($('.tb-l', TS.root), `<section class="tb-box">${addPanel()}</section>`);
    floorBar();
    if (T.side) T.side.render();
    if (T.hud) T.hud.draw();
    if (T.notes) T.notes.place();
    // мини-лист и настройки токена у токена — те же данные
    if (T.mini) T.mini.refresh();
  }

  function centerOn(t) {
    const W = TS.cv.clientWidth,
      H = TS.cv.clientHeight,
      [x, y] = tc(t);
    TS.view.x = W / 2 - x * TS.view.s;
    TS.view.y = H / 2 - y * TS.view.s;
    draw();
  }
  function fit() {
    const W = TS.cv.clientWidth,
      H = TS.cv.clientHeight,
      // узкий экран (телефон): широкая карта вписывается по высоте до 3 ширин экрана, иначе внизу оставалась бы пустая полоса;
      // ее листают пальцем
      kW = !TS.player && W < 600 && H > W ? 3 : 1;
    TS.view.s = Math.min((W * kW) / TS.sc.w, H / TS.sc.h) * 0.95;
    TS.view.x = (W - TS.sc.w * TS.view.s) / 2;
    TS.view.y = (H - TS.sc.h * TS.view.s) / 2;
    // вписанный вид: при смене ширины холста (свернули правую панель) карта вписывается заново
    TS.fitV = { ...TS.view };
    draw();
  }
  // центр видимой части карты (без левой панели и верхней полоски), в координатах сцены
  function viewCenter() {
    const cv = TS.cv;
    if (!cv) return [TS.sc.w / 2, TS.sc.h / 2];
    const r = cv.getBoundingClientRect(),
      box = q => {
        const el = q && $(q, TS.root);
        if (!el || el.hidden) return null;
        const b = el.getBoundingClientRect();
        return b.width && b.height ? b : null;
      },
      lr = box('.tb-l'),
      rail = box('.tb-rail'),
      side = box('.tb-side'),
      hot = box('.tb-hot');
    // видимая часть: правее колонки инструментов и левой панели (если та закрывает карту не целиком),
    // выше нижней шторки (телефон: правая панель снизу поверх карты) и панели быстрых действий
    let x0 = rail ? Math.max(0, rail.right - r.left) : 0;
    if (lr && lr.right < r.right - 80) x0 = Math.max(x0, lr.right - r.left);
    let y1 = r.height;
    if (side && side.left <= r.left + 8 && side.top > r.top + 40 && side.top < r.bottom) y1 = Math.min(y1, side.top - r.top);
    if (hot && hot.top > r.top + r.height / 2) y1 = Math.min(y1, hot.top - r.top);
    const y0 = Math.min(44, y1 / 3),
      sx = (x0 + r.width) / 2,
      sy = (y0 + Math.max(y0 + 40, y1)) / 2,
      x = (sx - TS.view.x) / TS.view.s,
      y = (sy - TS.view.y) / TS.view.s;
    return [Math.max(0, Math.min(TS.sc.w, x)), Math.max(0, Math.min(TS.sc.h, y))];
  }
  // ближайшая к точке свободная клетка для токена размера size (левый верхний угол); занятые токенами клетки пропускаются
  function freeCell(px, py, size = 1, skip = null) {
    const c = cell(),
      sz = Math.max(1, Math.ceil(Number(size) || 1)),
      maxX = Math.max(0, Math.floor(TS.sc.w / c) - sz),
      maxY = Math.max(0, Math.floor(TS.sc.h / c) - sz),
      cx0 = Math.max(0, Math.min(maxX, Math.floor(px / c - sz / 2 + 0.5))),
      cy0 = Math.max(0, Math.min(maxY, Math.floor(py / c - sz / 2 + 0.5))),
      busy = (gx, gy) =>
        TS.sc.tokens.some(t => {
          if (t === skip) return false;
          const ts = (Number(t.size) || 1) * c;
          return t.x < (gx + sz) * c - 1 && t.x + ts > gx * c + 1 && t.y < (gy + sz) * c - 1 && t.y + ts > gy * c + 1;
        });
    // спираль от точки появления: кольцо за кольцом, в кольце — сначала ближние клетки; при равенстве —
    // та же строка (справа, слева): подпись под токеном тогда не ложится на соседа снизу
    for (let rad = 0; rad < 60; rad++) {
      const ring = [];
      for (let dy = -rad; dy <= rad; dy++)
        for (let dx = -rad; dx <= rad; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === rad) ring.push([dx, dy]);
      ring.sort(
        (a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]) || Math.abs(a[1]) - Math.abs(b[1]) || b[0] - a[0] || b[1] - a[1]
      );
      for (const [dx, dy] of ring) {
        const gx = cx0 + dx,
          gy = cy0 + dy;
        if (gx < 0 || gy < 0 || gx > maxX || gy > maxY) continue;
        if (!busy(gx, gy)) return [gx * c, gy * c];
      }
    }
    return [cx0 * c, cy0 * c];
  }
  // at — точка сцены, куда ставить (бросили на карту); без нее — центр видимой части. quiet — без перерисовки (несколько подряд)
  function addToken(o, at, quiet) {
    const [px, py] = at || viewCenter(),
      [x, y] = freeCell(px, py, o.size || 1);
    const t = { id: uid(), size: 1, x, y, ...o };
    TS.sc.tokens.push(t);
    TS.sel = t;
    TS.multi = [];
    TS.dirtyVis = true;
    if (TS.sc.combat.on && !t.party) TS.sc.combat.list.push({ tid: t.id, side: combatSide(t), acted: false });
    save();
    // на телефоне левая панель закрывает почти всю карту: после добавления она убирается, чтобы был виден новый токен
    if (!quiet && ui.left && TS.cv && TS.cv.clientWidth < 600) {
      ui.left = false;
      const l = $('.tb-l', TS.root),
        bt = $('[data-tui="left"]', TS.root);
      if (l) l.hidden = true;
      if (bt) bt.classList.remove('on');
      const tb = $('.tb', TS.root);
      if (tb) tb.classList.remove('l-open');
    }
    if (!quiet) {
      panel();
      draw();
    }
    return t;
  }
  // порядок хода по умолчанию: FoM2 (Fate) — передача хода, остальные системы — по инициативе
  function defaultMode() {
    const S = new Set(TS.sc.tokens.map(t => (t.charId && chars[t.charId] ? chars[t.charId].system : '')).filter(Boolean));
    if (TS.sc.csys && TS.sc.csys !== 'fom2') return 'init';
    return S.size && [...S].every(k => k === 'fom2') ? 'pass' : 'init';
  }
  // новый раунд: счетчики состояний у токенов и персонажей на сцене
  function tickConds() {
    const ended = [],
      seen = new Set();
    TS.sc.tokens.forEach(t => {
      const ch = t.charId && chars[t.charId],
        h = ch ? ch.data : t,
        // персонаж с двумя токенами на сцене: его счетчики уменьшаются один раз за раунд
        twice = ch && seen.has(ch.id),
        r = twice ? [] : Conds.tick(h, Conds.eng(ch ? ch.system : TS.sc.csys));
      if (ch) seen.add(ch.id);
      // маневр действует до своего следующего хода: при ходе по инициативе он снимается в начале хода токена
      // (table-events.js, turnStart); при ходе сторонами — с новым раундом
      if (TS.sc.combat.mode !== 'init') delete t.man;
      // перезарядка: каждый раунд уходит на «Подготовку», пока не кончится время
      if (t.reload) {
        t.man = 'ready';
        t.reload.left -= 1;
        if (t.reload.left <= 0) reloadDone(t).then(msg => msg && (toast(msg), panel(), draw()));
      }
      if (r.length) {
        ended.push(`${t.name}: ${r.join(', ')}`);
        if (ch) Chars.save(ch);
      }
    });
    if (ended.length) toast('Закончилось: ' + ended.join('; '));
  }
  function resCharTrack(ch, k, d) {
    const R = FOM2.resources(TS.sysCache, ch.data),
      max = R[k].max,
      used = ((ch.data.tracks || {})[k] || []).filter(Boolean).length,
      n = Math.max(0, Math.min(max, used + d));
    ch.data.tracks[k] = Array.from({ length: max }, (_, i) => (i < n ? 1 : 0));
    Chars.save(ch);
    draw();
    push();
  }

  return {
    tokParts,
    hpTok,
    injure,
    inCampScene,
    floors,
    floorNext,
    goScene,
    give,
    partyPut,
    partyTake,
    partyMember,
    xpDialog,
    command,
    versus,
    panel,
    centerOn,
    fit,
    addToken,
    tickConds,
    resCharTrack,
    freeCell,
    viewCenter,
    defaultMode,
    initGroup,
    questsHTML,
    clocksHTML,
  };
}
export { makePanels };
