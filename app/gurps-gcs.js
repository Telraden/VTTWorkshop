import { clone, uid } from './util.js';
import { GURPS4 } from './engine-gurps.js';
// Обмен персонажем GURPS с GCS и gmentor: выгрузка в .gcs (GCS 5) с расчетными полями и импорт .gcs
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-engine.py); имена движка берутся у его объекта.
//
// Перенос без потерь: при импорте у каждой записи (черты, навыка, заклинания, предмета, оружия) сохраняется исходная
// запись GCS в поле gcs (без calc и вложенных). При выгрузке запись собирается из нее, а поверх кладется то, чем
// управляет приложение (очки, уровни, количество, модификаторы, место в контейнере…). Так в gmentor и GCS возвращается все,
// чего приложение не знает: требования (prereqs), самоконтроль (cr_adj), частота, подстановки @…@, бонусы, штрафы нагрузки,
// цвет строки, id записей. Поля, которые приложение не меняло, уходят ровно в том виде, в каком пришли.
const { ATTR, blank, calc, diffOf, drGcs, eqx, lbs, lv, nmq, sName, skillLevel, traitCost, weapons, wildOf } = GURPS4;
// ---------- GCS ----------
const cl = x => (x === undefined ? undefined : clone(x));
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
// подстановки GCS: «@Armor type@» заменяется значением из replacements записи
const rep = (s, R) => (typeof s === 'string' && R ? s.replace(/@([^@]+)@/g, (m, k) => (k in R ? R[k] : m)) : s);
const qn = n => (n && typeof n === 'object' ? n.qualifier : n);
// умолчания GCS → вид приложения (имя и специализация строкой)
const ddOf = (L, R) =>
  (L || []).map(x => ({ type: x.type, name: rep(qn(x.name), R), specialization: rep(qn(x.specialization), R), modifier: x.modifier }));
const J = x => JSON.stringify(x === undefined ? null : x);
// исходная запись без расчетных полей и вложенных
const raw = r => {
  const o = cl(r);
  delete o.calc;
  delete o.children;
  delete o.weapons;
  return o;
};
const defd = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
// исходная запись + то, чем управляет приложение; поля с подстановкой @…@ остаются в исходном виде, если значение не менялось
const merge = (r, o) => {
  if (!r) return Object.fromEntries(Object.entries(defd(o)).filter(([, v]) => v !== null));
  const m = { ...cl(r), ...defd(o) };
  // null — «убрать поле из исходной записи»
  for (const k of Object.keys(m)) if (m[k] === null) delete m[k];
  for (const k of ['name', 'description', 'specialization', 'local_notes', 'userdesc'])
    if (r[k] != null && o[k] !== undefined && r[k] !== o[k] && rep(r[k], r.replacements) === o[k]) m[k] = r[k];
  return m;
};

// points_record для GCS: стартовые очки одной записью, затем каждая выдача заработанных
function pointsRecord(d) {
  const now = new Date().toISOString().replace(/\.\d+Z/, 'Z'),
    log = Array.isArray(d.ptsLog) ? d.ptsLog : [],
    earned = log.reduce((s, x) => s + (Number(x.pts) || 0), 0),
    st = d.ptsStart || {};
  return [
    { when: st.when || (log[0] && log[0].when) || now, points: (Number(d.total) || 0) - earned, reason: st.why || 'Initial points' },
    ...log.map(x => ({ when: x.when || now, points: Number(x.pts) || 0, reason: x.why || 'Заработано' })),
  ];
}
// русское имя записи: из gmentor (third_party.gmentor.loc) при импорте, обратно туда же при выгрузке.
// Если в файле имя было только русским (файл переведен gmentor'ом), оно и уходит назад именем записи.
const locOf = r => (((r || {}).third_party || {}).gmentor || {}).loc || '';
const nameOut = (x, key = 'name') => {
  // ruSrc — в файле было другое русское название (fixSkillSyn в gurps-rules.js): назад уходит оно, если имя не меняли
  if (x.ruOrig) return { [key]: x.ruSrc && x.ruSrc[1] === x.ru ? x.ruSrc[0] : x.ru || x.name };
  const tp = cl((x.gcs || {}).third_party || {});
  if (x.ru) tp.gmentor = { ...(tp.gmentor || {}), loc: x.ru };
  else if (tp.gmentor) delete tp.gmentor.loc;
  if (tp.gmentor && !Object.keys(tp.gmentor).length) delete tp.gmentor;
  return { [key]: x.name, third_party: Object.keys(tp).length ? tp : null };
};
// оружие записи (предмета или черты: природные атаки, «Клыки и когти») в виде GCS
const wOut = w => {
  const r = w.gcs,
    o = {
      id: (r && r.id) || gid(w.ranged ? 'W' : 'w'),
      damage: r && w.damage === w.dmg0 ? cl(r.damage) : parseDmg(w.damage),
      ...Object.fromEntries(
        ['strength', 'usage', 'reach', 'parry', 'block', 'accuracy', 'range', 'rate_of_fire', 'shots', 'bulk', 'recoil'].map(k => [
          k,
          w[k] != null && w[k] !== '' ? w[k] : undefined,
        ])
      ),
      defaults: r && J(w.defaults) === w.def0 ? cl(r.defaults) : gDefs(w.defaults),
    };
  const m = merge(r, o);
  // поле, которое пользователь очистил, не возвращается из исходной записи
  if (r)
    for (const k of ['strength', 'usage', 'reach', 'parry', 'block', 'accuracy', 'range'])
      if (r[k] != null && o[k] === undefined) delete m[k];
  return m;
};
// СЛ лука или арбалета (Basic Set, с. 270): в GCS это поле «strength» оружия — минимальная СЛ, «11†» (знаки после числа —
// двуручное и т. п. — сохраняются). Сама СЛ лука еще пишется в third_party.vtt.bowST предмета: так обратная загрузка
// отличает СЛ, выбранную в приложении, от табличной СЛ из библиотеки GCS.
const bowLike = w =>
  !!w &&
  !!(w.ranged || w.range) &&
  (w.defaults || []).some(x => x && x.type === 'skill' && /^(Bow|Crossbow)$/.test(x.name || '')) &&
  (/^\s*(thr|sw)\b/i.test(String(w.damage || '')) || /^\s*[x×]/i.test(String(w.range || '')));
const bowOf = e => (Number(e.bowST) > 0 ? Math.round(Number(e.bowST)) : 0);
const bowOut = (e, w) => {
  const st = bowOf(e);
  if (!st || !bowLike(w)) return w;
  const tail = String(w.strength || '').replace(/^\s*\d+/, '');
  return { ...w, strength: st + tail };
};
// правая или левая сторона парной части тела (GURPS4.SIDE_OF): rarm, lhand, rleg, lfoot…
const SIDED = /^[rl](arm|hand|leg|foot)$/;
const sideBase = l => (SIDED.test(l) ? l.slice(1) : l);
function bowTP(e, o) {
  const st = bowOf(e),
    gr = e.grade && (e.grade.q || e.grade.m) ? { q: e.grade.q || '', m: e.grade.m || '' } : null,
    tp = o.third_party ? cl(o.third_party) : {};
  // СП на одну сторону (левый наруч, правый сапог): в GCS сторон нет — там общая часть, а точная запись — в third_party.vtt.dr
  const sd = (e.dr || []).some(z => (z.loc || []).some(l => SIDED.test(l)));
  if (!st && !gr && !tp.vtt && !sd && e.hand !== 'r' && e.hand !== 'l' && e.worn !== false) return;
  if (sd) tp.vtt = { ...(tp.vtt || {}), dr: cl(e.dr) };
  else if (tp.vtt) {
    delete tp.vtt.dr;
    if (!Object.keys(tp.vtt).length) delete tp.vtt;
  }
  if (st && (e.weapons || []).some(bowLike)) tp.vtt = { ...(tp.vtt || {}), bowST: st };
  else if (tp.vtt) {
    delete tp.vtt.bowST;
    if (!Object.keys(tp.vtt).length) delete tp.vtt;
  }
  // качество и материал (АвПП): цена, вес и урон уже в записи, а сама отметка хранится отдельно — чтобы подпись и расчет СП не терялись
  if (gr) tp.vtt = { ...(tp.vtt || {}), grade: gr };
  else if (tp.vtt) {
    delete tp.vtt.grade;
    if (!Object.keys(tp.vtt).length) delete tp.vtt;
  }
  // в какой руке оружие или щит (вид листа «Инвентарь», sheet-gurps-inv.js): r — правая, l — левая; в GCS такого поля нет
  if (e.hand === 'r' || e.hand === 'l') tp.vtt = { ...(tp.vtt || {}), hand: e.hand };
  else if (tp.vtt) {
    delete tp.vtt.hand;
    if (!Object.keys(tp.vtt).length) delete tp.vtt;
  }
  // «В инвентаре», а не надето (вид «Инвентарь», 15.12.2026): в GCS такого поля нет, без отметки оружие и броня вернутся надетыми
  if (e.worn === false) tp.vtt = { ...(tp.vtt || {}), worn: false };
  else if (tp.vtt) {
    delete tp.vtt.worn;
    if (!Object.keys(tp.vtt).length) delete tp.vtt;
  }
  if (Object.keys(tp).length) o.third_party = tp;
  else delete o.third_party;
}
// плоский список → дерево GCS: дети по полю inside (id родителя); контейнер получает id с заглавной буквы
function tree(L, O, P) {
  const byId = new Map(L.map((x, n) => [x.id, n])),
    kids = new Map();
  const top = [];
  L.forEach((x, n) => {
    const p = x.inside != null ? byId.get(x.inside) : undefined;
    if (p != null && p !== n) (kids.get(p) || kids.set(p, []).get(p)).push(n);
    else top.push(n);
  });
  const make = n => {
    const o = O[n],
      k = kids.get(n);
    if (k || L[n].box) {
      o.id = P + String(o.id).slice(1);
      o.children = (k || []).map(make);
    } else if (/^[A-Z]/.test(String(o.id))) o.id = P.toLowerCase() + String(o.id).slice(1);
    return o;
  };
  return top.map(make);
}
// записи с группой (контейнер GCS) собираются обратно в контейнер на месте первой из них; раса — контейнер ancestry
function groups(list, out, key, box, P) {
  const res = [],
    done = new Set();
  list.forEach((x, n) => {
    const g = key(x);
    if (!g) return res.push(out[n]);
    if (done.has(g)) return;
    done.add(g);
    const idx = list.map((y, m) => (key(y) === g ? m : -1)).filter(m => m >= 0);
    res.push(
      box(
        g,
        idx.map(m => out[m]),
        idx
      )
    );
  });
  return res;
}
const PROF = [
  ['gender', 'Пол'],
  ['hair', 'Волосы'],
  ['eyes', 'Глаза'],
  ['skin', 'Кожа'],
  ['handedness', 'Ведущая рука'],
  ['birthday', 'День рождения'],
  ['religion', 'Религия'],
  ['title', 'Титул'],
  ['player_name', 'Игрок'],
];
async function toGCS(S, c) {
  const d = c.data,
    C = calc(d),
    T0 = d.gcsTop || {},
    settings = T0.settings
      ? cl(T0.settings)
      : cl(await api.assetJson(`systems/${S.libFrom || S.id}/lib/gcs-settings.json`).catch(() => ({})));
  const fact = k => (c.facts || []).find(x => String(x.k || '').toLowerCase() === k.toLowerCase());
  const f = k => (fact(k) || {}).v || '';
  const A = d.attrs;
  const attr = (id, adj) => ({ attr_id: id, adj });
  const now = new Date().toISOString().replace(/\.\d+Z/, 'Z');
  const prof = { ...cl(T0.profile || {}) };
  delete prof.portrait;
  Object.assign(prof, {
    name: c.name || '',
    age: f('возраст'),
    height: f('рост'),
    weight: f('вес'),
    tech_level: String(d.tl ?? ''),
    SM: d.sm || 0,
  });
  for (const [k, n] of PROF) if (fact(n)) prof[k] = fact(n).v || '';
  // старые персонажи: внешность одной строкой
  if (!T0.profile && f('внешность') && !prof.hair) prof.hair = f('внешность');
  const pm = String(c.portrait || '').match(/^data:image\/[a-z]+;base64,(.+)$/);
  if (pm) prof.portrait = pm[1];
  // id расы и класса АвПП (стабильные, не зависят от названий и меток): third_party.vtt.origin; при импорте их смотрят первыми
  const tpTop = (() => {
    const tp = T0.third_party ? cl(T0.third_party) : {},
      o = d.origin || {},
      ids = { ...(o.race ? { race: o.race } : {}), ...(o.cls ? { cls: o.cls } : {}) };
    if (Object.keys(ids).length) tp.vtt = { ...(tp.vtt || {}), origin: ids };
    else if (tp.vtt) {
      delete tp.vtt.origin;
      if (!Object.keys(tp.vtt).length) delete tp.vtt;
    }
    return Object.keys(tp).length ? tp : null;
  })();
  const out = {
    version: 5,
    id: T0.id || gid('C'),
    total_points: d.total,
    points_record: pointsRecord(d),
    profile: prof,
    settings,
    ...(tpTop ? { third_party: tpTop } : {}),
    created_date: T0.created_date || now,
    modified_date: now,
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
      const r = t.gcs,
        lvl = !!(t.points_per_level || t.can_level);
      const o = merge(r, {
        id: (r && r.id) || gid('t'),
        ...nameOut(t.en && !t.ru && !r ? { ...t, name: t.en } : t),
        reference: t.reference || '',
        tags: (t.tags || []).filter(g => !GURPS4.svcTag(g)),
        base_points: t.base_points || (r && r.base_points != null ? 0 : undefined),
        points_per_level: t.points_per_level || undefined,
        levels: lvl ? lv(t) : undefined,
        can_level: lvl || undefined,
        cr: t.cr || undefined,
        local_notes: t.notes || undefined,
        userdesc: t.desc || undefined,
        modifiers:
          r && J(t.mods) === t.mods0
            ? cl(r.modifiers)
            : (t.mods || []).length
              ? t.mods.map(m =>
                  merge(m.gcs, {
                    id: (m.gcs && m.gcs.id) || gid('m'),
                    name: m.name,
                    cost_adj: m.adj,
                    levels: m.per ? Math.max(1, Number(m.n) || 1) : undefined,
                    reference: m.reference,
                    affects: m.affects,
                    local_notes: m.notes,
                    disabled: m.on ? null : true,
                  })
                )
              : undefined,
        features: r && J(t.features) === t.feat0 ? cl(r.features) : (t.features || []).length ? t.features : undefined,
        weapons: (t.weapons || []).length ? t.weapons.map(wOut) : undefined,
      });
      if (r) {
        if (!t.cr) {
          delete o.cr;
          delete o.cr_adj;
        }
        if (!(t.mods || []).length) delete o.modifiers;
        if (!(t.weapons || []).length) delete o.weapons;
        if (!t.notes) delete o.local_notes;
        if (!lvl) ['levels', 'can_level', 'points_per_level'].forEach(k => delete o[k]);
      }
      return o;
    }),
    skills: (d.skills || []).map(s => {
      const r = s.gcs,
        wild = wildOf(d, s).map(w => ({ type: 'skill', name: w.name })),
        base = r && J(s.defaults) === s.def0 ? cl(r.defaults || []) : gDefs(s.defaults),
        // навык, привязанный к универсалу («Наука!»), получает умолчание от него без штрафа — так это записывает GCS
        defs = [...base, ...gDefs(wild.filter(w => !base.some(x => qn(x.name) === w.name && !x.modifier)))];
      const o = s.tech
        ? merge(r, {
            id: (r && r.id) || gid('q'),
            ...nameOut(s),
            reference: s.reference || '',
            tags: s.tags || ['Technique'],
            difficulty: r ? r.difficulty : diffOf(s),
            default: r && J(s.default) === s.def0 ? cl(r.default) : gDefs([s.default])[0],
            limit: s.limit ?? 0,
            points: s.points || 0,
            local_notes: s.notes || undefined,
          })
        : merge(r, {
            id: (r && r.id) || gid('s'),
            ...nameOut(s),
            specialization: s.specialization || undefined,
            reference: s.reference || '',
            tags: s.tags || [],
            difficulty: s.difficulty,
            defaults: defs.length ? defs : undefined,
            tech_level: s.tl,
            points: s.points || 0,
            local_notes: s.notes || undefined,
          });
      if (r && !s.notes) delete o.local_notes;
      return o;
    }),
    spells: (d.spells || []).map(s =>
      merge(s.gcs, {
        id: (s.gcs && s.gcs.id) || gid('p'),
        ...nameOut(s),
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
      })
    ),
    equipment: (d.equip || []).map(e => {
      const r = e.gcs;
      const o = merge(r, {
        id: (r && r.id) || gid('e'),
        ...nameOut(e, 'description'),
        reference: e.reference || '',
        tags: e.tags || [],
        tech_level: e.tl || (r && r.tech_level != null ? '' : undefined),
        legality_class: e.lc,
        base_value: String(e.value || '0'),
        base_weight: e.weight || '0 lb',
        quantity: e.qty === 0 ? 0 : e.qty || 1,
        // у сложенного отдельно (other_equipment) отметка «надето» в GCS своя — возвращается как была
        equipped: e.stored && r ? r.equipped : e.equipped !== false,
        local_notes: e.notes || undefined,
        weapons: (e.weapons || []).length ? e.weapons.map(w => wOut(bowOut(e, w))) : undefined,
      });
      if (r && !e.notes) delete o.local_notes;
      if (r && !(e.weapons || []).length) delete o.weapons;
      bowTP(e, o);
      return o;
    }),
  };
  gcsCalc(out, d, C);
  // свойства предмета: если приложение их не меняло — как в файле; иначе СП (пишет gcsCalc), прочие бонусы
  // и поправка к навыку этим оружием
  (d.equip || []).forEach((e, n) => {
    const o = out.equipment[n],
      r = e.gcs;
    if (r && J(e.dr) === e.dr0 && J(e.features) === e.feat0 && (Number(e.wsk) || 0) === (Number(e.wsk0) || 0)) {
      if (r.features) o.features = cl(r.features);
      else delete o.features;
      return;
    }
    const F = [...(o.features || []), ...(e.features || []).filter(x => x.type !== 'dr_bonus' && x.selection_type !== 'this_weapon')];
    if (e.wsk) F.push({ type: 'skill_bonus', selection_type: 'this_weapon', amount: Number(e.wsk) });
    if (F.length) o.features = F;
    else delete o.features;
  });
  // контейнеры черт, навыков и заклинаний: раса (ancestry) и прочие группы из GCS
  const B = d.gcsBox || {};
  const boxOf = (kind, P) => (g, kids, idx) => {
    const isRace = g === '\u0000race',
      r = isRace ? B.race : (B[kind] || {})[g];
    const o = merge(r, {
      id: (r && r.id) || gid(P),
      name: isRace ? d.raceName || 'Раса' : g,
      ...(isRace ? { container_type: (r && r.container_type) || 'ancestry' } : {}),
      children: kids,
    });
    if (kind === 't') o.calc = { points: idx.reduce((s, n) => s + traitCost(d.traits[n]), 0) };
    return o;
  };
  out.traits = groups(d.traits || [], out.traits, t => (t.tpl === 'race' ? '\u0000race' : t.group || t.grp || ''), boxOf('t', 'T'), 'T');
  out.skills = groups(d.skills || [], out.skills, s => s.grp || '', boxOf('s', 'S'), 'S');
  out.spells = groups(d.spells || [], out.spells, s => s.grp || '', boxOf('p', 'P'), 'P');
  const E = d.equip || [],
    st = n => !!E[n].stored,
    eid = x => x.id || x.uid;
  const keep = pick => {
    const idx = E.map((_, n) => n).filter(pick);
    return tree(
      idx.map(n => ({ ...E[n], id: eid(E[n]), inside: idx.some(m => eid(E[m]) === E[n].inside) ? E[n].inside : undefined })),
      idx.map(n => out.equipment[n]),
      'E'
    );
  };
  const carried = keep(n => !st(n)),
    stored = keep(n => st(n));
  out.equipment = carried;
  if (stored.length) out.other_equipment = stored;
  if (T0.notes) out.notes = cl(T0.notes);
  // служебные поля обмена с gmentor (исходный XML записи) в .gcs не идут
  const strip = o => {
    if (Array.isArray(o)) return o.forEach(strip);
    if (o && typeof o === 'object') {
      delete o._gmx;
      delete o._carried;
      delete o.fx;
      Object.values(o).forEach(strip);
    }
  };
  strip(out);
  // id записей не повторяются (копии одной записи получают новые)
  const seen = new Set();
  const uniq = rows =>
    (rows || []).forEach(r => {
      if (r.id && seen.has(r.id)) r.id = gid(String(r.id)[0]);
      seen.add(r.id);
      (r.weapons || []).forEach(w => {
        if (w.id && seen.has(w.id)) w.id = gid(String(w.id)[0]);
        seen.add(w.id);
      });
      uniq(r.children);
    });
  ['traits', 'skills', 'spells', 'equipment', 'other_equipment'].forEach(k => uniq(out[k]));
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
  const W0 = weapons(d, C);
  (d.traits || []).forEach((t, n) => {
    const o = out.traits[n];
    if (!o) return;
    o.calc = { points: traitCost(t) };
    (o.weapons || []).forEach(w => {
      const m = W0.find(y => y.item === (t.ru || t.name));
      if (m) w.calc = { level: m.skill != null ? m.skill : 0, damage: m.damage };
    });
  });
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
      o.features = X.dr.map(z => ({
        type: 'dr_bonus',
        // сторона (левый наруч) в GCS не пишется: там часть общая, точное СП — в third_party.vtt.dr (bowTP)
        locations: [...new Set((z.loc || []).map(sideBase))],
        amount: z.n,
        ...(z.spec ? { specialization: z.spec } : {}),
      }));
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
  const m =
    String(s || '')
      .replace(/(\d)\s*[кК](?=[\d\s+-]|$)/g, '$1d')
      .match(/^(thr|sw)?\s*([+-]?\s*\d*d?[+-]?\d*)?\s*(\w+)?/i) || [];
  const o = { type: m[3] || '' };
  if (m[1]) o.st = m[1].toLowerCase();
  // у урона от СЛ добавка пишется со знаком (sw +3 → base '+3'), как в GCS
  if (m[2] && m[2].trim())
    o.base = m[2]
      .replace(/\s/g, '')
      .replace(/^\+/, m[1] ? '+' : '')
      .replace(/^(\d+)$/, m[1] ? '+$1' : '$1');
  return o;
}

// оружие записи GCS → вид приложения (у предметов и у черт); исходная запись — в gcs, начальные значения — для сверки при выгрузке
function wIn(w, R) {
  const D = w.damage || {};
  // урон от СЛ (sw+3 cut) остается формулой и следует за СЛ; прочий — как в файле
  const dmg = [D.st, D.st && D.base && !/^[+-]/.test(D.base) ? '+' + D.base : D.base, D.type].filter(Boolean).join(' ');
  const o = {
    usage: w.usage,
    strength: w.strength,
    reach: w.reach,
    parry: w.parry,
    block: w.block,
    accuracy: w.accuracy,
    range: w.range,
    rate_of_fire: w.rate_of_fire,
    shots: w.shots,
    bulk: w.bulk,
    recoil: w.recoil,
    damage: (D.st || D.base ? dmg : '') || (w.calc || {}).damage || '',
    ranged: (w.id || '')[0] === 'W' || !!w.range,
    defaults: ddOf(w.defaults, R),
    gcs: raw(w),
  };
  o.dmg0 = o.damage;
  o.def0 = J(o.defaults);
  return o;
}
// Обоймы, магазины и колчаны из GCS и gmentor — магазины приложения (mag: вместимость, остаток, оружие).
// Оружие подбирается по калибру в названиях (7.62mm и «7.62мм», 9mm), лук — к колчану со стрелами. Остаток — сколько
// боеприпасов лежит внутри; вместимость — из заметки («На 21 патрон…», «На 20 стрел»), иначе из «Выстрелов» оружия.
// Первый непустой магазин заряжается в оружие. Сами боеприпасы остаются предметами внутри: выстрел уменьшает и их число.
function autoMags(d) {
  const E = d.equip || [],
    cal = s => (String(s || '').match(/(\d+(?:[.,]\d+)?)\s*(?:mm|мм)/i) || [])[1],
    isAmmoBox = e => /обойм|магазин|колчан|clip|magazine|quiver|ammo pouch/i.test(e.name + ' ' + (e.ru || '')),
    shots = w => Number((String(((w.weapons || []).find(x => x.shots) || {}).shots || '').match(/^\d+/) || [])[0]) || 0,
    guns = E.filter(e => (e.weapons || []).some(w => (w.ranged || w.range) && w.shots && !/^T/i.test(String(w.shots))));
  for (const b of E) {
    if (b.mag || !isAmmoBox(b)) continue;
    const kids = E.filter(x => x.inside === b.id && !x.att);
    if (!kids.length && !/колчан|quiver/i.test(b.name + ' ' + (b.ru || ''))) continue;
    const c0 = cal(b.name + ' ' + (b.ru || '')) || cal(kids.map(k => k.name).join(' ')),
      arrows = /колчан|quiver|стрел|arrow|болт|bolt/i.test(b.name + ' ' + (b.ru || '') + ' ' + kids.map(k => k.name).join(' '));
    const w = c0
      ? guns.find(g => cal(g.name + ' ' + (g.ru || '')) === c0)
      : arrows
        ? guns.find(g => (g.weapons || []).some(x => (x.defaults || []).some(df => /^(Bow|Crossbow)$/.test(df.name || ''))))
        : null;
    if (!w) continue;
    const cur = kids.reduce((n, k) => n + (Number(k.qty) || 1), 0),
      note = Number((String(b.notes || '').match(/(?:на|for)\s*(\d+)/i) || [])[1]) || 0,
      cap = Math.max(cur, note || shots(w) || cur || 1);
    b.mag = { cap, cur, wpn: w.id };
    if (/APHC/i.test(kids.map(k => k.name).join(' '))) b.mag.kind = 'aphc';
    if (/APDS/i.test(kids.map(k => k.name).join(' '))) b.mag.kind = 'apds';
    if (/\bHP\b|экспанс/i.test(kids.map(k => k.name).join(' '))) b.mag.kind = 'hp';
    if (!w.loaded && cur > 0) w.loaded = b.id;
  }
}
// обвес оружия: вложенная запись предмета с оружием (прицел, качество) или помеченная как модификатор или аксессуар оружия
const isAtt = (par, e) =>
  !(e.children || []).length &&
  ((par.weapons || []).length > 0 || /Модификатор оружия|Оружейные аксессуары|Weapon Modifier|Accessor/i.test((e.tags || []).join(' ')));

function fromGCS(S, j) {
  const dd = ddOf;
  // имя: английское в name, русское в ru (из gmentor). Файл, уже переведенный gmentor'ом (русские name без loc):
  // английское ищется по нашему словарю, чтобы работали умолчания оружия, требования и расчеты; назад уходит русское.
  const cyr = s => /[а-яё]/i.test(String(s || ''));
  // отпечаток записи для поиска в библиотеке: страница, сложность или цена, умолчания
  const L0 = S.lib || {},
    LIB = { t: L0.traits || [], s: L0.skills || [], p: L0.spells || [], e: L0.equipment || [] },
    ref1 = x =>
      String(x.reference || '')
        .split(',')[0]
        .trim(),
    dfp = x =>
      JSON.stringify(
        (x.defaults || []).map(y => [y.type, qn(y.name) || '', y.modifier || 0]).sort((a, b) => String(a).localeCompare(String(b)))
      ),
    same = (k, a, b) =>
      ref1(a) === ref1(b) &&
      (k === 's' || k === 'p'
        ? a.difficulty === b.difficulty
        : k === 't'
          ? (Number(a.base_points) || 0) === (Number(b.base_points) || 0) &&
            (Number(a.points_per_level) || 0) === (Number(b.points_per_level) || 0)
          : String(a.base_value || a.value || '') === String(b.base_value || b.value || ''));
  const guess = (k, r) => {
    if (!ref1(r)) return '';
    let M = (LIB[k] || []).filter(x => same(k, x, r));
    if (M.length > 1 && k === 's') M = M.filter(x => dfp(x) === dfp(r));
    return M.length === 1 ? M[0].name : '';
  };
  const names = (r, nm, kind) => {
    const loc = locOf(r);
    if (loc && loc !== nm) return { name: nm, ru: loc };
    if (cyr(nm)) {
      const b = String(nm)
          .replace(/\s*\(.*\)$/, '')
          .replace(/\/ТУ.*$/, '')
          .trim(),
        // угадывание по странице и цене для снаряжения ненадежно («Разгрузка» B289 совпала с плугом) — только словарь
        en = (GURPS4.enOf && (GURPS4.enOf(S, nm, kind) || GURPS4.enOf(S, b, kind))) || (kind === 'e' ? '' : guess(kind, r));
      if (en) return GURPS4.synName(S, nm, en) || { name: en, ru: nm, ruOrig: true };
    }
    return { name: nm };
  };
  const d = blank();
  const P = j.profile || {};
  // все, что приложению не нужно, но нужно GCS и gmentor при обратной загрузке
  // id расы и класса АвПП из файла (third_party.vtt.origin): сверка по ним идет раньше меток и названий
  const io = ((j.third_party || {}).vtt || {}).origin;
  if (io && (io.race || io.cls)) d.avppIds = { race: String(io.race || ''), cls: String(io.cls || '') };
  d.gcsTop = {
    id: j.id,
    created_date: j.created_date,
    settings: j.settings ? cl(j.settings) : undefined,
    third_party: j.third_party ? cl(j.third_party) : undefined,
    profile: (() => {
      const p = cl(P);
      delete p.portrait;
      return p;
    })(),
    notes: j.notes ? cl(j.notes) : undefined,
  };
  d.gcsBox = { t: {}, s: {}, p: {} };
  d.total = Number.isFinite(j.total_points) ? j.total_points : 150;
  // очки: первая запись points_record — стартовые, остальные — заработанные (как их ведет GCS)
  const rec = (j.points_record || [])
    .filter(x => x && Number.isFinite(Number(x.points)))
    .sort((a, b) => String(a.when).localeCompare(String(b.when)));
  if (rec.length) d.ptsStart = { when: rec[0].when || '', why: rec[0].reason || '' };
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
  d.tl = Number(P.tech_level) || 3;
  d.sm = Number(P.SM) || 0;
  // контейнеры: раса (ancestry или race) — tpl: 'race' и имя расы в d.raceName; прочие — группа grp (запись контейнера — в gcsBox)
  const walk = (rows, kind, out, race = false, grp = '') =>
    (rows || []).forEach(r => {
      if (r.children) {
        const isRace = kind === 't' && /^(race|ancestry)$/.test(r.container_type || '');
        if (isRace) {
          if (!d.raceName) {
            d.raceName = r.name || '';
            d.gcsBox.race = raw(r);
          }
        } else if (r.name) d.gcsBox[kind][r.name] = raw(r);
        return walk(r.children, kind, out, race || isRace, isRace ? grp : r.name || grp);
      }
      out.push({ r, race, grp });
    });
  const TL = [];
  walk(j.traits, 't', TL);
  // раса из профиля (поле «race» gmentor), если контейнера расы в файле нет
  if (!d.raceName && P.race) d.raceName = String(P.race).trim();
  d.traits = TL.map(({ r: t, race, grp }) => {
    // природная атака с модификатором «Ближний бой» (Melee Attack): досягаемость из его заметки («Дистанция C,1»)
    const mel = (t.modifiers || []).find(m => !m.disabled && /Ближний бой|Melee Attack/i.test(m.name || ''));
    const o = {
      id: uid(),
      ...names(t, rep(t.name, t.replacements), 't'),
      ...(race ? { tpl: 'race' } : {}),
      // группа черты на листе — group (у навыков и заклинаний — grp)
      ...(grp ? { group: grp } : {}),
      reference: t.reference || '',
      tags: [...(t.tags || []), ...(race && d.raceName && !(t.tags || []).includes('Раса: ' + d.raceName) ? ['Раса: ' + d.raceName] : [])],
      base_points: t.base_points || 0,
      points_per_level: t.points_per_level,
      levels: t.levels,
      can_level: t.can_level || !!t.points_per_level,
      cr: t.cr,
      notes: rep(t.local_notes || '', t.replacements),
      ...(t.userdesc ? { desc: t.userdesc } : {}),
      mods: (t.modifiers || []).map(m => ({
        name: rep(m.name, t.replacements),
        adj: m.cost_adj || '',
        on: !m.disabled,
        ...(m.local_notes ? { notes: m.local_notes } : {}),
        ...(m.reference ? { reference: m.reference } : {}),
        ...(m.affects ? { affects: m.affects } : {}),
        // модификатор с уровнями в GCS — цена за уровень × число уровней
        ...(Number(m.levels) > 0 ? { per: true, n: Number(m.levels) } : {}),
      })),
      features: (t.features || []).filter(f =>
        ['attribute_bonus', 'skill_bonus', 'dr_bonus', 'reaction_bonus', 'conditional_modifier'].includes(f.type)
      ),
      ...((t.weapons || []).length
        ? {
            weapons: t.weapons.map(w => {
              const o = wIn(w, t.replacements);
              if (mel && !o.range) {
                o.ranged = false;
                o.reach =
                  o.reach || (String(mel.local_notes || '').match(/[CС](,\s*\d+)?/) || ['C'])[0].replace('С', 'C').replace(/\s/g, '');
              }
              return o;
            }),
          }
        : {}),
      gcs: raw(t),
    };
    o.mods0 = J(o.mods);
    o.feat0 = J(o.features);
    // модификаторы: исходная запись каждого — для выгрузки, если набор менялся
    o.mods.forEach((m, n) => (m.gcs = cl(t.modifiers[n])));
    o.mods0 = J(o.mods);
    return o;
  });
  const SL = [];
  walk(j.skills, 's', SL);
  d.skills = SL.map(({ r: s, grp }) => {
    const nm = names(s, rep(s.name, s.replacements), 's'),
      extra = { ...(grp ? { grp } : {}), ...(s.local_notes ? { notes: rep(s.local_notes, s.replacements) } : {}), gcs: raw(s) };
    const o =
      (s.id && s.id[0] === 'q') || s.type === 'technique'
        ? {
            id: uid(),
            ...nm,
            ...extra,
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
            ...nm,
            ...extra,
            specialization: rep(s.specialization, s.replacements),
            reference: s.reference || '',
            tags: s.tags || [],
            difficulty: s.difficulty,
            defaults: dd(s.defaults, s.replacements),
            ...(s.tech_level !== undefined ? { tl: s.tech_level } : {}),
            points: s.points || 0,
          };
    o.def0 = J(o.tech ? o.default : o.defaults);
    return o;
  });
  // навыки с умолчанием от универсала без штрафа («Gun!» у оружия не в счет — это умолчания оружия) — привязка к нему
  d.skills
    .filter(s => /!\s*$/.test(s.name) && !s.tech)
    .forEach(w => {
      const L = d.skills.filter(
        s => s !== w && !s.tech && (s.defaults || []).some(x => x.type === 'skill' && x.name === w.name && !x.modifier)
      );
      if (L.length) w.covers = [...new Set([...(w.covers || []), ...L.map(s => sName(s))])];
    });
  const PL = [];
  walk(j.spells, 'p', PL);
  d.spells = PL.map(({ r: s, grp }) => ({
    id: uid(),
    ...names(s, s.name, 'p'),
    ...(grp ? { grp } : {}),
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
    gcs: raw(s),
  }));
  // снаряжение: дерево сохраняется. Содержимое контейнера получает inside = id контейнера (контейнер — box: true),
  // обвесы оружия (прицелы, качество) — inside = id оружия и att: true. Сложенное отдельно (other_equipment) — stored.
  const eIn = (e, stored) => {
    const F = e.features || [],
      wsk = F.filter(f => f.type === 'skill_bonus' && f.selection_type === 'this_weapon').reduce((n, f) => n + (Number(f.amount) || 0), 0),
      rest = F.filter(f => f.type !== 'dr_bonus' && !(f.type === 'skill_bonus' && f.selection_type === 'this_weapon'));
    const o = {
      id: uid(),
      ...names(e, rep(e.description || '', e.replacements), 'e'),
      reference: e.reference || '',
      tags: e.tags || [],
      tl: e.tech_level || '',
      ...(e.legality_class ? { lc: e.legality_class } : {}),
      value: e.base_value || e.value || '0',
      weight: e.base_weight || e.weight || '0 lb',
      qty: e.quantity === 0 ? 0 : e.quantity || 1,
      equipped: stored ? false : e.equipped !== false,
      ...(stored ? { stored: true } : {}),
      ...(e.local_notes || e.notes ? { notes: rep(e.local_notes || e.notes, e.replacements) } : {}),
      ...(wsk ? { wsk } : {}),
      // СП доспеха из свойств GCS
      ...(F.some(f => f.type === 'dr_bonus')
        ? {
            dr: F.filter(f => f.type === 'dr_bonus').map(f => ({
              loc: f.locations || (f.location ? [f.location] : []),
              n: f.amount || 0,
              ...(f.specialization ? { spec: f.specialization } : {}),
            })),
          }
        : {}),
      // прочие свойства (бонус компаса или аптечки к навыку) — для подсказки и обратной выгрузки
      ...(rest.length ? { features: rest } : {}),
      weapons: (e.weapons || []).map(w => wIn(w, e.replacements)),
      // СЛ лука, выбранная в приложении (см. bowTP)
      ...(Number(((e.third_party || {}).vtt || {}).bowST) > 0 ? { bowST: Math.round(Number(e.third_party.vtt.bowST)) } : {}),
      ...(((e.third_party || {}).vtt || {}).grade ? { grade: { ...e.third_party.vtt.grade } } : {}),
      ...(/^[rl]$/.test(((e.third_party || {}).vtt || {}).hand || '') ? { hand: e.third_party.vtt.hand } : {}),
      gcs: raw(e),
    };
    // СП по сторонам, записанное приложением (bowTP): точнее общей части из свойств GCS
    if (Array.isArray(((e.third_party || {}).vtt || {}).dr)) o.dr = cl(e.third_party.vtt.dr);
    o.dr0 = J(o.dr);
    o.feat0 = J(o.features);
    o.wsk0 = wsk;
    return o;
  };
  d.equip = [];
  const walkE = (rows, par, src, stored) =>
    (rows || []).forEach(e => {
      const it = eIn(e, stored);
      if (par) {
        it.inside = par.id;
        if (isAtt(src, e)) it.att = true;
        else par.box = true;
        // оружие в кобуре и доспех (противогаз) в разгрузке, отмеченные в GCS как надетые, остаются в атаках и СП
        if (!it.att && !stored && ((e.weapons || []).length || it.dr) && e.equipped !== false) it.worn = true;
      }
      // отметка приложения «не надето» (bowTP) сильнее догадки
      if (((e.third_party || {}).vtt || {}).worn === false && !it.att) it.worn = false;
      // контейнер из GCS (id с заглавной E или есть вложения) остается контейнером, даже пустой; оружие с обвесами — нет
      if (Array.isArray(e.children) && !(e.weapons || []).length && (/^E/.test(e.id || '') || e.children.length)) it.box = true;
      d.equip.push(it);
      walkE(e.children, it, e, stored);
    });
  walkE(j.equipment, null, null, false);
  walkE(j.other_equipment, null, null, true);
  autoMags(d);
  const hpC = (j.attributes || []).find(a => a.attr_id === 'hp'),
    fpC = (j.attributes || []).find(a => a.attr_id === 'fp');
  const c = {
    name: P.name || 'Без имени',
    facts: [
      { k: 'Возраст', v: P.age || '' },
      { k: 'Рост', v: P.height || '' },
      { k: 'Вес', v: P.weight || '' },
      ...PROF.filter(([k]) => P[k]).map(([k, n]) => ({ k: n, v: String(P[k]) })),
    ],
    data: d,
  };
  // заметки GCS — отдельным текстом персонажа (сами записи заметок уходят назад без изменений)
  const N = [];
  const walkN = rows => (rows || []).forEach(r => (r.children ? walkN(r.children) : r.text && N.push(r.text)));
  walkN(j.notes);
  if (N.length) {
    const esc = s => String(s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
    c.texts = [{ id: uid(), title: 'Заметки из GCS', html: N.map(t => `<p>${esc(t).replace(/\n/g, '<br>')}</p>`).join('') }];
  }
  const C = calc(d);
  if (hpC && hpC.calc && hpC.calc.current != null) d.hpLost = Math.max(0, C.hp - hpC.calc.current);
  if (fpC && fpC.calc && fpC.calc.current != null) d.fpLost = Math.max(0, C.fp - fpC.calc.current);
  if (P.portrait) c.portrait = 'data:image/png;base64,' + P.portrait;
  return c;
}
Object.assign(GURPS4, { fromGCS, gDefs, gcsCalc, gid, parseDmg, toGCS });
