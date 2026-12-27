// Окно приложения: обычное, без рамки, полный экран (решение автора 20.12.2026). Режим, место и размер окна хранит оболочка
// (main-win.js, файл DATA/window.json); здесь — страница:
//   классы html.wf-hidden (окно без рамки: шапка — заголовок окна), html.wf-full (полный экран), html.wf-max (развернуто),
//   html.wf-nodrag (шапку закрыло окно или меню: перетаскивание выключено, иначе щелчки по закрывшему не доходят);
//   --wco-r — ширина кнопок Windows «Свернуть», «Развернуть», «Закрыть» справа над шапкой: кнопки шапки до них не доходят;
//   высота кнопок Windows — по первому ряду шапки, цвет значков — цвет текста шапки (сообщается оболочке).
// window.vttWin = { MODES, mode(), set(mode), full() } — выбор в «Настройках» (qol.js) и в быстром переходе Ctrl+K (jump.js).
// Обычный (не модульный) скрипт в начале <body>: классы ставятся до первой отрисовки. В браузере (без оболочки) — ничего.
// Стили — css/win-frame.css.
// VTT Workshop © Sardor Isakhodjaev
(function () {
  var api = window.api;
  if (!api || !api.winInit) return;
  var MODES = [
    { id: 'normal', label: 'Обычное окно', hint: 'Рамка и заголовок Windows, как у других программ' },
    {
      id: 'frameless',
      label: 'Окно без рамки',
      hint: 'Без заголовка Windows: шапка приложения — заголовок, кнопки окна справа. Тянуть за шапку, двойной щелчок — развернуть',
    },
    { id: 'full', label: 'Полный экран', hint: 'Весь экран, без панели задач. Alt+Enter или F12 — туда и обратно' },
  ];
  var st = api.winInit() || {};
  var H = document.documentElement;
  function apply(s) {
    st = s || st;
    H.classList.toggle('wf-hidden', !!st.frameless && !st.full);
    H.classList.toggle('wf-full', !!st.full);
    H.classList.toggle('wf-max', !!st.max);
    H.classList.toggle('wf-blur', st.focus === false);
    sched();
  }
  // ---------- кнопки Windows поверх шапки: место справа, высота и цвет ----------
  var wco = navigator.windowControlsOverlay;
  function hex(c) {
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || '');
    if (!m) return '';
    return (
      '#' +
      [m[1], m[2], m[3]]
        .map(function (n) {
          return ('0' + Number(n).toString(16)).slice(-2);
        })
        .join('')
    );
  }
  var lastOv = '';
  function measure() {
    if (!st.frameless || st.full) {
      H.style.removeProperty('--wco-r');
      H.classList.remove('wf-nodrag');
      return;
    }
    var vis = wco && wco.visible,
      r = vis && wco.getTitlebarAreaRect ? wco.getTitlebarAreaRect() : null,
      right = r && r.width ? Math.max(0, Math.round(innerWidth - (r.x + r.width))) : vis ? 138 : 0;
    H.style.setProperty('--wco-r', right + 'px');
    var top = document.querySelector('.top');
    if (!top) return;
    // первый ряд шапки — по кнопке «Меню» или названию программы (что видно)
    var b = ['#menuBtn', '#goHome', '.top > *']
      .map(function (s) {
        return document.querySelector(s);
      })
      .filter(function (x) {
        return x && x.offsetParent !== null && x.getBoundingClientRect().height > 0;
      })[0];
    var tr = top.getBoundingClientRect(),
      br = b ? b.getBoundingClientRect() : null,
      h = br ? Math.round(br.top + br.bottom - 2 * Math.max(0, tr.top)) : Math.round(tr.height);
    if (tr.bottom <= 0) h = 32;
    h = Math.max(28, Math.min(72, h));
    H.style.setProperty('--wco-h', h + 'px');
    // вкладки вторым рядом шапки — под кнопками Windows их нет: ряд вкладок и его линия идут до правого края окна
    var tb = document.getElementById('tabs');
    H.classList.toggle('wf-tabs2', !!tb && tb.offsetParent !== null && tb.getBoundingClientRect().top >= h - 2);
    var sym = hex(getComputedStyle(top).color) || '#c9d6df',
      key = h + sym;
    if (key !== lastOv) {
      lastOv = key;
      api.winOverlay({ h: h, sym: sym });
    }
    guard(top, h, right);
  }
  // шапку закрыло что-то другое (меню поверх экрана, окно, всплывающий список): над областью перетаскивания Windows
  // забирает щелчки себе, поэтому, пока шапка закрыта, перетаскивание выключено
  var FLOAT = '.wf, .toast';
  function guard(top, h, right) {
    var y = Math.max(2, Math.round(h / 2)),
      w = innerWidth - right,
      b = top.getBoundingClientRect().bottom,
      cover = b < y;
    // вся шапка сеткой, а не только середина первого ряда: окно, которое заходит на ее нижний край, тоже закрывает
    for (var yy = 4; yy < b && !cover; yy += 12)
      for (var x = 8; x < w && !cover; x += 40) {
        var el = document.elementFromPoint(x, yy);
        // плавающие окна и сообщения вырезаны стилем (win-frame.css) — рядом с ними шапка по-прежнему тянет окно
        if (el && el !== H && el !== document.body && !top.contains(el) && !el.closest(FLOAT)) cover = true;
      }
    H.classList.toggle('wf-nodrag', cover);
  }
  var raf = 0;
  function sched() {
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      measure();
    });
  }
  if (wco && wco.addEventListener) wco.addEventListener('geometrychange', sched);
  addEventListener('resize', sched);
  function watch() {
    sched();
    new MutationObserver(sched).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'open', 'style', 'inert'],
    });
    // смена темы, вида оформления и масштаба — цвет и высота шапки
    new MutationObserver(sched).observe(H, { attributes: true, attributeFilter: ['data-theme', 'data-skin'] });
    document.addEventListener('ui-look', sched);
  }
  if (document.body) watch();
  else document.addEventListener('DOMContentLoaded', watch);
  // классы на html — до первой отрисовки
  apply(st);
  if (api.onWinState) api.onWinState(apply);

  window.vttWin = {
    MODES: MODES,
    mode: function () {
      return st.mode || 'normal';
    },
    state: function () {
      return st;
    },
    // смена «с рамкой ↔ без рамки» открывает окна заново: оболочка ответит, когда новое окно готово
    set: function (m) {
      return api.winSet(m);
    },
    full: function () {
      return api.winFull();
    },
  };
})();
