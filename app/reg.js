// Общий реестр имен модулей. Нужен для обратных ссылок: модуль, подключенный раньше, обращается к более позднему только во время работы — через G$.
// Прямые зависимости (на модули, подключенные раньше) идут обычным import.
export const G$ = {};
// Объявить свои имена в реестре одной записью: reg({ имя: () => имя, … }, { имя: v => (имя = v), … }).
// Чтение до объявления переменной (порядок загрузки модулей) дает undefined, а не ошибку.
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
};
