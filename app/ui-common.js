import { $, $$, HTM, esc, h, icon, toast } from './util.js';
import { reg, G$ } from './reg.js';
import { Rules } from './rules.js';
import { Sheet } from './sheet.js';
import { trAlt, trEntry, trHtml } from './tr-view.js';
import { Chars } from './data-io.js';
// Общие обработчики интерфейса: высота верхней строки, значки у действий, ярлыки в шапке листа, всплывающие описания,
// меню вкладок листа и сворачивание блоков, ввод числа в счетчик. Не зависят от системы и экрана.
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js: приложение передает свои имена одним объектом.
// Попап описания: правый щелчок по строке с записью (мастер создания, покупка, повышение уровня, лист) показывает рядом
// с курсором описание из компендиума системы; запись ищется по id записи библиотеки в data-атрибутах строки, затем по
// названию (русскому или английскому). Нет записи — показывается текст подсказки data-tip. Кнопка «i» и щелчок по названию
// с описанием открывают тот же попап. Закрывается Esc, щелчком мимо и прокруткой страницы.
// английское имя записи (GURPS, D&D, PF2e) — с lang="en": читалка произносит его по-английски
const enLang = t => (/[A-Za-z]/.test(t) && !/[А-Яа-яЁё]/.test(t) ? ' lang="en"' : '');
function makeInfo(state) {
  let box = null,
    cache = { S: null, at: 0, L: null, id: null, nm: null };
  const norm = s =>
    String(s || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim();
  const base = s => norm(s).split(' (')[0].split('/tl')[0].trim();
  const sysOf = () => (state && state.view === 'char' && state.char && state.sys ? state.sys : null);
  const index = S => {
    if (cache.S === S && Date.now() - cache.at < 30000) return cache;
    let L = [];
    try {
      L = Rules.elements(S).filter(e => e.type !== 'lore');
    } catch (e) {
      L = [];
    }
    const id = new Map(),
      nm = new Map();
    const put = (k, e) => k && !nm.has(k) && nm.set(k, e);
    L.forEach(e => {
      const r = e.raw || {};
      if (r.id != null && !id.has(String(r.id))) id.set(String(r.id), e);
      if (e.id != null && !id.has(String(e.id))) id.set(String(e.id), e);
      [e.name, e.alt, r.name].forEach(n => put(norm(n), e));
    });
    L.forEach(e => [e.name, e.alt, (e.raw || {}).name].forEach(n => put(base(n), e)));
    return (cache = { S, at: Date.now(), L, id, nm });
  };
  // строка, по которой щелкнули: пункт списка, строка таблицы, подпись выбора или кнопка-карточка
  // от ближайшего к внешнему: кнопка-карточка выбора, затем пункт списка или строка таблицы
  const ROW = 'li, tr, label, article, .g-buyrow, .pick, .card, .dpick, [data-tip], button';
  const rowsOf = t => {
    const out = [];
    for (let r = t.closest(ROW); r && out.length < 3; r = r.parentElement && r.parentElement.closest(ROW))
      if (
        !r.closest('.ipop') &&
        (r.textContent || '').length < 1500 &&
        // подпись поля ввода («Рост», «Имя») — не запись библиотеки
        !(r.matches('label') && r.querySelector('input:not([type=checkbox]):not([type=radio]), select, textarea'))
      )
        out.push(r);
    return out;
  };
  // названия в строке: русское и английское (.nm2), затем первые жирные и обычные подписи
  const namesOf = r => {
    const out = [],
      nm2 = r.querySelector('.nm2');
    if (nm2) {
      const sp = nm2.querySelector('span'),
        sm = nm2.querySelector('small');
      if (sp) out.push(sp.textContent);
      if (sm) out.push(sm.textContent);
    }
    r.querySelectorAll('b, strong, .cp-alt, small').forEach(x => out.push(x.textContent));
    const k = r.cloneNode(true);
    k.querySelectorAll('small, details, button.x, input, select, .stepper, .badge, svg').forEach(x => x.remove());
    out.push((k.textContent || '').split('\n')[0]);
    return out.map(s => String(s || '').replace(/[.:·]\s*$/, '')).filter(s => s.trim() && s.length < 120);
  };
  const find = r => {
    const S = sysOf();
    if (!S) return null;
    const X = index(S);
    if (!X.L.length) return null;
    for (const x of [r, ...r.querySelectorAll('*')])
      for (const v of Object.values(x.dataset || {})) {
        const e = X.id.get(String(v));
        if (e) return e;
      }
    for (const n of namesOf(r)) {
      const e = X.nm.get(norm(n)) || X.nm.get(base(n));
      if (e) return e;
    }
    return null;
  };
  const entryHTML = e => {
    const props = (e.props || []).filter(x => x[1] !== '' && x[1] != null),
      tables = (e.tables || []).filter(t => t.rows && t.rows.length),
      text = String(e.text || '')
        .split('\n')
        .filter(p => p.trim());
    // D&D и PF2e: перевод описания с кнопкой «Оригинал» и русское имя подписью (tr-view.js)
    const alt = trAlt(e),
      para = t =>
        String(t || '')
          .split('\n')
          .filter(p => p.trim())
          .map(p => `<p>${esc(p)}</p>`)
          .join('');
    return HTM`<div class="ipop-h"><div><b>${esc(e.name)}</b>${alt ? `<small${enLang(alt)}>${esc(alt)}</small>` : ''}</div>\
      <button type="button" class="x" data-ipx="1" data-tip="Закрыть" aria-label="Закрыть">${icon('close')}</button></div>\
      <div class="ipop-b"><p class="ipop-k">${esc(Rules.TYPES[e.type] || e.type || '')}${e.packName ? ' · ' + esc(e.packName) : ''}</p>${
        props.length
          ? `<table class="ipop-t">${props.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(Rules.catRu ? (k === 'Категория' ? String(v).split(' | ').map(Rules.catRu).join(', ') : v) : v)}</td></tr>`).join('')}</table>`
          : ''
      }${trHtml(trEntry(e), e.text, para)}${tables
        .map(
          t =>
            `<h5>${esc(t.title)}</h5><table class="ipop-t ipop-w"><tr>${t.head.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${t.rows
              .slice(0, 40)
              .map(row => `<tr>${row.map(x => `<td>${esc(x ?? '')}</td>`).join('')}</tr>`)
              .join('')}</table>`
        )
        .join('')}${!text.length && e.nodesc ? `<p class="muted">${esc(e.nodesc)}</p>` : ''}${
        !text.length && !props.length && !tables.length && !e.nodesc ? '<p class="muted">Описания нет.</p>' : ''
      }</div>`;
  };
  const tipHTML = (title, sub, text) =>
    HTM`<div class="ipop-h"><div><b>${esc(title)}</b>${sub ? `<small${enLang(sub)}>${esc(sub)}</small>` : ''}</div>\
      <button type="button" class="x" data-ipx="1" data-tip="Закрыть" aria-label="Закрыть">${icon('close')}</button></div>\
      <div class="ipop-b">${String(text || '')
        .split('\n')
        .filter(p => p.trim())
        .map(p => `<p>${esc(p)}</p>`)
        .join('')}</div>`;
  const close = () => {
    if (box) {
      // открыто с клавиатуры — фокус обратно на строку
      const back = box._back,
        had = box.contains(document.activeElement);
      box.remove();
      if (back && had && back.isConnected) back.focus({ preventScroll: true });
    }
    box = null;
  };
  const place = (x, y) => {
    const w = box.offsetWidth,
      ht = box.offsetHeight;
    box.style.left = Math.round(Math.max(8, Math.min(x + 12, innerWidth - w - 8))) + 'px';
    box.style.top = Math.round(y + 12 + ht > innerHeight - 8 ? Math.max(8, y - ht - 8) : y + 12) + 'px';
  };
  // по чему открыто описание: повторный щелчок по тому же закрывает (решение автора 15.12.2026 о снятии выбора)
  let shut = { el: null, at: 0 };
  const show = (html, x, y, from) => {
    close();
    box = h(`<div class="ipop" role="dialog">${html}</div>`);
    box._from = from || null;
    document.body.append(box);
    place(x, y);
  };
  // описание для строки: запись компендиума или подсказка data-tip; false — показывать нечего
  const showFor = (t, x, y) => {
    // щелчок в промежуток ряда плиток (у ряда своя подсказка, у плиток — свои): это пустое место, а не первая плитка
    // (замечание автора 16.12.2026: щелчок мимо плитки «СП по частям тела» открывал «Голову»)
    if (t.matches && t.matches('[data-tip]') && t.querySelector('[data-tip]')) return false;
    const rows = rowsOf(t);
    if (!rows.length) return false;
    if (shut.el && shut.el === rows[0] && Date.now() - shut.at < 700) return ((shut = { el: null, at: 0 }), true);
    for (const rr of rows) {
      const e = find(rr);
      if (e) return (show(entryHTML(e), x, y, rows[0]), true);
    }
    const r = rows[0];
    const tp = t.closest('[data-tip]') || (r.matches('[data-tip]') ? r : r.querySelector('[data-tip]'));
    if (tp && tp.dataset.tip) {
      const n = namesOf(tp);
      return (show(tipHTML(n[0] || 'Описание', n[1] && n[1] !== n[0] ? n[1] : '', tp.dataset.tip), x, y, rows[0]), true);
    }
    return false;
  };
  document.addEventListener('contextmenu', e => {
    if (e.defaultPrevented || !e.target.closest || e.target.closest('input, textarea, [contenteditable], canvas')) return;
    if (e.target.closest('.ipop')) return e.preventDefault();
    if (showFor(e.target, e.clientX, e.clientY)) e.preventDefault();
  });
  // с клавиатуры — клавиша меню или Shift+F10 на строке в фокусе: описание у самой строки
  document.addEventListener('keydown', e => {
    if (!(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) return;
    const t = document.activeElement;
    if (!t || t === document.body || !t.closest || t.closest('input, textarea, [contenteditable], canvas, .ipop')) return;
    const r = t.getBoundingClientRect();
    if (showFor(t, r.left + Math.min(24, r.width / 2), r.bottom)) {
      e.preventDefault();
      // фокус в описание (читалка его прочтет), Esc закрывает и возвращает фокус на строку
      if (box) {
        box._back = t;
        box.tabIndex = -1;
        box.setAttribute('aria-label', 'Описание');
        box.focus({ preventScroll: true });
      }
    }
  });
  document.addEventListener('mousedown', e => {
    if (box && !(e.target.closest && e.target.closest('.ipop'))) {
      shut = { el: box._from, at: Date.now() };
      close();
    }
  });
  document.addEventListener('click', e => {
    if (box && e.target.closest && e.target.closest('[data-ipx]')) close();
  });
  document.addEventListener(
    'scroll',
    e => {
      if (box && !(e.target && e.target.closest && e.target.closest('.ipop'))) close();
    },
    true
  );
  // Esc закрывает только попап, а не окно под ним
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape' || !box) return;
      e.stopPropagation();
      close();
    },
    true
  );
  addEventListener('resize', close);
  return { open: () => !!box, close, show, showFor, entryHTML, tipHTML };
}

function initUi({ UI, go, render, state, uiFlip, uiSave }) {
  const INFO = makeInfo(state);
  reg({ InfoPop: () => INFO });
  // высота верхней строки — в переменную --top-h: под ней прилипают шапка листа и вкладки, даже когда строка перенеслась на узком окне
  {
    const top = $('.top');
    // При прокрутке вниз шапка уезжает вверх, остается строка вкладок; при прокрутке вверх возвращается.
    // Место в потоке не меняется (сдвиг через sticky top), поэтому страница не прыгает.
    let min = false,
      last = 0;
    const hid = () => {
      const tabs = top.querySelector('.tabs');
      return min && tabs ? Math.max(0, top.offsetHeight - tabs.offsetHeight - 1) : 0;
    };
    const fit = () => {
      const h = hid();
      top.style.top = h ? -h + 'px' : '';
      document.documentElement.style.setProperty('--top-h', top.offsetHeight - h + 'px');
    };
    const set = v => {
      if (v === min) return;
      min = v;
      document.body.classList.toggle('top-min', v);
      fit();
    };
    if (top && typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(top);
    if (top) {
      addEventListener(
        'scroll',
        () => {
          const y = scrollY,
            d = y - last;
          if (y < 60) set(false);
          else if (d > 8) set(true);
          else if (d < -8) set(false);
          if (Math.abs(d) > 8 || y < 60) last = y;
        },
        { passive: true }
      );
      // фокус с клавиатуры на скрытой кнопке шапки возвращает ее (вкладки не в счет: они и так видны)
      top.addEventListener('focusin', e => e.target.closest('.tabs') || set(false));
    }
  }
  // Значки у обычных действий (стол, листы): кнопка с известной подписью получает значок; на столе самые частые — только значок
  // с подсказкой. Работает по тексту кнопки после каждой перерисовки, поэтому не требует правки каждого экрана.
  {
    const IC = {
      'Новый раунд': 'u-round',
      'Закончить бой': 'u-stop',
      Лист: 'u-quick-sheet',
      'Мастерская токенов': 'u-builder-token',
      Отменить: 'u-undo-attack',
      'Встречный бросок': 'u-dice-roller',
      'Очистить журнал': 'u-eraser',
      'Готово сейчас': 'u-ready',
      Передать: 'u-give',
      Отдать: 'u-give',
      Продать: 'u-sell',
      'Раздать опыт': 'u-experience',
      'Из библиотеки': 'u-library',
      'Картинка…': 'u-image',
      'Сбросить разведанное': 'u-fog-reveal',
      'Убрать карту': 'u-remove',
      'Убрать свет': 'u-light-source',
      'Получить урон…': 'u-damage',
      Передышка: 'u-refresh-points',
      'Новая сессия': 'u-campaign',
      'Бросок лечения': 'u-heal',
      Призвать: 'u-aspect',
      'Навязать +1': 'u-fate-point',
      'Короткий отдых': 'u-pause',
      'Долгий отдых': 'u-refresh-points',
      'Отдых (ночь)': 'u-refresh-points',
      'Добавить оружие': 'u-weapon',
      'Добавить заклинание': 'u-spellbook',
      'Добавить предмет': 'u-inventory',
      'Новая запись': 'u-notes',
    };
    const ONLY = new Set(['Лист', 'Мастерская токенов', 'Новый раунд']);
    let q = 0;
    const run = () => {
      q = 0;
      $$('#view button:not([data-ic])').forEach(b => {
        if (b.children.length) return void (b.dataset.ic = '0');
        const t = b.textContent.replace(/\s+/g, ' ').trim(),
          ic = IC[t];
        b.dataset.ic = ic ? '1' : '0';
        if (!ic) return;
        const only = ONLY.has(t) && !!b.closest('.tbwrap');
        // подсказка — только у значка без подписи: с подписью она повторяла бы название (решение автора 14.12.2026)
        if (only && !b.title) b.title = t;
        b.innerHTML = icon(ic) + (only ? `<span class="sr">${esc(t)}</span>` : esc(t));
        b.classList.add(only ? 'ico-only' : 'ico-lead');
      });
    };
    const view = $('#view');
    if (view && typeof MutationObserver !== 'undefined')
      new MutationObserver(() => {
        if (!q) q = requestAnimationFrame(run);
      }).observe(view, { childList: true, subtree: true });
  }
  // Ярлыки в шапке листа. Подпись кнопки листа: первая ячейка ее строки, подсказка и текст — без чисел, чтобы ярлык находил
  // ту же кнопку после изменения значений.
  {
    const lab = b => {
      const tr = b.closest('tr'),
        c0 = tr && tr.cells[0] && tr.cells[0] !== b.closest('td') ? tr.cells[0].innerText : '';
      return (c0 + ' | ' + (b.title || '') + ' | ' + b.innerText)
        .replace(/[-+−]?\d+([.,]\d+)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    };
    // Название ярлыка: название броска из данных кнопки, иначе первая ячейка строки, подпись над кнопкой или подсказка.
    // Число или кубы самой кнопки идут отдельно — ярлык выглядит как встроенные броски шапки: «Уклонение 8».
    const isVal = t => /^[-+−]?\d+([.,]\d+)?$|^\d*d\d*/i.test(t);
    const short = b => {
      const tr = b.closest('tr'),
        c0 = tr && tr.cells[0] && tr.cells[0] !== b.closest('td') ? tr.cells[0].innerText : '',
        own = (b.innerText || '').replace(/\s+/g, ' ').trim(),
        box = b.parentElement,
        cap = box && box.children.length <= 3 ? (box.querySelector('small') || {}).innerText || '' : '';
      let wr = '';
      try {
        wr = b.dataset.wroll ? String(JSON.parse(b.dataset.wroll).title || '') : '';
      } catch (e) {
        wr = '';
      }
      // в таблице оружия название — первая строка первой ячейки (русское имя); у кнопки урона добавляется «урон»
      const row = c0.split('\n')[0].trim(),
        base = row || wr || cap || b.dataset.gdt || '',
        name = (base && b.dataset.gdt ? base + ': урон' : base) || (isVal(own) ? '' : own) || b.title || 'кнопка';
      return name.replace(/\s+/g, ' ').trim().slice(0, 28);
    };
    const valOf = b => {
      const own = (b.innerText || '').replace(/\s+/g, ' ').trim();
      return isVal(own) ? own.slice(0, 12) : '';
    };
    const all = () => $$('#cv .sheet button.roll, #cv .sheet button.btn');
    // устойчивый ключ кнопки: название броска из ее данных (не зависит от чисел и от того, как подписана строка)
    const keyOf = b => {
      try {
        return b.dataset.wroll ? String(JSON.parse(b.dataset.wroll).title || '') : b.dataset.gdt ? 'dmg:' + b.dataset.gdt : '';
      } catch (e) {
        return '';
      }
    };
    let drag = null;
    document.addEventListener('dragstart', e => {
      const t = e.target;
      if (!t.closest) return;
      if (t.dataset && t.dataset.pin !== undefined) return void (drag = { out: Number(t.dataset.pin) });
      const b = t.closest('#cv .sheet button.roll, #cv .sheet button.btn');
      if (!b || !UI.cid) return;
      const tab = $('.stabs .stab.on');
      drag = {
        pin: { tab: tab ? tab.dataset.ptab : '', label: lab(b), text: short(b), val: valOf(b), key: keyOf(b), idx: all().indexOf(b) },
      };
      e.dataTransfer.setData('text/plain', 'pin');
      e.dataTransfer.effectAllowed = 'copy';
    });
    document.addEventListener('dragover', e => {
      if (drag && drag.pin && e.target.closest && e.target.closest('.shead')) e.preventDefault();
    });
    document.addEventListener('drop', e => {
      if (!drag || !drag.pin || !(e.target.closest && e.target.closest('.shead'))) return;
      e.preventDefault();
      const l = (UI.pins[UI.cid] = UI.pins[UI.cid] || []);
      // одинаковым считается ярлык той же кнопки: вкладка, ключ броска и название (подпись без чисел у разных кнопок совпадает)
      const same = x =>
        x.tab === drag.pin.tab && (x.key || '') === (drag.pin.key || '') && x.text === drag.pin.text && x.label === drag.pin.label;
      if (!l.some(same)) l.push(drag.pin);
      if (l.length > 10) l.shift();
      drag = null;
      uiSave();
      render();
    });
    const unpin = i => {
      const l = UI.pins[UI.cid] || [];
      l.splice(i, 1);
      if (!l.length) delete UI.pins[UI.cid];
      uiSave();
      render();
    };
    document.addEventListener('dragend', e => {
      if (drag && drag.out !== undefined) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        if (!(el && el.closest('.shead'))) unpin(drag.out);
      }
      drag = null;
    });
    document.addEventListener('contextmenu', e => {
      const b = e.target.closest && e.target.closest('[data-pin]');
      if (!b) return;
      e.preventDefault();
      unpin(Number(b.dataset.pin));
    });
    document.addEventListener('click', e => {
      const pb = e.target.closest && e.target.closest('[data-pin]');
      if (!pb || !UI.cid) return;
      const pin = (UI.pins[UI.cid] || [])[Number(pb.dataset.pin)];
      if (!pin) return;
      const cur = $('.stabs .stab.on'),
        back = cur ? cur.dataset.ptab : '',
        to = pin.tab && pin.tab !== back ? $(`.stabs .stab[data-ptab="${pin.tab}"]`) : null;
      if (to) to.click();
      // поиск кнопки: по ключу броска, по подписи, а после переименования — по месту на вкладке (ярлык тогда обновляется)
      const L = all();
      let b =
        (pin.key && (L.find(x => keyOf(x) === pin.key && lab(x) === pin.label) || L.find(x => keyOf(x) === pin.key))) ||
        L.find(x => lab(x) === pin.label && short(x) === pin.text) ||
        (isVal(pin.text || '') ? L.find(x => lab(x) === pin.label) : null);
      if (!b && pin.idx >= 0 && L[pin.idx]) {
        b = L[pin.idx];
        Object.assign(pin, { label: lab(b), text: short(b), val: valOf(b), key: keyOf(b) });
        uiSave();
        pb.innerHTML = `<span>${esc(pin.text)}</span>${pin.val ? `<b>${esc(pin.val)}</b>` : ''}`;
        toast('Ярлык обновлен: «' + pin.text + '»');
      }
      // ярлык из прежней версии хранил только число: название и число берутся с живой кнопки
      if (b && (valOf(b) !== (pin.val || '') || isVal(pin.text || ''))) {
        pin.val = valOf(b);
        if (isVal(pin.text || '')) {
          pin.text = short(b);
          pb.innerHTML = `<span>${esc(pin.text)}</span><b></b>`;
        }
        uiSave();
        const vb = pb.querySelector('b');
        if (vb) vb.textContent = pin.val;
      }
      if (!b) toast('Кнопка «' + pin.text + '» на листе не нашлась: ярлык можно убрать правым щелчком', 'bad');
      else b.click();
      // вернуться на прежнюю вкладку (после возможной перерисовки листа)
      if (to && back)
        setTimeout(() => {
          const bk = $(`.stabs .stab[data-ptab="${back}"]`);
          if (bk && !bk.classList.contains('on')) bk.click();
        }, 30);
    });
  }
  // всплывающее описание: у элемента с непустым data-tip оно показывается при наведении (и по фокусу с клавиатуры)
  {
    let tip = null,
      cur = null,
      tm = 0;
    // пока видна своя подсказка, стандартные подсказки (title) у элемента и его родителей убраны, иначе они ложатся поверх
    let hushed = [];
    const unhush = () => {
      hushed.forEach(x => {
        if (x.dataset.ttl !== undefined) x.setAttribute('title', x.dataset.ttl);
        delete x.dataset.ttl;
      });
      hushed = [];
    };
    const hide = () => {
      clearTimeout(tm);
      if (tip) tip.remove();
      unhush();
      tip = cur = null;
    };
    const show = el => {
      hide();
      cur = el;
      for (let x = el; x && x !== document.body; x = x.parentElement)
        if (x.hasAttribute && x.hasAttribute('title')) {
          x.dataset.ttl = x.getAttribute('title');
          x.removeAttribute('title');
          hushed.push(x);
        }
      tm = setTimeout(() => {
        if (!el.isConnected || INFO.open()) return;
        tip = document.createElement('div');
        // вид — общий с ui-tip.js (одна плашка подсказки во всем приложении); описание — сразу, значки — через 2 с
        tip.className = 'kb-tip ui-tip';
        tip.setAttribute('role', 'tooltip');
        tip.textContent = el.dataset.tip;
        document.body.append(tip);
        const r = el.getBoundingClientRect(),
          w = tip.offsetWidth,
          ht = tip.offsetHeight,
          x = Math.max(8, Math.min(r.left, innerWidth - w - 8)),
          y = r.bottom + 6 + ht > innerHeight ? Math.max(8, r.top - ht - 6) : r.bottom + 6;
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
      }, 220);
    };
    const over = e => {
      let el = e.target.closest && e.target.closest('[data-tip]');
      // кнопка или поле внутри строки с подсказкой («+», «−», число ресурса) — подсказку строки не показываем
      const ctl = el && e.target.closest('button,input,select,textarea,a[href],[role="button"]');
      if (ctl && ctl !== el && el.contains(ctl)) el = null;
      // значок или кнопка — подсказка ui-tip.js (через 1 с), не эта: одна плашка на элемент
      if (el && G$.UiTip && G$.UiTip.owns(el)) el = null;
      if (el === cur) return;
      if (el && el.dataset.tip) show(el);
      else hide();
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', over);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('mousedown', hide);
    document.addEventListener('contextmenu', hide);
  }
  // Чипы-фильтры над списком (как «Все · Действие · Бонусное · Реакция»): прячут строки [data-fk] своего раздела.
  // Выбор помнится по ключу data-fkey и снова применяется после перерисовки листа.
  {
    const FCH = {};
    const apply = bar => {
      const v = FCH[bar.dataset.fkey] || '',
        sec = bar.closest('section') || bar.parentElement;
      bar.querySelectorAll('[data-fchip]').forEach(b => b.classList.toggle('on', b.dataset.fchip === v));
      sec.querySelectorAll('[data-fk]').forEach(r => (r.hidden = !!v && r.dataset.fk !== v));
    };
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-fchip]');
      if (!b) return;
      const bar = b.closest('.fchips');
      FCH[bar.dataset.fkey] = b.dataset.fchip;
      apply(bar);
    });
    const view = $('#view');
    if (view && typeof MutationObserver !== 'undefined')
      new MutationObserver(() => view.querySelectorAll('.fchips').forEach(bar => FCH[bar.dataset.fkey] && apply(bar))).observe(view, {
        childList: true,
        subtree: true,
      });
  }
  // хиты: «Урон» и «Лечение» берут число из поля рядом и передают его со знаком обработчику листа (D&D, PF2e)
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hpbtn]');
    if (!b) return;
    const box = b.closest('section') || b.parentElement,
      inp = box && box.querySelector('[data-dhpn], [data-phpn]'),
      v = Math.abs(Number(inp && inp.value) || 0);
    if (!inp) return;
    if (!v) return toast('Сначала введи число', 'bad');
    inp.value = b.dataset.hpbtn === 'dmg' ? -v : v;
    inp.dataset.go = '1';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // вкладки листа: «⋯» прячет и возвращает вкладки; блок листа сворачивается щелчком по своему заголовку
  document.addEventListener('change', e => {
    const t = e.target;
    if (!t.dataset || !t.dataset.ptabh || !UI.cid) return;
    const nav = t.closest('.stabs'),
      left = $$('.stab[data-ptab]', nav).filter(b => !b.hidden);
    if (!t.checked && left.length < 2) {
      t.checked = true;
      return toast('Хотя бы одна вкладка должна остаться', 'bad');
    }
    uiFlip(UI.sheetTabs, UI.cid, t.dataset.ptabh);
    const b = $(`.stab[data-ptab="${t.dataset.ptabh}"]`, nav);
    if (b) b.hidden = !t.checked;
    if (b && !t.checked && b.classList.contains('on')) (left.find(x => x !== b) || b).click();
  });
  document.addEventListener('click', e => {
    const wt = e.target.closest && e.target.closest('[data-wtheme]');
    if (wt && state.char) {
      state.char.theme = wt.dataset.wtheme;
      state.char.themeSet = 1;
      $$('[data-wtheme]').forEach(x => x.classList.toggle('on', x === wt));
      if (G$.setTheme) G$.setTheme(state.char.theme, state.char.colors);
      Chars.save(state.char);
      return toast('Схема листа: ' + wt.textContent.trim());
    }
    if (e.target.closest && e.target.closest('[data-tokgo]') && state.char) return void go('tokens', { tokFor: state.char.id });
    if (e.target.closest && e.target.closest('[data-shopgo]')) return void Rules.compendium('', 'item', { side: true });
    const m = $('.stabs-m[open]');
    if (m && !m.contains(e.target)) m.open = false;
    const hd =
      e.target.closest &&
      e.target.closest(
        '.tg:not(.editing) > .w > .w-in > .blk > h3:first-child, .tg:not(.editing) > .w > .w-in > .blk > :first-child > h3:first-child, .tg:not(.editing) > .w > .w-in > h3:first-child, .tg:not(.editing) > .w > .w-in > :first-child > h3:first-child'
      );
    if (!hd || e.target !== hd || !UI.cid || state.view !== 'char' || Sheet.editing() || hd.isContentEditable) return;
    // сворачивается раздел, а не весь блок листа: в одном блоке бывает несколько разделов («Недостатки» и «Условные модификаторы»)
    const w = hd.closest('.w'),
      blk = hd.closest('.blk') || hd.closest('.w-in'),
      n = Math.max(0, [...w.querySelectorAll(':scope > .w-in > .blk')].indexOf(blk));
    uiFlip(UI.fold, foldKey(), n > 0 ? w.dataset.wid + '#' + n : w.dataset.wid);
    blk.classList.toggle('folded');
  });
  // свернутые разделы отмечаются после каждой отрисовки листа
  // Узкий экран (телефонная ширина): у свернутых разделов свой список. Блоки вкладки, кроме первых двух,
  // по умолчанию свернуты до заголовка — вкладка короткая, нужный раздел раскрывается нажатием на заголовок.
  const narrow = () => window.innerWidth < 720,
    foldKey = () => (narrow() ? UI.cid + ':n' : UI.cid);
  const foldMark = () => {
    if (!UI.cid) return;
    UI.fold = UI.fold || {};
    if (narrow()) {
      const k = foldKey(),
        seenK = k + ':seen',
        L0 = (UI.fold[k] = UI.fold[k] || []),
        seen = (UI.fold[seenK] = UI.fold[seenK] || []);
      document.querySelectorAll('.tg:not(.editing)').forEach(pg =>
        [...pg.querySelectorAll(':scope > .w[data-wid]')].forEach((w, i) => {
          const id = w.dataset.wid;
          if (seen.includes(id)) return;
          seen.push(id);
          // свернуть можно только блок с заголовком (иначе его потом не раскрыть)
          if (
            i >= 2 &&
            w.querySelector(
              ':scope > .w-in > h3:first-child, :scope > .w-in > :first-child > h3:first-child, :scope > .w-in > .blk > h3:first-child, :scope > .w-in > .blk > :first-child > h3:first-child'
            )
          )
            L0.push(id);
        })
      );
    }
    const L = UI.fold[foldKey()] || [];
    document.querySelectorAll('.tg:not(.editing) > .w[data-wid]').forEach(w =>
      (w.querySelector(':scope > .w-in > .blk')
        ? w.querySelectorAll(':scope > .w-in > .blk')
        : w.querySelectorAll(':scope > .w-in')
      ).forEach((b, n) => {
        const on = L.includes(n > 0 ? w.dataset.wid + '#' + n : w.dataset.wid);
        if (b.classList.contains('folded') !== on) b.classList.toggle('folded', on);
      })
    );
  };
  let foldT = 0;
  new MutationObserver(() => {
    cancelAnimationFrame(foldT);
    foldT = requestAnimationFrame(foldMark);
  }).observe(document.body, { childList: true, subtree: true });
  // ввод числа в счетчик: нажатие на значение между «−» и «+» дает поле ввода; до нужного значения счетчик доходит теми же кнопками,
  // поэтому все ограничения и пересчеты остаются прежними
  {
    const num = t => {
      const m = String(t)
        .replace(',', '.')
        .replace('−', '-')
        .match(/[+-]?\d+(\.\d+)?/);
      return m ? Number(m[0]) : NaN;
    };
    const sel = b =>
      '.stepper > button' +
      [...b.attributes]
        .filter(x => x.name.startsWith('data-'))
        .map(x => `[${x.name}="${CSS.escape(x.value)}"]`)
        .join('');
    document.addEventListener('click', e => {
      const v = e.target.closest && e.target.closest('.stepper > b, .stepper > output, .stepper > small');
      if (!v || v.querySelector('input')) return;
      const bs = [...v.parentNode.querySelectorAll(':scope > button')];
      if (bs.length !== 2 || bs[0].compareDocumentPosition(v) !== 4 || bs[1].compareDocumentPosition(v) !== 2) return;
      const cur = num(v.textContent),
        S2 = bs.map(sel),
        tag = v.tagName;
      if (isNaN(cur) || S2[0] === S2[1] || S2.some(x => x === '.stepper > button' || $$(x).length !== 1)) return;
      const old = v.innerHTML,
        inp = h(`<input type="number" class="step-in" step="any" value="${cur}">`);
      v.textContent = '';
      v.appendChild(inp);
      inp.focus();
      inp.select();
      let done = false;
      const val = () => {
        const b = $(S2[1]),
          x = b && b.parentNode.querySelector(':scope > ' + tag.toLowerCase());
        return x ? num(x.textContent) : NaN;
      };
      const commit = async ok => {
        if (done) return;
        done = true;
        const T = Number(String(inp.value).replace(',', '.'));
        v.innerHTML = old;
        if (!ok || isNaN(T) || T === cur) return;
        let last = cur;
        for (let i = 0; i < 500 && last !== T; i++) {
          const b = $(S2[T > last ? 1 : 0]);
          if (!b || b.disabled) break;
          b.click();
          await new Promise(r => setTimeout(r, 0));
          const now = val();
          if (isNaN(now) || now === last || (T - last) * (now - last) < 0) break; // уперлись в предел или кнопка идет в другую сторону
          if ((T - last) * (T - now) < 0) {
            last = now;
            break; // шаг крупнее остатка: остаемся на ближайшем значении
          }
          last = now;
        }
        if (last !== T) toast(`Получилось ${last}: дальше счетчик не идет`);
      };
      inp.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.key === 'Enter') commit(true);
        if (ev.key === 'Escape') commit(false);
      });
      inp.addEventListener('click', ev => ev.stopPropagation());
      inp.addEventListener('blur', () => commit(true));
    });
  }
}
export { initUi };

// «⋯» в строке вкладок листа: открытое меню поднимает всю полосу над карточками (иначе оно уходит под них)
document.addEventListener(
  'toggle',
  e => {
    const m = e.target;
    if (m && m.classList && m.classList.contains('stabs-m') && m.parentElement) m.parentElement.classList.toggle('menu-open', m.open);
  },
  true
);
