// Окно «Добавить спутника» (решения автора 15.12.2026, пп. 5–6): источник, имя, вид; превью справа.
// Источники: «Шаблон существа» (GURPS и АвПП: шаблоны конструктора врагов foe-maker.js, у АвПП и «Бес» из allies.json),
// «Из бестиария» (запись, у которой источник — лист: копия листа), «Готовый лист» (копия своего персонажа той же системы),
// «Пустой лист». У D&D и PF2e своих шаблонов существ пока нет (решение автора): бестиарий, готовый и пустой лист.
// GURPS и АвПП: флажок «Добавить хозяину черту «Союзник»» (по умолчанию включен) — цена по B36 из данных черты
// (доля очков 25/50/75/100/150% → 1/2/3/5/10; частота ×4/×3/×2/×1/×½); у беса — готовая черта из allies.json.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { HTM, esc, uid, toast, clone, icon } from './util.js';
import { dlgOpen, dlgClose } from './util-base.js';
import { Chars } from './data-io.js';
import { gurpsy } from './sys-ui.js';
import { Morph } from './ui-morph.js';
import { KINDS } from './pets.js';
import { need } from './lazy.js';

const PCT = [25, 50, 75, 100, 150];
const FREQ = [
  ['Появляется постоянно', 'постоянно (×4)'],
  ['Появляется почти всегда (15-)', 'почти всегда, 15 и меньше (×3)'],
  ['Появляется часто (12-)', 'часто, 12 и меньше (×2)'],
  ['Появляется иногда (9-)', 'иногда, 9 и меньше (×1)'],
  ['Появляется редко (6-)', 'редко, 6 и меньше (×½)'],
];
const IMP_EN = 'Ally: Imp (25%, Constantly)';
const SRC = [
  ['tpl', 'Шаблон существа', 'Зверь, чудовище, боец или союзник сеттинга: готовые атрибуты, черты, навыки и снаряжение'],
  ['bst', 'Из бестиария', 'Копия листа существа или НПС из бестиария кампаний'],
  ['char', 'Готовый лист', 'Копия твоего персонажа той же системы'],
  ['blank', 'Пустой лист', 'Чистый лист системы: заполнишь сам'],
];

// ---------- данные источников ----------
async function bestiaryList(sys, all) {
  const L = G$.Lore,
    out = [];
  if (!L || !L.books) return out;
  if (L.ensure) await L.ensure();
  const by = new Map(all.map(x => [x.id, x]));
  for (const b of L.books()) {
    const B = L.book(b.id);
    for (const p of (B && B.pages) || []) {
      const s = p && p.bst && p.bst.src;
      if (!s || s.k !== 'char' || !by.has(s.id)) continue;
      const x = by.get(s.id);
      if (x.system !== sys || out.some(o => o.id === s.id)) continue;
      out.push({ id: s.id, name: p.title || x.name || 'Без имени', book: B.name || '' });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

// ---------- черта «Союзник» хозяина ----------
const ptsOf = d => {
  try {
    return G$.GURPS4.calc(d).pts;
  } catch (e) {
    return { spent: 0, start: 0 };
  }
};
// наименьшая доля очков героя, в которую помещается спутник (B36); больше 150% — 150
const autoPct = (spent, base) => PCT.find(p => Math.floor((base * p) / 100) >= spent) || 150;
function allyTrait(S, pet, pct, freq, imp) {
  const L = (S.lib || {}).traits || [],
    src = imp ? L.find(t => t.en === IMP_EN) : L.find(t => t.name === 'Ally (@Who@)');
  if (!src) return null;
  const o = clone(src);
  delete o.src;
  o.id = uid();
  o.petId = pet.id;
  if (!imp) {
    o.name = `Ally (${pet.name || 'спутник'})`;
    o.ru = `Союзник (${pet.name || 'спутник'})`;
  }
  const pctRe = /^(\d+)% (of your starting points|очков героя)$/;
  for (const m of o.mods || []) {
    const pm = pctRe.exec(m.name || '');
    if (pm) m.on = Number(pm[1]) === pct;
    else if (FREQ.some(f => f[0] === m.name)) m.on = m.name === freq;
  }
  return o;
}

// ---------- окно ----------
const st = { src: 'tpl', tpl: 'wolf', pow: 'norm', bst: '', char: '', name: '', kind: 'pet', ally: true, pct: 0, freq: FREQ[0][0] };
let W = null;
async function pick(owner) {
  const S = W.S,
    gs = W.gs;
  if (st.src === 'tpl' && gs && G$.FoeMaker) {
    const r = await G$.FoeMaker.buildWith({ sys: owner.system, tpl: st.tpl, pow: st.pow, name: st.name });
    // шаблон существа: очки спутника — сколько стоит собранное (у беса — доля очков героя из allies.json)
    if (!r.ally) r.d.total = ptsOf(r.d).spent;
    return { name: r.name, data: r.d, imp: !!r.ally, r, tags: r.ally ? r.ally.tags : [] };
  }
  if (st.src === 'bst' || st.src === 'char') {
    const id = st.src === 'bst' ? st.bst : st.char,
      c = id ? await api.charLoad(id).catch(() => null) : null;
    if (!c) return null;
    return { name: st.name || c.name || 'Без имени', copy: c, data: c.data };
  }
  const E = G$.Sys.eng(S);
  return { name: st.name || 'Спутник', data: E && E.blank ? E.blank(S) : {}, blank: true };
}
function preview(owner, P) {
  const S = W.S,
    G = G$.GURPS4;
  if (!P) return '<p class="muted">Выбери, откуда взять спутника.</p>';
  let h = '';
  // строку о доле очков дает окно ниже (по выбранной частоте), не блок конструктора
  if (W.gs && G$.FoeMaker && !P.blank) h = G$.FoeMaker.block(P.r ? { ...P.r, ally: null } : { S, d: P.data, name: P.name, miss: [] });
  else if (P.blank)
    h = `<h3>${esc(P.name)}</h3><p class="small muted">Пустой лист системы «${esc(S.name || S.id)}»: атрибуты, черты и снаряжение заполнишь во вкладке листа спутника.</p>`;
  else {
    const E = G$.Sys.eng(S);
    let K = null;
    try {
      K = E && E.calc ? E.calc(S, P.data) : null;
    } catch (e) {
      K = null;
    }
    h = `<h3>${esc(P.name)}</h3>${
      K
        ? `<p class="fm-a">${K.hp != null ? `<b>Хиты</b> ${K.hp} ` : ''}${K.hpMax != null ? `<b>ОЗ</b> ${K.hpMax} ` : ''}${K.ac != null ? `<b>КД</b> ${K.ac}` : ''}${K.AC && K.AC.v != null ? `<b>КД</b> ${K.AC.v}` : ''}</p>`
        : ''
    }<p class="small muted">Копия листа «${esc((P.copy && P.copy.name) || '')}»: все его данные, свой файл.</p>`;
  }
  if (W.gs && st.ally && !P.blank) {
    const base = ptsOf(owner.data).start,
      spent = ptsOf(P.data).spent,
      pct = P.imp ? P.r.ally.A.pct || 25 : st.pct || autoPct(spent, base),
      budget = Math.floor((base * pct) / 100),
      t = allyTrait(S, { id: '', name: P.name }, pct, st.freq, P.imp);
    h += `<p class="small${spent > budget ? ' bad' : ' muted'}">Союзник на ${pct}% очков героя: ${spent} из ${budget} (база ${base})${spent > budget ? ' — больше доли, выбери долю выше' : ''}. ${
      t ? `Черта «${esc(t.ru || t.name)}»: ${G.traitCost(t)} оч.` : 'Черты «Союзник» нет в библиотеке.'
    }</p>`;
  }
  return h;
}
async function formHtml(owner) {
  if (W.gs) await need('foes'); // конструктор врагов (шаблоны существ) — при первом окне спутника GURPS
  const gs = W.gs,
    F = G$.FoeMaker,
    srcs = SRC.filter(s => s[0] !== 'tpl' || (gs && F)),
    T = gs && F ? F.TPL.filter(t => !t.ally || W.ally) : [];
  if (!srcs.some(s => s[0] === st.src)) st.src = srcs[0][0];
  // вид по умолчанию, пока его не выбрали сами: союзник сеттинга (бес) — фамильяр, звери — питомец, остальные шаблоны — союзник
  if (!st.kindSet) {
    const t = st.src === 'tpl' ? T.find(x => x.id === st.tpl) : null;
    st.kind = t ? (t.ally ? 'familiar' : t.g === 'Животные' ? 'pet' : 'ally') : 'pet';
  }
  const P = await pick(owner).catch(() => null);
  W.P = P;
  const sel = (k, opts, v) =>
    `<select data-pa="${k}" id="pa-${k}">${opts.map(([o, n]) => `<option value="${esc(o)}"${String(o) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  let part = '';
  if (st.src === 'tpl')
    part = HTM`<div class="ask-f"><label for="pa-tpl">Шаблон</label><select data-pa="tpl" id="pa-tpl">${[...new Set(T.map(t => t.g))]
      .map(
        g =>
          `<optgroup label="${esc(g)}">${T.filter(t => t.g === g)
            .map(t => `<option value="${t.id}"${st.tpl === t.id ? ' selected' : ''}>${esc(t.name)}</option>`)
            .join('')}</optgroup>`
      )
      .join('')}</select></div>${
      (T.find(t => t.id === st.tpl) || {}).ally
        ? ''
        : `<div class="ask-f"><label for="pa-pow">Сила</label>${sel(
            'pow',
            F.POWER.map(p => [p.id, p.name]),
            st.pow
          )}</div>`
    }`;
  else if (st.src === 'bst')
    part = W.bst.length
      ? `<div class="ask-f"><label for="pa-bst">Запись бестиария</label>${sel(
          'bst',
          W.bst.map(x => [x.id, x.name + (x.book ? ' · ' + x.book : '')]),
          st.bst
        )}</div>`
      : '<p class="small muted">В бестиарии нет записей с листом этой системы: добавь существо на столе кнопкой «В бестиарий».</p>';
  else if (st.src === 'char')
    part = W.chars.length
      ? `<div class="ask-f"><label for="pa-char">Персонаж</label>${sel(
          'char',
          W.chars.map(x => [x.id, x.name || 'Без имени']),
          st.char
        )}</div>`
      : '<p class="small muted">Других персонажей этой системы нет.</p>';
  return HTM`<div class="pa-l"><fieldset class="pa-src"><legend>Откуда</legend>${srcs
    .map(
      ([k, n, d]) =>
        `<label class="pa-opt"><input type="radio" name="pa-src" data-pa="src" value="${k}"${st.src === k ? ' checked' : ''}><span><b>${n}</b><small class="muted">${d}</small></span></label>`
    )
    .join('')}</fieldset>${part}\
    <div class="ask-f"><label for="pa-name">Имя</label><input id="pa-name" data-pa="name" value="${esc(st.name)}" placeholder="${esc((P && P.name) || 'Спутник')}" maxlength="120"></div>\
    <div class="ask-f"><label for="pa-kind">Вид</label>${sel('kind', KINDS, st.kind)}<small class="muted ask-hint">Только подпись на карточке: правила вид не меняет.</small></div>${
      gs
        ? HTM`<label class="chk pa-ally"><input type="checkbox" data-pa="ally"${st.ally ? ' checked' : ''}><span>Добавить хозяину черту «Союзник»</span></label>${
            st.ally && !(P && P.imp)
              ? `<div class="ask-f"><label for="pa-pct">Доля очков героя</label>${sel(
                  'pct',
                  [[0, 'по очкам спутника'], ...PCT.map(p => [p, p + '%'])],
                  st.pct
                )}</div>`
              : ''
          }${st.ally ? `<div class="ask-f"><label for="pa-freq">Как часто рядом</label>${sel('freq', FREQ, st.freq)}</div>` : ''}`
        : ''
    }</div><div class="pa-r" aria-live="polite">${preview(owner, P)}</div>`;
}
async function redraw(owner) {
  const el = W && W.box.querySelector('.pa');
  if (!el) return;
  Morph.html(el, await formHtml(owner));
}
async function create(owner) {
  const P = W.P,
    S = W.S;
  if (!P) return toast('Выбери, откуда взять спутника', 'bad');
  const name = (st.name || P.name || 'Спутник').trim().slice(0, 120);
  let pet;
  if (P.copy) {
    pet = clone(P.copy);
    for (const k of [
      'netHost',
      'netBy',
      'netByKey',
      'netAccess',
      'netMine',
      'netRun',
      'netDirty',
      'rev',
      'petIds',
      'wiz',
      'freshSig',
      'updated',
      'npc',
    ])
      delete pet[k];
  } else
    pet = {
      data: P.data,
      facts: G$.DEFAULT_FACTS ? G$.DEFAULT_FACTS() : [],
      portrait: '',
      items: [],
      attacks: [],
      texts: G$.DEFAULT_TEXTS ? G$.DEFAULT_TEXTS() : [],
      journal: [],
      fields: {},
      token: G$.blankToken ? G$.blankToken() : {},
      ...(P.tags && P.tags.length ? { tags: P.tags } : {}),
    };
  Object.assign(pet, { id: uid(), system: owner.system, name, pet: { owner: owner.id, kind: st.kind } });
  pet.theme = pet.theme || owner.theme || 'sea-night';
  if (owner.campaign) pet.campaign = owner.campaign;
  else delete pet.campaign;
  if (owner.campId) pet.campId = owner.campId;
  else delete pet.campId;
  delete pet.tpl;
  if (G$.ensureTpl) G$.ensureTpl(pet, S);
  // GURPS: спутник собран, этап — игра (стартовые лимиты создания к нему не относятся)
  if (W.gs && pet.data && !pet.data.phase) pet.data.phase = 'play';
  let tr = null;
  if (W.gs && st.ally) {
    const base = ptsOf(owner.data).start,
      spent = ptsOf(pet.data).spent,
      pct = P.imp ? P.r.ally.A.pct || 25 : st.pct || autoPct(spent, base);
    tr = allyTrait(S, pet, pct, st.freq, P.imp);
    if (tr) {
      owner.data.traits = owner.data.traits || [];
      owner.data.traits.push(tr);
      pet.pet.ally = { trait: tr.id, pct, freq: st.freq };
    }
  }
  await Chars.save(pet, 'pets');
  owner.petIds = [...(owner.petIds || []), pet.id];
  const Pt = G$.Pets;
  if (Pt) Pt.open.add(pet.id);
  if (Pt) await Pt.ownerSave(owner);
  else await Chars.save(owner, 'pets');
  if (Pt) Pt.refresh(owner.id);
  close();
  toast(`Спутник «${name}» добавлен${tr ? `, у хозяина черта «${tr.ru || tr.name}»` : ''}`);
  return pet;
}
function close() {
  if (!W) return;
  const w = W;
  W = null;
  document.removeEventListener('keydown', w.key, true);
  w.o.remove();
  dlgClose(w.o);
}
async function open(owner) {
  if (!owner) return;
  if (W) close();
  const S = G$.Sys ? await G$.Sys.get(owner.system) : await api.sysGet(owner.system),
    E = G$.Sys && G$.Sys.eng(S);
  if (E && E.lib) await E.lib(S);
  const all = await api.charList().catch(() => []),
    gs = gurpsy(owner.system);
  W = {
    S,
    gs,
    ally: !!(S.lib && S.lib.setting && (S.lib.setting.allies || []).length),
    bst: await bestiaryList(owner.system, all),
    chars: all.filter(x => x.system === owner.system && x.id !== owner.id && !x.petOf),
  };
  st.name = '';
  st.pct = 0;
  st.kindSet = false;
  if (!gs && st.src === 'tpl') st.src = 'bst';
  if (!W.bst.some(x => x.id === st.bst)) st.bst = (W.bst[0] || {}).id || '';
  if (!W.chars.some(x => x.id === st.char)) st.char = (W.chars[0] || {}).id || '';
  const o = document.createElement('div');
  o.className = 'mdl ask ask-form pet-add';
  o.innerHTML = HTM`<div class="mdl-b"><h3>Добавить спутника</h3><div class="pa"></div><div class="row gap ask-act"><span class="sp"></span><button type="button" class="btn ghost sm" data-ask="0">Отмена</button><button type="button" class="btn sm" data-ask="1">${icon('plus')}Добавить</button></div></div>`;
  document.body.appendChild(o);
  const box = o.firstElementChild;
  W.o = o;
  W.box = box;
  W.key = e => {
    if (!W || !o.isConnected) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') {
      e.preventDefault();
      e.stopPropagation();
      create(owner);
    }
  };
  document.addEventListener('keydown', W.key, true);
  box.querySelector('.pa').innerHTML = await formHtml(owner);
  dlgOpen(o, box);
  (box.querySelector('[data-pa="src"]:checked') || box.querySelector('input, select')).focus();
  let nameT = null;
  box.addEventListener('change', e => {
    const k = e.target.dataset.pa;
    if (!k || k === 'name') return;
    if (k === 'kind') st.kindSet = true;
    st[k] = e.target.type === 'checkbox' ? e.target.checked : k === 'pct' ? Number(e.target.value) || 0 : e.target.value;
    redraw(owner);
  });
  box.addEventListener('input', e => {
    if (e.target.dataset.pa !== 'name') return;
    st.name = e.target.value;
    clearTimeout(nameT);
    nameT = setTimeout(() => redraw(owner), 250);
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-ask]');
    if (!b) return;
    if (b.dataset.ask === '0') return close();
    create(owner);
  });
  o.addEventListener('pointerdown', e => {
    if (e.target === o) close();
  });
}
const PetsAdd = { open, close, st, create: async owner => (W ? create(owner) : null), allyTrait, autoPct };
reg({ PetsAdd: () => PetsAdd });
export { PetsAdd };
