// Атака GURPS по цели на столе: бросок попадания, активная защита цели, урон, отбрасывание (вынесено из attack.js без изменения поведения).
// Каждая функция получает контекст атаки c (токены, персонажи, оружие, журнал L, общее состояние s) и помощники стола h.
import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, sfxShare, sign } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { Facing } from './table-facing.js';
import { LightFx } from './light-fx.js';
import { MAN, collisionDice, d6, rofBonus, xr } from './combat.js';
import { dmgRu } from './attack-util.js';

// бросок попадания: поправки (поза цели, свет, укрытие, маневр, состояния), 3d6, запись в журнал; вернуть значения для защиты и урона
export function gurpsRoll(c) {
  const { t, r, g, ch, a, bs, L, AN, note, shots, s, h } = c;
  const { T, tc, mapCover } = h;
  // слепой бьет наугад: часть тела случайная по таблице людей и гуманоидов (Basic Set, с. 394, 400, 552), без штрафа за часть
  const blindA = !!(ch && (Conds.has(ch.data, 'blind') || Conds.has(ch.data, 'blindness'))),
    rnd3 = blindA ? d6() + d6() + d6() : 0,
    locRnd =
      rnd3 <= 4
        ? 'skull'
        : rnd3 === 5
          ? 'face'
          : rnd3 === 11
            ? 'groin'
            : rnd3 >= 17
              ? 'neck'
              : rnd3 >= 15
                ? 'ext'
                : [9, 10].includes(rnd3)
                  ? 'torso'
                  : 'limb',
    loc = blindA ? locRnd : t.tloc || 'torso',
    lp = blindA ? 0 : GURPS4.LOC[loc][1],
    am = t.man || '',
    gm = g.man || '',
    manMod = am === 'aoa_det' ? (a.ranged ? 1 : 4) : am === 'move_attack' ? (a.ranged ? -2 : -4) : 0,
    // прицеливание: точность оружия (+1 за второй и третий ход); оценка: +1 за ход, до +3 — если цель та же
    aimB = a.ranged && t.aimAt && t.aimAt.tgt === g.id ? a.acc + (t.aimAt.n - 1) : 0,
    evalB = !a.ranged && t.evalAt && t.evalAt.tgt === g.id ? t.evalAt.n : 0,
    // дробь: для бонуса и числа попаданий считаются все дробины; ближе 10% половинной дистанции дробь не расходится —
    // множитель не идет в скорострельность, зато урон и СП цели умножаются на половину числа дробин
    close = a.pellets > 1 && a.halfD && r.yd < a.halfD * 0.1,
    pelM = close ? Math.max(1, Math.floor(a.pellets / 2)) : 1,
    effShots = a.pellets > 1 && !close ? shots * a.pellets : shots,
    rofB = a.ranged ? rofBonus(effShots) : 0,
    // состояния атакующего (лежит, ослеплен, схвачен…) — так же, как у броска из листа
    cndA = Conds.gurps(ch.data, a.ranged ? 'ratk' : 'atk', 'dx') || 0,
    // обманная атака (с. 369: −2 к навыку за −1 к защите, итог не ниже 10) и быстрый удар (с. 370: −6)
    rapidM = !a.ranged && t.trapid ? -6 : 0,
    decN = !a.ranged ? Math.max(0, Math.min(Number(t.tdec) || 0, Math.floor((a.hit + bs + cndA + rapidM - 10) / 2))) : 0,
    // темнота и свет у цели (Basic Set, с. 394; light-fx.js): штраф к попаданию, ночное зрение его снижает
    lk = LightFx.gurps(T.lookAt(t, g)),
    // слепой или в полной темноте находит врага броском Слух −2 (Basic Set, с. 394); провал — удар в случайный гекс, то есть промах
    hearT = blindA && ch ? Math.max(3, (GURPS4.calc(ch.data).per || 10) - 2) : 0,
    hearR = hearT ? d6() + d6() + d6() : 0,
    blindMiss = !!hearT && hearR > hearT,
    extra = [
      hearT && `Слух −2: ${hearR} против ${hearT} — ${blindMiss ? 'врага не нашел, бьет наугад' : 'враг найден'}`,
      lk.mod && lk.note,
      aimB && `прицеливание ${sign(aimB)}`,
      evalB && `оценка ${sign(evalB)}`,
      rofB && `очередь ${sign(rofB)}`,
      cndA && `состояния ${sign(cndA)} (${Conds.gurpsWhy(ch.data, a.ranged ? 'ratk' : 'atk', 'dx')})`,
      rapidM && `быстрый удар ${sign(rapidM)}`,
      decN && `обманная атака ${sign(-2 * decN)}, защита цели −${decN}`,
    ]
      .filter(Boolean)
      .join(', '),
    auto = (a.ranged ? r.range + r.sm + (r.post ? r.post[1] : 0) : r.smM) + lp,
    // укрытие (Basic Set, с. 407–408): наполовину открытая часть тела или стрельба сквозь укрытие — еще −2; только дальний бой
    // «по карте» (пусто): укрытие считается по стенам и токенам на линии, как у D&D (mapCover); ручной выбор — поверх, «нет» — без укрытия
    covMap = a.ranged && !t.tgcov ? mapCover(t, g, 'dnd', true) : null,
    covKind = t.tgcov === 'none' ? '' : t.tgcov || (covMap && covMap.k ? 'half' : ''),
    covM = a.ranged && covKind ? -2 : 0,
    covDR = a.ranged && covKind === 'through' ? Number(t.tgcovdr) || 0 : 0,
    // направление взгляда (table-facing.js): цель сбоку или сзади от атакующего — Wild Swing или стрельба вслепую
    [fx, fy] = tc(t),
    [gx, gy] = tc(g),
    fo = Facing.on() ? Facing.offense(t, fx, fy, gx, gy, !!a.ranged) : { mod: 0, cap: null, note: '' },
    tg0 = a.hit + bs + auto + manMod + aimB + evalB + rofB + covM + fo.mod + cndA + rapidM + lk.mod - 2 * decN,
    tg1 = am === 'move_attack' && !a.ranged ? Math.min(9, tg0) : am === 'aoa_supp' && a.ranged ? Math.min(6 + rofB, tg0) : tg0,
    tg = fo.cap != null ? Math.min(fo.cap, tg1) : tg1,
    roll = d6() + d6() + d6(),
    crit = !blindMiss && (roll <= 4 || (roll === 5 && tg >= 15) || (roll === 6 && tg >= 16)),
    hit = !blindMiss && (crit || (roll <= tg && roll < 17)),
    // критический промах (Basic Set, с. 348): 18, 17 при навыке до 15, провал на 10 и больше
    cfail = !blindMiss && !crit && (roll === 18 || (roll === 17 && tg <= 15) || roll - tg >= 10);
  // событие для ресурсов классов АвПП (avpp-res.js): бросок атаки сделан
  bus.emit('attackRoll', { att: t, tgt: g, hit, crit, gurps: true });
  if (cfail) setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
  L.push(
    HTM`${AN}: 3d6 = ${roll} против ${tg}${auto ? ` (по цели ${sign(auto)})` : ''}${
      manMod ? ` (${MAN[am][0].toLowerCase()} ${sign(manMod)}${tg !== tg0 ? ', не выше 9' : ''})` : ''
    }\
      ${am === 'aoa_supp' && tg !== tg0 ? ` (огонь на подавление: не выше ${6 + rofB})` : ''}${extra ? ` (${extra})` : ''}${note} \
      — ${crit ? 'критическое попадание' : hit ? 'попадание' : cfail ? 'критический промах' : 'промах'}.`
  );
  if (fo.note) L.push(fo.note);
  if (blindA && hit) L.push(`Бьет вслепую: часть тела случайная — ${GURPS4.LOC[loc][0].toLowerCase()} (с. 400, 552).`);
  // взрывная атака при промахе падает рядом: разброс на запас провала, не больше половины дистанции (Basic Set, с. 414)
  if (!hit && a.ex) s.exScat = Math.max(1, roll - tg);
  // финт действует на одну следующую атаку этого атакующего по цели — и при промахе тоже
  if (!hit && g.feint && g.feint.by === t.id) delete g.feint;
  return { loc, hit, crit, tg, roll, covM, covDR, covMap, decN, close, pelM, effShots, fx, fy, gx, gy, am, gm };
}

// защита цели: выбор защиты, поправки, бросок; для очереди — сколько попаданий осталось
export function gurpsDefend(c, R) {
  const { t, g, a, gch, def, L, shots, s } = c;
  const { crit, roll, tg, decN, close, effShots, fx, fy, gx, gy, gm, pelM } = R;
  const num = v => (v === '' || v == null ? null : Number(v)),
    // без оружия в руках цель парирует рукой: против оружия −3, кроме колющей атаки (Basic Set, с. 376)
    bare = gch && def.parry == null && def.parryU != null,
    D = gch
      ? { dodge: def.dodge, parry: bare ? (a.natural || a.thrust ? def.parryU : def.parryUW) : def.parry, block: def.block }
      : (cm => ({
          dodge: num(g.def) == null ? null : (v => (Conds.has(g, 'reeling') ? Math.ceil(v / 2) : v))(num(g.def) + cm),
          parry: num(g.par) == null ? null : num(g.par) + cm,
          block: num(g.blk) == null ? null : num(g.blk) + cm,
        }))(Conds.gurps(g, 'def', '')),
    DN = { dodge: 'уклонение', parry: bare ? 'парирование без оружия' : 'парирование', block: 'блок' };
  // учет за ход цели (turn-act.js): блок — раз за ход, повторное парирование — со штрафом (с. 375–376)
  if (G$.TurnAct) {
    if (!G$.TurnAct.canBlock(g)) D.block = null;
    const pp = G$.TurnAct.parryPen(g, gch);
    if (pp && D.parry != null) D.parry += pp;
  }
  // направление цели: атака из ее бокового или заднего гекса (Basic Set, с. 390–391)
  const fd = Facing.on() ? Facing.defense(g, gx, gy, fx, fy) : null;
  if (fd && fd.note) L.push(fd.note);
  if (fd && fd.arc && fd.arc !== 'front') {
    for (const k of Object.keys(D)) if (D[k] != null) D[k] += fd.all + (k === 'parry' ? fd.parry : 0);
    if (fd.noBlock) D.block = null;
    if (fd.none) D.dodge = D.parry = D.block = null;
  }
  // метательное оружие парируется с −1 (мелкое — с −2), стрелу и пулю парировать нельзя (Basic Set, с. 376)
  const noParry = a.ranged && !a.thrown;
  if (a.ranged && a.thrown && D.parry != null) D.parry -= a.small ? 2 : 1;
  // выбор защиты: «лучшая» — с учетом +2 тотальной защиты к той защите, что выбрана маневром
  let dk = t.tdef || 'auto';
  const aodOf = k => (gm === 'aod_' + k ? 2 : 0);
  if (dk === 'auto')
    dk =
      Object.keys(D)
        .filter(k => D[k] != null && !(noParry && k === 'parry') && !(gm === 'move_attack' && k === 'parry'))
        .sort((x, y) => D[y] + aodOf(y) - (D[x] + aodOf(x)))[0] || 'none';
  // маневр цели: после тотальной атаки защит нет; тотальная защита дает +2 к выбранной защите
  // без сознания или мертвый не защищается
  const out = ['unconscious', 'dead', 'down'].some(id => Conds.has(gch ? gch.data : g, id)),
    noDef = out || /^aoa/.test(gm) || (gm === 'move_attack' && dk === 'parry') || (noParry && dk === 'parry'),
    aod = gm === 'aod_' + dk ? 2 : 0,
    fe = g.feint && g.feint.by === t.id ? g.feint.n : 0,
    dv = dk === 'none' || noDef || D[dk] == null ? null : D[dk] + aod - fe - decN;
  if (fe && !noDef) L.push(`Финт: защита цели −${fe}.`);
  if (g.feint && g.feint.by === t.id) delete g.feint;
  if (noDef && !crit)
    L.push(
      out
        ? 'Цель без сознания: защит нет.'
        : /^aoa/.test(gm)
          ? 'Цель в тотальной атаке: активных защит нет.'
          : 'Цель после движения и атаки не парирует.'
    );
  // очередь: одно попадание и еще по одному за каждую полную отдачу в запасе успеха (Basic Set, с. 373), не больше числа выстрелов
  let hits = a.ranged && effShots > 1 ? Math.min(effShots, 1 + Math.floor(Math.max(0, tg - roll) / (a.rcl || 1))) : 1;
  if (a.ranged && effShots > 1)
    L.push(
      HTM`${a.pellets > 1 && !close ? `Дробь: ${shots} × ${a.pellets} = ${effShots}` : `Очередь из ${shots}`}: попаданий ${hits} (отдача \
        ${a.rcl || 1}).`
    );
  if (pelM > 1) L.push(`Дробь в упор: урон и СП цели ×${pelM}.`);
  let dodged = false;
  if (!crit && dv != null) {
    const dr2 = d6() + d6() + d6();
    if (G$.TurnAct && (dk === 'parry' || dk === 'block')) G$.TurnAct.count(g, dk);
    dodged = dr2 <= 4 || (dr2 <= dv && dr2 < 17);
    // взрывная атака, от которой защитились, падает рядом: разброс по запасу успеха защиты (Basic Set, с. 414)
    if (dodged && a.ex && hits <= 1) s.exScat = Math.max(0, dv - dr2);
    // от очереди успешная защита снимает одно попадание и еще по одному за каждую единицу запаса успеха (Basic Set, с. 375)
    if (dodged && hits > 1) {
      const off = Math.min(hits, 1 + Math.max(0, dv - dr2));
      hits -= off;
      dodged = hits <= 0;
      L.push(
        `Защита цели (${DN[dk]}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — сняла попаданий: ${off}, осталось ${hits}.`
      );
    } else
      L.push(
        HTM`Защита цели (${DN[dk]}${gch && def.db ? ', с бонусом щита +' + def.db : ''}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — ${dodged ? 'защитилась' : 'не защитилась'}\
          .`
      );
  } else if (!crit && dk !== 'none' && (t.tdef || 'auto') !== 'auto') L.push(`У цели нет такой защиты (${DN[dk]}).`);
  return { hits, dodged, dk };
}

// урон по цели: травма с учетом СП, части тела, школы урона АвПП; вернуть удары и самую тяжелую часть
export function gurpsInjure(c, R, hits) {
  const { t, r, g, ch, a, gch, GE, def, L, s } = c;
  const { loc, covM, covDR, covMap, pelM, am } = R;
  // мощная тотальная атака: +2 к урону или +1 за кубик, если так больше (только ближний бой)
  const dice = Number((a.dmg.match(/^(\d+)d/) || [])[1]) || 1,
    strong = am === 'aoa_strong' && !a.ranged ? Math.max(2, dice) : 0,
    // у персонажа СП берется с листа: доспехи на выбранной части тела против этого типа урона
    drv = (gch && GE.drAt ? GE.drAt(gch.data, loc, a.type) : Number(g.dr) || 0) + covDR,
    // свойства цели: у персонажа — с листа, у статиста — из полей; дальше половинной дистанции урон вдвое меньше
    P = gch && GE.targetProps ? GE.targetProps(gch.data, loc) : { flex: !!g.flex, tol: g.tol || '' },
    half = !!(a.ranged && a.halfD && r.yd > a.halfD),
    parts = [];
  let any = null;
  // школа урона АвПП: сопротивление и слабость цели
  const SC = G$.AvSchools ? G$.AvSchools.forHit(t, g, ch, gch, a) : null;
  for (let k = 0; k < hits; k++) {
    const w = GURPS4.injury({
      ...(SC ? { sres: SC.res, svuln: SC.x, simm: SC.immune, sname: SC.sname } : {}),
      dmg: Math.max(0, Math.max(a.type === 'cr' ? 0 : 1, xr(a.dmg)) * (a.mul || 1) + strong + (a.kdie || 0) * dice) * pelM,
      type: a.type,
      dr: drv * pelM,
      div: a.div,
      hardened: g.hard,
      loc,
      hp: gch ? def.hpMax : (g.hp || {}).max,
      flex: P.flex,
      tol: g.tol || P.tol,
      vuln: g.vuln,
      half,
    });
    s.dmg += w.inj;
    parts.push(w);
    any = any || w;
    if (hits === 1)
      L.push(
        HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)}${a.div && a.div !== 1 ? ` (${a.div})` : ''} = ${w.basic}; ${GURPS4.LOC[w.loc || loc][0].toLowerCase()}; СП ${w.dr}; \
          ${
            w.blunt ? 'не пробило, тупая травма' : `пробило ${w.pen}; ×${w.m}`
          } — травма ${w.inj}${w.crip ? ' (конечность искалечена)' : ''}.`
      );
  }
  if (hits > 1)
    L.push(
      HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)} × ${hits}; ${GURPS4.LOC[parts[0].loc || loc][0].toLowerCase()}; СП ${parts[0].dr}; травмы ${parts.map(w => w.inj).join(' + ')} \
        = ${s.dmg}.`
    );
  const notes = [...new Set(parts.flatMap(w => w.note))];
  if (covM)
    notes.push(
      covDR
        ? `укрытие: −2 к попаданию, СП укрытия ${covDR}`
        : `укрытие: −2 к попаданию${covMap && covMap.k ? ' (по карте: ' + covMap.why + ')' : ''}`
    );
  if (notes.length) L.push('Учтено: ' + notes.join('; ') + '.');
  // последствия: тяжелая рана — самая большая травма одним попаданием больше половины ЕЖ
  s.gInj = parts.reduce((b, w) => (w.inj > b.inj ? w : b), parts[0]);
  return { parts };
}

// отбрасывание цели и урон при столкновении с преградой (Basic Set, с. 378, 430); вернуть самую большую травму для взрыва
export function gurpsKnock(c, parts) {
  const { t, g, a, gch, GE, def, L, s, h } = c;
  const { tc, cell, cast, moveBlockers } = h;
  // отбрасывание (Basic Set, с. 378): дробящий урон всегда, режущий — если не пробил СП; ярд за каждое полное (СЛ цели − 2) базового урона
  const kbW = parts.reduce((b, w) => (w.basic > b.basic ? w : b), parts[0]);
  if (a.type === 'cr' || (a.type === 'cut' && !kbW.pen)) {
    const st = gch && def.st ? def.st : Number(g.st) || 10,
      per = st <= 3 ? 1 : st - 2,
      yds = Math.floor(kbW.basic / per);
    if (yds > 0) {
      // у персонажа — лучшее из ЛВ, Акробатики и Дзюдо (+4 за Идеальное равновесие); у статиста — поле «ЛВ цели», пусто — 10
      const dxv = gch && def.kb ? def.kb : Number(g.dxv) || 10,
        tgK = dxv - (yds - 1),
        rk = d6() + d6() + d6(),
        okK = rk <= 4 || (rk <= tgK && rk < 17),
        c = cell() / (Number(TS.sc.grid.unit) || 1),
        [ax, ay] = tc(t),
        [gx, gy] = tc(g),
        ln = Math.hypot(gx - ax, gy - ay) || 1;
      let colLine = '';
      s.kbMove = { x: g.x, y: g.y };
      // преграда на пути (Basic Set, с. 378, 430): цель останавливается у стены и получает урон столкновения на скорости, равной ярдам отбрасывания
      const ux = (gx - ax) / ln,
        uy = (gy - ay) / ln,
        wall = cast(gx, gy, ux, uy, moveBlockers(g)),
        wd = wall ? Math.hypot(wall[0] - gx, wall[1] - gy) : Infinity,
        stop = wd < yds * c ? Math.max(0, wd - (g.size * cell()) / 2) : yds * c;
      g.x += ux * stop;
      g.y += uy * stop;
      if (wd < yds * c) {
        const hpv = gch ? def.hpMax : (g.hp || {}).max,
          cd = collisionDice(hpv || 10, yds);
        if (cd) {
          const cw = GURPS4.injury({
            dmg: Math.max(0, xr(cd.replace('d', 'd6'))),
            type: 'cr',
            dr: gch && GE.drAt ? GE.drAt(gch.data, 'torso', 'cr') : Number(g.dr) || 0,
            loc: 'torso',
            hp: hpv,
          });
          s.dmg += cw.inj;
          colLine = `Цель врезалась в преграду: столкновение ${cd} дроб. (ЕЖ ${hpv || 10} × ${yds} ярд. / 100) = ${cw.basic}; СП ${cw.dr} — травма ${cw.inj}.`;
        }
      }
      L.push(
        HTM`Отбрасывание: ${yds} ярд. (базовый урон ${kbW.basic}, СЛ цели ${st}). Бросок ${
          gch && def.kb > def.dx ? 'на падение (навык или равновесие)' : 'ЛВ'
        } \
          3d6 = ${rk} против ${tgK} — ${okK ? 'устояла' : 'упала'}.`
      );
      if (colLine) L.push(colLine);
      if (!okK && gch) s.kbFall = true;
      else if (!okK) Conds.has(g, 'prone') || Conds.add('gurps4', g, 'prone');
    }
  }
  return kbW;
}

// атака GURPS целиком: бросок, защита, урон, последствия
export function gurpsStrike(c) {
  const { t, a, s } = c;
  const R = gurpsRoll(c);
  if (R.hit) {
    const D = gurpsDefend(c, R);
    if (!D.dodged) {
      const { parts } = gurpsInjure(c, R, D.hits);
      const kbW = gurpsKnock(c, parts);
      if (a.ex) s.exBasic = kbW.basic;
      if (a.type === 'fat') s.track = 'fp';
    }
    // бонусы прицеливания и оценки потрачены этой атакой
    delete t.aimAt;
    delete t.evalAt;
  }
}
