import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
// Бой GURPS для стола: список атак, защиты цели, части тела, единый расчет травмы, тяжелая рана, получение урона
// VTT Workshop © Sardor Isakhodjaev. Вынесено из engine-gurps.js (tools/split-attach.py): методы дописываются объекту движка.
// атака по цели на столе: список атак, защита и получение урона
GURPS4.strikeList = (S, d) => {
  // дальность: «100/1,900» — ярды; «×10/×15» у мускульного оружия — множители СЛ стрелка (Basic Set, с. 269).
  // У луков и арбалетов дальность уже пересчитана в ярды по СЛ самого оружия (GURPS4.weapons, с. 270).
  const ST = Number((GURPS4.calc(d) || {}).st) || 10,
    yd = t => {
      const x = String(t || '')
        .trim()
        .match(/^([x×])?\s*(\d[\d,]*(?:\.\d+)?)/i);
      return x ? Math.round(Number(x[2].replace(/,/g, '')) * (x[1] ? ST : 1)) : 0;
    };
  return GURPS4.weapons(d)
    .filter(w => w.skill != null)
    .map(w => {
      const m = String(w.damage || '').match(/(\d+)d([+-]\d+)?\s*([a-z+-]+)?/i),
        RG = String(w.range || '').split('/');
      return {
        name: w.item + (w.usage ? ' (' + w.usage + ')' : ''),
        item: w.item,
        natural: !!w.natural,
        thrust: /thrust|укол/i.test(w.usage || ''),
        // метательное: парируется с −1, мелкое (до 1 фунта) — с −2 (Basic Set, с. 376)
        thrown: /thrown|бросок|метани/i.test(w.usage || ''),
        small: (w.lbs || 0) > 0 && w.lbs <= 1,
        rof: Number(String(w.rof).match(/\d+/) || 1) || 1,
        // дробь: «3×9» — три выстрела по девять дробин (Basic Set, с. 409)
        pellets: Number((String(w.rof).match(/[x×](\d+)/i) || [])[1]) || 1,
        // взрыв: «6d cr ex» (Basic Set, с. 414)
        ex: /\bex\b/i.test(String(w.damage || '')),
        raw: String(w.damage || ''),
        rcl: Number(String(w.rcl).match(/\d+/) || 1) || 1,
        acc: Number(String(w.acc).match(/\d+/) || 0) || 0,
        div: Number((String(w.damage || '').match(/\((\d+(?:\.\d+)?)\)/) || [])[1]) || 1,
        halfD: RG.length > 1 ? yd(RG[0]) : 0,
        // предельная дальность: второе число в «100/1900»; у оружия без дроби — единственное число
        maxR: w.ranged ? yd(RG[RG.length - 1]) : 0,
        kind: 'gurps',
        hit: w.skill,
        dmg: m ? `${m[1]}d6${m[2] || ''}` : '',
        // тип урона ищется по списку: в строках вида «6dx2(10) cr ex» после кубиков идут множитель и делитель
        type: ((String(w.damage || '').match(/(pi\+\+|pi\+|pi-|pi|cut|imp|burn|cor|tox|fat|cr)(?![a-z])/i) || [])[1] || 'cr').toLowerCase(),
        mul: Number((String(w.damage || '').match(/\dd(?:[+-]\d+)?x(\d+)/i) || [])[1]) || 1,
        ranged: w.ranged,
      };
    });
};

GURPS4.defOf = (S, d) => {
  const K = GURPS4.calc(d),
    cm = typeof G$.Conds !== 'undefined' ? G$.Conds.gurps(d, 'def', '') : 0,
    W = GURPS4.weapons(d, K),
    db = K.db,
    best = k => {
      const L = W.map(w => w[k]).filter(v => v != null);
      return L.length ? Math.max(...L) + cm : null;
    };
  // бонус защиты щита (БЗ) идет ко всем активным защитам от атак спереди и со стороны щита (Basic Set, с. 287, 374)
  return {
    db,
    move: K.move,
    moveFull: K.moveFull,
    movePost: K.movePost,
    st: K.st,
    dx: K.dx,
    bs: K.bs,
    dr: K.dr,
    dodge: K.dodge + cm,
    parry: best('parry'),
    // парирование без оружия (Basic Set, с. 376): 3 + половина ЛВ или навыка Бокс, Драка, Дзюдо, Каратэ; против оружия −3,
    // кроме колющих атак и парирования Дзюдо или Каратэ. parryU — против безоружных и колющих, parryUW — против остального оружия
    ...(() => {
      const lv = n => {
          const o = (d.skills || []).find(x => !x.tech && (x.name === n || x.en === n) && (Number(x.points) || 0) > 0);
          return o ? GURPS4.skillLevel(d, o, K).lvl : null;
        },
        opts = [
          [K.dx, -3],
          [lv('Boxing'), -3],
          [lv('Brawling'), -3],
          [lv('Judo'), 0],
          [lv('Karate'), 0],
        ].filter(o => o[0] != null),
        pv = l => 3 + Math.floor(l / 2) + (K.parryBonus || 0) + cm;
      return { parryU: Math.max(...opts.map(o => pv(o[0]))), parryUW: Math.max(...opts.map(o => pv(o[0]) + o[1])) };
    })(),
    block: best('block'),
    hp: K.hp - (d.hpLost || 0),
    hpMax: K.hp,
    // бросок на падение при отбрасывании: лучшее из ЛВ, Акробатики и Дзюдо; Идеальное равновесие +4 (Basic Set, с. 378)
    kb:
      Math.max(
        K.dx,
        ...(d.skills || [])
          .filter(s => /^(Acrobatics|Judo|Акробатика|Дзюдо)$/i.test(s.name || '') && (Number(s.points) || 0) > 0 && !s.tech)
          .map(s => GURPS4.skillLevel(d, s, K).lvl)
      ) + ((d.traits || []).some(t => /^(Perfect Balance|Идеальное равновесие)/i.test(t.name || '')) ? 4 : 0),
  };
};

// травма по части тела (Basic Set, с. 379, 398–399): поправка к попаданию, множитель, предел для конечностей
GURPS4.LOC = {
  torso: ['Торс', 0],
  vitals: ['Жизненно важные органы', -3],
  skull: ['Череп', -7],
  eye: ['Глаз', -9],
  face: ['Лицо', -5],
  neck: ['Шея', -5],
  groin: ['Пах', -3],
  limb: ['Рука или нога', -2],
  ext: ['Кисть или стопа', -4],
};

// Единый расчет травмы (Basic Set: делитель брони и усиленное СП — с. 378 и 47; гибкая броня и тупая травма — с. 379;
// множители типа урона и устойчивость к травмам — с. 379–380; части тела — с. 398–399; взрыв — с. 414; шок и тяжелая рана — с. 419–420).
// o: { dmg, type, dr, div, hardened, loc, hp, flex, vuln, tol, half, expl } → { basic, dr, pen, m, inj, blunt, shock, major, crip, kd, fat, note }
GURPS4.injury = o => {
  const type = o.type || 'cr',
    hp = Number(o.hp) || 10,
    pierce = ['imp', 'pi-', 'pi', 'pi+', 'pi++'].includes(type),
    note = [];
  // части тела (Basic Set, с. 398–399): в глаз и в жизненно важные органы бьют только колющим и пробивающим;
  // другой урон приходится в лицо или в торс
  let loc = o.loc || 'torso';
  if (loc === 'eye' && !pierce) {
    loc = 'face';
    note.push('в глаз — только колющим и пробивающим: удар пришелся в лицо');
  }
  if (loc === 'vitals' && !pierce) {
    loc = 'torso';
    note.push('в жизненно важные органы — только колющим и пробивающим: удар пришелся в торс');
  }
  let basic = Math.max(0, Number(o.dmg) || 0);
  if (o.half) {
    basic = Math.floor(basic / 2);
    note.push('дальше половинной дистанции: урон вдвое меньше');
  }
  if (Number(o.expl) > 0) {
    basic = Math.floor(basic / (3 * Number(o.expl)));
    note.push(`взрыв в ${o.expl} ярд.: урон делится на ${3 * Number(o.expl)}`);
  }
  let dr = Number(o.dr) || 0;
  if (loc === 'skull' && type !== 'tox') {
    dr += 2;
    note.push('череп: СП +2');
  }
  // усиленное СП сдвигает делитель брони на ступень вниз за уровень: (100) → (10) → (5) → (3) → (2) → нет
  const STEPS = [1, 2, 3, 5, 10, 100];
  let div = Number(o.div) || 1;
  if (div > 1 && Number(o.hardened) > 0) {
    div = STEPS[Math.max(0, STEPS.indexOf(div) - Number(o.hardened))] || 1;
    note.push(`усиленное СП: делитель брони (${div})`);
  }
  const drEff = div > 1 ? Math.floor(dr / div) : div > 0 && div < 1 ? Math.max(1, Math.round(dr / div)) : dr;
  let pen = Math.max(0, basic - drEff);
  // школа урона АвПП (9.3–9.4): сопротивление школе снимает N после СП; слабость умножает прошедший урон; неуязвимость — 0
  if (o.simm) {
    pen = 0;
    note.push(o.sname ? `школа «${o.sname}» не вредит` : 'эта школа не вредит');
  } else {
    if (Number(o.sres) > 0 && pen > 0) {
      pen = Math.max(0, pen - Number(o.sres));
      note.push(`сопротивление школе${o.sname ? ` «${o.sname}»` : ''} ${o.sres}`);
    }
    if (Number(o.svuln) > 1 && pen > 0) {
      pen *= Number(o.svuln);
      note.push(`слабость к школе${o.sname ? ` «${o.sname}»` : ''} ×${o.svuln}`);
    }
  }
  const WM = { cut: 1.5, imp: 2, 'pi-': 0.5, pi: 1, 'pi+': 1.5, 'pi++': 2 };
  let m = WM[type] || 1;
  const TOL = {
    unliving: { imp: 1, 'pi++': 1, 'pi+': 1 / 2, pi: 1 / 3, 'pi-': 1 / 5 },
    homog: { imp: 1 / 2, 'pi++': 1 / 2, 'pi+': 1 / 3, pi: 1 / 5, 'pi-': 1 / 10 },
  };
  const tolM = TOL[o.tol] && TOL[o.tol][type];
  if (type !== 'tox' && type !== 'fat') {
    // у однородных и рассеянных нет уязвимых мест: множители частей тела не действуют
    const locOk = o.tol !== 'homog' && o.tol !== 'diffuse';
    if (tolM != null) {
      m = tolM;
      note.push(o.tol === 'unliving' ? 'неживой: колющий и пробивающий урон слабее' : 'однородный: колющий и пробивающий урон слабее');
    }
    if (locOk && (loc === 'skull' || loc === 'eye')) m = 4;
    else if (locOk && loc === 'vitals' && pierce) m = 3;
    else if (loc === 'neck' && (type === 'cr' || type === 'cor')) m = 1.5;
    else if (loc === 'neck' && type === 'cut') m = 2;
    else if (loc === 'face' && type === 'cor') m = 1.5;
    else if ((loc === 'limb' || loc === 'ext') && ['imp', 'pi+', 'pi++'].includes(type)) m = Math.min(m, 1);
  }
  const vuln = Math.max(1, Number(o.vuln) || 1);
  if (vuln > 1) {
    m *= vuln;
    note.push(`уязвимость ×${vuln}`);
  }
  let inj = pen > 0 ? Math.max(1, Math.floor(pen * m)) : 0,
    blunt = 0,
    crip = false;
  // гибкая броня: урон, который она остановила, все равно бьет — 1 ЕЖ за 5 дробящего или 10 остального
  if (!pen && o.flex && (type === 'cr' || type === 'cut' || pierce)) {
    blunt = Math.floor(Math.min(basic, drEff) / (type === 'cr' ? 5 : 10));
    if (blunt) {
      inj = blunt;
      note.push('гибкая броня: тупая травма без множителя');
    }
  }
  if (o.tol === 'diffuse') {
    const cap = pierce ? 1 : 2;
    if (inj > cap) {
      inj = cap;
      note.push(`рассеянный: не больше ${cap} ЕЖ за попадание`);
    }
  }
  if (loc === 'eye' && inj > hp / 10) {
    crip = true;
    note.push('рана больше ЕЖ/10: глаз ослеплен');
  }
  if (loc === 'groin' && type === 'cr') note.push('у мужчин шок от дробящего в пах вдвое (до −8)');
  if (loc === 'face' && type === 'cor' && inj > hp / 2)
    note.push(`коррозия в лицо, тяжелая рана: ослеплен ${inj > hp ? 'на оба глаза' : 'один глаз'}`);
  if (loc === 'limb' || loc === 'ext') {
    const cap = Math.floor(hp / (loc === 'limb' ? 2 : 3)) + 1;
    if (inj >= cap) {
      crip = true;
      if (inj > cap) {
        note.push(`конечность: лишняя травма сверх ${cap} теряется`);
        inj = cap;
      }
    }
  }
  const fat = type === 'fat',
    shock = fat ? 0 : Math.min(4, hp >= 20 ? Math.floor(inj / Math.floor(hp / 10)) : inj),
    major = !fat && (crip || inj > hp / 2),
    kd = type === 'tox' ? 0 : ['skull', 'eye'].includes(loc) ? -10 : ['face', 'vitals', 'groin'].includes(loc) ? -5 : 0;
  return { loc, basic, dr: drEff, pen, m: Math.round(m * 100) / 100, inj, blunt, shock, major, crip, kd, fat, note };
};

// прежний короткий вызов: урон, тип, СП, часть тела, ЕЖ
GURPS4.wound = (basic, type, dr, loc, hp) => {
  const r = GURPS4.injury({ dmg: basic, type, dr, loc, hp });
  return { pen: r.pen, m: r.m, inj: r.inj, crip: r.crip, dr: r.dr };
};

// свойства цели, которые видно по листу: гибкая броня на части тела, устойчивость к травмам
GURPS4.targetProps = (d, loc) => {
  const locs = GURPS4.DRLOC[loc] || ['torso'],
    // у предметов, взятых до появления СП в данных, свойства доспеха находятся по названию в библиотеке
    flex = (d.equip || []).some(x => {
      const X = GURPS4.eqx(x);
      return (
        X.dr &&
        x.equipped !== false &&
        /flexible/i.test(x.notes || x.local_notes || X.notes || X.local_notes || '') &&
        X.dr.some(q => (q.loc || []).some(l => locs.includes(l)))
      );
    }),
    it = (d.traits || []).find(t => /^Injury Tolerance/i.test(t.name || '')),
    on = it
      ? (it.mods || [])
          .filter(m => m.on)
          .map(m => m.name || '')
          .join(' ') +
        ' ' +
        (it.name || '') +
        ' ' +
        (it.notes || '')
      : '',
    tol = /diffuse/i.test(on) ? 'diffuse' : /homogenous/i.test(on) ? 'homog' : /unliving/i.test(on) ? 'unliving' : '';
  return { flex, tol };
};

// бросок на тяжелую рану: ЗД с поправкой части тела; провал — оглушен и падает (Basic Set, с. 420)
GURPS4.majorWound = (d, kd) => {
  const C = GURPS4.calc(d),
    hpt = (d.traits || []).some(t => (t.en || t.name) === 'High Pain Threshold')
      ? 3
      : (d.traits || []).some(t => (t.en || t.name) === 'Low Pain Threshold')
        ? -4
        : 0,
    tg = C.ht + (kd || 0) + hpt,
    roll = 3 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6),
    ok = roll <= 4 || (roll <= tg && roll < 17);
  return { tg, roll, ok, hpt };
};

// урон или лечение персонажа; возвращает строки последствий (пороги ЕЖ и ЕУ, состояния).
// При 0 ЕУ и ниже каждая потерянная ЕУ снимает и 1 ЕЖ; ниже −1×ЕУ ЕУ не падают — дальше идут ЕЖ (Basic Set, с. 426)
GURPS4.hurt = (S, d, n, track) => {
  const was = GURPS4.hpSnap(d);
  if (track === 'fp') {
    const K = GURPS4.calc(d),
      lost0 = Number(d.fpLost) || 0,
      lost1 = Math.max(0, lost0 + n);
    if (n > 0) {
      const cap = 2 * K.fp,
        fpDmg = Math.min(lost1, cap) - lost0,
        below = Math.max(0, lost1 - Math.max(lost0, K.fp)),
        over = Math.max(0, lost1 - cap);
      d.fpLost = Math.min(lost1, cap);
      void fpDmg;
      const hpX = Math.min(below, Math.max(0, cap - Math.max(lost0, K.fp))) + over;
      if (hpX > 0) d.hpLost = (Number(d.hpLost) || 0) + hpX;
    } else d.fpLost = lost1;
  } else d.hpLost = Math.max(0, (Number(d.hpLost) || 0) + n);
  return GURPS4.afterHurt(d, was, { roll: n > 0 });
};
// Пределы и снижения значений листа (как желтые и красные значения в gmentor): y — на пределе или снижено,
// r — за пределом или снижено сильно. Пределы Basic Set для покупки (с. 14–17): ЛВ, ИН, ЗД до 20 (СЛ — без предела);
// Воля и Восприятие не выше 20 и не ниже ИН −4; ЕЖ ±30% от СЛ, ЕУ ±30% от ЗД; Базовая скорость ±2, Базовый ход ±3.
// Расовые прибавки сдвигают предел на свою величину: считается только купленное сверх расы.
GURPS4.limits = (d, K = GURPS4.calc(d)) => {
  const A = d.attrs || {},
    R = K.raceA || {},
    out = {},
    own = k => (Number(A[k]) || 0) - (Number(R[k]) || 0),
    mark = (k, lv, why) => {
      if (!out[k] || (lv === 'r' && out[k].lv !== 'r')) out[k] = { lv, why };
      else if (out[k].lv === lv) out[k].why += '; ' + why;
    };
  for (const [k, n] of [
    ['dx', 'ЛВ'],
    ['iq', 'ИН'],
    ['ht', 'ЗД'],
    ['will', 'Воля'],
    ['per', 'Восприятие'],
  ]) {
    const cap = 20 + (Number(R[k]) || 0) + (k === 'will' || k === 'per' ? Number(R.iq) || 0 : 0);
    if (K[k] > cap) mark(k, 'r', `${n} выше ${cap}: только с разрешения ведущего (Basic Set, с. 14–16)`);
    else if (K[k] === cap) mark(k, 'y', `${n} на пределе ${cap}`);
  }
  for (const [k, n] of [
    ['will', 'Воля'],
    ['per', 'Восприятие'],
  ]) {
    if (own(k) < -4) mark(k, 'r', `${n} ниже ИН больше чем на 4: только с разрешения ведущего (Basic Set, с. 16)`);
    else if (own(k) === -4) mark(k, 'y', `${n} на пределе: ИН −4`);
  }
  for (const [k, base, n, bn] of [
    ['hp', K.st, 'ЕЖ', 'СЛ'],
    ['fp', K.ht, 'ЕУ', 'ЗД'],
  ]) {
    const lim = Math.floor(base * 0.3),
      v = Math.abs(own(k));
    if (v > lim) mark(k, 'r', `${n} отличаются от ${bn} больше чем на 30% (${lim}): только с разрешения ведущего (Basic Set, с. 16)`);
    else if (v && v === lim) mark(k, 'y', `${n} на пределе: ±${lim} (30% от ${bn})`);
  }
  {
    const v = Math.abs(own('bs') * 0.25);
    if (v > 2) mark('bs', 'r', 'Базовая скорость изменена больше чем на 2: только с разрешения ведущего (Basic Set, с. 17)');
    else if (v === 2) mark('bs', 'y', 'Базовая скорость на пределе: ±2');
    const m = Math.abs(own('bm'));
    if (m > 3) mark('bm', 'r', 'Базовый ход изменен больше чем на 3: только с разрешения ведущего (Basic Set, с. 17)');
    else if (m === 3) mark('bm', 'y', 'Базовый ход на пределе: ±3');
  }
  // снижение сейчас: раны, усталость, нагрузка
  const why = [K.reeling && 'Измотан (меньше 1/3 ЕЖ)', K.tired && 'Устал (меньше 1/3 ЕУ)', K.enc && `нагрузка ${K.enc}`, K.movePost]
    .filter(Boolean)
    .join(', ');
  const base = Math.floor(K.bs) + 3 + (Number((K.B || {}).attr && K.B.attr.dodge) || 0) + (K.db || 0);
  if (K.dodge < base) mark('dodge', K.dodge <= base / 2 ? 'r' : 'y', `Уклонение снижено (${base} → ${K.dodge}): ${why}`);
  if (K.move < K.bm) mark('move', K.move <= K.bm / 2 ? 'r' : 'y', `Ход снижен (${K.bm} → ${K.move}): ${why}`);
  if (K.tired) mark('st', 'r', `Устал: СЛ ${K.st} → ${K.stE} (урон и ЕЖ не меняются, Basic Set, с. 426)`);
  if (K.hpCur <= 0) mark('hpNow', 'r', '0 ЕЖ и ниже: бросок ЗД в начале каждого хода, провал — без сознания');
  else if (K.reeling) mark('hpNow', 'r', 'Меньше 1/3 ЕЖ: ход и уклонение вдвое');
  else if (K.hpCur < K.hp) mark('hpNow', 'y', 'Ранен');
  if (K.fpCur <= 0) mark('fpNow', 'r', '0 ЕУ и ниже: бросок Воли на любое действие, каждая потерянная ЕУ — еще и 1 ЕЖ');
  else if (K.tired) mark('fpNow', 'r', 'Меньше 1/3 ЕУ: ход, уклонение и СЛ вдвое');
  else if (K.fpCur < K.fp) mark('fpNow', 'y', 'Устал немного');
  return out;
};
// пороги ран и усталости в потерянных очках (Basic Set, с. 419, 426): от чего что начинается и что делать
GURPS4.thresholds = K => {
  const H = K.hp,
    F = K.fp,
    third = n => n - Math.ceil(n / 3) + 1;
  return {
    hp: [
      [third(H), 'Измотан: ход и уклонение вдвое'],
      [H, '0 ЕЖ: бросок ЗД в начале хода, провал — без сознания (−1 за каждые полные ЕЖ ниже нуля)'],
      [2 * H, '−1×ЕЖ: бросок ЗД, провал — смерть (на 1–2 — при смерти)'],
      [3 * H, '−2×ЕЖ: снова бросок ЗД от смерти'],
      [4 * H, '−3×ЕЖ: снова бросок ЗД от смерти'],
      [5 * H, '−4×ЕЖ: снова бросок ЗД от смерти'],
      [6 * H, '−5×ЕЖ: смерть'],
    ],
    fp: [
      [third(F), 'Устал: ход, уклонение и СЛ вдвое'],
      [F, '0 ЕУ: бросок Воли на любое действие; каждая потерянная ЕУ — еще и 1 ЕЖ'],
      [2 * F, '−1×ЕУ: без сознания до положительных ЕУ'],
    ],
  };
};
// ---------- последствия потери ЕЖ и ЕУ (Basic Set, с. 419, 423, 426) ----------
const d6x3 = () => 3 + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6) + Math.floor(Math.random() * 6);
const ok3 = (r, tg) => r <= 4 || (r <= tg && r < 17);
const C$ = () => (typeof G$ !== 'undefined' ? G$.Conds : null);
const has = (h, id) => (h.conds || []).some(c => c && c.id === id && !c.off);
const put = (h, id) => {
  const C = C$();
  if (C && !has(h, id)) C.add('gurps4', h, id);
};
const drop = (h, id) => {
  const C = C$();
  if (C && has(h, id)) C.remove(h, id);
};
// шок (Basic Set, с. 419): −1 за каждую ЕЖ раны (при 20+ ЕЖ — за каждые ЕЖ/10), до −4; Высокий болевой порог — без шока,
// Низкий — вдвое (до −8); держится до конца следующего хода (acted — цель в этом раунде уже ходила: еще раунд)
GURPS4.shock = (h, inj, hpMax, traits, acted) => {
  const tr = n => (traits || []).some(t => (t.en || t.name) === n),
    per = hpMax >= 20 ? Math.floor(hpMax / 10) : 1,
    lpt = tr('Low Pain Threshold'),
    add = tr('High Pain Threshold') ? 0 : Math.floor(inj / per) * (lpt ? 2 : 1);
  if (add <= 0 || !C$() || has(h, 'berserk')) return 0;
  const prev = (h.conds || []).find(c => c && c.id === 'shock'),
    n = Math.min(lpt ? 8 : 4, (prev ? prev.n || 0 : 0) + add);
  drop(h, 'shock');
  const x = C$().add('gurps4', h, 'shock');
  x.n = n;
  // до конца следующего хода цели (по событиям хода, turn.js); рана в ее же ход — до конца следующего за ним
  let own = false;
  try {
    const D = G$.Table && G$.Table._dbg ? G$.Table._dbg() : null,
      at = D && D.sc && D.sc.combat && D.sc.combat.on && D.sc.tokens.find(t => t.id === D.sc.combat.active);
    own = !!(at && (at === h || (at.charId && D.chars[at.charId] && D.chars[at.charId].data === h)));
  } catch (e) {
    own = false;
  }
  void acted;
  x.rounds = 0;
  let inCombat = false,
    wmin = 0;
  try {
    const D = G$.Table._dbg();
    inCombat = !!(D.sc && D.sc.combat && D.sc.combat.on);
    wmin = Number(D.sc.wmin) || 0;
  } catch (e) {
    inCombat = false;
  }
  // вне боя ходов нет: шок держится секунду времени сцены
  x.dur = inCombat ? { n: own ? 2 : 1, unit: 'turn', until: 'end', who: 'self' } : { n: 1, unit: 'min', exp: wmin + 1 / 60, now: wmin };
  return n;
};
// после изменения ЕЖ или ЕУ: состояния «Шатается», «Вымотан», «Без сознания», «Мертв» и броски ЗД от смерти на порогах.
// h — данные персонажа или статист; hp — {cur, max}, fp — {cur, max} или null; before — ЕЖ до раны; ht — ЗД.
// Возвращает строки для журнала. roll: false — только состояния (правка вручную, без бросков)
GURPS4.hpEffects = (h, o) => {
  const out = [],
    H = Math.max(1, o.hp.max),
    a = o.hp.cur,
    b = o.before ?? a,
    // ярость берсерка: броски сознания и жизни с ЗД +4 (Basic Set, с. 124)
    rage = has(h, 'berserk'),
    ht = o.ht + (rage ? 4 : 0);
  // ниже 1/3 — состояние ставится при переходе порога; выше — снимается само
  if (a < H / 3 && !(b < H / 3)) put(h, 'reeling');
  if (a >= H / 3) drop(h, 'reeling');
  if (o.fp) {
    const F = Math.max(1, o.fp.max),
      fa = o.fp.cur,
      fb = o.fpBefore ?? fa;
    if (fa < F / 3 && !(fb < F / 3)) put(h, 'tired');
    if (fa >= F / 3) drop(h, 'tired');
    if (fa <= -F && !(fb <= -F)) {
      put(h, 'unconscious');
      out.push('−1×ЕУ: без сознания до положительных ЕУ');
    }
  }
  if (o.roll === false || a >= b) return out;
  if (b > 0 && a <= 0) out.push(`0 ЕЖ и ниже: в начале каждого хода — бросок ЗД${rage ? ' +4 (ярость)' : ''}, провал — без сознания`);
  // берсерк: рана больше 1/4 ЕЖ за раз — проверка самоконтроля, провал — ярость (Basic Set, с. 124)
  if (o.cr && !rage && b - a > H / 4) {
    const r = d6x3(),
      fail = !(r <= 4 || (r <= o.cr && r < 17));
    out.push(`Неистовство: рана больше 1/4 ЕЖ — самоконтроль 3d6 = ${r} против ${o.cr} — ${fail ? 'ярость!' : 'сдержался'}`);
    if (fail) {
      put(h, 'berserk');
      drop(h, 'shock');
      drop(h, 'stun');
    }
  }
  if (a <= -5 * H) {
    if (!has(h, 'dead')) {
      put(h, 'dead');
      out.push('−5×ЕЖ: смерть');
    }
    return out;
  }
  // «Трудно убить N»: +N к броскам от смерти; выжил только за счет бонуса — без сознания, похож на мертвого (Basic Set, с. 58)
  const htk = Number(o.htk) || 0;
  for (let k = 1; k <= 4; k++) {
    if (!(b > -k * H && a <= -k * H)) continue;
    const r = d6x3(),
      tg = ht + htk,
      ok = ok3(r, tg),
      okBase = ok3(r, ht);
    if (ok && !okBase) {
      put(h, 'unconscious');
      out.push(`−${k}×ЕЖ: бросок ЗД от смерти 3d6 = ${r} против ${tg} (Трудно убить +${htk}) — выжил, но без сознания и похож на мертвого`);
    } else if (ok) out.push(`−${k}×ЕЖ: бросок ЗД от смерти 3d6 = ${r} против ${tg} — выжил`);
    else if (r < 17 && r - tg <= 2) {
      put(h, 'unconscious');
      out.push(`−${k}×ЕЖ: бросок ЗД от смерти 3d6 = ${r} против ${tg} — провал на ${r - tg}: при смерти (смертельная рана, с. 423)`);
    } else {
      put(h, 'dead');
      out.push(`−${k}×ЕЖ: бросок ЗД от смерти 3d6 = ${r} против ${tg} — смерть`);
      break;
    }
  }
  // «Низкий болевой порог»: рана больше 1 ЕЖ — бросок Воли, чтобы не закричать (описание черты)
  if (o.lpt && b - a > 1 && o.will) {
    const r = d6x3();
    out.push(`Низкий болевой порог: бросок Воли 3d6 = ${r} против ${o.will} — ${ok3(r, o.will) ? 'сдержался' : 'вскрикнул от боли'}`);
  }
  return out;
};
// для персонажа: снимок до раны и последствия после
GURPS4.afterHurt = (d, before, opt = {}) => {
  const K = GURPS4.calc(d);
  return GURPS4.hpEffects(d, {
    hp: { cur: K.hpCur, max: K.hp },
    fp: { cur: K.fpCur, max: K.fp },
    before: before ? before.hp : K.hpCur,
    fpBefore: before ? before.fp : K.fpCur,
    ht: K.ht,
    roll: opt.roll,
    cr: GURPS4.berserkCR(d),
    htk: GURPS4.traitLv(d, 'Hard to Kill'),
    lpt: GURPS4.traitLv(d, 'Low Pain Threshold') > 0,
    will: K.will,
  });
};
// уровень черты по английскому имени (без уровня — 1, нет черты — 0)
GURPS4.traitLv = (d, en) => {
  const t = (d.traits || []).find(x => (x.en || x.name) === en || String(x.en || x.name).startsWith(en + ' '));
  if (!t) return 0;
  return Number(t.levels) || Number((String(t.name).match(/(\d+)\s*$/) || [])[1]) || 1;
};
// начало хода GURPS при 0 ЕЖ и ниже: бросок ЗД −1 за каждые полные ЕЖ ниже нуля (+ «Трудно усмирить», +4 под яростью);
// провал — без сознания. При 0 ЕУ и ниже — бросок Воли; провал — без сил до положительных ЕУ (Basic Set, с. 419, 426)
GURPS4.turnChecks = (h, o) => {
  const out = [];
  if (has(h, 'unconscious') || has(h, 'dead')) return out;
  const H = Math.max(1, o.hp.max),
    a = o.hp.cur;
  if (a <= 0) {
    const pen = Math.floor(-a / H),
      tg = o.ht - pen + (Number(o.hts) || 0) + (has(h, 'berserk') ? 4 : 0),
      r = d6x3(),
      ok = ok3(r, tg);
    if (!ok) put(h, 'unconscious');
    out.push(`ЕЖ ${a}: бросок ЗД, чтобы остаться в сознании, 3d6 = ${r} против ${tg} — ${ok ? 'держится' : 'теряет сознание'}`);
  }
  if (o.fp && o.fp.cur <= 0 && !has(h, 'unconscious')) {
    const r = d6x3(),
      ok = ok3(r, o.will);
    if (!ok) put(h, 'unconscious');
    out.push(
      `ЕУ ${o.fp.cur}: бросок Воли, чтобы действовать, 3d6 = ${r} против ${o.will} — ${ok ? 'действует' : 'обессилел до положительных ЕУ'}`
    );
  }
  return out;
};
// конец хода GURPS: выход из оглушения — бросок ЗД; из ошеломления — бросок ИН (+6 с Боевыми рефлексами, Basic Set, с. 43, 420)
GURPS4.stunChecks = (h, o) => {
  const out = [];
  for (const [id, v, n] of [
    ['stun', o.ht, 'оглушения: ЗД'],
    ['mstun', o.iq + (o.cr6 ? 6 : 0), 'ошеломления: ИН' + (o.cr6 ? ' +6 (Боевые рефлексы)' : '')],
  ]) {
    if (!has(h, id)) continue;
    const r = d6x3(),
      ok = ok3(r, v);
    if (ok) drop(h, id);
    out.push(`Выход из ${n}, 3d6 = ${r} против ${v} — ${ok ? 'пришел в себя' : 'все еще не в себе'}`);
  }
  return out;
};
// число самоконтроля черты «Неистовство» (Berserk) (cr у черты, по умолчанию 12); нет черты — 0
GURPS4.berserkCR = d => {
  const t = (d.traits || []).find(x => /^berserk/i.test(x.en || x.name) || /^берсерк/i.test(x.ru || ''));
  return t ? Number(t.cr) || 12 : 0;
};
GURPS4.hpSnap = d => {
  const K = GURPS4.calc(d);
  return { hp: K.hpCur, fp: K.fpCur };
};
