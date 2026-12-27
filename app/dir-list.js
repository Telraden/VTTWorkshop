import { HTM, esc, icon, askText, askOk } from './util.js';
// Список с папками и поиском для вкладок стола (как каталоги Foundry: сцены, персонажи, журналы).
// Сверху — «Создать» и «Папка», под ними поиск, сортировка по алфавиту и «свернуть все».
// Папки и то, что в них лежит, хранятся в store.dirs[kind] = { f: [{ id, name, open }], of: { id элемента: id папки }, az }.
// Элемент перетаскивается на заголовок папки (положить) или на пустое место списка (вынуть из папки).
// VTT Workshop © Sardor Isakhodjaev
const H = {}; // kind → { store(), save(), render() }
const did = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
function dirOf(kind) {
  const h = H[kind],
    S = h && h.store();
  if (!S) return { f: [], of: {}, az: false };
  S.dirs = S.dirs || {};
  const D = (S.dirs[kind] = S.dirs[kind] || { f: [], of: {}, az: false });
  D.f = D.f || [];
  D.of = D.of || {};
  return D;
}
// kind — вид списка; opt: { items: [{ id, name, html }], create: html кнопки «Создать», extra: html других кнопок, fbtn(папка): html кнопок папки, empty, q }
function html(kind, opt) {
  const D = dirOf(kind),
    q = String(opt.q || '').toLowerCase(),
    items = [...(opt.items || [])],
    known = new Set(D.f.map(f => f.id));
  if (D.az) items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ru'));
  const li = it =>
      `<li class="dir-i" data-diri="${esc(it.id)}" data-dirk="${kind}"${
        q &&
        !String(it.name || '')
          .toLowerCase()
          .includes(q)
          ? ' hidden'
          : ''
      }>${it.html}</li>`,
    inF = id => items.filter(it => D.of[it.id] === id),
    root = items.filter(it => !known.has(D.of[it.id]));
  const folders = D.f
    .slice()
    .sort((a, b) => (D.az ? String(a.name).localeCompare(String(b.name), 'ru') : 0))
    .map(f => {
      const L = inF(f.id),
        hit =
          q &&
          L.some(it =>
            String(it.name || '')
              .toLowerCase()
              .includes(q)
          );
      return HTM`<li class="dir-f${f.open || hit ? ' open' : ''}" data-dirf="${esc(f.id)}" data-dirk="${kind}"><div class="dir-fh" data-tip="Щелчок — открыть или свернуть. Перетащи сюда, чтобы положить в папку"><button type="button" class="dir-ft" data-dirtog="${esc(f.id)}" data-dirk="${kind}">${icon('u-folder')}<span>${esc(f.name)}</span><small>${L.length}</small></button>${opt.fbtn ? opt.fbtn(f) : ''}<button type="button" class="x" data-dirren="${esc(f.id)}" data-dirk="${kind}" data-tip="Переименовать папку" aria-label="Переименовать папку">${icon('u-edit')}</button><button type="button" class="x" data-dirdel="${esc(f.id)}" data-dirk="${kind}" data-tip="Удалить папку (содержимое останется в списке)" aria-label="Удалить папку">×</button></div><ul class="dir-l">${L.map(li).join('') || '<li class="dir-e muted small">Пусто: перетащи сюда</li>'}</ul></li>`;
    })
    .join('');
  return HTM`<div class="dir" data-dir="${kind}"><div class="dir-top">${opt.create || ''}<button type="button" class="btn ghost sm" data-dirnew="${kind}">${icon('u-folder')}Папка</button>${opt.extra || ''}</div>
    <div class="dir-s"><input type="search" data-dirq="${kind}" value="${esc(opt.q || '')}" placeholder="${esc(opt.ph || 'Найти')}" aria-label="${esc(opt.ph || 'Найти')}"><button type="button" class="x${D.az ? ' on' : ''}" data-diraz="${kind}" data-tip="${D.az ? 'Сортировка по алфавиту. Щелчок — как добавлены' : 'Сортировать по алфавиту'}" aria-label="Сортировать по алфавиту" aria-pressed="${!!D.az}">${icon('u-sort')}</button><button type="button" class="x" data-dircoll="${kind}" data-tip="Свернуть все папки" aria-label="Свернуть все папки">${icon('u-collapse')}</button></div>
    <ul class="dir-root" data-dirroot="${kind}">${folders}${root.map(li).join('')}${items.length ? '' : `<li class="dir-e muted small">${esc(opt.empty || 'Здесь пока ничего нет')}</li>`}</ul></div>`;
}
const redo = kind => {
  const h = H[kind];
  if (!h) return;
  h.save();
  h.render();
};
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest('[data-dirnew],[data-dirtog],[data-dirren],[data-dirdel],[data-diraz],[data-dircoll]');
    if (!b) return;
    const d = b.dataset,
      kind = d.dirnew || d.diraz || d.dircoll || d.dirk;
    if (!H[kind]) return;
    e.stopPropagation();
    const D = dirOf(kind);
    if (d.dirnew) {
      const n = await askText('Название папки', 'Новая папка');
      if (!n || !n.trim()) return;
      D.f.push({ id: did(), name: n.trim().slice(0, 60), open: true });
    } else if (d.dirtog) {
      const f = D.f.find(x => x.id === d.dirtog);
      if (f) f.open = !f.open;
    } else if (d.dirren) {
      const f = D.f.find(x => x.id === d.dirren);
      const n = f && (await askText('Новое название папки', f.name));
      if (!n || !n.trim()) return;
      f.name = n.trim().slice(0, 60);
    } else if (d.dirdel) {
      const f = D.f.find(x => x.id === d.dirdel);
      if (!f || !(await askOk(`Удалить папку «${f.name}»? Ее содержимое останется в списке.`))) return;
      D.f = D.f.filter(x => x !== f);
      for (const k of Object.keys(D.of)) if (D.of[k] === f.id) delete D.of[k];
    } else if (d.diraz) D.az = !D.az;
    else if (d.dircoll) for (const f of D.f) f.open = false;
    redo(kind);
  },
  true
);
// поиск без перерисовки: фокус и набранный текст остаются
document.addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.dirq;
  if (!k || !H[k]) return;
  const box = e.target.closest('.dir'),
    q = e.target.value.toLowerCase();
  if (H[k].q) H[k].q(e.target.value);
  box.querySelectorAll('.dir-i').forEach(li => (li.hidden = !!q && !li.textContent.toLowerCase().includes(q)));
  box.querySelectorAll('.dir-f').forEach(f => {
    const any = [...f.querySelectorAll('.dir-i')].some(li => !li.hidden);
    f.hidden = !!q && !any && !f.querySelector('.dir-ft').textContent.toLowerCase().includes(q);
    if (q && any) f.classList.add('open');
  });
});
// перетаскивание элемента в папку
document.addEventListener('dragstart', e => {
  const li = e.target.closest && e.target.closest('[data-diri]');
  if (!li || !e.dataTransfer) return;
  e.dataTransfer.setData('text/vtt-dir', li.dataset.dirk + '|' + li.dataset.diri);
});
const dropOf = e => e.target.closest && e.target.closest('.dir-f, [data-dirroot]');
document.addEventListener('dragover', e => {
  const t = dropOf(e);
  if (!t || !e.dataTransfer || ![...e.dataTransfer.types].includes('text/vtt-dir')) return;
  e.preventDefault();
  document.querySelectorAll('.dir-over').forEach(x => x.classList.remove('dir-over'));
  (t.classList.contains('dir-f') ? t : t).classList.add('dir-over');
});
document.addEventListener('dragleave', e => {
  const t = dropOf(e);
  if (t && !t.contains(e.relatedTarget)) t.classList.remove('dir-over');
});
document.addEventListener('drop', e => {
  const t = dropOf(e),
    v = e.dataTransfer && e.dataTransfer.getData('text/vtt-dir');
  document.querySelectorAll('.dir-over').forEach(x => x.classList.remove('dir-over'));
  if (!t || !v) return;
  const [kind, id] = v.split('|'),
    f = e.target.closest('.dir-f');
  if (!H[kind] || (f ? f.dataset.dirk : t.dataset.dirroot) !== kind) return;
  e.preventDefault();
  e.stopPropagation();
  const D = dirOf(kind);
  if (f) {
    D.of[id] = f.dataset.dirf;
    const F = D.f.find(x => x.id === f.dataset.dirf);
    if (F) F.open = true;
    if (H[kind].put) H[kind].put(id, F);
  } else delete D.of[id];
  redo(kind);
});
// h: { store: () => объект, где хранить папки, save, render, q(текст) — запомнить поиск, put(id, папка) — элемент положили в папку }
const Dir = { html, on: (kind, h) => (H[kind] = h), of: dirOf };
export { Dir };
