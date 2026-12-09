// Полный текст статьи GURPS и АвПП из своих книг пользователя (Basic Set, «GURPS 4е», Magic, «Магия», Plant Spells, Martial Arts).
// Текст не хранится в приложении: при показе карточки главный процесс извлекает статью из PDF, указанного в «Книгах GURPS»
// (main.js book:article → book-text.js, кэш страниц — в userData). Порядок: русская статья из русской книги (B-ru, M-ru) →
// кнопка «Оригинал» (tr-view.js) показывает английскую. Русской книги нет — английская статья, а под «русским» —
// наше короткое описание. Книг нет совсем — прежнее описание и кнопка «Указать книгу, чтобы видеть полный текст».
// Разметка: block() дает заготовку с прежним описанием; заготовки на странице дополняются сами (наблюдатель).
// VTT Workshop © Sardor Isakhodjaev
import { Books } from './books.js';
import { esc } from './util.js';
import { trHtml } from './tr-view.js';

// русская книга для английской: те же номера страниц, свой сдвиг
const RU = { B: 'B-ru', M: 'M-ru' };
// книги, из которых берется текст (по коду ссылки GCS)
const CODES = ['B', 'MA', 'M', 'PS'];

// ссылки записи: «B208, MA65» → [{ k, page }] только по известным книгам
function refsOf(ref) {
  return Books.parse(String(ref || ''))
    .filter(r => CODES.includes(r.k))
    .map(r => ({ k: r.k, page: r.page }));
}
const baseName = n =>
  String(n || '')
    .replace(/@[^@]*@/g, '')
    .split(' (')[0]
    .replace(/\/TL.*$/, '')
    .trim();

// заготовка карточки: q = { ref, en, ru, spell }, fb — прежнее описание (HTML), opt.tip — короткий вид без кнопок
function block(q, fb = '', opt = {}) {
  if (!refsOf(q && q.ref).length) return fb;
  const data = { ref: q.ref, en: baseName(q.en), ru: baseName(q.ru), spell: !!q.spell };
  return `<div class="bkv${opt.cls ? ' ' + opt.cls : ''}" data-bkv="${esc(JSON.stringify(data))}">${fb}</div>`;
}

// статьи — в памяти до перезапуска (одна и та же карточка перерисовывается часто)
const MEM = new Map();
function article(k, page, names, spell) {
  const b = (Books.get() || {})[k];
  if (!b || !b.path) return Promise.resolve(null);
  const p = Books.pdfPage(k, page),
    q = { file: b.path, pages: [p, p + 1, p + 2], names, spell },
    key = JSON.stringify(q);
  if (!MEM.has(key))
    MEM.set(
      key,
      Promise.resolve(api.bookArticle ? api.bookArticle(q) : null).catch(() => null)
    );
  return MEM.get(key);
}

// статья → HTML: подзаголовки (класс заклинания, «Item», цена черты) курсивом, выделения книги — жирным и курсивом
const runHtml = ([t, st]) => {
  let h = esc(t);
  if (st & 2) h = `<i>${h}</i>`;
  if (st & 1) h = `<b>${h}</b>`;
  return h;
};
const artHtml = (A, k, page, lang) =>
  `<div class="bkv-art" lang="${lang}">${A.paras
    .map(a => (a.k === 'c' ? `<p class="bkv-c"><i>${a.r.map(r => esc(r[0])).join('')}</i></p>` : `<p>${a.r.map(runHtml).join('')}</p>`))
    .join(
      ''
    )}<p class="bkv-src small muted" data-nobk>Из книги: ${esc(Books.BY[k].full)}, <button type="button" class="bk-ref" data-bkref="${esc(k)}" data-bkpg="${page}" title="Открыть книгу на этой странице">с. ${page}</button></p></div>`;

// статьи записи: { ru, en } — { A, k, page } или null
async function both(q) {
  await Books.load();
  const R = refsOf(q.ref),
    have = Books.get() || {};
  let ru = null,
    en = null;
  for (const r of R) {
    const rk = RU[r.k];
    if (!ru && rk && have[rk] && have[rk].path) {
      const A = await article(rk, r.page, [q.ru, q.en].filter(Boolean), q.spell);
      if (A) ru = { A, k: rk, page: r.page };
    }
    if (!en && have[r.k] && have[r.k].path) {
      const A = await article(r.k, r.page, [q.en], q.spell);
      if (A) en = { A, k: r.k, page: r.page };
    }
  }
  return { ru, en, R, have };
}
const plainOf = A => A.paras.map(a => a.r.map(r => r[0]).join('')).join('\n');

// подсказка (data-tip) строки листа: текст статьи из книги (русской, иначе английской) перед прежней подсказкой
const tipAttr = q =>
  refsOf(q && q.ref).length
    ? ` data-bkvtip="${esc(JSON.stringify({ ref: q.ref, en: baseName(q.en), ru: baseName(q.ru), spell: !!q.spell }))}"`
    : '';
async function fillTip(el) {
  let q;
  try {
    q = JSON.parse(el.dataset.bkvtip);
  } catch (e) {
    return;
  }
  const { ru, en } = await both(q),
    a = ru || en;
  if (!a || !el.isConnected) return;
  let t = plainOf(a.A);
  if (t.length > 1500) t = t.slice(0, 1500).replace(/\s+\S*$/, '') + ' …';
  const old = el.dataset.tip || '';
  el.dataset.tip = `${t}\n(${Books.BY[a.k].full}, с. ${a.page})${old ? '\n\n' + old : ''}`;
}

// заполнить одну заготовку
async function fill(el) {
  let q;
  try {
    q = JSON.parse(el.dataset.bkv);
  } catch (e) {
    return;
  }
  const fb = el.dataset.bkvFb != null ? el.dataset.bkvFb : (el.dataset.bkvFb = el.innerHTML),
    { ru, en, R, have } = await both(q);
  if (!el.isConnected) return;
  const id = s => s;
  if (ru || en) {
    const ruH = ru ? artHtml(ru.A, ru.k, ru.page, 'ru') : fb ? `<div class="bkv-own">${fb}</div>` : '',
      enH = en ? artHtml(en.A, en.k, en.page, 'en') : '';
    el.innerHTML = ruH && enH ? trHtml(ruH, enH, id) : ruH || enH;
    el.classList.add('bkv-ok');
    return;
  }
  // ни одна книга записи не указана — кнопка указать (русскую, если она есть для этой книги)
  const any = R.some(r => (have[r.k] && have[r.k].path) || (RU[r.k] && have[RU[r.k]] && have[RU[r.k]].path));
  if (!any && R.length && !el.dataset.nobtn) {
    const k = RU[R[0].k] || R[0].k;
    el.innerHTML = `${fb}<p class="bkv-set"><button type="button" class="btn ghost sm" data-bkvset="${esc(k)}">Указать книгу, чтобы видеть полный текст</button></p>`;
  }
}

// заготовки на странице: новые дополняются сами
const scan = () => {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.bkv[data-bkv]:not([data-bkv-on])').forEach(el => {
    // в свернутом блоке («Описание» в строке окна подбора) — когда раскроют
    const dt = el.closest('details');
    if (dt && !dt.open) return;
    el.dataset.bkvOn = '1';
    fill(el);
  });
};
let T = 0;
if (typeof document !== 'undefined') {
  new MutationObserver(() => {
    if (!T) T = setTimeout(() => ((T = 0), scan()), 40);
  }).observe(document.documentElement, { childList: true, subtree: true });
  // подсказка строки листа: статья берется при наведении (лист с сотней строк не читает книгу целиком при открытии);
  // подсказка появляется с задержкой, страница из кэша userData успевает раньше
  const tipIn = e => {
    const el = e.target.closest && e.target.closest('[data-bkvtip]:not([data-bkv-on])');
    if (!el) return;
    el.dataset.bkvOn = '1';
    fillTip(el);
  };
  document.addEventListener('mouseover', tipIn, true);
  document.addEventListener('focusin', tipIn, true);
  document.addEventListener('toggle', e => e.target.open && e.target.querySelector && e.target.querySelector('.bkv') && scan(), true);
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-bkvset]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    Books.setup(b.dataset.bkvset, async () => {
      // перечитать все заготовки
      document.querySelectorAll('.bkv[data-bkv]').forEach(el => {
        if (el.dataset.bkvFb != null) el.innerHTML = el.dataset.bkvFb;
        delete el.dataset.bkvOn;
      });
      scan();
    });
  });
}

// текст статей для поиска (заклинания окна подбора и компендиума): { английское имя → текст }; строится в фоне один раз на книгу
const IDX = new Map();
function searchIndex(list, done) {
  const have = Books.get() || {},
    q = [];
  for (const x of list || []) {
    const r = refsOf(x.ref)[0];
    if (!r) continue;
    const k = RU[r.k] && have[RU[r.k]] && have[RU[r.k]].path ? RU[r.k] : have[r.k] && have[r.k].path ? r.k : null;
    if (!k) continue;
    const p = Books.pdfPage(k, r.page);
    q.push({
      key: baseName(x.en),
      file: have[k].path,
      pages: [p, p + 1, p + 2],
      names: [baseName(x.ru), baseName(x.en)].filter(Boolean),
      spell: !!x.spell,
    });
  }
  if (!q.length || !api.bookArticles) return null;
  const key = q.map(x => x.file).join('|') + q.length;
  if (!IDX.has(key))
    IDX.set(
      key,
      Promise.resolve(api.bookArticles(q))
        .catch(() => ({}))
        .then(m => {
          IDX.set(key, m || {});
          if (done) done();
          return m;
        })
    );
  const v = IDX.get(key);
  return v && typeof v.then !== 'function' ? v : null;
}

const BookView = { block, tipAttr, refsOf, searchIndex, scan, baseName, both };
export { BookView, block as bookBlock };
