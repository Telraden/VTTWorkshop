import { TS } from './table-state.js';
import { G$, bus } from './reg.js';
import { HTM, Ammo, Basket, esc, sign, toast, roll3d6 } from './util.js';
import { Pop } from './table-pop.js';
import { GURPS4 } from './engine-gurps.js';
import { Conds } from './conds.js';
import { gurpsStrike } from './attack-gurps.js';
import { fateStrike, d20Strike } from './attack-d20.js';
import { blastStrike } from './attack-blast.js';
import { applyStrikeHurt } from './attack-hurt.js';
import { makeAmmo } from './attack-ammo.js';
import { makeTarget } from './attack-target.js';
import { makeTargetBox } from './attack-tbox.js';
import { makeLog } from './attack-log.js';
import { atkRu, dmgRu, hhmm, recId } from './attack-util.js';
import { MAN, NO_ATK, xr } from './combat.js';
import { Chars } from './data-io.js';
import { gurpsy } from './sys-ui.js';
// Атака по цели на столе: поправки на цель, боезапас у стола, расчет попадания, защиты и урона по системам, отмена, пересчет FoM2.
// Вынесено из table.js. T — доступ к состоянию и функциям стола (сцена, персонажи, перерисовка, сохранение).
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
  const { gurpsTok, rangeMod, targetCalc, smPost, mapCover, mapFlank } = makeTarget({
    tc,
    cell,
    cast,
    cellsD,
    blockers,
    eyes,
    tokH: (...a) => T.tokH(...a),
  });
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
  const atkName = (a, S) => atkRu(a, S, GURPS4.ruName);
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
    if (gurpsy(ch.system)) {
      if (A.parry) P.push(`парирований ${A.parry} (следующее ${G$.TurnAct.parryPen(t, ch)})`);
      if (A.block) P.push('блок использован');
      if (A.retreat) P.push('отступление использовано');
    } else if (ch.system === 'pf2e') {
      const n = Number(A.atk) || 0;
      // действия и реакция (turn-act.js): удар в свой ход тратит действие сам, кнопки — для других действий
      if (A.acts !== undefined)
        P.push(
          `действий ${A.acts} из ${A.actMax}${A.actWhy ? ' (' + A.actWhy + ')' : ''}, реакция ${A.react === false ? 'потрачена' : 'есть'}`
        );
      P.push(`ударов ${n}${n ? '' : ' (первый без штрафа)'}`);
    }
    const btn =
      ch.system === 'pf2e' && A.acts !== undefined
        ? ' <button type="button" class="btn ghost sm" data-tact="-1">−1 действие</button><button type="button" class="btn ghost sm" data-tact="1" data-tip="Вернуть действие" aria-label="Вернуть действие">+1</button><button type="button" class="btn ghost sm" data-tact="react">Реакция</button>'
        : '';
    return P.length ? `<p class="small tb-turnrem"><b>Ход:</b> ${esc(P.join('; '))}.${btn}</p>` : '';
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
    return HTM`<div class="tb-apop"><label class="f" data-tip="Быстрее: наведи мышь на токен и нажми T (Shift+T — еще одна цель)">Цель<select data-ttgt="1"><option value="">— выбери цель —</option>${others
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
              return `<button type="button" class="btn sm" data-tatk="${i}" data-tip="${esc(N.en ? N.en + ': ' : '')}${esc(a.dmg)} ${esc(dmgRu(a.type))}">${esc(N.ru)} <b>${a.kind === 'gurps' ? a.hit : sign(a.hit)}</b></button>`;
            }).join('') || '<span class="muted small">Атак нет: дай персонажу оружие.</span>'
          }</div>${
            // стрельба очередью: число выстрелов прямо в окне атаки (до скорострельности оружия)
            L.some(a => a.kind === 'gurps' && a.ranged && a.rof > 1)
              ? `<label class="f sm tb-shots" data-tip="Очередь: бонус к попаданию, попадания по запасу успеха и отдаче (Basic Set, с. 373)">Выстрелов (до ${Math.max(...L.filter(a => a.ranged).map(a => a.rof || 1))})<input type="number" min="1" data-ttshots="1" value="${Number(t.tshots) || 1}"></label>`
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
  async function attack(t, i, opt = {}) {
    const r = targetCalc(t);
    if (!r) return;
    const g = r.g,
      ch = chars[t.charId],
      S = G$.Sys.now(ch.system),
      E = G$.Sys.eng(S),
      a = E.strikeList(S, ch.data, ch)[i];
    if (!a) return;
    let fxOn = false;
    // атака заклинанием или врожденной атакой (не оружием из снаряжения): снаряд, луч или струя к цели
    if (G$.SpellFx && r.g) {
      const nm = String(a.item || a.name || ''),
        isEq = (ch.data.equip || []).some(e => e.name === nm || e.ru === nm),
        sp = (ch.data.spells || []).find(x => x.name === nm || x.ru === nm),
        // школа: выбранная вручную, иначе пометка в описании или правило сеттинга (заклинание, выученное позже из библиотеки)
        sc = t.tschool || (G$.AvSchools ? G$.AvSchools.spellSchool(sp || {}, ch) : ''),
        fx = isEq
          ? null
          : G$.SpellFx.spellFx(sp || { name: a.name, item: a.item }, { school: sc, type: a.type, force: !!sp || !!a.natural });
      if (fx && !(a.natural && !sp && !/burn|cor|tox/.test(a.type || '') && !G$.SpellFx.spellFx({ name: a.name })))
        fxOn = G$.SpellFx.play(fx, t, r.g);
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
      // учет хода атакующего до атаки (turn-act.js): отмена возвращает потраченное действие, реакцию и счет ударов
      ta0 = G$.TurnAct ? { ...G$.TurnAct.ta(t) } : null,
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
    // прижатый беспомощен: маневры, требующие движения, невозможны (Basic Set, с. 370)
    if (a.kind === 'gurps' && Conds.has(ch.data, 'pinned'))
      return refuse(
        `${ch.name}: прижат — беспомощен, атаковать нельзя (с. 370). Вырваться — Быстрое состязание СЛ раз в 10 секунд, держащий +10 двумя руками или +5 одной (с. 371)`
      );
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
      await Chars.save(ch);
    } else if (wItem && a.ranged && !opt.noAmmo) {
      // лук, арбалет, праща без «магазина»: тратятся подходящие снаряды из снаряжения (стрелы, болты, пули), по штуке на выстрел
      const sp = Ammo.spendLoose(ch.data.equip, wItem, shots);
      if (sp && !sp.ok) return refuse(`${AN}: ${sp.why}`);
      if (sp) {
        ammoLine = `Потрачено: ${sp.item.name} × ${shots}, осталось ${sp.left}.`;
        ammoUsed = { charId: ch.id, loose: Ammo.id(sp.item), n: shots };
        await Chars.save(ch);
      }
    }
    if (kf) ammoLine += `${ammoLine ? ' ' : ''}Боеприпасы: ${kf.note}.`;
    // атака состоялась (патроны потрачены): выстрел или взмах; повторный удар той же атаки не звучит
    if (!opt.second && !opt.noSfx) atkSfx();
    // чем атаковал, то и в руках (gurps-hands.js)
    if (a.kind === 'gurps' && !a.natural && wItem && G$.Hands) G$.Hands.take(ch, wItem);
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
        r1 = roll3d6(),
        r2 = roll3d6(),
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
    if (ta0) {
      const ta1 = G$.TurnAct.ta(t),
        d = {
          atk: (Number(ta1.atk) || 0) - (Number(ta0.atk) || 0),
          acts: ta0.acts !== undefined && ta1.acts !== undefined ? ta0.acts - ta1.acts : 0,
          react: ta0.react !== false && ta1.react === false,
        };
      if (d.atk || d.acts || d.react) rec.ta = { tok: t.id, ...d };
    }
    // FoM2: исходное состояние цели запоминается всегда — итог можно пересчитать после призыва аспектов и брони
    if (fRec) {
      rec.f = fRec;
      if (gch) rec.before = JSON.stringify(gch.data);
      else {
        if (g.hp && g.hp.max) rec.hpBefore = g.hp.v;
        fRec.farm0 = Number(g.farm) || 0;
      }
    }
    if (dmg > 0) await applyStrikeHurt({ t, g, a, gch, GE, GS, L, nm, h: stolHelpers }, { dmg, track, pfCrit, dndCrit, gInj, kbFall }, rec);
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
    // эффект атаки (table-autofx.js); у заклинания свой уже пошел — прежний след остается у него
    if (!fxOn) bus.emit('strike', { att: t, tgt: g, a, shots, hit: dmg > 0 || !/промах|Провал атаки/.test(L.join(' ')) });
    if (fxOn || !G$.Qol || G$.Qol.get('autoFx') === false) TS.beam = { a: tc(t), b: tc(g), t: Date.now(), hit: dmg > 0 };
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
  const { ammoBack, undoAttack, undoLast, atkHist, fateAdjust, atkLogHTML } = makeLog({ push, panel, draw, save });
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
