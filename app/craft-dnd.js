// Ремесло D&D 5.5e по SRD 5.2.1 (CC BY 4.0): раздел «Ремесло» в блоке «Снаряжение» листа.
// Обычные вещи — «Crafting Nonmagical Items» (с. 103): инструмент из списка «Craft» у инструментов (с. 93–94) и владение им,
// материалы на половину цены (с округлением вниз), дни = цена в ЗМ / 10 (дробь — вверх), 8 часов в день, помощники делят время.
// Зелье лечения — «Brewing Potions of Healing» (с. 103): набор травника, 25 ЗМ, 1 день. Свиток — «Scribing Spell Scrolls» (с. 103):
// Магия или каллиграфия, заклинание подготовлено, цена и дни по кругу. Магические предметы — «Crafting Magic Items» (с. 206):
// владение Магией и инструментом по виду предмета, цена и дни по редкости, у расходуемых (кроме свитков) — вдвое меньше.
// Броска в этих правилах нет: вещь готова, когда отработаны все дни. Ход работ — в D.craft.jobs (дни не обязательно подряд).
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';
import { HTM, esc, uid, clone, toast, askOk } from './util.js';
import { DND } from './engine-dnd.js';
import { CraftD20 as C } from './craft-d20.js';

// инструменты и что ими делают (SRD 5.2.1, с. 93–94, строки «Craft»); ключ — id инструмента в equipment.json
const MELEE_WOOD = ['club', 'greatclub', 'quarterstaff'];
const TOOLS = {
  'alchemists-supplies': { ids: ['acid', 'alchemists-fire', 'component-pouch', 'oil', 'paper', 'perfume'] },
  'brewers-supplies': { ids: ['antitoxin'] },
  'calligraphers-supplies': { ids: ['ink'] },
  'carpenters-tools': { ids: [...MELEE_WOOD, 'barrel', 'chest', 'ladder', 'pole', 'ram-portable', 'torch'] },
  'cartographer-tools': { ids: ['map'] },
  'cobblers-tools': { ids: ['climbers-kit'] },
  'cooks-utensils': { ids: ['rations'] },
  'glassblowers-tools': { ids: ['bottle-glass', 'magnifying-glass', 'spyglass', 'vial'] },
  'jewelers-tools': { cats: ['arcane-foci', 'holy-symbols'] },
  'leatherworkers-tools': {
    ids: [
      'sling',
      'whip',
      'hide-armor',
      'leather-armor',
      'studded-leather-armor',
      'backpack',
      'case-crossbow-bolt',
      'case-map-or-scroll',
      'parchment',
      'pouch',
      'quiver',
      'waterskin',
    ],
  },
  'masons-tools': { ids: ['block-and-tackle'] },
  'painters-supplies': { cats: ['druidic-foci', 'holy-symbols'] },
  'potters-tools': { ids: ['jug', 'lamp'] },
  // любое рукопашное оружие (кроме дубинки, палицы, боевого посоха и кнута), средние доспехи (кроме шкурного), тяжелые доспехи
  'smiths-tools': {
    ids: [
      'ball-bearings',
      'bucket',
      'caltrops',
      'chain',
      'crowbar',
      'bullets-firearm',
      'grappling-hook',
      'pot-iron',
      'spikes-iron',
      'bullets-sling',
    ],
    test: e =>
      ((e.cats || []).includes('melee-weapons') && ![...MELEE_WOOD, 'whip'].includes(e.id)) ||
      ((e.cats || []).includes('medium-armor') && e.id !== 'hide-armor') ||
      (e.cats || []).includes('heavy-armor'),
  },
  'tinkers-tools': {
    ids: [
      'musket',
      'pistol',
      'bell',
      'lantern-bullseye',
      'flask',
      'lantern-hooded',
      'hunting-trap',
      'lock',
      'manacles',
      'mirror',
      'shovel',
      'signal-whistle',
      'tinderbox',
    ],
  },
  'weavers-tools': {
    ids: [
      'padded-armor',
      'basket',
      'bedroll',
      'blanket',
      'clothes-fine',
      'net',
      'robe',
      'rope',
      'sack',
      'string',
      'tent',
      'clothes-travelers',
    ],
  },
  // дубинка, палица, боевой посох, оружие дальнего боя (кроме пистоля, мушкета и пращи), фокусы, стрелы, болты, перо, иглы
  'woodcarvers-tools': {
    ids: [...MELEE_WOOD, 'arrows', 'bolts', 'ink-pen', 'needles'],
    cats: ['arcane-foci', 'druidic-foci'],
    test: e => (e.cats || []).includes('ranged-weapons') && !['pistol', 'musket', 'sling'].includes(e.id),
  },
  'disguise-kit': { ids: ['costume'] },
  'herbalism-kit': { ids: ['antitoxin', 'candle', 'healers-kit'] },
  'poisoners-kit': { ids: ['poison-basic'] },
};
// свиток заклинания (с. 103): круг -> [дни, ЗМ]
const SCROLL = [
  [1, 15],
  [1, 25],
  [3, 100],
  [5, 150],
  [10, 1000],
  [25, 1500],
  [40, 10000],
  [50, 12500],
  [60, 15000],
  [120, 50000],
];
// магический предмет (с. 206): редкость -> [дни, ЗМ]
const RARITY = {
  Common: [5, 50],
  Uncommon: [10, 200],
  Rare: [50, 2000],
  'Very Rare': [125, 20000],
  Legendary: [250, 100000],
};
const RARITY_RU = { Common: 'обычный', Uncommon: 'необычный', Rare: 'редкий', 'Very Rare': 'очень редкий', Legendary: 'легендарный' };
// инструмент по виду магического предмета (Magic Item Tools, с. 206)
const MAGIC_TOOLS = {
  Armor: ['leatherworkers-tools', 'smiths-tools', 'weavers-tools'],
  Potions: ['alchemists-supplies', 'herbalism-kit'],
  Rings: ['jewelers-tools'],
  Rods: ['woodcarvers-tools'],
  Staffs: ['woodcarvers-tools'],
  Wands: ['woodcarvers-tools'],
  Weapons: ['leatherworkers-tools', 'smiths-tools', 'woodcarvers-tools'],
  // Tinker's Tools или инструмент, которым делают обычную вещь-основу
  'Wondrous Items': ['tinkers-tools', '*'],
};
const KINDS = [
  ['item', 'Обычная вещь'],
  ['potion', 'Зелье лечения'],
  ['scroll', 'Свиток заклинания'],
  ['magic', 'Магический предмет'],
];
const st = { kind: 'item', pick: '', spell: '', base: '', help: 0 };
let ctx = null;

const L = S => S.lib || {};
const libItem = (S, id) => (L(S).equipment || []).find(e => e.id === id);
const toolName = (S, id) => {
  const t = libItem(S, id);
  return t ? DND.nmItem(S, t) : id;
};
const toolsFor = e =>
  Object.entries(TOOLS)
    .filter(([, t]) => (t.ids || []).includes(e.id) || (t.cats || []).some(c => (e.cats || []).includes(c)) || (t.test && t.test(e)))
    .map(([k]) => k);
// владение инструментами: от первого класса и предыстории (строки данных) и отмеченные вручную (черты, расы, мультикласс)
function autoTools(S, D) {
  const names = [],
    c = (L(S).classes || []).find(x => x.id === ((D.hist || [])[0] || {}).cls),
    bg = (L(S).backgrounds || []).find(x => x.id === D.bg);
  (c ? c.profs || [] : []).concat(bg ? bg.tools || [] : []).forEach(s =>
    names.push(
      String(s)
        .replace(/^Tool:\s*/i, '')
        .toLowerCase()
    )
  );
  return Object.keys(TOOLS).filter(id => {
    const t = libItem(S, id);
    return t && names.includes(t.name.toLowerCase());
  });
}
const profTools = (S, D) => new Set([...autoTools(S, D), ...C.box(D).tools]);
const hasTool = (S, D, id) => {
  const t = libItem(S, id);
  return (D.equip || []).some(e => C.qty(e) > 0 && (e.id === id || (t && e.name === t.name)));
};
const arcana = (S, D) => {
  try {
    return !!(DND.calc(S, D).skills || []).find(s => s.id === 'arcana' && s.prof);
  } catch (e) {
    return false;
  }
};
// подходящий инструмент: владение и сам инструмент в снаряжении
const toolOk = (S, D, ids) => {
  const P = profTools(S, D),
    any = ids.includes('*') ? Object.keys(TOOLS) : ids;
  return any.find(id => P.has(id) && hasTool(S, D, id)) || '';
};
const rarityOf = t => {
  const r = String(t.rarity || '')
    .replace(/\s*\(.*\)\s*$/, '')
    .trim();
  return RARITY[r] ? r : '';
};
const magicCat = t => (t.cat === 'Wondrous Items' && /^(Immovable Rod|Rod of)/.test(t.name) ? 'Rods' : t.cat);
const magicList = S => (L(S).magic || []).filter(t => rarityOf(t) && t.id !== 'spell-scroll');
const spellsOf = (S, D) => {
  const un = new Set(D.unprep || []);
  return (D.spells || [])
    .map(id => (L(S).spells || []).find(s => s.id === id))
    .filter(Boolean)
    .map(s => ({ ...s, prep: !s.level || !un.has(s.id) }))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
};

// расчет выбранной работы: { name, need (дней на одного), mat (медяки), tools: [id], ok, why: [], out (вещь), qty, note }
function plan(S, D) {
  const P = profTools(S, D);
  if (st.kind === 'item') {
    const e = libItem(S, st.pick);
    if (!e) return null;
    const ids = toolsFor(e),
      cp = C.cpOf(e.cost),
      t = toolOk(S, D, ids),
      why = [];
    if (!ids.length) why.push('инструмент для этой вещи назначает ведущий — в списках SRD ее нет');
    else if (!ids.some(id => P.has(id))) why.push('нет владения: ' + ids.map(id => toolName(S, id)).join(' или '));
    else if (!t)
      why.push(
        'нет в снаряжении: ' +
          ids
            .filter(id => P.has(id))
            .map(id => toolName(S, id))
            .join(' или ')
      );
    return {
      name: DND.nmItem(S, e),
      need: Math.max(1, Math.ceil(cp / 1000)),
      mat: Math.floor(cp / 2),
      tools: ids,
      tool: t,
      ok: !why.length,
      why,
      out: e,
      qty: 1,
      note: `цена ${C.coinTxt(cp)}: материалы — половина цены, дни — цена в ЗМ / 10`,
    };
  }
  if (st.kind === 'potion') {
    const e = libItem(S, 'potion-of-healing'),
      t = toolOk(S, D, ['herbalism-kit']),
      why = [];
    if (!P.has('herbalism-kit')) why.push('нет владения: ' + toolName(S, 'herbalism-kit'));
    else if (!t) why.push('нет в снаряжении: ' + toolName(S, 'herbalism-kit'));
    return {
      name: e ? DND.nmItem(S, e) : 'Potion of Healing',
      need: 1,
      mat: 2500,
      tools: ['herbalism-kit'],
      tool: t,
      ok: !why.length,
      why,
      out: e,
      qty: 1,
      note: 'набор травника, 25 ЗМ, 1 день',
    };
  }
  if (st.kind === 'scroll') {
    const s = spellsOf(S, D).find(x => x.id === st.spell);
    if (!s) return null;
    const [d, gp] = SCROLL[s.level] || SCROLL[0],
      arc = arcana(S, D),
      cal = P.has('calligraphers-supplies'),
      why = [];
    if (!arc && !cal) why.push('нужно владение навыком Магия или каллиграфическими принадлежностями');
    if (!s.prep) why.push('заклинание не подготовлено');
    const lib = libItem(S, s.level ? 'spell-scroll-level-1' : 'spell-scroll-cantrip');
    return {
      name: `Свиток: ${DND.nm(S, 'spells', s)}`,
      need: d,
      mat: gp * 100,
      tools: cal ? ['calligraphers-supplies'] : [],
      tool: arc ? 'arcana' : cal ? 'calligraphers-supplies' : '',
      ok: !why.length,
      why,
      out: {
        ...(s.level <= 1 && lib ? lib : { cats: ['adventuring-gear'], wt: 0 }),
        id: `spell-scroll-${s.id}`,
        name: `Spell Scroll (${s.name})`,
        cost: '',
        spell: s.id,
        slvl: s.level,
        magic: true,
      },
      qty: 1,
      note: `${s.level ? s.level + ' круг' : 'заговор'}: ${gp.toLocaleString('ru-RU')} ЗМ, ${C.dayTxt(d)}${s.mat ? '; материальные компоненты — под рукой, расходуемые тратятся по окончании' : ''}`,
    };
  }
  if (st.kind === 'magic') {
    const t = magicList(S).find(x => x.id === st.pick);
    if (!t) return null;
    const r = rarityOf(t),
      cat = magicCat(t),
      cons = cat === 'Potions',
      [d0, gp0] = RARITY[r],
      d = cons ? d0 / 2 : d0,
      gp = cons ? gp0 / 2 : gp0,
      ids = MAGIC_TOOLS[cat] || ['tinkers-tools', '*'],
      tool = toolOk(S, D, ids),
      base = ['Armor', 'Weapons'].includes(cat) ? libItem(S, st.base) : null,
      bcp = base ? C.cpOf(base.cost) : 0,
      why = [];
    if (!arcana(S, D)) why.push('нужно владение навыком Магия');
    if (!tool)
      why.push(
        'нужен инструмент с владением: ' +
          (ids.includes('*') ? toolName(S, 'tinkers-tools') + ' или инструмент вещи-основы' : ids.map(id => toolName(S, id)).join(' или '))
      );
    if (['Armor', 'Weapons'].includes(cat) && !base) why.push('выбери основу — доспех или оружие');
    return {
      name: DND.nm(S, 'magic', t) || t.name,
      need: d,
      mat: gp * 100 + bcp,
      tools: ids,
      tool,
      ok: !why.length,
      why,
      out: { ...t, magic: true, ...(base ? { base: base.id } : {}) },
      qty: 1,
      note: `${RARITY_RU[r]}${cons ? ', расходуемый — цена и дни вдвое меньше' : ''}: ${gp.toLocaleString('ru-RU')} ЗМ, ${C.dayTxt(d)}${
        base ? `; основа ${DND.nmItem(S, base)} — ${C.coinTxt(bcp)} (или сделать ее отдельно)` : ''
      }. В городе материалы есть с вероятностью 75%, в другом поселении — 25%; заклинания предмета должны быть подготовлены каждый день работы`,
    };
  }
  return null;
}

function pickHtml(S, D) {
  if (st.kind === 'item') {
    const groups = {};
    for (const e of L(S).equipment || []) {
      const ids = toolsFor(e);
      if (!ids.length || /^spell-scroll/.test(e.id) || e.id === 'potion-of-healing') continue;
      const g = toolName(S, ids[0]);
      (groups[g] = groups[g] || []).push(e);
    }
    return `<label class="f sm">Вещь<select data-c5pick="1"><option value="">— выбрать —</option>${Object.entries(groups)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(
        ([g, L2]) =>
          `<optgroup label="${esc(g)}">${L2.map(e => C.opt(e.id, `${DND.nmItem(S, e)} — ${C.coinTxt(C.cpOf(e.cost))}`, st.pick === e.id)).join('')}</optgroup>`
      )
      .join('')}</select></label>`;
  }
  if (st.kind === 'scroll') {
    const sp = spellsOf(S, D);
    return `<label class="f sm">Заклинание<select data-c5spell="1"><option value="">— выбрать —</option>${sp
      .map(s =>
        C.opt(
          s.id,
          `${DND.nm(S, 'spells', s)} — ${s.level ? s.level + ' круг' : 'заговор'}${s.prep ? '' : ' (не подготовлено)'}`,
          st.spell === s.id
        )
      )
      .join('')}</select></label>${sp.length ? '' : '<span class="small muted">В листе нет заклинаний.</span>'}`;
  }
  if (st.kind === 'magic') {
    const t = magicList(S).find(x => x.id === st.pick),
      cat = t && magicCat(t),
      bases =
        cat === 'Armor' ? (L(S).equipment || []).filter(e => e.ac) : cat === 'Weapons' ? (L(S).equipment || []).filter(e => e.dmg) : [];
    return `<label class="f sm">Предмет<select data-c5pick="1"><option value="">— выбрать —</option>${Object.keys(RARITY)
      .map(
        r =>
          `<optgroup label="${esc(RARITY_RU[r])}">${magicList(S)
            .filter(x => rarityOf(x) === r)
            .map(x => C.opt(x.id, DND.nm(S, 'magic', x) || x.name, st.pick === x.id))
            .join('')}</optgroup>`
      )
      .join('')}</select></label>${
      bases.length
        ? `<label class="f sm">Основа<select data-c5base="1"><option value="">— выбрать —</option>${bases
            .map(e => C.opt(e.id, `${DND.nmItem(S, e)} — ${C.coinTxt(C.cpOf(e.cost))}`, st.base === e.id))
            .join('')}</select></label>`
        : ''
    }`;
  }
  return '';
}

function html(S, D) {
  const B = C.box(D),
    auto = new Set(autoTools(S, D)),
    P = profTools(S, D),
    p = plan(S, D),
    left = j => Math.max(0, j.need - j.done);
  const chips = Object.keys(TOOLS)
    .filter(id => libItem(S, id))
    .map(
      id =>
        `<label class="chk small c5-t${hasTool(S, D, id) ? ' has' : ''}" title="${auto.has(id) ? 'Владение от класса или предыстории' : 'Владение от черты, расы или другого класса — отметь вручную'}${
          hasTool(S, D, id) ? '; есть в снаряжении' : '; в снаряжении нет'
        }"><input type="checkbox" data-c5tool="${id}"${P.has(id) ? ' checked' : ''}${auto.has(id) ? ' disabled' : ''}><span>${esc(toolName(S, id))}</span></label>`
    )
    .join('');
  const jobs = B.jobs.filter(j => j.sys === 'dnd');
  return HTM`<details class="craft c5" data-c5sec="1"${B.open === false ? '' : ' open'}><summary>Ремесло</summary>
    <p class="small muted">По SRD 5.2.1: нужен инструмент из списка «Craft» с владением, материалы на половину цены, день работы — 8 часов. Броска нет: вещь готова, когда отработаны все дни; дни не обязательно подряд. Помощник с тем же владением делит время (обычно один, больше — с разрешения ведущего).</p>
    <details class="c5-own"><summary class="small">Владение инструментами (${[...P].filter(id => libItem(S, id)).length})</summary><div class="c5-tools">${chips}</div></details>
    <div class="row gap cf-opts c5-opts"><label class="f sm">Что делать<select data-c5kind="1">${KINDS.map(([k, n]) => C.opt(k, n, st.kind === k)).join('')}</select></label>${pickHtml(S, D)}\
    <label class="f sm" title="Помощники с тем же владением: время делится на число работающих">Помощников<input type="number" min="0" max="9" step="1" data-c5help="1" value="${st.help}" style="width:4.5rem"></label></div>
    ${
      p
        ? `<p class="small c5-info"><b>${esc(p.name)}</b>: материалы ${C.coinTxt(p.mat)}, время ${C.dayTxt(p.need / (1 + st.help))}${st.help ? ` (${C.dayTxt(p.need)} на одного)` : ''} <span class="muted">(${esc(p.note)}).</span>${
            p.why.length ? ` <span class="bad">${esc(p.why.join('; '))}.</span>` : ` <span class="ok">Требования выполнены.</span>`
          }</p><div class="row gap"><button type="button" class="btn sm" data-c5start="1"${p.ok ? '' : ' disabled'}>Начать: купить материалы (${C.coinTxt(p.mat)})</button><span class="small muted">В кошельке: ${C.coinTxt(C.purse(D))}</span></div>`
        : '<p class="small muted">Выбери, что сделать.</p>'
    }
    ${
      jobs.length
        ? `<table class="cf-list c5-jobs"><tbody>${jobs
            .map(
              j => `<tr><td><b>${esc(j.name)}</b>${j.qty > 1 ? ' ×' + j.qty : ''}<small class="muted"> материалы ${C.coinTxt(j.mat)}${j.help ? ` · помощников ${j.help}` : ''}</small></td>\
<td class="small"><progress max="${j.need}" value="${Math.min(j.done, j.need)}"></progress> ${C.dayTxt(j.done)} из ${C.dayTxt(j.need)}</td>\
<td class="small">осталось ${C.dayTxt(left(j) / (1 + (j.help || 0)))}</td>\
<td><button type="button" class="btn sm" data-c5day="${j.id}" title="8 часов работы: ${1 + (j.help || 0)} чел.-дн.">День работы</button><button type="button" class="x" data-c5del="${j.id}" title="Бросить работу">×</button></td></tr>`
            )
            .join('')}</tbody></table>`
        : ''
    }
  </details>`;
}

function finish(S, D, j) {
  const o = C.give(D, { ...j.out, equipped: false }, j.qty || 1);
  C.box(D).jobs = C.box(D).jobs.filter(x => x !== j);
  const t = `Готово: ${j.name}${j.qty > 1 ? ' ×' + j.qty : ''} — в снаряжении${C.qty(o) > (j.qty || 1) ? ` (теперь ${C.qty(o)})` : ''}.`;
  toast(t);
  C.say('Ремесло', t);
}

async function onClick(b) {
  if (!ctx) return;
  const { S, D } = ctx,
    B = C.box(D),
    ds = b.dataset;
  if (ds.c5start !== undefined) {
    const p = plan(S, D);
    if (!p || !p.ok) return toast(p ? p.why.join('; ') : 'Ничего не выбрано', 'bad');
    const r = C.pay(D, p.mat);
    if (!r.ok) return toast(r.text, 'bad');
    B.jobs.push({
      id: uid(),
      sys: 'dnd',
      kind: st.kind,
      name: p.name,
      need: p.need,
      done: 0,
      mat: p.mat,
      help: st.help,
      tool: p.tool,
      out: clone(p.out),
      qty: p.qty,
      t: Date.now(),
    });
    toast(`Начата работа: ${p.name}. Материалы куплены за ${r.text}. Нужно ${C.dayTxt(p.need / (1 + st.help))}.`);
  } else if (ds.c5day !== undefined) {
    const j = B.jobs.find(x => x.id === ds.c5day);
    if (!j) return;
    j.done = Math.min(j.need, Math.round((j.done + 1 + (j.help || 0)) * 100) / 100);
    if (j.done >= j.need) finish(S, D, j);
    else toast(`${j.name}: ${C.dayTxt(j.done)} из ${C.dayTxt(j.need)}.`);
  } else if (ds.c5del !== undefined) {
    const j = B.jobs.find(x => x.id === ds.c5del);
    if (
      !j ||
      !(await askOk(`Убрать работу «${j.name}»? Купленные материалы (${C.coinTxt(j.mat)}) не возвращаются — правил возврата в SRD нет.`))
    )
      return;
    B.jobs = B.jobs.filter(x => x !== j);
  } else return;
  ctx.save();
  ctx.rerender();
}
function onChange(t) {
  if (!ctx) return;
  const ds = t.dataset,
    B = C.box(ctx.D);
  if (ds.c5kind !== undefined) {
    st.kind = t.value;
    st.pick = '';
    st.base = '';
  } else if (ds.c5pick !== undefined) {
    st.pick = t.value;
    st.base = '';
  } else if (ds.c5spell !== undefined) st.spell = t.value;
  else if (ds.c5base !== undefined) st.base = t.value;
  else if (ds.c5help !== undefined) st.help = Math.max(0, Math.min(9, Math.floor(Number(t.value) || 0)));
  else if (ds.c5tool !== undefined) {
    B.tools = B.tools.filter(x => x !== ds.c5tool);
    if (t.checked) B.tools.push(ds.c5tool);
    ctx.save();
  } else return;
  ctx.rerender();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.c5 button');
  if (b) onClick(b);
});
document.addEventListener('change', e => e.target.closest && e.target.closest('.c5') && onChange(e.target));
document.addEventListener(
  'toggle',
  e => {
    if (ctx && e.target.dataset && e.target.dataset.c5sec) C.box(ctx.D).open = e.target.open;
  },
  true
);

const CraftDnd = {
  // из листа D&D (блок «Снаряжение»): S — система, D — данные персонажа
  html: (S, D, save, rerender) => {
    ctx = { S, D, save, rerender };
    return html(S, D);
  },
  // для проверок: правила в числах
  plan: (S, D, o) => {
    Object.assign(st, o || {});
    return plan(S, D);
  },
  toolsFor,
  TOOLS,
  SCROLL,
  RARITY,
  st,
};
reg({ CraftDnd: () => CraftDnd });
export { CraftDnd };
