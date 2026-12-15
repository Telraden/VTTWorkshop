// Свои значки вида листа «Инвентарь» (sheet-gurps-inv.js; решение автора 14.12.2026 «нормальные иконки всему»): слоты (шлем, амулет,
// нагрудник, плащ, наручи, перчатки, поножи, сапоги, кольцо, меч, щит, лук, колчан, пояс, сумка), фильтры сетки и кнопки окон
// персонажа (токен, лавка, профессии, книга заклинаний). Нарисованы здесь, в стиле значков приложения (index.html): сетка 24,
// линия 1,7, скругленные концы, заливка акцентом --icon-accent. Цвет — currentColor, то есть цвет вида оформления и темы.
// Набор добавляется в страницу один раз скрытым <svg>; вызов — icon('wv-<имя>') из util.js. index.html не меняется.
// VTT Workshop © Sardor Isakhodjaev
const A = 'style="fill: var(--icon-accent, currentColor); fill-opacity: var(--icon-accent-opacity, 0.35)" stroke="none"';
const ICONS = {
  // голова — шлем с наносником
  head: `<path d="M5 15a7 7 0 0114 0v3h-4.5v-3.5h-5V18H5z" ${A}/><path d="M5 15a7 7 0 0114 0v3h-4.5v-3.5h-5V18H5z"/><path d="M12 8v6.5M9 11h6"/>`,
  // шея — цепочка с подвеской
  neck: `<path d="M12 13.5l2.6 3.2L12 20l-2.6-3.3z" ${A}/><path d="M5.5 4c0 4.6 2.8 8 6.5 9.5 3.7-1.5 6.5-4.9 6.5-9.5"/><path d="M12 13.5l2.6 3.2L12 20l-2.6-3.3z"/>`,
  // тело — нагрудник
  body: `<path d="M8 4l4 2 4-2 3.5 3-1.5 4.5V19l-6 2-6-2v-7.5L4.5 7z" ${A}/><path d="M8 4l4 2 4-2 3.5 3-1.5 4.5V19l-6 2-6-2v-7.5L4.5 7z"/><path d="M12 6v15M6 11.5h12"/>`,
  // плащ — с застежкой
  cloak: `<path d="M9 4h6l1.2 3C18 11.5 19 16 19 21H5c0-5 1-9.5 2.8-14z" ${A}/><path d="M9 4h6l1.2 3C18 11.5 19 16 19 21H5c0-5 1-9.5 2.8-14z"/><circle cx="12" cy="6.5" r="1.4"/><path d="M10 10l-1.5 11M14 10l1.5 11"/>`,
  // руки — наруч с ремнями
  arms: `<path d="M7 3.5h10L15.5 20h-7z" ${A}/><path d="M7 3.5h10L15.5 20h-7z"/><path d="M7.6 9h8.8M8.1 14.5h7.8"/>`,
  // кисти — латная перчатка
  hands: `<path d="M8 21v-5.5L5.4 11.6a1.4 1.4 0 012.2-1.7L9 11.5V5a1.3 1.3 0 012.6 0v5V4a1.3 1.3 0 012.6 0v6V5.2a1.3 1.3 0 012.6 0V14a7 7 0 01-1.8 4.6V21z" ${A}/><path d="M8 21v-5.5L5.4 11.6a1.4 1.4 0 012.2-1.7L9 11.5V5a1.3 1.3 0 012.6 0v5V4a1.3 1.3 0 012.6 0v6V5.2a1.3 1.3 0 012.6 0V14a7 7 0 01-1.8 4.6V21z"/><path d="M8 18.5h8"/>`,
  // ноги — поножи с наколенником
  legs: `<path d="M8 3h8v8l-1.2 10H9.2L8 11z" ${A}/><path d="M8 3h8v8l-1.2 10H9.2L8 11z"/><path d="M8 7.5h8"/><circle cx="12" cy="11" r="1.6"/>`,
  // ступни — сапог
  feet: `<path d="M8 3h6v10.5l4.5 2.6a2 2 0 011 1.8V20H6v-4.5l2-1.5z" ${A}/><path d="M8 3h6v10.5l4.5 2.6a2 2 0 011 1.8V20H6v-4.5l2-1.5z"/><path d="M6 17.5h13.5M8 7h6"/>`,
  // кольцо с камнем
  ring: `<path d="M9.5 3.5h5L16 6l-4 3.5L8 6z" ${A}/><circle cx="12" cy="15" r="5.5"/><path d="M9.5 3.5h5L16 6l-4 3.5L8 6z"/>`,
  // правая рука — меч
  sword: `<path d="M19.5 3.5l1 .1-.1 1L10.3 15l-1.3-1.3z" ${A}/><path d="M20.5 3.5L9.7 14.3 9 13.6 19.8 2.8zM20.5 3.5L21 3"/><path d="M19.6 3.6L9 14.2"/><path d="M6 12l6 6M8.5 15.5L4 20"/>`,
  // левая рука — щит
  shield: `<path d="M12 3l7 3v5.5c0 4.6-3 7.8-7 9.5-4-1.7-7-4.9-7-9.5V6z" ${A}/><path d="M12 3l7 3v5.5c0 4.6-3 7.8-7 9.5-4-1.7-7-4.9-7-9.5V6z"/><path d="M12 3v18M5 11h14"/>`,
  // дальнобойное — лук со стрелой
  bow: `<path d="M7 3c6.5 3 6.5 15 0 18" ${A}/><path d="M7 3c6.5 3 6.5 15 0 18"/><path d="M7 3v18"/><path d="M3.5 12H20M17 9l3 3-3 3"/>`,
  // боеприпасы — колчан со стрелами
  quiver: `<path d="M7.5 9h9l-1.3 12H8.8z" ${A}/><path d="M7.5 9h9l-1.3 12H8.8z"/><path d="M10 9V3.5M14 9V3.5M8.8 5l1.2-1.6L11.2 5M12.8 5L14 3.4 15.2 5M8 14h8"/>`,
  // пояс — ремень с пряжкой и подсумком
  belt: `<path d="M15.5 14h4v4.5h-4z" ${A}/><path d="M3 9.5h18v4H3z"/><path d="M9.5 8.5h5v6h-5zM12 11.5h2.5"/><path d="M15.5 13.5v5h4v-5"/>`,
  // сумки — заплечный мешок
  bag: `<path d="M5 10h14l-1.2 10.5H6.2z" ${A}/><path d="M5 10h14l-1.2 10.5H6.2z"/><path d="M5 10c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5"/><path d="M10 4.8V3h4v1.8M12 10v3"/>`,
  // фильтр «Все» — сетка
  all: `<path d="M13 13h7v7h-7z" ${A}/><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>`,
  // расходники — флакон
  potion: `<path d="M6.5 14h11a5.5 5.5 0 01-11 0z" ${A}/><path d="M9.5 3h5M10.5 3v4.5a6 6 0 103 0V3"/><path d="M6.5 14h11"/>`,
  // материалы — слитки
  mat: `<path d="M3.5 19l2.5-6h12l2.5 6z" ${A}/><path d="M3.5 19l2.5-6h12l2.5 6z"/><path d="M7.5 13l2-4.5h5l2 4.5M12 13v6"/>`,
  // прочее — ящик
  misc: `<path d="M4 8l8 4 8-4v9l-8 4-8-4z" ${A}/><path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9M8 6l8 4"/>`,
  // токен — жетон с силуэтом
  token: `<circle cx="12" cy="12" r="9" ${A}/><circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="2.8"/><path d="M6.8 18.2a5.8 5.8 0 0110.4 0"/>`,
  // лавка — монеты стопкой
  shop: `<ellipse cx="12" cy="6.5" rx="6.5" ry="2.5" ${A}/><ellipse cx="12" cy="6.5" rx="6.5" ry="2.5"/><path d="M5.5 6.5v4c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-4M5.5 10.5v4c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-4M5.5 14.5v3c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-3"/>`,
  // профессии — молот
  craft: `<path d="M13 3.5l7.5 7.5-3 3L10 6.5z" ${A}/><path d="M13 3.5l7.5 7.5-3 3L10 6.5z"/><path d="M11.8 10.2L3.5 18.5l2 2 8.3-8.3"/>`,
  // книга заклинаний — книга со звездой
  book: `<path d="M5 5a2 2 0 012-2h12v14H7a2 2 0 00-2 2z" ${A}/><path d="M5 19V5a2 2 0 012-2h12v18H7a2 2 0 01-2-2 2 2 0 012-2h12"/><path d="M12 6.2l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z"/>`,
  // сломанная вещь — трещина
  crack: `<path d="M13 2.5l-3 6 4 3-4.5 5 1.5 5"/><path d="M10 8.5L6 10M14 11.5l4-1.5M9.5 16.5L6 18"/>`,
  // обвес — прицел
  scope: `<circle cx="12" cy="12" r="6.5" ${A}/><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>`,
};
const SVG_ATTR = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
function mount() {
  if (typeof document === 'undefined' || document.getElementById('wv-icons')) return;
  const box = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  box.id = 'wv-icons';
  box.setAttribute('aria-hidden', 'true');
  box.style.display = 'none';
  box.innerHTML = Object.entries(ICONS)
    .map(([k, v]) => `<symbol id="i-wv-${k}" ${SVG_ATTR}>${v}</symbol>`)
    .join('');
  (document.body || document.documentElement).appendChild(box);
}
if (typeof document !== 'undefined') {
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
}
const WV_ICONS = Object.keys(ICONS);
export { WV_ICONS, mount as wvIconsMount };
