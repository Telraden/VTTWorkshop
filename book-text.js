// Полный текст статьи заклинания из своей книги пользователя (GURPS Magic, «Магия», Plant Spells): текст страниц PDF
// извлекается на лету (pdfjs-dist, Apache-2.0) и вырезается статья — от заголовка с названием заклинания до заголовка
// следующей статьи. Книги — платные PDF правообладателей: в приложение и проект текст не кладется, кэш извлеченных страниц —
// только у пользователя (userData/book-text).
// VTT Workshop © Sardor Isakhodjaev
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

let PDFJS = null;
const pdfjs = async () => {
  if (!PDFJS) {
    const base = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build');
    PDFJS = await import(pathToFileURL(path.join(base, 'pdf.mjs')).href);
  }
  return PDFJS;
};

// открытые книги (документ pdfjs) — по пути; держатся до выхода
const DOCS = new Map();
const keyOf = file => {
  const st = fs.statSync(file);
  return crypto
    .createHash('sha1')
    .update(path.resolve(file).toLowerCase() + '|' + st.size + '|' + st.mtimeMs)
    .digest('hex')
    .slice(0, 16);
};
async function docOf(file) {
  const k = path.resolve(file).toLowerCase();
  if (!DOCS.has(k)) {
    const P = await pdfjs(),
      data = new Uint8Array(fs.readFileSync(file)),
      cmaps =
        path
          .join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'cmaps')
          .split(path.sep)
          .join('/') + '/';
    DOCS.set(
      k,
      P.getDocument({
        data,
        cMapUrl: cmaps,
        cMapPacked: true,
        disableFontFace: true,
        isEvalSupported: false,
        verbosity: 0,
        fontExtraProperties: true,
      }).promise
    );
  }
  return DOCS.get(k);
}

// начертание по имени шрифта: 1 — жирный, 2 — курсив, 3 — оба
const styleOf = n => (/bold|black|semibold|heavy|demi/i.test(n) ? 1 : 0) + (/italic|oblique|-it$|[a-z]it$/i.test(n) ? 2 : 0);

// страница PDF → короткие записи текста: [текст, размер, x, y, шрифт, конец строки, начертание]; кэш — файлом в cacheDir
async function pageItems(file, n, cacheDir) {
  let cf = null;
  if (cacheDir) {
    cf = path.join(cacheDir, keyOf(file), n + '.json');
    try {
      return JSON.parse(fs.readFileSync(cf, 'utf8'));
    } catch (e) {
      /* нет в кэше */
    }
  }
  const doc = await docOf(file);
  if (n < 1 || n > doc.numPages) return null;
  const pg = await doc.getPage(n),
    tc = await pg.getTextContent(),
    vp = pg.getViewport({ scale: 1 });
  // имена шрифтов (жирный, курсив) приходят вместе с разбором страницы на команды рисования
  const ST = {};
  try {
    await pg.getOperatorList();
    for (const id of new Set(tc.items.map(x => x.fontName)))
      try {
        ST[id] = styleOf(String((pg.commonObjs.get(id) || {}).name || ''));
      } catch (e) {
        ST[id] = 0;
      }
  } catch (e) {
    /* без начертаний */
  }
  pg.cleanup();
  const out = {
    h: Math.round(vp.height),
    it: tc.items
      .filter(x => typeof x.str === 'string')
      .map(x => [
        x.str,
        Math.round(Math.hypot(x.transform[0], x.transform[1]) * 10) / 10,
        Math.round(x.transform[4]),
        Math.round(x.transform[5]),
        x.fontName,
        x.hasEOL ? 1 : 0,
        ST[x.fontName] || 0,
      ]),
  };
  if (cf)
    try {
      fs.mkdirSync(path.dirname(cf), { recursive: true });
      fs.writeFileSync(cf, JSON.stringify(out));
    } catch (e) {
      /* кэш не записался — не беда */
    }
  return out;
}

// сравнение названий: без сложности «(VH)», «(ОТ)», «/TL», без «ё», диакритики, знаков и регистра
const clean = s =>
  String(s || '')
    .normalize('NFD')
    .replace(/([A-Za-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\/tl\b/g, ' ')
    .replace(/\((?:vh|h|от|т|оч|ос)\)/g, ' ');
const norm = s =>
  clean(s)
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();
// заголовок общей статьи с подстановкой в скобках: «Boost (Attribute)», «Keen (Sense)», «Control (Air) Elemental» →
// шаблон «boost …», где на месте скобок — от нуля до трех слов
const wild = h => {
  const c = clean(h);
  if (!/\(/.test(c)) return null;
  const parts = c.split(/\([^)]*\)/).map(x => x.replace(/[^a-zа-я0-9]+/g, ' ').trim());
  return new RegExp(
    '^' +
      parts
        .filter((x, i) => x || i)
        .join('(?: ?[a-zа-я0-9]+){0,3} ?')
        .replace(/\s+/g, ' ') +
      '$'
  );
};
// слова без окончания множественного числа: Allies → ally, Contacts → contact
const stem = w => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
const words = n => n.split(' ').filter(Boolean).map(stem);
// общий заголовок для названия: все слова заголовка есть в названии, название длиннее не больше чем на слово
// (Wealth — Average Wealth, Allies — Ally)
const near = (name, head) => {
  const L = words(name),
    S = words(head);
  if (!L.length || !S.length) return false;
  return L.length >= S.length && L.length - S.length <= 1 && S.every(w => L.includes(w)) && S.join('').length >= 4;
};
// расстояние правки (опечатка в имени: Partial Petrification / Petrifaction)
const dist = (a, b) => {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
};

// основной размер текста страницы — по числу букв
function bodyOf(P) {
  const w = new Map();
  for (const [s, sz] of P.it) if (s.trim()) w.set(sz, (w.get(sz) || 0) + s.length);
  let best = 0,
    bs = 9;
  for (const [sz, c] of w) if (c > best) [best, bs] = [c, sz];
  // основной шрифт — самый частый при основном размере (остальные — выделение: «Cost:», «Стоимость:»)
  const f = new Map();
  for (const [s, sz, , , fn] of P.it) if (Math.abs(sz - bs) < 0.4 && s.trim()) f.set(fn, (f.get(fn) || 0) + s.length);
  let bf = '',
    fc = 0;
  for (const [fn, c] of f) if (c > fc) [fc, bf] = [c, fn];
  const it = P.it.find(x => x[4] === bf);
  return { size: bs, font: bf, style: it ? it[6] || 0 : 0 };
}

// колонтитулы и номера страниц: крупный текст у края страницы
const isMargin = (P, x, body) => x[1] >= body * 1.2 && (x[3] < 50 || x[3] > P.h - 50);

// группы крупного текста (заголовки) на странице: [{ i, j, text, size }]
function heads(P, body) {
  const out = [];
  for (let i = 0; i < P.it.length; i++) {
    const x = P.it[i];
    // малый заголовок — жирная строка чуть крупнее текста (причуды Basic Set: «Attentive»)
    const minor = x[1] < body * 1.25;
    // значки и числа крупным шрифтом («2», «3/1» у черт в «GURPS 4е») — не заголовки
    if ((minor && (x[1] < body * 1.08 || !(x[6] & 1))) || !/\p{L}/u.test(x[0]) || isMargin(P, x, body)) continue;
    let j = i,
      t = x[0],
      sc = false;
    for (;;) {
      const n = P.it[j + 1];
      if (!n) break;
      if (Math.abs(n[1] - x[1]) < 0.3) {
        j++;
        t += P.it[j - 1][5] || (!/\s$/.test(t) && !/^\s/.test(n[0])) ? ' ' + n[0] : n[0];
        continue;
      }
      // капитель Basic Set: крупная первая буква и остальное помельче на той же строке («D» + «o » + «N» + «othing»)
      if (!minor && !P.it[j][5] && n[4] === P.it[j][4] && n[1] >= body * 1.25 && Math.abs(n[3] - P.it[j][3]) < 3) {
        j++;
        t += n[0];
        sc = true;
        continue;
      }
      break;
    }
    // в капители буквы бывают разбиты пробелами: «Atta C k» → «AttaCk»
    if (sc) t = t.replace(/(?<=\p{L}) (\p{L}) (?=\p{L})/gu, '$1').replace(/(?<=\p{L}) (\p{L})$/u, '$1');
    out.push({ i, j, text: t, size: x[1], minor });
    i = j;
  }
  return out;
}

// первые буквы текста после заголовка (английское имя под русским в «Магии»)
function after(P, j) {
  let t = '';
  const h = P.it[j],
    f = P.it.slice(j + 1).find(x => x[0].trim());
  // только мелкая строка прямо под заголовком
  if (!h || !f || f[1] >= h[1] - 0.5 || f[3] >= h[3] || h[3] - f[3] > 25) return '';
  for (let k = j + 1; k < P.it.length && t.length < 60; k++) {
    t += P.it[k][0];
    if (P.it[k][5] && t.trim()) break;
  }
  return t;
}

// статья: names — названия для поиска заголовка (русское и английское), pages — страницы PDF по порядку
// (первая — по ссылке, дальше — продолжение). opts.spell — статья заклинания: после «Требований» идет только блок «Предмет»,
// дальше на странице уже чужой текст (рассказ, врезка перед новой главой). Результат: { page, paras: [{ k: 'c'|'', r: [[текст, выделение]] }] } или null
async function article(file, pages, names, cacheDir, opts = {}) {
  const want = new Set(names.map(norm).filter(Boolean)),
    // «Divination: Astrology» — общая статья «Divination»
    want2 = new Set(names.map(n => norm(String(n).split(':')[0])).filter(Boolean));
  pages = [...pages];
  const P0 = [];
  for (const n of pages) P0.push(await pageItems(file, n, cacheDir));
  // начало: заголовок с названием на первых двух страницах; сначала точное совпадение (или английское имя под русским),
  // затем общая статья с подстановкой, название до двоеточия, опечатка в одну-две буквы
  const W = [...want],
    find = idx => {
      let cand = [];
      for (const p of idx) {
        const P = P0[p];
        if (!P) continue;
        for (const h of heads(P, bodyOf(P).size)) {
          const a = after(P, h.j);
          cand.push({ p, h, n: norm(h.text).replace(/( [1-4])+$/, ''), sub: norm(a), w: wild(h.text), ws: wild(a) });
        }
      }
      return (
        cand.find(c => !c.h.minor && (want.has(c.n) || want.has(c.sub))) ||
        cand.find(c => c.h.minor && want.has(c.n)) ||
        ((cand = cand.filter(c => !c.h.minor)) &&
          (cand.find(c => (c.w && W.some(n => c.w.test(n))) || (c.ws && W.some(n => c.ws.test(n)))) ||
            cand.find(c => want2.has(c.n) && (c.gen = true)) ||
            cand.find(c => W.some(n => n.length >= 10 && Math.abs(n.length - c.n.length) <= 2 && dist(n, c.n) <= 2)))) ||
        // общий заголовок на странице по ссылке: «Allies» для Ally, «Wealth» для Average Wealth, «Reputation» для Bad Reputation
        cand.find(c => c.p === idx[0] && W.some(n => near(n, c.n)))
      );
    };
  // запись внутри общей статьи: абзац с выделенной подписью «Broadsword (DX/Average):», «Breakfall Plants.»,
  // «Длинные когти (Long Talons):» — берется этот абзац (и следующие без своей подписи)
  const inline = idx => {
    for (const p of idx) {
      const P = P0[p];
      if (!P) continue;
      const B = bodyOf(P);
      let nl = true;
      for (let k = 0; k < P.it.length; k++) {
        const x = P.it[k];
        if (nl && x[0].trim()) {
          nl = false;
          let t = '';
          for (let m = k; m < P.it.length && t.length < 80; m++) {
            const y = P.it[m];
            if (y[0].trim() && (y[6] === B.style || Math.abs(y[1] - B.size) > 0.6)) break;
            t += y[0];
            if (y[5]) break;
          }
          // продолжение строки после подписи: «Heights» + « (Acrophobia): …» — название в скобках сразу за подписью
          let rest = '';
          for (let m = k; m < P.it.length && rest.length < 60; m++) {
            rest += P.it[m][0];
            if (P.it[m][5]) break;
          }
          const n = norm(t),
            n0 = norm(t.split('(')[0]),
            pm = t ? rest.slice(t.length).match(/^\s*\(([^)]*)\)/) || t.match(/\(([^)]*)\)/) : null,
            inner = norm(pm ? pm[1] : '');
          if (n && W.some(w => n === w || inner === w || (t.includes('(') && n0 === w)))
            return { p, inline: true, h: { i: k, j: k - 1, size: B.size } };
        }
        if (x[5]) nl = true;
      }
    }
    return null;
  };
  let hit = find([0, 1]) || inline([0, 1]);
  // общая статья могла начаться страницей раньше (Divination, M108–109)
  if (!hit && pages[0] > 1) {
    pages.unshift(pages[0] - 1);
    P0.unshift(await pageItems(file, pages[0], cacheDir));
    hit = find([0]);
  }
  const pi = hit ? hit.p : -1,
    st = hit ? hit.h : null;
  if (pi < 0) return null;
  const headSize = st.size,
    paras = [];
  let cur = null;
  const push = (txt, em, k, indent) => {
    if (!cur || cur.k !== k || indent) {
      cur = { k, r: [] };
      paras.push(cur);
    }
    const L = cur.r[cur.r.length - 1];
    if (L && L[1] === em) L[0] += txt;
    else cur.r.push([txt, em]);
  };
  let ended = false,
    // разметка заклинания: были «Требования», идет блок «Предмет», в нем уже была цена создания
    pre = false,
    item = false,
    itemDone = false;
  const PRE = /^\s*(prerequisites?|требовани[ея])\s*:/i,
    MADE = /cost to create|стоимость создания/i;
  for (let p = pi; p < P0.length && !ended; p++) {
    const P = P0[p];
    if (!P) break;
    const B = bodyOf(P);
    // продолжение на следующей странице начинается вверху колонки; иначе там уже другое (рассказ, врезка, новая глава)
    if (p > pi) {
      if (opts.spell && itemDone) break;
      // запись внутри статьи переходит на следующую страницу, только если оборвана на полуслове
      if (hit.inline && /[.!?)»”]\s*$/.test(cur ? cur.r.map(r => r[0]).join('') : '.')) break;
      let top = 0;
      for (const x of P.it) if (x[0].trim() && !isMargin(P, x, B.size) && Math.abs(x[1] - B.size) < 0.6) top = Math.max(top, x[3]);
      const f = P.it.find(x => x[0].trim() && !isMargin(P, x, B.size));
      if (!f || f[3] < top - 15) break;
      // первая страница новой главы (огромное название) — статья кончилась на предыдущей
      if (P.it.some(x => x[1] >= headSize * 2.5 && x[3] > P.h * 0.6 && x[0].trim() && !isMargin(P, x, B.size))) break;
    }
    // строки страницы (без колонтитулов): x и y первой непустой записи
    const lines = [];
    let ln = null;
    const hy = P.it[st.i] ? P.it[st.i][3] : -1;
    let onHead = p === pi && !hit.inline;
    for (let k = p === pi ? st.j + 1 : 0; k < P.it.length; k++) {
      const x = P.it[k];
      if (isMargin(P, x, B.size)) continue;
      // значки и прочее на строке заголовка (типы черт в Basic Set) — не текст статьи
      if (onHead) {
        if (Math.abs(x[3] - hy) < 3 && !x[5]) continue;
        onHead = false;
        if (Math.abs(x[3] - hy) < 3) continue;
      }
      if (!ln) lines.push((ln = { it: [], x: null, y: null }));
      ln.it.push(x);
      if (ln.x == null && x[0].trim()) [ln.x, ln.y] = [x[2], x[3]];
      if (x[5]) ln = null;
    }
    let L0 = lines.filter(l => l.x != null);
    // в некоторых PDF текст статьи записан в поток раньше заголовка: если строка сразу за заголовком в потоке не под ним,
    // статья начинается со строки страницы, которая прямо под заголовком
    if (p === pi && !hit.inline && L0.length) {
      const hx = P.it[st.i][2],
        under = l => l.y < hy && hy - l.y < 45 && l.x >= hx - 5 && l.x - hx < 260,
        f0 = L0[0];
      if (!under(f0)) {
        const all = [];
        let l2 = null;
        for (let k = 0; k < P.it.length; k++) {
          const x = P.it[k];
          if ((k >= st.i && k <= st.j) || isMargin(P, x, B.size) || Math.abs(x[3] - hy) < 3) continue;
          if (!l2) all.push((l2 = { it: [], x: null, y: null }));
          l2.it.push(x);
          if (l2.x == null && x[0].trim()) [l2.x, l2.y] = [x[2], x[3]];
          if (x[5]) l2 = null;
        }
        const A2 = all.filter(l => l.x != null),
          k2 = A2.findIndex(under);
        if (k2 >= 0) L0 = A2.slice(k2);
      }
    }
    // текст статьи идет по колонке сверху вниз и в следующую колонку правее; строка левее или выше в той же колонке —
    // врезка или рассказ посреди потока текста: пропускается, статья продолжается после нее
    // на странице заголовка колонка — по заголовку; строки класса («Regular», «Обычное») бывают прижаты вправо и колонку не задают
    let colX = p === pi ? P.it[st.i][2] : null,
      lastY = p === pi ? P.it[st.i][3] : Infinity,
      prevX = null,
      left = false;
    // заголовки того же размера на странице: если такой стоит в колонке статьи ниже последней строки, статья на нем кончилась,
    // даже когда в потоке PDF он записан раньше текста («GURPS 4е»: иначе статья уходит на следующую страницу во врезку)
    const HS = hit.inline
        ? []
        : heads(P, B.size)
            .filter(h => h.size > headSize - 0.6 && !(p === pi && h.i >= st.i && h.i <= st.j))
            .map(h => [P.it[h.i][2], P.it[h.i][3]]),
      headBelow = (y0, y1) => colX != null && HS.some(([hx, hy]) => Math.abs(hx - colX) <= 6 && hy < y0 - 1 && hy > y1);
    for (let li = 0; li < L0.length && !ended; li++) {
      const l = L0[li],
        f = l.it.find(x => x[0].trim()),
        big = f[1] > B.size * 1.08,
        dx = colX == null ? 0 : l.x - colX;
      if (colX != null && lastY !== Infinity && Math.abs(dx) <= 30 && l.y < lastY && headBelow(lastY, l.y)) {
        ended = true;
        break;
      }
      if (colX != null) {
        // строка левее — чужой блок; строка той же колонки через большой просвет сразу после чужого блока — тоже чужой блок
        // ниже статьи (раздел на всю ширину, техники). Просвет без чужого блока перед ним — картинка посреди статьи
        if (dx < -30) {
          left = true;
          continue;
        }
        if (Math.abs(dx) <= 30 && (l.y > lastY + 2 || (left && lastY - l.y > 34))) continue;
        if (big && Math.abs(dx) <= 30 && l.y > lastY + 2) continue;
        // строка класса правее колонки — только сразу под текущим местом статьи («Regular» у заголовка, «Hard» у техники ниже — чужое)
        if (big && dx > 30 && Math.abs(f[1] - headSize) >= 0.6 && (l.y > lastY + 2 || lastY - l.y > 40)) continue;
        if (dx > 30 && !big) prevX = null;
      }
      if (!big || Math.abs(f[1] - headSize) < 0.6) colX = colX == null || dx > 30 ? l.x : Math.min(colX, l.x);
      lastY = l.y;
      left = false;
      const nl1 = L0[li + 1],
        nx = nl1 && Math.abs(nl1.x - l.x) <= 30 && nl1.y < l.y ? nl1.x : null,
        ind = v => v != null && l.x - v >= 5 && l.x - v <= 24,
        lineInd = ind(prevX) || ind(nx);
      prevX = l.x;
      let newLine = true,
        brk = false;
      const nb = l.it.filter(x => x[0].trim());
      for (const x of l.it) {
        const [s, sz] = x;
        if (!s.trim()) {
          if (!newLine && cur) push(s, cur.r.length ? cur.r[cur.r.length - 1][1] : 0, cur.k, false);
          continue;
        }
        // запись внутри статьи кончается на любом заголовке
        if (hit.inline && sz > B.size * 1.2) {
          ended = true;
          break;
        }
        // следующий заголовок того же размера — конец статьи; более крупный (врезка, глава) — конец текста на этой странице
        if (!hit.inline && Math.abs(sz - headSize) < 0.6) {
          ended = true;
          break;
        }
        if (!hit.inline && sz > headSize + 0.6) {
          brk = true;
          break;
        }
        const k1 = sz > B.size * 1.08 ? 'c' : '',
          em = k1 ? 0 : x[6] !== B.style && Math.abs(sz - B.size) < 0.6 ? x[6] || 0 : 0;
        // новый абзац: отступ строки, смена вида (класс, «Предмет»), строка с выделенной подписью «Cost:», «Стоимость:»
        const lab = em && s.length < 40 && /^\s*[A-ZА-ЯЁ]/.test(s) && (/[:.]\s*$/.test(s) || /^\s*:/.test((nb[1] || [''])[0])),
          indent = newLine && (lineInd || lab || /^\s*[•●■]/.test(s));
        if (newLine && cur && !indent && cur.k === k1) {
          // перенос строки: «изме-» + «нить» → «изменить»; иначе пробел
          const L = cur.r[cur.r.length - 1];
          // (в «GURPS 4е» дефис — отдельная запись у края колонки)
          const prev = cur.r.map(r => r[0]).join('');
          if (L && /[a-zа-яё]-\s*$/i.test(prev) && /^[a-zа-яё]/.test(s)) {
            L[0] = L[0].replace(/-\s*$/, '');
            if (!L[0]) cur.r.pop();
          } else if (L && !/\s$/.test(L[0])) push(' ', L[1], k1, false);
        }
        const np = newLine && (indent || !cur || cur.k !== k1);
        // следующая запись со своей подписью или подзаголовок
        if (hit.inline && np && paras.length && (lab || em || k1 === 'c')) {
          ended = true;
          break;
        }
        // общая статья (Divination): у каждого варианта свои «Требования» — разметка заклинания не годится
        if (np && opts.spell && !hit.gen && pre) {
          if (k1 === 'c') {
            if (item) {
              ended = true;
              break;
            }
            item = true;
          } else if (!item || (itemDone && !/^\s*\([a-zа-я]\)/i.test(s))) {
            ended = true;
            break;
          }
        }
        push(s, em, k1, np);
        if (np && PRE.test(s)) pre = true;
        if (item && MADE.test(cur.r.map(r => r[0]).join(''))) itemDone = true;
        newLine = false;
      }
      if (brk) break;
    }
    if (!ended && colX != null && lastY !== Infinity && headBelow(lastY, -1)) ended = true;
  }
  // чистка пробелов
  for (const a of paras) for (const r of a.r) r[0] = r[0].replace(/\s+/g, ' ');
  const out = paras.filter(a => a.r.some(r => r[0].trim()));
  for (const a of out) {
    a.r[0][0] = a.r[0][0].replace(/^\s+/, '');
    const L = a.r[a.r.length - 1];
    L[0] = L[0].replace(/\s+$/, '');
  }
  // английское имя под русским заголовком («Exchange Bodies (VH)») — уже в заголовке карточки
  if (out.length && !hit.inline) {
    const t0 = out[0].r.map(r => r[0]).join('');
    if (want.has(norm(t0)) || (wild(t0) && W.some(n => wild(t0).test(n)))) out.shift();
    else if (out[0].k === 'c') {
      // «360° Vision 25 очков» → «25 очков»
      const R = out[0].r[0],
        nm = W.find(n => /^[a-z]/.test(n) && norm(R[0]).startsWith(n + ' '));
      if (nm) {
        const words0 = nm.split(' ').length;
        let cut = 0,
          seen = 0;
        const m = R[0].match(/[\p{L}\p{N}]+/gu) || [];
        for (const w of m) {
          if (seen >= words0) break;
          cut = R[0].indexOf(w, cut) + w.length;
          seen++;
        }
        R[0] = R[0].slice(cut).replace(/^[\s:.,]+/, '');
      }
    }
  }
  // запись по подписи без текста (слово курсивом посреди чужой статьи) — не она
  if (hit.inline && plain({ paras: out }).length < Math.max(...W.map(n => n.length)) + 30) return null;
  return out.length ? { page: pages[pi], paras: out } : null;
}

// текст для поиска: статья целиком одной строкой
const plain = A => (A ? A.paras.map(a => a.r.map(r => r[0]).join('')).join('\n') : '');

module.exports = { article, pageItems, plain, norm, heads, bodyOf };
