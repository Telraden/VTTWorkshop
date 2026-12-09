// Атака D&D 5.5e и PF2e и атака FoM2 по цели на столе (вынесено из attack.js без изменения поведения).
// c — контекст атаки (токены, персонажи, оружие, журнал L, общее состояние s), h — помощники стола.
import { G$ } from './reg.js';
import { TS } from './table-state.js';
import { HTM, sfxShare, sign } from './util.js';
import { Conds } from './conds.js';
import { LightFx } from './light-fx.js';
import { D20COVER, d20, dF, fTxt, xr } from './combat.js';
import { dmgRu } from './attack-util.js';

// FoM2 (с. 29–30 и 99): атака 4dF + навык против защиты 4dF + навык; урон = сдвиги + рейтинг оружия
export function fateStrike(c) {
  const { t, g, ch, a, gch, bs, L, AN, note, s, h } = c;
  const { fateDef, fateSkills } = h;
  // FoM2, с. 29–30 и 99: атака 4dF + навык против защиты 4dF + навык; урон = сдвиги + рейтинг оружия; при ничьей урона нет
  const A = dF(),
    Dd = dF(),
    sum = x => x.reduce((n, v) => n + v, 0),
    dn = gch ? fateDef(t, gch) : '',
    dv = gch ? Object.fromEntries(fateSkills(gch) || [])[dn] || 0 : Number(g.fdef) || 0,
    at = sum(A) + a.hit + bs,
    df = sum(Dd) + dv,
    sh = at - df;
  s.track = t.tfk === 'ment' ? 'ment' : 'phys';
  L.push(`${AN}: 4dF ${fTxt(A)} ${sign(a.hit + bs)} = ${sign(at)}${note}.`);
  L.push(`Защита цели${dn ? ' (' + dn + ')' : ''}: 4dF ${fTxt(Dd)} ${sign(dv)} = ${sign(df)}.`);
  s.fRec = { at, df, rating: Number(a.rating) || 0, track: s.track, aId: ch.id, inv: 0, ginv: 0, armD: 0, armR: 0, base: L.slice(0, 2) };
  if (sh < 0) L.push(`Провал атаки (${sign(sh)}): вреда нет.`);
  else if (sh === 0)
    L.push(`Ничья: вместо урона — усиление или минимальный урон по рейтингу оружия (${a.rating}) малой ценой. Реши сам, урон не занесен.`);
  else {
    s.dmg = sh + a.rating;
    L.push(
      HTM`${sh >= 3 ? 'Стильный успех' : 'Успех'}: сдвигов ${sh} + рейтинг оружия ${a.rating} = урон ${s.dmg}${sh >= 3 ? ' (можно уменьшить на 1 и взять усиление)' : ''}\
        .`
    );
    L.push('Аспекты и броня — кнопками под записью: приложение пересчитает итог.');
  }
}

// D&D 5.5e и PF2e: бросок d20 против КД, укрытие и фланг, преимущество и помеха, урон и стойкость цели; вернуть { refused } при запрете атаки
export function d20Strike(c) {
  const { t, i, g, ch, a, gch, def, bs, L, AN, note, nm, E, S, s, h } = c;
  const { T, tc, cellsD, mapCover, mapFlank } = h;
  const CK = a.kind === 'pf2' ? 'pf2e' : 'dnd',
    MC = t.tcov ? null : mapCover(t, g, CK),
    covK = t.tcov || (MC && MC.k) || 'none';
  if (covK === 'total') return { refused: `${nm}: за полным укрытием — атаковать нельзя (или выбери укрытие вручную)` };
  // PF2e, бой по ходам (turn-act.js): удар в свой ход — одно действие, удар с отметкой «Реакция» — реакция раунда
  const TA = a.kind === 'pf2' ? G$.TurnAct : null,
    C0 = TS.sc && TS.sc.combat,
    A0 = TA ? TA.ta(t) : {};
  if (TA && t.tnomap && A0.react === false) return { refused: `${nm}: реакция в этом раунде уже потрачена` };
  if (TA && !t.tnomap && C0 && C0.on && C0.active === t.id && A0.acts !== undefined && A0.acts < 1)
    return { refused: `${nm}: действий в этом ходу не осталось (было ${A0.actMax}${A0.actWhy ? ': ' + A0.actWhy : ''})` };
  if (TA && t.tnomap) TA.useReact(t);
  else if (TA && C0 && C0.on && C0.active === t.id) TA.spend(t, 1);
  const cov = (D20COVER[CK].list.find(x => x[0] === covK) || [])[2] || 0,
    flBy = a.kind === 'pf2' && !a.ranged && !t.tflank ? mapFlank(t, g, !!a.reach) : null,
    // фланг дает цели «застигнут врасплох»; если это состояние уже стоит (оно в КД персонажа), второй раз не вычитается
    flank =
      a.kind === 'pf2' && !a.ranged && (t.tflank === true || t.tflank === 'yes' || flBy) && !Conds.has(gch ? gch.data : g, 'off-guard')
        ? 2
        : 0,
    ac = (gch && def.ac != null ? def.ac : Number(g.ac) || 10) + cov - flank;
  // D&D: преимущество и помеха от состояний атакующего и цели (SRD 5.2, Conditions); есть и то и другое — обычный бросок.
  // Вплотную (в пределах 1 клетки) по парализованному или бессознательному попадание — критическое
  let advNote = '',
    autoCrit = false,
    dmod = 0,
    roll = d20();
  if (a.kind === 'd20') {
    const ah = ch.data,
      th = gch ? gch.data : g,
      near = cellsD(tc(g)[0] - tc(t)[0], tc(g)[1] - tc(t)[1]) <= 1.01,
      sg = new Set(),
      why = [];
    const A = Conds.dnd(ah, 'atk');
    if (A.adv) (sg.add(A.adv), why.push(...(A.why || [])));
    // поправка к d20 от состояний атакующего (истощение) — как у броска из листа
    dmod = Number(A.mod) || 0;
    const on = id => Conds.has(th, id);
    for (const id of ['blinded', 'paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious'])
      if (on(id)) (sg.add(1), why.push('цель: ' + id));
    // SRD 5.2.1, Prone: атакующий в 5 футах — преимущество (и дальнобойной атакой), дальше — помеха
    if (on('prone')) (sg.add(near ? 1 : -1), why.push('цель лежит'));
    if (on('invisible')) (sg.add(-1), why.push('цель невидима'));
    // темнота: атакующий цель не видит (SRD 5.2.1, Blinded / Heavily Obscured) — помеха
    const lkD = LightFx.dnd(T.lookAt(t, g));
    if (lkD.dis) (sg.add(-1), why.push(lkD.why));
    const adv = sg.has(1) && sg.has(-1) ? 0 : sg.has(1) ? 1 : sg.has(-1) ? -1 : 0;
    if (adv) {
      const r2 = d20();
      advNote = ` (${adv > 0 ? 'преимущество' : 'помеха'}: ${roll} и ${r2})`;
      roll = adv > 0 ? Math.max(roll, r2) : Math.min(roll, r2);
    }
    autoCrit = near && (on('paralyzed') || on('unconscious'));
  }
  // PF2e: множественный штраф атаки (Player Core, с. 415): второй удар за ход −5 (ловкое −4), третий и далее −10 (−8); счет — t.mod.turn.atk
  const nAtk = a.kind === 'pf2' && G$.TurnAct ? Number(G$.TurnAct.ta(t).atk) || 0 : 0,
    mapPen = a.kind === 'pf2' && Array.isArray(a.map) && a.map.length ? a.map[Math.min(nAtk, a.map.length - 1)] : 0;
  if (a.kind === 'pf2' && G$.TurnAct && !t.tnomap) G$.TurnAct.count(t, 'atk');
  // PF2e: цель в слабом свете («Concealed», КС 5) или в темноте («Hidden», КС 11) — сначала плоская проверка d20, иначе атака не удается
  const lkP = a.kind === 'pf2' ? LightFx.pf2(T.lookAt(t, g)) : { flat: 0 },
    flatRoll = lkP.flat ? d20() : 0,
    flatMiss = !!lkP.flat && flatRoll < lkP.flat;
  if (lkP.flat)
    L.push(`${lkP.why}: d20 = ${flatRoll} — ${flatMiss ? 'атака не удалась (цель не затронута)' : 'цель затронута, атака идет дальше'}.`);
  const tot = roll + a.hit + bs + dmod + (t.tnomap ? 0 : mapPen);
  let deg = tot >= ac ? 2 : 1;
  if (a.kind === 'pf2') {
    deg = tot >= ac + 10 ? 3 : tot >= ac ? 2 : tot <= ac - 10 ? 0 : 1;
    if (roll === 20) deg = Math.min(3, deg + 1);
    if (roll === 1) deg = Math.max(0, deg - 1);
  } else {
    // попадание с броска d20 не ниже critAt — критическое (у Чемпиона 19–20 или 18–20), иначе только 20
    if (roll >= (Number(a.critAt) || 20) && deg === 2) deg = 3;
    if (roll === 20) deg = 3;
    if (roll === 1) deg = 0;
    if (autoCrit && deg === 2) deg = 3;
  }
  if (flatMiss) deg = Math.min(deg, 1);
  if (deg === 0) setTimeout(() => sfxShare('fail.mp3', 0.5, 'failSnd'), 450);
  L.push(
    HTM`${AN}: d20 = ${roll}${advNote} ${sign(a.hit + bs)}${dmod ? ` (состояния ${sign(dmod)})` : ''}${mapPen && !t.tnomap ? ` (множественный штраф ${sign(mapPen)}: удар ${nAtk + 1} за ход)` : ''} = ${tot} против КД ${ac}${
      cov ? ` (укрытие +${cov}${MC && MC.why ? ': ' + MC.why : ''})` : ''
    }${flank ? ` (фланг −2${flBy ? ' с «' + flBy + '»' : ''})` : ''}${note} \
      — ${['критический промах', 'промах', 'попадание', 'критическое попадание'][deg]}.`
  );
  if (deg >= 2) {
    const base = Math.max(0, xr(a.dmg));
    // PF2: готовая формула урона крита от движка (поле crit у удара, например «(1d6)*2+1d8»), иначе — удвоение
    const pfStrike = a.kind === 'pf2' && E.strikes ? (E.strikes(S, ch.data) || [])[i] : null,
      critF = (pfStrike && pfStrike.crit) || a.crit || '';
    if (deg === 3) {
      s.pfCrit = a.kind === 'pf2';
      s.dndCrit = a.kind === 'd20';
      if (a.kind === 'pf2') s.dmg = critF ? Math.max(0, xr(critF)) : base * 2;
      else {
        const dice = (a.dmg.match(/\d*d\d+/g) || []).join('+');
        s.dmg = base + (dice ? Math.max(0, xr(dice)) : 0);
      }
    } else s.dmg = base;
    s.dmg = Math.max(deg >= 2 ? 1 : 0, s.dmg);
    // стойкость цели: D&D — сопротивление ½ (вниз), уязвимость ×2, иммунитет 0; PF2 — + слабость, − сопротивление
    const raw0 = s.dmg;
    let resNote = '';
    if (a.kind === 'pf2') {
      const wk = Number(g.pfweak) || 0,
        rs = Number(g.pfres) || 0;
      if (wk || rs) {
        s.dmg = Math.max(0, s.dmg + wk - rs);
        resNote = ` (${wk ? 'слабость +' + wk : ''}${wk && rs ? ', ' : ''}${rs ? 'сопротивление −' + rs : ''}: ${raw0} → ${s.dmg})`;
      }
    } else if (g.dmul && a.kind === 'd20') {
      s.dmg = g.dmul === 'half' ? Math.floor(s.dmg / 2) : g.dmul === 'double' ? s.dmg * 2 : g.dmul === 'immune' ? 0 : s.dmg;
      resNote = ` (${{ half: 'сопротивление', double: 'уязвимость', immune: 'иммунитет' }[g.dmul]}: ${raw0} → ${s.dmg})`;
    }
    L.push(
      `Урон ${deg === 3 && a.kind === 'pf2' && critF ? critF : a.dmg}${deg === 3 ? (a.kind === 'pf2' ? (critF ? '' : ' ×2') : ' + кости еще раз') : ''} ${dmgRu(a.type)} = ${raw0}${resNote}.`
    );
  }
  return null;
}
