import { HTM, esc, icon, uid } from './util.js';
import { G$ } from './reg.js';
import { Lore } from './lore.js';
// Хроника: выводы и улики у сюжетной нити (идея «правила трех улик» из The Alexandrian).
// Вывод — то, что игроки должны понять. У каждого вывода свои улики: где найти (место, НИП, страница лора) и отметка «найдена».
// Если улик меньше трех, вывод помечается: игроки легко пропустят одну-две, и сюжет застрянет.
// Данные: нить.concl = [{ id, t, clues: [{ id, t, ref, found }] }]; ref — 'n:…', 'c:…', 'g:…' или 'p:<книга>/<страница>'.
// VTT Workshop © Sardor Isakhodjaev
const NEED = 3;
// X: B (книга кампании), D, ents, nm, save, draw
function makeClues(X) {
  const CL = x => (x.concl = x.concl || []);
  const KS = c => (c.clues = c.clues || []);
  // страницы лора кампании и ее сеттинга: куда может вести улика
  const pages = () => {
    const par = X.B.parent && Lore.book(X.B.parent);
    return [X.B, par].filter(Boolean).flatMap(b => b.pages.map(p => ({ ref: `p:${b.id}/${p.id}`, name: p.title, b, p })));
  };
  const page = ref => pages().find(x => x.ref === ref);
  const refName = ref => (!ref ? '' : ref.startsWith('p:') ? (page(ref) || { name: '?' }).name : X.nm(ref));
  // выбор «где найти»: сначала страницы лора (места, персоны), потом НИП и персонажи
  const refSel = (attr, cur) =>
    HTM`<select ${attr}><option value="">— где найти —</option><optgroup label="Страницы лора">${pages()
      .map(x => `<option value="${esc(x.ref)}"${x.ref === cur ? ' selected' : ''}>${esc(x.name)}</option>`)
      .join('')}</optgroup>\
      <optgroup label="НИП и персонажи">${X.ents()
        .map(e => `<option value="${esc(e.ref)}"${e.ref === cur ? ' selected' : ''}>${esc(e.name)}</option>`)
        .join('')}</optgroup></select>`;
  // ссылка «где найти»: страница открывается в лоре, НИП и персонажи — в хронике
  const refLink = ref =>
    !ref
      ? ''
      : ref.startsWith('p:')
        ? `<button type="button" class="cl-at" data-cl="go|${esc(ref)}">${esc(refName(ref))}</button>`
        : `<button type="button" class="cl-at" data-cgo="${esc(ref)}">${esc(refName(ref))}</button>`;
  // итог по нити: выводов, из них «на руках» (найдена хоть одна улика), улик и найдено, слабых выводов
  function stats(x) {
    const L = CL(x),
      K = L.flatMap(KS);
    return {
      concl: L.length,
      reach: L.filter(c => KS(c).some(k => k.found)).length,
      clues: K.length,
      found: K.filter(k => k.found).length,
      weak: L.filter(c => KS(c).length < NEED).length,
    };
  }
  const warn = c => {
    const n = KS(c).length;
    return n < NEED
      ? HTM`<p class="cl-warn">${icon('u-warning')}Улик ${n} из ${NEED}: добавь еще ${NEED - n}, иначе игроки могут пройти мимо вывода.</p>`
      : '';
  };
  // строка прогресса на карточке нити
  function progress(x) {
    const s = stats(x);
    if (!s.concl) return '';
    return HTM`<small class="cl-prog${s.weak ? ' weak' : ''}">Улики: найдено ${s.found} из ${s.clues} · выводов на руках ${s.reach} из ${s.concl}${
      s.weak ? ` · мало улик: ${s.weak}` : ''
    }</small>`;
  }
  // правка: выводы с уликами, у улики — текст, где найти, отметка
  function edit(x) {
    return HTM`<div class="cl-box"><b>Выводы</b><small class="muted">Что игроки должны понять. На каждый вывод — хотя бы три улики в разных местах.</small>${CL(
      x
    )
      .map(
        c => HTM`<div class="cl-c"><div class="row gap"><input data-clf="${x.id}|${c.id}" value="${esc(c.t)}" placeholder="Вывод, например: аптекарь — отравитель">\
          <button type="button" class="x" data-cl="x|${x.id}|${c.id}" data-tip="Убрать вывод" aria-label="Убрать вывод">×</button></div>${warn(c)}${KS(
            c
          )
            .map(
              k => HTM`<div class="cl-k"><input data-cuf="${x.id}|${c.id}|${k.id}|t" value="${esc(k.t)}" placeholder="Улика">\
                ${refSel(`data-cuf="${x.id}|${c.id}|${k.id}|ref"`, k.ref)}<label class="chk small"><input type="checkbox" data-cuf="${x.id}|${c.id}|${k.id}|found"${k.found ? ' checked' : ''}><span>найдена</span></label>\
                <button type="button" class="x" data-cl="kx|${x.id}|${c.id}|${k.id}" data-tip="Убрать улику" aria-label="Убрать улику">×</button></div>`
            )
            .join('')}\
          <button type="button" class="btn ghost sm" data-cl="kadd|${x.id}|${c.id}">${icon('plus')}Улика</button></div>`
      )
      .join('')}\
      <button type="button" class="btn ghost sm" data-cl="add|${x.id}">${icon('plus')}Вывод</button></div>`;
  }
  // карточка: выводы и улики с отметкой «найдена» и ссылкой на место
  function card(x) {
    if (!CL(x).length) return '';
    return HTM`<div class="cl-card">${CL(x)
      .map(
        c =>
          HTM`<div class="cl-c"><b>${esc(c.t || 'Вывод без названия')}</b>${warn(c)}<ul>${KS(c)
            .map(
              k =>
                HTM`<li><label class="chk small"><input type="checkbox" data-cuf="${x.id}|${c.id}|${k.id}|found"${k.found ? ' checked' : ''}><span${
                  k.found ? ' class="muted"' : ''
                }>${esc(k.t || 'улика')}</span></label>${refLink(k.ref)}</li>`
            )
            .join('')}</ul></div>`
      )
      .join('')}${progress(x)}</div>`;
  }
  const find = (d, th, c, k) => {
    const x = d.threads.find(y => y.id === th),
      cc = x && CL(x).find(y => y.id === c);
    return { x, c: cc, k: cc && k && KS(cc).find(y => y.id === k) };
  };
  // нажатия: data-cl="действие|нить|вывод|улика"; вернет true, если нажатие свое
  function click(e, d) {
    const el = e.target.closest('[data-cl]');
    if (!el) return false;
    const [a, th, c, k] = el.dataset.cl.split('|'),
      f = find(d, th, c, k);
    if (a === 'go') {
      const [bid, pid] = th.slice(2).split('/');
      G$.go('lore', { loreBook: bid, lorePage: pid, char: null });
      return true;
    }
    if (a === 'add') CL(f.x).push({ id: uid(), t: '', clues: [] });
    if (a === 'x') f.x.concl = CL(f.x).filter(y => y !== f.c);
    if (a === 'kadd') KS(f.c).push({ id: uid(), t: '', ref: '', found: false });
    if (a === 'kx') f.c.clues = KS(f.c).filter(y => y !== f.k);
    X.save();
    X.draw();
    return true;
  }
  // ввод: текст вывода, текст улики, где найти, «найдена»; вернет true, если поле свое
  function input(t, d) {
    if (t.dataset.clf) {
      const [th, c] = t.dataset.clf.split('|');
      find(d, th, c).c.t = t.value;
      X.save();
      return true;
    }
    if (!t.dataset.cuf) return false;
    const [th, c, k, fld] = t.dataset.cuf.split('|'),
      f = find(d, th, c, k);
    f.k[fld] = fld === 'found' ? t.checked : t.value;
    X.save();
    if (fld !== 't') X.draw();
    return true;
  }
  return { edit, card, progress, stats, click, input };
}
export { makeClues };
