// Шапка листа на узком экране (до 760 px): при прокрутке вниз сжимается в одну строку — имя, ЕЖ и ЕУ
// числами, кнопка «▾»; при прокрутке вверх (или у начала страницы) возвращается такой, какой была (свернутой или полной).
// Класс .sh-auto на .shead; вид — css/ux-sheet.css. На широком экране класса нет никогда.
// Задача от 15.12.2026: раскрытая шапка на телефоне занимала полэкрана и закрывала инвентарь.
const NARROW = '(max-width: 760px)';
const DOWN = 48; // столько пикселей подряд вниз — сжать
const UP = 36; // столько вверх — вернуть
const TOP = 40; // ближе к началу страницы шапка всегда полная
let lastY = 0,
  acc = 0,
  hold = 0,
  raf = 0,
  on = false,
  was = false; // шапка была сжата — для перерисовки листа

const head = () => document.querySelector('.shead');
const narrow = () => {
  try {
    return matchMedia(NARROW).matches;
  } catch (e) {
    return false;
  }
};

// значок и подпись «▾/▴» по виду шапки: сжатая или свернутая — «▾»
export const foldSync = el => {
  const f = el && el.querySelector('.sh-fold');
  if (!f) return;
  const shut = el.classList.contains('sh-min') || el.classList.contains('sh-auto');
  f.textContent = shut ? '▾' : '▴';
  f.dataset.tip = shut ? 'Показать ресурсы и броски' : 'Свернуть шапку';
  f.removeAttribute('title');
  f.setAttribute('aria-expanded', String(!shut));
};

// сменить вид; после смены высоты шапки браузер сам сдвигает прокрутку (якорь содержимого) — это не движение пользователя
const set = (el, v) => {
  if (el.classList.contains('sh-auto') === v) return;
  el.classList.toggle('sh-auto', v);
  was = v;
  foldSync(el);
  acc = 0;
  hold = 2;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      lastY = window.scrollY;
      hold = 0;
    })
  );
};

const tick = () => {
  raf = 0;
  const el = head();
  const y = window.scrollY;
  if (!el || !narrow()) {
    if (el) set(el, false);
    lastY = y;
    return;
  }
  if (hold) return;
  const dy = y - lastY;
  lastY = y;
  if (y < TOP) return (set(el, false), (acc = 0));
  if (!dy) return;
  // смена направления — счет заново
  acc = Math.sign(dy) !== Math.sign(acc) ? dy : acc + dy;
  const auto = el.classList.contains('sh-auto');
  // сжимать, только когда шапка уже ушла от своего места в странице дальше своей высоты: иначе сдвиг после сжатия
  // вернул бы страницу к началу
  if (!auto && acc > DOWN && y > el.offsetHeight + 120) set(el, true);
  else if (auto && acc < -UP) set(el, false);
};

// один слушатель на всю жизнь страницы; новая шапка после перерисовки листа подхватывается сама (head() каждый раз)
export const headFoldWatch = el => {
  if (el) {
    // перерисовка листа: сжатая шапка остается сжатой, если страница уже прокручена
    if (narrow() && was && window.scrollY > TOP) {
      el.classList.add('sh-auto');
      // новый лист сначала бывает другой высоты, и браузер сдвигает прокрутку — это не движение пользователя
      acc = 0;
      hold = 2;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          lastY = window.scrollY;
          hold = 0;
        })
      );
    } else was = false;
    foldSync(el);
  }
  if (on) return;
  on = true;
  lastY = window.scrollY;
  window.addEventListener(
    'scroll',
    () => {
      if (!raf) raf = requestAnimationFrame(tick);
    },
    { passive: true }
  );
  window.addEventListener('resize', () => {
    if (!raf) raf = requestAnimationFrame(tick);
  });
};

// «▾» на сжатой шапке раскрывает ее полностью; дальше прокрутка вниз сожмет ее снова
export const headFoldOpen = el => {
  el.classList.remove('sh-auto');
  was = false;
  acc = -DOWN; // не сжимать от первого же движения
  lastY = window.scrollY;
};
