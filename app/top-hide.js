// Шапка при прокрутке (решение автора 23.12.2026): листаешь вниз — уезжает, остается строка вкладок; листаешь вверх — возвращается.
// Направление считается только по прокрутке самого пользователя (колесо, касание, клавиши, полоса прокрутки, средняя кнопка).
// Программный сдвиг (щелчок по кнопке перерисовал экран, страница стала короче, scrollTo) вид шапки не меняет.
// Наведение на верхний край окна или на пустое место строки вкладок показывает спрятанную шапку поверх экрана (body.top-peek);
// --top-h при этом прежняя: лист и холст стола не сдвигаются. Кнопка в углу («Свернуть меню», как стрелка ленты в Word) сворачивает
// шапку насовсем: UI.topFold, хранится в kv «ui-view».
// Классы body: top-min (спрятана прокруткой), top-folded (свернута кнопкой), top-peek (показана наведением).
// VTT Workshop © Sardor Isakhodjaev
import { $, icon } from './util.js';
import { G$, reg } from './reg.js';

const HOLD = 600, // пауза между событиями прокрутки, после которой прокрутка — уже не действие пользователя
  EDGE = 5, // полоса у верхнего края окна, px
  SLIDE = 220; // сдвиг шапки (.18s в style.css) закончился
const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const KEYS = { ArrowDown: 1, PageDown: 1, End: 1, ArrowUp: -1, PageUp: -1, Home: -1 };

// Прокрутка пользователя: ok(d) — сдвиг на d сделал он
function makeIntent() {
  let at = 0, // когда было последнее действие или событие прокрутки, которое его продолжает
    dir = 0, // направление, если оно известно (колесо, клавиши)
    held = false, // держит полосу прокрутки или идет автопрокрутка средней кнопкой
    midAt = 0;
  const set = (d = 0) => ((at = performance.now()), (dir = d));
  const clear = () => ((at = 0), (dir = 0), (held = false), (midAt = 0));
  const opt = { passive: true, capture: true };
  addEventListener('wheel', e => e.deltaY && !e.ctrlKey && !e.shiftKey && set(Math.sign(e.deltaY)), opt);
  addEventListener('touchmove', () => set(), opt);
  addEventListener('keydown', e => {
    const t = e.target,
      sp = e.key === ' ',
      d = sp ? (e.shiftKey ? -1 : 1) : KEYS[e.key];
    if (!d || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return clear();
    if (t.closest && t.closest(sp ? FIELD + ', button, a, summary, [role]' : FIELD)) return clear();
    set(d);
  });
  addEventListener(
    'pointerdown',
    e => {
      clear();
      // полоса прокрутки окна — правее содержимого
      if (e.button === 0 && e.clientX >= document.documentElement.clientWidth) held = true;
      else if (e.button === 1 && !e.target.closest('button, a, .tabs')) ((held = true), (midAt = performance.now()));
    },
    opt
  );
  // полоса прокрутки отпущена: pointerup над ней приходит не всегда, но движение мыши без кнопок говорит о том же
  addEventListener('pointermove', e => held && !midAt && !e.buttons && ((held = false), set()), opt);
  addEventListener('pointerup', () => held && (!midAt || performance.now() - midAt > 300) && (clear(), set()), opt);
  return {
    ok(d) {
      const now = performance.now();
      if (!held && now - at > HOLD) return false;
      if (dir && d && Math.sign(d) !== dir) return false;
      at = now;
      return true;
    },
  };
}

export function initTopHide({ UI, uiSave }) {
  const top = $('.top');
  if (!top) return;
  const root = document.documentElement,
    body = document.body,
    user = makeIntent();
  let min = false,
    peek = false,
    last = 0,
    homeT = 0,
    slideT = 0,
    watch = false, // оболочка сообщает место курсора
    inT = 0,
    outT = 0,
    tabKey = 0; // когда нажимали Tab: фокус с клавиатуры показывает шапку

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'topFold';
  btn.className = 'top-fold';
  btn.innerHTML = icon('u-chevron-up') + icon('u-chevron-down');
  top.append(btn);

  const sticky = () => getComputedStyle(top).position === 'sticky';
  // сколько можно спрятать: все, что выше строки вкладок. Нет своей строки вкладок (окно игроков, стол на телефоне) — ничего
  const above = () => {
    const tabs = top.querySelector('.tabs');
    if (!tabs || !tabs.offsetHeight) return 0;
    if (sticky() && tabs.offsetTop + tabs.offsetHeight < top.offsetHeight - 6) return 0;
    const h = top.offsetHeight - tabs.offsetHeight - 1;
    return h > 8 ? h : 0;
  };
  const hidden = () => (min || UI.topFold) && !!above();
  const fit = () => {
    const tabs = top.querySelector('.tabs'),
      a = above(),
      h = min || UI.topFold ? a : 0,
      fold = UI.topFold && h && sticky();
    if (tabs && tabs.nextElementSibling !== btn) tabs.after(btn);
    btn.hidden = !a || !sticky();
    top.classList.toggle('has-fold', !btn.hidden);
    // свернутая не занимает места в потоке; спрятанная прокруткой — занимает, поэтому страница не прыгает
    top.style.marginTop = fold ? -h + 'px' : '';
    top.style.top = h && !peek ? -h + 'px' : '';
    root.style.setProperty('--top-h', top.offsetHeight - h + 'px');
    if (watch !== !!h && api.winWatch) api.winWatch((watch = !!h));
  };
  // сдвиг закончился: место строки вкладок — оболочке (tabs.js), снятый класс — повод win-frame.js перемерить кнопки окна
  const slide = () => {
    clearTimeout(slideT);
    body.classList.add('top-slide');
    slideT = setTimeout(() => {
      body.classList.remove('top-slide');
      if (G$.Tabs && G$.Tabs.rect) G$.Tabs.rect();
    }, SLIDE);
  };
  const setMin = v => {
    clearTimeout(homeT);
    homeT = 0;
    if (v === min) return;
    min = v;
    body.classList.toggle('top-min', v);
    if (!hidden()) setPeek(false);
    fit();
    slide();
  };
  // ---------- наведение ----------
  const focused = () => {
    const a = document.activeElement;
    if (!a || !top.contains(a) || a.closest('.tabs') || a === btn) return false;
    return a.matches(FIELD) || a.matches(':focus-visible');
  };
  const busy = () => focused() || !!document.querySelector('.top .mnu-bmenu:not([hidden]), .top details[open], .tab-menu');
  function setPeek(v) {
    clearTimeout(inT);
    clearTimeout(outT);
    inT = outT = 0;
    if (v === peek) return;
    peek = v;
    body.classList.toggle('top-peek', v);
    fit();
    slide();
  }
  const leave = () => {
    if (!peek || outT) return;
    outT = setTimeout(() => {
      outT = 0;
      if (busy()) leave();
      else setPeek(false);
    }, 400);
  };
  const stay = () => ((outT = clearTimeout(outT) || 0), undefined);
  let zone = '';
  const enter = z => {
    if (z === zone) return;
    zone = z;
    clearTimeout(inT);
    inT = z ? setTimeout(() => hidden() && !top.inert && setPeek(true), z === 'edge' ? 150 : 200) : 0;
  };
  // курсор над узлом t (null — не над страницей) на высоте y
  const hover = (t, y, press) => {
    const on = !!t && !!t.closest && !!t.closest('.top');
    if (peek) {
      zone = '';
      return on ? stay() : leave();
    }
    // на вкладке, «+» и ярлыке группы шапка не выезжает: они ушли бы из-под курсора
    if (!on || press || !hidden() || t.closest('.top-fold')) return enter('');
    enter(y <= EDGE ? 'edge' : t === top || t.matches('.tabs') ? 'bar' : '');
  };
  document.addEventListener('pointermove', e => e.pointerType !== 'touch' && void hover(e.target, e.clientY, e.buttons), { passive: true });
  // Окно без рамки: над пустым местом шапки мышь забирает Windows, странице место курсора сообщает оболочка (main-win.js, win:watch)
  const shell = () => !!api.winWatch && root.classList.contains('wf-hidden');
  let down = false; // нажата кнопка мыши или тянут вкладку
  for (const ev of ['pointerdown', 'dragstart']) addEventListener(ev, () => (down = true), true);
  for (const ev of ['pointerup', 'dragend', 'blur']) addEventListener(ev, () => (down = false), true);
  if (api.onWinCursor)
    api.onWinCursor(c => {
      if (!shell()) return;
      if (!c) return hover(null, 0, false);
      const wco = parseFloat(root.style.getPropertyValue('--wco-r')) || 0;
      // над кнопками Windows «Свернуть», «Развернуть», «Закрыть» шапка не выезжает, но и не уходит
      hover(document.elementFromPoint(c.x, c.y), c.y, down || c.x > innerWidth - wco);
    });
  root.addEventListener('mouseleave', () => {
    if (shell()) return;
    enter('');
    leave();
  });
  // фокус на спрятанной кнопке шапки: поле — всегда, кнопка — только по Tab (окно, закрываясь, само возвращает ей фокус)
  document.addEventListener('keydown', e => (tabKey = e.key === 'Tab' ? performance.now() : 0), true);
  top.addEventListener('focusin', e => {
    if (e.target.closest('.tabs, .top-fold') || !hidden()) return;
    if (e.target.matches(FIELD) || performance.now() - tabKey < 300) setPeek(true);
  });
  top.addEventListener('focusout', () => leave());
  // ---------- прокрутка ----------
  addEventListener(
    'scroll',
    () => {
      const y = scrollY,
        d = y - last;
      if (!user.ok(d)) {
        last = y;
        // начало страницы без прокрутки: новый экран — с полной шапкой, а дернулась и вернулась — без изменений
        if (y < 60 && min && !homeT) homeT = setTimeout(() => ((homeT = 0), scrollY < 60 && setMin(false)), 200);
        return;
      }
      if (y < 60) setMin(false);
      else if (d > 8) setMin(true);
      else if (d < -8) setMin(false);
      if (Math.abs(d) > 8 || y < 60) last = y;
    },
    { passive: true }
  );
  // ---------- кнопка «Свернуть меню» ----------
  const label = () => {
    const s = UI.topFold ? 'Закрепить меню' : 'Свернуть меню';
    btn.setAttribute('aria-label', s);
    btn.setAttribute('aria-expanded', String(!UI.topFold));
    btn.dataset.tip = UI.topFold ? 'Закрепить меню' : 'Свернуть меню: останутся вкладки, остальное — по наведению на верхний край';
  };
  // показать вид из UI.topFold: после щелчка и после чтения настроек при запуске (без анимации); уже такой — ничего
  const sync = () => {
    if (body.classList.contains('top-folded') === !!UI.topFold) return;
    body.classList.toggle('top-folded', !!UI.topFold);
    label();
    top.style.transition = 'none';
    setPeek(false);
    fit();
    void top.offsetHeight;
    top.style.transition = '';
    slide();
    // высота видимой части изменилась: стол, окна поверх экрана и шапка меряют себя по resize
    dispatchEvent(new Event('resize'));
  };
  btn.addEventListener('click', () => {
    UI.topFold = !UI.topFold;
    if (!UI.topFold) {
      min = false;
      body.classList.remove('top-min');
    }
    last = scrollY;
    void uiSave();
    sync();
  });
  label();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(fit);
    ro.observe(top);
  }
  fit();
  reg({ TopHide: () => ({ sync }) });
}
