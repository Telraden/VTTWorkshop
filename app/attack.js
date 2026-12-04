import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, Basket, esc, sign, toast } from './util.js';
import { Pop } from './table-pop.js';
import { FOM2 } from './engine-fom2.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { gurpsStrike } from './attack-gurps.js';
import { fateStrike, d20Strike } from './attack-d20.js';
import { blastStrike } from './attack-blast.js';
import { applyHurt } from './attack-hurt.js';
import { makeAmmo } from './attack-ammo.js';
import { makeTarget } from './attack-target.js';
import { makeTargetBox } from './attack-tbox.js';
import { dmgRu, hhmm, recId } from './attack-util.js';
import { MAN, NO_ATK, d6, xr } from './combat.js';
// Атака по цели на столе: поправки на цель, боезапас у стола, расчет попадания, защиты и урона по системам, отмена, пересчет FoM2.
// Вынесено из table.js. T — доступ к состоянию и функциям стола (сцена, персонажи, перерисовка, сохранение).
const USE_RU = { swung: 'замах', swing: 'замах', thrust: 'укол', thrown: 'бросок', shooting: 'выстрел', shot: 'выстрел' };
function makeAttack(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const blockers = (...a) => T.blockers(...a),
    moveBlockers = (...a) => T.moveBlockers(...a),
    eyes = (...a) => T.eyes(...a),
    cast = (...a) => T.cast(...a),
    cell = (...a) => T.cell(...a),
    cellsD = (...a) => T.cellsD(...a),
    draw = (...a) => T.draw(...a),
    panel = (...a) => T.panel(...a),
    push = (...a) => T.push(...a),
    save = (...a) => T.save(...a),
    tc = (...a) => T.tc(...a);
  // постоянные объекты стола
  const { chars } = TS;
  // цель и окружение: дальность, размер и поза, укрытие и фланг по карте (attack-target.js)
  const { gurpsTok, rangeMod, targetCalc, smPost, mapCover, mapFlank } = makeTarget({ tc, cell, cast, cellsD, blockers, eyes });
  // помощники стола для вынесенных модулей атаки
  const stolHelpers = {
    T,
    tc,
    cell,
    cast,
    cellsD,
    moveBlockers,
    mapCover,
    mapFlank,
    save: (...a) => save(...a),
    panel: (...a) => panel(...a),
    draw: (...a) => draw(...a),
    smPost: g => smPost(g),
    rangeMod: yd => rangeMod(yd),
    fateDef: (...a) => fateDef(...a),
    fateSkills: (...a) => fateSkills(...a),
  };
  const engOf = t => {
    const ch = t.charId && chars[t.charId],
      S = ch && G$.Sys.now(ch.system, () => panel());
    return S ? G$.Sys.eng(S) : null;
  };
  // русское название атаки для стола; английское остается в подсказке. GURPS — словарь системы (names.json),
  // D&D и PF2e — пока как в данных (движки не отдают перевод оружия)
  function atkName(a, S) {
    if (a.kind === 'gurps' && S && GURPS4.ruName) {
      const base = GURPS4.ruName(S, 'e', a.item || a.name) || GURPS4.ruName(S, 's', a.item || a.name),
        use = (String(a.name).match(/\(([^)]*)\)\s*$/) || [])[1] || '',
        useRu = USE_RU[use.toLowerCase()] || use;
      if (base) return { ru: base + (useRu ? ` (${useRu})` : ''), en: a.name };
      if (use && useRu !== use) return { ru: (a.item || a.name) + ` (${useRu})`, en: a.name };
    }
    return { ru: a.name, en: '' };
  }
  // остаток хода токена в бою: движение, парирования, блок, отступление (GURPS), удары и множественный штраф (PF2e)
  function turnLine(t, ch) {
    const C = TS.sc.combat;
    if (!C || !C.on || !G$.TurnAct || !ch) return '';
    const A = G$.TurnAct.ta(t),
      L = T.moveLimit ? T.moveLimit(t) : null,
      u = String(TS.sc.grid.unitName || ''),
      P = [];
    if (L) {
      const done = Number(A.moved) || 0,
        rest = Math.round((L.lim - done) * 10) / 10;
      P.push(`движение ${done} из ${L.lim} ${u}${rest >= 0 ? `, осталось ${rest}` : `, превышено на ${-rest}`} (${L.why})`);
    }
    if (ch.system === 'gurps4' || ch.system === 'avpp') {
      if (A.parry) P.push(`парирований ${A.parry} (следующее ${G$.TurnAct.parryPen(t, ch)})`);
      if (A.block) P.push('блок использован');
      if (A.retreat) P.push('отступление использовано');
    } else if (ch.system === 'pf2e') {
      const n = Number(A.atk) || 0;
      P.push(`ударов ${n}${n ? '' : ' (первый без штрафа)'}`);
    }
    return P.length
      ? `<p class="small tb-turnrem" title="Учет хода: сбрасывается в начале хода токена"><b>Ход:</b> ${esc(P.join('; '))}.</p>`
      : '';
  }
  const { ammoLines, reloadDone, fastDraw, swapMag } = makeAmmo({ gurpsTok, panel, save, draw });
  const { targetBox, markedTargets } = makeTargetBox({
    gurpsTok,
    targetCalc,
    mapCover,
    mapFlank,
    ammoLines,
    T,
    turnLine: (...a) => turnLine(...a),
    atkName: (...a) => atkName(...a),
    fateDef: (...a) => fateDef(...a),
    fateSkills: (...a) => fateSkills(...a),
  });
  // компактное окно атаки у токена (table-menus.js): цель, расстояние и кнопки атак; все поля цели — под «Подробнее»
  function attackPop(t) {
    const ch = chars[t.charId],
      S = ch && G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.strikeList) return '<p class="small muted">У этой системы нет атак по цели: бросай с листа персонажа.</p>';
    const r = targetCalc(t),
      others = TS.sc.tokens.filter(q => q !== t && !q.party),
      marked = markedTargets(t);
    let L = [];
    try {
      L = E.strikeList(S, ch.data, ch);
    } catch (e) {
      /* сбой не мешает работе: список атак остается пустым */
    }
    return HTM`<div class="tb-apop"><label class="f" title="Быстрее: наведи мышь на токен и нажми T (Shift+T — еще одна цель)">Цель<select data-ttgt="1"><option value="">— выбери цель —</option>${others
      .map(q => `<option value="${q.id}"${t.tgt === q.id ? ' selected' : ''}>${esc(q.name || 'Токен')}</option>`)
      .join('')}</select></label>${
      marked.length > 1
        ? `<p class="small tb-tgts">Цели: <b>${marked.map(q => esc(q.name || 'Токен')).join(', ')}</b>. Атака пойдет по каждой.</p>`
        : ''
    }${
      r
        ? HTM`<p class="small muted">До цели ${r.dist} ${esc(TS.sc.grid.unitName || '')}${gurpsTok(t) ? `: дальность ${sign(r.range)}${r.sm ? `, размер цели ${sign(r.sm)}` : ''}` : ''}.</p>\
          <div class="tb-atk">${
            L.map((a, i) => {
              const N = atkName(a, S);
              return `<button type="button" class="btn sm" data-tatk="${i}" title="${esc(N.en ? N.en + ': ' : '')}${esc(a.dmg)} ${esc(dmgRu(a.type))}">${esc(N.ru)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}</b></button>`;
            }).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>'
          }</div>${
            // стрельба очередью: число выстрелов прямо в окне атаки (до скорострельности оружия)
            L.some(a => a.kind === 'gurps' && a.ranged && a.rof > 1)
              ? `<label class="f sm tb-shots" title="Очередь: бонус к попаданию, попадания по запасу успеха и отдаче (Basic Set, с. 373)">Выстрелов (до ${Math.max(...L.filter(a => a.ranged).map(a => a.rof || 1))})<input type="number" min="1" data-ttshots="1" value="${Number(t.tshots) || 1}"></label>`
              : ''
          }`
        : '<p class="small muted">Выбери цель в списке или нажми T над ее токеном — появятся кнопки атак.</p>'
    }${Pop.more(targetBox(t))}</div>`;
  }
  // атака по цели: попадание → защита → урон → броня → занесение, с отменой (журнал атак хранится в сцене)
  // Fate: навыки цели для защиты (по убыванию) и выбранный навык; пока не выбран — Атлетика
  const fateSkills = gch => {
      const GS = G$.Sys.now(gch.system),
        GE = GS && G$.Sys.eng(GS);
      return GE && GE.fate && GE.skills ? Object.entries(GE.skills(GS, gch.data)).sort((a, b) => b[1] - a[1]) : null;
    },
    fateDef = (t, gch) => {
      const L = fateSkills(gch) || [];
      return L.some(x => x[0] === t.tfd) ? t.tfd : (L.find(x => x[0] === 'Атлетика') || L[0] || [''])[0];
    };
  const Sys2 = c => G$.Sys.get(c.system);
  async function attack(t, i, opt = {}) {
    const r = targetCalc(t);
    if (!r) return;
    const g = r.g,
      ch = chars[t.charId],
      S = G$.Sys.now(ch.system),
      E = G$.Sys.eng(S),
      a = E.strikeList(S, ch.data, ch)[i];
    if (!a) return;
    // атака заклинанием или врожденной атакой (не оружием из снаряжения): снаряд, луч или струя к цели
    if (G$.SpellFx && r.g) {
      const nm = String(a.item || a.name || ''),
        isEq = (ch.data.equip || []).some(e => e.name === nm || e.ru === nm),
        sp = (ch.data.spells || []).find(x => x.name === nm || x.ru === nm),
        sc = t.tschool || (G$.AvSchools ? G$.AvSchools.schoolOfText((sp || {}).local_notes || (sp || {}).notes || '') : ''),
        fx = isEq
          ? null
          : G$.SpellFx.spellFx(sp || { name: a.name, item: a.item }, { school: sc, type: a.type, force: !!sp || !!a.natural });
      if (fx && !(a.natural && !sp && !/burn|cor|tox/.test(a.type || '') && !G$.SpellFx.spellFx({ name: a.name })))
        G$.SpellFx.play(fx, t, r.g);
    }
    const gch = g.charId && chars[g.charId],
      GS = gch && (await G$.Sys.get(gch.system)),
      GE = GS && G$.Sys.eng(GS),
      def = gch && GE && GE.defOf ? GE.defOf(GS, gch.data) : {},
      bk = Basket.take(),
      fxA = Basket.fx([a.ranged ? 'ratk' : 'atk']),
      bs = bk.reduce((n, x) => n + x.v, 0) + fxA.sum,
      L = [],
      nm = g.name || 'цель',
      AN = atkName(a, S).ru;
    // состояние цели до атаки: отмена и Ctrl+Z возвращают его, если атака что-то поменяла
    const snapG = () =>
        gch ? JSON.stringify(gch.data) : JSON.stringify({ hp: g.hp ? g.hp.v : null, conds: g.conds || [], x: g.x, y: g.y, farm: g.farm }),
      g0 = snapG(),
      hp0 = g.hp ? g.hp.v : undefined,
      conds0 = JSON.stringify(g.conds || []);
    // атака не состоялась — модификаторы возвращаются в корзину
    const refuse = m => {
      // выстрелы уже потрачены (отказ после расхода, например цель за полным укрытием) — вернуть их
      if (ammoUsed) {
        if (ammoUsed.reloadTok && t.reload && t.reload.auto) delete t.reload;
        ammoBack(ammoUsed, 1);
        ammoUsed = null;
      }
      Basket.items = [...bk, ...Basket.items];
      Basket.paint();
      return toast(m, 'bad');
    };
    let exScat = null,
      fRec = null,
      ammoUsed = null,
      gInj = null,
      kbMove = null,
      kbFall = false,
      exBasic = 0,
      // критическое попадание PF2: «при смерти» от крита растет сильнее (передается в PF2.hurt)
      pfCrit = false,
      dndCrit = false;
    let dmg = 0,
      note = bk.length || fxA.list.length ? ` (модификаторы и эффекты ${sign(bs)})` : '';
    // боезапас (все системы): оружие с магазином тратит выстрелы; пусто — атаки нет
    // оглушенный может только «Ничего не делать» (Basic Set, с. 420)
    const manWarn =
      a.kind === 'gurps' && NO_ATK.includes(t.man || '') && !opt.second ? `Внимание: маневр «${MAN[t.man][0]}» не предполагает атаки.` : '';
    if (a.kind === 'gurps' && (Conds.has(ch.data, 'stun') || Conds.has(ch.data, 'mstun')))
      return refuse(`${ch.name}: оглушен — только «Ничего не делать». Сними состояние броском на листе`);
    // D&D и PF2: в этих состояниях действовать нельзя (недееспособен, парализован, окаменел, оглушен, без сознания)
    if (a.kind !== 'gurps' && !opt.second) {
      const bad = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].find(id => Conds.has(ch.data, id));
      if (bad)
        return refuse(
          `${ch.name}: «${Conds.def(Conds.eng(ch.system), bad).name}» — действовать нельзя. Сними состояние, когда оно пройдет`
        );
    }
    // очередь не длиннее скорострельности оружия
    const shots = Math.max(1, Math.min(Number(t.tshots) || 1, a.kind === 'gurps' && a.ranged ? a.rof || 1 : 999)),
      wItem = (ch.data.equip || []).find(x => x.name === (a.item || a.name)) || null;
    let ammoLine = '';
    const atkSfx = () => Ammo.attackSfx(wItem || { name: a.item || a.name, en: a.name }, shots, !!a.ex);
    if (wItem && t.reload && t.reload.wid === Ammo.id(wItem)) return refuse(`${AN}: идет перезарядка, осталось ходов: ${t.reload.left}`);
    // тип боеприпасов заряженного магазина меняет тип урона и делитель брони (Basic Set, с. 277, 279–280)
    const kf = a.kind === 'gurps' && wItem ? Ammo.kindFx(a, Ammo.loaded(ch.data.equip, wItem), Ammo.caliber(wItem.name)) : null;
    if (kf) {
      a.type = kf.type;
      a.div = kf.div;
      a.kdie = kf.perDie;
      if (a.halfD) a.halfD = Math.round(a.halfD * kf.rangeMul);
      if (a.maxR) a.maxR = Math.round(a.maxR * kf.rangeMul);
    }
    // дальше предельной дальности оружие не достает (Basic Set, с. 269)
    if (a.kind === 'gurps' && a.ranged && a.maxR && r.yd > a.maxR)
      return refuse(`${AN}: до цели ${r.yd} ярд., предельная дальность ${a.maxR}`);
    if (wItem && Ammo.tracked(ch.data.equip, wItem) && !opt.noAmmo) {
      const sp = Ammo.spend(ch.data.equip, wItem, shots);
      if (!sp.ok) return refuse(`${AN}: ${sp.why}. Смени магазин кнопкой над списком атак`);
      ammoLine = `Выстрелов: ${shots}, в магазине осталось ${sp.left}.`;
      ammoUsed = { charId: ch.id, mag: Ammo.id(sp.mag), n: shots };
      // оружие на один выстрел (лук «1(2)», арбалет): следующий снаряд готовится указанное число ходов
      const R1 = a.kind === 'gurps' && TS.sc.combat.on && Ammo.cap(wItem) === 1 ? Ammo.reload(wItem).n : 0;
      if (R1 > 0 && sp.left > 0) {
        const fd = fastDraw(ch, wItem),
          n1 = R1 - (fd && fd.ok ? 1 : 0);
        if (n1 > 0) {
          t.reload = { wid: Ammo.id(wItem), mag: Ammo.id(sp.mag), left: n1, auto: true };
          ammoUsed.reloadTok = t.id;
        }
        ammoLine += ` Следующий выстрел готовится ходов: ${n1}.${fd ? ' ' + fd.text + '.' : ''}`;
      }
      await api.charSave(ch);
    } else if (wItem && a.ranged && !opt.noAmmo) {
      // лук, арбалет, праща без «магазина»: тратятся подходящие снаряды из снаряжения (стрелы, болты, пули), по штуке на выстрел
      const sp = Ammo.spendLoose(ch.data.equip, wItem, shots);
      if (sp && !sp.ok) return refuse(`${AN}: ${sp.why}`);
      if (sp) {
        ammoLine = `Потрачено: ${sp.item.name} × ${shots}, осталось ${sp.left}.`;
        ammoUsed = { charId: ch.id, loose: Ammo.id(sp.item), n: shots };
        await api.charSave(ch);
      }
    }
    if (kf) ammoLine += `${ammoLine ? ' ' : ''}Боеприпасы: ${kf.note}.`;
    // атака состоялась (патроны потрачены): выстрел или взмах; повторный удар той же атаки не звучит
    if (!opt.second && !opt.noSfx) atkSfx();
    let track = '';
    // финт (Basic Set, с. 365): быстрое состязание боевых навыков; запас победы снижает защиту цели при следующей атаке
    if (a.kind === 'gurps' && !a.ranged && (t.man === 'feint' || t.man === 'aoa_feint') && !opt.second) {
      const foeL =
          gch && GE && GE.strikeList
            ? GE.strikeList(GS, gch.data, gch)
                .filter(x => !x.ranged)
                .map(x => x.hit)
            : [],
        foe = gch ? Math.max(GE.calc ? GE.calc(gch.data).dx : 10, ...foeL) : Number(g.fskill) || 10,
        r1 = d6() + d6() + d6(),
        r2 = d6() + d6() + d6(),
        m1 = a.hit + bs - r1,
        m2 = foe - r2,
        n = m1 < 0 ? 0 : m2 < 0 ? m1 : Math.max(0, m1 - m2);
      L.push(
        `Финт (${AN}): 3d6 = ${r1} против ${a.hit + bs}; цель: 3d6 = ${r2} против ${foe} — ${
          n ? `удался, защита цели −${n} при следующей атаке` : 'не удался'
        }.`
      );
      if (n) g.feint = { by: t.id, n };
      if (t.man === 'feint') {
        TS.sc.atkLog = [
          { id: recId(), t: hhmm(), who: t.name || ch.name, tgt: nm, lines: L, tok: g.id, dmg: 0 },
          ...(TS.sc.atkLog || []),
        ].slice(0, 12);
        save();
        panel();
        draw();
        return toast(L[0]);
      }
    }
    if (a.kind === 'fate') {
      const s = { dmg, track, fRec };
      fateStrike({ t, g, ch, a, gch, bs, L, AN, note, s, h: stolHelpers });
      ({ dmg, track, fRec } = s);
    } else if (a.kind === 'gurps') {
      const s = { dmg, track, exScat, gInj, kbMove, kbFall, exBasic };
      gurpsStrike({ t, i, opt, r, g, ch, a, gch, GE, def, bs, L, AN, note, shots, s, h: stolHelpers });
      ({ dmg, track, exScat, gInj, kbMove, kbFall, exBasic } = s);
    } else {
      const s = { dmg, pfCrit, dndCrit };
      const res = d20Strike({ t, i, g, ch, a, gch, def, bs, L, AN, note, nm, E, S, s, h: stolHelpers });
      if (res && res.refused) return refuse(res.refused);
      ({ dmg, pfCrit, dndCrit } = s);
    }
    if (ammoLine) L.splice(1, 0, ammoLine);
    if (manWarn) L.unshift(manWarn);
    // занесение урона и запись для отмены
    const rec = {
      id: recId(),
      t: hhmm(),
      who: t.name || ch.name,
      tgt: nm,
      lines: L,
      tok: g.id,
      dmg,
      ammo: ammoUsed,
      pos: kbMove,
    };
    // FoM2: исходное состояние цели запоминается всегда — итог можно пересчитать после призыва аспектов и брони
    if (fRec) {
      rec.f = fRec;
      if (gch) rec.before = JSON.stringify(gch.data);
      else {
        if (g.hp && g.hp.max) rec.hpBefore = g.hp.v;
        fRec.farm0 = Number(g.farm) || 0;
      }
    }
    if (dmg > 0) await applyHurt({ t, g, a, gch, GE, GS, L, nm, h: stolHelpers }, { dmg, track, pfCrit, dndCrit, gInj, kbFall }, rec);
    // что атака поменяла у цели: только такие записи отменяются (промах без последствий отмену не держит)
    rec.fx = snapG() !== g0;
    if (gch) {
      rec.before = g0;
      rec.cid = gch.id;
      if (rec.fx) rec.after = JSON.stringify(gch.data);
    } else {
      if (hp0 !== undefined) rec.hpBefore = hp0;
      rec.condsBefore = conds0;
    }
    // бросок для общего журнала и окна игроков (chat.js): скрытый токен бросает только ведущему
    try {
      document.dispatchEvent(
        new CustomEvent('vtt-roll', {
          detail: {
            title: `${rec.who} → ${nm}: ${AN}`,
            total: dmg,
            text: L[L.length - 1],
            vis: t.hidden ? 'gm' : 'open',
            who: rec.who,
            expr: a.dmg || '',
            t: Date.now(),
            src: 'table',
          },
        })
      );
    } catch (e) {
      /* без журнала бросков атака все равно идет */
    }
    // «Повержен автоматически» (настройка сцены): хиты на нуле — без сознания; после снимка, чтобы отмена вернула и это
    if (dmg > 0 && T.multi) {
      const dn = T.multi.autoDown();
      if (dn.length) {
        L.push('Повержен: ' + dn.join('; ') + '.');
        if (gch) rec.after = JSON.stringify(gch.data);
      }
    }
    TS.beam = { a: tc(t), b: tc(g), t: Date.now(), hit: dmg > 0 };
    TS.sc.atkLog = [rec, ...(TS.sc.atkLog || [])].slice(0, 12);
    save();
    panel();
    draw();
    toast(L[L.length - 1]);
    // взрыв: каждый токен рядом с целью получает базовый урон, деленный на (3 × расстояние в ярдах); активной защиты от него нет
    const scat = exScat != null && a.kind === 'gurps' && a.ex && !opt.second;
    if (scat) exBasic = Math.max(0, xr(a.dmg) * (a.mul || 1));
    if (exBasic > 0 && !opt.second) await blastStrike({ t, r, g, ch, a, h: stolHelpers }, { exBasic, exScat, scat, kbMove });
    // огонь на подавление: зона шириной 2 ярда — тот же бросок по каждому, кто стоит в ярде от цели (Basic Set, с. 409–410)
    if (a.kind === 'gurps' && a.ranged && t.man === 'aoa_supp' && !opt.second) {
      const [gx, gy] = tc(g),
        c = cell() / (Number(TS.sc.grid.unit) || 1),
        keep = t.tgt;
      for (const q of TS.sc.tokens.filter(x => x !== g && x !== t)) {
        const [qx, qy] = tc(q);
        if (Math.hypot(qx - gx, qy - gy) / c > 1.01) continue;
        t.tgt = q.id;
        await attack(t, i, { second: true, noAmmo: true });
      }
      t.tgt = keep;
      save();
      panel();
    }
    // двойная тотальная атака: вторая атака по той же цели сразу за первой
    if (a.kind === 'gurps' && t.man === 'aoa_double' && !a.ranged && !opt.second) await attack(t, i, { second: true });
    // быстрый удар (Basic Set, с. 370): вторая атака, обе с −6
    else if (a.kind === 'gurps' && t.trapid && !a.ranged && !opt.second && /^(attack|aoa_)/.test(t.man || 'attack'))
      await attack(t, i, { second: true });
  }
  // поменяла ли запись что-то у цели (старые записи без поля fx — по урону и отбрасыванию)
  const effOf = x => (x.fx !== undefined ? !!x.fx : x.dmg > 0 || !!x.pos);
  // что можно отменить у записи: последствия у цели, взрыв, потраченные выстрелы, пересчет FoM2
  const undoable = x => !x.undone && (effOf(x) || !!x.ammo || (x.ex || []).length > 0 || !!x.f);
  // возврат выстрелов и стрел; k = +1 вернуть, −1 потратить снова (повтор Ctrl+Y)
  async function ammoBack(am, k) {
    const c2 = am && chars[am.charId];
    if (!c2) return;
    const eq = c2.data.equip || [];
    if (am.mag) {
      const m = eq.find(x => Ammo.id(x) === am.mag);
      if (m && m.mag) m.mag.cur = Math.max(0, Math.min(m.mag.cap, m.mag.cur + k * am.n));
    }
    if (am.loose) {
      const it = eq.find(x => Ammo.id(x) === am.loose);
      if (it) it.qty = Math.max(0, (Number(it.qty) || 0) + k * am.n);
    }
    await api.charSave(c2);
  }
  async function undoAttack(id) {
    const log = TS.sc.atkLog || [],
      rec = log.find(x => x.id === id);
    if (!rec || rec.undone) return;
    // отмена возвращает снимок цели, поэтому сначала отменяются более поздние атаки, которые тоже ее поменяли;
    // промахи без последствий не мешают
    const hit = x => new Set([...(effOf(x) ? [x.tok] : []), ...(x.ex || []).map(u => u.tok || u.charId)]),
      mine = hit(rec),
      later = log.slice(0, log.indexOf(rec)).find(x => !x.undone && [...hit(x)].some(k => mine.has(k)));
    if (later) return toast(`Сначала отмени более позднюю атаку по этой цели (${later.t}, ${later.who})`, 'bad');
    const g = TS.sc.tokens.find(q => q.id === rec.tok);
    // отмена взрыва возвращает урон всем задетым
    for (const u of rec.ex || []) {
      if (u.charId && chars[u.charId]) {
        chars[u.charId].data = JSON.parse(u.before);
        await api.charSave(chars[u.charId]);
      } else {
        const q = TS.sc.tokens.find(x => x.id === u.tok);
        if (q && q.hp && u.hp !== undefined) q.hp.v = u.hp;
        if (q && u.x !== undefined) {
          q.x = u.x;
          q.y = u.y;
        }
        if (q && u.conds !== undefined) q.conds = JSON.parse(u.conds);
      }
    }
    const eff = effOf(rec);
    // отмена возвращает цель на место после отбрасывания
    if (eff && rec.pos && g) {
      g.x = rec.pos.x;
      g.y = rec.pos.y;
    }
    // отмена возвращает и потраченные выстрелы и стрелы
    if (rec.ammo) {
      await ammoBack(rec.ammo, 1);
      const rt = rec.ammo.reloadTok && TS.sc.tokens.find(x => x.id === rec.ammo.reloadTok);
      if (rt && rt.reload && rt.reload.auto) delete rt.reload;
    }
    if (eff) {
      if (rec.before && g && g.charId && chars[g.charId]) {
        chars[g.charId].data = JSON.parse(rec.before);
        await api.charSave(chars[g.charId]);
      } else if (g && !g.charId) {
        if (rec.hpBefore !== undefined && g.hp) g.hp.v = rec.hpBefore;
        if (rec.condsBefore !== undefined) g.conds = JSON.parse(rec.condsBefore);
      }
    }
    // FoM2: потраченные на пересчет жетоны атакующего и броня статиста возвращаются
    if (rec.f) {
      const A = chars[rec.f.aId];
      if (A && rec.f.inv) {
        A.data.fate = FOM2.fateLeft(await Sys2(A), A.data) + rec.f.inv;
        await api.charSave(A);
      }
      if (g && !g.charId && rec.f.farm0 !== undefined) g.farm = rec.f.farm0;
    }
    rec.undone = true;
    save();
    panel();
    draw();
    toast(eff || (rec.ex || []).length ? 'Атака отменена: урон возвращен' : 'Атака отменена');
  }
  // «Отменить последнюю атаку»: самая свежая запись, которую есть что отменять
  function undoLast() {
    const x = (TS.sc.atkLog || []).find(undoable);
    if (!x) return toast('Отменять нечего: в журнале нет атак с последствиями');
    return undoAttack(x.id);
  }
  // Ctrl+Z и Ctrl+Y по сцене: урон персонажам записан в их листы, а не в сцену. Запись журнала, которая пропала
  // (или стала отмененной) при переходе к другому шагу истории, возвращает персонажам состояние до атаки;
  // появившаяся снова — состояние после нее. prev — журнал до шага, next — после.
  async function atkHist(prev, next) {
    const live = L => new Map((L || []).filter(x => !x.undone).map(x => [x.id, x])),
      A0 = live(prev),
      A1 = live(next),
      saved = new Set();
    const put = (cid, json) => {
      if (!json || !chars[cid]) return;
      chars[cid].data = JSON.parse(json);
      saved.add(cid);
    };
    // от новых к старым: каждая отмена возвращает состояние до своей атаки
    for (const [id, x] of A0) {
      if (A1.has(id)) continue;
      for (const u of [...(x.ex || [])].reverse()) if (u.charId) put(u.charId, u.before);
      if (effOf(x) && x.cid) put(x.cid, x.before);
      if (x.ammo) await ammoBack(x.ammo, 1);
    }
    // от старых к новым: повтор ставит состояние после атаки
    for (const [id, x] of [...A1].reverse()) {
      if (A0.has(id)) continue;
      if (effOf(x) && x.cid) put(x.cid, x.after);
      for (const u of x.ex || []) if (u.charId) put(u.charId, u.after);
      if (x.ammo) await ammoBack(x.ammo, -1);
    }
    for (const cid of saved) await api.charSave(chars[cid]);
    if (saved.size) {
      push();
      panel();
      draw();
    }
    return saved.size;
  }
  // FoM2: призыв аспектов и брони после броска (книга правил FoM2: призыв аспекта — жетон и +2; «Рейтинг брони» — пункт брони дает +2 к защите или −2 урона).
  // Итог считается заново от исходных бросков, состояние цели — от запомненного до атаки.
  async function fateAdjust(id, kind) {
    const rec = (TS.sc.atkLog || []).find(x => x.id === id);
    if (!rec || rec.undone || !rec.f) return;
    const f = rec.f,
      g = TS.sc.tokens.find(q => q.id === rec.tok),
      gch = g && g.charId && chars[g.charId],
      A = chars[f.aId];
    if (!g) return;
    const next = { ...f, inv: f.inv, ginv: f.ginv, armD: f.armD, armR: f.armR };
    if (kind === 'ainv') next.inv++;
    else next[kind]++;
    // хватает ли жетонов и брони
    if (kind === 'ainv') {
      if (!A) return toast('Атакующий — не персонаж: жетоны считает ведущий', 'bad');
      if (!FOM2.spendFate(await Sys2(A), A.data, 1)) return toast(`${A.name}: жетонов судьбы нет`, 'bad');
      await api.charSave(A);
    }
    let GS = null;
    if (gch) {
      GS = await Sys2(gch);
      const d0 = JSON.parse(rec.before),
        c0 = { ...gch, data: d0 };
      if (next.ginv > FOM2.fateLeft(GS, d0)) return toast(`${gch.name}: жетонов судьбы нет`, 'bad');
      if (next.armD + next.armR > FOM2.armorPhys(GS, c0).left) return toast(`${gch.name}: свободных пунктов брони нет`, 'bad');
      FOM2.spendFate(GS, d0, next.ginv);
      FOM2.spendArmor(GS, c0, next.armD + next.armR);
      gch.data = d0;
    } else {
      if (next.armD + next.armR > (f.farm0 || 0)) return toast('У цели нет свободных пунктов брони (поле «Броня цели, пунктов»)', 'bad');
      g.farm = (f.farm0 || 0) - next.armD - next.armR;
    }
    Object.assign(f, { inv: next.inv, ginv: next.ginv, armD: next.armD, armR: next.armR });
    const at = f.at + 2 * f.inv,
      df = f.df + 2 * (f.ginv + f.armD),
      sh = at - df,
      dmg = sh > 0 ? Math.max(0, sh + f.rating - 2 * f.armR) : 0,
      L = [...f.base];
    L.push(
      HTM`Пересчет: атака ${sign(at)}${f.inv ? ` (аспектов ${f.inv})` : ''}, защита ${sign(df)}${f.ginv ? ` (аспектов ${f.ginv})` : ''}${f.armD ? ` (брони в защиту ${f.armD})` : ''}\
        .`
    );
    if (sh < 0) L.push(`Провал атаки (${sign(sh)}): вреда нет.`);
    else if (sh === 0)
      L.push(
        `Ничья: вместо урона — усиление или минимальный урон по рейтингу оружия (${f.rating}) малой ценой. Реши сам, урон не занесен.`
      );
    else
      L.push(
        `${sh >= 3 ? 'Стильный успех' : 'Успех'}: сдвигов ${sh} + рейтинг оружия ${f.rating}${f.armR ? ` − броня ${2 * f.armR}` : ''} = урон ${dmg}.`
      );
    if (gch) {
      const left = dmg > 0 ? FOM2.hurt(GS, gch.data, dmg, f.track) : 0;
      if (left > 0) L.push(`Стресса не хватило на ${left}: нужно последствие или цель выбывает.`);
      await api.charSave(gch);
      const d2 = FOM2.defOf(GS, gch.data, f.track);
      L.push(`${gch.name}: свободно ячеек стресса ${d2.hp} из ${d2.hpMax}; брони осталось ${FOM2.armorPhys(GS, gch).left}.`);
    } else if (g.hp && g.hp.max && rec.hpBefore !== undefined) {
      g.hp.v = Math.max(0, rec.hpBefore - dmg);
      L.push(`${g.name || 'Цель'}: осталось ${g.hp.v} из ${g.hp.max}; брони осталось ${g.farm}.`);
    }
    rec.lines = L;
    rec.dmg = dmg;
    rec.fx = dmg > 0 || f.ginv + f.armD + f.armR > 0;
    if (gch) {
      rec.cid = gch.id;
      rec.after = JSON.stringify(gch.data);
    }
    save();
    panel();
    draw();
    push();
  }
  const atkLogHTML = () =>
    (TS.sc.atkLog || []).length
      ? HTM`<h3>Журнал атак</h3>${(TS.sc.atkLog || []).some(undoable) ? `<button type="button" class="btn ghost sm" data-tundolast="1" title="Вернуть урон, выстрелы и место цели после самой свежей атаки (как Ctrl+Z)">Отменить последнюю атаку</button>` : ''}<ul class="tb-alog">${TS.sc.atkLog
          .slice(0, 6)
          .map(
            x =>
              HTM`<li class="${x.undone ? 'off' : ''}"><small class="muted">${x.t} · ${esc(x.who)} → ${esc(x.tgt)}</small>${x.lines.map(l => `<p>${esc(l)}</p>`).join('')}\
                ${
                  x.undone
                    ? '<small class="muted">отменено</small>'
                    : (x.f && x === TS.sc.atkLog[0]
                        ? HTM`<div class="row gap tb-fadj" title="Призыв аспекта — жетон судьбы и +2; пункт брони — +2 к защите или −2 урона. Итог пересчитается">\
                          ${[
                            ['ainv', 'Атакующий: аспект +2'],
                            ['ginv', 'Цель: аспект +2'],
                            ['armD', 'Броня: +2 к защите'],
                            ['armR', 'Броня: −2 урона'],
                          ]
                            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-tfadj="${x.id}|${k}">${n}</button>`)
                            .join('')}\
                          </div>`
                        : '') + (undoable(x) ? `<button type="button" class="btn ghost sm" data-tundo="${x.id}">Отменить</button>` : '')
                }\
                </li>`
          )
          .join('')}\
        </ul>\
        <button type="button" class="btn ghost sm" data-talclr="1">Очистить журнал</button>`
      : '';
  return {
    gurpsTok,
    targetCalc,
    engOf,
    reloadDone,
    swapMag,
    targetBox,
    attackPop,
    attack,
    undoAttack,
    undoLast,
    atkHist,
    fateAdjust,
    atkLogHTML,
    atkName,
    dmgRu,
    markedTargets,
  };
}
export { makeAttack };
