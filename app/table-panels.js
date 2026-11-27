import { TS, combatOrder, enterScene } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, $, Ammo, clone, esc, icon, rollExpr, sign, toast, uid } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { d20, d6, dF, fTxt } from './combat.js';
import { SIDES, sideDef, sideName } from './token-side.js';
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
  // ---------- панели ----------
  // стол делится по кампаниям: у сцены есть кампания (книга лора), в списке видны сцены выбранной
  const campBooks = () => (typeof G$.Lore !== 'undefined' ? G$.Lore.books().filter(b => b.kind === 'campaign') : []);
  const inCampScene = s => (s.camp || '') === (TS.store.camp || '');
  function sceneList() {
    const CB = campBooks(),
      B = TS.store.camp && G$.Lore.book(TS.store.camp),
      sn = B && B.sys && (G$.SYSLIST || []).find(x => x.id === B.sys);
    return HTM`<label class="f">Кампания<select data-tcamp="1"><option value="">Без кампании</option>${CB.map(
      b => `<option value="${b.id}"${TS.store.camp === b.id ? ' selected' : ''}>${esc(b.name)}</option>`
    ).join('')}</select>\
      </label>${B && B.sys ? `<p class="small muted">Система: ${esc(sn ? sn.name : B.sys)}</p>` : ''}<h3>Сцены</h3>\
      <ul class="tb-scenes">${TS.store.scenes
        .filter(inCampScene)
        .map(s => `<li class="${s === TS.sc ? 'on' : ''}"><button type="button" data-tscene="${s.id}">${esc(s.name)}</button></li>`)
        .join('')}\
      </ul>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tsnew="1">${icon('plus')}Сцена</button><button type="button" class="btn ghost sm" \
      data-tuvtt="1" title="Карта Universal VTT (.dd2vtt, .df2vtt, .uvtt): картинка, сетка, стены, двери и свет. Формат не отличает двери от окон — все проемы станут дверями">${icon('u-map-import-uvtt')}UVTT…</button><button type="button" class="btn ghost sm" \
      data-tsdel="1">${icon('delete')}</button>${
        campBooks().length
          ? HTM`<select data-tsmove="1" title="Перенести эту сцену в другую кампанию"><option value="">сцену в кампанию…</option>\
            <option value="-">Без кампании</option>${campBooks()
              .map(b => `<option value="${b.id}">${esc(b.name)}</option>`)
              .join('')}</select>`
          : ''
      }\
      </div>`;
  }
  function sceneProps() {
    const g = TS.sc.grid;
    return HTM`<details class="pickbox"><summary>Настройки сцены</summary>
    <label class="f">Название<input data-ts="name" value="${esc(TS.sc.name)}">\
      </label><label class="f">Диагонали<select data-tdiag="1">${[
        ['cheb', 'Каждая клетка — 1 (D&D 5e)'],
        ['alt', '1-2-1 (Pathfinder)'],
        ['euclid', 'По прямой'],
      ]
        .map(([k, n]) => `<option value="${k}"${((TS.sc.grid || {}).diag || 'cheb') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}\
      </select>\
      </label><label class="f">Состояния статистов<select data-tcsys="1">${[
        ['', 'Общие'],
        ['dnd2024', 'D&D 5.5e'],
        ['pf2e', 'Pathfinder 2e'],
        ['gurps4', 'GURPS'],
      ]
        .map(([k, n]) => `<option value="${k}"${(TS.sc.csys || '') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
      </label><label class="f" title="GURPS, штраф за дальность: таблица Basic Set (с. 550) или варианты из настроек GURPS Game Aid">Таблица дальности<select \
      data-ts="rangeTable">${[
        ['', 'Basic Set, с. 550'],
        ['mh2', 'полосы: до 5 — 0, до 20 — −3, до 100 — −7, до 500 — −11, дальше −15'],
        ['ten', '−1 за каждые 10 ярдов'],
      ]
        .map(([k, n]) => `<option value="${k}"${(TS.sc.rangeTable || '') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}\
      </select></label><label class="f chk" title="GURPS: в ближнем бою к попаданию идет не размер цели, а разница размеров цели и атакующего (настройка GURPS \
      Game Aid)"><input type="checkbox" data-ts="relSM"${TS.sc.relSM ? ' checked' : ''}> Ближний бой: разница размеров</label>\
      <label class="f" title="Подпись маневра и перезарядки под токеном в окне игроков">Маневр видят<select data-ts="manVis">${[
        ['', 'все, подробно'],
        ['general', 'все, без вида тотальной атаки и защиты'],
        ['nofeint', 'все, финт показан как атака'],
        ['gm', 'только ведущий'],
      ]
        .map(([k, n]) => `<option value="${k}"${(TS.sc.manVis || '') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}\
      </select>\
      </label><label class="f">Движение токенов<select data-ts="moveRule">${[
        ['', 'свободно'],
        ['warn', 'в бою — предупреждать о чужом ходе'],
        ['turn', 'в бою — только чей ход'],
        ['none', 'остановлено'],
      ]
        .map(([k, n]) => `<option value="${k}"${(TS.sc.moveRule || '') === k ? ' selected' : ''}>${n}</option>`)
        .join('')}\
      </select>\
      </label><label class="chk" title="Токен проходит через стену или препятствие не выше половины своего роста"><input type="checkbox" data-ts="vault"${TS.sc.vault !== false ? ' checked' : ''}><span>Перелезать через низкие стены</span>\
      </label>
      <div class="row gap"><label class="f" title="Сцены с одним названием здания — этажи одного места">Здание (для этажей)<input data-ts="stack" \
      value="${esc(TS.sc.stack || '')}" placeholder="например, Башня"></label><label class="f">Этаж<input type="number" data-tfloor="1" value="${Number(TS.sc.floor) || 0}\
      " \
      style="width:5rem"></label></div>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tmap="1">${icon('map')}Карта…</button>${
        TS.sc.map ? '<button type="button" class="btn ghost sm" data-tmapx="1">Убрать карту</button>' : ''
      }\
      </div>
    \
      <div class="grid2 small">\
      <label class="f">Ширина, клеток<input type="number" min="5" data-tsz="w" value="${Math.round(TS.sc.w / g.size)}">\
      </label><label class="f">Высота, клеток<input type="number" min="5" data-tsz="h" value="${Math.round(TS.sc.h / g.size)}">\
      </label>
    <label class="f">Клетка, px<input type="number" min="20" data-tg="size" value="${g.size}"></label>\
      <label class="f">Сетка<select data-tg="type"><option value="square"${g.type === 'square' ? ' selected' : ''}>Квадраты</option>\
      <option value="hex"${g.type === 'hex' ? ' selected' : ''}>Шестиугольники</option><option value="none"${g.type === 'none' ? ' selected' : ''}>Без сетки</option>\
      </select></label>
    <label class="f">Клетка =<input type="number" step="0.5" data-tg="unit" value="${g.unit}">\
      </label><label class="f">Единица<input data-tg="unitName" value="${esc(g.unitName)}"></label>
    <label class="f">Видимость сетки<input type="range" \
      min="0" max="0.6" step="0.02" data-tg="alpha" value="${g.alpha}">\
      </label><label class="f">${TS.sc.outdoor ? 'Темнота ночью' : 'Темнота сцены'}<input type="range" min="0" max="1" step="0.05" data-ts="darkness" value="${TS.sc.darkness}">\
      </label></div>
    <label class="chk" title="Темнота идет за часом календаря кампании: днем светло, ночью — как на ползунке, на рассвете и в сумерках — между"><input type="checkbox" data-ts="outdoor"${TS.sc.outdoor ? ' checked' : ''}><span>Сцена на улице</span></label>${
      TS.sc.outdoor ? `<p class="small muted" data-tsun="1">${esc(T.sunLine())}</p>` : ''
    }
    <label class="chk" title="Зрение токенов по стенам, разведанное остается темным"><input type="checkbox" data-ts="fog"${TS.sc.fog ? ' checked' : ''}><span>Туман войны</span>\
      </label><label class="chk" title="Ведущий сам открывает и закрывает области инструментом «Туман вручную» (F); работает и со зрением по стенам, и без него"><input type="checkbox" data-ts="fogMan"${TS.sc.fogMan ? ' checked' : ''}><span>Туман вручную</span>\
      </label><button type="button" class="btn ghost sm" data-tfogreset="1">Сбросить разведанное</button>
    ${weatherHTML()}${playersHTML()}</details>`;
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
      <label class="f">Сила<input type="range" min="0.1" max="1" step="0.05" data-twx="n" value="${w.n ?? 0.5}"></label></div>\
      <label class="f">Где<select data-twx="area"><option value="">вся сцена</option>${D.map(
        (d, i) => `<option value="${d.id}"${w.area === d.id ? ' selected' : ''}>${esc(d.name || `Рисунок ${i + 1}`)}</option>`
      ).join('')}</select></label><p class="small muted">Видна и игрокам. В скрытом окне не рисуется.</p></div></details>`;
  }
  // окно игроков: здоровье противников словами, лента хода, занавес
  function playersHTML() {
    const cu = TS.store.curtain || {};
    return HTM`<details class="tb-menu"><summary>Окно игроков</summary><div>\
      <label class="f" title="В окне игроков у противников вместо полосок слово: цел, ранен, тяжело ранен, при смерти, повержен">Здоровье противников<select data-ts="hpWords">${opts(
        [
          ['', 'полоски'],
          ['on', 'словами'],
          ['combat', 'словами, только в бою'],
        ],
        TS.sc.hpWords
      )}</select></label>\
      <label class="chk"><input type="checkbox" data-ts="ribbon"${TS.sc.ribbon !== false ? ' checked' : ''}><span>Лента очереди хода в бою</span></label>\
      <label class="chk"><input type="checkbox" data-tcuron="1"${cu.on ? ' checked' : ''}><span>Занавес</span></label>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-tcurimg="1">Картинка занавеса…</button>${
        cu.img ? '<button type="button" class="btn ghost sm" data-tcurimgx="1">Без картинки</button>' : ''
      }</div><p class="small muted">${cu.img ? 'Занавес — картинка.' : 'Без картинки занавес — ровный экран с названием сцены.'}</p></div></details>`;
  }
  function tokenPanel() {
    if (TS.selLight)
      return HTM`<h3>Свет</h3><div class="grid2 small"><label class="f">Ярко, клеток<input type="number" min="0" data-tl="bright" value="${TS.selLight.bright}">\
        </label><label class="f">Сумрак, клеток<input type="number" min="0" data-tl="dim" value="${TS.selLight.dim}"></label>\
        <label class="f" title="Пусто — свет не зависит от высоты стен">Высота, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="elev" value="${TS.selLight.elev ?? ''}" placeholder="любая"></label>\
        </div>${lightFxHTML(TS.selLight)}<button type="button" class="btn ghost sm" data-tldel="1">Убрать свет</button>`;
    if (TS.selWall && !TS.sc.walls.includes(TS.selWall)) TS.selWall = null;
    if (TS.selWall && !TS.sel && !TS.selDraw) {
      const w = TS.selWall;
      return HTM`<h3>${w.door ? 'Дверь' : 'Стена'}</h3><div class="grid2 small">\
        <label class="f" title="Пусто — от самого низа">Низ, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="b" value="${w.b ?? ''}" placeholder="пол"></label>\
        <label class="f" title="Пусто — до самого верха">Верх, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="t" value="${w.t ?? ''}" placeholder="потолок"></label></div>\
        <p class="muted small">Стена закрывает обзор, только если глаза токена между ее низом и верхом. Через стену не выше половины роста токена можно перелезть (настройка сцены).</p>\
        <label class="chk"><input type="checkbox" data-tw="door"${w.door ? ' checked' : ''}><span>Дверь</span></label>${
          w.door ? `<label class="chk"><input type="checkbox" data-tw="open"${w.open ? ' checked' : ''}><span>Открыта</span></label>` : ''
        }\
        <div class="row gap"><button type="button" class="btn danger sm" data-twdel="1">${icon('delete')}Убрать</button></div>`;
    }
    if (TS.selDraw) {
      const d = TS.selDraw;
      return HTM`<h3>Рисунок</h3>${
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
          ? HTM`<label class="chk"><input type="checkbox" data-td="fill"${d.fill ? ' checked' : ''}><span>Заливка</span></label>\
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
        <input type="checkbox" data-td="gm"${d.gm ? ' checked' : ''}><span>Только ведущему</span></label>${d.type !== 'text' ? roughHTML(d) : ''}
      <details class="tb-menu"${d.trig ? ' open' : ''}>\
        <summary>Зона-триггер</summary><div><label class="f">Название зоны<input data-td="name" value="${esc(d.name || '')}">\
        </label><label class="f">Когда токен входит<select data-td="trig">${[
          ['', 'ничего'],
          ['msg', 'показать сообщение'],
          ['tp', 'перенести в другую зону'],
          ['reveal', 'показать скрытые токены в зоне'],
          ['doors', 'открыть или закрыть двери в зоне'],
          ['hurt', 'нанести урон статисту'],
          ['snd', 'включить звук'],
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
      return `<p class="muted">Выбери токен на карте. Колесо мыши — приблизить или отдалить. Чтобы подвинуть карту, тяни за пустое место или правой кнопкой.</p>`;
    const t = TS.sel,
      ch = t.charId && chars[t.charId],
      V = tokVision(t),
      L = tokLight(t);
    if (t.party) return partyHTML(t);
    return HTM`<h3>${esc(t.name)}</h3>${ch ? `<p class="muted">Персонаж: ${esc(ch.name)}. Зрение и свет берутся из его настроек токена.</p>` : ''}
      <div class="grid2 \
      small">\
      <label class="f">Имя<input data-tt="name" value="${esc(t.name)}"></label><label class="f" title="0,5 — крошечное существо (меньше клетки)">Размер, клеток<input type="number" min="0.5" step="0.5" max="6" data-tt="size" \
      value="${t.size}">\
      </label><label class="f" title="Насколько токен выше пола: летит, стоит на ящике, на балконе">Над полом, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" data-th="elev" value="${t.elev ?? ''}" placeholder="0"></label>\
      <label class="f" title="Пусто — по размеру: ${T.tokH({ size: t.size })} ${esc(TS.sc.grid.unitName || '')}. Глаза — на этой высоте над полом">Рост, ${esc(TS.sc.grid.unitName || '')}<input type="number" step="0.5" min="0" data-th="h" value="${t.h ?? ''}" placeholder="${T.tokH({ size: t.size })}"></label>
      <label class="f" title="Цвет кольца на карте. Скрытого игроки видят как нейтрала">Сторона<select data-tt="side"><option value="">Как обычно: ${sideName(sideDef(t)).toLowerCase()}</option>${SIDES.map(
        ([k, n]) => `<option value="${k}"${t.side === k ? ' selected' : ''}>${n}</option>`
      ).join('')}</select></label>
      ${
        ch
          ? ''
          : HTM`<label class="f">Хиты<input type="number" data-thp="v" value="${t.hp ? t.hp.v : ''}"></label><label class="f">Макс.<input type="number" data-thp="max" value="${t.hp ? t.hp.max : ''}\
            ">\
            </label><label class="f">Полоска 2 (синяя)<input type="number" data-tb2="v" value="${t.b2 ? t.b2.v : ''}"></label>\
            <label class="f">Макс.<input type="number" data-tb2="max" value="${t.b2 ? t.b2.max : ''}"></label><label class="f">Полоска 3 (зеленая)<input type="number" \
            data-tb3="v" value="${t.b3 ? t.b3.v : ''}">\
            </label><label class="f">Макс.<input type="number" data-tb3="max" value="${t.b3 ? t.b3.max : ''}"></label><label class="f">Зрение в темноте<input type="number" \
            min="0" data-tv="dark" value="${V.dark}">\
            </label><label class="f">Свет, клеток<input type="number" min="0" data-tlt="dim" value="${L.dim}"></label>`
      }\
      </div>
      \
      ${auraHTML(t)}
      <h4>Состояния</h4>${Conds.chips(Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : t, { rounds: true })}
      ${
        ch
          ? ''
          : HTM`<details class="tb-menu"${(t.loot || []).length || t.lootOpen ? ' open' : ''}><summary>Сундук или торговец</summary>\
            <div><label class="f">Товары и добыча: «название | кол-во | цена» по строке<textarea rows="4" data-tloot="1" placeholder="Зелье лечения | 3 | 50">${esc(
              (t.loot || []).map(x => [x.name, x.qty, x.price].join(' | ')).join('\n')
            )}\
            </textarea>\
            </label>
        ${
          (t.loot || []).length
            ? HTM`<label class="f">Кому<select data-tlwho="1">${
                Object.values(chars)
                  .filter(c => TS.sc.tokens.some(q => q.charId === c.id))
                  .map(c => `<option value="${c.id}"${t.lootWho === c.id ? ' selected' : ''}>${esc(c.name || 'Без имени')}</option>`)
                  .join('') || '<option value="">нет персонажей на сцене</option>'
              }\
              </select>\
              </label><ul class="tb-loot">${t.loot
                .map(
                  (x, i) =>
                    HTM`<li><span>${esc(x.name)} <small class="muted">×${x.qty}${x.price ? ' · ' + x.price : ''}</small></span><span class="row">\
                      <button type="button" class="btn ghost sm" data-tlgive="${i}|0" title="Отдать бесплатно">Отдать</button>${
                        x.price
                          ? `<button type="button" class="btn ghost sm" data-tlgive="${i}|1" title="Списать цену с денег персонажа">Продать</button>`
                          : ''
                      }\
                      </span>\
                      </li>`
                )
                .join('')}\
              </ul>`
            : ''
        }\
            </div>\
            </details>`
      }\
      
      \
      ${
        (ch && ['gurps4', 'avpp'].includes(ch.system)) || (!ch && TS.sc.csys === 'gurps4')
          ? HTM`<label class="f" title="GURPS, осколки: случайная часть тела за укрытием — осколок попадает в укрытие (Basic Set, с. 414)">Укрытие от осколков<select \
            data-tt="fcov">${[
              ['', 'нет'],
              ['low', 'низкое: ноги, стопы, пах; торс наполовину (B407)'],
              ['high', 'по грудь: еще и торс'],
            ]
              .map(([k, n]) => `<option value="${k}"${(t.fcov || '') === k ? ' selected' : ''}>${n}</option>`)
              .join('')}\
            </select></label><label class="f" title="СП преграды плюс четверть ее ЕЖ (Basic Set, с. 408, 559). Пусто — осколок в закрытую часть тела остановлен">СП укрытия<input type="number" min="0" data-tt="fcovdr" value="${esc(t.fcovdr ?? '')}" placeholder="останавливает"></label>`
          : ''
      }\
      <label class="chk">\
      <input type="checkbox" data-tt="hidden"${t.hidden ? ' checked' : ''}><span>Скрыт от игроков</span></label>${
        ch
          ? ''
          : HTM`<label class="chk"><input type="checkbox" data-tt="pc"${t.pc ? ' checked' : ''}><span>Видит как игрок (открывает туман)</span>\
            </label>`
      }\
      
      \
      ${ch && engOf(t) && engOf(t).strikeList ? targetBox(t) : ''}${ch ? giveHTML(t, ch) : ''}
      ${
        ch
          ? HTM`<div class="row gap"><button type="button" class="btn ghost sm" data-tquick="${ch.id}" title="Броски и ресурсы этого персонажа, не открывая лист">${icon('sheet')}\
            Быстрый \
            лист</button>\
            </div>`
          : ''
      }\
      
      \
      ${
        ch && ch.system === 'fom2'
          ? HTM`<div class="row gap"><button type="button" class="btn ghost sm" data-tres="phys:1">Стресс +1</button><button type="button" class="btn ghost sm" data-tres="phys:-1">Стресс \
            −1</button>\
            <button type="button" class="btn ghost sm" data-tres="mana:1">Мана −1</button><button type="button" class="btn ghost sm" data-tres="mana:-1">Мана +1</button>\
            </div>`
          : ''
      }\
      
      \
      <div class="row gap">\
      <button type="button" class="btn ghost sm" data-timglib="1">Из библиотеки</button><button type="button" class="btn ghost sm" data-ttok="1" title="Собрать \
      токен: форма, рамка, цвета, подпись">Мастерская токенов</button>\
      <button type="button" class="btn ghost sm" data-timg="1">Картинка…</button>${
        ch ? `<button type="button" class="btn ghost sm" data-topen="${ch.id}">Лист</button>` : ''
      }<button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать</button>\
      </div>`;
  }
  function combatPanel() {
    const C = TS.sc.combat;
    if (!C.on)
      return HTM`<h3>Бой</h3><p class="muted">Все токены сцены попадут в список. В FoM2 стороны бросают лидеров, потом ход передают друг другу.</p>\
        <button type="button" class="btn" data-tcstart="1">${icon('initiative')}Начать бой</button><button type="button" class="btn ghost sm" data-tgroup="1" \
        title="Одна проверка сразу всем персонажам сцены">${icon('dice')}Групповой бросок</button><button type="button" class="btn ghost sm" data-txp="1">Раздать \
        опыт</button>`;
    const rows = combatOrder().map(c => ({ ...c, t: TS.sc.tokens.find(t => t.id === c.tid) }));
    const sys = TS.sysCache;
    return HTM`<h3>Бой · раунд ${C.round}</h3><label class="f">Порядок<select data-tcmode="1"><option value="pass"${C.mode === 'pass' ? ' selected' : ''}>Передача хода \
      (FoM2, Fate)</option>\
      <option value="init"${C.mode === 'init' ? ' selected' : ''}>По инициативе</option></select></label>
      <ul class="tb-init">${rows
        .map(
          r =>
            HTM`<li data-tcrow="${r.tid}" class="${C.active === r.tid ? 'on' : ''}${r.acted ? ' done' : ''}"><select data-tcside="${r.tid}">${[
              'Игроки',
              'Противники',
              'Третьи',
            ]
              .map(s => `<option${r.side === s ? ' selected' : ''}>${s}</option>`)
              .join('')}</select>\
              <b>${esc(r.t.name)}</b>
        <input type="number" data-tcinit="${r.tid}" value="${r.init ?? ''}" placeholder="иниц." title="Инициатива: впиши сам или брось кубиком справа">${
          // навык инициативы — только у персонажей FoM2; у остальных — поправка к броску (у статиста GURPS — его базовая скорость)
          r.t.charId && sys && (TS.chars[r.t.charId] || {}).system === 'fom2'
            ? HTM`<select data-tcsk="${r.tid}">${sys.skills
                .map(s => `<option${(r.skill || 'Внимательность') === s.name ? ' selected' : ''}>${esc(s.name)}</option>`)
                .join('')}\
              </select>`
            : HTM`<input type="number" class="tb-mod" data-tcmod="${r.tid}" value="${r.mod ?? ''}" placeholder="±" title="${
                r.t.charId
                  ? 'Модификатор к броску инициативы (сверх числа с листа)'
                  : 'Модификатор к броску инициативы; у статиста GURPS — его базовая скорость'
              }">`
        }\
              <button \
              type="button" class="x" data-tcroll="${r.tid}" title="Бросок инициативы">${icon('dice')}</button>\
              <button type="button" class="btn ghost sm" data-tcact="${r.tid}">${C.active === r.tid ? 'Ходит' : r.acted ? 'Сходил' : 'Ход'}</button>\
              </li>`
        )
        .join('')}\
      </ul>
      \
      <div class="row gap">\
      <button type="button" class="btn sm" data-tcnext="1">${C.mode === 'init' ? 'Следующий' : 'Завершить ход'}</button>${
        C.mode === 'init'
          ? `<button type="button" class="btn ghost sm" data-tcrollall="1" title="Бросить инициативу всем, у кого ее еще нет">${icon('dice')}Бросить всем</button>`
          : ''
      }\
      <button type="button" class="btn ghost sm" data-tcround="1">Новый раунд</button><button type="button" class="btn ghost sm" data-tcend="1">Закончить бой</button>\
      </div>`;
  }
  function addPanel() {
    const B = TS.store.camp && typeof G$.Lore !== 'undefined' && G$.Lore.book(TS.store.camp),
      list = TS.roster.filter(c => !B || G$.Lore.inCamp(c, B));
    return HTM`<h3>Добавить на сцену${B ? ' <small class="muted">персонажи кампании</small>' : ''}</h3><ul class="tb-chars">${
      list
        .map(
          c =>
            `<li><button type="button" data-taddc="${c.id}"><span class="ava">${esc(
              (c.name || '?')
                .split(/\s+/)
                .map(w => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()
            )}</span>${esc(c.name || 'Без имени')}</button></li>`
        )
        .join('') || '<li class="muted">Нет персонажей</li>'
    }\
      </ul>\
      <div class="row gap"><button type="button" class="btn ghost sm" data-taddn="1">${icon('plus')}Статист</button>\
      <button type="button" class="btn ghost sm" data-taddp="1" title="Токен партии с общим инвентарем кампании">${icon('u-party-stash')}Партия</button></div>`;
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
  const bagOf = ch => {
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    return E && E.fate ? (ch.items = ch.items || []) : (ch.data.equip = ch.data.equip || []);
  };
  function giveHTML(t, ch) {
    const bag = bagOf(ch),
      others = TS.sc.tokens.filter(q => q !== t && q.charId && chars[q.charId] && chars[q.charId].system === ch.system);
    if (!bag.length || !others.length) return '';
    return HTM`<details class="tb-menu"><summary>Передать предмет</summary><div><select data-tgvi="1">${bag
      .map((x, i) => `<option value="${i}">${esc(x.name || 'Предмет')}${Number(x.qty) > 1 ? ' ×' + x.qty : ''}</option>`)
      .join('')}\
      </select>\
      <div class="row gap"><input type="number" min="1" value="1" data-tgvn="1" style="width:5rem" title="Сколько">\
      <select data-tgvw="1">${others
        .map(q => `<option value="${q.charId}">${esc(q.name || chars[q.charId].name)}</option>`)
        .join('')}</select>\
      <button type="button" class="btn ghost sm" data-tgive="1">Передать</button></div></div></details>`;
  }
  async function give(t) {
    const ch = chars[t.charId],
      to = chars[($('[data-tgvw]', TS.root) || {}).value],
      bag = bagOf(ch),
      i = Number(($('[data-tgvi]', TS.root) || {}).value),
      it = bag[i];
    if (!to || !it) return;
    const n = Number(($('[data-tgvn]', TS.root) || {}).value) || 1,
      copy = takeOut(bag, i, n);
    bagOf(to).push(copy);
    await api.charSave(ch);
    await api.charSave(to);
    panel();
    toast(`${ch.name} → ${to.name}: ${it.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
  }
  // достать n штук предмета из сумки: возвращает копию для нового владельца, у старого остаток или ничего
  function takeOut(bag, i, want) {
    const it = bag[i],
      have = Math.max(1, Number(it.qty) || 1),
      n = Math.max(1, Math.min(have, Number(want) || 1)),
      copy = { ...clone(it), qty: n };
    // у получателя предмет лежит «с собой», не надет и вне контейнеров
    delete copy.inside;
    if ('worn' in copy) copy.worn = false;
    if ('id' in copy && !('uid' in copy)) copy.id = uid();
    if ('uid' in copy) copy.uid = uid();
    // боезапас: отданный магазин вынимается из оружия; отданное оружие уходит незаряженным
    delete copy.loaded;
    if (it.mag && n >= have)
      bag.forEach(x => {
        if (x.loaded === Ammo.id(it)) delete x.loaded;
      });
    if (n >= have) bag.splice(i, 1);
    else it.qty = have - n;
    // содержимое переданного контейнера остается у владельца россыпью
    bag.forEach(x => {
      if (x.inside && x.inside === (it.uid || it.id) && n >= have) delete x.inside;
    });
    return copy;
  }
  // общий инвентарь партии (по мотивам Item Piles): хранится у стола отдельно для каждой кампании,
  // токен «Партия» на любой сцене этой кампании открывает один и тот же инвентарь
  const stashOf = () => {
      const S = (TS.store.stash = TS.store.stash || {}),
        k = TS.store.camp || '';
      return (S[k] = S[k] || []);
    },
    onScene = () => [...new Set(TS.sc.tokens.filter(q => q.charId && chars[q.charId]).map(q => chars[q.charId]))],
    qtyOf = x => Math.max(1, Number(x.qty) || 1);
  function partyHTML(t) {
    const L = stashOf(),
      P = onScene(),
      who = P.map(c => `<option value="${c.id}"${TS.partyWho === c.id ? ' selected' : ''}>${esc(c.name || 'Без имени')}</option>`).join(''),
      me = P.find(c => c.id === TS.partyWho) || P[0],
      bag = me ? bagOf(me) : [];
    return HTM`<h3>${esc(t.name)}</h3><p class="muted">Общий инвентарь партии${TS.store.camp ? ' этой кампании' : ''}: один и тот же на всех сценах. Кладут и берут персонажи, стоящие на сцене.</p>\
      <label class="f">Имя<input data-tt="name" value="${esc(t.name)}"></label>\
      <h4>${icon('u-party-stash')}В общем инвентаре <small class="muted">${L.length}</small></h4>${
        L.length
          ? HTM`<ul class="tb-loot">${L.map(
              (e, i) =>
                HTM`<li><span>${esc(e.it.name || 'Предмет')} <small class="muted">×${qtyOf(e.it)}${e.by ? ' · положил ' + esc(e.by) : ''}</small></span>\
                  <span class="row"><button type="button" class="btn ghost sm" data-tptake="${i}" title="Отдать выбранному ниже персонажу">Взять</button></span></li>`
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
      ${T.travel.html(t)}\
      <div class="row gap"><button type="button" class="btn danger sm" data-tdel="1">${icon('delete')}Убрать токен</button></div>\
      <p class="muted small">Убрать токен можно спокойно: инвентарь останется у кампании.</p>`;
  }
  // положить: предмет уходит от персонажа в общий инвентарь
  async function partyPut() {
    const ch = chars[($('[data-tpwho]', TS.root) || {}).value],
      i = Number(($('[data-tpi]', TS.root) || {}).value),
      bag = ch && bagOf(ch);
    if (!bag || !bag[i]) return;
    const copy = takeOut(bag, i, ($('[data-tpn]', TS.root) || {}).value),
      L = stashOf(),
      same = L.find(
        e =>
          e.sys === ch.system &&
          e.it.name === copy.name &&
          !e.it.mag &&
          !copy.mag &&
          JSON.stringify({ ...e.it, qty: 0, id: 0, uid: 0 }) === JSON.stringify({ ...copy, qty: 0, id: 0, uid: 0 })
      );
    if (same) same.it.qty = qtyOf(same.it) + copy.qty;
    else L.push({ it: copy, sys: ch.system, by: ch.name || '' });
    // сначала сразу пишется инвентарь стола, потом персонаж: при сбое между ними вещь не пропадет
    save(true);
    await api.charSave(ch);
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
      ch = chars[($('[data-tpwho]', TS.root) || {}).value];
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
    const n = Math.max(1, Math.min(qtyOf(e.it), Number(($('[data-tpn]', TS.root) || {}).value) || 1)),
      snap = clone({ data: ch.data, items: ch.items }); // у Fate предметы в ch.items, у остальных — в ch.data
    if (Conds.eng(e.sys) === Conds.eng(ch.system)) {
      const copy = { ...clone(e.it), qty: n };
      if ('id' in copy) copy.id = uid();
      if ('uid' in copy) copy.uid = uid();
      bagOf(ch).push(copy);
    } else {
      const S = await G$.Sys.get(ch.system),
        E = G$.Sys.eng(S);
      if (!E || !E.addItem) return toast('Предмет из другой системы: добавь его на листе вручную', 'bad');
      E.addItem(S, ch, { name: e.it.name, qty: n, price: Number(e.it.price || e.it.value) || 0 });
    }
    // из общего инвентаря — только когда персонаж записан: при сбое лист откатывается, вещь остается в общем
    try {
      await api.charSave(ch);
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
    save(true);
    panel();
    toast(`Общий инвентарь → ${ch.name}: ${e.it.name || 'предмет'}${n > 1 ? ' ×' + n : ''}`);
  }
  // раздача опыта персонажам сцены (по мотивам Monk's TokenBar): GURPS — очки персонажа, D&D — опыт на листе, остальные — счетчик опыта у персонажа
  function xpDialog() {
    const P = [...new Set(TS.sc.tokens.filter(t => t.charId && chars[t.charId]).map(t => chars[t.charId]))];
    if (!P.length) return toast('На сцене нет персонажей', 'bad');
    const cur = c => {
        const S = G$.Sys.now(c.system),
          e = S && S.engine;
        return e === 'gurps4'
          ? ['очков персонажа', Number(c.data.total) || 0]
          : e === 'dnd2024'
            ? ['опыта', Number(c.data.xp) || 0]
            : ['опыта', Number(c.xp) || 0];
      },
      box = G$.Rules.modal(
        HTM`<h2>Раздать опыт</h2><div class="row gap"><label class="f">Сколько<input type="number" id="xpN" value="1"></label>\
          <label class="chk small"><input type="checkbox" id="xpSplit"><span>поделить поровну (иначе каждому столько)</span>\
          </label></div>
        <table class="g-sk">${P.map(
          c =>
            HTM`<tr><td><label class="chk small"><input type="checkbox" data-xpc="${c.id}" checked><span>${esc(c.name)}</span>\
              </label></td><td class="muted">${cur(c)[1]} ${cur(c)[0]}</td></tr>`
        ).join('')}\
          </table>
        \
          <div class="row gap"><button type="button" class="btn" id="xpGo">Раздать</button></div>`
      );
    box.querySelector('#xpGo').onclick = async () => {
      const ids = [...box.querySelectorAll('[data-xpc]:checked')].map(x => x.dataset.xpc),
        total = Number(box.querySelector('#xpN').value) || 0;
      if (!ids.length || !total) return;
      const each = box.querySelector('#xpSplit').checked ? Math.floor(total / ids.length) : total;
      for (const id of ids) {
        const c = chars[id],
          S = await G$.Sys.get(c.system);
        if (S.engine === 'gurps4') {
          c.data.total = (Number(c.data.total) || 0) + each;
          // в журнал заработанных очков: лист показывает стартовые и заработанные отдельно
          (c.data.ptsLog = Array.isArray(c.data.ptsLog) ? c.data.ptsLog : []).push({
            when: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
            pts: each,
            why: 'Раздача опыта на столе',
          });
        } else if (S.engine === 'dnd2024') c.data.xp = (Number(c.data.xp) || 0) + each;
        else c.xp = (Number(c.xp) || 0) + each;
        await api.charSave(c);
      }
      (box.closest('#mdl') || box).remove();
      toast(`Опыт роздан: по ${each} — ${ids.length} персонажам`);
    };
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
    return HTM`<details class="tb-menu"${A.some(a => a.r) ? ' open' : ''}><summary>Ауры</summary><div>${[0, 1].map(i => row(A[i] || {}, i)).join('')}\
      <p class="muted small">Например, радиус заклинания, зона страха или свет факела для глаз ведущего.</p></div></details>`;
  }
  // хиты токена: статисту — число в его хитах, персонажу — урон через движок системы (лечение — на листе)
  function hpTok(t, n) {
    const ch = t.charId && chars[t.charId];
    if (!ch && t.hp && t.hp.max) {
      t.hp.v = Math.max(0, Math.min(t.hp.max, (Number(t.hp.v) || 0) + n));
      save();
      panel();
      draw();
      return toast(`${t.name}: ${t.hp.v} из ${t.hp.max}`);
    }
    const E = ch && engOf(t);
    if (ch && n < 0 && E && E.hurt) {
      E.hurt(G$.Sys.now(ch.system), ch.data, -n);
      api.charSave(ch);
      push();
      panel();
      draw();
      return toast(`${ch.name}: урон ${-n}`);
    }
    if (!ch) return toast(`У «${t.name || 'токена'}» не заданы хиты: задай их в панели токена`, 'bad');
    return toast('Лечение персонажа делается на листе', 'bad');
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
      api.charSave(ch);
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
      if (ch) api.charSave(ch);
      save();
      panel();
      draw();
      return toast(`${(ch && ch.name) || TS.sel.name || 'Токен'} — ${msg}`);
    }
    if (m[1] === 'mook') {
      const [, name, hp] = /^(.*?)\s*(\d+)?$/.exec(m[2].trim()),
        n = Number(hp) || 0;
      addToken({ name: name || 'Статист', ...(n ? { hp: { v: n, max: n } } : {}) });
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
  function versus(t) {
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
            ).join('')}\
            </select>\
            </label>`
          : HTM`<label class="f">${esc(S.q.name || 'Токен')}: значение<input type="number" data-vs="${k}" value="${kind === 'gurps' ? 10 : 0}">\
            </label>`,
      box = G$.Rules.modal(
        HTM`<h2>Встречный бросок</h2><div class="row gap">${pick(A, 'a')}${pick(D, 'b')}</div><div class="row gap"><button type="button" class="btn" data-vsgo="1">${icon('dice')}\
          Бросить</button>\
          </div><div data-vsout="1"></div><p class="small muted">${
            kind === 'gurps'
              ? 'GURPS, быстрое состязание: побеждает тот, у кого запас успеха больше (или провал меньше).'
              : kind === 'fate'
                ? 'Fate: 4dF + навык у каждого, разница — сдвиги.'
                : 'd20 + модификатор у каждого, побеждает больший итог.'
          }</p>`
      );
    box.addEventListener('click', e => {
      if (!e.target.closest('[data-vsgo]')) return;
      const one = (S, k) => {
        const el = $(`[data-vs="${k}"]`, box),
          c = S.L.find(x => x.name === el.value),
          v = c ? c.v : Number(el.value) || 0,
          nm = (S.q.name || 'Токен') + (c ? ' (' + c.name + ')' : '');
        if (kind === 'gurps') {
          const r = d6() + d6() + d6();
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
  function panel() {
    const sn = $('.tb-scn', TS.root);
    if (sn) sn.textContent = TS.sc ? TS.sc.name : '';
    const r = $('.tb-r', TS.root);
    if (r)
      r.innerHTML = HTM`<section class="tb-box">${tokenPanel()}</section><section class="tb-box">${combatPanel()}</section><section class="tb-box">${atkLogHTML()}</section>${questsHTML()}${clocksHTML()}\
        <section \
        class="tb-box"><input data-tcmd="1" placeholder="/r 2d6+3 · /hp -5 · /help" title="Команда и Enter. /help — список команд"></section>`;
    floorBar();
    const l = $('.tb-l', TS.root);
    if (!l) return;
    // раскрытые блоки настроек остаются раскрытыми после пересборки панели
    const was = new Set([...l.querySelectorAll('details[open] > summary')].map(x => x.textContent));
    l.innerHTML = `<section class="tb-box">${sceneList()}${sceneProps()}</section><section class="tb-box">${addPanel()}</section>`;
    l.querySelectorAll('details > summary').forEach(x => was.has(x.textContent) && (x.parentElement.open = true));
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
      H = TS.cv.clientHeight;
    TS.view.s = Math.min(W / TS.sc.w, H / TS.sc.h) * 0.95;
    TS.view.x = (W - TS.sc.w * TS.view.s) / 2;
    TS.view.y = (H - TS.sc.h * TS.view.s) / 2;
    draw();
  }
  function addToken(o) {
    const c = cell(),
      n = TS.sc.tokens.length;
    const t = { id: uid(), size: 1, x: (2 + (n % 8)) * c, y: (2 + Math.floor(n / 8)) * c, ...o };
    TS.sc.tokens.push(t);
    TS.sel = t;
    TS.dirtyVis = true;
    if (TS.sc.combat.on && !t.party) TS.sc.combat.list.push({ tid: t.id, side: t.charId ? 'Игроки' : 'Противники', acted: false });
    save();
    panel();
    draw();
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
      // маневр действует до своего следующего хода — в новом раунде выбирается заново
      delete t.man;
      // перезарядка: каждый раунд уходит на «Подготовку», пока не кончится время
      if (t.reload) {
        t.man = 'ready';
        t.reload.left -= 1;
        if (t.reload.left <= 0) reloadDone(t).then(msg => msg && (toast(msg), panel(), draw()));
      }
      if (r.length) {
        ended.push(`${t.name}: ${r.join(', ')}`);
        if (ch) api.charSave(ch);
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
    api.charSave(ch);
    draw();
    push();
  }

  return {
    hpTok,
    inCampScene,
    floors,
    floorNext,
    goScene,
    give,
    partyPut,
    partyTake,
    xpDialog,
    command,
    versus,
    panel,
    centerOn,
    fit,
    addToken,
    tickConds,
    resCharTrack,
  };
}
export { makePanels };
