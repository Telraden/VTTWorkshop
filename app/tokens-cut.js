import { HTM, icon, imgX } from './util.js';
// Мастерская токенов: удаление фона у исходной картинки до того, как она попадет в рамку.
// Волшебная палочка (заливка от точки щелчка или по всей картинке по похожему цвету с допуском), ластик, кисть «вернуть», отмена шагов.
// Работа идет на копии картинки в холсте; исходные пиксели хранятся, чтобы «вернуть» мог восстановить стертое.
// VTT Workshop © Sardor Isakhodjaev
const MAX = 1600, // наибольшая сторона рабочей копии: заливка остается быстрой, качества хватает на токен 2048
  UNDO = 20; // шагов отмены: каждый — альфа-канал картинки до 1600×1600 (около 2,5 МБ)

// ---------- расчеты над пикселями (без интерфейса) ----------
// расстояние цветов в процентах: 0 — тот же цвет, 100 — черный против белого с разной прозрачностью
function dist(d, i, c) {
  const r = d[i] - c[0],
    g = d[i + 1] - c[1],
    b = d[i + 2] - c[2],
    a = d[i + 3] - c[3];
  return (Math.sqrt(r * r + g * g + b * b + a * a) / 510) * 100;
}
const colorAt = (d, w, x, y) => {
  const i = (y * w + x) * 4;
  return [d[i], d[i + 1], d[i + 2], d[i + 3]];
};
// заливка от точки: стираются соседние пиксели, похожие по цвету на исходный пиксель под щелчком
function wandFill(orig, cur, x, y, tol) {
  const { width: w, height: h } = orig,
    o = orig.data,
    c = colorAt(o, w, x, y),
    seen = new Uint8Array(w * h),
    stack = [];
  const visit = q => {
    if (seen[q]) return;
    seen[q] = 1;
    stack.push(q);
  };
  let n = 0;
  visit(y * w + x);
  while (stack.length) {
    const p = stack.pop();
    if (dist(o, p * 4, c) > tol) continue;
    cur.data[p * 4 + 3] = 0;
    n++;
    const px = p % w;
    if (px > 0) visit(p - 1);
    if (px < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  return n;
}
// по всей картинке: стирается каждый пиксель похожего цвета, даже не связанный с точкой щелчка
function wandAll(orig, cur, x, y, tol) {
  const o = orig.data,
    c = colorAt(o, orig.width, x, y);
  let n = 0;
  for (let i = 0; i < o.length; i += 4)
    if (dist(o, i, c) <= tol) {
      cur.data[i + 3] = 0;
      n++;
    }
  return n;
}
// кисть: ластик обнуляет прозрачность в круге, «вернуть» берет ее у исходной картинки
function brush(orig, cur, x, y, r, restore) {
  const { width: w, height: h } = orig;
  for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(h - 1, Math.ceil(y + r)); yy++)
    for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(w - 1, Math.ceil(x + r)); xx++) {
      if ((xx - x) ** 2 + (yy - y) ** 2 > r * r) continue;
      const i = (yy * w + xx) * 4 + 3;
      cur.data[i] = restore ? orig.data[i] : 0;
    }
}
// снимок и возврат только канала прозрачности: цвета у рабочей копии не меняются
function alphaOf(img) {
  const a = new Uint8Array(img.width * img.height);
  for (let p = 0; p < a.length; p++) a[p] = img.data[p * 4 + 3];
  return a;
}
function alphaSet(img, a) {
  for (let p = 0; p < a.length; p++) img.data[p * 4 + 3] = a[p];
}

// ---------- окно правки ----------
const Cut = (() => {
  let S = null, // { box, cv, g, orig, cur, undo, tool, tol, all, r, done, last }
    last = null; // последний результат: при повторном открытии той же картинки стертое можно вернуть
  const load = src =>
    new Promise((res, rej) => {
      const i = imgX();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = src;
    });
  // исходник в холст рабочего размера
  function toData(i) {
    const k = Math.min(1, MAX / Math.max(i.naturalWidth, i.naturalHeight)),
      c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(i.naturalWidth * k));
    c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(i, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  }
  // показать картинку сразу (разовые действия: палочка, отмена, «вернуть все»)
  const show = () => {
    if (!S) return;
    if (S.raf) (cancelAnimationFrame(S.raf), (S.raf = 0));
    S.g.putImageData(S.cur, 0, 0);
  };
  // движения кисти — не чаще раза в кадр: события идут чаще, а картинка до 1600×1600
  const showSoon = () => {
    if (!S || S.raf) return;
    const me = S;
    me.raf = requestAnimationFrame(() => {
      me.raf = 0;
      me.g.putImageData(me.cur, 0, 0);
    });
  };
  function step() {
    S.undo.push(alphaOf(S.cur));
    if (S.undo.length > UNDO) S.undo.shift();
    bar();
  }
  function undo() {
    const a = S.undo.pop();
    if (!a) return;
    alphaSet(S.cur, a);
    show();
    bar();
  }
  function resetAll() {
    step();
    alphaSet(S.cur, alphaOf(S.orig));
    show();
  }
  // точка холста в пикселях рабочей копии
  function at(e) {
    const r = S.cv.getBoundingClientRect();
    return [
      Math.max(0, Math.min(S.cur.width - 1, Math.floor(((e.clientX - r.left) / r.width) * S.cur.width))),
      Math.max(0, Math.min(S.cur.height - 1, Math.floor(((e.clientY - r.top) / r.height) * S.cur.height))),
    ];
  }
  // радиус кисти задан в точках экрана: на большой картинке кисть не становится крошечной
  const rPx = () => (S.r * S.cur.width) / Math.max(1, S.cv.getBoundingClientRect().width);
  function dab(x, y) {
    brush(S.orig, S.cur, x, y, rPx(), S.tool === 'restore');
  }
  // мазок от прошлой точки до новой: без пропусков при быстром движении мыши
  function stroke(x, y) {
    const [x0, y0] = S.prev,
      n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / Math.max(1, rPx() / 3)));
    for (let k = 1; k <= n; k++) dab(x0 + ((x - x0) * k) / n, y0 + ((y - y0) * k) / n);
    S.prev = [x, y];
    showSoon();
  }
  function down(e) {
    const [x, y] = at(e);
    step();
    if (S.tool === 'wand') {
      (S.all ? wandAll : wandFill)(S.orig, S.cur, x, y, S.tol);
      return show();
    }
    S.cv.setPointerCapture(e.pointerId);
    S.prev = [x, y];
    dab(x, y);
    show();
  }
  const TOOLS = [
    ['wand', 'Палочка', 'Щелкни по фону: уйдет все похожее по цвету рядом с точкой'],
    ['erase', 'Ластик', 'Стирай мышью то, что палочка не взяла'],
    ['restore', 'Вернуть', 'Веди по стертому, чтобы вернуть пиксели исходной картинки'],
  ];
  function bar() {
    const b = S.box.querySelector('.tkc-bar');
    if (!b) return;
    b.innerHTML = HTM`<div class="row gap">${TOOLS.map(
      ([k, n, tip]) => `<button type="button" class="pal-i${S.tool === k ? ' on' : ''}" data-tkc="${k}" title="${tip}">${n}</button>`
    ).join(
      ''
    )}<span class="sp"></span><button type="button" class="btn ghost sm" data-tkca="undo"${S.undo.length ? '' : ' disabled'} title="Отменить шаг (Ctrl+Z)">\
      ${icon('undo')}Отменить</button></div>
      <div class="tk-g">${
        S.tool === 'wand'
          ? HTM`<label class="f">Допуск: <b>${S.tol}</b><input type="range" min="0" max="100" value="${S.tol}" data-tkcv="tol"></label>\
            <label class="chk"><input type="checkbox" data-tkcv="all"${S.all ? ' checked' : ''}><span>По всей картинке</span></label>`
          : HTM`<label class="f">Кисть: <b>${S.r}</b><input type="range" min="2" max="120" value="${S.r}" data-tkcv="r"></label>`
      }</div>`;
  }
  function onInput(e) {
    const k = e.target.dataset.tkcv;
    if (!k) return;
    S[k] = k === 'all' ? e.target.checked : Number(e.target.value);
    const b = e.target.closest('label').querySelector('b');
    if (b) b.textContent = S[k];
  }
  function finish(ok) {
    const s = S;
    S = null;
    window.removeEventListener('keydown', onKey, true);
    s.box.innerHTML = '';
    s.box.hidden = true;
    if (!ok) return s.done(null);
    const c = document.createElement('canvas');
    c.width = s.cur.width;
    c.height = s.cur.height;
    c.getContext('2d').putImageData(s.cur, 0, 0);
    const out = c.toDataURL('image/png');
    last = { out, orig: s.orig, alpha: alphaOf(s.cur) };
    s.done(out);
  }
  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !S) return;
    if (b.dataset.tkc) {
      S.tool = b.dataset.tkc;
      return bar();
    }
    const a = b.dataset.tkca;
    if (a === 'undo') undo();
    if (a === 'reset') resetAll();
    if (a === 'done' || a === 'cancel') finish(a === 'done');
  }
  function onKey(e) {
    // ушли с экрана мастерской, не закрыв правку: перехват Ctrl+Z снимается
    // (вызывающий получает done(null), как при «Отмене»)
    if (S && !S.cv.isConnected) {
      window.removeEventListener('keydown', onKey, true);
      const s = S;
      S = null;
      if (s.done) s.done(null);
    }
    if (S && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return finish(false);
    }
    if (!S || !(e.ctrlKey || e.metaKey) || e.code !== 'KeyZ' || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    e.stopPropagation();
    undo();
  }
  // открыть правку в box; done(dataUrl | null) — по «Готово» или «Отмена»
  async function open(box, src, done) {
    if (S) finish(false);
    const fromLast = last && last.out === src;
    const orig = fromLast ? last.orig : toData(await load(src)),
      cur = new ImageData(new Uint8ClampedArray(orig.data), orig.width, orig.height);
    if (fromLast) alphaSet(cur, last.alpha);
    box.hidden = false;
    box.innerHTML = HTM`<div class="tkc-bar"></div><div class="tk-cv tkc-cv"><canvas width="${orig.width}" height="${orig.height}"></canvas></div>
      <p class="muted small">Шахматка — прозрачное место. Начни палочкой с допуском 15–30, остатки сотри ластиком.</p>
      <div class="row gap"><button type="button" class="btn ghost sm" data-tkca="reset">Вернуть все</button><span class="sp"></span>\
      <button type="button" class="btn ghost sm" data-tkca="cancel">Отмена</button><button type="button" class="btn sm" data-tkca="done">${icon('check')}Готово</button></div>`;
    const cv = box.querySelector('canvas');
    S = { box, cv, g: cv.getContext('2d'), orig, cur, undo: [], tool: 'wand', tol: 24, all: false, r: 18, done, prev: null };
    show();
    bar();
    cv.onpointerdown = down;
    cv.onpointermove = e => S && S.prev && S.tool !== 'wand' && stroke(...at(e));
    cv.onpointerup = () => S && (S.prev = null);
    box.onclick = onClick;
    box.oninput = onInput;
    box.onchange = onInput;
    window.addEventListener('keydown', onKey, true);
  }
  const active = () => !!S;
  return { open, active, close: () => S && finish(false) };
})();

export { Cut, wandFill, wandAll, brush };
