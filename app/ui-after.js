import { bus } from './reg.js';
// Страница изменилась — одно событие шины 'dom' (аудит 8, В4): один наблюдатель за документом вместо своего у каждого
// модуля, который дорисовывает готовый экран (звезды «Избранного», кубик у полей имени, статьи книг, сворачивание блоков,
// фильтры-кнопки, подписи значков, прокрутка вкладок, арт куклы).
//   bus.on('dom', recs => { … });   — recs — записи MutationObserver (childList, subtree) с прошлого вызова
// Слушатель сам решает, когда работать: сразу (до отрисовки кадра) или отложив (requestAnimationFrame, таймер), и не
// возвращает false (остановит остальных). Когда все экраны перейдут на сверку Morph, событие будет слать она.
// VTT Workshop © Sardor Isakhodjaev
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined')
  new MutationObserver(recs => void bus.emit('dom', recs)).observe(document.documentElement, { childList: true, subtree: true });
