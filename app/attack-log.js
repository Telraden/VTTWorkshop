// Журнал атак на столе: отмена атаки и последней атаки, возврат выстрелов, шаги Ctrl+Z и Ctrl+Y по записям,
// призыв аспектов FoM2 и разметка журнала (вынесено из attack.js без изменения поведения).
import { TS } from './table-state.js';
import { G$ } from './reg.js';
import { HTM, Ammo, esc, icon, sign, toast } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Chars } from './data-io.js';

// h — функции стола: push, panel, draw, save
export function makeLog(h) {
  const { chars } = TS;
  const push = (...a) => h.push(...a),
    panel = (...a) => h.panel(...a),
    draw = (...a) => h.draw(...a),
    save = (...a) => h.save(...a);
  const Sys2 = c => G$.Sys.get(c.system);
  // поменяла ли запись что-то у цели (старые записи без поля fx — по урону и отбрасыванию)
  const effOf = x => (x.fx !== undefined ? !!x.fx : x.dmg > 0 || !!x.pos);
  // что можно отменить у записи: последствия у цели, взрыв, потраченные выстрелы, пересчет FoM2
  const undoable = x => !x.undone && (effOf(x) || !!x.ammo || (x.ex || []).length > 0 || !!x.f || !!x.ta);
  // возврат выстрелов и стрел; k = +1 вернуть, −1 потратить снова (повтор Ctrl+Y)
  async function ammoBack(am, k) {
    const c2 = am && chars[am.charId];
    if (!c2) return;
    const eq = c2.data.equip || [];
    if (am.mag) {
      const m = eq.find(x => Ammo.id(x) === am.mag);
      if (m && m.mag) Ammo.setLeft(eq, m, Math.min(m.mag.cap, Ammo.sync(eq, m).mag.cur + k * am.n));
    }
    if (am.loose) {
      const it = eq.find(x => Ammo.id(x) === am.loose);
      if (it) it.qty = Math.max(0, (Number(it.qty) || 0) + k * am.n);
    }
    await Chars.save(c2);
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
        await Chars.save(chars[u.charId]);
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
        await Chars.save(chars[g.charId]);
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
        await Chars.save(A);
      }
      if (g && !g.charId && rec.f.farm0 !== undefined) g.farm = rec.f.farm0;
    }
    // учет хода атакующего (turn-act.js): удар PF2e возвращает действие или реакцию и счет ударов (множественный штраф)
    if (rec.ta && G$.TurnAct) {
      const at = TS.sc.tokens.find(q => q.id === rec.ta.tok),
        A = at && G$.TurnAct.ta(at);
      if (A) {
        if (rec.ta.atk) A.atk = Math.max(0, (Number(A.atk) || 0) - rec.ta.atk);
        if (rec.ta.acts && A.acts !== undefined) A.acts = Math.min(Number(A.actMax) || 3, A.acts + rec.ta.acts);
        if (rec.ta.react && A.react === false) A.react = true;
      }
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
    for (const cid of saved) await Chars.save(chars[cid]);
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
      await Chars.save(A);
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
      await Chars.save(gch);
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
      ? HTM`<h3>Журнал атак</h3>${(TS.sc.atkLog || []).some(undoable) ? `<button type="button" class="btn ghost sm" data-tundolast="1">Отменить последнюю атаку</button>` : ''}<ul class="tb-alog">${TS.sc.atkLog
          .slice(0, 6)
          .map(
            x =>
              HTM`<li class="${x.undone ? 'off' : ''}"><small class="muted">${x.t} · ${esc(x.who)} → ${esc(x.tgt)}</small>${x.lines.map(l => `<p>${esc(l)}</p>`).join('')}\
                ${
                  x.undone
                    ? '<small class="muted">отменено</small>'
                    : (x.f && x === TS.sc.atkLog[0]
                        ? HTM`<div class="row gap tb-fadj" data-tip="Призыв аспекта — жетон судьбы и +2; пункт брони — +2 к защите или −2 урона. Итог пересчитается">\
                          ${[
                            ['ainv', 'Атакующий: аспект +2'],
                            ['ginv', 'Цель: аспект +2'],
                            ['armD', 'Броня: +2 к защите'],
                            ['armR', 'Броня: −2 урона'],
                          ]
                            .map(([k, n]) => `<button type="button" class="btn ghost sm" data-tfadj="${x.id}|${k}">${n}</button>`)
                            .join('')}\
                          </div>`
                        : '') +
                      (undoable(x)
                        ? `<button type="button" class="btn ghost sm ico-lead" data-tundo="${x.id}">${icon('u-undo-attack')}Отменить</button>`
                        : '')
                }\
                </li>`
          )
          .join('')}\
        </ul>\
        <button type="button" class="btn ghost sm ico-lead" data-talclr="1">${icon('u-eraser')}Очистить журнал</button>`
      : '';
  return { effOf, undoable, ammoBack, undoAttack, undoLast, atkHist, fateAdjust, atkLogHTML };
}
