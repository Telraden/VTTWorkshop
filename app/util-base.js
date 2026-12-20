import { reg, G$ } from './reg.js';
import { Chars } from './data-io.js';
import { Net } from './data-io.js';
// Основа: выбор элементов, разметка HTM, экранирование, сообщения, значки, окно ввода, чистка чужой разметки, хранение частями
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Общие помощники
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// Разметка в несколько строк. HTM`…` — обычная шаблонная строка, в которой перенос строки после «\» и отступ следующей строки
// в текст не попадают: длинную разметку можно писать по тегу на строку, а получается та же самая строка, что и в одну линию.
const HTM_PARTS = new WeakMap();
const HTM_ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };
function htmCook(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c !== '\\') {
      out += c;
      continue;
    }
    const n = raw[++i];
    if (n === '\n' || n === '\r') {
      // продолжение строки: пропустить перенос и отступ после него
      if (n === '\r' && raw[i + 1] === '\n') i++;
      while (raw[i + 1] === ' ' || raw[i + 1] === '\t') i++;
    } else if (n === 'x') {
      out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (n === 'u') {
      if (raw[i + 1] === '{') {
        const e = raw.indexOf('}', i);
        out += String.fromCodePoint(parseInt(raw.slice(i + 2, e), 16));
        i = e;
      } else {
        out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
        i += 4;
      }
    } else out += n in HTM_ESC ? HTM_ESC[n] : n;
  }
  return out;
}
function HTM(strings, ...vals) {
  let P = HTM_PARTS.get(strings);
  if (!P) HTM_PARTS.set(strings, (P = strings.raw.map(htmCook)));
  let out = P[0];
  for (let i = 0; i < vals.length; i++) out += `${vals[i]}${P[i + 1]}`;
  return out;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sign = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '±0');
// число по-русски: до d знаков после запятой, запятая вместо точки (2,5 вместо 2.5)
const numRu = (n, d = 2) => String(Math.round(n * 10 ** d) / 10 ** d).replace('.', ',');
// поиск: без учета регистра, «ё» и «е» — одна буква (общий для лора, компендиума, Ctrl+K, главной)
const normQ = s =>
  String(s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');
// тот же текст, набранный в другой раскладке клавиатуры («cbkf» → «сила», «ыцщкв» → «sword»)
const KB_EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.",
  KB_RU = 'йцукенгшщзхъфывапролджэячсмитьбю';
const kbSwap = s => {
  let o = '';
  for (const ch of normQ(s)) {
    const a = KB_EN.indexOf(ch),
      b = KB_RU.indexOf(ch);
    o += a >= 0 ? KB_RU[a] : b >= 0 ? KB_EN[b] : ch;
  }
  return o;
};
// одно слово запроса похоже на слово строки с одной опечаткой (замена, пропуск или лишняя буква)
const near1 = (w, hay) => {
  const n = w.length;
  for (const t of hay.split(/[^a-zа-я0-9]+/)) {
    if (t.length < 4 || Math.abs(t.length - n) > 1) continue;
    let i = 0,
      j = 0,
      d = 0;
    while (i < n && j < t.length && d < 2) {
      if (w[i] === t[j]) {
        i++;
        j++;
      } else if (n === t.length && w[i] === t[j + 1] && w[i + 1] === t[j]) {
        // две соседние буквы переставлены — одна опечатка
        d++;
        i += 2;
        j += 2;
      } else {
        d++;
        if (n > t.length) i++;
        else if (n < t.length) j++;
        else {
          i++;
          j++;
        }
      }
    }
    if (d + (n - i) + (t.length - j) < 2) return true;
  }
  return false;
};
// Умный поиск: строка подходит под запрос, если содержит его (без регистра, «е» = «ё»), содержит его же в другой
// раскладке клавиатуры, либо все слова запроса встречаются в любом порядке; в слове от 5 букв прощается одна опечатка.
// Возвращает 0 (не подходит) или вес: 4 — с начала строки, 3 — подстрока, 2 — по словам или другая раскладка, 1 — с опечаткой.
const smartHit = (hay, q) => {
  const H = normQ(hay),
    Q = normQ(q).trim();
  if (!Q) return 4;
  const i = H.indexOf(Q);
  if (i === 0) return 4;
  if (i > 0) return 3;
  const W = Q.split(/\s+/);
  if (W.length > 1 && W.every(w => H.includes(w))) return 2;
  const S = kbSwap(Q);
  if (S !== Q && H.includes(S)) return 2;
  if (W.every(w => H.includes(w) || (w.length >= 5 && near1(w, H)))) return 1;
  return 0;
};
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = o => JSON.parse(JSON.stringify(o));
// Сообщение внизу. Обычное уходит само через 4 секунды. Неудача (kind 'bad': провал, «стена мешает») — через 7 секунд,
// с крестиком. Сбой приложения (kind 'err') не уходит по таймеру: остается, пока его не закроют крестиком или Esc или
// пока его не сменит следующее сообщение.
function toast(msg, kind = '') {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  clearTimeout(toast.t);
  if (/\b(bad|err)\b/.test(kind)) {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'toast-x';
    x.setAttribute('aria-label', 'Закрыть сообщение');
    x.title = 'Закрыть (Esc)';
    x.innerHTML = icon('close');
    x.onclick = () => (t.className = 'toast');
    t.append(x);
    t.className = 'toast show has-undo ' + (/\berr\b/.test(kind) ? 'bad ' : '') + kind;
    if (/\berr\b/.test(kind)) return;
    // пока на сообщении мышь или фокус, оно не уходит
    const hide = () => {
      if (t.matches(':hover') || t.contains(document.activeElement)) return void (toast.t = setTimeout(hide, 1500));
      t.className = 'toast';
    };
    toast.t = setTimeout(hide, 7000);
    return;
  }
  t.className = 'toast show ' + kind;
  toast.t = setTimeout(() => (t.className = 'toast'), 4000);
}
// Общий разбор Esc для плавающих окон (решение автора 11.12.2026). Окно объявляет себя один раз:
// escLayer(() => элемент окна или null, если закрыто, e => закрыть; вернуть false — «не мое, дальше», { stop, low }).
// Esc получает одно окно — то, что открыли или тронули (щелчок, фокус) последним; если оно отказалось — следующее.
// Пока открыто обычное окно (#mdl, окно подтверждения, переход, поиск), плавающие окна Esc не получают: у тех свой разбор.
// stop — дальше Esc не идет (прежние окна делали stopImmediatePropagation); low — всегда последним (сообщение об ошибке).
// Слушатель — первый на document в фазе всплытия: обработчики внутри окна (очистить поиск, закрыть меню) успевают раньше
const ESC = [];
let escN = 0;
const ESC_MODAL = '.mdl, .modal, #jump, #findBar';
function escLayer(el, fn, opt = {}) {
  const r = { el, fn, opt, seq: 0, cur: null };
  ESC.push(r);
  return () => ESC.splice(ESC.indexOf(r) >>> 0, 1);
}
// заметить новые окна (элемент сменился — окно открыто заново) и поднять то, в котором щелкнули или стоит фокус
function escScan(t) {
  for (const r of ESC) {
    let x = null;
    try {
      x = r.el();
    } catch (e) {
      x = null;
    }
    if (x && !x.isConnected) x = null;
    if (x !== r.cur) {
      r.cur = x;
      r.seq = x && !r.opt.low ? ++escN : 0;
    }
    if (x && t && !r.opt.low && x.contains && x.contains(t)) r.seq = ++escN;
  }
}
if (typeof document !== 'undefined') {
  for (const ev of ['pointerdown', 'focusin']) document.addEventListener(ev, e => escScan(e.target), true);
  // окно, добавленное в страницу, сразу встает наверх стопки: иначе два окна, открытые без щелчка и фокуса,
  // получали места по порядку регистрации, а не по порядку открытия (esc1: «экран, потом шпаргалка»)
  if (typeof MutationObserver === 'function' && document.body)
    new MutationObserver(() => escScan(null)).observe(document.body, { childList: true });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return void escScan(null);
    escScan(null);
    if (document.querySelector(ESC_MODAL)) return;
    const L = ESC.filter(r => r.cur).sort((a, b) => b.seq - a.seq);
    for (const r of L) {
      let res;
      try {
        res = r.fn(e);
      } catch (err) {
        console.error(err);
        res = false;
      }
      if (res === false) continue;
      if (r.opt.stop) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
  });
}
// Esc закрывает висящую ошибку, если не открыто ни одно окно (у окон свой Esc)
if (typeof document !== 'undefined')
  escLayer(
    () => {
      const t = document.getElementById('toast');
      return t && t.classList.contains('show') && t.querySelector('.toast-x') ? t : null;
    },
    // сюда Esc доходит, только если ни одно окно его не взяло
    () => {
      document.getElementById('toast').className = 'toast';
    },
    { low: true }
  );
// Значок синхронизации в левом верхнем углу (вместо всплывающих «Сохранено» и сообщений сети): зеленый — записано,
// красный — ошибка или нет связи; последние сообщения — в подсказке и по щелчку. kind: 'ok' | 'bad' | 'busy'
const SYNC = [];
function syncMark(kind = 'ok', text = '') {
  if (typeof document === 'undefined') return;
  let b = document.getElementById('syncDot');
  if (!b) {
    b = document.createElement('button');
    b.type = 'button';
    b.id = 'syncDot';
    b.className = 'sync-dot';
    b.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-update"/></svg>`;
    b.onclick = () => toast(SYNC.length ? SYNC[0].t + ' ' + SYNC[0].m : 'Все сохранено', b.classList.contains('bad') ? 'bad' : '');
    const top = document.querySelector('header.top');
    // окно игроков без шапки — значок сам по себе в углу
    if (top && !document.body.classList.contains('player-mode')) top.prepend(b);
    else document.body.appendChild(b);
  }
  if (text) {
    const d = new Date();
    // одно и то же сообщение подряд не копится
    if (!SYNC.length || SYNC[0].m !== text)
      SYNC.unshift({ m: String(text), t: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') });
    else SYNC[0].t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    SYNC.length = Math.min(SYNC.length, 8);
  }
  b.classList.remove('ok', 'bad', 'busy', 'pulse');
  b.classList.add(kind);
  void b.offsetWidth;
  b.classList.add('pulse');
  b.title =
    (kind === 'bad' ? 'Ошибка синхронизации' : kind === 'busy' ? 'Синхронизация…' : 'Все сохранено') +
    (SYNC.length ? ':' + String.fromCharCode(10) + SYNC.map(x => x.t + ' ' + x.m).join(String.fromCharCode(10)) : '');
  b.setAttribute('aria-label', kind === 'bad' ? 'Ошибка синхронизации' : kind === 'busy' ? 'Синхронизация' : 'Все сохранено');
  // объявление для читалки — отдельным скрытым узлом (#syncLive в index.html), а не самой кнопкой: кнопка с aria-live
  // зачитывалась бы целиком при каждой перемене. Объявляются сообщения и ошибки; одно и то же подряд — один раз
  const live = document.getElementById('syncLive');
  if (live && (text || kind === 'bad')) {
    const say = text ? String(text) : 'Ошибка синхронизации';
    if (live.textContent !== say) live.textContent = say;
  }
}
// значок виден сразу после запуска
if (typeof document !== 'undefined')
  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', () => syncMark('ok'))
    : setTimeout(() => syncMark('ok'), 0);
function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// значок из данных системы: SVG рисуется маской цветом текста (виден в любой теме, акцент полупрозрачный), остальное — картинкой
// путь для url("…") в style: кодируются только опасные знаки (кавычки, скобки, \, &, ;, < >) — иначе путь вроде
// «Hunter's Mark.svg» ломал бы правило; уже закодированные пути (%20 от icoSrc) не трогаются. more — только готовые атрибуты
const cssUrl = src => String(src).replace(/["'()\\&;<>]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
// значки рас, классов и фракций АвПП: цветные (по WoW) или одноцветные — настройка «Иконки»
const avMono = () => {
  try {
    return localStorage.getItem('vtt:avMono') === '1';
  } catch (e) {
    return false;
  }
};
const avIco = src =>
  avMono() ? String(src || '').replace(/systems\/avpp\/art\/(races|classes|factions)\//, 'systems/avpp/art/mono/$1/') : src;
// малый значок класса АвПП (48 px, art/classes/s0…s9) — там, где значок мелкий (обычный .ico); крупные места берут c0…c9
const avSmall = (src, cls) =>
  /(^|\s)ico(\s|$)/.test(cls) ? String(src || '').replace(/(systems\/avpp\/art\/classes\/)c(\d)\.webp/, '$1s$2.webp') : src;
const icoTag = (src0, cls = 'ico', more = '') => {
  const src = avIco(avSmall(src0, cls));
  return icoTag0(src, cls, more);
};
const icoTag0 = (src, cls = 'ico', more = '') =>
  /\.svg(\?|$)/i.test(String(src || ''))
    ? `<span class="${cls} ico-m" aria-hidden="true" style="--i:url(&quot;${cssUrl(src)}&quot;)"${more}></span>`
    : `<img class="${cls}" src="${esc(src)}" alt=""${more}>`;
const icon = (id, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
// ---------- свои малые окна: ввод строки и подтверждение ----------
// Кнопка, с которой пришел запрос: последний щелчок или нажатие клавиши на кнопке. Окно встает рядом с ней,
// если запрос пришел сразу после нажатия; иначе — небольшой карточкой по центру.
let askTrig = null;
if (typeof document !== 'undefined') {
  const SEL = 'button, a, summary, input, select, [tabindex], [role="button"], [role="menuitem"]';
  document.addEventListener(
    'pointerdown',
    e => {
      if (e.target.closest && !e.target.closest('.mdl.ask'))
        askTrig = { el: e.target.closest(SEL) || e.target, x: e.clientX, y: e.clientY, t: Date.now() };
    },
    true
  );
  document.addEventListener(
    'keydown',
    e => {
      if (
        (e.key === 'Enter' || e.key === ' ') &&
        e.target.closest &&
        e.target.closest('button, summary, a') &&
        !e.target.closest('.mdl.ask')
      )
        askTrig = { el: e.target, t: Date.now() };
    },
    true
  );
}
// ставит окно у кнопки (ниже, при нехватке места — выше), не выходя за экран; на узком экране — лист снизу (стили .ask-pop)
function askPlace(o, box) {
  const T = askTrig;
  if (!T || Date.now() - T.t > 1500 || !T.el || innerWidth <= 600) return null;
  // кнопка могла исчезнуть после перерисовки (пункт меню) — тогда окно встает у места щелчка
  const live = T.el.isConnected,
    r = live ? T.el.getBoundingClientRect() : { width: 0, height: 0 };
  // щелчок по большой области (строка, холст) — окно у курсора, а не у края области
  const big = !live || r.width > 420 || r.height > 120 || (!r.width && !r.height);
  if (big && T.x == null) return null;
  const ax = big ? { left: T.x, right: T.x, top: T.y, bottom: T.y } : r;
  o.classList.add('ask-pop');
  const w = box.offsetWidth,
    hh = box.offsetHeight;
  const x = Math.min(Math.max(8, ax.left), innerWidth - w - 8);
  let y = ax.bottom + 6;
  if (y + hh > innerHeight - 8) y = ax.top - hh - 6;
  if (y < 8) y = Math.max(8, innerHeight - hh - 8);
  box.style.left = Math.round(x) + 'px';
  box.style.top = Math.round(y) + 'px';
  return live ? T.el : null;
}
// ---------- окна поверх экрана: доступность (WCAG 2.2) ----------
// Каждое окно (Rules.modal, askText, askOk): роль dialog и aria-modal, имя — по заголовку окна, Tab не уходит из окна,
// фон (шапка и экран) недоступен (inert), пока открыто хоть одно окно; после закрытия фокус — на прежнее место.
// Окна вложенные: стопка, Tab держится в верхнем. Окно, убранное мимо своих функций (remove() в модулях), замечает
// наблюдатель за body: стопка чистится, фон снова доступен.
const DLG = [];
let dlgInert = [],
  dlgN = 0,
  // перетаскивание из окна на экран (запись справочника на лист): пока оно идет, фон доступен — inert не принимает drop
  dlgDrag = false;
const DLG_FOC =
  'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
const dlgFocusable = box =>
  [...box.querySelectorAll(DLG_FOC)].filter(
    el => !el.closest('[inert]') && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  );
function dlgSync() {
  for (let i = DLG.length - 1; i >= 0; i--) if (!DLG[i].o.isConnected) dlgDrop(i);
  if (DLG.length && !dlgDrag) {
    for (const el of document.querySelectorAll('body > header.top, body > #view'))
      if (!el.inert) {
        el.inert = true;
        dlgInert.push(el);
      }
  } else {
    if (!DLG.length) dlgDrag = false;
    dlgInert.forEach(el => (el.inert = false));
    dlgInert = [];
  }
}
// окно ушло из стопки: фокус — на место, откуда оно открыто (если окно было верхним и фокус потерялся или остался в нем);
// back === false — окно сменяется другим, фокус не переносится
function dlgDrop(i, back) {
  const [r] = DLG.splice(i, 1),
    top = i === DLG.length,
    a = document.activeElement,
    lost = !a || a === document.body || !a.isConnected || r.box.contains(a);
  const t = back === false ? null : back || r.back;
  if (top && lost && t && t.isConnected && t.focus)
    setTimeout(() => {
      // фон еще мог быть недоступен в этот миг — фокус ставится после снятия inert
      const now = document.activeElement;
      if (!now || now === document.body || r.box.contains(now)) t.focus({ preventScroll: true });
    }, 0);
}
// o — слой окна (то, что снимается при закрытии), box — само окно. label — имя окна, если в нем нет заголовка
function dlgOpen(o, box, opt = {}) {
  box.setAttribute('role', opt.alert ? 'alertdialog' : 'dialog');
  box.setAttribute('aria-modal', 'true');
  const hd = box.querySelector('h1, h2, h3');
  if (hd && hd.textContent.trim()) {
    hd.id = hd.id || 'dlg-h' + ++dlgN;
    box.setAttribute('aria-labelledby', hd.id);
    box.removeAttribute('aria-label');
  } else if (!box.getAttribute('aria-label')) box.setAttribute('aria-label', opt.label || 'Окно');
  for (const x of box.querySelectorAll('.mdl-x')) x.setAttribute('aria-label', 'Закрыть');
  const a = document.activeElement,
    back = opt.back !== undefined ? opt.back : a && a !== document.body && !o.contains(a) ? a : null;
  DLG.push({ o, box, back });
  dlgSync();
}
// окно закрыто своей функцией: back — куда вернуть фокус (иначе туда, где он был при открытии)
function dlgClose(o, back) {
  const i = DLG.findIndex(r => r.o === o);
  if (i >= 0) dlgDrop(i, back);
  dlgSync();
}
// куда вернется фокус после закрытия окна (для окна, которое заменяет собой прежнее)
const dlgBack = o => (DLG.find(r => r.o === o) || {}).back || null;
if (typeof document !== 'undefined') {
  // Tab и Shift+Tab — по кругу внутри верхнего окна
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Tab' || !DLG.length) return;
      const r = DLG[DLG.length - 1];
      if (!r.o.isConnected) return dlgSync();
      const L = dlgFocusable(r.box);
      if (!L.length) return e.preventDefault();
      const a = document.activeElement,
        i = L.indexOf(a);
      if (!r.box.contains(a)) {
        e.preventDefault();
        (e.shiftKey ? L[L.length - 1] : L[0]).focus();
      } else if (e.shiftKey && i === 0) {
        e.preventDefault();
        L[L.length - 1].focus();
      } else if (!e.shiftKey && i === L.length - 1) {
        e.preventDefault();
        L[0].focus();
      }
    },
    true
  );
  // перетаскивание началось в окне (и окно его не отменило): фон снова принимает drop; по окончании — опять недоступен
  document.addEventListener('dragstart', e => {
    if (e.defaultPrevented || !DLG.some(r => r.box.contains(e.target))) return;
    dlgDrag = true;
    dlgInert.forEach(el => (el.inert = false));
    dlgInert = [];
  });
  // dragend не дойдет до документа, если источник успел уйти из разметки (перерисовка) — тогда хватает drop
  const dragDone = () => {
    if (!dlgDrag) return;
    dlgDrag = false;
    dlgSync();
  };
  document.addEventListener('dragend', dragDone);
  document.addEventListener('drop', () => setTimeout(dragDone, 0));
  const watch = () => new MutationObserver(() => DLG.some(r => !r.o.isConnected) && dlgSync()).observe(document.body, { childList: true });
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch);
}

// ввод строки своим окном (window.prompt в приложении не работает): малое окно у кнопки, иначе карточка по центру
function askText(title, def = '') {
  return new Promise(res => {
    const o = h(
      HTM`<div class="mdl ask"><div class="mdl-b" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><input class="ask-in" value="${esc(def)}" aria-label="${esc(title)}"><div class="row gap ask-act">\
        <span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">Применить</button>\
        </div></div></div>`
    );
    const prev = document.activeElement;
    document.body.appendChild(o);
    const back = askPlace(o, o.firstElementChild);
    dlgOpen(o, o.firstElementChild, { back: prev && prev !== document.body && prev.isConnected ? prev : back });
    const i = $('.ask-in', o);
    i.focus();
    i.select();
    const done = v => {
      o.remove();
      dlgClose(o);
      res(v);
    };
    o.addEventListener('pointerdown', e => {
      if (e.target === o) done(null);
    });
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask === '1' ? i.value.trim() || null : null);
    });
    i.addEventListener('keydown', e => {
      if (e.key === 'Enter') done(i.value.trim() || null);
      if (e.key === 'Escape') {
        e.stopPropagation();
        done(null);
      }
    });
  });
}
// Подтверждение своим окном вместо системного confirm(): малое окно у кнопки, Enter — да, Esc и щелчок мимо — нет.
// okText — подпись главной кнопки («Удалить», «Убрать»…); без нее берется первое слово вопроса; opt.no — подпись отказа (по умолчанию «Отмена»). Возвращает Promise<boolean>.
// Автопроверки (браузер под управлением Playwright) получают прежний системный запрос — их обработчики
// p.on('dialog') работают как раньше; свое окно в проверке включает window.__ownDialogs = true.
function askOk(text, okText = '', opt = {}) {
  if (typeof navigator !== 'undefined' && navigator.webdriver && !window.__ownDialogs && typeof confirm === 'function')
    return Promise.resolve(confirm(text));
  // главная кнопка — глагол вопроса: из начала текста, иначе из последней фразы («…уже есть подземелье. Заменить его?»)
  // или после двоеточия («Ядерный удар: уничтожить 90% войск?»)
  const VERB =
    /^(?:Все равно\s+)?(Удалить|Продолжить|Убрать|Очистить|Сбросить|Продать|Отдать|Вернуть|Восстановить|Применить|Вычесть|Уменьшить|Заменить|Сменить|Вырвать|Уничтожить|Взять|Запустить|Закончить|Отключить|Скачать)/i;
  const tail = String(text)
    .split(/(?<=[.:!?])\s+/)
    .map(x => x.trim())
    .filter(Boolean);
  const m =
    VERB.exec(text) ||
    [...tail]
      .reverse()
      .map(x => VERB.exec(x))
      .find(Boolean);
  const yes = okText || (m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : 'Да'),
    danger = opt.danger ?? /^(Удалить|Убрать|Очистить|Сбросить|Вырвать|Уничтожить)/.test(yes);
  return new Promise(res => {
    const o = h(
      HTM`<div class="mdl ask ask-ok"><div class="mdl-b" role="alertdialog" aria-modal="true" aria-label="Подтверждение" aria-describedby="askq${++dlgN}"><p class="ask-q" id="askq${dlgN}">${esc(text)}</p><div class="row gap ask-act">\
        <span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">${esc(opt.no || 'Отмена')}</button><button type="button" class="btn sm${danger ? ' danger' : ''}" data-ask="1" data-tip="Enter">${esc(yes)}</button>\
        </div></div></div>`
    );
    const prev = document.activeElement;
    document.body.appendChild(o);
    const back = askPlace(o, o.firstElementChild);
    dlgOpen(o, o.firstElementChild, {
      alert: true,
      label: 'Подтверждение',
      back: prev && prev !== document.body && prev.isConnected ? prev : back,
    });
    const key = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        done(false);
      } else if (e.key === 'Enter') {
        e.stopPropagation();
        e.preventDefault();
        // удержанная клавиша (автоповтор) не подтверждает окно, которое только что открылось
        if (e.repeat) return;
        done(!(document.activeElement && document.activeElement.dataset.ask === '0'));
      }
    };
    const done = v => {
      o.remove();
      document.removeEventListener('keydown', key, true);
      dlgClose(o);
      res(v);
    };
    document.addEventListener('keydown', key, true);
    // опасное действие (удалить, очистить…): фокус на «Отмена» — случайный Enter ничего не удалит; Tab — к кнопке действия
    $(danger ? '[data-ask="0"]' : '[data-ask="1"]', o).focus();
    o.addEventListener('pointerdown', e => {
      if (e.target === o) done(false);
    });
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask === '1');
    });
  });
}
// Форма добавления своим окном (решение автора 14.12.2026: на странице — только кнопка «Добавить …», поля — в окне).
// fields — [{ k, label, type: 'text' | 'number' | 'select' | 'textarea', value, ph, hint, req, min, max, int, maxlength,
// opts: [[значение, подпись]] }]. opt.ok — подпись главной кнопки (по умолчанию «Добавить»), opt.check(v) — своя проверка:
// { ключ: 'сообщение' }. Enter — подтвердить (в многострочном поле — Ctrl+Enter), Esc и щелчок мимо — отмена.
// Ошибка показывается под полем, фокус — на первое поле с ошибкой. Возвращает Promise<{ ключ: значение } | null>;
// число — Number или null, если поле пустое.
function askForm(title, fields, opt = {}) {
  const n = ++dlgN;
  const fid = f => `askf${n}-${f.k}`;
  const fld = f => {
    const id = fid(f),
      ph = f.ph != null ? ` placeholder="${esc(f.ph)}"` : '',
      desc = `${f.hint ? `${id}-h ` : ''}${id}-e`,
      v = f.value != null ? String(f.value) : '';
    const inp =
      f.type === 'select'
        ? `<select id="${id}" data-askf="${esc(f.k)}" aria-describedby="${desc}">${(f.opts || [])
            .map(([ov, ol]) => `<option value="${esc(String(ov))}"${String(ov) === v ? ' selected' : ''}>${esc(ol)}</option>`)
            .join('')}</select>`
        : f.type === 'textarea'
          ? `<textarea id="${id}" data-askf="${esc(f.k)}" rows="${f.rows || 3}"${ph}${f.maxlength ? ` maxlength="${f.maxlength}"` : ''} aria-describedby="${desc}">${esc(v)}</textarea>`
          : `<input id="${id}" data-askf="${esc(f.k)}"${f.type === 'number' ? ` type="number" inputmode="decimal"${f.int ? ' step="1"' : ' step="any"'}${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}` : ''} value="${esc(v)}"${ph}${f.maxlength ? ` maxlength="${f.maxlength}"` : ''} aria-describedby="${desc}">`;
    return `<div class="ask-f"><label for="${id}">${esc(f.label)}${f.req ? '' : ' <small class="muted">· необязательно</small>'}</label>${inp}${
      f.hint ? `<small class="muted ask-hint" id="${id}-h">${esc(f.hint)}</small>` : ''
    }<small class="ask-err" id="${id}-e" role="alert" hidden></small></div>`;
  };
  return new Promise(res => {
    const o = h(
      `<div class="mdl ask ask-form"><div class="mdl-b" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${opt.intro ? `<p class="small muted ask-intro">${esc(opt.intro)}</p>` : ''}<div class="ask-fs">${fields
        .map(fld)
        .join(
          ''
        )}</div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">${esc(
        opt.ok || 'Добавить'
      )}</button></div></div></div>`
    );
    const prev = document.activeElement;
    document.body.appendChild(o);
    const box = o.firstElementChild;
    const back = askPlace(o, box);
    dlgOpen(o, box, { back: prev && prev !== document.body && prev.isConnected ? prev : back });
    const el = k => box.querySelector(`[data-askf="${k}"]`);
    const setErr = (f, msg) => {
      const i = el(f.k),
        e = $(`#${fid(f)}-e`, box);
      e.textContent = msg || '';
      e.hidden = !msg;
      if (msg) i.setAttribute('aria-invalid', 'true');
      else i.removeAttribute('aria-invalid');
    };
    const read = () => {
      const v = {},
        bad = {};
      for (const f of fields) {
        const i = el(f.k),
          raw = f.type === 'select' ? i.value : String(i.value || '').trim();
        if (f.type === 'number') {
          // поле type=number отдает пустую строку и на неверный ввод: тогда смотрим badInput
          if (i.validity && i.validity.badInput) bad[f.k] = 'Впиши число, например 10.';
          else if (raw === '') {
            v[f.k] = null;
            if (f.req) bad[f.k] = f.reqMsg || 'Впиши число.';
          } else {
            const x = Number(raw.replace(',', '.'));
            if (!Number.isFinite(x)) bad[f.k] = 'Впиши число, например 10.';
            else if (f.int && !Number.isInteger(x)) bad[f.k] = 'Нужно целое число.';
            else if (f.min != null && x < f.min) bad[f.k] = `Число не меньше ${f.min}.`;
            else if (f.max != null && x > f.max) bad[f.k] = `Число не больше ${f.max}.`;
            else v[f.k] = x;
          }
        } else {
          v[f.k] = raw;
          if (f.req && !raw) bad[f.k] = f.reqMsg || `Впиши ${String(f.label).toLowerCase()}.`;
        }
      }
      if (opt.check && !Object.keys(bad).length) Object.assign(bad, opt.check(v) || {});
      return { v, bad };
    };
    const submit = () => {
      const { v, bad } = read();
      fields.forEach(f => setErr(f, bad[f.k]));
      const first = fields.find(f => bad[f.k]);
      if (first) return void el(first.k).focus();
      done(v);
    };
    const key = e => {
      if (DLG.length && DLG[DLG.length - 1].o !== o) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        done(null);
      } else if (e.key === 'Enter' && !e.repeat && box.contains(e.target)) {
        const t = e.target;
        if (t.tagName === 'TEXTAREA' && !(e.ctrlKey || e.metaKey)) return;
        if (t.dataset && t.dataset.ask === '0') return;
        if (t.tagName === 'SELECT' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || (t.dataset && t.dataset.ask === '1')) {
          e.stopPropagation();
          e.preventDefault();
          submit();
        }
      }
    };
    const done = v => {
      o.remove();
      document.removeEventListener('keydown', key, true);
      dlgClose(o);
      res(v);
    };
    document.addEventListener('keydown', key, true);
    // ошибка уходит, как только поле поправили
    box.addEventListener('input', e => {
      const f = fields.find(x => el(x.k) === e.target);
      if (f) setErr(f, '');
    });
    o.addEventListener('pointerdown', e => {
      if (e.target === o) done(null);
    });
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-ask]');
      if (!b) return;
      if (b.dataset.ask === '1') submit();
      else done(null);
    });
    const f0 = fields.length && el(fields[0].k);
    if (f0) f0.focus();
  });
}
// Сообщение с кнопкой отмены действия («Удалено · Вернуть»): для обратимых действий вместо вопроса заранее.
// undo — функция возврата; сообщение висит 12 секунд (и дольше, пока на нем мышь или фокус), Ctrl+Z в это время на том же экране тоже возвращает.
// Сообщение с одной кнопкой-действием («Перечитать», «Указать файл»): уходит через 8 секунд, но не пока на нем мышь
// или фокус. Общее для всего приложения (прежде было две разные копии: в app.js и books.js)
function toastAct(msg, label, fn, kind = '') {
  const t = $('#toast');
  if (!t) return toast(msg, kind);
  t.textContent = msg + ' ';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-undo';
  b.textContent = label;
  b.onclick = () => {
    t.className = 'toast';
    fn();
  };
  t.appendChild(b);
  t.className = 'toast show has-undo ' + kind;
  clearTimeout(toast.t);
  const hide = () => {
    if (t.matches(':hover') || t.contains(document.activeElement)) return void (toast.t = setTimeout(hide, 1500));
    t.className = 'toast';
  };
  toast.t = setTimeout(hide, 8000);
}
function toastUndo(msg, undo, label = 'Вернуть') {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg + ' ';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-undo';
  b.textContent = label;
  b.title = 'Ctrl+Z';
  t.appendChild(b);
  t.className = 'toast show has-undo';
  clearTimeout(toast.t);
  const off = () => {
    document.removeEventListener('keydown', key, true);
    toastUndo.cur = null;
  };
  const run = async () => {
    off();
    t.className = 'toast';
    await undo();
  };
  // Ctrl+Z возвращает только на том экране, где было действие: на другом экране (Картограф, стол) — своя отмена
  const v0 = document.body.dataset.view;
  const key = e => {
    const el = e.target || {};
    if (document.body.dataset.view !== v0) return off();
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      e.code === 'KeyZ' &&
      !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || '') &&
      !el.isContentEditable
    ) {
      e.preventDefault();
      e.stopPropagation();
      run();
    }
  };
  if (toastUndo.cur) toastUndo.cur();
  toastUndo.cur = off;
  document.addEventListener('keydown', key, true);
  b.onclick = run;
  // не исчезает, пока на сообщении мышь или фокус: проверка раз в секунду, после ухода — еще 3 секунды
  let held = 0;
  const hide = () => {
    if (toastUndo.cur !== off) return;
    if (t.matches(':hover') || t.contains(document.activeElement)) {
      held = 3;
      toast.t = setTimeout(hide, 1000);
      return;
    }
    if (held > 0) {
      toast.t = setTimeout(hide, held * 1000);
      held = 0;
      return;
    }
    off();
    t.className = 'toast';
  };
  toast.t = setTimeout(hide, 12000);
}

// картинка для холста: файлы приложения (vttimg://) грузятся с CORS, иначе холст нельзя выгрузить в PNG
function imgX() {
  const i = new Image();
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(i, 'src', {
    set(v) {
      if (/^vttimg:/.test(v)) i.crossOrigin = 'anonymous';
      d.set.call(i, v);
    },
    get() {
      return d.get.call(i);
    },
    configurable: true,
  });
  return i;
}

// ---------- безопасность и устойчивость ----------
// Чужие данные (импорт персонажа, книги лора, пакета) могут нести разметку со скриптами.
// cleanHTML оставляет обычное оформление и убирает все исполняемое: теги script/iframe/object/embed/link/meta/base/form,
// атрибуты on*, ссылки javascript: и data: (кроме картинок).
function cleanHTML(html) {
  if (!html || typeof html !== 'string' || !/[<]/.test(html)) return html || '';
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  d.querySelectorAll('script,iframe,object,embed,link,meta,base,form,frame,frameset,applet,svg script').forEach(n => n.remove());
  d.body.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) {
      const k = a.name.toLowerCase(),
        v = String(a.value || '')
          .replace(/[\s\u0000-\u001f]/g, '')
          .toLowerCase();
      if (
        k.startsWith('on') ||
        k === 'srcdoc' ||
        ((k === 'href' || k === 'src' || k === 'xlink:href' || k === 'action' || k === 'formaction') &&
          (v.startsWith('javascript:') || v.startsWith('vbscript:') || (v.startsWith('data:') && !v.startsWith('data:image/'))))
      )
        n.removeAttribute(a.name);
    }
  });
  // картинки по ссылке из интернета не показываются (только файлы, решение автора 12.12.2026): тег становится
  // ссылкой с тем же адресом — адрес не теряется, но сам ничего не загружает
  d.body.querySelectorAll('img').forEach(n => {
    const src = String(n.getAttribute('src') || '').trim();
    if (!EXT_IMG.test(src)) return;
    const a = d.createElement('a');
    a.href = src;
    a.textContent = 'Картинка по ссылке (не показывается): ' + src;
    n.replaceWith(a);
  });
  d.body.querySelectorAll('[style]').forEach(n => {
    const st = n.getAttribute('style');
    if (/url\(/i.test(st))
      n.setAttribute('style', st.replace(/url\(\s*["']?\s*(?:(?:https?:)?[\\/]{2}|file:[\\/]{2}(?![\\/]))[^)]*\)/gi, 'none'));
  });
  return d.body.innerHTML;
}
// адрес картинки в интернете или на чужом компьютере: http, https, //…, \\хост\… и file://хост/… (на Windows — сетевая папка:
// обращение к чужому хосту выдает адрес и пробует вход). Такие картинки приложение не загружает; свой файл — file:///C:/…
// file: без буквы диска — чужой компьютер (UNC), как в net-wire.js EXT_P (аудит 5, п. 27)
const EXT_IMG = /^\s*(?:(?:https?:)?[\\/]{2}|file:(?![\\/]*[a-z]:))/i;
// Картинки по ссылке (решение 13.12.2026, пункт 5 аудита 3). Свой персонаж: картинка скачивается один раз и хранится
// файлом — дальше ходит по сети, как выбранная с диска. Чужой (пришел по сети: копия ведущего у игрока, персонаж игрока
// у ведущего): сам ничего не загружает — иначе чужой сервер узнал бы адрес компьютера; вместо картинки — кнопка
// «Загрузить по ссылке» (data-extload), загрузка только по щелчку
const extForeign = c => !!(c && (c.netHost || c.netBy || c.netByKey));
function extSet(c, p, v) {
  const k = String(p || 'portrait').split('.');
  let o = c;
  for (const x of k.slice(0, -1)) {
    if (!o || typeof o !== 'object') return false;
    o = o[x];
  }
  const last = k[k.length - 1];
  if (!o || typeof o !== 'object' || (o[last] && String(o[last]).trim())) return false;
  o[last] = v;
  return true;
}
// скачать картинки персонажа по ссылкам: число поставленных; не скачанные остаются в extImg
async function extLoad(c, only) {
  if (!c || !Array.isArray(c.extImg) || !c.extImg.length || !window.api || !api.imgUrl) return 0;
  const at = c.extAt && typeof c.extAt === 'object' ? c.extAt : {};
  let n = 0;
  const left = [];
  for (const u of c.extImg) {
    if (only && u !== only) {
      left.push(u);
      continue;
    }
    const r = await api.imgUrl(u).catch(e => ({ err: e.message }));
    if (r && r.ref && extSet(c, at[u] || 'portrait', r.ref)) n++;
    else if (r && r.ref) n++;
    else {
      left.push(u);
      toast('Картинка по ссылке не загрузилась: ' + ((r && r.err) || 'нет ответа'), 'err');
    }
    delete at[u];
  }
  c.extImg = left;
  if (!left.length) (delete c.extImg, delete c.extAt);
  else c.extAt = at;
  return n;
}
// кнопка «Загрузить по ссылке» для картинки на месте slot (portrait, token.img…), если она стоит по ссылке; иначе ''
// slot '*' — одна кнопка на все картинки персонажа по ссылкам (портрет, токен, облики): «Загрузить картинки по ссылке (N)»
function extBtn(C, slot = 'portrait', label = 'Загрузить по ссылке') {
  const at = (C && C.extAt) || {},
    L = C && Array.isArray(C.extImg) ? C.extImg : [],
    cid = C && C.id ? ` data-extchar="${esc(C.id)}"` : '';
  if (slot === '*') {
    if (!L.length) return '';
    const hosts = [
      ...new Set(
        L.map(
          u =>
            String(u)
              .replace(/^\w+:\/\//, '')
              .split(/[/\\]/)[0]
        )
      ),
    ].join(', ');
    return `<button type="button" class="btn small" data-extload="*"${cid} data-tip="Скачать с ${esc(hosts)}: сайт увидит адрес твоего компьютера">${esc(
      L.length > 1 ? `Загрузить картинки по ссылке (${L.length})` : 'Загрузить картинку по ссылке'
    )}</button>`;
  }
  const u = !(slot === 'portrait' && C && C.portrait) && L.find(x => (at[x] || 'portrait') === slot);
  return u
    ? `<button type="button" class="btn small" data-extload="${esc(u)}"${cid} data-tip="Загрузить картинку с ${esc(u)}: сайт увидит адрес твоего компьютера">${esc(label)}</button>`
    : '';
}
// портрет листа: картинка, кнопка «Загрузить по ссылке» (чужой персонаж с портретом по ссылке) или «выбрать»
function portraitHtml(C, alt = '') {
  if (C && C.portrait) return `<img src="${esc(C.portrait)}" alt="${esc(alt)}">`;
  const at = (C && C.extAt) || {},
    u = C && Array.isArray(C.extImg) && C.extImg.find(x => (at[x] || 'portrait') === 'portrait');
  if (u)
    return `<span class="ext-stub">Портрет по ссылке<small>${esc(u.replace(/^\w+:\/\//, '').slice(0, 40))}</small><button type="button" class="btn small" data-extload="${esc(u)}" data-tip="Загрузить картинку с ${esc(u)}: сайт увидит адрес твоего компьютера">Загрузить по ссылке</button></span>`;
  return '<span>Портрет<small>щелчок — выбрать</small></span>';
}
// щелчок по «Загрузить по ссылке»: картинка открытого персонажа скачивается файлом и персонаж сохраняется
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest && e.target.closest('[data-extload]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.disabled) return;
    // персонаж кнопки: открытый лист, персонаж стола (мини-лист) или по data-extchar с диска
    const S = G$.state,
      id = b.dataset.extchar,
      open = S && S.char && (!id || S.char.id === id) ? S.char : null,
      tch = !open && id && G$.Table && G$.Table.now ? (G$.Table.now().chars || {})[id] : null,
      c = open || tch || (id && window.api && api.charLoad ? await api.charLoad(id).catch(() => null) : null);
    if (!c) return;
    const label = b.textContent;
    b.disabled = true;
    b.textContent = 'Загружается…';
    const n = await extLoad(c, b.dataset.extload === '*' ? '' : b.dataset.extload);
    if (n) {
      // кнопка вне перерисовки листа (панель персонажа): убрать, картинку рядом — сразу
      // (панель могла перерисоваться, пока шла загрузка, — все такие кнопки)
      if (c.portrait) document.querySelectorAll('.chs-pic').forEach(x => (x.innerHTML = `<img src="${esc(c.portrait)}" alt="">`));
      document.querySelectorAll('[data-extload]').forEach(x => {
        if (x.dataset.extchar && x.dataset.extchar !== c.id) return;
        if (x.dataset.extload === '*' ? !(c.extImg || []).length : !(c.extImg || []).includes(x.dataset.extload)) x.remove();
      });
      await Chars.save(c, 'картинка по ссылке');
      if (G$.render) G$.render();
      // стол: токен и мини-лист — с новой картинкой
      const K = !open && G$.Table && G$.Table.kit;
      if (K && K.draw) K.draw();
      if (K && K.mini && K.mini.shown && K.mini.shown() && K.mini.refresh) K.mini.refresh();
    } else ((b.disabled = false), (b.textContent = label));
  },
  true
);
// вставка из браузера в поле с оформлением: картинки по ссылке становятся ссылками еще до сохранения
document.addEventListener(
  'paste',
  e => {
    const t = e.target && e.target.closest && e.target.closest('[contenteditable]');
    const h = t && e.clipboardData && e.clipboardData.getData('text/html');
    if (!h || !/<img/i.test(h) || !/(https?:)?\/\/|\\\\|file:/i.test(h)) return;
    e.preventDefault();
    document.execCommand('insertHTML', false, cleanHTML(h));
  },
  true
);
// Пустой черновик «Создания» (home.js dropFresh): слепок нового персонажа хранится не в файле, а в localStorage
// (vtt:fresh, id → короткий отпечаток). До 0.043b слепок лежал в поле freshSig самого персонажа — его снимает cleanChar.
const FRESH_KEY = 'vtt:fresh';
const freshSigOf = c => {
  const { updated, freshSig, ...rest } = c || {};
  const s = JSON.stringify(rest);
  return s.length + ':' + s;
};
// отпечаток вместо всего текста: FNV-1a по строке и длина
const freshHash = c => {
  const s = freshSigOf(c);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return s.length.toString(36) + '.' + h.toString(36);
};
const freshAll = () => {
  try {
    const m = JSON.parse(localStorage.getItem(FRESH_KEY) || '{}');
    return m && typeof m === 'object' ? m : {};
  } catch (e) {
    return {};
  }
};
const freshPut = m => {
  try {
    if (Object.keys(m).length) localStorage.setItem(FRESH_KEY, JSON.stringify(m));
    else localStorage.removeItem(FRESH_KEY);
  } catch (e) {
    /* хранилище недоступно: черновик просто останется на главной */
  }
};
const Fresh = {
  sigOf: freshSigOf,
  hash: freshHash,
  mark(c) {
    if (!c || !c.id) return;
    const m = freshAll();
    m[c.id] = freshHash(c);
    freshPut(m);
  },
  get: id => freshAll()[id] || null,
  drop(ids) {
    const m = freshAll();
    let ch = false;
    for (const id of [].concat(ids)) if (id in m) (delete m[id], (ch = true));
    if (ch) freshPut(m);
  },
  // оставить отметки только у этих id (остальные персонажи удалены)
  keep(ids) {
    const m = freshAll(),
      have = new Set(ids);
    const gone = Object.keys(m).filter(id => !have.has(id));
    if (gone.length) Fresh.drop(gone);
  },
};
// own — персонаж из файла или копия: служебное сетевой игры и версия не переносятся (замечание автора 20.12.2026: файл
// копии игрока с netHost у ведущего прятал персонажа от игроков, чужие ключ и доступ мешали выдать его — доступ выдается заново)
const NET_KEYS = ['netHost', 'netDirty', 'netMine', 'netRun', 'netBy', 'netByKey', 'netAccess', 'hostSet', 'rev', 'updated'];
function cleanChar(c, own) {
  if (!c) return c;
  if (own) for (const k of NET_KEYS) delete c[k];
  // служебная отметка черновика прежних версий в данных персонажа не нужна
  if ('freshSig' in c) delete c.freshSig;
  // портрет и картинки обликов по ссылке из интернета не показываются: адрес переносится в extImg (не теряется), поле пустеет
  // где стояла картинка — в extAt (адрес → поле): «Загрузить по ссылке» ставит ее на прежнее место
  const ext = [],
    at = {},
    take = (v, k) => (ext.push(v.trim()), (at[v.trim()] = k), '');
  if (typeof c.portrait === 'string' && EXT_IMG.test(c.portrait)) c.portrait = take(c.portrait, 'portrait');
  if (typeof c.token === 'string' && EXT_IMG.test(c.token)) c.token = take(c.token, 'token');
  // токен — объект (app.js: { img, … }): картинка в c.token.img
  if (c.token && typeof c.token === 'object' && typeof c.token.img === 'string' && EXT_IMG.test(c.token.img))
    c.token.img = take(c.token.img, 'token.img');
  (Array.isArray(c.looks) ? c.looks : []).forEach((l, i) => {
    if (l && typeof l.img === 'string' && EXT_IMG.test(l.img)) l.img = take(l.img, 'looks.' + i + '.img');
  });
  if (ext.length) {
    c.extImg = [...new Set([...(Array.isArray(c.extImg) ? c.extImg : []), ...ext])];
    c.extAt = { ...(c.extAt && typeof c.extAt === 'object' ? c.extAt : {}), ...at };
    // свой персонаж: картинка скачается файлом (extLoad при открытии листа); чужой (пришел по сети) — по кнопке
    if (!extForeign(c)) toast(`«${c.name || 'Персонаж'}»: картинка по ссылке скачивается и сохранится файлом`);
  }
  (c.texts || []).forEach(t => {
    if (t.html) t.html = cleanHTML(t.html);
    if (Array.isArray(t.hist))
      t.hist.forEach(h => {
        if (h && h.html) h.html = cleanHTML(h.html);
      });
  });
  (c.journal || []).forEach(j => {
    if (j && j.html) j.html = cleanHTML(j.html);
  });
  return c;
}
// ошибки, которые никто не поймал: показываем коротко и пишем в консоль, чтобы сбой не проходил молча
(function () {
  let last = 0;
  const show = (m, e) => {
    console.error('[VTT Workshop]', m, e || '');
    // ошибка из главного процесса — без служебной приставки Electron (например, «Файл слишком большой…» в file:openText)
    m = String(m).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    const now = Date.now();
    if (now - last < 4000) return;
    last = now;
    try {
      toast('Ошибка в приложении: ' + String(m).slice(0, 140) + '. Если повторится, перезапусти приложение.', 'err');
    } catch (x) {
      /* сбой не мешает работе: остается значение по умолчанию */
    }
  };
  window.addEventListener('error', e => {
    if (e && e.message && !/ResizeObserver loop/.test(e.message)) show(e.message, e.error);
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e && e.reason;
    // сбой сохранения уже показан своим сообщением (Parts.save)
    if (r && r.vttShown) return;
    show(r && r.message ? r.message : String(r), r);
  });
})();
// ссылки-заглушки и подсказки без встроенных обработчиков (нужно для политики безопасности содержимого)
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href="#"]');
  if (a) e.preventDefault();
  const t = e.target.closest && e.target.closest('[data-toast]');
  if (t) toast(t.dataset.toast);
});

// ---------- хранилище частями ----------
// Большие хранилища (лор, стол) лежат не одним файлом, а оглавлением и частями: «<ключ>» — оглавление со списком id,
// «<ключ>-<id>» — одна книга или сцена. При сохранении пишутся только изменившиеся части.
// Старый формат (все в одном файле) читается как есть и переходит на новый при первом сохранении.
// Хранилище частями (стол — оглавление и сцены по файлам). Что записано, помнится у каждого прочитанного объекта
// отдельно (seenOf): объект, прочитанный раньше (стол в памяти), пишет только те части, которые сам поменял, и не трогает
// сцены, добавленные или измененные с тех пор другим (Картограф «На стол», правка из сети при закрытом столе, другое окно).
// Прежде память была одна на ключ: после чужого чтения старый стол переписывал все свои сцены и стирал новую.
// Оглавление пишется слиянием: части с диска, о которых этот объект не знает, остаются в списке.
const PSEEN = new WeakMap(),
  seenOf = o => {
    let m = PSEEN.get(o);
    if (!m) PSEEN.set(o, (m = new Map()));
    return m;
  };
const Parts = {
  seenOf,
  // ключи с подменой хранения: Parts.virt[key] = { load(), save(obj) } (стол — table-store.js, свое хранилище у кампании)
  virt: {},
  async load(key, list) {
    // последнее сохранение не прошло (сбой записи): на диске старое — отдается то, что в памяти, иначе возврат на стол
    // молча откатил бы карту и токены (0.046a: ошибка kv:set с большой картой). Запишется при следующем сохранении
    if (Parts.bad[key] && Parts.last[key]) return Parts.last[key];
    // запись этого ключа еще идет — читать после нее, иначе прочитали бы прежнее
    if (Parts.chain[key]) await Parts.chain[key].catch(() => {});
    if (Parts.virt[key]) return Parts.virt[key].load();
    const ix = await api.kvGet(key, null);
    if (!ix) return null;
    if (!Array.isArray(ix.parts)) return ix;
    const got = await Promise.all(ix.parts.map(id => api.kvGet(key + '-' + id, null))),
      o = { ...ix };
    delete o.parts;
    o[list] = got.filter(Boolean);
    const m = seenOf(o);
    for (const x of o[list]) m.set(x.id, JSON.stringify(x));
    m.set('#index', JSON.stringify({ ...ix, parts: o[list].map(x => x.id) }));
    return o;
  },
  // дождаться записей ключа (уход со стола, закрытие окна)
  idle: key => (Parts.chain[key] || Promise.resolve()).catch(() => {}),
  // сохранения одного ключа идут строго по очереди; часть считается записанной только после успешной записи
  chain: {},
  bad: {},
  last: {},
  save(key, list, obj) {
    Parts.last[key] = obj;
    const run = () =>
      Parts.saveNow(key, list, obj).then(
        n => {
          if (Parts.bad[key]) toast('Сохранено: прежний сбой записи исправлен', 'ok');
          Parts.bad[key] = false;
          return n;
        },
        e => {
          // предупреждение один раз за серию сбоев; данные остаются в памяти и запишутся при следующем сохранении
          if (!Parts.bad[key])
            toast(
              'Не удалось сохранить: ' +
                String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '') +
                '. Изменения пока только в памяти — не закрывай приложение',
              'err'
            );
          Parts.bad[key] = true;
          if (e && typeof e === 'object') e.vttShown = true;
          throw e;
        }
      );
    return (Parts.chain[key] = (Parts.chain[key] || Promise.resolve()).then(run, run));
  },
  // части, оглавление и удаления — одной операцией главного процесса (main.js kv:parts, журнал): сбой посередине
  // не оставит сцену без оглавления или оглавление со ссылкой на удаленную часть (внешний аудит 2, п. 4)
  async saveNow(key, list, obj) {
    if (Parts.virt[key]) return Parts.virt[key].save(obj);
    const seen = seenOf(obj),
      items = obj[list] || [],
      ids = new Set(items.map(x => x.id)),
      put = {},
      putJ = {},
      del = [];
    for (const x of items) {
      const j = JSON.stringify(x);
      if (seen.get(x.id) !== j) {
        seen.set(x.id, j);
        put[x.id] = x;
        putJ[x.id] = j;
      }
    }
    const gone = (seen.gone = seen.gone || new Set());
    for (const id of [...seen.keys()])
      if (id !== '#index' && !ids.has(id)) {
        seen.delete(id);
        gone.add(id);
        del.push(id);
      }
    for (const id of ids) gone.delete(id);
    const ix = { ...obj, parts: items.map(x => x.id) };
    delete ix[list];
    const ij = JSON.stringify(ix),
      ixCh = seen.get('#index') !== ij;
    if (ixCh) seen.set('#index', ij);
    if (!ixCh && !del.length && !Object.keys(put).length) return 0;
    try {
      return await api.kvParts(key, {
        put,
        del,
        ix: ixCh ? ix : null,
        gone: [...gone],
        // части, добавленные с диска другим (их нет у объекта и он их не удалял), остаются в оглавлении
        merge: seen.size > 1 || gone.size > 0,
      });
    } catch (e) {
      // сбой записи: части снова считаются измененными и запишутся при следующем сохранении
      for (const [id, j] of Object.entries(putJ)) if (seen.get(id) === j) seen.delete(id);
      for (const id of del) seen.set(id, '#retry');
      if (ixCh && seen.get('#index') === ij) seen.delete('#index');
      throw e;
    }
  },
};
// подмена окна ввода в проверках
reg(
  { askText: () => askText },
  {
    // eslint-disable-next-line no-func-assign
    askText: v => (askText = v),
  }
);
// Эмблемы классов и народов D&D и PF2e в стиле АвПП: assets/emblems/<class|race>-<id>.webp.
// Какие есть — в list.json (пишет tools/item-icons-loose.js --out); нет эмблемы — пустая строка.
let EMB = null;
if (typeof fetch === 'function')
  fetch('assets/emblems/list.json')
    .then(r => (r.ok ? r.json() : []))
    .then(j => (EMB = new Set(j)))
    .catch(() => {});
const emblem = (kind, id, cls = 'emb') =>
  EMB && EMB.has(kind + '-' + id) ? `<img class="${cls}" src="assets/emblems/${kind}-${id}.webp" alt="" loading="lazy">` : '';
// Значки кнопок стола: белые маски assets/ui/<имя>.png вместо значка из спрайта (красятся цветом текста).
// Соответствие «значок спрайта → рисунок»; нет рисунка — обычный значок.
const UI_AS = {
  'u-select': 'select',
  'u-target': 'target',
  'u-ruler': 'ruler',
  'u-measure-circle': 'template',
  'u-draw': 'brush',
  'u-wall': 'wall',
  'u-light-source': 'light',
  'u-fog-brush': 'fog',
  'u-pin': 'note',
  'u-ping': 'ping',
  'u-music': 'music',
  'u-chat': 'chat',
  'u-initiative': 'combat',
  'u-scene': 'scenes',
  'u-characters': 'actors',
  'u-token': 'selected',
  journal: 'journal',
  'u-compendium': 'compendium',
  'u-settings': 'settings',
  // стол: кнопки верхней строки, меню токена, свет и двери
  'u-door': 'door',
  'u-fit': 'fitmap',
  'u-curtain': 'curtain',
  'u-show': 'show',
  'u-hide': 'hide',
  'u-conditions': 'conds',
  'u-day': 'day',
  'u-night': 'night',
  'u-elevation': 'elevation',
  'u-to-combat': 'tocombat',
  'u-player-window': 'playerwin',
  'u-lock-doors': 'lockdoors',
  'u-hotbar': 'hotbar',
};
let UIS = null;
if (typeof fetch === 'function')
  fetch('assets/ui/list.json')
    .then(r => (r.ok ? r.json() : []))
    .then(j => (UIS = new Set(j)))
    .catch(() => {});
const uiIcon = (id, cls = '') => {
  const n = UI_AS[id];
  return n && UIS && UIS.has(n)
    ? `<span class="i ui-ic ${cls}" aria-hidden="true" style="--i:url('assets/ui/${n}.png')"></span>`
    : icon(id, cls);
};
// Звуки (assets/sfx): кубы, провал, перезарядка… Настройка «Удобств» key (false — выключено); под автоматическими проверками — тихо
const SFX = {};
// множитель звуков приложения (кубы, атаки, щелчки, звон хода): регулятор «Звуки приложения» (sound.js, по умолчанию 1);
// «Выключить звук» окна «Звук» глушит и их. От «Общей» громкости не зависит
const sfxGain = () => {
  const S = G$.Sound;
  return S && S.appGain ? S.appGain() : 1;
};
function sfx(file, vol = 0.5, key = '') {
  try {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    // sfxAll — общий выключатель звуков приложения (саундпад ведущего вызывает без ключа и играет всегда)
    if (key && G$.Qol && (G$.Qol.get('sfxAll') === false || G$.Qol.get(key) === false)) return;
    // звуки приложения (с ключом) — еще и на регулятор «Звуки приложения»; без ключа громкость уже посчитал звук ведущего
    const v = Math.max(0, Math.min(1, key ? vol * sfxGain() : vol));
    if (!v) return;
    const a = (SFX[file] = SFX[file] || new Audio('assets/sfx/' + file));
    a.volume = v;
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    /* без звука */
  }
}
// Звук действия на столе (выстрел, взмах, заклинание, перезарядка, кубы, провал): у ведущего в сетевой игре — и у игроков.
// Скрытый бросок (видимость не «Открыто») звук игрокам не отдает: по звуку провала угадывался бы результат
function sfxShare(file, vol = 0.5, key = '') {
  sfx(file, vol, key);
  try {
    if (G$.SFX_PRIVATE || typeof api === 'undefined' || !Net.has('sfx')) return;
    if (key && G$.Qol && (G$.Qol.get('sfxAll') === false || G$.Qol.get(key) === false)) return;
    Net.send('sfx', { b: file, vol: Math.min(1, vol * 1.6) });
  } catch (e) {
    /* без сети */
  }
}
// Подгонка под физические пиксели. Масштаб Windows (125%, 150%) и масштаб приложения дают дробные пиксели: ряды одинаковых
// ячеек выходят разной ширины, рамки — то в один, то в два физических пикселя. snapPx — значение в CSS px, кратное
// физическому пикселю; alignTo сдвигает абсолютно поставленный el (left в px) так, чтобы левый край ref лег на целый пиксель
const snapPx = v => {
  const d = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  return Math.round(v * d) / d;
};
function alignTo(el, ref) {
  if (!el || !ref) return;
  const d = window.devicePixelRatio || 1,
    x = ref.getBoundingClientRect().left * d,
    f = x - Math.round(x);
  if (Math.abs(f) > 0.01) el.style.left = (parseFloat(el.style.left) || 0) - f / d + 'px';
}
// дождаться элемента по селектору (до ms миллисекунд); нет — null. Для переходов «открыть раздел и нажать в нем»
const waitEl = (sel, ms = 3000) =>
  new Promise(res => {
    const t0 = Date.now(),
      tick = () => {
        const el = document.querySelector(sel);
        if (el || Date.now() - t0 > ms) return res(el || null);
        setTimeout(tick, 60);
      };
    tick();
  });
export {
  waitEl,
  escLayer,
  numEdit,
  numAsk,
  stepEdit,
  sfx,
  sfxGain,
  sfxShare,
  snapPx,
  alignTo,
  emblem,
  uiIcon,
  $,
  $$,
  HTM,
  HTM_ESC,
  HTM_PARTS,
  Parts,
  askText,
  askOk,
  askForm,
  dlgOpen,
  dlgClose,
  dlgBack,
  toastUndo,
  toastAct,
  kbSwap,
  smartHit,
  cleanChar,
  extLoad,
  extForeign,
  extBtn,
  portraitHtml,
  Fresh,
  cleanHTML,
  clone,
  esc,
  h,
  htmCook,
  icoTag,
  icon,
  imgX,
  normQ,
  numRu,
  sign,
  syncMark,
  toast,
  uid,
};

// ползунки везде: тонкая полоска, текущее значение в процентах и деления 0, 25, 50, 75, 100 под ней.
// Ползунок оборачивается в span.rng (события всплывают как раньше); data-nopct — без процентов
const rngPct = r => {
  const lo = Number(r.min || 0),
    hi = Number(r.max || 100),
    v = Number(r.value);
  return hi > lo ? Math.round(((v - lo) / (hi - lo)) * 100) : 0;
};
// data-rngt — деления со своими числами при своей подписи значения (data-nopct): «pct» — 0…100 %, иначе — значения
// min…max (масштаб 80…140); полоска и бегунок — как у остальных ползунков, своего числа обертка не добавляет
const rngTicks = r => {
  const lo = Number(r.min || 0),
    hi = Number(r.max || 100),
    pc = r.dataset.rngt === 'pct';
  return [0, 0.25, 0.5, 0.75, 1].map(f => `<i>${pc ? Math.round(f * 100) : Math.round(lo + f * (hi - lo))}</i>`).join('');
};
const rngWrap = r => {
  const own = r.dataset.rngt !== undefined;
  if (r.closest('.rng') || (r.dataset.nopct !== undefined && !own)) return;
  const w = document.createElement('span');
  w.className = own ? 'rng rng-own' : 'rng';
  r.before(w);
  w.append(r);
  w.insertAdjacentHTML(
    'beforeend',
    own
      ? `<span class="rng-t" aria-hidden="true">${rngTicks(r)}</span>`
      : '<span class="rng-v"></span><span class="rng-t" aria-hidden="true"><i>0</i><i>25</i><i>50</i><i>75</i><i>100</i></span>'
  );
  if (own) {
    const paint = () => r.style.setProperty('--rng-p', rngPct(r) + '%');
    paint();
    r.addEventListener('input', paint);
    const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(r, 'value', {
      configurable: true,
      get: () => d.get.call(r),
      set: v => {
        d.set.call(r, v);
        paint();
      },
    });
    return;
  }
  const show = () => {
    const p = rngPct(r);
    w.querySelector('.rng-v').textContent = p + '%';
    r.style.setProperty('--rng-p', p + '%');
  };
  show();
  r.addEventListener('input', show);
  // значение, поставленное из кода
  const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(r, 'value', {
    configurable: true,
    get: () => d.get.call(r),
    set: v => {
      d.set.call(r, v);
      show();
    },
  });
};
// Ввод числа по щелчку (общий помощник): щелчок по элементу с data-numed — число у ползунка — открывает на его месте маленькое поле.
// «45» — новое значение, «+10» и «−10» — сдвиг; Enter применяет, Esc и уход из поля отменяют. Значение — в пределах
// и с шагом ползунка; ползунок получает события input и change, как при движении мышью. Ползунок — input[type=range]
// в ближайшем [data-numbox] или соседний слева. data-numed="pct" — число в процентах от min…max (0…1 → 0…100)
const numRange = el => {
  const box = el.closest('[data-numbox]'),
    r = box ? box.querySelector('input[type=range]') : el.previousElementSibling;
  return r && r.matches && r.matches('input[type=range]') ? r : null;
};
// поле ввода числа на месте элемента el: cur — нынешнее значение; apply(v) получает новое («45» — само число, «+10»/«−10» — cur±10)
function numAsk(el, cur, apply, w) {
  if (typeof document === 'undefined' || !el || el.hidden) return null;
  const tip = 'Число: 45 — задать, +10 или −10 — сдвинуть. Enter — применить, Esc — отменить',
    inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'num-ed';
  inp.inputMode = 'decimal';
  inp.value = String(cur);
  inp.title = tip;
  inp.setAttribute('aria-label', tip);
  inp.style.width = Math.max(w || 48, el.offsetWidth + 12) + 'px';
  // события поля не уходят выше: панели вокруг не принимают его за свое поле
  ['input', 'change', 'click', 'keyup', 'pointerdown', 'mousedown'].forEach(k => inp.addEventListener(k, e => e.stopPropagation()));
  el.hidden = true;
  el.after(inp);
  inp.focus();
  inp.select();
  let done = false;
  const close = ok => {
    if (done) return;
    done = true;
    const s = String(inp.value).trim().replace(/[−–]/g, '-').replace(',', '.').replace(/%$/, '').trim(),
      m = ok && /^([+-])?\s*(\d+(?:\.\d+)?)$/.exec(s);
    inp.remove();
    el.hidden = false;
    if (el.isConnected && ok !== null) el.focus();
    if (m) {
      const n = Number(m[2]);
      apply(m[1] ? cur + (m[1] === '-' ? -n : n) : n);
    }
  };
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close(false);
    }
  });
  inp.addEventListener('blur', () => close(null));
  return inp;
}
function numEdit(el, r = numRange(el)) {
  if (!r || r.disabled) return null;
  const lo = Number(r.min || 0),
    hi = Number(r.max || 100),
    st = Number(r.step) || 0,
    pc = el.dataset.numed === 'pct',
    toShow = v => (pc ? (hi > lo ? ((v - lo) / (hi - lo)) * 100 : 0) : v),
    fromShow = s => (pc ? lo + (s / 100) * (hi - lo) : s),
    cur = Math.round(toShow(Number(r.value)) * 100) / 100;
  return numAsk(el, cur, x => {
    let v = fromShow(x);
    if (st > 0) v = lo + Math.round((v - lo) / st) * st;
    v = Number(Math.max(lo, Math.min(hi, v)).toFixed(6));
    r.value = String(v);
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
// Число в счетчике «−  число  +» (.stepper > b) — тоже щелчком: «12» — задать, «+2» и «−3» — сдвинуть. Кнопки остаются.
// Новое значение уходит обработчику самих кнопок: нажимается копия «+» или «−», у которой шаг (последнее число в data-…)
// умножен на разницу. Так работают все счетчики листов, окна персонажа и мини-листа без своего кода. Счетчики, где шаг
// не линейный (очки навыка идут по таблице 1, 2, 4, 8…), — без ввода (STEP_SKIP)
const STEP_SKIP = /^(ges|sp)$/;
// служебные data- у кнопок (data-ic — значок кнопки) не считаются
const stepKey = b => {
  const ks = Object.keys(b.dataset).filter(k => k !== 'ic');
  return ks.length === 1 ? ks[0] : '';
};
const scaleStep = (v, m) => {
  const p = String(v).split('|'),
    n = Number(p[p.length - 1]);
  if (!p[p.length - 1] || !Number.isFinite(n)) return null;
  p[p.length - 1] = String(n * m);
  return p.join('|');
};
function stepTarget(el) {
  // число — прямо в счетчике или в обертке (подсветка предела ЕЖ и ЕУ в листе GURPS)
  const sp = el.closest('.stepper'),
    bs = sp ? [...sp.children].filter(x => x.tagName === 'BUTTON') : [];
  if (bs.length < 2) return null;
  const minus = bs[0],
    plus = bs[bs.length - 1],
    k = stepKey(minus);
  // число стоит между «−» и «+», у обеих кнопок один ключ
  if (!k || k !== stepKey(plus) || STEP_SKIP.test(k) || !(minus.compareDocumentPosition(el) & 4) || !(el.compareDocumentPosition(plus) & 4))
    return null;
  const cur = Number(String(el.textContent).replace(/[−–]/g, '-').trim());
  return Number.isFinite(cur) && /^-?\d+$/.test(String(el.textContent).replace(/[−–]/g, '-').trim()) ? { sp, minus, plus, k, cur } : null;
}
function stepEdit(el) {
  const T = stepTarget(el);
  if (!T) return null;
  return numAsk(el, T.cur, v => {
    const d = Math.round(v - T.cur);
    if (!d || !T.sp.isConnected) return;
    const src = d > 0 ? T.plus : T.minus,
      val = scaleStep(src.dataset[T.k], Math.abs(d));
    if (val == null || src.disabled) return;
    const c = src.cloneNode(false);
    c.dataset[T.k] = val;
    c.hidden = true;
    T.sp.appendChild(c);
    c.click();
    setTimeout(() => c.remove(), 0);
  });
}
if (typeof document !== 'undefined') {
  // щелчок по числу (внутри label не передается ползунку) и Enter или пробел на нем
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('[data-numed]');
    if (!el) return;
    e.preventDefault();
    numEdit(el);
  });
  // число счетчика: раньше обработчиков панелей (щелчок по нему не должен пересобирать окно)
  document.addEventListener(
    'click',
    e => {
      const st = e.target.closest && e.target.closest('.stepper > b, .stepper > .lim > b');
      if (!st || !stepTarget(st)) return;
      e.preventDefault();
      e.stopPropagation();
      stepEdit(st);
    },
    true
  );
  document.addEventListener('keydown', e => {
    const el = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-numed]');
    if (!el) return;
    e.preventDefault();
    numEdit(el);
  });
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  const scan = n => {
    if (n.nodeType !== 1) return;
    if (n.matches('input[type=range]')) rngWrap(n);
    n.querySelectorAll && n.querySelectorAll('input[type=range]').forEach(rngWrap);
  };
  const start = () => {
    scan(document.body);
    new MutationObserver(L => L.forEach(m => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}

// всплывающие меню (details с выпадающей частью поверх страницы) закрываются щелчком мимо них — везде в приложении.
// Раскрывающиеся разделы внутри страницы (выпадающая часть в потоке) не трогаются
if (typeof document !== 'undefined')
  document.addEventListener(
    'pointerdown',
    e => {
      for (const d of document.querySelectorAll('details[open]')) {
        if (d.contains(e.target)) continue;
        const pop = d.querySelector(':scope > :not(summary)');
        if (!pop) continue;
        const pos = getComputedStyle(pop).position;
        if (pos === 'absolute' || pos === 'fixed') d.removeAttribute('open');
      }
    },
    true
  );

// заголовок окна в одну строку: полный текст — в подсказке (длинные обрезаются многоточием)
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  const tip = n => {
    if (n.nodeType !== 1) return;
    const L = n.matches('.mdl-b > h2') ? [n] : n.querySelectorAll ? n.querySelectorAll('.mdl-b > h2') : [];
    L.forEach(h => !h.title && (h.title = h.textContent.trim()));
  };
  const go = () =>
    new MutationObserver(M => M.forEach(m => m.addedNodes.forEach(tip))).observe(document.body, { childList: true, subtree: true });
  if (document.body) go();
  else document.addEventListener('DOMContentLoaded', go);
}
