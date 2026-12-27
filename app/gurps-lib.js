import { bsFix, spFix } from './gurps-bs.js';
import { setNotesRu } from './gurps-names.js';
// Загрузка библиотеки GURPS: файлы GCS, поправки по Basic Set и Magic (gurps-bs.js), библиотека сеттинга (АвПП), указатели
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeLib(X) {
  const LIBS = ['traits', 'skills', 'spells', 'equipment'];
  // СП и бонус защиты берутся из библиотеки по названию, если у предмета персонажа их нет (предмет взят в старой версии)
  let EQX = new Map(),
    // броня, у которой СП в библиотеке исправлена по книге (tools/gurps-armor-tl.js): вещь персонажа с прежней СП считается по новой
    FIX = new Map();
  // из библиотеки берутся только СП и бонус защиты: остальные поля (контейнер, вложенность, количество, заметки) — свои у предмета
  const eqx = x => {
    if (x.dr || x.db) {
      const f = x.dr && FIX.get(x.name),
        n = f && f.get(JSON.stringify(x.dr));
      return n ? { ...x, dr: n } : x;
    }
    const L = EQX.get(x.name + '|' + x.tl) || EQX.get(x.name);
    return L ? { ...x, dr: L.dr, db: L.db } : x;
  };
  // файлы библиотеки по папке (libFrom): GURPS и АвПП берут одни и те же файлы gurps4/lib, и читаются они один раз за запуск.
  // Каждая система получает свою копию (structuredClone): поправки и сеттинг АвПП не попадают в записи GURPS и наоборот.
  // Файла нет — null (дальше подставляется то же, что и раньше при ошибке чтения)
  const RAW = new Map(),
    RAW_FILES = [...LIBS, 'spells-plant', 'skills-extra', 'traits-extra', 'desc', 'icons', 'names'];
  const rawLib = async from => {
    if (!RAW.has(from))
      RAW.set(
        from,
        (async () => {
          const R = {};
          await Promise.all(
            RAW_FILES.map(async k => {
              try {
                R[k] = await api.assetJson(`systems/${from}/lib/${k}.json`);
              } catch (e) {
                R[k] = null;
              }
            })
          );
          return R;
        })()
      );
    return structuredClone(await RAW.get(from));
  };
  async function lib(S) {
    // последняя загруженная система: нужна расчету для разовой правки шаблонных черт старых персонажей (GURPS4.migrateTpl)
    X.GURPS4._S = S;
    if (S.lib) return S.lib;
    const L = {},
      from = S.libFrom || S.id,
      R = await rawLib(from);
    for (const k of LIBS) L[k] = R[k] || [];
    // записи, которых нет в библиотеке GCS, дописываются, если такого имени еще нет: заклинания Plant Spells (2010),
    // навык Жезл (Wand), черта Запас сил (Energy Reserve)
    // записи мастерской GURPS (src: 'W'): такие же, как библиотека GCS, поверх нее
    try {
      const W = await api.kvGet('gurps-lib-gcs', null);
      if (W && S.base !== 'fom2')
        for (const [k, kk] of [
          ['traits', 'traits'],
          ['skills', 'skills'],
          ['spells', 'spells'],
          ['equipment', 'equipment'],
        ])
          if (Array.isArray(W[kk]) && W[kk].length) L[k] = [...W[kk], ...(L[k] || [])];
    } catch (e) {
      /* мастерской нет — остается библиотека GCS */
    }
    for (const [k, f] of [
      ['spells', 'spells-plant'],
      ['skills', 'skills-extra'],
      ['traits', 'traits-extra'],
    ]) {
      const X = R[f],
        have = new Set((L[k] || []).map(x => x.name + '|' + (x.specialization || '')));
      // дополнения нет — остается библиотека GCS
      if (X) L[k] = [...(L[k] || []), ...(X || []).filter(x => !have.has(x.name + '|' + (x.specialization || '')))];
    }
    X.iaPrep(L.traits);
    // поправки по Basic Set: варианты цены, частота появления, «часть силы», модификаторы с количеством (app/gurps-bs.js)
    L.traits = bsFix(L.traits);
    // требования заклинаний по GURPS Magic там, где GCS расходится с книгой (app/gurps-bs.js, SPELL_FIX)
    L.spells = spFix(L.spells);
    // у всех техник — метка Technique (у кинематографических, шуточных и алхимических ее нет): фильтр «Техники» видит все (аудит 4)
    for (const x of L.skills || []) if (x && x.tech && Array.isArray(x.tags) && !x.tags.includes('Technique')) x.tags.push('Technique');
    // до отбора вещей сеттинга: прежняя броня Basic Set бывает и у персонажа АвПП
    FIX = new Map();
    for (const e of L.equipment || []) {
      if (!e || !e.dr0) continue;
      if (!FIX.has(e.name)) FIX.set(e.name, new Map());
      FIX.get(e.name).set(JSON.stringify(e.dr0), e.dr);
    }
    // эликсиры Алхимии (GURPS Magic): техника-рецепт и «Potion: …» в снаряжении связаны (аудит 4, п. 13) — у зелья поле recipe
    // и метка раздела рецепта по действию («Alchemy: Medical Elixirs»), у рецепта — makes
    {
      const rec = new Map(
        (L.skills || []).filter(x => x && x.tech && (x.tags || []).some(t => /^Alchemy: /.test(t))).map(x => [x.name, x])
      );
      for (const e of L.equipment || []) {
        const m = /^Potion: (.+)$/.exec((e && e.name) || ''),
          r = m && rec.get(m[1]);
        if (!r) continue;
        e.recipe = r.name;
        r.makes = e.name;
        const g = r.tags.find(t => /^Alchemy: /.test(t));
        if (g && Array.isArray(e.tags) && !e.tags.includes(g)) e.tags.push(g);
      }
    }
    // описания черт (кратко, своими словами по Basic Set; перки Martial Arts — по заметкам GCS) и значки записей (набор пользователя)
    for (const k of ['desc', 'icons', 'names']) L[k] = R[k] || {};
    // словарь имен — и для поиска черт листа по русскому имени без системы под рукой (GURPS4.traitOf, gurps-combat.js)
    if (L.names.t) X.GURPS4.NAMES = L.names;
    // примечания вещей GCS по-русски (names.json → n)
    if (L.names.n) setNotesRu(L.names.n);
    // сеттинг поверх GURPS (например, АвПП): свои расы, классы и правила создания
    if (S.extraLib) {
      try {
        L.setting = await api.assetJson(`systems/${S.id}/lib/${S.extraLib}.json`);
      } catch (e) {
        L.setting = null;
      }
      if (L.setting) {
        const X = L.setting,
          tg = X.name || 'Сеттинг';
        // свои короткие описания предметов сеттинга (item-desc.json: id → текст)
        if (X.items)
          try {
            const D = await api.assetJson(`systems/${S.id}/lib/item-desc.json`);
            for (const x of X.items) if (!x.desc && D[x.id]) x.desc = D[x.id];
          } catch (e) {
            /* файла нет */
          }
        // союзники сеттинга (allies.json): шаблоны существ (бес) и черта «Союзник» к ним; файла нет — их просто нет
        try {
          const A = await api.assetJson(`systems/${S.id}/lib/allies.json`);
          X.ctraits = [...(X.ctraits || []), ...(A.ctraits || [])];
          X.allies = A.allies || [];
        } catch (e) {
          X.allies = [];
        }
        // вещи GURPS в сеттинге (АвПП, rules.gurpsEquip): только подходящие миру и с ценами сеттинга; общий список GURPS не меняется
        const GE = (X.rules || {}).gurpsEquip;
        if (GE && GE.keep)
          L.equipment = L.equipment
            .filter(e => e.id in GE.keep)
            // цена АвПП; у разновидностей — значок основы из АвПП (колющий палаш — значок палаша)
            .map(e => ({
              ...e,
              value: GE.keep[e.id],
              cur: (X.rules.money || {}).unit || 'с',
              ...(GE.icon && GE.icon[e.id] ? { icon: GE.icon[e.id] } : {}),
              // свое русское имя в сеттинге (АвПП: «Колющий клеймор», раз двуручный меч здесь — «Клеймор»)
              ...(GE.ru && GE.ru[e.id] ? { ru: GE.ru[e.id] } : {}),
              // металлическое оружие (материал из лавки и рецептов меняет цену и свойства, gurps-grade.js): колющий палаш и клеймор —
              // как их основа в АвПП (tools/avpp-thrust-recipes.js)
              ...(GE.metal && GE.metal.includes(e.id) && !/Металл/.test(e.notes || '')
                ? { notes: [e.notes, 'Металл'].filter(Boolean).join('; ') }
                : {}),
            }));
        if (X.items) L.equipment = [...X.items, ...L.equipment];
        // перки, классовые умения, навыки оружия и техники сеттинга идут в общую библиотеку с пометкой источника
        const tr = [
          ...(X.perks || []).map((p, i) => ({
            id: 'sp-' + i,
            name: p.name,
            base_points: p.pts || 1,
            tags: ['Perk', tg],
            local_notes: p.text,
            src: 'S',
            reference: tg,
            icon: X.art && X.art.perks ? X.art.perks + i + '.svg' : undefined,
          })),
          ...(X.abilities || []).map((a, i) => ({
            id: 'sa-' + i,
            name: `${a.name} (${a.cls})`,
            base_points: 1,
            tags: ['Perk', 'Классовое умение', a.cls],
            local_notes: `Цена: ${a.cost}. Основа в GURPS: ${a.base}. ${a.text}`,
            src: 'S',
            reference: tg,
            // значок умения — свой рисунок (X.art.abilities), иначе значок его класса
            icon:
              X.art && X.art.abilities && !a.noArt
                ? X.art.abilities + i + '.svg'
                : ((X.classes || []).find(k => k.name === a.cls) || {}).icon,
          })),
          // черты кампании (АвПП: владение доспехами, сопротивление и уязвимость к школе)
          ...(X.ctraits || []).map((c, i) => ({
            id: 'sc-' + i,
            name: c.name,
            ...(c.en ? { en: c.en } : {}),
            ...(c.base_points != null ? { base_points: c.base_points } : {}),
            ...(c.can_level ? { can_level: true, points_per_level: c.points_per_level, levels: 1 } : {}),
            ...(c.mods ? { mods: c.mods.map(m => ({ ...m })) } : {}),
            tags: [/^Уязвимость/.test(c.name) ? 'Disadvantage' : 'Advantage', 'Черта кампании', tg],
            local_notes: c.text,
            src: 'S',
            reference: tg,
          })),
        ];
        const sk = [
          ...(X.wskills || []).map((w, i) => ({
            id: 'sw-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            ...(w.defaults ? { defaults: w.defaults } : {}),
            // ближний или стрелковый — для групп навыков листа: метание и стрельба из жезла (по описанию сеттинга) — стрелковые
            tags: ['Combat', 'Weapon', /Throwing|^Wand$/.test(w.en || '') ? 'Ranged Combat' : 'Melee Combat', tg],
            local_notes: w.text,
            src: 'S',
            reference: tg,
          })),
          // профессии сеттинга (АвПП, раздел «Ремесло»): обычные навыки со ступенями и требованиями
          ...(X.profs || []).map((w, i) => ({
            id: 'spr-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            tags: ['Craft', 'Профессия', tg],
            local_notes: w.text,
            ...(w.prereqs ? { prereqs: w.prereqs } : {}),
            src: 'S',
            reference: tg,
          })),
          ...(X.techs || []).map((w, i) => ({
            id: 'st-' + i,
            name: w.name,
            en: w.en,
            difficulty: w.difficulty,
            tech: true,
            default: { type: 'skill', name: w.skill, modifier: w.mod },
            ...(/не выше/.test(w.limitTxt || '') ? { limit: 0 } : {}),
            tags: ['Technique', tg],
            local_notes: w.text,
            src: 'S',
            reference: w.ref || tg,
          })),
        ];
        L.traits = [...tr, ...L.traits];
        // свои заклинания сеттинга (АвПП: Цепное исцеление) — в общую библиотеку заклинаний
        L.spells = [
          ...(X.xspells || []).map((w, i) => ({
            id: 'sx-' + i,
            ...w,
            name: w.en || w.name,
            ru: w.name,
            local_notes: w.text,
            src: 'S',
            reference: tg,
          })),
          ...(L.spells || []),
        ];
        // заклинания GURPS, которых в мире сеттинга быть не может (АвПП, rules.gurpsSpells.drop: Желание, пластик, радиация…)
        const GS = (X.rules || {}).gurpsSpells;
        if (GS && GS.drop) L.spells = L.spells.filter(s => !GS.drop.includes(String(s.name || '').split(' (')[0]));
        // заклинания только с разрешения ведущего (АвПП, rules.gurpsSpells.gm: Перенестись во времени): s.gmOnly — сверх требований
        // (spellPre в gurps-rules.js, и у классов без цепочек) нужна черта «Необычное происхождение» с пометкой (B96) — ее выдает ведущий; текст пометки — rules.gurpsSpells.gmNote
        if (GS && GS.gm)
          L.spells = L.spells.map(s =>
            GS.gm.includes(String(s.name || '').split(' (')[0])
              ? {
                  ...s,
                  gmOnly: {
                    type: 'trait_prereq',
                    has: true,
                    name: { compare: 'is', qualifier: 'Unusual Background' },
                    notes: { compare: 'contains', qualifier: GS.gmNote },
                  },
                  local_notes: [
                    `${tg}: только с разрешения ведущего — нужна черта «Необычное происхождение (${GS.gmNote})», ее выдает ведущий.`,
                    s.local_notes,
                  ]
                    .filter(Boolean)
                    .join(' '),
                }
              : s
          );
        // навыки GURPS, которые сеттинг заменил своими профессиями (АвПП: Кузнец → Кузнечное дело и т. п.), в библиотеке
        // не показываются; требование к ним засчитывает профессия-замена (L.replBy: «Smith» → «Blacksmithing»)
        L.replBy = new Map();
        for (const w of X.profs || []) for (const r of w.replaces || []) L.replBy.set(r, w.en);
        const mine = new Set(sk.filter(y => y.en).map(y => y.en));
        L.skills = [
          ...sk,
          ...L.skills.filter(
            x => !L.replBy.has(x.name) && !L.replBy.has(`${x.name}|${x.specialization || ''}`) && !(x.src === 'X' && mine.has(x.name))
          ),
        ];
      }
    }
    // СП и бонус защиты из библиотеки по названию предмета (для предметов персонажа без этих полей)
    EQX = new Map();
    for (const e of L.equipment || []) {
      if (!e || !e.name || !(e.dr || e.db)) continue;
      for (const k of [e.name, e.name + '|' + e.tl]) if (!EQX.has(k)) EQX.set(k, e);
    }
    S.lib = L;
    return L;
  }
  return { eqx, lib };
}
export { makeLib };
