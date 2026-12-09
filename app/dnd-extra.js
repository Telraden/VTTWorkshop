import { reg } from './reg.js';
// D&D 5.5e: ресурсы класса из таблиц `levels[].cs` (classes.json), отдых по тексту особенностей, эффекты вида и черт, магические предметы
// (бонус +N, настройка), владение доспехом. Чистые функции от данных сеттинга и записи персонажа: ни DOM, ни сохранения.
// Цифры и правила — из данных проекта (SRD 5.2.1: таблицы классов, описания особенностей, черт, видов, магических предметов).
// Отдельно, из SRD вне данных проекта: правило «Armor Training» (помеха на проверки Силы и Ловкости и запрет заклинаний без владения доспехом)
// и предел настройки (3 предмета). Таблица опыта по уровням — `lib/xp.json` (SRD 5.2.1, Character Advancement, с. 23; читает `xp-level.js`).
// VTT Workshop © Sardor Isakhodjaev
const MAX_ATTUNE = 3; // SRD 5.2.1, Magic Items › Attunement: не больше трех предметов одновременно

// ресурс → класс, поле таблицы класса, особенность с правилом отдыха
const RES = [
  { id: 'rage', cls: 'barbarian', cs: 'rage_count', feat: 'barbarian-rage', name: 'Ярость', sub: 'раз в день, пока Ярость не кончилась' },
  { id: 'bardic', cls: 'bard', die: 'bardic_inspiration_die', feat: 'bard-bardic-inspiration', name: 'Вдохновение барда' },
  { id: 'wind', cls: 'fighter', cs: 'second_wind_uses', feat: 'fighter-second-wind', name: 'Второе дыхание' },
  { id: 'channel-cleric', cls: 'cleric', cs: 'channel_divinity_charges', feat: 'cleric-channel-divinity', name: 'Божественный канал' },
  {
    id: 'channel-paladin',
    cls: 'paladin',
    cs: 'channel_divinity_charges',
    feat: 'paladin-channel-divinity',
    name: 'Божественный канал (паладин)',
  },
  { id: 'wild', cls: 'druid', cs: 'wild_shape_uses', feat: 'druid-wild-shape', name: 'Дикий облик' },
  { id: 'focus', cls: 'monk', cs: 'focus_points', feat: 'monk-monks-focus', name: 'Очки фокуса' },
  { id: 'sorcery', cls: 'sorcerer', cs: 'sorcery_points', feat: 'sorcerer-font-of-magic', name: 'Очки чародейства' },
  { id: 'hunter', cls: 'ranger', cs: 'favored_enemies', feat: 'ranger-favored-enemy', name: 'Метка охотника без ячейки' },
];
// правило отдыха из текста особенности: что возвращает короткий и что долгий отдых
function restOf(L, featId, lvl, clsId) {
  const f = ((L.features || {})[featId] || {}).desc || '',
    t = f
      .replace(/\s+/g, ' ')
      .replace(/ex- pended/g, 'expended')
      .replace(/Inspira- tion/g, 'Inspiration');
  let short = '',
    long = '';
  if (
    /regain (?:all )?(?:your )?expended (?:Focus Points|points)[^.]*Short or Long Rest|regain all expended uses[^.]*Short or Long Rest|regain all your expended points/i.test(
      t
    )
  ) {
    short = 'all';
    long = 'all';
  } else if (/regain one (?:of its )?expended use[^.]*Short Rest/i.test(t)) {
    short = 'one';
    long = 'all';
  } else if (/regain all expended[^.]*Long Rest/i.test(t)) long = 'all';
  // Бард с 5 уровня: «Источник вдохновения» — и короткий отдых возвращает все
  if (clsId === 'bard' && lvl >= 5) short = 'all';
  if (clsId === 'bard' && !long) long = 'all';
  if (clsId === 'sorcerer' && !long) long = 'all';
  if (clsId === 'monk') {
    short = 'all';
    long = 'all';
  }
  return { short, long };
}
// счетчики ресурсов класса: [{ id, name, max, used, die, short, long, note }]
function resources(S, d, C) {
  const L = S.lib || {},
    out = [],
    used = d.cres || {};
  for (const r of RES) {
    const lv = (C.lv || {})[r.cls];
    if (!lv) continue;
    const c = (L.classes || []).find(x => x.id === r.cls),
      row = (c && c.levels[lv - 1] && c.levels[lv - 1].cs) || {};
    let max = r.cs ? Number(row[r.cs]) || 0 : r.id === 'bardic' ? Math.max(1, C.M.cha) : 0;
    if (!max) continue;
    const rest = restOf(L, r.feat, lv, r.cls);
    out.push({
      id: r.id,
      name: r.name,
      max,
      used: Math.max(0, Math.min(max, Number(used[r.id]) || 0)),
      die: r.die ? Number(row[r.die]) || 0 : 0,
      ...rest,
      cls: r.cls,
      lv,
    });
  }
  return out;
}
// кость и числа класса для строк атаки и листа
function classNums(S, d, C) {
  const L = S.lib || {},
    o = { rageDmg: 0, sneak: '', dieMA: 0, moveBonus: 0, rageUses: 0 };
  const row = id => {
    const lv = (C.lv || {})[id];
    const c = (L.classes || []).find(x => x.id === id);
    return lv && c ? (c.levels[lv - 1] || {}).cs || {} : null;
  };
  const b = row('barbarian'),
    r = row('rogue'),
    m = row('monk');
  if (b) o.rageDmg = Number(b.rage_damage_bonus) || 0;
  if (r && r.sneak_attack) o.sneak = `${r.sneak_attack.dice_count}d${r.sneak_attack.dice_value}`;
  if (m) {
    o.dieMA = Number(m.martial_arts_die) || 0;
    o.moveBonus = Number(m.unarmored_movement_bonus) || 0;
  }
  return o;
}
// возврат ресурсов при отдыхе: kind — 'short' | 'long'. Возвращает список строк для сообщения.
function rest(S, d, C, kind) {
  d.cres = d.cres || {};
  const done = [];
  for (const r of resources(S, d, C)) {
    const rule = r[kind];
    if (!rule || !r.used) continue;
    const was = r.used;
    d.cres[r.id] = rule === 'all' ? 0 : Math.max(0, r.used - 1);
    done.push(`${r.name}: ${was} → ${d.cres[r.id]} потрачено`);
  }
  if (kind === 'long') d.rage = false;
  return done;
}

// черты персонажа: выбранные при повышении, из предыстории, в списке
function featIds(L, d) {
  const bg = (L.backgrounds || []).find(b => b.id === d.bg),
    s = new Set();
  (d.feats || []).forEach(f => s.add(f.id));
  (d.hist || []).forEach(h => h.feat && s.add(h.feat));
  if (bg && bg.feat) s.add(bg.feat);
  return s;
}
// эффекты вида и черт: хиты, КД, бонус атаки дальним, пометки
function effects(L, d, ctx) {
  const F = featIds(L, d),
    o = { hp: 0, hpSrc: '', acArmor: 0, acSrc: '', rangedHit: 0, savage: false, notes: [] };
  if (d.species === 'dwarf' && ctx.total) {
    // Dwarven Toughness (SRD 5.2.1): +1 хит максимума и еще +1 за каждый уровень
    o.hp = ctx.total;
    o.hpSrc = 'Стойкость дварфа: +1 за каждый уровень';
    o.notes.push(o.hpSrc);
  }
  if (F.has('defense') && ctx.armor) {
    o.acArmor = 1;
    o.acSrc = 'Защита (боевой стиль): +1 КД в доспехе';
    o.notes.push(o.acSrc);
  }
  if (F.has('archery')) {
    o.rangedHit = 2;
    o.notes.push('Стрельба (боевой стиль): +2 к атакам дальним оружием');
  }
  if (F.has('savage-attacker')) {
    o.savage = true;
    o.notes.push('Дикий атакующий: раз за ход кости урона оружия бросаются дважды, берется лучший');
  }
  return o;
}

// владение доспехом: категория записи → строка профессий класса
const ARMOR_PROF = { 'light-armor': 'Light Armor', 'medium-armor': 'Medium Armor', 'heavy-armor': 'Heavy Armor', shields: 'Shields' };
function untrained(e, profs) {
  const cats = e.cats || [],
    have = (profs || []).map(p => String(p).toLowerCase());
  // «All armor» (Воин, Паладин) — все три вида доспеха; щит — отдельное владение
  const all = have.includes('all armor');
  const miss = Object.keys(ARMOR_PROF).filter(
    k => cats.includes(k) && !have.includes(ARMOR_PROF[k].toLowerCase()) && !(all && k !== 'shields')
  );
  return miss.length ? miss[0] : '';
}
const ARMOR_RU = { 'light-armor': 'легкий доспех', 'medium-armor': 'средний доспех', 'heavy-armor': 'тяжелый доспех', shields: 'щит' };
const ARMOR_TRAIN_RULE =
  'Нет владения: помеха на любые проверки d20 с Силой или Ловкостью, и нельзя накладывать заклинания (SRD 5.2.1, «Armor Training»).';

// магические предметы
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
function magicEntry(L, e) {
  const lib = (L.magic || []).find(m => m.id === e.id || m.name === e.name) || {};
  return { lib, attune: !!(e.attune ?? lib.attune), rarity: e.rarity || lib.rarity || '', desc: lib.desc || '' };
}
// бонус +N: свое поле `bonus`, иначе «+N» в названии, иначе единственное число в скобках редкости
function bonusOf(e, lib) {
  if (e.bonus != null && e.bonus !== '') return num(e.bonus);
  const m = /(?:^|[\s,])\+\s?(\d)\b/.exec(e.name || '');
  if (m) return Number(m[1]);
  const r = /\(\+(\d)\)/.exec(e.rarity || (lib && lib.rarity) || '');
  return r && !/,|or/i.test(e.rarity || (lib && lib.rarity) || '') ? Number(r[1]) : 0;
}
// бонусы к КД из текста предмета SRD 5.2.1 (кроме «+N к КД и спасброскам» и Staff of Power — они ниже):
// Dwarven Plate, Demon Armor, Elven Chain и др. — «you gain a +N bonus to Armor Class» (без оговорки «против дальних атак»);
// Bracers of Defense — то же, но только без доспеха и щита. Ioun Stone не считается: бонус дает лишь один вид камня.
const AC_PLAIN = /\byou gain a \+(\d) bonus to Armor Class(?! and saving throws|, saving throws| against| if)/i,
  AC_NOARMOR = /\byou gain a \+(\d) bonus to Armor Class if you are wearing no armor and using no Shield/i;
// суммарные бонусы от надетых и (если нужна настройка) настроенных магических предметов.
// ctx: { armor, shield } — надет ли доспех и щит (для Bracers of Defense и Robe of the Archmagi); без ctx — считаются надетыми нет.
// Поля сверх бонусов: dc — к СЛ заклинаний; base — базовый КД без доспеха («15 + ЛОВ» у Robe of the Archmagi);
// ua — безоружный удар от предмета ({ die, type, plus }, Demon Armor); langs — известные языки; notes — словесные пометки.
function magic(L, d, C, carried, ctx = {}) {
  const o = {
    ac: 0,
    save: 0,
    hit: 0,
    dmg: 0,
    spell: 0,
    dc: 0,
    base: 0,
    ua: null,
    langs: [],
    notes: [],
    list: [],
    attuned: 0,
    need: [],
    over: false,
  };
  for (const e of d.equip || []) {
    if (!(e.magic || e.rarity)) continue;
    const m = magicEntry(L, e);
    if (m.attune && e.attuned) o.attuned++;
    if (e.equipped === false || (carried && !carried(e))) continue;
    if (m.attune && !e.attuned) {
      o.need.push(e.name);
      continue;
    }
    const b = bonusOf(e, m.lib),
      cat = String(e.cat || m.lib.cat || ''),
      nm = String(e.name || '');
    // «You gain a +N bonus to Armor Class and saving throws» — только постоянный бонус владельца; у Rod of Alertness
    // бонус дает лишь свет воткнутого жезла (раз в день, 10 минут, «you and your allies gain») — его здесь не считаем
    const prot = /\byou gain a \+(\d) bonus to Armor Class and saving throws/i.exec(m.desc),
      // Staff of Power: «+2 bonus to Armor Class, saving throws, and spell attack rolls», пока посох в руках
      full = /\+(\d) bonus to Armor Class, saving throws, and spell attack rolls/i.exec(m.desc),
      // посохи и талисманы: «you gain (have) a +2 bonus to spell attack rolls»
      spa = /\byou (?:gain|have) a \+(\d) bonus to spell attack rolls/i.exec(m.desc);
    // Robe of the Archmagi: «base Armor Class is 15 plus your Dexterity modifier» без доспеха; «spell save DC and spell attack
    // bonus each increase by 2»; «Advantage on saving throws against spells and other magical effects» — пометкой
    const robe = /If you aren't wearing armor, your base Armor Class is (\d+) plus your Dexterity modifier/i.exec(m.desc),
      war = /Your spell save DC and spell attack bonus each increase by (\d)/i.exec(m.desc);
    if (robe || war) {
      if (robe && !ctx.armor) {
        o.base = Math.max(o.base, Number(robe[1]));
        o.list.push(`${e.name}: КД без доспеха ${robe[1]} + ЛОВ`);
      }
      if (war) {
        o.dc += Number(war[1]);
        o.spell += Number(war[1]);
        o.list.push(`${e.name}: +${war[1]} к СЛ и атакам заклинаниями`);
      }
      if (/Advantage on saving throws against spells and other magical effects/i.test(m.desc))
        o.notes.push(`${e.name}: преимущество на спасброски от заклинаний и магических эффектов`);
      continue;
    }
    // Demon Armor: +1 к КД, язык Abyssal, безоружный удар 1d8 рубящего с +1 к атаке и урону
    const lang =
        /\byou know (Abyssal|Celestial|Draconic|Dwarvish|Elvish|Giant|Gnomish|Goblin|Halfling|Infernal|Orc|Primordial|Sylvan|Undercommon|Auran|Aquan|Ignan|Terran)\b/i.exec(
          m.desc
        ),
      claw =
        /Unarmed Strikes to deal (\d+d\d+) (\w+) damage instead of the usual Bludgeoning damage, and you gain a \+(\d) bonus to the attack and damage rolls of your Unarmed Strikes/i.exec(
          m.desc
        );
    if (lang && !/Ring of Elemental Command/i.test(m.lib.name || '')) {
      o.langs.push(lang[1]);
      o.notes.push(`${e.name}: знаешь язык ${lang[1]}`);
    }
    if (claw) {
      o.ua = { die: claw[1], type: claw[2], plus: Number(claw[3]) };
      o.list.push(`${e.name}: безоружный удар ${claw[1]} ${claw[2]}, +${claw[3]} к атаке и урону`);
    }
    const plain = AC_PLAIN.exec(m.desc),
      bare = AC_NOARMOR.exec(m.desc);
    if (bare) {
      if (ctx.armor || ctx.shield) o.notes.push(`${e.name}: бонус к КД только без доспеха и щита`);
      else {
        o.ac += Number(bare[1]);
        o.list.push(`${e.name}: +${bare[1]} к КД (без доспеха и щита)`);
      }
      continue;
    }
    if (plain && !/^ioun-stone$/.test(m.lib.id || '')) {
      o.ac += Number(plain[1]);
      o.list.push(`${e.name}: +${plain[1]} к КД`);
      continue;
    }
    if (prot) {
      o.ac += Number(prot[1]);
      o.save += Number(prot[1]);
      o.list.push(`${e.name}: +${prot[1]} к КД и спасброскам`);
    } else if (full) {
      const n = Number(full[1]);
      o.ac += n;
      o.save += n;
      o.spell += n;
      o.list.push(`${e.name}: +${n} к КД, спасброскам и атакам заклинаниями`);
    } else if (b && /armor/i.test(cat) && !e.dmg) {
      o.ac += b;
      o.list.push(`${e.name}: +${b} к КД`);
    } else if (b && /weapon|ammunition/i.test(cat) && !e.dmg) {
      o.hit += b;
      o.dmg += b;
      o.list.push(`${e.name}: +${b} к атаке и урону оружием`);
    } else if (b && /wand/i.test(cat)) {
      o.spell += b;
      o.list.push(`${e.name}: +${b} к атакам заклинаниями`);
    } else if (spa && !/wand/i.test(cat)) {
      o.spell += Number(spa[1]);
      o.list.push(`${e.name}: +${spa[1]} к атакам заклинаниями`);
    } else if (b && /^(wondrous|ring|rod|staff)/i.test(cat) && /armor class|saving throw/i.test(m.desc)) {
      o.ac += b;
      o.list.push(`${e.name}: +${b}`);
    }
    void nm;
  }
  o.over = o.attuned > MAX_ATTUNE;
  return o;
}
// бонус самого оружия: у строки оружия с магическим бонусом (поле `bonus` или «+N» в названии)
function weaponBonus(L, e) {
  if (!e || !e.dmg) return 0;
  const m = magicEntry(L, e);
  if (!(e.magic || e.rarity || e.bonus != null)) return /\+\s?(\d)\b/.test(e.name || '') ? Number(/\+\s?(\d)\b/.exec(e.name)[1]) : 0;
  return bonusOf(e, m.lib);
}

const DndX = {
  RES,
  MAX_ATTUNE,
  resources,
  classNums,
  rest,
  featIds,
  effects,
  untrained,
  ARMOR_RU,
  ARMOR_TRAIN_RULE,
  magic,
  magicEntry,
  bonusOf,
  weaponBonus,
};
reg({ DndX: () => DndX });
export { DndX };
