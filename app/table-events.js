import { TS, tField, netMine, netOwn, can, myChar } from './table-state.js';
import { G$, bus } from './reg.js';
import { $, rollAny, toast } from './util.js';
import { Enc } from './table-enc.js';
import { FOM2 } from './engine-fom2.js';
import { Conds } from './conds.js';
import { MAN, manText } from './combat.js';
import { Chars, Net } from './data-io.js';
import { gurpsy } from './sys-ui.js';
import { makeTClick } from './table-click.js';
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
    /^(ttab|tui|tfit|thot|ttool|tsubm|tatk|ttgt|tman|tdef|tloc|tcov|tshots|tcroll|tcnext|tcnext2|tcgo|tcping|tcsk|hslot|hset|thbsk|tactpick|tactup|tactimp|tactnew|tactplace|tactme|topen|tquick|tmini|tcfg|tptake|tpput|tpopen|ttokpick)$/;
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
  const NEXT = {}; // знак «обработчик идет дальше» для частей onClick_N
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
      if ((b.dataset.topen || b.dataset.tquick) && !myChar(b.dataset.topen || b.dataset.tquick))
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
    {
      const r = onClick_1(e, b);
      if (r !== NEXT) return r;
    }
    // боковая панель: вкладки, свернуть; персонажи, журналы, справочник, настройки стола
    if (T.side && (await T.side.onClick(b))) return T.side.saveUi();
    {
      const r = onClick_2(e, b);
      if (r !== NEXT) return r;
    }
    {
      const r = onClick_3(e, b);
      if (r !== NEXT) return r;
    }
    {
      const r = onClick_4(e, b);
      if (r !== NEXT) return r;
    }
    const C = TS.sc.combat;
    {
      const r = onClick_5(e, C, afterBattle, b);
      if (r !== NEXT) return r;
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
    {
      const r = onClick_6(e, C, b, rollInit, spread);
      if (r !== NEXT) return r;
    }
    // начало хода токена (и его группы с общей инициативой): прежний маневр больше не действует
    const turnStart = id => {
      if (!id) return;
      const ids = new Set([id, ...((T.initGroup && T.initGroup(id)) || []).map(x => x.tid)]);
      for (const t of TS.sc.tokens) if (ids.has(t.id) && !t.reload) delete t.man;
    };
    {
      const r = onClick_7(e, C, b, turnStart);
      if (r !== NEXT) return r;
    }
  }
  // Стол: ветки обработчика нажатий в панелях (части onClick_N из table-events.js) — в table-click.js
  const $TClick = {
    get NEXT() {
      return NEXT;
    },
    get T() {
      return T;
    },
    get addToken() {
      return addToken;
    },
    get attack() {
      return attack;
    },
    get blankScene() {
      return blankScene;
    },
    get cell() {
      return cell;
    },
    get centerOn() {
      return centerOn;
    },
    get chars() {
      return chars;
    },
    get closeLeft() {
      return closeLeft;
    },
    get draw() {
      return draw;
    },
    get fateAdjust() {
      return fateAdjust;
    },
    get fit() {
      return fit;
    },
    get floorNext() {
      return floorNext;
    },
    get give() {
      return give;
    },
    get goScene() {
      return goScene;
    },
    get groupRoll() {
      return groupRoll;
    },
    get inCampScene() {
      return inCampScene;
    },
    get leftCls() {
      return leftCls;
    },
    get need() {
      return need;
    },
    get onClick() {
      return onClick;
    },
    get panel() {
      return panel;
    },
    get pickLib() {
      return pickLib;
    },
    get push() {
      return push;
    },
    get reloadDone() {
      return reloadDone;
    },
    get resCharTrack() {
      return resCharTrack;
    },
    get save() {
      return save;
    },
    get setCurtain() {
      return setCurtain;
    },
    get setTool() {
      return setTool;
    },
    get shrinkImg() {
      return shrinkImg;
    },
    get subBar() {
      return subBar;
    },
    get swapMag() {
      return swapMag;
    },
    get targetCalc() {
      return targetCalc;
    },
    get tickConds() {
      return tickConds;
    },
    get ui() {
      return ui;
    },
    get undoAttack() {
      return undoAttack;
    },
    get useCamp() {
      return useCamp;
    },
    get versus() {
      return versus;
    },
    get xpDialog() {
      return xpDialog;
    },
  };
  const { onClick_1, onClick_2, onClick_3, onClick_4, onClick_5, onClick_6, onClick_7 } = makeTClick($TClick);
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
