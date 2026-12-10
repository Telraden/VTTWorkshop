// Оформление страниц лора при показе (сам текст страницы не меняется):
// — карточка предмета (абзацы «Название», «English», «Цена …; Вес …», описание) → раскрываемая карточка;
//   соседние карточки — сеткой;
// — длинный абзац-перечень «Название (English); Название (English); …» → список колонками.
// Разметка лора без классов (лор АвПП собран из путеводителя), поэтому узнается по устройству.

// «\b» с кириллицей не работает (буквы не считаются «словом») — граница задана явно
const PRICE = /^(Цена|Стоимость)(?=[\s:]|$)/;
const isItem = el => {
  if (el.tagName !== 'DIV') return false;
  const ch = [...el.children];
  if (ch.length < 2 || ch.some(c => c.tagName !== 'P')) return false;
  const en = ch[1];
  const onlyI = en.children.length === 1 && en.children[0].tagName === 'I' && en.textContent.trim() === en.children[0].textContent.trim();
  return onlyI && ch.slice(2).some(p => PRICE.test(p.textContent.trim()) && p.querySelector('b'));
};

function itemCard(doc, el) {
  const ch = [...el.children],
    name = ch[0],
    en = ch[1],
    price = ch.slice(2).find(p => PRICE.test(p.textContent.trim())),
    rest = ch.slice(2).filter(p => p !== price);
  const d = doc.createElement('details');
  d.className = 'lr-it';
  const s = doc.createElement('summary');
  const n = doc.createElement('b');
  n.className = 'lr-it-n';
  n.innerHTML = name.innerHTML;
  const e = doc.createElement('i');
  e.className = 'lr-it-en';
  e.textContent = en.textContent.trim();
  s.append(n, e);
  if (price) {
    const pr = doc.createElement('span');
    pr.className = 'lr-it-pr';
    pr.innerHTML = price.innerHTML.replace(/;\s*/g, ' · ');
    s.append(pr);
  }
  d.append(s);
  const body = doc.createElement('div');
  body.className = 'lr-it-b';
  if (!rest.length) body.innerHTML = '<p class="muted">Описания нет.</p>';
  else body.append(...rest);
  d.append(body);
  return d;
}

// «А (A); Б (B); …» — не меньше 6 пунктов, почти у всех английское имя в скобках
const listItems = p => {
  if (p.children.length && [...p.children].some(c => !/^(A|I|B|EM|STRONG)$/.test(c.tagName))) return null;
  const parts = p.textContent
    .split(/;\s+/)
    .map(x => x.trim())
    .filter(Boolean);
  if (parts.length < 6) return null;
  const withEn = parts.filter(x => /\([^()]+\)\.?$/.test(x)).length;
  return withEn >= parts.length * 0.8 ? parts.map(x => x.replace(/\.$/, '')) : null;
};

function prettyLore(html) {
  if (!html || typeof DOMParser === 'undefined' || !/<p>|<div>/.test(html)) return html;
  const doc = new DOMParser().parseFromString(`<div id="r">${html}</div>`, 'text/html'),
    root = doc.getElementById('r');
  let changed = false;
  // знамя, герб, значок расы или класса: при переносе из путеводителя встал последним блоком страницы
  // («<div><img></div>» без текста) — показываем наверху, у заголовка
  const imgs = root.querySelectorAll('img'),
    last = root.lastElementChild;
  if (imgs.length === 1 && last && last !== root.firstElementChild && /^(DIV|P)$/.test(last.tagName) && !last.textContent.trim()) {
    const im = imgs[0];
    if (last.contains(im) && (!im.getAttribute('alt') || /^data:/.test(im.getAttribute('src') || ''))) {
      const fig = doc.createElement('div');
      fig.className = 'lr-emb';
      im.removeAttribute('style');
      fig.append(im);
      last.remove();
      root.prepend(fig);
      changed = true;
    }
  }
  // карточки предметов
  const cards = [...root.querySelectorAll('div')].filter(isItem);
  for (const el of cards) {
    el.replaceWith(itemCard(doc, el));
    changed = true;
  }
  // сетка: блок, где больше половины детей — карточки (или обертки с одной карточкой)
  for (const d of root.querySelectorAll('details.lr-it')) {
    let box = d.parentElement;
    if (box !== root && box.children.length === 1 && box.parentElement) box = box.parentElement;
    if (box === root || box.classList.contains('lr-its')) continue;
    const n = [...box.children].filter(
      c => c.matches('details.lr-it') || (c.children.length === 1 && c.firstElementChild.matches('details.lr-it'))
    ).length;
    if (n >= 2 && n >= box.children.length / 2) box.classList.add('lr-its');
  }
  // «Подробнее»: следующий блок раскрывается по нажатию (как в путеводителе)
  for (const d of [...root.querySelectorAll('div')]) {
    if (d.children.length || d.textContent.trim() !== 'Подробнее') continue;
    const nx = d.nextElementSibling;
    if (!nx || nx.tagName !== 'DIV') continue;
    const det = doc.createElement('details'),
      sm = doc.createElement('summary');
    det.className = 'lr-more';
    sm.textContent = 'Подробнее';
    det.append(sm, nx);
    d.replaceWith(det);
    changed = true;
  }
  // карточка «заголовок + текст»: <div><div>Рецепт</div><div>…</div></div> — раскрываемая
  for (const el of [...root.querySelectorAll('div')]) {
    const ch = [...el.children];
    if (ch.length !== 2 || ch.some(c => c.tagName !== 'DIV')) continue;
    const [h, b] = ch;
    if (h.children.length || !h.textContent.trim() || h.textContent.trim().length > 45 || !b.textContent.trim()) continue;
    const det = doc.createElement('details'),
      sm = doc.createElement('summary');
    det.className = 'lr-card';
    sm.textContent = h.textContent.trim();
    det.append(sm, b);
    el.replaceWith(det);
    changed = true;
  }
  // перечни заклинаний
  for (const p of [...root.querySelectorAll('p')]) {
    const items = listItems(p);
    if (!items) continue;
    const ul = doc.createElement('ul');
    ul.className = 'lr-cols';
    for (const t of items) {
      const li = doc.createElement('li'),
        m = t.match(/^(.*?)\s*(\([^()]+\))$/);
      if (m) {
        li.textContent = m[1] + ' ';
        const s = doc.createElement('small');
        s.className = 'muted';
        s.textContent = m[2];
        li.append(s);
      } else li.textContent = t;
      ul.append(li);
    }
    p.replaceWith(ul);
    changed = true;
  }
  // таблица-сетка «Кто кем может быть»: в шапке значки с подписями (расы × классы) — значок над подписью,
  // столбцы равной ширины, отметки по центру; на узком экране подписи встают вертикально
  for (const t of [...root.querySelectorAll('table')]) {
    const hs = [...t.querySelectorAll('thead th')].slice(1);
    if (hs.length < 3 || hs.some(th => !th.querySelector('img'))) continue;
    t.classList.add('lr-mx');
    for (const th of hs) {
      const name = th.textContent.trim();
      th.title = name;
      for (const n of [...th.childNodes]) if (n.nodeType === 3) n.remove();
      const s = doc.createElement('span');
      s.className = 'lr-mx-n';
      s.textContent = name;
      th.append(s);
    }
    let box = t.parentElement;
    if (box === root || box.children.length !== 1) {
      box = doc.createElement('div');
      t.replaceWith(box);
      box.append(t);
    }
    box.classList.add('lr-mx-w');
    changed = true;
  }
  return changed ? root.innerHTML : html;
}

export { prettyLore };
