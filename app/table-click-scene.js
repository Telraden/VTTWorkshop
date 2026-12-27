import { TS } from './table-state.js';
import { $, askOk, askText, clone, imgX, toast, uid } from './util.js';
import { Enc } from './table-enc.js';
import { G$ } from './reg.js';
import { PHASES } from './table-sky.js';
// другая картинка сцены: предметы и рельеф прежней карты в 3D к ней не относятся
const dropMap3 = sc => {
  delete sc.map3;
  sc.obj3 = [];
  sc.hgt = null;
  sc.wat = null;
};
// Стол, нажатия в панелях — сцена и инструменты: слои, эффекты, встречи, стены и рисунки, окно игроков, список и настройки сцен, карта, туман.
// Правило: on(ключ data-* кнопки или список ключей, обработчик(b, e, бой), условие). Порядок правил важен только для кнопки
// с несколькими ключами: срабатывает первое подходящее; обработчик, вернувший NEXT, пропускает нажатие дальше.
// X — доступ к функциям стола (table-events.js). Собирает таблицу table-click.js.
// VTT Workshop © Sardor Isakhodjaev
export function sceneRules(X, on, NEXT) {
  // список сцен слева сверху: открыть или свернуть
  on('tsnav', b => {
    return X.T.snav.toggle();
  });
  // стихия эффекта (строка инструмента «Эффекты»)
  on('tvfxel', b => {
    TS.vfx = TS.vfx || { k: 'cone', el: 'fire', r: 2 };
    TS.vfx.el = b.dataset.tvfxel;
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return;
  });
  // активный слой (как в Roll20): выбор сбрасывается, выбирать можно только объекты этого слоя
  on('tlayer', b => {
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
  });
  // перенести выбранное на другой слой (поле «Слой» у токена, рисунка или группы)
  on('tmovelay', b => {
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
  });
  on('ttool', b => {
    // «Линейка» в группе «Токены» — инструмент шаблонов с формой «линия»
    if (b.dataset.tsubm) TS.mShape = b.dataset.tsubm;
    return X.setTool(b.dataset.ttool);
  });
  // разделы настроек сцены во вкладке «Сцены»
  on('tsctab', b => {
    X.ui.scTab = b.dataset.tsctab;
    X.T.side.saveUi();
    return X.panel();
  });
  // звуки на карте: убрать, добавить файл, выключить у себя
  on(
    'tsnd',
    b => {
      return X.T.amb.onClick(b);
    },
    b => b.dataset.tsnd && X.T.amb
  );
  // быстрые настройки сцены — компактное окно у кнопки
  on('tscq', b => {
    return X.T.menus.scene(b);
  });
  // панель быстрых действий: показать или спрятать
  on('thot', b => {
    X.ui.hot = X.ui.hot === false;
    b.classList.toggle('on', X.ui.hot !== false);
    X.T.side.saveUi();
    X.T.layout();
    if (X.T.argon) X.T.argon.refresh();
    return X.T.side.render('settings');
  });
  on('targon', () => X.T.argon.toggle());
  // боевые встречи сцены: следующая и предыдущая, новая, переименовать, убрать
  on('tenc', (b, e) => {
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
  });
  on(
    'twreveal',
    b => {
      delete TS.selWall.secret;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      toast('Тайная дверь показана игрокам: теперь это обычная дверь');
      return X.draw();
    },
    b => b.dataset.twreveal && TS.selWall
  );
  // боковая панель: вкладки, свернуть; персонажи, журналы, справочник, настройки стола
  on(null, async b => {
    if (X.T.side && (await X.T.side.onClick(b))) return X.T.side.saveUi();
    return NEXT;
  });
  on(null, b => {
    if (!(X.T.notes && (X.T.notes.click(b) || X.T.links.click(b)))) return NEXT;
    return;
  });
  // карточка пустой сцены: «Добавить токены» открывает панель «Добавить на сцену» (повторно не закрывает)
  on(
    'tfirst',
    b => {
      X.ui.left = true;
      $('.tb-l', TS.root).hidden = false;
      const bt = $('[data-tui="left"]', TS.root);
      if (bt) bt.classList.add('on');
      return X.leftCls();
    },
    b => b.dataset.tfirst === 'add'
  );
  // картинка сверху для предмета обстановки
  on(
    'tptop',
    b => {
      if (b.dataset.tptop) TS.sel.prop.top = b.dataset.tptop;
      else delete TS.sel.prop.top;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tptop !== undefined && TS.sel && TS.sel.prop
  );
  on('tui', b => {
    const k = b.dataset.tui;
    X.ui[k] = !X.ui[k];
    b.classList.toggle('on', X.ui[k]);
    if (k === 'left') {
      $('.tb-l', TS.root).hidden = !X.ui.left;
      X.leftCls();
    }
    return;
  });
  on('tvis', b => {
    if (!(b.dataset.tvis && G$.TableVision && G$.TableVision.onSettings(b, TS.sc))) return NEXT;
    return X.panel();
  });
  // сцены и окно игроков: глаз — игроки могут выбрать сцену сами; «Позвать всех сюда» — окно игроков переходит на сцену
  on('tsvis', b => {
    const s = TS.store.scenes.find(x => x.id === b.dataset.tsvis);
    if (!s) return;
    s.plVis = !s.plVis;
    X.save();
    toast(s.plVis ? `«${s.name}»: игроки могут выбрать эту сцену` : `«${s.name}»: скрыта от игроков`);
    return X.panel();
  });
  on('tspull', b => {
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
  });
  on('tsfollow', b => {
    TS.store.plScene = '';
    TS.store.plPull = Date.now();
    X.save();
    toast('Окно игроков следует за ведущим');
    return X.panel();
  });
  on('twm', b => {
    TS.wallMode = b.dataset.twm;
    TS.wallStart = null;
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return;
  });
  on('tms', b => {
    TS.mShape = b.dataset.tms;
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return;
  });
  on('tmsn', b => {
    TS.mSnap = b.dataset.tmsn;
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return;
  });
  // пауза игры (как в Foundry): у игроков стоит движение и двери, у всех надпись по центру
  on('tpause', b => {
    TS.sc.paused = !TS.sc.paused;
    if (!TS.sc.paused) delete TS.sc.paused;
    b.classList.toggle('on', !!TS.sc.paused);
    X.save();
    X.draw();
    return toast(TS.sc.paused ? 'Пауза: игроки ждут' : 'Игра продолжается');
  });
  // своя картинка покрытия (table-motion.js)
  on('tpatimg', b => X.T.motion.pick(b));
  // таймеры ведущего (table-timers.js)
  on('ttimers', b => X.T.timers.open(b));
  // цели из шаблона области: все, кого задевает последний шаблон
  on('tmtgt', () => {
    return X.T.targets.fromTpl();
  });
  on('tmclr', b => {
    TS.sc.templates = [];
    X.save();
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return X.draw();
  });
  on('tdm', b => {
    TS.drawMode = b.dataset.tdm;
    TS.drag = null;
    $('.tb-sub', TS.root).morphHTML = X.subBar();
    return;
  });
  // все стены сцены разом (двери и окна — те же стены: sc.walls); Ctrl+Z возвращает одним шагом
  on('twclear', b => {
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
  });
  on(
    'twdel',
    b => {
      TS.sc.walls = TS.sc.walls.filter(w => w !== TS.selWall);
      TS.selWall = null;
      TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.twdel && TS.selWall && !TS.sel && !TS.selDraw
  );
  on(
    'tddel',
    b => {
      X.T.stayDrop(TS.selDraw);
      TS.sc.drawings = TS.sc.drawings.filter(d => d !== TS.selDraw);
      if (TS.selDraw.blocks) TS.dirtyVis = true;
      TS.selDraw = null;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tddel && TS.selDraw
  );
  on(
    'tdup',
    b => {
      const n = clone(TS.selDraw);
      n.id = uid();
      n.pts = n.pts.map(([a, c]) => [a + X.cell() / 2, c + X.cell() / 2]);
      TS.sc.drawings.push(n);
      TS.selDraw = n;
      if (n.blocks) TS.dirtyVis = true;
      X.save();
      X.panel();
      return X.draw();
    },
    b => b.dataset.tdup && TS.selDraw
  );
  on('tfit', b => {
    return X.fit();
  });
  on('tuvtt', b => {
    return X.T.importUVTT();
  });
  on('tov', b => {
    return X.T.partyOverview();
  });
  on('tcurtain', b => {
    X.setCurtain({ on: !(TS.store.curtain || {}).on });
    return toast(TS.store.curtain.on ? 'Занавес опущен: игроки не видят стол' : 'Занавес поднят');
  });
  on('tcurimg', b => {
    return (async () => {
      const src = await api.imgPick({ ref: true });
      return src ? X.setCurtain({ img: src }) : null;
    })();
  });
  on('tcurimgx', b => {
    return X.setCurtain({ img: null });
  });
  on('tfogall', b => {
    return X.T.fog.fillAll(b.dataset.tfogall === '1');
  });
  on('tplayer', b => {
    X.push();
    if (api.tableOpenPlayer) {
      api.tableOpenPlayer().then(() => {
        [800, 1600, 3000].forEach(t => setTimeout(X.push, t));
      });
    } else window.open(location.pathname + '?player=1', 'vttplayer', 'width=1280,height=800');
    return;
  });
  on('tscene', b => {
    const s = TS.store.scenes.find(x => x.id === b.dataset.tscene);
    return s ? X.goScene(s) : null;
  });
  // настройки сцены — отдельным видом вкладки «Сцены»; чужая сцена сначала открывается
  on('tsset', b => {
    const s = TS.store.scenes.find(x => x.id === b.dataset.tsset);
    if (!s) return;
    X.ui.scView = 'set';
    if (s !== TS.sc) return X.goScene(s);
    return X.panel();
  });
  on('tsback', b => {
    X.ui.scView = '';
    return X.panel();
  });
  // время суток одним щелчком (мини-панель «Атмосфера»)
  on('tphase', b => {
    const P = (PHASES.find(x => x[0] === b.dataset.tphase) || [])[2];
    if (!P) return;
    for (const [k, v] of Object.entries(P))
      if (v === null) delete TS.sc[k];
      else TS.sc[k] = v;
    TS.dirtyVis = true;
    X.save();
    X.panel();
    return X.draw();
  });
  on('tsnew', b => {
    const s = X.blankScene('Сцена ' + (TS.store.scenes.filter(X.inCampScene).length + 1), TS.store.camp);
    TS.store.scenes.push(s);
    // новая сцена сразу открывается в настройках (как в Foundry): название, карта, сетка
    if (!X.ui.scBoth) X.ui.scView = 'set';
    return X.goScene(s);
  });
  // удаление сцены прямо из списка (корзина в строке сцены)
  on('tsrm', b => {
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
  });
  on('tsdel', b => {
    return (async () => {
      if (TS.store.scenes.length < 2) return toast('Нужна хотя бы одна сцена');
      if (!(await askOk(`Удалить сцену «${TS.sc.name}»?`))) return;
      TS.store.scenes = TS.store.scenes.filter(s => s !== TS.sc);
      X.useCamp(TS.store.camp);
      X.save();
      X.panel();
      return X.fit();
    })();
  });
  on('tmap', b => {
    return (async () => {
      // карта — сразу файлом (main.js img:pick, ref): в данных стола ссылка, а не десятки мегабайт
      const src = await api.imgPick({ ref: true });
      if (!src) return;
      const i = imgX();
      i.onload = () => {
        TS.sc.map = src;
        dropMap3(TS.sc);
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
  });
  on('tmapx', b => {
    TS.sc.map = null;
    dropMap3(TS.sc);
    X.save();
    X.panel();
    return X.draw();
  });
  // сброс разведанного — без вопроса: Ctrl+Z возвращает (table-vision.js resetExplored)
  on('tfogreset', b => {
    G$.TableVision.resetExplored(TS.sc);
    return toast('Туман сброшен. Ctrl+Z — вернуть');
  });
}
