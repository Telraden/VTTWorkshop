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
if (typeof EventTarget !== 'undefined' && !EventTarget.prototype.__vttMark) {
  const add0 = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (t, f, o) {
    if (this && this.nodeType === 1) this[LIS] = 1;
    return add0.call(this, t, f, o);
  };
  EventTarget.prototype.__vttMark = 1;
}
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
const hasL = el => !!el[LIS] || ONP.some(k => el[k]);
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
const fit = (o, n) =>
  o.nodeType === n.nodeType &&
  (o.nodeType !== 1 || (o.tagName === n.tagName && !NEVER.test(o.tagName) && !hasL(o) && !hasL(n) && keyOf(o) === keyOf(n)));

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
function attrs(o, n) {
  const det = o.tagName === 'DETAILS' && !!o[USER];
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
    if (exact) st.kept++;
    else if (x.nodeType === 1) {
      st.patched++;
      attrs(x, c);
      kids(x, c);
    } else if (x.nodeValue !== c.nodeValue) x.nodeValue = c.nodeValue;
    want.push(x);
  });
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
      if (exact) st.kept++;
      else {
        st.patched++;
        attrs(o, n);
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
      el.innerHTML = html;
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
      el.innerHTML = html;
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
