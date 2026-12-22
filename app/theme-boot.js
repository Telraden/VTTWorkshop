// Тема приложения до первой отрисовки: обычный (не модульный) скрипт в <head>, чтобы при запуске в светлой теме
// экран не был сначала темным, пока грузятся модули. Ключ тот же, что у appTheme() в util-themes.js.
// Ключи хранилища — с одной приставкой «vtt:» (22.12.2026, решение автора). Прежние «vtt.» и «vtt-» переносятся один раз,
// до всех модулей. Имена событий страницы «vtt-…» — не ключи, их это не касается.
(function () {
  try {
    for (const k of ['vtt.csOpen', 'vtt.lookTab', 'vtt-tabs']) {
      const v = localStorage.getItem(k),
        n = 'vtt:' + k.slice(4);
      if (v === null) continue;
      if (localStorage.getItem(n) === null) localStorage.setItem(n, v);
      localStorage.removeItem(k);
    }
  } catch (e) {
    /* нет доступа к хранилищу */
  }
})();
(function () {
  try {
    const t = localStorage.getItem('vtt:appTheme') === 'light' ? 'light' : 'dark';
    if (t === 'light') document.documentElement.dataset.theme = 'light';
    // вид оформления «Дневник» (раскраска с ключом skin, как в applyUiColors в util-themes.js)
    const c = JSON.parse(localStorage.getItem('vtt:uiColors:' + t) || 'null');
    // своя раскраска: палитра нового вида по умолчанию (css/ux-look.css) не ставится; как в applyUiColors
    if (c) document.documentElement.classList.add('ui-mine');
    if (localStorage.getItem('vtt:uifont')) document.documentElement.classList.add('ui-fmine');
    if (c && /^diary-[abc]$/.test(c.skin || '')) document.documentElement.dataset.skin = c.skin;
  } catch (e) {
    /* нет доступа к хранилищу — остается темная тема */
  }
})();
// Ошибки окна — в журнал logs\errors.log (main-guard.js, 20.12.2026): обработчик ставится первым, до модулей, и видит
// и сбой загрузки модуля. Поведение не меняется: ошибка по-прежнему в консоли. Повтор одного текста не шлется,
// за окно — не больше 50 записей. В браузере (проверки, app/api.js) api.logErr нет — ничего не делается.
(function () {
  const seen = new Set();
  const send = (kind, msg, where) => {
    const api = window.api;
    if (!api || typeof api.logErr !== 'function' || seen.size >= 50) return;
    const line = `${kind}: ${msg}${where ? ' @ ' + where : ''} [${(location.search || 'main').slice(0, 80)}]`;
    if (seen.has(line)) return;
    seen.add(line);
    try {
      api.logErr(line);
    } catch (e) {
      /* журнал вспомогательный */
    }
  };
  window.addEventListener('error', e => {
    const er = e.error;
    send('ошибка', (er && er.stack) || e.message || 'нет текста', e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : '');
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    send('необработанный отказ промиса', (r && (r.stack || r.message)) || String(r), '');
  });
})();
