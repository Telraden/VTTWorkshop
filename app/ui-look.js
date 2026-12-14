// Вид кнопок и окон (14.12.2026, решение автора: все три вида с выбором в Настройках; макет — notes/design-variants/variants.html).
// Обычный (не модульный) скрипт в начале <body>: классы ставятся до первой отрисовки, без мигания.
// window.uiLook = { LOOKS, get, set, getDeco, setDeco, getAcc, setAcc, apply }:
//   вид — 'forged' «Кованый» (по умолчанию), 'quiet' «Строгий», 'soft' «Мягкий» → класс body.look-<вид>;
//   «Детали оформления» (уголки, царапины, чернила; только у «Кованого») → body.deco, по умолчанию вкл;
//   акцент — 'gold' (по умолчанию) или 'teal' → body.acc-teal.
// Хранится в localStorage (vtt:look, vtt:lookDeco, vtt:lookAcc): kv приложения читается позже первой отрисовки.
// Стили — css/ux-look.css. «Старый интерфейс» (body.old-ui), «Плоское оформление» (нет body.mat) и
// prefers-reduced-transparency учитываются там же, в селекторах: Qol ставит свои классы позже этого скрипта.
// Строку выбора в Настройках рисует qol.js (вызывает uiLook.set / uiLook.setDeco / uiLook.setAcc).
// VTT Workshop © Sardor Isakhodjaev
(function () {
  var LOOKS = [
    { id: 'forged', label: 'Кованый' },
    { id: 'quiet', label: 'Строгий' },
    { id: 'soft', label: 'Мягкий' },
  ];
  var K = 'vtt:look',
    KD = 'vtt:lookDeco',
    KA = 'vtt:lookAcc';
  function rd(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  }
  function wr(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* нет доступа к хранилищу: выбор действует до перезапуска */
    }
  }
  function get() {
    var v = rd(K);
    return LOOKS.some(function (l) {
      return l.id === v;
    })
      ? v
      : 'forged';
  }
  function getDeco() {
    return rd(KD) !== '0';
  }
  function getAcc() {
    return rd(KA) === 'teal' ? 'teal' : 'gold';
  }
  function noGlass() {
    try {
      return matchMedia('(prefers-reduced-transparency: reduce)').matches;
    } catch (e) {
      return false;
    }
  }
  function apply() {
    var b = document.body;
    if (!b) return;
    var id = get();
    LOOKS.forEach(function (l) {
      b.classList.toggle('look-' + l.id, l.id === id);
    });
    b.classList.toggle('deco', id === 'forged' && getDeco() && !noGlass());
    b.classList.toggle('acc-teal', getAcc() === 'teal');
  }
  function fire(k, v) {
    try {
      document.dispatchEvent(new CustomEvent('ui-look', { detail: { k: k, v: v } }));
    } catch (e) {
      /* старый движок без CustomEvent: событие не нужно */
    }
  }
  window.uiLook = {
    LOOKS: LOOKS,
    get: get,
    set: function (id) {
      wr(K, String(id));
      apply();
      fire('look', get());
    },
    getDeco: getDeco,
    setDeco: function (on) {
      wr(KD, on ? '1' : '0');
      apply();
      fire('deco', getDeco());
    },
    getAcc: getAcc,
    setAcc: function (a) {
      wr(KA, a === 'teal' ? 'teal' : 'gold');
      apply();
      fire('acc', getAcc());
    },
    apply: apply,
  };
  apply();
  try {
    matchMedia('(prefers-reduced-transparency: reduce)').addEventListener('change', apply);
  } catch (e) {
    /* нет matchMedia.addEventListener: настройка системы подхватится при запуске */
  }
})();
