// Ремесло АвПП (путеводитель, раздел 10): профессии персонажа, рецепты и изготовление вещей.
// Экран — книга профессий (prof-win.js, клавиша K); раздела «Ремесло» в листе нет (замечание автора 15.12.2026).
// Рецепты — из avpp.json → crafts (у вещей сеттинга main: 1; прежде — из описаний «Профессия: …, ступень …. Ингредиенты: …») или свои на любой предмет.
import { G$, reg } from './reg.js';
import { askForm, uid, toast, clone, rollAny, crit3, cfail3, ok3 } from './util.js';

const TIERS = [
  ['Ученик', 1],
  ['Подмастерье', 4],
  ['Умелец', 8],
  ['Искусник', 12],
  // ступень Мастер пока недоступна (путеводитель 9.2): 16 очков и больше — все еще Искусник, рецепты Мастера не делаются
  ['Мастер', 16, 'off'],
];
const tierOff = i => !!(TIERS[i] && TIERS[i][2] === 'off');
const tierOf = pts => {
  let t = -1;
  TIERS.forEach(([, p], i) => Number(pts) >= p && !tierOff(i) && (t = i));
  return t;
};
const tierName = i => (i >= 0 ? TIERS[i][0] + (tierOff(i) ? ' (пока недоступна)' : '') : 'без ступени');
const tierIdx = n => TIERS.findIndex(([x]) => x.toLowerCase() === String(n || '').toLowerCase());
// второстепенные профессии — обычные навыки GURPS
const SECOND = { Кулинария: 'Cooking', 'Первая помощь': 'First Aid', 'Рыбная ловля': 'Fishing', Яды: 'Poisons' };
// в описании предмета профессия может быть названа иначе: распыление — часть Наложения чар
const PROF_ALIAS = { Распыление: 'Наложение чар' };
// сбор сырья и распыление: предметы с такой профессией в описании получают добычей, а не по рецепту
const GATHER = new Set(['Горное дело', 'Травничество', 'Снятие шкур', 'Распыление']);
// качество (серое … фиолетовое) бывает только у оружия, доспехов и щитов: у зелий, ингредиентов и расходников его нет
const gradable = it => !!it && ((it.weapons || []).length > 0 || it.kind === 'armor' || it.kind === 'shield');
const QUAL = [
  ['', 'Белое', 0],
  ['green', 'Зеленое', -2],
  ['blue', 'Синее', -4],
  ['purple', 'Фиолетовое', -6],
];
const TOOLS = [
  ['auto', 'По набору в инвентаре', 0],
  ['none', 'Без инструментов', -5],
  ['makeshift', 'Подручные', -2],
  ['basic', 'Обычные', 0],
  ['good', 'Хорошие', 1],
  ['fine', 'Отличные', 2],
];
const st = { q: '', tools: 'auto', buy: false, pct: 0, add: '', addm: '' };
// покупные материалы: половина цены вещи (11.3) с наценкой или скидкой торговца в процентах (st.pct: +20 — дороже, −15 — дешевле);
// одна формула для строки рецепта, окна профессий и списания денег
const pctOf = () => Math.max(-100, Math.min(1000, Number(st.pct) || 0));
// оплата целыми медяками (округление вверх): та же сумма в строке рецепта, в окне профессий и при списании
const buyOf = s => Math.ceil(Math.max(0, (s / 2) * (1 + pctOf() / 100)) * 100 - 1e-6) / 100;
// денег не хватает на покупные материалы: { need, have } или null (в долг не делаем)
const moneyLack = (D, s) => {
  const need = buyOf(s),
    have = Number(D && D.money) || 0;
  return have + 1e-9 < need ? { need, have } : null;
};
const lackTxt = L => `Не хватает денег: нужно ${coinTxt(L.need)}, есть ${coinTxt(L.have)}`;
const pctTxt = () => (pctOf() ? ` (${pctOf() > 0 ? 'наценка +' : 'скидка −'}${Math.abs(pctOf())}%)` : '');
// поле процента рядом с «Материалы покупаю» (лист и окно профессий; data-атрибут у каждого свой)
const pctHtml = attr =>
  `<label class="f sm cf-pct"><span>Наценка, %</span><input type="number" ${attr}="1" step="5" min="-100" max="1000" value="${pctOf()}"></label>`;
let ctx = null;

// профессии сеттинга (и второстепенные), которые есть у персонажа
// значки профессий из пакета v1.22b: русское имя -> файл в systems/avpp/art/crafts
const PROF_ART = {
  Травничество: 'herbalism',
  'Горное дело': 'mining',
  'Снятие шкур': 'skinning',
  Алхимия: 'alchemy',
  'Кузнечное дело': 'blacksmithing',
  Кожевничество: 'leatherworking',
  'Портняжное дело': 'tailoring',
  'Инженерное дело': 'engineering',
  'Наложение чар': 'enchanting',
  'Ювелирное дело': 'jewelcrafting',
  Кулинария: 'cooking',
  'Первая помощь': 'first-aid',
  'Рыбная ловля': 'fishing',
  Знахарь: 'herb-lore',
  Тауматология: 'thaumatology',
  'Торговое дело': 'trade',
  'Верховая езда': 'riding',
  Яды: 'poisons',
  Взлом: 'lockpicking',
};
const profIco = ru =>
  PROF_ART[ru] ? `<img class="g-ic g-art" src="systems/avpp/art/crafts/${PROF_ART[ru]}.webp" alt="" loading="lazy">` : '';
function profsOf(S, D) {
  const X = (S.lib || {}).setting || {},
    P = new Map((X.profs || []).map(p => [p.en, p.name]));
  Object.entries(SECOND).forEach(([ru, en]) => P.set(en, ru));
  const out = [];
  for (const k of D.skills || []) {
    const en = k.en || k.name,
      ru = P.get(en) || ([...P.values()].includes(k.name) ? k.name : '');
    if (!ru) continue;
    let lvl = 0;
    try {
      lvl = G$.GURPS4.skillLevel(D, k).lvl || 0;
    } catch (e) {
      lvl = 0;
    }
    out.push({ ru, en, pts: Number(k.points) || 0, tier: tierOf(k.points), lvl });
  }
  return out;
}
// рецепты из описаний предметов сеттинга
function catalog(S) {
  if (S._craftCat) return S._craftCat;
  const L = [];
  const crafts = ((S.lib || {}).setting || {}).crafts || [];
  // рецепты вещей сеттинга лежат в crafts записями с main: 1 (перенесены из описаний, tools/avpp-craft-move.js, 11.12.2026);
  // разбор описания ниже — запасной путь для вещи без таких записей (новая вещь, рецепт пока записан текстом)
  const mainOf = new Set(crafts.filter(c => c.main).map(c => c.item));
  const eqIds = new Set(((S.lib || {}).equipment || []).map(x => x.id));
  for (const c of crafts)
    if (c.main && eqIds.has(c.item))
      L.push({
        item: c.item,
        name: c.name,
        ...(c.vname ? { vname: c.vname } : {}),
        ...(c.key ? { key: c.key } : {}),
        out: Number(c.out) || 1,
        prof: c.prof,
        tier: c.tier || 0,
        ings: (c.ings || []).map(([n, q]) => [n, Number(q) || 1]),
      });
  for (const it of (S.lib || {}).equipment || []) {
    if (mainOf.has(it.id)) continue;
    // «Профессия: Алхимия, ступень Умелец», «Профессия: Яды» (ступени нет — Ученик), «Профессия: Инженерное дело (гоблинская ветка)»
    const m = /Профессия:\s*([^,.(]+?)\s*(?:\([^)]*\))?\s*(?:,\s*ступень\s*([А-Яа-яё]+))?\s*(?:[.,]|$)/.exec(it.notes || '');
    if (!m) continue;
    const ing = /Ингредиенты:\s*(.+?)\.?$/.exec(it.notes || '');
    // руду, травы и шкуры добывают, пыль и осколки дает распыление: это не рецепты изготовления (а плавка слитка из руды — рецепт)
    if (GATHER.has(m[1].trim()) && !ing) continue;
    // ни ступени, ни ингредиентов — покупной материал профессии (плавень, соль, специи, приклад, как у торговцев в WoW)
    if (!ing && !m[2]) continue;
    // варианты по материалу («льняная: …; шерстяная: …») — отдельные рецепты одной вещи, каждый учится отдельно;
    // первый вариант — с ключом самой вещи (так он записан у прежних персонажей), имя — своя часть «Льняная сумка / Шерстяная сумка»
    const parts = ing ? ing[1].split(/\.\s/)[0].split(';') : [''],
      names = it.name.split(' / ');
    // «Выход: 8 шт.» — сколько штук дает один раз (винты, патроны, кольца из одного слитка)
    const out = /Выход:\s*(\d+)/.exec(it.notes || '');
    parts.forEach((part, i) => {
      const v = parts.length > 1 ? /^\s*([^:]{1,20}):/.exec(part) : null;
      L.push({
        item: it.id,
        name: v && names.length === parts.length ? names[i].trim() : it.name,
        ...(v ? { vname: v[1].trim() } : {}),
        ...(v && i ? { key: it.id + '|v' + i } : {}),
        out: out ? Number(out[1]) : 1,
        prof: PROF_ALIAS[m[1].trim()] || m[1].trim(),
        tier: Math.max(0, tierIdx(m[2])),
        ings: part
          .replace(/^[^:]{1,20}:\s*/, '')
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
          .map(s => {
            const q = /\((\d+)\)\s*$/.exec(s);
            return [s.replace(/\s*\(\d+\)\s*$/, ''), q ? Number(q[1]) : 1];
          }),
      });
    });
  }
  // рецепты на имеющийся предмет из другого металла (setting.crafts: клеймор из меди, кольчужная рубаха из стали)
  // и второй рецепт той же вещи (vname: золотой слиток превращением у алхимика, а не плавкой)
  for (const c of crafts) {
    if (c.main || !eqIds.has(c.item)) continue;
    L.push({
      item: c.item,
      mat: c.vname ? '' : c.mat || '',
      key: c.item + '|' + (c.vname ? 'v:' + c.vname : c.mat || ''),
      ...(c.vname ? { vname: c.vname } : {}),
      name: c.name,
      prof: c.prof,
      tier: c.tier || 0,
      out: Number(c.out) || 1,
      ings: (c.ings || []).map(([n, q]) => [n, Number(q) || 1]),
    });
  }
  return (S._craftCat = L);
}
// ключ рецепта: предмет, а у рецептов с металлом — предмет и металл
const outOf = r => Math.max(1, Number(r && r.out) || 1);
const rkey = r => r.key || (r.mat ? r.item + '|' + r.mat : r.item);
// название металла рецепта (rules.grades.materials; пустой id — железо, обычный металл вещей)
const matName = (S, m) => ((grades(S).materials || []).find(x => (x.id || '') === (m || '')) || {}).name || '';
// подпись варианта рецепта: материал из описания вещи («льняная») или металл
const mlabel = (S, r) => (r.vname ? r.vname[0].toUpperCase() + r.vname.slice(1) : matName(S, r.mat));
// рецепт персонажа со свежими данными каталога: у сохраненных рецептов в D.recipes лежит снимок названий ингредиентов,
// а названия предметов менялись; предмет находится по id, поэтому название, профессия, ступень и ингредиенты берутся из каталога
const fresh = (S, r) => {
  if (!r || r.own) return r;
  const c = catalog(S).find(x => rkey(x) === rkey(r));
  return c ? { ...r, name: c.name, prof: c.prof, tier: c.tier, ings: c.ings, mat: c.mat, key: c.key, vname: c.vname, out: c.out } : r;
};
const libItem = (S, r) => ((S.lib || {}).equipment || []).find(x => x.id === r.item || x.name === r.name);
const price = (S, it) => {
  const n = Number(String((it && it.value) ?? '').replace(/[^\d.]/g, '')) || 0;
  return it && it.cur ? n : n * ((((S.lib || {}).setting || {}).rules || {}).money || { perDollar: 1 }).perDollar;
};
// множитель цены металла рецепта (rules.grades.materials)
const grades = S => (((S.lib || {}).setting || {}).rules || {}).grades || {};
const matMult = (S, m) => {
  if (!m) return 1;
  return Number(((grades(S).materials || []).find(x => x.id === m) || {}).mult) || 1;
};
// множитель цены качества (rules.grades.quality): у вещей без качества — 1
const qMult = (S, it, q) => (q && gradable(it) ? Number(((grades(S).quality || []).find(x => x.id === q) || {}).mult) || 1 : 1);
// цена вещи по рецепту (путеводитель 11.2): цена белого × множитель материала × множитель качества; от нее — материалы и время (11.3)
const costOf = (S, r, it, q) => price(S, it) * matMult(S, r.mat) * qMult(S, it, q) * outOf(r);
// качество на ступень хуже (11.6): у белого — серое, если оно есть в таблице и у вещи бывает качество; иначе null — хуже некуда
const worse = (S, it, q) => {
  if (q) {
    const i = QUAL.findIndex(x => x[0] === q);
    return i > 0 ? QUAL[i - 1][0] : null;
  }
  return gradable(it) && !it.fixQ && (grades(S).quality || []).some(x => x.id === 'gray') ? 'gray' : null;
};
const qName = (S, q) => (((grades(S).quality || []).find(x => x.id === q) || {}).name || 'Белое').toLowerCase();
const qty = e => Number(e.qty ?? e.quantity ?? 1) || 1;
const have = (D, n) => (D.equip || []).filter(e => String(e.name || '').toLowerCase() === n.toLowerCase()).reduce((s, e) => s + qty(e), 0);
// инструменты профессии (профессия в данных сеттинга: tools — названия предметов): есть любой — берется выбранное качество,
// нет — без инструментов −5 или подручные −2 (АвПП 11.3, B345)
const toolsOf = (S, en) => ((((S.lib || {}).setting || {}).profs || []).find(p => p.en === en) || {}).tools || [];
// качество набора (Basic Set, с. 345: хорошие +1, отличные +2; в АвПП это зеленое и синее; фиолетовое — как отличное, выше предела книги нет)
const GRADE_TOOL = { green: 'good', blue: 'fine', purple: 'fine' };
const toolGradeKey = (D, L) => {
  const rank = ['basic', 'good', 'fine'];
  let best = 'basic';
  for (const e of D.equip || [])
    if (L.some(n => String(e.name || '').toLowerCase() === n.toLowerCase()) && qty(e) > 0) {
      const k = GRADE_TOOL[(e.grade || {}).q] || 'basic';
      if (rank.indexOf(k) > rank.indexOf(best)) best = k;
    }
  return best;
};
function toolKey(S, D, en, made) {
  const L = toolsOf(S, en);
  // сам инструмент профессии (рунический жезл) делают без него: в WoW первый жезл жезла не требует
  if (!L.length || L.includes(made)) return st.tools === 'auto' ? 'basic' : st.tools;
  if (L.some(n => have(D, n) > 0)) return st.tools === 'auto' ? toolGradeKey(D, L) : st.tools;
  return st.tools === 'makeshift' ? 'makeshift' : 'none';
}
// цена материалов рецепта по библиотеке; без списка ингредиентов — половина цены вещи
const matsOf = (S, r, s) => {
  if (!r || !r.ings || !r.ings.length) return s / 2;
  const L = (S.lib || {}).equipment || [];
  return r.ings.reduce(
    (a, [n, q]) =>
      a +
      price(
        S,
        L.find(x => x.name === n)
      ) *
        q,
    0
  );
};
// время работы: день (8 часов) за каждый 1с работы — цена вещи без материалов, не меньше десятой части цены
// (сложные вещи с большой долей работы делаются дольше, серебряные и золотые — быстро); не меньше часа
const timeTxt = (s, m = s / 2) => {
  const w = Math.max(s - m, s / 10);
  const h = Math.max(1, Math.ceil(w * 8));
  return h < 8 ? `${h} ч` : `${String(Math.round((h / 8) * 10) / 10).replace('.', ',')} дн`;
};

// цена в монетах: 1з = 100с, 1с = 100м (как в листе)
const coinTxt = v => {
  const G = G$.GURPS4;
  return G && G.coins ? G.coins(v) : Math.round(v * 100) / 100 + 'с';
};

// часть комплекта по рецепту комплекта (решение автора 15.12.2026: рецепт дает весь комплект, в нем же — кнопка изготовления части).
// Ингредиенты части — доля ингредиентов комплекта по весу части (округление вверх, не меньше 1); цена вещи и время — по цене части;
// ступень рецепта и бросок — как у комплекта. У пары (рукавицы, обувь) — еще правая или левая сторона отдельно.
// [{ id (id части в библиотеке), side ('' | 'r' | 'l'), it (вещь), share (доля веса), ings }]
const kg = it =>
  Number(
    String((it && it.weight) ?? '')
      .replace(',', '.')
      .replace(/[^\d.]/g, '')
  ) || 0;
function partsPlan(S, r) {
  const set = r && libItem(S, r),
    P = G$.GURPS4 && G$.GURPS4.Parts,
    L = (S.lib || {}).equipment || [];
  if (!set || !Array.isArray(set.set) || !set.set.length || !P) return [];
  const W = kg(set),
    out = [];
  for (const id of set.set) {
    const pit = L.find(x => x.id === id);
    if (!pit) continue;
    const vars = [[pit, '']];
    if (P.isPair(pit)) vars.push([P.sideOf(pit, 'r'), 'r'], [P.sideOf(pit, 'l'), 'l']);
    for (const [it, side] of vars) {
      const share = W ? kg(it) / W : 1 / set.set.length;
      out.push({ id, side, it, share, ings: (r.ings || []).map(([n, q]) => [n, Math.max(1, Math.ceil(q * share - 1e-9))]) });
    }
  }
  return out;
}
// изготовление: бросок профессии с поправками; итог по таблице «Итоги бросков» (10.6).
// opt.part, opt.side — часть комплекта (partsPlan)
async function make(S, D, i, opt = {}) {
  let r = fresh(S, (D.recipes || [])[i]),
    it = r && libItem(S, r);
  const P = r && profsOf(S, D).find(x => x.ru === r.prof);
  if (!r || !P || !it) return toast('Нет профессии или предмета', 'bad');
  if (opt.part) {
    const pl = partsPlan(S, r).find(x => x.id === opt.part && x.side === (opt.side || ''));
    if (!pl) return toast('Нет такой части комплекта', 'bad');
    r = { ...r, name: pl.it.name, ings: pl.ings, out: 1 };
    it = pl.it;
  }
  const ings = r.ings && r.ings.length ? r.ings : null;
  if (ings && !st.buy) {
    const miss = ings.filter(([n, q]) => have(D, n) < q);
    if (miss.length) return toast('Не хватает: ' + miss.map(([n, q]) => `${n} ${have(D, n)}/${q}`).join(', '), 'bad');
  }
  // у вещей без качества (зелья, ингредиенты, расходники) выбор качества не действует: ни поправки к броску, ни повышения цены
  const up = gradable(it),
    qi = up
      ? Math.max(
          0,
          QUAL.findIndex(x => x[0] === st.q)
        )
      : 0,
    // цена с качеством: материалы, время и цена готовой вещи (11.2–11.3)
    s = costOf(S, r, it, QUAL[qi][0]);
  // покупные материалы («Материалы покупаю» или рецепт без ингредиентов): без денег не делаем
  const lack = (!ings || st.buy) && moneyLack(D, s);
  if (lack) return toast(lackTxt(lack), 'bad');
  const tk = toolKey(S, D, P.en, it.name),
    tm = TOOLS.find(x => x[0] === tk)[2],
    qm = QUAL[qi][2],
    eff = P.lvl + tm + qm,
    // итог броска GURPS приходит строкой «выпало/цель»
    raw = parseInt(
      await rollAny({
        kind: 'gurps',
        target: P.lvl,
        title: `${r.prof}: ${r.name}`,
        mods: [
          { n: ['none', 'makeshift'].includes(tk) && tk !== st.tools ? 'нет инструментов профессии' : 'инструменты', v: tm },
          { n: 'качество', v: qm },
        ],
        noBasket: true,
      }),
      10
    );
  const cs = crit3(raw, eff),
    cf = cfail3(raw, eff),
    ok = ok3(raw, eff);
  // материалы: свои из инвентаря или покупка за половину цены
  const spend = part => {
    if (ings && !st.buy)
      for (const [n, q] of ings) {
        let left = Math.ceil(q * part);
        for (const e of D.equip.filter(x => String(x.name || '').toLowerCase() === n.toLowerCase())) {
          if (!left) break;
          const t = Math.min(left, qty(e));
          left -= t;
          if (qty(e) - t <= 0) D.equip.splice(D.equip.indexOf(e), 1);
          else if (e.qty != null) e.qty = qty(e) - t;
          else e.quantity = qty(e) - t;
        }
      }
    // покупные материалы оплачиваются целыми медяками (округление вверх)
    else D.money = Math.max(0, Math.round(((Number(D.money) || 0) - Math.ceil(buyOf(s) * part * 100 - 1e-6) / 100) * 100) / 100);
  };
  // q2 — id качества готовой вещи ('' — белое), null — вещи нет
  let q2 = QUAL[qi][0],
    txt;
  if (cf) {
    spend(1);
    txt = 'Критический провал: материалы потеряны.';
    q2 = null;
  } else if (!ok) {
    // провал (11.6): вещь на ступень хуже (белое → серое); если хуже некуда — пропадает половина материалов
    const w = up ? worse(S, it, q2) : null;
    if (w == null) {
      spend(0.5);
      txt = 'Провал: хуже некуда, пропала половина материалов.';
      q2 = null;
    } else {
      spend(1);
      q2 = w;
      txt = `Провал: вещь на ступень хуже — ${qName(S, q2)}.`;
    }
  } else {
    spend(1);
    if (cs && up) q2 = QUAL[Math.min(QUAL.length - 1, qi + 1)][0];
    txt =
      cs && up
        ? `Критический успех: вещь на ступень лучше — ${qName(S, q2)}.`
        : cs
          ? 'Критический успех: вещь готова.'
          : 'Успех: вещь готова.';
  }
  if (q2 != null) {
    const G = G$.GURPS4,
      // металл рецепта (медный клеймор) и качество — через Grade.make, как в лавке
      made = G && G.Grade && ((up && q2) || r.mat) ? G.Grade.make(S, it, up ? q2 : '', r.mat || '') : clone(it),
      o = clone(made);
    delete o.src;
    // такая же вещь без качества и металла уже лежит в снаряжении (не в контейнере другого персонажа) — в ту же стопку
    const plain = e => !e.grade || (!e.grade.q && !e.grade.m),
      same = !(up && q2) && !r.mat && (D.equip || []).find(e => e.name === o.name && plain(e) && !e.stored);
    if (same) {
      if (same.qty != null || same.quantity == null) same.qty = qty(same) + outOf(r);
      else same.quantity = qty(same) + outOf(r);
    } else {
      o.id = uid();
      o.qty = outOf(r);
      D.equip.push(o);
    }
    txt += ` В снаряжение: ${o.name}${outOf(r) > 1 ? ' ×' + outOf(r) : ''}${same ? ' (теперь ' + qty(same) + ')' : ''}.`;
  }
  toast(txt + ` Время: ${timeTxt(s, matsOf(S, r, s))}.`, ok ? '' : 'bad');
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Ремесло', text: `${r.name}: ${txt}` });
}

// свой рецепт: поля — в окне (решение автора 14.12.2026); prof — профессия по умолчанию (книга профессий, prof-win.js).
// Вернуть номер нового рецепта в D.recipes или -1
async function addOwn(S, D, prof = '') {
  const L = ((S.lib || {}).equipment || []).filter(x => x.src === 'S'),
    P = profsOf(S, D);
  if (!L.length || !P.length) return -1;
  const v = await askForm(
      'Свой рецепт',
      [
        { k: 'item', label: 'Вещь', type: 'select', value: L[0] && L[0].id, opts: L.map(x => [x.id, x.name]) },
        {
          k: 'prof',
          label: 'Профессия',
          type: 'select',
          value: P.some(p => p.ru === prof) ? prof : P[0].ru,
          opts: P.map(p => [p.ru, p.ru]),
        },
        { k: 'tier', label: 'Ступень рецепта', type: 'select', value: 0, opts: TIERS.slice(0, 4).map(([n], i) => [i, n]) },
      ],
      { intro: 'Материалы для своего рецепта стоят половину цены вещи.' }
    ),
    it = v && L.find(x => x.id === v.item);
  if (!it) return -1;
  D.recipes = [
    ...(D.recipes || []),
    { id: uid(), item: it.id, name: it.name, prof: v.prof, tier: Number(v.tier) || 0, ings: [], own: true },
  ];
  return D.recipes.length - 1;
}
// стартовые рецепты (setting.startRecipes: профессия → названия): выдаются один раз, когда у персонажа появляется профессия,
// как у учителя профессии в WoW; D.recStart — профессии, за которые уже выданы (убранный рецепт не возвращается)
function starters(S, D) {
  const X = (S.lib || {}).setting || {},
    SR = X.startRecipes;
  if (!SR) return false;
  const given = new Set(D.recStart || []),
    cat = catalog(S);
  let ch = false;
  for (const p of profsOf(S, D)) {
    if (given.has(p.ru) || !SR[p.ru]) continue;
    for (const n of SR[p.ru]) {
      const r = cat.find(x => x.name === n);
      if (r && !(D.recipes || []).some(x => rkey(x) === rkey(r))) D.recipes = [...(D.recipes || []), { id: uid(), ...clone(r) }];
    }
    given.add(p.ru);
    ch = true;
  }
  if (ch) D.recStart = [...given];
  return ch;
}
const Craft = {
  starters,
  profsOf,
  catalog,
  TIERS,
  costOf,
  tierOf,
  // окно профессий (prof-win.js): те же расчеты и то же изготовление, что и в разделе листа
  ctx: () => ctx,
  bind: (S, c, save, rerender) => {
    ctx = { S, D: c.data, c, save, rerender };
    // стартовые рецепты — и когда лист открыт не на «Снаряжении»
    if (starters(S, c.data) && save) setTimeout(() => save(), 0);
    if (G$.ProfWin) setTimeout(() => G$.ProfWin.refresh(), 0);
  },
  st,
  QUAL,
  TOOLS,
  GATHER,
  tierName,
  tierOff,
  fresh,
  rkey,
  outOf,
  mlabel,
  libItem,
  gradable,
  matsOf,
  timeTxt,
  coinTxt,
  have,
  toolsOf,
  toolKey,
  profIco,
  make,
  partsPlan,
  addOwn,
  buyOf,
  moneyLack,
  lackTxt,
  pctTxt,
  pctHtml,
};
reg({ Craft: () => Craft });
export { Craft };
