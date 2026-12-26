import { G$ } from './reg.js';
import { HTM, askText, esc, icon, toast, uid } from './util.js';
import { Inv } from './util-inv.js';
import { Chars } from './data-io.js';
import { Pop } from './table-pop.js';
import { Wear } from './gurps-wear.js';
// Комплекты снаряжения (решение автора 26.12.2026 по Paper Doll: «посмотри авось нашу можно улучшить»): запомнить, что надето
// и в руках, и переодеться одной кнопкой: «Бой», «Город», «Скрытность». Все системы: у каждой свой признак «надето»
// (GURPS и АвПП — worn и рука hand, D&D — equipped, PF2e — worn). Запись — D.sets: [{ id, n, on: [{ id, hand }] }].
// Модуль ленивый (lazy.js, invSets), кнопка — data-qol="invSets" у фигуры. VTT Workshop © Sardor Isakhodjaev
const AD = {
  gurps: {
    is: (L, e) => e.worn === true && e.equipped !== false && !e.stored,
    on(L, e) {
      Wear.takeOut(L, e);
      e.worn = true;
    },
    off: e => (e.worn = false),
  },
  dnd2024: {
    is: (L, e) => e.equipped !== false && !Inv.inBox(L, e) && !Inv.isBox(L, e),
    on(L, e) {
      e.inside = '';
      e.equipped = true;
    },
    off: e => (e.equipped = false),
  },
  pf2e: {
    is: (L, e) => (e.type === 'weapon' ? e.worn !== false : !!e.worn) && !Inv.inBox(L, e),
    on(L, e) {
      e.inside = '';
      e.worn = true;
    },
    off: e => (e.worn = false),
  },
};
const adOf = c => AD[c.system] || AD.gurps;
const now = c => {
  const L = c.data.equip || [],
    A = adOf(c);
  return L.filter(e => !Inv.isAtt(L, e) && A.is(L, e)).map(e => ({ id: Inv.id(e), ...(e.hand ? { hand: e.hand } : {}) }));
};
const key = on =>
  on
    .map(x => x.id + (x.hand || ''))
    .sort()
    .join('|');
function wear(c, s) {
  const L = c.data.equip || [],
    A = adOf(c),
    ids = new Map(s.on.map(x => [x.id, x])),
    was = new Set(now(c).map(x => x.id));
  let on = 0,
    off = 0;
  for (const e of L) {
    if (Inv.isAtt(L, e)) continue;
    const id = Inv.id(e),
      r = ids.get(id);
    if (r) {
      if (!was.has(id)) on++;
      A.on(L, e);
      if (r.hand) e.hand = r.hand;
      else delete e.hand;
      ids.delete(id);
    } else if (was.has(id)) {
      A.off(e);
      delete e.hand;
      off++;
    }
  }
  // сброшенный или оставленный дома контейнер вещь не отдает; проданных вещей комплекта уже нет
  return { on, off, gone: ids.size };
}
const html = c => {
  const L = c.data.sets || [],
    k = key(now(c));
  return HTM`<div class="ivs">${
    L.map(s => {
      const cur = key(s.on) === k;
      return HTM`<div class="ivs-r"><button type="button" class="btn ghost sm${cur ? ' on' : ''}" data-ivs="${s.id}" aria-pressed="${cur}">${esc(s.n)}<small>${s.on.length}</small></button>\
        <button type="button" class="x" data-ivsup="${s.id}" data-tip="Записать сюда то, что надето сейчас" aria-label="Обновить комплект «${esc(s.n)}»">${icon('u-refresh')}</button>\
        <button type="button" class="x" data-ivsdel="${s.id}" data-tip="Убрать комплект" aria-label="Убрать комплект «${esc(s.n)}»">×</button></div>`;
    }).join('') || '<p class="muted small">Надень вещи и запомни их комплектом: потом переоденешься одной кнопкой.</p>'
  }<button type="button" class="btn ghost sm" data-ivsadd="1">${icon('plus')}Запомнить надетое</button></div>`;
};
function open(anchor, c = G$.state && G$.state.char) {
  if (!c || !c.data) return;
  const box = Pop.open(anchor, html(c), { title: 'Комплекты', id: 'ivs', cls: 'ivs-pop' });
  if (!box) return;
  const done = why => {
    Chars.commit(c, why);
    Pop.fill(html(c));
  };
  box.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset,
      L = (c.data.sets = c.data.sets || []),
      s = L.find(x => x.id === (ds.ivs || ds.ivsup || ds.ivsdel));
    if (ds.ivsadd) {
      const on = now(c);
      if (!on.length) return toast('Ничего не надето: запоминать нечего');
      const n = await askText('Название комплекта', 'Комплект ' + (L.length + 1));
      if (!n) return;
      L.push({ id: uid(), n: String(n).slice(0, 40), on });
      await Chars.commit(c, 'комплект');
      return toast(`Комплект «${n}»: вещей ${on.length}`);
    }
    if (!s) return;
    if (ds.ivs) {
      const r = wear(c, s);
      done('комплект');
      toast(`${s.n}: надето ${r.on}, снято ${r.off}${r.gone ? `. Нет вещей: ${r.gone}` : ''}`);
    } else if (ds.ivsup) {
      s.on = now(c);
      done('комплект');
      toast(`Комплект «${s.n}» обновлен`);
    } else {
      L.splice(L.indexOf(s), 1);
      done('комплект');
    }
  });
}
const InvSets = { open, now, wear };
export { InvSets };
