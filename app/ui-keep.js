// Интерфейс не «дергается»: после перерисовки панели, окна или листа
//  1) раскрытые и свернутые блоки (<details>) остаются такими, как их оставил пользователь;
//  2) прокручиваемые области возвращаются на прежнее место (если перерисовка — не переход на другой экран);
//  3) фокус, курсор и введенный текст не теряются у перерисованного поля.
// Перерисовка кодом приложения — это замена содержимого (innerHTML и т. п.): новые узлы ловит MutationObserver и возвращает им состояние
// по устойчивому ключу (путь предков по классам и id, номер среди одинаковых соседей, у блока — текст заголовка).
// Состояние «открыт/закрыт» берется только из действий пользователя (щелчок по заголовку, Enter, пробел); открытие блока кодом в шаблоне —
// значение по умолчанию, пока пользователь блок не трогал. Прокрутка не возвращается, если код сам выставил scrollTop/scrollTo у нового узла.
// Замена прежнего scroll-keep.js (тот возвращал прокрутку только после щелчка).
// VTT Workshop © Sardor Isakhodjaev
const VOL =
  /^(on|open|opened|active|act|sel|selected|hidden|busy|dirty|disabled|collapsed|expanded|bad|ok|focus|hover|first|last|loading|measuring|editing|empty|zero|new|show|shown|pulse|flash)$/;
// классы, которые страница получает уже после отрисовки, в ключ не входят: f-… ставит ui-flags.js, lk-… — ui-look.js по размеру блока.
// С ними ключ нового узла в момент вставки не совпадал с запомненным, и выбор расы или класса в «Создании» сбрасывал список наверх
const seg = el => {
  const c = [...el.classList].filter(x => !VOL.test(x) && !/^(is-|has-|mat-|on-|f-|lk-)/.test(x)).slice(0, 3);
  return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (c.length ? '.' + c.join('.') : '');
};
function keyOf(el) {
  const parts = [];
  let n = el,
    depth = 0;
  while (n && n !== document.body && n !== document.documentElement && depth < 9) {
    const s = seg(n);
    let i = 0;
    if (n.parentElement)
      for (const sib of n.parentElement.children) {
        if (sib === n) break;
        if (seg(sib) === s) i++;
      }
    parts.push(s + (i ? '[' + i + ']' : ''));
    if (n.id) break;
    n = n.parentElement;
    depth++;
  }
  return parts.join('<');
}
const sumKey = d => {
  const s = d.querySelector(':scope > summary');
  // числа в заголовке (счетчики «Навыки · 12», «⋯3») меняются сами — в ключ не входят
  return (
    keyOf(d) +
    '|' +
    (s
      ? s.textContent
          .replace(/[0-9]+/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40)
      : '')
  );
};

// ---------- раскрытые блоки ----------
const det = new Map(); // ключ → открыт (только то, что менял пользователь)
let lastUser = 0;
const back = new WeakSet();
const userNote = () => (lastUser = Date.now());
document.addEventListener(
  'click',
  e => {
    if (e.target.closest && e.target.closest('summary')) userNote();
  },
  true
);
document.addEventListener(
  'keydown',
  e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('summary')) userNote();
  },
  true
);
document.addEventListener(
  'toggle',
  e => {
    const d = e.target;
    if (!d || d.tagName !== 'DETAILS') return;
    // переключение, которое мы сами только что вернули блоку, пользовательским не считается
    if (back.has(d)) return void back.delete(d);
    const k = sumKey(d);
    // новую запись создает только пользователь; уже известную обновляет любое переключение (в том числе кодом)
    if (Date.now() - lastUser < 600 || det.has(k)) {
      det.set(k, d.open);
      if (det.size > 3000) det.delete(det.keys().next().value);
    }
  },
  true
);

// ---------- прокрутка ----------
const scrolls = new Map(); // ключ → { top, h }
// последние звенья запомненных ключей (сам прокрученный узел): по ним новые узлы отсеиваются без чтения scrollTop,
// иначе каждое чтение размеров у тысяч узлов после перерисовки заставляло браузер пересчитывать раскладку
let tails = null;
const tailSet = () => tails || (tails = new Set([...scrolls.keys()].map(k => k.split('<')[0].replace(/\[\d+\]$/, ''))));
const explicit = new WeakSet(); // узлы, которым код сам задавал прокрутку
const D = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
if (D && D.set && D.get) {
  Object.defineProperty(Element.prototype, 'scrollTop', {
    configurable: true,
    enumerable: D.enumerable,
    get() {
      return D.get.call(this);
    },
    set(v) {
      explicit.add(this);
      D.set.call(this, v);
    },
  });
}
for (const m of ['scrollTo', 'scrollBy', 'scrollIntoView']) {
  const o = Element.prototype[m];
  if (typeof o === 'function')
    Element.prototype[m] = function (...a) {
      explicit.add(this);
      return o.apply(this, a);
    };
}
const setTop = (el, v) => D.set.call(el, v);
let pendS = new Set(),
  rafS = 0;
document.addEventListener(
  'scroll',
  e => {
    const t = e.target;
    if (!t || t === document || t.nodeType !== 1) return;
    pendS.add(t);
    if (!rafS)
      rafS = requestAnimationFrame(() => {
        rafS = 0;
        for (const el of pendS) {
          if (!el.isConnected) continue;
          const k = keyOf(el);
          if (el.scrollTop > 0) scrolls.set(k, { top: el.scrollTop, h: el.scrollHeight });
          else scrolls.delete(k);
        }
        pendS = new Set();
        if (scrolls.size > 400) scrolls.delete(scrolls.keys().next().value);
        tails = null;
      });
  },
  true
);
// переход на другой экран, вкладку или шаг — прокрутка прежнего не нужна
const NAV =
  '[data-tab],[data-ptab],[data-step],[data-go],[data-go2],[data-wotab],[data-ttab],[data-tui],[data-pick],[data-sysgo],.tab,.stab,.wz-s';
document.addEventListener(
  'click',
  e => {
    const m = e.target.closest && e.target.closest(NAV);
    // у корня мастера тоже есть data-step: переходом считается только сама кнопка или вкладка
    if (m && m.matches('button, a, [role="tab"], .tab, .stab, .wz-s, [data-pick], [data-sysgo]')) {
      scrolls.clear();
      tails = null;
    }
  },
  true
);
addEventListener('hashchange', () => (scrolls.clear(), (tails = null)));
addEventListener('popstate', () => (scrolls.clear(), (tails = null)));

// ---------- фокус и ввод ----------
let foc = null;
const textLike = el =>
  el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|number|tel|url|email|password|)$/.test(el.type)));
const noteFocus = el => {
  // только поля, где печатают: после выбора в списке пользователь ждет, что клавиши пойдут в приложение, а не в список
  if (!el || !textLike(el)) return;
  let s = null,
    e2 = null;
  try {
    s = el.selectionStart;
    e2 = el.selectionEnd;
  } catch (err) {
    /* у части типов полей выделения нет */
  }
  foc = { el, key: keyOf(el), tag: el.tagName, type: el.type, s, e: e2, val: el.value, t: Date.now() };
};
document.addEventListener('focusin', e => noteFocus(e.target), true);
// пользователь сам увел фокус (щелчок в другое место, Tab) — возвращать его старому полю нельзя.
// Если фокус пропал потому, что поле заменила перерисовка (никто не щелкал и не нажимал Tab), его вернет наблюдатель.
let lastNav = 0;
document.addEventListener(
  'pointerdown',
  e => {
    if (foc && foc.el && !foc.el.contains(e.target)) lastNav = Date.now();
  },
  true
);
document.addEventListener(
  'keydown',
  e => {
    if (e.key === 'Tab' || e.key === 'Escape') lastNav = Date.now();
  },
  true
);
document.addEventListener(
  'focusout',
  e => {
    if (foc && foc.el === e.target && Date.now() - lastNav < 500) foc = null;
  },
  true
);
document.addEventListener('input', e => noteFocus(e.target), true);
document.addEventListener('keyup', e => noteFocus(e.target), true);
document.addEventListener('click', e => noteFocus(document.activeElement === e.target ? e.target : null), true);

// ---------- возвращаем состояние новым узлам ----------
const uniq = [];
function process(nodes) {
  uniq.length = 0;
  for (const n of nodes) {
    if (n.nodeType !== 1 || !n.isConnected) continue;
    uniq.push(n);
  }
  if (!uniq.length) return;
  const dets = [];
  const cand = [];
  for (const n of uniq) {
    if (n.tagName === 'DETAILS') dets.push(n);
    if (n.childElementCount) {
      n.querySelectorAll('details').forEach(x => dets.push(x));
      if (scrolls.size) n.querySelectorAll('*').forEach(x => cand.push(x));
    }
    if (scrolls.size) cand.push(n);
  }
  if (dets.length && det.size) {
    for (const d of dets) {
      const st = det.get(sumKey(d));
      if (st != null && d.open !== st) {
        back.add(d);
        d.open = st;
        // выбор пользователя: сверка ui-morph.js при следующей перерисовке не вернет блоку состояние из разметки
        // (блок, раскрытый в журнале одного персонажа, у другого открывался и после первой же правки закрывался сам)
        d[Symbol.for('vtt.userToggled')] = 1;
      }
    }
  }
  if (cand.length) {
    const tl = tailSet();
    for (const el of cand) {
      if (!tl.has(seg(el)) || explicit.has(el) || el.scrollTop !== 0 || el.scrollHeight <= el.clientHeight + 4) continue;
      const r = scrolls.get(keyOf(el));
      if (!r) continue;
      if (el.scrollHeight >= r.h * 0.7 && el.scrollHeight <= r.h * 1.6) setTop(el, Math.min(r.top, el.scrollHeight - el.clientHeight));
    }
  }
  // фокус: поле, на котором стоял пользователь, заменили — находим такое же и возвращаем
  if (foc && foc.el && !foc.el.isConnected && Date.now() - foc.t < 6000) {
    const old = { ...foc }; // focus() ниже вызывает focusin и затирает foc
    const a = document.activeElement;
    if (!a || a === document.body || a === document.documentElement) {
      let hit = null;
      for (const n of uniq) {
        const pool =
          n.matches && n.matches(old.tag) ? [n, ...n.querySelectorAll(old.tag)] : n.querySelectorAll ? n.querySelectorAll(old.tag) : [];
        for (const x of pool) if (x.type === old.type && keyOf(x) === old.key) hit = hit || x;
      }
      if (hit && !hit.disabled) {
        hit.focus({ preventScroll: true });
        if (textLike(hit)) {
          // введенный текст терять нельзя: пустое поле после перерисовки получает то, что печатал пользователь
          // если приложение само очистило старое поле (отправка команды, сообщения), возвращать нечего
          if (hit.value === '' && old.val && Date.now() - old.t < 1500 && (!old.el || old.el.value === old.val)) hit.value = old.val;
          try {
            if (old.s != null && hit.value === old.val) hit.setSelectionRange(old.s, old.e);
            else hit.setSelectionRange(hit.value.length, hit.value.length);
          } catch (err) {
            /* у части типов полей выделения нет */
          }
        }
        noteFocus(hit);
      }
    }
  }
}
let queue = [];
const mo = new MutationObserver(recs => {
  for (const r of recs) for (const n of r.addedNodes) queue.push(n);
  if (!queue.length) return;
  const q = queue;
  queue = [];
  try {
    process(q);
  } catch (err) {
    /* состояние интерфейса — удобство, оно не должно ломать перерисовку */
  }
});
const start = () => document.body && mo.observe(document.body, { childList: true, subtree: true });
if (document.body) start();
else addEventListener('DOMContentLoaded', start);

// для тестов и отладки
window.__uiKeep = { keyOf, det, scrolls };
