// Точечное обновление экрана: после перерисовки прежние узлы остаются на месте, меняется только то, что изменилось.
// Код экрана по-прежнему собирает разметку целиком (обработчики висят на корне и берут данные из нового замыкания), а здесь
// новое дерево сверяется с прежним: прежний узел с тем же тегом и ключом получает атрибуты, значения полей и детей нового
// и встает на его место. На экране не пересоздается ничего, что не изменилось: раскрытые блоки (<details>), меню «⋯»,
// фокус и курсор в поле, выделение, прокрутка внутри блоков, загруженные картинки, анимации — остаются.
// Узел, на который код повесил свой обработчик (addEventListener или onclick и т. п.), прежним не заменяется: у прежнего
// обработчика устаревшее замыкание. Такой узел берется новым, а его дети сверяются дальше.
// Выключатель для проверки: localStorage['vtt:noMorph'] = '1'. Счетчики последней сверки — Morph.last.
// VTT Workshop © Sardor Isakhodjaev
const LIS = Symbol.for('vtt.listeners');
// отметка «у узла есть свой обработчик»: ставится при addEventListener на элементе
// Обработчики элемента записываются (el[LIS] — список [тип, функция, параметры]): при сверке прежний узел получает
// обработчики нового, а свои прежние снимает — так прежний узел можно оставить на месте, даже если код вешает на него обработчики
let rem0 = null;
if (typeof EventTarget !== 'undefined' && !EventTarget.prototype.__vttMark) {
  const add0 = EventTarget.prototype.addEventListener;
  rem0 = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (t, f, o) {
    if (this && this.nodeType === 1 && f) (this[LIS] || (this[LIS] = [])).push([t, f, o]);
    return add0.call(this, t, f, o);
  };
  EventTarget.prototype.removeEventListener = function (t, f, o) {
    if (this && this.nodeType === 1 && Array.isArray(this[LIS])) {
      const cap = x => !!(x && (x === true || x.capture));
      this[LIS] = this[LIS].filter(([t2, f2, o2]) => !(t2 === t && f2 === f && cap(o2) === cap(o)));
    }
    return rem0.call(this, t, f, o);
  };
  EventTarget.prototype.__vttMark = 1;
  EventTarget.prototype.__vttRem0 = rem0;
} else if (typeof EventTarget !== 'undefined') rem0 = EventTarget.prototype.__vttRem0;
const ONP = [
  'onclick',
  'ondblclick',
  'oncontextmenu',
  'oninput',
  'onchange',
  'onkeydown',
  'onkeyup',
  'onpointerdown',
  'onpointerup',
  'onpointermove',
  'onmousedown',
  'onmouseup',
  'onmouseover',
  'onmousemove',
  'onmouseenter',
  'onmouseleave',
  'onfocus',
  'onblur',
  'onfocusin',
  'onfocusout',
  'onsubmit',
  'onerror',
  'onload',
  'ondragstart',
  'ondragover',
  'ondragend',
  'ondrop',
  'onwheel',
  'onscroll',
  'ontoggle',
];
// блок, который пользователь сам раскрыл или свернул (щелчок или клавиша по заголовку): его состояние главнее разметки
const USER = Symbol.for('vtt.userToggled');
if (typeof document !== 'undefined' && !document.__vttUserToggle) {
  document.__vttUserToggle = 1;
  const mark = e => {
    const s = e.target && e.target.closest && e.target.closest('summary');
    if (s && s.parentElement && s.parentElement.tagName === 'DETAILS') s.parentElement[USER] = 1;
  };
  document.addEventListener('click', mark, true);
  document.addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && mark(e), true);
}
const hasL = el => !!(el[LIS] && el[LIS].length) || ONP.some(k => el[k]);
// прежний узел o остается на месте нового n: свои прежние обработчики снимает, обработчики n получает
// (новый узел из разметки их не имеет; если код уже повесил их на новый — они переходят на прежний)
function moveL(o, n) {
  if (!hasL(o) && !hasL(n)) return;
  for (const [t, f, op] of o[LIS] || []) rem0.call(o, t, f, op);
  o[LIS] = [];
  for (const [t, f, op] of n[LIS] || []) o.addEventListener(t, f, op);
  for (const k of ONP) if (o[k] !== n[k]) o[k] = n[k] || null;
}
// то же для всего поддерева точной копии (строение одинаковое)
function moveDeep(o, n) {
  moveL(o, n);
  const a = o.children,
    b = n.children;
  for (let i = 0; i < a.length && i < b.length; i++) moveDeep(a[i], b[i]);
}
// узлы, которые прежними не заменяются никогда: рисунок canvas, скрипты, стили, встроенные страницы
const NEVER = /^(CANVAS|SCRIPT|STYLE|IFRAME|VIDEO|AUDIO)$/;
const KEYS = [
  'id',
  'data-wid',
  'data-pg',
  'data-ptab',
  'data-uid',
  'data-id',
  'data-key',
  'data-k',
  'data-gefold',
  'data-tedk',
  'name',
  'for',
];
const keyOf = el => {
  for (const k of KEYS) {
    const v = el.getAttribute(k);
    if (v != null) return k + '=' + v;
  }
  return '';
};
const WINDOW = 6; // насколько далеко от своего места ищется прежний узел (вставка или удаление строки сдвигает соседей)
let st = null;

// можно ли прежний узел o взять вместо нового n
// Перерисовка во время нажатия: нажатая кнопка (и узлы над ней) не должна стать другой кнопкой, пока событие еще
// поднимается к общим обработчикам. Иначе «Отдохнуть» под сверкой превращалась в «Закрыть» (data-mclose), и общий
// обработчик окна тут же закрывал итог. Узел на пути события с другими data-* не берется: создается новый, как при innerHTML.
// Не берется узел, которому новая разметка дает data-*, которого у него не было (другая роль кнопки). То же data-* с другим
// значением — та же кнопка (стрелка «следующая закладка»): узел остается, фокус на нем тоже (проверка pw3).
const hot = (o, n) => {
  const ev = typeof window !== 'undefined' && window.event,
    t = ev && ev.target;
  if (!t || t.nodeType !== 1 || !o.contains(t)) return false;
  for (const a of n.attributes) if (a.name.startsWith('data-') && a.name !== 'data-tip' && !o.hasAttribute(a.name)) return true;
  return false;
};
// чужой блок (data-mkeep) под новую разметку без этой отметки не берется: иначе соседний блок того же тега занял бы его узел,
// а содержимое блока пропало (блок «Значки» Картографа, 23.12.2026, проверка mm2)
const mine = (o, n) => !o.hasAttribute('data-mkeep') || n.hasAttribute('data-mkeep');
const fit = (o, n) =>
  o.nodeType === n.nodeType &&
  (o.nodeType !== 1 || (o.tagName === n.tagName && !NEVER.test(o.tagName) && keyOf(o) === keyOf(n) && mine(o, n) && !hot(o, n)));

// выбор прежнего узла для нового: точная копия рядом, иначе тот же тег и ключ (у элементов с ключом — где угодно)
function pick(olds, used, n, i) {
  const ok = o => o && !used.has(o) && fit(o, n);
  if (n.nodeType === 1) {
    const html = n.outerHTML;
    for (let d = 0; d <= WINDOW; d++)
      for (const j of d ? [i - d, i + d] : [i]) {
        const o = olds[j];
        if (ok(o) && o.outerHTML === html) return [o, true];
      }
    const k = keyOf(n);
    if (k) {
      const o = olds.find(x => ok(x) && x.nodeType === 1);
      if (o) return [o, false];
    }
  }
  for (let d = 0; d <= WINDOW; d++)
    for (const j of d ? [i - d, i + d] : [i]) {
      const o = olds[j];
      if (ok(o)) return [o, false];
    }
  return [null, false];
}

// атрибуты и значения полей нового узла — прежнему. Раскрыт ли <details>, который пользователь трогал, решает пользователь
// (прежнее значение остается), иначе — разметка;
// у поля в фокусе введенный текст и курсор не трогаются
const LIVE = /(^|\s)(f-[a-z0-9]+|lk-big)(\s|$)/,
  LIVE1 = /^(f-[a-z0-9]+|lk-big)$/,
  LIVED = Symbol('live');
function attrs(o, n) {
  const det = o.tagName === 'DETAILS' && !!o[USER];
  // классы, которые страница ставит узлу после отрисовки (f-… — ui-flags.js, lk-big — ui-look.js), в разметке их нет: сверка их не снимает,
  // иначе сетка карточек после любой правки складывалась в один столбец, а уголки «Кованого» пропадали до смены размера
  const live =
    o.className && typeof o.className === 'string' && LIVE.test(o.className) ? o.className.split(/\s+/).filter(c => LIVE1.test(c)) : null;
  if (live && !n[LIVED]) {
    n[LIVED] = 1;
    for (const c of live) n.classList.add(c);
  }
  for (const a of [...o.attributes]) if (!n.hasAttribute(a.name) && !(det && a.name === 'open')) o.removeAttribute(a.name);
  for (const a of [...n.attributes]) if (o.getAttribute(a.name) !== a.value && !(det && a.name === 'open')) o.setAttribute(a.name, a.value);
  if (o.tagName === 'INPUT' || o.tagName === 'TEXTAREA' || o.tagName === 'SELECT') {
    if (o !== document.activeElement && o.value !== n.value) o.value = n.value;
    if ('checked' in o && o.checked !== n.checked) o.checked = n.checked;
  }
  if (o.tagName === 'OPTION' && o.selected !== n.selected) o.selected = n.selected;
}

// дети прежнего узла o становятся такими же, как у нового n: подходящие прежние остаются, недостающие берутся из n.
// Порядок восстанавливается вставками только там, где он сбит: остальные узлы не трогаются
function kids(o, n) {
  const olds = [...o.childNodes],
    news = [...n.childNodes],
    used = new Set(),
    want = [];
  news.forEach((c, i) => {
    const [x, exact] = pick(olds, used, c, i);
    if (!x) {
      want.push(c);
      st.fresh += c.nodeType === 1 ? 1 + c.getElementsByTagName('*').length : 0;
      return;
    }
    used.add(x);
    if (exact) {
      st.kept++;
      if (x.nodeType === 1) moveDeep(x, c);
    } else if (x.nodeType === 1) {
      st.patched++;
      attrs(x, c);
      moveL(x, c);
      kids(x, c);
    } else if (x.nodeValue !== c.nodeValue) x.nodeValue = c.nodeValue;
    want.push(x);
  });
  // узлы, которые вставил не этот код, а другой модуль после сборки (атрибут data-mkeep: «Избранное» над листом и т. п.),
  // остаются на своем месте: модуль обновит их сам, а не создаст заново
  for (let j = 0; j < olds.length; j++) {
    const x = olds[j];
    if (used.has(x) || !(x.nodeType === 1 && x.hasAttribute('data-mkeep'))) continue;
    used.add(x);
    const nx = olds.slice(j + 1).find(y => want.includes(y)),
      at = nx ? want.indexOf(nx) : want.length;
    want.splice(at, 0, x);
  }
  for (const x of olds) if (!used.has(x)) x.remove();
  want.forEach((x, i) => {
    const at = o.childNodes[i];
    if (at !== x) o.insertBefore(x, at || null);
  });
}

// корень: новый корень уже в документе (на нем обработчики экрана), прежний отсоединен. Дети нового корня сверяются
// с детьми прежнего: подходящий прежний встает на место нового
function into(oldP, newP) {
  const olds = [...oldP.children],
    used = new Set();
  [...newP.children].forEach((n, i) => {
    const [o, exact] = pick(olds, used, n, i);
    if (o) {
      used.add(o);
      if (exact) {
        st.kept++;
        moveDeep(o, n);
      } else {
        st.patched++;
        attrs(o, n);
        moveL(o, n);
        kids(o, n);
      }
      n.replaceWith(o);
      return;
    }
    // свой обработчик у нового или у прежнего: узел новый, но внутри — снова сверка
    const same = olds[i];
    if (same && !used.has(same) && same.tagName === n.tagName && !NEVER.test(n.tagName)) {
      used.add(same);
      into(same, n);
    } else st.fresh += 1 + n.getElementsByTagName('*').length;
  });
}

// запись innerHTML мимо своего свойства узла (лист ставит на корень свое innerHTML, которое зовет Morph.html — без этого
// выключенная сверка ушла бы в бесконечный вызов)
const raw = (el, h) => Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML').set.call(el, h);
const off = () => {
  try {
    return localStorage.getItem('vtt:noMorph') === '1';
  } catch (e) {
    return false;
  }
};
export const Morph = {
  last: null,
  // вместо el.innerHTML = html: новое содержимое сверяется с прежним, прежние узлы остаются (окна, панели, списки).
  // Обработчики, которые код вешает после этой строки, попадают на живые узлы, как и раньше
  html(el, html) {
    if (!el) return null;
    if (off() || !el.firstChild) {
      raw(el, html);
      return null;
    }
    const n = el.cloneNode(false);
    n.innerHTML = html;
    st = { kept: 0, patched: 0, fresh: 0 };
    try {
      kids(el, n);
      return (Morph.last = st);
    } catch (e) {
      console.warn('morph: пропущено', e);
      raw(el, html);
      return null;
    }
  },
  // живой корень el остается в документе, его дети сверяются с новой разметкой. Обработчики, которые код повесил на el
  // при прошлой сборке, снимаются до новой сборки (Morph.clearL), чтобы сборка повесила их заново, как на новый узел
  clearL(el) {
    if (!el) return;
    for (const [t, f, op] of el[LIS] || []) rem0.call(el, t, f, op);
    el[LIS] = [];
    for (const k of ONP) if (el[k]) el[k] = null;
    // метки «обработчики уже повешены» (root._gyPen = true и т. п.): обработчики сняты — метки тоже, иначе модуль
    // решит, что его обработчики на месте, и не повесит их снова (прежде корень создавался заново и меток на нем не было)
    for (const k of Object.keys(el)) if (k[0] === '_' && (el[k] === true || el[k] === 1)) delete el[k];
  },
  // прежний корень old (в документе) принимает атрибуты, обработчики и детей нового n; n убирается. Узлы old не покидают
  // документ — анимации появления, картинки, прокрутка и раскрытые блоки не сбрасываются
  adopt(old, n) {
    if (!old || !n || old === n) return null;
    if (off()) {
      n.isConnected ? old.remove() : old.replaceWith(n);
      return null;
    }
    st = { kept: 0, patched: 0, fresh: 0 };
    try {
      attrs(old, n);
      moveL(old, n);
      kids(old, n);
      if (n.isConnected) n.remove();
      return (Morph.last = st);
    } catch (e) {
      console.warn('morph: пропущено', e);
      if (old.isConnected) old.replaceWith(n);
      return null;
    }
  },
  // oldRoot — прежний (отсоединенный) корень, newRoot — только что собранный, уже в документе
  reuse(oldRoot, newRoot) {
    if (off()) return null;
    if (!oldRoot || !newRoot || oldRoot === newRoot || oldRoot.tagName !== newRoot.tagName) return null;
    st = { kept: 0, patched: 0, fresh: 0 };
    try {
      into(oldRoot, newRoot);
      return (Morph.last = st);
    } catch (e) {
      console.warn('morph: пропущено', e);
      return null;
    }
  },
};

// el.morphHTML = html — свойство узла объявляет обычный скрипт morph-prop.js (раньше всех модулей), сверку делает этот модуль
if (typeof window !== 'undefined') window.__vttMorph = (el, h) => Morph.html(el, h);

// Сторож полной перерисовки (правило проекта 15.12.2026 после мигания листа): в режиме проверки (страница в браузере без
// приложения или ?dbg=1) запись el.innerHTML, после которой те же куски вернулись заново (одинаковая разметка у части
// прежних детей), — это перерисовка без изменений: узлы вынуты и созданы снова, экран мигает. Пишется предупреждение
// в консоль с местом в коде, а запись — в window.__vttRedraw (проверка flk1 требует, чтобы при смене разделов их не было).
// Как исправить: Morph.html(el, html) вместо el.innerHTML = html (или Morph.adopt для корня, который строится заново)
const dev = () => {
  try {
    return (
      (!(window.api && window.api.desktop) && !new URLSearchParams(location.search).has('nodbg')) ||
      new URLSearchParams(location.search).has('dbg')
    );
  } catch (e) {
    return false;
  }
};
if (typeof Element !== 'undefined' && typeof window !== 'undefined' && !Element.prototype.__vttRedraw && dev()) {
  Element.prototype.__vttRedraw = 1;
  const D = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(Element.prototype, 'innerHTML', {
    configurable: true,
    enumerable: D.enumerable,
    get() {
      return D.get.call(this);
    },
    set(v) {
      // только видимый крупный кусок экрана: окно, панель, лист, список (мелкие подписи и строки не в счет).
      // Сверяются куски до 3 уровней вглубь: у листа под корнем один .sheet, а повторяются его блоки
      const big = this.isConnected && this.getElementsByTagName('*').length >= 40,
        top = el => {
          const L = [];
          const walk = (x, d) => {
            for (const c of x.children) {
              L.push(c);
              if (d < 3) walk(c, d + 1);
            }
          };
          walk(el, 1);
          return L;
        },
        before = big
          ? new Set(
              top(this)
                .map(x => x.outerHTML)
                .filter(h => h.length > 80)
            )
          : null;
      D.set.call(this, v);
      if (!before || !before.size) return;
      const now = top(this).filter(x => x.outerHTML.length > 80),
        S = now.filter(x => before.has(x.outerHTML) && !before.has(x.parentElement === this ? '' : x.parentElement.outerHTML)),
        same = S.length,
        bytes = S.reduce((a, x) => a + x.outerHTML.length, 0);
      // два и больше одинаковых куска или один крупный (полоса вкладок, кнопки окон, блок листа)
      if (same >= 2 || bytes >= 1500) {
        const where = (new Error().stack || '')
            .split('\n')
            .slice(1)
            .filter(l => !/ui-morph\.js/.test(l))
            .slice(0, 2)
            .join(' ← ')
            .trim(),
          rec = {
            el: (this.id ? '#' + this.id : '') || this.tagName.toLowerCase() + '.' + String(this.className).split(' ')[0],
            same,
            of: now.length,
            where,
          };
        (window.__vttRedraw || (window.__vttRedraw = [])).push(rec);
        console.warn(
          `morph: «${rec.el}» перерисован целиком, ${same} из ${rec.of} кусков вернулись без изменений — мигание. Нужно Morph.html вместо innerHTML.`,
          where
        );
      }
    },
  });
}
