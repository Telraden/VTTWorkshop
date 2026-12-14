import { G$ } from './reg.js';
import { HTM, askOk, esc, icon, toast, uid } from './util.js';
import { Secrets } from './lore-secrets.js';
// История версий страниц лора и записок партии (по образцу истории персонажа, versions.js).
// Снимки лежат отдельно от книги: api.histGet / api.histSet с ключом lore-<id страницы>, последние 30 на страницу.
// Снимок делается сам перед правкой: первая правка страницы за запуск, правка другим автором (ведущий или игрок
// по сети), и раз в 15 минут непрерывной правки; вручную — «Сохранить версию». Автор правки — p.eby ('' — ведущий,
// иначе ник игрока), он записывается в снимок. «Вернуть» сначала сохраняет текущее состояние отдельной версией.
// Снимки — у ведущего: игрокам по сети не уходят (у игрока своей истории копии нет).
// VTT Workshop © Sardor Isakhodjaev

const MAX = 30,
  GAP = 15 * 60 * 1000;
const KIND = { auto: 'перед правкой', manual: 'вручную', back: 'перед возвратом', other: 'правка другого автора' };
// что входит в версию страницы: текст, секреты, поля; обложка и вложения — нет (картинка большая, файлы лежат отдельно)
const FIELDS = ['title', 'cat', 'html', 'secrets', 'ptype', 'pf', 'tags', 'aliases'];
const pack = p => JSON.stringify(Object.fromEntries(FIELDS.filter(k => p[k] !== undefined).map(k => [k, p[k]])));
const key = p => 'lore-' + p.id;
const who = by => (by ? by : 'ведущий');
const lists = new Map(),
  mem = new Map(); // id страницы → { t — время последнего снимка, by — кто правил последним }
async function load(p) {
  if (!lists.has(p.id)) {
    const L = window.api && api.histGet ? await api.histGet(key(p)).catch(() => []) : [];
    lists.set(
      p.id,
      (Array.isArray(L) ? L : []).filter(x => x && x.j)
    );
  }
  return lists.get(p.id);
}
async function add(p, j, kind, by, note) {
  const L = await load(p);
  if (L.length && L[L.length - 1].j === j && kind !== 'manual') return null;
  const v = { id: uid(), t: Date.now(), kind, by: String(by || ''), note: note || '', j };
  L.push(v);
  while (L.length > MAX) L.shift();
  if (window.api && api.histSet) await api.histSet(key(p), L);
  return v;
}
// перед правкой: by — кто правит сейчас ('' — ведущий). Состояние до правки снимается сразу (синхронно), пишется потом
function before(p, by = '') {
  if (!p || !p.id) return;
  by = String(by || '');
  const m = mem.get(p.id),
    now = Date.now(),
    prev = p.eby || '';
  if (!m || m.by !== by || prev !== by || now - m.t > GAP) {
    const kind = m && (m.by !== by || prev !== by) ? 'other' : 'auto';
    add(p, pack(p), kind, prev).catch(() => {});
    mem.set(p.id, { t: now, by });
  } else m.by = by;
  p.eby = by;
}
const snap = (p, kind = 'manual', note = '') => add(p, pack(p), kind, p.eby || '', note);
// вернуть версию v: текущее — отдельной версией, потом поля версии
async function restore(p, v) {
  await snap(p, 'back', 'Перед возвратом к версии от ' + G$.Qol.dt(v.t));
  const o = JSON.parse(v.j);
  for (const k of FIELDS) {
    if (o[k] === undefined) delete p[k];
    else p[k] = o[k];
  }
  p.updated = new Date().toISOString();
  p.eby = '';
  mem.set(p.id, { t: Date.now(), by: '' });
}
// ---------- окно ----------
// b — книга, p — страница; done() — перерисовать то, откуда открыли
async function open(b, p, done) {
  if (!p) return;
  const L = await load(p);
  const row = v =>
    HTM`<li data-lhv="${v.id}"><span class="ver-w"><b>${G$.Qol.dt(v.t)}</b> <small class="badge">${KIND[v.kind] || v.kind}</small> \
      <span class="small">автор: ${esc(who(v.by))}</span>${v.note ? ` <span class="muted small">${esc(v.note)}</span>` : ''}</span>\
      <span class="row gap"><button type="button" class="btn ghost sm" data-lh="view">Посмотреть</button>\
      <button type="button" class="btn ghost sm" data-lh="back">Вернуть эту версию</button>\
      <button type="button" class="x" data-lh="del" data-tip="Удалить версию" aria-label="Удалить версию">×</button></span></li>`;
  const box = G$.Rules.modal(
    HTM`<h2>История версий: ${esc(p.title || 'Без названия')}</h2>\
      <div class="row gap ver-new"><input id="lhNote" placeholder="Заметка к версии (необязательно)" aria-label="Заметка к версии">\
      <button type="button" class="btn" data-lh="save">${icon('check')}Сохранить версию</button></div>\
      <p class="muted small">Версии сохраняются сами перед правкой: первой за запуск, правкой другого автора (ведущий или игрок по сети) и раз в 15 минут. Хранятся последние ${MAX}. Обложка и вложения в версию не входят.</p>${
        L.length
          ? `<ul class="ver-l">${[...L].reverse().map(row).join('')}</ul>`
          : '<p class="muted ver-empty">Версий пока нет. Они появятся при первой правке, или нажми «Сохранить версию».</p>'
      }<div class="lh-v" aria-live="polite"></div>`,
    'wide ver'
  );
  box.onclick = async e => {
    const t = e.target.closest('[data-lh]');
    if (!t) return;
    const k = t.dataset.lh,
      li = t.closest('[data-lhv]'),
      v = li && L.find(x => x.id === li.dataset.lhv);
    if (k === 'save') {
      await snap(p, 'manual', box.querySelector('#lhNote').value.trim());
      toast('Версия сохранена');
      return open(b, p, done);
    }
    if (!v) return;
    if (k === 'view') {
      const o = JSON.parse(v.j),
        out = box.querySelector('.lh-v');
      // как у ведущего на странице: секреты видны с пометкой, без кнопок
      out.innerHTML = HTM`<h3>${esc(o.title || '')} <small class="muted">версия от ${G$.Qol.dt(v.t)}, автор: ${esc(who(v.by))}</small></h3>\
        ${o.title !== p.title ? `<p class="small">Название тогда: «${esc(o.title || '')}», сейчас: «${esc(p.title || '')}».</p>` : ''}\
        <div class="lr-v rx-view lh-txt">${Secrets.expand({ html: o.html, secrets: o.secrets }, 'gmview').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, t, x) => esc(x || t)) || '<p class="muted">В этой версии текста не было.</p>'}</div>`;
      return out.scrollIntoView({ block: 'nearest' });
    }
    if (k === 'del') {
      L.splice(L.indexOf(v), 1);
      if (window.api && api.histSet) await api.histSet(key(p), L);
      return open(b, p, done);
    }
    if (k === 'back') {
      if (!(await askOk(`Вернуть версию от ${G$.Qol.dt(v.t)}? Текущий текст сначала сохранится отдельной версией.`, 'Вернуть'))) return;
      await restore(p, v);
      G$.Lore.persist();
      // записка партии: новая версия уходит игрокам (номер версии растет по отпечатку текста, party-notes.js)
      if (p.own && G$.PNotes) G$.PNotes.push();
      G$.Rules.close && G$.Rules.close();
      const m = document.querySelector('#mdl');
      if (m) m.remove();
      toast('Версия возвращена');
      if (done) done();
    }
  };
}
const LoreHist = { before, snap, open, load, restore, MAX };
export { LoreHist };
