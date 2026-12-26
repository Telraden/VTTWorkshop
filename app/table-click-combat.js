import { TS, combatOrder } from './table-state.js';
import { Env } from './env.js';
import { askOk, toast } from './util.js';
import { G$, bus } from './reg.js';
import { combatSide } from './token-side.js';
import { Conds } from './conds.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
// Стол, нажатия в панелях — бой: участники, инициатива, ход вперед и назад, раунд, начало и конец боя, привязка, теги, пропуск времени.
// Правило: on(ключ data-* кнопки или список ключей, обработчик(b, e, бой), условие). Порядок правил важен только для кнопки
// с несколькими ключами: срабатывает первое подходящее; обработчик, вернувший NEXT, пропускает нажатие дальше.
// X — доступ к функциям стола (table-events.js). Собирает таблицу table-click.js.
// VTT Workshop © Sardor Isakhodjaev
export function combatRules(X, on, NEXT) {
  // добавить в бой выбранные токены (боя нет — он начинается с ними)
  on('tcaddsel', (b, e, { C }) => {
    const G = X.T.multi.group().filter(t => !t.party);
    if (!G.length) return toast('Выбери токены на карте: щелчок, Shift+щелчок или рамка', 'bad');
    if (!C.on) {
      C.on = true;
      C.round = 1;
      C.active = null;
      C.mode = X.T.defaultMode();
      C.list = [];
    }
    let n = 0;
    for (const t of G)
      if (!C.list.some(x => x.tid === t.id)) {
        C.list.push({ tid: t.id, side: combatSide(t), acted: false });
        n++;
      }
    toast(n ? `В бой добавлено: ${n}` : 'Выбранные уже в бою');
    X.save();
    return X.panel();
  });
  // строка боя: перейти к токену; метка на нем для всех (в сетевой игре — и у игроков)
  on(['tcgo', 'tcping'], b => {
    const t = TS.sc.tokens.find(x => x.id === (b.dataset.tcgo || b.dataset.tcping));
    if (!t) return;
    X.centerOn(t);
    if (b.dataset.tcping) {
      const [x, y] = X.T.tc(t);
      if (G$.Table && G$.Table.mark) G$.Table.mark({ x, y, sid: TS.sc.id, name: TS.netName || '', color: TS.netColor || '' });
      if (Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc.id });
    }
    return;
  });
  // пропуск времени кампании: календарь сдвигается для всех, темнота и погода по календарю обновляются
  on('tskip', b => {
    return (async () => {
      if (!X.T.travel || !X.T.travel.addHours) return;
      const h = Number(b.dataset.tskip) || 0;
      await X.T.travel.addHours(h);
      // часы сцены: истекшие по времени состояния снимаются (turn.js)
      bus.emit('timePass', { min: h * 60, src: 'skip' });
      if (X.T.syncSun) await X.T.syncSun();
      return toast(`Прошло: ${h < 1 ? Math.round(h * 60) + ' мин' : h + ' ч'}`);
    })();
  });
  // привязка к токену: соседние свет и рисунки, выбранные вместе токены; или отвязать
  on(
    'tatt',
    b => {
      const t = TS.sel;
      if (b.dataset.tatt === 'clear') delete t.att;
      else {
        const [cx, cy] = X.T.tc(t),
          R = (t.size * X.T.cell()) / 2 + 2 * X.T.cell(),
          near = (x, y) => Math.hypot(x - cx, y - cy) <= R,
          A = [
            ...TS.sc.lights.filter(l => near(l.x, l.y)).map(l => ({ k: 'light', id: l.id })),
            ...(TS.sc.drawings || [])
              .filter(q => q.pts && q.type !== 'text' && !q.trig)
              .filter(q => {
                const bb = X.T.bbox(q);
                return near((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2);
              })
              .map(q => ({ k: 'draw', id: q.id })),
            ...(TS.multi || []).filter(q => q !== t).map(q => ({ k: 'tok', id: q.id })),
          ];
        if (!A.length) return toast('Рядом нет света и рисунков, и других токенов не выбрано (Shift+щелчок)');
        t.att = [...(t.att || []).filter(a => !A.some(b2 => b2.id === a.id)), ...A];
        t.attXY = [t.x, t.y];
        toast(`Привязано к «${t.name || 'токену'}»: ${A.length}`);
      }
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tatt && TS.sel
  );
  // выбор по тегу: все токены сцены с этим тегом
  on('tseltag', b => {
    const inp = b.parentElement.querySelector('[data-tseltagq]'),
      q = String((inp && inp.value) || '')
        .trim()
        .toLowerCase();
    if (!q) return toast('Впиши тег');
    const L = TS.sc.tokens.filter(t =>
      String(t.tags || '')
        .toLowerCase()
        .split(',')
        .map(s => s.trim())
        .includes(q)
    );
    TS.multi = L;
    TS.sel = L[0] || null;
    X.panel();
    X.draw();
    return toast(L.length ? `Выбрано по тегу «${q}»: ${L.length}` : `С тегом «${q}» токенов нет`);
  });
  on('tsplatclr', b => {
    TS.sc.splats = [];
    X.save();
    X.panel();
    return X.draw();
  });
  on('tchide', b => {
    const t = TS.sc.tokens.find(x => x.id === b.dataset.tchide);
    if (t) t.hidden = !t.hidden;
    TS.dirtyVis = true;
    X.save();
    X.panel();
    return X.draw();
  });
  // повержен (череп в строке трекера): ставит или снимает «Без сознания» (нет такого состояния — «Мертв»)
  on('tcdown', b => {
    for (const r of X.T.initGroup(b.dataset.tcdown)) {
      const t = TS.sc.tokens.find(x => x.id === r.tid);
      if (!t) continue;
      const ch = t.charId && TS.chars[t.charId],
        h = ch ? ch.data : t,
        eng = Conds.eng(ch ? ch.system : TS.sc.csys);
      if (X.T.multi.isDown(t)) {
        for (const k of ['unconscious', 'dead', 'dying', 'down']) if (Conds.has(h, k)) Conds.remove(h, k);
      } else {
        const L = Conds.list(eng),
          d = L.find(x => x.id === 'unconscious') || L.find(x => /без сознания/i.test(x.name)) || L.find(x => x.id === 'dead');
        if (d) Conds.add(eng, h, d.id);
      }
      if (ch) Chars.save(ch);
    }
    X.save();
    X.push();
    X.panel();
    return X.draw();
  });
  on('tcdel', (b, e, { C }) => {
    for (const r of X.T.initGroup(b.dataset.tcdel)) {
      C.list = C.list.filter(x => x !== r);
      if (C.active === r.tid) C.active = null;
    }
    X.save();
    return X.panel();
  });
  // ход назад: предыдущий в очереди снова ходит; в начале очереди — прошлый раунд
  on(['tcprev', 'tcprevr'], (b, e, { C }) => {
    const order = combatOrder();
    if (!order.length) return;
    // откат: состояния, хиты и часы сцены — как были на тот ход (turn.js, снимки на смене хода)
    if (b.dataset.tcprev && G$.Turn && G$.Turn.back && G$.Turn.back()) toast('Состояния и хиты возвращены на начало того хода');
    if (b.dataset.tcprevr) {
      if (C.round <= 1) return toast('Это первый раунд');
      C.round--;
      C.list.forEach(x => (x.acted = false));
      C.active = C.mode === 'init' ? order[0].tid : null;
      toast(`Раунд ${C.round}`);
    } else {
      const i = order.findIndex(x => x.tid === C.active),
        done = order.filter(x => x.acted),
        prev = i > 0 ? order[i - 1] : i < 0 ? done[done.length - 1] : null;
      if (!prev) {
        if (C.round <= 1) return toast('Раньше хода нет');
        C.round--;
        C.list.forEach(x => (x.acted = true));
        const last = order[order.length - 1];
        for (const x of X.T.initGroup(last.tid)) x.acted = false;
        C.active = last.tid;
      } else {
        for (const x of X.T.initGroup(prev.tid)) x.acted = false;
        C.active = prev.tid;
      }
      const t = TS.sc.tokens.find(x => x.id === C.active);
      if (t) toast('Снова ходит: ' + (t.name || 'токен'));
    }
    X.save();
    X.panel();
    return X.draw();
  });
  on('tcstart', (b, e, { C }) => {
    C.on = true;
    C.round = 1;
    C.active = null;
    // порядок по системам сцены: FoM2 — передача хода, остальные — по инициативе (переключается списком «Порядок»)
    C.mode = X.T.defaultMode();
    // токен партии — общий инвентарь, а не участник боя
    C.list = TS.sc.tokens.filter(t => !t.party).map(t => ({ tid: t.id, side: combatSide(t), acted: false }));
    // музыка боя (обстановка из окна «Звук»)
    if (TS.sc.cmus && G$.Sound && G$.Sound.playSet) G$.Sound.playSet(TS.sc.cmus);
    // настройки боя после начала свернуты: видна очередь
    if (TS.ui.fold) TS.ui.fold.ctset = false;
    // бой начинается сразу с хода первого в очереди (как «Начать с первого»)
    const nb = document.createElement('button');
    nb.dataset.tcnext = '1';
    return X.onClick({ target: nb });
  });
  on('tcend', (b, e, { C, afterBattle }) => {
    return (async () => {
      if (C.on && !Env.off('battleAsk') && !(await askOk('Закончить бой? Очередь ходов и раунды сбросятся.', 'Закончить бой'))) return;
      const was = (C.list || []).map(r => TS.sc.tokens.find(t => t.id === r.tid)).filter(Boolean);
      C.on = false;
      C.active = null;
      // бой окончен: начатые перезарядки заканчиваются, маневры снимаются, состояния с отсчетом раундов (шок, прицеливание…) — тоже
      for (const q of TS.sc.tokens) {
        delete q.man;
        if (q.reload) await X.reloadDone(q);
        const qc = q.charId && X.chars[q.charId],
          h = qc ? qc.data : q,
          tmp = Conds.get(h).filter(c => Number(c.rounds) > 0 && !c.dur);
        for (const c of tmp) Conds.remove(h, c.id);
        // сроки: «до конца боя» снимаются, остаток ходов и раундов переходит в минуты часов сцены
        const ended = Conds.combatEnd(h, Number(TS.sc.wmin) || 0, gurpsy(TS.sc.csys) ? 1 : 6);
        if ((tmp.length || ended.length) && qc) Chars.save(qc);
      }
      bus.emit('combatEnd', { sc: TS.sc });
      X.save();
      X.panel();
      X.draw();
      // под автопроверками окно не мешает прочим шагам (проверка его включает значением 'force')
      const ab = G$.Qol && G$.Qol.get('afterBattle');
      if (was.length && (ab === 'force' || (ab !== false && !Env.off('battleAsk')))) afterBattle(was);
      return;
    })();
  });
  on('tcrollall', (b, e, { C, rollInit, spread }) => {
    // всем, у кого инициатива еще не брошена
    const left = C.list.filter(x => x.init == null && TS.sc.tokens.some(t => t.id === x.tid)),
      done = new Set();
    if (!left.length) return toast('Инициатива уже есть у всех участников');
    for (const r of left) {
      if (done.has(r)) continue;
      rollInit(r, true);
      spread(r);
      X.T.initGroup(r.tid).forEach(x => done.add(x));
    }
    toast('Инициатива брошена: ' + left.length);
    X.save();
    return X.panel();
  });
  // инициатива только статистам (токенам без листа персонажа), у кого ее еще нет
  on('tcrollnpc', (b, e, { C, rollInit, spread }) => {
    const left = C.list.filter(x => {
        const t = TS.sc.tokens.find(q => q.id === x.tid);
        return x.init == null && t && !t.charId && !t.pc;
      }),
      done = new Set();
    if (!left.length) return toast('У всех статистов инициатива уже есть');
    for (const r of left) {
      if (done.has(r)) continue;
      rollInit(r, true);
      spread(r);
      X.T.initGroup(r.tid).forEach(x => done.add(x));
    }
    toast('Инициатива статистов: ' + left.length);
    X.save();
    return X.panel();
  });
  on('tcroll', (b, e, { C, rollInit, spread }) => {
    const r = C.list.find(x => x.tid === b.dataset.tcroll);
    rollInit(r);
    if (r) spread(r);
    X.save();
    return X.panel();
  });
  on('tcact', (b, e, { C }) => {
    C.active = b.dataset.tcact;
    for (const x of X.T.initGroup(C.active)) x.had = 1;
    if (C.mode === 'init') {
      const t1 = TS.sc.tokens.find(x => x.id === C.active);
      if (t1 && !t1.reload) delete t1.man;
    }
    const t = TS.sc.tokens.find(x => x.id === C.active);
    if (t) X.centerOn(t);
    X.save();
    X.panel();
    return X.draw();
  });
  on(['tcnext', 'tcnext2'], (b, e, { C, turnStart }) => {
    // события хода (turn.js) считаются по смене хода раз в 0,4 с: два быстрых нажатия подряд пропустили бы ход между ними —
    // прежнее состояние и новое отмечаются сразу
    const turnTick = () => G$.Turn && G$.Turn.tick();
    turnTick();
    // поверженные (без сознания, мертвы; при «Повержен автоматически» — хиты на нуле) ход пропускают
    const tok = x => TS.sc.tokens.find(q => q.id === x.tid),
      alive = x => tok(x) && !x.delayed && (!X.T.multi.isDown(tok(x)) || X.T.multi.dyingActs(tok(x))),
      order = combatOrder(),
      name = x => (tok(x) || {}).name || 'Токен';
    // ход еще никому не передан: начинает первый в очереди
    if (!C.active) {
      const first = order.find(x => !x.acted && alive(x)) || order.find(alive);
      if (!first) return toast('В очереди нет никого, кто может ходить', 'bad');
      C.active = first.tid;
      turnStart(C.active);
      const t0 = tok(first);
      if (t0) X.centerOn(t0);
      toast('Ходит: ' + name(first));
      X.save();
      turnTick();
      X.panel();
      return X.draw();
    }
    // группа с общей инициативой ходит вместе
    for (const x of X.T.initGroup(C.active)) x.acted = true;
    const nx = order.find(x => !x.acted && alive(x));
    if (!nx) {
      C.round++;
      X.tickConds();
      C.list.forEach(x => (x.acted = false));
      const f = order.find(alive);
      C.active = C.mode === 'init' && f ? f.tid : null;
      turnStart(C.active);
      toast(`Раунд ${C.round}${C.active ? '. Ходит: ' + name(f) : ''}`);
    } else if (C.mode === 'init') {
      C.active = nx.tid;
      turnStart(C.active);
    } else C.active = null;
    X.save();
    turnTick();
    X.panel();
    return X.draw();
  });
  on('tcround', (b, e, { C }) => {
    C.round++;
    X.tickConds();
    C.list.forEach(x => (x.acted = false));
    C.active = null;
    X.save();
    X.panel();
    return X.draw();
  });
}
