import { G$, reg } from './reg.js';
import { $, Dice, esc, icon, rollExpr, toast, toastUndo, uid } from './util.js';
import { need } from './lazy.js';
// «Таблицы»: случайные таблицы ведущего. Хранятся в kv «rtables»: { tables: [{ id, name, mode, dice, rows }] }.
// rows — текст, по строке на вариант: «3 | Волки» (вес 3) или, в режиме диапазонов, «1-3 | Волки» (выпало на кубах 1–3).
// В тексте строки: [[Название]] — бросок по другой таблице (до 5 вложений), [2d6+1] — бросок кубов.
// Итог уходит в чат с текущим режимом видимости чата. Обмен: JSON (все таблицы или одна) и CSV («вес;текст»).
// Родственное: генераторы хроники кампании (chron-views.js) — их можно скопировать сюда кнопкой «Из хроники».
// VTT Workshop © Sardor Isakhodjaev
reg({ RTables: () => RTables });
const KEY = 'rtables';
let D = null,
  sel = '',
  last = null;
async function load() {
  if (!D) {
    const v = await api.kvGet(KEY, null);
    D = v && Array.isArray(v.tables) ? v : { tables: [] };
  }
  return D;
}
let saveT = 0;
const save = () => {
  clearTimeout(saveT);
  saveT = setTimeout(() => ((saveT = 0), api.kvSet(KEY, D)), 200);
};
// дописать отложенное (закрытие окна, уход с экрана)
function flush() {
  if (!saveT) return;
  clearTimeout(saveT);
  saveT = 0;
  return api.kvSet(KEY, D);
}
// данные поменяли в другом окне: при следующем открытии таблицы читаются заново, а не из памяти этого окна
function reload() {
  if (!saveT) D = null;
}
// пустые заготовки: названия нейтральные, строки — только примеры записи
const EX = [
  '1 | Пример: замени эту строку своим текстом',
  '2 | Пример: строка с весом 2 выпадает вдвое чаще',
  '1 | Пример: бросок кубов внутри строки — [1d6]',
].join('\n');
const STARTERS = ['Встречи', 'Добыча', 'Погода', 'Слухи'];
// разбор строк: { rows: [{ w, a, b, t }], bad: номера строк с ошибкой }
function parse(tb) {
  const rows = [],
    bad = [];
  String(tb.rows || '')
    .split(/\r?\n/)
    .forEach((s, i) => {
      s = s.trim();
      if (!s) return;
      const m = s.match(/^([^|]*)\|\s*(.+)$/),
        head = m ? m[1].trim() : '',
        t = m ? m[2].trim() : s;
      if (tb.mode === 'range') {
        const r = head.match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
        if (!r) return void bad.push(i + 1);
        const a = Number(r[1]),
          b = Number(r[2] || r[1]);
        rows.push({ a: Math.min(a, b), b: Math.max(a, b), t });
      } else {
        const w = head === '' ? 1 : Number(head.replace(',', '.'));
        if (!(w >= 0)) return void bad.push(i + 1);
        rows.push({ w, t });
      }
    });
  return { rows, bad };
}
const byName = n => D.tables.find(x => x.name.trim().toLowerCase() === String(n).trim().toLowerCase());
// один бросок по таблице: текст итога с раскрытыми вложениями
function pick(tb, depth = 0) {
  const { rows } = parse(tb);
  if (!rows.length) return '— (таблица пуста)';
  let r;
  if (tb.mode === 'range') {
    let n;
    try {
      n = rollExpr(tb.dice || '1d100').total;
    } catch (e) {
      return '— (не понял кубы таблицы: ' + (tb.dice || '') + ')';
    }
    r = rows.find(x => n >= x.a && n <= x.b);
    if (!r) return `— (на кубах ${n}: такой строки нет)`;
    return `(${n}) ` + expand(r.t, depth);
  }
  const tot = rows.reduce((a, x) => a + x.w, 0);
  if (!tot) return '— (все веса нулевые)';
  let x = Math.random() * tot;
  r = rows[rows.length - 1];
  for (const q of rows) {
    x -= q.w;
    if (x <= 0) {
      r = q;
      break;
    }
  }
  return expand(r.t, depth);
}
function expand(text, depth) {
  return String(text)
    .replace(/\[\[([^\]]+)\]\]/g, (m, n) => {
      const tb = byName(n);
      if (!tb) return `[нет таблицы «${n.trim()}»]`;
      return depth >= 5 ? '[слишком глубокая вложенность]' : pick(tb, depth + 1);
    })
    .replace(/\[(\d*d\d+(?:\s*[+-]\s*\d+)?)\]/gi, (m, ex) => {
      try {
        return String(rollExpr(ex.replace(/\s+/g, '')).total);
      } catch (e) {
        return m;
      }
    });
}
// строка в чат: видимость — как у бросков чата сейчас; auto — бросила зона, путь или команда, а не кнопка «В чат»: у ведущего
// итог (какие твари выпали) видит только он, игрокам — кнопкой «Открыть всем» в записи (замечание автора 27.12.2026)
const mine = () => !(G$.Net && G$.Net.status && ((G$.Net.status() || {}).client || {}).on);
const tell = (name, out, auto) =>
  G$.Chat &&
  G$.Chat.add({
    kind: 'sys',
    who: 'Таблица: ' + name,
    text: out.join('\n'),
    ...(auto && mine() ? { vis: 'gm', q: 1 } : { vis: Dice.vis || 'open' }),
  });
// бросок: из зоны, команды и событий пути — сразу в чат ведущего; из окна «Таблицы» и с экрана ведущего (chat = false) итог остается
// там, в чат — кнопкой «В чат» (замечание автора 27.12.2026)
async function roll(idOrName, n = 1, chat = true) {
  await load();
  const tb = D.tables.find(x => x.id === idOrName) || byName(idOrName);
  if (!tb) return null;
  const out = Array.from({ length: n }, () => pick(tb));
  if (chat) await tell(tb.name, out, true);
  last = { id: tb.id, out };
  return out;
}
// новая таблица по весам из готовых строк (генераторы rgen.js: «В мои таблицы»)
async function add(base, rows) {
  await load();
  let name = base;
  for (let n = 2; byName(name); n++) name = `${base} ${n}`;
  const t = { id: uid(), name, mode: 'weight', dice: '1d100', rows };
  D.tables.push(t);
  sel = t.id;
  save();
  // открытое окно «Таблицы» показывает новую таблицу
  document.dispatchEvent(new CustomEvent('rtables-add'));
  return t;
}
// ---------- обмен ----------
const toCsv = tb =>
  parse(tb)
    .rows.map(r => `${tb.mode === 'range' ? (r.a === r.b ? r.a : r.a + '-' + r.b) : r.w};"${r.t.replace(/"/g, '""')}"`)
    .join('\r\n');
function fromCsv(name, text) {
  const rows = [];
  let range = false;
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^\s*"?([^;,\t"]*)"?\s*[;,\t]\s*(.*)$/);
    let head = m ? m[1].trim() : '',
      t = (m ? m[2] : line).trim();
    if (/^".*"$/.test(t)) t = t.slice(1, -1).replace(/""/g, '"');
    // строка заголовка («вес;текст») и строки без числа в начале: число не распознано — вес 1, вся строка — текст
    if (m && !/^\d+([.,]\d+)?$|^\d+\s*[-–—]\s*\d+$/.test(head)) {
      if (!rows.length && /вес|weight|диапазон|range|бросок|roll/i.test(head)) continue;
      head = '';
      t = line.trim();
    }
    if (/[-–—]/.test(head)) range = true;
    rows.push((head ? head + ' | ' : '') + t);
  }
  return {
    id: uid(),
    name: name.replace(/\.(csv|txt)$/i, '') || 'Таблица',
    mode: range ? 'range' : 'weight',
    dice: '1d100',
    rows: rows.join('\n'),
  };
}
const clean = t => ({
  id: uid(),
  name: String(t.name || 'Таблица').slice(0, 80),
  mode: t.mode === 'range' ? 'range' : 'weight',
  dice: String(t.dice || '1d100').slice(0, 20),
  rows: String(t.rows || '').slice(0, 20000),
});
async function importFile() {
  const f = await api.openText(['json', 'csv', 'txt']);
  if (!f) return 0;
  let add = [];
  if (/\.json$/i.test(f.name || '') || /^\s*[[{]/.test(f.text)) {
    let j;
    try {
      j = JSON.parse(f.text);
    } catch (e) {
      toast('Файл не читается как JSON', 'bad');
      return 0;
    }
    const L = Array.isArray(j) ? j : Array.isArray(j.tables) ? j.tables : j.name && j.rows !== undefined ? [j] : [];
    add = L.filter(t => t && typeof t === 'object').map(clean);
  } else add = [fromCsv(f.name || 'Таблица', f.text)];
  if (!add.length) {
    toast('В файле нет таблиц', 'bad');
    return 0;
  }
  D.tables.push(...add);
  sel = add[0].id;
  save();
  toast('Добавлено таблиц: ' + add.length);
  return add.length;
}
// генераторы хроники всех кампаний — копией (сами генераторы не меняются)
async function fromChron() {
  if (!G$.Lore) return 0;
  await G$.Lore.ensure();
  let n = 0;
  for (const b of G$.Lore.books().filter(x => x.kind === 'campaign')) {
    const B = G$.Lore.book(b.id);
    for (const g of ((B && B.chron) || {}).gens || []) {
      const name = `${B.name}: ${g.name}`;
      if (byName(name)) continue;
      D.tables.push({ id: uid(), name, mode: 'weight', dice: '1d100', rows: String(g.rows || '') });
      n++;
    }
  }
  if (n) save();
  toast(n ? 'Скопировано из хроники: ' + n : 'В хронике кампаний нет новых генераторов');
  return n;
}
// ---------- окно ----------
function html() {
  const gen = sel.startsWith('gen:') ? sel.slice(4) : '';
  const tb = gen ? null : D.tables.find(x => x.id === sel) || D.tables[0] || null;
  if (tb) sel = tb.id;
  // готовые генераторы (rgen.js): слева — список, справа — генератор вместо таблицы
  const GEN = [
    ['eff', 'Эффект'],
    ['loot', 'Добыча'],
    ['foe', 'Враг'],
    ['npc', 'НИП'],
    ['name', 'Имя'],
  ];
  const gens = `<p class="rt-gh"><b>Генераторы</b></p><ul class="rt-l rt-gl">${GEN.map(
    ([k, n]) => `<li class="${gen === k ? 'on' : ''}"><button type="button" class="rt-n" data-rt="gen" data-g="${k}">${n}</button></li>`
  ).join('')}</ul>`;
  const P = tb ? parse(tb) : null;
  const list = D.tables.length
    ? `<ul class="rt-l">${D.tables
        .map(
          t =>
            `<li class="${t.id === sel ? 'on' : ''}"><button type="button" class="rt-n" data-rt="sel" data-id="${t.id}" data-tip="Открыть таблицу">${esc(t.name)}</button>` +
            `<button type="button" class="x" data-rt="roll" data-id="${t.id}" data-tip="Бросить по таблице «${esc(t.name)}»: итог уйдет в чат" aria-label="Бросить: ${esc(t.name)}">${icon('dice')}</button></li>`
        )
        .join('')}</ul>`
    : '<p class="muted small rt-empty">Таблиц пока нет. Создай свою или возьми заготовку ниже.</p>';
  const tools =
    `<div class="row gap wrap rt-tools"><button type="button" class="btn sm" data-rt="new">${icon('plus')}Таблица</button>` +
    `<button type="button" class="btn ghost sm" data-rt="imp" data-tip="Файл .json с таблицами или .csv: «вес;текст» либо «1-3;текст»">${icon('import')}Импорт</button>` +
    `<button type="button" class="btn ghost sm" data-rt="expall"${D.tables.length ? '' : ' disabled'}>${icon('export')}Экспорт всех</button>` +
    `<button type="button" class="btn ghost sm" data-rt="chron">Из хроники</button></div>` +
    `<p class="muted small">Заготовки (пустые, со строками-примерами): ${STARTERS.map(
      n => `<button type="button" class="btn ghost sm" data-rt="starter" data-n="${n}">${n}</button>`
    ).join(' ')}</p>`;
  const ed = gen
    ? '<div class="rt-ed rt-gen" data-mkeep></div>'
    : tb
      ? '<div class="rt-ed">' +
        `<div class="row gap wrap"><label class="f grow">Название<input data-rtf="name" value="${esc(tb.name)}"></label>` +
        `<label class="f">Как выбирать<select data-rtf="mode"><option value="weight"${tb.mode !== 'range' ? ' selected' : ''}>по весам</option><option value="range"${
          tb.mode === 'range' ? ' selected' : ''
        }>по диапазонам кубов</option></select></label>` +
        (tb.mode === 'range'
          ? `<label class="f" data-tip="Например, 1d100, 2d6 или 1d20">Кубы<input data-rtf="dice" value="${esc(tb.dice || '1d100')}" size="6"></label>`
          : '') +
        '</div>' +
        `<label class="f">Строки: по одной на вариант<textarea rows="9" data-rtf="rows" spellcheck="false" placeholder="${
          tb.mode === 'range' ? '1-3 | Первый вариант&#10;4-6 | Второй вариант' : '3 | Частый вариант&#10;1 | Редкий вариант'
        }">${esc(tb.rows || '')}</textarea></label>` +
        `<p class="muted small" data-rtinfo="1">${info(tb, P)}</p>` +
        `<div class="row gap wrap"><button type="button" class="btn" data-rt="roll" data-id="${tb.id}">${icon('dice')}Бросить</button>` +
        `<button type="button" class="btn ghost sm" data-rt="roll3" data-id="${tb.id}" data-tip="Три броска подряд" aria-label="Три броска подряд">×3</button><span class="sp"></span>` +
        `<button type="button" class="btn ghost sm" data-rt="expjson">${icon('export')}JSON</button><button type="button" class="btn ghost sm" data-rt="expcsv">${icon('export')}CSV</button>` +
        `<button type="button" class="btn ghost sm danger" data-rt="del">${icon('delete')}Удалить</button></div>` +
        `<div class="rt-res" aria-live="polite">${
          last && last.id === tb.id
            ? last.out.map(esc).join('<br>') + ` <button type="button" class="btn ghost sm" data-rt="tell">${icon('u-chat')}В чат</button>`
            : ''
        }</div></div>`
      : '<div class="rt-ed"><p class="muted">Выбери таблицу слева или создай новую.</p></div>';
  return `<h2>Таблицы</h2><div class="rt${tb || gen ? '' : ' one'}"><div class="rt-side">${list}${tools}${gens}</div>${ed}</div>`;
}
const info = (tb, P) =>
  (tb.mode === 'range'
    ? `Строк: ${P.rows.length}. Запись: «1-3 | текст» — выпавшее на кубах число от 1 до 3.`
    : `Строк: ${P.rows.length}, сумма весов: ${P.rows.reduce((a, r) => a + r.w, 0)}. Запись: «3 | текст» — вес 3; без числа вес 1.`) +
  ' [[Название]] — бросок по другой таблице, [2d6] — кубы.' +
  (P.bad.length ? ` <b class="rt-bad">Не разобраны строки: ${P.bad.join(', ')}.</b>` : '');
async function open() {
  await load();
  const box = G$.Modal.open(html(), 'wide rtm');
  const redraw = () => {
    const x = box.querySelector('.mdl-x');
    box.innerHTML = '';
    if (x) box.appendChild(x);
    box.insertAdjacentHTML('beforeend', html());
    genMount();
  };
  const genMount = () => {
    const g = box.querySelector('.rt-gen');
    if (g) need('rgen').then(({ RGen }) => g.isConnected && RGen.mount(g, { g: sel.slice(4), noTabs: true }));
  };
  const tbNow = () => D.tables.find(x => x.id === sel);
  box.oninput = e => {
    const k = e.target.dataset.rtf,
      tb = tbNow();
    if (!k || !tb) return;
    tb[k] = e.target.value;
    save();
    if (k === 'rows' || k === 'dice') {
      const i = box.querySelector('[data-rtinfo]');
      if (i) i.morphHTML = info(tb, parse(tb));
    }
    if (k === 'name') {
      const b = box.querySelector('.rt-l li.on .rt-n');
      if (b) b.textContent = tb.name;
    }
  };
  box.onchange = e => {
    if (e.target.dataset.rtf === 'mode') redraw();
  };
  box.onclick = async e => {
    const b = e.target.closest('[data-rt]');
    if (!b) return;
    const k = b.dataset.rt,
      tb = tbNow();
    if (k === 'sel') sel = b.dataset.id;
    else if (k === 'gen') sel = 'gen:' + b.dataset.g;
    else if (k === 'new' || k === 'starter') {
      const base = k === 'new' ? 'Новая таблица' : b.dataset.n;
      let name = base;
      for (let n = 2; byName(name); n++) name = `${base} ${n}`;
      const t = { id: uid(), name, mode: 'weight', dice: '1d100', rows: k === 'new' ? '' : EX };
      D.tables.push(t);
      sel = t.id;
      save();
    } else if (k === 'roll' || k === 'roll3') {
      sel = b.dataset.id || sel;
      await roll(sel, k === 'roll3' ? 3 : 1, false);
    } else if (k === 'tell' && tb && last && last.id === tb.id) {
      await tell(tb.name, last.out);
      return toast('Отправлено в чат');
    } else if (k === 'del' && tb) {
      const i = D.tables.indexOf(tb);
      D.tables.splice(i, 1);
      sel = '';
      save();
      toastUndo(`Таблица «${tb.name}» удалена`, () => {
        D.tables.splice(i, 0, tb);
        sel = tb.id;
        save();
        if (box.isConnected) redraw();
      });
    } else if (k === 'imp') await importFile();
    else if (k === 'chron') await fromChron();
    else if (k === 'expall')
      return void api.saveText(
        'Таблицы.json',
        JSON.stringify({ app: 'VTT Workshop', kind: 'rtables', tables: D.tables }, null, 1),
        G$.SaveDirs ? G$.SaveDirs.where('table') : null
      );
    else if (k === 'expjson' && tb)
      return void api.saveText(tb.name + '.json', JSON.stringify(tb, null, 1), G$.SaveDirs ? G$.SaveDirs.where('table') : null);
    else if (k === 'expcsv' && tb) return void api.saveText(tb.name + '.csv', toCsv(tb), G$.SaveDirs ? G$.SaveDirs.where('table') : null);

    redraw();
  };
  genMount();
  const onAdd = () => (box.isConnected ? redraw() : document.removeEventListener('rtables-add', onAdd));
  document.addEventListener('rtables-add', onAdd);
  const f = $('[data-rtf="rows"]', box);
  if (f && !f.value) f.focus();
}
// окно на нужном генераторе (карточка экрана ведущего, меню)
const openGen = g => ((sel = 'gen:' + (g || 'eff')), open());
G$.Qol.act('tables', open);
const RTables = {
  open,
  openGen,
  add,
  flush,
  reload,
  roll,
  tell,
  load,
  parse,
  pick,
  fromCsv,
  toCsv,
  get data() {
    return D;
  },
};
export { RTables };
