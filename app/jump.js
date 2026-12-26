import { G$ } from './reg.js';
import { $, HTM, esc } from './util.js';
import { NAMES } from './tabs.js';
import { need } from './lazy.js';
// Быстрый переход и действия по Ctrl+K (палитра команд, как в Raycast, Foundry и Obsidian): одно поле ищет действия,
// экраны, персонажей, сцены, лор, хронику, справочник, навыки и вещи персонажа, бросает кубы и считает; у действий справа подписана клавиша — так сочетания запоминаются сами.
// Стрелки выбирают, Enter выполняет, Esc закрывает.
// VTT Workshop © Sardor Isakhodjaev.
// экраны в быстром переходе — те же названия, что у вкладок
const SCREENS = ['home', 'table', 'net', 'lore', 'maps', 'tokens', 'mass', 'gurps', 'systems', 'about'].map(v => [NAMES[v], v]);
let box = null,
  items = [],
  cur = 0;
function close() {
  if (box) box.remove();
  box = null;
}
// привычный порядок общих действий в палитре; прочие — следом, как объявлены
const ORDER = ['char.new', 'compendium', 'quick', 'gmscreen', 'find', 'help', 'theme'];
// действия: везде, оформление и по месту (лист персонажа)
function actions() {
  const v = typeof G$.state !== 'undefined' ? G$.state.view : '',
    // общие действия — из реестра (actions.js): то же выполняют кнопки, клавиши и меню
    ord = a => ORDER.indexOf(a.id) + 1 || ORDER.length + 1,
    out = G$.Act.list()
      .sort((a, b) => ord(a) - ord(b))
      .map(a => ({ id: a.id, name: a.name, kind: a.kind || 'Действие', key: a.key, go: () => G$.Act.run(a.id) }));
  // окно приложения (app/win-frame.js): только в приложении, текущий режим не предлагается
  const W = window.vttWin;
  if (W && Array.isArray(W.MODES))
    for (const m of W.MODES)
      if (m.id !== W.mode())
        out.push({
          name: 'Окно: ' + m.label.toLowerCase(),
          kind: 'Окно',
          ...(m.id === 'full' ? { key: 'Alt+Enter' } : {}),
          go: () => W.set(m.id),
        });
  if (v === 'char')
    out.unshift({
      name: 'Добавить в лист из компендиума',
      kind: 'Персонаж',
      go: () => G$.Rules && G$.Rules.compendium('', '', { side: true }),
    });
  return out;
}
// экраны и действия — сразу; персонажи, лор, сцены, справочник — из jump-find.js (ленивый), там же права игрока
let F = null,
  info = { pl: false, sys: '' },
  group = '',
  refs = null;
const own = pl => [
  ...actions()
    .filter(a => !pl || !F.GM_ACTS.includes(a.id))
    .map(a => ({ g: 'act', ...a })),
  ...SCREENS.map(([name, view]) => ({
    g: 'act',
    name,
    kind: 'Экран',
    go: () => (view === 'table' && G$.Prep && G$.Prep.table ? G$.Prep.table() : G$.go(view)),
  })),
];
async function collect() {
  F = (await need('jumpFind')).JumpFind;
  info = await F.collect();
  refs = null;
  return [...own(info.pl), ...info.items];
}
// справочник большой: читается, когда спросили — две буквы в строке или кнопка «Справочник»
function wantRef(q) {
  if (refs || !(q.trim().length > 1 || group === 'ref')) return;
  refs = [];
  const b = box;
  F.ref(info.sys)
    .then(L => {
      if (box !== b) return;
      refs = L;
      paint($('.jp-q', box).value);
    })
    .catch(e => console.warn('поиск: справочник', e));
}
function paint(q) {
  if (!F || !box) return;
  wantRef(q);
  const all = [...items, ...(refs || [])],
    rec = q.trim() || group ? [] : F.recent(items),
    ln = group && group !== 'act' ? null : F.line(q),
    hits = [...(ln ? [ln] : []), ...rec, ...F.search(all, q, group).filter(x => !rec.includes(x))].slice(0, 40);
  cur = Math.min(cur, Math.max(0, hits.length - 1));
  $('.jp-f', box).morphHTML = [['', 'Все'], ...F.GROUPS.filter(([k]) => k === 'ref' || items.some(x => x.g === k))]
    .map(([k, n]) => `<button type="button" class="cs-chip" data-jpg="${k}" aria-pressed="${group === k}">${n}</button>`)
    .join('');
  $('.jp-l', box).morphHTML =
    hits
      .map(
        (x, i) =>
          HTM`<li><button type="button" class="${i === cur ? 'on' : ''}" data-jp="${i}"${x.drag ? ` draggable="true" data-tip="Перетащи на стол, чтобы поставить токен"` : ''}><b>${esc(x.name)}</b>\
            <small>${rec.includes(x) ? 'Недавнее · ' : ''}${esc(x.kind)}${x.sub ? ' · ' + esc(String(x.sub)) : ''}</small>${x.key ? `<kbd>${esc(x.key)}</kbd>` : ''}</button></li>`
      )
      .join('') || '<li class="muted">Ничего не нашлось.</li>';
  box._hits = hits;
  const on = $('.jp-l .on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}
async function open() {
  if (box) return close();
  box = document.createElement('div');
  box.id = 'jump';
  box.className = 'jp';
  box.morphHTML = HTM`<div class="jp-b" role="dialog" aria-label="Быстрый переход">\
    <input class="jp-q" type="search" placeholder="Название, 2d6+3 или 12*4" aria-label="Поиск">\
    <div class="jp-f frow" role="group" aria-label="Где искать"></div><ul class="jp-l"></ul><p class="muted small">↑ ↓ — выбрать, Enter — выполнить, Esc — закрыть</p></div>`;
  document.body.appendChild(box);
  const q = $('.jp-q', box);
  q.focus();
  group = '';
  items = await collect();
  cur = 0;
  if (!box) return; // закрыли, пока собирался список
  paint(q.value);
  q.oninput = () => {
    cur = 0;
    paint(q.value);
  };
  // перетаскивание найденного: палитра становится прозрачной для мыши, чтобы стол под ней принял бросок
  box.ondragstart = e => {
    const b = e.target.closest('[data-jp]'),
      x = b && (box._hits || [])[Number(b.dataset.jp)];
    if (!x || !x.drag) return e.preventDefault();
    e.dataTransfer.setData(x.drag[0], x.drag[1]);
    e.dataTransfer.setData('text/plain', x.name);
    setTimeout(() => box && ((box.style.pointerEvents = 'none'), (box.style.opacity = '0.25')), 0);
  };
  box.ondragend = () => close();
  box.onclick = e => {
    if (e.target === box) return close();
    const g = e.target.closest('[data-jpg]');
    if (g) {
      group = g.dataset.jpg;
      cur = 0;
      q.focus();
      return paint(q.value);
    }
    const b = e.target.closest('[data-jp]');
    if (b) pick(Number(b.dataset.jp));
  };
  q.onkeydown = e => {
    const n = (box._hits || []).length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      cur = (cur + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(n, 1);
      paint(q.value);
    }
    if (e.key === 'Enter') pick(cur);
  };
}
function pick(i) {
  const x = (box && box._hits) || [];
  if (!x[i]) return;
  close();
  F.remember(x[i]);
  x[i].go();
}
document.addEventListener(
  'keydown',
  e => {
    // в окне игроков быстрого перехода нет: там не должно быть видно персонажей и страниц лора
    if (/[?&]player=/.test(location.search)) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
      e.preventDefault();
      e.stopPropagation();
      return void open();
    }
    if (e.key === 'Escape' && box) {
      e.stopImmediatePropagation();
      close();
    }
  },
  true
);
export const Jump = { open, close };
