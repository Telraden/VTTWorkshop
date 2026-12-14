import { G$ } from './reg.js';
import { HTM, esc, toast, askText, Parts } from './util.js';
import { Secrets } from './lore-secrets.js';
// Общий редактор текста (0.046): страницы лора, окно записи, итоги сессии, заметки экрана ведущего, журнал игрока,
// записки партии. Редактор — обычный блок contenteditable с классом rx; данные остаются HTML.
// Возможности (атрибут data-rx у редактора, через пробел): sec — секреты (lore-secrets.js), img — картинки,
// link — ссылки [[ ]], at — упоминания «@» (персонаж, сцена стола, страница книги data-rx-book).
// Всегда: меню «/» в пустой строке, Markdown при наборе («# », «- », «1. », «[] », «> », «--- »), чек-лист,
// нумерованный список, таблица (Tab по ячейкам, строки и столбцы кнопками у края и правой кнопкой, ширина столбца
// перетаскиванием, строка заголовка), сворачиваемый блок, выноска, разделитель.
// Разметка: чек-лист — <ul class="rx-chk"><li data-chk="0|1">; таблица — <table class="rx-tbl"> (<thead> — строка
// заголовка, <colgroup> — ширины); блок — <details class="rx-tog"><summary>; выноска — <div class="rx-call">;
// упоминание — <span class="rx-at" contenteditable="false" data-at="c:<id> | s:<id> | p:<книга>/<страница>">.
// Любая правка редактора кончается событием input на нем: хозяин сохраняет текст так же, как при наборе.
// Галочка вне правки (страница в режиме чтения) шлет событие rx-check { i — номер галочки среди li[data-chk], on }.
// VTT Workshop © Sardor Isakhodjaev

// стили редактора — свой файл; подключается здесь, чтобы модуль был самодостаточным
if (typeof document !== 'undefined' && !document.querySelector('link[data-rx-css]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'css/rich-edit.css';
  l.dataset.rxCss = '1';
  document.head.appendChild(l);
}

const ED = '.rx[contenteditable="true"]';
const edOf = n => {
  const e = n && (n.nodeType === 1 ? n : n.parentElement);
  return e && e.closest ? e.closest(ED) : null;
};
const feat = (ed, k) => (ed.dataset.rx || '').split(/[\s,]+/).includes(k);
const changed = ed => ed && ed.dispatchEvent(new Event('input', { bubbles: true }));
const rng = () => {
  const s = getSelection();
  return s.rangeCount ? s.getRangeAt(0) : null;
};
const BLK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|TD|TH|SUMMARY|PRE)$/;
const blockOf = (ed, n) => {
  let x = n && (n.nodeType === 1 ? n : n.parentElement);
  while (x && x !== ed) {
    if (BLK.test(x.tagName) && !x.classList.contains('rx-call') && !x.classList.contains('rx-tg-b') && !x.dataset.secret) return x;
    x = x.parentElement;
  }
  return null;
};
const textBefore = (blk, r) => {
  const x = document.createRange();
  x.selectNodeContents(blk);
  try {
    x.setEnd(r.startContainer, r.startOffset);
  } catch {
    return '';
  }
  return x.toString();
};
// убрать набранное от начала блока до курсора (префикс Markdown или «/запрос»)
const cutBefore = (blk, r, n) => {
  const x = document.createRange();
  x.selectNodeContents(blk);
  x.setEnd(r.startContainer, r.startOffset);
  if (n != null) {
    // только последние n знаков (упоминание «@запрос» в середине строки)
    const t = x.toString();
    let left = t.length - n;
    const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const tn = w.currentNode,
        L = tn.nodeValue.length;
      if (left <= L) {
        x.setStart(tn, left);
        break;
      }
      left -= L;
    }
  }
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(x);
  document.execCommand('delete');
};
const caretIn = (el, end = true) => {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(!end);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
};

// ---------- таблицы ----------
const cellOf = n => {
  const e = n && (n.nodeType === 1 ? n : n.parentElement),
    c = e && e.closest && e.closest('td,th');
  return c && edOf(c) && c.closest('table.rx-tbl') ? c : null;
};
const tableHTML = (r = 3, c = 3) =>
  `<table class="rx-tbl"><thead><tr>${'<th><br></th>'.repeat(c)}</tr></thead><tbody>${`<tr>${'<td><br></td>'.repeat(c)}</tr>`.repeat(Math.max(1, r - 1))}</tbody></table><p><br></p>`;
const rowsOf = t => [...t.rows];
const mkCell = (row, tag) => {
  const c = document.createElement(tag || (row.parentElement.tagName === 'THEAD' ? 'th' : 'td'));
  c.innerHTML = '<br>';
  return c;
};
const T = {
  addRow(cell, after = true) {
    const t = cell.closest('table'),
      tr = cell.parentElement,
      n = tr.cells.length,
      nr = document.createElement('tr');
    for (let i = 0; i < n; i++) nr.appendChild(mkCell(tr, 'td'));
    if (tr.parentElement.tagName === 'THEAD') {
      let tb = t.tBodies[0];
      if (!tb) tb = t.appendChild(document.createElement('tbody'));
      tb.insertBefore(nr, tb.firstChild);
    } else tr.parentElement.insertBefore(nr, after ? tr.nextSibling : tr);
    return nr;
  },
  addCol(cell, after = true) {
    const t = cell.closest('table'),
      i = cell.cellIndex + (after ? 1 : 0);
    rowsOf(t).forEach(tr => tr.insertBefore(mkCell(tr), tr.cells[i] || null));
    const cg = t.querySelector('colgroup');
    if (cg) {
      const col = document.createElement('col');
      col.style.width = '120px';
      cg.insertBefore(col, cg.children[i] || null);
      T.fixW(t);
    }
  },
  delRow(cell) {
    const t = cell.closest('table'),
      tr = cell.parentElement;
    if (rowsOf(t).length <= 1) return T.delTable(cell);
    const i = cell.cellIndex,
      R = rowsOf(t),
      j = R.indexOf(tr),
      nx = R[j + 1] || R[j - 1];
    tr.remove();
    if (t.tHead && !t.tHead.rows.length) t.tHead.remove();
    return nx && nx.cells[Math.min(i, nx.cells.length - 1)];
  },
  delCol(cell) {
    const t = cell.closest('table'),
      i = cell.cellIndex,
      tr = cell.parentElement;
    if (tr.cells.length <= 1) return T.delTable(cell);
    rowsOf(t).forEach(r => r.cells[i] && r.cells[i].remove());
    const cg = t.querySelector('colgroup');
    if (cg && cg.children[i]) cg.children[i].remove();
    T.fixW(t);
    return tr.cells[Math.min(i, tr.cells.length - 1)];
  },
  head(cell) {
    const t = cell.closest('table');
    const swap = (row, tag) => {
      [...row.cells].forEach(c => {
        const n = document.createElement(tag);
        n.innerHTML = c.innerHTML;
        for (const a of c.attributes) n.setAttribute(a.name, a.value);
        c.replaceWith(n);
      });
    };
    if (t.tHead && t.tHead.rows.length) {
      const tb = t.tBodies[0] || t.appendChild(document.createElement('tbody'));
      [...t.tHead.rows].reverse().forEach(r => {
        swap(r, 'td');
        tb.insertBefore(r, tb.firstChild);
      });
      t.tHead.remove();
    } else {
      const r = rowsOf(t)[0];
      if (!r) return;
      const th = t.createTHead();
      swap(r, 'th');
      th.appendChild(r);
    }
  },
  delTable(cell) {
    const t = cell.closest('table'),
      p = document.createElement('p');
    p.innerHTML = '<br>';
    t.replaceWith(p);
    return p;
  },
  // ширина таблицы по столбцам: сумма ширин colgroup
  fixW(t) {
    const cg = t.querySelector('colgroup');
    if (!cg) return;
    const w = [...cg.children].reduce((s, c) => s + (parseFloat(c.style.width) || 120), 0);
    t.style.width = w + 'px';
    t.style.tableLayout = 'fixed';
  },
  // ширины столбцов заводятся при первом перетаскивании: по нынешнему виду
  ensureCols(t) {
    let cg = t.querySelector('colgroup');
    const first = rowsOf(t)[0];
    if (!first) return null;
    if (!cg || cg.children.length !== first.cells.length) {
      if (cg) cg.remove();
      cg = document.createElement('colgroup');
      [...first.cells].forEach(c => {
        const col = document.createElement('col');
        col.style.width = Math.max(40, Math.round(c.getBoundingClientRect().width)) + 'px';
        cg.appendChild(col);
      });
      t.insertBefore(cg, t.firstChild);
    }
    return cg;
  },
};
// кнопки «+» у края таблицы под курсором: справа — столбец, снизу — строка
let tadd = null,
  tcur = null;
function tableUi() {
  const r = rng(),
    c = r && document.activeElement && edOf(document.activeElement) ? cellOf(r.startContainer) : null;
  tcur = c;
  if (!c) {
    if (tadd) tadd.hidden = true;
    return;
  }
  if (!tadd) {
    tadd = document.createElement('div');
    tadd.className = 'rx-tadd';
    tadd.innerHTML = `<button type="button" class="rx-ta-c" data-rxt="col" data-tip="Добавить столбец справа" aria-label="Добавить столбец справа">+</button><button type="button" class="rx-ta-r" data-rxt="row" data-tip="Добавить строку ниже" aria-label="Добавить строку ниже">+</button>`;
    tadd.addEventListener('mousedown', e => e.preventDefault());
    tadd.addEventListener('click', e => {
      const b = e.target.closest('[data-rxt]');
      if (!b || !tcur) return;
      const ed = edOf(tcur);
      tableCmd(ed, tcur, b.dataset.rxt === 'col' ? 'colR' : 'rowB');
    });
    document.body.appendChild(tadd);
  }
  const t = c.closest('table').getBoundingClientRect(),
    tr = c.parentElement.getBoundingClientRect(),
    td = c.getBoundingClientRect();
  tadd.hidden = false;
  const bc = tadd.firstChild,
    br = tadd.lastChild;
  bc.style.cssText = `left:${Math.round(t.right + 3)}px;top:${Math.round(tr.top)}px;height:${Math.round(tr.height)}px`;
  br.style.cssText = `left:${Math.round(td.left)}px;top:${Math.round(t.bottom + 3)}px;width:${Math.round(td.width)}px`;
}
function tableCmd(ed, cell, k) {
  let go = null;
  if (k === 'rowB' || k === 'rowA') go = T.addRow(cell, k === 'rowB').cells[cell.cellIndex];
  if (k === 'colR' || k === 'colL') {
    T.addCol(cell, k === 'colR');
    go = cell.parentElement.cells[cell.cellIndex + (k === 'colR' ? 1 : -1)];
  }
  if (k === 'rowX') go = T.delRow(cell);
  if (k === 'colX') go = T.delCol(cell);
  if (k === 'head') {
    const ri = cell.parentElement.rowIndex,
      ci = cell.cellIndex,
      t = cell.closest('table');
    T.head(cell);
    go = t.rows[ri] && t.rows[ri].cells[ci];
  }
  if (k === 'tblX') go = T.delTable(cell);
  ed.focus();
  if (go && go.isConnected) caretIn(go);
  changed(ed);
  tableUi();
}

// ---------- всплывающее меню (меню «/», упоминания «@», правая кнопка в таблице) ----------
let menu = null;
const hideMenu = () => {
  if (menu) menu.el.remove();
  menu = null;
};
function showMenu(items, at, pick, kind) {
  hideMenu();
  if (!items.length) return;
  const el = document.createElement('div');
  el.className = 'rx-menu';
  el.setAttribute('role', 'listbox');
  el.dataset.kind = kind;
  el.innerHTML = items
    .map(
      (x, i) =>
        HTM`<button type="button" role="option" class="rx-mi${i ? '' : ' on'}" data-i="${i}" aria-selected="${!i}"><b>${esc(x.n)}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</button>`
    )
    .join('');
  document.body.appendChild(el);
  const W = el.offsetWidth,
    H = el.offsetHeight;
  el.style.left = Math.max(6, Math.min(innerWidth - W - 6, at.left)) + 'px';
  el.style.top = (at.bottom + H + 8 > innerHeight ? Math.max(6, at.top - H - 4) : at.bottom + 4) + 'px';
  el.addEventListener('mousedown', e => e.preventDefault());
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-i]');
    if (b) choose(Number(b.dataset.i));
  });
  menu = { el, items, i: 0, pick, kind };
}
const choose = i => {
  if (!menu) return;
  const m = menu;
  hideMenu();
  m.pick(m.items[i]);
};
const moveMenu = d => {
  if (!menu) return;
  const B = [...menu.el.children];
  menu.i = (menu.i + d + B.length) % B.length;
  B.forEach((b, k) => {
    b.classList.toggle('on', k === menu.i);
    b.setAttribute('aria-selected', String(k === menu.i));
  });
  B[menu.i].scrollIntoView({ block: 'nearest' });
};
const caretRect = (r, blk) => {
  const x = r.getClientRects()[0];
  return x && (x.width || x.height) ? x : blk.getBoundingClientRect();
};

// ---------- команды ----------
// блоки меню «/»: ключ, название, пояснение, слова для поиска, нужна ли возможность редактора
const BLOCKS = [
  ['p', 'Текст', 'обычный абзац', 'текст абзац'],
  ['h1', 'Заголовок 1', 'крупный заголовок', 'заголовок h1 #'],
  ['h2', 'Заголовок 2', 'средний заголовок', 'заголовок h2 ##'],
  ['h3', 'Заголовок 3', 'малый заголовок', 'заголовок h3 ###'],
  ['ul', 'Маркированный список', 'пункты с точками', 'список маркер -'],
  ['ol', 'Нумерованный список', '1, 2, 3…', 'список нумерация номер 1.'],
  ['chk', 'Чек-лист', 'пункты с галочками', 'чек галочка задачи дела []'],
  ['table', 'Таблица', '3 × 3, строка заголовка', 'таблица ячейки'],
  ['tog', 'Сворачиваемый блок', 'текст под стрелкой', 'свернуть блок спойлер стрелка'],
  ['call', 'Выноска', 'рамка для важного', 'выноска важно внимание правило'],
  ['quote', 'Цитата', 'отступ с чертой', 'цитата >'],
  ['hr', 'Разделитель', 'черта между частями', 'разделитель черта линия ---'],
  ['img', 'Картинка', 'из файла', 'картинка изображение', 'img'],
  ['link', 'Ссылка на страницу', '[[Название]]', 'ссылка страница [[', 'link'],
  ['at', 'Упоминание', 'персонаж, сцена, страница', 'упоминание @ персонаж сцена', 'at'],
  ['sec', 'Секрет', 'игроки не видят', 'секрет скрыть', 'sec'],
];
const blocksFor = ed => BLOCKS.filter(b => !b[4] || feat(ed, b[4]));
const listOf = n => {
  const e = n && (n.nodeType === 1 ? n : n.parentElement);
  return e && e.closest && e.closest('ul,ol');
};
const norm = ed => {
  ed.querySelectorAll('ul.rx-chk > li:not([data-chk])').forEach(li => (li.dataset.chk = '0'));
  ed.querySelectorAll('li[data-chk]').forEach(li => {
    if (!li.parentElement || !li.parentElement.classList.contains('rx-chk')) li.removeAttribute('data-chk');
  });
  ed.querySelectorAll('ul.rx-chk').forEach(u => {
    if (!u.children.length) u.remove();
  });
  ed.querySelectorAll('[data-rxnew]').forEach(x => x.removeAttribute('data-rxnew'));
  // Chrome переносит в новый абзац вычисленный отступ строки (style="text-indent: 0px;") — в данных он не нужен
  ed.querySelectorAll('p[style], li[style], h1[style], h2[style], h3[style]').forEach(x => {
    if (/^\s*text-indent:\s*0(px)?;?\s*$/.test(x.getAttribute('style'))) x.removeAttribute('style');
  });
};
// Блоки ставятся своим кодом, а не insertHTML: Chrome вкладывает таблицу и список внутрь абзаца (<p><ul>, <p><table>)
// «поток» — то, внутри чего стоят блоки: сам редактор, тело сворачиваемого блока, выноска, секрет, ячейка, цитата
const FLOW = '.rx-tg-b, .rx-call, [data-secret], td, th, blockquote';
const isFlow = (ed, n) => n === ed || (n.matches && n.matches(FLOW));
// блок верхнего уровня своего потока, в котором узел n
const flowChild = (ed, n) => {
  let x = n && (n.nodeType === 1 ? n : n.parentElement);
  if (!x || !ed.contains(x) || x === ed || isFlow(ed, x)) return null;
  while (x.parentElement && !isFlow(ed, x.parentElement)) x = x.parentElement;
  return x.parentElement ? x : null;
};
// положение курсора — числом знаков от начала блока, чтобы вернуть его после перестройки
const offOf = (el, r) => textBefore(el, r).length;
const setOff = (el, n) => {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = n;
  while (w.nextNode()) {
    const t = w.currentNode;
    if (left <= t.nodeValue.length) {
      const r = document.createRange();
      r.setStart(t, left);
      r.collapse(true);
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      return;
    }
    left -= t.nodeValue.length;
  }
  caretIn(el);
};
const isEmpty = el => !el.textContent.replace(/\u00a0/g, ' ').trim() && !el.querySelector('img,table,hr,[data-secret],.rx-at');
// поставить блоки (HTML) после блока под курсором; пустой абзац под курсором они заменяют.
// В ячейке таблицы таблица и сворачиваемый блок ставятся после таблицы. Вернет первый поставленный узел.
function placeBlock(ed, html, outCell) {
  const r = rng();
  let at = r && ed.contains(r.startContainer) ? r.startContainer : null;
  const c = at && cellOf(at);
  if (c && outCell) at = c.closest('table');
  let blk = at && (c && outCell ? flowChild(ed, at) || at : flowChild(ed, at));
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const nodes = [...tpl.content.childNodes];
  if (blk && blk.nodeType === 1) {
    blk.after(...nodes);
    if (blk.tagName === 'P' && isEmpty(blk)) blk.remove();
  } else if (c && !outCell) {
    if (isEmpty(c)) c.innerHTML = '';
    c.append(...nodes);
  } else ed.append(...nodes);
  return nodes.find(n => n.nodeType === 1) || null;
}
// списки: из выделенных абзацев — список вида kind (ul, ol, chk); уже в списке того же вида — обратно абзацами;
// в списке другого вида — смена вида
function toList(ed, kind) {
  const r = rng();
  if (!r) return;
  const tag = kind === 'ol' ? 'OL' : 'UL',
    L = listOf(r.startContainer);
  if (L && edOf(L)) {
    const li = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('li'),
      off = li ? offOf(li, r) : 0,
      same = L.tagName === tag && (kind === 'chk') === L.classList.contains('rx-chk');
    if (same) {
      const P = [...L.children].map(x => {
        const p = document.createElement('p');
        p.innerHTML = x.innerHTML || '<br>';
        return [x, p];
      });
      L.replaceWith(...P.map(x => x[1]));
      const hit = P.find(x => x[0] === li);
      if (hit) setOff(hit[1], off);
    } else {
      const n = document.createElement(tag.toLowerCase());
      if (kind === 'chk') n.className = 'rx-chk';
      while (L.firstChild) n.appendChild(L.firstChild);
      L.replaceWith(n);
      if (li) setOff(li, off);
    }
    return;
  }
  const c = cellOf(r.startContainer);
  let first = flowChild(ed, r.startContainer),
    last = flowChild(ed, r.endContainer) || first;
  const n = document.createElement(tag.toLowerCase());
  if (kind === 'chk') n.className = 'rx-chk';
  // текст прямо в ячейке (без абзацев): пунктом становится все содержимое ячейки
  if (c && (!first || first.nodeType !== 1 || !/^(P|DIV|H[1-6])$/.test(first.tagName))) {
    const off = offOf(c, r),
      li = document.createElement('li');
    while (c.firstChild) li.appendChild(c.firstChild);
    if (!li.childNodes.length) li.innerHTML = '<br>';
    n.appendChild(li);
    c.appendChild(n);
    return setOff(li, off);
  }
  if (!first) {
    const p = document.createElement('p');
    p.innerHTML = '<br>';
    ed.appendChild(p);
    first = last = p;
  }
  if (first.parentElement !== last.parentElement) last = first;
  const off = offOf(first, r),
    B = [];
  for (let x = first; x; x = x.nextElementSibling) {
    if (/^(P|DIV|H[1-6])$/.test(x.tagName) && !x.matches('.rx-call, .rx-tg-b, [data-secret]')) B.push(x);
    if (x === last) break;
  }
  if (!B.length) return;
  B[0].before(n);
  let firstLi = null;
  B.forEach(x => {
    const li = document.createElement('li');
    li.innerHTML = isEmpty(x) ? '<br>' : x.innerHTML;
    if (!firstLi) firstLi = li;
    n.appendChild(li);
    x.remove();
  });
  // соседний список того же вида — один список
  const pv = n.previousElementSibling;
  if (pv && pv.tagName === n.tagName && pv.className === n.className) {
    while (n.firstChild) pv.appendChild(n.firstChild);
    n.remove();
  }
  setOff(firstLi, off);
}
async function cmd(ed, k) {
  if (!ed) return;
  ed.focus();
  const r = rng(),
    at = r && r.startContainer;
  if (k === 'bold' || k === 'italic') document.execCommand(k);
  else if (k === 'p' || k === 'h1' || k === 'h2' || k === 'h3' || k === 'quote') {
    const L = listOf(at);
    if (L && edOf(L)) toList(ed, L.tagName === 'OL' ? 'ol' : L.classList.contains('rx-chk') ? 'chk' : 'ul');
    document.execCommand('formatBlock', false, k === 'quote' ? 'blockquote' : k);
  } else if (k === 'ul' || k === 'chk' || k === 'ol') toList(ed, k);
  else if (k === 'table') {
    const t = placeBlock(ed, tableHTML(3, 3), true);
    if (t) (t.removeAttribute('data-rxnew'), caretIn(t.querySelector('th,td')));
  } else if (k === 'tog') {
    const d = placeBlock(
      ed,
      '<details class="rx-tog" open><summary>Заголовок блока</summary><div class="rx-tg-b"><p><br></p></div></details><p><br></p>',
      true
    );
    if (d) {
      const sm = d.querySelector('summary'),
        rr = document.createRange();
      rr.selectNodeContents(sm);
      getSelection().removeAllRanges();
      getSelection().addRange(rr);
    }
  } else if (k === 'call') {
    const d = placeBlock(ed, '<div class="rx-call"><p><br></p></div><p><br></p>', true);
    if (d) caretIn(d.querySelector('p'));
  } else if (k === 'hr') {
    const d = placeBlock(ed, '<hr><p><br></p>', true);
    if (d && d.nextElementSibling) caretIn(d.nextElementSibling);
  } else if (k === 'img') {
    const img = window.api && api.imgPick ? await api.imgPick() : null;
    if (img) {
      ed.focus();
      document.execCommand('insertHTML', false, `<img src="${esc(img)}" alt="">`);
    }
  } else if (k === 'link') {
    const s = getSelection(),
      keep = s.rangeCount ? s.getRangeAt(0).cloneRange() : null,
      txt = String(s || '').trim();
    const n = txt || (await askText('Название страницы для ссылки'));
    if (n) {
      ed.focus();
      if (keep) {
        s.removeAllRanges();
        s.addRange(keep);
      }
      document.execCommand('insertText', false, `[[${n}]]`);
    }
  } else if (k === 'at') document.execCommand('insertText', false, '@');
  else if (k === 'sec') toast(Secrets.toggle(ed) === 'on' ? 'Блок стал секретом: игроки его не увидят' : 'Секрет снят');
  else if (k === 'clear') {
    document.execCommand('removeFormat');
    document.execCommand('formatBlock', false, 'p');
  }
  norm(ed);
  changed(ed);
}

// ---------- Markdown при наборе ----------
const MD = {
  '#': 'h1',
  '##': 'h2',
  '###': 'h3',
  '-': 'ul',
  '*': 'ul',
  '1.': 'ol',
  '[]': 'chk',
  '[ ]': 'chk',
  '[x]': 'chkx',
  '>': 'quote',
  '---': 'hr',
};
function onMd(ed, blk, r) {
  if (!blk || cellOf(blk)) return false;
  const t = textBefore(blk, r).replace(/ /g, ' ');
  if (!/ $/.test(t)) return false;
  const k = MD[t.slice(0, -1)];
  if (!k) return false;
  // заголовок и цитата — только из простого абзаца; список — и из пункта другого списка (галочки)
  if (blk.tagName !== 'P' && blk.tagName !== 'DIV' && !(blk.tagName === 'LI' && (k === 'chk' || k === 'chkx'))) return false;
  cutBefore(blk, r);
  const was = blk.tagName === 'LI' && blk;
  if (k === 'chkx') {
    if (was) was.parentElement.classList.add('rx-chk');
    else cmd(ed, 'chk');
    const li =
      rng() &&
      rng().startContainer &&
      (rng().startContainer.nodeType === 1 ? rng().startContainer : rng().startContainer.parentElement).closest('li');
    if (li) li.dataset.chk = '1';
    changed(ed);
    return true;
  }
  if (was && k === 'chk') {
    was.parentElement.classList.add('rx-chk');
    norm(ed);
    changed(ed);
    return true;
  }
  cmd(ed, k);
  return true;
}

// ---------- упоминания «@» ----------
let atCache = { t: 0, list: [] };
async function atSource(ed) {
  const now = Date.now();
  if (now - atCache.t > 8000) {
    const L = [];
    try {
      for (const c of (await api.charList()) || []) L.push({ k: 'c:' + c.id, n: c.name || 'Без имени', d: 'персонаж' });
    } catch {
      /* список персонажей недоступен — упоминаем остальное */
    }
    try {
      const S = await Parts.load('table', 'scenes');
      for (const s of (S && S.scenes) || []) L.push({ k: 's:' + s.id, n: s.name || 'Сцена', d: 'сцена стола' });
    } catch {
      /* сцен нет */
    }
    atCache = { t: now, list: L };
  }
  const b = ed.dataset.rxBook && G$.Lore && G$.Lore.book(ed.dataset.rxBook),
    P = b ? (b.pages || []).map(p => ({ k: 'p:' + b.id + '/' + p.id, n: p.title || 'Без названия', d: 'страница' })) : [];
  return [...atCache.list, ...P];
}
async function onAt(ed, blk, r) {
  const t = textBefore(blk, r),
    m = t.match(/(?:^|\s)@([\p{L}\p{N} ]{0,30})$/u);
  if (!m) {
    if (menu && menu.kind === 'at') hideMenu();
    return;
  }
  const q = m[1].trim().toLowerCase(),
    all = await atSource(ed),
    hit = all.filter(x => !q || x.n.toLowerCase().includes(q)).slice(0, 12);
  if (!hit.length) return hideMenu();
  const rr = rng();
  if (!rr) return;
  showMenu(
    hit,
    caretRect(rr, blk),
    x => {
      const r2 = rng(),
        b2 = r2 && blockOf(ed, r2.startContainer);
      if (!b2) return;
      cutBefore(b2, r2, m[1].length + 1);
      // своим кодом: insertHTML в Chrome превращает такую метку в простой текст
      const r3 = rng(),
        sp = document.createElement('span'),
        tail = document.createTextNode('\u00a0');
      sp.className = 'rx-at';
      sp.contentEditable = 'false';
      sp.dataset.at = x.k;
      sp.textContent = '@' + x.n;
      r3.deleteContents();
      r3.insertNode(tail);
      r3.insertNode(sp);
      const r4 = document.createRange();
      r4.setStart(tail, 1);
      r4.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(r4);
      changed(ed);
    },
    'at'
  );
}
// щелчок по упоминанию (вне правки или с Ctrl в редакторе): лист персонажа, сцена стола, страница лора
async function openAt(v) {
  const [kind, rest] = [v.slice(0, 1), v.slice(2)];
  if (kind === 'c') {
    const L = (await api.charList()) || [];
    if (!L.some(c => c.id === rest)) return toast('Персонаж не найден: его могли удалить', 'bad');
    return G$.go('char', { charId: rest, tab: 'sheet', char: null });
  }
  if (kind === 's') {
    const Tb = G$.Table,
      now = Tb && Tb.now && Tb.now();
    if (now && now.ts && now.ts.root && now.ts.root.isConnected && now.store) {
      const s = (now.store.scenes || []).find(x => x.id === rest);
      if (!s) return toast('Сцена не найдена', 'bad');
      return Tb.goScene(s);
    }
    const S = await Parts.load('table', 'scenes');
    if (!S || !(S.scenes || []).some(x => x.id === rest)) return toast('Сцена не найдена', 'bad');
    S.active = rest;
    await Parts.save('table', 'scenes', S);
    return G$.go('table');
  }
  if (kind === 'p') {
    const [bid, pid] = rest.split('/'),
      B = G$.Lore && G$.Lore.book(bid);
    if (!B || !(B.pages || []).some(p => p.id === pid)) return toast('Страница не найдена', 'bad');
    if (G$.state && G$.state.view === 'lore') return G$.go('lore', { loreBook: bid, lorePage: pid });
    return G$.Lore.openWindow({ book: bid, id: pid });
  }
}

// ---------- меню «/» ----------
function onSlash(ed, blk, r) {
  const full = blk.textContent.replace(/ /g, ' '),
    t = textBefore(blk, r).replace(/ /g, ' '),
    m = full === t && full.match(/^\/([\p{L}\p{N} ]{0,24})$/u);
  if (!m) {
    if (menu && menu.kind === 'slash') hideMenu();
    return false;
  }
  const q = m[1].trim().toLowerCase(),
    inCell = !!cellOf(blk),
    L = blocksFor(ed)
      .filter(b => !(inCell && (b[0] === 'table' || b[0] === 'tog' || b[0] === 'h1')))
      .filter(b => !q || (b[1] + ' ' + b[3]).toLowerCase().includes(q))
      .map(b => ({ k: b[0], n: b[1], d: b[2] }));
  if (!L.length) return (hideMenu(), false);
  showMenu(
    L,
    caretRect(r, blk),
    x => {
      const r2 = rng(),
        b2 = r2 && blockOf(ed, r2.startContainer);
      if (b2) cutBefore(b2, r2);
      cmd(ed, x.k);
    },
    'slash'
  );
  return true;
}

// ---------- события (на весь документ: редакторы перерисовываются хозяевами) ----------
let enterChk = false;
document.addEventListener('focusin', e => {
  if (edOf(e.target)) document.execCommand('defaultParagraphSeparator', false, 'p');
});
document.addEventListener(
  'input',
  e => {
    const ed = e.target && e.target.matches && e.target.matches(ED) ? e.target : null;
    if (!ed || !e.isTrusted) return;
    let r = rng(),
      blk = r && blockOf(ed, r.startContainer);
    // текст прямо в редакторе (пустое поле без абзаца): строка становится абзацем, иначе «/» и Markdown ее не узнают
    if (r && !blk && (r.startContainer === ed || r.startContainer.parentNode === ed)) {
      document.execCommand('formatBlock', false, 'p');
      r = rng();
      blk = r && blockOf(ed, r.startContainer);
    }
    if (enterChk) {
      enterChk = false;
      const li = blk && blk.tagName === 'LI' ? blk : null;
      if (li && li.dataset.chk && !li.textContent.trim()) li.dataset.chk = '0';
    }
    norm(ed);
    if (!blk) return hideMenu();
    if (e.inputType === 'insertText' && e.data === ' ' && onMd(ed, blk, r)) return;
    if (onSlash(ed, blk, r)) return;
    if (feat(ed, 'at')) onAt(ed, blk, r);
    else if (menu && menu.kind === 'at') hideMenu();
    tableUi();
  },
  true
);
// клавиши: меню, Tab в таблице, Enter в заголовке блока
window.addEventListener(
  'keydown',
  e => {
    if (menu) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        return moveMenu(e.key === 'ArrowDown' ? 1 : -1);
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        return choose(menu.i);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return hideMenu();
      }
    }
    const ed = edOf(e.target);
    if (!ed) return;
    const r = rng();
    if (!r) return;
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
      const c = cellOf(r.startContainer);
      if (!c) return;
      e.preventDefault();
      const t = c.closest('table'),
        C = [...t.querySelectorAll('th,td')],
        i = C.indexOf(c);
      let go = C[i + (e.shiftKey ? -1 : 1)];
      if (!go && !e.shiftKey) {
        go = T.addRow(c.parentElement.cells[0], true).cells[0];
        changed(ed);
      }
      if (go) caretIn(go);
      return tableUi();
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const blk = blockOf(ed, r.startContainer);
      if (blk && blk.tagName === 'SUMMARY') {
        // Enter в заголовке сворачиваемого блока — в его текст
        e.preventDefault();
        const d = blk.parentElement;
        d.open = true;
        let b = d.querySelector('.rx-tg-b');
        if (!b) {
          b = document.createElement('div');
          b.className = 'rx-tg-b';
          d.appendChild(b);
        }
        if (!b.firstElementChild) b.innerHTML = '<p><br></p>';
        caretIn(b.firstElementChild, false);
        return;
      }
      if (blk && blk.tagName === 'LI' && blk.dataset.chk === '1') enterChk = true;
    }
  },
  true
);
document.addEventListener('selectionchange', () => {
  const r = rng();
  if (!r || !edOf(r.startContainer)) {
    if (tadd && !tadd.hidden) tadd.hidden = true;
    return;
  }
  tableUi();
});
addEventListener('scroll', () => tadd && !tadd.hidden && tableUi(), true);
addEventListener('resize', () => tadd && !tadd.hidden && tableUi());
document.addEventListener('focusout', () =>
  setTimeout(() => {
    if (!edOf(document.activeElement) && tadd) tadd.hidden = true;
    if (!edOf(document.activeElement) && menu && !menu.el.contains(document.activeElement)) hideMenu();
  }, 0)
);
// галочка чек-листа: щелчок по квадрату слева от пункта
const onBox = (li, e) => {
  const r = li.getBoundingClientRect(),
    fs = parseFloat(getComputedStyle(li).fontSize) || 16;
  return e.clientX - r.left < fs * 1.6 && e.clientY - r.top < fs * 1.6;
};
document.addEventListener(
  'mousedown',
  e => {
    const li = e.target.closest && e.target.closest('ul.rx-chk > li[data-chk]');
    if (!li || !onBox(li, e)) return;
    e.preventDefault();
    const ed = edOf(li),
      on = li.dataset.chk !== '1';
    if (ed) {
      li.dataset.chk = on ? '1' : '0';
      return changed(ed);
    }
    // вне правки: хозяин страницы сохраняет галочку сам (по номеру среди всех галочек блока)
    const box = li.closest('.rx-view') || li.parentElement;
    const i = [...box.querySelectorAll('li[data-chk]')].indexOf(li);
    li.dataset.chk = on ? '1' : '0';
    li.dispatchEvent(new CustomEvent('rx-check', { bubbles: true, detail: { i, on } }));
  },
  true
);
// заголовок сворачиваемого блока в правке: щелчок ставит курсор, стрелка слева сворачивает
document.addEventListener(
  'click',
  e => {
    const s = e.target.closest && e.target.closest('summary');
    if (s && edOf(s)) {
      const r = s.getBoundingClientRect();
      if (e.clientX - r.left > 22) e.preventDefault();
      else setTimeout(() => changed(edOf(s)), 0);
      return;
    }
    const a = e.target.closest && e.target.closest('.rx-at[data-at]');
    if (a && (!edOf(a) || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.stopPropagation();
      openAt(a.dataset.at);
    }
  },
  true
);
// кнопки над текстом: data-rxc="команда"; редактор — следующий за панелью, иначе последний, где был курсор
let lastEd = null;
document.addEventListener('focusin', e => {
  const ed = edOf(e.target);
  if (ed) lastEd = ed;
});
document.addEventListener(
  'mousedown',
  e => {
    if (e.target.closest && e.target.closest('[data-rxc]')) e.preventDefault();
  },
  true
);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-rxc]');
  if (!b) return;
  const bar = b.closest('.tx-tools, .rx-bar');
  let ed = null;
  for (let n = bar && bar.nextElementSibling; n && !ed; n = n.nextElementSibling) ed = n.matches(ED) ? n : n.querySelector(ED);
  if (!ed && lastEd && lastEd.isConnected && (!bar || bar.parentElement.contains(lastEd))) ed = lastEd;
  if (!ed) return;
  e.preventDefault();
  cmd(ed, b.dataset.rxc);
});
// правая кнопка в таблице: строки, столбцы, заголовок
document.addEventListener('contextmenu', e => {
  const c = cellOf(e.target);
  if (!c) return;
  e.preventDefault();
  const ed = edOf(c);
  caretIn(c);
  showMenu(
    [
      { k: 'rowA', n: 'Строка выше' },
      { k: 'rowB', n: 'Строка ниже' },
      { k: 'colL', n: 'Столбец слева' },
      { k: 'colR', n: 'Столбец справа' },
      { k: 'head', n: c.closest('table').tHead ? 'Убрать строку заголовка' : 'Первая строка — заголовок' },
      { k: 'rowX', n: 'Удалить строку' },
      { k: 'colX', n: 'Удалить столбец' },
      { k: 'tblX', n: 'Удалить таблицу' },
    ],
    { left: e.clientX, top: e.clientY, bottom: e.clientY },
    x => tableCmd(ed, c, x.k),
    'tbl'
  );
});
// ширина столбца: потянуть правый край ячейки
let drag = null;
document.addEventListener('mousemove', e => {
  if (drag) {
    const w = Math.max(40, Math.round(drag.w0 + e.clientX - drag.x0));
    drag.col.style.width = w + 'px';
    T.fixW(drag.t);
    return;
  }
  const c = cellOf(e.target);
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.closest('table').classList.toggle('rx-rsz', r.right - e.clientX < 6);
});
document.addEventListener(
  'mousedown',
  e => {
    const c = cellOf(e.target);
    if (!c || e.button !== 0) return;
    const r = c.getBoundingClientRect();
    if (r.right - e.clientX >= 6) return;
    e.preventDefault();
    const t = c.closest('table'),
      cg = T.ensureCols(t);
    if (!cg) return;
    T.fixW(t);
    const col = cg.children[c.cellIndex];
    drag = { t, col, x0: e.clientX, w0: parseFloat(col.style.width) || r.width, ed: edOf(c) };
  },
  true
);
document.addEventListener('mouseup', () => {
  if (!drag) return;
  const ed = drag.ed;
  drag = null;
  changed(ed);
});
document.addEventListener('click', e => {
  if (menu && !menu.el.contains(e.target)) hideMenu();
});

// ---------- разметка для хозяев ----------
// кнопки новых блоков над текстом (добавляются к прежним кнопкам хозяина)
const BAR = [
  ['ol', '1. Список', 'Нумерованный список («1. » в начале строки)'],
  ['chk', '☐ Чек-лист', 'Пункты с галочками («[] » в начале строки)'],
  ['table', 'Таблица', 'Таблица 3 × 3: Tab — следующая ячейка, правая кнопка — строки и столбцы'],
  ['tog', '▸ Блок', 'Сворачиваемый блок'],
  ['call', 'Выноска', 'Рамка для важного'],
  ['hr', 'Черта', 'Разделитель'],
];
const btns = (keys = BAR.map(b => b[0])) =>
  BAR.filter(b => keys.includes(b[0]))
    .map(([k, l, t]) => `<button type="button" class="btn ghost sm" data-rxc="${k}" data-tip="${esc(t)}">${l}</button>`)
    .join('');
// полная панель для редактора без своей (окно записи, итоги, журнал)
const FULL = [
  ['bold', 'Ж', 'Жирный (Ctrl+B)'],
  ['italic', 'К', 'Курсив (Ctrl+I)'],
  ['h2', 'Заголовок', 'Заголовок («## » в начале строки)'],
  ['ul', 'Список', 'Маркированный список («- » в начале строки)'],
];
// o.h — уровень заголовка (h2 или h3), o.quote, o.img, o.link, o.sec, o.clear — дополнительные кнопки, o.keys — кнопки блоков
const full = (o = {}) => {
  const B = (k, l, t) => `<button type="button" class="btn ghost sm" data-rxc="${k}" data-tip="${esc(t)}">${l}</button>`;
  return [
    ...FULL.map(([k, l, t]) => (k === 'h2' && o.h ? B(o.h, l, t.replace('## ', o.h === 'h3' ? '### ' : '## ')) : B(k, l, t))),
    o.quote ? B('quote', 'Цитата', 'Цитата: абзац с отступом') : '',
    btns(o.keys),
    o.link ? B('link', '[[Ссылка]]', 'Ссылка на страницу [[Название]]') : '',
    o.img ? B('img', 'Картинка в текст', 'Вставить картинку из файла') : '',
    o.sec ? B('sec', 'Секрет', 'Игроки не видят этот блок') : '',
    o.clear ? B('clear', 'Без формата', 'Убрать оформление абзаца') : '',
  ].join('');
};
const bar = (o = {}) => `<div class="tx-tools rx-bar${o.cls ? ' ' + o.cls : ''}">${full(o)}</div>`;
const HINT = 'Набери «/» в пустой строке — меню блоков: таблица, чек-лист, список, выноска.';

// ---------- простой текст и Markdown ----------
// простой текст → абзацы (журнал до 0.046 был простым полем: строки сохраняются)
const fromText = t =>
  String(t || '')
    .split(/\n{2,}/)
    .filter(x => x.trim())
    .map(x => '<p>' + esc(x).replace(/\n/g, '<br>') + '</p>')
    .join('');
// текст из HTML для поиска и выгрузки: блоки — с новой строки
function plainOf(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  d.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  d.querySelectorAll('p,div,li,h1,h2,h3,h4,tr,blockquote,summary').forEach(b => b.append('\n'));
  d.querySelectorAll('td,th').forEach(b => b.append(' '));
  return d.textContent
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
// HTML → Markdown. base — уровень заголовка страницы: h1 страницы становится заголовком на уровень ниже
function toMd(html, base = 0) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  const inl = n =>
    [...n.childNodes]
      .map(x => {
        if (x.nodeType === 3) return x.textContent.replace(/ /g, ' ');
        if (x.nodeType !== 1) return '';
        const t = x.tagName,
          c = inl(x);
        if (t === 'B' || t === 'STRONG') return c.trim() ? `**${c}**` : c;
        if (t === 'I' || t === 'EM') return c.trim() ? `*${c}*` : c;
        if (t === 'BR') return '\n';
        if (t === 'IMG') return '';
        if (/^(UL|OL|TABLE|DETAILS|HR|P|DIV|H[1-6]|BLOCKQUOTE)$/.test(t)) return '\n' + blk(x).trim() + '\n';
        return c;
      })
      .join('');
  const list = (L, depth) =>
    [...L.children]
      .filter(li => li.tagName === 'LI')
      .map((li, i) => {
        const chk = L.classList.contains('rx-chk'),
          mark = L.tagName === 'OL' ? `${i + 1}. ` : chk ? `- [${li.dataset.chk === '1' ? 'x' : ' '}] ` : '- ',
          own = [...li.childNodes].filter(x => !(x.nodeType === 1 && /^(UL|OL)$/.test(x.tagName))),
          tmp = document.createElement('div');
        own.forEach(x => tmp.appendChild(x.cloneNode(true)));
        const sub = [...li.children].filter(x => /^(UL|OL)$/.test(x.tagName)).map(x => list(x, depth + 1));
        return '  '.repeat(depth) + mark + inl(tmp).trim().replace(/\n+/g, ' ') + '\n' + sub.join('');
      })
      .join('');
  const cell = c => inl(c).trim().replace(/\|/g, '\\|').replace(/\n+/g, '<br>');
  const table = t => {
    const R = [...t.rows].map(r => [...r.cells].map(cell));
    if (!R.length) return '';
    const n = Math.max(...R.map(r => r.length)),
      row = r => '| ' + Array.from({ length: n }, (_, i) => r[i] || '').join(' | ') + ' |';
    return [row(R[0]), '| ' + Array(n).fill('---').join(' | ') + ' |', ...R.slice(1).map(row)].join('\n') + '\n\n';
  };
  const blk = n =>
    [...n.childNodes]
      .map(x => {
        if (x.nodeType === 3) return x.textContent.trim() ? x.textContent.replace(/ /g, ' ') : '';
        if (x.nodeType !== 1) return '';
        const t = x.tagName;
        const h = t.match(/^H([1-6])$/);
        if (h) return '\n' + '#'.repeat(Math.min(6, Number(h[1]) + base)) + ' ' + inl(x).trim() + '\n\n';
        if (t === 'UL' || t === 'OL') return list(x, 0) + '\n';
        if (t === 'TABLE') return table(x);
        if (t === 'HR') return '---\n\n';
        if (t === 'BLOCKQUOTE' || (t === 'DIV' && x.classList.contains('rx-call')))
          return (
            blk(
              x.matches('blockquote') && !x.querySelector('p,div,ul,ol,table')
                ? Object.assign(document.createElement('div'), { innerHTML: `<p>${x.innerHTML}</p>` })
                : x
            )
              .trim()
              .split('\n')
              .map(s => '> ' + s)
              .join('\n') + '\n\n'
          );
        if (t === 'DETAILS') {
          const s = x.querySelector('summary'),
            rest = document.createElement('div');
          [...x.childNodes].filter(y => y !== s).forEach(y => rest.appendChild(y.cloneNode(true)));
          return `<details><summary>${s ? inl(s).trim() : ''}</summary>\n\n${blk(rest).trim()}\n\n</details>\n\n`;
        }
        if (t === 'P') return inl(x).trim() + '\n\n';
        if (t === 'DIV') return x.querySelector('p,div,ul,ol,table,h1,h2,h3,h4,blockquote,details,hr') ? blk(x) : inl(x).trim() + '\n\n';
        if (t === 'IMG') return '';
        return inl(x);
      })
      .join('');
  return blk(d)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const RichEdit = { cmd, btns, bar, full, HINT, fromText, plainOf, toMd, table: T, BLOCKS };
export { RichEdit };
