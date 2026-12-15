import { GURPS4 } from './engine-gurps.js';
import { Inv } from './util.js';
import './gurps-gcs.js';
// Обмен персонажем GURPS с gmentor (gmentor.ru) в его родном формате — XML («Файл ментора», .xml).
// VTT Workshop © Sardor Isakhodjaev.
//
// gmentor принимает поверх персонажа только этот XML (загрузка JSON .gcs у него отключена), поэтому выгрузка для него — XML.
// Формат — XML старого GCS 4 со своими полями: name-loc (русское имя), description-loc (описание), state у снаряжения
// («equipped» — надето, «carried» — с собой, «not carried» — сложено отдельно), color (цвет строки).
// Устройство взято из файла, сохраненного gmentor, и из его же выгрузки в GCS (gcs-export.js).
//
// Импорт: XML → запись в виде GCS 5 → fromGCS (тот же разбор, что у .gcs). У каждой записи в исходной записи GCS (поле gcs)
// лежит ее XML (_gmx) — при выгрузке он берется за основу, и в gmentor возвращается все, чего приложение не знает:
// описания, категории, требования, группы переключателей модификаторов, модификаторы обвесов, боеприпасы.
const { calc, lv } = GURPS4;

const num = s => {
  const n = parseFloat(String(s == null ? '' : s).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const kids = (el, tag) => [...((el && el.children) || [])].filter(c => !tag || c.tagName.toLowerCase() === tag);
const kid = (el, tag) => kids(el, tag)[0];
const txt = (el, tag) => {
  const k = tag ? kid(el, tag) : el;
  return k ? k.textContent.replace(/\s+$/g, '').replace(/^\s+/g, '') : '';
};
const CMP = { 'starts with': 'starts_with', is: 'is', contains: 'contains', 'is anything': 'is_anything', 'ends with': 'ends_with' };
const CMP_X = Object.fromEntries(Object.entries(CMP).map(([a, b]) => [b, a]));
const LOC_IN = { feet: 'foot', hands: 'hand', arms: 'arm', legs: 'leg', eyes: 'eye', 'full body': 'all' };
const LOC_OUT = { foot: 'feet', hand: 'hands', arm: 'arms', leg: 'legs', eye: 'eyes', all: 'full body' };
const DT = ['burn', 'cor', 'cr', 'cut', 'imp', 'pi', 'tox', 'fat'];

// ---------- импорт ----------
// урон XML («sw+2 cut», «7d pi», «1d imp» с level_mod) → урон GCS 5 {st, base, type}
function dmgIn(s, levels) {
  const m = String(s || '')
    .trim()
    .match(/^(thr|sw)?\s*([+-]?\d*d?[+-]?\d*)?\s*(\([\d.]+\))?\s*(.*)$/i);
  if (!m) return { type: '' };
  const o = { type: (m[4] || '').trim() };
  if (m[1]) o.st = m[1].toLowerCase();
  let base = (m[2] || '').trim();
  if (levels && /^\d*d/.test(base)) {
    const d = base.match(/^(\d*)d([+-]\d+)?$/) || [];
    base = `${(Number(d[1]) || 1) * levels}d${d[2] || ''}`;
  }
  if (base) o.base = base;
  if (m[3]) o.armor_divisor = num(m[3].slice(1));
  return o;
}
const addAdds = (o, n) => {
  if (!n) return;
  const b = String(o.base || ''),
    d = b.match(/^(\d*d)?([+-]\d+)?$/) || [];
  const add = (Number(d[2]) || 0) + n;
  o.base = (d[1] || '') + (add ? (add > 0 ? '+' : '') + add : '');
  if (o.st && o.base && !/^[+-]/.test(o.base)) o.base = '+' + o.base;
};
function defsIn(el) {
  return kids(el, 'default').map(d => {
    const t = txt(d, 'type').toLowerCase(),
      o = { type: t === 'skill' ? 'skill' : t };
    if (txt(d, 'name')) o.name = txt(d, 'name');
    if (txt(d, 'specialization')) o.specialization = txt(d, 'specialization');
    if (num(txt(d, 'modifier'))) o.modifier = num(txt(d, 'modifier'));
    return o;
  });
}
// оружие записи; mods — включенные модификаторы черты (природная атака: урон +N, ближний бой, делитель брони)
function weaponsIn(el, levels, mods = []) {
  return [...kids(el, 'melee_weapon'), ...kids(el, 'ranged_weapon')].map(w => {
    const ranged = w.tagName.toLowerCase() === 'ranged_weapon',
      lm = (kid(w, 'damage') || {}).getAttribute && kid(w, 'damage').getAttribute('level_mod') === 'yes',
      dmg = dmgIn(txt(w, 'damage'), lm ? levels : 0);
    const o = { id: (ranged ? 'W' : 'w') + Math.random().toString(36).slice(2, 12), damage: dmg, defaults: defsIn(w) };
    for (const k of ['strength', 'usage', 'reach', 'parry', 'block', 'accuracy', 'range', 'rate_of_fire', 'shots', 'bulk', 'recoil'])
      if (txt(w, k)) o[k] = txt(w, k);
    let melee = !ranged;
    for (const m of mods) {
      const em = kid(m, 'equipment_modifier');
      if (!em) continue;
      for (const x of kids(em)) {
        const ty = x.getAttribute('type') || '',
          tag = x.tagName.toLowerCase();
        if (tag === 'damage' && ty === 'damage value') addAdds(dmg, num(x.textContent));
        if (tag === 'damage' && ty === 'damage dr') dmg.armor_divisor = num(x.textContent);
        if (tag === 'reach' && ty === 'create') {
          o.reach = txt(x);
          melee = true;
        }
        if (['accuracy', 'range', 'rate_of_fire', 'recoil'].includes(tag) && ty === 'override') {
          if (txt(x)) o[tag] = txt(x);
          else delete o[tag];
        }
      }
    }
    o.id = (melee ? 'w' : 'W') + o.id.slice(1);
    return o;
  });
}
function featuresIn(el, perLevel) {
  const F = [];
  for (const b of kids(el, 'attribute_bonus')) {
    const a = txt(b, 'attribute').toLowerCase().replace(/\s+/g, '_'),
      n = num(txt(b, 'amount')),
      lim = txt(b, 'limitation');
    if (!a || !n) continue;
    if (a === 'reaction') F.push({ type: 'reaction_bonus', amount: n, ...(lim ? { situation: lim } : {}) });
    else F.push({ type: 'attribute_bonus', attribute: a, amount: n, ...(lim ? { limitation: lim } : {}) });
  }
  for (const b of kids(el, 'skill_bonus')) {
    const nm = kid(b, 'name'),
      q = txt(nm);
    if (!q || !num(txt(b, 'amount'))) continue;
    const f = {
      type: 'skill_bonus',
      selection_type: 'skills_with_name',
      name: { compare: CMP[nm.getAttribute('compare')] || 'is', qualifier: q },
      amount: num(txt(b, 'amount')),
    };
    const sp = kid(b, 'specialization');
    if (sp && sp.getAttribute('compare') !== 'is anything' && txt(sp))
      f.specialization = { compare: CMP[sp.getAttribute('compare')] || 'is', qualifier: txt(sp) };
    F.push(f);
  }
  for (const b of kids(el, 'dr_bonus')) {
    const loc = txt(b, 'location').toLowerCase(),
      am = kid(b, 'amount'),
      n = num(txt(am)),
      pl = perLevel || (am && am.getAttribute('level_mod') === 'yes'),
      spec = kids(b, 'damage-type')
        .map(t => txt(t))
        .join('');
    if (!loc || !n) continue;
    const base = { type: 'dr_bonus', amount: n, ...(pl ? { per_level: true } : {}), ...(spec ? { specialization: spec } : {}) };
    if (/except/.test(loc) && /eye/.test(loc)) {
      F.push({ ...base, locations: ['all'] });
      F.push({ ...base, locations: ['eye'], amount: -n });
    } else F.push({ ...base, locations: [LOC_IN[loc] || loc] });
  }
  return F;
}
const tagsIn = el => [
  ...kids(kid(el, 'categories'), 'category').map(c => txt(c)),
  ...txt(el, 'type')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),
];
const locIn = (o, el) => {
  const ru = txt(el, 'name-loc');
  if (ru && ru !== o.name) o.third_party = { gmentor: { loc: ru } };
  const c = Number(el.getAttribute && el.getAttribute('color'));
  if (c >= 1 && c <= 15) o.third_party = { ...(o.third_party || {}), gmentor: { ...((o.third_party || {}).gmentor || {}), color: c } };
  return o;
};
const gid = p => p + Math.random().toString(36).slice(2, 14);
const keepXml = (o, el) => ((o._gmx = el.outerHTML), o);

function traitIn(el) {
  const lvls = num(txt(el, 'levels')),
    ppl = num(txt(el, 'points_per_level')),
    modsEl = kids(el, 'modifier'),
    on = modsEl.filter(m => m.getAttribute('enabled') !== 'no');
  const o = {
    id: gid('t'),
    name: txt(el, 'name') || txt(el, 'name-loc'),
    reference: txt(el, 'reference'),
    tags: tagsIn(el),
    base_points: num(txt(el, 'base_points')),
  };
  // уровень 0 — настоящий (Магичность 0: 5 очков без уровней); 1 — только если уровня в файле нет
  const lvRaw = String(txt(el, 'levels') || '').trim();
  if (ppl) Object.assign(o, { points_per_level: ppl, levels: lvRaw !== '' && Number.isFinite(lvls) ? lvls : 1, can_level: true });
  const cr = kid(el, 'cr');
  if (cr && num(txt(cr))) {
    o.cr = num(txt(cr));
    if (cr.getAttribute('adj')) o.cr_adj = cr.getAttribute('adj').replace(/\s+/g, '_');
  }
  if (txt(el, 'notes')) o.local_notes = txt(el, 'notes');
  if (txt(el, 'description-loc')) o.userdesc = txt(el, 'description-loc');
  const mods = modsEl.map(m => {
    const c = kid(m, 'cost'),
      ty = c ? c.getAttribute('type') : '',
      v = txt(c);
    const mo = {
      id: gid('m'),
      name: txt(m, 'name'),
      cost_adj: ty === 'multiplier' ? 'x' + v : ty === 'points' ? v : /%/.test(v) ? v : v + '%',
    };
    if (txt(m, 'reference')) mo.reference = txt(m, 'reference');
    if (txt(m, 'affects')) mo.affects = txt(m, 'affects');
    if (txt(m, 'notes')) mo.local_notes = txt(m, 'notes');
    if (m.getAttribute('enabled') === 'no') mo.disabled = true;
    return keepXml(mo, m);
  });
  if (mods.length) o.modifiers = mods;
  // бонусы черты и ее включенных модификаторов (Внешность: реакция +1 от «Привлекательной»)
  const F = [...featuresIn(el), ...on.flatMap(m => featuresIn(m))];
  if (F.length) o.features = F;
  const W = weaponsIn(el, lvls || 1, on);
  if (W.length) o.weapons = W;
  return keepXml(locIn(o, el), el);
}
function skillIn(el, tech) {
  const o = {
    id: gid(tech ? 'q' : 's'),
    name: txt(el, 'name') || txt(el, 'name-loc'),
    reference: txt(el, 'reference'),
    tags: tagsIn(el),
    difficulty: (() => {
      const d = txt(el, 'difficulty').toLowerCase().replace(/\s/g, '');
      return tech ? d.split('/').pop() : d;
    })(),
    points: num(txt(el, 'points')),
  };
  if (tech) {
    const D = defsIn(el)[0];
    if (D) o.default = D;
    if (txt(el, 'limit')) o.limit = num(txt(el, 'limit'));
  } else {
    if (txt(el, 'specialization')) o.specialization = txt(el, 'specialization');
    const tl = kid(el, 'tech_level');
    if (tl) o.tech_level = txt(tl);
    const D = defsIn(el);
    if (D.length) o.defaults = D;
    if (txt(el, 'encumbrance_penalty_multiplier')) o.encumbrance_penalty_multiplier = num(txt(el, 'encumbrance_penalty_multiplier'));
  }
  if (txt(el, 'notes')) o.local_notes = txt(el, 'notes');
  const F = featuresIn(el);
  if (F.length) o.features = F;
  return keepXml(locIn(o, el), el);
}
function spellIn(el) {
  const o = {
    id: gid('p'),
    name: txt(el, 'name') || txt(el, 'name-loc'),
    reference: txt(el, 'reference'),
    tags: tagsIn(el),
    difficulty: (d => (d.includes('/') ? d : 'iq/' + d))(txt(el, 'difficulty').toLowerCase()),
    points: num(txt(el, 'points')),
  };
  if (txt(el, 'college')) o.college = [txt(el, 'college')];
  for (const k of ['spell_class', 'casting_cost', 'maintenance_cost', 'casting_time', 'duration']) if (txt(el, k)) o[k] = txt(el, k);
  return keepXml(locIn(o, el), el);
}
// вес «2.4/0.4» (с боезапасом/пустой) — берется первое число
const wIn = el => {
  const w = txt(el, 'weight');
  return w ? `${num(w.split('/')[0])} lb` : '0 lb';
};
let ORD = 0;
function equipIn(el, par) {
  // порядок верхних предметов — как в файле (сложенное отдельно не уезжает в конец); вложенные идут со своим контейнером
  const ordAttr = el.getAttribute('data-ord');
  el.removeAttribute('data-ord');
  const o = {
    id: gid(el.tagName.toLowerCase() === 'equipment_container' ? 'E' : 'e'),
    _ord: par ? par._ord : ordAttr != null ? Number(ordAttr) : ORD++,
    description: txt(el, 'description').split('\n')[0].trim(),
    reference: txt(el, 'reference'),
    tags: tagsIn(el),
    base_value: String(num(txt(el, 'value'))),
    base_weight: wIn(el),
    // количество 0 (кончились стрелы) сохраняется, пустое — 1 (как в переносе GCS)
    quantity: String(txt(el, 'quantity')).trim() === '0' ? 0 : num(txt(el, 'quantity')) || 1,
  };
  if (txt(el, 'tech_level')) o.tech_level = txt(el, 'tech_level');
  if (txt(el, 'legality_class')) o.legality_class = txt(el, 'legality_class');
  if (txt(el, 'notes')) o.local_notes = txt(el, 'notes');
  const st = (el.getAttribute('state') || '').toLowerCase();
  o.equipped = st !== 'not carried' && st !== 'other';
  if (st === 'carried') o._carried = true;
  const F = featuresIn(el);
  // обвесы: «+1 к навыку» лазерного прицела переходят в поправку к навыку этим оружием
  const sk = kids(el)
    .filter(c => /^equipment/.test(c.tagName.toLowerCase()))
    .flatMap(c => kids(kid(c, 'equipment_modifier'), 'skill_level'))
    .reduce((n, x) => n + num(x.textContent), 0);
  // поправка самого качества (серое −1, зеленое +1) — в свойства оружия; в grade.gw запоминается, что она не из обвесов
  const gw = Number(el.getAttribute('data-vtt-w')) || 0;
  el.removeAttribute('data-vtt-w');
  if (sk + gw) F.push({ type: 'skill_bonus', selection_type: 'this_weapon', amount: sk + gw });
  if (F.length) o.features = F;
  const W = weaponsIn(el, 0);
  if (W.length) o.weapons = W;
  const c = Number(el.getAttribute('color'));
  if (c >= 1 && c <= 15) o.third_party = { gmentor: { color: c } };
  // качество и материал (АвПП): см. foldGrade — ключи хранятся так же, как в .gcs (third_party.vtt.grade)
  const gq = el.getAttribute('data-vtt-q') || '',
    gm = el.getAttribute('data-vtt-m') || '';
  el.removeAttribute('data-vtt-q');
  el.removeAttribute('data-vtt-m');
  if (gq || gm) o.third_party = { ...(o.third_party || {}), vtt: { grade: { q: gq, m: gm, ...(gw ? { gw } : {}) } } };
  // что дает обвес или боеприпас (модификатор снаряжения gmentor): для показа в инвентаре
  const fx = [];
  for (const em of kids(el, 'equipment_modifier')) {
    if (em.getAttribute('ammunition') === 'yes') fx.push('боеприпас');
    for (const x of kids(em)) {
      const t = x.tagName.toLowerCase(),
        ty = x.getAttribute('type') || '',
        v = txt(x);
      if (t === 'skill_level' && v) fx.push(`${/^[+-]/.test(v) ? v : '+' + v} к навыку`);
      else if (t === 'accuracy' && v) fx.push(`точность ${/^[+-]/.test(v) ? v : '+' + v}`);
      else if (t === 'damage' && ty === 'damage value' && v) fx.push(`урон ${num(v) > 0 ? '+' : ''}${v}`);
      else if (t === 'damage' && ty === 'damage dr' && v) fx.push(`делитель брони (${v})`);
      else if (t === 'damage' && ty === 'damage type' && v && v !== '--') fx.push('тип урона: ' + v);
      else if (t === 'value' && ty === 'multiply' && v) fx.push(`цена ×${v}`);
      else if (t === 'reach' && v) fx.push('досягаемость ' + v);
      else if (t === 'range' && v) fx.push('дальность ' + v);
    }
  }
  if (fx.length) o.fx = fx;
  if (el.tagName.toLowerCase() === 'equipment_container')
    o.children = kids(el)
      .filter(c => /^equipment(_container)?$/.test(c.tagName.toLowerCase()))
      .map(c => equipIn(c, o));
  // XML записи без вложенных: вложенные выгружаются из приложения заново
  const cl = el.cloneNode(true);
  kids(cl)
    .filter(c => /^equipment(_container)?$/.test(c.tagName.toLowerCase()))
    .forEach(c => c.remove());
  o._gmx = cl.outerHTML;
  return o;
}
const dateIn = s => {
  const m = String(s || '').match(/(\d+)\.(\d+)\.(\d+)\s*(\d+:\d+)?/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${m[4] || '00:00'}:00Z` : '';
};
const parse = text =>
  new DOMParser()
    .parseFromString(
      String(text)
        .replace(/<template(\s|>)/g, '<template-fix$1')
        .replace(/<\/template>/g, '</template-fix>'),
      'text/html'
    )
    .querySelector('character');
const isGmx = text => /<character[\s>]/i.test(String(text || '').slice(0, 4000));

// XML gmentor → персонаж приложения
// Качество и материал предмета в gmentor — обвесы (equipment_modifier), как «Отличное качество» у оружия: вложенная запись
// «Качество АвПП: серое» или «Материал АвПП: медь» с категорией «Качество АвПП» / «Материал АвПП». Цена, вес, урон и СП в самом
// предмете уже пересчитаны, поэтому числовых правок обвес не несет — только отметку и текст. Здесь отметки снимаются с обвесов
// и записываются предмету (data-vtt-q, data-vtt-m): дальше их читает equipIn.
const GCAT = { q: 'Качество АвПП', m: 'Материал АвПП' };
const catsOf = el => kids(kid(el, 'categories'), 'category').map(x => x.textContent.trim());
function foldGrade(S, root) {
  if (!root || !(GURPS4.Grade && GURPS4.Grade.tables)) return;
  const T = GURPS4.Grade.tables(S);
  for (const el of [...root.querySelectorAll('equipment, equipment_container')]) {
    const marks = kids(el).filter(c => c.tagName.toLowerCase() === 'equipment' && catsOf(c).some(x => x === GCAT.q || x === GCAT.m));
    if (!marks.length) continue;
    for (const m of marks) {
      const isQ = catsOf(m).includes(GCAT.q),
        nm = txt(m, 'description')
          .replace(/^[^:]*:/, '')
          .trim()
          .toLowerCase(),
        R = (isQ ? T.quality : T.materials).find(x => x.id && x.name.toLowerCase() === nm);
      if (R) el.setAttribute(isQ ? 'data-vtt-q' : 'data-vtt-m', R.id);
      if (isQ && R) {
        // поправка к навыку из обвеса качества: записывается предмету отдельно от обвесов-прицелов (data-vtt-w)
        const gw = kids(kid(m, 'equipment_modifier'), 'skill_level').reduce((n, x) => n + num(x.textContent), 0);
        if (gw) el.setAttribute('data-vtt-w', String(gw));
      }
      m.remove();
    }
    // предмет стал контейнером только из-за обвеса: возвращается обычной записью
    if (
      el.tagName.toLowerCase() === 'equipment_container' &&
      !kids(el).some(c => /^equipment(_container)?$/.test(c.tagName.toLowerCase()))
    ) {
      const n = el.ownerDocument.createElement('equipment');
      [...el.attributes].forEach(a => n.setAttribute(a.name, a.value));
      n.removeAttribute('open');
      while (el.firstChild) n.appendChild(el.firstChild);
      el.replaceWith(n);
    }
  }
}
function fromGMX(S, text) {
  ORD = 0;
  const X = parse(text);
  if (!X) throw new Error('Это не файл персонажа GMentor');
  const P = kid(X, 'profile') || X.ownerDocument.createElement('profile');
  const p = k => txt(P, k);
  const unit = (v, u) => (v && /^[\d.,]+$/.test(v) ? `${v} ${u}` : v);
  const ST = num(txt(X, 'st')) || 10,
    DX = num(txt(X, 'dx')) || 10,
    IQ = num(txt(X, 'iq')) || 10,
    HT = num(txt(X, 'ht')) || 10;
  const start = num(txt(X, 'total_points')),
    earned = num(txt(X, 'earn_points')),
    made = dateIn(txt(X, 'created_date')),
    mod = dateIn(txt(X, 'modified_date'));
  const j = {
    version: 5,
    total_points: start + earned,
    points_record: [
      { when: made || mod, points: start, reason: 'Initial points' },
      ...(earned ? [{ when: mod || made, points: earned, reason: 'Заработано' }] : []),
    ],
    created_date: made,
    profile: {
      name: p('name'),
      age: p('age'),
      birthday: p('birthday'),
      gender: p('gender'),
      height: unit(p('height'), 'cm'),
      weight: unit(p('weight'), 'kg'),
      hair: p('hair'),
      eyes: p('eyes'),
      skin: p('skin'),
      handedness: p('handedness'),
      player_name: p('player_name'),
      title: p('title'),
      religion: p('religion'),
      tech_level: p('tech_level'),
      SM: num(p('sm')),
      race: p('race'),
    },
    attributes: [
      { attr_id: 'st', adj: ST - 10 },
      { attr_id: 'dx', adj: DX - 10 },
      { attr_id: 'iq', adj: IQ - 10 },
      { attr_id: 'ht', adj: HT - 10 },
      { attr_id: 'will', adj: num(txt(X, 'will')) },
      { attr_id: 'per', adj: num(txt(X, 'perception')) },
      { attr_id: 'basic_speed', adj: num(txt(X, 'speed')) },
      { attr_id: 'basic_move', adj: num(txt(X, 'move')) },
      { attr_id: 'fp', adj: num(txt(X, 'fp')) },
      { attr_id: 'hp', adj: num(txt(X, 'hp')) },
    ],
  };
  // id расы и класса АвПП (элементы профиля vtt_race и vtt_class) — как third_party.vtt.origin у GCS
  if (p('vtt_race') || p('vtt_class'))
    j.third_party = {
      vtt: { origin: { ...(p('vtt_race') ? { race: p('vtt_race') } : {}), ...(p('vtt_class') ? { cls: p('vtt_class') } : {}) } },
    };
  const portrait = p('portrait').replace(/^data:image\/\w+;base64,/, '');
  if (portrait && /^[A-Za-z0-9+/=\s]+$/.test(portrait)) j.profile.portrait = portrait.replace(/\s/g, '');
  // черты; контейнер расы (type="race") и прочие контейнеры
  const walkT = L =>
    L.flatMap(el => {
      const t = el.tagName.toLowerCase();
      if (t === 'advantage') return [traitIn(el)];
      if (t === 'advantage_container') {
        const ty = (el.getAttribute('type') || '').toLowerCase();
        const o = {
          id: gid('T'),
          name: txt(el, 'name') || txt(el, 'name-loc'),
          ...(ty === 'race' ? { container_type: 'ancestry' } : ty ? { container_type: ty.replace(/\s+/g, '_') } : {}),
          children: walkT(kids(el)),
        };
        const cl = el.cloneNode(true);
        kids(cl)
          .filter(c => /^advantage/.test(c.tagName.toLowerCase()))
          .forEach(c => c.remove());
        o._gmx = cl.outerHTML;
        return [locIn(o, el)];
      }
      return [];
    });
  j.traits = walkT(kids(kid(X, 'advantage_list')));
  const walkS = L =>
    L.flatMap(el => {
      const t = el.tagName.toLowerCase();
      if (t === 'skill') return [skillIn(el)];
      if (t === 'technique') return [skillIn(el, true)];
      if (t === 'skill_container') return [{ id: gid('S'), name: txt(el, 'name') || txt(el, 'name-loc'), children: walkS(kids(el)) }];
      return [];
    });
  j.skills = walkS(kids(kid(X, 'skill_list')));
  const walkP = L =>
    L.flatMap(el => {
      const t = el.tagName.toLowerCase();
      if (t === 'spell') return [spellIn(el)];
      if (t === 'spell_container') return [{ id: gid('P'), name: txt(el, 'name') || txt(el, 'name-loc'), children: walkP(kids(el)) }];
      return [];
    });
  j.spells = walkP(kids(kid(X, 'spell_list')));
  foldGrade(S, kid(X, 'equipment_list'));
  const E = kids(kid(X, 'equipment_list')).filter(c => /^equipment(_container)?$/.test(c.tagName.toLowerCase()));
  E.forEach((e, i) => e.setAttribute('data-ord', i));
  const other = el => /^(not carried|other)$/.test((el.getAttribute('state') || '').toLowerCase());
  j.equipment = E.filter(e => !other(e)).map(e => equipIn(e));
  j.other_equipment = E.filter(other).map(e => equipIn(e));
  const notes = txt(X, 'notes') || txt(P, 'notes');
  if (notes) j.notes = [{ id: gid('n'), text: notes }];
  const c = GURPS4.fromGCS(S, j);
  // порядок снаряжения — как в файле (сложенное отдельно не уходит в конец списка)
  c.data.equip.sort((a, b) => ((a.gcs || {})._ord ?? 0) - ((b.gcs || {})._ord ?? 0));
  c.data.equip.forEach(e => {
    if (!e.gcs) return;
    delete e.gcs._ord;
    // где лежал предмет при загрузке — чтобы при выгрузке не трогать отметки того, что не перекладывали
    e.gcs._in0 = e.inside || '';
    e.gcs._st0 = !!e.stored;
  });
  const d = c.data;
  // все, что нужно gmentor при обратной загрузке: шапка файла, профиль, пороги недостатков и причуд
  const top = X.cloneNode(true);
  kids(top)
    // списки пересобираются из приложения; история правок gmentor остается как есть
    .filter(k => /_list$/.test(k.tagName.toLowerCase()))
    .forEach(k => (k.innerHTML = ''));
  const pp = kid(top, 'profile'),
    pi = pp && kid(pp, 'portrait');
  if (pi) pi.innerHTML = '';
  d.gmxTop = top.outerHTML;
  // «с собой» (carried) в gmentor — не надето: такие вещи не идут в атаки и СП
  (d.equip || []).forEach(e => {
    if (e.gcs && e.gcs._carried) {
      e.worn = false;
      delete e.gcs._carried;
    }
  });
  return c;
}

// ---------- выгрузка ----------
const esc = s => String(s == null ? '' : s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
const doc = () => document.implementation.createHTMLDocument('');
function elOf(D, html) {
  const t = D.createElement('div');
  t.innerHTML = html;
  return t.firstElementChild;
}
// поставить текст в дочерний тег (создать, если нет); value === null — убрать тег
function put(D, el, tag, value, before) {
  let k = kid(el, tag);
  if (value === null || value === undefined) {
    if (k) k.remove();
    return;
  }
  if (!k) {
    k = D.createElement(tag);
    const b = before && kid(el, before);
    if (b) el.insertBefore(k, b);
    else el.appendChild(k);
  }
  k.textContent = String(value);
}
const costOut = adj => {
  const v = String(adj == null ? '' : adj).trim();
  if (/^x/i.test(v)) return ['multiplier', v.slice(1)];
  if (/%$/.test(v)) return ['percentage', v.replace('%', '')];
  return ['points', v || '0'];
};
const lbsOut = w => {
  const m = String(w || '').match(/([\d.]+)\s*(lb|kg|oz)?/);
  if (!m) return '';
  const n = Number(m[1]) || 0;
  return String(Math.round((m[2] === 'kg' ? n * 2 : m[2] === 'oz' ? n / 16 : n) * 1000) / 1000);
};
const dmgOut = w => String(w.damage || '').replace(/^(thr|sw)\s+([+-])/i, '$1$2');
function defsOut(D, el, L) {
  kids(el, 'default').forEach(k => k.remove());
  (L || []).forEach(x => {
    const d = D.createElement('default');
    const t = x.type === 'skill' ? 'Skill' : String(x.type || '').toUpperCase() === 'PER' ? 'Per' : String(x.type || '').toUpperCase();
    d.innerHTML = `<type>${esc(t)}</type>${x.name ? `<name>${esc(x.name)}</name>` : ''}${x.specialization ? `<specialization>${esc(x.specialization)}</specialization>` : ''}<modifier>${Number(x.modifier) || 0}</modifier>`;
    el.appendChild(d);
  });
}
function weaponsOut(D, el, W) {
  [...kids(el, 'melee_weapon'), ...kids(el, 'ranged_weapon')].forEach(k => k.remove());
  (W || []).forEach(w => {
    const x = D.createElement(w.ranged ? 'ranged_weapon' : 'melee_weapon');
    const f = ['strength', 'usage', 'reach', 'parry', 'block', 'accuracy', 'range', 'rate_of_fire', 'shots', 'bulk', 'recoil']
      .filter(k => w[k] != null && w[k] !== '')
      .map(k => `<${k}>${esc(w[k])}</${k}>`)
      .join('');
    x.innerHTML = `<damage>${esc(dmgOut(w))}</damage>${f}`;
    defsOut(D, x, w.defaults);
    el.appendChild(x);
  });
}
function featuresOut(D, el, F) {
  ['attribute_bonus', 'skill_bonus', 'dr_bonus'].forEach(t => kids(el, t).forEach(k => k.remove()));
  const merged = {};
  (F || []).forEach(f => {
    if (f.type === 'attribute_bonus' || f.type === 'reaction_bonus') {
      const a = f.type === 'reaction_bonus' ? 'reaction' : String(f.attribute || '').replace(/_/g, ' ');
      el.appendChild(
        elOf(
          D,
          `<attribute_bonus><attribute>${esc(a)}</attribute><amount>${Number(f.amount) || 0}</amount>${f.limitation || f.situation ? `<limitation>${esc(f.limitation || f.situation)}</limitation>` : ''}</attribute_bonus>`
        )
      );
    } else if (f.type === 'skill_bonus' && f.selection_type === 'skills_with_name' && f.name) {
      const sp = f.specialization
        ? `<specialization compare="${CMP_X[f.specialization.compare] || 'is'}">${esc(f.specialization.qualifier || '')}</specialization>`
        : '<specialization compare="is anything"></specialization>';
      el.appendChild(
        elOf(
          D,
          `<skill_bonus><name compare="${CMP_X[f.name.compare] || 'is'}">${esc(f.name.qualifier || '')}</name>${sp}<amount>${Number(f.amount) || 0}</amount></skill_bonus>`
        )
      );
    } else if (f.type === 'dr_bonus') {
      // «все тело» и «глаза −N» за уровень — как в gmentor: «full body except eyes»
      const L = f.locations || [];
      const key = JSON.stringify([f.specialization || '', f.per_level ? 1 : 0]);
      if (L.includes('all')) (merged[key] = merged[key] || { f, all: 0, eye: 0 }).all += Number(f.amount) || 0;
      else if (L.length === 1 && L[0] === 'eye' && Number(f.amount) < 0)
        (merged[key] = merged[key] || { f, all: 0, eye: 0 }).eye += Number(f.amount);
      else
        L.forEach(l =>
          el.appendChild(
            elOf(
              D,
              `<dr_bonus><location>${esc(LOC_OUT[l] || l)}</location><amount${f.per_level ? ' level_mod="yes"' : ''}>${Number(f.amount) || 0}</amount>${dtOut(f.specialization)}</dr_bonus>`
            )
          )
        );
    }
  });
  Object.values(merged).forEach(({ f, all, eye }) => {
    if (!all) return;
    const loc = eye === -all ? 'full body except eyes' : 'full body';
    el.appendChild(
      elOf(
        D,
        `<dr_bonus><location>${loc}</location><amount${f.per_level ? ' level_mod="yes"' : ''}>${all}</amount>${dtOut(f.specialization)}</dr_bonus>`
      )
    );
  });
}
const dtOut = sp =>
  sp
    ? (
        String(sp)
          .toLowerCase()
          .match(/burn|cor|cr|cut|imp|pi|tox|fat/g) || []
      )
        .filter(t => DT.includes(t))
        .map(t => `<damage-type>${t}</damage-type>`)
        .join('')
    : '';
const catsOut = (D, el, tags) => {
  const c = kid(el, 'categories');
  if (c) return;
  const L = (tags || []).filter(t => !/^(Mental|Physical|Social|Exotic|Supernatural)$/.test(t) && !GURPS4.svcTag(t));
  if (L.length) el.appendChild(elOf(D, `<categories>${L.map(t => `<category>${esc(t)}</category>`).join('')}</categories>`));
};
const J = x => JSON.stringify(x === undefined ? null : x);

function traitOut(D, t) {
  const r = t.gcs || {},
    el = r._gmx ? elOf(D, r._gmx) : D.createElement('advantage');
  if (!r._gmx) el.setAttribute('version', '2');
  // ключ записи — английское название (как в GCS и gmentor), русское — в name-loc; у новых записей с `en` ключ берется из него
  const enT =
    !r._gmx && t.en && t.en !== t.name && !t.ruOrig
      ? t.en + (/\(/.test(t.en) ? '' : (String(t.name).match(/\s*\([^)]*\)\s*$/) || [''])[0])
      : '';
  put(D, el, 'name', enT || (t.ruOrig ? t.ru || t.name : t.name));
  put(D, el, 'name-loc', t.ru || (r._gmx ? txt(el, 'name-loc') || t.name : t.name));
  const lvl = !!(t.points_per_level || t.can_level);
  put(D, el, 'base_points', t.base_points || (kid(el, 'base_points') ? 0 : null));
  put(D, el, 'points_per_level', lvl ? t.points_per_level || 0 : null);
  put(D, el, 'levels', lvl ? lv(t) : null);
  if (t.cr) {
    put(D, el, 'cr', t.cr);
    if ((r.cr_adj || '') && !kid(el, 'cr').getAttribute('adj')) kid(el, 'cr').setAttribute('adj', r.cr_adj.replace(/_/g, ' '));
  } else put(D, el, 'cr', null);
  put(D, el, 'notes', t.notes || null);
  if (!r._gmx) {
    put(D, el, 'reference', t.reference || '');
    if (t.desc) put(D, el, 'description-loc', t.desc);
  }
  // модификаторы: исходные (с группами переключателей) с новыми отметками «включен»; новые — заново
  const M = kids(el, 'modifier');
  M.forEach(m => m.remove());
  (t.mods || []).forEach(m => {
    const g = m.gcs && m.gcs._gmx;
    const x = g ? elOf(D, g) : D.createElement('modifier');
    if (!g) {
      x.setAttribute('version', '1');
      const [ty, v] = costOut(m.adj);
      x.innerHTML = `<name>${esc(m.name)}</name>${m.notes ? `<notes>${esc(m.notes)}</notes>` : ''}<cost type="${ty}">${esc(v)}</cost><affects>${esc(m.affects || 'total')}</affects>${m.reference ? `<reference>${esc(m.reference)}</reference>` : ''}`;
    } else {
      put(D, x, 'name', m.name);
      const [ty, v] = costOut(m.adj),
        c = kid(x, 'cost');
      if (c && (c.getAttribute('type') !== ty || num(c.textContent) !== num(v))) {
        c.setAttribute('type', ty);
        c.textContent = v;
      }
    }
    x.setAttribute('enabled', m.on ? 'yes' : 'no');
    el.appendChild(x);
  });
  // бонусы и оружие: если приложение их не меняло — как в XML (там они могут жить внутри модификаторов)
  if (!r._gmx || J(t.features) !== t.feat0)
    featuresOut(
      D,
      el,
      (t.features || []).filter(f => !r._gmx || true)
    );
  const wChanged = (t.weapons || []).some(w => !w.gcs || w.damage !== w.dmg0 || J(w.defaults) !== w.def0);
  if (!r._gmx || wChanged) weaponsOut(D, el, t.weapons);
  catsOut(D, el, t.tags);
  return el;
}
function skillOut(D, s, d) {
  const r = s.gcs || {},
    el = r._gmx ? elOf(D, r._gmx) : D.createElement(s.tech ? 'technique' : 'skill');
  if (!r._gmx) el.setAttribute('version', '2');
  const enS = !r._gmx && s.en && s.en !== s.name && !s.ruOrig ? s.en : '';
  put(D, el, 'name', enS || (s.ruOrig ? s.ru || s.name : s.name));
  put(D, el, 'name-loc', s.ru || (r._gmx ? txt(el, 'name-loc') || GURPS4.sName(s) : GURPS4.sName(s)));
  if (!s.tech) put(D, el, 'specialization', s.specialization || null);
  const df = String(s.difficulty || 'iq/a'),
    up = df
      .split('/')
      .map((x, i) => (i === 0 ? (x === 'per' ? 'Per' : x === 'will' ? 'Will' : x.toUpperCase()) : x.toUpperCase()))
      .join('/');
  put(D, el, 'difficulty', s.tech ? df.split('/').pop().toUpperCase() : up);
  put(D, el, 'points', Number(s.points) || 0);
  put(D, el, 'notes', s.notes || null);
  if (!r._gmx) {
    put(D, el, 'reference', s.reference || '');
    if (s.tl !== undefined) put(D, el, 'tech_level', s.tl || '');
  }
  if (s.tech) {
    if (!r._gmx || J(s.default) !== s.def0) defsOut(D, el, s.default ? [s.default] : []);
    put(D, el, 'limit', s.limit != null ? s.limit : null);
  } else {
    // навык, привязанный к универсалу («Наука!»), получает умолчание от него без штрафа — так это записывает GCS
    const wild = GURPS4.wildOf(d, s).map(w => ({ type: 'skill', name: w.name }));
    const base = s.defaults || [];
    const add = wild.filter(w => !base.some(x => x.name === w.name && !x.modifier));
    if (!r._gmx || J(s.defaults) !== s.def0 || add.length) defsOut(D, el, [...base, ...add]);
  }
  catsOut(D, el, s.tags);
  return el;
}
function spellOut(D, s) {
  const r = s.gcs || {},
    el = r._gmx ? elOf(D, r._gmx) : D.createElement('spell');
  if (!r._gmx) el.setAttribute('version', '2');
  put(D, el, 'name', s.ruOrig ? s.ru || s.name : s.name);
  put(D, el, 'name-loc', s.ru || (r._gmx ? txt(el, 'name-loc') || s.name : s.name));
  put(D, el, 'difficulty', String(s.difficulty || 'iq/h').toUpperCase());
  put(D, el, 'points', Number(s.points) || 0);
  if (!r._gmx) {
    put(D, el, 'reference', s.reference || '');
    for (const k of ['casting_cost', 'maintenance_cost', 'casting_time', 'duration']) if (s[k]) put(D, el, k, s[k]);
    if ((s.college || [])[0]) put(D, el, 'college', s.college[0]);
  }
  catsOut(D, el, s.tags);
  return el;
}
function equipOut(D, e, d, box) {
  const r = e.gcs || {};
  let el = r._gmx ? elOf(D, r._gmx) : D.createElement(box ? 'equipment_container' : 'equipment');
  // предмет стал контейнером или перестал им быть — меняется тег, содержимое записи переносится
  const want = box ? 'equipment_container' : 'equipment';
  if (el.tagName.toLowerCase() !== want) {
    const n = D.createElement(want);
    [...el.attributes].forEach(a => n.setAttribute(a.name, a.value));
    while (el.firstChild) n.appendChild(el.firstChild);
    el = n;
  }
  if (!r._gmx) el.setAttribute('version', '3');
  if (box && !el.getAttribute('open')) el.setAttribute('open', 'no');
  // отметка: сложено отдельно — «not carried», надето или в руках — «equipped», просто с собой — «carried»
  // содержимое контейнера и обвесы берут отметку верхнего предмета
  let top = e;
  for (let n = 0; n < 8 && Inv.parent(d.equip, top); n++) top = Inv.parent(d.equip, top);
  const carried = !e.stored && Inv.carried(d.equip, e, 'equipped');
  const worn = Inv.worn(d.equip, top);
  const st = !carried ? 'not carried' : worn ? 'equipped' : 'carried',
    st0 = (el.getAttribute('state') || '').toLowerCase();
  // запись без отметки (или «undefined») gmentor считает надетой — такую отметку оставляем как была
  // вложенная вещь, которую не перекладывали, сохраняет свою отметку из файла (gmentor ведет их по отдельности)
  const same = r._gmx && e.inside && r._in0 === e.inside && !!e.stored === !!r._st0;
  if (same) {
    if (!st0) el.removeAttribute('state');
  } else if (!(st === 'equipped' && r._gmx && !['equipped', 'carried', 'not carried', 'other'].includes(st0))) el.setAttribute('state', st);
  const nm = e.ru || e.name;
  if (txt(el, 'description') !== nm) put(D, el, 'description', nm);
  const q0 = e.qty === 0 || e.qty === '0' ? 0 : Number(e.qty) || 1;
  if (!(r._gmx && !kid(el, 'quantity') && q0 === 1)) put(D, el, 'quantity', q0);
  // пустые цена и вес в XML остаются пустыми, пока их не задали; вес «2.4/0.4» не трогаем, если он не менялся
  const v = String(e.value ?? '0').replace(/^\$/, '');
  if (!(r._gmx && !txt(el, 'value') && !num(v))) put(D, el, 'value', v);
  const w0 = txt(el, 'weight');
  if (!(r._gmx && !w0 && !num(lbsOut(e.weight))) && (!w0 || num(w0.split('/')[0]) !== num(lbsOut(e.weight))))
    put(D, el, 'weight', lbsOut(e.weight));
  put(D, el, 'notes', e.notes || null);
  if (!r._gmx) {
    put(D, el, 'reference', e.reference || null);
    put(D, el, 'tech_level', e.tl || null);
    put(D, el, 'legality_class', e.lc || null);
  }
  if (!r._gmx || J(e.dr) !== e.dr0 || J(e.features) !== e.feat0) {
    const F = [
      ...(e.features || []).filter(f => f.selection_type !== 'this_weapon'),
      // правая или левая сторона (левый наруч) в GMentor не пишется: там часть общая (arm), сторона теряется
      ...(e.dr || []).flatMap(z =>
        [...new Set((z.loc || []).map(l => l.replace(/^[rl](arm|hand|leg|foot)$/, '$1')))].map(l => ({
          type: 'dr_bonus',
          locations: [l],
          amount: z.n,
          specialization: z.spec,
        }))
      ),
    ];
    featuresOut(D, el, F);
  }
  const wChanged = (e.weapons || []).some(w => !w.gcs || w.damage !== w.dmg0 || J(w.defaults) !== w.def0);
  if (!r._gmx || wChanged || (e.weapons || []).length !== kids(el, 'melee_weapon').length + kids(el, 'ranged_weapon').length)
    weaponsOut(D, el, e.weapons);
  catsOut(D, el, e.tags);
  const c = ((r.third_party || {}).gmentor || {}).color || 0;
  if (c && !el.getAttribute('color')) el.setAttribute('color', String(c));
  return el;
}
const dateOut = iso => {
  const t = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${p(t.getUTCDate())}.${p(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`;
};
const FACT = {
  gender: 'Пол',
  hair: 'Волосы',
  eyes: 'Глаза',
  skin: 'Кожа',
  handedness: 'Ведущая рука',
  birthday: 'День рождения',
  religion: 'Религия',
  title: 'Титул',
  player_name: 'Игрок',
};
// обвесы качества и материала предмета (см. foldGrade)
function gradeOut(D, S, e, par) {
  const T = GURPS4.Grade.tables(S),
    st = par.getAttribute('state'),
    out = [];
  for (const k of ['q', 'm']) {
    const R = (k === 'q' ? T.quality : T.materials).find(x => x.id && x.id === e.grade[k]);
    if (!R) continue;
    const el = D.createElement('equipment');
    if (st) el.setAttribute('state', st);
    put(D, el, 'description', GCAT[k] + ': ' + R.name.toLowerCase());
    put(D, el, 'weight', '');
    put(D, el, 'quantity', 1);
    put(
      D,
      el,
      'notes',
      [(e.weapons || []).length ? R.wnote : R.anote || R.note || R.wnote, 'числа уже учтены в цене, весе, уроне и СП предмета']
        .filter(Boolean)
        .join('; ')
    );
    const em = D.createElement('equipment_modifier');
    put(D, em, 'desc', R.name.toLowerCase());
    em.firstChild.setAttribute('type', 'create');
    // поправка качества к навыку оружия (серое −1, зеленое +1): без нее круг «лист → XML → лист» теряет ее
    if (k === 'q' && (e.weapons || []).length && Number(R.wsk)) {
      const sl = D.createElement('skill_level');
      sl.setAttribute('type', 'add');
      sl.textContent = (R.wsk > 0 ? '+' : '') + R.wsk;
      em.insertBefore(sl, em.firstChild);
    }
    el.appendChild(em);
    const cs = D.createElement('categories');
    for (const t of [(e.weapons || []).length ? 'Модификатор оружия' : 'Модификатор снаряжения', GCAT[k]]) {
      const c = D.createElement('category');
      c.textContent = t;
      cs.appendChild(c);
    }
    el.appendChild(cs);
    out.push(el);
  }
  return out;
}
// персонаж приложения → XML gmentor
function toGMX(S, c) {
  const d = c.data,
    A = d.attrs || {},
    D = doc(),
    C = calc(d);
  const X = d.gmxTop ? elOf(D, d.gmxTop) : elOf(D, '<character version="2"></character>');
  const fact = k => (c.facts || []).find(x => String(x.k || '').toLowerCase() === k.toLowerCase());
  const f = k => ((fact(k) || {}).v || '').trim();
  const log = Array.isArray(d.ptsLog) ? d.ptsLog : [],
    earned = log.reduce((s, x) => s + (Number(x.pts) || 0), 0);
  put(D, X, 'created_date', txt(X, 'created_date') || dateOut((d.ptsStart || {}).when));
  put(D, X, 'modified_date', dateOut());
  let P = kid(X, 'profile');
  if (!P) {
    P = D.createElement('profile');
    X.appendChild(P);
  }
  const strip = (v, u) => String(v || '').replace(new RegExp(`\\s*${u}$`), '');
  put(D, P, 'name', c.name || '');
  put(D, P, 'tech_level', d.tl ?? '');
  put(D, P, 'age', f('возраст'));
  put(D, P, 'height', strip(f('рост'), 'cm'));
  put(D, P, 'weight', strip(f('вес'), 'kg'));
  put(D, P, 'sm', d.sm || 0);
  for (const [k, n] of Object.entries(FACT)) if (fact(n)) put(D, P, k, fact(n).v || '');
  if (d.raceName) put(D, P, 'race', d.raceName);
  // стабильные id расы и класса АвПП: при импорте сверяются раньше меток и названий; gmentor лишние элементы профиля не трогает
  put(D, P, 'vtt_race', (d.origin || {}).race || null);
  put(D, P, 'vtt_class', (d.origin || {}).cls || null);
  const pm = String(c.portrait || '').match(/^data:image\/[a-z]+;base64,(.+)$/);
  if (pm) put(D, P, 'portrait', pm[1]);
  const set = (k, v) => put(D, X, k, v);
  set('hp', A.hp || 0);
  set('fp', A.fp || 0);
  set('total_points', (Number(d.total) || 0) - earned);
  set('earn_points', earned);
  if (!kid(X, 'disadvantages_threshold')) set('disadvantages_threshold', -75);
  if (!kid(X, 'quirks_threshold')) set('quirks_threshold', -5);
  set('st', 10 + (A.st || 0));
  set('dx', 10 + (A.dx || 0));
  set('iq', 10 + (A.iq || 0));
  set('ht', 10 + (A.ht || 0));
  set('will', A.will || 0);
  set('perception', A.per || 0);
  set('speed', (A.bs || 0) * 0.25);
  set('move', A.bm || 0);
  const list = tag => {
    let l = kid(X, tag);
    if (!l) {
      l = D.createElement(tag);
      const h = kid(X, 'notes') || kid(X, 'history');
      if (h) X.insertBefore(l, h);
      else X.appendChild(l);
    }
    l.innerHTML = '';
    return l;
  };
  // черты: расовые — в контейнер расы на месте первой из них; прочие группы — в свои контейнеры
  const AL = list('advantage_list'),
    B = d.gcsBox || {},
    T = d.traits || [];
  const done = new Set();
  T.forEach((t, n) => {
    const g = t.tpl === 'race' ? '\u0000race' : t.group || t.grp || '';
    if (!g) return AL.appendChild(traitOut(D, t));
    if (done.has(g)) return;
    done.add(g);
    const r = g === '\u0000race' ? B.race : (B.t || {})[g];
    const box = r && r._gmx ? elOf(D, r._gmx) : elOf(D, `<advantage_container open="yes"><name></name></advantage_container>`);
    if (g === '\u0000race') box.setAttribute('type', 'race');
    put(D, box, 'name', g === '\u0000race' ? d.raceName || 'Раса' : g);
    T.filter(x => (x.tpl === 'race' ? '\u0000race' : x.group || x.grp || '') === g).forEach(x => box.appendChild(traitOut(D, x)));
    AL.appendChild(box);
  });
  const SL = list('skill_list');
  (d.skills || []).forEach(s => SL.appendChild(skillOut(D, s, d)));
  const PL = list('spell_list');
  (d.spells || []).forEach(s => PL.appendChild(spellOut(D, s)));
  // снаряжение деревом: содержимое контейнеров и обвесы — внутри своего предмета
  const EL = list('equipment_list'),
    E = d.equip || [],
    id = x => x.id || x.uid;
  const kidsOf = e => E.filter(x => x !== e && x.inside && x.inside === id(e));
  const gr = e => (e.grade && (e.grade.q || e.grade.m) ? e.grade : null);
  const isBox = e => kidsOf(e).length > 0 || !!e.box || !!gr(e);
  const make = (e, depth) => {
    const el = equipOut(D, e, d, isBox(e));
    if (depth < 8) kidsOf(e).forEach(k => el.appendChild(make(k, depth + 1)));
    if (gr(e)) gradeOut(D, S, e, el).forEach(x => el.appendChild(x));
    return el;
  };
  E.filter(e => !e.inside || !E.some(x => id(x) === e.inside)).forEach(e => EL.appendChild(make(e, 0)));
  EL.setAttribute('size', '0');
  // СП — расчетных полей gmentor не пишем: он пересчитывает лист сам при загрузке
  void C;
  return '<!--?xml version="1.0" encoding="UTF8" ?-->\n' + X.outerHTML;
}
Object.assign(GURPS4, { fromGMX, toGMX, isGmx });
export { fromGMX, toGMX, isGmx };
