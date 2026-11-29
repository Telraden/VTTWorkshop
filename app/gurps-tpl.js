import { GURPS4 } from './engine-gurps.js';
import { G$ } from './reg.js';
import { HTM, clone, esc, toast, uid, askOk } from './util.js';
// Шаблоны персонажа GURPS и АвПП: расовые и профессиональные (Basic Set, с. 11 и гл. «Шаблоны»).
// Шаблон — набор прибавок к атрибутам, черт, навыков и заклинаний под своим именем. Хранится в общем списке
// (api.kvGet('gurps-templates')), один на GURPS и АвПП; переносится файлом (свой .json или шаблон GCS .gct).
// У персонажа записи шаблона помечены tplId (снимается целиком) и tplOwn (смена расы сеттинга их не трогает);
// расовый шаблон — tpl: 'race': его недостатки и сниженные атрибуты не входят в пределы, цена идет строкой «Раса».
// Прибавки к атрибутам — в d.attrs, а что и от какого шаблона — в d.tplAttr (по ним шаблон снимается и считается раса).
// VTT Workshop © Sardor Isakhodjaev
const G = GURPS4;
const KEY = 'gurps-templates';
const ATTRS = [
  ['st', 'СЛ'],
  ['dx', 'ЛВ'],
  ['iq', 'ИН'],
  ['ht', 'ЗД'],
  ['hp', 'ЕЖ'],
  ['will', 'Воля'],
  ['per', 'Восприятие'],
  ['fp', 'ЕУ'],
  ['bs', 'Скорость ×¼'],
  ['bm', 'Ход'],
];
// виды: раса (Basic Set, с. 11), роль — шаблон персонажа (Character Template, с. 258: наемник, сыщик, жрец), НПЦ — готовый статист
const KINDS = { race: 'Раса', prof: 'Роль (профессия)', npc: 'НИП' },
  GRP = { prof: 'Роль', npc: 'НИП' };
let CACHE = null;
async function list() {
  if (!CACHE) CACHE = (await api.kvGet(KEY, [])) || [];
  return CACHE;
}
async function store(L) {
  CACHE = L;
  await api.kvSet(KEY, L);
}
// цена шаблона: атрибуты по таблице движка + черты + очки навыков и заклинаний
const attrCost = a => Object.entries(a || {}).reduce((s, [k, v]) => s + (G.ATTR[k] || 0) * (Number(v) || 0), 0);
const costOf = T =>
  attrCost(T.attrs) +
  (T.traits || []).reduce((s, t) => s + G.traitCost(t), 0) +
  [...(T.skills || []), ...(T.spells || [])].reduce((s, x) => s + (Number(x.points) || 0), 0);
// запись для шаблона: без связей с персонажем (id, отметки шаблона, сырая запись файла)
const bare = x => {
  const o = clone(x);
  for (const k of ['id', 'uid', 'tpl', 'tplOwn', 'tplId', 'group', 'gcs']) delete o[k];
  return o;
};
const onChar = (d, id) => ['traits', 'skills', 'spells'].some(k => (d[k] || []).some(x => x.tplId === id)) || !!(d.tplAttr || {})[id];
// снять шаблон с персонажа: его записи и прибавки к атрибутам
function remove(c, id) {
  const d = c.data;
  ['traits', 'skills', 'spells'].forEach(k => (d[k] = (d[k] || []).filter(x => x.tplId !== id)));
  const ta = (d.tplAttr || {})[id];
  if (ta) {
    d.attrs = d.attrs || {};
    for (const [k, v] of Object.entries(ta.attrs || {})) {
      d.attrs[k] = (Number(d.attrs[k]) || 0) - (Number(v) || 0);
      if (!d.attrs[k]) delete d.attrs[k];
    }
    delete d.tplAttr[id];
  }
}
// взять шаблон: повтор той же записи (черта, навык с той же специализацией) не добавляется
function apply(S, c, T) {
  const d = c.data;
  remove(c, T.id);
  const race = T.kind === 'race',
    mark = x => ({ ...bare(x), id: uid(), tplId: T.id, tplOwn: true, tpl: race ? 'race' : T.kind || 'prof' }),
    key = x => [x.name, x.specialization || ''].join('|');
  let skip = 0;
  for (const k of ['traits', 'skills', 'spells']) {
    d[k] = d[k] || [];
    const have = new Set(d[k].map(key));
    for (const x of T[k] || []) {
      if (have.has(key(x))) {
        skip++;
        continue;
      }
      const o = mark(x);
      if (k === 'traits' && !race) o.group = (GRP[T.kind] || 'Шаблон') + ': ' + T.name;
      d[k].push(o);
    }
  }
  const A = Object.fromEntries(Object.entries(T.attrs || {}).filter(([, v]) => Number(v)));
  if (Object.keys(A).length) {
    d.attrs = d.attrs || {};
    for (const [k, v] of Object.entries(A)) d.attrs[k] = (Number(d.attrs[k]) || 0) + Number(v);
    d.tplAttr = { ...(d.tplAttr || {}), [T.id]: { kind: T.kind, name: T.name, attrs: A } };
  }
  if (race && !d.raceName) d.raceName = T.name;
  return skip;
}
// шаблон GCS (.gct): записи разбираются тем же переносом, что и персонаж
function fromGct(S, j) {
  const g = G.fromGCS(S, { ...j, attributes: j.attributes || [], profile: j.profile || {} }),
    d = (g && g.data) || g || {};
  return {
    id: uid(),
    name: (j.profile && j.profile.name) || j.name || 'Шаблон GCS',
    kind: /race|расов|ancestry/i.test(JSON.stringify(j.traits || []).slice(0, 4000)) ? 'race' : 'prof',
    attrs: {},
    traits: (d.traits || []).map(bare),
    skills: (d.skills || []).map(bare),
    spells: (d.spells || []).map(bare),
    note: 'Из GCS',
  };
}
const nm = (S, k, x) => G.ruName(S, k, x) || x.name;
// шаг «Шаблоны» в «Создании»
function body(S, c, L, ptsBar) {
  const d = c.data,
    rows = L.map(T => {
      const on = onChar(d, T.id),
        A = Object.entries(T.attrs || {}).filter(([, v]) => Number(v));
      return HTM`<li class="tp-row${on ? ' on' : ''}" data-tpid="${T.id}"><div class="row between gap"><div><b>${esc(T.name)}</b> <small class="muted">${KINDS[T.kind] || ''} · ${costOf(
        T
      )} оч.</small>${on ? ' <span class="tp-on">у персонажа</span>' : ''}</div><span class="row gap">\
        ${T.kind === 'npc' ? '<button type="button" class="btn sm" data-tpa="npc" title="Новый персонаж ведущего сразу с этим шаблоном">Создать НИП</button>' : ''}<button type="button" class="btn sm${on || T.kind === 'npc' ? ' ghost' : ''}" data-tpa="take" title="Добавить шаблон этому персонажу">${on ? 'Обновить у персонажа' : 'Применить'}</button>${
          on
            ? '<button type="button" class="btn ghost sm" data-tpa="off" title="Убрать записи шаблона у этого персонажа">Снять</button>'
            : ''
        }<button type="button" class="btn ghost sm" data-tpa="edit">Изменить</button><button type="button" class="btn ghost sm" data-tpa="export" title="Сохранить шаблон в файл: его можно отдать другому ведущему или игроку">Сохранить в файл</button><button type="button" class="ib x" data-tpa="del" title="Удалить шаблон из списка (у персонажей останется)">×</button></span></div>\
        <small class="muted tp-in">${[
          A.length ? A.map(([k, v]) => `${(ATTRS.find(a => a[0] === k) || [k, k])[1]} ${v > 0 ? '+' : ''}${v}`).join(', ') : '',
          (T.traits || []).length ? 'черты: ' + T.traits.map(t => esc(nm(S, 't', t))).join(', ') : '',
          (T.skills || []).length ? 'навыки: ' + T.skills.map(s => esc(nm(S, 's', s))).join(', ') : '',
          (T.spells || []).length ? 'заклинания: ' + T.spells.map(s => esc(nm(S, 'p', s))).join(', ') : '',
        ]
          .filter(Boolean)
          .join(' · ')}</small></li>`;
    }).join('');
  return HTM`<h2>Шаблоны</h2>${ptsBar}<p class="muted">Шаблон — готовый набор: прибавки к атрибутам, черты, навыки и заклинания одной кнопкой. \
    <b>Раса</b> — недостатки и сниженные атрибуты расы не входят в пределы персонажа (Basic Set, с. 11), цена — строкой «Раса». \
    <b>Роль (профессия)</b> — наемник, сыщик, жрец (шаблон персонажа, с. 258): записи считаются как обычно, собраны под ее именем и снимаются вместе. \
    <b>НИП</b> — персонаж ведущего: «Создать НИП» делает нового персонажа сразу с этим шаблоном.</p>\
    <div class="row gap tp-act"><button type="button" class="btn sm" data-tpa="blank">Новый шаблон</button><button type="button" class="btn ghost sm" data-tpa="new" title="Собрать шаблон из того, что уже есть у этого персонажа">Собрать из этого персонажа</button><button type="button" class="btn ghost sm" data-tpa="import" title="Свой шаблон (.json) или шаблон GCS (.gct)">Импорт из файла</button></div>${
      L.length
        ? `<ul class="tp-list">${rows}</ul>`
        : '<p class="muted">Шаблонов пока нет. Нажми «Новый шаблон» и собери его из библиотеки, или «Собрать из этого персонажа» — из того, что уже взято, или «Импорт из файла» — шаблон GCS.</p>'
    }`;
}
// окно «Создать из персонажа»: имя, вид, прибавки к атрибутам, какие записи войдут
function create(S, c, done) {
  const d = c.data,
    st = { kind: (d.traits || []).some(t => t.tpl === 'race') ? 'race' : 'prof' };
  const OV = document.createElement('div');
  OV.className = 'gx-ov';
  const pick = (k, x) => (st.kind === 'race' ? k === 'traits' && x.tpl === 'race' : x.tpl !== 'race' && x.tpl !== 'wealth');
  const draw = () => {
    const sec = (k, n, kk) =>
      (d[k] || []).length
        ? HTM`<h4>${n}</h4><div class="tp-pick">${d[k]
            .map(
              (x, i) =>
                `<label class="chk small"><input type="checkbox" data-tpk="${k}|${i}"${pick(k, x) ? ' checked' : ''}><span>${esc(nm(S, kk, x))}${
                  k === 'traits'
                    ? ` <small class="muted">${G.traitCost(x)}</small>`
                    : x.points
                      ? ` <small class="muted">${x.points}</small>`
                      : ''
                }</span></label>`
            )
            .join('')}</div>`
        : '';
    OV.innerHTML = HTM`<div class="gx-dlg tp-dlg" role="dialog" aria-label="Новый шаблон"><h3>Новый шаблон из персонажа</h3>\
      <div class="gx-row"><label class="f grow">Название<input data-tpn="1" value="${esc(st.kind === 'race' ? d.raceName || '' : '')}" placeholder="${st.kind === 'race' ? 'Эльф' : st.kind === 'npc' ? 'Стражник' : 'Наемник'}"></label>\
      <label class="f">Вид<select data-tpkind="1">${Object.entries(KINDS)
        .map(([k, n]) => `<option value="${k}"${st.kind === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label></div>\
      <h4>Прибавки к атрибутам <small class="muted">${st.kind === 'race' ? 'расовые: СЛ +2 у огра и т. п.' : st.kind === 'npc' ? 'атрибуты статиста' : 'если роль их требует'}</small></h4>\
      <div class="tp-attr">${ATTRS.map(([k, n]) => `<label class="f">${n}<input type="number" step="1" data-tpat="${k}" value="0"></label>`).join('')}</div>\
      <p class="small"><button type="button" class="btn ghost sm" data-tpa="cur">Взять текущие изменения атрибутов персонажа</button></p>\
      ${sec('traits', 'Черты', 't')}${sec('skills', 'Навыки и техники', 's')}${sec('spells', 'Заклинания', 'p')}\
      <div class="row gap gx-f"><button type="button" class="btn" data-tpa="save">Сохранить шаблон</button><button type="button" class="btn ghost" data-tpa="cancel">Отмена</button></div></div>`;
  };
  draw();
  document.body.appendChild(OV);
  const close = () => OV.remove();
  OV.addEventListener('change', e => {
    if (e.target.dataset.tpkind) {
      st.kind = e.target.value;
      draw();
    }
  });
  OV.addEventListener('click', async e => {
    if (e.target === OV) return close();
    const b = e.target.closest('[data-tpa]');
    if (!b) return;
    const a = b.dataset.tpa;
    if (a === 'cancel') return close();
    if (a === 'cur')
      return ATTRS.forEach(([k]) => {
        const i = OV.querySelector(`[data-tpat="${k}"]`);
        if (i) i.value = Number((d.attrs || {})[k]) || 0;
      });
    if (a === 'save') {
      const name = OV.querySelector('[data-tpn]').value.trim();
      if (!name) return toast('Дай шаблону название', 'bad');
      const T = { id: uid(), name, kind: st.kind, attrs: {}, traits: [], skills: [], spells: [] };
      ATTRS.forEach(([k]) => {
        const v = Number(OV.querySelector(`[data-tpat="${k}"]`).value) || 0;
        if (v) T.attrs[k] = v;
      });
      OV.querySelectorAll('[data-tpk]:checked').forEach(i => {
        const [k, n] = i.dataset.tpk.split('|');
        T[k].push(bare(d[k][Number(n)]));
      });
      if (!Object.keys(T.attrs).length && !T.traits.length && !T.skills.length && !T.spells.length)
        return toast('В шаблоне ничего нет', 'bad');
      const L = [...(await list()), T];
      await store(L);
      close();
      toast(`Шаблон «${name}» сохранен: ${costOf(T)} оч.`);
      done();
    }
  });
  const f = OV.querySelector('[data-tpn]');
  if (f) f.focus();
}
// Редактор шаблона: название, вид, прибавки к атрибутам, записи из библиотеки (поиск, «+»), цена сразу.
// Черта с вариантами при добавлении открывает то же окно модификаторов, что и в «Создании» (G.afterTake).
async function editor(S, T0, done) {
  await G.lib(S);
  const T = T0 ? clone(T0) : { id: uid(), name: '', kind: 'race', attrs: {}, traits: [], skills: [], spells: [] };
  T.attrs = T.attrs || {};
  ['traits', 'skills', 'spells'].forEach(k => (T[k] = T[k] || []));
  const fake = { data: T },
    LIB = { t: S.lib.traits || [], s: S.lib.skills || [], p: S.lib.spells || [] },
    KK = { t: 'traits', s: 'skills', p: 'spells' },
    st = { q: '', f: 't' };
  const OV = document.createElement('div');
  OV.className = 'gx-ov';
  const cost = () => costOf(T);
  const mine = () =>
    [
      ['t', 'Черты'],
      ['s', 'Навыки и техники'],
      ['p', 'Заклинания'],
    ]
      .map(([k, n]) =>
        T[KK[k]].length
          ? HTM`<h4>${n}</h4><ul class="tp-mine">${T[KK[k]]
              .map(
                (x, i) =>
                  HTM`<li data-tpr="${k}|${i}"><span>${esc(nm(S, k, x))}${x.specialization ? ' (' + esc(x.specialization) + ')' : ''}</span>${
                    k === 't'
                      ? HTM`${
                          x.can_level || x.points_per_level
                            ? `<span class="stepper"><button type="button" data-tpl="${i}|-1">−</button><small>ур. ${G.lv(x)}</small><button type="button" data-tpl="${i}|1">+</button></span>`
                            : ''
                        }<b class="${G.traitCost(x) < 0 ? 'bad' : ''}">${G.traitCost(x)}</b>`
                      : `<label class="tp-pts" title="Очки в ${k === 's' ? 'навыке' : 'заклинании'}"><input type="number" min="0" step="1" data-tpp="${k}|${i}" value="${Number(x.points) || 1}"> оч.</label>`
                  }<button type="button" class="ib x" data-tpx="${k}|${i}" title="Убрать из шаблона">×</button></li>`
              )
              .join('')}</ul>`
          : ''
      )
      .join('') || '<p class="muted small">Пока пусто: найди черты, навыки или заклинания справа и добавь кнопкой «+».</p>';
  const found = () => {
    const q = st.q.trim().toLowerCase(),
      L = LIB[st.f].filter(x => !q || (x.name + ' ' + nm(S, st.f, x)).toLowerCase().includes(q)).slice(0, 80);
    return L.length
      ? L.map(
          x =>
            `<li><button type="button" class="ib tp-add" data-tpadd="${st.f}|${esc(x.id || x.name)}" title="Добавить в шаблон">+</button><span>${esc(nm(S, st.f, x))}</span><small class="muted">${
              st.f === 't'
                ? G.traitCost({ ...x, levels: x.can_level || x.points_per_level ? 1 : undefined }) + ' оч.'
                : esc(String(x.difficulty || '').toUpperCase())
            }</small></li>`
        ).join('')
      : '<li class="muted small">Ничего не найдено</li>';
  };
  const draw = () => {
    OV.innerHTML = HTM`<div class="gx-dlg tp-dlg tp-ed" role="dialog" aria-label="Шаблон"><div class="row between gap"><h3>${T0 ? 'Шаблон: ' + esc(T0.name) : 'Новый шаблон'}</h3><b class="tp-cost">${cost()} оч.</b></div>\
      <div class="gx-row"><label class="f grow">Название<input data-tpn="1" value="${esc(T.name)}" placeholder="${T.kind === 'race' ? 'Огр, эльф, кибернетик' : T.kind === 'npc' ? 'Стражник, бандит, торговец' : 'Наемник, сыщик, жрец'}"></label>\
      <label class="f">Вид<select data-tpkind="1">${Object.entries(KINDS)
        .map(([k, n]) => `<option value="${k}"${T.kind === k ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></label></div>\
      <h4>Прибавки к атрибутам</h4><div class="tp-attr">${ATTRS.map(
        ([k, n]) => `<label class="f">${n}<input type="number" step="1" data-tpat="${k}" value="${Number(T.attrs[k]) || 0}"></label>`
      ).join('')}</div>\
      <div class="tp-two"><section class="tp-left">${mine()}</section><section class="tp-lib"><div class="row gap"><select data-tpf="1">${[
        ['t', 'Черты'],
        ['s', 'Навыки'],
        ['p', 'Заклинания'],
      ]
        .map(([k, n]) => `<option value="${k}"${st.f === k ? ' selected' : ''}>${n}</option>`)
        .join(
          ''
        )}</select><input type="search" data-tpq="1" placeholder="Найти в библиотеке" value="${esc(st.q)}"></div><ul class="tp-found">${found()}</ul></section></div>\
      <div class="row gap gx-f"><button type="button" class="btn" data-tpa="esave">Сохранить шаблон</button><button type="button" class="btn ghost" data-tpa="ecancel">Отмена</button></div></div>`;
  };
  // перерисовка без потери поиска: список библиотеки обновляется отдельно, поле ввода не заменяется
  const redrawKeep = () => {
    const q = OV.querySelector('[data-tpq]'),
      pos = q && document.activeElement === q ? q.selectionStart : null,
      sc = (OV.querySelector('.tp-found') || {}).scrollTop || 0;
    draw();
    OV.querySelector('.tp-found').scrollTop = sc;
    if (pos != null) {
      const n = OV.querySelector('[data-tpq]');
      n.focus();
      n.setSelectionRange(pos, pos);
    }
  };
  draw();
  document.body.appendChild(OV);
  const close = () => OV.remove();
  OV.addEventListener('input', e => {
    const t = e.target,
      ds = t.dataset;
    if (ds.tpq !== undefined) {
      st.q = t.value;
      OV.querySelector('.tp-found').innerHTML = found();
    }
    if (ds.tpn) T.name = t.value;
    if (ds.tpat) {
      const v = Number(t.value) || 0;
      if (v) T.attrs[ds.tpat] = v;
      else delete T.attrs[ds.tpat];
      OV.querySelector('.tp-cost').textContent = cost() + ' оч.';
    }
    if (ds.tpp) {
      const [k, i] = ds.tpp.split('|');
      T[KK[k]][Number(i)].points = Math.max(0, Number(t.value) || 0);
      OV.querySelector('.tp-cost').textContent = cost() + ' оч.';
    }
  });
  OV.addEventListener('change', e => {
    const ds = e.target.dataset;
    if (ds.tpkind) {
      T.kind = e.target.value;
      redrawKeep();
    }
    if (ds.tpf) {
      st.f = e.target.value;
      redrawKeep();
    }
  });
  OV.addEventListener('click', async e => {
    if (e.target === OV) return;
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.tpadd) {
      const [k, id] = ds.tpadd.split('|'),
        x = LIB[k].find(y => (y.id || y.name) === id);
      if (!x) return;
      const o = bare(x);
      delete o.src;
      if (k === 't' && (o.can_level || o.points_per_level)) o.levels = 1;
      if (k !== 't') o.points = 1;
      T[KK[k]].push(o);
      // черта с вариантами (модификаторы, подстановки) — окно выбора; отмена убирает ее
      if (k === 't' && G.afterTake && G.afterTake(S, fake, 't', o, () => redrawKeep())) return redrawKeep();
      return redrawKeep();
    }
    if (ds.tpx) {
      const [k, i] = ds.tpx.split('|');
      T[KK[k]].splice(Number(i), 1);
      return redrawKeep();
    }
    if (ds.tpl) {
      const [i, n] = ds.tpl.split('|'),
        t = T.traits[Number(i)];
      t.levels = Math.max(1, G.lv(t) + Number(n));
      return redrawKeep();
    }
    if (ds.tpa === 'ecancel') return close();
    if (ds.tpa === 'esave') {
      if (!T.name.trim()) return toast('Дай шаблону название', 'bad');
      if (!Object.keys(T.attrs).length && !T.traits.length && !T.skills.length && !T.spells.length)
        return toast('В шаблоне ничего нет', 'bad');
      T.name = T.name.trim();
      const L = await list(),
        i = L.findIndex(x => x.id === T.id);
      await store(i >= 0 ? L.map((x, j) => (j === i ? T : x)) : [...L, T]);
      close();
      toast(`Шаблон «${T.name}» сохранен: ${cost()} оч.`);
      done(T);
    }
  });
  // правая кнопка по записи шаблона — то же меню, что в «Создании» (описание, изменить, порядок, убрать)
  OV.addEventListener('contextmenu', e => {
    const li = e.target.closest('[data-tpr]');
    if (!li || !G.recMenu) return;
    const [k, i] = li.dataset.tpr.split('|');
    li.dataset.grec = k + '|' + i;
    G.recMenu(e, li, S, fake, () => redrawKeep());
  });
  const f = OV.querySelector('[data-tpn]');
  if (f) f.focus();
}
// нажатия на шаге «Шаблоны»: true — обработано
async function click(b, S, c, save, rerender) {
  const a = b.dataset.tpa;
  if (!a) return false;
  if (a === 'blank') return (editor(S, null, rerender), true);
  if (a === 'new') return (create(S, c, rerender), true);
  if (a === 'import') {
    const f = await api.openText(['json', 'gct']);
    if (!f) return true;
    let j;
    try {
      j = JSON.parse(f.text);
    } catch (er) {
      return (toast('Не удалось прочитать файл: это не JSON', 'bad'), true);
    }
    const add = [];
    try {
      if (j && j.vttTemplate) add.push(...(Array.isArray(j.vttTemplate) ? j.vttTemplate : [j.vttTemplate]));
      else if (j && (j.traits || j.skills || j.spells)) add.push(fromGct(S, j));
    } catch (er) {
      return (toast('Не удалось разобрать шаблон: ' + er.message, 'bad'), true);
    }
    if (!add.length) return (toast('В файле нет шаблона', 'bad'), true);
    add.forEach(T => (T.id = uid()));
    await store([...(await list()), ...add]);
    toast('Загружено шаблонов: ' + add.length + ' (' + add.map(T => T.name).join(', ') + ')');
    rerender();
    return true;
  }
  const row = b.closest('[data-tpid]'),
    L = await list(),
    T = row && L.find(x => x.id === row.dataset.tpid);
  if (!T) return false;
  if (a === 'edit') return (editor(S, T, rerender), true);
  if (a === 'npc') {
    // новый персонаж той же системы: имя — по шаблону, записи и атрибуты шаблона уже стоят
    G$.newChar(c.system, null, nc => {
      nc.name = T.name;
      apply(S, nc, T);
    });
    toast(`НИП «${T.name}» создан`);
    return true;
  }
  if (a === 'take') {
    const skip = apply(S, c, T);
    toast(`Шаблон «${T.name}» у персонажа${skip ? `; уже были и не повторены: ${skip}` : ''}`);
    save(true);
    return true;
  }
  if (a === 'off') {
    remove(c, T.id);
    toast(`Шаблон «${T.name}» снят`);
    save(true);
    return true;
  }
  if (a === 'export') {
    await api.saveText(T.name.replace(/[\\/:*?"<>|]/g, '_') + '.json', JSON.stringify({ vttTemplate: T }, null, 1));
    return true;
  }
  if (a === 'del') {
    if (!(await askOk(`Удалить шаблон «${T.name}» из списка? У персонажей, которые его взяли, записи останутся.`))) return true;
    await store(L.filter(x => x !== T));
    rerender();
    return true;
  }
  return false;
}
G.Tpl = { list, store, apply, remove, costOf, body, click, create, editor, fromGct, KINDS };
export { list, apply, remove, costOf, body, click };
