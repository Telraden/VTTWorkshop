import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, $, esc, icon, toast, uid } from './util.js';
import { Net } from './data-io.js';
import { KINDS, build, check, parseNotes } from './puzzle-kinds.js';
import { draw, tone } from './puzzle-ui.js';
// Головоломки-замки: окно решения (игрок или ведущий на своем экране) и окно ведущего «Головоломка». Проверяет ответ всегда
// компьютер ведущего: у игрока ответа нет. Неверный ответ — попытка (z.tries), предел — z.max, дальше замок заклинен, пока
// ведущий не сбросит. Модуль ленивый (lazy.js, puzzle), где стоит — table-puz.js. VTT Workshop © Sardor Isakhodjaev
const kit = () => G$.Table.kit;
const P = () => kit().puz;
let live = 0;
const jam = z => z.max > 0 && z.tries >= z.max;

// ---------- окно решения ----------
function play(ref) {
  const o = P().find(ref),
    z = o && o.puz;
  if (!z) return toast('Головоломки здесь уже нет');
  clearInterval(live);
  const gm = !TS.player,
    box = G$.Modal.open(
      HTM`<h2>${esc(z.title || KINDS[z.k].name)}</h2>${z.hint ? `<p class="pz-hint">${esc(z.hint).replace(/\n/g, '<br>')}</p>` : ''}\
        <div data-pzf></div><p class="small pz-st" role="status"></p>${
          gm
            ? `<div class="row gap wrap pz-gm"><button type="button" class="btn ghost sm" data-pzg="open">${icon('u-unlock')}Открыть без решения</button><button type="button" class="btn ghost sm" data-pzg="reset">Сбросить попытки</button><button type="button" class="btn ghost sm" data-pzg="edit">${icon('settings')}Изменить</button></div>`
            : ''
        }`,
      'pz-win'
    ),
    f = $('[data-pzf]', box),
    st = $('.pz-st', box);
  const left = q => (q.max ? `Осталось попыток: ${Math.max(0, q.max - q.tries)}` : ''),
    state = (q, bad) => {
      st.classList.toggle('bad', !!bad || jam(q));
      st.textContent = jam(q) ? 'Замок заклинило. Больше попыток нет' : [bad ? 'Не подошло.' : '', left(q)].filter(Boolean).join(' ');
      f.toggleAttribute('inert', jam(q));
    };
  let tries = z.tries;
  const send = v => {
    const q = P().find(ref);
    if (!q || !q.puz) return;
    if (gm) return answer(q, v, '');
    if (!Net.has('zone')) return toast('Нет связи с ведущим', 'bad');
    st.textContent = 'Проверяем…';
    Net.send('zone', { id: `puz:${ref}:${z.id}`, sid: TS.sc.id, ans: String(v) });
  };
  draw(f, z, send);
  state(z);
  // состояние приходит вместе со столом ведущего: решено, не подошло, головоломку сменили
  live = setInterval(() => {
    if (!box.isConnected) return clearInterval(live);
    const q = P().find(ref),
      n = q && q.puz;
    if (!n || n.id !== z.id) return (clearInterval(live), G$.Modal.close());
    if (n.done) {
      clearInterval(live);
      st.classList.remove('bad');
      st.textContent = 'Решено!';
      f.toggleAttribute('inert', true);
      box.classList.add('pz-ok');
      setTimeout(() => box.isConnected && G$.Modal.close(), 1100);
      return;
    }
    if (n.tries !== tries) {
      const worse = n.tries > tries;
      tries = n.tries;
      if (worse) draw(f, n, send);
      state(n, worse);
    }
  }, 200);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-pzg]'),
      q = b && P().find(ref);
    if (!q || !q.puz) return;
    if (b.dataset.pzg === 'open') return P().solved(q, '');
    if (b.dataset.pzg === 'edit') return edit(ref);
    q.puz.tries = 0;
    P().save();
  });
}
// ответ: верно — открыть, нет — попытка
function answer(o, v, who) {
  const z = o.puz;
  if (!z || z.done || jam(z)) return false;
  if (check(z, v)) return (P().solved(o, who), true);
  z.tries = (z.tries || 0) + 1;
  if (who) toast(`${who}: головоломка «${z.title || KINDS[z.k].name}» — не подошло${z.max ? ` (${z.tries} из ${z.max})` : ''}`);
  P().save();
  return false;
}

// ---------- окно ведущего ----------
const sel = (k, L, v) =>
  `<select data-pzo="${k}">${L.map(([a, n]) => `<option value="${a}"${String(v) === String(a) ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
const imgRow = o =>
  `<div class="row gap"><button type="button" class="btn ghost sm" data-pzimg="1">${o.img ? 'Сменить картинку…' : 'Своя картинка…'}</button>${o.img ? '<button type="button" class="btn ghost sm" data-pzimg="0">Без картинки</button>' : ''}</div>`;
const FORM = {
  code: o => `<label class="f">Код<input data-pzo="code" maxlength="12" value="${esc(o.code)}" placeholder="4815"></label>`,
  cryptex: o => `<label class="f">Слово<input data-pzo="word" maxlength="10" value="${esc(o.word)}" placeholder="РАССВЕТ"></label>`,
  rings: o =>
    `<div class="grid2"><label class="f">Колец${sel(
      'n',
      [2, 3, 4, 5, 6].map(n => [n, n]),
      o.n
    )}</label><label class="chk"><input type="checkbox" data-pzo="link"${o.link ? ' checked' : ''}><span>Сцеплены: кольцо тянет следующее</span></label></div>${imgRow(o)}`,
  levers: o =>
    `<label class="f">Тумблеров${sel(
      'n',
      [3, 4, 5, 6, 7, 8, 9].map(n => [n, n]),
      o.n
    )}</label>`,
  fifteen: o => `<label class="f">Поле${sel('n', [[3, '3 × 3'], [4, '4 × 4']], o.n)}</label>${imgRow(o)}`, // prettier-ignore
  sudoku: o =>
    `<div class="grid2"><label class="f">Поле${sel('n', [[4, '4 × 4'], [6, '6 × 6'], [9, '9 × 9']], o.n)}</label><label class="f">Сложность${sel('lvl', [['easy', 'легко'], ['mid', 'средне'], ['hard', 'трудно']], o.lvl)}</label></div>`, // prettier-ignore
  letters: o =>
    `<label class="f">Текст<textarea rows="4" data-pzo="text" placeholder="Г[о]вори, друг, и вх[о]ди">${esc(o.text)}</textarea></label><p class="small muted">Пропущенные буквы — в квадратных скобках.</p><button type="button" class="btn ghost sm" data-pzhide="1">Спрятать случайные буквы</button>`,
  notes: o =>
    `<label class="f">Мелодия<input data-pzo="mel" value="${esc(o.mel)}" placeholder="До Ми Соль"></label><div class="pz-piano sm">${['До', 'Ре', 'Ми', 'Фа', 'Соль', 'Ля', 'Си', 'До²'].map((n, i) => `<button type="button" class="pz-key" data-pzn="${i}"><span>${n}</span></button>`).join('')}</div><label class="chk"><input type="checkbox" data-pzo="hear"${o.hear ? ' checked' : ''}><span>Игрок может послушать мелодию</span></label>`,
  pairs: o =>
    `<label class="f">Пары, по одной в строке<textarea rows="5" data-pzo="rows" placeholder="солнце = день&#10;луна = ночь">${esc(o.rows)}</textarea></label>`,
};
function edit(ref) {
  const o = P().find(ref);
  if (!o || TS.player) return;
  const was = o.puz,
    door = ref[0] === 'd',
    b = was
      ? { k: was.k, title: was.title, hint: was.hint, max: was.max, open: was.open, o: { ...KINDS[was.k].def, ...was.o } }
      : { k: 'code', title: '', hint: '', max: 0, open: true, o: { ...KINDS.code.def } };
  const box = G$.Modal.open('<div data-pze></div>', 'pz-win'),
    E = $('[data-pze]', box),
    show = () =>
      (E.morphHTML = HTM`<h2>Головоломка</h2><div class="grid2"><label class="f">Вид<select data-pzk="1">${Object.entries(KINDS)
        .map(([k, v]) => `<option value="${k}"${k === b.k ? ' selected' : ''}>${v.name}</option>`)
        .join(
          ''
        )}</select></label><label class="f">Название<input data-pzb="title" value="${esc(b.title)}" placeholder="${KINDS[b.k].name}"></label></div>\
        <p class="small muted">${KINDS[b.k].about}.</p>${FORM[b.k](b.o)}\
        <label class="f">Подсказка игроку<textarea rows="2" data-pzb="hint">${esc(b.hint)}</textarea></label>\
        <div class="grid2"><label class="f">Попыток<input type="number" min="0" data-pzb="max" value="${b.max || ''}" placeholder="без предела"></label>${
          door
            ? `<label class="chk"><input type="checkbox" data-pzb="open"${b.open ? ' checked' : ''}><span>После решения открыть дверь</span></label>`
            : ''
        }</div><p class="small bad pz-err" role="alert" hidden></p>\
        <div class="row gap wrap"><button type="button" class="btn" data-pzsave="1">${was ? 'Сохранить заново' : 'Поставить'}</button>${
          was
            ? `${was.done ? '<button type="button" class="btn ghost" data-pzlock="1">Запереть снова</button>' : ''}<button type="button" class="btn ghost danger" data-pzdel="1">${icon('delete')}Убрать</button>`
            : ''
        }</div>`);
  show();
  const take = e => {
    const D = e.target.dataset,
      v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (D.pzo) b.o[D.pzo] = v;
    if (D.pzb) b[D.pzb] = v;
    return D;
  };
  box.addEventListener('input', take);
  box.addEventListener('change', e => {
    if (!take(e).pzk) return;
    b.k = e.target.value;
    b.o = { ...KINDS[b.k].def };
    show();
  });
  box.addEventListener('click', async e => {
    const q = e.target.closest('button');
    if (!q) return;
    const D = q.dataset;
    if (D.pzimg) {
      const s = D.pzimg === '1' ? await api.imgPick({ ref: true }) : '';
      if (s || D.pzimg === '0') b.o.img = s;
      return show();
    }
    if (D.pzn) {
      tone(Number(D.pzn));
      const L = parseNotes(b.o.mel).filter(i => i >= 0);
      b.o.mel = [...L, Number(D.pzn)].map(i => i + 1).join(' ');
      return show();
    }
    if (D.pzhide) {
      const T0 = b.o.text.replace(/[[\]]/g, '');
      b.o.text = T0.replace(/[A-Za-zА-Яа-яЁё]/g, c => (Math.random() < 0.3 ? `[${c}]` : c));
      return show();
    }
    if (D.pzdel) {
      delete o.puz;
      P().save();
      return G$.Modal.close();
    }
    if (D.pzlock || D.pzsave) {
      let z = was;
      if (D.pzsave)
        try {
          z = build(b, uid());
        } catch (err) {
          const m = $('.pz-err', box);
          m.hidden = false;
          return (m.textContent = err.message);
        }
      delete z.done;
      z.tries = 0;
      o.puz = z;
      // дверь с головоломкой заперта и закрыта
      if (door) {
        o.locked = true;
        o.open = false;
        TS.dirtyVis = true;
      }
      P().save();
      G$.Modal.close();
      toast(`Головоломка «${z.title || KINDS[z.k].name}» стоит`);
    }
  });
}
const Puzzle = { play, edit, answer };
export { Puzzle };
