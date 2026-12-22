import { G$, reg } from './reg.js';
import { $, $$, esc, toast } from './util.js';
// Избранное на листе: звезда у любого броска листа (навык, атака, заклинание, спасбросок, характеристика) во всех системах.
// Отмеченные броски собраны в блоке «Избранное» над листом (на первой вкладке листа) и в плавающем окне персонажа на столе.
// Хранится по персонажам в kv «favs»: { id персонажа: [{ k, name, val, tab, hot }] } — файл персонажа не меняется.
// k — устойчивый ключ кнопки (название броска из ее данных), hot — то же действие в виде ячейки панели быстрых действий
// (Hotbar.fromButton): им бросок повторяется там, где листа нет.
// Ярлыки шапки листа (прежний второй механизм: kv «ui-view» → pins, кнопку перетаскивали в шапку) слиты с «Избранным»
// (решение автора 22.12.2026): прежние ярлыки переносятся сами, один раз (версия хранилища F._v). Ярлык с ключом броска
// переносится сразу; ярлык без ключа ждет в F._pend, пока откроют его вкладку листа: там его кнопка находится по подписи.
// VTT Workshop © Sardor Isakhodjaev
reg({ Fav: () => Fav });
const KEY = 'favs',
  MAX = 24,
  VER = 2,
  SEL = '#cv .sheet button.roll';
let F = {};
const ready = api
  .kvGet(KEY, null)
  .then(v => {
    if (v && typeof v === 'object') F = v;
  })
  .then(() => pinsIn())
  .catch(() => {});
const persist = () => api.kvSet(KEY, F);
const cid = () => {
  const st = G$.state;
  return st && st.view === 'char' && st.tab === 'sheet' && st.char ? st.char.id : '';
};
const list = id => F[id] || [];
// ---------- перенос прежних ярлыков шапки ----------
async function pinsIn() {
  if (F._v >= VER) return;
  const v = await api.kvGet('ui-view', null).catch(() => null),
    P = (v && v.pins) || {};
  for (const [id, L] of Object.entries(P))
    for (const p of Array.isArray(L) ? L : []) {
      // ключ ярлыка — название броска из данных кнопки или «dmg:тип урона»
      const k = !p.key ? '' : p.key.startsWith('dmg:') ? 'g:' + p.key.slice(4) : 'w:' + p.key,
        to = (F[id] = F[id] || []);
      if (!k) ((F._pend = F._pend || {})[id] = F._pend[id] || []).push({ tab: p.tab || '', label: p.label || '', text: p.text || '' });
      else if (!to.some(x => x.k === k) && to.length < MAX)
        to.push({ k, name: String(p.text || p.label || 'Бросок').slice(0, 40), val: p.val || '', tab: p.tab || '', hot: null });
    }
  F._v = VER;
  persist();
}
// подпись кнопки, как ее запоминал ярлык: первая ячейка строки, подсказка и текст без чисел
const pinLab = b => {
  const tr = b.closest('tr'),
    c0 = tr && tr.cells[0] && tr.cells[0] !== b.closest('td') ? tr.cells[0].innerText : '';
  return (c0 + ' | ' + (b.title || b.dataset.tip || '') + ' | ' + b.innerText)
    .replace(/[-+−]?\d+([.,]\d+)?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};
// ярлыки без ключа: на своей вкладке листа кнопка ищется по подписи; не нашлась — ярлык не переносится
function pinsPend(id) {
  const P = F._pend && F._pend[id];
  if (!P) return false;
  const tab = curTab(),
    L = (F[id] = F[id] || []);
  const rest = P.filter(p => {
    if (p.tab && p.tab !== tab) return true;
    const b = $$(SEL).find(x => sig(x) && pinLab(x) === p.label);
    if (b && !L.some(x => x.k === sig(b)) && L.length < MAX) L.push(record(b));
    return false;
  });
  if (rest.length) F._pend[id] = rest;
  else delete F._pend[id];
  if (!Object.keys(F._pend).length) delete F._pend;
  if (!L.length) delete F[id];
  return rest.length !== P.length;
}
// ключ кнопки: по данным броска, а не по числам на ней
function sig(b) {
  const d = b.dataset;
  try {
    if (d.pstr) return 'ps:' + d.pstr;
    if (d.wroll) return 'w:' + String(JSON.parse(d.wroll).title || '');
  } catch (e) {
    return '';
  }
  if (d.gdmg) return 'g:' + (d.gdt || '');
  if (d.roll) return 'r:' + d.roll;
  if (d.aroll) return 'a:' + d.aroll;
  if (d.pr) return 'p:' + d.pr;
  return '';
}
const isVal = t => /^[-+−]?\d+([.,]\d+)?$|^\d*d\d*/i.test(t);
const valOf = b => {
  const t = (b.innerText || '').replace(/\s+/g, ' ').trim();
  return isVal(t) ? t.slice(0, 12) : '';
};
// название: из данных броска, иначе первая ячейка строки, подпись над кнопкой или подсказка
function nameOf(b) {
  const hot = G$.Hotbar && G$.Hotbar.fromButton ? G$.Hotbar.fromButton(b) : null;
  const tr = b.closest('tr'),
    c0 = tr && tr.cells[0] && tr.cells[0] !== b.closest('td') ? tr.cells[0].innerText.split('\n')[0].trim() : '',
    box = b.parentElement,
    cap = box && box.children.length <= 4 ? (box.querySelector('small') || {}).innerText || '' : '',
    own = (b.innerText || '').replace(/\s+/g, ' ').trim();
  let n = '';
  if (b.dataset.pstr) n = (c0 || 'Удар') + ': ' + (b.title || 'атака').replace(/,.*$/, '').toLowerCase();
  else if (b.dataset.wroll || b.dataset.gdmg || b.dataset.roll) n = (hot && hot.name) || '';
  n = n || c0 || cap.trim() || (hot && hot.name) || (isVal(own) ? '' : own) || b.title || 'Бросок';
  return n.replace(/\s+/g, ' ').trim().slice(0, 40);
}
const curTab = () => {
  const t = $('#cv .sheet .stabs .stab.on');
  return t ? t.dataset.ptab || '' : '';
};
const firstTab = () => {
  const L = $$('#cv .sheet .stabs .stab');
  return !L.length || L[0].classList.contains('on');
};
// бросок листа без открытого стола: панель быстрых действий (table-hotbar.js) — часть ленивого стола; простой бросок data-wroll
// записывается так же, как его записал бы Hotbar.fromButton, остальное — при перерисовке листа после открытия стола
function wrollHot(b) {
  try {
    const sp = JSON.parse(b.dataset.wroll);
    return { kind: 'roll', spec: sp, name: sp.title || nameOf(b), charId: cid() };
  } catch (e) {
    return null;
  }
}
function record(b) {
  const hot = G$.Hotbar && G$.Hotbar.fromButton ? G$.Hotbar.fromButton(b) : b.dataset.wroll ? wrollHot(b) : null;
  return { k: sig(b), name: nameOf(b), val: valOf(b), tab: curTab(), hot: hot && ['roll', 'quick', 'fom'].includes(hot.kind) ? hot : null };
}
function toggle(b) {
  const id = cid(),
    k = sig(b);
  if (!id || !k) return;
  const L = (F[id] = F[id] || []),
    i = L.findIndex(x => x.k === k);
  if (i >= 0) {
    L.splice(i, 1);
    toast('Убрано из избранного');
  } else {
    if (L.length >= MAX) return toast(`В избранном уже ${MAX} бросков: убери лишний`, 'bad');
    L.push(record(b));
    toast('В избранном: ' + L[L.length - 1].name);
  }
  if (!L.length) delete F[id];
  persist();
  paint();
}
// ---------- звезда: одна на страницу, встает после кнопки броска под мышью или в фокусе ----------
let star = null;
function showStar(b) {
  if (!cid() || !sig(b)) return;
  if (!star) {
    star = document.createElement('button');
    star.type = 'button';
    star.className = 'fav-st';
    star.dataset.favst = '1';
    star.dataset.ic = '0';
  }
  const on = list(cid()).some(x => x.k === sig(b));
  star.setAttribute('aria-pressed', on ? 'true' : 'false');
  star.title = star.ariaLabel = on ? 'Убрать из избранного' : 'В избранное: бросок будет под рукой над листом';
  star.textContent = on ? '★' : '☆';
  if (b.nextSibling !== star) b.after(star);
}
document.addEventListener('mouseover', e => {
  const b = e.target.closest && e.target.closest(SEL);
  if (b) showStar(b);
});
document.addEventListener('focusin', e => {
  const b = e.target.closest && e.target.closest(SEL);
  if (b) showStar(b);
});
// ---------- блок «Избранное» над листом ----------
const chip = (x, i, del) =>
  `<span class="fav-c"><button type="button" class="fav-run" data-favrun="${i}" data-tip="${esc(x.name)}${x.val ? ' ' + esc(x.val) : ''} — бросить">${esc(x.name)}${
    x.val ? ` <b>${esc(x.val)}</b>` : ''
  }</button>${del ? `<button type="button" class="fav-x" data-favdel="${i}" data-tip="Убрать из избранного" aria-label="Убрать из избранного: ${esc(x.name)}">×</button>` : ''}</span>`;
function boxHtml(id) {
  const L = list(id);
  return (
    '<b class="fav-h" data-tip="Избранные броски этого персонажа">★ Избранное</b>' +
    (L.length
      ? L.map((x, i) => chip(x, i, true)).join('')
      : '<span class="fav-empty small muted">Здесь соберутся любимые броски: наведи на бросок листа и нажми звезду рядом с ним.</span>')
  );
}
let busy = false;
function paint() {
  if (busy) return;
  const id = cid(),
    sheet = $('#cv .sheet'),
    old = $('#favBox');
  const editing = G$.Sheet && G$.Sheet.editing && G$.Sheet.editing();
  if (!id || !sheet || editing) {
    if (old) old.remove();
    return;
  }
  busy = true;
  try {
    // числа и ячейки быстрых действий — с живых кнопок этой вкладки
    let dirty = pinsPend(id);
    const L = list(id);
    const keys = new Map(L.map(x => [x.k, x]));
    $$(SEL).forEach(b => {
      const k = sig(b),
        x = k && keys.get(k);
      b.classList.toggle('fav-on', !!x);
      if (!x) return;
      const r = record(b);
      if (r.val !== x.val || JSON.stringify(r.hot) !== JSON.stringify(x.hot)) {
        x.val = r.val;
        x.hot = r.hot;
        dirty = true;
      }
    });
    if (dirty) persist();
    // не на первой вкладке блок прячется, а не убирается: при возврате он на месте, без пересоздания (без мигания)
    if (!firstTab()) {
      if (old) old.hidden = true;
      return;
    }
    if (old) old.hidden = false;
    const html = boxHtml(id);
    let box = old;
    if (!box) {
      box = document.createElement('section');
      box.id = 'favBox';
      box.className = 'fav-box';
      box.setAttribute('aria-label', 'Избранное');
      // сверка листа (ui-morph.js) этот блок не убирает: он не из разметки листа, его обновляет этот модуль
      box.setAttribute('data-mkeep', '1');
    }
    if (box._h !== html) {
      box.innerHTML = html;
      box._h = html;
    }
    if (sheet.previousElementSibling !== box) sheet.before(box);
  } finally {
    busy = false;
  }
}
// найти живую кнопку броска на листе; нужная вкладка листа открывается и возвращается обратно
async function runOnSheet(x) {
  const find = () => $$(SEL).find(b => sig(b) === x.k);
  let b = find();
  const back = curTab();
  if (!b && x.tab && x.tab !== back) {
    const to = $(`#cv .sheet .stabs .stab[data-ptab="${CSS.escape(x.tab)}"]`);
    if (to) {
      to.click();
      await new Promise(r => setTimeout(r, 30));
      b = find();
    }
  }
  if (!b) {
    // вкладка могла смениться: ищем по всем вкладкам листа
    for (const t of $$('#cv .sheet .stabs .stab')) {
      if (b) break;
      t.click();
      await new Promise(r => setTimeout(r, 30));
      b = find();
    }
  }
  if (b) b.click();
  if (back && curTab() !== back)
    setTimeout(() => {
      const bk = $(`#cv .sheet .stabs .stab[data-ptab="${CSS.escape(back)}"]`);
      if (bk && !bk.classList.contains('on')) bk.click();
    }, 60);
  return !!b;
}
async function run(id, i) {
  const x = list(id)[i];
  if (!x) return;
  if (id === cid() && (await runOnSheet(x))) return;
  if (x.hot && G$.Hotbar) return G$.Hotbar.run({ ...x.hot, charId: id });
  toast(`«${x.name}»: этот бросок есть только на листе — открой лист персонажа`, 'bad');
}
// окно персонажа на столе: только броски, которые повторяются без листа
function quickHtml(id) {
  const L = list(id)
    .map((x, i) => [x, i])
    .filter(([x]) => x.hot);
  if (!L.length) return '';
  return `<div class="fav-box fav-q" data-favq="${esc(id)}" aria-label="Избранное"><b class="fav-h">★</b>${L.map(([x, i]) => chip(x, i, false)).join('')}</div>`;
}
document.addEventListener(
  'click',
  e => {
    const t = e.target.closest && e.target.closest('[data-favst], [data-favrun], [data-favdel]');
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    if (t.dataset.favst) {
      const b = t.previousElementSibling;
      if (b && b.matches(SEL)) toggle(b);
      showStar(b);
      return;
    }
    const q = t.closest('[data-favq]'),
      id = q ? q.dataset.favq : cid();
    if (t.dataset.favdel !== undefined) {
      const L = list(id);
      L.splice(Number(t.dataset.favdel), 1);
      if (!L.length) delete F[id];
      persist();
      return paint();
    }
    run(id, Number(t.dataset.favrun));
  },
  true
);
// лист перерисовывается сам (вкладки, правки): блок и отметки восстанавливаются после любой перерисовки
{
  let q = 0;
  const view = $('#view');
  if (view && typeof MutationObserver !== 'undefined')
    new MutationObserver(() => {
      if (!q)
        q = requestAnimationFrame(() => {
          q = 0;
          paint();
        });
    }).observe(view, { childList: true, subtree: true });
}
const Fav = { ready, list, paint, quickHtml, run, sig, toggle };
export { Fav };
