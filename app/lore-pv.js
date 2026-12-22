import { G$ } from './reg.js';
import { HTM, esc, toast } from './util.js';
// Лор: превью страницы при наведении (ссылка [[…]] в лоре, метка лора в Картографе, заметка на карте стола)
// и окно выбора страницы лора для метки. Превью берет только простой текст страницы (p.html): закрытые секреты лежат
// в p.secrets и сюда не попадают. VTT Workshop © Sardor Isakhodjaev

let T = 0;
const ID = 'lkPv';
function hide() {
  clearTimeout(T);
  const o = document.getElementById(ID);
  if (o) o.remove();
}
const plain = html => {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  return d.textContent.replace(/\s+/g, ' ').trim();
};
// карточка у элемента el: { title, cat, sub, img, html | text, miss } — miss: страницы нет (подсказка вместо текста)
function show(el, o, delay = 350) {
  clearTimeout(T);
  T = setTimeout(() => {
    hide();
    if (!el || !el.isConnected) return;
    const r = el.getBoundingClientRect(),
      d = document.createElement('div');
    d.id = ID;
    d.className = 'lk-pv';
    if (o.miss) d.innerHTML = HTM`<b>${esc(o.title || '')}</b><p class="muted small">${esc(o.miss)}</p>`;
    else {
      const t = o.text != null ? String(o.text) : plain(o.html);
      d.innerHTML = HTM`${o.img ? `<img src="${esc(o.img)}" alt="">` : ''}<b>${esc(o.title || 'Страница')}</b>${o.cat ? ` <small class="muted">${esc(o.cat)}</small>` : ''}${
        o.sub ? ` <small class="muted">· ${esc(o.sub)}</small>` : ''
      }<p>${esc(t.slice(0, 320))}${t.length > 320 ? '…' : t ? '' : '<span class="muted">Страница пока пустая.</span>'}</p>`;
    }
    document.body.appendChild(d);
    const w = d.offsetWidth,
      h = d.offsetHeight;
    d.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    d.style.top = (r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  }, delay);
}
// превью страницы лора по ссылке { book, page }; who — 'gm' или 'player' (игроку — только видимое ему, Lore.read)
function showPage(el, ref, who = 'gm') {
  const L = G$.Lore,
    b = L && ref && L.book(ref.book),
    p = b && (b.pages || []).find(x => x.id === ref.page);
  if (!p || (who !== 'gm' && (p.gm || p.own)))
    return show(el, { title: (ref && ref.title) || 'Страница лора', miss: 'Страница не найдена.' });
  show(el, { title: p.title, cat: p.cat, img: p.img, html: p.html, sub: b.name });
}
// выбор страницы лора: { book, page, title } или null
async function pick(head = 'Метка лора', hint = 'Выбери страницу: наведение на метку покажет ее начало, щелчок откроет ее.') {
  const L = G$.Lore;
  if (!L) return null;
  await L.ensure();
  const all = L.books()
    .map(x => L.book(x.id) || x)
    .flatMap(b => (b.pages || []).map(p => ({ b, p })));
  if (!all.length) {
    toast('В лоре пока нет страниц: сначала создай страницу в разделе «Лор»', 'bad');
    return null;
  }
  return new Promise(res => {
    const o = document.createElement('div');
    o.className = 'mdl ask';
    o.innerHTML = HTM`<div class="mdl-b mm-tpl" role="dialog" aria-label="${esc(head)}"><h3>${esc(head)}</h3><p class="muted small">${esc(hint)}</p>\
      <input class="tpl-name" type="search" placeholder="Найти страницу" aria-label="Найти страницу"><ul class="mm-lp"></ul>\
      <div class="row gap"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button></div></div>`;
    document.body.appendChild(o);
    const q = o.querySelector('.tpl-name'),
      list = () => {
        const s = q.value.trim().toLowerCase();
        o.querySelector('.mm-lp').morphHTML =
          all
            .filter(x => !s || [x.p.title, ...(x.p.aliases || [])].some(n => String(n).toLowerCase().includes(s)))
            .slice(0, 60)
            .map(
              x =>
                `<li><button type="button" data-lp="${all.indexOf(x)}"><b>${esc(x.p.title)}</b><small class="muted">${esc(x.b.name)}${x.p.gm ? ' · только ведущему' : ''}</small></button></li>`
            )
            .join('') || '<li class="muted">Ничего не нашлось. Поменяй поиск.</li>';
      },
      done = v => {
        o.remove();
        res(v);
      };
    list();
    q.focus();
    q.oninput = list;
    o.addEventListener('click', e => {
      const b = e.target.closest('[data-lp]');
      if (b) {
        const x = all[Number(b.dataset.lp)];
        return done({ book: x.b.id, page: x.p.id, title: x.p.title });
      }
      if (e.target.closest('[data-ask]') || e.target === o) done(null);
    });
    o.addEventListener('keydown', e => e.key === 'Escape' && (e.stopPropagation(), done(null)));
  });
}
const LorePv = { show, showPage, hide, pick, plain };
export { LorePv };
