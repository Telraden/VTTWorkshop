import { HTM, esc, toast, uid } from './util-base.js';
// Инвентарь: контейнеры, разделы, порядок и перетаскивание предметов
// VTT Workshop © Sardor Isakhodjaev. Часть util.js (tools/split-util.py); остальным модулям имена отдает util.js.
// Общий инвентарь для всех листов: предмет может лежать в контейнере (inside = id контейнера), у предмета есть
// «с собой» и «надето или в руках». Контейнер можно сбросить — тогда он и все внутри не идут в нагрузку.
// key — имя поля «не с собой»: в GURPS это equipped === false, в остальных листах — dropped.
const Inv = {
  // своя метка предмета: uid (у D&D и PF2e id — номер записи библиотеки, у двух рюкзаков он один и тот же), иначе id
  id(e) {
    return e.uid || e.id || (e.uid = uid());
  },
  // количество: пустое поле — 1 штука, 0 — ноль (кончились стрелы)
  qty(e) {
    const q = e && e.qty;
    return q === 0 || q === '0' ? 0 : Math.max(0, Number(q) || 1);
  },
  parent(L, e) {
    if (!e.inside) return null;
    const p = L.find(x => x !== e && Inv.id(x) === e.inside);
    if (p) return p;
    // до 0.038c контейнер D&D и PF2e узнавался по id библиотеки: прежняя ссылка переписывается на метку первого такого
    const old = L.find(x => x !== e && x.id === e.inside);
    if (old) e.inside = Inv.id(old);
    return old || null;
  },
  off(e, key) {
    return key === 'equipped' ? e.equipped === false : !!e[key];
  },
  carried(L, e, key = 'dropped') {
    let x = e,
      n = 0;
    while (x && n++ < 8) {
      if (Inv.off(x, key)) return false;
      x = Inv.parent(L, x);
    }
    return true;
  },
  kids(L, e) {
    return L.filter(x => x !== e && x.inside && Inv.parent(L, x) === e);
  },
  // обвес (прицел, качество оружия): лежит не в контейнере, а прикреплен к предмету; att без живого родителя — обычный предмет
  isAtt(L, e) {
    return !!e.att && !!Inv.parent(L, e);
  },
  atts(L, e) {
    return Inv.kids(L, e).filter(x => x.att);
  },
  // похоже на вместилище по названию: рюкзак, сумка, кошель, колчан… (спальный мешок, рация-ранец и баллоны — нет)
  looksBox(e) {
    const n = String((e && e.name) || '');
    return (
      !/sleeping bag|radio|bottle|спальн/i.test(n) &&
      /рюкзак|сумк|мешок|кошел|сундук|ящик|колчан|подсумок|backpack|saddlebags|\b(bag|sack|pouch|purse|chest|quiver|suitcase|web gear)\b/i.test(
        n
      )
    );
  },
  // контейнер: помечен, или в нем что-то лежит, или похож по названию (пока пользователь сам не снял отметку: box === false)
  isBox(L, e) {
    return (
      !Inv.isAtt(L, e) && (!!e.box || e.type === 'backpack' || Inv.kids(L, e).some(x => !x.att) || (e.box === undefined && Inv.looksBox(e)))
    );
  },
  inBox(L, e) {
    return !!Inv.parent(L, e);
  },
  // надето или в руках: по умолчанию да, если предмет не в контейнере
  worn(L, e) {
    return e.worn === undefined ? !Inv.inBox(L, e) : !!e.worn;
  },
  // разделы: сначала то, что на себе, потом каждый контейнер отдельно
  sections(L) {
    const boxes = L.filter(e => Inv.isBox(L, e));
    return [
      { box: null, items: L.filter(e => !Inv.inBox(L, e) && !Inv.isBox(L, e)) },
      ...boxes.map(b => ({ box: b, items: Inv.kids(L, b).filter(e => !Inv.isBox(L, e) && !e.att) })),
    ];
  },
  // список «положить в…» для режима правки
  select(L, e, attr, nm = x => x.name) {
    const up = (y, n = 0) => y && n < 8 && (y === e || up(Inv.parent(L, y), n + 1));
    return HTM`<select ${attr} data-tip="Где лежит предмет" aria-label="Где лежит предмет"><option value="">на себе</option>${L.filter(
      x => x !== e && !up(x)
    )
      .filter(x => Inv.isBox(L, x) || Inv.looksBox(x))
      .map(x => `<option value="${Inv.id(x)}"${e.inside === Inv.id(x) ? ' selected' : ''}>в: ${esc(nm(x))}</option>`)
      .join('')}\
      </select>`;
  },
};

// общий вид инвентаря разделами: head — строка заголовка таблицы, row(e) — строка предмета, info(box) — подпись контейнера,
// p — префикс data-атрибутов (data-<p>drop, data-<p>in). Используется листами D&D и PF2e.
Inv.render = (L, o) =>
  L.length
    ? (L.length > 1
        ? `<div class="row gap g-sort inv-sort"><small class="muted">Порядок:</small>${[
            ['name', 'А–Я'],
            ['cat', 'Вид'],
            ['weight', 'Вес'],
          ]
            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-invsort="${k}">${n}</button>`)
            .join('')}</div>`
        : '') +
      Inv.sections(L)
        .map(sec => {
          const b = sec.box,
            bi = b ? L.indexOf(b) : -1,
            // строка предмета перетаскивается: на другой предмет — встать перед ним, на контейнер — лечь внутрь
            drag = e => String(o.row(e)).replace(/^\s*<tr/, `<tr draggable="true" data-invdrag="${L.indexOf(e)}"`),
            tbl = sec.items.length
              ? `<table class="g-sk">${o.head}${sec.items.map(drag).join('')}</table>`
              : '<p class="muted small">Контейнер пока пуст: перетащи сюда предмет.</p>';
          return b
            ? HTM`<details class="inv-box${Inv.carried(L, b) ? '' : ' off'}" open data-invbin="${Inv.id(b)}"><summary><b>${esc(b.name)}</b> <small class="muted">${o.info ? o.info(b) : ''}</small>\
              <span class="sp"></span><button type="button" class="btn ghost sm" data-${o.p}drop="${bi}">${b.dropped ? 'Поднять' : 'Сбросить'}</button>${Inv.select(L, b, `data-${o.p}in="${bi}"`)}\
              </summary>${tbl}</details>`
            : `<div class="inv-self" data-invbin=""><h4>На себе и с собой</h4>${tbl}</div>`;
        })
        .join('')
    : o.empty || '<p class="muted">Здесь появятся вещи.</p>';
// Порядок и перетаскивание в инвентаре, нарисованном Inv.render. get() отдает текущий список, save() сохраняет и перерисовывает,
// keys — чем сортировать: { cat: e => …, weight: e => … } (название сортируется всегда).
Inv.bind = (root, get, save, keys = {}) => {
  root._inv = { get, save, keys };
  if (root._invOn) return;
  root._invOn = true;
  let from = null;
  const clear = () => root.querySelectorAll('.dropto').forEach(x => x.classList.remove('dropto'));
  root.addEventListener(
    'click',
    e => {
      const b = e.target.closest && e.target.closest('[data-invsort]');
      if (!b) return;
      e.stopPropagation();
      const { get, save, keys } = root._inv,
        L = get(),
        k = b.dataset.invsort,
        nm = x => String(x.name || ''),
        f = k === 'name' ? nm : keys[k] || nm;
      L.sort((x, y) => {
        const p = f(x),
          q = f(y);
        return typeof p === 'number' && typeof q === 'number'
          ? q - p || nm(x).localeCompare(nm(y), 'ru')
          : String(p).localeCompare(String(q), 'ru') || nm(x).localeCompare(nm(y), 'ru');
      });
      save();
    },
    true
  );
  root.addEventListener('dragstart', e => {
    const tr = e.target.closest && e.target.closest('[data-invdrag]');
    if (!tr) return;
    from = Number(tr.dataset.invdrag);
    e.dataTransfer.setData('text/plain', 'inv:' + from);
    e.dataTransfer.effectAllowed = 'move';
  });
  root.addEventListener('dragend', () => {
    from = null;
    clear();
  });
  root.addEventListener('dragover', e => {
    if (from == null) return;
    const t = e.target.closest('[data-invdrag], [data-invbin]');
    if (!t) return;
    e.preventDefault();
    clear();
    t.classList.add('dropto');
  });
  root.addEventListener('drop', e => {
    if (from == null) return;
    const { get, save } = root._inv,
      L = get(),
      it = L[from],
      row = e.target.closest('[data-invdrag]'),
      bin = e.target.closest('[data-invbin]');
    from = null;
    clear();
    if (!it || (!row && !bin)) return;
    e.preventDefault();
    const r = row ? Inv.before(L, it, L[Number(row.dataset.invdrag)]) : Inv.toBin(L, it, bin.dataset.invbin);
    if (r === 'loop') return toast(Inv.LOOP, 'bad');
    if (r === 'ok') save();
  });
};
// ---------- операции над списком вещей (аудит 8, В8) ----------
// Одна реализация для всех видов инвентаря (прежнее «Снаряжение», вид «Инвентарь», сумки, окно правки, листы D&D и
// PF2e): вид только рисует, спрашивает и сообщает, а список меняют эти функции. Они ничего не показывают и не сохраняют.
// x — это e или лежит в e (на любой глубине): защита от «контейнер в самого себя»
Inv.within = (L, x, e) => {
  for (let y = x, n = 0; y && n < 8; y = Inv.parent(L, y), n++) if (y === e) return true;
  return false;
};
// магазин GURPS и АвПП, который убирают в сумку или не берут с собой, вынимается из оружия (util-ammo.js: одна обойма
// в «Инвентаре» и в бою); у D&D и PF2e (вещи с uid) место колчана на стрельбу не влияет
Inv.unload = (L, e) => {
  if (!e.mag || e.uid) return;
  for (const x of L) if (x.loaded && x.loaded === Inv.id(e)) delete x.loaded;
};
// положить e в контейнер box. Ответ: 'ok', 'same' (уже там, или это сама вещь), 'loop' (контейнер в самого себя)
// Вещь, убранная в сумку, снимается (кольцо в рюкзаке не надето); явно снятая и не заданная — как были.
Inv.into = (L, e, box) => {
  if (!box || box === e || Inv.parent(L, e) === box) return 'same';
  if (Inv.within(L, box, e)) return 'loop';
  Inv.unload(L, e);
  e.inside = Inv.id(box);
  box.box = true;
  if (e.worn === true) e.worn = false;
  return 'ok';
};
// вынуть из контейнера: вещь лежит «на себе», не надета
Inv.out = (L, e) => {
  if (!Inv.inBox(L, e)) return false;
  e.inside = '';
  return true;
};
// встать в списке перед вещью tg, в тот же контейнер. Ответ: 'ok', 'same', 'loop'
Inv.before = (L, e, tg) => {
  if (!tg || tg === e) return 'same';
  const par = Inv.parent(L, tg);
  if (par && Inv.within(L, par, e)) return 'loop';
  if (par && Inv.parent(L, e) !== par) Inv.unload(L, e);
  e.inside = tg.inside || '';
  L.splice(L.indexOf(e), 1);
  L.splice(L.indexOf(tg), 0, e);
  return 'ok';
};
// убрать вещь из списка: обвесы уходят с ней, содержимое контейнера остается там, где лежал контейнер.
// Ответ — убранные записи (вещь и ее обвесы), пусто — вещи в списке не было
Inv.remove = (L, e) => {
  if (!L.includes(e)) return [];
  const gone = [...Inv.atts(L, e), e];
  gone.forEach(x => L.splice(L.indexOf(x), 1));
  const id = Inv.id(e);
  L.forEach(k => k.inside === id && (k.inside = e.inside || ''));
  return gone;
};
// обвес (прицел, глушитель): прикрепить к вещи w — встает сразу за ней; снять — остается рядом, там же, где вещь
Inv.attach = (L, a, w) => {
  a.att = true;
  a.inside = Inv.id(w);
  L.splice(L.indexOf(a), 1);
  L.splice(L.indexOf(w) + 1, 0, a);
};
Inv.detach = (L, a) => {
  const p = Inv.parent(L, a);
  delete a.att;
  a.inside = p ? p.inside || '' : '';
  if (p) {
    L.splice(L.indexOf(a), 1);
    L.splice(L.indexOf(p) + 1, 0, a);
  }
  return p;
};
// бросить вещь на раздел: метка контейнера или пусто («на себе»). Надетое в этом виде не меняется (листы D&D и PF2e,
// прежнее «Снаряжение» GURPS): так было и до общих операций
Inv.toBin = (L, e, id) => {
  const bx = id ? L.find(x => Inv.id(x) === id) : null;
  if (bx && Inv.within(L, bx, e)) return 'loop';
  if (bx && Inv.parent(L, e) !== bx) Inv.unload(L, e);
  e.inside = id || '';
  if (bx) bx.box = true;
  return 'ok';
};
Inv.LOOP = 'Нельзя положить контейнер в самого себя';
// поле «где лежит» в режиме правки: v — метка контейнера или пусто («на себе»)
Inv.put = (L, i, v) => {
  const it = L[i];
  if (v && it.inside !== v) Inv.unload(L, it);
  it.inside = v;
  if (v) {
    const bx = L.find(x => Inv.id(x) === v);
    if (bx) bx.box = true;
  }
};
export { Inv };
