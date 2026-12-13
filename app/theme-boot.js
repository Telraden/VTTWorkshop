// Тема приложения до первой отрисовки: обычный (не модульный) скрипт в <head>, чтобы при запуске в светлой теме
// экран не был сначала темным, пока грузятся модули. Ключ тот же, что у appTheme() в util-themes.js.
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
