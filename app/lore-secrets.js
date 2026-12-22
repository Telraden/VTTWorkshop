import { HTM, esc, icon, uid } from './util.js';
// Лор: секреты внутри страницы. В тексте страницы (p.html) стоит только пустая метка <div data-secret="id"></div>,
// сам текст лежит в p.secrets[id] = { html, open, t }. Поэтому любой путь, который читает p.html
// (окно игроков, метки на картах, поиск, превью ссылок), не видит закрытого секрета.
// Открытый секрет (кнопка «Открыть секрет») игрокам уже можно показывать; он записывается в итоги сессии кампании.
// VTT Workshop © Sardor Isakhodjaev

const SEL = '[data-secret]';
const has = p => !!(p && p.secrets && Object.keys(p.secrets).length);
const parse = html => {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  return d;
};
const textOf = html => parse(html).textContent.replace(/\s+/g, ' ').trim();

// подпись над секретом в режиме чтения у ведущего: закрыт — кнопка «Открыть секрет», открыт — дата и «Скрыть снова»
const head = (id, s, btn = true) =>
  s.open
    ? HTM`<div class="lr-sec-h">${icon('u-unlock')}<b>Секрет открыт</b><small>${s.t ? new Date(s.t).toLocaleDateString('ru-RU') : ''}</small>\
      ${btn ? HTM`<button type="button" class="btn ghost sm" data-lsechide="${esc(id)}">Скрыть снова</button>` : ''}</div>`
    : HTM`<div class="lr-sec-h">${icon('u-lore-secret')}<b>Секрет</b><small>игроки не видят</small>\
      ${btn ? HTM`<button type="button" class="btn sm" data-lsecopen="${esc(id)}">Открыть секрет</button>` : ''}</div>`;

// текст страницы с секретами для разных читателей:
// gm — с подписью и кнопкой, gmview — с подписью без кнопки (экран ведущего), edit — для правки,
// md — для файла ведущего, players — только открытые, без пометок
function expand(p, mode) {
  if (!has(p)) return p.html || '';
  const d = parse(p.html),
    S = p.secrets;
  d.querySelectorAll(SEL).forEach(el => {
    const id = el.dataset.secret,
      s = S[id];
    if (!s || (mode === 'players' && !s.open)) return el.remove();
    if (mode === 'players') {
      // секрет внутри открытого секрета (старые данные) игрокам не уходит
      const x = parse(s.html);
      x.querySelectorAll(SEL).forEach(n => n.remove());
      return el.replaceWith(...x.childNodes);
    }
    if (mode === 'md') return el.replaceWith(parse(s.open ? s.html : `<blockquote><b>Секрет:</b> ${s.html}</blockquote>`));
    el.className = 'lr-sec' + (s.open ? ' open' : '');
    el.morphHTML = (mode === 'gm' || mode === 'gmview' ? head(id, s, mode === 'gm') : '') + (s.html || '');
  });
  return d.innerHTML;
}

// из редактора обратно в данные: текст секретов — в p.secrets, в p.html остаются пустые метки.
// Повтор id (редактор мог размножить блок по Enter) получает новый id прямо в редакторе.
function store(p, ed) {
  const seen = new Set();
  ed.querySelectorAll(SEL).forEach(el => {
    if (seen.has(el.dataset.secret)) el.dataset.secret = uid();
    seen.add(el.dataset.secret);
  });
  const c = ed.cloneNode(true),
    old = p.secrets || {},
    S = {};
  // секрет в секрете не бывает (как в toggle): внутренний раскрывается в общий текст внешнего,
  // иначе открытый внешний отдал бы игрокам закрытый внутренний
  const tops = [...c.querySelectorAll(SEL)].filter(el => !el.parentElement.closest(SEL));
  tops.forEach(el => el.querySelectorAll(SEL).forEach(n => n.replaceWith(...n.childNodes)));
  tops.forEach(el => {
    const id = el.dataset.secret;
    S[id] = { ...(old[id] || {}), html: el.innerHTML };
    el.innerHTML = '';
    el.removeAttribute('class');
  });
  p.html = c.innerHTML;
  if (Object.keys(S).length) p.secrets = S;
  else delete p.secrets;
}

// верхний блок редактора, внутри которого узел n
const topOf = (ed, n) => {
  while (n && n.parentNode !== ed) n = n.parentNode;
  return n;
};
// кнопка «Секрет»: блоки под выделением (или под курсором) становятся секретом; внутри секрета — секрет снимается
function toggle(ed) {
  const sl = window.getSelection(),
    r = sl.rangeCount ? sl.getRangeAt(0) : null,
    inEd = r && ed.contains(r.startContainer);
  const at = inEd ? (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement) : null,
    cur = at && at.closest(SEL);
  if (cur && ed.contains(cur)) {
    cur.replaceWith(...cur.childNodes);
    return 'off';
  }
  const box = document.createElement('div');
  box.className = 'lr-sec';
  box.dataset.secret = uid();
  // ячейка таблицы или пункт списка (0.046): секретом становится только ее содержимое, таблица и список остаются
  const cell = at && at.closest('td,th,li'),
    endAt = inEd && (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement);
  if (cell && ed.contains(cell) && endAt && cell.contains(endAt)) {
    while (cell.firstChild) box.appendChild(cell.firstChild);
    box.querySelectorAll(SEL).forEach(n => n.replaceWith(...n.childNodes));
    if (!box.textContent.trim()) box.innerHTML = 'Текст секрета';
    cell.appendChild(box);
    sl.removeAllRanges();
    const nr = document.createRange();
    nr.selectNodeContents(box);
    sl.addRange(nr);
    return 'on';
  }
  const a = inEd && topOf(ed, r.startContainer),
    z = inEd && topOf(ed, r.endContainer);
  if (a && z) {
    a.before(box);
    let n = a;
    while (n) {
      const nx = n.nextSibling;
      box.appendChild(n);
      if (n === z) break;
      n = nx;
    }
  } else ed.appendChild(box);
  // секрет в секрете не бывает: попавшие внутрь секреты раскрываются в общий (иначе открытый внешний отдал бы игрокам закрытый внутренний)
  box.querySelectorAll(SEL).forEach(n => n.replaceWith(...n.childNodes));
  if (!box.textContent.trim()) box.innerHTML = '<p>Текст секрета</p>';
  sl.removeAllRanges();
  const nr = document.createRange();
  nr.selectNodeContents(box);
  sl.addRange(nr);
  return 'on';
}

// сколько секретов на странице и сколько из них еще закрыто
const count = p => {
  const L = Object.values((p && p.secrets) || {});
  return { all: L.length, closed: L.filter(s => !s.open).length };
};

// кампания, в хронику которой пишется раскрытие: сама книга кампании; у сеттинга — его кампания,
// где сессия идет сейчас, иначе та, где сессия была последней
function campFor(books, b) {
  if (b.kind === 'campaign') return b;
  const C = books.filter(x => x.kind === 'campaign' && x.parent === b.id && ((x.chron || {}).sess || []).length),
    live = C.find(x => x.chron.sess.some(s => s.status === 'playing'));
  return live || C.sort((x, y) => lastSess(y).n - lastSess(x).n)[0] || null;
}
// текущая сессия (идет), иначе последняя по номеру
function lastSess(B) {
  const S = (B.chron || {}).sess || [];
  return S.find(s => s.status === 'playing') || [...S].sort((x, y) => (y.n || 0) - (x.n || 0))[0] || { n: 0 };
}
// запись «Раскрыто: …» в итоги сессии; вернет { camp, sess } или null, если писать некуда
function logReveal(books, b, title, s, id) {
  const camp = campFor(books, b),
    x = camp && lastSess(camp);
  if (!x || !x.id) return null;
  const t = textOf(s.html);
  x.html =
    (x.html || '') +
    HTM`<p class="ch-rev" data-rev="${esc(id || '')}"><b>Раскрыто:</b> «${esc(title)}» — ${esc(t.length > 200 ? t.slice(0, 199) + '…' : t)}</p>`;
  return { camp, sess: x };
}
// секрет снова скрыт: запись «Раскрыто: …» с его текстом убирается из итогов сессий кампании (итоги могут уйти игрокам)
function unlogReveal(books, b, id) {
  const camp = campFor(books, b);
  let n = 0;
  for (const x of (camp && camp.chron && camp.chron.sess) || []) {
    if (!x.html || !x.html.includes('data-rev')) continue;
    const d = document.createElement('div');
    d.innerHTML = x.html;
    d.querySelectorAll('[data-rev]').forEach(e => {
      if (e.dataset.rev === id) {
        e.remove();
        n++;
      }
    });
    x.html = d.innerHTML;
  }
  return n;
}
// открыть или снова скрыть секрет страницы
function setOpen(p, id, open) {
  const s = p.secrets && p.secrets[id];
  if (!s) return null;
  s.open = open;
  if (open) s.t = new Date().toISOString();
  else delete s.t;
  return s;
}

const Secrets = { expand, store, toggle, count, logReveal, unlogReveal, setOpen, has };
export { Secrets };
