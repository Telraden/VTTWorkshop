import { reg } from './reg.js';
import { $, askText, esc, toast } from './util.js';
// Свои книги правил GURPS: ссылки «B373», «B61, MA65», «Basic Set, с. 373» и «с. 374» (по разделу) становятся кнопками,
// щелчок открывает PDF пользователя на нужной странице (main.js book:open — окно со встроенным просмотрщиком, одно на файл).
// Книги — платные PDF правообладателей: в приложение и проект они не входят. Пользователь один раз указывает свои файлы
// (или папку — файлы подбираются по имени), хранится только путь и сдвиг страниц: kv «books» = { B: { path, off }, … }.
// Сдвиг — номер страницы в PDF минус номер, напечатанный на странице; можно «1; 337=3»: с с. 337 книги сдвиг 3.
// Без указанных книг все работает как раньше: кнопка ссылки предлагает указать файл.
// VTT Workshop © Sardor Isakhodjaev
reg({ Books: () => Books });

// известные книги: код ссылки GCS, название, подбор файла по имени, сдвиг по умолчанию, страница для проверки сдвига.
// Сдвиги — по файлам автора (сверка номеров на страницах через pypdf, 09.12.2026): Basic Set Revised +10, Martial Arts +1,
// Magic +1, Plant Spells 0, Mass Combat 0, «Магия» +1, «GURPS 4е» +1 до с. 336 и +3 с с. 337 (две вставки перед с. 337).
// У другого издания сдвиг может быть другим — поле в настройках.
const LIST = [
  { k: 'B', name: 'Basic Set', full: 'GURPS Basic Set (англ.)', off: 10, chk: 373, file: n => /basic\s*set|characters|campaigns/i.test(n) },
  { k: 'MA', name: 'Martial Arts', full: 'GURPS Martial Arts', off: 1, chk: 65, file: n => /martial\s*arts/i.test(n) },
  { k: 'M', name: 'Magic', full: 'GURPS Magic', off: 1, chk: 24, file: n => /magic/i.test(n) && !/plant|chart/i.test(n) },
  { k: 'PS', name: 'Plant Spells', full: 'GURPS Magic: Plant Spells', off: 0, chk: 12, file: n => /plant\s*spells/i.test(n) },
  { k: 'MC', name: 'Mass Combat', full: 'GURPS Mass Combat', off: 0, chk: 10, file: n => /mass\s*combat/i.test(n) },
  { k: 'B-ru', name: 'GURPS 4е', full: 'GURPS 4е (русский Basic Set)', off: '1; 337=3', chk: 61, file: n => /^gurps\s*4\s*е$/i.test(n) },
  { k: 'M-ru', name: 'Магия', full: 'Магия (русская GURPS Magic)', off: 1, chk: 24, file: n => /^магия$/i.test(n) },
];
const BY = Object.fromEntries(LIST.map(b => [b.k, b]));
// порядок подбора по имени: частные раньше общих (Plant Spells раньше Magic)
const MATCH = ['PS', 'MC', 'MA', 'B-ru', 'M-ru', 'M', 'B'].map(k => BY[k]);

let cache = {};
const load = async () => {
  try {
    cache = (await api.kvGet('books', null)) || {};
    loaded = true;
  } catch (e) {
    cache = {};
  }
  return cache;
};
// запись идет в фоне: open() ждет ее, чтобы не прочитать прежний сдвиг
let saving = Promise.resolve(),
  loaded = false;
const save = async o => {
  cache = o;
  loaded = true;
  saving = saving.then(() => api.kvSet('books', o)).catch(() => {});
  await saving;
};
// api.js (заглушка браузера) может подключиться позже этого модуля
setTimeout(() => typeof api !== 'undefined' && load(), 0);

// страница PDF по странице книги: «10» или «1; 337=3»
function pdfPage(k, page, books = cache) {
  const b = books[k] || {},
    raw = b.off != null && b.off !== '' ? b.off : (BY[k] || {}).off || 0;
  let off = 0;
  const rules = [];
  for (const part of String(raw).split(/[;,]/)) {
    const m = part.trim().match(/^(\d+)\s*[=:]\s*([+−-]?\d+)$/);
    if (m) rules.push([+m[1], Number(m[2].replace('−', '-'))]);
    else if (/^[+−-]?\d+$/.test(part.trim())) off = Number(part.trim().replace('−', '-'));
  }
  for (const [from, o] of rules.sort((a, c) => a[0] - c[0])) if (page >= from) off = o;
  return Math.max(1, page + off);
}

// разбор текста: [{ k, page, i, len }]. ctx — книга для «с. N» без названия (раздел шпаргалки по Basic Set и т. п.)
// «Basic Set, с. 373» и «MA, с. 137»: полное название или код перед «с.»
const NAMES = [...LIST.filter(b => /^[A-Za-z]/.test(b.name)).map(b => [b.name, b.k]), ...['MA', 'MC', 'PS', 'B', 'M'].map(k => [k, k])];
const RX = new RegExp(
  [
    `(?<![\\p{L}\\d])(${NAMES.map(x => x[0].replace(/ /g, '\\s+')).join('|')}),?\\s+(?:с\\.|p\\.|pp\\.|стр\\.)\\s*(\\d{1,4})(?:\\s*[–-]\\s*\\d{1,4})?`,
    `(?<![\\p{L}\\d])(?:p\\.\\s*)?(MA|MC|PS|B|M)(\\d{1,4})(?![\\p{L}\\d])`,
    `(?<![\\p{L}])(?:с\\.|стр\\.)\\s*(\\d{1,4})(?:\\s*[–-]\\s*\\d{1,4})?`,
  ].join('|'),
  'gu'
);
function parse(text, ctx = '') {
  const out = [];
  RX.lastIndex = 0;
  for (let m; (m = RX.exec(String(text || '')));) {
    if (m[1]) {
      const k = (NAMES.find(x => new RegExp('^' + x[0].replace(/ /g, '\\s+') + '$', 'i').test(m[1])) || [])[1];
      if (k) out.push({ k, page: +m[2], i: m.index, len: m[0].length });
    } else if (m[3]) out.push({ k: m[3], page: +m[4], i: m.index, len: m[0].length });
    else if (m[5] && ctx && BY[ctx]) out.push({ k: ctx, page: +m[5], i: m.index, len: m[0].length });
  }
  return out;
}

const tip = (k, page) =>
  cache[k] && cache[k].path
    ? `Открыть ${BY[k].full}, с. ${page}`
    : `${BY[k].full}, с. ${page}. Свой PDF книги можно указать в «Настройках» → «Книги GURPS»`;
const btn = (k, page, text) =>
  `<button type="button" class="bk-ref" data-bkref="${esc(k)}" data-bkpg="${page}" title="${esc(tip(k, page))}">${esc(text)}</button>`;

// ссылки в тексте узла → кнопки; поля ввода, код, кнопки и ссылки не трогаются
const SKIP = 'input, textarea, select, code, pre, button, a, script, style, [contenteditable="true"], [data-nobk]';
function linkify(root, ctx = '') {
  if (!root || typeof document === 'undefined') return 0;
  const W = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
    todo = [];
  for (let n; (n = W.nextNode());) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP) || !/\d/.test(n.nodeValue)) continue;
    const host = p.closest('[data-bk]'),
      cx = host ? host.dataset.bk : ctx;
    const L = parse(n.nodeValue, cx);
    if (L.length) todo.push([n, L]);
  }
  for (const [n, L] of todo) {
    const t = n.nodeValue,
      f = document.createDocumentFragment();
    let at = 0;
    for (const r of L) {
      if (r.i > at) f.appendChild(document.createTextNode(t.slice(at, r.i)));
      const s = document.createElement('span');
      s.innerHTML = btn(r.k, r.page, t.substr(r.i, r.len));
      f.appendChild(s.firstChild);
      at = r.i + r.len;
    }
    if (at < t.length) f.appendChild(document.createTextNode(t.slice(at)));
    n.parentNode.replaceChild(f, n);
  }
  return todo.reduce((s, x) => s + x[1].length, 0);
}
// строка ссылки (reference GCS: «B61,MA65») → HTML с кнопками; остальной текст экранируется
function refHtml(ref, ctx = '') {
  const t = String(ref || ''),
    L = parse(t, ctx);
  let out = '',
    at = 0;
  for (const r of L) {
    out += esc(t.slice(at, r.i)) + btn(r.k, r.page, t.substr(r.i, r.len));
    at = r.i + r.len;
  }
  return out + esc(t.slice(at));
}

// сообщение с кнопкой действия (как «Вернуть» у toastUndo, но без Ctrl+Z)
function toastAct(msg, label, fn, kind = '') {
  const t = $('#toast');
  if (!t) return toast(msg, kind);
  t.textContent = msg + ' ';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'toast-undo';
  b.textContent = label;
  b.onclick = () => {
    t.className = 'toast';
    fn();
  };
  t.appendChild(b);
  t.className = 'toast show has-undo ' + kind;
  clearTimeout(toast.t);
  const hide = () => {
    if (t.matches(':hover') || t.contains(document.activeElement)) return void (toast.t = setTimeout(hide, 1500));
    t.className = 'toast';
  };
  toast.t = setTimeout(hide, 8000);
}

// указать файл книги (и сдвиг); then — что сделать после
async function setup(k, then) {
  const B = BY[k];
  if (!B) return false;
  if (!api.desktop) {
    toast('Открыть свою книгу можно только в приложении для компьютера', 'bad');
    return false;
  }
  const f = await api.bookPick();
  if (!f) return false;
  const cur = (await load())[k] || {},
    off = await askText(
      `Сдвиг страниц для «${B.full}»: номер страницы в PDF минус номер, напечатанный на странице. Для известного издания уже подставлен`,
      String(cur.off != null && cur.off !== '' && cur.path ? cur.off : B.off)
    );
  if (off == null) return false;
  await save({ ...cache, [k]: { path: f, off: String(off).trim() || '0' } });
  if (then) await then();
  return true;
}

// последняя открытая страница каждой книги: при смене сдвига открытое окно книги листается само
const last = {};
// opt.only — только перелистать уже открытое окно (новое не открывается, сообщений нет)
async function open(k, page, opt = {}) {
  const B = BY[k];
  if (!B) return false;
  await saving;
  if (!loaded) await load();
  const b = cache[k];
  if (!b || !b.path) {
    if (opt.only) return false;
    toastAct(`Книга «${B.full}» не указана.`, 'Указать файл', () => setup(k, () => open(k, page)));
    return false;
  }
  // в заголовке окна — номер страницы книги (как в ссылке), номер в PDF — рядом
  const ok = await api.bookOpen(b.path, pdfPage(k, page), { book: page, only: !!opt.only });
  if (opt.only) return ok;
  if (ok) last[k] = page;
  if (!ok) toastAct(`Не удалось открыть «${B.full}»: файла нет на месте.`, 'Указать файл', () => setup(k, () => open(k, page)), 'bad');
  return ok;
}

// подбор файлов из папки по имени; занятые книги не меняются, если не просили
function pickFrom(files, over = false) {
  const got = [],
    o = { ...cache };
  for (const f of files || []) {
    const base = String(f)
      .split(/[\\/]/)
      .pop()
      .replace(/\.pdf$/i, '')
      .trim();
    const B = MATCH.find(x => x.file(base));
    if (!B || got.includes(B.k) || (!over && o[B.k] && o[B.k].path)) continue;
    o[B.k] = { path: f, off: String((o[B.k] || {}).off || B.off) };
    got.push(B.k);
  }
  return { o, got };
}

// раздел настроек «Книги GURPS»
const settingsHtml = () => '<section class="blk bk-set" id="booksSet"><h2>Книги GURPS</h2><p class="muted small">Загрузка…</p></section>';
async function settingsMount(v) {
  const box = $('#booksSet', v);
  if (!box) return;
  await load();
  const D = !!api.desktop;
  const draw = () => {
    box.innerHTML = `<h2>Книги GURPS</h2><p class="muted small">Свои PDF книг: ссылки вида «B373», «MA65», «Basic Set, с. 373» в шпаргалке, компендиуме и окнах правки открывают файл на нужной странице. Файлы не копируются и в приложение не входят — запоминается только путь. Сдвиг — номер страницы в PDF минус номер на странице; для изданий, по которым сверено, подставлен сам («1; 337=3» — с с. 337 сдвиг 3). «Проверить» открывает страницу, номер на ней должен совпасть.${
      D ? '' : ' В браузере файлы с диска не открываются: только в приложении для компьютера.'
    }</p><div class="row gap"><button type="button" class="btn ghost sm" data-bkdir="1"${D ? '' : ' disabled'}>Выбрать папку с книгами</button><label class="chk"><input type="checkbox" data-bkover="1"><span>Заменять уже указанные</span></label></div><div class="bk-list" role="list">${LIST.map(
      B => {
        const b = cache[B.k] || {};
        return `<div class="bk-row" role="listitem" data-bkrow="${B.k}"><b class="bk-nm">${esc(B.full)}${/^[A-Z]+$/.test(B.k) ? ` <small class="muted">${B.k}</small>` : ''}</b><input type="text" class="bk-path" data-bkpath="${B.k}" value="${esc(
          b.path || ''
        )}" placeholder="Файл не указан" aria-label="Путь к файлу: ${esc(B.full)}" spellcheck="false"><label class="f bk-off">Сдвиг<input type="text" data-bkoff="${B.k}" value="${esc(
          b.off != null && b.off !== '' ? b.off : B.off
        )}" aria-label="Сдвиг страниц: ${esc(B.full)}"></label><button type="button" class="btn ghost sm" data-bkfile="${B.k}"${D ? '' : ' disabled'}>Файл…</button><button type="button" class="btn ghost sm" data-bktest="${B.k}" title="Открыть с. ${B.chk}"${b.path ? '' : ' disabled'}>Проверить</button><button type="button" class="x" data-bkdel="${B.k}" title="Забыть файл" aria-label="Забыть файл: ${esc(B.full)}"${b.path ? '' : ' disabled'}>×</button></div>`;
      }
    ).join('')}</div>`;
  };
  draw();
  // сдвиг запоминается при вводе, без ухода из поля: «Проверить» сразу берет новый
  // уже открытое окно этой книги перелистывается на ту же страницу книги с новым сдвигом (через полсекунды после ввода)
  box.oninput = e => {
    const t = e.target,
      k = t.dataset.bkoff;
    if (!k) return;
    void save({ ...cache, [k]: { ...(cache[k] || {}), off: t.value.trim() } });
    clearTimeout(box._bkT);
    if (last[k]) box._bkT = setTimeout(() => void open(k, last[k], { only: true }), 500);
  };
  box.onchange = async e => {
    const t = e.target,
      k = t.dataset.bkpath || t.dataset.bkoff;
    if (!k) return;
    const b = { ...(cache[k] || {}) };
    if (t.dataset.bkpath) b.path = t.value.trim();
    else b.off = t.value.trim();
    const o = { ...cache, [k]: b };
    if (!b.path) delete o[k].path;
    await save(o);
    // сдвиг: без перерисовки — иначе кнопка «Проверить», нажатая сразу после ввода, подменяется новой и нажатие теряется
    if (t.dataset.bkpath) for (const x of box.querySelectorAll(`[data-bktest="${k}"],[data-bkdel="${k}"]`)) x.disabled = !b.path;
  };
  box.onclick = async e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.bkdir) {
      const r = await api.bookPickDir();
      if (!r) return;
      const { o, got } = pickFrom(r.files, !!($('[data-bkover]', box) || {}).checked);
      await save(o);
      draw();
      return toast(got.length ? 'Найдено: ' + got.map(k => BY[k].full).join(', ') : 'Новых книг в папке не найдено');
    }
    if (b.dataset.bkfile) return void setup(b.dataset.bkfile, async () => draw());
    if (b.dataset.bktest) return void open(b.dataset.bktest, BY[b.dataset.bktest].chk);
    if (b.dataset.bkdel) {
      const o = { ...cache };
      delete o[b.dataset.bkdel];
      await save(o);
      return draw();
    }
  };
}

// щелчок по ссылке: до обработчиков окон (заголовки разделов шпаргалки сворачиваются по щелчку)
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    e => {
      const b = e.target.closest && e.target.closest('[data-bkref]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      open(b.dataset.bkref, Number(b.dataset.bkpg) || 1);
    },
    true
  );
  // Enter и пробел на ссылке не доходят до заголовка-кнопки вокруг нее (щелчок по кнопке все равно случится)
  document.addEventListener(
    'keydown',
    e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('[data-bkref]')) e.stopPropagation();
    },
    true
  );
}

const Books = {
  LIST,
  BY,
  load,
  save,
  parse,
  pdfPage,
  linkify,
  refHtml,
  open,
  setup,
  pickFrom,
  last,
  settingsHtml,
  settingsMount,
  get: () => cache,
};
export { Books };
