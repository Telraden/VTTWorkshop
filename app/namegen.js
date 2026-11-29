import { G$, reg } from './reg.js';
import { $, $$, esc, icon, toast, uid } from './util.js';
// Случайные имена: кнопка с кубиком у полей имени (персонаж в «Создании», токен и статист на столе, карточка НИП хроники).
// Готовых списков имен в данных приложения нет, поэтому имя собирается из слогов: начало + середина (не всегда) + конец.
// Стили — наборы слогов в kv «namegen»: { style, styles: [{ id, name, a, b, c }] }; правятся в настройках.
// Встроенные стили нейтральные (звучание, а не сеттинг); имен из чужих миров в поставке нет.
// VTT Workshop © Sardor Isakhodjaev
reg({ NameGen: () => NameGen });
const KEY = 'namegen';
const DEF = [
  { id: 'soft', name: 'Мягкий', a: 'Али Эла Лие Мире Нае Сиа Иле Уна Эйри Лоа', b: 'ла ни ре ли на ми', c: 'ль на ра нь лия эль ис ия' },
  { id: 'hard', name: 'Твердый', a: 'Бор Гар Дра Кор Тор Рад Вар Грим Хар Берг', b: 'го ра ду ка', c: 'н к д рн гар мир льд р' },
  { id: 'short', name: 'Короткий', a: 'Ан Бек Дин Кай Лер Мик Нор Рен Тав Яс Орм Вел', b: '', c: 'а о ен ан -' },
  {
    id: 'long',
    name: 'Длинный',
    a: 'Ара Бели Вале Дори Кали Мара Тери Сева Орла Эльда',
    b: 'на ри во ме та ди ла',
    c: 'ндр риан мон тар вен дис лан рин',
  },
];
let N = null;
const words = s =>
  String(s || '')
    .split(/[\s,;]+/)
    .filter(Boolean);
async function load() {
  if (!N) {
    const v = await api.kvGet(KEY, null);
    N = v && Array.isArray(v.styles) && v.styles.length ? v : { style: 'soft', styles: DEF.map(x => ({ ...x })) };
  }
  return N;
}
const save = () => api.kvSet(KEY, N);
const one = L => L[Math.floor(Math.random() * L.length)] || '';
function make(styleId) {
  const S = N || { style: 'soft', styles: DEF },
    st = S.styles.find(x => x.id === (styleId || S.style)) || S.styles[0],
    a = words(st.a),
    b = words(st.b),
    // «-» в концах — имя без окончания
    c = words(st.c).map(x => (x === '-' ? '' : x));
  if (!a.length) return '';
  const s = one(a) + (b.length && Math.random() < 0.5 ? one(b) : '') + one(c);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}
// поля имени, к которым ставится кнопка
const SEL = '#cv .wz-body input[data-c="name"], input[data-tt="name"], input[data-tmd="name"], input[data-nf="name"]';
function deco() {
  $$(SEL).forEach(i => {
    if (i.dataset.ng || !i.parentElement) return;
    i.dataset.ng = '1';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ng-b';
    b.dataset.ngb = '1';
    b.dataset.ic = '0';
    b.title = 'Случайное имя. Стили имен — в настройках, раздел «Удобства»';
    b.setAttribute('aria-label', 'Случайное имя');
    b.innerHTML = icon('dice');
    i.parentElement.classList.add('ng-host');
    i.after(b);
  });
}
document.addEventListener(
  'click',
  async e => {
    const b = e.target.closest && e.target.closest('[data-ngb]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    await load();
    const i = b.previousElementSibling;
    if (!i || i.tagName !== 'INPUT') return;
    i.value = make();
    i.dispatchEvent(new Event('input', { bubbles: true }));
    i.dispatchEvent(new Event('change', { bubbles: true }));
  },
  true
);
{
  let q = 0;
  if (typeof MutationObserver !== 'undefined')
    new MutationObserver(() => {
      if (!q)
        q = requestAnimationFrame(() => {
          q = 0;
          deco();
        });
    }).observe(document.body, { childList: true, subtree: true });
}
// ---------- окно стилей ----------
async function open() {
  await load();
  const row = s =>
    `<section class="ng-s" data-ngs="${s.id}"><div class="row gap wrap"><label class="chk" title="Этим стилем пользуется кнопка у полей имени"><input type="radio" name="ngcur" data-ngcur="${s.id}"${
      N.style === s.id ? ' checked' : ''
    }><span>основной</span></label><label class="f grow">Название стиля<input data-ngf="name" value="${esc(s.name)}"></label>` +
    `<button type="button" class="x" data-ngx="${s.id}" title="Удалить стиль" aria-label="Удалить стиль">×</button></div>` +
    `<div class="grid3"><label class="f">Начала<textarea rows="2" data-ngf="a">${esc(s.a)}</textarea></label>` +
    `<label class="f">Середины (не всегда)<textarea rows="2" data-ngf="b">${esc(s.b)}</textarea></label>` +
    `<label class="f">Концы<textarea rows="2" data-ngf="c">${esc(s.c)}</textarea></label></div>` +
    `<p class="small muted">Примеры: <span data-ngex="${s.id}">${esc(sample(s.id))}</span></p></section>`;
  const sample = id => Array.from({ length: 5 }, () => make(id)).join(', ');
  const body = () =>
    '<h2>Стили случайных имен</h2><p class="muted small">Имя собирается из слогов: начало, иногда середина, конец. Слоги пишутся через пробел. Готовых списков имен в приложении нет — впиши свои слоги под свой мир.</p>' +
    N.styles.map(row).join('') +
    `<div class="row gap"><button type="button" class="btn ghost sm" data-ngadd="1">${icon('plus')}Стиль</button><button type="button" class="btn ghost sm" data-ngreset="1">Вернуть встроенные</button></div>`;
  const box = G$.Rules.modal(body(), 'wide ngm');
  const redraw = () => {
    const x = box.querySelector('.mdl-x');
    box.innerHTML = '';
    if (x) box.appendChild(x);
    box.insertAdjacentHTML('beforeend', body());
  };
  box.oninput = e => {
    const t = e.target,
      sec = t.closest('[data-ngs]'),
      s = sec && N.styles.find(x => x.id === sec.dataset.ngs);
    if (t.dataset.ngcur) N.style = t.dataset.ngcur;
    else if (s && t.dataset.ngf) {
      s[t.dataset.ngf] = t.value;
      const ex = $(`[data-ngex="${s.id}"]`, box);
      if (ex) ex.textContent = sample(s.id);
    } else return;
    save();
  };
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ngadd) N.styles.push({ id: uid(), name: 'Свой стиль', a: '', b: '', c: '' });
    else if (b.dataset.ngx) {
      if (N.styles.length < 2) return toast('Последний стиль удалить нельзя', 'bad');
      N.styles = N.styles.filter(x => x.id !== b.dataset.ngx);
      if (!N.styles.some(x => x.id === N.style)) N.style = N.styles[0].id;
    } else if (b.dataset.ngreset) N = { style: 'soft', styles: DEF.map(x => ({ ...x })) };
    else return;
    save();
    redraw();
  };
}
G$.Qol.act('names', open);
load().catch(() => {});
const NameGen = { make, load, open, deco, DEF };
export { NameGen };
