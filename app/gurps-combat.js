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
    st: K.st,
    dx: K.dx,
    bs: K.bs,
    dr: K.dr,
    dodge: K.dodge + cm,
    parry: best('parry'),
    // парирование без оружия (Basic Set, с. 376): 3 + половина ЛВ или навыка Бокс, Драка, Дзюдо, Карате; против оружия −3,
    // кроме колющих атак и парирования Дзюдо или Карате. parryU — против безоружных и колющих, parryUW — против остального оружия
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
    loc = o.loc || 'torso',
    hp = Number(o.hp) || 10,
    pierce = ['imp', 'pi-', 'pi', 'pi+', 'pi++'].includes(type),
    note = [];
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
  if (loc === 'skull') {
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
    kd = ['skull', 'eye'].includes(loc) ? -10 : ['face', 'vitals', 'groin'].includes(loc) ? -5 : 0;
  return { basic, dr: drEff, pen, m: Math.round(m * 100) / 100, inj, blunt, shock, major, crip, kd, fat, note };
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

GURPS4.hurt = (S, d, n, track) => {
  if (track === 'fp') d.fpLost = Math.max(0, (Number(d.fpLost) || 0) + n);
  else d.hpLost = Math.max(0, (Number(d.hpLost) || 0) + n);
};
