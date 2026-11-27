import { clone, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
// Обмен персонажем GURPS с GCS и gmentor: выгрузка в .gcs (GCS 5) с расчетными полями и импорт .gcs
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-engine.py); имена движка берутся у его объекта.
const { ATTR, blank, calc, diffOf, drGcs, eqx, lbs, lv, nmq, skillLevel, traitCost, weapons } = GURPS4;
// ---------- GCS ----------
const gid = p =>
  p +
  Array.from({ length: 16 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join(
    ''
  );

const gDefs = L =>
  (L || []).map(x => {
    const o = { type: x.type };
    if (x.name) o.name = nmq(x.name);
    if (x.specialization) o.specialization = nmq(x.specialization);
    if (x.modifier) o.modifier = x.modifier;
    return o;
  });

// points_record для GCS: стартовые очки одной записью, затем каждая выдача заработанных
function pointsRecord(d) {
  const now = new Date().toISOString().replace(/\.\d+Z/, 'Z'),
    log = Array.isArray(d.ptsLog) ? d.ptsLog : [],
    earned = log.reduce((s, x) => s + (Number(x.pts) || 0), 0);
  return [
    { when: (log[0] && log[0].when) || now, points: (Number(d.total) || 0) - earned, reason: 'Initial points' },
    ...log.map(x => ({ when: x.when || now, points: Number(x.pts) || 0, reason: x.why || 'Заработано' })),
  ];
}
async function toGCS(S, c) {
  const d = c.data,
    C = calc(d),
    settings = clone(await api.assetJson(`systems/${S.libFrom || S.id}/lib/gcs-settings.json`).catch(() => ({})));
  const f = k => ((c.facts || []).find(x => x.k.toLowerCase() === k) || {}).v || '';
  const A = d.attrs;
  const attr = (id, adj) => ({ attr_id: id, adj });
  const out = {
    version: 5,
    id: gid('C'),
    total_points: d.total,
    points_record: pointsRecord(d),
    profile: {
      name: c.name || '',
      age: f('возраст'),
      height: f('рост'),
      weight: f('вес'),
      tech_level: String(d.tl ?? ''),
      SM: d.sm || 0,
    },
    settings,
    created_date: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
    modified_date: new Date().toISOString().replace(/\.\d+Z/, 'Z'),
    attributes: [
      attr('st', A.st || 0),
      attr('dx', A.dx || 0),
      attr('iq', A.iq || 0),
      attr('ht', A.ht || 0),
      attr('will', A.will || 0),
      attr('fright_check', 0),
      attr('per', A.per || 0),
      attr('vision', 0),
      attr('hearing', 0),
      attr('taste_smell', 0),
      attr('touch', 0),
      attr('basic_speed', (A.bs || 0) * 0.25),
      attr('basic_move', A.bm || 0),
      { attr_id: 'fp', adj: A.fp || 0, calc: { current: C.fp - (d.fpLost || 0) } },
      { attr_id: 'hp', adj: A.hp || 0, calc: { current: C.hp - (d.hpLost || 0) } },
    ],
    traits: (d.traits || []).map(t => {
      const o = { id: gid('t'), name: t.name, reference: t.reference || '', tags: t.tags || [], base_points: t.base_points || 0 };
      if (t.points_per_level) {
        o.points_per_level = t.points_per_level;
        o.levels = lv(t);
        o.can_level = true;
      }
      if (t.cr) o.cr = t.cr;
      if (t.notes) o.local_notes = t.notes;
      if ((t.mods || []).length)
        o.modifiers = t.mods.map(m => ({ id: gid('m'), name: m.name, cost_adj: m.adj, ...(m.on ? {} : { disabled: true }) }));
      if (t.features) o.features = t.features;
      return o;
    }),
    skills: (d.skills || []).map(s =>
      s.tech
        ? {
            id: gid('q'),
            name: s.name,
            reference: s.reference || '',
            tags: s.tags || ['Technique'],
            difficulty: diffOf(s),
            default: gDefs([s.default])[0],
            limit: s.limit ?? 0,
            points: s.points || 0,
          }
        : {
            id: gid('s'),
            name: s.name,
            ...(s.specialization ? { specialization: s.specialization } : {}),
            reference: s.reference || '',
            tags: s.tags || [],
            difficulty: s.difficulty,
            defaults: gDefs(s.defaults),
            points: s.points || 0,
          }
    ),
    spells: (d.spells || []).map(s => ({
      id: gid('p'),
      name: s.name,
      reference: s.reference || '',
      tags: s.tags || [],
      difficulty: s.difficulty,
      college: s.college || [],
      spell_class: s.spell_class,
      casting_cost: s.casting_cost,
      maintenance_cost: s.maintenance_cost,
      casting_time: s.casting_time,
      duration: s.duration,
      resist: s.resist,
      power_source: s.power_source,
      points: s.points || 0,
    })),
    equipment: (d.equip || []).map(e => ({
      id: gid('e'),
      description: e.name,
      reference: e.reference || '',
      tags: e.tags || [],
      tech_level: e.tl || '',
      base_value: String(e.value || '0'),
      base_weight: e.weight || '0 lb',
      quantity: e.qty || 1,
      equipped: e.equipped !== false,
      ...(e.weapons
        ? {
            weapons: e.weapons.map(w => ({
              id: gid(w.ranged ? 'W' : 'w'),
              damage: parseDmg(w.damage),
              strength: w.strength,
              usage: w.usage,
              reach: w.reach,
              parry: w.parry,
              block: w.block,
              accuracy: w.accuracy,
              range: w.range,
              rate_of_fire: w.rate_of_fire,
              shots: w.shots,
              bulk: w.bulk,
              recoil: w.recoil,
              defaults: gDefs(w.defaults),
            })),
          }
        : {}),
    })),
  };
  gcsCalc(out, d, C);
  return out;
}

// Расчетные поля GCS (calc). Сам GCS их пересчитывает, но GURPS Game Aid в Foundry читает готовые числа из файла и без них файл не принимает.
function gcsCalc(out, d, C) {
  const A = d.attrs || {},
    V = {
      st: [C.st, (A.st || 0) * ATTR.st],
      dx: [C.dx, (A.dx || 0) * ATTR.dx],
      iq: [C.iq, (A.iq || 0) * ATTR.iq],
      ht: [C.ht, (A.ht || 0) * ATTR.ht],
      will: [C.will, (A.will || 0) * ATTR.will],
      fright_check: [C.will, 0],
      per: [C.per, (A.per || 0) * ATTR.per],
      vision: [C.per, 0],
      hearing: [C.per, 0],
      taste_smell: [C.per, 0],
      touch: [C.per, 0],
      basic_speed: [C.bs, (A.bs || 0) * ATTR.bs],
      basic_move: [C.bm, (A.bm || 0) * ATTR.bm],
      fp: [C.fp, (A.fp || 0) * ATTR.fp],
      hp: [C.hp, (A.hp || 0) * ATTR.hp],
    };
  out.attributes.forEach(a => {
    const v = V[a.attr_id];
    if (v) a.calc = { ...(a.calc || {}), value: v[0], points: v[1] };
  });
  // ход и уклонение по пяти уровням нагрузки (Basic Set, с. 17): ход ×1, 0.8, 0.6, 0.4, 0.2; уклонение −1 за уровень
  const dodge0 = C.dodge + C.enc;
  out.calc = {
    swing: C.sw,
    thrust: C.thr,
    basic_lift: `${C.bl} lb`,
    move: [1, 0.8, 0.6, 0.4, 0.2].map(k => Math.max(1, Math.floor(C.bm * k))),
    dodge: [0, 1, 2, 3, 4].map(n => Math.max(1, dodge0 - n)),
    dodge_bonus: 0,
    parry_bonus: C.parryBonus || 0,
    block_bonus: C.blockBonus || 0,
  };
  (d.traits || []).forEach((t, n) => out.traits[n] && (out.traits[n].calc = { points: traitCost(t) }));
  const rsl = r => (r && r.lvl != null ? `${String(r.attr || '').toUpperCase()}${r.rel ? (r.rel > 0 ? '+' : '') + r.rel : '+0'}` : ''),
    lvl = (L, O) =>
      (L || []).forEach((s, n) => {
        const r = skillLevel(d, s, C);
        if (O[n]) O[n].calc = { level: r && r.lvl != null ? r.lvl : 0, rsl: rsl(r) };
      });
  lvl(d.skills, out.skills);
  lvl(
    (d.spells || []).map(s => ({ ...s, _spell: true })),
    out.spells
  );
  const W = weapons(d, C);
  (d.equip || []).forEach((x, n) => {
    const o = out.equipment[n];
    if (!o) return;
    const q = Number(x.qty) || 1;
    o.calc = { extended_value: (Number(x.value) || 0) * q, extended_weight: `${Math.round(lbs(x.weight) * q * 100) / 100} lb` };
    // СП доспеха в виде, понятном GCS
    const X = eqx(x);
    if (X.dr)
      o.features = X.dr.map(z => ({ type: 'dr_bonus', locations: z.loc, amount: z.n, ...(z.spec ? { specialization: z.spec } : {}) }));
    (o.weapons || []).forEach(w => {
      const m = W.find(y => y.item === x.name && y.usage === w.usage);
      w.calc = {
        level: m && m.skill != null ? m.skill : 0,
        damage: m ? m.damage : '',
        ...(m && m.parry != null ? { parry: String(m.parry) + (m.parryTag || '') } : {}),
        ...(m && m.block != null ? { block: String(m.block) } : {}),
        ...(w.range ? { range: w.range } : {}),
      };
    });
  });
  // СП по частям тела — с надетых доспехов, а не из файла настроек
  ((out.settings || {}).body_type || {}).locations &&
    out.settings.body_type.locations.forEach(l => {
      const all = drGcs(d, l.id, '') + (l.dr_bonus || 0),
        cr = drGcs(d, l.id, 'cr') + (l.dr_bonus || 0);
      l.calc = { roll_range: (l.calc || {}).roll_range || '-', dr: { all, ...(cr !== all ? { crushing: cr } : {}) } };
    });
}

function parseDmg(s) {
  const m = String(s || '').match(/^(thr|sw)?\s*([+-]?\s*\d*d?[+-]?\d*)?\s*(\w+)?/i) || [];
  const o = { type: m[3] || '' };
  if (m[1]) o.st = m[1].toLowerCase();
  if (m[2] && m[2].trim()) o.base = m[2].replace(/\s/g, '').replace(/^\+/, '');
  return o;
}

function fromGCS(S, j) {
  // плоский список записей; у черт из контейнера расы (container_type race или ancestry) — отметка tpl: 'race'
  const flat = (rows, out = [], race = false) => {
    (rows || []).forEach(r =>
      r.children
        ? flat(r.children, out, race || /^(race|ancestry)$/.test(r.container_type || ''))
        : out.push(race ? { ...r, _race: true } : r)
    );
    return out;
  };
  // подстановки GCS: «@Armor type@» в названии, специализации и заметках заменяется значением из replacements записи
  const rep = (s, R) => (typeof s === 'string' && R ? s.replace(/@([^@]+)@/g, (m, k) => (k in R ? R[k] : m)) : s);
  const q = n => (n && typeof n === 'object' ? n.qualifier : n),
    dd = (L, R) =>
      (L || []).map(x => ({ type: x.type, name: rep(q(x.name), R), specialization: rep(q(x.specialization), R), modifier: x.modifier }));
  const d = blank();
  d.total = j.total_points || 150;
  // очки: первая запись points_record — стартовые, остальные — заработанные (как их ведет GCS)
  const rec = (j.points_record || [])
    .filter(x => x && Number.isFinite(Number(x.points)))
    .sort((a, b) => String(a.when).localeCompare(String(b.when)));
  if (rec.length > 1) d.ptsLog = rec.slice(1).map(x => ({ when: x.when || '', pts: Number(x.points), why: x.reason || '' }));
  const A = Object.fromEntries((j.attributes || []).map(a => [a.attr_id, Number(a.adj) || 0]));
  Object.assign(d.attrs, {
    st: A.st || 0,
    dx: A.dx || 0,
    iq: A.iq || 0,
    ht: A.ht || 0,
    hp: A.hp || 0,
    will: A.will || 0,
    per: A.per || 0,
    fp: A.fp || 0,
    bs: Math.round((A.basic_speed || 0) / 0.25),
    bm: A.basic_move || 0,
  });
  d.tl = Number((j.profile || {}).tech_level) || 3;
  d.sm = Number((j.profile || {}).SM) || 0;
  d.traits = flat(j.traits).map(t => ({
    id: uid(),
    name: rep(t.name, t.replacements),
    ...(t._race ? { tpl: 'race' } : {}),
    reference: t.reference || '',
    tags: t.tags || [],
    base_points: t.base_points || 0,
    points_per_level: t.points_per_level,
    levels: t.levels,
    can_level: t.can_level || !!t.points_per_level,
    cr: t.cr,
    notes: rep(t.local_notes || '', t.replacements),
    mods: (t.modifiers || []).map(m => ({ name: rep(m.name, t.replacements), adj: m.cost_adj || '', on: !m.disabled })),
    features: (t.features || []).filter(f => ['attribute_bonus', 'skill_bonus'].includes(f.type)),
  }));
  d.skills = flat(j.skills).map(s =>
    s.id && s.id[0] === 'q'
      ? {
          id: uid(),
          name: rep(s.name, s.replacements),
          reference: s.reference || '',
          tags: s.tags || [],
          difficulty: s.difficulty,
          tech: true,
          default: dd([s.default], s.replacements)[0],
          limit: s.limit,
          points: s.points || 0,
        }
      : {
          id: uid(),
          name: rep(s.name, s.replacements),
          specialization: rep(s.specialization, s.replacements),
          reference: s.reference || '',
          tags: s.tags || [],
          difficulty: s.difficulty,
          defaults: dd(s.defaults, s.replacements),
          points: s.points || 0,
        }
  );
  d.spells = flat(j.spells).map(s => ({
    id: uid(),
    name: s.name,
    reference: s.reference || '',
    tags: s.tags || [],
    difficulty: s.difficulty,
    college: s.college || [],
    casting_cost: s.casting_cost,
    maintenance_cost: s.maintenance_cost,
    casting_time: s.casting_time,
    duration: s.duration,
    points: s.points || 0,
  }));
  d.equip = [...flat(j.equipment), ...flat(j.other_equipment).map(e => ({ ...e, equipped: false, stored: true }))].map(e => ({
    id: uid(),
    name: e.description || '',
    reference: e.reference || '',
    tags: e.tags || [],
    tl: e.tech_level || '',
    value: e.base_value || e.value || '0',
    weight: e.base_weight || e.weight || '0 lb',
    qty: e.quantity || 1,
    equipped: e.equipped !== false && !e.stored,
    stored: !!e.stored,
    // СП доспеха из свойств GCS
    ...((e.features || []).some(f => f.type === 'dr_bonus')
      ? {
          dr: e.features
            .filter(f => f.type === 'dr_bonus')
            .map(f => ({
              loc: f.locations || (f.location ? [f.location] : []),
              n: f.amount || 0,
              ...(f.specialization ? { spec: f.specialization } : {}),
            })),
        }
      : {}),
    weapons: (e.weapons || []).map(w => ({
      usage: w.usage,
      strength: w.strength,
      reach: w.reach,
      parry: w.parry,
      block: w.block,
      accuracy: w.accuracy,
      range: w.range,
      damage:
        (w.calc || {}).damage || [w.damage && w.damage.st, w.damage && w.damage.base, w.damage && w.damage.type].filter(Boolean).join(' '),
      ranged: (w.id || '')[0] === 'W' || !!w.range,
      defaults: dd(w.defaults),
    })),
  }));
  const P = j.profile || {};
  const hpC = (j.attributes || []).find(a => a.attr_id === 'hp'),
    fpC = (j.attributes || []).find(a => a.attr_id === 'fp');
  const c = {
    name: P.name || 'Без имени',
    facts: [
      { k: 'Возраст', v: P.age || '' },
      { k: 'Рост', v: P.height || '' },
      { k: 'Вес', v: P.weight || '' },
      { k: 'Внешность', v: [P.hair, P.eyes, P.skin].filter(Boolean).join(', ') },
    ],
    data: d,
  };
  const C = calc(d);
  if (hpC && hpC.calc && hpC.calc.current != null) d.hpLost = Math.max(0, C.hp - hpC.calc.current);
  if (fpC && fpC.calc && fpC.calc.current != null) d.fpLost = Math.max(0, C.fp - fpC.calc.current);
  if (P.portrait) c.portrait = 'data:image/png;base64,' + P.portrait;
  return c;
}
Object.assign(GURPS4, { fromGCS, gDefs, gcsCalc, gid, parseDmg, toGCS });
