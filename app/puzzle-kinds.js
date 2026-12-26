// Головоломки-замки (решение автора 26.12.2026 по Puzzle Locks: «можно»): девять видов — правила без экрана.
// Вид: { name, about, def — настройки ведущего по умолчанию, make(o) → { pub, ans } — что видит игрок и что известно только
// ведущему, ok(z, given) — верен ли ответ }. Ответ игрока — строка. Окна — puzzle.js, рисунок поля — puzzle-ui.js,
// место на столе — table-puz.js. VTT Workshop © Sardor Isakhodjaev
const rnd = n => Math.floor(Math.random() * n);
const mix = L => {
  const a = [...L];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const up = s => String(s || '').toUpperCase().replace(/Ё/g, 'Е'); // prettier-ignore
const clean = s => up(s).replace(/[^0-9A-ZА-Я]/g, '');
const RU = 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
  EN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  NUM = '0123456789';
const abcOf = s => (/^\d+$/.test(s) ? NUM : /^[A-Z]+$/.test(s) ? EN : /^[А-Я]+$/.test(s) ? RU : [...new Set((NUM + EN + RU).split('').filter(c => (/\d/.test(s) && NUM.includes(c)) || (/[A-Z]/.test(s) && EN.includes(c)) || (/[А-Я]/.test(s) && RU.includes(c))))].join('')); // prettier-ignore
const need = (c, text) => {
  if (!c) throw new Error(text);
};

// ---------- судоку ----------
const BOX = { 4: [2, 2], 6: [2, 3], 9: [3, 3] }; // строк и столбцов в блоке
function fits(g, n, i, v) {
  const [br, bc] = BOX[n],
    r = Math.floor(i / n),
    c = i % n,
    r0 = r - (r % br),
    c0 = c - (c % bc);
  for (let k = 0; k < n; k++) {
    if (g[r * n + k] === v || g[k * n + c] === v) return false;
    if (g[(r0 + Math.floor(k / bc)) * n + c0 + (k % bc)] === v) return false;
  }
  return true;
}
// сколько решений у поля (не больше lim); первое найденное остается в out. Сначала самые тесные клетки
function solve(g, n, lim, out) {
  let best = -1,
    opts = null;
  for (let i = 0; i < n * n; i++) {
    if (g[i]) continue;
    const L = [];
    for (let v = 1; v <= n; v++) if (fits(g, n, i, v)) L.push(v);
    if (!opts || L.length < opts.length) [best, opts] = [i, L];
    if (!L.length) return 0;
  }
  if (best < 0) {
    if (out && !out.length) out.push(...g);
    return 1;
  }
  let k = 0;
  for (const v of mix(opts)) {
    g[best] = v;
    k += solve(g, n, lim - k, out);
    g[best] = 0;
    if (k >= lim) break;
  }
  return k;
}
function sudoku(n, left) {
  const full = [];
  solve(Array(n * n).fill(0), n, 1, full);
  const g = [...full];
  let have = n * n;
  for (const i of mix(g.map((_, k) => k))) {
    if (have <= left) break;
    const v = g[i];
    g[i] = 0;
    if (solve([...g], n, 2) !== 1) g[i] = v;
    else have--;
  }
  return { given: g, full };
}
// соседние плитки пустой клетки
const near = (e, n) => [e % n ? e - 1 : -1, e % n < n - 1 ? e + 1 : -1, e - n, e + n].filter(i => i >= 0 && i < n * n);
const NOTES = ['До', 'Ре', 'Ми', 'Фа', 'Соль', 'Ля', 'Си', 'До'];
const parseNotes = s =>
  String(s || '')
    .split(/[\s,;-]+/)
    .filter(Boolean)
    .map(x => {
      if (/^[1-8]$/.test(x)) return Number(x) - 1;
      const i = NOTES.findIndex(q => q.toLowerCase() === x.toLowerCase());
      return i;
    });
const pairsOf = s =>
  String(s || '')
    .split('\n')
    .map(l => l.split('=').map(x => x.trim()))
    .filter(p => p.length === 2 && p[0] && p[1]);

const KINDS = {
  code: {
    name: 'Код',
    about: 'Кодовый замок: цифры или буквы',
    def: { code: '' },
    make(o) {
      const s = clean(o.code);
      need(s.length > 0 && s.length <= 12, 'Впиши код: от 1 до 12 цифр или букв');
      return { pub: { n: s.length, abc: abcOf(s) }, ans: s };
    },
    ok: (z, g) => clean(g) === z.ans,
  },
  cryptex: {
    name: 'Криптекс',
    about: 'Цилиндр с буквенными кольцами, сложить слово',
    def: { word: '' },
    make(o) {
      const s = clean(o.word),
        abc = abcOf(s);
      need(s.length > 1 && s.length <= 10, 'Впиши слово: от 2 до 10 букв');
      let start = '';
      do start = [...s].map(() => abc[rnd(abc.length)]).join('');
      while (start === s);
      return { pub: { n: s.length, abc, start }, ans: s };
    },
    ok: (z, g) => clean(g) === z.ans,
  },
  rings: {
    name: 'Кольца',
    about: 'Повернуть кольца, чтобы рисунок сошелся',
    def: { n: 4, link: false, img: '' },
    make(o) {
      const n = Math.max(2, Math.min(6, Number(o.n) || 4)),
        seg = 12;
      let start;
      // сцепленные кольца перемешиваются теми же ходами, которыми их собирают: решение есть всегда
      do {
        start = Array(n).fill(0);
        for (let k = 0; k < n * 3; k++) {
          const i = rnd(n),
            d = 1 + rnd(seg - 1);
          start[i] = (start[i] + d) % seg;
          if (o.link && i + 1 < n) start[i + 1] = (start[i + 1] + d) % seg;
        }
      } while (start.every(v => !v));
      return { pub: { n, seg, link: !!o.link, start, img: o.img || '' }, ans: '' };
    },
    ok: (z, g) => String(g).split(',').length === z.pub.n && String(g).split(',').every(v => v === '0'), // prettier-ignore
  },
  levers: {
    name: 'Тумблеры',
    about: 'Каждый тумблер переключает и соседние, поднять все',
    def: { n: 5 },
    make(o) {
      const n = Math.max(3, Math.min(9, Number(o.n) || 5));
      let s;
      do {
        s = Array(n).fill(1);
        for (let i = 0; i < n; i++) if (rnd(2)) for (const j of [i - 1, i, i + 1]) if (j >= 0 && j < n) s[j] ^= 1;
      } while (s.every(Boolean));
      return { pub: { n, start: s }, ans: '' };
    },
    ok: (z, g) => String(g) === '1'.repeat(z.pub.n),
  },
  fifteen: {
    name: 'Пятнашки',
    about: 'Сдвигать плитки, пока не встанут по порядку',
    def: { n: 3, img: '' },
    make(o) {
      const n = Number(o.n) === 4 ? 4 : 3,
        s = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
      let e = n * n - 1,
        was = -1;
      for (let k = 0; k < n * n * 20 || s.every((v, i) => v === (i + 1) % (n * n)); k++) {
        const L = near(e, n).filter(i => i !== was),
          j = L[rnd(L.length)];
        [s[e], s[j]] = [s[j], 0];
        [was, e] = [e, j];
      }
      return { pub: { n, start: s, img: o.img || '' }, ans: '' };
    },
    ok: (z, g) => String(g) === Array.from({ length: z.pub.n ** 2 }, (_, i) => (i + 1) % z.pub.n ** 2).join(','),
  },
  sudoku: {
    name: 'Судоку',
    about: 'Поле 4×4, 6×6 или 9×9 с одним решением',
    def: { n: 4, lvl: 'mid' },
    make(o) {
      const n = BOX[o.n] ? Number(o.n) : 4,
        left = Math.round(n * n * ({ easy: 0.55, hard: 0.32 }[o.lvl] || 0.42)),
        { given, full } = sudoku(n, left);
      return { pub: { n, box: BOX[n], given }, ans: full.join('') };
    },
    ok: (z, g) => String(g) === z.ans,
  },
  letters: {
    name: 'Пропущенные буквы',
    about: 'Вписать буквы, которых нет в тексте',
    def: { text: '' },
    make(o) {
      const src = String(o.text || '').slice(0, 400),
        cells = [];
      let ans = '',
        hid = false;
      for (const c of src) {
        if (c === '[') hid = true;
        else if (c === ']') hid = false;
        else if (hid && clean(c)) {
          cells.push(0);
          ans += clean(c);
        } else cells.push(c);
      }
      need(ans, 'Возьми пропущенные буквы в скобки: г[о]л[о]с');
      need(ans.length <= 60, 'Пропущенных букв больше 60');
      return { pub: { cells }, ans };
    },
    ok: (z, g) => clean(g) === z.ans,
  },
  notes: {
    name: 'Ноты',
    about: 'Повторить мелодию на восьми клавишах',
    def: { mel: '', hear: true },
    make(o) {
      const L = parseNotes(o.mel);
      need(L.length > 1 && L.length <= 24 && !L.includes(-1), 'Мелодия — от 2 до 24 нот: До Ми Соль или 1 3 5');
      return { pub: { n: L.length, mel: o.hear ? L : null }, ans: L.join('') };
    },
    ok: (z, g) => String(g) === z.ans,
  },
  pairs: {
    name: 'Пары',
    about: 'Соединить слева и справа то, что подходит друг другу',
    def: { rows: '' },
    make(o) {
      const L = pairsOf(o.rows);
      need(L.length > 1 && L.length <= 10, 'Нужно от 2 до 10 пар, каждая строкой: солнце = день');
      let r;
      const idx = L.map((_, i) => i);
      do r = mix(idx);
      while (r.every((v, i) => v === i));
      const rows = mix(L);
      return { pub: { l: rows.map(p => p[0]), r: r.map(i => rows[i][1]) }, ans: rows.map(p => p[1]).join('\n') };
    },
    // ответ — номера правых по порядку левых; одинаковые правые подходят друг за друга
    ok(z, g) {
      const A = String(g).split(',').map(Number),
        want = z.ans.split('\n');
      return A.length === want.length && new Set(A).size === A.length && A.every((i, k) => z.pub.r[i] === want[k]);
    },
  },
};
// собрать головоломку: b = { k, title, hint, max, open, o }; ошибка настроек — исключение с текстом для ведущего
function build(b, id) {
  const { pub, ans } = KINDS[b.k].make(b.o);
  return { id, k: b.k, title: String(b.title || '').slice(0, 120), hint: String(b.hint || '').slice(0, 600), max: Math.max(0, Number(b.max) || 0), tries: 0, open: b.open !== false, o: b.o, pub, ans }; // prettier-ignore
}
const check = (z, given) => !!(z && KINDS[z.k] && KINDS[z.k].ok(z, String(given ?? '').slice(0, 400)));
export { KINDS, NOTES, build, check, near, solve, parseNotes, pairsOf, clean };
