// Ремесло АвПП (путеводитель, раздел 10): профессии персонажа, рецепты и изготовление вещей.
// Раздел появляется в блоке «Снаряжение» листа GURPS, только когда у персонажа есть профессия.
// Рецепты — из описаний предметов сеттинга («Профессия: …, ступень …. Ингредиенты: …») или свои на любой предмет.
import { G$, reg } from './reg.js';
import { HTM, esc, uid, toast, clone, rollAny } from './util.js';

const TIERS = [
  ['Ученик', 1],
  ['Подмастерье', 4],
  ['Умелец', 8],
  ['Искусник', 12],
  ['Мастер', 16],
];
const tierOf = pts => {
  let t = -1;
  TIERS.forEach(([, p], i) => Number(pts) >= p && (t = i));
  return t;
};
const tierName = i => (i >= 0 ? TIERS[i][0] : 'без ступени');
const tierIdx = n => TIERS.findIndex(([x]) => x.toLowerCase() === String(n || '').toLowerCase());
// второстепенные профессии — обычные навыки GURPS
const SECOND = { Повар: 'Cooking', 'Первая помощь': 'First Aid', 'Рыбная ловля': 'Fishing' };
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
const st = { q: '', tools: 'auto', buy: false, add: '' };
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
  for (const it of (S.lib || {}).equipment || []) {
    const m = /Профессия:\s*([^,.]+),\s*ступень\s*([А-Яа-яё]+)/.exec(it.notes || '');
    if (!m) continue;
    const ing = /Ингредиенты:\s*(.+?)\.?$/.exec(it.notes || ''),
      // первый вариант ингредиентов («льняная: …; шерстяная: …» — берется первый)
      first = ing ? ing[1].split(';')[0].replace(/^[^:]{1,20}:\s*/, '') : '';
    L.push({
      item: it.id,
      name: it.name,
      prof: m[1].trim(),
      tier: Math.max(0, tierIdx(m[2])),
      ings: first
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const q = /\((\d+)\)\s*$/.exec(s);
          return [s.replace(/\s*\(\d+\)\s*$/, ''), q ? Number(q[1]) : 1];
        }),
    });
  }
  return (S._craftCat = L);
}
const libItem = (S, r) => ((S.lib || {}).equipment || []).find(x => x.id === r.item || x.name === r.name);
const price = (S, it) => {
  const n = Number(String((it && it.value) ?? '').replace(/[^\d.]/g, '')) || 0;
  return it && it.cur ? n : n * ((((S.lib || {}).setting || {}).rules || {}).money || { perDollar: 1 }).perDollar;
};
const qty = e => Number(e.qty ?? e.quantity ?? 1) || 1;
const have = (D, n) => (D.equip || []).filter(e => String(e.name || '').toLowerCase() === n.toLowerCase()).reduce((s, e) => s + qty(e), 0);
// инструменты профессии (профессия в данных сеттинга: tools — названия предметов): есть любой — берется выбранное качество,
// нет — без инструментов −5 или подручные −2 (АвПП 10.3, B345)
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
function toolKey(S, D, en) {
  const L = toolsOf(S, en);
  if (!L.length) return st.tools === 'auto' ? 'basic' : st.tools;
  if (L.some(n => have(D, n) > 0)) return st.tools === 'auto' ? toolGradeKey(D, L) : st.tools;
  return st.tools === 'makeshift' ? 'makeshift' : 'none';
}
// время работы: день (8 часов) за каждые 20с цены, не меньше часа
const timeTxt = s => {
  const h = Math.max(1, Math.ceil((s / 20) * 8));
  return h < 8 ? `${h} ч` : `${String(Math.round((h / 8) * 10) / 10).replace('.', ',')} дн`;
};

function html(S, D, c) {
  const X = (S.lib || {}).setting;
  if (!X || !X.profs) return '';
  const P = profsOf(S, D);
  if (!P.length) return '';
  const R = D.recipes || [],
    cat = catalog(S).filter(r => P.some(p => p.ru === r.prof) && !R.some(x => x.item === r.item)),
    mine = new Set(P.map(p => p.ru));
  const row = (r, i) => {
    const p = P.find(x => x.ru === r.prof),
      it = libItem(S, r),
      s = price(S, it),
      ok = p && p.tier >= r.tier,
      ings = r.ings && r.ings.length ? r.ings : null,
      need = ings
        ? ings
            .map(([n, q]) => {
              const h = have(D, n);
              return `<span class="${h >= q ? 'ok' : 'bad'}">${esc(n)} ${h}/${q}</span>`;
            })
            .join(', ')
        : `<span>материалы на ${Math.round(s * 50) / 100}с</span>`;
    return HTM`<tr><td><b>${esc(r.name)}</b><small class="muted"> ${esc(r.prof)} · ${tierName(r.tier)}</small></td><td class="small">${need}</td><td class="small">${timeTxt(s)}</td><td><button type="button" class="btn sm" data-cfmake="${i}"${ok ? '' : ' disabled title="Ступень профессии ниже ступени рецепта"'}>Сделать</button><button type="button" class="x" data-cfdel="${i}" title="Убрать рецепт">×</button></td></tr>`;
  };
  const items = ((S.lib || {}).equipment || []).filter(x => x.src === 'S');
  return HTM`<details class="craft"${D.craftOpen === false ? '' : ' open'} data-cfsec="1"><summary>Ремесло</summary>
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
    <div class="row gap cf-opts"><label class="f sm">Качество<select data-cfq="1">${QUAL.map(
      ([k, n, m]) => `<option value="${k}"${st.q === k ? ' selected' : ''}>${n}${m ? ' (' + m + ')' : ''}</option>`
    ).join('')}</select></label><label class="f sm">Инструменты<select data-cft="1">${TOOLS.map(
      ([k, n, m]) => `<option value="${k}"${st.tools === k ? ' selected' : ''}>${n}${m ? ' (' + (m > 0 ? '+' : '') + m + ')' : ''}</option>`
    ).join(
      ''
    )}</select></label><label class="chk small"><input type="checkbox" data-cfbuy="1"${st.buy ? ' checked' : ''}><span>Материалы покупаю</span></label></div>
    ${R.length ? `<table class="cf-list"><tbody>${R.map(row).join('')}</tbody></table>` : '<p class="small muted">Рецептов пока нет.</p>'}
    <div class="row gap cf-add">${
      cat.length
        ? `<select data-cfadd="1">${cat
            .map((r, i) => `<option value="${i}">${esc(r.name)} — ${esc(r.prof)}, ${tierName(r.tier)}</option>`)
            .join('')}</select><button type="button" class="btn ghost sm" data-cfaddgo="1">Выучить рецепт</button>`
        : ''
    }</div>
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

// изготовление: бросок профессии с поправками; итог по таблице «Итоги бросков» (10.6)
async function make(S, D, i) {
  const r = (D.recipes || [])[i],
    P = profsOf(S, D).find(x => x.ru === r.prof),
    it = libItem(S, r);
  if (!r || !P || !it) return toast('Нет профессии или предмета', 'bad');
  const ings = r.ings && r.ings.length ? r.ings : null,
    s = price(S, it);
  if (ings && !st.buy) {
    const miss = ings.filter(([n, q]) => have(D, n) < q);
    if (miss.length) return toast('Не хватает: ' + miss.map(([n, q]) => `${n} ${have(D, n)}/${q}`).join(', '), 'bad');
  }
  const qi = QUAL.findIndex(x => x[0] === st.q),
    tk = toolKey(S, D, P.en),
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
  const cs = raw <= 4 || (raw === 5 && eff >= 15) || (raw === 6 && eff >= 16),
    cf = raw === 18 || (raw === 17 && eff <= 15) || raw - eff >= 10,
    ok = !cf && raw <= eff && raw < 17;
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
    else D.money = Math.max(0, (Number(D.money) || 0) - (s / 2) * part);
  };
  let q2 = qi,
    txt;
  if (cf) {
    spend(1);
    txt = 'Критический провал: материалы потеряны.';
    q2 = null;
  } else if (!ok) {
    if (qi === 0) {
      spend(0.5);
      txt = 'Провал: хуже некуда, пропала половина материалов.';
      q2 = null;
    } else {
      spend(1);
      q2 = qi - 1;
      txt = `Провал: вещь на ступень хуже — ${QUAL[q2][1].toLowerCase()}.`;
    }
  } else {
    spend(1);
    if (cs) q2 = Math.min(QUAL.length - 1, qi + 1);
    txt = cs ? `Критический успех: вещь на ступень лучше — ${QUAL[q2][1].toLowerCase()}.` : 'Успех: вещь готова.';
  }
  if (q2 != null) {
    const G = G$.GURPS4,
      made = G && G.Grade ? G.Grade.make(S, it, QUAL[q2][0], '') : clone(it),
      o = clone(made);
    delete o.src;
    o.id = uid();
    o.qty = 1;
    D.equip.push(o);
  }
  toast(txt + ` Время: ${timeTxt(s)}.`, ok ? '' : 'bad');
  if (G$.Chat) G$.Chat.add({ kind: 'sys', who: 'Ремесло', text: `${r.name}: ${txt}` });
}

// события раздела: ctx — { S, D, save, rerender } из листа
async function onClick(b) {
  if (!ctx) return false;
  const { S, D } = ctx;
  if (b.dataset.cfaddgo !== undefined) {
    const sel = document.querySelector('[data-cfadd]'),
      P = profsOf(S, D),
      cat = catalog(S).filter(r => P.some(p => p.ru === r.prof) && !(D.recipes || []).some(x => x.item === r.item)),
      r = cat[Number(sel && sel.value)];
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
  else return false;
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
const Craft = {
  html: (S, D, c, save, rerender) => {
    ctx = { S, D, c, save, rerender };
    return html(S, D, c);
  },
  profsOf,
  catalog,
  TIERS,
};
reg({ Craft: () => Craft });
export { Craft };
