import { G$, reg } from './reg.js';
import { HTM, esc, icon, toast } from './util.js';
import { bagOf, takeOut, putTo, qtyOf } from './inv-move.js';
import { Chars } from './data-io.js';
// «Передать персонажу…» в инвентаре листа: вещь (или несколько штук) уходит из сумки открытого персонажа в сумку другого персонажа
// кампании. Те же функции переноса, что у стола и сетевой игры (inv-move.js): в той же системе — целиком, в другую — по названию,
// количеству и цене (движок получателя `addItem`). Сначала пишется получатель, потом отправитель: при сбое вещь не пропадет.
// VTT Workshop © Sardor Isakhodjaev
const btn = i =>
  `<button type="button" class="ib" data-itgive="${i}" data-tip="Передать другому персонажу" aria-label="Передать">${icon('u-party')}</button>`;
async function open(i) {
  const st = G$.state,
    ch = st && st.char;
  if (!ch) return;
  const bag = bagOf(ch),
    it = bag[i];
  if (!it) return;
  const L = ((await api.charList()) || []).filter(c => c.id !== ch.id);
  if (!L.length) return toast('Других персонажей нет: создай или импортируй второго', 'bad');
  const have = qtyOf(it),
    box = G$.Rules.modal(
      HTM`<h2>Передать: ${esc(it.name || 'предмет')}</h2><label class="f">Кому<select data-igw="1">${L.map(
        c => `<option value="${esc(c.id)}">${esc(c.name || 'Без имени')}</option>`
      ).join(
        ''
      )}</select></label><label class="f">Сколько (у тебя ${have})<input type="number" min="1" max="${have}" value="1" data-ign="1"></label>
        <div class="row gap"><button type="button" class="btn" data-igok="1">Передать</button></div>`
    );
  box.addEventListener('click', async e => {
    if (!e.target.closest('[data-igok]')) return;
    const id = box.querySelector('[data-igw]').value,
      n = Math.max(1, Math.min(have, Number(box.querySelector('[data-ign]').value) || 1)),
      to = await api.charLoad(id);
    if (!to) return toast('Персонаж не найден', 'bad');
    const cur = bag.indexOf(it);
    if (cur < 0) return toast('Предмет уже убран из сумки', 'bad');
    const copy = takeOut(bag, cur, n);
    if (!(await putTo(to, copy, ch.system))) {
      // не вышло: вернуть в сумку
      if (bag.indexOf(it) < 0) bag.splice(cur, 0, it);
      it.qty = have;
      return toast('Предмет из другой системы: добавь его на листе получателя вручную', 'bad');
    }
    await Chars.save(to);
    await Chars.save(ch);
    box.closest('#mdl') && box.closest('#mdl').remove();
    toast(`${ch.name || 'Персонаж'} → ${to.name || 'Персонаж'}: ${copy.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`);
    if (G$.CampLog)
      G$.CampLog.add(
        'loot',
        `${ch.name || 'Персонаж'} → ${to.name || 'Персонаж'}: ${copy.name || 'предмет'}${copy.qty > 1 ? ' ×' + copy.qty : ''}`,
        { who: to.name, item: copy.name }
      );
    if (G$.render) G$.render();
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-itgive]');
  if (b) open(Number(b.dataset.itgive));
});
const ItemGive = { btn, open };
reg({ ItemGive: () => ItemGive });
export { ItemGive };
