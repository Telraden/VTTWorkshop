// Ремесло Pathfinder 2e по Player Core (ORC): раздел «Ремесло» в блоке «Снаряжение» листа.
// Craft (Player Core, с. 237): вещь не выше уровня персонажа, с 9 уровня — мастер Ремесла, с 17 — легенда; обычная редкость
// или формула; инструменты (Artisan's Toolkit, для алхимии — Alchemist's Lab); Alchemical Crafting, Magical Crafting,
// Snare Crafting (Player Core 2) для алхимических, магических вещей и ловушек; материалы — не меньше половины цены;
// подготовка 2 дня (1 — с формулой), потом проверка Ремесла против КС по уровню вещи (GM Core, с. 52: Level-Based DCs,
// редкость: необычная +2, редкая +5, уникальная +10). Исходы — четыре степени успеха. После успеха — доплатить остаток цены
// или работать дни: каждый день уменьшает остаток на доход по таблице Income Earned (Player Core, с. 228) по своему уровню
// (крит. успех — уровень + 1) и рангу Ремесла. Расходуемые — партией до 4 (признак consumable, Player Core, с. 454),
// немагические боеприпасы — партией по таблице (обычно 10). Формулы — Player Core, с. 294 (цены — таблица 6-13).
// VTT Workshop © Sardor Isakhodjaev
import { reg } from './reg.js';
import { HTM, Dice, esc, uid, clone, toast, askOk, rollAny } from './util.js';
import { PF2 } from './engine-pf2.js';
import { CraftD20 as C } from './craft-d20.js';

// КС по уровню (GM Core, с. 52), уровни 0–25
const DC = [14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];
const RAR = { common: 0, uncommon: 2, rare: 5, unique: 10 };
const RAR_RU = { common: 'обычная', uncommon: 'необычная', rare: 'редкая', unique: 'уникальная' };
// доход за день (Player Core, с. 228), медяки: [провал, обучен, эксперт, мастер, легенда]; строка 21 — «20 (критический успех)»
const INCOME = [
  [1, 5, 5, 5, 5],
  [2, 20, 20, 20, 20],
  [4, 30, 30, 30, 30],
  [8, 50, 50, 50, 50],
  [10, 70, 80, 80, 80],
  [20, 90, 100, 100, 100],
  [30, 150, 200, 200, 200],
  [40, 200, 250, 250, 250],
  [50, 250, 300, 300, 300],
  [60, 300, 400, 400, 400],
  [70, 400, 500, 600, 600],
  [80, 500, 600, 800, 800],
  [90, 600, 800, 1000, 1000],
  [100, 700, 1000, 1500, 1500],
  [150, 800, 1500, 2000, 2000],
  [200, 1000, 2000, 2800, 2800],
  [250, 1300, 2500, 3600, 4000],
  [300, 1500, 3000, 4500, 5500],
  [400, 2000, 4500, 7000, 9000],
  [600, 3000, 6000, 10000, 13000],
  [800, 4000, 7500, 15000, 20000],
  [0, 5000, 9000, 17500, 30000],
];
// цена формулы по уровню вещи (Player Core, с. 294, таблица 6-13), медяки
const FORMULA = [
  50, 100, 200, 300, 500, 800, 1300, 1800, 2500, 3500, 5000, 7000, 10000, 15000, 22500, 32500, 50000, 75000, 120000, 200000, 350000,
];
const DEG = ['Критический провал', 'Провал', 'Успех', 'Критический успех'];
const st = { pick: '', batch: 1, q: '' };
let ctx = null;

const L = S => S.lib || {};
const libItem = (S, id) => (L(S).equipment || []).find(e => e.id === id);
const lvlOf = e => Number(e.lvl) || 0;
const priceCp = e => C.cpOf(e.price || {});
const tr = (e, t) => (e.traits || []).includes(t);
const income = (lv, rank) => {
  const row = INCOME[Math.max(0, Math.min(21, lv))];
  return row[Math.max(0, Math.min(4, rank))];
};
// уровень персонажа и ранг Ремесла (0 — не обучен … 4 — легенда)
function who(S, D) {
  let sk = null;
  try {
    sk = (PF2.calc(S, D).skills || []).find(s => s.id === 'crafting');
  } catch (e) {
    sk = null;
  }
  return { lv: Number(D.level) || 1, rank: (sk && sk.rank) || 0, v: sk ? sk.v : 0, mods: (sk && sk.mods) || [] };
}
// черты персонажа: выбранные (D.feats) и от предыстории (по названию)
function feats(S, D) {
  const ids = new Set(Object.values(D.feats || {})),
    bg = (L(S).backgrounds || []).find(b => b.id === D.bg);
  (bg ? bg.feat || [] : []).forEach(n => {
    const f = (L(S).feats || []).find(x => x.name.toLowerCase() === String(n).toLowerCase());
    if (f) ids.add(f.id);
  });
  return ids;
}
const has = (D, id) => (D.equip || []).some(e => e.id === id && C.qty(e) > 0);
// формула: записанная в книгу формул (D.craft.formulas) или из «Basic Crafter's Book» — 0 уровень, обычные, Player Core
const formula = (S, D, e) =>
  C.box(D).formulas.includes(e.id) ||
  (has(D, 'basic-crafter-s-book') && lvlOf(e) === 0 && (e.rar || 'common') === 'common' && e.src === 'PC1');
// партия: расходуемые — до 4; немагические боеприпасы — одной партией по таблице (обычно 10)
const ammo = e => e.type === 'ammo' && !tr(e, 'magical');
const batchMax = e => (ammo(e) ? 1 : tr(e, 'consumable') ? 4 : 1);
const outQty = (e, n) => (ammo(e) ? 10 * n : n);

// требования и цифры для вещи
function plan(S, D, e, n = 1) {
  if (!e) return null;
  const W = who(S, D),
    F = feats(S, D),
    lv = lvlOf(e),
    rar = e.rar || 'common',
    hasF = formula(S, D, e),
    alch = tr(e, 'alchemical'),
    why = [];
  n = Math.max(1, Math.min(batchMax(e), Math.floor(n) || 1));
  if (W.rank < 1) why.push('Ремесло не обучено');
  if (lv > W.lv) why.push(`уровень вещи ${lv} выше уровня персонажа ${W.lv}`);
  if (lv >= 17 && W.rank < 4) why.push('вещь 17 уровня и выше — нужна легенда в Ремесле');
  else if (lv >= 9 && W.rank < 3) why.push('вещь 9 уровня и выше — нужен мастер Ремесла');
  if (rar !== 'common' && !hasF) why.push(`редкость «${RAR_RU[rar] || rar}» — нужна формула`);
  if (alch && !F.has('alchemical-crafting')) why.push('нужна черта Alchemical Crafting');
  if (tr(e, 'magical') && !F.has('magical-crafting')) why.push('нужна черта Magical Crafting');
  if (tr(e, 'snare') && !F.has('snare-crafting')) why.push('нужна черта Snare Crafting');
  const tools = alch ? ['alchemist-s-lab-expanded', 'alchemist-s-lab'] : ['artisan-s-toolkit-sterling', 'artisan-s-toolkit'],
    tool = tools.find(id => has(D, id)) || '';
  if (!tool) why.push('нужен ' + (alch ? "Alchemist's Lab" : "Artisan's Toolkit") + ' в снаряжении');
  const price = priceCp(e) * n;
  return {
    e,
    n,
    qty: outQty(e, n),
    lv,
    rar,
    dc: DC[Math.min(25, lv)] + (RAR[rar] || 0),
    price,
    mat: Math.ceil(price / 2),
    setup: hasF ? 1 : 2,
    hasF,
    tool,
    // Sterling Artisan's Toolkit и Expanded Alchemist's Lab: +1 предметный бонус к проверке
    item: /sterling|expanded/.test(tool) ? 1 : 0,
    W,
    ok: !why.length,
    why,
  };
}
const list = (S, D) => {
  const W = who(S, D),
    q = st.q.trim().toLowerCase();
  return (L(S).equipment || [])
    .filter(e => priceCp(e) > 0 && lvlOf(e) <= W.lv && (!q || e.name.toLowerCase().includes(q)))
    .sort((a, b) => lvlOf(a) - lvlOf(b) || a.name.localeCompare(b.name));
};

function html(S, D) {
  const B = C.box(D),
    W = who(S, D),
    e = libItem(S, st.pick),
    p = plan(S, D, e, st.batch),
    items = list(S, D),
    jobs = B.jobs.filter(j => j.sys === 'pf2'),
    fl = B.formulas.map(id => libItem(S, id)).filter(Boolean);
  const stage = j =>
    j.stage === 'setup'
      ? `<td class="small"><progress max="${j.setup}" value="${j.days}"></progress> подготовка ${C.dayTxt(j.days)} из ${C.dayTxt(j.setup)}</td>\
<td><button type="button" class="btn sm" data-p2day="${j.id}">${j.days >= j.setup ? 'Проверка Ремесла' : 'День подготовки'}</button><button type="button" class="x" data-p2del="${j.id}" data-tip="Бросить работу: материалы спасаются" aria-label="Бросить работу: материалы спасаются">×</button></td>`
      : `<td class="small">${DEG[j.deg]} · остаток ${C.coinTxt(j.rem)} · за день −${C.coinTxt(j.per)} · дней ${j.days - j.setup}</td>\
<td><button type="button" class="btn sm" data-p2day="${j.id}">День работы</button><button type="button" class="btn ghost sm" data-p2fin="${j.id}">Доплатить ${C.coinTxt(j.rem)}</button></td>`;
  return HTM`<details class="craft p2c" data-p2sec="1"${B.open === false ? '' : ' open'}><summary>Ремесло</summary>
    <p class="small muted">По Player Core: Ремесло ${esc(PF2.RANK[W.rank] || '')} ${PF2.sg(W.v)}, уровень ${W.lv}. Материалы — половина цены, подготовка 2 дня (1 — с формулой), потом проверка против КС по уровню вещи. После успеха — доплатить остаток или работать дни: каждый день снижает остаток на доход по таблице Income Earned.</p>
    <div class="row gap cf-opts p2-opts"><label class="f sm">Поиск<input type="search" data-p2q="1" value="${esc(st.q)}" placeholder="название" style="width:9rem"></label>\
    <label class="f sm">Вещь<select data-p2pick="1"><option value="">— выбрать (до ${W.lv} уровня) —</option>${items
      .slice(0, 600)
      .map(x =>
        C.opt(
          x.id,
          `${x.name} — ур. ${lvlOf(x)}, ${C.coinTxt(priceCp(x))}${(x.rar || 'common') !== 'common' ? ', ' + (RAR_RU[x.rar] || x.rar) : ''}`,
          st.pick === x.id
        )
      )
      .join('')}</select></label>${
      e && batchMax(e) > 1
        ? `<label class="f sm" data-tip="Расходуемые — партией до 4 за одну проверку">Партия<input type="number" min="1" max="4" step="1" data-p2n="1" value="${p.n}" style="width:4rem"></label>`
        : ''
    }</div>
    ${
      p
        ? `<p class="small p2-info"><b>${esc(e.name)}</b>${p.qty > 1 ? ' ×' + p.qty : ''}: уровень ${p.lv}, ${RAR_RU[p.rar] || p.rar}, КС ${p.dc}${p.item ? ', инструмент +1' : ''}; цена ${C.coinTxt(p.price)}, материалы ${C.coinTxt(p.mat)}; подготовка ${C.dayTxt(p.setup)}${p.hasF ? ' (есть формула)' : ''}. ${
            p.why.length ? `<span class="bad">${esc(p.why.join('; '))}.</span>` : '<span class="ok">Требования выполнены.</span>'
          }</p><div class="row gap"><button type="button" class="btn sm" data-p2start="1"${p.ok ? '' : ' disabled'}>Начать: материалы ${C.coinTxt(p.mat)}</button>${
            p.hasF
              ? ''
              : `<button type="button" class="btn ghost sm" data-p2formula="1">Купить формулу (${C.coinTxt(FORMULA[Math.min(20, p.lv)])})</button>`
          }<span class="small muted">В кошельке: ${C.coinTxt(C.purse(D))}</span></div>`
        : '<p class="small muted">Выбери вещь.</p>'
    }
    ${
      jobs.length
        ? `<table class="cf-list p2-jobs"><tbody>${jobs
            .map(
              j =>
                `<tr><td><b>${esc(j.name)}</b>${j.qty > 1 ? ' ×' + j.qty : ''}<small class="muted"> КС ${j.dc} · материалы ${C.coinTxt(j.mat)}</small></td>${stage(j)}</tr>`
            )
            .join('')}</tbody></table>`
        : ''
    }
    ${fl.length ? `<p class="small muted">Формулы: ${fl.map(x => esc(x.name)).join(', ')}.</p>` : ''}
  </details>`;
}

// степень успеха PF2e: ±10 от КС, натуральные 20 и 1 сдвигают на ступень
const degree = (total, nat, dc) => {
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (nat === 20) d = Math.min(3, d + 1);
  if (nat === 1) d = Math.max(0, d - 1);
  return d;
};
async function check(S, D, j) {
  const W = who(S, D),
    total = Number(
      await rollAny({
        kind: 'd20',
        title: `Ремесло: ${j.name}`,
        mod: W.v,
        mods: j.item ? [{ n: 'инструменты', v: j.item }] : [],
        dc: j.dc,
        system: 'pf2',
        sys: 'pf2e',
        tags: ['chk', 'skill', 'crafting'],
        noBasket: true,
      })
    ),
    r = Dice.cur && Dice.cur.res,
    nat = r && r.parts && r.parts[0] ? r.parts[0].keep.map(i => r.parts[0].r[i])[0] : 0,
    d = degree(total, nat, j.dc),
    B = C.box(D);
  let t;
  j.deg = d;
  if (d >= 2) {
    j.stage = 'work';
    j.rem = Math.max(0, j.price - j.mat);
    j.per = income(Math.min(21, W.lv + (d === 3 ? 1 : 0)), W.rank);
    t = `${DEG[d]} (${total} против КС ${j.dc}): материалы израсходованы. Остаток ${C.coinTxt(j.rem)} — доплатить или работать дни (−${C.coinTxt(j.per)} в день).`;
    if (!j.rem) {
      done(S, D, j);
      t = `${DEG[d]} (${total} против КС ${j.dc}).`;
    }
  } else {
    const back = d === 0 ? Math.floor(j.mat * 0.9) : j.mat;
    C.refund(D, back);
    B.jobs = B.jobs.filter(x => x !== j);
    t = `${DEG[d]} (${total} против КС ${j.dc}): вещь не готова. ${d === 0 ? `10% материалов испорчено, спасено ${C.coinTxt(back)}` : `Материалы спасены (${C.coinTxt(back)})`}; чтобы попробовать снова — начать заново.`;
  }
  toast(t, d >= 2 ? '' : 'bad');
  C.say('Ремесло', `${j.name}: ${t}`);
  return d;
}
function done(S, D, j) {
  const o = C.give(D, { ...j.out, worn: false }, j.qty);
  C.box(D).jobs = C.box(D).jobs.filter(x => x !== j);
  const t = `Готово: ${j.name}${j.qty > 1 ? ' ×' + j.qty : ''} — в снаряжении${C.qty(o) > j.qty ? ` (теперь ${C.qty(o)})` : ''}.`;
  toast(t);
  C.say('Ремесло', t);
}

async function onClick(b) {
  if (!ctx) return;
  const { S, D } = ctx,
    B = C.box(D),
    ds = b.dataset;
  if (ds.p2start !== undefined) {
    const p = plan(S, D, libItem(S, st.pick), st.batch);
    if (!p || !p.ok) return toast(p ? p.why.join('; ') : 'Ничего не выбрано', 'bad');
    const r = C.pay(D, p.mat);
    if (!r.ok) return toast(r.text, 'bad');
    const o = clone(p.e);
    delete o.desc;
    B.jobs.push({
      id: uid(),
      sys: 'pf2',
      ref: p.e.id,
      name: p.e.name,
      qty: p.qty,
      price: p.price,
      mat: p.mat,
      dc: p.dc,
      item: p.item,
      setup: p.setup,
      days: 0,
      stage: 'setup',
      out: o,
      t: Date.now(),
    });
    toast(`Начата работа: ${p.e.name}. Материалы куплены за ${r.text}. Подготовка — ${C.dayTxt(p.setup)}, потом проверка (КС ${p.dc}).`);
  } else if (ds.p2formula !== undefined) {
    const e = libItem(S, st.pick);
    if (!e) return;
    const cost = FORMULA[Math.min(20, lvlOf(e))],
      r = C.pay(D, cost);
    if (!r.ok) return toast(r.text, 'bad');
    B.formulas.push(e.id);
    toast(`Формула «${e.name}» записана в книгу формул: ${r.text}.`);
  } else if (ds.p2day !== undefined) {
    const j = B.jobs.find(x => x.id === ds.p2day);
    if (!j) return;
    if (j.stage === 'setup') {
      if (j.days < j.setup) {
        j.days++;
        toast(`${j.name}: подготовка ${C.dayTxt(j.days)} из ${C.dayTxt(j.setup)}.`);
      } else await check(S, D, j);
    } else {
      j.days++;
      j.rem = Math.max(0, j.rem - j.per);
      if (!j.rem) done(S, D, j);
      else toast(`${j.name}: остаток ${C.coinTxt(j.rem)}.`);
    }
  } else if (ds.p2fin !== undefined) {
    const j = B.jobs.find(x => x.id === ds.p2fin);
    if (!j) return;
    const r = C.pay(D, j.rem);
    if (!r.ok) return toast(r.text, 'bad');
    j.rem = 0;
    done(S, D, j);
  } else if (ds.p2del !== undefined) {
    const j = B.jobs.find(x => x.id === ds.p2del);
    if (
      !j ||
      !(await askOk(`Убрать работу «${j.name}»? Проверки еще не было — материалы спасаются (${C.coinTxt(j.mat)} вернутся в кошелек).`))
    )
      return;
    C.refund(D, j.mat);
    B.jobs = B.jobs.filter(x => x !== j);
  } else return;
  ctx.save();
  ctx.rerender();
}
function onChange(t, live) {
  if (!ctx) return;
  const ds = t.dataset;
  if (ds.p2q !== undefined) {
    if (!live) return;
    st.q = t.value;
  } else if (ds.p2pick !== undefined) {
    st.pick = t.value;
    st.batch = 1;
  } else if (ds.p2n !== undefined) st.batch = Math.max(1, Math.min(4, Math.floor(Number(t.value) || 1)));
  else return;
  ctx.rerender();
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.p2c button');
  if (b) onClick(b);
});
document.addEventListener('change', e => e.target.closest && e.target.closest('.p2c') && onChange(e.target, true));
document.addEventListener(
  'toggle',
  e => {
    if (ctx && e.target.dataset && e.target.dataset.p2sec) C.box(ctx.D).open = e.target.open;
  },
  true
);

const CraftPf2 = {
  html: (S, D, save, rerender) => {
    ctx = { S, D, save, rerender };
    return html(S, D);
  },
  plan: (S, D, id, n) => plan(S, D, libItem(S, id), n),
  degree,
  income,
  DC,
  INCOME,
  FORMULA,
  st,
};
reg({ CraftPf2: () => CraftPf2 });
export { CraftPf2 };
