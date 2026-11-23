import { G$, reg } from './reg.js';
import { sign } from './util.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ FOM2: () => FOM2 });
// Движок FoM2: расчет навыков, ресурсов, маны, проверка правил создания и мастер
const FOM2 = (() => {
  function blank(sys) {
    return {
      race: '',
      raceStunts: [],
      racePts: {},
      main: [],
      important: [],
      aspects: sys.aspectSlots.map(s => ({ slot: s, name: '', note: '' })),
      stunts: [],
      armorWeight: 1,
      fate: null,
      tracks: { phys: [], ment: [], mana: [] },
      cons: {},
      armor: [],
    };
  }
  const race = (sys, d) => sys.races.find(r => r.id === d.race);
  const cap = (sys, d) => sys.budget.cap + (d.advance || []).reduce((a, x) => a + (Number(x.capUp) || 0), 0);
  const advSum = (d, f) => (d.advance || []).reduce((a, x) => a + (f(x) || 0), 0);

  function skills(sys, d) {
    const v = {};
    sys.skills.forEach(s => (v[s.name] = 0));
    for (const [k, n] of Object.entries(d.racePts || {})) if (k in v) v[k] += Number(n) || 0;
    (d.main || []).forEach(k => k in v && (v[k] += sys.budget.main.value));
    (d.important || []).forEach(k => k in v && (v[k] += sys.budget.important.value));
    if (G$.Rules) for (const k in v) v[k] += G$.Rules.sum(d, 'skill:' + k);
    for (const a of d.advance || []) for (const [k, n] of Object.entries(a.skills || {})) if (k in v) v[k] += Number(n) || 0;
    for (const [k, n] of Object.entries(d.manual || {})) if (k in v) v[k] += Number(n) || 0;
    return v;
  }
  function allStunts(sys, d) {
    const r = race(sys, d),
      list = [];
    (d.raceStunts || []).forEach(n => {
      const s = r && r.stunts.find(x => x.name === n);
      if (s) list.push({ ...s, source: 'race' });
    });
    (d.stunts || []).forEach(s => list.push(s));
    if (G$.Rules)
      G$.Rules.list(d)
        .filter(i => i.el.type === 'stunt')
        .forEach(i =>
          list.push({
            name: i.el.name,
            text: i.el.text || '',
            skill: i.el.skill || '',
            effect: i.el.effect,
            source: 'pack',
            pack: i.el.packName || '',
          })
        );
    return list;
  }
  function effects(sys, d) {
    const e = { manaBonus: 0, manaSkill: null, armor: {} };
    allStunts(sys, d).forEach(s => {
      const f = s.effect || {};
      if (f.manaBonus) e.manaBonus += f.manaBonus;
      if (f.manaSkill) e.manaSkill = f.manaSkill;
      for (const [k, n] of Object.entries(f.armor || {})) e.armor[k] = (e.armor[k] || 0) + n;
    });
    if (G$.Rules)
      for (const k of ['phys', 'magic', 'fire', 'cold', 'poison']) {
        const n = G$.Rules.sum(d, 'armor:' + k);
        if (n) e.armor[k] = (e.armor[k] || 0) + n;
      }
    return e;
  }
  function refresh(sys, d) {
    const n = allStunts(sys, d).length,
      extra = Math.max(0, n - sys.stunts.free);
    return Math.max(
      sys.stunts.refreshMin,
      (G$.Rules ? G$.Rules.sum(d, 'refresh') : 0) + advSum(d, x => Number(x.refresh)) + sys.stunts.refreshBase - extra
    );
  }
  function resources(sys, d) {
    const v = skills(sys, d),
      ef = effects(sys, d),
      R = sys.resources,
      out = {};
    for (const [k, r] of Object.entries(R)) {
      let sk = r.skill;
      if (k === 'mana' && ef.manaSkill) sk = ef.manaSkill;
      out[k] = {
        name: r.name,
        max: r.base + (v[sk] || 0) + (k === 'mana' ? ef.manaBonus : 0) + (G$.Rules ? G$.Rules.sum(d, 'res:' + k) : 0),
        skill: sk,
      };
    }
    return out;
  }
  function wealth(sys, d) {
    const v = skills(sys, d),
      W = sys.wealth;
    let skill = W.skill,
      val = v[W.skill] || 0;
    if (allStunts(sys, d).some(s => s.name === W.altStunt) && (v[W.altSkill] || 0) > val) {
      skill = W.altSkill;
      val = v[W.altSkill];
    }
    const t = W.tiers.find(t => val >= t.from && val <= t.to) || W.tiers[0];
    return { skill, val, ...t };
  }
  function manaCost(sys, d, a) {
    const base = Number(a.mana) || 0,
      M = sys.magic;
    if (!M.schools.includes(a.skill) || base <= 0) return base;
    const v = skills(sys, d),
      w = (M.armorWeights.find(x => x.id === Number(d.armorWeight)) || { add: 0 }).add;
    const bm = allStunts(sys, d).some(s => s.name === M.battleMageStunt) && a.skill === 'Разрушение' ? 1 : 0;
    return base + Math.max(0, w - bm) + ((v[a.skill] || 0) === 0 ? M.untrained : 0);
  }
  function validate(sys, d, c) {
    const out = [],
      B = sys.budget,
      r = race(sys, d);
    const add = (ok, step, text) => out.push({ ok, step, text });
    add(!!(c.name || '').trim(), 'name', 'У персонажа есть имя');
    add(
      (d.aspects || []).slice(0, 2).every(a => (a.name || '').trim()),
      'aspects',
      'Заполнены «Мое занятие» и «Маленький секрет»'
    );
    add(!!r, 'race', 'Выбран народ');
    if (r) {
      add((d.raceStunts || []).length >= 1, 'race', 'Взят минимум один трюк народа');
      if (r.mandatoryOne)
        add(
          (d.raceStunts || []).filter(n => r.mandatoryOne.includes(n)).length === 1,
          'race',
          'Выбрано ровно одно обязательное свойство: ' + r.mandatoryOne.join(', ')
        );
      const pts = Object.entries(d.racePts || {}).filter(([, n]) => n > 0);
      const sum = pts.reduce((a, [, n]) => a + Number(n), 0);
      add(sum === B.racePoints, 'race', `Распределено ${sum} из ${B.racePoints} очков народа`);
      add(
        (d.options || {}).freeRace || pts.every(([k]) => r.skills.includes(k)),
        'race',
        'Очки народа только в связанные умения: ' + r.skills.join(', ')
      );
    }
    add(
      (d.main || []).length === B.main.count,
      'skills',
      `Главных навыков (+${B.main.value}): ${(d.main || []).length} из ${B.main.count}`
    );
    add(
      (d.important || []).length === B.important.count,
      'skills',
      `Важных навыков (+${B.important.value}): ${(d.important || []).length} из ${B.important.count}`
    );
    add(!(d.main || []).some(k => (d.important || []).includes(k)), 'skills', 'Навык не может быть и главным, и важным');
    const opt = d.options || {},
      v = skills(sys, d),
      over = opt.noCap ? [] : Object.entries(v).filter(([, n]) => n > cap(sys, d));
    add(
      !over.length,
      'skills',
      over.length
        ? 'Выше потолка +' + cap(sys, d) + ': ' + over.map(([k, n]) => k + ' ' + sign(n)).join(', ')
        : 'Ни один навык не выше +' + cap(sys, d)
    );
    const n = allStunts(sys, d).length,
      rf = refresh(sys, d);
    add(
      rf >= sys.stunts.refreshMin && sys.stunts.refreshBase - Math.max(0, n - sys.stunts.free) >= sys.stunts.refreshMin,
      'stunts',
      `Трюков ${n}, обновление ${rf} (минимум ${sys.stunts.refreshMin})`
    );
    const w = wealth(sys, d);
    const badItems = (d.options || {}).noGear
      ? []
      : (c.items || []).filter(
          i => (i.cat === 'Оружие' && Number(i.rating) > w.weapon) || (i.cat === 'Доспехи' && Number(i.rating) > w.armor)
        );
    add(
      !badItems.length,
      'gear',
      badItems.length
        ? 'Рейтинг выше доступного (' + w.skill + ' ' + sign(w.val) + '): ' + badItems.map(i => i.name).join(', ')
        : `Снаряжение в пределах: оружие до ${w.weapon}, доспехи до ${w.armor} (${w.skill} ${sign(w.val)})`
    );
    return out;
  }

  // откуда взялось число: [[источник, вклад], ...]
  function explain(sys, d, what) {
    const r = race(sys, d),
      out = [];
    if (what.skill) {
      const k = what.skill,
        rp = Number((d.racePts || {})[k]) || 0;
      if (rp) out.push([`Народ (${r ? r.name : '—'})`, rp]);
      if ((d.main || []).includes(k)) out.push(['Главный навык', sys.budget.main.value]);
      if ((d.important || []).includes(k)) out.push(['Важный навык', sys.budget.important.value]);
      if (G$.Rules) out.push(...G$.Rules.rows(d, 'skill:' + k));
      if (Number((d.manual || {})[k])) out.push(['Правка вручную', Number(d.manual[k])]);
      (d.advance || []).forEach(a => {
        const n = Number((a.skills || {})[k]) || 0;
        if (n) out.push([`${a.kind === 'break' ? 'Прорыв' : 'Веха'} ${a.at || ''}`.trim(), n]);
      });
      if (!out.length) out.push(['Без вложений', 0]);
    }
    if (what.res) {
      const R = sys.resources[what.res],
        v = skills(sys, d),
        ef = effects(sys, d);
      let sk = R.skill;
      if (what.res === 'mana' && ef.manaSkill) sk = ef.manaSkill;
      out.push(['Основа', R.base]);
      out.push([sk, v[sk] || 0]);
      if (what.res === 'mana' && ef.manaBonus) out.push(['Трюки народа', ef.manaBonus]);
      if (G$.Rules) out.push(...G$.Rules.rows(d, 'res:' + what.res));
    }
    if (what.mana) {
      const a = what.mana,
        M = sys.magic,
        v = skills(sys, d),
        w = M.armorWeights.find(x => x.id === Number(d.armorWeight)) || { add: 0, name: '' };
      out.push(['Заклинание', Number(a.mana) || 0]);
      if (M.schools.includes(a.skill)) {
        const bm = allStunts(sys, d).some(s => s.name === M.battleMageStunt) && a.skill === 'Разрушение' ? 1 : 0;
        if (w.add) out.push([`Доспех: ${w.name}`, w.add]);
        if (bm && w.add) out.push(['Боевой маг', -Math.min(bm, w.add)]);
        if ((v[a.skill] || 0) === 0) out.push([`${a.skill} ±0`, M.untrained]);
      }
    }
    if (what.refresh) {
      const n = allStunts(sys, d).length;
      out.push(['Основа', sys.stunts.refreshBase]);
      if (n > sys.stunts.free) out.push([`Трюки сверх ${sys.stunts.free}`, -(n - sys.stunts.free)]);
      if (G$.Rules) out.push(...G$.Rules.rows(d, 'refresh'));
      (d.advance || []).filter(a => Number(a.refresh)).forEach(a => out.push([`Прорыв ${a.at || ''}`.trim(), Number(a.refresh)]));
    }
    return out;
  }
  const tip = rows => rows.map(([k, n]) => `${k}: ${n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0'}`).join('\n');
  // значения для формул в шаблонах
  function values(sys, c) {
    const d = c.data,
      v = { ...skills(sys, d) },
      R = resources(sys, d),
      w = wealth(sys, d);
    for (const r of Object.values(R)) v[r.name] = r.max;
    v['Обновление'] = refresh(sys, d);
    v['Трюков'] = allStunts(sys, d).length;
    v['Жетоны'] = d.fate ?? refresh(sys, d);
    v['Оружие до'] = w.weapon;
    v['Доспехи до'] = w.armor;
    return v;
  }
  // ---------- мастер ----------
  // значки народов лежат в systems/fom2/races; у своих народов значка нет
  const RACE_IC = ['breton', 'imperial', 'nord', 'redguard', 'altmer', 'bosmer', 'dunmer', 'orc', 'khajiit', 'argonian'];
  const STEPS = [
    { id: 'name', t: 'Имя' },
    { id: 'aspects', t: 'Аспекты' },
    { id: 'sign', t: 'Знак' },
    { id: 'race', t: 'Народ' },
    { id: 'skills', t: 'Навыки' },
    { id: 'stunts', t: 'Трюки' },
    { id: 'gear', t: 'Снаряжение' },
    { id: 'done', t: 'Итог' },
  ];
  return {
    cap,
    explain,
    tip,
    values,
    blank,
    skills,
    allStunts,
    refresh,
    resources,
    wealth,
    manaCost,
    validate,
    race,
    effects,
    RACE_IC,
    STEPS,
  };
})();
// --- общий интерфейс систем (см. systems.js) ---
FOM2.bars = (S, d) => {
  const R = FOM2.resources(S, d),
    used = k => ((d.tracks || {})[k] || []).filter(Boolean).length;
  return [
    { v: R.phys.max - used('phys'), max: R.phys.max, color: '#ef4a5f' },
    { v: R.mana.max - used('mana'), max: R.mana.max, color: '#6d93ff' },
  ];
};
// проверки для группового броска на столе: [{ name, kind, v }]
FOM2.checks = (S, d) => Object.entries(FOM2.skills(S, d)).map(([n, v]) => ({ name: n, kind: 'fate', v }));

// ---------- атака по цели на столе (FoM2, с. 29–30 «Атака» и «Защита», с. 84–85 «Урон и стресс», с. 99 «Оружие») ----------
FOM2.fate = true;
// атаки персонажа: навык + бонус и рейтинг оружия (рейтинг добавляется к урону, на попадание не влияет)
FOM2.strikeList = (S, d, c) => {
  const v = FOM2.skills(S, d);
  return ((c && c.attacks) || []).map(a => ({
    kind: 'fate',
    name: a.name || 'Атака',
    hit: (v[a.skill] || 0) + (Number(a.bonus) || 0),
    rating: Number(a.rating) || 0,
    dmg: 'рейтинг ' + (Number(a.rating) || 0),
    type: a.skill || '',
  }));
};
FOM2.defOf = (S, d, track) => {
  const k = track === 'ment' ? 'ment' : 'phys',
    R = FOM2.resources(S, d),
    used = ((d.tracks || {})[k] || []).filter(Boolean).length;
  return { hp: R[k].max - used, hpMax: R[k].max };
};
// урон: каждая свободная ячейка стресса поглощает один пункт; возвращает, сколько не поглощено (на последствия)
FOM2.hurt = (S, d, n, track) => {
  const k = track === 'ment' ? 'ment' : 'phys',
    max = FOM2.resources(S, d)[k].max;
  d.tracks = d.tracks || {};
  const T = (d.tracks[k] = Array.from({ length: max }, (_, i) => ((d.tracks[k] || [])[i] ? 1 : 0)));
  let left = n;
  for (let i = 0; i < T.length && left > 0; i++)
    if (!T[i]) {
      T[i] = 1;
      left--;
    }
  return left;
};

// жетоны судьбы и физическая броня для атаки по цели на столе
// (книга правил FoM2: призыв аспекта — жетон и +2; раздел «Рейтинг брони»: каждый пункт брони дает +2 к защите или снижает урон на 2)
FOM2.fateLeft = (S, d) => d.fate ?? FOM2.refresh(S, d);
FOM2.spendFate = (S, d, n) => {
  const have = FOM2.fateLeft(S, d);
  if (n > have) return false;
  d.fate = have - n;
  return true;
};
FOM2.armorPhys = (S, c) => {
  const max = Math.max(0, ...(c.items || []).filter(i => i.cat === 'Доспехи').map(i => Number(i.rating) || 0), 0),
    used = Math.min(max, (((c.data || {}).tracks || {}).armorP || []).filter(Boolean).length);
  return { max, left: max - used };
};
FOM2.spendArmor = (S, c, n) => {
  const A = FOM2.armorPhys(S, c);
  if (n > A.left) return false;
  const d = c.data;
  d.tracks = d.tracks || {};
  const used = A.max - A.left + n;
  d.tracks.armorP = Array.from({ length: A.max }, (_, i) => (i < used ? 1 : 0));
  return true;
};

export { FOM2 };
