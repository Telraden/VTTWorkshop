// Тема приложения до первой отрисовки: обычный (не модульный) скрипт в <head>, чтобы при запуске в светлой теме
// экран не был сначала темным, пока грузятся модули. Ключ тот же, что у appTheme() в u-themes.js.
(function () {
  try {
    if (localStorage.getItem('vtt:appTheme') === 'light') document.documentElement.dataset.theme = 'light';
  } catch (e) {
    /* нет доступа к хранилищу — остается темная тема */
  }
})();
