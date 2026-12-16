import { TS, combatOrder, dropToken, tField } from './table-state.js';
import { $, Basket, askOk, askText, clone, imgX, toast, uid } from './util.js';
import { Enc } from './table-enc.js';
import { G$, bus } from './reg.js';
import { PHASES } from './table-sky.js';
import { charSide, combatSide } from './token-side.js';
import { Conds } from './conds.js';
import { Chars, Net } from './data-io.js';
import { postOn } from './combat.js';
import { HouseGen } from './house-gen.js';
import { gurpsy } from './sys-ui.js';
// Стол: ветки обработчика нажатий в панелях (части onClick_N из table-events.js)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из table-events.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeTClick(X) {
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_1(e, b) {
    // список сцен слева сверху: открыть или свернуть
    if (b.dataset.tsnav) return X.T.snav.toggle();
    // стихия эффекта (строка инструмента «Эффекты»)
    if (b.dataset.tvfxel) {
      TS.vfx = TS.vfx || { k: 'cone', el: 'fire', r: 2 };
      TS.vfx.el = b.dataset.tvfxel;
      $('.tb-sub', TS.root).innerHTML = X.subBar();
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
      X.panel();
      return X.draw();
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
      X.save();
      X.push();
      X.panel();
      X.draw();
      return toast(`Перенесено на слой: ${{ tok: 'токены', gm: 'ведущего', map: 'карты', fore: 'передний план' }[L]}`);
    }
    if (b.dataset.ttool) {
      // «Линейка» в группе «Токены» — инструмент шаблонов с формой «линия»
      if (b.dataset.tsubm) TS.mShape = b.dataset.tsubm;
      return X.setTool(b.dataset.ttool);
    }
    // разделы настроек сцены во вкладке «Сцены»
    if (b.dataset.tsctab) {
      X.ui.scTab = b.dataset.tsctab;
      X.T.side.saveUi();
      return X.panel();
    }
    // звуки на карте: убрать, добавить файл, выключить у себя
    if (b.dataset.tsnd && X.T.amb) return X.T.amb.onClick(b);
    // быстрые настройки сцены — компактное окно у кнопки
    if (b.dataset.tscq) return X.T.menus.scene(b);
    // панель быстрых действий: показать или спрятать
    if (b.dataset.thot) {
      X.ui.hot = X.ui.hot === false;
      b.classList.toggle('on', X.ui.hot !== false);
      X.T.side.saveUi();
      X.T.layout();
      return X.T.side.render('settings');
    }
    // боевые встречи сцены: следующая и предыдущая, новая, переименовать, убрать
    if (b.dataset.tenc)
      return (async () => {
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
        X.save();
        X.panel();
        return X.draw();
      })();
    if (b.dataset.twreveal && TS.selWall) {
      delete TS.selWall.secret;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      toast('Тайная дверь показана игрокам: теперь это обычная дверь');
      return X.draw();
    }
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_2(e, b) {
    if (X.T.notes && X.T.notes.click(b)) return;
    // карточка пустой сцены: «Добавить токены» открывает панель «Добавить на сцену» (повторно не закрывает)
    if (b.dataset.tfirst === 'add') {
      X.ui.left = true;
      $('.tb-l', TS.root).hidden = false;
      const bt = $('[data-tui="left"]', TS.root);
      if (bt) bt.classList.add('on');
      return X.leftCls();
    }
    // картинка сверху для предмета обстановки
    if (b.dataset.tptop !== undefined && TS.sel && TS.sel.prop) {
      if (b.dataset.tptop) TS.sel.prop.top = b.dataset.tptop;
      else delete TS.sel.prop.top;
      X.save();
      X.panel();
      return X.draw();
    }
    // смена инструмента закрывает панель «Добавить на сцену»
    if (b.dataset.ttool && X.ui.left) X.closeLeft();
    if (b.dataset.tui) {
      const k = b.dataset.tui;
      X.ui[k] = !X.ui[k];
      b.classList.toggle('on', X.ui[k]);
      if (k === 'left') {
        $('.tb-l', TS.root).hidden = !X.ui.left;
        X.leftCls();
      }
      return;
    }
    if (b.dataset.tvis && G$.TableVision && G$.TableVision.onSettings(b, TS.sc)) return X.panel();
    // сцены и окно игроков: глаз — игроки могут выбрать сцену сами; «Позвать всех сюда» — окно игроков переходит на сцену
    if (b.dataset.tsvis) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tsvis);
      if (!s) return;
      s.plVis = !s.plVis;
      X.save();
      toast(s.plVis ? `«${s.name}»: игроки могут выбрать эту сцену` : `«${s.name}»: скрыта от игроков`);
      return X.panel();
    }
    if (b.dataset.tspull)
      return (async () => {
        const s = TS.store.scenes.find(x => x.id === b.dataset.tspull);
        if (!s) return;
        TS.store.plScene = s === TS.sc ? '' : s.id;
        TS.store.plPull = Date.now();
        await X.need(s.tokens.map(t => t.charId).filter(Boolean));
        X.save();
        toast(`Окно игроков: «${s.name}»`);
        return X.panel();
      })();
    if (b.dataset.tsfollow) {
      TS.store.plScene = '';
      TS.store.plPull = Date.now();
      X.save();
      toast('Окно игроков следует за ведущим');
      return X.panel();
    }
    if (b.dataset.ttip) return toast(b.title);
    if (b.dataset.twm) {
      TS.wallMode = b.dataset.twm;
      TS.wallStart = null;
      $('.tb-sub', TS.root).innerHTML = X.subBar();
      return;
    }
    if (b.dataset.tms) {
      TS.mShape = b.dataset.tms;
      $('.tb-sub', TS.root).innerHTML = X.subBar();
      return;
    }
    if (b.dataset.tmsn) {
      TS.mSnap = b.dataset.tmsn;
      $('.tb-sub', TS.root).innerHTML = X.subBar();
      return;
    }
    // пауза игры (как в Foundry): у игроков стоит движение и двери, у всех надпись по центру
    if (b.dataset.tpause) {
      TS.sc.paused = !TS.sc.paused;
      if (!TS.sc.paused) delete TS.sc.paused;
      b.classList.toggle('on', !!TS.sc.paused);
      X.save();
      X.draw();
      return toast(TS.sc.paused ? 'Пауза: игроки ждут' : 'Игра продолжается');
    }
    // цели из шаблона области: все, кого задевает последний шаблон
    if (b.dataset.tmtgt) {
      const tp = (TS.sc.templates || []).at(-1);
      if (!tp || !X.T.inTpl) return;
      const L = TS.sc.tokens.filter(k => !k.hidden && X.T.inTpl(tp, ...X.T.tc(k)));
      TS.tgts = L.map(k => k.id);
      X.draw();
      return toast(L.length ? `Цели: ${L.map(k => k.name || 'токен').join(', ')}` : 'Шаблон никого не задевает');
    }
    if (b.dataset.tmclr) {
      TS.sc.templates = [];
      X.save();
      $('.tb-sub', TS.root).innerHTML = X.subBar();
      return X.draw();
    }
    if (b.dataset.tdm) {
      TS.drawMode = b.dataset.tdm;
      TS.drag = null;
      $('.tb-sub', TS.root).innerHTML = X.subBar();
      return;
    }
    // все стены сцены разом (двери и окна — те же стены: sc.walls); Ctrl+Z возвращает одним шагом
    if (b.dataset.twclear)
      return (async () => {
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
        X.save();
        toast(`Удалено: ${parts}. Вернуть — Ctrl+Z`);
        if (X.T.setTool) X.T.setTool(TS.tool);
        X.panel();
        return X.draw();
      })();
    if (b.dataset.twdel && TS.selWall && !TS.sel && !TS.selDraw) {
      TS.sc.walls = TS.sc.walls.filter(w => w !== TS.selWall);
      TS.selWall = null;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.tddel && TS.selDraw) {
      X.T.stayDrop(TS.selDraw);
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      if (TS.selDraw.blocks) TS.dirtyVis = true;
      TS.selDraw = null;
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.tdup && TS.selDraw) {
      const n = clone(TS.selDraw);
      n.id = uid();
      n.pts = n.pts.map(([a, c]) => [a + X.cell() / 2, c + X.cell() / 2]);
      TS.sc.drawings.push(n);
      TS.selDraw = n;
      if (n.blocks) TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.tfit) return X.fit();
    if (b.dataset.tuvtt) return X.T.importUVTT();
    if (b.dataset.tov) return X.T.partyOverview();
    if (b.dataset.tcurtain) {
      X.setCurtain({ on: !(TS.store.curtain || {}).on });
      return toast(TS.store.curtain.on ? 'Занавес опущен: игроки не видят стол' : 'Занавес поднят');
    }
    if (b.dataset.tcurimg)
      return (async () => {
        const src = await api.imgPick({ ref: true });
        return src ? X.setCurtain({ img: src }) : null;
      })();
    if (b.dataset.tcurimgx) return X.setCurtain({ img: null });
    if (b.dataset.tfogall) return X.T.fog.fillAll(b.dataset.tfogall === '1');
    if (b.dataset.tplayer) {
      X.push();
      if (api.tableOpenPlayer) {
        api.tableOpenPlayer().then(() => {
          [800, 1600, 3000].forEach(t => setTimeout(X.push, t));
        });
      } else window.open(location.pathname + '?player=1', 'vttplayer', 'width=1280,height=800');
      return;
    }
    if (b.dataset.tscene) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tscene);
      return s ? X.goScene(s) : null;
    }
    // настройки сцены — отдельным видом вкладки «Сцены»; чужая сцена сначала открывается
    if (b.dataset.tsset) {
      const s = TS.store.scenes.find(x => x.id === b.dataset.tsset);
      if (!s) return;
      X.ui.scView = 'set';
      if (s !== TS.sc) return X.goScene(s);
      return X.panel();
    }
    if (b.dataset.tsback) {
      X.ui.scView = '';
      return X.panel();
    }
    // время суток одним щелчком (мини-панель «Атмосфера»)
    if (b.dataset.tphase) {
      const P = (PHASES.find(x => x[0] === b.dataset.tphase) || [])[2];
      if (!P) return;
      for (const [k, v] of Object.entries(P))
        if (v === null) delete TS.sc[k];
        else TS.sc[k] = v;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.tsnew) {
      const s = X.blankScene('Сцена ' + (TS.store.scenes.filter(X.inCampScene).length + 1), TS.store.camp);
      TS.store.scenes.push(s);
      // новая сцена сразу открывается в настройках (как в Foundry): название, карта, сетка
      if (!X.ui.scBoth) X.ui.scView = 'set';
      return X.goScene(s);
    }
    // удаление сцены прямо из списка (корзина в строке сцены)
    if (b.dataset.tsrm)
      return (async () => {
        const sc = TS.store.scenes.find(s => s.id === b.dataset.tsrm);
        if (!sc) return;
        if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена: эту удалить нельзя');
        if (!(await askOk(`Удалить сцену «${sc.name}»? Токены, рисунки и стены на ней пропадут.`))) return;
        const was = sc === TS.sc;
        TS.store.scenes = TS.store.scenes.filter(s => s !== sc);
        if (was) {
          X.useCamp(TS.store.camp);
        }
        X.save();
        X.panel();
        if (was) X.fit();
        return toast(`Сцена «${sc.name}» удалена`);
      })();
    if (b.dataset.tsdel)
      return (async () => {
        if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена');
        if (!(await askOk(`Удалить сцену «${TS.sc.name}»?`))) return;
        TS.store.scenes = TS.store.scenes.filter(s => s !== TS.sc);
        X.useCamp(TS.store.camp);
        X.save();
        X.panel();
        return X.fit();
      })();
    if (b.dataset.tmap)
      return (async () => {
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
          X.save();
          X.panel();
          X.fit();
          toast(`Карта ${i.width}×${i.height}. Подгони размер клетки под сетку карты.`);
        };
        i.src = src;
        return;
      })();
    if (b.dataset.tmapx) {
      TS.sc.map = null;
      X.save();
      X.panel();
      return X.draw();
    }
    // сброс разведанного — без вопроса: Ctrl+Z возвращает (table-vision.js resetExplored)
    if (b.dataset.tfogreset) {
      G$.TableVision.resetExplored(TS.sc);
      return toast('Туман сброшен. Ctrl+Z — вернуть');
    }
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_3(e, b) {
    if (b.dataset.taddc)
      return (async () => {
        await X.need([b.dataset.taddc]);
        const c = X.chars[b.dataset.taddc];
        if (!c) return toast('Персонаж не найден');
        return X.addToken({ name: c.name || 'Персонаж', charId: c.id, size: Number((c.token || {}).size) || 1, ...charSide(c) });
      })();
    // токен партии: один на сцене; если уже есть — просто выбрать его
    if (b.dataset.tfoe) return G$.FoeMaker && G$.FoeMaker.open();
    if (b.dataset.taddp) {
      const have = TS.sc.tokens.find(q => q.party);
      if (have) {
        TS.sel = have;
        X.panel();
        X.draw();
        return toast('Токен партии уже на сцене');
      }
      return X.addToken({ name: 'Партия', party: true, size: 1, vision: { dark: 0 }, light: { dim: 0 } });
    }
    // часы прогресса кампании
    if (b.dataset.tck && G$.Chron) {
      const [id, d] = b.dataset.tck.split('|'),
        c = G$.Chron.clocks(TS.store.camp).find(x => x.id === id);
      if (!c) return;
      G$.Chron.clockSet(TS.store.camp, id, Math.max(0, Math.min(c.seg, (Number(c.fill) || 0) + Number(d))));
      X.ui.clocks = true; // блок остается раскрытым после перерисовки
      return X.panel();
    }
    if (b.dataset.tckshow && G$.Chron) {
      const c = G$.Chron.clocks(TS.store.camp).find(x => x.id === b.dataset.tckshow);
      if (c)
        X.T.handout({ title: c.name, img: '', html: `<p class="ck-ho">${G$.Chron.clockSVG(c, 160)}</p><p>${c.fill || 0} из ${c.seg}</p>` });
      return toast('Часы показаны игрокам');
    }
    if (b.dataset.tv !== undefined) return X.T.travel.click(b);
    if (b.dataset.tpc && G$.PartyMoney) return G$.PartyMoney.click(b, { panel: X.panel });
    if (b.dataset.tpput && TS.sel) return X.T.partyPut();
    if (b.dataset.tpmadd) return X.T.partyMember((tField('[data-tpmw]') || {}).value, true);
    if (b.dataset.tpmdel) return X.T.partyMember(b.dataset.tpmdel, false);
    if (b.dataset.tptake !== undefined && TS.sel) return X.T.partyTake(Number(b.dataset.tptake));
    // статисты: сколько — из поля «×», хиты и защита — из «Новые статисты этой сцены», номер — следующий после самого большого
    if (b.dataset.taddn) return X.T.multi.addMooks(TS.addN || 1);
    if (b.dataset.tmook) {
      const m = (TS.mooks || []).find(x => x.id === b.dataset.tmook);
      return m ? X.T.multi.addMooks(TS.addN || 1, null, m) : null;
    }
    if (b.dataset.tmookx) return X.T.multi.dropMook(b.dataset.tmookx);
    if (b.dataset.tmooksave && TS.sel) return X.T.multi.saveMook(TS.sel);
    if (b.dataset.tmooksync && TS.sel) {
      const n = X.T.multi.syncMook(TS.sel);
      if (n < 0) return toast('Заготовка этого статиста не найдена: сохрани токен заготовкой заново', 'bad');
      X.save();
      X.panel();
      X.draw();
      return toast(n ? `Обновлено из заготовки: полей ${n}` : 'Статист уже совпадает с заготовкой');
    }
    if (b.dataset.tgm) return X.T.multi.groupAct(b.dataset.tgm);
    if (b.dataset.tundolast) return X.T.undoLast();
    if (b.dataset.tcpick) {
      const q = TS.sc.tokens.find(x => x.id === b.dataset.tcpick);
      if (!q) return;
      // строка выбранного токена повторно — снять выбор (ui-select.js, решение автора 15.12.2026)
      if (TS.sel === q && !(TS.multi || []).length) {
        TS.sel = null;
        X.draw();
        return X.panel();
      }
      TS.sel = q;
      TS.multi = [];
      X.centerOn(q);
      return X.panel();
    }
    if (b.dataset.tdel && TS.sel) {
      dropToken(TS.sel);
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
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
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.timg && TS.sel)
      return (async () => {
        const src0 = await api.imgPick();
        // игрок по сети: картинка уменьшается до 256 точек, иначе правка не пройдет к ведущему (предел сообщения 64 КБ)
        const src = src0 && TS.netp ? await X.shrinkImg(src0, 256) : src0;
        if (src) {
          TS.sel.img = src;
          X.save();
          X.draw();
        }
        return;
      })();
    if (b.dataset.topen)
      return (async () => {
        // лист из ростера и партии — вкладкой в фоне: стол остается на месте (Ctrl+Shift+щелчок — перейти сразу)
        if (G$.Tabs && G$.Tabs.openBg) {
          if (G$.flushAll) await G$.flushAll({ final: false });
          return G$.Tabs.openBg({ view: 'char', charId: b.dataset.topen, tab: 'sheet' });
        }
        return G$.go('char', { charId: b.dataset.topen, tab: 'sheet', char: null });
      })();
    if (TS.sel && (b.dataset.cnd || b.dataset.cndadd !== undefined)) {
      const ch = TS.sel.charId && X.chars[TS.sel.charId];
      Conds.click(b, Conds.eng(ch ? ch.system : TS.sc.csys), ch ? ch.data : TS.sel, async () => {
        if (ch) await Chars.save(ch);
        X.save();
        X.panel();
        X.draw();
        X.push();
      });
      return;
    }
    if (b.dataset.timglib && TS.sel)
      return (async () => {
        const png = await X.pickLib();
        if (png) {
          TS.sel.img = png;
          X.save();
          X.panel();
          X.draw();
        }
        return;
      })();
    if (b.dataset.tlgive && TS.sel)
      return (async () => {
        const [i, pay] = b.dataset.tlgive.split('|').map(Number),
          x = TS.sel.loot[i],
          ch = X.chars[TS.sel.lootWho || (tField('[data-tlwho]') || {}).value];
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
        X.save();
        X.panel();
        if (G$.CampLog)
          G$.CampLog.add(
            'loot',
            `${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ' (куплено за ' + x.price + ' ' + G$.Shop.unit(S) + ')' : ''}`,
            { who: ch.name, item: x.name }
          );
        return toast(`${ch.name || 'Персонаж'} получает: ${x.name}${pay ? ', оплачено ' + x.price + ' ' + G$.Shop.unit(S) : ''}`);
      })();
    if (b.dataset.ttb && TS.sel) {
      const r = X.targetCalc(TS.sel);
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
    if (b.dataset.tatk !== undefined && TS.sel)
      return (async () => {
        // цели, отмеченные клавишей T, — атака по каждой; без них — по цели из списка
        const A = TS.sel,
          M = X.T.markedTargets(A);
        if (!M.length) return X.attack(A, Number(b.dataset.tatk));
        const keep = A.tgt;
        for (const g of M) {
          A.tgt = g.id;
          await X.attack(A, Number(b.dataset.tatk));
        }
        A.tgt = M.length === 1 ? M[0].id : keep || M[0].id;
        X.save();
        return X.panel();
      })();
    if (b.dataset.tundo) return X.undoAttack(b.dataset.tundo);
    if (b.dataset.tfadj) return X.fateAdjust(...b.dataset.tfadj.split('|'));
    if (b.dataset.talclr) {
      TS.sc.atkLog = [];
      X.save();
      return X.panel();
    }
    if (b.dataset.tzreset && TS.selDraw) {
      TS.selDraw.tdone = false;
      X.save();
      return X.panel();
    }
    if (b.dataset.tquick)
      return X.T.mini && TS.sel && TS.sel.charId === b.dataset.tquick ? X.T.mini.open(TS.sel) : G$.Quick.openFor(b.dataset.tquick);
    if (b.dataset.tmini && TS.sel) return X.T.mini && X.T.mini.open(TS.sel);
    if (b.dataset.tcfg && TS.sel) return X.T.tokCfg && X.T.tokCfg.open(TS.sel);
    if (b.dataset.ttok) return G$.go('tokens');
    if (b.dataset.tgroup) return X.groupRoll(b);
    if (b.dataset.tmag && TS.sel) return X.swapMag(TS.sel, b.dataset.tmag);
    if (b.dataset.tmagnow && TS.sel && TS.sel.reload)
      return (async () => {
        toast(await X.reloadDone(TS.sel));
        X.save();
        X.panel();
        return X.draw();
      })();
    if (b.dataset.tvs && TS.sel) return X.versus(TS.sel, b);
    if (b.dataset.txp) return X.xpDialog(b);
    if (b.dataset.tgive && TS.sel) {
      // на пол или в контейнер рядом — table-items.js
      const w = (tField('[data-tgvw]') || {}).value || '';
      if (w === '@floor' || w.startsWith('@c:'))
        return X.T.items.give(
          TS.sel,
          TS.chars[TS.sel.charId],
          Number((tField('[data-tgvi]') || {}).value),
          Number((tField('[data-tgvn]') || {}).value) || 1,
          w === '@floor' ? '@floor' : w.slice(3)
        );
      return X.give(TS.sel);
    }
    // перевернуть или поставить стол, лавку, стул
    if (b.dataset.tflip && TS.sel && TS.sel.prop) {
      TS.sel.prop.flip = !TS.sel.prop.flip;
      if (!TS.sel.prop.flip) delete TS.sel.prop.flip;
      X.save(true);
      X.push();
      X.panel();
      toast(TS.sel.prop.flip ? `${TS.sel.name} перевернут: низкое укрытие` : `${TS.sel.name} снова стоит`);
      return X.draw();
    }
    // вещь из контейнера — убрать
    if (b.dataset.tcontx && TS.sel && TS.sel.items) {
      TS.sel.items.splice(Number(b.dataset.tcontx), 1);
      X.save();
      X.push();
      return X.panel();
    }
    // предмет обстановки — в центр видимой части карты, на слой карты
    if (b.dataset.tpropadd) {
      const [cx, cy] = X.T.viewCenter(),
        c = X.cell(),
        t = X.T.props.make(b.dataset.tpropadd, Math.round(cx / c) * c, Math.round(cy / c) * c);
      if (!t) return;
      TS.sc.tokens.push(t);
      TS.layer = 'map';
      TS.root.querySelectorAll('[data-tlayer]').forEach(x => x.classList.toggle('on', x.dataset.tlayer === 'map'));
      TS.sel = t;
      X.save();
      X.push();
      X.panel();
      toast(`${t.name}: на слое карты`);
      return X.draw();
    }
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_4(e, b) {
    // построить дом в выбранной области: комнаты, стены с дверями, полы и мебель
    if (b.dataset.thouse && TS.selDraw) {
      const B = X.T.bbox(TS.selDraw),
        Hh = HouseGen.buildHouse(TS.houseK || 'house', B, X.cell(), {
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
      X.save();
      X.push();
      X.panel();
      X.draw();
      return toast(
        `Построено: комнат ${Hh.rooms.length} (${Hh.rooms.map(r => HouseGen.TYPES[r.type][0].toLowerCase()).join(', ')}), предметов ${Hh.tokens.length}`
      );
    }
    // расставить обстановку в выбранной области по правилам типа комнаты
    if (b.dataset.tfurn && TS.selDraw) {
      const B = X.T.bbox(TS.selDraw),
        doors = TS.sc.walls.filter(w => w.door).map(w => ({ x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 })),
        L = HouseGen.furnishRoom(TS.furnK || 'hall', B, X.cell(), { style: TS.furnS || 'wood', doors, seed: Date.now() });
      if (!L.length) return toast('Не поместилось: комната слишком мала', 'bad');
      TS.sc.tokens.push(...L);
      X.save();
      X.push();
      X.draw();
      return toast(`Расставлено: ${L.length}. Предметы — на слое карты`);
    }
    if (b.dataset.tflgo) {
      const s = X.floorNext(Number(b.dataset.tflgo));
      return s ? X.goScene(s) : null;
    }
    if (b.dataset.tres && TS.sel) {
      const [k, d] = b.dataset.tres.split(':');
      return X.resCharTrack(X.chars[TS.sel.charId], k, Number(d));
    }
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_5(e, C, afterBattle, b) {
    // добавить в бой выбранные токены (боя нет — он начинается с ними)
    if (b.dataset.tcaddsel) {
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
    }
    // строка боя: перейти к токену; метка на нем для всех (в сетевой игре — и у игроков)
    if (b.dataset.tcgo || b.dataset.tcping) {
      const t = TS.sc.tokens.find(x => x.id === (b.dataset.tcgo || b.dataset.tcping));
      if (!t) return;
      X.centerOn(t);
      if (b.dataset.tcping) {
        const [x, y] = X.T.tc(t);
        if (G$.Table && G$.Table.mark) G$.Table.mark({ x, y, sid: TS.sc.id, name: TS.netName || '', color: TS.netColor || '' });
        if (Net.has('mark')) Net.send('mark', { x, y, sid: TS.sc.id });
      }
      return;
    }
    // пропуск времени кампании: календарь сдвигается для всех, темнота и погода по календарю обновляются
    if (b.dataset.tskip)
      return (async () => {
        if (!X.T.travel || !X.T.travel.addHours) return;
        const h = Number(b.dataset.tskip) || 0;
        await X.T.travel.addHours(h);
        // часы сцены: истекшие по времени состояния снимаются (turn.js)
        bus.emit('timePass', { min: h * 60, src: 'skip' });
        if (X.T.syncSun) await X.T.syncSun();
        return toast(`Прошло: ${h < 1 ? Math.round(h * 60) + ' мин' : h + ' ч'}`);
      })();
    // привязка к токену: соседние свет и рисунки, выбранные вместе токены; или отвязать
    if (b.dataset.tatt && TS.sel) {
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
      X.panel();
      X.draw();
      return toast(L.length ? `Выбрано по тегу «${q}»: ${L.length}` : `С тегом «${q}» токенов нет`);
    }
    if (b.dataset.tsplatclr) {
      TS.sc.splats = [];
      X.save();
      X.panel();
      return X.draw();
    }
    if (b.dataset.tchide) {
      const t = TS.sc.tokens.find(x => x.id === b.dataset.tchide);
      if (t) t.hidden = !t.hidden;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    }
    // повержен (череп в строке трекера): ставит или снимает «Без сознания» (нет такого состояния — «Мертв»)
    if (b.dataset.tcdown) {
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
    }
    if (b.dataset.tcdel) {
      for (const r of X.T.initGroup(b.dataset.tcdel)) {
        C.list = C.list.filter(x => x !== r);
        if (C.active === r.tid) C.active = null;
      }
      X.save();
      return X.panel();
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
    }
    if (b.dataset.tcstart) {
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
    }
    if (b.dataset.tcend)
      return (async () => {
        if (C.on && !navigator.webdriver && !(await askOk('Закончить бой? Очередь ходов и раунды сбросятся.', 'Закончить бой'))) return;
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
        if (was.length && (ab === 'force' || (ab !== false && !navigator.webdriver))) afterBattle(was);
        return;
      })();
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_6(e, C, b, rollInit, spread) {
    if (b.dataset.tcrollall) {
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
        X.T.initGroup(r.tid).forEach(x => done.add(x));
      }
      toast('Инициатива статистов: ' + left.length);
      X.save();
      return X.panel();
    }
    if (b.dataset.tcroll) {
      const r = C.list.find(x => x.tid === b.dataset.tcroll);
      rollInit(r);
      if (r) spread(r);
      X.save();
      return X.panel();
    }
    if (b.dataset.tcact) {
      C.active = b.dataset.tcact;
      if (C.mode === 'init') {
        const t1 = TS.sc.tokens.find(x => x.id === C.active);
        if (t1 && !t1.reload) delete t1.man;
      }
      const t = TS.sc.tokens.find(x => x.id === C.active);
      if (t) X.centerOn(t);
      X.save();
      X.panel();
      return X.draw();
    }
    return X.NEXT;
  }
  // часть обработчика onClick (tools/split-branches.js): NEXT — ни одна ветка не сработала
  function onClick_7(e, C, b, turnStart) {
    if (b.dataset.tcnext || b.dataset.tcnext2) {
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
    }
    if (b.dataset.tcround) {
      C.round++;
      X.tickConds();
      C.list.forEach(x => (x.acted = false));
      C.active = null;
      X.save();
      X.panel();
      return X.draw();
    }
    return X.NEXT;
  }
  return { onClick_1, onClick_2, onClick_3, onClick_4, onClick_5, onClick_6, onClick_7 };
}
export { makeTClick };
