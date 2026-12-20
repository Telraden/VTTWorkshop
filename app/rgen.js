// Генераторы ведущего (просьба автора 20.12.2026: «кучку базовых», «рандомные эффекты», «рандомный лут», «рандомный враг
// с возможностью сразу на стол вынести», «рандомный нпц», «рандомное имя», «и это все в инструменты мастера добавить»).
// Пять генераторов на одних данных: в окне «Таблицы» (rtables.js) и карточкой «Генераторы» экрана ведущего (gmscreen.js).
// Данные — только из приложения: предметы и цены — компендиум системы (Rules.elements, Shop.price), состояния —
// conds.js, погода — виды погоды стола, враги — заготовки кампании, бестиарий ее лора и шаблоны конструктора врагов
// (GURPS и АвПП), имена — библиотека имен (namegen.js). Слова для НИП, мест, таверн и лавок — rgen-data.js.
// Монеты в добыче — условная сумма по ценам вещей из той же выборки, а не таблица из книги (в окне так и написано).
// Итог уходит в чат, как бросок по таблице; «В мои таблицы» сохраняет 20 бросков своей таблицей.
// VTT Workshop © Sardor Isakhodjaev
import { G$, reg } from './reg.js';
import { Dice, esc, icon, toast, uid, clone } from './util.js';
import { Morph } from './ui-morph.js';
import { Lore } from './lore.js';
import { need } from './lazy.js';
import * as W from './rgen-data.js';

reg({ RGen: () => RGen });
const GENS = [
  ['eff', 'Эффект'],
  ['loot', 'Добыча'],
  ['foe', 'Враг'],
  ['npc', 'НИП'],
  ['name', 'Имя'],
];
const SYS = [
  ['gurps4', 'GURPS'],
  ['avpp', 'АвПП'],
  ['dnd2024', 'D&D'],
  ['pf2e', 'PF2e'],
];
const RAR = [
  ['Common', 'обычный'],
  ['Uncommon', 'необычный'],
  ['Rare', 'редкий'],
  ['Very Rare', 'очень редкий'],
  ['Legendary', 'легендарный'],
];
// виды погоды стола (table-fx.js) без чудесных: искры, светлячки, призраки, стаи
const WX = [
  ['rain', 'Дождь'],
  ['snow', 'Снег'],
  ['fog', 'Туман'],
  ['clouds', 'Облака'],
  ['storm', 'Гроза'],
  ['dust', 'Пыльная буря'],
  ['blizzard', 'Метель'],
  ['hail', 'Град'],
  ['wind', 'Ветер'],
  ['ash', 'Пепел'],
];
const WXN = [
  [0.3, 'слабый'],
  [0.6, 'заметный'],
  [0.9, 'сильный'],
];
// группы библиотеки имен — народы для GURPS, у которой своих рас нет
const NAME_RACE = {
  human: 'Человек',
  elf: 'Эльф',
  dwarf: 'Дварф',
  gnome: 'Гном',
  halfling: 'Полурослик',
  orc: 'Орк',
  troll: 'Тролль',
  tauren: 'Таурен',
  draenei: 'Дреней',
  goblin: 'Гоблин',
  undead: 'Нежить',
  tiefling: 'Тифлинг',
  dragonborn: 'Драконорожденный',
};
const st = {
  g: 'eff',
  sys: '',
  eff: 'cond',
  loot: 'pocket',
  tl: 3,
  lvl: 1,
  rar: 'Uncommon',
  foe: 'all',
  pow: 'norm',
  race: '',
  sex: '',
  nm: 'person',
};
let res = null;
const one = L => L[Math.floor(Math.random() * L.length)];
const d = n => 1 + Math.floor(Math.random() * n);

// ---------- кампания и система ----------
function tableNow() {
  const T = G$.Table;
  const N = T && T.now ? T.now() : null;
  return N && N.ts && N.ts.root && N.ts.root.isConnected && !N.ts.player && !N.ts.netp ? N : null;
}
const campNow = o => {
  const N = tableNow();
  return (N && N.store && N.store.camp) || (o && o.camp) || '';
};
function sysDef(camp) {
  const B = camp ? Lore.book(camp) : null,
    s = B && Lore.sysOf ? Lore.sysOf(B) : '';
  return SYS.some(x => x[0] === s) ? s : 'gurps4';
}

// ---------- предметы системы ----------
const IT = {};
const num = v => {
  const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
  return isFinite(n) ? n : 0;
};
const prop = (e, k) => ((e.props || []).find(p => p[0] === k) || [])[1] || '';
const hasCat = (e, re) => (e.cats || []).some(c => re.test(c));
async function items(sys) {
  if (IT[sys]) return IT[sys];
  const S = await G$.Sys.get(sys),
    L = await G$.Rules.elements(S);
  const all = L.filter(e => e.type === 'item' && e.raw).map(e => ({ e, r: e.raw, p: G$.Shop.price(S, e.raw) || 0 }));
  return (IT[sys] = { S, all });
}
const isMagic = x => hasCat(x.e, /^Магические предметы/);
// вещи, которые бывают добычей: без денег, услуг, жилья, ездовых животных и чар
function lootPool(sys, A) {
  return A.all.filter(x => {
    if (x.p <= 0 || isMagic(x)) return false;
    if (hasCat(x.e, /^Money|Услуги|Ездовые животные|Наложение чар|жилье/)) return false;
    if ((sys === 'gurps4' || sys === 'avpp') && x.r.tl != null && num(x.r.tl) > st.tl) return false;
    if (sys === 'pf2e' && num(x.r.lvl) > st.lvl) return false;
    return true;
  });
}
const band = (L, a, b) => {
  const s = [...L].sort((x, y) => x.p - y.p),
    i = Math.floor(s.length * a),
    j = Math.max(i + 1, Math.ceil(s.length * b));
  return s.slice(i, j);
};
const priceTxt = x => prop(x.e, 'Цена') || '';
const itemTxt = x => x.e.name + (priceTxt(x) ? ` (${priceTxt(x)})` : '');
async function genLoot() {
  const A = await items(st.sys),
    P = lootPool(st.sys, A);
  if (!P.length) return { text: 'В данных системы нет подходящих вещей.' };
  let pool, n, k;
  if (st.loot === 'pocket') [pool, n, k] = [band(P, 0, 0.3), d(3), d(6)];
  else if (st.loot === 'foe') [pool, n, k] = [band(P, 0.25, 0.75), d(2), d(6) + d(6)];
  else {
    pool = st.sys === 'pf2e' ? P.filter(x => num(x.r.lvl) >= Math.max(0, st.lvl - 1)) : band(P, 0.7, 0.97);
    if (!pool.length) pool = band(P, 0.7, 1);
    [n, k] = [d(4) + 1, d(6) + d(6) + d(6)];
  }
  const got = Array.from({ length: n }, () => one(pool));
  const lines = got.map(itemTxt);
  if (st.sys === 'dnd2024' && st.loot === 'hoard') {
    const M = A.all.filter(x => isMagic(x) && x.r.rarity === st.rar);
    if (M.length) lines.push(one(M).e.name + ' (' + (RAR.find(r => r[0] === st.rar) || [])[1] + ')');
  }
  // условная сумма: k × нижняя цена выборки, не меньше 1 единицы
  const base = [...pool].sort((a, b) => a.p - b.p)[Math.floor(pool.length * 0.1)].p || 1,
    coins = Math.max(1, Math.round(k * base));
  const S = A.S;
  lines.push(`монеты: ${G$.Shop.fmt(coins)} ${G$.Shop.unit(S)}`);
  const ttl = { pocket: 'Карманы', foe: 'Добыча с врага', hoard: 'Сокровищница' }[st.loot];
  return { title: ttl, text: lines.join('; ') };
}

// ---------- эффекты ----------
async function effPool() {
  if (st.eff === 'cond') {
    const C = G$.Conds,
      L = C ? C.list(C.eng(st.sys)) : [];
    return L.filter(c => !['wounded', 'down', 'dead'].includes(c.id)).map(c => ({ t: c.name + (c.desc ? ': ' + c.desc : ''), cond: c.id }));
  }
  if (st.eff === 'wx') return WX.flatMap(([k, n]) => WXN.map(([v, w]) => ({ t: `${n}, ${w}`, wx: { kind: k, n: v } })));
  const A = await items(st.sys),
    lvlOk = x => st.sys !== 'pf2e' || num(x.r.lvl) <= st.lvl,
    tr = x => (x.r.traits || []).map(String);
  if (st.eff === 'trap') return A.all.filter(x => lvlOk(x) && tr(x).some(t => t === 'snare' || t === 'trap')).map(x => ({ t: itemTxt(x) }));
  // зелья, эликсиры и яды
  return A.all
    .filter(
      x =>
        lvlOk(x) &&
        (hasCat(x.e, /Зелья и эликсиры|^Potion|^Alchemy|^Ointment|^Pastille/) ||
          tr(x).some(t => ['potion', 'elixir', 'poison'].includes(t)))
    )
    .map(x => ({ t: itemTxt(x) }));
}
const EFF = () => [['cond', 'Состояние'], ['wx', 'Погода'], ['brew', 'Зелье или яд'], ...(st.sys === 'pf2e' ? [['trap', 'Ловушка']] : [])];
async function genEff() {
  const L = await effPool();
  if (!L.length) return { text: 'В данных системы для этого ничего нет.' };
  const x = one(L);
  return { title: (EFF().find(e => e[0] === st.eff) || [])[1], text: x.t, wx: x.wx || null };
}

// ---------- враг ----------
async function foePool(camp) {
  const out = [];
  if (st.foe === 'all' || st.foe === 'mook') {
    const L = (G$.TableStore && camp != null ? await G$.TableStore.mooksGet(camp) : []) || [];
    for (const m of L) out.push({ k: 'mook', t: m.name, why: 'заготовка стола', m });
  }
  if ((st.foe === 'all' || st.foe === 'bst') && camp) {
    const { Bestiary: B } = await need('bestiary');
    Object.assign(B.st, { camp, mode: 'gm' });
    for (const e of B.entries())
      if (e.kind === 'beast') out.push({ k: 'bst', t: e.title, why: e.world ? 'бестиарий мира' : 'бестиарий кампании', id: e.id });
  }
  if ((st.foe === 'all' || st.foe === 'tpl') && (st.sys === 'gurps4' || st.sys === 'avpp')) {
    const { FoeMaker: F } = await need('foes'),
      P = F.POWER.find(p => p.id === st.pow) || F.POWER[1];
    for (const t of F.TPL)
      if (!t.ally)
        out.push({ k: 'tpl', t: `${t.name} (${P.name.toLowerCase()})`, why: 'конструктор врагов, ' + t.g, tpl: t.id, pow: P.id });
  }
  return out;
}
async function genFoe(o) {
  const camp = campNow(o),
    L = await foePool(camp);
  if (!L.length)
    return {
      text: camp
        ? 'Врагов нет: заведи заготовки стола или записи бестиария, для GURPS и АвПП есть конструктор врагов.'
        : 'Кампания не выбрана: заготовок и бестиария нет. Для GURPS и АвПП есть конструктор врагов.',
    };
  const x = one(L);
  return { title: 'Враг', text: `${x.t} — ${x.why}`, foe: x, camp };
}
async function foeToTable(x) {
  const N = tableNow();
  if (!N) return toast('Открой стол ведущего: враг ставится на открытую сцену', 'bad');
  if (x.k === 'bst') {
    const { Bestiary: B } = await need('bestiary');
    Object.assign(B.st, { camp: N.store.camp || '', mode: 'gm' });
    return B.spawn(x.id);
  }
  let o;
  if (x.k === 'mook') o = { name: x.m.name, size: 1, side: 'enemy', ...clone(x.m.tok || {}) };
  else {
    const { FoeMaker: F } = await need('foes'),
      r = await F.buildWith({ sys: st.sys, tpl: x.tpl, pow: x.pow });
    o = { name: r.name, size: 1, ...F.tokOf(r) };
  }
  const sc = await G$.Table.addExternal(o);
  toast(`«${o.name}» на столе${sc ? ': сцена «' + sc + '»' : ''}`);
}

// ---------- имена и НИП ----------
const PF2_ANC = { ids: null };
async function races() {
  if (st.sys === 'gurps4') return Object.values(NAME_RACE);
  const A = await items(st.sys),
    L = (await G$.Rules.elements(A.S)).filter(e => e.type === 'race');
  if (st.sys === 'pf2e') {
    if (!PF2_ANC.ids)
      PF2_ANC.ids = new Set(((await api.assetJson('systems/pf2e/lib/ancestries.json').catch(() => [])) || []).map(a => a.id));
    return L.filter(e => PF2_ANC.ids.has(e.id)).map(e => e.name);
  }
  return L.map(e => e.name);
}
// русская часть названия: «Эльф (Elf)» → «Эльф»
const ruName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '');
async function person(sex, race) {
  const N = G$.NameGen;
  await N.load();
  const sx = sex === 'm' || sex === 'f' ? sex : Math.random() < 0.5 ? 'm' : 'f';
  return { name: N.fromLib(sx, race) || N.make('soft'), sx };
}
async function genName() {
  if (st.nm === 'person') {
    const R = await races(),
      race = st.race || one(R) || '',
      p = await person(st.sex, race);
    return { title: 'Имя', text: `${p.name} (${ruName(race).toLowerCase()}, ${p.sx === 'f' ? 'женщина' : 'мужчина'})` };
  }
  if (st.nm === 'place')
    return { title: 'Место', text: Math.random() < 0.6 ? `${one(W.PLACE_A)} ${one(W.PLACE_B)}` : `${one(W.PLACE_C)} ${one(W.PLACE_D)}` };
  if (st.nm === 'tavern') {
    const f = Math.random() < 0.45,
      a = one(W.TAV_ADJ)[f ? 1 : 0];
    return { title: 'Таверна', text: `«${a} ${one(f ? W.TAV_F : W.TAV_M)}»` };
  }
  const kind = one(W.SHOPS),
    tpl = one(W.SHOP_NAME),
    p = await person(/сыновья/.test(tpl) ? 'm' : '', st.race || one(await races()) || ''),
    a = one(W.SHOP_THING);
  let b = one(W.SHOP_THING);
  while (b === a) b = one(W.SHOP_THING);
  const nm = tpl.replace('{имя}', p.name).replace('{вещь}', a).replace('{вещь2}', b.toLowerCase());
  return { title: 'Лавка', text: `${kind[0].toUpperCase() + kind.slice(1)} ${nm}, хозяин — ${p.name}` };
}
async function genNpc(o) {
  const R = await races(),
    race = st.race || one(R) || '',
    p = await person(st.sex, race);
  let job = one(W.JOBS);
  if (st.sys === 'avpp' && Math.random() < 0.3) {
    const A = await items('avpp'),
      pr = (A.S.profs || []).map(x => x.name);
    if (pr.length) job = `ремесленник (${one(pr)})`;
  }
  const n = { name: p.name, race: ruName(race), sx: p.sx, job, trait: one(W.TRAITS), motive: one(W.MOTIVES), look: one(W.LOOKS) };
  return {
    title: 'НИП',
    text: `${n.name} — ${n.race.toLowerCase()}, ${n.sx === 'f' ? 'женщина' : 'мужчина'}, ${n.job}. Характер: ${n.trait}. Мотив: ${n.motive}. Примета: ${n.look}.`,
    npc: n,
    camp: campNow(o),
  };
}
function npcToChron(n, camp) {
  const B = camp ? Lore.book(camp) : null;
  if (!B) return toast('Выбери кампанию: НИП записывается в ее хронику', 'bad');
  const c = (B.chron = B.chron || {});
  c.npcs = Array.isArray(c.npcs) ? c.npcs : [];
  c.npcs.push({
    id: uid(),
    name: n.name,
    role: n.job,
    faction: '',
    status: 'alive',
    tags: [n.race].filter(Boolean),
    bio: `Характер: ${n.trait}. Мотив: ${n.motive}. Примета: ${n.look}.`,
    notes: '',
    gm: true,
    looks: [],
  });
  Lore.save();
  toast(`«${n.name}» в хронике кампании «${B.name}»: раздел «Персонажи и НИП»`);
}

// ---------- бросок ----------
const RUN = { eff: genEff, loot: genLoot, foe: genFoe, npc: genNpc, name: genName };
async function roll(o, chat = true) {
  const r = await RUN[st.g](o);
  if (chat && G$.Chat && r.title) await G$.Chat.add({ kind: 'sys', who: 'Генератор: ' + r.title, text: r.text, vis: Dice.vis || 'open' });
  return r;
}
// 20 бросков с теми же настройками — своей таблицей (повторы сливаются в вес)
async function toTable(o) {
  const W2 = new Map();
  let ttl = '';
  for (let i = 0; i < 20; i++) {
    const r = await RUN[st.g](o);
    if (!r.title) return toast(r.text, 'bad');
    ttl = r.title;
    W2.set(r.text, (W2.get(r.text) || 0) + 1);
  }
  const name = `${ttl} (${(SYS.find(s => s[0] === st.sys) || [])[1] || ''})`,
    tb = await G$.RTables.add(name, [...W2].map(([t, w]) => `${w} | ${t}`).join('\n'));
  toast(`Таблица «${tb.name}» в списке «Таблицы»: строки можно править`);
  return tb;
}

// ---------- окно ----------
const opt = (k, L, v) =>
  `<select data-rgo="${k}">${L.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(v) ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
const lab = (t, html) => `<label class="f">${esc(t)}${html}</label>`;
async function optsHtml() {
  const g = st.g,
    L = [lab('Система', opt('sys', SYS, st.sys))];
  const lvl = lab('Уровень', `<input type="number" min="0" max="20" data-rgo="lvl" value="${st.lvl}">`);
  if (g === 'eff') {
    if (!EFF().some(e => e[0] === st.eff)) st.eff = 'cond';
    L.push(lab('Что', opt('eff', EFF(), st.eff)));
    if (st.sys === 'pf2e' && st.eff !== 'cond' && st.eff !== 'wx') L.push(lvl);
  }
  if (g === 'loot') {
    L.push(
      lab(
        'Где',
        opt(
          'loot',
          [
            ['pocket', 'Карманы'],
            ['foe', 'Добыча с врага'],
            ['hoard', 'Сокровищница'],
          ],
          st.loot
        )
      )
    );
    if (st.sys === 'gurps4' || st.sys === 'avpp')
      L.push(lab('ТУ не выше', `<input type="number" min="0" max="12" data-rgo="tl" value="${st.tl}">`));
    if (st.sys === 'pf2e') L.push(lvl);
    if (st.sys === 'dnd2024' && st.loot === 'hoard') L.push(lab('Магический предмет', opt('rar', RAR, st.rar)));
  }
  if (g === 'foe') {
    const src = [
      ['all', 'Все'],
      ['mook', 'Заготовки стола'],
      ['bst', 'Бестиарий'],
      ...(st.sys === 'gurps4' || st.sys === 'avpp' ? [['tpl', 'Конструктор врагов']] : []),
    ];
    if (!src.some(x => x[0] === st.foe)) st.foe = 'all';
    L.push(lab('Откуда', opt('foe', src, st.foe)));
    if ((st.sys === 'gurps4' || st.sys === 'avpp') && (st.foe === 'all' || st.foe === 'tpl')) {
      const { FoeMaker: F } = await need('foes');
      L.push(
        lab(
          'Сила',
          opt(
            'pow',
            F.POWER.map(p => [p.id, p.name]),
            st.pow
          )
        )
      );
    }
  }
  if (g === 'name') {
    L.push(
      lab(
        'Что',
        opt(
          'nm',
          [
            ['person', 'Имя'],
            ['place', 'Место'],
            ['tavern', 'Таверна'],
            ['shop', 'Лавка'],
          ],
          st.nm
        )
      )
    );
  }
  if (g === 'npc' || (g === 'name' && (st.nm === 'person' || st.nm === 'shop'))) {
    const R = await races();
    if (st.race && !R.includes(st.race)) st.race = '';
    L.push(lab('Народ', opt('race', [['', 'любой'], ...R.map(r => [r, ruName(r)])], st.race)));
    if (g === 'npc' || st.nm === 'person')
      L.push(
        lab(
          'Пол',
          opt(
            'sex',
            [
              ['', 'любой'],
              ['m', 'мужской'],
              ['f', 'женский'],
            ],
            st.sex
          )
        )
      );
  }
  return L.join('');
}
function resHtml() {
  if (!res || res.g !== st.g) return '';
  const r = res.r,
    act = [];
  if (r.foe) act.push(`<button type="button" class="btn sm" data-rg="foetable">${icon('u-table')}На стол</button>`);
  if (r.npc) {
    act.push(`<button type="button" class="btn sm" data-rg="npcchron">${icon('u-chronicle')}В хронику</button>`);
    act.push(`<button type="button" class="btn ghost sm" data-rg="npctable">${icon('u-table')}На стол</button>`);
  }
  if (r.wx) act.push(`<button type="button" class="btn sm" data-rg="wx">Включить на сцене</button>`);
  return `<p class="rgen-t">${r.title ? `<b>${esc(r.title)}:</b> ` : ''}${esc(r.text)}</p>${act.length ? `<div class="row gap wrap">${act.join('')}</div>` : ''}`;
}
async function html(o = {}) {
  const note = {
    loot: 'Вещи и цены — из компендиума системы. Монеты — условная сумма по ценам этих вещей, не таблица из книги.',
    foe: 'Враги — заготовки стола и бестиарий кампании, для GURPS и АвПП еще шаблоны конструктора врагов.',
    eff: 'Состояния — из списка состояний системы, погода — виды погоды стола, зелья и яды — из компендиума.',
    npc: 'Имя — из библиотеки имен по народу и полу, народы — из данных системы.',
    name: '',
  }[st.g];
  return (
    (o.noTabs
      ? ''
      : `<div class="rgen-tabs" role="tablist" aria-label="Генераторы">${GENS.map(
          ([k, n]) =>
            `<button type="button" role="tab" class="btn ghost sm${k === st.g ? ' on' : ''}" aria-selected="${k === st.g}" data-rg="tab" data-g="${k}">${n}</button>`
        ).join('')}</div>`) +
    `<div class="frow rgen-o">${await optsHtml()}</div>` +
    `<div class="row gap wrap"><button type="button" class="btn" data-rg="roll">${icon('dice')}Бросить</button>` +
    `<button type="button" class="btn ghost sm" data-rg="tbl" data-tip="20 бросков с этими настройками — своей таблицей в списке «Таблицы»">В мои таблицы</button></div>` +
    `<div class="rgen-res" aria-live="polite">${resHtml()}</div>` +
    (note ? `<p class="muted small">${esc(note)}</p>` : '')
  );
}
async function draw(root) {
  if (!root.isConnected) return;
  Morph.html(root, await html(root._o));
}
// root — пустой блок; o.camp — кампания экрана ведущего, когда стол закрыт; o.g — какой генератор открыть;
// o.noTabs — без своего ряда вкладок (в окне «Таблицы» генераторы выбираются списком слева)
async function mount(root, o = {}) {
  if (o.g && RUN[o.g]) st.g = o.g;
  if (!st.sys) st.sys = sysDef(campNow(o));
  root.classList.add('rgen');
  if (!root._rg) {
    root._rg = 1;
    root.addEventListener('change', async e => {
      const k = e.target.dataset.rgo;
      if (!k) return;
      st[k] = ['lvl', 'tl'].includes(k) ? Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0))) : e.target.value;
      if (k === 'sys') st.race = '';
      await draw(root);
    });
    root.addEventListener('click', async e => {
      const b = e.target.closest('[data-rg]');
      if (!b) return;
      const k = b.dataset.rg;
      try {
        if (k === 'tab') st.g = b.dataset.g;
        else if (k === 'roll') res = { g: st.g, r: await roll(root._o) };
        else if (k === 'tbl') await toTable(root._o);
        else if (k === 'foetable' && res && res.r.foe) await foeToTable(res.r.foe);
        else if (k === 'npcchron' && res && res.r.npc) npcToChron(res.r.npc, res.r.camp || campNow(root._o));
        else if (k === 'npctable' && res && res.r.npc) {
          if (!tableNow()) return toast('Открой стол ведущего: НИП ставится на открытую сцену', 'bad');
          const sc = await G$.Table.addExternal({ name: res.r.npc.name, size: 1, side: 'neutral' });
          toast(`«${res.r.npc.name}» на столе${sc ? ': сцена «' + sc + '»' : ''}`);
        } else if (k === 'wx' && res && res.r.wx) {
          const N = tableNow();
          if (!N || !N.sc) return toast('Открой стол ведущего: погода включается на открытой сцене', 'bad');
          N.sc.weather = { ...(N.sc.weather || {}), ...res.r.wx };
          const K = G$.Table.kit || {};
          if (K.save) K.save();
          if (K.draw) K.draw();
          toast('Погода на сцене: ' + res.r.text);
        }
      } catch (err) {
        console.error(err);
        toast('Не получилось: ' + (err && err.message ? err.message : err), 'bad');
      }
      await draw(root);
    });
  }
  root._o = o;
  await draw(root);
}
const RGen = { mount, roll, GENS, st, _items: items };
export { RGen };
