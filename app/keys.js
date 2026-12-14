/* global Highlight */
import { G$ } from './reg.js';
import { syncMark, toast } from './util.js';
import { Sheet } from './sheet.js';
import { TS } from './table-state.js';
import { Chars } from './data-io.js';
// Общие сочетания клавиш, как в браузере и офисных программах:
// Ctrl+F — поиск по тексту на экране (F3 / Shift+F3 или Enter / Shift+Enter — следующее и предыдущее, Esc — закрыть),
// Ctrl+S — сохранить сейчас, Ctrl+, — настройки, Ctrl+N — новый персонаж, Ctrl+Enter — следующий шаг мастера создания,
// Enter или PageDown у игрока на столе — «Закончить ход» (у ведущего PageDown обрабатывает сам стол).
// Клавиши проверяются по физической кнопке (e.code), поэтому работают и на русской раскладке.
// Найденное подсвечивается через CSS Custom Highlight API: текст страницы не меняется.
// VTT Workshop © Sardor Isakhodjaev.
let bar = null,
  hits = [],
  cur = 0,
  mo = null,
  moT = 0,
  moFirst = 0;
const HL = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight !== 'undefined';
// «е» и «ё» при поиске не различаются (длина строки не меняется, позиции совпадают)
const norm = s => s.toLowerCase().replace(/ё/g, 'е');
// где искать: открытое окно поверх всего, иначе экран приложения
const scope = () => document.querySelector('#mdl') || document.querySelector('.modal') || document.querySelector('#view') || document.body;
function collect(q) {
  hits = [];
  const s = norm(q);
  if (!s) return;
  const w = document.createTreeWalker(scope(), NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement;
      if (!p || p.closest('#findBar, script, style, svg, select')) return NodeFilter.FILTER_REJECT;
      // свернутое и спрятанное не ищем: его не видно
      if (!p.getClientRects().length) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n;
  while ((n = w.nextNode()) && hits.length < 3000) {
    const t = norm(n.nodeValue);
    for (let i = t.indexOf(s); i >= 0 && hits.length < 3000; i = t.indexOf(s, i + s.length)) {
      const r = new Range();
      r.setStart(n, i);
      r.setEnd(n, i + s.length);
      hits.push(r);
    }
  }
}
function paint(scroll) {
  if (!bar) return;
  cur = hits.length ? (cur + hits.length) % hits.length : 0;
  if (HL) {
    CSS.highlights.set('vtt-find', new Highlight(...hits));
    if (hits[cur]) CSS.highlights.set('vtt-find-cur', new Highlight(hits[cur]));
    else CSS.highlights.delete('vtt-find-cur');
  }
  const q = bar.querySelector('input').value;
  bar.querySelector('.fb-n').textContent = !q ? '' : hits.length ? `${cur + 1} из ${hits.length}` : 'Не найдено';
  bar.classList.toggle('none', !!q && !hits.length);
  if (scroll && hits[cur]) {
    const el = hits[cur].startContainer.parentElement;
    // свернутый блок, в котором лежит найденное, раскрывается
    const d = el && el.closest('details:not([open])');
    if (d) d.open = true;
    const r = hits[cur].getBoundingClientRect();
    if (el && (r.top < 60 || r.bottom > innerHeight - 20 || r.left < 0 || r.right > innerWidth))
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
}
function run(scroll = true) {
  collect(bar.querySelector('input').value);
  paint(scroll);
}
function step(d) {
  if (!bar || !hits.length) return;
  cur += d;
  paint(true);
}
function close() {
  if (!bar) return;
  bar.remove();
  bar = null;
  hits = [];
  if (mo) mo.disconnect();
  mo = null;
  if (HL) {
    CSS.highlights.delete('vtt-find');
    CSS.highlights.delete('vtt-find-cur');
  }
}
function open() {
  const sel = String(getSelection() || '').trim();
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'findBar';
    bar.setAttribute('role', 'search');
    bar.innerHTML =
      '<input type="search" placeholder="Найти на экране" aria-label="Найти на экране">' +
      '<small class="fb-n" aria-live="polite"></small>' +
      '<button type="button" class="x" data-fb="-1" data-tip="Предыдущее (Shift+Enter, Shift+F3)" aria-label="Предыдущее">▲</button>' +
      '<button type="button" class="x" data-fb="1" data-tip="Следующее (Enter, F3)" aria-label="Следующее">▼</button>' +
      '<button type="button" class="x" data-fb="x" data-tip="Закрыть (Esc)" aria-label="Закрыть">✕</button>';
    document.body.appendChild(bar);
    const q = bar.querySelector('input');
    q.oninput = () => {
      cur = 0;
      run();
    };
    q.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
      }
    };
    bar.onclick = e => {
      const b = e.target.closest('[data-fb]');
      if (!b) return;
      if (b.dataset.fb === 'x') return close();
      step(Number(b.dataset.fb));
    };
    // экран перерисовался (другая вкладка, раскрыли блок) — найденное пересчитывается
    mo = new MutationObserver(list => {
      // свои изменения (счетчик «3 из 12») не считаются, иначе пересчет шел бы по кругу
      if (list.every(m => bar && bar.contains(m.target))) return;
      // пауза 250 мс после изменений, но не дольше секунды, если экран меняется без остановки
      clearTimeout(moT);
      if (!moFirst) moFirst = Date.now();
      moT = setTimeout(
        () => {
          moFirst = 0;
          if (bar) run(false);
        },
        Date.now() - moFirst > 1000 ? 0 : 250
      );
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  const q = bar.querySelector('input');
  if (sel && sel.length < 80 && !sel.includes('\n')) q.value = sel;
  q.focus();
  q.select();
  run();
}
const inField = () => {
  const a = document.activeElement;
  return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
};
document.addEventListener(
  'keydown',
  e => {
    if (/[?&]player=/.test(location.search)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && e.code === 'KeyF') {
      e.preventDefault();
      e.stopPropagation();
      return open();
    }
    if (e.key === 'F3') {
      e.preventDefault();
      if (!bar) return open();
      return step(e.shiftKey ? -1 : 1);
    }
    if (e.key === 'Escape' && bar) {
      e.stopImmediatePropagation();
      return close();
    }
    if (mod && !e.altKey && e.code === 'KeyS') {
      e.preventDefault();
      // поле с фокусом теряет его: его change успевает поставить запись в очередь; затем пишется все отложенное сразу
      const a = document.activeElement;
      if (a && a !== document.body && typeof a.blur === 'function') a.blur();
      return (async () => {
        await (G$.flushAll ? G$.flushAll() : Promise.resolve()).catch(() => {});
        const st = G$.state;
        // в режиме «Править» лист сохраняется по кнопке «Готово»: там можно и отменить правки
        if (st && st.view === 'char' && st.char && Sheet.editing()) return toast('Идет правка: сохранить — кнопкой «Готово»');
        if (st && st.view === 'char' && st.char) {
          await Chars.save(st.char);
          return syncMark('ok', 'Лист сохранен (Ctrl+S)');
        }
        syncMark('ok', 'Сохранено (Ctrl+S): остальное тоже сохраняется само');
      })();
    }
    // новый персонаж: главная и окно выбора системы
    if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyN' && !inField() && !document.querySelector('#mdl')) {
      e.preventDefault();
      return Promise.resolve(G$.go('home')).then(() =>
        setTimeout(() => {
          const b = document.querySelector('[data-pick="new"]');
          if (b) b.click();
        }, 60)
      );
    }
    // мастер создания: следующий шаг (кнопка «… →» внизу шага)
    if (mod && !e.altKey && e.key === 'Enter' && !document.querySelector('#mdl')) {
      const nx = document.querySelector('.wz-foot .btn[data-step]:not(.ghost)');
      if (nx && nx.offsetParent) {
        e.preventDefault();
        return nx.click();
      }
    }
    // игрок на столе: «Закончить ход», если сейчас его ход (кнопка видна)
    if (!mod && !e.altKey && !e.shiftKey && (e.key === 'Enter' || e.key === 'PageDown') && !inField() && !document.querySelector('#mdl')) {
      const a = document.activeElement,
        fin = TS.player ? document.querySelector('.tb-ct-nav [data-tcnext]') : null;
      if (fin && fin.offsetParent && (!a || a === document.body || e.key === 'PageDown')) {
        e.preventDefault();
        return fin.click();
      }
    }
    if (mod && !e.altKey && e.code === 'Comma' && !inField()) {
      e.preventDefault();
      return G$.go('about');
    }
  },
  true
);
export const Find = { open, close };
