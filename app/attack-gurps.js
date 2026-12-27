// Атака GURPS по цели на столе: бросок попадания, активная защита цели, урон, отбрасывание (вынесено из attack.js без изменения поведения).
// Каждая функция получает контекст атаки c (токены, персонажи, оружие, журнал L, общее состояние s) и помощники стола h.
import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, sfxShare, sign, ok3, crit3, cfail3, roll3d6 } from './util.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { Facing } from './table-facing.js';
import { LightFx } from './light-fx.js';
import { MAN, collisionDice, postOn, randPart, rofBonus, xr } from './combat.js';
import { dmgRu } from './attack-util.js';
import { spellDmg } from './spell-dmg.js';
import { gurpsDefenses } from './gurps-def.js';

// пометки атаки для защит и травмы — те же, что у атаки из чата (util-dice.js, chat.js, dmg-apply.js):
// gun — огнестрел или луч (без блока и бонуса щита, с. 374–375, 549); sd и sp — боевое заклинание по таблице spell-dmg.js
// (только уклонение, какая СП защищает, оглушение молнией); area — взрыв или атака по площади (с. 380, 414); sex — пол цели (с. 399)
export function gurpsFlags(c) {
  const { ch, a, gch } = c,
    spOf = n => (n ? spellDmg({ en: String(n), name: String(n) }) : null),
    nm = String(a.item || a.name || ''),
    own = ((ch && ch.data.spells) || []).find(x => x.name === nm || x.ru === nm || x.en === nm),
    sd = [a.sd, own && own.en, own && own.name, a.item, a.name].find(n => spOf(n)) || '',
    sp = spOf(sd);
  return { gun: !!a.gun, sd, sp, area: !!(a.ex || (sp && sp.boom)), sex: gch ? GURPS4.sexOf(gch.data) : '' };
}

// финт потрачен: в бою по ходам остается до конца хода атакующего (turn-act.js), иначе снимается сразу
const feintUse = g => (G$.TurnAct ? G$.TurnAct.feintUse(g) : delete g.feint);
// громоздкость дальнего оружия (Bulk, Basic Set, с. 270): из поля атаки или из оружия предмета в снаряжении; 0 — не указана
function bulkOf(ch, a) {
  const n = v => Number((String(v ?? '').match(/-?\d+/) || [])[0]) || 0;
  if (a.bulk != null && a.bulk !== '') return n(a.bulk);
  const e = ch && (ch.data.equip || []).find(x => x.name === a.item),
    W = ((e && e.weapons) || []).filter(w => w.ranged),
    w = W.find(x => a.name === a.item + (x.usage ? ' (' + x.usage + ')' : '')) || W[0];
  return w ? n(w.bulk) : 0;
}

// бросок попадания: поправки (поза цели, свет, укрытие, маневр, состояния), 3d6, запись в журнал; вернуть значения для защиты и урона
export function gurpsRoll(c) {
  const { t, r, g, ch, a, bs, L, AN, note, shots, s, h } = c;
  const { T, tc, mapCover } = h;
  // слепой бьет наугад: часть тела случайная по таблице людей и гуманоидов (Basic Set, с. 394, 400, 552), без штрафа за часть
  const blindA = !!(ch && (Conds.has(ch.data, 'blind') || Conds.has(ch.data, 'blindness'))),
    rnd3 = blindA || ((t.man || '') === 'aoa_supp' && !!a.ranged) ? roll3d6() : 0,
    // правая и левая рука и нога — по таблице, у кисти и ступни сторона по 1d (combat.js randPart)
    locRnd = randPart(rnd3),
    // огонь на подавление: часть тела всегда случайная, выбирать нельзя (Basic Set, с. 410)
    suppLoc = (t.man || '') === 'aoa_supp' && !!a.ranged,
    loc = blindA || suppLoc ? locRnd : t.tloc || 'torso',
    lp = blindA || suppLoc ? 0 : GURPS4.LOC[loc][1],
    am = t.man || '',
    gm = g.man || '',
    // движение и атака дальним оружием: −2 или громоздкость оружия, что хуже (Basic Set, с. 365, 548)
    manMod = am === 'aoa_det' ? (a.ranged ? 1 : 4) : am === 'move_attack' ? (a.ranged ? Math.min(-2, bulkOf(ch, a)) : -4) : 0,
    // прицеливание: точность оружия (+1 за второй и третий ход); оценка: +1 за ход, до +3 — если цель та же.
    // После движения и атаки бонус прицеливания теряется целиком (с. 365)
    aimB = a.ranged && am !== 'move_attack' && t.aimAt && t.aimAt.tgt === g.id ? a.acc + (t.aimAt.n - 1) : 0,
    evalB = !a.ranged && t.evalAt && t.evalAt.tgt === g.id ? t.evalAt.n : 0,
    // дробь: для бонуса и числа попаданий считаются все дробины; ближе 10% половинной дистанции дробь не расходится —
    // множитель не идет в скорострельность, зато урон и СП цели умножаются на половину числа дробин
    close = a.pellets > 1 && a.halfD && r.yd < a.halfD * 0.1,
    pelM = close ? Math.max(1, Math.floor(a.pellets / 2)) : 1,
    effShots = a.pellets > 1 && !close ? shots * a.pellets : shots,
    rofB = a.ranged ? rofBonus(effShots) : 0,
    // состояния атакующего (лежит, ослеплен, схвачен…) — так же, как у броска из листа
    cndA = Conds.gurps(ch.data, a.ranged ? 'ratk' : 'atk', 'dx') || 0,
    // быстрый удар (с. 370: −6; с «Учеником мастера» или «Мастером оружия» −3, с. 547)
    rapidM = !a.ranged && t.trapid ? (G$.TurnAct && G$.TurnAct.isMaster(ch.data) ? -3 : -6) : 0,
    // огонь на подавление (с. 410): все поправки, кроме штрафов за видимость цели
    supp = am === 'aoa_supp' && !!a.ranged,
    // темнота и свет у цели (Basic Set, с. 394; light-fx.js): штраф к попаданию, ночное зрение его снижает
    lk0 = LightFx.gurps(T.lookAt(t, g)),
    lk = supp ? { mod: 0, note: '' } : lk0,
    // видимость (с. 547–548): слепота атакующего и темнота у цели вместе не хуже −10 (в ближнем бою у привыкшего к слепоте — −6);
    // слепота и полная темнота отмечены «*» — итог не выше 9. Штраф слепоты уже в состояниях (cndA), здесь только поправка
    visA = ['blind', 'blindness']
      .map(id => Conds.has(ch.data, id))
      .filter(Boolean)
      .reduce((v, c) => v + (Conds.gurps({ conds: [c] }, a.ranged ? 'ratk' : 'atk', 'dx') || 0), 0),
    visLim = !a.ranged && Conds.has(ch.data, 'blindness') && !Conds.has(ch.data, 'blind') ? -6 : -10,
    visFix = (supp ? 0 : Math.max(visLim, visA + lk.mod)) - visA - lk.mod,
    visStar = !supp && (blindA || !!lk0.full),
    // слепой или в полной темноте находит врага броском Слух −2 (Basic Set, с. 394) с Острым слухом и другими поправками слуха
    // (с. 358, GURPS4.hearing); провал — удар в случайный гекс, то есть промах; глухой слухом врага не найдет
    hearQ = blindA && ch ? GURPS4.hearing(ch.data, -2) : null,
    deafA = !!hearQ && hearQ.v == null,
    hearT = hearQ && !deafA ? Math.max(3, hearQ.v) : 0,
    hearR = hearT ? roll3d6() : 0,
    blindMiss = deafA || (!!hearT && !ok3(hearR, hearT)),
    // поза цели (с. 548): лишние −2 стрелку только по торсу, паху и ногам
    postM = a.ranged && r.post && postOn(loc) ? r.post[1] : 0,
    auto = (a.ranged ? r.range + r.sm + postM : r.smM) + lp,
    autoWhy = [...r.parts(!!a.ranged, loc), lp && { n: 'часть тела', v: lp }]
      .filter(Boolean)
      .map(x => `${x.n} ${sign(x.v)}`)
      .join(', '),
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
    // техника, выбранная в панели (attack-tbox.js): действует на атаку этим навыком — уровень техники вместо навыка
    tqA = (() => {
      if (!t.ttech || !G$.TechAuto || !ch) return null;
      const [n, k] = String(t.ttech).split('§');
      if (n !== a.skn) return null;
      const S = G$.Sys.now(ch.system);
      return (G$.TechAuto.forSkill(S, ch.data, n) || []).find(x => x.key === k) || null;
    })(),
    tqM = tqA ? tqA.d : 0,
    raw = a.hit + bs + auto + manMod + aimB + evalB + rofB + covM + fo.mod + cndA + rapidM + lk.mod + visFix + tqM,
    // предел итога: движение и атака в ближнем бою, «*» видимости — 9; подавление — 6 + бонус очереди; направление взгляда
    caps = [
      am === 'move_attack' && !a.ranged && [9, 'движение и атака'],
      visStar && [9, blindA ? 'атакующий не видит' : 'полная темнота'],
      supp && [6 + rofB, 'огонь на подавление'],
      fo.cap != null && [fo.cap, 'направление взгляда'],
    ].filter(Boolean),
    cap = caps.length ? Math.min(...caps.map(x => x[0])) : Infinity,
    // обманная атака (с. 369–370): −2 к навыку за −1 к защите; итог после всех поправок не ниже 10
    decN = !a.ranged && cap >= 10 ? Math.max(0, Math.min(Number(t.tdec) || 0, Math.floor((raw - 10) / 2))) : 0,
    tg0 = raw - 2 * decN,
    tg = Math.min(cap, tg0),
    capWhy = tg < tg0 ? caps.filter(x => x[0] === cap).map(x => x[1])[0] : '',
    extra = [
      hearT &&
        `Слух −2: ${hearR} против ${hearT}${hearQ.why.length > 1 ? ' (' + hearQ.why.join(', ') + ')' : ''} — ${blindMiss ? 'врага не нашел, бьет наугад' : 'враг найден'}`,
      deafA && 'Слух −2: не слышит (Оглох) — врага не нашел, бьет наугад (иной способ найти врага — решает ведущий, с. 394)',
      lk.mod && lk.note,
      visFix && `видимость вместе не хуже ${sign(visLim)} (${sign(visFix)})`,
      supp && lk0.mod && 'подавление: без штрафа за темноту',
      aimB && `прицеливание ${sign(aimB)}`,
      am === 'move_attack' && a.ranged && t.aimAt && 'прицеливание потеряно',
      evalB && `оценка ${sign(evalB)}`,
      rofB && `очередь ${sign(rofB)}`,
      cndA && `состояния ${sign(cndA)} (${Conds.gurpsWhy(ch.data, a.ranged ? 'ratk' : 'atk', 'dx')})`,
      rapidM && `быстрый удар ${sign(rapidM)}`,
      tqA && `техника «${tqA.ru}» ${sign(tqM)} (уровень ${tqA.lvl}${tqA.own ? '' : ', без очков'})`,
      decN && `обманная атака ${sign(-2 * decN)}, защита цели −${decN}`,
    ]
      .filter(Boolean)
      .join(', '),
    roll = roll3d6(),
    crit = !blindMiss && crit3(roll, tg),
    hit = !blindMiss && ok3(roll, tg),
    // критический промах (Basic Set, с. 348): 18, 17 при навыке до 15, провал на 10 и больше
    cfail = !blindMiss && cfail3(roll, tg);
  // событие для ресурсов классов АвПП (avpp-res.js): бросок атаки сделан
  bus.emit('attackRoll', { att: t, tgt: g, hit, crit, gurps: true });
  if (cfail) setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
  L.push(
    HTM`${AN}: 3d6 = ${roll} против ${tg}${autoWhy ? ` (${autoWhy})` : ''}${manMod ? ` (${MAN[am][0].toLowerCase()} ${sign(manMod)})` : ''}\
      ${capWhy ? ` (${capWhy}: не выше ${cap})` : ''}${extra ? ` (${extra})` : ''}${note} \
      — ${crit ? 'критическое попадание' : hit ? 'попадание' : cfail ? 'критический промах' : 'промах'}.`
  );
  if (fo.note) L.push(fo.note);
  if (blindA && hit) L.push(`Бьет вслепую: часть тела случайная — ${GURPS4.LOC[loc][0].toLowerCase()} (с. 400, 552).`);
  // взрывная атака при промахе падает рядом: разброс на запас провала, не больше половины дистанции (Basic Set, с. 414)
  if (!hit && a.ex) s.exScat = Math.max(1, roll - tg);
  // финт тратится атакой этого атакующего по цели — и при промахе тоже; в бою по ходам действует на все атаки хода (с. 365, turn-act.js)
  if (!hit && g.feint && g.feint.by === t.id) feintUse(g);
  return { loc, hit, crit, tg, roll, covM, covDR, covMap, decN, close, pelM, effShots, fx, fy, gx, gy, am, gm };
}

// защита цели: выбор защиты, поправки, бросок; для очереди — сколько попаданий осталось
export function gurpsDefend(c, R) {
  const { t, g, a, gch, def, L, shots, s } = c;
  const { crit, roll, tg, decN, close, effShots, fx, fy, gx, gy, gm, pelM } = R;
  // доступные защиты и поправки — общий расчет с кнопками защиты в чате (gurps-def.js): учет за ход, направление, огнестрел,
  // «только уклонение», метательное, парирование без оружия, тотальная защита, финт и обманная атака
  const F = gurpsFlags(c),
    Q = gurpsDefenses({
      g,
      at: t,
      ch: gch,
      def,
      ranged: a.ranged ? (a.thrown ? (a.small ? 'ts' : 't') : 1) : 0,
      natural: !!(a.natural || a.thrust),
      gun: F.gun,
      sp: F.sp,
      dec: decN,
      xy: [gx, gy, fx, fy],
    }),
    // недоступные совсем (блок уже был, удар сзади, огнестрел, «только уклонение») — null
    D = Object.fromEntries(Object.keys(Q.D).map(k => [k, Q.off[k] ? null : Q.D[k]])),
    DN = { dodge: 'уклонение', parry: Q.bare ? 'парирование без оружия' : 'парирование', block: 'блок' },
    fd = Q.fd,
    db = Q.db,
    noParry = Q.noParry;
  if (fd && fd.note) L.push(fd.note);
  if (F.gun && db) L.push(`Огнестрел: без бонуса щита (−${db}), блок невозможен.`);
  // выбор защиты: «лучшая» — с учетом +2 тотальной защиты к той защите, что выбрана маневром
  let dk = t.tdef || 'auto';
  if (dk === 'auto')
    dk =
      Object.keys(D)
        .filter(k => D[k] != null && !(noParry && k === 'parry') && !(gm === 'move_attack' && k === 'parry'))
        .sort((x, y) => D[y] - D[x])[0] || 'none';
  // слепая цель (Basic Set, с. 394): уклоняется с −4, а парировать или блокировать может только после броска Слух −2;
  // провал или глухота — остается уклонение
  const gh = gch ? gch.data : g;
  if ((dk === 'parry' || dk === 'block') && !crit && (Conds.has(gh, 'blind') || Conds.has(gh, 'blindness'))) {
    const H = GURPS4.hearing(gh, -2),
      hr = H.v == null ? 0 : roll3d6(),
      heard = H.v != null && ok3(hr, H.v);
    L.push(
      H.v == null
        ? `Цель не видит и не слышит: ${DN[dk]} невозможно, только уклонение.`
        : `Цель не видит: Слух −2, 3d6 = ${hr} против ${H.v}${H.why.length > 1 ? ' (' + H.why.join(', ') + ')' : ''} — ${heard ? DN[dk] + ' можно' : 'не услышала удар, только уклонение'}.`
    );
    if (!heard) dk = D.dodge != null ? 'dodge' : 'none';
  }
  // маневр цели: после тотальной атаки защит нет; тотальная защита дает +2 к выбранной защите
  // без сознания или мертвый не защищается
  const out = Q.out,
    noDef = out || /^aoa/.test(gm) || (gm === 'move_attack' && dk === 'parry') || (noParry && dk === 'parry'),
    aod = Q.aodK && Q.aodK === dk ? 2 : 0,
    fe = Q.fe,
    dv = dk === 'none' || noDef || D[dk] == null ? null : D[dk];
  if (fe && !noDef) L.push(`Финт: защита цели −${fe}.`);
  if (g.feint && g.feint.by === t.id) feintUse(g);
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
    const dr2 = roll3d6();
    if (G$.TurnAct && (dk === 'parry' || dk === 'block')) G$.TurnAct.count(g, dk);
    // активная защита сбивает прицеливание цели (Basic Set, с. 364)
    delete g.aimAt;
    dodged = ok3(dr2, dv);
    // критический успех уклонения от очереди снимает все попадания (Basic Set, с. 375)
    const dcrit = crit3(dr2, dv);
    if (dcrit && dk === 'dodge' && hits > 1) {
      L.push(
        `Защита цели (${DN[dk]}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — критический успех, сняты все попадания (${hits}).`
      );
      hits = 0;
      return { hits, dodged: true, dk };
    }
    // взрывная атака, от которой защитились, падает рядом: разброс по запасу успеха защиты (Basic Set, с. 414)
    if (dodged && a.ex && hits <= 1) s.exScat = Math.max(0, dv - dr2);
    // от очереди успешная защита снимает одно попадание и еще по одному за каждую единицу запаса успеха (Basic Set, с. 375)
    if (dodged && hits > 1) {
      // запас успеха снимает лишние попадания только у уклонения; парирование и блок — одно (с. 375)
      const off = Math.min(hits, 1 + (dk === 'dodge' ? Math.max(0, dv - dr2) : 0));
      hits -= off;
      dodged = hits <= 0;
      L.push(
        `Защита цели (${DN[dk]}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — сняла попаданий: ${off}, осталось ${hits}.`
      );
    } else
      L.push(
        HTM`Защита цели (${DN[dk]}${gch && def.db && !F.gun ? ', с бонусом щита +' + def.db : ''}${aod ? ', тотальная защита +2' : ''}): 3d6 = ${dr2} против ${dv} — ${dodged ? 'защитилась' : 'не защитилась'}\
          .`
      );
  } else if (!crit && dk !== 'none' && (t.tdef || 'auto') !== 'auto')
    L.push(
      `У цели нет такой защиты (${DN[dk]})${
        F.gun && dk === 'block'
          ? ': пулю и луч не блокируют'
          : F.sp && F.sp.dodgeOnly && dk !== 'dodge'
            ? ': от этого заклинания только уклонение'
            : ''
      }.`
    );
  return { hits, dodged, dk };
}

// урон по цели: травма с учетом СП, части тела, школы урона АвПП; вернуть удары и самую тяжелую часть
export function gurpsInjure(c, R, hits) {
  const { t, r, g, ch, a, gch, GE, def, L, s } = c;
  const { covM, covDR, covMap, pelM, am } = R;
  // боевое заклинание (как «Нанести» из чата, dmg-apply.js): броня не защищает (arm 'none') или защищает только природная СП
  // (arm 'nat'); касание, где место удара не важно (Shocking Touch, M26), — в торс
  // свойства цели — общая сборка с «Нанести» из чата (GURPS4.injOpts): у персонажа — с листа, у статиста — из полей
  const F = gurpsFlags(c),
    sp = F.sp,
    O = GURPS4.injOpts(g, gch ? gch.data : null, R.loc, a.type, sp, { E: GE || {}, hp: gch ? def.hpMax : undefined }),
    loc = O.loc,
    drSp = O.dr;
  // мощная тотальная атака: +2 к урону или +1 за кубик, если так больше (только ближний бой)
  const dice = Number((a.dmg.match(/^(\d+)d/) || [])[1]) || 1,
    strong = am === 'aoa_strong' && !a.ranged ? Math.max(2, dice) : 0,
    // у персонажа СП берется с листа: доспехи на выбранной части тела против этого типа урона
    drv = drSp + covDR,
    // на половинной дистанции и дальше урон вдвое меньше (с. 378)
    half = !!(a.ranged && a.halfD && r.yd >= a.halfD),
    parts = [];
  // чужая цель у игрока по сети: СП ему не присылают, ее знает только ведущий
  const noDr = !!TS.netp && !gch && g.dr === undefined,
    drTxt = v => (noDr ? 'без учета СП цели' : `СП ${v}`);
  let any = null;
  // школа урона АвПП: сопротивление и слабость цели
  const SC = G$.AvSchools ? G$.AvSchools.forHit(t, g, ch, gch, a) : null;
  for (let k = 0; k < hits; k++) {
    const w = GURPS4.injury({
      ...(SC ? { sres: SC.res, svuln: SC.x, simm: SC.immune, sname: SC.sname } : {}),
      ...O,
      dmg: Math.max(0, Math.max(a.type === 'cr' ? 0 : 1, xr(a.dmg)) * (a.mul || 1) + strong + (a.kdie || 0) * dice) * pelM,
      dr: drv * pelM,
      div: a.div,
      half,
      area: F.area,
    });
    s.dmg += w.inj;
    parts.push(w);
    any = any || w;
    if (hits === 1)
      L.push(
        HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)}${a.div && a.div !== 1 ? ` (${a.div})` : ''} = ${w.basic}; ${GURPS4.LOC[w.loc || loc][0].toLowerCase()}; ${drTxt(w.dr)}; \
          ${
            w.blunt ? 'не пробило, тупая травма' : `пробило ${w.pen}; ×${w.m}`
          } — травма ${w.inj}${w.crip ? ' (конечность искалечена)' : ''}.`
      );
  }
  if (hits > 1)
    L.push(
      HTM`Урон ${a.dmg.replace('d6', 'd')} ${dmgRu(a.type)} × ${hits}; ${GURPS4.LOC[parts[0].loc || loc][0].toLowerCase()}; ${drTxt(parts[0].dr)}; травмы ${parts.map(w => w.inj).join(' + ')} \
        = ${s.dmg}.`
    );
  const notes = [...new Set(parts.flatMap(w => w.note))];
  if (covM)
    notes.push(
      covDR
        ? `укрытие: −2 к попаданию, СП укрытия ${covDR}`
        : `укрытие: −2 к попаданию${covMap && covMap.k ? ' (по карте: ' + covMap.why + ')' : ''}`
    );
  if (sp && sp.arm === 'none') notes.push('броня не защищает');
  else if (sp && sp.arm === 'nat') notes.push(gch ? 'защищает только природная СП' : 'СП статиста считается природной');
  // молния (M26): металлическая броня — СП 1; металл по листу надежно не узнать — поправить вручную
  if (sp && sp.stun && sp.arm !== 'none' && drSp > 1) notes.push('молния: если броня металлическая, ее СП 1 — поправь урон вручную');
  if (notes.length) L.push('Учтено: ' + notes.join('; ') + '.');
  // последствия: тяжелая рана — самая большая травма одним попаданием больше половины ЕЖ; молния — бросок ЗД от оглушения (attack-hurt.js)
  const worst = parts.reduce((b, w) => (w.inj > b.inj ? w : b), parts[0]);
  s.gInj = sp && sp.stun ? { ...worst, stun: true } : worst;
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
        rk = roll3d6(),
        okK = ok3(rk, tgK),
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
        // ЕЖ и СП торса цели — общая сборка (GURPS4.injOpts)
        const KO = GURPS4.injOpts(g, gch ? gch.data : null, 'torso', 'cr', null, { E: GE || {}, hp: gch ? def.hpMax : undefined }),
          hpv = KO.hp,
          cd = collisionDice(hpv || 10, yds);
        if (cd) {
          const cw = GURPS4.injury({
            dmg: Math.max(0, xr(cd.replace('d', 'd6'))),
            type: 'cr',
            dr: KO.dr,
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
