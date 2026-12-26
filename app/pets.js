// Спутники персонажа (решения автора 15.12.2026): питомцы, союзники, фамильяры, ездовые, призванные.
// Спутник — отдельный лист той же системы (свой файл персонажа), привязанный к хозяину: у спутника c.pet = { owner, kind,
// ally? }, у хозяина порядок спутников — c.petIds. Урон, состояния и правки пишутся в лист самого спутника.
// Раздел листа «Спутники» — блок макета Tpl.reg('pets') (страница «Спутники» во встроенных экранных макетах всех систем,
// у прежних персонажей ее добавляет tplFix один раз): карточки сеткой, по нажатию карточка раскрывается на месте и показывает
// игровую часть листа спутника (окно персонажа Quick.embHead/embBody/embClick). Кнопки карточки: «Открыть в окне» (Quick.win,
// плавающее окно win-float.js), «Открыть вкладкой» (полный лист спутника — обычный лист его системы), «На стол», меню «⋯».
// Добавление — окно pets-add.js. Сеть — net-main.js и net-client.js (спутники идут вместе с хозяином), права игрока — mineId.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg, bus } from './reg.js';
import { HTM, esc, icon, toast, askOk, askText, askForm, waitEl } from './util.js';
import { Tpl } from './sheet-layout.js';
import { Chars, Net } from './data-io.js';
import { TS } from './table-state.js';
import { Morph } from './ui-morph.js';
import { need } from './lazy.js';

// виды — только подпись, без механики (решение автора, п. 7)
const KINDS = [
  ['pet', 'Питомец'],
  ['ally', 'Союзник'],
  ['familiar', 'Фамильяр'],
  ['mount', 'Ездовое'],
  ['summon', 'Призванный'],
];
const kindName = k => (KINDS.find(x => x[0] === k) || KINDS[0])[1];
const PAGE = 'Спутники';

// стили раздела — свой файл, подключается перед ux-look.css (как экран ведущего)
if (typeof document !== 'undefined' && !document.querySelector('link[href="css/pets.css"]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'css/pets.css';
  const look = document.querySelector('link[href="css/ux-look.css"]');
  if (look) look.before(l);
  else document.head.appendChild(l);
}

// ---------- персонажи: живой объект, если он уже открыт (стол, лист, окно), иначе с диска ----------
const cache = new Map();
const live = id => {
  const T = TS.chars;
  if (T && T[id] && !T[id]._netSlim) return T[id];
  const s = G$.state;
  if (s && s.char && s.char.id === id) return s.char;
  const q = G$.Quick && G$.Quick.charOf && G$.Quick.charOf(id);
  if (q) return q;
  return null;
};
async function charOf(id) {
  if (!id) return null;
  const l = live(id);
  if (l) return (cache.set(id, l), l);
  if (cache.has(id)) return cache.get(id);
  const c = typeof api !== 'undefined' && api.charLoad ? await api.charLoad(id).catch(() => null) : null;
  if (c) cache.set(id, c);
  return c;
}
// хозяин спутника по id (без загрузки): стол, открытые листы, загруженные здесь
const ownerOf = id => {
  const c = live(id) || cache.get(id) || (TS.chars && TS.chars[id]);
  return (c && c.pet && c.pet.owner) || '';
};
// свой персонаж или его спутник (права игрока на столе и в сети)
const mineId = (id, me) => !!id && !!me && (id === me || ownerOf(id) === me);

// список спутников хозяина: порядок — c.petIds, плюс найденные по c.pet.owner (пришли по сети, добавлены в другом окне)
const lists = new Map(); // id хозяина → [id спутников]
const scanned = new Set();
async function idsOf(owner) {
  if (!owner) return [];
  let L = [...new Set(owner.petIds || [])];
  if (!scanned.has(owner.id) && typeof api !== 'undefined' && api.charList) {
    scanned.add(owner.id);
    const all = await api.charList().catch(() => []);
    for (const x of all) if (x.petOf === owner.id && !L.includes(x.id)) L.push(x.id);
  }
  lists.set(owner.id, L);
  return L;
}
async function petsOf(owner) {
  const L = await idsOf(owner),
    out = [];
  for (const id of L) {
    const c = await charOf(id);
    if (c && c.pet && c.pet.owner === owner.id) out.push(c);
  }
  return out;
}

// ---------- полоски карточки: ЕЖ/ЕУ GURPS и АвПП, хиты D&D, ОЗ PF2e ----------
function bars(S, c) {
  const E = G$.Sys && G$.Sys.eng(S),
    D = c.data || {};
  try {
    if (E && E === G$.GURPS4) {
      const K = E.calc(D);
      return [
        ['ЕЖ', K.hp - (Number(D.hpLost) || 0), K.hp, 'hp'],
        ['ЕУ', K.fp - (Number(D.fpLost) || 0), K.fp, 'fp'],
      ];
    }
    if (E && E === G$.DND) {
      const K = E.calc(S, D);
      return [['Хиты', K.hp - ((D.hp || {}).lost || 0), K.hp, 'hp']];
    }
    if (E && E === G$.PF2) {
      const K = E.calc(S, D);
      return [['ОЗ', K.hpMax - ((D.hp || {}).lost || 0), K.hpMax, 'hp']];
    }
  } catch (e) {
    /* лист собран не до конца: полосок нет */
  }
  return [];
}
const barHtml = ([n, v, max, k]) => {
  const p = max > 0 ? Math.max(0, Math.min(100, Math.round((v / max) * 100))) : 0;
  return `<span class="pet-bar ${k}" role="meter" aria-label="${esc(n)}: ${v} из ${max}" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${v}"><small>${esc(n)}</small><i style="width:${p}%"></i><b>${v}/${max}</b></span>`;
};

// союзник по черте «Союзник» (B36): сколько очков потрачено из доли очков героя
function allyLine(owner, c) {
  const A = c.pet && c.pet.ally,
    G = G$.GURPS4;
  if (!A || !G || !owner || !owner.data) return '';
  try {
    const P = G.calc(owner.data).pts,
      base = P.start,
      budget = Math.floor((base * (Number(A.pct) || 25)) / 100),
      spent = G.calc(c.data).pts.spent;
    return `<p class="pet-ally small${spent > budget ? ' bad' : ' muted'}">Союзник на ${A.pct}% очков героя: ${spent} из ${budget} (база ${base})${
      spent > budget ? ' — больше доли' : ''
    }</p>`;
  } catch (e) {
    return '';
  }
}

// ---------- состояние раздела: раскрытые карточки, готовые части окна персонажа ----------
const open = new Set();
const part = new Map(); // id спутника → { head, body }
const sysOf = async c => (G$.Sys ? await G$.Sys.get(c.system) : await api.sysGet(c.system));

function cardHtml(owner, c, S) {
  const on = open.has(c.id),
    B = S ? bars(S, c) : [],
    P = part.get(c.id),
    pic = c.portrait ? `<img src="${esc(c.portrait)}" alt="">` : icon('character');
  return HTM`<article class="pet-card${on ? ' open' : ''}" data-pet="${esc(c.id)}">\
    <div class="pet-top"><button type="button" class="pet-hd" data-petx="fold" aria-expanded="${on}"><span class="pet-pic">${pic}</span><span class="pet-nm"><b>${esc(
      c.name || 'Без имени'
    )}</b><small>${esc(kindName(c.pet && c.pet.kind))}</small></span></button>\
    <details class="pet-m"><summary aria-label="Еще: имя, вид, картинка, удалить" data-tip="Еще: имя, вид, картинка, удалить">${icon('u-more')}</summary><div class="pet-ml" role="menu">\
    <button type="button" role="menuitem" data-petx="name">Переименовать</button><button type="button" role="menuitem" data-petx="kind">Вид</button><button type="button" role="menuitem" data-petx="pic">Картинка</button><button type="button" role="menuitem" class="bad" data-petx="del">Удалить</button></div></details></div>\
    ${B.length ? `<div class="pet-bars">${B.map(barHtml).join('')}</div>` : ''}${allyLine(owner, c)}\
    ${
      on
        ? HTM`<div class="pet-act row gap wrap"><button type="button" class="btn ghost sm" data-petx="win">${icon('u-window-detach')}Открыть в окне</button><button type="button" class="btn ghost sm" data-petx="tab">${icon('sheet')}Открыть вкладкой</button><button type="button" class="btn ghost sm" data-petx="table">${icon('u-builder-token')}На стол</button></div>\
          <div class="pet-q q-body">${P ? P.head + P.body : '<p class="muted small">Загрузка листа…</p>'}</div>`
        : ''
    }</article>`;
}
// содержимое блока: карточки и кнопка «Добавить спутника»
function innerHtml(owner, L, sysMap) {
  return HTM`<h3>${PAGE}</h3>${
    L.length ? `<div class="pet-grid">${L.map(c => cardHtml(owner, c, sysMap.get(c.system))).join('')}</div>` : ''
  }<div class="row gap"><button type="button" class="btn sm" data-petadd="1">${icon('plus')}Добавить спутника</button></div>`;
}
// последнее собранное содержимое по хозяину: лист рисуется сразу им, а свежие данные дорисовываются точечно (Morph)
const last = new Map();
let busy = 0;
async function build(owner) {
  const L = await petsOf(owner),
    sysMap = new Map();
  for (const c of L) if (!sysMap.has(c.system)) sysMap.set(c.system, await sysOf(c));
  for (const S of sysMap.values()) {
    const E = G$.Sys && G$.Sys.eng(S);
    if (E && E.lib) await E.lib(S);
  }
  // раскрытые: игровая часть листа спутника — та же, что в окне персонажа
  const Q = G$.Quick;
  for (const c of L)
    if (open.has(c.id) && Q && Q.embHead) {
      const rd = () => refresh(owner.id);
      part.set(c.id, { head: await Q.embHead(c.id, rd), body: await Q.embBody(c.id, rd, true) });
    }
  return innerHtml(owner, L, sysMap);
}
// дорисовать раздел хозяина на экране (все места, где он виден)
async function refresh(ownerId) {
  const owner = await charOf(ownerId);
  if (!owner) return;
  const seq = ++busy,
    html = await build(owner);
  if (seq !== busy) return;
  last.set(ownerId, html);
  document.querySelectorAll(`.w-pets[data-pown="${CSS.escape(ownerId)}"]`).forEach(el => Morph.html(el, html));
}

Tpl.reg('pets', {
  group: 'Блоки',
  name: 'Спутники',
  size: { w: 12, h: 12 },
  csize: { w: 190, h: 120 },
  render: (it, ctx) => {
    const c = ctx && ctx.c;
    if (!c || !c.id || c.pet) return ctx && ctx.blank ? `<div class="w-empty">${PAGE}</div>` : '';
    const html = last.get(c.id);
    // данные спутников — после отрисовки листа (свои файлы)
    setTimeout(() => refresh(c.id), 0);
    return `<div class="w-pets" data-pown="${esc(c.id)}">${
      html ||
      HTM`<h3>${PAGE}</h3><div class="row gap"><button type="button" class="btn sm" data-petadd="1">${icon('plus')}Добавить спутника</button></div>`
    }</div>`;
  },
});

// ---------- страница «Спутники» в макете персонажа ----------
// встроенная страница экранного макета системы (system.json) или такая же по умолчанию
const builtinPage = S => {
  for (const t of (S && S.templates) || []) for (const p of t.pages || []) if ((p.items || []).some(i => i.type === 'pets')) return p;
  return { id: 'pets', title: PAGE, items: [{ id: 'pets1', type: 'pets', x: 0, y: 0, w: 12, h: 12, p: {} }] };
};
// У самого спутника страницы «Спутники» нет (вложенных спутников нет).
const hasPets = p => (p.items || []).some(i => i.type === 'pets');
function tplFix(c) {
  const t = c && c.pet && c.tpl && c.tpl.screen;
  if (!t || t.mode !== 'grid' || !Array.isArray(t.pages)) return;
  t.pages = t.pages.filter(p => !hasPets(p) || (p.items || []).length > 1);
  t.pages.forEach(p => (p.items = (p.items || []).filter(i => i.type !== 'pets')));
}
// Разовый перенос (char-schema.js, шаг petsPage): у экранного макета со вкладками без блока «Спутники» появляется страница
// «Спутники» — после «Снаряжения» («Инвентаря»), иначе перед «Журналом», иначе в конце. Убранная потом страница не возвращается.
function tplAdd(c, S) {
  const t = c.tpl.screen,
    has = hasPets;
  c.migPets = true;
  if (t.pages.length < 2 || t.pages.some(has)) return;
  const src = builtinPage(S),
    pg = JSON.parse(JSON.stringify(src));
  pg.id = 'pets-' + Math.random().toString(36).slice(2, 8);
  pg.items.forEach(i => (i.id = 'pt-' + Math.random().toString(36).slice(2, 8)));
  let at = t.pages.findIndex(p => /снаряж|инвентар/i.test(p.title || ''));
  if (at >= 0) at++;
  else {
    at = t.pages.findIndex(p => /журнал/i.test(p.title || ''));
    if (at < 0) at = t.pages.length;
  }
  t.pages.splice(at, 0, pg);
}

// ---------- действия карточки ----------
const ownerSave = async owner => {
  await Chars.commit(owner, 'pets');
};
const petSave = async c => {
  cache.set(c.id, c);
  await Chars.commit(c, 'pets');
};
// поставить на стол: ведущий и тот, кто играет без сети — прямо в открытую сцену; игрок — просьбой ведущему (рядом со своим токеном)
async function toTable(c) {
  // хозяин стоит на открытом столе: место выбирается щелчком (table-summon.js)
  const own = TS.root && TS.root.isConnected && TS.sc && (TS.sc.tokens || []).find(t => t.charId === c.pet.owner);
  if (own && (!TS.netp || Net.has('zone'))) {
    const { Summon } = await need('summon');
    return Summon.put(
      own,
      {
        k: 'c:' + c.id,
        name: c.name || 'Без имени',
        img: (c.token || {}).img || c.portrait || '',
        size: Number((c.token || {}).size) || 1,
      },
      1,
      0
    );
  }
  if (TS.netp || (G$.Net && G$.Net.status && ((G$.Net.status() || {}).client || {}).on)) {
    if (!Net.has('zone')) return toast('Нет связи с ведущим', 'bad');
    Net.send('zone', { id: 'pplace:' + c.id, sid: (TS.sc && TS.sc.id) || '' });
    return toast(`«${c.name}»: просьба поставить токен ушла ведущему`);
  }
  // стол — ленивый модуль (lazy.js): «На стол» загружает его, если он еще не открывался
  const { Table } = await need('table').catch(() => ({}));
  if (!Table || !Table.addExternal) return toast('Стол недоступен', 'bad');
  if (G$.flushAll) await G$.flushAll({ final: false });
  const near = TS.sc && (TS.sc.tokens || []).find(t => t.charId === c.pet.owner),
    at = near ? { x: near.x + (near.size || 1) * ((TS.sc.grid || {}).size || 70), y: near.y } : {};
  const sc = await Table.addExternal({ name: c.name, charId: c.id, size: 1, img: (c.token || {}).img || c.portrait || '', ...at });
  toast(`«${c.name}» на столе${sc ? ': сцена «' + sc + '»' : ''}`);
}
// убрать спутника: файл спутника — в корзину главной нельзя (он не виден там), поэтому спрашиваем и удаляем; черта «Союзник» — отдельно
async function remove(owner, c) {
  if (!(await askOk(`Удалить спутника «${c.name || 'Без имени'}»? Его лист будет удален.`, 'Удалить'))) return;
  const A = c.pet && c.pet.ally,
    tr = A && ((owner.data || {}).traits || []).find(t => t.id === A.trait || t.petId === c.id);
  if (tr && (await askOk(`Убрать у «${owner.name || 'хозяина'}» черту «${tr.ru || tr.name}»?`, 'Убрать черту'))) {
    owner.data.traits = owner.data.traits.filter(t => t !== tr);
  }
  owner.petIds = (owner.petIds || []).filter(x => x !== c.id);
  open.delete(c.id);
  part.delete(c.id);
  cache.delete(c.id);
  if (G$.Quick && G$.Quick.winClose) G$.Quick.winClose(c.id);
  await api.charDelete(c.id);
  await ownerSave(owner);
  refresh(owner.id);
  toast(`Спутник «${c.name || 'Без имени'}» удален`);
}
async function act(b, owner, c) {
  const k = b.dataset.petx;
  if (k === 'fold') {
    if (open.has(c.id)) open.delete(c.id);
    else open.add(c.id);
    return refresh(owner.id);
  }
  if (b.closest('details')) b.closest('details').open = false;
  if (k === 'win') return G$.Quick && G$.Quick.win(c.id);
  if (k === 'tab') {
    if (G$.flushAll) await G$.flushAll({ final: false });
    if (G$.Tabs && G$.Tabs.openBg) return G$.Tabs.openBg({ view: 'char', charId: c.id, tab: 'sheet', title: c.name || 'Спутник' });
    return G$.go('char', { charId: c.id, tab: 'sheet', char: null });
  }
  if (k === 'table') return toTable(c);
  if (k === 'name') {
    const n = await askText('Имя спутника', c.name || '');
    if (n == null || !String(n).trim()) return;
    c.name = String(n).trim().slice(0, 120);
    await petSave(c);
    return refresh(owner.id);
  }
  if (k === 'kind') {
    const v = await askForm(
      'Вид спутника',
      [{ k: 'kind', label: 'Вид', type: 'select', opts: KINDS, value: c.pet.kind || 'pet', req: true }],
      {
        ok: 'Сохранить',
        intro: 'Только подпись на карточке: правила вид не меняет.',
      }
    );
    if (!v) return;
    c.pet.kind = v.kind;
    await petSave(c);
    return refresh(owner.id);
  }
  if (k === 'pic') {
    const img = await api.imgPick();
    if (!img) return;
    c.portrait = img;
    c.token = c.token || {};
    if (!c.token.img) c.token.img = img;
    await petSave(c);
    return refresh(owner.id);
  }
  if (k === 'del') return remove(owner, c);
}
// «Куда» у атак спутника — как в окне персонажа
document.addEventListener(
  'change',
  e => {
    const card = e.target.dataset && e.target.dataset.qwloc && e.target.closest('.w-pets .pet-card');
    if (!card) return;
    e.stopPropagation();
    G$.Quick.embLoc(card.dataset.pet, e.target.value);
    refresh(card.closest('.w-pets').dataset.pown);
  },
  true
);
// нажатия в разделе: свои кнопки и окно персонажа спутника. Ловятся раньше обработчиков листа хозяина (фаза захвата):
// бросок или «−» по ЕЖ спутника не должны уйти листу хозяина
async function onClick(e) {
  const box = e.target.closest && e.target.closest('.w-pets');
  if (!box) return;
  const ownerId = box.dataset.pown,
    add = e.target.closest('[data-petadd]'),
    card = e.target.closest('.pet-card'),
    b = e.target.closest('button');
  if (add) {
    e.stopPropagation();
    e.preventDefault();
    const owner = await charOf(ownerId);
    if (owner && G$.PetsAdd) await G$.PetsAdd.open(owner);
    return;
  }
  if (!card) return;
  const id = card.dataset.pet;
  if (e.target.closest('.pet-q')) {
    e.stopPropagation();
    if (b && G$.Quick && G$.Quick.embClick) {
      G$.Quick.embClick(id, e);
      setTimeout(() => refresh(ownerId), 30);
    }
    return;
  }
  if (e.target.closest('summary')) return e.stopPropagation();
  if (!b || !b.dataset.petx) return;
  e.stopPropagation();
  e.preventDefault();
  const owner = await charOf(ownerId),
    c = await charOf(id);
  if (owner && c) await act(b, owner, c);
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', onClick, true);
  // поля окна персонажа спутника (часть тела для атак и т. п.) — не листу хозяина
  for (const t of ['change', 'input'])
    document.addEventListener(
      t,
      e => {
        if (e.target.closest && e.target.closest('.w-pets .pet-q')) e.stopPropagation();
      },
      true
    );
  // правка спутника в другом месте (стол, окно, вкладка) — карточки хозяина дорисовываются
}
bus.on('char', ({ id, c, by }) => {
  if (!c) return;
  if (by !== 'save' || cache.has(id)) cache.set(id, c);
  const o = c.pet && c.pet.owner;
  if (o && document.querySelector(`.w-pets[data-pown="${CSS.escape(o)}"]`)) setTimeout(() => refresh(o), 0);
});

// ---------- лист спутника: полоса «← к хозяину» ----------
async function strip(v, c) {
  if (!c || !c.pet || !c.pet.owner || !v) return;
  const o = await charOf(c.pet.owner),
    root = v.querySelector('#cv');
  if (!root || v.querySelector('.pet-strip')) return;
  root.insertAdjacentHTML(
    'beforebegin',
    HTM`<nav class="pet-strip" aria-label="Хозяин спутника"><button type="button" class="btn ghost sm" data-petowner="${esc(c.pet.owner)}">← к хозяину${
      o ? ' «' + esc(o.name || 'Без имени') + '»' : ''
    }</button><small class="muted">${esc(kindName(c.pet.kind))} · лист спутника</small></nav>`
  );
}
if (typeof document !== 'undefined')
  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-petowner]');
    if (!b) return;
    if (G$.flushAll) await G$.flushAll({ final: false });
    await G$.go('char', { charId: b.dataset.petowner, tab: 'sheet', char: null });
    openPage();
  });

// ---------- Ctrl+1: раздел «Спутники» открытого персонажа ----------
async function openPage() {
  await waitEl('[data-ptab]', 2500);
  const b = [...document.querySelectorAll('.stab[data-ptab], .wv-tab[data-ptab]')].find(
    x => x.textContent.trim() === PAGE || (x.dataset.tip || '') === PAGE
  );
  if (b) {
    if (!b.classList.contains('on')) b.click();
    return true;
  }
  return false;
}
async function hotkey(id) {
  if (!id) return;
  const c = await charOf(id);
  if (!c) return;
  // у спутника — раздел его хозяина
  const oid = c.pet && c.pet.owner ? c.pet.owner : id,
    s = G$.state || {};
  if (s.view !== 'char' || !s.char || s.char.id !== oid || s.tab !== 'sheet')
    await G$.go('char', { charId: oid, tab: 'sheet', char: null });
  if (!(await openPage())) toast('На листе нет раздела «Спутники»: его можно вернуть в «Макете» (блок «Спутники»).');
}

// ---------- удаление хозяина (главная): что делать со спутниками ----------
// ответ: id спутников, которые уходят вместе с хозяевами; null — удаление отменено
async function ownerGone(ids) {
  const all = typeof api !== 'undefined' && api.charList ? await api.charList().catch(() => []) : [],
    L = all.filter(x => x.petOf && ids.includes(x.petOf) && !ids.includes(x.id));
  if (!L.length) return [];
  const v = await askForm(
    'Спутники удаляемых персонажей',
    [
      {
        k: 'how',
        label: `Спутники: ${L.map(x => x.name || 'Без имени').join(', ')}`,
        type: 'select',
        opts: [
          ['with', 'Убрать в корзину вместе с хозяином'],
          ['keep', 'Оставить отдельными персонажами'],
        ],
        value: 'with',
        req: true,
      },
    ],
    { ok: 'Дальше' }
  );
  if (!v) return null;
  if (v.how === 'with') return L.map(x => x.id);
  for (const x of L) {
    const c = await api.charLoad(x.id).catch(() => null);
    if (!c) continue;
    delete c.pet;
    await Chars.save(c, 'pets');
  }
  return [];
}

const Pets = {
  KINDS,
  kindName,
  charOf,
  ownerOf,
  mineId,
  petsOf,
  idsOf,
  refresh,
  tplFix,
  tplAdd,
  strip,
  hotkey,
  openPage,
  ownerGone,
  ownerSave,
  petSave,
  toTable,
  open,
};
reg({ Pets: () => Pets });
export { Pets, KINDS, kindName, mineId, ownerOf };
