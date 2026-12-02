// Прокрутка не прыгает вверх: щелчок по кнопке в прокручиваемой панели (оформление листа, справочник, окна) перерисовывает панель
// заново, и новая прокручиваемая область начинается сверху. Перед щелчком запоминается прокрутка всех прокручиваемых предков,
// после — для заменившейся области с похожим содержимым возвращается прежнее место.
// VTT Workshop © Sardor Isakhodjaev
const keyOf = el => {
  const c = String(el.className || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .join('.');
  return el.id ? '#' + el.id : el.tagName.toLowerCase() + (c ? '.' + c : '');
};
const scrolls = el => {
  const out = [];
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    if (n.scrollTop > 0 && n.scrollHeight > n.clientHeight + 4) {
      const y = getComputedStyle(n).overflowY;
      if (y === 'auto' || y === 'scroll') out.push({ node: n, key: keyOf(n), top: n.scrollTop, h: n.scrollHeight, idx: indexOf(n) });
    }
  }
  return out;
};
const sel = key => {
  try {
    return [...document.querySelectorAll(key.replace(/\.{2,}/g, '.').replace(/[^\w#.\-а-яА-Я]/g, ''))];
  } catch (e) {
    return [];
  }
};
function indexOf(n) {
  const L = sel(keyOf(n));
  return Math.max(0, L.indexOf(n));
}
document.addEventListener(
  'click',
  e => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('button, [data-sdbg], [role="tab"], label, input')) return;
    const saved = scrolls(t);
    if (!saved.length) return;
    const restore = () => {
      for (const s of saved) {
        if (s.node.isConnected) continue; // область осталась на месте — браузер сам хранит ее прокрутку
        const n = sel(s.key)[s.idx] || sel(s.key)[0];
        if (n && n !== s.node && n.scrollTop < s.top - 4 && n.scrollHeight >= s.h * 0.7) n.scrollTop = s.top;
      }
    };
    // перерисовка бывает сразу, после ожидания записи или в следующем кадре
    queueMicrotask(restore);
    requestAnimationFrame(restore);
    setTimeout(restore, 60);
    setTimeout(restore, 250);
  },
  true
);
