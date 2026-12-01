import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { $, $$, esc, smartHit } from './util.js';
import { D20COVER, DEF_RU, MAN, MOVE_RU, rangeModBy, rofBonus } from './combat.js';
// «Шпаргалка боя»: один экран по системе — только из того, что уже есть в данных и коде приложения.
// GURPS и сеттинги на нем: маневры (combat.js), бонус за число выстрелов, штраф за дальность, состояния (conds.js).
// PF2e: действия из systems/pf2e/lib/actions.json (ORC, tools/pf2-actions-import.js), укрытие (combat.js) и состояния.
// D&D: действия и правила боя из systems/dnd2024/lib/actions.json (SRD 5.2.1, CC BY 4.0), укрытие и состояния.
// FoM2: лестница, последствия и стресс, действия по умениям (skills[].info.acts) из system.json; исходы — по правилу броска
// на столе (table-zones.js); состояния стола. Ссылки на страницы — только те, что записаны в коде и данных.
// Открывается кнопкой с data-qol="cheat": с листа (шапка листа), со стола (вкладка «Бой») и из справки.
// VTT Workshop © Sardor Isakhodjaev
reg({ Cheat: () => Cheat });
const SYS = [
  ['gurps4', 'GURPS и АвПП'],
  ['dnd2024', 'D&D 5.5e'],
  ['pf2e', 'Pathfinder 2e'],
  ['fate-fom2', 'FoM2'],
];
const sg = n => (n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0');
// таблица «от — до: значение» из функции правила: границы берутся из самой функции, а не пишутся здесь заново
function bands(f, from, to) {
  const out = [];
  for (let n = from; n <= to; n++) {
    const v = f(n),
      l = out[out.length - 1];
    if (l && l.v === v) l.b = n;
    else out.push({ a: n, b: n, v });
  }
  return out;
}
const tbl = (head, rows) =>
  `<table class="cs-t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const conds = eng => {
  const L = G$.Conds.list(eng === 'fate-fom2' ? 'fom2' : eng).filter(c => !/^m-/.test(c.id));
  return (
    `<section class="cs-s cs-wide"><h3>Состояния <small class="muted">${L.length}</small></h3><dl class="cs-c">` +
    L.map(
      c => `<div data-csrow="1"><dt>${G$.Conds.symHtml ? G$.Conds.symHtml(c) : ''}${esc(c.name)}</dt><dd>${esc(c.desc || '—')}</dd></div>`
    ).join('') +
    '</dl></section>'
  );
};
const none = what => `<p class="muted small cs-none">${what}</p>`;
function gurps() {
  const man = Object.entries(MAN)
    .filter(([k]) => k)
    .map(([, v]) => [`<b>${esc(v[0])}</b>`, esc(MOVE_RU[v[1]] || '—'), esc(DEF_RU[v[2]] || 'любые'), esc(v[3] || '')]);
  const rof = bands(rofBonus, 1, 60).filter(x => x.v);
  const rng = bands(n => rangeModBy(n, ''), 1, 1500);
  return (
    `<section class="cs-s cs-wide"><h3>Маневры <small class="muted">Basic Set, с. 363–366</small></h3>` +
    tbl(['Маневр', 'Движение', 'Активные защиты', 'Что меняет'], man).replace('<table', '<table data-cs="man"') +
    '</section>' +
    `<section class="cs-s"><h3>Число выстрелов <small class="muted">Basic Set, с. 373</small></h3>` +
    tbl(
      ['Выстрелов', 'К попаданию'],
      rof.map((x, i) => [i === rof.length - 1 ? `${x.a} и больше` : x.a === x.b ? String(x.a) : `${x.a}–${x.b}`, sg(x.v)])
    ) +
    '</section>' +
    `<section class="cs-s"><h3>Дальность <small class="muted">Basic Set, с. 550</small></h3>` +
    tbl(
      ['До цели, ярдов', 'Штраф'],
      rng.map((x, i) => [i === rng.length - 1 ? `больше ${x.a - 1}` : `до ${x.b}`, sg(x.v)])
    ) +
    '</section>' +
    avpp() +
    conds('gurps4')
  );
}
// АвПП (путеводитель, 9.1, 9.3, 9.4, 6.4): школы урона, слабости, упрощенная дальность, отношения рас
function avpp() {
  let R = null;
  try {
    const S = G$.Sys && G$.Sys.now('avpp');
    R = S && S.lib && S.lib.setting && S.lib.setting.rules;
  } catch (e) {
    R = null;
  }
  if (!R || !R.schools) return '';
  const RN = id => {
    try {
      return (G$.Sys.now('avpp').lib.setting.races.find(r => r.id === id) || {}).name || id;
    } catch (e) {
      return id;
    }
  };
  const SN = id => (R.schools.find(s => s.id === id) || {}).name || id;
  return (
    `<section class="cs-s cs-wide"><h3>АвПП: школы урона <small class="muted">путеводитель 9.3</small></h3>` +
    '<p class="small">Урон, прошедший СП, уменьшается на сопротивление цели этой школе, затем умножается на слабость, потом — на множитель раны.</p>' +
    tbl(
      ['Школа', 'Что сюда входит', 'Урон в GURPS', 'Чем защищаются', 'Расовая устойчивость'],
      R.schools.map(s => [`<b>${esc(s.name)}</b>`, esc(s.what), esc(s.gurps), esc(s.defense), esc(s.races.map(RN).join(', ') || '—')])
    ) +
    '</section>' +
    `<section class="cs-s"><h3>АвПП: слабости <small class="muted">9.4</small></h3>` +
    tbl(
      ['Кто', 'Слабость', 'Заметка'],
      (R.weak || []).map(w => [
        esc(w.who),
        `${esc(SN(w.school))} ×${w.x}`,
        esc([w.note, w.immune ? SN(w.immune) + ' не вредит' : ''].filter(Boolean).join('; ')),
      ])
    ) +
    '</section>' +
    (R.combat && R.combat.simpleRange
      ? `<section class="cs-s"><h3>АвПП: упрощенная дальность <small class="muted">9.1, B577</small></h3>` +
        tbl(
          ['Полоса', 'Ярдов', 'Штраф'],
          R.combat.simpleRange.map(([to, m, n], i, L) => [
            esc(n),
            i === L.length - 1 ? `${L[i - 1][0] + 1}+` : `${i ? L[i - 1][0] + 1 : 0}–${to}`,
            sg(m),
          ])
        ) +
        `<p class="small">Ослабление контроля: за каждый эффект контроля на цели в последнюю минуту — +${R.combat.controlFade} к ее сопротивлению.</p></section>`
      : '') +
    (R.reactions
      ? `<section class="cs-s"><h3>АвПП: отношения рас <small class="muted">6.4</small></h3><p class="small">К расам враждебной фракции ${R.reactions.faction} к реакции; сверх того:</p>` +
        tbl(
          ['Раса', 'Хуже относится к', 'Реакция'],
          R.reactions.list.map(([a, b, v]) => [esc(RN(a)), esc(RN(b)), sg(v)])
        ) +
        '</section>'
      : '')
  );
}
// строка действия: имя, цена, одна строка пересказа и «подробнее» с полным пересказом, признаками и книгой
const actRow = (a, cost, more) =>
  `<tr data-csact="${esc(a.id || '')}"><td><b>${esc(a.ru)}</b>${a.name ? ` <small class="muted">${esc(a.name)}</small>` : ''}</td><td class="cs-cost">${esc(cost)}</td>` +
  `<td><span class="cs-one">${esc(a.sum)}</span><details class="cs-more"><summary>подробнее</summary><p>${esc(a.sum)}</p>${more ? `<p class="muted small">${more}</p>` : ''}</details></td></tr>`;
const PF_COST = { 1: '1 действие', 2: '2 действия', 3: '3 действия', R: 'реакция', F: 'свободное', '—': 'по описанию' };
const DND_COST = { action: 'действие', bonus: 'бонусное действие', reaction: 'реакция', attack: 'вместо атаки', rule: 'правило' };
// списки действий по системам: файл в systems/<id>/lib/actions.json, загружается один раз
const ACT = {
  pf2e: {
    file: 'systems/pf2e/lib/actions.json',
    cost: a => PF_COST[a.cost] || a.cost,
    more: a =>
      [(a.traitsRu || []).length ? 'Признаки: ' + a.traitsRu.join(', ') : '', `${a.src}, лицензия ${a.lic}`].filter(Boolean).join('. '),
  },
  dnd: {
    file: 'systems/dnd2024/lib/actions.json',
    cost: a => DND_COST[a.cost] || a.cost,
    more: a => `SRD 5.2.1, с. ${a.page}; лицензия CC BY 4.0`,
  },
};
const actCache = {};
const actLoad = k =>
  actCache[k] ||
  (actCache[k] = fetch(ACT[k].file)
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null));
const pfLoad = () => actLoad('pf2e');
function actList(k, A, name) {
  if (!A || !(A.list || []).length)
    return `<section class="cs-s cs-wide"><h3>Действия в бою</h3>${none(`Список действий ${name} не загрузился.`)}</section>`;
  const C = ACT[k];
  return Object.entries(A.groups || {})
    .map(([g, gn]) => {
      const L = A.list.filter(a => a.grp === g);
      return L.length
        ? `<section class="cs-s cs-wide"><h3>${esc(gn)} <small class="muted">${L.length}</small></h3>` +
            `<table class="cs-t cs-act" data-cs="${k === 'pf2e' ? 'pf' : k}-${g}"><tr><th>Действие</th><th>Цена</th><th>Суть</th></tr>` +
            L.map(a => actRow(a, C.cost(a), esc(C.more(a)))).join('') +
            '</table></section>'
        : '';
    })
    .join('');
}
function d20(k, eng, name, A) {
  const C = D20COVER[k];
  return (
    actList(k, A, name) +
    `<section class="cs-s"><h3>Укрытие</h3>` +
    tbl(
      ['Укрытие', 'К КД цели'],
      C.list.map(([, n, v]) => [esc(n), sg(v)])
    ) +
    `<p class="muted small">${esc(C.ref)}.</p></section>` +
    conds(eng)
  );
}
// FoM2: четыре действия — как их выполняет каждое умение (system.json, skills[].info.acts); «Не используется» пропускается
const FOM_ACT = ['Преодоление', 'Преимущество', 'Атака', 'Защита'];
// исходы броска против трудности — как считает бросок на столе (table-zones.js): 3 и больше — со стилем, 1–2 — успех, 0 — ничья
const FOM_OUT = [
  ['меньше 0', 'провал'],
  ['0', 'ничья'],
  ['1–2', 'успех'],
  ['3 и больше', 'успех со стилем'],
];
function fomActs(S) {
  const sk = (S.skills || []).filter(x => x.info && (x.info.acts || []).length);
  if (!sk.length) return `<section class="cs-s"><h3>Действия в бою</h3>${none('Для FoM2 описаний действий нет.')}</section>`;
  return (
    `<section class="cs-s"><h3>Исход броска</h3>${tbl(
      ['Результат минус трудность', 'Исход'],
      FOM_OUT.map(([a, b]) => [a, b])
    )}<p class="muted small">Так считает бросок на столе.</p></section>` +
    FOM_ACT.map(act => {
      const L = sk
        .map(x => [x, ((x.info.acts || []).find(a => a[0] === act) || [])[1] || ''])
        .filter(([, t]) => t && !/^Не используется\.?$/i.test(t.trim()));
      return L.length
        ? `<section class="cs-s cs-wide"><h3>${act} <small class="muted">${L.length} умений</small></h3>` +
            `<table class="cs-t cs-act" data-cs="fom-${FOM_ACT.indexOf(act)}"><tr><th>Умение</th><th>Вид</th><th>Как</th></tr>` +
            L.map(([x, t]) => actRow({ ru: x.name, sum: t }, x.school ? 'школа магии' : 'умение', '')).join('') +
            '</table></section>'
        : '';
    }).join('')
  );
}
function fom(S) {
  if (!S) return none('Данные системы не загружены.') + conds('fate-fom2');
  const lad = Object.entries(S.ladder || {}).sort((a, b) => Number(b[0]) - Number(a[0]));
  return (
    (lad.length
      ? `<section class="cs-s"><h3>Лестница</h3>${tbl(
          ['Значение', 'Слово'],
          lad.map(([n, w]) => [sg(Number(n)), esc(w)])
        )}</section>`
      : '') +
    ((S.consequences || []).length
      ? `<section class="cs-s"><h3>Последствия</h3>${tbl(
          ['Последствие', 'Поглощает'],
          S.consequences.map(c => [esc(c.name), String(c.value)])
        )}</section>`
      : '') +
    (S.resources
      ? `<section class="cs-s"><h3>Стресс и мана</h3>${tbl(
          ['Шкала', 'Основа', 'Навык'],
          Object.values(S.resources).map(r => [esc(r.name), String(r.base), esc(r.skill || '—')])
        )}</section>`
      : '') +
    fomActs(S) +
    conds('fate-fom2')
  );
}
// система по месту вызова: лист — система персонажа, стол — система сцены или кампании
function engHere() {
  const st = G$.state || {};
  if (st.view === 'char' && st.sys) return st.sys.engine;
  if (st.view === 'table' && TS.sc) {
    const B = TS.store.camp && G$.Lore && G$.Lore.book(TS.store.camp),
      id = TS.sc.csys || (B && B.sys) || '';
    if (id) {
      const S = G$.Sys.now(id);
      return (S && S.engine) || G$.Conds.eng(id);
    }
  }
  return '';
}
let cur = 'gurps4';
async function open(b, e, eng) {
  cur = eng || engHere() || cur;
  if (!SYS.some(x => x[0] === cur)) cur = 'gurps4';
  // справочник АвПП для раздела GURPS: правила сеттинга грузятся заранее
  if (cur === 'gurps4' && G$.Sys && G$.GURPS4)
    await G$.Sys.get('avpp')
      .then(X => G$.GURPS4.lib(X))
      .catch(() => null);
  const S = cur === 'fate-fom2' ? await api.sysGet('fom2').catch(() => null) : null,
    A = cur === 'pf2e' ? await actLoad('pf2e') : cur === 'dnd2024' ? await actLoad('dnd') : null;
  const body =
    cur === 'gurps4'
      ? gurps()
      : cur === 'dnd2024'
        ? d20('dnd', 'dnd2024', 'D&D 5.5e', A)
        : cur === 'pf2e'
          ? d20('pf2e', 'pf2e', 'PF2e', A)
          : fom(S);
  const box = G$.Rules.modal(
    '<h2>Шпаргалка боя</h2>' +
      `<div class="row gap wrap cs-top"><span class="cs-tabs" role="tablist" aria-label="Система">${SYS.map(
        ([k, n]) =>
          `<button type="button" role="tab" class="btn sm${k === cur ? '' : ' ghost'}" data-cssys="${k}" aria-selected="${k === cur}">${n}</button>`
      ).join('')}</span><input type="search" class="cs-q" placeholder="Найти в шпаргалке" aria-label="Найти в шпаргалке"></div>` +
      `<div class="cs-body" data-cseng="${cur}">${body}</div>` +
      `<p class="muted small">Краткая памятка. Полные правила — в книгах системы.${
        cur === 'pf2e'
          ? ' Действия PF2e: Pathfinder Player Core и GM Core, Paizo Inc., лицензия ORC.'
          : cur === 'dnd2024'
            ? ' Действия D&D: по System Reference Document 5.2.1, Wizards of the Coast LLC, лицензия CC BY 4.0.'
            : ''
      }</p>`,
    'wide cheat'
  );
  box.onclick = ev => {
    const t = ev.target.closest('[data-cssys]');
    if (t) open(null, null, t.dataset.cssys);
  };
  $('.cs-q', box).oninput = ev => {
    const q = ev.target.value.trim();
    $$('.cs-t tr:not(:first-child), [data-csrow]', box).forEach(r => (r.hidden = !!q && !smartHit(r.textContent, q)));
  };
}
G$.Qol.act('cheat', open);
const Cheat = { open, bands, SYS, pfLoad, actLoad };
export { Cheat };
