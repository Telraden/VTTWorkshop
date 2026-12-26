import { uid } from './util.js';
// Картограф: кисть ассетов (находка по 3D Canvas Advanced Tools, решение автора 26.12.2026, код свой): лес, кусты, камни и любые
// другие картинки россыпью. Веди мышью — предметы встают в круге кисти, не ближе друг к другу, чем велит густота; с Alt — убирает.
// Картинок в кисти может быть несколько. VTT Workshop © Sardor Isakhodjaev
function makeScatter(X) {
  const on = () => X.tool === 'asset' && !!X.opt.abrush,
    set = () => (X.opt.aset && X.opt.aset.length ? X.opt.aset : X.opt.asset ? [X.opt.asset] : []),
    num = (v, d) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d);
  // щелчок по картинке в списке при включенной кисти добавляет ее в кисть или убирает
  function pick(src) {
    const L = X.opt.abrush ? set() : [];
    X.opt.aset = !X.opt.abrush ? [] : L.includes(src) && L.length > 1 ? L.filter(p => p !== src) : [...new Set([...L, src])];
  }
  const has = src => (on() ? set().includes(src) : X.tool === 'asset' && X.opt.asset === src);
  function dab(p, erase) {
    const L = X.layer(),
      r = (X.opt.brush * X.M.cell) / 2,
      my = it => it.t === 'asset' && set().includes(it.src);
    if (erase) {
      L.items = L.items.filter(it => !(my(it) && Math.hypot(it.x - p[0], it.y - p[1]) <= r));
      return;
    }
    const S = set(),
      dens = Math.max(0.2, num(X.opt.adens, 0.8)),
      v = Math.max(0, Math.min(60, num(X.opt.svar, 20))) / 100,
      rr = num(X.opt.arot, 180),
      near = L.items.filter(it => my(it) && Math.hypot(it.x - p[0], it.y - p[1]) < r * 2 + 8 * X.M.cell),
      full = Math.min(80, Math.ceil(((r * 2) / (X.assetSize(S[0]) * 0.8)) ** 2 * dens) + 1);
    for (let i = 0; i < full * 3; i++) {
      const a = Math.random() * Math.PI * 2,
        d = Math.sqrt(Math.random()) * r,
        x = p[0] + Math.cos(a) * d,
        y = p[1] + Math.sin(a) * d,
        src = S[Math.floor(Math.random() * S.length)],
        size = Math.round(X.assetSize(src) * (1 - v + Math.random() * 2 * v));
      if (x < 0 || y < 0 || x > X.M.w || y > X.M.h) continue;
      if (near.some(it => Math.hypot(it.x - x, it.y - y) < ((it.size + size) / 2) * (0.75 / dens))) continue;
      const rot = Math.round((Math.random() * 2 - 1) * rr),
        it = { id: uid(), t: 'asset', src, x: Math.round(x), y: Math.round(y), size, ...X.assetAr(src), ...(rot ? { rot } : {}) };
      near.push(it);
      L.items.push(it);
    }
  }
  function start(p, erase) {
    if (!set().length || !X.canEdit()) return;
    X.snapshot();
    X.sel = null;
    X.drag = { scatter: true, dab: p, erase };
    dab(p, erase);
    X.paint();
  }
  function move(p) {
    const D = X.drag,
      gap = Math.max(4, X.opt.brush * X.M.cell * 0.3);
    if (Math.hypot(p[0] - D.dab[0], p[1] - D.dab[1]) < gap) return;
    D.dab = p;
    dab(p, D.erase);
    X.paint();
  }
  const range = (k, n, v, a, b, s) =>
    `<label class="f inl">${n}<input type="range" min="${a}" max="${b}" step="${s}" data-mmo="${k}" value="${v}"></label>`;
  const html = () =>
    `<label class="chk"><input type="checkbox" data-mmo="abrush"${X.opt.abrush ? ' checked' : ''}><span>Кистью</span></label>${
      X.opt.abrush
        ? `<label class="f inl">Ширина, кл.<input type="number" min="0.5" max="30" step="0.5" data-mmo="brush" value="${X.opt.brush}"></label>${range('adens', 'Густота', num(X.opt.adens, 0.8), 0.2, 1.6, 0.1)}${range('arot', 'Поворот', num(X.opt.arot, 180), 0, 180, 15)}${range('svar', 'Разброс размера', num(X.opt.svar, 20), 0, 60, 5)}`
        : ''
    }`;
  const hint = () => (X.opt.abrush ? 'Отметь справа одну или несколько картинок и веди мышью по карте. С Alt кисть убирает' : '');
  return { on, pick, has, start, move, html, hint };
}
export { makeScatter };
