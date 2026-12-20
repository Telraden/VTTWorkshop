// Конструктор врагов для GURPS и АвПП: раса (своя, из сеттинга или собранная тут же), шаблон врага, сила.
// Враг создается полноценным персонажем (атрибуты, черты, навыки, снаряжение из библиотеки), поэтому на столе
// у него работают атака и защиты. Можно также сохранить его заготовкой статиста.
// Шаблоны — условные заготовки приложения, а не цифры из книг.
import { G$, reg } from './reg.js';
import { HTM, esc, uid, toast, clone, icon } from './util.js';
import { charSide } from './token-side.js';
import { Chars } from './data-io.js';
import { capOf, gurpsSystems, SysMeta } from './sys-ui.js';

// стоимость навыка по сложности и уровню относительно атрибута (Basic Set, с. 170)
const ptsFor = (diff, rel) => {
  const r0 = { e: 0, a: -1, h: -2, vh: -3 }[diff] ?? -1,
    s = rel - r0;
  return s <= 0 ? 1 : s === 1 ? 2 : s === 2 ? 4 : 4 * (s - 1);
};
// T: [имя черты, уровни, [модификаторы]]; K: [навык, уровень относительно атрибута, специализация]; E: [предмет, кол-во]
const UNDEAD = [["Doesn't Breathe"], ["Doesn't Eat or Drink"], ["Doesn't Sleep"], ['High Pain Threshold'], ['Unfazeable']];
const TPL = [
  // животные
  {
    g: 'Животные',
    id: 'wolf',
    name: 'Волк',
    a: { st: 10, dx: 12, iq: 4, ht: 12 },
    per: 14,
    move: 9,
    tag: 'зверь',
    T: [['Sharp Teeth'], ['Discriminatory Smell'], ['Night Vision', 2], ['Horizontal'], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 2],
      ['Tracking', 2],
      ['Stealth', 1],
    ],
  },
  {
    g: 'Животные',
    id: 'bear',
    name: 'Медведь',
    a: { st: 18, dx: 10, iq: 4, ht: 13 },
    per: 12,
    move: 7,
    sm: 1,
    tag: 'зверь',
    T: [['Sharp Claws'], ['Sharp Teeth'], ['Damage Resistance', 2], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 2],
      ['Wrestling', 1],
    ],
  },
  {
    g: 'Животные',
    id: 'boar',
    name: 'Кабан',
    a: { st: 14, dx: 10, iq: 4, ht: 13 },
    per: 12,
    move: 8,
    tag: 'зверь',
    T: [['Sharp Teeth'], ['Damage Resistance', 1], ['Horizontal'], ['No Fine Manipulators'], ['Cannot Speak'], ['Hard to Kill', 2]],
    K: [['Brawling', 2]],
  },
  {
    g: 'Животные',
    id: 'cat',
    name: 'Большая кошка',
    a: { st: 14, dx: 13, iq: 4, ht: 12 },
    per: 14,
    move: 10,
    tag: 'зверь',
    T: [['Sharp Claws'], ['Sharp Teeth'], ['Night Vision', 5], ['Horizontal'], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 3],
      ['Stealth', 2],
      ['Jumping', 1],
    ],
  },
  {
    g: 'Животные',
    id: 'raptor',
    name: 'Хищная птица',
    a: { st: 6, dx: 13, iq: 4, ht: 11 },
    per: 15,
    move: 12,
    sm: -2,
    tag: 'зверь',
    T: [['Flight'], ['Talons'], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 2],
      ['Observation', 2],
    ],
  },
  {
    g: 'Животные',
    id: 'snake',
    name: 'Змея',
    a: { st: 6, dx: 12, iq: 3, ht: 11 },
    per: 12,
    move: 4,
    sm: -1,
    tag: 'зверь',
    T: [['Sharp Teeth'], ['No Legs (Slithers)'], ['Horizontal'], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 2],
      ['Stealth', 2],
    ],
  },
  // звери и чудовища
  {
    g: 'Звери и чудовища',
    id: 'brute',
    name: 'Чудовище',
    a: { st: 20, dx: 10, iq: 6, ht: 14 },
    per: 10,
    sm: 1,
    tag: 'чудовище',
    T: [['Sharp Claws'], ['Damage Resistance', 2], ['Extra Hit Points', 4], ['High Pain Threshold']],
    K: [
      ['Brawling', 2],
      ['Intimidation', 1],
    ],
  },
  {
    g: 'Звери и чудовища',
    id: 'spider',
    name: 'Гигантский паук',
    a: { st: 14, dx: 12, iq: 3, ht: 12 },
    per: 12,
    move: 8,
    sm: 1,
    tag: 'чудовище',
    T: [['Sharp Teeth'], ['Damage Resistance', 2], ['Extra Legs'], ['Horizontal'], ['No Fine Manipulators'], ['Cannot Speak']],
    K: [
      ['Brawling', 2],
      ['Stealth', 2],
    ],
  },
  {
    g: 'Звери и чудовища',
    id: 'troll',
    name: 'Лесной великан',
    a: { st: 22, dx: 9, iq: 7, ht: 14 },
    per: 10,
    sm: 2,
    tag: 'чудовище',
    T: [['Extra Hit Points', 6], ['Damage Resistance', 3], ['High Pain Threshold']],
    K: [
      ['Two-Handed Axe/Mace', 1],
      ['Brawling', 1],
    ],
    E: [['Maul']],
  },
  // нежить
  {
    g: 'Нежить',
    id: 'skeleton',
    name: 'Скелет',
    a: { st: 11, dx: 11, iq: 8, ht: 10 },
    tag: 'нежить',
    T: [...UNDEAD, ['Injury Tolerance', 0, ['No Blood', 'No Brain', 'No Vitals', 'Unliving']], ['Indomitable']],
    K: [
      ['Shortsword', 1],
      ['Shield', 1],
    ],
    E: [['Shortsword'], ['Small Shield']],
  },
  {
    g: 'Нежить',
    id: 'zombie',
    name: 'Зомби',
    a: { st: 13, dx: 9, iq: 6, ht: 12 },
    move: -2,
    tag: 'нежить',
    T: [...UNDEAD, ['Injury Tolerance', 0, ['No Brain', 'Unliving']], ['Extra Hit Points', 4]],
    K: [
      ['Brawling', 1],
      ['Wrestling', 1],
    ],
  },
  {
    g: 'Нежить',
    id: 'ghoul',
    name: 'Упырь',
    a: { st: 12, dx: 12, iq: 8, ht: 12 },
    per: 12,
    tag: 'нежить',
    T: [...UNDEAD, ['Sharp Claws'], ['Sharp Teeth'], ['Injury Tolerance', 0, ['Unliving']], ['Night Vision', 5]],
    K: [
      ['Brawling', 2],
      ['Stealth', 2],
    ],
  },
  {
    g: 'Нежить',
    id: 'abom',
    name: 'Поганище',
    a: { st: 22, dx: 9, iq: 6, ht: 14 },
    sm: 1,
    tag: 'нежить',
    T: [...UNDEAD, ['Injury Tolerance', 0, ['No Brain', 'Unliving']], ['Extra Hit Points', 10], ['Damage Resistance', 2]],
    K: [
      ['Two-Handed Axe/Mace', 1],
      ['Wrestling', 1],
    ],
    E: [['Great Axe']],
  },
  {
    g: 'Нежить',
    id: 'ghost',
    name: 'Призрак',
    a: { st: 8, dx: 12, iq: 10, ht: 10 },
    per: 12,
    tag: 'нежить',
    T: [...UNDEAD, ['Insubstantiality'], ['Flight']],
    K: [
      ['Intimidation', 2],
      ['Stealth', 2],
    ],
  },
  // бойцы
  {
    g: 'Бойцы',
    id: 'sword',
    name: 'Щит и одноручное',
    a: { st: 11, dx: 11, iq: 10, ht: 11 },
    tag: 'боец',
    K: [
      ['Broadsword', 1],
      ['Shield', 1],
      ['Brawling', 0],
    ],
    E: [['Broadsword'], ['Medium Shield'], ['Leather Armor'], ['Pot-Helm']],
  },
  {
    g: 'Бойцы',
    id: 'great',
    name: 'Двуручник',
    a: { st: 12, dx: 11, iq: 10, ht: 11 },
    tag: 'боец',
    K: [
      ['Two-Handed Sword', 1],
      ['Brawling', 0],
    ],
    E: [['Greatsword'], ['Mail Shirt'], ['Pot-Helm']],
  },
  {
    g: 'Бойцы',
    id: 'axe',
    name: 'Двуручный топор',
    a: { st: 12, dx: 10, iq: 10, ht: 12 },
    tag: 'боец',
    K: [
      ['Two-Handed Axe/Mace', 1],
      ['Brawling', 0],
    ],
    E: [['Great Axe'], ['Leather Armor']],
  },
  {
    g: 'Бойцы',
    id: 'spear',
    name: 'Копейщик',
    a: { st: 11, dx: 11, iq: 10, ht: 11 },
    tag: 'боец',
    K: [
      ['Spear', 1],
      ['Shield', 0],
    ],
    E: [['Spear'], ['Medium Shield'], ['Leather Armor']],
  },
  {
    g: 'Бойцы',
    id: 'bow',
    name: 'Лучник',
    a: { st: 10, dx: 12, iq: 10, ht: 10 },
    per: 12,
    tag: 'стрелок',
    K: [
      ['Bow', 2],
      ['Knife', 0],
    ],
    E: [['Regular Bow'], ['Arrow', 20], ['Large Knife'], ['Leather Armor']],
  },
  {
    g: 'Бойцы',
    id: 'xbow',
    name: 'Арбалетчик',
    a: { st: 11, dx: 11, iq: 10, ht: 11 },
    tag: 'стрелок',
    K: [
      ['Crossbow', 2],
      ['Shortsword', 0],
    ],
    E: [['Crossbow'], ['Crossbow Bolt', 20], ['Shortsword'], ['Leather Armor']],
  },
  {
    g: 'Бойцы',
    id: 'rogue',
    name: 'Разбойник',
    a: { st: 10, dx: 12, iq: 10, ht: 10 },
    tag: 'боец',
    K: [
      ['Shortsword', 1],
      ['Knife', 2],
      ['Stealth', 2],
    ],
    E: [['Shortsword'], ['Large Knife'], ['Leather Jacket']],
  },
  {
    g: 'Бойцы',
    id: 'leader',
    name: 'Предводитель',
    a: { st: 12, dx: 12, iq: 11, ht: 12 },
    tag: 'боец',
    T: [['Combat Reflexes']],
    K: [
      ['Broadsword', 2],
      ['Shield', 2],
      ['Leadership', 1],
      ['Tactics', 1],
    ],
    E: [['Thrusting Broadsword'], ['Medium Shield'], ['Mail Hauberk'], ['Pot-Helm']],
  },
  {
    g: 'Бойцы',
    id: 'mage',
    name: 'Заклинатель',
    a: { st: 9, dx: 10, iq: 13, ht: 10 },
    tag: 'заклинатель',
    T: [['Magery', 2]],
    K: [['Staff', 1]],
    S: [
      ['Fireball', 4],
      ['Create Fire', 1],
      ['Ignite Fire', 1],
      ['Shape Fire', 1],
    ],
    E: [['Quarterstaff']],
  },
  // союзники АвПП: шаблон существа из allies.json (бес чернокнижника); цифры и черты — оттуда, сила и раса не применяются
  { g: 'Союзники АвПП', id: 'ally-бес', name: 'Бес (союзник чернокнижника, 25%)', ally: 'бес', tag: 'союзник' },
];
// сила: поправка к ЛВ, СЛ, ЗД; к навыкам; что добавляется
const POWER = [
  { id: 'weak', name: 'Слабый', a: -1, k: -1 },
  { id: 'norm', name: 'Обычный', a: 0, k: 0 },
  { id: 'vet', name: 'Опытный', a: 1, k: 1 },
  { id: 'elite', name: 'Элитный', a: 2, k: 2, T: [['Combat Reflexes']] },
  { id: 'boss', name: 'Главарь', a: 3, k: 3, T: [['Combat Reflexes'], ['High Pain Threshold'], ['Extra Hit Points', 5]] },
];
// короткие подписи встроенных систем; установленные из пакета — по имени из system.json
const SYS_NAME = { gurps4: 'GURPS 4e', avpp: 'АвПП' };
const st = { sys: 'gurps4', race: '', tpl: 'sword', pow: 'norm', name: '', cr: { name: '', st: 0, dx: 0, iq: 0, ht: 0, traits: '' } };

const find = (L, n) => (L || []).find(x => x.name === n) || (L || []).find(x => String(x.name || '').startsWith(n + ' ('));
async function build() {
  const S = await G$.Sys.get(st.sys),
    G = G$.GURPS4,
    L = await G.lib(S),
    T0 = TPL.find(x => x.id === st.tpl) || TPL[0],
    T = T0.ally && !capOf(st.sys, 'classes') ? TPL[0] : T0,
    P = POWER.find(x => x.id === st.pow) || POWER[1],
    miss = [],
    d = { total: 0, tl: 3, attrs: {}, traits: [], skills: [], spells: [], equip: [] };
  if (T.ally) {
    const R = G.buildAlly(S, T.ally);
    if (R) return { S, d: R.d, name: st.name || R.A.name, miss: R.miss, T: { ...T, tag: R.tags.join(', ') }, P, ally: R };
  }
  const A = { ...T.a };
  for (const k of ['st', 'dx', 'ht']) A[k] += P.a;
  const cr = st.race === 'custom' ? st.cr : null;
  if (cr) for (const k of ['st', 'dx', 'iq', 'ht']) A[k] += Number(cr[k]) || 0;
  for (const k of ['st', 'dx', 'iq', 'ht']) d.attrs[k] = A[k] - 10;
  if (T.per) d.attrs.per = T.per - A.iq;
  if (T.move) d.attrs.move = T.move > 0 && T.move > 3 ? T.move - Math.floor((A.dx + A.ht) / 4) : T.move;
  if (T.sm) d.sm = T.sm;
  // раса сеттинга (АвПП): черты расового шаблона
  if (capOf(st.sys, 'classes') && st.race && st.race !== 'custom' && G.applyOrigin) {
    d.origin = { race: st.race };
    G.applyOrigin(S, d);
  }
  const addT = ([n, lv, mods]) => {
    const x = find(L.traits, n);
    if (!x) return miss.push(n);
    const o = clone(x);
    delete o.src;
    o.id = uid();
    if (lv) o.levels = lv;
    if (mods) for (const m of o.mods || []) m.on = mods.includes(m.name);
    // природное оружие (Basic Set, с. 42, 91): укус, когти, когти-кинжалы — по Драке, без парирования укусом
    const NAT = {
      'Sharp Teeth': ['укус', 'thr-1 cut', 'No'],
      'Sharp Claws': ['когти', 'thr-1 cut', '0'],
      'Blunt Claws': ['когти', 'thr cr', '0'],
      Talons: ['когти-кинжалы', 'thr-1 cut', '0'],
    }[o.name];
    if (NAT) o.ru = o.ru || G.ruName(S, 't', o);
    if (NAT && !(o.weapons || []).length)
      o.weapons = [
        { usage: NAT[0], damage: NAT[1], reach: 'C', parry: NAT[2], defaults: [{ type: 'dx' }, { type: 'skill', name: 'Brawling' }] },
      ];
    d.traits = d.traits.filter(t => t.name !== o.name || !lv);
    d.traits.push(o);
  };
  [...(T.T || []), ...(P.T || [])].forEach(addT);
  if (cr)
    String(cr.traits || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(n => {
        const x = (L.traits || []).find(t => [t.name, G.ruName(S, 't', t)].some(v => String(v || '').toLowerCase() === n.toLowerCase()));
        if (x) addT([x.name]);
        else miss.push(n);
      });
  for (const [n, rel, spec] of T.K || []) {
    const x = find(L.skills, n);
    if (!x) {
      miss.push(n);
      continue;
    }
    const o = clone(x);
    delete o.src;
    o.id = uid();
    if (spec) o.specialization = spec;
    const diff = String(o.difficulty || 'dx/a').split('/')[1] || 'a';
    o.points = ptsFor(diff, rel + P.k);
    d.skills.push(o);
  }
  for (const [n, p] of T.S || []) {
    const x = find(L.spells, n);
    if (!x) {
      miss.push(n);
      continue;
    }
    const o = clone(x);
    delete o.src;
    o.id = uid();
    o.points = p + Math.max(0, P.k);
    d.spells.push(o);
  }
  for (const [n, q] of T.E || []) {
    // в сеттинге вещь GURPS может быть заменена своей (АвПП: rules.gurpsEquip.alias, «Greatsword» → «Клеймор»)
    const al = ((((L.setting || {}).rules || {}).gurpsEquip || {}).alias || {})[n],
      x =
        (L.equipment || []).find(y => y.name === n) ||
        (L.equipment || []).find(y => y.en === n) ||
        (al && (L.equipment || []).find(y => y.name === al));
    if (!x) {
      miss.push(n);
      continue;
    }
    const o = clone(x);
    delete o.src;
    o.id = uid();
    // боеприпасы сеттинга продаются пачками («Стрелы, 20 шт»)
    const pk = x.name !== n && /, (\d+) шт/.exec(x.name);
    o.qty = pk ? Math.max(1, Math.ceil((q || 1) / Number(pk[1]))) : q || 1;
    o.equipped = true;
    d.equip.push(o);
  }
  const name = st.name || (cr && cr.name ? cr.name + ': ' : '') + T.name + (P.id === 'norm' ? '' : ` (${P.name.toLowerCase()})`);
  return { S, d, name, miss, T, P };
}
function block(r) {
  const G = G$.GURPS4,
    K = G.calc(r.d),
    D = G.defOf ? G.defOf(r.S, r.d) : {},
    W = G.weapons(r.d, K);
  return HTM`<div class="fm-st"><h3>${esc(r.name)}</h3>\
    <p class="fm-a"><b>СЛ</b> ${K.st} <b>ЛВ</b> ${K.dx} <b>ИН</b> ${K.iq} <b>ЗД</b> ${K.ht} · <b>ЕЖ</b> ${K.hp} <b>ЕУ</b> ${K.fp} <b>Воля</b> ${K.will} <b>Восп</b> ${K.per}</p>\
    <p class="fm-a"><b>Скорость</b> ${K.bs} <b>Ход</b> ${K.move} <b>Уклонение</b> ${K.dodge}${D.parry != null ? ` <b>Парирование</b> ${D.parry}` : ''}${D.block != null ? ` <b>Блок</b> ${D.block}` : ''}${
      r.d.sm ? ` <b>МР</b> ${r.d.sm > 0 ? '+' : ''}${r.d.sm}` : ''
    }</p>\
    ${r.ally ? `<p class="small muted">Союзник на ${r.ally.A.pct}% очков героя: ${r.ally.budget} из базы ${r.ally.base} (${r.ally.spent} потрачено, ${r.ally.budget - r.ally.spent} свободно). Цена черты «Союзник»: 25% — 1 очко, постоянно — ×4 = 4.</p>` : ''}    ${W.length ? `<ul class="fm-w">${W.map(w => `<li>${esc(G.ruName(r.S, 'e', { name: w.item }) || w.item)}${w.usage ? ' (' + esc((G.usageRu ? G.usageRu(w.usage, r.S) : w.usage).replace(/Shield Bash/i, 'удар щитом')) + ')' : ''}: ${w.skill ?? '—'}, ${esc(G.dmgRu ? G.dmgRu(w.damage || '') : w.damage || '')}</li>`).join('')}</ul>` : ''}\
    <p class="small muted">${[...r.d.traits.map(t => (t.ru || G.ruName(r.S, 't', t) || t.name) + (t.levels ? ' ' + t.levels : '')), ...r.d.skills.map(k => `${G.ruName(r.S, 's', k)} ${G.skillLevel(r.d, k, K).lvl}`)].map(esc).join(', ')}</p>${
      r.miss.length ? `<p class="small bad">Нет в библиотеке: ${esc(r.miss.join(', '))}</p>` : ''
    }</div>`;
}
async function form() {
  const X = capOf(st.sys, 'classes') ? (await G$.GURPS4.lib(await G$.Sys.get(st.sys))).setting : null,
    races = X ? X.races : [],
    groups = [...new Set(TPL.filter(t => !t.ally || capOf(st.sys, 'classes')).map(t => t.g))];
  const r = await build();
  return HTM`<h2>Конструктор врагов</h2><div class="fm"><div class="fm-l">\
    <label class="f">Система<select data-fm="sys">${gurpsSystems()
      .map(id => `<option value="${id}"${st.sys === id ? ' selected' : ''}>${esc(SYS_NAME[id] || SysMeta.get(id).name)}</option>`)
      .join('')}</select></label>\
    <label class="f">Раса<select data-fm="race"><option value="">без расы</option>${races
      .map(x => `<option value="${esc(x.id)}"${st.race === x.id ? ' selected' : ''}>${esc(x.name)}</option>`)
      .join('')}<option value="custom"${st.race === 'custom' ? ' selected' : ''}>своя раса…</option></select></label>\
    ${
      st.race === 'custom'
        ? HTM`<div class="fm-cr"><label class="f sm">Название<input data-fmc="name" value="${esc(st.cr.name)}"></label>${[
            'st',
            'dx',
            'iq',
            'ht',
          ]
            .map(
              k =>
                `<label class="f sm">${{ st: 'СЛ', dx: 'ЛВ', iq: 'ИН', ht: 'ЗД' }[k]} ±<input type="number" data-fmc="${k}" value="${Number(st.cr[k]) || 0}"></label>`
            )
            .join(
              ''
            )}<label class="f sm fm-tr">Черты через запятую<input data-fmc="traits" value="${esc(st.cr.traits)}" placeholder="Адаптация к темноте, Высокий болевой порог"></label></div>`
        : ''
    }\
    <label class="f">Шаблон<select data-fm="tpl">${groups
      .map(
        g =>
          `<optgroup label="${esc(g)}">${TPL.filter(t => t.g === g)
            .map(t => `<option value="${t.id}"${st.tpl === t.id ? ' selected' : ''}>${esc(t.name)}</option>`)
            .join('')}</optgroup>`
      )
      .join('')}</select></label>\
    <label class="f">Сила<select data-fm="pow">${POWER.map(p => `<option value="${p.id}"${st.pow === p.id ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>\
    <label class="f">Имя<input data-fm="name" value="${esc(st.name)}" placeholder="${esc(r.name)}"></label>\
    <div class="row gap"><button type="button" class="btn" data-fmgo="char">Создать врага</button><button type="button" class="btn ghost" data-fmgo="mook">Заготовка статиста</button></div>\
    <p class="small muted">Враг создается персонажем: на столе у него работают атака и защиты. Заготовка статиста — только хиты и защиты.</p>\
    ${last ? `<div class="fm-done row gap wrap"><span>Создан: <b>${esc(last.name)}</b></span><button type="button" class="btn sm" data-fmgo="place">${icon('plus')}Поставить на стол</button><button type="button" class="btn ghost sm" data-fmgo="sheet">Открыть лист</button></div>` : ''}</div><div class="fm-r">${block(r)}</div></div>`;
}
let box = null,
  // последний созданный враг: для кнопок «Поставить на стол» и «Открыть лист»
  last = null;
// содержимое окна — в своей обертке: крестик окна (.mdl-x) при перерисовке остается на месте
async function redraw() {
  const w = box && box.isConnected && box.querySelector('.fm-wrap');
  if (w) w.innerHTML = await form();
}
async function open() {
  const R = G$.Rules;
  if (!R || !R.modal) return;
  last = null;
  box = R.modal('<div class="fm-wrap"><p class="muted">Загрузка…</p></div>', 'wide');
  await redraw();
  box.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.fm) {
      st[t.dataset.fm] = t.value;
      // раса сеттинга есть только у системы с расами и классами (АвПП)
      if (t.dataset.fm === 'sys' && !capOf(t.value, 'classes') && st.race !== 'custom') st.race = '';
      await redraw();
    }
    if (t.dataset.fmc) {
      st.cr[t.dataset.fmc] = t.value;
      await redraw();
    }
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-fmgo]');
    if (!b) return;
    if (b.dataset.fmgo === 'place' && last) {
      if (!G$.Table || !G$.Table.addExternal) return toast('Стол недоступен', 'bad');
      const sc = await G$.Table.addExternal({ name: last.name, charId: last.id, size: 1, ...charSide(last) });
      return toast(`«${last.name}» на столе${sc ? ': сцена «' + sc + '»' : ''}`);
    }
    if (b.dataset.fmgo === 'sheet' && last) {
      G$.Rules.close && G$.Rules.close();
      return G$.go('char', { charId: last.id, tab: 'sheet', char: null });
    }
    const r = await build();
    if (b.dataset.fmgo === 'char') {
      const camp = (G$.state && G$.state.homeCamp) || '';
      const c = {
        id: uid(),
        name: r.name,
        system: st.sys,
        data: r.d,
        fields: {},
        npc: true,
        tags: r.ally ? ['Союзник', ...r.ally.A.tags.filter(x => x !== 'Союзник')] : ['Враг', r.T.tag],
        ...(camp ? { campId: camp } : {}),
      };
      await Chars.save(c);
      last = c;
      toast(`${r.ally ? 'Союзник' : 'Враг'} «${r.name}» создан`);
      await redraw();
    } else {
      const tok = tokOf(r, st.race);
      // заготовки — свои у кампании открытого стола (table-store.js)
      const TSt = G$.TableStore,
        camp = await TSt.curCamp(),
        L = await TSt.mooksGet(camp);
      const have = L.find(m => m.name === r.name);
      if (have) have.tok = tok;
      else L.push({ id: uid(), name: r.name, tok });
      await TSt.mooksSet(camp, L);
      if (G$.Table && G$.Table.reloadMooks) G$.Table.reloadMooks();
      toast(`Заготовка «${r.name}» ${have ? 'обновлена' : 'сохранена'}: она в «Добавить на сцену»`);
    }
  });
}
// сборка без окна конструктора (окно «Добавить спутника», pets-add.js): o — те же поля, что у окна (sys, tpl, pow, name, race)
// токен статиста по собранному врагу (заготовка статиста здесь, случайный враг генераторов rgen.js)
function tokOf(r, race = '') {
  const G = G$.GURPS4,
    K = G.calc(r.d),
    D = G.defOf ? G.defOf(r.S, r.d) : {};
  return {
    hp: { v: K.hp, max: K.hp },
    def: K.dodge,
    side: r.ally ? 'ally' : 'enemy',
    st: K.st,
    ht: K.ht,
    dxv: K.dx,
    dr: K.dr || 0,
    ...(D.parry != null ? { par: D.parry } : {}),
    ...(D.block != null ? { blk: D.block } : {}),
    ...(r.d.sm ? { sm: r.d.sm } : {}),
    // метки для правил школ АвПП (нежить, демон…: слабость к Свету и т.д. — rules.weak): без них статист «не знает», кто он
    tags: [...new Set([...(r.ally ? r.ally.A.tags : [r.T.tag]), ...(race === 'отрекшийся' ? ['нежить'] : [])].filter(Boolean))],
  };
}
async function buildWith(o) {
  const keep = { ...st, cr: { ...st.cr } };
  Object.assign(st, { race: '', name: '' }, o);
  try {
    return await build();
  } finally {
    Object.assign(st, keep);
  }
}
const FoeMaker = { open, build, buildWith, tokOf, block, TPL, POWER };
reg({ FoeMaker: () => FoeMaker });
export { FoeMaker };
