import { G$, reg } from './reg.js';
import { HTM, $, askText, esc, icon, toast, askOk } from './util.js';
import { Sel } from './ui-select.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ ICO_LIB: () => ICO_LIB, icoSrc: () => icoSrc, Icons: () => Icons }, { ICO_LIB: v => (ICO_LIB = v) });
// Библиотека иконок: импорт (архив, папка, картинки), разделы, поиск, выбор иконки для любого элемента листа.
// В персонаже хранится ссылка "ico:<id>", поэтому перенос иконки в другой раздел ничего не ломает.
// VTT Workshop © Sardor Isakhodjaev
let ICO_LIB = { base: '', icons: [] };
const icoSrc = v => {
  if (!v || typeof v !== 'string' || !v.startsWith('ico:')) return v || '';
  const i = ICO_LIB.icons.find(x => x.id === v.slice(4));
  return i ? (i.file.startsWith('data:') ? i.file : ICO_LIB.base + i.file.split('/').map(encodeURIComponent).join('/')) : '';
};
const Icons = (() => {
  async function load() {
    try {
      ICO_LIB = (await api.icoList()) || { base: '', icons: [] };
    } catch (e) {
      ICO_LIB = { base: '', icons: [] };
    }
  }
  const cats = () => {
    const m = {};
    ICO_LIB.icons.forEach(i => (m[i.cat] = (m[i.cat] || 0) + 1));
    return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  };
  async function importIcons(kind) {
    const r = await api.icoImport(kind);
    if (!r) return null;
    await load();
    toast(`Добавлено иконок: ${r.added}, всего ${r.total}`);
    return r;
  }
  // окно выбора; manage = true — режим сортировки (перенос между разделами, удаление)
  function pick(onPick, opt = {}) {
    const st = { cat: opt.cat || '', q: '', sel: null };
    const box = G$.Rules.modal(`<h2>${opt.manage ? 'Библиотека иконок' : 'Выбор иконки'}</h2><div class="ip"></div>`, 'wide');
    const draw = () => {
      const C = cats(),
        q = st.q.trim().toLowerCase();
      const L = ICO_LIB.icons.filter(i => (!st.cat || i.cat === st.cat) && (!q || (i.name + ' ' + i.cat).toLowerCase().includes(q)));
      const sel = st.sel && ICO_LIB.icons.find(i => i.id === st.sel);
      $('.ip', box).innerHTML = ICO_LIB.icons.length
        ? HTM`<div class="ip-w"><nav class="ip-cats"><button type="button" data-ipc=""${!st.cat ? ' class="on"' : ''}>Все <small>${ICO_LIB.icons.length}</small>\
          </button>${C.map(
            ([c, n]) =>
              `<button type="button" data-ipc="${esc(c)}"${st.cat === c ? ' class="on"' : ''}>${esc(c)} <small>${n}</small></button>`
          ).join('')}\
          </nav>
        \
          <div class="ip-m">\
          <div class="row gap"><input class="ip-q" type="search" placeholder="Поиск по названию и разделу" value="${esc(st.q)}">\
          <span class="muted small">${L.length}</span></div>
        <div class="ip-grid">${L.slice(0, 600)
          .map(
            i =>
              HTM`<button type="button" class="ip-i${st.sel === i.id ? ' on' : ''}" data-ipi="${i.id}" data-tip="${esc(i.name)} · ${esc(i.cat)}" aria-label="${esc(i.name)} · ${esc(i.cat)}">\
                <img loading="lazy" src="${icoSrc('ico:' + i.id)}" alt=""></button>`
          )
          .join('')}\
          </div>${L.length > 600 ? '<p class="muted small">Показаны первые 600, уточни раздел или поиск.</p>' : ''}</div>\
          </div>
        <div class="row gap ip-foot">${
          opt.manage && sel
            ? HTM`<img class="ip-big" src="${icoSrc('ico:' + sel.id)}" alt=""><input data-ipname value="${esc(sel.name)}" data-tip="Название" aria-label="Название">\
              <select data-ipmove>${C.map(([c]) => `<option${c === sel.cat ? ' selected' : ''}>${esc(c)}</option>`).join(
                ''
              )}<option value="__new">Новый раздел…</option>\
              </select><button type="button" class="btn danger sm" data-ipdel="1">${icon('delete')}Удалить</button>`
            : ''
        }\
          
          \
          <span class="sp">\
          </span>${
            !opt.manage
              ? HTM`<button type="button" class="btn ghost sm" data-ipnone="1">Без иконки</button><button type="button" class="btn ghost sm" data-ipfile="1">${icon('import')}\
                Своя \
                картинка</button>`
              : ''
          }\
          <button \
          type="button" class="btn ghost sm" data-ipimp="file">${icon('import')}Добавить: архив или картинки</button>\
          <button type="button" class="btn ghost sm" data-ipimp="folder">Папку</button></div>`
        : HTM`<p>Библиотека пуста. Добавь архив .zip с иконками (папки внутри станут разделами), папку или отдельные картинки.</p>\
          <div class="row gap"><button type="button" class="btn" data-ipimp="file">${icon('import')}Архив или картинки</button>\
          <button type="button" class="btn ghost" data-ipimp="folder">Папку</button>${
            !opt.manage ? `<button type="button" class="btn ghost" data-ipfile="1">Своя картинка без библиотеки</button>` : ''
          }\
          </div>`;
    };
    box.oninput = e => {
      if (e.target.classList.contains('ip-q')) {
        st.q = e.target.value;
        const p = e.target.selectionStart;
        draw();
        const n = $('.ip-q', box);
        n.focus();
        n.setSelectionRange(p, p);
      }
    };
    box.onchange = async e => {
      const t = e.target,
        sel = st.sel;
      if (t.hasAttribute('data-ipmove')) {
        let c = t.value;
        if (c === '__new') {
          c = await askText('Название нового раздела');
          if (!c) return draw();
        }
        await api.icoUpdate(sel, { cat: c });
        await load();
        return draw();
      }
      if (t.hasAttribute('data-ipname')) {
        await api.icoUpdate(sel, { name: t.value });
        await load();
      }
    };
    box.onclick = async e => {
      const b = e.target.closest('button');
      // библиотека: щелчок по пустому месту сетки снимает выбор (ui-select.js, решение автора 15.12.2026)
      if (!b && opt.manage && st.sel && e.target.closest('.ip-grid') && Sel.blank(e, '.ip-i')) {
        st.sel = null;
        return draw();
      }
      if (!b) return;
      if (b.dataset.ipc !== undefined) {
        st.cat = b.dataset.ipc;
        return draw();
      }
      if (b.dataset.ipi) {
        if (opt.manage) {
          // повторное нажатие на выбранную — снять выбор
          st.sel = Sel.again(st.sel, b.dataset.ipi);
          return draw();
        }
        $('#mdl').remove();
        return onPick && onPick('ico:' + b.dataset.ipi);
      }
      if (b.dataset.ipnone) {
        $('#mdl').remove();
        return onPick && onPick('');
      }
      if (b.dataset.ipfile) {
        const d = await api.imgPick();
        if (d) {
          $('#mdl').remove();
          onPick && onPick(d);
        }
        return;
      }
      if (b.dataset.ipimp) {
        await importIcons(b.dataset.ipimp);
        return draw();
      }
      if (b.dataset.ipdel) {
        if (!(await askOk('Удалить иконку из библиотеки? Там, где она стояла, станет пусто.'))) return;
        await api.icoDelete(st.sel);
        st.sel = null;
        await load();
        return draw();
      }
    };
    draw();
  }
  return { load, pick, cats, importIcons };
})();

export { ICO_LIB, Icons, icoSrc };
