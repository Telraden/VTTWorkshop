import { G$ } from './reg.js';
import { $, HTM, esc } from './util.js';
import { NAMES } from './tabs.js';
import { normQ } from './util-base.js';
// Быстрый переход и действия по Ctrl+K (палитра команд, как в Raycast, Foundry и Obsidian): одно поле ищет действия,
// экраны, персонажей и страницы лора; у действий справа подписана клавиша — так сочетания запоминаются сами.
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
// нажать сочетание клавиш за пользователя: действие выполняется тем же кодом, что и по клавише
const press = (code, key, mods = { ctrlKey: true }) =>
  setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true, ...mods })), 30);
const click = (sel, ms = 60) => setTimeout(() => document.querySelector(sel) && document.querySelector(sel).click(), ms);
// действия: везде, оформление и по месту (лист персонажа)
function actions() {
  const Q = G$.Qol,
    v = typeof G$.state !== 'undefined' ? G$.state.view : '',
    out = [
      { name: 'Новый персонаж', kind: 'Действие', go: () => (G$.go('home'), click('[data-pick="new"]', 150)) },
      { name: 'Компендиум', kind: 'Действие', key: 'Ctrl+Q', go: () => press('KeyQ', 'q') },
      { name: 'Быстрый лист сбоку', kind: 'Действие', key: 'Ctrl+B', go: () => press('KeyB', 'b') },
      { name: 'Экран ведущего', kind: 'Действие', key: 'Ctrl+G', go: () => press('KeyG', 'g') },
      { name: 'Найти на экране', kind: 'Действие', key: 'Ctrl+F', go: () => press('KeyF', 'f') },
      { name: 'Сочетания клавиш и справка', kind: 'Действие', key: 'F1', go: () => press('F1', 'F1', {}) },
      { name: 'Светлая или темная тема', kind: 'Оформление', go: () => click('#appTheme') },
    ];
  if (Q) {
    out.push({
      name: Q.get('flat') ? 'Объемное оформление (стекло)' : 'Плоское оформление',
      kind: 'Оформление',
      go: () => Q.set('flat', !Q.get('flat')),
    });
    for (const [t, n] of [
      ['', 'без фактуры'],
      ['slate', 'сланец'],
      ['frost', 'иней'],
      ['leather', 'кожа'],
      ['metal', 'шлифованный металл'],
      ['linen', 'холст'],
      ['mist', 'туман'],
    ])
      out.push({ name: 'Фактура под стеклом: ' + n, kind: 'Оформление', go: () => Q.set('tex', t) });
  }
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
    out.unshift(
      { name: 'Добавить в лист из компендиума', kind: 'Персонаж', go: () => G$.Rules && G$.Rules.compendium('', '', { side: true }) },
      { name: 'Оформление листа: фон и схема', kind: 'Персонаж', go: () => (click('[data-chside]'), click('[data-sdgo="look"]', 250)) }
    );
  return out;
}
async function collect() {
  const out = [
    ...actions(),
    ...SCREENS.map(([name, view]) => ({
      name,
      kind: 'Экран',
      go: () => (view === 'table' && G$.Prep && G$.Prep.table ? G$.Prep.table() : G$.go(view)),
    })),
  ];
  const chars = (await api.charList().catch(() => [])) || [];
  for (const c of chars)
    out.push({
      name: c.name || 'Без имени',
      kind: 'Персонаж',
      sub: [c.campaign].filter(Boolean).join(''),
      go: () => G$.go('char', { charId: c.id, tab: 'sheet', char: null }),
      // персонажа можно перетащить из палитры прямо на стол (по мотивам quick-insert)
      drag: ['text/vtt-char', c.id],
    });
  const L = G$.Lore;
  if (L) {
    await L.ensure();
    for (const bb of L.books()) {
      const b = L.book(bb.id) || bb;
      for (const p of b.pages || [])
        out.push({
          name: p.title,
          kind: 'Лор',
          sub: b.name,
          go: () =>
            G$.state && G$.state.view === 'table' && L.openWindow
              ? L.openWindow({ book: b.id, id: p.id })
              : G$.go('lore', { loreBook: b.id, lorePage: p.id }),
        });
    }
  }
  return out;
}
function paint(q) {
  const s = normQ(q.trim());
  const hits = !s
    ? items.slice(0, 40)
    : items
        .map(x => {
          const n = normQ(x.name),
            i = n.indexOf(s);
          // начало названия выше, совпадение в середине или в пояснении ниже
          const r = i === 0 ? 0 : i > 0 ? 1 : normQ(x.sub).includes(s) ? 2 : -1;
          return [r, x];
        })
        .filter(([r]) => r >= 0)
        .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name, 'ru'))
        .slice(0, 40)
        .map(([, x]) => x);
  cur = Math.min(cur, Math.max(0, hits.length - 1));
  $('.jp-l', box).innerHTML =
    hits
      .map(
        (x, i) =>
          HTM`<li><button type="button" class="${i === cur ? 'on' : ''}" data-jp="${i}"${x.drag ? ` draggable="true" data-tip="Перетащи на стол, чтобы поставить токен"` : ''}><b>${esc(x.name)}</b>\
            <small>${esc(x.kind)}${x.sub ? ' · ' + esc(x.sub) : ''}</small>${x.key ? `<kbd>${esc(x.key)}</kbd>` : ''}</button></li>`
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
  box.innerHTML = HTM`<div class="jp-b" role="dialog" aria-label="Быстрый переход">\
    <input class="jp-q" type="search" placeholder="Действие, экран, персонаж или страница лора…" aria-label="Поиск">\
    <ul class="jp-l"></ul><p class="muted small">↑ ↓ — выбрать, Enter — выполнить, Esc — закрыть</p></div>`;
  document.body.appendChild(box);
  const q = $('.jp-q', box);
  q.focus();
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
