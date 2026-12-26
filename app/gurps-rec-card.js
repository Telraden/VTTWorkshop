import { G$, reg } from './reg.js';
import { HTM, esc, sign } from './util.js';
import { GURPS4 } from './engine-gurps.js';
// Карточка записи листа GURPS и АвПП (попап «Описание», ui-common.js): у навыка — бросок, уровень от атрибута и очки с шагом,
// у черты — цена и уровень; под описанием «Изменить» и «Убрать» (решение автора 26.12.2026). На узком экране этих кнопок
// в строках черт и навыков нет — они здесь. Нажатия идут в ту же таблицу, что и кнопки строки (sheet-gurps-click.js).
// VTT Workshop © Sardor Isakhodjaev
reg({ GRecCard: () => RecCard });
const LIST = { s: 'skills', t: 'traits' };
// связь с открытым листом: click(e, кнопка) — таблица нажатий, open(строка) — окно правки, fixed(черта) — выдана расой или классом
let link = null;
const pts = n => {
  const a = Math.abs(n) % 100,
    b = a % 10;
  return `${n} ${a > 10 && a < 20 ? 'очков' : b === 1 ? 'очко' : b > 1 && b < 5 ? 'очка' : 'очков'}`;
};
const recOf = row => {
  const [k, i] = String((row && row.dataset.grec) || '').split('|'),
    c = G$.state && G$.state.char,
    rec = link && c && LIST[k] && ((c.data || {})[LIST[k]] || [])[Number(i)];
  return rec ? { k, i: Number(i), rec, D: c.data } : null;
};
const btn = (attr, text, off = false) => `<button type="button" class="btn ghost sm" ${attr}${off ? ' disabled' : ''}>${text}</button>`;
function skillTop({ i, rec, D }, row) {
  const G = GURPS4,
    r = G.skillLevel(D, rec, G.calc(D)),
    b = row.querySelector('button.roll[data-wroll]'),
    p = Number(rec.points) || 0;
  return HTM`<div class="rc-top">${
    b ? `<button type="button" class="btn rc-roll" data-wroll="${esc(b.dataset.wroll)}">Бросить ${esc(b.textContent.trim())}</button>` : ''
  }<span class="rc-inf">${r.rel == null ? '' : `${esc(G.ANAME[r.attr] || r.attr)}${r.rel >= 0 ? '+' : ''}${r.rel} · `}${pts(p)}</span>\
    <span class="rc-st">${btn(`data-ges="${i}|-1" aria-label="Меньше очков"`, '− очки', p <= 0)}${btn(`data-ges="${i}|1" aria-label="Больше очков"`, '+ очки')}</span></div>`;
}
function traitTop({ i, rec }) {
  const G = GURPS4,
    low = link.fixed(rec) && G.lv(rec) <= (rec.lv0 !== undefined ? Number(rec.lv0) || 0 : G.lv(rec)),
    lv = rec.can_level || rec.points_per_level;
  return HTM`<div class="rc-top"><span class="rc-inf">Цена: <b>${sign(G.traitCost(rec))}</b>${lv ? ` · уровень <b>${G.lv(rec)}</b>` : ''}</span>${
    lv ? `<span class="rc-st">${btn(`data-gtl="${i}|-1"`, '− уровень', low)}${btn(`data-gtl="${i}|1"`, '+ уровень')}</span>` : ''
  }</div>`;
}
const RecCard = {
  bind: x => (link = x),
  // части карточки для строки листа или null: top — бросок и очки, desc — полный текст строки (черта), bottom — кнопки
  parts(el) {
    const row = el && el.closest && el.closest('#cv .sheet [data-grec]'),
      R = recOf(row);
    if (!R) return null;
    const td = row.querySelector(':scope > span > .g-td');
    let desc = '';
    if (td) {
      const k = td.cloneNode(true);
      k.querySelector('summary').remove();
      // статья книги дополнится сама (book-view.js): в карточке это новая заготовка
      k.querySelectorAll('.bkv').forEach(b => {
        if (b.dataset.bkvFb != null) b.innerHTML = b.dataset.bkvFb;
        ['bkvOn', 'bkvFb'].forEach(a => delete b.dataset[a]);
        b.classList.remove('bkv-ok');
      });
      desc = `<div class="rc-desc">${k.innerHTML}</div>`;
    }
    const fix = R.k === 't' && link.fixed(R.rec);
    return {
      key: row.dataset.grec,
      top: R.k === 's' ? skillTop(R, row) : traitTop(R),
      desc,
      bottom: `<div class="rc-bot">${btn('data-rcedit="1"', 'Изменить')}${fix ? '' : btn(`data-gedel="${LIST[R.k]}|${R.i}"`, 'Убрать')}</div>`,
    };
  },
};
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.ipop .rc-top button, .ipop .rc-bot button'),
    P = G$.InfoPop;
  if (!b || !link || !P) return;
  const key = b.closest('.ipop').dataset.rc,
    row = () => document.querySelector(`#cv .sheet [data-grec="${CSS.escape(key)}"]`);
  // бросок идет общим путем (util-dice.js, spell-cast.js), карточка его не закрывает
  if (b.dataset.wroll) return P.close();
  if (b.dataset.rcedit) {
    const r = row();
    P.close();
    return r && link.open(r);
  }
  link.click(e, b);
  if (b.dataset.gedel) return P.close();
  // лист перерисуется на следующем такте — карточка обновляется вслед за ним, на своем месте
  setTimeout(() => P.refresh(row()), 40);
});
export { RecCard };
