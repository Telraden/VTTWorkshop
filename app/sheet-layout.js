import { G$, reg } from './reg.js';
import { HTM, $, $$, esc, icon, sign, uid } from './util.js';
import { need } from './lazy.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ edZoom: () => edZoom, Tpl: () => Tpl });
// Шаблоны листа: модель, общие виджеты, отрисовка (сетка и холст A4), визуальный редактор
// VTT Workshop © Sardor Isakhodjaev
const edZoom = v => {
  try {
    if (v) localStorage.setItem('vtt:edZoom', v);
    return localStorage.getItem('vtt:edZoom') || 'fit';
  } catch (e) {
    return v || 'fit';
  }
};
const Tpl = (() => {
  const W = {}; // реестр виджетов: type -> {group, name, size:{w,h}, csize:{w,h}, props:[], render(it, ctx)}
  const reg = (type, def) => {
    W[type] = { props: [], ...def, type };
  };
  // «Текст и картинки» — прежде «Оформление»: так теперь называется часть «Макета» с темой и цветами (14.12.2026)
  const GROUPS = ['Блоки', 'Части', 'Текст и картинки', 'Свои поля'];

  // ---------- формулы: [Драка] + 2, max([Воля], [Знание]) ----------
  function formula(src, vals) {
    let i = 0;
    const s = String(src || '');
    const ws = () => {
      while (i < s.length && /\s/.test(s[i])) i++;
    };
    const num = () => {
      ws();
      const m = /^\d+(?:[.,]\d+)?/.exec(s.slice(i));
      if (m) {
        i += m[0].length;
        return parseFloat(m[0].replace(',', '.'));
      }
      return null;
    };
    const name = () => {
      ws();
      if (s[i] === '[') {
        const j = s.indexOf(']', i);
        if (j < 0) throw 'нет ]';
        const n = s.slice(i + 1, j).trim();
        i = j + 1;
        return n;
      }
      const m = /^[A-Za-zА-Яа-яЁё_][\wА-Яа-яЁё'.]*/.exec(s.slice(i));
      if (m) {
        i += m[0].length;
        return m[0];
      }
      return null;
    };
    const FN = { min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs };
    function prim() {
      ws();
      if (s[i] === '(') {
        i++;
        const v = expr();
        ws();
        if (s[i] !== ')') throw 'нет )';
        i++;
        return v;
      }
      if (s[i] === '-') {
        i++;
        return -prim();
      }
      if (s[i] === '+') {
        i++;
        return prim();
      }
      const n = num();
      if (n !== null) return n;
      const id = name();
      if (id === null) throw 'ожидалось число или [имя]';
      ws();
      if (s[i] === '(' && FN[id.toLowerCase()]) {
        i++;
        const args = [expr()];
        ws();
        while (s[i] === ',' || s[i] === ';') {
          i++;
          args.push(expr());
          ws();
        }
        if (s[i] !== ')') throw 'нет )';
        i++;
        return FN[id.toLowerCase()](...args);
      }
      if (!(id in vals)) throw 'нет значения «' + id + '»';
      return Number(vals[id]) || 0;
    }
    function term() {
      let v = prim();
      for (;;) {
        ws();
        const o = s[i];
        if (o === '*' || o === '/') {
          i++;
          const r = prim();
          v = o === '*' ? v * r : r ? v / r : 0;
        } else return v;
      }
    }
    function expr() {
      let v = term();
      for (;;) {
        ws();
        const o = s[i];
        if (o === '+' || o === '-') {
          i++;
          const r = term();
          v = o === '+' ? v + r : v - r;
        } else return v;
      }
    }
    try {
      const v = expr();
      ws();
      if (i < s.length) throw 'лишнее: ' + s.slice(i);
      return { ok: true, v: Math.round(v * 100) / 100 };
    } catch (e) {
      return { ok: false, err: String(e) };
    }
  }

  // ---------- общие виджеты ----------
  const FFA = (k, n, v = '') => ` data-ff="${k}" data-fn="${esc(n)}" data-fv="${esc(v)}"`;
  const F = (ctx, id, d) => ((ctx.c.fields = ctx.c.fields || {}), id in ctx.c.fields ? ctx.c.fields[id] : d);
  reg('heading', {
    group: 'Текст и картинки',
    name: 'Заголовок',
    size: { w: 12, h: 1 },
    csize: { w: 190, h: 10 },
    frame: false,
    props: [
      { k: 'text', l: 'Текст', t: 'text', d: 'Заголовок' },
      {
        k: 'lvl',
        l: 'Уровень',
        t: 'select',
        o: [
          ['h1', 'Крупный'],
          ['h2', 'Средний'],
          ['h3', 'Мелкий'],
        ],
        d: 'h2',
      },
    ],
    render: it => `<${it.p.lvl || 'h2'} class="w-head">${esc(it.p.text ?? 'Заголовок')}</${it.p.lvl || 'h2'}>`,
  });
  reg('text', {
    group: 'Текст и картинки',
    name: 'Свой текст',
    size: { w: 6, h: 2 },
    csize: { w: 90, h: 30 },
    props: [{ k: 'text', l: 'Текст', t: 'area', d: 'Текст' }],
    render: it =>
      `<div class="w-text">${esc(it.p.text ?? 'Текст')
        .split(/\n{2,}/)
        .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
        .join('')}</div>`,
  });
  reg('image', {
    group: 'Текст и картинки',
    name: 'Картинка',
    size: { w: 3, h: 4 },
    csize: { w: 50, h: 50 },
    frame: false,
    props: [
      { k: 'src', l: 'Картинка', t: 'image' },
      {
        k: 'fit',
        l: 'Вписать',
        t: 'select',
        o: [
          ['cover', 'Заполнить'],
          ['contain', 'Целиком'],
        ],
        d: 'cover',
      },
    ],
    render: it =>
      it.p.src
        ? `<img class="w-img" style="object-fit:${it.p.fit || 'cover'}" src="${it.p.src}" alt="">`
        : `<div class="w-empty">Картинка не выбрана</div>`,
  });
  reg('divider', {
    group: 'Текст и картинки',
    name: 'Разделитель',
    size: { w: 12, h: 1 },
    csize: { w: 190, h: 4 },
    frame: false,
    render: () => `<hr class="w-hr">`,
  });
  reg('frame', {
    group: 'Текст и картинки',
    name: 'Рамка',
    size: { w: 6, h: 4 },
    csize: { w: 90, h: 60 },
    render: it => (it.p.label ? `<div class="w-flabel">${esc(it.p.label)}</div>` : ''),
    props: [{ k: 'label', l: 'Подпись', t: 'text' }],
  });
  reg('spacer', {
    group: 'Текст и картинки',
    name: 'Пустое место',
    size: { w: 12, h: 1 },
    csize: { w: 190, h: 10 },
    frame: false,
    render: () => '',
  });

  reg('counter', {
    group: 'Свои поля',
    name: 'Счетчик',
    size: { w: 3, h: 2 },
    csize: { w: 45, h: 20 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Счетчик' },
      { k: 'min', l: 'Минимум', t: 'number', d: 0 },
      { k: 'max', l: 'Максимум (оставь поле пустым, если без предела)', t: 'text', d: '' },
    ],
    render: (it, ctx) =>
      ctx.blank
        ? `<h3>${esc(it.p.label ?? 'Счетчик')}</h3><span class="ffl num"${FFA('t', 'cnt_' + it.id)}></span>`
        : HTM`<h3>${esc(it.p.label ?? 'Счетчик')}</h3><div class="fate"><button type="button" class="pb" data-fcnt="${it.id}" data-d="-1">−</button>\
          <output${FFA('t', 'cnt_' + it.id, F(ctx, it.id, Number(it.p.min) || 0))}>${F(ctx, it.id, Number(it.p.min) || 0)}</output>\
          <button type="button" class="pb" data-fcnt="${it.id}" data-d="1">+</button></div>`,
  });
  reg('track', {
    group: 'Свои поля',
    name: 'Трек ячеек',
    size: { w: 4, h: 2 },
    csize: { w: 60, h: 20 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Трек' },
      { k: 'n', l: 'Ячеек', t: 'text', d: '4', hint: 'Число или формула: [Выносливость] + 2' },
    ],
    render: (it, ctx) => {
      const r = formula(it.p.n ?? '4', ctx.vals());
      const n = r.ok ? Math.max(0, Math.min(30, Math.round(r.v))) : 0;
      return `<h3>${esc(it.p.label ?? 'Трек')}</h3>${r.ok ? ctx.pool('f_' + it.id, n) : `<p class="bad">${esc(r.err)}</p>`}`;
    },
  });
  reg('checks', {
    group: 'Свои поля',
    name: 'Галочки',
    size: { w: 4, h: 3 },
    csize: { w: 60, h: 30 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Отметки' },
      { k: 'lines', l: 'Пункты, по одному в строке', t: 'area', d: 'Первое\nВторое' },
    ],
    render: (it, ctx) => {
      const v = F(ctx, it.id, []);
      return HTM`<h3>${esc(it.p.label ?? 'Отметки')}</h3>${String(it.p.lines ?? 'Первое\nВторое')
        .split('\n')
        .filter(Boolean)
        .map(
          (l, i) =>
            HTM`<label class="chk"><input type="checkbox" data-fchk="${it.id}" data-i="${i}"${v[i] && !ctx.blank ? ' checked' : ''}${FFA(
              'c',
              'chk_' + it.id + '_' + i,
              v[i] && !ctx.blank ? 1 : ''
            )}\
              >\
              <span>${esc(l)}</span></label>`
        )
        .join('')}`;
    },
  });
  reg('note', {
    group: 'Свои поля',
    name: 'Заметка',
    size: { w: 6, h: 3 },
    csize: { w: 90, h: 40 },
    props: [{ k: 'label', l: 'Подпись', t: 'text', d: 'Заметка' }],
    render: (it, ctx) =>
      HTM`<h3>${esc(it.p.label ?? 'Заметка')}</h3><textarea class="w-note" data-fnote="${it.id}" placeholder="Напиши заметку"${FFA(
        'm',
        'note_' + it.id,
        ctx.blank ? '' : F(ctx, it.id, '')
      )}\
        >${ctx.blank ? '' : esc(F(ctx, it.id, ''))}</textarea>`,
  });
  reg('input', {
    group: 'Свои поля',
    name: 'Поле для ввода',
    size: { w: 4, h: 2 },
    csize: { w: 60, h: 14 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Поле' },
      { k: 'lines', l: 'Строк', t: 'number', d: 1 },
    ],
    render: (it, ctx) => {
      const n = Math.max(1, Number(it.p.lines) || 1),
        v = ctx.blank ? '' : F(ctx, it.id, '');
      return `<label class="w-input"><small>${esc(it.p.label ?? 'Поле')}</small>${
        n > 1
          ? `<textarea rows="${n}" data-fnote="${it.id}"${FFA('m', 'in_' + it.id, v)}>${esc(v)}</textarea>`
          : `<input data-fnote="${it.id}" value="${esc(v)}"${FFA('t', 'in_' + it.id, v)}>`
      }</label>`;
    },
  });
  reg('roll', {
    group: 'Свои поля',
    name: 'Бросок',
    size: { w: 3, h: 2 },
    csize: { w: 45, h: 16 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Бросок' },
      {
        k: 'kind',
        l: 'Кубы',
        t: 'select',
        o: [
          ['fate', 'Fate 4dF'],
          ['d20', 'd20'],
          ['gurps', '3d6 под цель (GURPS)'],
          ['expr', 'Свое выражение'],
        ],
        d: 'fate',
      },
      { k: 'mod', l: 'Модификатор (формула)', t: 'text', d: '[Драка]', hint: 'Например: [Драка] + 1. Для 3d6 под цель — это цель' },
      { k: 'expr', l: 'Выражение (для «Свое»)', t: 'text', d: '2d6' },
      {
        k: 'adv',
        l: 'd20: преимущество или помеха',
        t: 'select',
        o: [
          ['0', 'Нет'],
          ['1', 'Преимущество'],
          ['-1', 'Помеха'],
        ],
        d: '0',
      },
      { k: 'dc', l: 'd20: КС (оставь поле пустым, если без КС)', t: 'text', d: '' },
    ],
    render: (it, ctx) => {
      const p = it.p,
        r = formula(p.mod || '0', ctx.vals()),
        m = r.ok ? Math.round(r.v) : 0;
      if (ctx.blank) return `<h3>${esc(p.label ?? 'Бросок')}</h3><span class="ffl num"${FFA('t', 'roll_' + it.id)}></span>`;
      const spec = {
        kind: p.kind || 'fate',
        title: p.label || 'Бросок',
        mod: p.kind === 'gurps' ? 0 : m,
        target: m,
        expr: p.expr,
        adv: Number(p.adv) || 0,
        dc: p.dc,
        system: ctx.sys && ctx.sys.id,
      };
      const shown = p.kind === 'gurps' ? 'под ' + m : p.kind === 'expr' ? esc(p.expr || '') : sign(m);
      return HTM`<h3>${esc(p.label ?? 'Бросок')}</h3><button type="button" class="btn" data-wroll="${esc(JSON.stringify(spec))}">${icon('dice')} ${shown}</button>${r.ok ? '' : `<p class="bad">${esc(r.err)}</p>`}`;
    },
  });
  reg('formula', {
    group: 'Свои поля',
    name: 'Формула',
    size: { w: 3, h: 2 },
    csize: { w: 45, h: 20 },
    props: [
      { k: 'label', l: 'Подпись', t: 'text', d: 'Значение' },
      { k: 'f', l: 'Формула', t: 'text', d: '[Драка] + 2', hint: 'Имена в квадратных скобках, + − * / ( ), min, max, floor, ceil' },
      { k: 'signed', l: 'Со знаком (+2)', t: 'check', d: true },
    ],
    render: (it, ctx) => {
      if (ctx.blank) return `<h3>${esc(it.p.label ?? 'Значение')}</h3><span class="ffl num"${FFA('t', 'frm_' + it.id)}></span>`;
      const r = formula(it.p.f ?? '[Драка] + 2', ctx.vals());
      return `<h3>${esc(it.p.label ?? 'Значение')}</h3><div class="w-big">${
        r.ok ? (it.p.signed !== false ? sign(r.v) : r.v) : `<span class="bad">${esc(r.err)}</span>`
      }</div>`;
    },
  });

  // ---------- модель ----------
  const blankPage = title => ({ id: uid(), title: title || 'Вкладка', items: [] });
  function blank(kind, system) {
    return {
      id: uid(),
      name: 'Новый макет',
      system,
      kind,
      mode: kind === 'print' ? 'canvas' : 'grid',
      cols: 12,
      row: 40,
      page: { w: 210, h: 297, m: 10 },
      pages: [blankPage(kind === 'print' ? 'Страница 1' : 'Персонаж')],
    };
  }
  const ord = it => it.y * 100 + it.x;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  function settle(items, moved) {
    // сетка: все, что легло на перенесенный блок, сдвигается вниз
    for (let guard = 0; guard < 400; guard++) {
      let changed = false;
      const order = [moved, ...items.filter(x => x !== moved).sort((a, b) => a.y - b.y || a.x - b.x)];
      for (const a of order)
        for (const b of items)
          if (a !== b && b !== moved && overlap(a, b) && (b.y >= a.y || a === moved)) {
            b.y = a.y + a.h;
            changed = true;
          }
      if (!changed) return;
    }
  }
  function freeY(items) {
    return items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
  }
  function toCanvas(t) {
    // сетка → холст: колонки в мм
    const cw = (t.page.w - 2 * t.page.m) / t.cols,
      rh = 9;
    t.pages.forEach(p =>
      p.items.forEach(it => {
        it.x = Math.round(t.page.m + it.x * cw);
        it.w = Math.round(it.w * cw);
        it.y = Math.round(t.page.m + it.y * rh);
        it.h = Math.round(it.h * rh);
      })
    );
    t.mode = 'canvas';
  }
  function toGrid(t) {
    const cw = (t.page.w - 2 * t.page.m) / t.cols,
      rh = 9;
    t.pages.forEach(p => {
      p.items.forEach(it => {
        it.x = Math.max(0, Math.min(t.cols - 1, Math.round((it.x - t.page.m) / cw)));
        it.w = Math.max(1, Math.min(t.cols - it.x, Math.round(it.w / cw)));
        it.y = Math.max(0, Math.round((it.y - t.page.m) / rh));
        it.h = Math.max(1, Math.round(it.h / rh));
      });
      p.items.sort((a, b) => ord(a) - ord(b)).forEach(it => settle(p.items, it));
    });
    t.mode = 'grid';
  }

  // Сетка страницы: блок без содержимого (оно показано в соседнем блоке) не рисуется, а освободившиеся
  // ряды убираются — блоки ниже поднимаются, пустой полосы не остается. В правке макета — все как есть.
  function gridHTML(pg, ctx, t, edit) {
    const parts = pg.items.map(it => [it, itemHTML(it, ctx, t, edit)]);
    if (edit) return parts.map(x => x[1]).join('');
    // пустой блок — в нем нет ни текста, ни картинок, ни полей (только обертки)
    const empty = ([, h]) => !h.replace(/<\/?div[^>]*>/g, '').trim(),
      live = parts.filter(x => !empty(x)),
      gone = parts.filter(empty);
    if (!gone.length) return parts.map(x => x[1]).join('');
    // ряды, занятые только пустыми блоками
    const free = new Set();
    gone.forEach(([it]) => {
      for (let y = it.y; y < it.y + it.h; y++) if (!live.some(([o]) => y >= o.y && y < o.y + o.h)) free.add(y);
    });
    const up = y => [...free].filter(r => r < y).length;
    return live.map(([it, h]) => h.replace(`grid-row:${it.y + 1} / span`, `grid-row:${it.y + 1 - up(it.y)} / span`)).join('');
  }

  // ---------- отрисовка ----------
  let noFold = false; // печать и экспорт показывают все блоки развернутыми
  function itemHTML(it, ctx, t, edit) {
    const def = W[it.type];
    const p = it.p || (it.p = {});
    let inner;
    try {
      inner = def ? def.render(it, ctx) : `<div class="w-empty">Неизвестный элемент: ${esc(it.type)}</div>`;
    } catch (e) {
      inner = `<div class="w-empty bad">Ошибка: ${esc(e.message || e)}</div>`;
    }
    if (p.title) inner = inner.replace(/<(h[123])([^>]*)>[\s\S]*?<\/\1>/, `<$1$2>${esc(p.title)}</$1>`);
    const frame = p.frame ?? (def ? def.frame !== false : true);
    const st = [];
    if (t.mode === 'grid') st.push(`grid-column:${it.x + 1} / span ${it.w}`, `grid-row:${it.y + 1} / span ${it.h}`, `order:${ord(it)}`);
    else st.push(`left:${it.x}mm`, `top:${it.y}mm`, `width:${it.w}mm`, `height:${it.h}mm`);
    if (p.bg) st.push(`background:${p.bg}`);
    if (p.color) st.push(`color:${p.color}`);
    if (p.fs && Number(p.fs) !== 100) st.push(`font-size:${p.fs}%`);
    if (p.align) st.push(`text-align:${p.align}`);
    // свой шрифт блока: и сам блок, и его заголовки, подписи и текст (они берут шрифт из этих переменных)
    if (p.font) {
      const f = String(p.font).replace(/["<>;{}]/g, '');
      st.push(`font-family:${f}`, ...['--serif', '--font-display', '--body', '--font-body', '--font', '--font-ui'].map(v => `${v}:${f}`));
    }
    const U = G$.UI || {},
      fold = !edit && !noFold && ((U.fold || {})[U.cid] || []).includes(it.id);
    // ширина блока в сетке — классом: по нему длинные списки делятся на колонки, а узкий блок ужимает поля
    const gw = t.mode === 'grid' ? it.w / (t.cols || 12) : 0,
      wcls = gw >= 0.74 ? 'w-wide' : gw >= 0.45 ? 'w-mid' : gw ? 'w-nar' : '';
    const cls = ['w', 'w-' + it.type, frame ? 'framed' : '', p.hideTitle ? 'notitle' : '', edit ? 'ed' : '', fold ? 'fold0' : '', wcls]
      .filter(Boolean)
      .join(' ');
    return HTM`<div class="${cls}" data-wid="${it.id}" style="${st.join(';')}">${
      edit
        ? HTM`<div class="w-ov"><span class="w-name">${esc(def ? def.name : it.type)}</span><button type="button" class="w-del" data-wdel="${it.id}" data-tip="Убрать" aria-label="Убрать">×</button>\
          <span class="w-rs" data-rs="${it.id}"></span></div>`
        : ''
    }\
      <div \
      class="w-in">${inner}</div>\
      </div>`;
  }
  function pageHTML(t, pg, ctx, edit) {
    const bg = [
      pg.bg ? `background-color:${pg.bg}` : '',
      pg.bgImg ? `background-image:url(${pg.bgImg});background-size:cover;background-position:center` : '',
    ]
      .filter(Boolean)
      .join(';');
    if (t.mode === 'grid')
      return HTM`<div class="tg${edit ? ' editing' : ''}" data-pg="${pg.id}"${pg.wide ? ' data-wide="1"' : ''} style="--cols:${t.cols};--row:${t.row}px;${bg}">${gridHTML(pg, ctx, t, edit)}\
        </div>`;
    return HTM`<div class="cvp${edit ? ' editing' : ''}" data-pg="${pg.id}"${t.kind === 'print' ? ' data-sheet="light"' : ''} data-autofit="${t.autofit === false ? 0 : 1}\
      " \
      style="width:${t.page.w}mm;height:${t.page.h}mm;--pz:${(t.pz || 62) / 100};${bg}">${
        edit ? `<div class="cvp-m" style="inset:${t.page.m}mm"></div>` : ''
      }${pg.items.map(it => itemHTML(it, ctx, t, edit)).join('')}</div>`;
  }
  // значок вкладки листа по ее названию (для всех систем); незнакомое название получает общий значок листа
  const TAB_ICONS = [
    // спутники (pets.js): питомцы, союзники, фамильяры
    [/спутник/i, 'u-summon'],
    [/основ|главн|персонаж|общее/i, 'u-profile'],
    // черты — значок ДНК (природа персонажа); звезда остается только у «Избранного»
    [/черт|особенност|аспект|преимущ/i, 'dna'],
    [/предыст/i, 'u-biography'],
    [/навык|умени/i, 'u-skills'],
    [/маги|заклин|чар/i, 'u-spellbook'],
    [/бой|атак|защит|оруж/i, 'u-attack-melee'],
    [/снаряж|инвентар|вещи|предмет/i, 'u-inventory'],
    [/журнал|время|заметк|хроник|запис/i, 'u-chronicle'],
    [/трюк|способност|действи/i, 'u-stunt'],
    [/текст|биограф|истори/i, 'u-biography'],
  ];
  const tabIcon = title => (TAB_ICONS.find(([re]) => re.test(title || '')) || [0, 'sheet'])[1];
  // боковая колонка листа (справа на широком окне). 0.043: разделы листа — только вкладками сверху, здесь токен и лавка;
  // аудит 5 (14.12.2026): и кнопки окон персонажа от листа системы (extra — готовые кнопки .srail-shop: «Профессии»,
  // «Книга заклинаний» у GURPS и АвПП), на всех макетах, и с одной страницей
  function rail(extra = '') {
    const U = G$.UI || {};
    return U.cid
      ? `<nav class="srail" aria-label="Токен, лавка и окна персонажа"><button type="button" class="srail-shop" data-tokgo="1">${icon('u-builder-token')}<span>Токен</span></button>${U.shop ? `<button type="button" class="srail-shop" data-shopgo="1">${icon('u-merchant')}<span>Лавка</span></button>` : ''}${extra || ''}</nav>`
      : '';
  }
  // игровой вид: вкладки или все страницы подряд (печать)
  function render(root, t, ctx, opt = {}) {
    if (t.font) document.documentElement.style.setProperty('--fs', t.font + 'px');
    noFold = !!opt.all;
    if (opt.all) {
      root.morphHTML = HTM`<div class="tpl-all ${t.mode}">${t.pages
        .map(
          pg => (t.mode === 'grid' && t.pages.length > 1 ? `<h2 class="pg-title">${esc(pg.title)}</h2>` : '') + pageHTML(t, pg, ctx, false)
        )
        .join('')}\
        </div>`;
      return;
    }
    // скрытые вкладки листа (кнопка «⋯»): запоминаются по персонажу в G$.UI, файл персонажа не меняется
    const U = G$.UI || {},
      hid = ((U.sheetTabs || {})[U.cid] || []).filter(id => t.pages.some(p => p.id === id)),
      vis = t.pages.filter(p => !hid.includes(p.id)),
      cur = (vis.length ? vis : t.pages).find(p => p.id === opt.tab) || vis[0] || t.pages[0];
    root.morphHTML = HTM`<div class="sheet">${
      t.pages.length > 1
        ? HTM`<nav class="stabs" role="tablist" aria-label="Вкладки листа">${t.pages
            .map(
              p =>
                `<button type="button" role="tab" aria-selected="${p === cur}" class="stab${p === cur ? ' on' : ''}" data-ptab="${p.id}"${hid.includes(p.id) && p !== cur ? ' hidden' : ''}>${icon(tabIcon(p.title))}${esc(p.title)}</button>`
            )
            .join('')}${
            U.cid
              ? `<details class="stabs-m"><summary data-tip="Какие вкладки показывать">⋯${hid.length ? `<small>${hid.length}</small>` : ''}</summary><div class="stabs-l">${t.pages
                  .map(
                    p =>
                      `<label class="chk"><input type="checkbox" data-ptabh="${p.id}"${hid.includes(p.id) ? '' : ' checked'}><span>${esc(p.title)}</span></label>`
                  )
                  .join('')}</div></details>`
              : ''
          }\
          </nav>`
        : ''
    }${rail(opt.rail)}\
      ${pageHTML(t, cur, ctx, false)}</div>`;
    return cur.id;
  }

  // холст: блок, который не влезает, ужимается до минимум 45% масштаба (автоподгонка), иначе метка «не влезает»
  function markOver(root) {
    $$('.cvp .w', root).forEach(el => {
      const inn = $('.w-in', el);
      if (!inn) return;
      const pg = el.closest('.cvp'),
        base = parseFloat(getComputedStyle(pg).getPropertyValue('--pz')) || 0.62,
        auto = pg.dataset.autofit !== '0';
      inn.style.zoom = '';
      const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      const over = () => {
        const r = el.getBoundingClientRect(),
          ri = inn.getBoundingClientRect();
        return ri.bottom > r.bottom - pad + 1 || ri.right > r.right + 1;
      };
      if (auto && over()) {
        let z = base;
        for (let k = 0; k < 8 && over() && z > base * 0.45; k++) {
          const r = el.getBoundingClientRect(),
            ri = inn.getBoundingClientRect();
          const need = (r.bottom - pad - ri.top) / Math.max(1, ri.height);
          z = Math.max(base * 0.45, z * Math.min(0.97, Math.max(0.6, need)));
          inn.style.zoom = z;
        }
        el.classList.toggle('fit', z < base);
      }
      el.classList.toggle('over', over());
    });
    // блоки одного ряда одной высоты (преимущества и недостатки рядом) — одним масштабом: иначе ужатый блок мельче соседа вдвое
    $$('.cvp', root).forEach(pg => {
      const all = $$('.w', pg),
        rows = new Map();
      all
        .filter(el => el.classList.contains('fit'))
        .forEach(el => {
          const key = el.style.top + '|' + el.style.height;
          if (!rows.has(key))
            rows.set(
              key,
              all.filter(x => x.style.top + '|' + x.style.height === key)
            );
        });
      rows.forEach(L => {
        if (L.length < 2) return;
        const z = Math.min(...L.map(x => parseFloat(($('.w-in', x) || { style: {} }).style.zoom) || Infinity));
        if (!Number.isFinite(z)) return;
        L.forEach(x => {
          const inn = $('.w-in', x);
          if (!inn || parseFloat(inn.style.zoom) === z) return;
          inn.style.zoom = z;
          x.classList.add('fit');
        });
      });
    });
  }
  // Визуальный редактор шаблона листа: палитра, холст и сетка, перетаскивание и размер блоков, свойства, вкладки, меню правого щелчка, библиотека шаблонов — в sheet-layout-editor.js
  const $Editor = {
    get GROUPS() {
      return GROUPS;
    },
    get W() {
      return W;
    },
    get blankPage() {
      return blankPage;
    },
    get edZoom() {
      return edZoom;
    },
    get freeY() {
      return freeY;
    },
    get markOver() {
      return markOver;
    },
    get pageHTML() {
      return pageHTML;
    },
    get settle() {
      return settle;
    },
    get toCanvas() {
      return toCanvas;
    },
    get toGrid() {
      return toGrid;
    },
  };
  // редактор — ленивый модуль (lazy.js, запись layoutEditor): собирается при первом открытии «Макета» или пустого бланка
  let ED = null;
  const editor = (...a) =>
    (ED || (ED = need('layoutEditor').then(m => m.makeEditor($Editor).editor))).then(
      f => f(...a),
      e => ((ED = null), console.error(e))
    );
  return { markOver, W, reg, formula, blank, render, rail, tabIcon, editor, toGrid, toCanvas, settle, pageHTML };
})();

export { Tpl };
