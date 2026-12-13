// Лор: имена страниц — название и другие имена (p.aliases), формы слова по падежам.
// Ссылка [[Кабестана]] находит страницу «Кабестан», упоминание «в Кабестане» видно как упоминание без ссылки.
// Формы — по окончанию: у русского слова отбрасывается окончание, к основе подходят падежные окончания
// (беглые гласные вроде «орел — орла» не узнаются). Короткие слова (меньше 4 букв) и нерусские — только как написаны.
// VTT Workshop © Sardor Isakhodjaev

// окончания существительных и прилагательных: длинные первыми
const END = [
  'ьями',
  'ями',
  'ами',
  'ьев',
  'ьям',
  'ьях',
  'ого',
  'его',
  'ому',
  'ему',
  'ыми',
  'ими',
  'иям',
  'иях',
  'ием',
  'ией',
  'иями',
  'ью',
  'ья',
  'ье',
  'ьи',
  'ах',
  'ях',
  'ам',
  'ям',
  'ом',
  'ем',
  'ой',
  'ей',
  'ою',
  'ею',
  'ов',
  'ев',
  'ий',
  'ый',
  'ая',
  'яя',
  'ое',
  'ее',
  'ые',
  'ие',
  'ых',
  'их',
  'ым',
  'им',
  'ую',
  'юю',
  'ия',
  'ии',
  'ию',
  'а',
  'я',
  'у',
  'ю',
  'о',
  'е',
  'ы',
  'и',
  'ь',
  'й',
].sort((a, b) => b.length - a.length);
const ENDS = '(?:' + END.join('|') + ')?';
const escRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const low = s =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
const RU = /^[а-я-]+$/;
// основа русского слова (без окончания) или null — слово берется как есть
function stem(w) {
  w = low(w);
  if (w.length < 4 || !RU.test(w)) return null;
  for (const e of END) if (w.endsWith(e) && w.length - e.length >= 3) return w.slice(0, -e.length);
  return w;
}
// шаблон одного слова: основа + любое окончание, иначе слово как есть
const wordRe = w => {
  const s = stem(w);
  return s ? escRe(s) + ENDS : escRe(low(w));
};
// шаблон имени из нескольких слов (без границ); ё и е считаются одной буквой — текст тоже сводится к «е»
const nameRe = name =>
  String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(wordRe)
    .join('\\s+');
const B0 = '(?<![\\p{L}\\p{N}])',
  B1 = '(?![\\p{L}\\p{N}])';
// имена страницы: название и другие имена
const namesOf = p => [p.title, ...(Array.isArray(p.aliases) ? p.aliases : [])].map(x => String(x || '').trim()).filter(Boolean);
// разбор поля «Другие имена»: через запятую или точку с запятой, без повторов и без самого названия
const parseAliases = (v, title) => {
  const t = low(title).trim(),
    seen = new Set();
  return String(v || '')
    .split(/[,;]/)
    .map(x => x.trim().slice(0, 80))
    .filter(x => x && low(x) !== t && !seen.has(low(x)) && seen.add(low(x)))
    .slice(0, 20);
};

// индекс книги: точные имена и основа первого слова → страницы. Пересобирается, когда меняются названия или другие имена
const IDX = new WeakMap();
function index(b) {
  const P = (b && b.pages) || [],
    key = P.length + '\u0001' + P.map(p => p.id + '\u0002' + namesOf(p).join('\u0002')).join('\u0001');
  let x = IDX.get(b);
  if (x && x.key === key) return x;
  x = { key, exact: new Map(), byStem: new Map(), all: [], big: null };
  for (const p of P)
    for (const n of namesOf(p)) {
      const l = low(n);
      if (!x.exact.has(l)) x.exact.set(l, p);
      const first = l.split(/\s+/)[0],
        k = stem(first) || first;
      const re = new RegExp('^' + nameRe(n) + '$', 'iu');
      const e = { p, name: n, re, k };
      x.all.push(e);
      if (!x.byStem.has(k)) x.byStem.set(k, []);
      x.byStem.get(k).push(e);
    }
  IDX.set(b, x);
  return x;
}
// кандидаты для строки: по основе ее первого слова (основа формы может быть короче: «Кабестаном» → «кабестан»)
function cands(x, s) {
  const first = low(s).split(/\s+/)[0],
    out = [];
  const st = stem(first);
  for (const k of new Set([st, first, ...(st ? [st.slice(0, -1), st.slice(0, -2)] : [])].filter(k => k && k.length >= 2)))
    for (const e of x.byStem.get(k) || []) out.push(e);
  return out;
}
// страница по тексту ссылки: точное название, другое имя, затем форма слова
function find(b, t) {
  const s = low(t).trim();
  if (!s || !b) return null;
  const x = index(b);
  const ex = x.exact.get(s);
  if (ex) return ex;
  const e = cands(x, s).find(e => e.re.test(s));
  return e ? e.p : null;
}
// какое имя страницы совпало со строкой (для подписи ссылки)
function which(b, s) {
  const x = index(b),
    l = low(s).trim();
  return cands(x, l).find(e => e.re.test(l)) || (x.exact.get(l) ? { p: x.exact.get(l), name: s } : null);
}
// поиск любого имени страницы p в тексте: группы (pre)(форма)
const mentionRe = p => {
  const L = namesOf(p)
    .filter(n => n.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map(nameRe);
  return L.length ? new RegExp(B0 + '(' + L.join('|') + ')' + B1, 'giu') : null;
};
// все имена книги одним выражением (для подсветки упоминаний на странице): имена от 4 букв
function bigRe(b) {
  const x = index(b);
  if (x.big === null) {
    const L = [...new Set(x.all.filter(e => e.name.length >= 4).map(e => nameRe(e.name)))].sort((a, c) => c.length - a.length);
    x.big = L.length ? new RegExp(B0 + '(' + L.join('|') + ')' + B1, 'giu') : false;
  }
  return x.big || null;
}
// ссылка на страницу p для найденной формы: [[Название]], если форма совпадает с названием, иначе [[Название|форма]]
const linkFor = (p, form) => (low(form) === low(p.title) ? `[[${p.title}]]` : `[[${p.title}|${form}]]`);
// текст для сравнения: ё → е (как в шаблонах)
const norm = low;

const Names = { stem, nameRe, namesOf, parseAliases, index, find, which, mentionRe, bigRe, linkFor, norm };
export { Names };
