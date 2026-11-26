import { G$ } from './reg.js';
import { $, HTM, esc } from './util.js';
// Быстрый переход по Ctrl+K (как палитра команд в Foundry и Obsidian): одно поле ищет экраны,
// персонажей и страницы лора; стрелки выбирают, Enter открывает, Esc закрывает.
// VTT Workshop © Sardor Isakhodjaev.
const SCREENS = [
  ['Персонажи', 'home'],
  ['Стол', 'table'],
  ['Лор', 'lore'],
  ['Картограф', 'maps'],
  ['Мастерская токенов', 'tokens'],
  ['Массовый бой', 'mass'],
  ['Мастерская GURPS', 'gurps'],
  ['Системы и пакеты', 'systems'],
  ['Настройки', 'about'],
];
let box = null,
  items = [],
  cur = 0;
function close() {
  if (box) box.remove();
  box = null;
}
async function collect() {
  const out = SCREENS.map(([name, view]) => ({ name, kind: 'Экран', go: () => G$.go(view) }));
  const chars = (await api.charList().catch(() => [])) || [];
  for (const c of chars)
    out.push({
      name: c.name || 'Без имени',
      kind: 'Персонаж',
      sub: [c.campaign].filter(Boolean).join(''),
      go: () => G$.go('char', { charId: c.id, tab: 'sheet', char: null }),
    });
  const L = G$.Lore;
  if (L) {
    await L.ensure();
    for (const bb of L.books()) {
      const b = L.book(bb.id) || bb;
      for (const p of b.pages || [])
        out.push({ name: p.title, kind: 'Лор', sub: b.name, go: () => G$.go('lore', { loreBook: b.id, lorePage: p.id }) });
    }
  }
  return out;
}
function paint(q) {
  const s = q.trim().toLowerCase();
  const hits = !s
    ? items.slice(0, 40)
    : items
        .map(x => {
          const n = x.name.toLowerCase(),
            i = n.indexOf(s);
          // начало названия выше, совпадение в середине или в пояснении ниже
          const r = i === 0 ? 0 : i > 0 ? 1 : (x.sub || '').toLowerCase().includes(s) ? 2 : -1;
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
          HTM`<li><button type="button" class="${i === cur ? 'on' : ''}" data-jp="${i}"><b>${esc(x.name)}</b>\
            <small>${esc(x.kind)}${x.sub ? ' · ' + esc(x.sub) : ''}</small></button></li>`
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
    <input class="jp-q" type="search" placeholder="Куда перейти: персонаж, экран, страница лора…" aria-label="Поиск">\
    <ul class="jp-l"></ul><p class="muted small">↑ ↓ — выбрать, Enter — открыть, Esc — закрыть</p></div>`;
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
