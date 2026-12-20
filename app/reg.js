// Общий реестр имен модулей. Нужен для обратных ссылок: модуль, подключенный раньше, обращается к более позднему только во время работы — через G$.
// Прямые зависимости (на модули, подключенные раньше) идут обычным import.
export const G$ = {};
// Общая шина событий (как хуки Foundry): on(событие, обработчик) → отписка; emit(событие, данные).
// Обработчик «pre…» может вернуть false — действие отменяется. События: preDamage, damage, condAdd, condRemove,
// turnStart, turnEnd, roundStart, roundEnd, combatEnd, roll ({ spec, v } — после броска из util-dice.js, v — итог словами).
const SUBS = {};
export const bus = {
  on(ev, fn) {
    (SUBS[ev] = SUBS[ev] || []).push(fn);
    return () => (SUBS[ev] = (SUBS[ev] || []).filter(f => f !== fn));
  },
  emit(ev, d) {
    for (const f of [...(SUBS[ev] || [])])
      try {
        if (f(d) === false) return false;
      } catch (e) {
        console.error(e);
      }
    return true;
  },
};
// Объявить свои имена в реестре одной записью: reg({ имя: () => имя, … }, { имя: v => (имя = v), … }).
// Чтение до объявления переменной (порядок загрузки модулей) дает undefined, а не ошибку.
const dbgG = () => {
  try {
    const q = new URLSearchParams(location.search);
    return (!(window.api && window.api.desktop) && !q.has('nodbg')) || q.has('dbg');
  } catch (e) {
    return false;
  }
};
export const reg = (get, set = {}) => {
  for (const [k, f] of Object.entries(get))
    Object.defineProperty(G$, k, {
      get: () => {
        try {
          return f();
        } catch (e) {
          return undefined;
        }
      },
      ...(set[k] ? { set: set[k] } : {}),
      configurable: true,
      enumerable: true,
    });
  // режим проверки (как в app.js: браузер без приложения или ?dbg=1): имена и модулей, загруженных позже (ленивые, lazy.js), — глобальные
  if (dbgG())
    for (const k of Object.keys(get))
      if (!(k in window)) Object.defineProperty(window, k, { get: () => G$[k], set: v => (G$[k] = v), configurable: true });
};
// шина — тоже имя реестра (G$.bus), чтобы ее видели и модули без import, и проверка зависимостей
reg({ bus: () => bus });
