import { G$, reg } from './reg.js';
import { TS } from './table-state.js';
import { $, $$, esc, icon, smartHit } from './util.js';
import { LOC_SHORT } from './u-dice.js';
import { D20COVER, DEF_RU, MAN, MOVE_RU, rangeModBy, rofBonus } from './combat.js';
// «Шпаргалка боя»: один экран по системе — только из того, что уже есть в данных и коде приложения.
// GURPS и сеттинги на нем: маневры (combat.js), бонус за число выстрелов, штраф за дальность, состояния (conds.js).
// PF2e: действия из systems/pf2e/lib/actions.json (ORC, tools/pf2-actions-import.js), укрытие (combat.js) и состояния.
// D&D: действия и правила боя из systems/dnd2024/lib/actions.json (SRD 5.2.1, CC BY 4.0), укрытие и состояния.
// FoM2: лестница, последствия и стресс, действия по умениям (skills[].info.acts) из system.json; исходы — по правилу броска
// на столе (table-zones.js); состояния стола. Ссылки на страницы — только те, что записаны в коде и данных.
// Открывается кнопкой с data-qol="cheat": с листа (шапка листа), со стола (вкладка «Бой») и из справки.
// 0.042i: окно поверх экрана (двигается за шапку, меняет размер, место помнится — kv «cheat-win»), поиск и кнопки разделов,
// булавка у названия — закрепить строку наверху (kv «cheat-pins», по системам). GURPS: основные механики по Basic Set
// (пересказ своими словами, со страницами), части тела и техники из библиотеки (имя, от какого навыка, сложность, предел).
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
  `<table class="cs-t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows
    .map(r => `<tr>${r.map((c, i) => `<td data-l="${esc(String(head[i] || '').replace(/<[^>]*>/g, ''))}">${c}</td>`).join('')}</tr>`)
    .join('')}</table>`;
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
// основные механики GURPS: [название, пересказ, страница Basic Set]
const MECH = [
  [
    'Щит: бонус защиты',
    'Готовый щит прибавляет свой БЗ к уклонению, парированию и блоку против атак спереди и со стороны щита. Малый щит и легкий плащ — 1, средний щит и тяжелый плащ — 2, большой щит — 3. Против огнестрела БЗ не помогает.',
    374,
  ],
  [
    'Блок',
    '3 + половина навыка Щит или Плащ, дроби отбрасываются (Щит-11 → блок 8). Блокировать можно ближние атаки, метательное, струи и стрелы; пули и лучи — нельзя. Один блок за ход.',
    375,
  ],
  [
    'Уклонение',
    'Базовая скорость + 3 (дроби отбрасываются) минус уровень нагрузки. Можно против любой атаки, о которой знаешь; против огнестрела обычно единственная защита.',
    374,
  ],
  [
    'Парирование оружием тяжелого удара',
    'Оружие может сломаться, если парирует то, что тяжелее его втрое и больше: при 3× — 1–2 на 1к, +1 к шансу за каждую следующую кратность. Дешевое оружие +2, отличное −1, превосходное −2. Сломанное оружие парирование засчитывает, пока шанс не больше 6 из 6. Удар без оружия весит СЛ/10 атакующего (полная СЛ при таране, броске, прыжке). Одной рукой нельзя парировать оружие тяжелее БП, двумя — тяжелее 2×БП.',
    376,
  ],
  [
    'Отступ',
    'Шаг назад при защите от ближней атаки: +3 к уклонению, +1 к парированию и блоку (+3 к парированию Боксом, Дзюдо, Каратэ и фехтовальными навыками). Один раз до своего следующего хода, бонус — против всех атак этого противника. Нельзя сидя, на коленях и оглушенным.',
    377,
  ],
  [
    'Уклониться и упасть',
    '+3 к уклонению от дальней атаки, но после этого лежишь. Действует на все защиты от этого противника до следующего хода.',
    377,
  ],
  ['Обманная атака', 'За каждые −2 к своему навыку защита цели против этой атаки −1. Итоговый навык не ниже 10.', 369],
  [
    'Быстрый удар',
    'При Атаке или Тотальной атаке — две атаки готовым оружием, обе с −6 (с Мастерским обучением или Мастером оружия — −3); можно по разным целям.',
    370,
  ],
  [
    'Критический успех и провал',
    'Успех: 3–4 всегда, 5 при навыке 15+, 6 при 16+; в атаке — таблица критических попаданий. Провал: 18 всегда, 17 при навыке до 15, любой бросок на 10 выше навыка.',
    347,
  ],
  [
    'Шок',
    'На следующий ход −1 к ЛВ и ИН за каждую потерянную ЕЖ, не больше −4. Активные защиты шок не снижает. При 20+ ЕЖ — −1 за каждые ЕЖ/10 урона.',
    419,
  ],
  ['Крупная рана', 'Одна рана больше половины ЕЖ. Бросок ЗД: провал — оглушение и падение, провал на 5 и больше — потеря сознания.', 381],
  [
    'Оглушение',
    '−4 к активным защитам, отступать нельзя, следующий ход — «Ничего не делать». В конце хода бросок ЗД, чтобы прийти в себя.',
    381,
  ],
  [
    'Пороги ЕЖ',
    'Меньше 1/3 ЕЖ — ход и уклонение вдвое (вверх). 0 и ниже — в начале каждого хода бросок ЗД (−1 за каждую полную кратность ЕЖ ниже нуля), провал — без сознания; можно не бросать, если «Ничего не делать» и не защищаться. −1×ЕЖ — бросок ЗД, иначе смерть; снова на −2×, −3×… −5×ЕЖ — смерть.',
    419,
  ],
  [
    'Пороги ЕУ',
    'Меньше 1/3 ЕУ — ход, уклонение и СЛ вдвое (вверх). 0 и ниже — каждая потерянная ЕУ снимает и 1 ЕЖ; для любого действия, кроме разговора и отдыха, бросок Воли.',
    426,
  ],
  [
    'Отбрасывание',
    'За каждые полные (СЛ цели − 2) базового урона до вычета СП — ярд назад. Отброшенный бросает лучшее из ЛВ, Акробатики, Дзюдо (−1 за каждый ярд после первого), провал — падает.',
    378,
  ],
  [
    'Урон по щиту',
    'Правило по желанию ведущего. Если БЗ щита решил исход защиты, удар пришелся в щит: урон минус СП щита снимает ЕЖ щита (ЗД 12). Выведенный из строя щит не дает БЗ. Сильный удар пробивает щит: он работает как укрытие с СП = СП щита + ЕЖ/4.',
    484,
  ],
  [
    'Поломка вещей',
    'Вещь с 0 ЕЖ и ниже бросает ЗД каждую секунду, пока ей пользуются; провал — выведена из строя (меч гнется или ломается). Мечи, щиты, мебель — ЗД 12; дешевые −1…−3, добротные +1…+2. В приложении — «Прочность» в окне вещи.',
    483,
  ],
];
const mech = () =>
  `<section class="cs-s cs-wide" data-csl="Механики"><h3>Основные механики <small class="muted">Basic Set</small></h3><dl class="cs-c cs-mech">` +
  MECH.map(([t, d, pg]) => `<div data-csrow="1"><dt>${esc(t)} <small class="muted">с. ${pg}</small></dt><dd>${esc(d)}</dd></div>`).join(
    ''
  ) +
  '</dl></section>';
const locs = () =>
  `<section class="cs-s" data-csl="Части тела"><h3>Части тела <small class="muted">Basic Set, с. 398–399</small></h3>` +
  tbl(
    ['Куда', 'К попаданию'],
    LOC_SHORT.map(([, n, v]) => [esc(n), sg(v)])
  ) +
  '</section>';
const DIFF = { a: 'Средняя', h: 'Трудная' };
// заготовки GCS вида «@Combat Skill@» (навык выбирают при покупке техники) — по-русски
const PH_RU = {
  'Combat Skill': 'боевой навык',
  'Weapon Skill': 'навык оружия',
  'Melee Weapon Skill': 'навык оружия ближнего боя',
  'Ranged Weapon Skill': 'навык стрелкового оружия',
  'Thrusting Weapon Skill': 'навык колющего оружия',
  'Fencing Weapon Skill': 'навык фехтовального оружия',
  'One-Handed Weapon Skill': 'навык одноручного оружия',
  'Two-Handed Weapon Skill': 'навык двуручного оружия',
  'Unarmed Combat Skill': 'навык боя без оружия',
  'Unarmed Striking Skill': 'навык ударов без оружия',
  'Unarmed or Weapon Skill': 'навык боя без оружия или навык оружия',
  'Unarrmed or Weapon Skill': 'навык боя без оружия или навык оружия',
  'Unarmed or Melee Weapon Skill': 'навык боя без оружия или оружия ближнего боя',
  'Unarmed or One-Handed Melee Weapon Skill': 'навык боя без оружия или одноручного оружия ближнего боя',
  'Grappling or Melee Weapon Skill': 'навык захватов или оружия ближнего боя',
  'Wrestling or Melee Weapon Skill': 'Борьба или навык оружия ближнего боя',
  'Cloak or Melee Weapon Skill': 'Плащ или навык оружия ближнего боя',
  'Jitte/Sai or Fencing Weapon Skill': 'Дзитте/Сай или навык фехтовального оружия',
  'Non-Fencing Melee Combat Skill': 'нефехтовальный навык ближнего боя',
  'Reach 1 Weapon Skill': 'навык оружия с досягаемостью 1',
  'Reach 2 Weapon Skill': 'навык оружия с досягаемостью 2',
  'Reach 3 Weapon Skill': 'навык оружия с досягаемостью 3',
  Skill: 'навык по выбору',
  'Ranged Weapon': 'стрелковое оружие',
  Attack: 'атака',
  Limb: 'конечность',
};
const phRu = n => String(n || '').replace(/@([^@]+)@/g, (m, k) => PH_RU[k.trim()] || 'навык по выбору (' + k.trim() + ')');
// техники из библиотеки GURPS: по одной строке на имя и навык, от которого техника считается
function techs() {
  let S = null;
  try {
    S = G$.Sys && G$.Sys.now('gurps4');
  } catch (e) {
    S = null;
  }
  const L = (S && S.lib && S.lib.skills) || [],
    N = (S && S.lib && S.lib.names && S.lib.names.s) || {},
    seen = new Set(),
    rows = [],
    // русское имя техники: словарь, затем перевод названия с уточнением (ruName движка GURPS)
    ruT = n => N[n] || (G$.GURPS4 && G$.GURPS4.ruName && S ? G$.GURPS4.ruName(S, 's', n) : '') || '';
  for (const t of L) {
    if (!t.tech) continue;
    const base = (t.default && t.default.name) || '',
      sp = (t.default && t.default.specialization) || '',
      k = t.name + '|' + base + '|' + sp;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push([
      `<b>${esc(phRu(ruT(t.name) || t.name))}</b>${ruT(t.name) || /@/.test(t.name) ? ` <small class="muted">${esc(t.name.replace(/@([^@]+)@/g, '$1'))}</small>` : ''}`,
      esc((N[base] || phRu(base)) + (sp ? ` (${phRu(sp)})` : '')) + (t.default && t.default.modifier ? ` ${sg(t.default.modifier)}` : ''),
      esc(DIFF[t.difficulty] || t.difficulty || ''),
      t.limit != null ? `до ${sg(t.limit)}` : '—',
      esc(t.reference || ''),
    ]);
  }
  rows.sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  return rows.length
    ? `<section class="cs-s cs-wide" data-csl="Техники"><h3>Техники <small class="muted">${rows.length}, библиотека GURPS</small></h3>` +
        tbl(['Техника', 'От навыка', 'Сложность', 'Предел', 'Книга'], rows).replace('<table', '<table data-cs="tech"') +
        '<p class="muted small">Предел — насколько уровень техники может превысить навык. Подробности — в книге по ссылке (B — Basic Set, MA — Martial Arts).</p></section>'
    : '';
}
function gurps() {
  const man = Object.entries(MAN)
    .filter(([k]) => k)
    .map(([, v]) => [`<b>${esc(v[0])}</b>`, esc(MOVE_RU[v[1]] || '—'), esc(DEF_RU[v[2]] || 'любые'), esc(v[3] || '')]);
  const rof = bands(rofBonus, 1, 60).filter(x => x.v);
  const rng = bands(n => rangeModBy(n, ''), 1, 1500);
  return (
    `<section class="cs-s cs-wide" data-csl="Маневры"><h3>Маневры <small class="muted">Basic Set, с. 363–366</small></h3>` +
    tbl(['Маневр', 'Движение', 'Активные защиты', 'Что меняет'], man).replace('<table', '<table data-cs="man"') +
    '</section>' +
    mech() +
    locs() +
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
    techs() +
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
  const st = G$.state || {},
    onTable = st.view === 'table' || document.body.classList.contains('tb-on');
  // на столе — система сцены, затем кампании, затем персонажей на сцене (а не открытого где-то листа)
  if (onTable && TS.sc) {
    const B = ((TS.sc.camp || (TS.store && TS.store.camp)) && G$.Lore && G$.Lore.book(TS.sc.camp || TS.store.camp)) || null,
      cnt = {};
    for (const t of TS.sc.tokens || []) {
      const ch = t.charId && TS.chars && TS.chars[t.charId];
      if (ch && ch.system) cnt[ch.system] = (cnt[ch.system] || 0) + 1;
    }
    const id = TS.sc.csys || (B && B.sys) || Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || '';
    if (id) {
      const S = G$.Sys.now(id);
      return (S && S.engine) || G$.Conds.eng(id);
    }
    return '';
  }
  if (st.view === 'char' && st.sys) return st.sys.engine;
  return '';
}
let cur = 'gurps4';
// окно: место и размер (kv «cheat-win»), закрепленные строки по системам (kv «cheat-pins»: { eng: [ключ, …] })
let geo = null,
  pins = {};
if (window.api && api.kvGet) {
  api
    .kvGet('cheat-win', null)
    .then(g => g && (geo = g))
    .catch(() => {});
  api
    .kvGet('cheat-pins', null)
    .then(g => g && (pins = g))
    .catch(() => {});
}
const win = () => document.querySelector('.cs-win');
const saveGeo = () => {
  const w = win();
  if (!w || innerWidth <= 560) return;
  const r = w.getBoundingClientRect();
  geo = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  if (window.api && api.kvSet) api.kvSet('cheat-win', geo);
};
const PIN =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3l7 7-2 1-3-1-4 4 .5 4.5L11 20l-3.5-3.5L3 21l-.5-.5L7 16 3.5 12.5 5 11l4.5.5 4-4-1-3z"/></svg>';
// ключ строки: система + текст названия (первая ячейка или dt) — не меняется от порядка строк
const rowName = r => (r.querySelector('td, dt') || r).textContent.replace(/\s+/g, ' ').trim();
const secName = x => (x ? x.dataset.csl || ((x.querySelector('h3') || {}).childNodes || [{ textContent: '' }])[0].textContent.trim() : '');
const rowKey = r => secName(r.closest('.cs-s')) + '|' + rowName(r);
const rowsOf = box => $$('.cs-body .cs-t tr:not(:first-child), .cs-body [data-csrow]', box).filter(r => !r.closest('.cs-pinned'));
function pinBtns(box) {
  for (const r of rowsOf(box)) {
    const c = r.querySelector('td, dt');
    if (!c || c.querySelector('.cs-pin')) continue;
    const k = rowKey(r);
    r.dataset.cskey = k;
    c.insertAdjacentHTML(
      'afterbegin',
      `<button type="button" class="cs-pin" data-cspin="1" title="Закрепить наверху" aria-label="Закрепить: ${esc(rowName(r))}" aria-pressed="false">${PIN}</button>`
    );
  }
}
// раздел «Закреплено»: копии строк в том же виде (таблица — с шапкой своего раздела)
function pinDraw(box) {
  const L = pins[cur] || [],
    rows = rowsOf(box),
    on = new Set(L);
  rows.forEach(r => {
    const b = r.querySelector('.cs-pin');
    if (b) {
      b.setAttribute('aria-pressed', String(on.has(r.dataset.cskey)));
      b.title = on.has(r.dataset.cskey) ? 'Открепить' : 'Закрепить наверху';
    }
  });
  const sec = $('.cs-pinned', box),
    got = L.map(k => rows.find(r => r.dataset.cskey === k)).filter(Boolean);
  if (!got.length) {
    sec.hidden = true;
    sec.innerHTML = '';
    return;
  }
  sec.hidden = false;
  const tr = got.filter(r => r.tagName === 'TR'),
    dl = got.filter(r => r.tagName !== 'TR');
  sec.innerHTML =
    `<h3>Закреплено <small class="muted">${got.length}</small></h3>` +
    (dl.length ? `<dl class="cs-c">${dl.map(r => r.outerHTML).join('')}</dl>` : '') +
    tr
      .map(r => {
        const t = r.closest('table');
        return `<table class="${t.className}"><tr>${t.rows[0].innerHTML}</tr>${r.outerHTML}</table>`;
      })
      .join('');
  $$('.cs-pin', sec).forEach(b => {
    b.setAttribute('aria-pressed', 'true');
    b.title = 'Открепить';
  });
  $$('[hidden]', sec).forEach(x => (x.hidden = false));
}
// поиск и выбор раздела: пустые разделы прячутся, «Ничего не найдено» — если не осталось ничего
function filter(box) {
  const q = $('.cs-q', box).value.trim(),
    sel = box.dataset.cssec || '';
  rowsOf(box).forEach(r => (r.hidden = !!q && !smartHit(r.textContent, q)));
  let any = false;
  $$('.cs-body > .cs-s', box).forEach(s => {
    const R = $$('.cs-t tr:not(:first-child), [data-csrow]', s),
      vis = !q || !R.length || R.some(r => !r.hidden);
    s.hidden = (sel && s.dataset.csid !== sel) || !vis || (s.classList.contains('cs-pinned') && !s.firstChild);
    if (!s.hidden && !s.classList.contains('cs-pinned')) any = true;
  });
  $('.cs-empty', box).hidden = any;
  $$('[data-cschip]', box).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cschip === sel)));
}
function mkWin() {
  let w = win();
  if (w) return w;
  w = document.createElement('section');
  w.className = 'qwin cs-win cheat';
  w.dataset.nodock = '1';
  w.setAttribute('role', 'dialog');
  w.setAttribute('aria-label', 'Шпаргалка');
  const g = geo || {},
    W = Math.min(g.w || 560, innerWidth - 16),
    H = Math.min(g.h || Math.round(innerHeight * 0.78), innerHeight - 16),
    X = Math.max(0, Math.min(innerWidth - Math.min(W, 120), g.x != null ? g.x : innerWidth - W - 16)),
    Y = Math.max(0, Math.min(innerHeight - 60, g.y != null ? g.y : 64));
  w.style.cssText = `left:${X}px;top:${Y}px;width:${W}px;height:${H}px;z-index:75`;
  document.body.appendChild(w);
  w.addEventListener('pointerdown', () => (w.style.zIndex = '76'));
  w.addEventListener('pointerdown', e => {
    const hd = e.target.closest('.qw-h');
    if (!hd || e.button !== 0 || e.target.closest('button, select, input') || innerWidth <= 560) return;
    // перетаскивание сдвигом (transform) раз в кадр; left/top пишутся один раз в конце — без пересчета раскладки на каждое движение
    const r = w.getBoundingClientRect(),
      ox = e.clientX - r.left,
      oy = e.clientY - r.top;
    let nx = r.left,
      ny = r.top,
      raf = 0;
    w.classList.add('cs-drag');
    const mv = ev => {
      nx = Math.max(0, Math.min(innerWidth - 80, ev.clientX - ox));
      ny = Math.max(0, Math.min(innerHeight - 40, ev.clientY - oy));
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          w.style.transform = `translate(${Math.round(nx - r.left)}px, ${Math.round(ny - r.top)}px)`;
        });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      cancelAnimationFrame(raf);
      w.style.transform = '';
      w.style.left = Math.round(nx) + 'px';
      w.style.top = Math.round(ny) + 'px';
      w.classList.remove('cs-drag');
      saveGeo();
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  });
  if (window.ResizeObserver) {
    let first = true,
      t = 0;
    new ResizeObserver(() => {
      if (first) return (first = false);
      clearTimeout(t);
      t = setTimeout(saveGeo, 250);
    }).observe(w);
  }
  w.addEventListener('click', ev => {
    const t = ev.target;
    if (t.closest('[data-csx]')) return close();
    const sy = t.closest('[data-cssys]');
    if (sy) return open(null, null, sy.dataset.cssys);
    const ch = t.closest('[data-cschip]');
    if (ch) {
      w.dataset.cssec = w.dataset.cssec === ch.dataset.cschip ? '' : ch.dataset.cschip;
      filter(w);
      $('.cs-body', w).scrollTop = 0;
      return;
    }
    const pn = t.closest('[data-cspin]');
    if (pn) {
      ev.preventDefault();
      const k = pn.closest('[data-cskey]').dataset.cskey,
        L = (pins[cur] = (pins[cur] || []).filter(x => x !== k));
      if (pn.getAttribute('aria-pressed') !== 'true') L.push(k);
      if (window.api && api.kvSet) api.kvSet('cheat-pins', pins);
      pinDraw(w);
      filter(w);
    }
  });
  w.addEventListener('input', ev => ev.target.matches('.cs-q') && filter(w));
  w.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      if (ev.target.matches('.cs-q') && ev.target.value) {
        ev.target.value = '';
        return filter(w);
      }
      close();
    }
  });
  return w;
}
// кнопка, что открыла шпаргалку: после закрытия фокус возвращается к ней
let opener = null;
function close() {
  const w = win();
  if (!w) return;
  saveGeo();
  const back = w.contains(document.activeElement) || document.activeElement === document.body ? opener : null;
  w.remove();
  opener = null;
  if (back && back.isConnected) back.focus();
}
async function open(b, e, eng) {
  const a0 = document.activeElement;
  if (!win() && a0 && a0 !== document.body) opener = a0;
  cur = eng || engHere() || cur;
  if (!SYS.some(x => x[0] === cur)) cur = 'gurps4';
  // справочник АвПП и техники для раздела GURPS: библиотеки грузятся заранее
  if (cur === 'gurps4' && G$.Sys && G$.GURPS4)
    await Promise.all(
      ['gurps4', 'avpp'].map(id =>
        G$.Sys.get(id)
          .then(X => G$.GURPS4.lib(X))
          .catch(() => null)
      )
    );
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
  const w = mkWin(),
    q = ($('.cs-q', w) || {}).value || '';
  w.dataset.cssec = '';
  w.innerHTML =
    `<header class="qw-h"><b class="qw-nm">${icon('shield')}Шпаргалка</b><span class="sp"></span>` +
    `<button type="button" class="x" data-csx="1" title="Закрыть (Esc)" aria-label="Закрыть">${icon('close')}</button></header>` +
    `<div class="cs-top"><span class="cs-tabs" role="tablist" aria-label="Система">${SYS.map(
      ([k, n]) =>
        `<button type="button" role="tab" class="btn sm${k === cur ? '' : ' ghost'}" data-cssys="${k}" aria-selected="${k === cur}">${n}</button>`
    ).join('')}</span>` +
    `<input type="search" class="cs-q" placeholder="Найти: финт, щит, шок…" aria-label="Найти в шпаргалке">` +
    `<div class="cs-chips" role="group" aria-label="Разделы"></div></div>` +
    `<div class="cs-body" data-cseng="${cur}"><section class="cs-s cs-wide cs-pinned" data-csid="pin" hidden></section>${body}` +
    `<p class="muted cs-empty" hidden>Ничего не найдено. Попробуй другое слово или сними выбор раздела.</p>` +
    `<p class="muted small cs-foot">Краткая памятка; полные правила — в книгах системы. Булавка у названия закрепляет строку наверху.${
      cur === 'pf2e'
        ? ' Действия PF2e: Pathfinder Player Core и GM Core, Paizo Inc., лицензия ORC.'
        : cur === 'dnd2024'
          ? ' Действия D&D: по System Reference Document 5.2.1, Wizards of the Coast LLC, лицензия CC BY 4.0.'
          : ''
    }</p></div>`;
  // кнопки разделов — по заголовкам разделов
  const secs = $$('.cs-body > .cs-s:not(.cs-pinned)', w);
  secs.forEach((x, i) => (x.dataset.csid = 's' + i));
  $('.cs-chips', w).innerHTML = secs
    .map(x => {
      const n = secName(x);
      return n ? `<button type="button" class="cs-chip" data-cschip="${x.dataset.csid}" aria-pressed="false">${esc(n)}</button>` : '';
    })
    .join('');
  pinBtns(w);
  pinDraw(w);
  const qi = $('.cs-q', w);
  qi.value = q;
  filter(w);
  qi.focus();
}
// Esc закрывает шпаргалку и когда фокус вне окна (после перетаскивания), если поверх нет обычного окна и фокус не в другом окне
document.addEventListener('keydown', e => {
  const w = win();
  if (e.key !== 'Escape' || !w || document.querySelector('#mdl') || w.contains(e.target)) return;
  if (e.target.closest && e.target.closest('.qwin, input, textarea, select, [contenteditable]')) return;
  close();
});
G$.Qol.act('cheat', open);
const Cheat = { open, close, bands, SYS, pfLoad, actLoad, MECH };
export { Cheat };
