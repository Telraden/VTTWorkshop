import { $, $$, esc, h, icon, toast } from './util.js';
import { Rules } from './rules.js';
import { Sheet } from './sheet.js';
// Общие обработчики интерфейса: высота верхней строки, значки у действий, ярлыки в шапке листа, всплывающие описания,
// меню вкладок листа и сворачивание блоков, ввод числа в счетчик. Не зависят от системы и экрана.
// VTT Workshop © Sardor Isakhodjaev. Вынесено из app.js: приложение передает свои имена одним объектом.
function initUi({ UI, go, render, state, uiFlip, uiSave }) {
  // высота верхней строки — в переменную --top-h: под ней прилипают шапка листа и вкладки, даже когда строка перенеслась на узком окне
  {
    const top = $('.top');
    if (top && typeof ResizeObserver !== 'undefined')
      new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')).observe(top);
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
        if (!b.title) b.title = t;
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
    const hide = () => {
      clearTimeout(tm);
      if (tip) tip.remove();
      tip = cur = null;
    };
    const show = el => {
      hide();
      cur = el;
      tm = setTimeout(() => {
        if (!el.isConnected) return;
        tip = document.createElement('div');
        tip.className = 'tip';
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
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (el === cur) return;
      if (el && el.dataset.tip) show(el);
      else hide();
    };
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', over);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('mousedown', hide);
  }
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
      $$('[data-wtheme]').forEach(x => x.classList.toggle('on', x === wt));
      api.charSave(state.char);
      return toast('Схема листа: ' + wt.textContent.trim());
    }
    if (e.target.closest && e.target.closest('[data-tokgo]') && state.char) return void go('tokens', { tokFor: state.char.id });
    if (e.target.closest && e.target.closest('[data-shopgo]')) return void Rules.compendium('', 'item', { side: true });
    const m = $('.stabs-m[open]');
    if (m && !m.contains(e.target)) m.open = false;
    const hd =
      e.target.closest &&
      e.target.closest(
        '.tg:not(.editing) > .w > .w-in > .blk > h3:first-child, .tg:not(.editing) > .w > .w-in > .blk > :first-child > h3:first-child'
      );
    if (!hd || e.target !== hd || !UI.cid || state.view !== 'char' || Sheet.editing() || hd.isContentEditable) return;
    const w = hd.closest('.w');
    uiFlip(UI.fold, UI.cid, w.dataset.wid);
    w.classList.toggle('folded');
  });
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
