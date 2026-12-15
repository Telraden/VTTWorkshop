import { TS, tField, combatOrder, dropToken, netMine, netOwn, can } from './table-state.js';
import { G$, bus } from './reg.js';
import { $, Basket, askText, clone, imgX, rollAny, toast, uid, askOk } from './util.js';
import { Enc } from './table-enc.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { MAN, manText, postOn } from './combat.js';
import { PHASES } from './table-sky.js';
import { HouseGen } from './house-gen.js';
import { combatSide, charSide } from './token-side.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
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
  // стол игрока в сетевой игре: разрешенные кнопки (как права игрока в Foundry); остальное делает ведущий
  const NETP_OK =
    /^(ttab|tui|tfit|thot|ttool|tsubm|tatk|ttgt|tman|tdef|tloc|tcov|tshots|tcroll|tcnext|tcnext2|tcgo|tcping|tcsk|hslot|hset|thbsk|tactpick|tactup|tactplace|tactme|topen|tquick|tmini|tcfg|tptake|tpput|tpopen|ttokpick)$/;
  // панель «Добавить на сцену» слева: закрывается щелчком по карте, сменой инструмента и щелчком мимо нее
  function closeLeft() {
    if (!ui.left) return;
    ui.left = false;
    const l = $('.tb-l', TS.root);
    if (l) l.hidden = true;
    const bt = $('[data-tui="left"]', TS.root);
    if (bt) bt.classList.remove('on');
    leftCls();
  }
  // открыта ли панель «Добавить на сцену» — класс у стола (телефон: нижняя шторка прячется, ux-table.css)
  function leftCls() {
    const tb = TS.root && $('.tb', TS.root);
    if (tb) tb.classList.toggle('l-open', !!ui.left);
  }
  // выбрать токен из списка (без мыши): выделение, мини-лист и вкладка, как щелчок; menu — сразу круговое меню
  function tokPick(id, menu) {
    const t = TS.sc.tokens.find(q => q.id === id);
    if (!t) return;
    TS.sel = t;
    TS.multi = [];
    TS.selLight = null;
    TS.selDraw = null;
    TS.selWall = null;
    if (T.centerOn) T.centerOn(t);
    if (menu && T.hud && !TS.player && TS.ui.hudOn !== false) {
      panel();
      draw();
      T.hud.open(t);
      const f = TS.root.querySelector('.tb-hud button');
      if (f) f.focus();
      return;
    }
    if (T.mini && (TS.ui.autoTok === true || T.mini.shown()) && (!TS.player || t.charId || netOwn(t))) T.mini.open(t);
    panel();
    draw();
    // фокус остается на кнопке этого токена (список перерисован)
    const nb = TS.root.querySelector(`[data-ttokpick="${CSS.escape(id)}"]`);
    if (nb) nb.focus();
  }
  // Shift+F10 и клавиша меню на кнопке токена в списке — круговое меню
  document.addEventListener('keydown', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-ttokpick]');
    if (!b || !(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
    e.preventDefault();
    tokPick(b.dataset.ttokpick, true);
  });
  // панель «Добавить на сцену» можно перетащить за заголовок; место запоминается
  document.addEventListener('pointerdown', e => {
    const hd = e.button === 0 && e.target.closest && e.target.closest('.tb.fv .tb-l > h3:first-child');
    if (!hd) return;
    const l = hd.parentElement,
      box = l.offsetParent || l.parentElement,
      R = box.getBoundingClientRect(),
      r = l.getBoundingClientRect(),
      dx = e.clientX - r.left,
      dy = e.clientY - r.top;
    e.preventDefault();
    const mv = ev => {
      const x = Math.max(0, Math.min(R.width - r.width, ev.clientX - R.left - dx)),
        y = Math.max(0, Math.min(R.height - 40, ev.clientY - R.top - dy));
      l.style.left = x + 'px';
      l.style.top = y + 'px';
      ui.lpos = [Math.round(x), Math.round(y)];
    };
    const up = () => {
      removeEventListener('pointermove', mv);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', mv);
    addEventListener('pointerup', up);
  });
  document.addEventListener(
    'pointerdown',
    e => {
      if (!ui.left || !TS.root || !TS.root.isConnected) return;
      const l = $('.tb-l', TS.root);
      if (!l || l.hidden || l.contains(e.target) || e.target.closest('[data-tui="left"],[data-tfirst]')) return;
      // перетаскивание из панели на карту начинается внутри панели — сюда не попадает
      if (TS.root.contains(e.target) || e.target === TS.cv) closeLeft();
    },
    true
  );
  // картинка с диска, уменьшенная до size точек по большей стороне (WebP); не вышло — null
  function shrinkImg(src, size) {
    return new Promise(res => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, size / Math.max(im.width, im.height)),
          c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k));
        c.height = Math.max(1, Math.round(im.height * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        let out = c.toDataURL('image/webp', 0.85);
        if (out.length > 62000) out = c.toDataURL('image/webp', 0.6);
        res(out.length > 62000 ? null : out);
      };
      im.onerror = () => res(null);
      im.src = src;
    });
  }
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    // копия журнала атак во вкладке «Бой» (свои имена полей, чтобы не путать с журналом во «Выбранном»)
    for (const k of ['undolast', 'undo', 'alclr', 'fadj']) if (b.dataset['tc' + k] !== undefined) b.dataset['t' + k] = b.dataset['tc' + k];
    // список токенов сцены во «Выбранном»: выбор с клавиатуры — как щелчок по токену
    if (b.dataset.ttokpick) return tokPick(b.dataset.ttokpick, false);
    if (TS.netp) {
      const keys = Object.keys(b.dataset).filter(k => /^[th]/.test(k)),
        look = (b.dataset.timg || b.dataset.timglib) && can('look', TS.sel);
      if (keys.length && !look && !keys.some(k => NETP_OK.test(k))) return toast('Это делает ведущий');
      if (b.dataset.ttool && !can('tool:' + b.dataset.ttool)) return toast('Это делает ведущий');
      // лист со стола — только своего персонажа
      if ((b.dataset.topen || b.dataset.tquick) && (b.dataset.topen || b.dataset.tquick) !== TS.netChar)
        return toast('Лист чужого персонажа открывает ведущий');
      // бросок инициативы — только за свои строки трекера
      if (b.dataset.tcroll) {
        const r = TS.sc.combat && TS.sc.combat.list.find(x => x.tid === b.dataset.tcroll || x.id === b.dataset.tcroll);
        const t = r && TS.sc.tokens.find(q => q.id === r.tid);
        if (r && !netMine(t)) return toast('Инициативу этого участника бросает ведущий');
      }
      // «Следующий» у игрока — закончить свой ход: ведущий передаст ход дальше
      // отложить ход: участник пропускает очередь, пока не вступит («Вступить сейчас» — ходит перед текущим)
      if (b.dataset.tcdelay) {
        for (const x of T.initGroup(b.dataset.tcdelay)) x.delayed = true;
        const nb = document.createElement('button');
        nb.dataset.tcnext = '1';
        await onClick({ target: nb });
        for (const x of T.initGroup(b.dataset.tcdelay)) x.acted = false;
        save();
        return panel();
      }
      if (b.dataset.tcjoin) {
        const cur = C.list.find(x => x.tid === C.active);
        for (const x of T.initGroup(b.dataset.tcjoin)) {
          delete x.delayed;
          if (cur && cur.init != null && x.init != null) x.init = Number(cur.init) + 0.001;
        }
        C.active = b.dataset.tcjoin;
        turnStart(C.active);
        save();
        panel();
        const t = TS.sc.tokens.find(x => x.id === C.active);
        return toast(`${(t && t.name) || 'Токен'} вступает и ходит перед текущим`);
      }
      if (b.dataset.tcnext || b.dataset.tcnext2) {
        const A = TS.sc.combat && TS.sc.combat.active && TS.sc.tokens.find(q => q.id === TS.sc.combat.active);
        if (!A || !netMine(A)) return toast('Ход передает ведущий — сейчас ход не твоего токена');
        if (Net.has('turn')) Net.send('turn', { tokenId: A.id });
        return toast('Ход закончен — ведущий передаст его дальше');
      }
    }
    // список сцен слева сверху: открыть или свернуть
    if (b.dataset.tsnav) return T.snav.toggle();
    // стихия эффекта (строка инструмента «Эффекты»)
    if (b.dataset.tvfxel) {
      TS.vfx = TS.vfx || { k: 'cone', el: 'fire', r: 2 };
      TS.vfx.el = b.dataset.tvfxel;
      $('.tb-sub', TS.root).innerHTML = subBar();
      return;
    }
    // активный слой (как в Roll20): выбор сбрасывается, выбирать можно только объекты этого слоя
    if (b.dataset.tlayer) {
      TS.layer = b.dataset.tlayer;
      TS.sel = TS.selDraw = null;
      TS.multi = [];
      TS.root.querySelectorAll('[data-tlayer]').forEach(x => {
        x.classList.toggle('on', x.dataset.tlayer === TS.layer);
        x.setAttribute('aria-pressed', x.dataset.tlayer === TS.layer);
      });
      toast({ tok: 'Слой токенов', gm: 'Слой ведущего: игроки его не видят', map: 'Слой карты', fore: 'Передний план' }[TS.layer]);
      panel();
      return draw();
    }
    // перенести выбранное на другой слой (поле «Слой» у токена, рисунка или группы)
    if (b.dataset.tmovelay) {
      const L = b.dataset.tmovelay,
        G = TS.multi.length ? TS.multi : TS.sel ? [TS.sel] : [],
        D = TS.selDraw ? [TS.selDraw] : [];
      for (const t of G)
        if (L === 'tok') delete t.layer;
        else t.layer = L;
      for (const d of D) {
        if (L === 'map') delete d.layer;
        else d.layer = L;
        if (L === 'gm') d.gm = true;
        else delete d.gm;
      }
      TS.sel = TS.selDraw = null;
      TS.multi = [];
      TS.dirtyVis = true;
      save();
      push();
      panel();
      draw();
      return toast(`Перенесено на слой: ${{ tok: 'токены', gm: 'ведущего', map: 'карты', fore: 'передний план' }[L]}`);
    }
    if (b.dataset.ttool) {
      // «Линейка» в группе «Токены» — инструмент шаблонов с формой «линия»
      if (b.dataset.tsubm) TS.mShape = b.dataset.tsubm;
      return setTool(b.dataset.ttool);
    }
    // разделы настроек сцены во вкладке «Сцены»
    if (b.dataset.tsctab) {
      ui.scTab = b.dataset.tsctab;
      T.side.saveUi();
      return panel();
    }
    // звуки на карте: убрать, добавить файл, выключить у себя
    if (b.dataset.tsnd && T.amb) return T.amb.onClick(b);
    // быстрые настройки сцены — компактное окно у кнопки
    if (b.dataset.tscq) return T.menus.scene(b);
    // панель быстрых действий: показать или спрятать
    if (b.dataset.thot) {
      ui.hot = ui.hot === false;
      b.classList.toggle('on', ui.hot !== false);
      T.side.saveUi();
      T.layout();
      return T.side.render('settings');
    }
    // боевые встречи сцены: следующая и предыдущая, новая, переименовать, убрать
    if (b.dataset.tenc) {
      const k = b.dataset.tenc,
        L = Enc.list(),
        c = L.find(x => x.cur) || L[0];
      if (k === 'prev' || k === 'next') Enc.cycle(k === 'next' ? 1 : -1);
      else if (k === 'add') {
        const e = Enc.add();
        toast(`Новая встреча: «${e.name}». Прежняя отложена, к ней можно вернуться`);
      } else if (k === 'ren') {
        const n = await askText('Название встречи', c.name);
        if (!n) return;
        Enc.rename('', n);
      } else if (k === 'del') {
        // без вопроса: встреча живет в сцене, Ctrl+Z возвращает ее вместе с очередью и маневрами
        const many = L.length > 1;
        for (const q of TS.sc.tokens) delete q.man;
        Enc.remove('');
        toast(many ? `Встреча «${c.name}» убрана. Ctrl+Z — вернуть` : 'Бой очищен. Ctrl+Z — вернуть');
      }
      save();
      panel();
      return draw();
    }
    if (b.dataset.twreveal && TS.selWall) {
      delete TS.selWall.secret;
      TS.dirtyVis = true;
      save();
      panel();
      toast('Тайная дверь показана игрокам: теперь это обычная дверь');
      return draw();
    }
    // боковая панель: вкладки, свернуть; персонажи, журналы, справочник, настройки стола
    if (T.side && (await T.side.onClick(b))) return T.side.saveUi();
    if (T.notes && T.notes.click(b)) return;
    // карточка пустой сцены: «Добавить токены» открывает панель «Добавить на сцену» (повторно не закрывает)
    if (b.dataset.tfirst === 'add') {
      ui.left = true;
      $('.tb-l', TS.root).hidden = false;
      const bt = $('[data-tui="left"]', TS.root);
      if (bt) bt.classList.add('on');
      return leftCls();
    }
    // картинка сверху для предмета обстановки
    if (b.dataset.tptop !== undefined && TS.sel && TS.sel.prop) {
      if (b.dataset.tptop) TS.sel.prop.top = b.dataset.tptop;
      else delete TS.sel.prop.top;
      save();
      panel();
      return draw();
    }
    // смена инструмента закрывает панель «Добавить на сцену»
    if (b.dataset.ttool && ui.left) closeLeft();
    if (b.dataset.tui) {
      const k = b.dataset.tui;
      ui[k] = !ui[k];
      b.classList.toggle('on', ui[k]);
      if (k === 'left') {
        $('.tb-l', TS.root).hidden = !ui.left;
        leftCls();
      }
      return;
    }
    if (b.dataset.tvis && G$.TableVision && G$.TableVision.onSettings(b, TS.sc)) return panel();
    // сцены и окно игроков: глаз — игроки могут выбрать сцену сами; «Позвать всех сюда» — окно игроков переходит на сцену
    if (b.dataset.tsvis) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tsvis);
      if (!s) return;
      s.plVis = !s.plVis;
      save();
      toast(s.plVis ? `«${s.name}»: игроки могут выбрать эту сцену` : `«${s.name}»: скрыта от игроков`);
      return panel();
    }
    if (b.dataset.tspull) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tspull);
      if (!s) return;
      TS.store.plScene = s === TS.sc ? '' : s.id;
      TS.store.plPull = Date.now();
      await need(s.tokens.map(t => t.charId).filter(Boolean));
      save();
      toast(`Окно игроков: «${s.name}»`);
      return panel();
    }
    if (b.dataset.tsfollow) {
      TS.store.plScene = '';
      TS.store.plPull = Date.now();
      save();
      toast('Окно игроков следует за ведущим');
      return panel();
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
    // пауза игры (как в Foundry): у игроков стоит движение и двери, у всех надпись по центру
    if (b.dataset.tpause) {
      TS.sc.paused = !TS.sc.paused;
      if (!TS.sc.paused) delete TS.sc.paused;
      b.classList.toggle('on', !!TS.sc.paused);
      save();
      draw();
      return toast(TS.sc.paused ? 'Пауза: игроки ждут' : 'Игра продолжается');
    }
    // цели из шаблона области: все, кого задевает последний шаблон
    if (b.dataset.tmtgt) {
      const tp = (TS.sc.templates || []).at(-1);
      if (!tp || !T.inTpl) return;
      const L = TS.sc.tokens.filter(k => !k.hidden && T.inTpl(tp, ...T.tc(k)));
      TS.tgts = L.map(k => k.id);
      draw();
      return toast(L.length ? `Цели: ${L.map(k => k.name || 'токен').join(', ')}` : 'Шаблон никого не задевает');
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
    // все стены сцены разом (двери и окна — те же стены: sc.walls); Ctrl+Z возвращает одним шагом
    if (b.dataset.twclear) {
      const W = TS.sc.walls,
        nd = W.filter(w => w.door).length,
        nw = W.filter(w => !w.door && w.kind === 'window').length;
      if (!W.length) return toast('Стен на сцене нет');
      const parts = [`стен ${W.length - nd - nw}`, nw ? `окон ${nw}` : '', nd ? `дверей ${nd}` : ''].filter(Boolean).join(', ');
      if (!(await askOk(`Удалить все стены и двери на этой сцене (${W.length} шт.: ${parts})? Вернуть — Ctrl+Z.`))) return;
      TS.sc.walls = [];
      TS.selWall = null;
      TS.wallStart = null;
      TS.dirtyVis = true;
      save();
      toast(`Удалено: ${parts}. Вернуть — Ctrl+Z`);
      if (T.setTool) T.setTool(TS.tool);
      panel();
      return draw();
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
      const src = await api.imgPick({ ref: true });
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
    // настройки сцены — отдельным видом вкладки «Сцены»; чужая сцена сначала открывается
    if (b.dataset.tsset) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tsset);
      if (!s) return;
      ui.scView = 'set';
      if (s !== TS.sc) return goScene(s);
      return panel();
    }
    if (b.dataset.tsback) {
      ui.scView = '';
      return panel();
    }
    // время суток одним щелчком (мини-панель «Атмосфера»)
    if (b.dataset.tphase) {
      const P = (PHASES.find(x => x[0] === b.dataset.tphase) || [])[2];
      if (!P) return;
      for (const [k, v] of Object.entries(P))
        if (v === null) delete TS.sc[k];
        else TS.sc[k] = v;
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    if (b.dataset.tsnew) {
      const s = blankScene('Сцена ' + (TS.store.scenes.filter(inCampScene).length + 1), TS.store.camp);
      TS.store.scenes.push(s);
      // новая сцена сразу открывается в настройках (как в Foundry): название, карта, сетка
      if (!ui.scBoth) ui.scView = 'set';
      return goScene(s);
    }
    // удаление сцены прямо из списка (корзина в строке сцены)
    if (b.dataset.tsrm) {
      const sc = TS.store.scenes.find(s => s.id === b.dataset.tsrm);
      if (!sc) return;
      if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена: эту удалить нельзя');
      if (!(await askOk(`Удалить сцену «${sc.name}»? Токены, рисунки и стены на ней пропадут.`))) return;
      const was = sc === TS.sc;
      TS.store.scenes = TS.store.scenes.filter(s => s !== sc);
      if (was) {
        useCamp(TS.store.camp);
      }
      save();
      panel();
      if (was) fit();
      return toast(`Сцена «${sc.name}» удалена`);
    }
    if (b.dataset.tsdel) {
      if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена');
      if (!(await askOk(`Удалить сцену «${TS.sc.name}»?`))) return;
      TS.store.scenes = TS.store.scenes.filter(s => s !== TS.sc);
      useCamp(TS.store.camp);
      save();
      panel();
      return fit();
    }
    if (b.dataset.tmap) {
      // карта — сразу файлом (main.js img:pick, ref): в данных стола ссылка, а не десятки мегабайт
      const src = await api.imgPick({ ref: true });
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
    // сброс разведанного — без вопроса: Ctrl+Z возвращает (table-vision.js resetExplored)
    if (b.dataset.tfogreset) {
      G$.TableVision.resetExplored(TS.sc);
      return toast('Туман сброшен. Ctrl+Z — вернуть');
    }
    if (b.dataset.taddc) {
      await need([b.dataset.taddc]);
      const c = chars[b.dataset.taddc];
      if (!c) return toast('Персонаж не найден');
      return addToken({ name: c.name || 'Персонаж', charId: c.id, size: Number((c.token || {}).size) || 1, ...charSide(c) });
    }
    // токен партии: один на сцене; если уже есть — просто выбрать его
    if (b.dataset.tfoe) return G$.FoeMaker && G$.FoeMaker.open();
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
    if (b.dataset.tpc && G$.PartyMoney) return G$.PartyMoney.click(b, { panel });
    if (b.dataset.tpput && TS.sel) return T.partyPut();
    if (b.dataset.tpmadd) return T.partyMember((tField('[data-tpmw]') || {}).value, true);
    if (b.dataset.tpmdel) return T.partyMember(b.dataset.tpmdel, false);
    if (b.dataset.tptake !== undefined && TS.sel) return T.partyTake(Number(b.dataset.tptake));
    // статисты: сколько — из поля «×», хиты и защита — из «Новые статисты этой сцены», номер — следующий после самого большого
    if (b.dataset.taddn) return T.multi.addMooks(TS.addN || 1);
    if (b.dataset.tmook) {
      const m = (TS.mooks || []).find(x => x.id === b.dataset.tmook);
      return m ? T.multi.addMooks(TS.addN || 1, null, m) : null;
    }
    if (b.dataset.tmookx) return T.multi.dropMook(b.dataset.tmookx);
    if (b.dataset.tmooksave && TS.sel) return T.multi.saveMook(TS.sel);
    if (b.dataset.tmooksync && TS.sel) {
      const n = T.multi.syncMook(TS.sel);
      if (n < 0) return toast('Заготовка этого статиста не найдена: сохрани токен заготовкой заново', 'bad');
      save();
      panel();
      draw();
      return toast(n ? `Обновлено из заготовки: полей ${n}` : 'Статист уже совпадает с заготовкой');
    }
    if (b.dataset.tgm) return T.multi.groupAct(b.dataset.tgm);
    if (b.dataset.tundolast) return T.undoLast();
    if (b.dataset.tcpick) {
      const q = TS.sc.tokens.find(x => x.id === b.dataset.tcpick);
      if (!q) return;
      // строка выбранного токена повторно — снять выбор (ui-select.js, решение автора 15.12.2026)
      if (TS.sel === q && !(TS.multi || []).length) {
        TS.sel = null;
        draw();
        return panel();
      }
      TS.sel = q;
      TS.multi = [];
      centerOn(q);
      return panel();
    }
    if (b.dataset.tdel && TS.sel) {
      dropToken(TS.sel);
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    // «Убрать выбранные» у группы света или стен — как Delete на столе (table-input.js)
    if (b.dataset.tgrpdel) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      return;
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
      const src0 = await api.imgPick();
      // игрок по сети: картинка уменьшается до 256 точек, иначе правка не пройдет к ведущему (предел сообщения 64 КБ)
      const src = src0 && TS.netp ? await shrinkImg(src0, 256) : src0;
      if (src) {
        TS.sel.img = src;
        save();
        draw();
      }
      return;
    }
    if (b.dataset.topen) {
      // лист из ростера и партии — вкладкой в фоне: стол остается на месте (Ctrl+Shift+щелчок — перейти сразу)
      if (G$.Tabs && G$.Tabs.openBg) {
        if (G$.flushAll) await G$.flushAll({ final: false });
        return G$.Tabs.openBg({ view: 'char', charId: b.dataset.topen, tab: 'sheet' });
      }
      return G$.go('char', { charId: b.dataset.topen, tab: 'sheet', char: null });
    }
    if (TS.sel && (b.dataset.cnd || b.dataset.cndadd !== undefined)) {
      const ch = TS.sel.charId && chars[TS.sel.charId];
      Conds.click(b, Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : TS.sel, async () => {
        if (ch) await Chars.save(ch);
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
        ch = chars[TS.sel.lootWho || (tField('[data-tlwho]') || {}).value];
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
      await Chars.save(ch);
      x.qty = (Number(x.qty) || 1) - 1;
      if (x.qty <= 0) TS.sel.loot.splice(i, 1);
      save();
      panel();
      if (G$.CampLog)
        G$.CampLog.add(
          'loot',
          `${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ' (куплено за ' + x.price + ' ' + G$.Shop.unit(S) + ')' : ''}`,
          { who: ch.name, item: x.name }
        );
      return toast(`${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ', оплачено ' + x.price + ' ' + G$.Shop.unit(S) : ''}`);
    }
    if (b.dataset.ttb && TS.sel) {
      const r = targetCalc(TS.sel);
      if (!r) return;
      const nm = r.g.name || 'цель';
      if (b.dataset.ttb === 'r') {
        Basket.add(`Дальность до «${nm}»`, r.range);
        if (r.sm) Basket.add('Размер цели', r.sm);
        // поза цели — только по торсу, паху и ногам (Basic Set, с. 548)
        if (r.post && postOn(TS.sel.tloc)) Basket.add('Цель ' + r.post[0], r.post[1]);
      } else Basket.add(TS.sc.relSM ? 'Разница размеров' : 'Размер цели', r.smM);
      return toast('Модификаторы по цели добавлены к следующему броску');
    }
    if (b.dataset.tatk !== undefined && TS.sel) {
      // цели, отмеченные клавишей T, — атака по каждой; без них — по цели из списка
      const A = TS.sel,
        M = T.markedTargets(A);
      if (!M.length) return attack(A, Number(b.dataset.tatk));
      const keep = A.tgt;
      for (const g of M) {
        A.tgt = g.id;
        await attack(A, Number(b.dataset.tatk));
      }
      A.tgt = M.length === 1 ? M[0].id : keep || M[0].id;
      save();
      return panel();
    }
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
    if (b.dataset.tquick)
      return T.mini && TS.sel && TS.sel.charId === b.dataset.tquick ? T.mini.open(TS.sel) : G$.Quick.openFor(b.dataset.tquick);
    if (b.dataset.tmini && TS.sel) return T.mini && T.mini.open(TS.sel);
    if (b.dataset.tcfg && TS.sel) return T.tokCfg && T.tokCfg.open(TS.sel);
    if (b.dataset.ttok) return G$.go('tokens');
    if (b.dataset.tgroup) return groupRoll(b);
    if (b.dataset.tmag && TS.sel) return swapMag(TS.sel, b.dataset.tmag);
    if (b.dataset.tmagnow && TS.sel && TS.sel.reload) {
      toast(await reloadDone(TS.sel));
      save();
      panel();
      return draw();
    }
    if (b.dataset.tvs && TS.sel) return versus(TS.sel, b);
    if (b.dataset.txp) return xpDialog(b);
    if (b.dataset.tgive && TS.sel) {
      // на пол или в контейнер рядом — table-items.js
      const w = (tField('[data-tgvw]') || {}).value || '';
      if (w === '@floor' || w.startsWith('@c:'))
        return T.items.give(
          TS.sel,
          TS.chars[TS.sel.charId],
          Number((tField('[data-tgvi]') || {}).value),
          Number((tField('[data-tgvn]') || {}).value) || 1,
          w === '@floor' ? '@floor' : w.slice(3)
        );
      return give(TS.sel);
    }
    // перевернуть или поставить стол, лавку, стул
    if (b.dataset.tflip && TS.sel && TS.sel.prop) {
      TS.sel.prop.flip = !TS.sel.prop.flip;
      if (!TS.sel.prop.flip) delete TS.sel.prop.flip;
      save(true);
      push();
      panel();
      toast(TS.sel.prop.flip ? `${TS.sel.name} перевернут: низкое укрытие` : `${TS.sel.name} снова стоит`);
      return draw();
    }
    // вещь из контейнера — убрать
    if (b.dataset.tcontx && TS.sel && TS.sel.items) {
      TS.sel.items.splice(Number(b.dataset.tcontx), 1);
      save();
      push();
      return panel();
    }
    // предмет обстановки — в центр видимой части карты, на слой карты
    if (b.dataset.tpropadd) {
      const [cx, cy] = T.viewCenter(),
        c = cell(),
        t = T.props.make(b.dataset.tpropadd, Math.round(cx / c) * c, Math.round(cy / c) * c);
      if (!t) return;
      TS.sc.tokens.push(t);
      TS.layer = 'map';
      TS.root.querySelectorAll('[data-tlayer]').forEach(x => x.classList.toggle('on', x.dataset.tlayer === 'map'));
      TS.sel = t;
      save();
      push();
      panel();
      toast(`${t.name}: на слое карты`);
      return draw();
    }
    // построить дом в выбранной области: комнаты, стены с дверями, полы и мебель
    if (b.dataset.thouse && TS.selDraw) {
      const B = T.bbox(TS.selDraw),
        Hh = HouseGen.buildHouse(TS.houseK || 'house', B, cell(), {
          style: TS.furnS || 'wood',
          wall: TS.houseW || 'wood',
          seed: Date.now(),
        });
      if (!Hh.rooms.length) return toast('Область мала для дома', 'bad');
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      TS.sc.drawings.unshift(...Hh.drawings);
      TS.sc.walls.push(...Hh.walls);
      TS.sc.tokens.push(...Hh.tokens);
      TS.selDraw = null;
      TS.dirtyVis = true;
      save();
      push();
      panel();
      draw();
      return toast(
        `Построено: комнат ${Hh.rooms.length} (${Hh.rooms.map(r => HouseGen.TYPES[r.type][0].toLowerCase()).join(', ')}), предметов ${Hh.tokens.length}`
      );
    }
    // расставить обстановку в выбранной области по правилам типа комнаты
    if (b.dataset.tfurn && TS.selDraw) {
      const B = T.bbox(TS.selDraw),
        doors = TS.sc.walls.filter(w => w.door).map(w => ({ x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 })),
        L = HouseGen.furnishRoom(TS.furnK || 'hall', B, cell(), { style: TS.furnS || 'wood', doors, seed: Date.now() });
      if (!L.length) return toast('Не поместилось: комната слишком мала', 'bad');
      TS.sc.tokens.push(...L);
      save();
      push();
      draw();
      return toast(`Расставлено: ${L.length}. Предметы — на слое карты`);
    }
    if (b.dataset.tflgo) {
      const s = floorNext(Number(b.dataset.tflgo));
      return s ? goScene(s) : null;
    }
    if (b.dataset.tres && TS.sel) {
      const [k, d] = b.dataset.tres.split(':');
      return resCharTrack(chars[TS.sel.charId], k, Number(d));
    }
    const C = TS.sc.combat;
    // добавить в бой выбранные токены (боя нет — он начинается с ними)
    if (b.dataset.tcaddsel) {
      const G = T.multi.group().filter(t => !t.party);
      if (!G.length) return toast('Выбери токены на карте: щелчок, Shift+щелчок или рамка', 'bad');
      if (!C.on) {
        C.on = true;
        C.round = 1;
        C.active = null;
        C.mode = T.defaultMode();
        C.list = [];
      }
      let n = 0;
      for (const t of G)
        if (!C.list.some(x => x.tid === t.id)) {
          C.list.push({ tid: t.id, side: combatSide(t), acted: false });
          n++;
        }
      toast(n ? `В бой добавлено: ${n}` : 'Выбранные уже в бою');
      save();
      return panel();
    }
    // строка боя: перейти к токену; метка на нем для всех (в сетевой игре — и у игроков)
    if (b.dataset.tcgo || b.dataset.tcping) {
      const t = TS.sc.tokens.find(x => x.id === (b.dataset.tcgo || b.dataset.tcping));
      if (!t) return;
      centerOn(t);
      if (b.dataset.tcping) {
        const [x, y] = T.tc(t);
        if (G$.Table && G$.Table.mark) G$.Table.mark({ x, y, sid: TS.sc.id, name: TS.netName || '', color: TS.netColor || '' });
        if (Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc.id });
      }
      return;
    }
    // пропуск времени кампании: календарь сдвигается для всех, темнота и погода по календарю обновляются
    if (b.dataset.tskip) {
      if (!T.travel || !T.travel.addHours) return;
      const h = Number(b.dataset.tskip) || 0;
      await T.travel.addHours(h);
      // часы сцены: истекшие по времени состояния снимаются (turn.js)
      bus.emit('timePass', { min: h * 60, src: 'skip' });
      if (T.syncSun) await T.syncSun();
      return toast(`Прошло: ${h < 1 ? Math.round(h * 60) + ' мин' : h + ' ч'}`);
    }
    // привязка к токену: соседние свет и рисунки, выбранные вместе токены; или отвязать
    if (b.dataset.tatt && TS.sel) {
      const t = TS.sel;
      if (b.dataset.tatt === 'clear') delete t.att;
      else {
        const [cx, cy] = T.tc(t),
          R = (t.size * T.cell()) / 2 + 2 * T.cell(),
          near = (x, y) => Math.hypot(x - cx, y - cy) <= R,
          A = [
            ...TS.sc.lights.filter(l => near(l.x, l.y)).map(l => ({ k: 'light', id: l.id })),
            ...(TS.sc.drawings || [])
              .filter(q => q.pts && q.type !== 'text' && !q.trig)
              .filter(q => {
                const bb = T.bbox(q);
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
      save();
      panel();
      return draw();
    }
    // выбор по тегу: все токены сцены с этим тегом
    if (b.dataset.tseltag) {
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
      panel();
      draw();
      return toast(L.length ? `Выбрано по тегу «${q}»: ${L.length}` : `С тегом «${q}» токенов нет`);
    }
    if (b.dataset.tsplatclr) {
      TS.sc.splats = [];
      save();
      panel();
      return draw();
    }
    if (b.dataset.tchide) {
      const t = TS.sc.tokens.find(x => x.id === b.dataset.tchide);
      if (t) t.hidden = !t.hidden;
      TS.dirtyVis = true;
      save();
      panel();
      return draw();
    }
    // повержен (череп в строке трекера): ставит или снимает «Без сознания» (нет такого состояния — «Мертв»)
    if (b.dataset.tcdown) {
      for (const r of T.initGroup(b.dataset.tcdown)) {
        const t = TS.sc.tokens.find(x => x.id === r.tid);
        if (!t) continue;
        const ch = t.charId && TS.chars[t.charId],
          h = ch ? ch.data : t,
          eng = Conds.eng(ch ? ch.system : TS.sc.csys);
        if (T.multi.isDown(t)) {
          for (const k of ['unconscious', 'dead', 'dying', 'down']) if (Conds.has(h, k)) Conds.remove(h, k);
        } else {
          const L = Conds.list(eng),
            d = L.find(x => x.id === 'unconscious') || L.find(x => /без сознания/i.test(x.name)) || L.find(x => x.id === 'dead');
          if (d) Conds.add(eng, h, d.id);
        }
        if (ch) Chars.save(ch);
      }
      save();
      push();
      panel();
      return draw();
    }
    if (b.dataset.tcdel) {
      for (const r of T.initGroup(b.dataset.tcdel)) {
        C.list = C.list.filter(x => x !== r);
        if (C.active === r.tid) C.active = null;
      }
      save();
      return panel();
    }
    // ход назад: предыдущий в очереди снова ходит; в начале очереди — прошлый раунд
    if (b.dataset.tcprev || b.dataset.tcprevr) {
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
          for (const x of T.initGroup(last.tid)) x.acted = false;
          C.active = last.tid;
        } else {
          for (const x of T.initGroup(prev.tid)) x.acted = false;
          C.active = prev.tid;
        }
        const t = TS.sc.tokens.find(x => x.id === C.active);
        if (t) toast('Снова ходит: ' + (t.name || 'токен'));
      }
      save();
      panel();
      return draw();
    }
    if (b.dataset.tcstart) {
      C.on = true;
      C.round = 1;
      C.active = null;
      // порядок по системам сцены: FoM2 — передача хода, остальные — по инициативе (переключается списком «Порядок»)
      C.mode = T.defaultMode();
      // токен партии — общий инвентарь, а не участник боя
      C.list = TS.sc.tokens.filter(t => !t.party).map(t => ({ tid: t.id, side: combatSide(t), acted: false }));
      // музыка боя (обстановка из окна «Звук»)
      if (TS.sc.cmus && G$.Sound && G$.Sound.playSet) G$.Sound.playSet(TS.sc.cmus);
      // настройки боя после начала свернуты: видна очередь
      if (TS.ui.fold) TS.ui.fold.ctset = false;
      // бой начинается сразу с хода первого в очереди (как «Начать с первого»)
      const nb = document.createElement('button');
      nb.dataset.tcnext = '1';
      return onClick({ target: nb });
    }
    if (b.dataset.tcend) {
      if (C.on && !navigator.webdriver && !(await askOk('Закончить бой? Очередь ходов и раунды сбросятся.', 'Закончить бой'))) return;
      const was = (C.list || []).map(r => TS.sc.tokens.find(t => t.id === r.tid)).filter(Boolean);
      C.on = false;
      C.active = null;
      // бой окончен: начатые перезарядки заканчиваются, маневры снимаются, состояния с отсчетом раундов (шок, прицеливание…) — тоже
      for (const q of TS.sc.tokens) {
        delete q.man;
        if (q.reload) await reloadDone(q);
        const qc = q.charId && chars[q.charId],
          h = qc ? qc.data : q,
          tmp = Conds.get(h).filter(c => Number(c.rounds) > 0 && !c.dur);
        for (const c of tmp) Conds.remove(h, c.id);
        // сроки: «до конца боя» снимаются, остаток ходов и раундов переходит в минуты часов сцены
        const ended = Conds.combatEnd(h, Number(TS.sc.wmin) || 0, gurpsy(TS.sc.csys) ? 1 : 6);
        if ((tmp.length || ended.length) && qc) Chars.save(qc);
      }
      bus.emit('combatEnd', { sc: TS.sc });
      save();
      panel();
      draw();
      // под автопроверками окно не мешает прочим шагам (проверка его включает значением 'force')
      const ab = G$.Qol && G$.Qol.get('afterBattle');
      if (was.length && (ab === 'force' || (ab !== false && !navigator.webdriver))) afterBattle(was);
      return;
    }
    // окно «После боя» (по мотивам monks-pf2e-encounter-aftermath): кто как вышел из боя и чем заняться — с пропуском времени кампании
    function afterBattle(L) {
      const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const rows = L.filter(t => t.charId || t.pc || t.party).map(t => {
        const ch = t.charId && chars[t.charId],
          bar = (T.tokenBars ? T.tokenBars(t) : [])[0],
          cs = Conds.get(ch ? ch.data : t)
            .map(c => (Conds.def(Conds.eng(ch ? ch.system : TS.sc.csys), c.id) || {}).name)
            .filter(Boolean);
        return `<tr><td><b>${e(t.name || 'Токен')}</b></td><td>${bar ? e(bar.v) + ' / ' + e(bar.max) : '—'}</td><td class="small">${e(cs.join(', ') || 'без состояний')}</td>          <td><select data-aft="${e(t.id)}"><option value="0">ничего</option><option value="10">перевязать раны, 10 мин</option><option value="10">обыскать, 10 мин</option><option value="60">короткий отдых, 1 ч</option><option value="60">починить снаряжение, 1 ч</option><option value="480">долгий отдых, 8 ч</option></select></td></tr>`;
      });
      const foes = L.filter(t => !(t.charId || t.pc || t.party)),
        down = foes.filter(t => {
          const b = (T.tokenBars ? T.tokenBars(t) : [])[0];
          return b && Number(b.v) <= 0;
        }).length;
      // опыт за побежденных: по полю «опыт за него» у статистов (D&D — класс опасности, PF2e — уровень существа; таблицы encounter-rules.js)
      const R = G$.EncRules && G$.EncRules[TS.sc.csys],
        pcs = L.map(t => t.charId && chars[t.charId]).filter(Boolean),
        pl = Math.round(pcs.reduce((n, c) => n + (Number(c.data.level) || 1), 0) / (pcs.length || 1)),
        beaten = foes.filter(t => {
          const b = (T.tokenBars ? T.tokenBars(t) : [])[0];
          return b && Number(b.v) <= 0 && t.xpv !== undefined && t.xpv !== '';
        }),
        xpSum = R ? beaten.reduce((n, t) => n + (R.xp(t.xpv, pl) || 0), 0) : 0;
      const box = G$.Rules.modal(
        `<h2>После боя</h2><p class="muted small">Раундов: ${e(C.round || 0)}. Противников: ${foes.length}, повержено: ${down}.</p>${
          R && beaten.length
            ? `<p><b>Опыт за побежденных: ${xpSum}</b> <small class="muted">(${beaten.length} с отметкой опыта; ${
                TS.sc.csys === 'pf2e' ? 'каждому персонажу, по уровню партии ' + pl : 'делится на персонажей сцены'
              })</small> <button type="button" class="btn sm" data-aftxp="${xpSum}">Раздать опыт…</button></p>`
            : ''
        }${
          rows.length
            ? `<table class="tb-aft"><tr><th>Участник</th><th>Хиты</th><th>Состояния</th><th>Чем занят</th></tr>${rows.join('')}</table>`
            : '<p class="muted">Персонажей в бою не было.</p>'
        }<p class="row gap"><button type="button" class="btn" data-aftgo="1" disabled>Пропустить время: <span class="aft-t">0 мин</span></button><button type="button" class="btn ghost" data-mclose="1">Закрыть</button></p><p class="muted small">Время идет по самому долгому занятию. Окно выключается в «Удобствах».</p>`,
        'wide'
      );
      const total = () => Math.max(0, ...[...box.querySelectorAll('[data-aft]')].map(s => Number(s.value) || 0));
      const show = () => {
        box.querySelector('.aft-t').textContent = total() >= 60 ? total() / 60 + ' ч' : total() + ' мин';
        box.querySelector('[data-aftgo]').disabled = !total();
      };
      box.addEventListener('change', show);
      box.addEventListener('click', async ev => {
        const xb = ev.target.closest('[data-aftxp]');
        if (xb) {
          box.closest('#mdl') && box.closest('#mdl').remove();
          return xpDialog(tField('[data-txp]') || TS.root, {
            n: Number(xb.dataset.aftxp) || 1,
            split: TS.sc.csys !== 'pf2e',
            why: 'за побежденных',
          });
        }
        if (!ev.target.closest('[data-aftgo]')) return;
        const m = total();
        if (!m) return toast('Никто ничем не занят: время не сдвинуто');
        // долгий отдых восстанавливает персонажей D&D и PF2e так же, как кнопка отдыха в листе
        const rested = [];
        for (const s of box.querySelectorAll('[data-aft]')) {
          if (Number(s.value) < 480) continue;
          const t = TS.sc.tokens.find(x => x.id === s.dataset.aft),
            ch = t && t.charId && chars[t.charId];
          if (!ch) continue;
          const S = G$.Sys.now(ch.system),
            E = S && G$.Sys.eng(S);
          if (ch.system === 'dnd2024' && E && E.longRest) E.longRest(ch.data);
          else if (ch.system === 'pf2e' && E && E.rest) E.rest(S, ch.data);
          else continue;
          await Chars.save(ch);
          rested.push(ch.name);
        }
        if (rested.length) toast('Долгий отдых: ' + rested.join(', '));
        if (!TS.store.camp || !T.travel || !T.travel.addHours) return toast('Сцена без кампании: календаря нет, время не сдвинуто', 'bad');
        await T.travel.addHours(m / 60);
        bus.emit('timePass', { min: m, src: 'after', rested });
        toast(`Прошло: ${m >= 60 ? m / 60 + ' ч' : m + ' мин'}`);
        G$.Rules.close && G$.Rules.close();
        box.closest('#mdl') && box.closest('#mdl').remove();
      });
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
        r.gk = 1;
        if (!quiet) toast(`${t.name}: ход по базовой скорости ${dq.bs} (при равенстве — по ЛВ ${dq.dx})`);
      } else if (!ch && (gurpsy(TS.sc.csys) || TS.sc.tokens.some(q => q.charId && gurpsTok(q)))) {
        // статист в бою GURPS: базовая скорость — из поля «поправка» (пусто — 5)
        const bsv = Number(r.mod) || 5;
        r.init = Math.round((bsv * 100 + 0.1 + Math.random() / 1000) * 1000) / 1000;
        r.gk = 1;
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
    // группа с общей инициативой получает один бросок: значение первого участника — всем
    const spread = r => {
      for (const x of T.initGroup(r.tid)) if (x !== r) x.init = r.init;
    };
    if (b.dataset.tcrollall) {
      // всем, у кого инициатива еще не брошена
      const left = C.list.filter(x => x.init == null && TS.sc.tokens.some(t => t.id === x.tid)),
        done = new Set();
      if (!left.length) return toast('Инициатива уже есть у всех участников');
      for (const r of left) {
        if (done.has(r)) continue;
        rollInit(r, true);
        spread(r);
        T.initGroup(r.tid).forEach(x => done.add(x));
      }
      toast('Инициатива брошена: ' + left.length);
      save();
      return panel();
    }
    // инициатива только статистам (токенам без листа персонажа), у кого ее еще нет
    if (b.dataset.tcrollnpc) {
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
        T.initGroup(r.tid).forEach(x => done.add(x));
      }
      toast('Инициатива статистов: ' + left.length);
      save();
      return panel();
    }
    if (b.dataset.tcroll) {
      const r = C.list.find(x => x.tid === b.dataset.tcroll);
      rollInit(r);
      if (r) spread(r);
      save();
      return panel();
    }
    if (b.dataset.tcact) {
      C.active = b.dataset.tcact;
      if (C.mode === 'init') {
        const t1 = TS.sc.tokens.find(x => x.id === C.active);
        if (t1 && !t1.reload) delete t1.man;
      }
      const t = TS.sc.tokens.find(x => x.id === C.active);
      if (t) centerOn(t);
      save();
      panel();
      return draw();
    }
    // начало хода токена (и его группы с общей инициативой): прежний маневр больше не действует
    const turnStart = id => {
      if (!id) return;
      const ids = new Set([id, ...((T.initGroup && T.initGroup(id)) || []).map(x => x.tid)]);
      for (const t of TS.sc.tokens) if (ids.has(t.id) && !t.reload) delete t.man;
    };
    if (b.dataset.tcnext || b.dataset.tcnext2) {
      // события хода (turn.js) считаются по смене хода раз в 0,4 с: два быстрых нажатия подряд пропустили бы ход между ними —
      // прежнее состояние и новое отмечаются сразу
      const turnTick = () => G$.Turn && G$.Turn.tick();
      turnTick();
      // поверженные (без сознания, мертвы; при «Повержен автоматически» — хиты на нуле) ход пропускают
      const tok = x => TS.sc.tokens.find(q => q.id === x.tid),
        alive = x => tok(x) && !x.delayed && (!T.multi.isDown(tok(x)) || T.multi.dyingActs(tok(x))),
        order = combatOrder(),
        name = x => (tok(x) || {}).name || 'Токен';
      // ход еще никому не передан: начинает первый в очереди
      if (!C.active) {
        const first = order.find(x => !x.acted && alive(x)) || order.find(alive);
        if (!first) return toast('В очереди нет никого, кто может ходить', 'bad');
        C.active = first.tid;
        turnStart(C.active);
        const t0 = tok(first);
        if (t0) centerOn(t0);
        toast('Ходит: ' + name(first));
        save();
        turnTick();
        panel();
        return draw();
      }
      // группа с общей инициативой ходит вместе
      for (const x of T.initGroup(C.active)) x.acted = true;
      const nx = order.find(x => !x.acted && alive(x));
      if (!nx) {
        C.round++;
        tickConds();
        C.list.forEach(x => (x.acted = false));
        const f = order.find(alive);
        C.active = C.mode === 'init' && f ? f.tid : null;
        turnStart(C.active);
        toast(`Раунд ${C.round}${C.active ? '. Ходит: ' + name(f) : ''}`);
      } else if (C.mode === 'init') {
        C.active = nx.tid;
        turnStart(C.active);
      } else C.active = null;
      save();
      turnTick();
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
  // игрок: у чужого токена поля только для чтения (имя, хиты, сторона, лут…); у своего — маневр, защиты, цель, инициатива и т. п.
  const NETP_FIELD =
    /^(tt[a-z0-9]+|tdef|tloc|tcov|tshots|tatk|tcinit|tset|tui|tsearch|hslot|chspk|cman|tpopen|tptopkit|tpwho|tpn|tpi|tqg|tlwho)$/;
  function onField(e, fin) {
    const t = e.target;
    if (TS.netp && t.dataset) {
      const keys = Object.keys(t.dataset).filter(k => /^[tch]/.test(k)),
        look = (t.dataset.tt === 'name' && can('look', TS.sel)) || ((t.dataset.tb2 || t.dataset.tb3) && can('res', TS.sel));
      if (keys.length && !look && !keys.some(k => NETP_FIELD.test(k))) {
        if (fin) {
          toast('Это делает ведущий');
          panel();
        }
        return;
      }
      if (t.dataset.tcinit) {
        const r = TS.sc.combat && TS.sc.combat.list.find(x => x.tid === t.dataset.tcinit);
        if (r && !netMine(TS.sc.tokens.find(q => q.id === r.tid)))
          return fin && (toast('Инициативу этого участника меняет ведущий'), panel());
      }
    }
    // боевая встреча из списка
    if (t.dataset.tencsel) {
      if (Enc.go(t.value)) {
        save();
        panel();
        draw();
      }
      return;
    }
    // звук на карте: поля выбранного звука
    // (панель пересобирается только после списка или галочки: иначе щелчок по кнопке сразу после набора числа пропадал бы)
    if (t.dataset.tsn && T.amb && T.amb.onField(t)) return fin && (t.tagName === 'SELECT' || t.type === 'checkbox') ? panel() : null;
    // музыка сцены (раздел настроек сцены): плейлист, дорожка, обстановка
    if (G$.Sound && G$.Sound.sceneField && G$.Sound.sceneField(t)) return fin ? panel() : null;
    // вид стены: стена, окно, невидимая стена, дверь, тайная дверь
    if (t.dataset.twkind && TS.selWall && G$.TableVision) {
      G$.TableVision.setWallKind(TS.selWall, t.value);
      save();
      panel();
      return draw();
    }
    // поля зрения, света и тумана сцены и токена — модуль зрения (table-vision.js)
    if (
      G$.TableVision &&
      (G$.TableVision.onSettings(t, TS.sc) || (TS.sel && G$.TableVision.onTokenVision && G$.TableVision.onTokenVision(t, TS.sel)))
    ) {
      save();
      if (fin) panel();
      return draw();
    }
    // поля вкладок боковой панели (поиск, настройки стола)
    if (T.side && T.side.onField(t, fin)) return;
    // поля круговой панели токена и заметок разбирают сами
    if (t.closest && t.closest('.tb-hud, .tb-note, .tb-hot')) return;
    if (t.dataset.tvf) return T.travel.field(t, fin);
    // выбор в списках общего инвентаря и «В партию» помнится: перерисовка панели не сбросит его на первый пункт
    if (t.dataset.tpi) return void (TS.partyItem = t.value);
    if (t.dataset.tpn) return void (TS.partyN = t.value);
    if (t.dataset.tvadd) return void (TS.tvAdd = t.value);
    if (t.dataset.tinitfull) {
      ui.initFull = t.checked;
      return panel();
    }
    if (t.dataset.taddnn) return void (TS.addN = Math.max(1, Math.min(50, Number(t.value) || 1)));
    if (t.dataset.tgmn) return void (TS.gmN = Math.max(1, Number(t.value) || 1));
    if (t.dataset.tgmc) return void (TS.gmC = t.value);
    // значения новых статистов сцены: имя, хиты, защита, СП или броня
    if (t.dataset.tmd) {
      const D = (TS.sc.mookDef = TS.sc.mookDef || {}),
        k = t.dataset.tmd;
      if (t.value === '') delete D[k];
      else D[k] = k === 'name' ? t.value : Number(t.value);
      return save();
    }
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
      // открытая тайная дверь перестает быть тайной
      if (t.dataset.tw === 'open' && t.checked && TS.selWall.secret) {
        delete TS.selWall.secret;
        toast('Тайная дверь открыта: игроки теперь видят ее как дверь');
      }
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
      if (t.dataset.td === 'blocks' || TS.selDraw.blocks || t.dataset.td === 'roof' || TS.selDraw.roof) TS.dirtyVis = true;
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
          // по ходам: за один ход — один шаг серии (turn-act.js, в начале хода без этого маневра серия обрывается)
          const flag = t.value === 'aim' ? 'aimed' : 'evaled',
            A = G$.TurnAct ? G$.TurnAct.ta(q) : {};
          if (!A[flag]) {
            q[k] = { tgt: q.tgt || '', n: Math.min(3, c + 1), at: Date.now() };
            A[flag] = true;
          }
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
    // боевые опции атаки: обманная атака и быстрый удар
    if (t.dataset.ttdec && TS.sel) {
      if (Number(t.value) > 0) TS.sel.tdec = Number(t.value);
      else delete TS.sel.tdec;
      return save();
    }
    // техника к атаке (attack-tbox.js): «навык§ключ»; пусто — без техники
    if (t.dataset.tttech && TS.sel) {
      if (t.value) TS.sel.ttech = t.value;
      else delete TS.sel.ttech;
      return save();
    }
    if (t.dataset.ttrapid && TS.sel) {
      if (t.checked) TS.sel.trapid = true;
      else delete TS.sel.trapid;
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
    if (t.dataset.ttschool && TS.sel) {
      if (t.value) TS.sel.tschool = t.value;
      else delete TS.sel.tschool;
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
    // строка кисти «Рельеф» (terrain-table.js)
    if ((t.dataset.tterv || t.dataset.tsel === 'termode') && T.ter && T.ter.onBar(t)) return;
    if (t.dataset.tfogr) {
      TS.fogBrush.r = Math.max(0.5, Number(t.value) || 1);
      return draw();
    }
    if (t.dataset.tcuron) return setCurtain({ on: t.checked });
    // свечение и живой свет: строки (цвет, вид); скорость и сила идут через data-tl
    if (t.dataset.tlx && TS.selLight) {
      if (t.value) TS.selLight[t.dataset.tlx] = t.value;
      else delete TS.selLight[t.dataset.tlx];
      // штраф GURPS и мерцание меняют радиус света (table-vision.js, gpRadii)
      if (t.dataset.tlx === 'gp' || t.dataset.tlx === 'flk') TS.dirtyVis = true;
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
      w[k] = ['n', 'wind', 'freq'].includes(k) ? Number(t.value) : t.value;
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
    // материал, толщина, СП и ЕЖ стены
    if (t.dataset.twm && TS.selWall) {
      const w = TS.selWall,
        k = t.dataset.twm;
      if (k === 'mat') {
        if (t.value) w.mat = t.value;
        else delete w.mat;
        const M = T.wallMats.matOf(w.mat);
        if (M && M[3].length && !M[3].some(x => x[1] === Number(w.thick))) w.thick = M[3][0][1];
      } else if (t.value === '') delete w[k];
      else w[k] = Number(t.value) || 0;
      save();
      push();
      if (k === 'mat' || k === 'thick') panel();
      return draw();
    }
    if (t.dataset.tvfxr) {
      TS.vfx = TS.vfx || { k: 'burst', el: 'fire', r: 2 };
      TS.vfx.r = Math.max(0.5, Math.min(12, Number(t.value) || 2));
      return;
    }
    if (t.dataset.tbreakr) {
      TS.breakR = Math.max(0.25, Math.min(6, Number(t.value) || 0.75));
      return;
    }
    if (t.dataset.tsel) {
      const k = t.dataset.tsel,
        v = t.value;
      if (k === 'wall') {
        TS.wallMode = v;
        TS.wallStart = null;
      }
      if (k === 'wkind') TS.wallKind = v;
      if (k === 'shape') TS.mShape = v;
      if (k === 'fogmode') TS.fogBrush.mode = v;
      if (k === 'fogshape') TS.fogBrush.shape = v;
      if (k === 'snap') TS.mSnap = v;
      if (k === 'draw') {
        TS.drawMode = v;
        TS.drag = null;
      }
      if (k === 'vfxk' || k === 'vfxel') {
        TS.vfx = TS.vfx || { k: 'burst', el: 'fire', r: 2 };
        TS.vfx[k === 'vfxk' ? 'k' : 'el'] = v;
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
      // одна таблица команд (commands.js): стол, чат и панель быстрых действий понимают одно и то же
      // свои команды реестра — им; броски и прочее (/r, /hp…) — строке стола, как раньше (итог во всплывающем сообщении)
      const cm = v.trim().match(/^\/(\S+)/),
        R = G$.Commands;
      return v.trim() ? (R && cm && R.find(cm[1]) && !/^(hp|хп|fp|еу|mook|статист)$/i.test(cm[1]) ? R.run(v) : command(v)) : null;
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
      // погода по календарю: выбрать заново на сегодняшний день
      if (t.dataset.ts === 'autoWx') {
        delete TS.sc._wxDay;
        if (T.syncSun) T.syncSun();
      }
      if (['splat', 'follow', 'reach', 'tips', 'turnStart'].includes(t.dataset.ts)) panel();
      if (['sharedInit', 'autoDown', 'bigLabels'].includes(t.dataset.ts)) {
        if (t.dataset.ts === 'autoDown' && t.checked) T.multi.autoDown();
        panel();
      }
      if (/^fac/.test(t.dataset.ts)) draw();
      if (t.dataset.ts === 'outdoor') {
        T.syncSun();
        panel();
      }
      if (t.dataset.ts === 'fogMan' && t.checked && TS.tool !== 'fog')
        toast('Открывай и закрывай области инструментом «Туман вручную» (F)');
      return draw();
    }
    if (t.dataset.tg) {
      const v = ['size', 'unit', 'alpha', 'ox', 'oy'].includes(t.dataset.tg) ? Number(t.value) || 0 : t.value;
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
    if (t.dataset.tptopkit) {
      TS.ui.topKit = t.value;
      return panel();
    }
    // вид предмета: рисунок или схема сверху
    if (TS.sel && TS.sel.prop && t.dataset.tpview) {
      if (t.value) TS.sel.prop.view = t.value;
      else delete TS.sel.prop.view;
      save();
      panel();
      return draw();
    }
    // привязка к сетке у предмета: флажок включен — к клеткам, снят — свободно (поле free)
    if (TS.sel && t.dataset.tt === 'snapg') {
      if (t.checked) {
        delete TS.sel.free;
        TS.sel.x = Math.round(TS.sel.x / T.cell()) * T.cell();
        TS.sel.y = Math.round(TS.sel.y / T.cell()) * T.cell();
      } else TS.sel.free = true;
      save();
      return draw();
    }
    if (t.dataset.tpcs && G$.PartyMoney) return G$.PartyMoney.setting(t);
    if (t.dataset.tsup && G$.TravelSupply) return G$.TravelSupply.setting(t);
    if (TS.sel && t.dataset.tt) {
      TS.sel[t.dataset.tt] = t.type === 'checkbox' ? t.checked : t.dataset.tt === 'size' ? Math.max(0.5, Number(t.value) || 1) : t.value;
      TS.dirtyVis = true;
      save();
      // «Открывается» показывает или прячет содержимое
      if (t.dataset.tt === 'cont') panel();
      return draw();
    }
    // материал предмета обстановки — меняет картинку
    if (TS.sel && TS.sel.prop && t.dataset.tpmat) {
      TS.sel.prop.mat = t.value;
      save();
      push();
      return draw();
    }
    // тип комнаты для расстановки обстановки
    if (t.dataset.tfurnk || t.dataset.tfurns || t.dataset.thousek || t.dataset.thousew) {
      const k = t.dataset.tfurnk ? 'furnK' : t.dataset.tfurns ? 'furnS' : t.dataset.thousek ? 'houseK' : 'houseW';
      TS[k] = t.value;
      return;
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
    // строка группы (общая инициатива) меняет всех ее участников
    if (t.dataset.tcside && fin) {
      for (const x of T.initGroup(t.dataset.tcside)) x.side = t.value;
      save();
      return panel();
    }
    if (t.dataset.tcmod) {
      for (const r of T.initGroup(t.dataset.tcmod)) r.mod = t.value === '' ? null : Number(t.value);
      return save();
    }
    if (t.dataset.tcinit) {
      // GURPS: в поле — базовая скорость; ключ очереди (скорость ×100 + доли ЛВ и случая) пересчитывается
      for (const r of T.initGroup(t.dataset.tcinit))
        r.init =
          t.value === ''
            ? null
            : r.gk && r.init != null
              ? Math.round((Number(t.value) * 100 + (Number(r.init) - Math.floor(Number(r.init)))) * 1000) / 1000
              : Number(t.value);
      save();
      panel();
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
