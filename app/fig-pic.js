import { need } from './lazy.js';
import { figKey } from './fig-src.js';
// Картинка фигурки под курсором или пальцем становится живой моделью (ленивый fig-view.js, запись figView в lazy.js):
// потяни — повернется, отпусти и уведи курсор — вернется. Мелкие картинки (значки, плитки выбора) не трогаются.
// VTT Workshop © Sardor Isakhodjaev
const MIN = 72;
function hit(e) {
  const im = e.target;
  if (!im || im.tagName !== 'IMG' || !figKey(im.getAttribute('src')) || im.closest('.tkf')) return;
  if (Math.min(im.offsetWidth, im.offsetHeight) < MIN) return;
  if (!im.dataset.tip) im.dataset.tip = 'Потяни, чтобы повернуть';
  im.classList.add('fig3');
  need('figView')
    .then(m => m.FigView.take(im, e))
    .catch(() => 0); // без WebGL остается картинка
}
document.addEventListener('pointerover', e => e.pointerType === 'mouse' && hit(e));
document.addEventListener('pointerdown', hit);
document.addEventListener('dragstart', e => e.target.tagName === 'IMG' && figKey(e.target.getAttribute('src')) && e.preventDefault());
