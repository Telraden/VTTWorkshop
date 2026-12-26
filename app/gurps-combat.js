import { G$ } from './reg.js';
import { GURPS4 } from './engine-gurps.js';
import { cfail3, ok3, roll3d6 } from './util.js';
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
        // номер предмета в снаряжении: яд на оружии (coat-hit.js), трата гранаты при броске
        eqi: w.eqi,
        natural: !!w.natural,
        // досягаемость ближнего боя: круги у токена (table-draw.js, «Досягаемость») и боевая панель
        reach: w.ranged ? '' : w.reach || '',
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
        // навык атаки (английское имя, как в умолчаниях): техники этого навыка на столе (gurps-tech-auto.js)
        skn: w.skillName || '',
        dmg: m ? `${m[1]}d6${m[2] || ''}` : '',
        // тип урона ищется по списку: в строках вида «6dx2(10) cr ex» после кубиков идут множитель и делитель
        type: ((String(w.damage || '').match(/(pi\+\+|pi\+|pi-|pi|cut|imp|burn|cor|tox|fat|cr)(?![a-z])/i) || [])[1] || 'cr').toLowerCase(),
        mul: Number((String(w.damage || '').match(/\dd(?:[+-]\d+)?x(\d+)/i) || [])[1]) || 1,
        ranged: w.ranged,
        // огнестрел или луч по навыку (Guns, Gunner, Beam Weapons): не блокируется, щит не помогает (Basic Set, с. 374–375)
        gun: !!w.gunSk || /\b(Guns|Gunner|Beam Weapons)\b|Огнестрельное оружие|Тяжелое оружие|Лучевое оружие/i.test(w.skillName || ''),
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
      ) + (GURPS4.hasTrait(d, 'Perfect Balance') ? 4 : 0),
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
  // стороны: своя броня у правой и левой (gurps: DRLOC, engine-gurps.js); правила раны — как у руки или ноги, кисти или стопы
  rarm: ['Правая рука', -2],
  larm: ['Левая рука', -2],
  rleg: ['Правая нога', -2],
  lleg: ['Левая нога', -2],
  rhand: ['Правая кисть', -4],
  lhand: ['Левая кисть', -4],
  rfoot: ['Правая ступня', -4],
  lfoot: ['Левая ступня', -4],
};
// вид части тела для правил раны: правая и левая рука или нога — «конечность» (limb), кисть или ступня — «кисть или стопа» (ext)
GURPS4.locKind = loc =>
  ({ rarm: 'limb', larm: 'limb', rleg: 'limb', lleg: 'limb', rhand: 'ext', lhand: 'ext', rfoot: 'ext', lfoot: 'ext' })[loc] || loc;

// Единый расчет травмы (Basic Set: делитель брони и усиленное СП — с. 378 и 47; гибкая броня и тупая травма — с. 379;
// множители типа урона и устойчивость к травмам — с. 379–380; части тела — с. 398–399; взрыв — с. 414; шок и тяжелая рана — с. 419–420).
// o: { dmg, type, dr, div, hardened, loc, hp, flex, vuln, tol, half, expl, area, sex } → { basic, dr, pen, m, inj, blunt, shock, major, crip,
// kd, kdRoll, groinX, fat, note }. area — взрыв, конус или атака по площади (предел рассеянных не действует, с. 380);
// sex — пол цели ('m', 'f', '' — неизвестен): от него шок и падение при ударе в пах (с. 399).
// kdRoll — нужен бросок ЗД от падения и оглушения (с. 420): тяжелая рана или удар в голову и жизненно важные органы с шоком
GURPS4.injury = o => {
  const type = o.type || 'cr',
    hp = Number(o.hp) || 10,
    pierce = ['imp', 'pi-', 'pi', 'pi+', 'pi++'].includes(type),
    note = [];
  // части тела (Basic Set, с. 398–399): в глаз и в жизненно важные органы бьют только проникающим и пробивающим;
  // другой урон приходится в лицо или в торс
  let loc = o.loc || 'torso';
  if (loc === 'eye' && !pierce) {
    loc = 'face';
    note.push('в глаз — только проникающим и пробивающим: удар пришелся в лицо');
  }
  if (loc === 'vitals' && !pierce) {
    loc = 'torso';
    note.push('в жизненно важные органы — только проникающим и пробивающим: удар пришелся в торс');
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
  // пробило ли СП — до сопротивления школе: от этого зависит тупая травма гибкой брони (с. 379)
  const pen0 = pen;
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
      note.push(
        o.tol === 'unliving' ? 'неживой: проникающий и пробивающий урон слабее' : 'однородный: проникающий и пробивающий урон слабее'
      );
    }
    if (locOk && (loc === 'skull' || loc === 'eye')) m = 4;
    else if (locOk && loc === 'vitals' && pierce) m = 3;
    else if (locOk && loc === 'neck' && (type === 'cr' || type === 'cor')) m = 1.5;
    else if (locOk && loc === 'neck' && type === 'cut') m = 2;
    else if (locOk && loc === 'face' && type === 'cor') m = 1.5;
    if (!locOk && loc !== 'torso') note.push('однородный или рассеянный: часть тела не меняет рану и бросок от падения (с. 400)');
    // imp, pi+ и pi++ по конечности и кисти или стопе — не больше ×1 (с. 399), у любых целей
    if (['limb', 'ext'].includes(GURPS4.locKind(loc)) && ['imp', 'pi+', 'pi++'].includes(type)) m = Math.min(m, 1);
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
  // решает урон, прошедший СП до сопротивления школе АвПП: пробило и школа сняла остаток — тупой травмы нет;
  // неуязвимого к школе тупая травма тоже не берет
  if (!pen0 && !o.simm && o.flex && (type === 'cr' || type === 'cut' || pierce)) {
    blunt = Math.floor(Math.min(basic, drEff) / (type === 'cr' ? 5 : 10));
    if (blunt) {
      inj = blunt;
      note.push('гибкая броня: тупая травма без множителя');
    }
  }
  // взрыв, конус и атака по площади ранят рассеянного как обычно (с. 380)
  if (o.tol === 'diffuse' && (o.area || Number(o.expl) > 0)) note.push('рассеянный: взрыв или атака по площади — травма без предела');
  else if (o.tol === 'diffuse') {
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
  // пах (с. 399): мужчине-гуманоиду шок от дробящего вдвое (до −8) и −5 к броску от падения; пол не указан — считается как у мужчины
  const homD = o.tol === 'homog' || o.tol === 'diffuse',
    male = loc === 'groin' && !homD && o.sex !== 'f',
    groinX = male && type === 'cr';
  if (loc === 'groin' && !homD) {
    if (o.sex === 'f') note.push('пах: у женщины шок и бросок от падения — как в торс');
    else
      note.push(
        `пах: шок от дробящего вдвое (до −8), бросок от падения −5${o.sex === 'm' ? '' : ' — пол цели не указан, считается как у мужчины'}`
      );
  }
  if (loc === 'face' && type === 'cor' && inj > hp / 2)
    note.push(`коррозия в лицо, тяжелая рана: ослеплен ${inj > hp ? 'на оба глаза' : 'один глаз'}`);
  if (['limb', 'ext'].includes(GURPS4.locKind(loc))) {
    const cap = Math.floor(hp / (GURPS4.locKind(loc) === 'limb' ? 2 : 3)) + 1;
    if (inj >= cap) {
      crip = true;
      if (inj > cap) {
        note.push(`конечность: лишняя травма сверх ${cap} теряется`);
        inj = cap;
      }
    }
  }
  const fat = type === 'fat',
    shock0 = fat ? 0 : hp >= 20 ? Math.floor(inj / Math.floor(hp / 10)) : inj,
    shock = Math.min(groinX ? 8 : 4, shock0 * (groinX ? 2 : 1)),
    major = !fat && (crip || inj > hp / 2),
    // поправка к броску от падения по части тела (с. 399, 420); у однородных и рассеянных ее нет (с. 400)
    kd =
      type === 'tox' || homD
        ? 0
        : ['skull', 'eye'].includes(loc)
          ? -10
          : ['face', 'vitals'].includes(loc) || (loc === 'groin' && male)
            ? -5
            : 0,
    // бросок от падения (с. 420): тяжелая рана или удар в голову (череп, лицо, глаз) и жизненно важные органы с шоком;
    // однородным и рассеянным (нет мозга и жизненно важных органов) — только тяжелая рана
    kdRoll = !fat && (major || (!homD && type !== 'tox' && shock0 > 0 && ['skull', 'face', 'eye', 'vitals'].includes(loc)));
  return { loc, basic, dr: drEff, pen, m: Math.round(m * 100) / 100, inj, blunt, shock, major, crip, kd, kdRoll, groinX, fat, note };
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
        X.dr.some(q => locs.some(gl => (GURPS4.locHit ? GURPS4.locHit(q.loc, gl) : (q.loc || []).includes(gl))))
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

// пол цели для удара в пах: 'm', 'f' или '' (не указан) — поле «Пол» персонажа или пол при создании (GURPS4.sexIn)
GURPS4.sexOf = d => (GURPS4.sexIn ? GURPS4.sexIn(d) : '');
// данные листа, если персонаж на движке GURPS (GURPS и АвПП); иначе null — цель считается статистом по полям токена
GURPS4.gData = ch => {
  const S = ch && G$.Sys && G$.Sys.now(ch.system);
  return S && S.engine === 'gurps4' ? ch.data : null;
};
// Цель для расчета травмы (GURPS4.injury) — одна сборка для атаки со стола, «Нанести» из чата, взрыва, отбрасывания, тарана
// и падения: СП на части тела против типа урона, гибкая броня и устойчивость к травмам, ЕЖ, пол. У персонажа — с листа d,
// у статиста — из полей токена g. sp — боевое заклинание (spell-dmg.js): arm 'none' — броня не защищает, 'nat' — защищает
// только природная СП; касание, где место удара не важно (Shocking Touch, M26), — в торс.
// x (необязательно): E — движок системы листа цели (по умолчанию GURPS4; у атаки со стола — движок из ее контекста),
// hp — уже известный максимум ЕЖ (GURPS4.defOf(...).hpMax — то же, что GURPS4.calc(d).hp)
GURPS4.injOpts = (g, d, loc, type, sp, x = {}) => {
  const E = x.E || GURPS4,
    L = sp && sp.arm === 'none' && sp.k === 'melee' ? 'torso' : loc || 'torso',
    t = g || {},
    drArm = d && E.drAt ? E.drAt(d, L, type) : Number(t.dr) || 0,
    dr = !sp || !sp.arm ? drArm : sp.arm === 'none' ? 0 : d && E.drAt ? E.drAt({ ...d, equip: [] }, L, type) : drArm,
    P = d && E.targetProps ? E.targetProps(d, L) : { flex: !!t.flex, tol: t.tol || '' };
  return {
    loc: L,
    type,
    dr,
    // ЕЖ — то же, что hpMax у GURPS4.defOf и у actorOf(t).hp()
    hp: !d ? (t.hp || {}).max : 'hp' in x ? x.hp : GURPS4.calc(d).hp,
    flex: P.flex,
    tol: t.tol || P.tol,
    vuln: t.vuln,
    hardened: t.hard,
    sex: d ? GURPS4.sexOf(d) : '',
  };
};
// поправка уже посчитанной травмы на пол цели (атака со стола считает травму без пола): женщине в пах — без двойного шока и −5
GURPS4.bySex = (w, sex) => {
  if (!w || w.loc !== 'groin' || sex !== 'f') return w;
  return { ...w, kd: 0, groinX: false };
};
// исход броска ЗД от падения и оглушения (Basic Set, с. 420): провал — оглушен и падает; провал на 5 и больше или
// критический провал (18; 17 при цели 15 и ниже; на 10 больше цели — с. 348) — без сознания
GURPS4.kdOutcome = (tg, roll) => {
  const ok = ok3(roll, tg),
    crit = cfail3(roll, tg),
    out = !ok && (crit || roll - tg >= 5);
  return { tg, roll, ok, crit, out, margin: tg - roll };
};
// бросок от падения и оглушения персонажа: ЗД с поправкой части тела и болевого порога (Basic Set, с. 420)
// (имя прежнее: раньше бросок был только при тяжелой ране)
// болевой порог по английскому или русскому имени черты («Высокий/Низкий болевой порог») — общий поиск GURPS4.hasTrait
GURPS4.majorWound = (d, kd) => {
  const C = GURPS4.calc(d),
    hpt = GURPS4.hasTrait(d, 'High Pain Threshold') ? 3 : GURPS4.hasTrait(d, 'Low Pain Threshold') ? -4 : 0,
    tg = C.ht + (kd || 0) + hpt,
    roll = roll3d6();
  return { ...GURPS4.kdOutcome(tg, roll), hpt };
};
// то же для статиста: поле «ЗД цели» (пусто — 10), болевого порога у статиста нет
GURPS4.kdExtra = (t, kd) => {
  const roll = roll3d6();
  return { ...GURPS4.kdOutcome((Number(t.ht) || 10) + (kd || 0), roll), hpt: 0 };
};
// итог словами и состояния: провал — «Оглушен» и «Лежит», сильный провал — «Без сознания» (и лежит)
GURPS4.kdWord = r => (r.ok ? 'устоял' : r.out ? `теряет сознание${r.crit ? ' (критический провал)' : ''}` : 'оглушен и падает');
GURPS4.kdApply = (h, r) => {
  if (!h || r.ok) return;
  if (r.out) put(h, 'unconscious');
  else put(h, 'stun');
  put(h, 'prone');
};
// заголовок броска: тяжелая рана или удар в голову и жизненно важные органы (с. 420)
GURPS4.kdWhy = w =>
  w.major ? `Тяжелая рана${w.crip ? ', конечность искалечена' : ''}` : 'Удар с шоком в голову или жизненно важные органы';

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
// mul = 2 — дробящий в пах мужчине: шок вдвое, до −8 (с. 399)
GURPS4.shock = (h, inj, hpMax, traits, acted, mul) => {
  const tr = n => GURPS4.hasTrait({ traits }, n),
    per = hpMax >= 20 ? Math.floor(hpMax / 10) : 1,
    lpt = tr('Low Pain Threshold'),
    dbl = Number(mul) > 1,
    add = tr('High Pain Threshold') ? 0 : Math.floor(inj / per) * (lpt ? 2 : 1) * (dbl ? 2 : 1);
  if (add <= 0 || !C$() || has(h, 'berserk')) return 0;
  const prev = (h.conds || []).find(c => c && c.id === 'shock'),
    n = Math.min(lpt || dbl ? 8 : 4, (prev ? prev.n || 0 : 0) + add);
  drop(h, 'shock');
  const x = C$().add('gurps4', h, 'shock');
  x.n = n;
  // до конца следующего хода цели (по событиям хода, turn.js); рана в ее же ход — до конца следующего за ним
  let own = false;
  try {
    const D = G$.Table && G$.Table.now ? G$.Table.now() : null,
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
    const D = G$.Table.now();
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
    const r = roll3d6(),
      fail = !ok3(r, o.cr);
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
    const r = roll3d6(),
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
    const r = roll3d6();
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
// Черта листа по английскому имени — один поиск для правил боя (болевой порог, «Трудно убить», «Мастер оружия»…):
// en, name и ru записи сверяются и с английским именем, и с русским по словарю names.json (русское издание);
// уровень и уточнение после имени не мешают («Трудно убить 2», «Weapon Master (Broadsword)»); отключенная черта не считается.
// d — данные листа или любой объект с traits
// русские имена черт правил боя — те же, что в names.json: поиск работает и до загрузки словаря библиотеки
const TRAIT_RU = {
  'High Pain Threshold': 'Высокий болевой порог',
  'Low Pain Threshold': 'Низкий болевой порог',
  'Trained by a Master': 'Ученик мастера',
  'Weapon Master': 'Мастер оружия',
  'Perfect Balance': 'Идеальное равновесие',
  Berserk: 'Неистовство',
  'Hard to Kill': 'Трудно убить',
  'Hard to Subdue': 'Трудно лишить сознания',
  'Combat Reflexes': 'Боевые рефлексы',
};
GURPS4.traitOf = (d, en) => {
  const keys = [en, ((GURPS4.NAMES || {}).t || {})[en], TRAIT_RU[en]].filter(Boolean).map(k => k.toLowerCase()),
    is = n => {
      const v = String(n || '')
        .trim()
        .toLowerCase();
      return !!v && keys.some(k => v === k || v.startsWith(k + ' '));
    };
  return ((d && d.traits) || []).find(x => x && !x.disabled && [x.en, x.name, x.ru].some(is)) || null;
};
GURPS4.hasTrait = (d, en) => !!GURPS4.traitOf(d, en);
// уровень черты по английскому имени (без уровня — 1, нет черты — 0)
GURPS4.traitLv = (d, en) => {
  const t = GURPS4.traitOf(d, en);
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
      r = roll3d6(),
      ok = ok3(r, tg);
    if (!ok) put(h, 'unconscious');
    out.push(`ЕЖ ${a}: бросок ЗД, чтобы остаться в сознании, 3d6 = ${r} против ${tg} — ${ok ? 'держится' : 'теряет сознание'}`);
  }
  if (o.fp && o.fp.cur <= 0 && !has(h, 'unconscious')) {
    const r = roll3d6(),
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
    const r = roll3d6(),
      ok = ok3(r, v);
    if (ok) drop(h, id);
    out.push(`Выход из ${n}, 3d6 = ${r} против ${v} — ${ok ? 'пришел в себя' : 'все еще не в себе'}`);
  }
  return out;
};
// число самоконтроля черты «Неистовство» (Berserk) (cr у черты, по умолчанию 12); нет черты — 0
GURPS4.berserkCR = d => {
  // по общему поиску черт (русское имя по словарю — «Неистовство»); прежнее «Берсерк» в ru тоже узнается
  const t = GURPS4.traitOf(d, 'Berserk') || (d.traits || []).find(x => x && !x.disabled && /^берсерк/i.test(x.ru || ''));
  return t ? Number(t.cr) || 12 : 0;
};
GURPS4.hpSnap = d => {
  const K = GURPS4.calc(d);
  return { hp: K.hpCur, fp: K.fpCur };
};
// Слух (Basic Set, с. 358): Восприятие плюс Острый слух; +4 «Различающий слух», −4 «Тугоухость» (Hard of Hearing, с. 138).
// Прибавки черт из библиотеки GCS приходят признаком hearing (Acute Hearing, Hard of Hearing); у записи без признаков
// (импорт без features) — по уровню черты. Глухой (состояние «Оглох» или черта «Глухота», с. 129) броска Слуха не делает: v = null.
// h — данные персонажа или статист (у статиста Восприятие — поле per, по умолчанию 10); mod — поправка броска (−2 у слепого)
GURPS4.hearing = (h, mod = 0) => {
  const why = [];
  if (has(h, 'deaf') || GURPS4.hasTrait(h, 'Deafness')) return { v: null, why: ['не слышит (Оглох)'] };
  let v;
  if (h && h.attrs) {
    const K = GURPS4.calc(h),
      B = (K.B && K.B.attr) || {};
    v = K.per;
    let n = Number(B.hearing) || 0;
    if (!('hearing' in B)) n = GURPS4.traitLv(h, 'Acute Hearing') - (GURPS4.hasTrait(h, 'Hard of Hearing') ? 4 : 0);
    if (n) why.push(`черты ${n > 0 ? '+' : '−'}${Math.abs(n)}`);
    v += n;
    if (GURPS4.hasTrait(h, 'Discriminatory Hearing')) ((v += 4), why.push('Различающий слух +4'));
    const C = C$(),
      cm = C ? C.gurps(h, 'chk', 'per') : 0;
    if (cm) ((v += cm), why.push(`состояния ${cm > 0 ? '+' : '−'}${Math.abs(cm)}`));
  } else v = Number(h && h.per) || 10;
  if (mod) why.push(`${mod > 0 ? '+' : '−'}${Math.abs(mod)}`);
  return { v: v + mod, why };
};
// Скрытность (Stealth, Basic Set, с. 222): навык или умолчание ЛВ−5 / ИН−5; −уровень нагрузки; −5 к бесшумному движению
// быстрее Хода 1 (moved — сколько прошел за ход); −5 против тонкого нюха (собаки) и укрытие места — решает ведущий.
// Кашель лишает Скрытности (с. 428): v = null. Возвращает { v, why }
GURPS4.stealth = (d, moved = 0) => {
  if (has(d, 'coughing')) return { v: null, why: ['кашель: Скрытность недоступна (с. 428)'] };
  const K = GURPS4.calc(d),
    s = (d.skills || []).find(x => /^stealth\b/i.test(x.en || x.name || '')),
    why = [];
  let v = s ? GURPS4.skillLevel(d, s).lvl : Math.max(K.dx - 5, K.iq - 5);
  why.push(s ? `навык ${v}` : `умолчание ${v}`);
  if (K.enc) ((v -= K.enc), why.push(`нагрузка −${K.enc}`));
  if (Number(moved) > 1) ((v -= 5), why.push('движение быстрее Хода 1 −5'));
  const C = C$(),
    cm = C ? C.gurps(d, 'chk', 'dx') : 0;
  if (cm) ((v += cm), why.push(`состояния ${cm > 0 ? '+' : '−'}${Math.abs(cm)}`));
  return { v, why };
};
