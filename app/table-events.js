import { TS, combatOrder, dropToken } from './table-state.js';
import { G$ } from './reg.js';
import { $, Basket, clone, imgX, rollAny, toast, uid } from './util.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { MAN, manText } from './combat.js';
// Стол: обработчики нажатий и полей ввода в панелях.
// Вынесено из table.js. T — доступ к состоянию и функциям стола.
function makeEvents(T) {
  // функции стола вызываются напрямую; изменяемое состояние (сцена, выбор, вид) читается через T
  const addToken = (...a) => T.addToken(...a),
    attack = (...a) => T.attack(...a),
    blankScene = (...a) => T.blankScene(...a),
    cell = (...a) => T.cell(...a),
    centerOn = (...a) => T.centerOn(...a),
    command = (...a) => T.command(...a),
    draw = (...a) => T.draw(...a),
    engOf = (...a) => T.engOf(...a),
    fateAdjust = (...a) => T.fateAdjust(...a),
    fit = (...a) => T.fit(...a),
    floorNext = (...a) => T.floorNext(...a),
    give = (...a) => T.give(...a),
    goScene = (...a) => T.goScene(...a),
    groupRoll = (...a) => T.groupRoll(...a),
    gurpsTok = (...a) => T.gurpsTok(...a),
    inCampScene = (...a) => T.inCampScene(...a),
    need = (...a) => T.need(...a),
    panel = (...a) => T.panel(...a),
    pickLib = (...a) => T.pickLib(...a),
    push = (...a) => T.push(...a),
    reloadDone = (...a) => T.reloadDone(...a),
    resCharTrack = (...a) => T.resCharTrack(...a),
    save = (...a) => T.save(...a),
    setTool = (...a) => T.setTool(...a),
    subBar = (...a) => T.subBar(...a),
    swapMag = (...a) => T.swapMag(...a),
    targetCalc = (...a) => T.targetCalc(...a),
    tickConds = (...a) => T.tickConds(...a),
    undoAttack = (...a) => T.undoAttack(...a),
    useCamp = (...a) => T.useCamp(...a),
    versus = (...a) => T.versus(...a),
    xpDialog = (...a) => T.xpDialog(...a);
  // постоянные объекты стола
  const { chars, ui } = TS;
  // занавес окна игроков: общий для всех сцен, лежит в хранилище стола и уходит игрокам с каждой сценой
  function setCurtain(patch) {
    TS.store.curtain = { ...(TS.store.curtain || {}), ...patch };
    const b = $('[data-tcurtain]', TS.root);
    if (b) b.classList.toggle('on', !!TS.store.curtain.on);
    save();
    panel();
  }
  // ---------- обработчики панелей стола ----------
  // нажатия кнопок в панелях и на полотне стола
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ttool) return setTool(b.dataset.ttool);
    if (b.dataset.tui) {
      const k = b.dataset.tui;
      ui[k] = !ui[k];
      b.classList.toggle('on', ui[k]);
      if (k === 'left') $('.tb-l', TS.root).hidden = !ui.left;
      else {
        $('.tb', TS.root).classList.toggle('no-r', !ui.right);
        setTimeout(draw, 30);
      }
      return;
    }
    if (b.dataset.ttip) return toast(b.title);
    if (b.dataset.twm) {
      TS.wallMode = b.dataset.twm;
      TS.wallStart = null;
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    if (b.dataset.tms) {
      TS.mShape = b.dataset.tms;
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    if (b.dataset.tmsn) {
      TS.mSnap = b.dataset.tmsn;
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    if (b.dataset.tmclr) {
      TS.sc.templates = [];
      save();
      $('.tb-sub', TS.root).innerHTML = subBar();
      return draw();
    }
    if (b.dataset.tdm) {
      TS.drawMode = b.dataset.tdm;
      TS.drag = null;
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    if (b.dataset.twdel && TS.selWall && !TS.sel && !TS.selDraw) {
      TS.sc.walls = TS.sc.walls.filter(w => w !== TS.selWall);
      TS.selWall = null;
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tddel && TS.selDraw) {
      T.stayDrop(TS.selDraw);
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      if (TS.selDraw.blocks) TS.dirtyVis = true;
      TS.selDraw = null;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tdup && TS.selDraw) {
      const n = clone(TS.selDraw);
      n.id = uid();
      n.pts = n.pts.map(([a, c]) => [a + cell() / 2, c + cell() / 2]);
      TS.sc.drawings.push(n);
      TS.selDraw = n;
      if (n.blocks) TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tfit) return fit();
    if (b.dataset.tuvtt) return T.importUVTT();
    if (b.dataset.tov) return T.partyOverview();
    if (b.dataset.tcurtain) {
      setCurtain({ on: !(TS.store.curtain || {}).on });
      return toast(TS.store.curtain.on ? 'Занавес опущен: игроки не видят стол' : 'Занавес поднят');
    }
    if (b.dataset.tcurimg) {
      const src = await api.imgPick();
      return src ? setCurtain({ img: src }) : null;
    }
    if (b.dataset.tcurimgx) return setCurtain({ img: null });
    if (b.dataset.tfogall) return T.fog.fillAll(b.dataset.tfogall === '1');
    if (b.dataset.tplayer) {
      push();
      if (api.tableOpenPlayer) {
        api.tableOpenPlayer().then(() => {
          [800, 1600, 3000].forEach(t => setTimeout(push, t));
        });
      } else window.open(location.pathname + '?player=1', 'vttplayer', 'width=1280,height=800');
      return;
    }
    if (b.dataset.tscene) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tscene);
      return s ? goScene(s) : null;
    }
    if (b.dataset.tsnew) {
      const s = blankScene('Сцена ' + (TS.store.scenes.filter(inCampScene).length + 1));
      if (TS.store.camp) s.camp = TS.store.camp;
      TS.store.scenes.push(s);
      return goScene(s);
    }
    if (b.dataset.tsdel) {
      if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена');
      if (!confirm(`Удалить сцену «${TS.sc.name}»?`)) return;
      TS.store.scenes = TS.store.scenes.filter(s => s !== TS.sc);
      useCamp(TS.store.camp);
      save();
      panel();
      return fit();
    }
    if (b.dataset.tmap) {
      const src = await api.imgPick();
      if (!src) return;
      const i = imgX();
      i.onload = () => {
        TS.sc.map = src;
        TS.sc.w = i.width;
        TS.sc.h = i.height;
        TS.expC = TS.visC = null;
        TS.dirtyVis = true;
        save();
        panel();
        fit();
        toast(`Карта ${i.width}×${i.height}. Подгони размер клетки под сетку карты.`);
      };
      i.src = src;
      return;
    }
    if (b.dataset.tmapx) {
      TS.sc.map = null;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tfogreset) {
      if (!confirm('Сбросить разведанную область?')) return;
      TS.sc.explored = null;
      TS.expC = null;
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (b.dataset.taddc) {
      await need([b.dataset.taddc]);
      const c = chars[b.dataset.taddc];
      if (!c) return toast('Персонаж не найден');
      return addToken({ name: c.name || 'Персонаж', charId: c.id, size: Number((c.token || {}).size) || 1 });
    }
    // токен партии: один на сцене; если уже есть — просто выбрать его
    if (b.dataset.taddp) {
      const have = TS.sc.tokens.find(q => q.party);
      if (have) {
        TS.sel = have;
        panel();
        draw();
        return toast('Токен партии уже на сцене');
      }
      return addToken({ name: 'Партия', party: true, size: 1, vision: { dark: 0 }, light: { dim: 0 } });
    }
    // часы прогресса кампании
    if (b.dataset.tck && G$.Chron) {
      const [id, d] = b.dataset.tck.split('|'),
        c = G$.Chron.clocks(TS.store.camp).find(x => x.id === id);
      if (!c) return;
      G$.Chron.clockSet(TS.store.camp, id, Math.max(0, Math.min(c.seg, (Number(c.fill) || 0) + Number(d))));
      ui.clocks = true; // блок остается раскрытым после перерисовки
      return panel();
    }
    if (b.dataset.tckshow && G$.Chron) {
      const c = G$.Chron.clocks(TS.store.camp).find(x => x.id === b.dataset.tckshow);
      if (c)
        T.handout({ title: c.name, img: '', html: `<p class="ck-ho">${G$.Chron.clockSVG(c, 160)}</p><p>${c.fill || 0} из ${c.seg}</p>` });
      return toast('Часы показаны игрокам');
    }
    if (b.dataset.tv !== undefined) return T.travel.click(b);
    if (b.dataset.tpput && TS.sel) return T.partyPut();
    if (b.dataset.tptake !== undefined && TS.sel) return T.partyTake(Number(b.dataset.tptake));
    if (b.dataset.taddn)
      return addToken({
        name: 'Статист ' + (TS.sc.tokens.filter(t => !t.charId).length + 1),
        hp: { v: 3, max: 3 },
        vision: { dark: 0 },
        light: { dim: 0 },
      });
    if (b.dataset.tdel && TS.sel) {
      dropToken(TS.sel);
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tldel && TS.selLight) {
      TS.sc.lights = TS.sc.lights.filter(l => l !== TS.selLight);
      TS.selLight = null;
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (b.dataset.timg && TS.sel) {
      const src = await api.imgPick();
      if (src) {
        TS.sel.img = src;
        save();
        draw();
      }
      return;
    }
    if (b.dataset.topen) {
      return G$.go('char', { charId: b.dataset.topen, tab: 'sheet', char: null });
    }
    if (TS.sel && (b.dataset.cnd || b.dataset.cndadd !== undefined)) {
      const ch = TS.sel.charId && chars[TS.sel.charId];
      Conds.click(b, Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : TS.sel, async () => {
        if (ch) await api.charSave(ch);
        save();
        panel();
        draw();
        push();
      });
      return;
    }
    if (b.dataset.timglib && TS.sel) {
      const png = await pickLib();
      if (png) {
        TS.sel.img = png;
        save();
        panel();
        draw();
      }
      return;
    }
    if (b.dataset.tlgive && TS.sel) {
      const [i, pay] = b.dataset.tlgive.split('|').map(Number),
        x = TS.sel.loot[i],
        ch = chars[TS.sel.lootWho || ($('[data-tlwho]', TS.root) || {}).value];
      if (!ch) return toast('Выбери, кому отдать: персонаж должен стоять на сцене', 'bad');
      const S = await G$.Sys.get(ch.system),
        E = G$.Sys.eng(S);
      if (!E || !E.addItem) return toast('Для этой системы предмет добавь на листе вручную', 'bad');
      if (pay) {
        if (!G$.Shop.can(S)) return toast('В этой системе деньги не считаются: отдай бесплатно', 'bad');
        const r = G$.Shop.pay(S, ch.data, Number(x.price) || 0);
        if (!r.ok) return toast(r.text, 'bad');
      }
      E.addItem(S, ch, { name: x.name, qty: 1, price: Number(x.price) || 0 });
      await api.charSave(ch);
      x.qty = (Number(x.qty) || 1) - 1;
      if (x.qty <= 0) TS.sel.loot.splice(i, 1);
      save();
      panel();
      return toast(`${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ', оплачено ' + x.price + ' ' + G$.Shop.unit(S) : ''}`);
    }
    if (b.dataset.ttb && TS.sel) {
      const r = targetCalc(TS.sel);
      if (!r) return;
      const nm = r.g.name || 'цель';
      if (b.dataset.ttb === 'r') {
        Basket.add(`Дальность до «${nm}»`, r.range);
        if (r.sm) Basket.add('Размер цели', r.sm);
        if (r.post) Basket.add('Цель ' + r.post[0], r.post[1]);
      } else Basket.add(TS.sc.relSM ? 'Разница размеров' : 'Размер цели', r.smM);
      return toast('Модификаторы по цели добавлены к следующему броску');
    }
    if (b.dataset.tatk !== undefined && TS.sel) return attack(TS.sel, Number(b.dataset.tatk));
    if (b.dataset.tundo) return undoAttack(b.dataset.tundo);
    if (b.dataset.tfadj) return fateAdjust(...b.dataset.tfadj.split('|'));
    if (b.dataset.talclr) {
      TS.sc.atkLog = [];
      save();
      return panel();
    }
    if (b.dataset.tzreset && TS.selDraw) {
      TS.selDraw.tdone = false;
      save();
      return panel();
    }
    if (b.dataset.tquick) return G$.Quick.openFor(b.dataset.tquick);
    if (b.dataset.ttok) return G$.go('tokens');
    if (b.dataset.tgroup) return groupRoll();
    if (b.dataset.tmag && TS.sel) return swapMag(TS.sel, b.dataset.tmag);
    if (b.dataset.tmagnow && TS.sel && TS.sel.reload) {
      toast(await reloadDone(TS.sel));
      save();
      panel();
      return draw();
    }
    if (b.dataset.tvs && TS.sel) return versus(TS.sel);
    if (b.dataset.txp) return xpDialog();
    if (b.dataset.tgive && TS.sel) return give(TS.sel);
    if (b.dataset.tflgo) {
      const s = floorNext(Number(b.dataset.tflgo));
      return s ? goScene(s) : null;
    }
    if (b.dataset.tres && TS.sel) {
      const [k, d] = b.dataset.tres.split(':');
      return resCharTrack(chars[TS.sel.charId], k, Number(d));
    }
    const C = TS.sc.combat;
    if (b.dataset.tcstart) {
      C.on = true;
      C.round = 1;
      C.active = null;
      C.mode = C.mode || 'pass';
      // токен партии — общий инвентарь, а не участник боя
      C.list = TS.sc.tokens.filter(t => !t.party).map(t => ({ tid: t.id, side: t.charId || t.pc ? 'Игроки' : 'Противники', acted: false }));
      save();
      return panel();
    }
    if (b.dataset.tcend) {
      C.on = false;
      C.active = null;
      // бой окончен: начатые перезарядки заканчиваются, маневры снимаются
      for (const q of TS.sc.tokens) {
        delete q.man;
        if (q.reload) await reloadDone(q);
      }
      save();
      panel();
      return draw();
    }
    // Бросок инициативы одного участника. FoM2 — выбранный навык; GURPS — базовая скорость (у статиста — из поля «поправка»);
    // D&D и PF2e — d20 + инициатива с листа (D&D: «Инициатива», PF2e: «Восприятие») + поправка; статист — d20 + поправка.
    const rollInit = (r, quiet) => {
      const t = TS.sc.tokens.find(x => x.id === r.tid),
        ch = t && t.charId && chars[t.charId];
      if (!t) return;
      if (ch && ch.system === 'fom2' && TS.sysCache) {
        const sk = r.skill || 'Внимательность',
          v = FOM2.skills(TS.sysCache, ch.data)[sk] || 0;
        r.init = rollAny({ kind: 'fate', title: `${t.name}: инициатива (${sk})`, mod: v });
      } else if (ch && gurpsTok(t)) {
        // порядок хода GURPS: базовая скорость, при равенстве ЛВ, затем случай (Basic Set, с. 363)
        const dq = engOf(t).defOf(G$.Sys.now(ch.system), ch.data);
        r.init = Math.round((dq.bs * 100 + dq.dx / 100 + Math.random() / 1000) * 1000) / 1000;
        if (!quiet) toast(`${t.name}: ход по базовой скорости ${dq.bs} (при равенстве — по ЛВ ${dq.dx})`);
      } else if (!ch && (TS.sc.csys === 'gurps4' || TS.sc.tokens.some(q => q.charId && gurpsTok(q)))) {
        // статист в бою GURPS: базовая скорость — из поля «поправка» (пусто — 5)
        const bsv = Number(r.mod) || 5;
        r.init = Math.round((bsv * 100 + 0.1 + Math.random() / 1000) * 1000) / 1000;
        if (!quiet)
          toast(`${t.name}: ход по базовой скорости ${bsv}${r.mod ? '' : ' (впиши базовую скорость статиста в поле «±» рядом с ним)'}`);
      } else {
        let base = 0,
          what = '';
        if (ch) {
          const S = G$.Sys.now(ch.system),
            E = S && engOf(t);
          const L = E && E.checks ? E.checks(S, ch.data) : [],
            c = L.find(x => x.name === 'Инициатива') || L.find(x => x.name === 'Восприятие');
          if (c) {
            base = Number(c.v) || 0;
            what = c.name.toLowerCase();
          }
        }
        r.init = rollAny({ kind: 'd20', title: `${t.name}: инициатива${what ? ' (' + what + ')' : ''}`, mod: base + (Number(r.mod) || 0) });
      }
    };
    if (b.dataset.tcrollall) {
      // всем, у кого инициатива еще не брошена
      const left = C.list.filter(x => x.init == null && TS.sc.tokens.some(t => t.id === x.tid));
      if (!left.length) return toast('Инициатива уже есть у всех участников');
      for (const r of left) rollInit(r, true);
      toast('Инициатива брошена: ' + left.length);
      save();
      return panel();
    }
    if (b.dataset.tcroll) {
      rollInit(C.list.find(x => x.tid === b.dataset.tcroll));
      save();
      return panel();
    }
    if (b.dataset.tcact) {
      C.active = b.dataset.tcact;
      const t = TS.sc.tokens.find(x => x.id === C.active);
      if (t) centerOn(t);
      save();
      panel();
      return draw();
    }
    if (b.dataset.tcnext) {
      const cur = C.list.find(x => x.tid === C.active);
      if (cur) cur.acted = true;
      const order = combatOrder();
      const nx = order.find(x => !x.acted);
      if (!nx) {
        C.round++;
        tickConds();
        C.list.forEach(x => (x.acted = false));
        C.active = C.mode === 'init' ? (order[0] || {}).tid : null;
        toast(`Раунд ${C.round}`);
      } else if (C.mode === 'init') C.active = nx.tid;
      else C.active = null;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tcround) {
      C.round++;
      tickConds();
      C.list.forEach(x => (x.acted = false));
      C.active = null;
      save();
      panel();
      return draw();
    }
  }
  // поля ввода панелей: fin — значение введено окончательно (change), иначе идет набор (input)
  function onField(e, fin) {
    const t = e.target;
    if (t.dataset.tvf) return T.travel.field(t, fin);
    // выбор в списках общего инвентаря и «В партию» помнится: перерисовка панели не сбросит его на первый пункт
    if (t.dataset.tpi) return void (TS.partyItem = t.value);
    if (t.dataset.tpn) return void (TS.partyN = t.value);
    if (t.dataset.tvadd) return void (TS.tvAdd = t.value);
    if (t.dataset.tmk !== undefined) {
      TS.mKeep = t.checked;
    }
    if (t.dataset.tbelow) {
      ui.below = t.checked;
      if (ui.below) {
        const lo = floorNext(-1);
        if (lo) need(lo.tokens.map(q => q.charId).filter(Boolean)).then(draw);
      }
      return draw();
    }
    if (t.dataset.tmlinger) {
      ui.linger = Number(t.value);
      return;
    }
    if (t.dataset.tst) {
      TS.style[t.dataset.tst] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) || 1 : t.value;
      return;
    }
    // высоты: низ и верх стены или препятствия, высота света, высота над полом и рост токена; пусто — без значения
    if (t.dataset.th) {
      const o = TS.selLight || (TS.selWall && !TS.sel && !TS.selDraw ? TS.selWall : null) || TS.selDraw || TS.sel;
      if (!o) return;
      const k = t.dataset.th;
      if (t.value === '') delete o[k];
      else o[k] = Number(t.value);
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (t.dataset.tw && TS.selWall && !TS.sel && !TS.selDraw) {
      TS.selWall[t.dataset.tw] = t.checked;
      if (t.dataset.tw === 'door' && !t.checked) delete TS.selWall.open;
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (t.dataset.tau && TS.sel) {
      const [i, k] = t.dataset.tau.split('|');
      TS.sel.auras = TS.sel.auras || [];
      const a = (TS.sel.auras[i] = TS.sel.auras[i] || {});
      if (k === 'sq') a.sq = t.checked;
      else if (k === 'r') {
        if (t.value === '') delete a.r;
        else a.r = Math.max(0, Number(t.value));
      } else a[k] = k === 'op' ? Number(t.value) : t.value;
      save();
      return draw();
    }
    if (t.dataset.td && TS.selDraw) {
      TS.selDraw[t.dataset.td] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) || 1 : t.value;
      if (t.dataset.td === 'blocks' || TS.selDraw.blocks) TS.dirtyVis = true;
      save();
      if (t.dataset.td === 'trig') panel();
      return draw();
    }
    if (t.dataset.tcamp) {
      useCamp(t.value);
      save();
      panel();
      return fit();
    }
    if (t.dataset.tsmove && t.value) {
      TS.sc.camp = t.value === '-' ? '' : t.value;
      useCamp(TS.sc.camp);
      save();
      panel();
      toast('Сцена перенесена');
      return fit();
    }
    if (t.dataset.ttd && TS.sel) {
      TS.sel.tdef = t.value;
      return save();
    }
    if (t.dataset.ttl && TS.sel) {
      TS.sel.tloc = t.value;
      return save();
    }
    if (t.dataset.tqg) {
      const [id, i] = t.dataset.tqg.split('|'),
        B = G$.Lore.book(TS.store.camp),
        x = B && B.chron && (B.chron.threads || []).find(y => y.id === id);
      if (x && x.goals[i]) {
        x.goals[i].done = t.checked;
        G$.Lore.persist();
        ui.quests = true;
      }
      return;
    }
    if (t.dataset.ttman && TS.sel) {
      const q = t.dataset.ttman === 'a' ? TS.sel : TS.sc.tokens.find(x => x.id === TS.sel.tgt);
      if (q) {
        q.man = t.value;
        save();
        // цели оценки и прицеливания запоминаются: бонус добавится к следующей атаке по той же цели
        if (t.value === 'evaluate' || t.value === 'aim') {
          const k = t.value === 'aim' ? 'aimAt' : 'evalAt',
            same = q[k] && q[k].tgt === q.tgt,
            c = same ? q[k].n : 0;
          // одно и то же изменение приходит двумя событиями подряд — второй раз не считаем
          if (!(same && Date.now() - (q[k].at || 0) < 800)) q[k] = { tgt: q.tgt || '', n: Math.min(3, c + 1), at: Date.now() };
        }
        if (t.value && manText(t.value)) toast(`${q.name || 'Токен'}: ${MAN[t.value][0]} — ${manText(t.value)}`);
        draw();
      }
      return;
    }
    if (t.dataset.ttp && TS.sel) {
      const g2 = TS.sc.tokens.find(x => x.id === TS.sel.tgt);
      if (g2) {
        g2[t.dataset.ttp] = t.dataset.ttp === 'vuln' ? Number(t.value) || 1 : t.value;
        save();
      }
      return;
    }
    if (t.dataset.ttshots && TS.sel) {
      TS.sel.tshots = Math.max(1, Number(t.value) || 1);
      return save();
    }
    if (t.dataset.ttfd && TS.sel) {
      TS.sel.tfd = t.value;
      return save();
    }
    if (t.dataset.ttfk && TS.sel) {
      TS.sel.tfk = t.value;
      return save();
    }
    if (t.dataset.ttexd !== undefined && TS.sel) {
      TS.sel.texd = t.value;
      return save();
    }
    if (t.dataset.ttgcov && TS.sel) {
      TS.sel.tgcov = t.value;
      return save();
    }
    if (t.dataset.ttgcovdr && TS.sel) {
      TS.sel.tgcovdr = Math.max(0, Number(t.value) || 0);
      return save();
    }
    if (t.dataset.ttcov !== undefined && TS.sel) {
      TS.sel.tcov = t.value;
      return save();
    }
    if (t.dataset.ttflank !== undefined && TS.sel) {
      TS.sel.tflank = t.value;
      return save();
    }
    if (t.dataset.ttf && TS.sel) {
      const g = TS.sc.tokens.find(q => q.id === TS.sel.tgt);
      if (g) {
        g[t.dataset.ttf] = t.value === '' ? '' : Number(t.value) || 0;
        save();
      }
      return;
    }
    if (t.dataset.ttgt && TS.sel) {
      TS.sel.tgt = t.value;
      save();
      return panel();
    }
    if (t.dataset.ttsm && TS.sel) {
      const g = TS.sc.tokens.find(q => q.id === TS.sel.tgt);
      if (g) {
        g.sm = Number(t.value) || 0;
        save();
        if (fin) panel();
      }
      return;
    }
    if (t.dataset.tloot && TS.sel) {
      TS.sel.loot = t.value
        .split('\n')
        .map(l => l.split('|').map(v => v.trim()))
        .filter(p => p[0])
        .map(p => ({ name: p[0], qty: Math.max(1, Number(p[1]) || 1), price: Number(String(p[2] || '').replace(',', '.')) || 0 }));
      TS.sel.lootOpen = true;
      save();
      // при наборе панель не пересобирается, иначе поле теряет фокус и пустую строку
      return fin ? panel() : null;
    }
    if (t.dataset.tpwho) {
      TS.partyWho = t.value;
      TS.partyItem = null; // у другого персонажа другой список вещей
      return panel();
    }
    if (t.dataset.tlwho && TS.sel) {
      TS.sel.lootWho = t.value;
      return save();
    }
    if (t.dataset.tfogr) {
      TS.fogBrush.r = Math.max(0.5, Number(t.value) || 1);
      return draw();
    }
    if (t.dataset.tcuron) return setCurtain({ on: t.checked });
    // свечение и живой свет: строки (цвет, вид); скорость и сила идут через data-tl
    if (t.dataset.tlx && TS.selLight) {
      if (t.value) TS.selLight[t.dataset.tlx] = t.value;
      else delete TS.selLight[t.dataset.tlx];
      save();
      if (t.dataset.tlx === 'anim') panel();
      return draw();
    }
    // «пока внутри»: id состояния и его название (чтобы найти то же состояние у персонажа другой системы)
    if (t.dataset.tdstay && TS.selDraw) {
      const d = TS.selDraw;
      if (d.stay !== t.value) T.stayDrop(d);
      if (t.value) {
        d.stay = t.value;
        d.stayName = Conds.def(Conds.eng(TS.sc.csys), t.value).name;
      } else {
        delete d.stay;
        delete d.stayName;
      }
      return save();
    }
    if (t.dataset.twx) {
      const k = t.dataset.twx,
        w = (TS.sc.weather = TS.sc.weather || {});
      w[k] = k === 'n' ? Number(t.value) : t.value;
      if (!w.kind) delete TS.sc.weather;
      save();
      if (k === 'kind' && fin) panel();
      return draw();
    }
    // высота новых стен (низ и верх) — из строки инструмента «Стены»
    if (t.dataset.twdef) {
      TS.wallDef = TS.wallDef || {};
      if (t.value === '') delete TS.wallDef[t.dataset.twdef];
      else TS.wallDef[t.dataset.twdef] = Number(t.value);
      return;
    }
    if (t.dataset.tsel) {
      const k = t.dataset.tsel,
        v = t.value;
      if (k === 'wall') {
        TS.wallMode = v;
        TS.wallStart = null;
      }
      if (k === 'shape') TS.mShape = v;
      if (k === 'fogmode') TS.fogBrush.mode = v;
      if (k === 'fogshape') TS.fogBrush.shape = v;
      if (k === 'snap') TS.mSnap = v;
      if (k === 'draw') {
        TS.drawMode = v;
        TS.drag = null;
      }
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    if (t.id === 'tbFog') {
      TS.gmFog = t.checked;
      return draw();
    }
    if (t.id === 'tbPrev') {
      TS.preview = t.checked;
      return draw();
    }
    if (t.dataset.tdiag) {
      TS.sc.grid.diag = t.value;
      save();
      return draw();
    }
    if (t.dataset.tcsys) {
      TS.sc.csys = t.value;
      save();
      panel();
      return draw();
    }
    // команда выполняется по Enter (change), а не на каждую клавишу
    if (t.dataset.tcmd) {
      if (!fin) return;
      const v = t.value;
      t.value = '';
      return v.trim() ? command(v) : null;
    }
    if (t.dataset.tfloor) {
      TS.sc.floor = Number(t.value) || 0;
      save();
      return fin ? panel() : null;
    }
    if (t.dataset.ts) {
      TS.sc[t.dataset.ts] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
      TS.dirtyVis = true;
      save();
      if (t.dataset.ts === 'name' && fin) panel();
      if (t.dataset.ts === 'outdoor') {
        T.syncSun();
        panel();
      }
      if (t.dataset.ts === 'fogMan' && t.checked && TS.tool !== 'fog')
        toast('Открывай и закрывай области инструментом «Туман вручную» (F)');
      return draw();
    }
    if (t.dataset.tg) {
      const v = ['size', 'unit', 'alpha'].includes(t.dataset.tg) ? Number(t.value) || 0 : t.value;
      if (t.dataset.tg === 'size' && v < 10) return;
      const old = TS.sc.grid.size;
      // маска тумана пересоздается под новый размер из сохраненной картинки — сначала записать свежую
      if (TS.manC && t.dataset.tg === 'size') TS.sc.fogMask = T.fog.maskURL();
      TS.sc.grid[t.dataset.tg] = v;
      if (t.dataset.tg === 'size' && !TS.sc.map) {
        TS.sc.w = Math.round(TS.sc.w / old) * v;
        TS.sc.h = Math.round(TS.sc.h / old) * v;
      }
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (t.dataset.tsz && fin) {
      if (TS.manC) TS.sc.fogMask = T.fog.maskURL();
      const n = Math.max(5, Number(t.value) || 5);
      TS.sc[t.dataset.tsz] = n * TS.sc.grid.size;
      TS.expC = TS.visC = null;
      TS.dirtyVis = true;
      save();
      return fit();
    }
    if (t.dataset.tl && TS.selLight) {
      TS.selLight[t.dataset.tl] = Number(t.value) || 0;
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (TS.sel && t.dataset.tt) {
      TS.sel[t.dataset.tt] = t.type === 'checkbox' ? t.checked : t.dataset.tt === 'size' ? Math.max(0.5, Number(t.value) || 1) : t.value;
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (TS.sel && (t.dataset.tb2 || t.dataset.tb3)) {
      const k = t.dataset.tb2 ? 'b2' : 'b3',
        f = t.dataset.tb2 || t.dataset.tb3;
      TS.sel[k] = TS.sel[k] || { v: 0, max: 0 };
      TS.sel[k][f] = Number(t.value) || 0;
      save();
      return draw();
    }
    if (TS.sel && t.dataset.thp) {
      TS.sel.hp = TS.sel.hp || { v: 0, max: 0 };
      TS.sel.hp[t.dataset.thp] = Number(t.value) || 0;
      save();
      return draw();
    }
    if (TS.sel && t.dataset.tv) {
      TS.sel.vision = TS.sel.vision || {};
      TS.sel.vision[t.dataset.tv] = Number(t.value) || 0;
      TS.dirtyVis = true;
      save();
      return draw();
    }
    if (TS.sel && t.dataset.tlt) {
      TS.sel.light = TS.sel.light || {};
      TS.sel.light[t.dataset.tlt] = Number(t.value) || 0;
      TS.dirtyVis = true;
      save();
      return draw();
    }
    const C = TS.sc.combat;
    if (t.dataset.tcmode && fin) {
      C.mode = t.value;
      save();
      return panel();
    }
    if (t.dataset.tcside && fin) {
      C.list.find(x => x.tid === t.dataset.tcside).side = t.value;
      save();
      return;
    }
    if (t.dataset.tcmod) {
      const r = C.list.find(x => x.tid === t.dataset.tcmod);
      if (r) r.mod = t.value === '' ? null : Number(t.value);
      return save();
    }
    if (t.dataset.tcinit) {
      C.list.find(x => x.tid === t.dataset.tcinit).init = t.value === '' ? null : Number(t.value);
      save();
      return;
    }
    if (t.dataset.tcsk && fin) {
      C.list.find(x => x.tid === t.dataset.tcsk).skill = t.value;
      save();
      return;
    }
  }
  return { onClick, onField };
}
export { makeEvents };
