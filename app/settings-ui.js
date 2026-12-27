import { G$, reg } from './reg.js';
import { esc, icon } from './util.js';
// Экран «Настройки» в новом интерфейсе: группы слева (на узком экране — строкой сверху), внутри группы — сворачиваемые блоки,
// поиск по всем группам. Разметку блоков рисуют прежние места (settings.js, qol.js, books.js, updates.js): здесь готовая
// страница только раскладывается по группам — поля, их обработчики и подгружаемые разделы остаются те же.
// Список «блок → группа» — MAP ниже и notes/menu-witcher/settings-map.md.
// VTT Workshop © Sardor Isakhodjaev

const GROUPS = [
  ['look', 'Вид'],
  ['sound', 'Звук'],
  ['sheet', 'Листы и броски'],
  ['table', 'Стол'],
  ['systems', 'Системы и пакеты'],
  ['data', 'Данные'],
  ['help', 'Помощь'],
  ['upd', 'Обновления'],
  ['about', 'О программе'],
];
// блок → группа, название, открыт по умолчанию; порядок — порядок в группе. Блок называет себя ключом: заголовок <h2 data-set="ключ">
// или id подгружаемого раздела (до 22.12.2026 ключом был текст заголовка: переименовал заголовок — блок выпал из группы; аудит 8, В6)
const MAP = [
  ['look', 'look', 'Вид меню и оформление', 1],
  ['mode', 'look', 'Светлая или темная', 1],
  ['window', 'look', 'Окно приложения', 1],
  ['zoom', 'look', 'Масштаб и размер текста', 1],
  ['fonts', 'look', 'Шрифты', 1],
  ['theme', 'look', 'Тема интерфейса', 1],
  ['theme-own', 'look', 'Своя тема интерфейса', 0],
  ['dense', 'look', 'Компактный вид и вкладки персонажа', 0],
  ['icons', 'look', 'Иконки', 0],
  ['a11y', 'look', 'Доступность', 0],
  ['sound', 'sound', 'Громкость', 1],
  ['sound-which', 'sound', 'Какие звуки играют', 0],
  ['rolls', 'sheet', 'Броски', 1],
  ['rules', 'sheet', 'Правила', 1],
  ['auto', 'sheet', 'Автоматика: ресурсы класса и отдых', 1],
  ['booksSet', 'sheet', 'Книги GURPS', 0],
  ['names', 'sheet', 'Случайные имена', 0],
  ['turn', 'table', 'Ход в бою', 1],
  ['tabs', 'table', 'Вкладки в фоне', 1],
  ['sysSet', 'systems', 'Системы и пакеты', 1],
  ['saveDirs', 'data', 'Сохранения на компьютер', 1],
  ['backups', 'data', 'Автокопии', 1],
  ['dataDir', 'data', 'Папка данных', 1],
  ['intro', 'help', 'Знакомство', 1],
  ['hotkeys', 'help', 'Горячие клавиши', 1],
  ['app', 'about', 'Версия и права', 1],
  ['updBox', 'upd', 'Обновления', 1],
];
// разделы, которые перерисовываются сами (подгрузка): переносятся целиком, их заголовок прячется стилем
const WHOLE = ['saveDirs', 'booksSet', 'updBox', 'sysSet'];
// пустые заголовки-обертки (только название раздела): содержимого нет
const SKIP = ['qol'];

const rd = (k, d) => {
  try {
    const v = localStorage.getItem(k);
    return v == null ? d : JSON.parse(v);
  } catch (e) {
    return d;
  }
};
const wr = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {
    /* нет хранилища: выбор живет до перезапуска */
  }
};
const KG = 'vtt:setGroup',
  KO = 'vtt:setOpen';
const norm = s =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е');
const groupNow = () => {
  const g = rd(KG, 'look');
  return GROUPS.some(x => x[0] === g) ? g : 'look';
};

// разбор готовой страницы на блоки: [{ key, nodes }]
function chunks(v) {
  const out = [];
  for (const sec of [...v.children]) {
    if (sec.tagName !== 'SECTION') continue;
    if (WHOLE.includes(sec.id)) {
      out.push({ key: sec.id, nodes: [sec] });
      continue;
    }
    const app = sec.classList.contains('about');
    let cur = null;
    for (const n of [...sec.childNodes]) {
      if (n.nodeType === 1 && (n.tagName === 'H2' || n.tagName === 'H3')) {
        cur = { key: app ? 'app' : n.dataset.set || n.textContent.trim(), nodes: [] };
        out.push(cur);
        continue;
      }
      if (!cur) continue;
      // «Где хранятся данные» из «О программе» — в группу «Данные»
      if (app && n.nodeType === 1 && n.querySelector && n.querySelector('#dd')) {
        out.push({ key: 'dataDir', nodes: [n] });
        continue;
      }
      cur.nodes.push(n);
    }
  }
  return out.filter(c => !SKIP.includes(c.key) && c.nodes.some(n => n.nodeType === 1 || n.textContent.trim()));
}

// «Системы и пакеты» — группа настроек (решение автора 14.12.2026): ведет на прежний экран систем (view 'systems')
const sysBlock = () =>
  `<section class="blk" id="sysSet"><h2>Системы и пакеты</h2><p class="muted">Установленные системы, пакеты правил и папка своих правил: поставить, обновить, убрать.</p><button type="button" class="btn" data-go="systems">${icon('package')}Открыть «Системы и пакеты»</button></section>`;
function layout(v) {
  v.insertAdjacentHTML('beforeend', sysBlock());
  const C = chunks(v),
    open = rd(KO, {}),
    by = {};
  for (const c of C) (by[c.key] = by[c.key] || []).push(c);
  const g0 = groupNow();
  const wrap = document.createElement('div');
  wrap.className = 'set-wrap';
  wrap.innerHTML = `<nav class="set-nav" aria-label="Группы настроек"><label class="set-q frow"><span class="sr">Поиск по настройкам</span><input type="search" data-setq="1" placeholder="Поиск по настройкам" autocomplete="off" spellcheck="false"></label><div class="set-tabs" role="tablist" aria-orientation="vertical">${GROUPS.map(
    ([k, n]) =>
      `<button type="button" role="tab" class="set-tab${k === g0 ? ' on' : ''}" id="setT-${k}" data-setg="${k}" aria-controls="setP-${k}" aria-selected="${k === g0}" tabindex="${k === g0 ? 0 : -1}">${esc(n)}</button>`
  ).join('')}</div></nav><div class="set-panels">${GROUPS.map(
    ([k]) =>
      `<div class="set-panel" role="tabpanel" id="setP-${k}" data-setp="${k}" aria-labelledby="setT-${k}"${k === g0 ? '' : ' hidden'}></div>`
  ).join('')}<p class="muted set-none" hidden>Ничего не найдено. Попробуй другое слово.</p></div>`;
  const used = new Set();
  const add = (key, g, title, def) => {
    const L = by[key];
    if (!L) return;
    used.add(key);
    const d = document.createElement('details');
    d.className = 'set-d';
    d.dataset.setk = key;
    d.open = key in open ? !!open[key] : !!def;
    d.innerHTML = `<summary><h3>${esc(title)}</h3></summary><div class="set-b"></div>`;
    const b = d.querySelector('.set-b');
    for (const c of L) for (const n of c.nodes) b.append(n);
    wrap.querySelector(`[data-setp="${g}"]`).append(d);
  };
  for (const [key, g, title, def] of MAP) add(key, g, title, def);
  // блок без места в списке (новый раздел настроек) не теряется: в «Вид» под своим заголовком, с отметкой для проверки
  for (const c of C)
    if (!used.has(c.key)) {
      add(c.key, 'look', c.key, 1);
      const d = wrap.querySelector(`[data-setk="${CSS.escape(c.key)}"]`);
      if (d) d.dataset.unmapped = '1';
    }
  // пустые группы (например, без подгружаемых разделов) не показываются
  for (const [k] of GROUPS) if (!wrap.querySelector(`[data-setp="${k}"] .set-d`)) wrap.querySelector(`#setT-${k}`).hidden = true;
  v.textContent = '';
  v.append(wrap);
  tabIntoView(wrap);
  if (allOn) revealAll();
  G$.MainMenu && G$.MainMenu.barSync && G$.MainMenu.barSync();
}

// узкий экран: разделы — одной прокручиваемой строкой, выбранный раздел не остается за краем
function tabIntoView(w) {
  const box = w.querySelector('.set-tabs'),
    t = box && box.querySelector('.set-tab.on');
  if (t && box.scrollWidth > box.clientWidth) box.scrollLeft = t.offsetLeft - box.offsetLeft - (box.clientWidth - t.offsetWidth) / 2;
}
function show(g) {
  const w = document.querySelector('.set-wrap');
  if (!w || !GROUPS.some(x => x[0] === g)) return;
  wr(KG, g);
  const q = w.querySelector('[data-setq]');
  if (q && q.value) {
    q.value = '';
    filter(w, '');
  }
  for (const t of w.querySelectorAll('[data-setg]')) {
    const on = t.dataset.setg === g;
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
  }
  for (const p of w.querySelectorAll('[data-setp]')) p.hidden = p.dataset.setp !== g;
  tabIntoView(w);
  G$.MainMenu && G$.MainMenu.barSync && G$.MainMenu.barSync();
}

// поиск: по заголовкам блоков и подписям полей во всех группах; найденные блоки раскрываются
function filter(w, q) {
  const s = norm(q.trim());
  const P = [...w.querySelectorAll('[data-setp]')];
  if (!s) {
    const g = groupNow();
    for (const p of P) p.hidden = p.dataset.setp !== g;
    for (const d of w.querySelectorAll('.set-d')) {
      d.hidden = false;
      if (d.dataset.qopen) {
        d.open = false;
        delete d.dataset.qopen;
      }
    }
    w.querySelector('.set-none').hidden = true;
    w.classList.remove('set-search');
    return;
  }
  w.classList.add('set-search');
  let any = false;
  for (const p of P) {
    let hit = false;
    for (const d of p.querySelectorAll('.set-d')) {
      const txt = norm(
        d.querySelector('summary').textContent +
          ' ' +
          [...d.querySelectorAll('label, .chk span, h3, h4, button, option, dt, dd')]
            .map(x => x.textContent + ' ' + (x.title || ''))
            .join(' ')
      );
      const ok = txt.includes(s);
      d.hidden = !ok;
      if (ok && !d.open) {
        d.open = true;
        d.dataset.qopen = '1';
      }
      hit = hit || ok;
    }
    p.hidden = !hit;
    any = any || hit;
  }
  w.querySelector('.set-none').hidden = any;
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('.set-tabs [data-setg]');
    if (t) show(t.dataset.setg);
  });
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('.set-tabs')) return;
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const L = [...t.closest('.set-tabs').querySelectorAll('[data-setg]:not([hidden])')],
      n = L[(L.indexOf(t) + d + L.length) % L.length];
    if (n) {
      show(n.dataset.setg);
      n.focus();
    }
  });
  document.addEventListener('input', e => {
    const q = e.target.closest && e.target.closest('[data-setq]');
    if (q) filter(q.closest('.set-wrap'), q.value);
  });
  // раскрытие блока запоминается — только по щелчку или Enter на заголовке (раскрытые поиском и при отрисовке — нет)
  document.addEventListener('click', e => {
    const sm = e.target.closest && e.target.closest('.set-d > summary');
    if (!sm || sm.closest('.set-search')) return;
    const d = sm.parentElement;
    setTimeout(() => {
      const o = rd(KO, {});
      o[d.dataset.setk] = d.open;
      wr(KO, o);
    }, 0);
  });
}
// все группы и блоки сразу (для проверок и переходов к полю по id); выбор группы и раскрытие при этом не запоминаются
// после перерисовки страницы (смена темы интерфейса и т. п.) режим «все сразу» сохраняется
let allOn = false;
function revealAll() {
  allOn = true;
  const w = document.querySelector('.set-wrap');
  if (!w) return;
  w.classList.add('set-search');
  for (const p of w.querySelectorAll('[data-setp]')) p.hidden = false;
  for (const d of w.querySelectorAll('.set-d'))
    if (!d.open) {
      d.open = true;
      d.dataset.qopen = '1';
    }
}
// показать группу и раскрыть блок, где лежит элемент (переходы из меню: «Компендиум» → «Книги»)
function reveal(el) {
  const p = el && el.closest('[data-setp]'),
    d = el && el.closest('.set-d');
  if (p) show(p.dataset.setp);
  if (d) d.open = true;
  if (el) el.scrollIntoView({ block: 'start' });
}
const SetUi = {
  layout,
  reveal,
  show,
  revealAll,
  groups: () => GROUPS.filter(([k]) => !document.querySelector(`#setT-${k}[hidden]`)),
  cur: groupNow,
};
reg({ SetUi: () => SetUi });
export { SetUi };
