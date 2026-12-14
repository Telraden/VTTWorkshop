// Сетка карточек (экран ведущего и другие панели из карточек): карточку можно перетащить за заголовок на новое место
// и потянуть за правый нижний угол — ширина меняется по столбцам сетки, высота в пикселях. Двойной щелчок по уголку —
// размер по умолчанию. С клавиатуры: уголок в фокусе, стрелки меняют размер (Shift — крупнее шаг); Alt+стрелки на
// заголовке переставляют карточку. На узком экране (один столбец) ширина не меняется, только высота.
// Разметка: сетка — любой элемент с CSS grid; карточка — [data-cgid] (ширина — style grid-column: span N, высота —
// style height), заголовок — [data-cgh], уголок — .cg-rs (рисует cg.handle()). Данные о месте и размере хранит
// вызывающий: колбэки onMove(id, beforeId) и onSize(id, { w, h }) после отпускания.
// Плавающие окна (перетаскивание окна по экрану) — отдельный общий механизм, этот модуль только для карточек в сетке.
// VTT Workshop © Sardor Isakhodjaev
const MIN_H = 90;
const colsOf = grid => {
  const t = getComputedStyle(grid).gridTemplateColumns;
  return t && t !== 'none' ? t.split(' ').filter(Boolean).length : 1;
};
const colW = grid => {
  const n = colsOf(grid),
    gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
  return { n, w: (grid.clientWidth - gap * (n - 1)) / n, gap };
};
const handle = (label = 'Размер карточки') =>
  `<button type="button" class="cg-rs" tabindex="0" data-tip="${label}: потяни; двойной щелчок — как было" aria-label="${label}. Стрелки меняют размер"></button>`;

function bind(grid, o = {}) {
  let drag = null;
  const cards = () => [...grid.querySelectorAll(':scope > [data-cgid]')];
  const sizeOf = card => ({
    w: Number(card.dataset.cgw) || 1,
    h: card.style.height ? Math.round(parseFloat(card.style.height)) : 0,
  });
  const apply = (card, s) => {
    const { n } = colW(grid);
    card.dataset.cgw = String(s.w || 1);
    card.style.gridColumn = n > 1 && s.w > 1 ? `span ${Math.min(s.w, n)}` : '';
    card.style.height = s.h ? s.h + 'px' : '';
  };
  // ---- размер ----
  function resizeStart(e, rs) {
    const card = rs.closest('[data-cgid]'),
      r = card.getBoundingClientRect();
    drag = { k: 'rs', card, x: e.clientX, y: e.clientY, w0: r.width, h0: r.height, s: sizeOf(card) };
    rs.setPointerCapture(e.pointerId);
    card.classList.add('cg-on');
    e.preventDefault();
  }
  function resizeMove(e) {
    const { n, w, gap } = colW(grid),
      d = drag,
      nw = Math.max(1, Math.min(n, Math.round((d.w0 + e.clientX - d.x + gap) / (w + gap)))),
      nh = Math.max(MIN_H, Math.round(d.h0 + e.clientY - d.y));
    d.s = { w: n > 1 ? nw : d.s.w, h: nh };
    apply(d.card, d.s);
  }
  // ---- перестановка ----
  function moveStart(e, hd) {
    if (e.button !== 0 || e.target.closest('button, input, select, textarea, a, [contenteditable="true"]')) return;
    const card = hd.closest('[data-cgid]');
    drag = { k: 'mv', card, x: e.clientX, y: e.clientY, on: false, before: undefined };
    hd.setPointerCapture(e.pointerId);
  }
  function moveMove(e) {
    const d = drag;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.on = true;
      d.card.classList.add('cg-mv');
      grid.classList.add('cg-drag');
    }
    // над какой карточкой: левая половина — перед ней, правая — после
    const L = cards().filter(c => c !== d.card);
    let before = null,
      hit = null;
    for (const c of L) {
      const r = c.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        hit = c;
        before = e.clientX < r.left + r.width / 2 ? c : L[L.indexOf(c) + 1] || null;
        break;
      }
    }
    L.forEach(c => c.classList.remove('cg-to', 'cg-to-end'));
    if (!hit) {
      // ниже всех — в конец
      const last = L[L.length - 1];
      if (last && e.clientY > last.getBoundingClientRect().bottom) {
        before = null;
        last.classList.add('cg-to-end');
        d.before = null;
      }
      return;
    }
    if (before) before.classList.add('cg-to');
    else hit.classList.add('cg-to-end');
    d.before = before;
  }
  function end() {
    const d = drag;
    drag = null;
    if (!d) return;
    cards().forEach(c => c.classList.remove('cg-to', 'cg-to-end', 'cg-mv', 'cg-on'));
    grid.classList.remove('cg-drag');
    if (d.k === 'rs') return o.onSize && o.onSize(d.card.dataset.cgid, d.s);
    if (d.k === 'mv' && d.on && d.before !== undefined && d.before !== d.card) {
      if (d.before) grid.insertBefore(d.card, d.before);
      else grid.appendChild(d.card);
      if (o.onMove) o.onMove(d.card.dataset.cgid, d.before ? d.before.dataset.cgid : null);
    }
  }
  grid.addEventListener('pointerdown', e => {
    const rs = e.target.closest('.cg-rs');
    if (rs && grid.contains(rs)) return resizeStart(e, rs);
    const hd = e.target.closest('[data-cgh]');
    if (hd && grid.contains(hd)) moveStart(e, hd);
  });
  grid.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.k === 'rs') resizeMove(e);
    else moveMove(e);
  });
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
  grid.addEventListener('lostpointercapture', end);
  grid.addEventListener('dblclick', e => {
    const rs = e.target.closest('.cg-rs');
    if (!rs) return;
    const card = rs.closest('[data-cgid]');
    apply(card, { w: 1, h: 0 });
    if (o.onSize) o.onSize(card.dataset.cgid, { w: 1, h: 0 });
  });
  grid.addEventListener('keydown', e => {
    const rs = e.target.closest && e.target.closest('.cg-rs');
    if (rs && /^Arrow/.test(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const card = rs.closest('[data-cgid]'),
        { n } = colW(grid),
        s = sizeOf(card),
        h = s.h || Math.round(card.getBoundingClientRect().height),
        st = e.shiftKey ? 80 : 20;
      if (e.key === 'ArrowDown') s.h = h + st;
      if (e.key === 'ArrowUp') s.h = Math.max(MIN_H, h - st);
      if (e.key === 'ArrowRight' && n > 1) s.w = Math.min(n, s.w + 1);
      if (e.key === 'ArrowLeft' && n > 1) s.w = Math.max(1, s.w - 1);
      apply(card, s);
      if (o.onSize) o.onSize(card.dataset.cgid, s);
      return;
    }
    const hd = e.target.closest && e.target.closest('[data-cgh]');
    if (hd && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const card = hd.closest('[data-cgid]'),
        L = cards(),
        i = L.indexOf(card),
        j = i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= L.length) return;
      const before = j < i ? L[j] : L[j + 1] || null;
      if (before) grid.insertBefore(card, before);
      else grid.appendChild(card);
      if (o.onMove) o.onMove(card.dataset.cgid, before ? before.dataset.cgid : null);
      (e.target.closest('button, [tabindex]') || hd).focus();
    }
  });
  return { apply, cols: () => colsOf(grid) };
}

const CardGrid = { bind, handle, MIN_H };
export { CardGrid };
