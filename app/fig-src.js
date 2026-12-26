// Фигурка вместо портрета (по мотивам 3D Portraits, решение автора 26.12.2026): отметка — token.pm у персонажа, t.pm у
// статиста. Картинка фигурки — assets/models/fig-<ключ>.webp; любую такую картинку крупнее значка fig-pic.js дает повернуть.
// VTT Workshop © Sardor Isakhodjaev
const RX = /(?:^|\/)assets\/models\/fig-([a-z]+)\.webp$/;
const figUrl = k => (/^[a-z]+$/.test(k || '') ? `assets/models/fig-${k}.webp` : '');
// o — персонаж или токен статиста: адрес картинки или ''
function figSrc(o) {
  const t = o && (o.token && typeof o.token === 'object' ? o.token : o);
  return t && t.pm ? figUrl(t.fig) : '';
}
const figKey = src => (RX.exec(src || '') || [])[1] || '';
export { figSrc, figUrl, figKey };
