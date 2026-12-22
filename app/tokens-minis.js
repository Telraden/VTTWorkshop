import { G$ } from './reg.js';
import { HTM, $, $$, esc, h, toast } from './util.js';
// Мастерская токенов: бумажные фигурки для печати. Лист A4, на нем полоски-фигурки:
// опорный клапан, оборот (перевернут), лицо, второй клапан. Сгиб по пунктиру, ширина фигурки — клетка поля.
// Печать идет тем же путем, что и лист персонажа: разметка в #print, класс body.printing, api.printPdf / api.printPaper.
// VTT Workshop © Sardor Isakhodjaev
const PAGE = { w: 210, h: 297, pad: 10, gap: 4 }, // мм
  CELLS = [
    ['25.4', '1 дюйм (25,4 мм)'],
    ['25', '25 мм'],
    ['38.1', 'Полтора дюйма (крупная)'],
  ],
  HEIGHTS = [
    ['1.5', 'Полторы клетки'],
    ['2', 'Две клетки'],
    ['1', 'Одна клетка'],
  ];

// ---------- раскладка и разметка (без состояния) ----------
// размеры одной фигурки и сколько их входит на лист
function layout(opt) {
  const cell = Number(opt.cell) || 25.4,
    face = cell * (Number(opt.tall) || 1.5),
    base = cell / 2, // два клапана по полклетки дают квадратное основание в клетку
    full = face * 2 + base * 2,
    iw = PAGE.w - PAGE.pad * 2,
    ih = PAGE.h - PAGE.pad * 2,
    cols = Math.max(1, Math.floor((iw + PAGE.gap) / (cell + PAGE.gap))),
    rows = Math.max(1, Math.floor((ih + PAGE.gap) / (full + PAGE.gap)));
  return { cell, face, base, full, cols, rows, per: cols * rows };
}
const mm = n => `${Math.round(n * 100) / 100}mm`;
function faceHTML(it, L, back) {
  return HTM`<div class="mn-face${back ? ' mn-back' : ''}" style="height:${mm(L.face)}"><img src="${esc(it.src)}" alt="">\
    ${it.name ? `<span>${esc(it.name)}</span>` : ''}</div>`;
}
function standeeHTML(it, L) {
  return HTM`<div class="mn-st" style="width:${mm(L.cell)}"><div class="mn-base" style="height:${mm(L.base)}"></div>${faceHTML(it, L, true)}${faceHTML(it, L, false)}\
    <div class="mn-base" style="height:${mm(L.base)}"></div></div>`;
}
// копии каждой фигурки подряд, затем раскладка по листам
function pagesHTML(items, opt) {
  const L = layout(opt),
    n = Math.max(1, Math.min(20, Number(opt.copies) || 1)),
    all = items.flatMap(it => Array(n).fill(it)),
    pages = [];
  for (let i = 0; i < all.length; i += L.per) pages.push(all.slice(i, i + L.per));
  return pages
    .map(
      P =>
        HTM`<section class="mn-pg" style="grid-template-columns:repeat(${L.cols}, ${mm(L.cell)});gap:${mm(PAGE.gap)}">${P.map(it =>
          standeeHTML(it, L)
        ).join('')}</section>`
    )
    .join('');
}
// печать на принтер или в PDF; картинки сначала догружаются, иначе на листе пустые места
async function print(items, opt, paper) {
  const pr = $('#print') || document.body.appendChild(h('<div id="print"></div>'));
  pr.morphHTML = pagesHTML(items, opt);
  pr.className = 'mn-print';
  await Promise.all($$('img', pr).map(i => (i.decode ? i.decode().catch(() => {}) : null)));
  const st = document.head.appendChild(h('<style id="pstyle">@page { size: A4; margin: 0; }</style>'));
  document.body.classList.add('printing');
  try {
    if (paper) await api.printPaper();
    else if (
      await api.printPdf({
        name: 'Бумажные фигурки',
        canvas: true,
        where: G$.SaveDirs ? G$.SaveDirs.where('token', { name: 'Бумажные фигурки' }) : null,
      })
    )
      toast('PDF сохранен');
  } finally {
    document.body.classList.remove('printing');
    pr.innerHTML = '';
    pr.className = '';
    st.remove();
  }
}

// ---------- блок выбора в мастерской ----------
// box — контейнер блока; libOf() отдает текущую библиотеку токенов
function makeMinis(box, libOf) {
  const opt = { cell: '25.4', tall: '1.5', copies: 1, pic: 'src' },
    on = new Set();
  let chars = null; // персонажи с портретами, грузятся при первом открытии блока
  // что можно напечатать: токены библиотеки (исходная картинка рецепта или готовый токен) и портреты
  function sources() {
    const L = libOf().map(t => ({
      id: 'l:' + t.id,
      name: t.name,
      src: opt.pic === 'src' && t.recipe && t.recipe.src ? t.recipe.src : t.png,
      thumb: t.png,
    }));
    return L.concat((chars || []).map(c => ({ id: 'c:' + c.id, name: c.name, src: c.portrait, thumb: c.portrait })));
  }
  const picked = () => sources().filter(s => on.has(s.id));
  const sel = (k, list) =>
    `<select data-mn="${k}">${list.map(([v, n]) => `<option value="${v}"${opt[k] === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  function render() {
    const S = sources(),
      L = layout(opt);
    box.morphHTML = HTM`<p class="muted small">Отметь токены и портреты для печати. Вырежи по краю, согни по пунктиру и вставь в подставку.</p>
      <div class="tk-g"><label class="f">Клетка${sel('cell', CELLS)}</label><label class="f">Высота фигурки${sel('tall', HEIGHTS)}</label>\
      <label class="f">Копий каждой<input type="number" min="1" max="20" data-mn="copies" value="${opt.copies}"></label>\
      <label class="f">Картинка${sel('pic', [
        ['src', 'Исходная'],
        ['png', 'Готовый токен'],
      ])}</label></div>
      <div class="mn-pick">${
        S.length
          ? S.map(
              s =>
                `<label class="mn-it${on.has(s.id) ? ' on' : ''}" data-tip="${esc(s.name)}"><input type="checkbox" data-mnid="${esc(s.id)}"${on.has(s.id) ? ' checked' : ''}><img src="${esc(s.thumb)}" alt=""><span>${esc(s.name || 'Без имени')}</span></label>`
            ).join('')
          : '<p class="muted">Нет картинок: добавь токены в библиотеку или портреты персонажам.</p>'
      }</div>
      <div class="row gap"><span class="muted small mn-n">Выбрано: ${on.size}. На лист входит ${L.per} (${L.cols} × ${L.rows}).</span><span class="sp"></span>\
      <button type="button" class="btn ghost sm" data-mna="all">Все</button><button type="button" class="btn ghost sm" data-mna="show">Показать лист</button>\
      <button type="button" class="btn ghost sm" data-mna="paper">Печать</button><button type="button" class="btn sm" data-mna="pdf">PDF</button></div>
      <div class="mn-pv"></div>`;
  }
  function preview() {
    const P = picked(),
      v = $('.mn-pv', box);
    v.morphHTML = P.length ? pagesHTML(P, opt) : '<p class="muted">Ничего не выбрано.</p>';
  }
  async function loadChars() {
    const L = await api.charList(),
      out = [];
    for (const c of L) {
      const C = await api.charLoad(c.id);
      if (C && C.portrait) out.push({ id: C.id, name: C.name, portrait: C.portrait });
    }
    chars = out;
  }
  box.onchange = e => {
    const t = e.target;
    if (t.dataset.mnid) {
      if (t.checked) on.add(t.dataset.mnid);
      else on.delete(t.dataset.mnid);
      t.closest('.mn-it').classList.toggle('on', t.checked);
      const n = $('.mn-n', box);
      if (n) n.textContent = n.textContent.replace(/Выбрано: \d+/, 'Выбрано: ' + on.size);
      return;
    }
    if (t.dataset.mn) {
      opt[t.dataset.mn] = t.dataset.mn === 'copies' ? Math.max(1, Math.min(20, Number(t.value) || 1)) : t.value;
      render();
    }
  };
  box.onclick = async e => {
    const b = e.target.closest('[data-mna]');
    if (!b) return;
    const a = b.dataset.mna;
    if (a === 'all') {
      sources().forEach(s => on.add(s.id));
      return render();
    }
    if (a === 'show') return preview();
    if (!on.size) return toast('Отметь, какие фигурки печатать', 'bad');
    await print(picked(), opt, a === 'paper');
  };
  return {
    // блок открыт: подгрузить персонажей (один раз) и нарисовать
    async show() {
      if (!chars) await loadChars();
      render();
    },
    refresh: () => chars && render(),
  };
}

export { makeMinis, layout as minisLayout }; // minisLayout — для проверки tkx1
