import { G$, reg } from './reg.js';
import { $, $$, esc, icon, sfxGain, toast } from './util.js';
// Удобства (0.036h): общие настройки удобств в kv «qol», масштаб интерфейса и размер текста листа, «Без анимаций»,
// «Крупные значки состояний», раздел «Удобства» в настройках и кнопки в справке. Остальные модули удобств
// (избранное, версии, напоминания хода, шпаргалка, таблицы, имена, итоги сессии, заготовки сцены, автокопии, тур)
// берут настройки отсюда и подключают свои действия через Qol.act(имя, функция): кнопка с data-qol="имя".
// VTT Workshop © Sardor Isakhodjaev
reg({ Qol: () => Qol });
const KEY = 'qol';
// noAnim: null — как задано в системе (prefers-reduced-motion), true/false — выбор пользователя
const DEF = {
  remind: true,
  // урон после проваленной защиты (атака по цели из чата) бросается и снимается сам; в записи урона — «Вернуть» (chat.js)
  autoDmg: true,
  timer: false,
  timerSec: 60,
  timerSnd: '',
  bak: true,
  bakHours: 1,
  scale: 100,
  sheetText: 100,
  noAnim: null,
  bigConds: false,
  // плоское оформление: без фактуры, граней и теней (по умолчанию — объемное)
  flat: false,
  // фактура под стеклом окон и блоков: '' — нет, slate, frost, leather, metal, linen, mist (slate: true — прежний флажок сланца)
  tex: '',
  slate: false,
  tourDone: false,
  seenVer: '',
  // звуки бросков: стук кубов при каждом броске, грустная труба при провале (assets/sfx)
  diceSnd: true,
  failSnd: true,
  // тихий щелчок у кнопок интерфейса (assets/sfx/click.wav)
  clickSnd: true,
  // перезарядка оружия: пистолет и автоматическое (assets/sfx/reload-*.mp3)
  reloadSnd: true,
  // выстрел (assets/sfx/shot-*.mp3)
  shotSnd: true,
  // заклинания стихий по названию (assets/sfx/spell-*.mp3)
  spellSnd: true,
  // общий выключатель звуков приложения
  sfxAll: true,
  // звон «Ваш ход» в сетевой игре
  turnSnd: true,
  // окно «После боя» при окончании боя
  afterBattle: true,
  // цветные исходы бросков: успех зеленым, провал красным, критические — отдельно; над токеном на столе всплывает итог цветом исхода
  rollColors: true,
  // 3D-кубы поверх экрана при броске (dice3d.js): у каждого игрока свои — вкл/выкл, скорость, цвет, материал, вид
  dice3d: true,
  d3speed: 'normal',
  d3color: '#1f6fb2',
  d3mat: 'plastic',
  d3mode: 'auto',
  // вкладки, которые открывает приложение (лист со стола, лор, хроника…), не перехватывают экран: остаются на панели, «Перейти» — в сообщении
  bgTabs: true,
  // ресурсы классов АвПП (Ярость, Концентрация, Кураж, Осколки души) копятся сами по правилам класса (avpp-res.js)
  avRes: true,
  // при пропуске времени (привал, календарь, «+N мин») предлагать отдых и восстановление (rest.js)
  restAsk: true,
  // прибавки к урону GURPS и АвПП переводятся в кубики: +4 → +1к, +7 → +2к (необязательное правило B269, как в GMentor; gurps-items.js)
  dieAdds: true,
  rulesMode: 'soft',
  // цвет выбранного раздела общего меню (app-menu.js): бирюза темы или золото, как в «Ведьмаке 3» (решение автора 13.12.2026)
  // без модуля оформления (ui-look.js) и в «Старом интерфейсе»; иначе цвет — акцент оформления (vtt:lookAcc)
  menuColor: 'gold',
  // вид меню (app-menu.js; решения автора 13–14.12.2026): 'tab' — «А», меню поверх экрана по Tab и кнопке «Меню» (по умолчанию),
  // 'bar' — «Б», постоянная полоса разделов вместо шапки. Меню поверх экрана по Tab открывается и при «Б».
  // uiModePick — вид выбран самим пользователем (до 14.12.2026 по умолчанию была полоса: невыбравшим ставится «А»)
  uiMode: 'tab',
  uiModePick: false,
  // «Старый интерфейс»: прежняя главная (блоки «Главное» и «Инструменты»), без общего меню; сильнее вида меню
  oldUi: false,
};
const Q = { ...DEF };
// варианты фактуры (app/assets/ui/hq/tex-*.webp: tools/ui-tex-gen.js, сланец — tools/ui-hq-import.js)
const TEX = [
  ['', 'Нет'],
  ['slate', 'Сланец'],
  ['frost', 'Иней'],
  ['leather', 'Кожа'],
  ['metal', 'Шлифованный металл'],
  ['linen', 'Холст'],
  ['mist', 'Туман'],
];
// пояснения к фактурам (что видно под стеклом)
const TEX_H = {
  '': '',
  slate: 'Темный камень с тонкими прожилками',
  frost: 'Морозные узоры по краям',
  leather: 'Тиснение старой кожи',
  metal: 'Тонкие полосы шлифовки',
  linen: 'Плетение грубой ткани',
  mist: 'Мягкие пятна тумана',
};
const acts = {},
  subs = [];
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const sysStill = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = () => (Q.noAnim === null || Q.noAnim === undefined ? sysStill() : !!Q.noAnim);
// масштаб: в приложении — масштаб окна Electron (тот же, что у Ctrl+колесо), в браузере — CSS zoom
async function applyScale() {
  const f = clamp(Q.scale, 80, 140) / 100;
  let done = false;
  try {
    if (api.zoom && api.desktop) done = (await api.zoom(f)) != null;
  } catch (e) {
    done = false;
  }
  if (!done) document.documentElement.style.zoom = f === 1 ? '' : String(f);
}
function apply() {
  const de = document.documentElement;
  de.classList.toggle('no-anim', still());
  document.body.classList.toggle('big-conds', !!Q.bigConds);
  document.body.classList.toggle('no-rollfx', Q.rollColors === false);
  document.body.classList.toggle('mat', !Q.flat);
  const tex = Q.tex || (Q.slate ? 'slate' : '');
  if (tex) document.body.dataset.tex = tex;
  else delete document.body.dataset.tex;
  document.body.classList.toggle('old-ui', !!Q.oldUi);
  document.body.classList.toggle('ui-bar', !Q.oldUi && Q.uiMode === 'bar');
  // цвет меню и полосы — акцент оформления (window.uiLook, золото по умолчанию); без модуля оформления — прежний «Цвет меню»
  const acc = !Q.oldUi && window.uiLook && window.uiLook.getAcc ? window.uiLook.getAcc() : Q.menuColor;
  if (acc === 'gold') document.body.dataset.mnuc = 'gold';
  else delete document.body.dataset.mnuc;
  de.style.setProperty('--qol-sheet', String(clamp(Q.sheetText, 80, 140) / 100));
  document.body.classList.toggle('qol-sheet-z', clamp(Q.sheetText, 80, 140) !== 100);
}
// запись сразу: отметки «тур пройден» и «версия показана» не должны теряться при закрытии окна
const save = () => api.kvSet(KEY, { ...Q });
function set(k, v) {
  Q[k] = v;
  if (k === 'uiMode') Q.uiModePick = true;
  save();
  if (k === 'scale') applyScale();
  apply();
  for (const f of subs) {
    try {
      f(k, v);
    } catch (e) {
      console.error(e);
    }
  }
}
// один физический пиксель в CSS px (масштаб Windows и масштаб приложения меняют devicePixelRatio): размеры кнопок
// по всему приложению округляются до целых физических пикселей (style.css, --dpx), иначе соседние кнопки и рамки выходят неровными
function syncDpx() {
  const r = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
  document.documentElement.style.setProperty('--dpx', 1 / r + 'px');
}
syncDpx();
addEventListener('resize', syncDpx);
const ready = api
  .kvGet(KEY, null)
  .then(v => {
    if (v && typeof v === 'object') for (const k of Object.keys(DEF)) if (v[k] !== undefined) Q[k] = v[k];
    // пробная сборка до 14.12.2026 хранила «Старый интерфейс» как вид меню 'old'
    if (Q.uiMode === 'old') {
      Q.oldUi = true;
      Q.uiMode = 'tab';
    }
    // буквы поменялись местами (решение автора 14.12.2026): кто вид меню сам не выбирал, получает новый вид по умолчанию
    if (!Q.uiModePick) Q.uiMode = 'tab';
    apply();
    if (Q.scale !== 100) applyScale();
  })
  .catch(() => apply());
if (typeof matchMedia === 'function') {
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  if (mq.addEventListener) mq.addEventListener('change', apply);
}
// ---------- разметка настроек ----------
// акцент: цвет выбранного в меню и полосе, у главной кнопки и выделения — одна настройка модуля оформления (uiLook.setAcc);
// без модуля — прежний «Цвет меню» (Qol menuColor)
function accHtml() {
  const L = window.uiLook,
    look = !Q.oldUi && L && L.setAcc,
    cur = look ? L.getAcc() : Q.menuColor || 'gold';
  return choice(
    look ? 'data-qacc="1"' : 'data-qset="menuColor"',
    'Акцент',
    [
      ['gold', 'Золото (по умолчанию)', 'Выбранный раздел меню, главные кнопки, выделение и ползунки — золотом'],
      ['teal', 'Бирюза', 'То же бирюзой: спокойнее, в тон холодной основе'],
    ],
    cur
  );
}
// окно выбора вида с превью (pick-win.js): снимки главной в каждом виде и текущей теме (tools/look-previews.js);
// карточка нажимает кнопку вида в ряду выше — сохраняет и применяет модуль оформления, как и прежде
function lookPick(L, cur, TXT) {
  if (!G$.PickWin) return '';
  const th = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
    img = (id, cls) =>
      `<img class="${cls}" src="assets/ui/look/${esc(id)}-${th}.webp" width="320" height="200" alt="" loading="lazy" decoding="async">`,
    nm = l => (TXT[l.id] || [l.label])[0],
    c = L.LOOKS.find(l => l.id === cur) || L.LOOKS[0];
  return G$.PickWin.html({
    title: 'Вид оформления',
    cur: `<span class="pkw-cur">${img(c.id, 'pkw-thumb')}<span>${esc(nm(c))}</span></span>`,
    groups: [
      {
        name: 'Виды оформления',
        cls: 'pkw-shots',
        items: L.LOOKS.map(
          l =>
            `<button type="button" class="chs-card pkw-it${l.id === cur ? ' on' : ''}" data-qlookpick="${esc(l.id)}" aria-pressed="${
              l.id === cur
            }">${img(l.id, 'pkw-img')}<b>${esc(nm(l))}</b><span class="muted small">${esc((TXT[l.id] || [])[1] || '')}</span></button>`
        ),
      },
    ],
  });
}
// «Вид оформления» — только когда модуль оформления (app/ui-look.js) загружен; детали — только у «Кованого»
function lookHtml() {
  const L = window.uiLook;
  if (!L || !Array.isArray(L.LOOKS) || !L.LOOKS.length) return '';
  const cur = L.get();
  // подписи и пояснения — свои (модуль оформления дает только ключи и короткие имена)
  const TXT = {
    forged: ['Кованый (по умолчанию)', 'Рамки с уголками и потертостями, как в старой книге'],
    quiet: ['Строгий', 'Тонкие линии, без украшений'],
    soft: ['Мягкий', 'Скругленные углы, мягкие тени'],
  };
  return (
    choice(
      'data-qlook="1"',
      'Вид оформления',
      L.LOOKS.map(l => [l.id, (TXT[l.id] || [l.label])[0], (TXT[l.id] || [])[1] || '']),
      cur
    ) +
    lookPick(L, cur, TXT) +
    `<label class="chk"><input type="checkbox" data-qlookdeco="1"${L.getDeco() ? ' checked' : ''}${
      cur === 'forged' ? '' : ' disabled'
    }><span>Детали оформления (уголки, царапины, чернила)</span></label>`
  );
}
// «Окно» — только в приложении (app/win-frame.js, window.vttWin): обычное, без рамки, полный экран; хранит оболочка
function winHtml() {
  const W = window.vttWin;
  if (!W || !Array.isArray(W.MODES)) return '';
  return (
    '<h3>Окно</h3>' +
    choice(
      'data-qwin="1"',
      'Окно приложения',
      W.MODES.map(m => [m.id, m.label, m.hint]),
      W.mode()
    ) +
    '<p class="muted small">Alt+Enter или F12 — полный экран и обратно. Место и размер окна запоминаются. Смена рамки открывает окно заново: вкладки остаются.</p>'
  );
}
// 3D-кубы (dice3d.js): настройка только у этого игрока, на других за столом не действует
const D3_COLORS = [
  ['#1f6fb2', 'Синий'],
  ['#16857e', 'Бирюзовый'],
  ['#e8eef2', 'Белый'],
  ['#22272b', 'Черный'],
  ['#8a1c2b', 'Красный'],
  ['#c9a227', 'Золотой'],
  ['#5b3d8f', 'Фиолетовый'],
];
function dice3dHtml() {
  const col = /^#[0-9a-f]{6}$/i.test(Q.d3color || '') ? Q.d3color : '#1f6fb2';
  return (
    chk(
      'dice3d',
      '3D-кубы на экране',
      'При броске кубы катятся поверх экрана и ложатся выпавшими числами: твои броски и открытые броски других за столом. Щелчок или Esc — сразу итог. Настройка действует только у тебя'
    ) +
    `<div class="qol-d3"${Q.dice3d === false ? ' hidden' : ''}>` +
    choice(
      'data-qset="d3speed"',
      'Скорость кубов',
      [
        ['slow', 'Медленно', 'Кубы катятся дольше: удобно смотреть'],
        ['normal', 'Обычно', 'Около двух секунд'],
        ['fast', 'Быстро', 'Примерно в полтора раза быстрее'],
        ['turbo', 'Очень быстро', 'Короткий бросок, почти сразу итог'],
      ],
      Q.d3speed || 'normal'
    ) +
    choice(
      'data-qset="d3mat"',
      'Материал кубов',
      [
        ['plastic', 'Пластик', 'Гладкий блеск'],
        ['metal', 'Металл', 'Яркие блики, переливы цвета'],
        ['glass', 'Стекло', 'Полупрозрачные'],
        ['stone', 'Камень', 'Матовые, с крапинами'],
      ],
      Q.d3mat || 'plastic'
    ) +
    `<div class="f qol-d3c"><span class="qch-l">Цвет кубов</span><div class="row gap wrap">${D3_COLORS.map(
      ([v, n]) =>
        `<button type="button" class="qol-d3sw${v === col ? ' on' : ''}" data-d3col="${v}" style="background:${v}" aria-label="${n}" aria-pressed="${v === col}" data-tip="${n}"></button>`
    ).join(
      ''
    )}<label class="qol-d3own" data-tip="Свой цвет"><input type="color" data-qset="d3color" value="${col}" aria-label="Свой цвет кубов"></label></div></div>` +
    choice(
      'data-qset="d3mode"',
      'Как рисовать',
      [
        ['auto', 'Сам', 'Объемно через видеокарту; без аппаратного ускорения или на медленном компьютере — плоско'],
        ['3d', 'Всегда объемно', 'Через видеокарту, даже программную: на слабом компьютере может подтормаживать'],
        ['2d', 'Плоско', 'Без видеокарты: легко для любого компьютера'],
      ],
      Q.d3mode || 'auto'
    ) +
    `<button type="button" class="btn ghost sm" data-qol="dice3dTry">${icon('dice')}Бросить для пробы</button></div>`
  );
}
const chk = (k, text, tip = '') =>
  `<label class="chk"${tip ? ` data-tip="${esc(tip)}"` : ''}><input type="checkbox" data-qset="${k}"${(k === 'noAnim' ? still() : Q[k]) ? ' checked' : ''}><span>${text}</span></label>`;
const rng = (k, text, tip = '') =>
  // ползунок как на столе (util-base.js rngWrap, data-rngt): деления 80…140; число справа — щелчком ввести свое (numEdit)
  `<div class="f qol-rng"${tip ? ` data-tip="${esc(tip)}"` : ''}><span class="qol-rng-l">${text}</span><span class="qol-rng-b" data-numbox><input type="range" min="80" max="140" step="5" data-nopct data-rngt data-qset="${k}" value="${Q[k]}" aria-label="${esc(text)}"><output data-qout="${k}" data-numed tabindex="0" role="button" data-tip="Щелчок — ввести число: 110, +10 или −10">${Q[k]}%</output></span></div>`;
// Выбор карточками (решение автора 14.12.2026: «при наведении должно писаться, в чем разница»): ряд кнопок role=radio,
// у каждой подсказка (title и строка пояснения под рядом: наведенная или в фокусе, иначе выбранная). Значение хранит
// скрытый <select> с прежним атрибутом — обработчики полей и набор полей страницы те же. items: [[значение, имя, пояснение]]
function choice(attr, label, items, cur, tip = '') {
  const sel = items.find(x => x[0] === cur) || items[0],
    hid = 'qch-' + attr.replace(/[^a-z0-9]/gi, '');
  return (
    `<div class="f qch"${tip ? ` data-tip="${esc(tip)}"` : ''}><span class="qch-l" id="${hid}-l">${esc(label)}</span>` +
    `<select ${attr} hidden aria-hidden="true" tabindex="-1">${items
      .map(([v, n]) => `<option value="${esc(v)}"${v === sel[0] ? ' selected' : ''}>${esc(n)}</option>`)
      .join('')}</select>` +
    `<div class="qch-row" role="radiogroup" aria-labelledby="${hid}-l" aria-describedby="${hid}-h">${items
      .map(
        ([v, n, h]) =>
          `<button type="button" class="qch-o${v === sel[0] ? ' on' : ''}" role="radio" aria-checked="${v === sel[0]}" tabindex="${
            v === sel[0] ? 0 : -1
          }" data-qch="${esc(v)}" data-qh="${esc(h || '')}" data-tip="${esc(h || '')}">${esc(n)}</button>`
      )
      .join('')}</div><p class="qch-h muted small" id="${hid}-h" aria-live="polite">${esc(sel[2] || '')}</p></div>`
  );
}
const qchPick = b => {
  const box = b.closest('.qch'),
    sel = box && box.querySelector('select');
  if (!sel) return;
  for (const o of box.querySelectorAll('.qch-o')) {
    const on = o === b;
    o.classList.toggle('on', on);
    o.setAttribute('aria-checked', String(on));
    o.tabIndex = on ? 0 : -1;
  }
  box.querySelector('.qch-h').textContent = b.dataset.qh || '';
  if (sel.value === b.dataset.qch) return;
  sel.value = b.dataset.qch;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
};
const qchHint = (b, on) => {
  const box = b.closest('.qch');
  if (!box) return;
  const cur = box.querySelector('.qch-o.on');
  box.querySelector('.qch-h').textContent = ((on ? b : cur) || b).dataset.qh || '';
};
if (typeof document !== 'undefined') {
  // карточка окна выбора вида: нажать кнопку того же вида в ряду «Вид оформления»
  document.addEventListener('click', e => {
    const k = e.target.closest && e.target.closest('[data-qlookpick]');
    if (!k) return;
    const sel = document.querySelector('select[data-qlook]'),
      o = sel && sel.closest('.qch').querySelector(`.qch-o[data-qch="${k.dataset.qlookpick}"]`);
    if (o) qchPick(o);
    // кнопка окна показывает новый вид: превью и название из выбранной карточки
    const w = k.closest('.pkw');
    if (!w) return;
    for (const x of w.querySelectorAll('[data-qlookpick]')) {
      x.classList.toggle('on', x === k);
      x.setAttribute('aria-pressed', String(x === k));
    }
    const cur = w.querySelector('.pkw-btn .pkw-cur');
    if (cur)
      cur.innerHTML = `<img class="pkw-thumb" src="${k.querySelector('img').getAttribute('src')}" width="320" height="200" alt=""><span>${esc(k.querySelector('b').textContent)}</span>`;
  });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.qch-o');
    if (b && !b.disabled) qchPick(b);
  });
  document.addEventListener('keydown', e => {
    const b = e.target.closest && e.target.closest('.qch-o');
    if (!b || !/^Arrow(Left|Right|Up|Down)$|^Home$|^End$/.test(e.key)) return;
    const L = [...b.parentElement.querySelectorAll('.qch-o:not(:disabled)')],
      i = L.indexOf(b),
      n = e.key === 'Home' ? 0 : e.key === 'End' ? L.length - 1 : (i + (/Left|Up/.test(e.key) ? -1 : 1) + L.length) % L.length;
    e.preventDefault();
    L[n].focus();
    qchPick(L[n]);
  });
  for (const [ev, on] of [
    ['mouseover', true],
    ['focusin', true],
    ['mouseout', false],
    ['focusout', false],
  ])
    document.addEventListener(ev, e => {
      const b = e.target.closest && e.target.closest('.qch-o');
      if (b) qchHint(b, on);
    });
}
// настройки хода: общие для экрана настроек и вкладки «Настройки стола»
// gm = false (игрок на столе): напоминания и окно после боя работают только у ведущего — у игрока их нет
function turnHtml(gm = true) {
  const fx = ((G$.Sound && G$.Sound.data) || {}).fx || [];
  return (
    (gm
      ? chk(
          'remind',
          'Напоминания в начале хода',
          'Когда в бою начинается ход, в чат и рядом с токеном выводится короткая заметка: состояния и их срок, концентрация, боезапас, хиты'
        ) +
        chk('afterBattle', 'Окно после боя', 'Когда бой закончен: хиты и состояния участников, чем они заняты, пропуск времени кампании')
      : '') +
    chk(
      'autoDmg',
      'Применять урон автоматически',
      'Защита цели провалена — урон бросается и снимается с цели сам. В записи урона в чате — «Вернуть»'
    ) +
    chk('timer', 'Таймер хода', 'Отсчет времени на ход во вкладке «Бой». Ход сам не заканчивается: это только подсказка') +
    `<div class="row gap qol-tm"><label class="f">Секунд на ход<input type="number" min="10" max="900" step="5" data-qset="timerSec" value="${Number(Q.timerSec) || 60}"></label>` +
    `<label class="f">Звук в конце<select data-qset="timerSnd"><option value="">без звука</option>${fx
      .map(f => `<option value="${esc(f.id)}"${Q.timerSnd === f.id ? ' selected' : ''}>${esc(f.name || 'Эффект')}</option>`)
      .join('')}</select></label></div>` +
    (fx.length ? '' : '<p class="small muted">Звук выбирается из эффектов окна «Звук»: пока их нет.</p>')
  );
}
const tableSettingsHtml = (gm = true) => `<h4>Ход в бою</h4><div class="qol-tset">${turnHtml(gm)}</div>`;
// галочки звуков приложения: в блоке «Звук» настроек приложения (settings.js), рядом с регулятором «Звуки приложения»
const sndChecksHtml = () =>
  chk(
    'sfxAll',
    'Звуки приложения включены',
    'Общий выключатель: кубы, провал, атаки, заклинания, перезарядка, щелчки. Саундпад ведущего играет всегда'
  ) +
  chk('diceSnd', 'Звук кубов', 'Стук кубов при каждом броске') +
  chk('failSnd', 'Звук провала', 'Грустная труба, когда бросок провален') +
  chk(
    'shotSnd',
    'Звук атаки',
    'Выстрел (револьвер, пистолет, дробовик, винтовка, автомат, лук, арбалет) и удар (клинки, ножи и кинжалы, топоры и палицы)'
  ) +
  chk(
    'spellSnd',
    'Звук заклинаний',
    'Заклинания и атаки стихий по названию: огонь, молния, лед, вода, земля, воздух, тайная сила, святая и темная магия'
  ) +
  chk('reloadSnd', 'Звук перезарядки', 'Перезарядка: свой звук у револьвера, дробовика, пистолета и автоматического оружия') +
  chk('turnSnd', 'Звук хода', 'Сетевая игра: короткий звон, когда наступает ход твоего персонажа') +
  chk('clickSnd', 'Звук щелчков', 'Тихий щелчок у кнопок, вкладок и переключателей (карта стола не щелкает)');
function settingsHtml() {
  return (
    '<section class="blk" id="qolSet"><h2>Удобства</h2>' +
    '<h3>Масштаб и размер текста</h3>' +
    rng('scale', 'Масштаб интерфейса') +
    '<p class="muted small">То же делают Ctrl+колесо мыши и Ctrl+= / Ctrl+−; Ctrl+0 возвращает обычный размер.</p>' +
    rng('sheetText', 'Размер текста листа', 'Только лист персонажа: остальной интерфейс не меняется') +
    '<h3>Броски</h3>' +
    chk(
      'rollColors',
      'Цветные броски',
      'Успех зеленым, провал красным, критические — золотым и малиновым, со значком и словом; на столе над токеном всплывает итог цветом исхода'
    ) +
    dice3dHtml() +
    '<h3>Правила</h3>' +
    // по soft-rules.js: «Мягко» делает и сообщает, «Строго» спрашивает «Продолжить?», «Выкл» молчит; запретов нет ни в одном
    choice(
      'data-qset="rulesMode"',
      'Проверка правил в листе и при создании',
      [
        [
          'soft',
          'Мягко — сделать и сказать',
          'Изменение проходит сразу, приложение коротко сообщает «не по правилам»; замечания видны в листе',
        ],
        [
          'strict',
          'Строго — сначала спросить',
          'Перед изменением не по правилам приложение спрашивает «Продолжить?»; откажешься — ничего не меняется',
        ],
        ['off', 'Выкл — не проверять', 'Правила не проверяются: ни сообщений, ни замечаний в листе'],
      ],
      Q.rulesMode,
      'У персонажа можно задать свою проверку в окне «Проверка правил»'
    ) +
    '<h3>Вкладки</h3>' +
    chk(
      'bgTabs',
      'Открывать вкладки в фоне',
      'Лист, лор, хроника и карта, открытые со стола или из окон, появляются на панели вкладок, а текущий экран остается. Ctrl+Shift+щелчок открывает и переходит'
    ) +
    '<h3>Автоматика</h3>' +
    chk(
      'avRes',
      'Копить ресурсы класса сами',
      'АвПП: Ярость воина, Концентрация охотника, Кураж разбойника и Осколки души чернокнижника растут по правилам класса в бою и сгорают после боя (кроме осколков)'
    ) +
    chk(
      'restAsk',
      'Предлагать отдых при пропуске времени',
      'Когда проходит время (привал, календарь, пропуск на столе), приложение спрашивает, что восстановить: ЕУ, ЕЖ, ману, ячейки. Отменить можно'
    ) +
    chk(
      'dieAdds',
      'Прибавки к урону — в кубики',
      'GURPS и АвПП, необязательное правило Basic Set (с. 269), как в GMentor: +4 к урону становится +1к, +7 — +2к; 2к+5 считается как 3к+1'
    ) +
    winHtml() +
    '<h3>Доступность</h3>' +
    chk('noAnim', 'Без анимаций', 'Плавные переходы, мерцание света и погода на столе отключаются') +
    `<p class="muted small">По умолчанию — как задано в системе${sysStill() ? ' (сейчас система просит меньше движения)' : ''}.</p>` +
    chk('bigConds', 'Крупные значки состояний', 'Значки состояний на токенах и в списках в полтора раза крупнее') +
    '<p class="muted small">Состояния различаются рисунком значка, а не только цветом.</p>' +
    '<h3>Оформление</h3>' +
    chk('flat', 'Плоское оформление', 'Без стекла, граней и теней у окон и кнопок: проще и легче для слабого компьютера') +
    choice(
      'data-qset="tex"',
      'Фактура под стеклом окон',
      TEX.map(([v, n]) => [v, n, TEX_H[v] || '']),
      Q.tex || (Q.slate ? 'slate' : ''),
      'Еле заметный рисунок под стеклом окон и блоков; текст поверх читается'
    ) +
    choice(
      'data-qset="uiMode"',
      'Вид меню',
      [
        ['tab', 'А — меню поверх экрана', 'Разделы открываются клавишей Tab или кнопкой «Меню»; экрану остается больше места'],
        [
          'bar',
          'Б — полоса разделов',
          'Разделы и подразделы всегда видны в шапке; на телефоне — кнопки внизу. Tab все равно открывает меню',
        ],
      ],
      Q.uiMode === 'bar' ? 'bar' : 'tab'
    ) +
    chk('oldUi', 'Старый интерфейс', 'Прежняя главная с блоками «Главное» и «Инструменты», без общего меню: вид меню не действует') +
    lookHtml() +
    accHtml() +
    '<h3>Ход в бою</h3>' +
    turnHtml() +
    '<h3>Автокопии</h3><div id="qolBak"><p class="muted small">Загрузка списка…</p></div>' +
    '<h3>Случайные имена</h3><p class="muted small">Кнопка с кубиком у полей имени. Стили — наборы слогов, их можно править.</p>' +
    `<button type="button" class="btn ghost sm" data-qol="names">${icon('dice')}Стили случайных имен</button>` +
    '<h3>Знакомство</h3><div class="row gap wrap" id="qolIntro">' +
    introBtns() +
    '</div></section>'
  );
}
const introBtns = () =>
  `<button type="button" class="btn ghost sm" data-qol="tour">${icon('u-arrow-up')}Показать тур</button>` +
  `<button type="button" class="btn ghost sm" data-qol="whatsnew">${icon('update')}Что нового</button>` +
  `<button type="button" class="btn ghost sm" data-qol="sample">${icon('plus')}Создать пробную кампанию</button>`;
// строка кнопок в справке «?»
const helpBar = () =>
  `<div class="row gap wrap qol-help">${introBtns()}<button type="button" class="btn ghost sm" data-qol="cheat">${icon('shield')}Шпаргалка боя</button></div>`;
// после вставки разметки настроек: список автокопий и кнопка примера
function settingsMount(root) {
  if (G$.Backups && $('#qolBak', root)) G$.Backups.mount($('#qolBak', root));
  if (G$.Welcome) G$.Welcome.syncSample(root);
}
// ---------- поля и кнопки ----------
function onField(t, fin) {
  const k = t.dataset.qset;
  if (!k || !(k in DEF)) return;
  let v;
  if (t.type === 'checkbox') v = t.checked;
  else if (t.type === 'range') v = clamp(t.value, 80, 140);
  else if (k === 'timerSec') v = clamp(t.value, 10, 900);
  else if (k === 'bakHours') v = clamp(t.value, 0.25, 24);
  else v = t.value;
  $$(`[data-qout="${k}"]`).forEach(o => (o.textContent = v + '%'));
  // ползунок масштаба применяется, когда его отпустили: иначе страница прыгает под мышью
  if (t.type === 'range' && k === 'scale' && !fin) return;
  if ((t.type === 'number' || t.type === 'range') && !fin && k !== 'sheetText') return;
  set(k, v);
  if (fin && k === 'scale') toast('Масштаб интерфейса: ' + v + '%');
}
document.addEventListener('input', e => e.target.dataset && e.target.dataset.qset && onField(e.target, false));
// вид оформления (Кованый, Тихий, Мягкий) и его детали — модуль оформления app/ui-look.js (window.uiLook) хранит и применяет сам
document.addEventListener('change', e => {
  const t = e.target,
    L = window.uiLook;
  if (!L || !t.dataset) return;
  if (t.dataset.qlook) {
    L.set(t.value);
    const d = document.querySelector('[data-qlookdeco]');
    if (d) d.disabled = L.get() !== 'forged';
  } else if (t.dataset.qlookdeco) L.setDeco(t.checked);
  else if (t.dataset.qacc) {
    L.setAcc(t.value);
    apply();
  }
});
// режим окна: оболочка меняет сама; Alt+Enter, F12 или кнопка Windows поменяли режим — ряд показывает новый
document.addEventListener('change', e => {
  const t = e.target,
    W = window.vttWin;
  if (!W || !t.dataset || !t.dataset.qwin) return;
  const was = W.mode();
  if (t.value === was) return;
  if ((t.value === 'frameless') !== (was === 'frameless') && t.value !== 'full') toast('Окно откроется заново…');
  W.set(t.value);
});
if (typeof window !== 'undefined' && window.api && window.api.onWinState)
  window.api.onWinState(s => {
    const sel = document.querySelector('select[data-qwin]'),
      o = sel && s && sel.closest('.qch').querySelector(`.qch-o[data-qch="${s.mode}"]`);
    if (o && sel.value !== s.mode) qchPick(o);
  });
// акцент сменили не из настроек (модуль оформления шлет событие ui-look) — меню и полоса берут новый цвет
document.addEventListener('ui-look', () => apply());
document.addEventListener('change', e => e.target.dataset && e.target.dataset.qset && onField(e.target, true));
// 3D-кубы: готовый цвет — щелчком; выключили кубы — их настройки прячутся; «Бросить для пробы» — модуль кубов
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-d3col]');
  if (!b) return;
  set('d3color', b.dataset.d3col);
  const box = b.closest('.qol-d3c');
  for (const x of box.querySelectorAll('[data-d3col]')) {
    x.classList.toggle('on', x === b);
    x.setAttribute('aria-pressed', String(x === b));
  }
  const inp = box.querySelector('input[type="color"]');
  if (inp) inp.value = b.dataset.d3col;
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.qset === 'dice3d') $$('.qol-d3').forEach(x => (x.hidden = !t.checked));
  if (t.dataset && t.dataset.qset === 'd3color')
    $$('[data-d3col]').forEach(
      x => (x.classList.toggle('on', x.dataset.d3col === t.value), x.setAttribute('aria-pressed', String(x.dataset.d3col === t.value)))
    );
});
acts.dice3dTry = () =>
  G$.Lazy &&
  G$.Lazy.need('dice3d').then(m =>
    m.Dice3D.test().then(ok => {
      if (!ok) toast('Кубы не показать: экран свернут', 'bad');
    })
  );
document.addEventListener(
  'click',
  e => {
    const b = e.target.closest && e.target.closest('[data-qol]');
    if (!b) return;
    const f = acts[b.dataset.qol];
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    Promise.resolve(f(b, e)).catch(err => {
      console.error(err);
      toast('Не получилось: ' + (err && err.message ? err.message : err), 'bad');
    });
  },
  true
);
// автоматические показы (тур, «Что нового», автокопия в браузере) в автопроверках выключены: они перекрывали бы экран
// сценариям. Включает их localStorage «vtt:qolAuto» = 1.
const auto = () => {
  try {
    if (localStorage.getItem('vtt:qolAuto') === '1') return true;
  } catch (e) {
    /* без хранилища — как обычно */
  }
  return !(typeof navigator !== 'undefined' && navigator.webdriver);
};
// дата и время коротко, по-русски
const dt = t => {
  const d = new Date(t),
    z = n => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const Qol = {
  ready,
  get: k => Q[k],
  set,
  still,
  auto,
  dt,
  act: (name, f) => (acts[name] = f),
  run: (name, ...a) => (acts[name] ? acts[name](...a) : null),
  onChange: f => subs.push(f),
  settingsHtml,
  settingsMount,
  tableSettingsHtml,
  sndChecksHtml,
  helpBar,
  applyScale,
  DEF,
};
export { Qol };

// узкий экран: строки вкладок прокручиваются вбок — активная вкладка всегда в видимой части (после любой перерисовки)
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  let raf = 0;
  const keep = () => {
    raf = 0;
    for (const t of document.querySelectorAll('.stabs')) {
      if (t.scrollWidth <= t.clientWidth + 2) continue;
      const on = t.querySelector('.on');
      if (!on) continue;
      const l = on.offsetLeft - t.offsetLeft,
        r = l + on.offsetWidth;
      if (l < t.scrollLeft || r > t.scrollLeft + t.clientWidth) t.scrollLeft = Math.max(0, l - (t.clientWidth - on.offsetWidth) / 2);
    }
  };
  new MutationObserver(() => raf || (raf = requestAnimationFrame(keep))).observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });
}
// звук щелчков интерфейса: кнопки, вкладки, переключатели; не чаще раза в 40 мс; под автоматическими проверками — тихо
{
  let clickA = null,
    clickT = 0;
  if (typeof document !== 'undefined')
    document.addEventListener(
      'pointerdown',
      e => {
        if (e.button !== 0 || Q.clickSnd === false || Q.sfxAll === false || (typeof navigator !== 'undefined' && navigator.webdriver))
          return;
        const el =
          e.target.closest &&
          e.target.closest(
            'button, [role="tab"], [role="button"], summary, label.chk, select, input[type="checkbox"], input[type="radio"]'
          );
        if (!el || el.disabled) return;
        const now = Date.now();
        if (now - clickT < 40) return;
        clickT = now;
        // регулятор «Звуки приложения» (sound.js); «Выключить звук» глушит и щелчки
        const gv = 0.25 * sfxGain();
        if (!gv) return;
        try {
          clickA = clickA || new Audio('assets/sfx/click.wav');
          clickA.volume = Math.min(1, gv);
          clickA.currentTime = 0;
          const p = clickA.play();
          if (p && p.catch) p.catch(() => {});
        } catch (err) {
          /* без звука */
        }
      },
      true
    );
}
