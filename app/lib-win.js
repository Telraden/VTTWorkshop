// Окно папок файлов (решения автора 20.12.2026: «папки по логике: кампания → токены, карты, арты», «игроки оттуда
// себе могут иконки/токены подтягивать (своя папка)», «в нее бросать как на Foundry», «открытие папки надо внутренним
// интерфейсом»). Открывается вместо окна Windows при каждом выборе картинки (api.imgPick → main.js lib:pick).
// Слева — папки: кампания сейчас (Токены, Карты, Арты, Игроки), «Общее», у игрока по сети — «Игроки» ведущего,
// ниже — другие кампании. Справа — вложенные папки и картинки с превью. Файлы кладутся в папку проводником:
// список читается с диска при каждом открытии и по «Обновить». «С компьютера…» — прежнее окно Windows.
// Ленивый модуль (lazy.js 'libwin'), папки на диске — main-lib.js. Проверка lib1 (Electron).
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { esc, icon, toast, askText } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { Morph } from './ui-morph.js';

const LAST = 'vtt:libw:last';
const CAMP_SUB = ['Токены', 'Карты', 'Арты', 'Игроки'],
  COMMON_SUB = ['Токены', 'Карты', 'Арты'];
let cssP = null;
// стили — при первом открытии, окно показывается после их загрузки (без мигания без оформления)
const css = () =>
  cssP ||
  (cssP = new Promise(res => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'css/lib-win.css';
    l.onload = l.onerror = () => res();
    document.head.append(l);
  }));

// кампании: все из лора; текущая — та, что у стола, персонажа или выбрана на главной (save-dirs.js)
function campsNow() {
  const L = G$.Lore;
  const camps = (L && L.campaigns ? L.campaigns() : [])
    .filter(b => b && b.id)
    .map(b => ({ id: String(b.id), name: String(b.name || 'Кампания') }));
  const nm = G$.SaveDirs && G$.SaveDirs.campOf ? G$.SaveDirs.campOf({}) : '';
  const cur = camps.find(c => c.name === nm) || null;
  return { camps, cur };
}
const readLast = () => {
  try {
    return JSON.parse(localStorage.getItem(LAST) || 'null');
  } catch (e) {
    return null;
  }
};
const keepLast = (key, rel) => {
  try {
    localStorage.setItem(LAST, JSON.stringify({ key, rel }));
  } catch (e) {
    /* без памяти места — откроется папка кампании */
  }
};
const thumb = (key, rel, t) => `vttlib://x/?k=${encodeURIComponent(key)}&p=${encodeURIComponent(rel)}${t ? '&t=' + t : ''}`;
const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ');

// st: { key, rel, sel, q, roots, data, camps, cur, net, o }
function sideHtml(st) {
  const row = (key, rel, name, cls = '') => {
    const on = st.key === key && (st.rel || '') === rel;
    return `<li><button type="button" class="lbw-dir${cls}${on ? ' on' : ''}" data-lbk="${esc(key)}" data-lbr="${esc(rel)}"${
      on ? ' aria-current="true"' : ''
    }>${esc(name)}</button></li>`;
  };
  const block = (key, name, subs) =>
    `<li class="lbw-root"><span class="lbw-rn">${esc(name)}</span><ul>${row(key, '', 'Вся папка', ' lbw-all')}${subs
      .map(s => row(key, s, s))
      .join('')}</ul></li>`;
  const out = [];
  if (st.cur) out.push(block('c:' + st.cur.id, st.cur.name, CAMP_SUB));
  out.push(block('common', 'Общее', COMMON_SUB));
  if (st.net) out.push(`<li class="lbw-root"><span class="lbw-rn">Ведущий</span><ul>${row('net', '', 'Игроки')}</ul></li>`);
  const others = st.camps.filter(c => !st.cur || c.id !== st.cur.id);
  // кампания сейчас не выбрана — все кампании сразу списком, без «Других»
  if (!st.cur) out.unshift(...others.map(c => block('c:' + c.id, c.name, CAMP_SUB)));
  else if (others.length)
    out.push(
      `<li class="lbw-root"><details class="lbw-more"${others.some(c => st.key === 'c:' + c.id) ? ' open' : ''}><summary>Другие кампании</summary><ul>${others
        .map(c => block('c:' + c.id, c.name, CAMP_SUB))
        .join('')}</ul></details></li>`
    );
  return `<ul class="lbw-tree">${out.join('')}</ul>`;
}
function rootName(st, key) {
  if (key === 'common') return 'Общее';
  if (key === 'net') return 'Ведущий: Игроки';
  const c = st.camps.find(x => 'c:' + x.id === key);
  return c ? c.name : 'Кампания';
}
function crumbHtml(st) {
  const parts = (st.rel || '').split('/').filter(Boolean);
  const bits = [`<button type="button" class="lbw-cr" data-lbk="${esc(st.key)}" data-lbr="">${esc(rootName(st, st.key))}</button>`];
  parts.forEach((p, i) =>
    bits.push(
      `<span aria-hidden="true">›</span><button type="button" class="lbw-cr" data-lbk="${esc(st.key)}" data-lbr="${esc(
        parts.slice(0, i + 1).join('/')
      )}">${esc(p)}</button>`
    )
  );
  return `<nav class="lbw-crumbs" aria-label="Путь">${bits.join('')}</nav>`;
}
function gridHtml(st) {
  const d = st.data;
  if (!d) return '<p class="lbw-empty muted">Загрузка…</p>';
  if (d.err) return `<p class="lbw-empty muted">${esc(d.err)}</p>`;
  const q = (st.q || '').trim().toLowerCase(),
    rel = st.rel ? st.rel + '/' : '';
  const dirs = d.dirs.filter(n => !q || n.toLowerCase().includes(q)),
    files = d.files.filter(f => !q || f.name.toLowerCase().includes(q));
  if (!dirs.length && !files.length)
    return `<p class="lbw-empty muted">${
      q ? 'Ничего не нашлось.' : 'Здесь пока пусто. Скопируй картинки (PNG, JPG, WebP, GIF) в эту папку проводником и нажми «Обновить».'
    }</p>`;
  return `<div class="lbw-cells" role="listbox" aria-label="Файлы">${dirs
    .map(
      n =>
        `<button type="button" class="lbw-cell lbw-fold" data-lbk="${esc(st.key)}" data-lbr="${esc(rel + n)}"><span class="lbw-ic" aria-hidden="true">${icon(
          'u-container'
        )}</span><span class="lbw-nm">${esc(n)}</span></button>`
    )
    .join('')}${files
    .map(f => {
      const r = rel + f.name,
        on = st.sel === r;
      return `<button type="button" class="lbw-cell lbw-file${on ? ' on' : ''}" role="option" aria-selected="${on}" data-lbf="${esc(
        r
      )}"><img src="${esc(thumb(st.key, r, f.t))}" alt="" loading="lazy" decoding="async"><span class="lbw-nm">${esc(f.name)}</span><span class="lbw-sz muted">${kb(
        f.size
      )}</span></button>`;
    })
    .join('')}</div>`;
}
function footHtml(st) {
  const d = st.data;
  const where = st.key === 'net' ? 'Папка «Игроки» на компьютере ведущего.' : d && d.dir ? 'Папка на диске: ' + d.dir : '';
  return `<p class="lbw-where muted">${esc(where)}</p><div class="lbw-act"><button type="button" class="btn ghost" data-lbsys="1">С компьютера…</button><button type="button" class="btn" data-lbok="1"${
    st.sel ? '' : ' disabled'
  }>Выбрать</button></div>`;
}

// окно выбора: ответ { key, rel, camps } (файл из папки), { d } (data:URL из папки ведущего), { sys: 1 } — окно Windows, null — отмена
async function pick(o = {}) {
  await css();
  if (G$.Lore && G$.Lore.ensure) await G$.Lore.ensure().catch(() => {});
  const { camps, cur } = campsNow();
  const info = (await api.libRoots(camps)) || { roots: [] };
  const st = { key: '', rel: '', sel: '', q: '', camps, cur, net: !!info.net, data: null, o };
  const last = readLast();
  const okKey = k => k === 'common' || (k === 'net' && st.net) || camps.some(c => 'c:' + c.id === k);
  if (last && okKey(last.key)) {
    // последняя папка — если она своей кампании, «Общее» или ведущего; чужая кампания — к текущей
    const other = /^c:/.test(last.key) && cur && last.key !== 'c:' + cur.id;
    if (!other) Object.assign(st, { key: last.key, rel: last.rel || '' });
  }
  if (!st.key) st.key = cur ? 'c:' + cur.id : 'common';

  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'mdl lbw-o';
    ov.id = 'libw';
    ov.innerHTML = `<div class="mdl-b lbw"><button type="button" class="x mdl-x" data-lbx="1" aria-label="Закрыть" data-tip="Закрыть (Esc)">${icon(
      'close'
    )}</button><h2>${esc(o.title || 'Выбор картинки')}</h2><div class="lbw-bar frow"><div class="lbw-crb"></div><input type="search" class="lbw-q" placeholder="Найти в папке" aria-label="Найти в папке" autocomplete="off" spellcheck="false"><button type="button" class="btn ghost sm" data-lbre="1">Обновить</button><button type="button" class="btn ghost sm" data-lbnew="1">Новая папка</button></div><div class="lbw-main"><nav class="lbw-side" aria-label="Папки"></nav><div class="lbw-grid"></div></div><div class="lbw-foot"></div></div>`;
    document.body.append(ov);
    const box = ov.firstElementChild,
      side = box.querySelector('.lbw-side'),
      grid = box.querySelector('.lbw-grid'),
      foot = box.querySelector('.lbw-foot'),
      crb = box.querySelector('.lbw-crb'),
      qIn = box.querySelector('.lbw-q'),
      newBtn = box.querySelector('[data-lbnew]');
    dlgOpen(ov, box);
    let done = false;
    const finish = r => {
      if (done) return;
      done = true;
      ov.remove();
      dlgClose(ov);
      resolve(r);
    };
    const draw = () => {
      Morph.html(side, sideHtml(st));
      Morph.html(crb, crumbHtml(st));
      Morph.html(grid, gridHtml(st));
      Morph.html(foot, footHtml(st));
      newBtn.hidden = st.key === 'net';
    };
    let seq = 0;
    const load = async () => {
      const n = ++seq;
      st.data = null;
      draw();
      let d;
      try {
        d = await api.libList(st.key, st.rel, camps);
      } catch (e) {
        d = { err: 'Папку не удалось прочитать.' };
      }
      if (n !== seq || done) return;
      st.data =
        d && (d.files || d.err)
          ? { dirs: d.dirs || [], files: d.files || [], err: d.err, dir: d.dir }
          : { err: 'Папку не удалось прочитать.' };
      if (st.sel && !st.data.files.some(f => (st.rel ? st.rel + '/' : '') + f.name === st.sel)) st.sel = '';
      draw();
    };
    const go = (key, rel) => {
      st.key = key;
      st.rel = rel || '';
      st.sel = '';
      st.q = qIn.value = '';
      keepLast(st.key, st.rel);
      load();
    };
    const take = async () => {
      if (!st.sel) return;
      if (st.key === 'net') {
        const d = await api.libTake('net', st.sel, { ref: false });
        if (!d) return toast('Файл ведущего не получен. Проверь связь и попробуй снова.', 'err');
        return finish({ d });
      }
      finish({ key: st.key, rel: st.sel, camps });
    };
    box.addEventListener('click', async e => {
      const t = e.target.closest('button');
      if (!t || !box.contains(t)) return;
      if (t.dataset.lbx) return finish(null);
      if (t.dataset.lbk !== undefined) return go(t.dataset.lbk, t.dataset.lbr);
      if (t.dataset.lbf !== undefined) {
        // повторный щелчок по выбранной — снять выбор (Sel.again, решение автора 15.12.2026)
        st.sel = st.sel === t.dataset.lbf ? '' : t.dataset.lbf;
        return draw();
      }
      if (t.dataset.lbok) return take();
      if (t.dataset.lbsys) return finish({ sys: 1 });
      if (t.dataset.lbre) return load();
      if (t.dataset.lbnew) {
        const n = await askText('Название новой папки', '');
        if (!n || !String(n).trim()) return;
        const ok = await api.libMkdir(st.key, st.rel, String(n).trim(), camps);
        if (!ok) return toast('Папку создать не удалось.', 'err');
        return load();
      }
    });
    box.addEventListener('dblclick', e => {
      const t = e.target.closest('[data-lbf]');
      if (!t) return;
      st.sel = t.dataset.lbf;
      take();
    });
    // щелчок в пустое место списка — снять выбор
    grid.addEventListener('click', e => {
      if (!e.target.closest('button') && st.sel) {
        st.sel = '';
        draw();
      }
    });
    qIn.addEventListener('input', () => {
      st.q = qIn.value;
      Morph.html(grid, gridHtml(st));
    });
    ov.addEventListener('pointerdown', e => {
      if (e.target === ov) finish(null);
    });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (qIn.value && document.activeElement === qIn) {
          qIn.value = st.q = '';
          return Morph.html(grid, gridHtml(st));
        }
        return finish(null);
      }
      if (
        e.key === 'Enter' &&
        st.sel &&
        e.target.closest &&
        !e.target.closest('input, [data-lbk], [data-lbx], [data-lbsys], [data-lbre], [data-lbnew]')
      ) {
        e.preventDefault();
        take();
      }
    });
    draw();
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
    load();
  });
}

const LibWin = { pick };
reg({ LibWin: () => LibWin });
export { LibWin };
