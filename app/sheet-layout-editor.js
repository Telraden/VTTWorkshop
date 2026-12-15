import { Morph } from './ui-morph.js';
import { $, $$, HTM, THEMES, clone, esc, fontChoices, h, icon, toast, uid, askOk } from './util.js';
import { Sel } from './ui-select.js';
// Визуальный редактор шаблона листа: палитра, холст и сетка, перетаскивание и размер блоков, свойства, вкладки, меню правого щелчка, библиотека шаблонов
// VTT Workshop © Sardor Isakhodjaev. Вынесено из sheet-layout.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeEditor(X) {
  // ---------- редактор ----------
  // какие разделы редактора раскрыты (помнится, пока открыто приложение): по умолчанию видно только «Добавить на лист»
  const TED_OPEN = { lib: false, add: true, set: false };
  function editor(root, ctx, getT, setT, opts) {
    // opts: {kind, onChange(t), library:{list, apply, saveAs, exportT, importT, remove}, extraProps(it)}
    let t = getT(),
      pageId = t.pages[0].id,
      sel = null,
      multi = new Set(),
      hist = [JSON.stringify(t)],
      hpos = 0,
      libList = [];
    const commit = (push = true) => {
      if (push) {
        hist = hist.slice(0, hpos + 1);
        hist.push(JSON.stringify(t));
        if (hist.length > 80) hist.shift();
        hpos = hist.length - 1;
      }
      setT(t);
      draw();
    };
    const page = () => t.pages.find(p => p.id === pageId) || t.pages[0];
    const item = id => page().items.find(i => i.id === id);
    async function loadLib() {
      libList = await opts.library.list();
      draw();
    }

    function propsPanel() {
      const it = sel && item(sel);
      const field = (pp, val, attr) => {
        const v = val ?? pp.d ?? '';
        if (pp.t === 'select')
          return HTM`<label class="f">${pp.l}<select ${attr}>${pp.o
            .map(([k, l]) => `<option value="${k}"${String(v) === String(k) ? ' selected' : ''}>${l}</option>`)
            .join('')}\
            </select>\
            </label>`;
        if (pp.t === 'area') return `<label class="f">${pp.l}<textarea rows="4" ${attr}>${esc(v)}</textarea></label>`;
        if (pp.t === 'check') return `<label class="chk"><input type="checkbox" ${attr}${v ? ' checked' : ''}><span>${pp.l}</span></label>`;
        if (pp.t === 'color')
          return HTM`<label class="f">${pp.l}<span class="row gap"><input type="color" ${attr} value="${esc(v || '#000000')}"><button type="button" class="x" data-clr="${attr.match(/data-\w+="([^"]+)"/)[1]}\
            " \
            data-tip="Сбросить" aria-label="Сбросить">×</button>\
            </span></label>`;
        if (pp.t === 'image')
          return HTM`<label class="f">${pp.l}<span class="row gap"><button type="button" class="btn ghost" data-pimg="${pp.k}">Выбрать…</button>${
            v ? '<button type="button" class="x" data-pimgx="' + pp.k + '">×</button>' : ''
          }\
            </span>\
            </label>`;
        return HTM`<label class="f">${pp.l}<input ${pp.t === 'number' ? 'type="number"' : ''} ${attr} value="${esc(v)}">${pp.hint ? `<small>${esc(pp.hint)}</small>` : ''}\
          </label>`;
      };
      const tabOpts = () =>
        t.pages
          .filter(p => p.id !== pageId)
          .map(p => `<option value="${p.id}">${esc(p.title)}</option>`)
          .join('');
      const copyTo = () =>
        t.pages.length > 1
          ? HTM`<div class="row gap copyto"><label class="f">Вкладка<select id="copyPg">${tabOpts()}</select></label>\
            <button type="button" class="btn ghost sm" data-copyto="1">Скопировать туда</button>\
            <button type="button" class="btn ghost sm" data-moveto="1">Перенести туда</button></div>`
          : '';
      if (multi.size > 1)
        return HTM`<h3>Выбрано блоков: ${multi.size}</h3><p class="muted">Shift+щелчок добавляет или убирает блок. Выбранные блоки двигаются вместе.</p>
        \
          ${
            t.mode === 'canvas'
              ? HTM`<div class="pal"><button type="button" class="pal-i" data-al="left">По левому краю</button><button type="button" class="pal-i" data-al="top">По верху</button>\
                <button type="button" class="pal-i" data-al="w">Одна ширина</button><button type="button" class="pal-i" data-al="h">Одна высота</button>\
                <button type="button" class="pal-i" data-al="vstack">Столбиком</button></div>`
              : ''
          }\
          
        \
          ${copyTo()}<button type="button" class="btn danger sm" data-mdel="1">Убрать выбранные с листа</button>`;
      if (it) {
        const def = X.W[it.type] || { props: [], name: it.type };
        const common = [
          { k: 'title', l: 'Свой заголовок', t: 'text' },
          { k: 'hideTitle', l: 'Скрыть заголовок', t: 'check' },
          { k: 'frame', l: 'Рамка и фон', t: 'check', d: def.frame !== false },
          { k: 'bg', l: 'Цвет фона', t: 'color' },
          { k: 'color', l: 'Цвет текста', t: 'color' },
          { k: 'fs', l: 'Размер текста, %', t: 'number', d: 100 },
          // шрифт блока: любой встроенный или установленный; кавычки одинарные — значение уходит в атрибуты value и style
          {
            k: 'font',
            l: 'Шрифт',
            t: 'select',
            o: [['', 'Как у листа'], ...fontChoices().map(([f, n]) => [f.replace(/"/g, "'").replace(/[<>&]/g, ''), esc(n)])],
            d: '',
          },
          {
            k: 'align',
            l: 'Выравнивание',
            t: 'select',
            o: [
              ['', 'Как в теме'],
              ['left', 'Слева'],
              ['center', 'По центру'],
              ['right', 'Справа'],
              ['justify', 'По ширине'],
            ],
            d: '',
          },
        ];
        const unit = t.mode === 'grid' ? 'клеток' : 'мм';
        // сверху — то, что меняют чаще всего; цвета, место и перенос на вкладку свернуты (место и размер задаются мышью)
        const quick = common.slice(0, 3),
          look = common.slice(3),
          F = pp => field(pp, it.p[pp.k], `data-pp="${pp.k}"`);
        return HTM`<h3>${esc(def.name)}</h3>
          ${quick.map(F).join('')}
          ${def.props.length ? `<h4 class="ted-h">Содержимое</h4>${def.props.map(F).join('')}` : ''}
          ${opts.extraProps ? opts.extraProps(it) : ''}
          <details class="pickbox"${TED_OPEN.look ? ' open' : ''} data-tedk="look"><summary>Цвета и текст</summary>${look.map(F).join('')}</details>
          <details class="pickbox"${TED_OPEN.geo ? ' open' : ''} data-tedk="geo"><summary>Место и размер</summary><div class="grid2 small">${[
            'x',
            'y',
            'w',
            'h',
          ]
            .map(
              k =>
                HTM`<label class="f">${{ x: 'Слева', y: 'Сверху', w: 'Ширина', h: 'Высота' }[k]}, ${unit}<input type="number" min="${k === 'w' || k === 'h' ? 1 : 0}" data-geo="${k}" value="${it[k]}"></label>`
            )
            .join('')}</div>${
            t.mode === 'canvas'
              ? '<div class="row gap"><button type="button" class="btn ghost sm" data-z="up">Выше слоем</button><button type="button" class="btn ghost sm" data-z="down">Ниже слоем</button></div>'
              : ''
          }</details>
          ${t.pages.length > 1 ? `<details class="pickbox"${TED_OPEN.move ? ' open' : ''} data-tedk="move"><summary>Блок на другой вкладке</summary>${copyTo()}</details>` : ''}
          <div class="row gap ted-act"><button type="button" class="btn ghost sm" data-dup="1">Дублировать здесь</button>\
          <button type="button" class="btn ghost sm" data-wdel="${it.id}">Убрать с листа</button></div>`;
      }
      const pg = page();
      return HTM`<h3>Вкладка</h3><label class="f">Название<input data-pgk="title" value="${esc(pg.title)}"></label>
        <label class="chk"><input type="checkbox" data-pgk="wide"${pg.wide ? ' checked' : ''}><span>На всю ширину</span></label>
        <p class="muted small">Вкладка листа займет всю ширину окна, без полей по бокам.</p>
        ${field({ k: 'bg', l: 'Цвет фона', t: 'color' }, pg.bg, 'data-pgk="bg"')}
        <label class="f">Фоновая картинка<span class="row gap">\
        <button type="button" class="btn ghost" data-pgimg="1">Выбрать…</button>${
          pg.bgImg ? '<button type="button" class="x" data-pgimgx="1">×</button>' : ''
        }</span>\
        </label>
        <details class="ted-set"${TED_OPEN.set ? ' open' : ''} data-tedk="set"><summary>Настройки макета</summary><label class="f">Название<input data-tk="name" value="${esc(t.name)}"></label>${
          opts.kind === 'screen'
            ? `<label class="chk"><input type="checkbox" data-tk="sideArt"${t.sideArt === false ? '' : ' checked'}><span>Эмблемы класса и расы в поле слева</span></label>
        <p class="muted small">На широком экране, если на листе нет блока «Эмблемы класса и расы». Блок ставится из «Текст и картинки».</p>`
            : ''
        }
        <label class="f">Раскладка<select data-tk="mode">\
        <option value="grid"${t.mode === 'grid' ? ' selected' : ''}>Сетка (экран, телефон)</option><option value="canvas"${t.mode === 'canvas' ? ' selected' : ''}\
        >Холст \
        A4 (печать)</option>\
        </select></label>
        ${
          t.mode === 'grid'
            ? HTM`<div class="grid2 small"><label class="f">Колонок<input type="number" min="2" max="24" data-tk="cols" value="${t.cols}">\
              </label><label class="f">Высота клетки, px<input type="number" min="16" max="120" data-tk="row" value="${t.row}">\
              </label></div>`
            : HTM`<div class="grid2 small"><label class="f">Поля, мм<input type="number" min="0" max="30" data-tpm="m" value="${t.page.m}">\
              </label><label class="f">Шаг привязки, мм<input type="number" min="1" max="20" data-tk="snap" value="${t.snap || 2}">\
              </label></div><label class="f">Масштаб содержимого, %<input type="number" min="30" max="150" data-tk="pz" value="${t.pz || 62}">\
              </label><label class="chk"><input type="checkbox" data-tk="autofit"${t.autofit === false ? '' : ' checked'}><span>Ужимать текст, если блок не влезает</span>\
              </label>`
        }\
        
        \
        <label class="f">Тема<select data-tk="theme">\
        <option value="">Как у персонажа</option>${THEMES.map(
          x => `<option value="${x.id}"${t.theme === x.id ? ' selected' : ''}>${x.name}</option>`
        ).join('')}</select>\
        </label>
        <label class="f">Базовый шрифт, px<input type="number" min="11" max="22" data-tk="font" value="${t.font || 16}">\
        </label></details>
        <p class="muted small">Правый щелчок по блоку или вкладке — быстрые действия. </p><p class="muted">Выдели блок на листе, чтобы настроить его. Перетаскивай за любое место, размер меняй за правый нижний угол.</p>`;
    }
    // вид листа «Старый / Новый» (GURPS и АвПП) — над «Готовыми макетами», всегда на виду
    function viewPanel() {
      // вид листа «Старый / Новый» (GURPS и АвПП): весь лист — тело, шапка, очки, «Избранное»; другого переключателя нет
      const V = opts.view,
        vw = V ? V.get() : '';
      return V
        ? `<h3>Вид листа</h3><div class="ted-seg ted-view" role="group" aria-label="Вид листа">${[
            ['', 'Старый', 'Старый вид: лист с вкладками'],
            ['witcher', 'Новый', 'Новый вид: манекен, слоты, сетка вещей, листание разделов'],
          ]
            .map(
              ([k, n, ti]) =>
                `<button type="button" data-tview="${k}" aria-pressed="${vw === k}" data-tip="${ti}"${vw === k ? ' class="on"' : ''}>${n}</button>`
            )
            .join('')}</div><p class="muted small">Новый вид — для листа на экране; раскладка блоков ниже — для старого.</p>`
        : '';
    }
    // готовые макеты: одна строка пояснения по виду макета (окончание id встроенного: gurps-tabs, dnd-fight…) и мини-схема
    // первой вкладки; пометка «сетка / A4» убрана (решение автора 14.12.2026)
    const LIB_H = {
      tabs: 'Лист по вкладкам, вид по умолчанию',
      'tabs-prev': 'Как было до версии 0.036h: вкладок больше, блоки мельче',
      one: 'Все блоки подряд на одной странице, без вкладок',
      short: 'Главное для игры на одном экране',
      fight: 'Для боя: защита, атаки, модификаторы',
      play: 'Главное для игры на одном экране: атрибуты, защита, атаки, навыки, заклинания',
      wide: 'Вкладки на всю ширину экрана, блоки в 2–3 колонки',
      inv: 'Только снаряжение и нагрузка',
      mini: 'Маленькая карточка: главное, атаки, защита и состояния — для ведущего рядом со столом',
      print: 'Заполненный лист для печати на A4',
      blank: 'Пустой бланк для печати, заполняется от руки',
    };
    const libKind = x =>
      x.builtin ? (String(x.id).match(/-(tabs-prev|tabs|one|short|fight|play|wide|inv|mini|print|blank)$/) || [])[1] : '';
    // под названием — только то, чего в названии нет: «По умолчанию» и «Свой макет»; пояснение вида — в подсказке
    const libShort = x => (!x.builtin ? 'Свой макет' : libKind(x) === 'tabs' ? 'По умолчанию' : '');
    const libHint = x => {
      const P = (x.pages || []).map(p => p.title).filter(Boolean);
      return [LIB_H[libKind(x)] || '', P.length > 1 ? 'Вкладки: ' + P.join(', ') : P.length ? 'Вкладка: ' + P[0] : '']
        .filter(Boolean)
        .join('. ');
    };
    const libPrev = x => {
      const pg = (x.pages || [])[0];
      if (!pg || !(pg.items || []).length) return '<span class="lib-pv" aria-hidden="true"></span>';
      const grid = x.mode === 'grid',
        W = grid ? x.cols || 12 : (x.page && x.page.w) || 210,
        H = grid ? Math.max(...pg.items.map(i => i.y + i.h)) : (x.page && x.page.h) || 297;
      return `<svg class="lib-pv" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet" aria-hidden="true">${pg.items
        .map(i => `<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" rx="${grid ? 0.25 : 2}"/>`)
        .join('')}</svg>`;
    };
    function libPanel() {
      const mine = libList.filter(x => !x.builtin),
        orig = libList.filter(x => x.builtin && !x.old),
        // «Старые» (решение автора 14.12.2026): прежний вид, «Краткий» и «Боевой» (их заменил «Игровой»), у GURPS и АвПП —
        // «Инвентарь»; в списке не удалены — свернутой строкой, у кого выбран, работает как был
        olds = libList.filter(x => x.builtin && x.old);
      const row = x =>
        HTM`<li class="lib-row"><button type="button" class="tx-sec lib-b" data-apply="${x.id}" data-tip="${esc(libHint(x))}">${libPrev(x)}\
          <span class="lib-t">${esc(x.name)}${libShort(x) ? `<small>${esc(libShort(x))}</small>` : ''}</span></button>${
            x.builtin
              ? ''
              : HTM`<span class="tx-ord"><button type="button" data-texp="${x.id}" data-tip="В файл" aria-label="В файл">⇩</button><button type="button" data-trm="${x.id}" data-tip="Удалить" aria-label="Удалить">×</button>\
                </span>`
          }\
          </li>`;
      return HTM`<h3>Готовые</h3><ul class="tx-list">${orig.map(row).join('') || '<li class="muted">Нет</li>'}</ul>${
        olds.length
          ? HTM`<details class="lib-old"${TED_OPEN.libOld ? ' open' : ''} data-tedk="libOld"><summary>Старые <small>${olds.length}</small></summary><ul class="tx-list">${olds.map(row).join('')}</ul></details>`
          : ''
      }
        <h3>Мои</h3>\
        <ul class="tx-list">${mine.map(row).join('') || '<li class="muted">Пока нет. Сохрани текущий.</li>'}</ul>
        <div class="row gap">\
        <button type="button" class="btn" data-lib="save">Сохранить текущий</button><button type="button" class="btn ghost" data-lib="import">Из файла</button>\
        </div>${
          opts.library.reset
            ? `<div class="row gap ted-reset"><button type="button" class="btn ghost" data-lib="reset" data-tip="Данные персонажа не меняются">Сбросить макет к новому виду</button></div>`
            : ''
        }`;
    }
    function draw() {
      t = getT();
      const pg = page();
      // палитра: поиск по названию и сворачиваемые группы (раскрыта первая, остальные — по щелчку; состояние помнится)
      const groups =
        `<input class="pal-q" type="search" placeholder="Найти блок или элемент" aria-label="Поиск в палитре">` +
        X.GROUPS.map((g, gi) => {
          const l = Object.values(X.W).filter(w => w.group === g && (!w.system || w.system === ctx.sys.id || w.system === ctx.sys.engine));
          const key = 'g' + gi;
          if (TED_OPEN[key] === undefined) TED_OPEN[key] = gi === 0;
          return l.length
            ? HTM`<details class="pal-g"${TED_OPEN[key] ? ' open' : ''} data-tedk="${key}"><summary>${g} <small>${l.length}</small></summary><div class="pal">${l
                .map(
                  w =>
                    `<button type="button" class="pal-i" data-add="${w.type}" data-tip="Нажми или перетащи на лист">${esc(w.name)}</button>`
                )
                .join('')}\
              </div></details>`
            : '';
        }).join('');
      Morph.html(
        root,
        HTM`<div class="ted">
        <aside class="ted-l"><div class="ted-seg"><button type="button" class="${opts.kind === 'screen' ? 'on' : ''}" data-kind="screen">Экран</button>\
          <button type="button" class="${opts.kind === 'print' ? 'on' : ''}" data-kind="print">Печать</button>${
            opts.look ? '<button type="button" data-kind="look">Оформление</button>' : ''
          }</div>${viewPanel()}
          <details${TED_OPEN.lib ? ' open' : ''} data-tedk="lib">\
          <summary>Готовые макеты</summary>${libPanel()}</details>
          <details${TED_OPEN.add ? ' open' : ''} data-tedk="add"><summary>Добавить на лист</summary>${groups}</details>\
          ${opts.leftExtra ? `<div data-tedx="1">${opts.leftExtra()}</div>` : ''}</aside>
        <section class="ted-c"><div class="ted-bar"><nav class="stabs ed">${t.pages
          .map(p => `<button type="button" class="stab${p === pg ? ' on' : ''}" data-pgsel="${p.id}">${esc(p.title)}</button>`)
          .join('')}\
          <button \
          type="button" class="stab add" data-pgadd="1" data-tip="Новая вкладка" aria-label="Новая вкладка">+</button>\
          </nav>
          <span class="row gap"><button type="button" class="x" data-undo="1" data-tip="Отменить (Ctrl+Z)" aria-label="Отменить"${hpos ? '' : ' disabled'}>${icon('undo')}\
          </button>\
          <button type="button" class="x" data-redo="1" data-tip="Повторить (Ctrl+Y)" aria-label="Повторить"${hpos < hist.length - 1 ? '' : ' disabled'}>${icon('redo')}</button>
          \
          <span class="muted small">Вкладка:</span>\
          <button type="button" class="x" data-pgl="-1" data-tip="Вкладку левее" aria-label="Вкладку левее">←</button><button type="button" class="x" data-pgl="1" data-tip="Вкладку правее" aria-label="Вкладку правее">→</button>\
          <button type="button" class="x" data-pgdel="1" data-tip="Удалить вкладку" aria-label="Удалить вкладку">${icon('delete')}</button></span></div>
          ${
            t.mode === 'canvas'
              ? HTM`<div class="ted-zoom"><span class="muted small">Вид:</span>${[
                  ['fit', 'По ширине'],
                  ['0.5', '50%'],
                  ['0.75', '75%'],
                  ['1', '100%'],
                ]
                  .map(([k, n]) => `<button type="button" class="pal-i${X.edZoom() === k ? ' on' : ''}" data-edz="${k}">${n}</button>`)
                  .join('')}\
                </div>`
              : ''
          }\
          
          \
          <div class="ted-stage ${t.mode}">${X.pageHTML(t, pg, ctx, true)}</div>\
          </section>
        <aside class="ted-r">${propsPanel()}</aside></div>`
      );
      multi = new Set([...multi].filter(id => item(id)));
      if (sel && !item(sel)) sel = null;
      if (sel) multi.add(sel);
      multi.forEach(m => {
        const el = $(`[data-wid="${m}"]`, root);
        if (el) el.classList.add('sel');
      });
      if (t.mode === 'canvas') {
        applyZoom();
        X.markOver(root);
      }
    }

    // --- перетаскивание ---
    let drag = null;
    function applyZoom() {
      const st = $('.ted-stage', root),
        pgEl = st && $('.cvp', st);
      if (!pgEl) return;
      pgEl.style.zoom = '';
      const z = X.edZoom();
      if (z === 'fit') {
        const avail = st.clientWidth - 34,
          w = pgEl.getBoundingClientRect().width;
        pgEl.style.zoom = w > avail ? String(Math.max(0.3, avail / w)) : '';
      } else pgEl.style.zoom = z;
    }
    function geomGrid(gridEl) {
      const r = gridEl.getBoundingClientRect(),
        cs = getComputedStyle(gridEl),
        gap = parseFloat(cs.columnGap) || 0,
        rgap = parseFloat(cs.rowGap) || 0;
      const cw = (r.width - gap * (t.cols - 1)) / t.cols;
      const rows = cs.gridTemplateRows
        .split(' ')
        .map(parseFloat)
        .filter(n => !isNaN(n));
      const tops = [];
      let y = r.top;
      for (const h of rows) {
        tops.push([y, h]);
        y += h + rgap;
      }
      const rowAt = py => {
        for (let i = 0; i < tops.length; i++) if (py < tops[i][0] + tops[i][1] + rgap / 2) return i;
        return tops.length + Math.floor((py - y) / (t.row + rgap));
      };
      return { r, cw, gap, colAt: px => Math.floor((px - r.left) / (cw + gap)), rowAt };
    }
    function startDrag(e, kind, id, newType) {
      const stage = $('.tg, .cvp', root);
      if (!stage) return;
      drag = { kind, id, newType, sx: e.clientX, sy: e.clientY, moved: false, stage };
      const it = id && item(id);
      if (it) {
        drag.orig = { ...it };
        drag.el = $(`[data-wid="${id}"]`, root);
      }
      if (t.mode === 'grid') {
        drag.g = geomGrid(stage);
        if (it) {
          drag.offC = drag.g.colAt(e.clientX) - it.x;
          drag.offR = drag.g.rowAt(e.clientY) - it.y;
        }
      } else {
        drag.mm = stage.getBoundingClientRect().width / t.page.w;
        drag.pr = stage.getBoundingClientRect();
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, { once: true });
    }
    function ghostAt(x, y, w, h) {
      let ph = $('.w-ph', drag.stage);
      if (!ph) {
        ph = document.createElement('div');
        ph.className = 'w-ph';
        drag.stage.appendChild(ph);
      }
      if (t.mode === 'grid') {
        ph.style.gridColumn = `${x + 1} / span ${w}`;
        ph.style.gridRow = `${y + 1} / span ${h}`;
      } else Object.assign(ph.style, { left: x + 'mm', top: y + 'mm', width: w + 'mm', height: h + 'mm' });
    }
    function target(e) {
      const it = drag.id ? item(drag.id) : null,
        def = X.W[drag.newType || (it && it.type)];
      if (t.mode === 'grid') {
        const g = drag.g;
        const w0 = it ? it.w : Math.min(t.cols, def.size.w),
          h0 = it ? it.h : def.size.h;
        if (drag.kind === 'resize')
          return {
            x: it.x,
            y: it.y,
            w: Math.max(1, Math.min(t.cols - it.x, g.colAt(e.clientX) - it.x + 1)),
            h: Math.max(1, g.rowAt(e.clientY) - it.y + 1),
          };
        const x = Math.max(0, Math.min(t.cols - w0, g.colAt(e.clientX) - (drag.offC || 0))),
          y = Math.max(0, g.rowAt(e.clientY) - (drag.offR || 0));
        return { x, y, w: w0, h: h0 };
      }
      const s = t.snap || 2,
        snap = v => Math.round(v / s) * s,
        mm = drag.mm;
      if (drag.kind === 'resize')
        return magnet(
          {
            x: it.x,
            y: it.y,
            w: Math.max(4, snap(drag.orig.w + (e.clientX - drag.sx) / mm)),
            h: Math.max(4, snap(drag.orig.h + (e.clientY - drag.sy) / mm)),
          },
          true
        );
      if (it)
        return magnet(
          {
            x: Math.max(0, Math.min(t.page.w - it.w, snap(drag.orig.x + (e.clientX - drag.sx) / mm))),
            y: Math.max(0, Math.min(t.page.h - it.h, snap(drag.orig.y + (e.clientY - drag.sy) / mm))),
            w: it.w,
            h: it.h,
          },
          false
        );
      const w = def.csize.w,
        h = def.csize.h;
      return {
        x: Math.max(0, Math.min(t.page.w - w, snap((e.clientX - drag.pr.left) / mm - w / 2))),
        y: Math.max(0, Math.min(t.page.h - h, snap((e.clientY - drag.pr.top) / mm - 8))),
        w,
        h,
      };
    }
    // направляющие: край или центр блока липнет к краям и центрам соседей и полей страницы (до 2 мм)
    function magnet(g, resize) {
      const others = page().items.filter(x => x.id !== drag.id && !multi.has(x.id)),
        P = t.page,
        th = 2;
      const xs = [P.m, P.w - P.m, P.w / 2, ...others.flatMap(o => [o.x, o.x + o.w, o.x + o.w / 2])],
        ys = [P.m, P.h - P.m, P.h / 2, ...others.flatMap(o => [o.y, o.y + o.h, o.y + o.h / 2])];
      const best = (vals, cands) => {
        let b = null;
        for (const [v] of vals)
          for (const c of cands) {
            const d = Math.abs(v - c);
            if (d <= th && (!b || d < b.d)) b = { d, shift: c - v, at: c };
          }
        return b;
      };
      const bx = best(
          resize
            ? [[g.x + g.w, 0]]
            : [
                [g.x, 0],
                [g.x + g.w, 0],
                [g.x + g.w / 2, 0],
              ],
          xs
        ),
        by = best(
          resize
            ? [[g.y + g.h, 0]]
            : [
                [g.y, 0],
                [g.y + g.h, 0],
                [g.y + g.h / 2, 0],
              ],
          ys
        );
      if (bx) {
        if (resize) g.w += bx.shift;
        else g.x += bx.shift;
      }
      if (by) {
        if (resize) g.h += by.shift;
        else g.y += by.shift;
      }
      $$('.w-guide', drag.stage).forEach(x => x.remove());
      if (bx) drag.stage.appendChild(h(`<div class="w-guide v" style="left:${bx.at}mm"></div>`));
      if (by) drag.stage.appendChild(h(`<div class="w-guide hz" style="top:${by.at}mm"></div>`));
      return g;
    }
    function onMove(e) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
      drag.moved = true;
      document.body.classList.add('dragging');
      const inside = (() => {
        const r = drag.stage.getBoundingClientRect();
        return e.clientX >= r.left - 40 && e.clientX <= r.right + 40 && e.clientY >= r.top - 40 && e.clientY <= r.bottom + 400;
      })();
      if (drag.newType && !inside) {
        const ph = $('.w-ph', drag.stage);
        if (ph) ph.remove();
        drag.tgt = null;
        return;
      }
      drag.tgt = target(e);
      ghostAt(drag.tgt.x, drag.tgt.y, drag.tgt.w, drag.tgt.h);
      if (drag.el) drag.el.classList.add('ghost');
    }
    function onUp(e) {
      window.removeEventListener('pointermove', onMove);
      document.body.classList.remove('dragging');
      $$('.w-guide', root).forEach(x => x.remove());
      const d = drag;
      drag = null;
      if (!d) return;
      if (!d.moved) {
        if (d.newType) addItem(d.newType);
        if (d.again) {
          sel = null;
          multi = new Set();
          draw();
        }
        return;
      }
      if (!d.tgt) return draw();
      if (d.newType) {
        const it = mk(d.newType, d.tgt);
        page().items.push(it);
        if (t.mode === 'grid') X.settle(page().items, it);
        sel = it.id;
        return commit();
      }
      const it = item(d.id),
        dx = d.tgt.x - it.x,
        dy = d.tgt.y - it.y;
      Object.assign(it, d.tgt);
      if (d.kind === 'move' && multi.size > 1 && multi.has(it.id))
        page()
          .items.filter(x => multi.has(x.id) && x !== it)
          .forEach(x => {
            if (t.mode === 'grid') {
              x.x = Math.max(0, Math.min(t.cols - x.w, x.x + dx));
              x.y = Math.max(0, x.y + dy);
            } else {
              x.x = Math.max(0, Math.min(t.page.w - x.w, x.x + dx));
              x.y = Math.max(0, Math.min(t.page.h - x.h, x.y + dy));
            }
          });
      if (t.mode === 'grid') X.settle(page().items, it);
      commit();
    }
    function mk(type, g) {
      const def = X.W[type];
      const p = {};
      (def.props || []).forEach(pp => {
        if (pp.d !== undefined) p[pp.k] = pp.d;
      });
      return { id: uid(), type, p, ...g };
    }
    function addItem(type) {
      const def = X.W[type];
      let g;
      if (t.mode === 'grid') g = { x: 0, y: X.freeY(page().items), w: Math.min(t.cols, def.size.w), h: def.size.h };
      else {
        const y = page().items.reduce((m, it) => Math.max(m, it.y + it.h), t.page.m);
        g = { x: t.page.m, y: Math.min(y + 2, t.page.h - def.csize.h), w: def.csize.w, h: def.csize.h };
      }
      const it = mk(type, g);
      page().items.push(it);
      sel = it.id;
      commit();
      const el = $(`[data-wid="${it.id}"]`, root);
      if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    root.onpointerdown = e => {
      if (e.button !== 0) return;
      const rs = e.target.closest('[data-rs]');
      if (rs) {
        e.preventDefault();
        sel = rs.dataset.rs;
        return startDrag(e, 'resize', rs.dataset.rs);
      }
      const pal = e.target.closest('[data-add]');
      if (pal) {
        e.preventDefault();
        return startDrag(e, 'move', null, pal.dataset.add);
      }
      const w = e.target.closest('.ted-stage [data-wid]');
      if (w && !e.target.closest('[data-wdel]')) {
        e.preventDefault();
        const id = w.dataset.wid,
          // повторный щелчок по единственному выбранному блоку без сдвига — снять выбор (ui-select.js, 15.12.2026)
          again = !e.shiftKey && !e.ctrlKey && !e.metaKey && sel === id && multi.size <= 1;
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          if (multi.has(id)) multi.delete(id);
          else multi.add(id);
          if (sel && !multi.has(sel) && multi.size) multi.add(sel);
          sel = multi.size ? [...multi].pop() : null;
        } else if (!multi.has(id)) {
          multi = new Set([id]);
          sel = id;
        } else sel = id;
        $$('.w.sel', root).forEach(x => x.classList.remove('sel'));
        multi.forEach(m => {
          const el = $(`[data-wid="${m}"]`, root);
          if (el) el.classList.add('sel');
        });
        $('.ted-r', root).innerHTML = propsPanel();
        if (e.shiftKey || e.ctrlKey || e.metaKey) return;
        startDrag(e, 'move', id);
        if (drag) drag.again = again;
        return;
      }
      if (e.target.closest('.ted-stage') && !e.target.closest('[data-wid]')) {
        if (sel || multi.size) {
          sel = null;
          multi = new Set();
          draw();
        }
      }
    };
    // поиск в палитре: показывает подходящие кнопки и раскрывает их группы
    root.addEventListener('input', e => {
      if (!e.target.classList || !e.target.classList.contains('pal-q')) return;
      const q = e.target.value.trim().toLowerCase();
      $$('.pal-g', root).forEach(g => {
        let n = 0;
        $$('.pal-i', g).forEach(b => {
          const ok = !q || b.textContent.toLowerCase().includes(q);
          b.hidden = !ok;
          if (ok) n++;
        });
        g.hidden = !n;
        if (q) g.open = n > 0;
      });
    });
    root.addEventListener(
      'toggle',
      e => {
        const k = e.target.dataset && e.target.dataset.tedk;
        if (k) TED_OPEN[k] = e.target.open;
      },
      true
    );
    // правый щелчок: быстрые действия с блоком или вкладкой. Кнопки меню несут те же data-атрибуты, что и кнопки панелей,
    // поэтому их разбирает общий обработчик щелчка ниже.
    const ctxOff = () => $$('.ted-ctx', root).forEach(x => x.remove());
    root.oncontextmenu = e => {
      const w = e.target.closest('.w[data-wid]'),
        tb = e.target.closest('.stab[data-pgsel]');
      if (!w && !tb) return ctxOff();
      e.preventDefault();
      ctxOff();
      let html;
      if (w) {
        sel = w.dataset.wid;
        multi.clear();
        const it = item(sel),
          p = it.p || {},
          def = X.W[it.type],
          fr = p.frame ?? (def ? def.frame !== false : true);
        html = HTM`<button type="button" data-dup="1">Дублировать здесь</button>\
          <button type="button" data-ctxp="hideTitle">${p.hideTitle ? 'Показать заголовок' : 'Скрыть заголовок'}</button>\
          <button type="button" data-ctxp="frame" data-ctxv="${fr ? 0 : 1}">${fr ? 'Убрать рамку' : 'Вернуть рамку'}</button>\
          <button type="button" class="bad" data-wdel="${it.id}">Убрать с листа</button>`;
        $$('.w.sel', root).forEach(x => x.classList.remove('sel'));
        w.classList.add('sel');
        const pr = $('.ted-r', root);
        if (pr) pr.innerHTML = propsPanel();
      } else {
        if (tb.dataset.pgsel !== page().id) tb.click();
        html = HTM`<button type="button" data-pgl="-1">Вкладку левее</button><button type="button" data-pgl="1">Вкладку правее</button>\
          <button type="button" class="bad" data-pgdel="1">Удалить вкладку</button>`;
      }
      const m = h(`<div class="ted-ctx" role="menu">${html}</div>`);
      $('.ted', root).append(m);
      m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + 'px';
      m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + 'px';
    };
    root.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      // свой раздел вызывающего экрана (opts.leftExtra) — его кнопки разбирает он сам
      if (b.closest('[data-tedx]')) return opts.onLeft && opts.onLeft(e, b);
      const pg = page();
      if (b.dataset.kind && b.dataset.kind !== opts.kind) return opts.switchKind(b.dataset.kind);
      if (b.dataset.copyto || b.dataset.moveto) {
        const dst = t.pages.find(p => p.id === $('#copyPg', root).value);
        if (!dst) return;
        const ids = multi.size ? [...multi] : [sel];
        const src = pg.items.filter(x => ids.includes(x.id));
        const base = t.mode === 'grid' ? X.freeY(dst.items) - Math.min(...src.map(x => x.y)) : 0;
        src.forEach(x => {
          const n = clone(x);
          n.id = uid();
          n.y += base;
          dst.items.push(n);
        });
        if (b.dataset.moveto) {
          pg.items = pg.items.filter(x => !ids.includes(x.id));
          sel = null;
          multi = new Set();
        }
        toast((b.dataset.moveto ? 'Перенесено' : 'Скопировано') + ' на «' + dst.title + '»');
        return commit();
      }
      if (b.dataset.mdel) {
        pg.items = pg.items.filter(x => !multi.has(x.id));
        sel = null;
        multi = new Set();
        return commit();
      }
      if (b.dataset.al) {
        const L = pg.items.filter(x => multi.has(x.id));
        const a = b.dataset.al,
          f = L[0];
        if (a === 'left') L.forEach(x => (x.x = Math.min(...L.map(y => y.x))));
        if (a === 'top') L.forEach(x => (x.y = Math.min(...L.map(y => y.y))));
        if (a === 'w') L.forEach(x => (x.w = f.w));
        if (a === 'h') L.forEach(x => (x.h = f.h));
        if (a === 'vstack') {
          L.sort((p, q) => p.y - q.y);
          let y = L[0].y;
          L.forEach(x => {
            x.x = L[0].x;
            x.y = y;
            y += x.h + (t.snap || 2);
          });
        }
        return commit();
      }
      if (b.dataset.ctxp) {
        const it = item(sel);
        if (!it) return;
        it.p = it.p || {};
        if (b.dataset.ctxp === 'frame') it.p.frame = b.dataset.ctxv === '1';
        else it.p[b.dataset.ctxp] = !it.p[b.dataset.ctxp];
        return commit();
      }
      if (b.dataset.wdel) {
        pg.items = pg.items.filter(i => i.id !== b.dataset.wdel);
        sel = null;
        return commit();
      }
      if (b.dataset.edz) {
        X.edZoom(b.dataset.edz);
        return draw();
      }
      if (b.dataset.pgsel) {
        pageId = b.dataset.pgsel;
        sel = null;
        return draw();
      }
      if (b.dataset.pgadd) {
        const p = X.blankPage(t.mode === 'canvas' ? 'Страница ' + (t.pages.length + 1) : 'Вкладка ' + (t.pages.length + 1));
        t.pages.push(p);
        pageId = p.id;
        sel = null;
        return commit();
      }
      if (b.dataset.pgdel) {
        if (t.pages.length < 2) return toast('Нужна хотя бы одна вкладка');
        if (!(await askOk(`Удалить вкладку «${pg.title}» со всеми блоками?`))) return;
        t.pages = t.pages.filter(p => p !== pg);
        pageId = t.pages[0].id;
        sel = null;
        return commit();
      }
      if (b.dataset.pgl) {
        const i = t.pages.indexOf(pg),
          j = i + Number(b.dataset.pgl);
        if (j < 0 || j >= t.pages.length) return;
        [t.pages[i], t.pages[j]] = [t.pages[j], t.pages[i]];
        return commit();
      }
      if (b.dataset.undo && hpos > 0) {
        hpos--;
        t = JSON.parse(hist[hpos]);
        setT(t);
        sel = null;
        return draw();
      }
      if (b.dataset.redo && hpos < hist.length - 1) {
        hpos++;
        t = JSON.parse(hist[hpos]);
        setT(t);
        sel = null;
        return draw();
      }
      if (b.dataset.dup) {
        const it = item(sel);
        const n = clone(it);
        n.id = uid();
        if (t.mode === 'grid') n.y = it.y + it.h;
        else {
          n.x += 4;
          n.y += 4;
        }
        pg.items.push(n);
        if (t.mode === 'grid') X.settle(pg.items, n);
        sel = n.id;
        return commit();
      }
      if (b.dataset.z) {
        const i = pg.items.findIndex(x => x.id === sel),
          j = b.dataset.z === 'up' ? i + 1 : i - 1;
        if (j < 0 || j >= pg.items.length) return;
        [pg.items[i], pg.items[j]] = [pg.items[j], pg.items[i]];
        return commit();
      }
      if (b.dataset.pimg) {
        const img = await api.imgPick();
        if (img) {
          item(sel).p[b.dataset.pimg] = img;
          commit();
        }
        return;
      }
      if (b.dataset.pimgx) {
        delete item(sel).p[b.dataset.pimgx];
        return commit();
      }
      if (b.dataset.pgimg) {
        const img = await api.imgPick();
        if (img) {
          pg.bgImg = img;
          commit();
        }
        return;
      }
      if (b.dataset.pgimgx) {
        delete pg.bgImg;
        return commit();
      }
      if (b.dataset.clr) {
        const [, k] = b.dataset.clr.includes(':') ? b.dataset.clr.split(':') : ['p', b.dataset.clr];
        if (sel) delete item(sel).p[k];
        else delete pg[k];
        return commit();
      }
      if (b.dataset.apply) {
        const x = libList.find(l => l.id === b.dataset.apply);
        if (!(await askOk(`Применить макет «${x.name}»? Текущая раскладка этого вида заменится.`))) return;
        t = await opts.library.apply(x);
        hist = [JSON.stringify(t)];
        hpos = 0;
        pageId = t.pages[0].id;
        sel = null;
        toast('Макет применен');
        return draw();
      }
      if (b.dataset.tview != null && opts.view) {
        const w = b.dataset.tview || '';
        if (opts.view.get() === w) return;
        opts.view.set(w);
        toast(w ? 'Вид листа: новый' : 'Вид листа: старый');
        draw();
        const f = root.querySelector(`[data-tview="${w}"]`);
        return f && f.focus();
      }
      if (b.dataset.lib === 'reset') {
        if (
          !(await askOk(
            'Сбросить макет к новому виду? Текущая раскладка этого вида заменится раскладкой по умолчанию. Отменить можно через Ctrl+Z.'
          ))
        )
          return;
        const before = JSON.stringify(t);
        t = await opts.library.reset(t);
        hist = [before, JSON.stringify(t)];
        hpos = 1;
        pageId = t.pages[0].id;
        sel = null;
        toast('Макет сброшен к новому виду');
        return draw();
      }
      if (b.dataset.lib === 'save') {
        await opts.library.saveAs(t);
        toast('Сохранено в «Мои»');
        return loadLib();
      }
      if (b.dataset.lib === 'import') {
        const r = await opts.library.importT();
        if (r) {
          toast('Макет добавлен');
          loadLib();
        }
        return;
      }
      if (b.dataset.texp) {
        const f = await opts.library.exportT(libList.find(l => l.id === b.dataset.texp));
        if (f) toast('Сохранено: ' + f);
        return;
      }
      if (b.dataset.trm) {
        const x = libList.find(l => l.id === b.dataset.trm);
        if (!(await askOk(`Удалить макет «${x.name}» из библиотеки?`))) return;
        await opts.library.remove(x.id);
        return loadLib();
      }
    };
    let typing;
    const onField = (e, final) => {
      const el = e.target,
        pg = page();
      const val = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
      if (el.dataset.pp && sel) {
        item(sel).p[el.dataset.pp] = val;
      } else if (el.dataset.geo && sel) {
        const it = item(sel);
        it[el.dataset.geo] = Math.max(el.dataset.geo === 'w' || el.dataset.geo === 'h' ? 1 : 0, Number(el.value) || 0);
        if (t.mode === 'grid') {
          it.w = Math.min(it.w, t.cols);
          it.x = Math.min(it.x, t.cols - it.w);
          if (final) X.settle(pg.items, it);
        }
      } else if (el.dataset.pgk) {
        pg[el.dataset.pgk] = val;
      } else if (el.dataset.tk) {
        if (el.dataset.tk === 'mode') {
          if (!final) return;
          if (val === 'canvas' && t.mode === 'grid') X.toCanvas(t);
          else if (val === 'grid' && t.mode === 'canvas') X.toGrid(t);
          sel = null;
          return commit();
        }
        t[el.dataset.tk] = ['cols', 'row', 'font', 'snap', 'pz'].includes(el.dataset.tk) ? Math.max(1, Number(val) || 1) : val;
        if (el.dataset.tk === 'theme') opts.onTheme && opts.onTheme(val);
      } else if (el.dataset.tpm) {
        t.page[el.dataset.tpm] = Number(val) || 0;
      } else return;
      // перерисовать только лист, чтобы не терять фокус в поле
      setT(t);
      clearTimeout(typing);
      const redrawStage = () => {
        const st = $('.ted-stage', root);
        st.innerHTML = X.pageHTML(t, page(), ctx, true);
        if (t.mode === 'canvas') applyZoom();
        if (sel) {
          const w = $(`[data-wid="${sel}"]`, root);
          if (w) w.classList.add('sel');
        }
        if (t.mode === 'canvas') X.markOver(st);
        $$('.stabs.ed .stab[data-pgsel]', root).forEach(s => {
          const p = t.pages.find(q => q.id === s.dataset.pgsel);
          if (p) s.textContent = p.title;
        });
      };
      if (final) {
        if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.dataset.geo) commit();
        else {
          hist = hist.slice(0, hpos + 1);
          hist.push(JSON.stringify(t));
          hpos = hist.length - 1;
          redrawStage();
        }
      } else typing = setTimeout(redrawStage, 120);
    };
    root.oninput = e => !e.target.closest('[data-tedx]') && onField(e, false);
    root.onchange = e => (e.target.closest('[data-tedx]') ? opts.onLeft && opts.onLeft(e, e.target) : onField(e, true));
    // Esc снимает выбор блоков (ui-select.js; пустое место холста — выше, в pointerdown)
    const selOff = Sel.on({
      root: () => $('.ted-stage', root),
      has: () => !!(sel || multi.size) && !drag && !$('.ted-ctx', root),
      clear: () => {
        sel = null;
        multi = new Set();
        draw();
      },
      blank: false,
    });
    const onKey = e => {
      if (!root.isConnected) {
        selOff();
        return document.removeEventListener('keydown', onKey);
      }
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        $('[data-undo]', root).click();
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        $('[data-redo]', root).click();
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (sel || multi.size)) {
        e.preventDefault();
        const ids = new Set([...multi, sel]);
        page().items = page().items.filter(i => !ids.has(i.id));
        sel = null;
        multi = new Set();
        commit();
      }
      if (sel && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const it = item(sel),
          s = t.mode === 'grid' ? 1 : t.snap || 2;
        const dx = { ArrowLeft: -s, ArrowRight: s }[e.key] || 0,
          dy = { ArrowUp: -s, ArrowDown: s }[e.key] || 0;
        it.x = Math.max(0, it.x + dx);
        it.y = Math.max(0, it.y + dy);
        if (t.mode === 'grid') {
          it.x = Math.min(it.x, t.cols - it.w);
          X.settle(page().items, it);
        }
        commit();
      }
    };
    document.addEventListener('keydown', onKey);
    draw();
    loadLib();
  }
  return { editor };
}
export { makeEditor };
