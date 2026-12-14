import { G$, reg, bus } from './reg.js';
import { TS, combatOrder } from './table-state.js';
import { Ammo, Dice, esc, icon, rollAny, uid } from './util.js';
import { Ongoing } from './ongoing.js';
import { Chars } from './data-io.js';
import { gurpsy } from './sys-ui.js';
// Ход в бою на столе: напоминания в начале хода, таймер хода и журнал боев для итогов сессии.
// Раз в 400 мс смотрит на бой открытой сцены (как sound.js смотрит на смену сцены): сам стол не меняется.
// Напоминание собирается только из того, что приложение уже отслеживает: состояния и их срок (conds.js), концентрация,
// состояния с уроном каждый ход, боезапас заряженного оружия (util-ammo.js), перезарядка, хиты на нуле.
// Таймер ход не заканчивает: это только подсказка. Журнал боев — kv «combat-log» (последние 60 записей).
// VTT Workshop © Sardor Isakhodjaev
reg({ Turn: () => Turn });
const LOG = 'combat-log';
const kit = () => (G$.Table && G$.Table.kit) || null;
const charOf = t => (t && t.charId && TS.chars[t.charId]) || null;
// хиты: у персонажа — из расчета системы, у статиста — его полоска
function hpOf(t) {
  const ch = charOf(t);
  if (!ch) return t.hp && t.hp.max ? { hp: Number(t.hp.v) || 0, max: Number(t.hp.max) || 0 } : null;
  try {
    const S = G$.Sys.now(ch.system),
      E = S && G$.Sys.eng(S);
    if (!E || !E.defOf || E.fate) return null;
    const d = E.defOf(S, ch.data);
    return d && d.hpMax ? { hp: d.hp, max: d.hpMax } : null;
  } catch (e) {
    return null;
  }
}
const isDown = t => {
  const K = kit();
  try {
    if (K && K.multi && K.multi.isDown) return !!K.multi.isDown(t);
  } catch (e) {
    /* запасной путь ниже */
  }
  const h = (charOf(t) || {}).data || t;
  return ['unconscious', 'dead', 'dying', 'down'].some(k => G$.Conds.has(h, k));
};
// что важно в начале хода этого токена: строки [текст, важно]
function notes(t, sc = TS.sc) {
  const ch = charOf(t),
    h = ch ? ch.data : t,
    eng = G$.Conds.eng(ch ? ch.system : sc.csys),
    out = [];
  for (const c of G$.Conds.get(h)) {
    const d = G$.Conds.def(eng, c.id);
    let s = d.name + (c.n && d.max ? ' ' + c.n : '');
    if (c.id === 'concentration') s = 'Концентрация: заклинание поддерживается';
    if (c.rounds > 0) s += c.rounds === 1 ? ' — последний раунд, закончится с началом следующего' : ` — осталось раундов: ${c.rounds}`;
    // GURPS: кровотечение без формулы — раз в минуту, яд с интервалом — по циклам (ongoing.js, по часам сцены)
    if (eng === 'gurps4' && c.id === 'bleeding' && !c.dmg) s += ` — бросок ЗД раз в минуту (без потерь подряд: ${Number(c.dry) || 0} из 3)`;
    else if (eng === 'gurps4' && c.id === 'poisoned' && Number(c.pint) > 0)
      s += ` — цикл яда${c.dmg ? ' ' + c.dmg : ''}${Number(c.pcyc) > 0 ? `, осталось циклов: ${c.pcyc}` : ''}`;
    else if (G$.Conds.ongoing(c.id)) s += c.dmg ? ` — каждый ход ${c.dmg}${c.dtype ? ' ' + c.dtype : ''}` : ' — действует каждый ход';
    // Крадется (Basic Set, с. 222): уровень Скрытности с нагрузкой; быстрее Хода 1 — еще −5
    if (eng === 'gurps4' && c.id === 'sneaking' && ch && G$.GURPS4 && G$.GURPS4.stealth) {
      const S = G$.GURPS4.stealth(ch.data, 0);
      s += S.v == null ? ': ' + S.why.join(', ') : `: Скрытность ${S.v} (${S.why.join(', ')}); быстрее Хода 1 — −5, команда /stealth`;
    }
    out.push([s, c.rounds === 1 || G$.Conds.ongoing(c.id) || c.id === 'concentration']);
  }
  // PF2: сколько действий в этот ход (3, +1 при «Ускорен», минус «Замедлен» и «Оглушен» со значением)
  // в начале хода учет уже посчитан (turn-act.js: оглушение засчитывается в замедление); иначе — план по состояниям
  if (eng === 'pf2e' && G$.TurnAct) {
    const A = G$.TurnAct.ta(t),
      P = A.acts !== undefined ? { acts: A.actMax, why: A.actWhy ? [A.actWhy] : [], react: A.react !== false } : G$.TurnAct.pf2Plan(h),
      n = P.acts;
    out.unshift([`Действий в этот ход: ${n}${P.why.length ? ' (' + P.why.join(', ') + ')' : ''}${P.react ? '' : ', без реакции'}`, n < 3]);
  }
  if (t.reload && t.reload.left > 0) out.push([`Перезарядка: осталось ходов — ${t.reload.left}`, true]);
  // боезапас: оружие, к которому привязан магазин
  const eq = ch ? ch.data.equip || [] : [];
  for (const w of eq) {
    if (!w || w.equipped === false || !Ammo.tracked(eq, w)) continue;
    const m = Ammo.loaded(eq, w),
      nm = w.name || 'Оружие';
    if (!m) out.push([`${nm}: не заряжено`, true]);
    else if (!m.mag.cur) out.push([`${nm}: магазин пуст`, true]);
    else if (m.mag.cap > 1 && m.mag.cur <= Math.max(1, Math.floor(m.mag.cap / 4)))
      out.push([`${nm}: мало выстрелов — ${m.mag.cur} из ${m.mag.cap}`, false]);
  }
  const hp = hpOf(t);
  if (hp && hp.hp <= 0) out.push(['Хиты на нуле или ниже', true]);
  if (ch && Number(ch.data.dying) > 0) out.push([`При смерти: ${ch.data.dying} — проверка восстановления`, true]);
  // D&D: на нуле хитов — спасбросок от смерти (кнопка в листе, раздел хитов)
  if (ch && ch.system === 'dnd2024' && hp && hp.hp <= 0) {
    const dd = ch.data.death || {};
    if ((Number(dd.f) || 0) < 3 && (Number(dd.s) || 0) < 3)
      out.push([`Спасбросок от смерти: успехов ${Number(dd.s) || 0}, провалов ${Number(dd.f) || 0}`, true]);
  }
  return out;
}
// заметка у токена: поверх стола, мышь не перехватывает, сама уходит
let bubble = null,
  bubT = 0;
function showBubble(t, lines) {
  hideBubble();
  if (!TS.cv || !TS.sc) return;
  const K = kit(),
    cell = TS.sc.grid.size,
    c = K && K.tc ? K.tc(t) : [t.x + ((t.size || 1) * cell) / 2, t.y + ((t.size || 1) * cell) / 2],
    r = TS.cv.getBoundingClientRect(),
    x = r.left + c[0] * TS.view.s + TS.view.x,
    y = r.top + c[1] * TS.view.s + TS.view.y - ((t.size || 1) * cell * TS.view.s) / 2;
  bubble = document.createElement('div');
  bubble.className = 'turn-note';
  bubble.setAttribute('role', 'status');
  bubble.innerHTML =
    `<b>${esc(t.name || 'Токен')}: ход</b>` + lines.map(([s, hot]) => `<span${hot ? ' class="hot"' : ''}>${esc(s)}</span>`).join('');
  document.body.appendChild(bubble);
  const w = bubble.offsetWidth,
    hh = bubble.offsetHeight;
  bubble.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))) + 'px';
  bubble.style.top = Math.round(Math.max(56, Math.min(innerHeight - hh - 8, y - hh - 10))) + 'px';
  bubT = setTimeout(hideBubble, 7000);
}
function hideBubble() {
  clearTimeout(bubT);
  if (bubble) bubble.remove();
  bubble = null;
}
function remind(t) {
  const L = notes(t);
  if (!L.length) return false;
  // чужие состояния игрокам не показываются: заметка о статисте видна только ведущему
  if (G$.Chat)
    G$.Chat.add({
      kind: 'sys',
      who: 'Ход: ' + (t.name || 'Токен'),
      text: L.map(x => '• ' + x[0]).join('\n'),
      vis: t.charId ? (Dice.vis === 'self' ? 'self' : Dice.vis || 'open') : 'gm',
    });
  showBubble(t, L);
  return true;
}
// ---------- таймер хода ----------
const tm = { t0: 0, paused: 0, over: false };
const tmLeft = () => {
  const lim = (Number(G$.Qol.get('timerSec')) || 60) * 1000,
    run = (tm.paused || Date.now()) - tm.t0;
  return lim - run;
};
const mmss = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
function timerReset() {
  tm.t0 = Date.now();
  tm.paused = 0;
  tm.over = false;
}
function timerHtml() {
  const C = TS.sc && TS.sc.combat;
  if (!G$.Qol.get('timer') || !C || !C.on) return '';
  const idle = !C.active;
  return (
    `<div class="tb-timer${idle ? ' idle' : ''}" data-ttimer="1" role="timer" aria-label="Таймер хода" data-tip="Время на ход. Ход сам не заканчивается">` +
    `${icon('u-initiative')}<span class="tt-bar"><i></i></span><b class="tt-n">${idle ? '—' : mmss(tmLeft())}</b>` +
    `<button type="button" class="x" data-qol="timerPause" data-tip="Пауза или продолжить" aria-label="Пауза таймера">${tm.paused ? '▶' : 'II'}</button>` +
    `<button type="button" class="x" data-qol="timerReset" data-tip="Начать отсчет заново" aria-label="Начать отсчет заново">↺</button></div>`
  );
}
function timerPaint() {
  const els = document.querySelectorAll('[data-ttimer]');
  if (!els.length) return;
  const C = TS.sc && TS.sc.combat,
    idle = !C || !C.on || !C.active,
    left = tmLeft(),
    lim = (Number(G$.Qol.get('timerSec')) || 60) * 1000;
  els.forEach(el => {
    el.classList.toggle('idle', idle);
    el.classList.toggle('over', !idle && left <= 0);
    el.classList.toggle('low', !idle && left > 0 && left <= lim * 0.2);
    el.querySelector('.tt-n').textContent = idle ? '—' : left <= 0 ? 'время вышло' : mmss(left);
    el.querySelector('.tt-bar i').style.width = idle ? '0' : Math.max(0, Math.min(100, (left / lim) * 100)) + '%';
  });
  if (!idle && left <= 0 && !tm.over) {
    tm.over = true;
    const fx = G$.Qol.get('timerSnd');
    if (fx && G$.Sound && G$.Sound.play) G$.Sound.play('fx:' + fx);
  }
}
// ---------- журнал боев ----------
let rec = null;
async function logEnd() {
  if (!rec) return;
  const r = rec;
  rec = null;
  r.t1 = Date.now();
  delete r.ids;
  const L = (await api.kvGet(LOG, [])) || [];
  L.push(r);
  await api.kvSet(LOG, L.slice(-60));
}
function logTick(sc) {
  const C = sc && sc.combat,
    key = C && C.on ? sc.id + '|' + (sc.enc || '') : '';
  if (rec && rec.key !== key) logEnd();
  if (!key) return;
  if (!rec) {
    const enc = (sc.encs || []).find(e => e.id === sc.enc);
    rec = { id: uid(), key, t0: Date.now(), scene: sc.name || '', enc: enc ? enc.name : '', rounds: 1, who: [], down: [], ids: {} };
  }
  const toks = C.list.map(x => sc.tokens.find(t => t.id === x.tid)).filter(Boolean);
  if (toks.length) {
    // имена — по токенам: переименованный токен остается одним участником
    for (const t of toks) rec.ids[t.id] = t.name || 'Токен';
    rec.who = [...new Set(Object.values(rec.ids))];
    rec.down = [...new Set(toks.filter(isDown).map(t => t.name || 'Токен'))];
  }
  rec.rounds = Math.max(rec.rounds, C.round || 1);
}
// GURPS и АвПП: что бросается само в начале хода (сознание при 0 ЕЖ, Воля при 0 ЕУ) и в конце (выход из оглушения)
function gurpsTurn(sc, t, when) {
  const G = G$.GURPS4,
    ch = charOf(t),
    eng = G$.Conds.eng(ch ? ch.system : sc.csys);
  if (!G || eng !== 'gurps4' || !G.turnChecks) return;
  let o, h;
  if (ch) {
    h = ch.data;
    const K = G.calc(h);
    o = {
      hp: { cur: K.hpCur, max: K.hp },
      fp: { cur: K.fpCur, max: K.fp },
      ht: K.ht,
      will: K.will,
      iq: K.iq,
      hts: G.traitLv(h, 'Hard to Subdue'),
      cr6: G.traitLv(h, 'Combat Reflexes') > 0,
    };
  } else {
    if (!t.hp || !t.hp.max) return;
    h = t;
    const ht = Number(t.ht) || 10;
    o = { hp: { cur: Number(t.hp.v) || 0, max: t.hp.max }, ht, will: 10, iq: 10 };
  }
  const L = when === 'start' ? G.turnChecks(h, o) : G.stunChecks(h, o);
  if (!L.length) return;
  if (ch) Chars.save(ch);
  const K = kit();
  if (K && K.save) K.save();
  if (K && K.draw) K.draw();
  if (G$.Chat)
    G$.Chat.add({
      kind: 'sys',
      who: (when === 'start' ? 'Начало хода: ' : 'Конец хода: ') + (t.name || 'Токен'),
      text: L.join(String.fromCharCode(10)),
      vis: t.charId && !t.hidden ? 'open' : 'gm',
    });
}
// ---------- наблюдение ----------
let last; // ключ прошлого хода; undefined — стол только что открыт (идущий ход не напоминается заново)
let lastOn = false,
  lastRound = 0;
// конец хода PF2: продолжительный урон — напоминание бросить урон и чистая проверка КС 15 (успех снимает состояние)
function turnEnd(sc, id) {
  const t0 = sc.tokens.find(x => x.id === id);
  if (t0) gurpsTurn(sc, t0, 'end');
  // зоны «кончается ход токена внутри»
  const Kz = kit();
  if (t0 && Kz && Kz.zonesWhen) Kz.zonesWhen('turnEnd', t0);
  const t = t0,
    ch = charOf(t),
    h = ch ? ch.data : t;
  if (!t || G$.Conds.eng(ch ? ch.system : sc.csys) !== 'pf2e' || !G$.Conds.has(h, 'persistent')) return;
  // урон по формуле состояния (если задана) — до чистой проверки: сначала урон, потом шанс, что он прекратится
  const dl = Ongoing.pf2End(t);
  // бросок виден в журнале бросков, как все остальные
  const d =
      Number(rollAny({ kind: 'expr', expr: '1d20', title: 'Чистая проверка КС 15: продолжительный урон', who: t.name || '' })) ||
      1 + Math.floor(Math.random() * 20),
    ok = d >= 15;
  if (ok) G$.Conds.remove(h, 'persistent');
  if (G$.Chat)
    G$.Chat.add({
      kind: 'sys',
      who: 'Конец хода: ' + (t.name || 'Токен'),
      text: `${dl ? dl + String.fromCharCode(10) : 'Продолжительный урон: брось урон. '}Чистая проверка КС 15: ${d} — ${ok ? 'урон прекратился, состояние снято' : 'урон продолжается'}`,
      vis: t.charId ? 'open' : 'gm',
    });
  if (ok) {
    if (ch) Chars.save(ch);
    const K = kit();
    if (K && K.save) K.save();
    if (K && K.draw) K.draw();
  }
}
// ---------- сроки состояний и часы сцены ----------
// раунд в секундах: GURPS и АвПП — 1 с, D&D и PF2 — 6 с (Basic Set, с. 362; SRD; Player Core)
const secRound = sc => (gurpsy(sc.csys) ? 1 : 6);
// у каждого держателя состояний (персонаж — один раз, даже с двумя токенами)
function eachHolder(sc, fn) {
  const seen = new Set();
  for (const t of sc.tokens) {
    const ch = charOf(t),
      h = ch ? ch.data : t;
    if (seen.has(h)) continue;
    seen.add(h);
    fn(t, h, ch);
  }
}
// событие хода для сроков «до начала / конца своего хода или хода источника»
function durEvent(sc, kind, tid) {
  const tok = sc.tokens.find(x => x.id === tid),
    ended = [];
  eachHolder(sc, (t, h, ch) => {
    const mine = t.id === tid || !!(tok && tok.charId && tok.charId === t.charId);
    const r = G$.Conds.turnEvent(h, kind, tid, mine);
    if (r.length) {
      ended.push(t.name || 'Токен');
      if (ch) Chars.save(ch);
    }
  });
  return ended;
}
// часы сцены сдвинулись на min минут: снять истекшее по минутам и часам
function timePassAll(sc, min) {
  sc.wmin = (Number(sc.wmin) || 0) + min;
  let any = false;
  eachHolder(sc, (t, h, ch) => {
    if (G$.Conds.timePass(h, sc.wmin).length) {
      any = true;
      if (ch) Chars.save(ch);
    }
  });
  // GURPS: минуты кровотечения и циклы яда, что прошли по часам сцены (ongoing.js)
  if (min > 0) Ongoing.gurpsClock(sc, sc.wmin);
  return any;
}
// пропуск времени (+10 мин, путешествие, отдых, «После боя»): событие шины timePass { min }
bus.on('timePass', e => {
  const sc = TS.sc;
  if (!sc || TS.player || !(Number(e && e.min) > 0)) return;
  if (timePassAll(sc, Number(e.min))) {
    const K = kit();
    if (K && K.save) K.save();
    if (K && K.draw) K.draw();
  }
});
// откат хода (как combatRewind в Foundry): перед событиями смены хода — снимок состояний, хитов и часов сцены;
// «Ход назад» и «Раунд назад» возвращают снимок, и события повторно не срабатывают
const SNAPS = [];
let skipKey = null;
function snapAll(sc) {
  const o = { wmin: sc.wmin || 0, t: {}, c: {} };
  for (const t of sc.tokens) {
    const ch = charOf(t);
    if (ch && !o.c[ch.id])
      o.c[ch.id] = JSON.stringify({
        conds: ch.data.conds || [],
        hpLost: ch.data.hpLost,
        fpLost: ch.data.fpLost,
        hp: ch.data.hp,
        death: ch.data.death,
        dying: ch.data.dying,
      });
    if (!ch) o.t[t.id] = JSON.stringify({ conds: t.conds || [], hp: t.hp, man: t.man });
  }
  return o;
}
function restore(sc, o) {
  sc.wmin = o.wmin;
  for (const t of sc.tokens) {
    const ch = charOf(t);
    if (ch && o.c[ch.id]) {
      Object.assign(ch.data, JSON.parse(o.c[ch.id]));
      Chars.save(ch);
    } else if (!ch && o.t[t.id]) Object.assign(t, JSON.parse(o.t[t.id]));
  }
}
// вызывает table-events.js перед «Ход назад»: вернуть все, что случилось при переходе на нынешний ход
function back() {
  const sc = TS.sc,
    s = SNAPS.pop();
  if (!sc || !s || s.sid !== sc.id) return false;
  restore(sc, s.o);
  skipKey = s.prev;
  return true;
}
function roundEvents(sc, C, nR) {
  bus.emit('roundEnd', { sc, round: C.round - 1 });
  bus.emit('roundStart', { sc, round: C.round });
  const K1 = kit();
  if (K1 && K1.zonesWhen) K1.zonesWhen('round');
  // раунд боя двигает часы сцены
  timePassAll(sc, (nR * secRound(sc)) / 60);
}
function tick() {
  const sc = TS.sc,
    live = !!(TS.root && TS.root.isConnected && !TS.player && !TS.netp && sc && sc.combat);
  // сетевой игрок: события хода считает ведущий, здесь только таймер — заново с каждым новым ходом и раундом
  if (!live && TS.player && TS.netp && TS.root && TS.root.isConnected && sc && sc.combat) {
    const C = sc.combat,
      key = C.on && C.active ? [sc.id, C.round, C.active].join('|') : '';
    if (key !== last) {
      last = key;
      timerReset();
    }
    return timerPaint();
  }
  if (!live) {
    if (rec) logEnd();
    last = undefined;
    hideBubble();
    return;
  }
  logTick(sc);
  const C = sc.combat,
    key = C.on && C.active ? [sc.id, sc.enc || '', C.round, C.active].join('|') : '';
  // порядок событий как в Foundry: конец хода → конец раунда → начало раунда → начало хода.
  // Раунд считается и без переданного хода («Передача хода», «Следующий раунд»)
  const roundCh = !!(C.on && last !== undefined && lastRound && C.round > lastRound),
    nR = roundCh ? C.round - lastRound : 0;
  lastRound = C.on ? C.round : 0;
  if (key === last && roundCh) roundEvents(sc, C, nR);
  if (key !== last) {
    const first = last === undefined,
      prevId = !first && last ? last.split('|')[3] : '',
      prevKey = last;
    last = key;
    // возврат «Ход назад»: события не повторяются
    if (skipKey !== null && key === skipKey) {
      skipKey = null;
      hideBubble();
      return timerPaint();
    }
    skipKey = null;
    if (!first && C.on) {
      SNAPS.push({ sid: sc.id, prev: prevKey, o: snapAll(sc) });
      if (SNAPS.length > 30) SNAPS.shift();
    }
    if (prevId) {
      turnEnd(sc, prevId);
      durEvent(sc, 'end', prevId);
      bus.emit('turnEnd', { sc, tid: prevId });
    }
    if (roundCh) roundEvents(sc, C, nR);
    if (key && !first && C.active) {
      durEvent(sc, 'start', C.active);
      bus.emit('turnStart', { sc, tid: C.active });
    }
    hideBubble();
    timerReset();
    // звук токена (эффект из окна «Звук») — в начале его хода
    const ta = key && !first ? sc.tokens.find(x => x.id === C.active) : null;
    // зоны «в начале хода» и «каждый раунд»
    const K0 = kit();
    if (ta && K0 && K0.zonesWhen) K0.zonesWhen('turn', ta);
    if (ta && ta.snd && G$.Sound && G$.Sound.play) G$.Sound.play('fx:' + ta.snd);
    // регенерация и быстрое лечение: в начале хода — плюс N хитов
    if (ta) {
      const ch = charOf(ta),
        h = ch ? ch.data : ta,
        n = G$.Conds.get(h)
          .filter(c => c.id === 'regen' || c.id === 'fheal')
          .reduce((s, c) => s + (Number(c.n) || 1), 0),
        K1 = kit();
      if (n > 0 && K1 && K1.hpTok) {
        K1.hpTok(ta, n, true);
        if (G$.Chat)
          G$.Chat.add({
            kind: 'sys',
            who: 'Ход: ' + (ta.name || 'Токен'),
            text: `Регенерация: +${n} хитов`,
            vis: ta.charId ? 'open' : 'gm',
          });
      }
    }
    // GURPS: при 0 ЕЖ или 0 ЕУ и ниже — бросок сознания или Воли в начале хода (сам)
    // продолжающийся урон (формула на состоянии; GURPS, удушье — 1 ЕУ) и спасбросок от смерти D&D
    if (ta) Ongoing.startOf(sc, ta);
    if (ta) gurpsTurn(sc, ta, 'start');
    if (key && !first && G$.Qol.get('remind')) {
      const t = sc.tokens.find(x => x.id === C.active);
      if (t) remind(t);
    }
  }
  // таймер включили или бой начался — строка появляется во вкладке «Бой» без ожидания перерисовки
  if (C.on !== lastOn) {
    lastOn = C.on;
    timerReset();
  }
  timerPaint();
}
setInterval(tick, 400);
G$.Qol.act('timerPause', () => {
  if (tm.paused) {
    tm.t0 += Date.now() - tm.paused;
    tm.paused = 0;
  } else tm.paused = Date.now();
  document.querySelectorAll('[data-qol="timerPause"]').forEach(b => (b.textContent = tm.paused ? '▶' : 'II'));
});
G$.Qol.act('timerReset', () => {
  timerReset();
  timerPaint();
});
G$.Qol.onChange(k => {
  if ((k === 'timer' || k === 'timerSec') && kit() && TS.root && TS.root.isConnected) kit().panel();
});
const Turn = {
  back,
  notes,
  remind,
  timerHtml,
  tick,
  log: async () => (await api.kvGet(LOG, [])) || [],
  logEnd,
  order: () => combatOrder(),
  _tm: tm,
};
export { Turn };
