// Ремесло АвПП (путеводитель, раздел 10): профессии персонажа, рецепты и изготовление вещей.
// Раздел появляется в блоке «Снаряжение» листа GURPS, только когда у персонажа есть профессия.
// Рецепты — из avpp.json → crafts (у вещей сеттинга main: 1; прежде — из описаний «Профессия: …, ступень …. Ингредиенты: …») или свои на любой предмет.
import { G$, reg } from './reg.js';
import { HTM, esc, uid, toast, clone, rollAny, crit3, cfail3, ok3 } from './util.js';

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
  `<label class="f sm cf-pct" title="Плюс — наценка, минус — скидка. Меняет цену покупных материалов"><span>Наценка, %</span><input type="number" ${attr}="1" step="5" min="-100" max="1000" value="${pctOf()}"></label>`;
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
// рецепты к изучению по предметам: у вещи из металла один пункт и выбор металла, но каждый металл учится отдельным рецептом
function learnGroups(S, cat) {
  const G = new Map();
  for (const r of cat) {
    const k = r.key !== undefined || r.vname ? 'm:' + r.item : 'r:' + rkey(r);
    if (!G.has(k)) G.set(k, { k, item: r.item, L: [] });
    G.get(k).L.push(r);
  }
  return [...G.values()].map(g => {
    const it = ((S.lib || {}).equipment || []).find(x => x.id === g.item),
      metal = g.L.some(x => x.key !== undefined || x.vname);
    g.L.sort((a, b) => a.tier - b.tier || matMult(S, a.mat) - matMult(S, b.mat));
    g.metal = metal;
    g.vars = g.L.some(x => x.vname);
    g.name = metal ? (it && it.name) || g.L[0].name : g.L[0].name;
    return g;
  });
}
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

function html(S, D, c) {
  const X = (S.lib || {}).setting;
  if (!X || !X.profs) return '';
  const P = profsOf(S, D);
  if (!P.length) return '';
  const R = (D.recipes || []).map(r => fresh(S, r)),
    cat = catalog(S).filter(r => P.some(p => p.ru === r.prof) && !R.some(x => rkey(x) === rkey(r))),
    mine = new Set(P.map(p => p.ru));
  const row = (r, i) => {
    const p = P.find(x => x.ru === r.prof),
      it = libItem(S, r),
      s = costOf(S, r, it, st.q),
      ok = p && p.tier >= r.tier && !tierOff(r.tier),
      ings = r.ings && r.ings.length ? r.ings : null,
      need = ings
        ? ings
            .map(([n, q]) => {
              const h = have(D, n);
              return `<span class="${h >= q ? 'ok' : 'bad'}">${esc(n)} ${h}/${q}</span>`;
            })
            .join(', ') + (st.buy ? ` <span>— купить на ${coinTxt(buyOf(s))}${pctTxt()}</span>` : '')
        : `<span>материалы на ${coinTxt(buyOf(s))}${pctTxt()}</span>`;
    return HTM`<tr><td><b>${esc(r.name)}${outOf(r) > 1 ? ' ×' + outOf(r) : ''}</b><small class="muted"> ${esc(r.prof)} · ${tierName(r.tier)}${r.key !== undefined || r.vname ? ' · ' + esc(mlabel(S, r).toLowerCase()) : ''}</small></td><td class="small">${need}</td><td class="small">${timeTxt(s, matsOf(S, r, s))}</td><td><button type="button" class="btn sm" data-cfmake="${i}"${ok ? '' : ` disabled title="${tierOff(r.tier) ? 'Ступень Мастер пока недоступна' : 'Ступень профессии ниже ступени рецепта'}"`}>Сделать</button><button type="button" class="x" data-cfdel="${i}" title="Убрать рецепт">×</button></td></tr>`;
  };
  const items = ((S.lib || {}).equipment || []).filter(x => x.src === 'S');
  return HTM`<details class="craft"${D.craftOpen === false ? '' : ' open'} data-cfsec="1"><summary>Ремесло <button type="button" class="btn ghost sm cf-win" data-qol="profs" title="Окно профессий: рецепты по группам, поиск, фильтры и изготовление">${profIco(P[0].ru)}Окно профессий</button></summary>
    <p class="small muted">Вещь делают по рецепту. Нужны ступень профессии не ниже ступени рецепта, инструменты и материалы.</p>
    <p class="small ${P.some(p => toolsOf(S, p.en).length && !toolsOf(S, p.en).some(n => have(D, n) > 0)) ? 'bad' : 'muted'}">${P.filter(
      p => toolsOf(S, p.en).length
    )
      .map(
        p =>
          `${esc(p.ru)}: ${toolsOf(S, p.en).some(n => have(D, n) > 0) ? 'инструменты есть' + (st.tools === 'auto' && toolGradeKey(D, toolsOf(S, p.en)) !== 'basic' ? ' (' + (toolGradeKey(D, toolsOf(S, p.en)) === 'good' ? 'хорошие +1' : 'отличные +2') + ')' : '') : 'нет (' + esc(toolsOf(S, p.en).join(' или ')) + ') — −5'}`
      )
      .join('; ')}</p>
    <div class="cf-profs">${P.map(p => `<span class="cf-p">${profIco(p.ru)}<b>${esc(p.ru)}</b> ${tierName(p.tier)} · ${p.lvl}</span>`).join('')}</div>
    <div class="row gap cf-opts"><label class="f sm" title="Качество есть только у оружия, доспехов и щитов; у зелий и материалов оно не выбирается">Качество<select data-cfq="1">${QUAL.map(
      ([k, n, m]) => `<option value="${k}"${st.q === k ? ' selected' : ''}>${n}${m ? ' (' + m + ')' : ''}</option>`
    ).join('')}</select></label><label class="f sm">Инструменты<select data-cft="1">${TOOLS.map(
      ([k, n, m]) => `<option value="${k}"${st.tools === k ? ' selected' : ''}>${n}${m ? ' (' + (m > 0 ? '+' : '') + m + ')' : ''}</option>`
    ).join(
      ''
    )}</select></label><label class="chk small"><input type="checkbox" data-cfbuy="1"${st.buy ? ' checked' : ''}><span>Материалы покупаю</span></label>${pctHtml('data-cfpct')}</div>
    ${R.length ? `<table class="cf-list"><tbody>${R.map(row).join('')}</tbody></table>` : '<p class="small muted">Рецептов пока нет.</p>'}
    <div class="row gap cf-add">${addHtml(S, cat)}</div>
    <details class="cf-own"><summary>Свой рецепт</summary><div class="row gap">
      <select data-cfoi="1">${items.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>
      <select data-cfop="1">${[...mine].map(n => `<option>${esc(n)}</option>`).join('')}</select>
      <select data-cfot="1">${TIERS.slice(0, 4)
        .map(([n], i) => `<option value="${i}">${n}</option>`)
        .join('')}</select>
      <button type="button" class="btn ghost sm" data-cfown="1">Добавить</button></div>
      <p class="small muted">Материалы для своего рецепта — на половину цены вещи.</p></details>
  </details>`;
}

// выбор рецепта к изучению: предмет, а у вещи из металла — еще металл (каждый металл — свой рецепт со своей ступенью)
function addSel(S, cat) {
  const G = learnGroups(S, cat),
    g = G.find(x => x.k === st.add) || G[0],
    r = g && (g.L.find(x => rkey(x) === st.addm) || g.L[0]);
  return { G, g, r };
}
function addHtml(S, cat) {
  const { G, g, r } = addSel(S, cat);
  if (!g) return '';
  const opt = x =>
    `<option value="${esc(x.k)}"${x === g ? ' selected' : ''}>${esc(x.name)} — ${esc(x.L[0].prof)}${
      x.metal ? ': ' + x.L.map(y => mlabel(S, y).toLowerCase()).join(', ') : ', ' + tierName(x.L[0].tier)
    }</option>`;
  const mt = g.metal
    ? `<label class="f sm">${g.vars ? 'Материал' : 'Металл'}<select data-cfaddm="1">${g.L.map(
        x =>
          `<option value="${esc(rkey(x))}"${x === r ? ' selected' : ''}>${esc(mlabel(S, x))} — ${esc(x.name)}, ${tierName(x.tier)}</option>`
      ).join('')}</select></label>`
    : '';
  // список по профессиям и разделам вещей (аудит 4: один огромный список был неудобен), внутри — по алфавиту
  const sec = x => {
    const it = ((S.lib || {}).equipment || []).find(y => y.id === x.item);
    return String((it && it.grp) || 'Разное')
      .split(' / ')
      .pop();
  };
  const OG = new Map();
  for (const x of [...G].sort((a, b) => a.name.localeCompare(b.name, 'ru'))) {
    const k = x.L[0].prof + ' · ' + sec(x);
    if (!OG.has(k)) OG.set(k, []);
    OG.get(k).push(x);
  }
  const groups = [...OG]
    .sort((a, b) => a[0].localeCompare(b[0], 'ru'))
    .map(([k, L]) => `<optgroup label="${esc(k)} (${L.length})">${L.map(opt).join('')}</optgroup>`)
    .join('');
  return `<select data-cfadd="1" aria-label="Рецепт">${groups}</select>${mt}<button type="button" class="btn ghost sm" data-cfaddgo="1">Выучить рецепт</button><button type="button" class="btn ghost sm" data-qol="profs" data-pwlearn-mode="1" data-prof="${esc(g.L[0].prof)}" title="Окно профессий: неизученные рецепты по разделам, поиск и фильтры">Выбрать в окне профессий</button>`;
}

// изготовление: бросок профессии с поправками; итог по таблице «Итоги бросков» (10.6)
async function make(S, D, i) {
  const r = fresh(S, (D.recipes || [])[i]),
    P = r && profsOf(S, D).find(x => x.ru === r.prof),
    it = r && libItem(S, r);
  if (!r || !P || !it) return toast('Нет профессии или предмета', 'bad');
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

// события раздела: ctx — { S, D, save, rerender } из листа
async function onClick(b) {
  if (!ctx) return false;
  const { S, D } = ctx;
  if (b.dataset.cfaddgo !== undefined) {
    const P = profsOf(S, D),
      cat = catalog(S).filter(r => P.some(p => p.ru === r.prof) && !(D.recipes || []).some(x => rkey(fresh(S, x)) === rkey(r))),
      { r } = addSel(S, cat);
    if (!r) return true;
    D.recipes = [...(D.recipes || []), { id: uid(), ...clone(r) }];
  } else if (b.dataset.cfown !== undefined) {
    const v = s => (document.querySelector(s) || {}).value,
      it = ((S.lib || {}).equipment || []).find(x => x.id === v('[data-cfoi]'));
    if (!it) return true;
    D.recipes = [
      ...(D.recipes || []),
      { id: uid(), item: it.id, name: it.name, prof: v('[data-cfop]'), tier: Number(v('[data-cfot]')) || 0, ings: [], own: true },
    ];
  } else if (b.dataset.cfdel !== undefined) D.recipes.splice(Number(b.dataset.cfdel), 1);
  else if (b.dataset.cfmake !== undefined) await make(S, D, Number(b.dataset.cfmake));
  else return false;
  ctx.save();
  ctx.rerender();
  return true;
}
function onChange(t) {
  if (!ctx) return false;
  if (t.dataset.cfq !== undefined) st.q = t.value;
  else if (t.dataset.cft !== undefined) st.tools = t.value;
  else if (t.dataset.cfbuy !== undefined) st.buy = t.checked;
  else if (t.dataset.cfpct !== undefined) {
    st.pct = t.value;
    st.pct = pctOf();
    ctx.rerender();
  } else if (t.dataset.cfadd !== undefined || t.dataset.cfaddm !== undefined) {
    if (t.dataset.cfadd !== undefined) ((st.add = t.value), (st.addm = ''));
    else st.addm = t.value;
    // список металлов зависит от выбранного предмета
    ctx.rerender();
  } else return false;
  return true;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.craft button');
  if (b) onClick(b);
});
document.addEventListener('change', e => e.target.closest && e.target.closest('.craft') && onChange(e.target));
document.addEventListener(
  'toggle',
  e => {
    if (ctx && e.target.dataset && e.target.dataset.cfsec) ctx.D.craftOpen = e.target.open;
  },
  true
);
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
  html: (S, D, c, save, rerender) => {
    ctx = { S, D, c, save, rerender };
    // сохранить после отрисовки: изменение данных во время отрисовки листа
    if (starters(S, D) && save) setTimeout(() => save(), 0);
    // открытое окно профессий следует за листом (новые материалы, другой персонаж)
    if (G$.ProfWin) setTimeout(() => G$.ProfWin.refresh(), 0);
    return html(S, D, c);
  },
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
  buyOf,
  moneyLack,
  lackTxt,
  pctTxt,
  pctHtml,
};
reg({ Craft: () => Craft });
export { Craft };
