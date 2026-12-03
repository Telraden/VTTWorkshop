import { G$, reg } from './reg.js';
import { HTM, esc, sign, toast } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { DND } from './engine-dnd.js';
import { PF2 } from './engine-pf2.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Foundry: () => Foundry });
// Экспорт в Foundry VTT. FoM2 → система Fate Core Official (актер type "fate-core-official").
// Формат сверен с моделью данных Fate Core Official 4.7 (skills/aspects/stunts/tracks, ключи — base64 от имени).
// VTT Workshop © Sardor Isakhodjaev
const Foundry = (() => {
  const key = text => {
    const b = new TextEncoder().encode(text);
    let s = '';
    b.forEach(x => (s += String.fromCharCode(x)));
    return btoa(s).split('=').join('');
  };
  const p = t => (t ? `<p>${esc(t)}</p>` : '');
  function track(name, boxes, used, extra = {}) {
    return {
      category: 'Combat',
      name,
      description: '',
      notes: '',
      linked_skills: [],
      paid: false,
      universal: true,
      unique: true,
      enabled: true,
      label: 'escalating',
      recovery_type: 'Fleeting',
      when_marked: '',
      recovery_conditions: '',
      harm_can_absorb: 0,
      boxes,
      box_values: Array.from({ length: boxes }, (_, i) => i < used),
      aspect: 'No',
      rollable: 'false',
      ...extra,
    };
  }
  function fom2(S, c) {
    const D = c.data,
      v = FOM2.skills(S, D),
      R = FOM2.resources(S, D),
      ef = FOM2.effects(S, D);
    const aspects = {},
      seen = {};
    D.aspects.forEach(a => {
      let n = a.slot;
      seen[n] = (seen[n] || 0) + 1;
      if (D.aspects.filter(x => x.slot === a.slot).length > 1) n = `${a.slot} ${seen[a.slot]}`;
      aspects[key(n)] = { name: n, value: a.name || '', description: p(a.note), notes: '' };
    });
    const skills = {};
    S.skills.forEach(s => {
      skills[key(s.name)] = {
        name: s.name,
        description: s.info ? p(s.info.intro) : '',
        overcome: '',
        caa: '',
        attack: '',
        defend: '',
        pc: true,
        rank: v[s.name] || 0,
        adhoc: false,
        hidden: false,
      };
    });
    const stunts = {},
      all = FOM2.allStunts(S, D);
    all.forEach((s, i) => {
      stunts[key(s.name)] = {
        name: s.name,
        description: p(s.text),
        notes: s.source === 'race' ? '<p>Трюк народа</p>' : '',
        linked_skill: s.skill && skills[key(s.skill)] ? s.skill : 'None',
        refresh_cost: i < S.stunts.free ? 0 : 1,
        overcome: false,
        caa: false,
        attack: false,
        defend: false,
        bonus: 0,
        boxes: 0,
        box_values: [],
        macro: null,
      };
    });
    const used = k => (D.tracks[k] || []).filter(Boolean).length;
    const tracks = {};
    for (const k of ['phys', 'ment']) tracks[key(R[k].name)] = track(R[k].name, R[k].max, used(k), { linked_skills: [] });
    // мана: отмеченная ячейка = потраченная мана
    tracks[key(R.mana.name)] = track(R.mana.name, R.mana.max, used('mana'), {
      description: '<p>Отмеченные ячейки — потраченная мана.</p>',
    });
    const armorPts = Math.max(0, ...(c.items || []).filter(i => i.cat === 'Доспехи').map(i => Number(i.rating) || 0), 0);
    if (armorPts)
      tracks[key('Броня (доспех)')] = track('Броня (доспех)', armorPts, used('armorP'), {
        description: '<p>Физическая защита от доспеха. Восстанавливается на передышке.</p>',
      });
    for (const [k, n] of Object.entries(ef.armor)) {
      const nm =
        { phys: 'Броня (народ)', magic: 'Магическая защита', fire: 'Защита от огня', cold: 'Защита от холода', poison: 'Защита от яда' }[
          k
        ] || k;
      tracks[key(nm)] = track(nm, n, used('ar_' + k));
    }
    S.consequences.forEach(q => {
      const val = (D.cons || {})[q.id] || '',
        nm = `${q.name} последствие`;
      tracks[key(nm)] = track(nm, 1, !!val, {
        harm_can_absorb: q.value,
        label: 'none',
        recovery_type: q.value <= 2 ? 'Sticky' : 'Lasting',
        aspect: val ? { name: val, when_marked: true, as_name: false } : 'when_marked',
      });
    });
    const facts = (c.facts || [])
      .filter(f => f.v)
      .map(f => `<p><strong>${esc(f.k)}:</strong> ${esc(f.v)}</p>`)
      .join('');
    const bio = (c.texts || []).map(t => `<h2>${esc(t.title)}</h2>${t.html || ''}`).join('');
    const notes = (c.journal || [])
      .map(n => `<h3>${esc(n.title || 'Запись')}</h3>${n.game ? `<p><em>${esc(n.game)}</em></p>` : ''}${p(n.text)}`)
      .join('');
    const extra = (name, html) => ({
      name,
      type: 'Extra',
      system: {
        description: { value: html },
        permissions: '',
        costs: '',
        refresh: 0,
        tracks: {},
        stunts: {},
        skills: {},
        aspects: {},
        actions: { overcome: '', create: '', attack: '', defend: '' },
        countSkills: false,
        combineSkills: false,
        contents: {},
        active: true,
      },
    });
    const items = [];
    (c.attacks || []).forEach(a => {
      const sp = S.magic.schools.includes(a.skill),
        tot = (v[a.skill] || 0) + (Number(a.bonus) || 0);
      items.push(
        extra(
          a.name,
          HTM`<p><strong>${sp ? 'Заклинание' : 'Оружие'}</strong> · ${esc(a.skill)} ${sign(tot)}${sp ? ` · мана ${FOM2.manaCost(S, D, a)}` : ''}${a.rating ? ` · рейтинг ${a.rating}` : ''}\
            </p>${a.eff ? p(a.eff) : ''}${p(a.note)}`
        )
      );
    });
    (c.items || [])
      .filter(i => i.cat !== 'Оружие')
      .forEach(i =>
        items.push(
          extra(
            i.name,
            HTM`<p><strong>${esc(i.cat || 'Предмет')}</strong>${i.rating ? ` · рейтинг ${esc(i.rating)}` : ''}${(i.qty || 1) !== 1 ? ` · ×${i.qty}` : ''}</p>${[i.kind, i.mat].filter(Boolean).map(p).join('')}\
              ${p(i.note)}`
          )
        )
      );
    return {
      name: c.name || 'Без имени',
      type: 'fate-core-official',
      system: {
        details: {
          description: { value: facts },
          biography: { value: bio },
          pronouns: { value: '' },
          notes: { value: notes, GM: false },
          fatePoints: { current: D.fate ?? FOM2.refresh(S, D), refresh: FOM2.refresh(S, D), boosts: 0 },
          sheet_mode: 'full',
        },
        tracks,
        stunts,
        skills,
        aspects,
        override: { active: false, refresh: 0, skillPoints: 0 },
      },
      items,
      flags: { 'vtt-workshop': { source: 'VTT Workshop', system: S.id, exported: new Date().toISOString() } },
    };
  }
  const texts = c =>
    (c.texts || [])
      .filter(t => t.html)
      .map(t => `<h2>${esc(t.title)}</h2>${t.html}`)
      .join('');
  const flags = S => ({ 'vtt-workshop': { source: 'VTT Workshop', system: S.id, exported: new Date().toISOString() } });
  // D&D 5.5e → актер системы dnd5e. Имена полей сверены с исходниками системы (module/data/actor: abilities.*.value и proficient,
  // skills.*.value, attributes.hp.value/max/temp, attributes.ac.flat, attributes.movement.speeds.walk, details.biography.value, details.xp.value, currency).
  function dnd(S, c) {
    const d = c.data,
      K = DND.calc(S, d),
      L = S.lib || {},
      by = (k, id) => (L[k] || []).find(x => x.id === id) || {};
    const SKK = {
      acrobatics: 'acr',
      'animal-handling': 'ani',
      arcana: 'arc',
      athletics: 'ath',
      deception: 'dec',
      history: 'his',
      insight: 'ins',
      intimidation: 'itm',
      investigation: 'inv',
      medicine: 'med',
      nature: 'nat',
      perception: 'prc',
      performance: 'prf',
      persuasion: 'per',
      religion: 'rel',
      'sleight-of-hand': 'slt',
      stealth: 'ste',
      survival: 'sur',
    };
    const SCH = {
      abjuration: 'abj',
      conjuration: 'con',
      divination: 'div',
      enchantment: 'enc',
      evocation: 'evo',
      illusion: 'ill',
      necromancy: 'nec',
      transmutation: 'trs',
    };
    const abilities = {},
      skills = {},
      firstCls = Object.keys(K.lv || {})[0],
      sv = by('classes', firstCls).saves || [];
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(a => (abilities[a] = { value: K.sc[a], proficient: sv.includes(a) ? 1 : 0 }));
    (K.skills || []).forEach(x => {
      if (SKK[x.id]) skills[SKK[x.id]] = { value: x.exp ? 2 : x.prof ? 1 : 0, ability: x.abil };
    });
    const items = [];
    Object.entries(K.lv || {}).forEach(([id, lv]) => {
      const cl = by('classes', id);
      items.push({ name: cl.name || id, type: 'class', system: { identifier: id, levels: lv, hitDice: 'd' + (cl.hd || 8) } });
    });
    // подготовленность: заговоры всегда готовы, остальные — если не отмечены «не подготовлено» (d.unprep, как в листе)
    const unprep = new Set(d.unprep || []);
    (d.spells || []).forEach(id => {
      const sp = by('spells', id);
      if (sp.name)
        items.push({
          name: sp.name,
          type: 'spell',
          system: {
            level: sp.level || 0,
            school: SCH[String(sp.school || '').toLowerCase()] || '',
            description: { value: `<p>${esc(sp.desc || '')}</p>` },
            preparation: { mode: 'prepared', prepared: !sp.level || !unprep.has(id) },
          },
        });
    });
    // оружие: кость урона, вид урона, свойства и дальность берутся из библиотеки предметов (запись листа хранит только название и количество);
    // доспех: КС и вид (легкий, средний, тяжелый, щит) — по категориям библиотеки
    const DT = { bludgeoning: 'bludgeoning', piercing: 'piercing', slashing: 'slashing' },
      PROP = {
        ammunition: 'amm',
        finesse: 'fin',
        heavy: 'hvy',
        light: 'lgt',
        loading: 'lod',
        reach: 'rch',
        thrown: 'thr',
        'two-handed': 'two',
        versatile: 'ver',
      };
    (d.equip || []).forEach(e => {
      const li = (L.equipment || []).find(x => x.id === e.id || x.name === e.name) || {},
        cats = li.cats || e.cats || [],
        dmg = li.dmg || e.dmg,
        ac = li.ac || e.ac,
        base = { quantity: e.qty || 1, equipped: !!e.equipped, description: { value: `<p>${esc(e.desc || li.desc || '')}</p>` } };
      if (dmg) {
        const m = /^(\d*)d(\d+)\s*([+-]\s*\d+)?/i.exec(String(dmg));
        const rng = li.range || {};
        return items.push({
          name: e.name,
          type: 'weapon',
          system: {
            ...base,
            damage: {
              base: {
                number: m ? Number(m[1] || 1) : 1,
                denomination: m ? Number(m[2]) : 6,
                bonus: m && m[3] ? m[3].replace(/\s/g, '') : '',
                types: [DT[String(li.dt || e.dt || '').toLowerCase()] || 'slashing'],
              },
            },
            properties: (li.props || []).map(p => PROP[p]).filter(Boolean),
            range: rng.normal ? { value: rng.normal, long: rng.long || null, units: 'ft' } : {},
            type: {
              value: cats.includes('martial-weapons')
                ? cats.includes('ranged-weapons')
                  ? 'martialR'
                  : 'martialM'
                : cats.includes('ranged-weapons')
                  ? 'simpleR'
                  : 'simpleM',
            },
            mastery: li.mastery ? String(li.mastery).toLowerCase() : '',
          },
        });
      }
      if (ac)
        return items.push({
          name: e.name,
          type: 'equipment',
          system: {
            ...base,
            armor: { value: Number(ac.base) || 0, dex: ac.dex_bonus === false ? 0 : ac.max_bonus ? Number(ac.max_bonus) : null },
            type: {
              value: cats.includes('shields')
                ? 'shield'
                : cats.includes('heavy-armor')
                  ? 'heavy'
                  : cats.includes('medium-armor')
                    ? 'medium'
                    : 'light',
            },
            strength: Number(li.str) || null,
          },
        });
      items.push({ name: e.name, type: 'loot', system: base });
    });
    (d.feats || []).forEach(f => {
      const ft = by('feats', f.id);
      if (ft.name) items.push({ name: ft.name, type: 'feat', system: { description: { value: `<p>${esc(ft.desc || '')}</p>` } } });
    });
    return {
      name: c.name || 'Персонаж',
      type: 'character',
      img: c.portrait || 'icons/svg/mystery-man.svg',
      system: {
        abilities,
        skills,
        attributes: {
          hp: { value: K.hp - ((d.hp || {}).lost || 0), max: K.hp, temp: (d.hp || {}).temp || 0 },
          ac: { flat: K.ac, calc: 'flat', calcs: ['flat'] },
          movement: { walk: K.speed, speeds: { walk: K.speed } },
        },
        details: { biography: { value: texts(c) }, xp: { value: d.xp || 0 } },
        currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...(d.coins || {}) },
      },
      items,
      flags: flags(S),
    };
  }
  // Pathfinder 2e → актер системы pf2e. Имена полей сверены с исходниками системы (src/module/actor/character/data.ts: abilities.*.mod,
  // build.attributes.manual и boosts, skills.*.rank, attributes.hp.value/temp, details.level.value, details.biography.backstory, resources.heroPoints).
  function pf2(S, c) {
    const d = c.data,
      K = PF2.calc(S, d),
      L = S.lib || {},
      by = (k, id) => (L[k] || []).find(x => x.id === id) || {};
    const abilities = {},
      skills = {};
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(a => (abilities[a] = { mod: K.M[a] }));
    (K.skills || []).forEach(x => (skills[x.id] = { rank: x.rank || 0 }));
    const items = [];
    Object.values(d.feats || {}).forEach(id => {
      const f = by('feats', id);
      if (f.name)
        items.push({
          name: f.name,
          type: 'feat',
          system: {
            level: { value: f.lvl || 1 },
            category: f.cat || 'general',
            traits: { value: f.traits || [] },
            description: { value: `<p>${esc(f.desc || '')}</p>` },
          },
        });
    });
    // Класс и народ — предметы-носители чисел: без них Foundry не считает ОЗ, спасброски, восприятие и владения.
    // Ранги берутся текущие (на уровень персонажа): правил роста по уровням в выгрузке нет. Имена полей — по данным системы pf2e 8.7.1.
    const cls = by('classes', d.cls),
      anc = by('ancestries', d.anc),
      R = K.R || {},
      none = { value: [] };
    if (cls.name)
      items.push({
        name: cls.name,
        type: 'class',
        system: {
          slug: cls.id,
          hp: Number(cls.hp) || 0,
          keyAbility: { value: cls.key || [], selected: (d.boosts || {}).cls || null },
          perception: R.perception || 0,
          savingThrows: { fortitude: R.fortitude || 0, reflex: R.reflex || 0, will: R.will || 0 },
          attacks: {
            simple: R.simple || 0,
            martial: R.martial || 0,
            advanced: R.advanced || 0,
            unarmed: R.unarmed || 0,
            other: { name: '', rank: 0 },
          },
          defenses: { unarmored: R.unarmored || 0, light: R.light || 0, medium: R.medium || 0, heavy: R.heavy || 0 },
          spellcasting: R.spell || 0,
          trainedSkills: { value: [], additional: 0 },
          ancestryFeatLevels: none,
          classFeatLevels: none,
          generalFeatLevels: none,
          skillFeatLevels: none,
          skillIncreaseLevels: none,
          traits: { rarity: 'common', otherTags: [] },
          description: { value: '' },
        },
      });
    if (anc.name)
      items.push({
        name: anc.name,
        type: 'ancestry',
        system: {
          slug: anc.id,
          hp: Number(anc.hp) || 0,
          size: anc.size || 'med',
          speed: Number(anc.speed) || 25,
          reach: 5,
          hands: 2,
          vision: anc.vision || 'normal',
          languages: { value: anc.lang || [], custom: '' },
          additionalLanguages: { count: 0, value: [], custom: '' },
          boosts: {},
          flaws: {},
          traits: { value: anc.traits || [], rarity: 'common', otherTags: [] },
          description: { value: '' },
        },
      });
    (d.equip || []).forEach(e0 => {
      const e = { ...by('equipment', e0.id), ...e0 },
        on = !!(e0.equipped || e0.worn),
        sys = {
          quantity: e.qty || 1,
          level: { value: e.lvl || 0 },
          price: { value: e.price || {} },
          traits: { value: e.traits || [], rarity: e.rar || 'common', otherTags: [] },
          description: { value: `<p>${esc(e.desc || '')}</p>` },
          bulk: { value: Number(e.bulk) || 0 },
        };
      if (e.type === 'weapon')
        Object.assign(sys, {
          slug: e.id,
          baseItem: e.id,
          category: e.cat || 'simple',
          group: e.group || null,
          damage: {
            dice: (e.dmg || {}).dice || 1,
            die: (e.dmg || {}).die || 'd4',
            damageType: (e.dmg || {}).damageType || 'bludgeoning',
            persistent: null,
          },
          range: e.range || null,
          reload: { value: e.reload ?? null },
          usage: { value: e.usage || 'held-in-one-hand' },
          equipped: on ? { carryType: 'held', handsHeld: /two/.test(e.usage || '') ? 2 : 1 } : { carryType: 'worn', handsHeld: 0 },
        });
      if (e.type === 'armor')
        Object.assign(sys, {
          slug: e.id,
          baseItem: e.id,
          category: e.cat || 'light',
          group: e.group || null,
          acBonus: Number(e.ac) || 0,
          dexCap: e.dexCap ?? 5,
          checkPenalty: Number(e.check) || 0,
          speedPenalty: Number(e.speedP) || 0,
          strength: e.str ?? null,
          equipped: { carryType: 'worn', inSlot: on, invested: null },
        });
      if (e.type === 'shield')
        Object.assign(sys, {
          slug: e.id,
          baseItem: e.id,
          acBonus: Number(e.ac) || 0,
          hardness: Number(e.hardness) || 0,
          hp: { value: Number(e.hp) || 0, max: Number(e.hp) || 0 },
          equipped: on ? { carryType: 'held', handsHeld: 1 } : { carryType: 'worn', handsHeld: 0 },
        });
      items.push({
        name: e.name,
        type: ['weapon', 'armor', 'shield', 'consumable', 'backpack'].includes(e.type) ? e.type : 'equipment',
        system: sys,
      });
    });
    Object.entries(d.coins || {}).forEach(([k, n]) => {
      if (n)
        items.push({
          name: { pp: 'Platinum Pieces', gp: 'Gold Pieces', sp: 'Silver Pieces', cp: 'Copper Pieces' }[k],
          type: 'treasure',
          system: { quantity: n, stackGroup: 'coins', price: { value: { [k]: 1 } } },
        });
    });
    const sum = HTM`<h2>Сводка VTT Workshop</h2><p>Класс: ${esc(by('classes', d.cls).name || '')}; народ: ${esc(by('ancestries', d.anc).name || '')}; предыстория: ${esc(by('backgrounds', d.bg).name || '')}\
      . \
      КД ${K.AC.v}; ОЗ ${K.hpMax}; Восприятие ${K.per.v}; Стойкость ${K.saves.fortitude.v}, Реакция ${K.saves.reflex.v}, Воля ${K.saves.will.v}.</p>\
      <p>Заклинания: ${(d.spells || []).map(id => esc(by('spells', id).name || id)).join(', ') || 'нет'}.</p>`;
    return {
      name: c.name || 'Персонаж',
      type: 'character',
      img: c.portrait || 'systems/pf2e/icons/default-icons/character.svg',
      system: {
        // без отметки версии данных система pf2e молча отказывается от импорта (проверено в Foundry 14, pf2e 8.7.1)
        _migration: { version: 0.961, previous: null },
        details: { level: { value: K.lv }, biography: { backstory: sum + texts(c) } },
        build: { attributes: { manual: true, boosts: {} } },
        abilities,
        skills,
        attributes: { hp: { value: K.hpMax - ((d.hp || {}).lost || 0), temp: (d.hp || {}).temp || 0 } },
        resources: { heroPoints: { value: d.hero ?? 1, max: 3 } },
      },
      items,
      flags: flags(S),
    };
  }
  async function exportChar(S, c) {
    const E = { 'fate-fom2': [fom2, 'Fate Core Official'], dnd2024: [dnd, 'dnd5e'], pf2e: [pf2, 'pf2e'] }[S.engine];
    if (!E) return toast('Для этой системы экспорт в Foundry пока не готов', 'bad');
    const E2 = G$.Sys.eng(S);
    if (E2 && E2.lib) await E2.lib(S);
    const f = await api.saveText(
      `${c.name || 'персонаж'} (Foundry, ${E[1]}).json`,
      JSON.stringify(E[0](S, c), null, 2),
      G$.SaveDirs ? G$.SaveDirs.where('char', { char: c }) : null
    );
    if (f) toast('Сохранено: ' + f);
  }
  return { exportChar, fom2, dnd, pf2, key };
})();

export { Foundry };
