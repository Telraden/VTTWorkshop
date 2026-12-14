// «Взять из другой кампании» (решение автора 14.12.2026): у каждой кампании свои сцены (table-store.js), ведущий может
// скопировать сцены другой кампании в открытую. Копия — новая сцена с новым id в этой кампании; карта, токены, стены, свет,
// рисунки и заметки копируются вместе со сценой (картинки — ссылки на один файл userData/images, файл не удаляется).
// Оригинал не меняется. Кнопка — во вкладке «Сцены» стола ведущего (table-panels.js, data-tscopy), игроку не видна.
// Заготовки врагов (tableMooks) общие для всех кампаний — их копировать не нужно.
// VTT Workshop © Sardor Isakhodjaev
import { G$ } from './reg.js';
import { esc, h, toast, uid } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { TableStore } from './table-store.js';

const campName = id => {
  if (!id) return 'Без кампании';
  const B = G$.Lore && G$.Lore.book(id);
  return B ? B.name : 'Кампания (удалена из лора)';
};
// картинка карты сцены для превью: только из файлов приложения и встроенных данных (CSP без http)
const thumb = s =>
  typeof s.map === 'string' && /^(vttimg:|data:image\/)/.test(s.map)
    ? `<img class="tcp-th" src="${esc(s.map)}" alt="" loading="lazy">`
    : '<span class="tcp-th"></span>';

// копия сцены в кампанию camp: новый id, данные — глубокая копия
function copyScene(s, camp, names) {
  const c = JSON.parse(JSON.stringify(s));
  c.id = uid();
  c.camp = camp || '';
  if (!c.camp) delete c.camp;
  if (names.has(c.name)) c.name = c.name + ' (копия)';
  // у игроков копия не показывается, пока ведущий сам не откроет ее
  c.plVis = false;
  if (c.combat) c.combat = { ...c.combat, on: false };
  return c;
}
async function copyInto(srcCamp, ids) {
  const T = G$.Table && G$.Table.now && G$.Table.now();
  if (!T || !T.store) return 0;
  const L = (await TableStore.campScenes(srcCamp)).filter(s => ids.includes(s.id)),
    camp = T.store.camp || '',
    names = new Set(T.store.scenes.filter(s => (s.camp || '') === camp).map(s => s.name)),
    add = L.map(s => copyScene(s, camp, names));
  T.store.scenes.push(...add);
  const K = G$.Table.kit;
  if (K && K.save) K.save();
  await G$.Table.flush();
  if (K && K.panel) K.panel();
  return add.length;
}
async function open() {
  const T = G$.Table && G$.Table.now && G$.Table.now();
  if (!T || !T.store || T.ts.netp || T.ts.player) return;
  const cur = T.store.camp || '',
    camps = (await TableStore.camps()).filter(c => c !== cur);
  if (!camps.length) return toast('Других кампаний со сценами пока нет.');
  const o = h(
    `<div class="mdl ask tcp"><div class="mdl-b"><h3>Взять из другой кампании</h3><p class="muted small">Выбранные сцены скопируются в «${esc(
      campName(cur)
    )}» новыми сценами: карта, токены, стены, свет и заметки. Сцены в той кампании не меняются.</p>
    <label class="f">Кампания<select data-tcpc>${camps.map(c => `<option value="${esc(c)}">${esc(campName(c))}</option>`).join('')}</select></label>
    <div class="tcp-list" role="group" aria-label="Сцены кампании"></div>
    <p class="muted small">Заготовки врагов общие для всех кампаний: они уже есть в «Добавить на сцену».</p>
    <div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-tcpgo="no">Отмена</button><button type="button" class="btn sm" data-tcpgo="1" disabled>Скопировать</button></div></div></div>`
  );
  document.body.appendChild(o);
  dlgOpen(o, o.firstElementChild, { label: 'Взять из другой кампании' });
  const list = o.querySelector('.tcp-list'),
    go = o.querySelector('[data-tcpgo="1"]');
  const sync = () => {
    const n = list.querySelectorAll('input:checked').length;
    go.disabled = !n;
    go.textContent = n ? `Скопировать: ${n}` : 'Скопировать';
  };
  const fill = async () => {
    const c = o.querySelector('[data-tcpc]').value,
      L = await TableStore.campScenes(c);
    list.innerHTML = L.length
      ? L.map(
          s =>
            `<label class="tcp-row">${thumb(s)}<input type="checkbox" value="${esc(s.id)}"><span><b>${esc(s.name || 'Сцена')}</b><small>${
              (s.tokens || []).length
            } ток., стен: ${(s.walls || []).length}, света: ${(s.lights || []).length}</small></span></label>`
        ).join('')
      : '<p class="muted small">В этой кампании пока нет сцен.</p>';
    sync();
  };
  const done = () => {
    document.removeEventListener('keydown', key, true);
    dlgClose(o);
    o.remove();
  };
  const key = e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    done();
  };
  document.addEventListener('keydown', key, true);
  o.addEventListener('change', e => (e.target.matches('[data-tcpc]') ? fill() : sync()));
  o.addEventListener('click', async e => {
    if (e.target === o) return done();
    const b = e.target.closest('[data-tcpgo]');
    if (!b) return;
    if (b.dataset.tcpgo === 'no') return done();
    const src = o.querySelector('[data-tcpc]').value,
      ids = [...list.querySelectorAll('input:checked')].map(x => x.value);
    b.disabled = true;
    b.textContent = 'Копирую…';
    const n = await copyInto(src, ids).catch(er => {
      toast('Не удалось скопировать: ' + ((er && er.message) || er), 'err');
      return -1;
    });
    done();
    if (n > 0) toast(`Скопировано сцен: ${n}, из «${campName(src)}»`, 'ok');
  });
  await fill();
  const f = o.querySelector('[data-tcpc]');
  if (f) f.focus();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-tscopy]');
  if (b) open();
});
const TableCopy = { open, copyInto };
export { TableCopy };
