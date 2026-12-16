import { G$, reg } from './reg.js';
import { HTM, $, $$, Parts, cleanHTML, esc, icon, imgX, sfxGain, toast, uiIcon, uid } from './util.js';
import { TS, clampZoom, enterScene, netOwn, netMine, combatOrder, can, keysText } from './table-state.js';
import { pubOf } from './table-pub.js';
import { makeAttack } from './attack.js';
import { makeDraw } from './table-draw.js';
import { makeInput } from './table-input.js';
import { makeEvents } from './table-events.js';
import { makePanels } from './table-panels.js';
import { makeZones } from './table-zones.js';
import { makeRuler } from './table-ruler.js';
import { makeVision } from './table-vision.js';
import { makeFog } from './table-fog.js';
import { makeSky } from './table-sky.js';
import { makeFx } from './table-fx.js';
import { makeTravel } from './table-travel.js';
import { makePlayer } from './table-player.js';
import { makeUvtt } from './table-uvtt.js';
import { makeParty } from './table-party.js';
import { Party } from './party.js';
import { makeMulti } from './table-multi.js';
import { makeSide } from './table-side.js';
import { makeHud } from './table-hud.js';
import { makeNotes } from './table-notes.js';
import { Hotbar } from './table-hotbar.js';
import { makeAmb } from './table-amb.js';
import { makeMenus } from './table-menus.js';
import { makeTokCfg } from './token-cfg.js';
import { makeTableCal } from './table-cal.js';
import { makeMini } from './mini-sheet.js';
import { Pop, tbIcon } from './table-pop.js';
import { Enc } from './table-enc.js';
import { Vfx } from './table-vfx.js';
import { Items } from './table-items.js';
import { Users } from './table-users.js';
import { SNav } from './table-snav.js';
import { TableProps } from './table-props.js';
import { Props } from './props.js';
import * as WallMats from './wall-mats.js';
import { breakAt, drawRubble } from './table-break.js';
import { Net } from './data-io.js';
import { Terrain } from './terrain.js';
import { makeTerrainTool } from './terrain-table.js';
import { gurpsy } from './sys-ui.js';
import { TableStore } from './table-store.js';
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Table: () => Table });
// Стол (VTT): сцены с картой и сеткой, токены, линейка, стены и двери, свет, зрение и туман войны, бой и инициатива, окно для игроков.
// VTT Workshop © Sardor Isakhodjaev
const Table = (() => {
  // масштаб канвы тумана относительно карты

  // пробел зажат: мышь двигает карту при любом инструменте

  // что открыто в интерфейсе стола: левая и правая панели, выпадающие блоки

  // части стола вынесены в отдельные модули-фабрики (attack.js, table-*.js); им нужны сцена, персонажи и функции стола — доступ через этот объект
  // картинка обстановки, стены или пола загрузилась — перерисовать стол (не чаще раза в 100 мс)
  let texT = 0;
  document.addEventListener('vtt-tex', () => {
    if (texT) return;
    texT = setTimeout(() => {
      texT = 0;
      if (TS.root && TS.root.isConnected && TS.sc) draw();
    }, 100);
  });
  // визуальные эффекты (table-vfx.js): кадры идут, пока эффект не догорит
  let vfxRaf = 0;
  const vfxDraw = () => {
    if (Vfx.draw(TS.ctx) && !vfxRaf) vfxRaf = requestAnimationFrame(() => ((vfxRaf = 0), draw()));
  };
  const T = {
    get vfxDraw() {
      return vfxDraw;
    },
    vfxRanged: k => Vfx.ranged(k),
    // эффект ведущего: проиграть здесь и отправить игрокам вместе со сценой
    vfxFire(e) {
      Vfx.fire(e);
      // горение и свечение идут потоком: игрокам сцена уходит не чаще трех раз в секунду
      const n = Date.now();
      if (!Vfx.hold(e.k) || n - (T._vfxPush || 0) > 300) {
        T._vfxPush = n;
        push();
      }
      draw();
    },
    vfxHold: k => Vfx.hold(k),
    get items() {
      return Items;
    },
    get snav() {
      return SNav;
    },
    get wallMats() {
      return WallMats;
    },
    get props() {
      return Props;
    },
    get tprops() {
      return TableProps;
    },
    get doorAt() {
      return doorAt;
    },
    get breakAt() {
      return breakAt;
    },
    get drawRubble() {
      return drawRubble;
    },
    get blockers() {
      return blockers;
    },
    get moveBlockers() {
      return moveBlockers;
    },
    get eyes() {
      return eyes;
    },
    get feet() {
      return feet;
    },
    get ground() {
      return ground;
    },
    get seesTok() {
      return seesTok;
    },
    get isIn() {
      return isIn;
    },
    get indoorMask() {
      return indoorMask;
    },
    get tokH() {
      return tokH;
    },
    get span() {
      return span;
    },
    get cast() {
      return cast;
    },
    get cell() {
      return cell;
    },
    get cellsD() {
      return cellsD;
    },
    get draw() {
      return draw;
    },
    get panel() {
      return panel;
    },
    get push() {
      return push;
    },
    get save() {
      return save;
    },
    get tc() {
      return tc;
    },
    get bbox() {
      return bbox;
    },
    get floorNext() {
      return floorNext;
    },
    get floors() {
      return floors;
    },
    get handout() {
      return handout;
    },
    get atkLogHTML() {
      return atkLogHTML;
    },
    get engOf() {
      return engOf;
    },
    get needThen() {
      return needThen;
    },
    get reloadDone() {
      return reloadDone;
    },
    get targetBox() {
      return targetBox;
    },
    get tokLight() {
      return tokLight;
    },
    get tokVision() {
      return tokVision;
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
    get centerOn() {
      return centerOn;
    },
    get command() {
      return command;
    },
    get fateAdjust() {
      return fateAdjust;
    },
    get fit() {
      return fit;
    },
    get give() {
      return give;
    },
    get partyPut() {
      return partyPut;
    },
    get partyTake() {
      return partyTake;
    },
    get partyMember() {
      return partyMember;
    },
    get goScene() {
      return goScene;
    },
    get groupRoll() {
      return groupRoll;
    },
    get gurpsTok() {
      return gurpsTok;
    },
    get inCampScene() {
      return inCampScene;
    },
    get need() {
      return need;
    },
    get pickLib() {
      return pickLib;
    },
    get resCharTrack() {
      return resCharTrack;
    },
    get setTool() {
      return setTool;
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
    get undoAttack() {
      return undoAttack;
    },
    get undoLast() {
      return undoLast;
    },
    get atkHist() {
      return atkHist;
    },
    get atkName() {
      return atkName;
    },
    get markedTargets() {
      return markedTargets;
    },
    get hpTok() {
      return hpTok;
    },
    get injure() {
      return injure;
    },
    get freeCell() {
      return freeCell;
    },
    get viewCenter() {
      return viewCenter;
    },
    get multi() {
      return multi;
    },
    reloadMooks: () => multi && multi.reloadMooks && multi.reloadMooks(),
    get defaultMode() {
      return defaultMode;
    },
    get initGroup() {
      return initGroup;
    },
    get histNote() {
      return histNote;
    },
    get histGo() {
      return histGo;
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
    get drawingAt() {
      return drawingAt;
    },
    get lightAt() {
      return lightAt;
    },
    get mSnapPt() {
      return mSnapPt;
    },
    get runZones() {
      return runZones;
    },
    get zonesWhen() {
      return zonesWhen;
    },
    get zoneClick() {
      return zoneClick;
    },
    get inZone() {
      return inZone;
    },
    get stayDrop() {
      return stayDrop;
    },
    get simplify() {
      return simplify;
    },
    get snap() {
      return snap;
    },
    get toWorld() {
      return toWorld;
    },
    get tokMenu() {
      return tokMenu;
    },
    get tokenAt() {
      return tokenAt;
    },
    get wallAt() {
      return wallAt;
    },
    get wallShapePts() {
      return wallShapePts;
    },
    get computeVis() {
      return computeVis;
    },
    get drawTpl() {
      return drawTpl;
    },
    get img() {
      return img;
    },
    get outlineSegs() {
      return outlineSegs;
    },
    get shapePts() {
      return shapePts;
    },
    get inShape() {
      return inShape;
    },
    get lightSources() {
      return lightSources;
    },
    get lightLvl() {
      return lightLvl;
    },
    get lookAt() {
      return lookAt;
    },
    get lightFxOn() {
      return lightFxOn;
    },
    get lightPoly() {
      return lightPoly;
    },
    get losFresh() {
      return losFresh;
    },
    get mk() {
      return mk;
    },
    get fogOn() {
      return fogOn;
    },
    get seesToken() {
      return seesToken;
    },
    shownName: t => (t && t.anon && TS.player ? t.anonName || 'Неизвестный' : (t && t.name) || 'Токен'),
    get tokenBars() {
      return tokenBars;
    },
    get ribbon() {
      return ribbon;
    },
    get manMask() {
      return manMask;
    },
    get sceneDark() {
      return sceneDark;
    },
    get syncSun() {
      return syncSun;
    },
    get fx() {
      return fx;
    },
    get travel() {
      return travel;
    },
    get hpWord() {
      return hpWord;
    },
    get hpSeg() {
      return hpSeg;
    },
    get drawWord() {
      return drawWord;
    },
    get fog() {
      return fog;
    },
    get sunLine() {
      return sunLine;
    },
    get importUVTT() {
      return importUVTT;
    },
    get partyOverview() {
      return partyOverview;
    },
    get side() {
      return side;
    },
    get hud() {
      return hud;
    },
    get notes() {
      return notes;
    },
    get tokAct() {
      return tokAct;
    },
    get questsHTML() {
      return questsHTML;
    },
    get clocksHTML() {
      return clocksHTML;
    },
    get layout() {
      return layout;
    },
    get amb() {
      return amb;
    },
    get menus() {
      return menus;
    },
    get tokCfg() {
      return tokCfg;
    },
    get cal() {
      return tcal;
    },
    get mini() {
      return mini;
    },
    get tokParts() {
      return tokParts;
    },
    get attackPop() {
      return attackPop;
    },
    get onField() {
      return onField;
    },
    get onClick() {
      return onClick;
    },
    get seesPoint() {
      return seesPoint;
    },
  };
  // ---------- данные ----------
  // camp — книга кампании новой сцены: в кампании GURPS и АвПП сетка сразу гексы, гекс = 1 ярд (Basic Set), и схема света кампании;
  // сетку можно поменять или выключить в настройках сцены. Без camp (импорт, Картограф) — как раньше
  function blankScene(n, camp) {
    const s = blankScene0(n);
    if (!camp) return s;
    s.camp = camp;
    const B = G$.Lore && G$.Lore.book(camp);
    if (B && gurpsy(B.sys)) {
      s.grid.type = 'hex';
      s.grid.unit = 1;
      s.grid.unitName = 'ярд';
    }
    if (B && B.gLight === 'b574') {
      s.gLight = 'b574';
      s.gAmb = 0;
    }
    return s;
  }
  function blankScene0(n) {
    return {
      id: uid(),
      name: n || 'Новая сцена',
      map: null,
      w: 30 * 70,
      h: 20 * 70,
      bg: '#0d1418',
      grid: { size: 70, type: 'square', color: '#9fe8e0', alpha: 0.18, unit: 1.5, unitName: 'м' },
      darkness: 0,
      fog: true,
      walls: [],
      lights: [],
      drawings: [],
      tokens: [],
      combat: { on: false, round: 1, mode: 'pass', list: [], active: null },
      explored: null,
      // двери в окне игроков отмечены значком (тайные — нет); у старых сцен значков нет, пока не включить
      doorMarks: true,
    };
  }
  // Персонажи грузятся по требованию: полные данные — только у тех, чьи токены стоят на текущей сцене; для списка «Добавить» хватает краткого перечня.

  async function need(ids) {
    const want = ids || (TS.sc ? TS.sc.tokens.map(t => t.charId).filter(Boolean) : []),
      miss = [...new Set(want)].filter(id => !TS.chars[id]);
    if (!miss.length) return 0;
    await Promise.all(
      miss.map(async id => {
        // открытый на листе персонаж — тот же объект, а не вторая копия
        const st = G$.state,
          full = st && st.char && st.char.id === id ? st.char : await api.charLoad(id);
        if (full) TS.chars[id] = full;
      })
    );
    return miss.length;
  }
  const needThen = () =>
    need().then(n => {
      if (n) {
        TS.dirtyVis = true;
        panel();
      }
    });
  // записать отложенное сохранение сразу (уход со стола, другое окно)
  async function flush() {
    // запись, уже ушедшая по таймеру, тоже должна закончиться: чтение с диска после flush видит ее
    if (!TS.saveT || !TS.store) return Parts.idle('table');
    clearTimeout(TS.saveT);
    TS.saveT = null;
    if (TS.expC && TS.sc && !TS.expLoad && TS.expSid === TS.sc.id) TS.sc.explored = TS.expC.toDataURL('image/png');
    if (TS.manC && TS.sc) TS.sc.fogMask = fog.maskURL();
    if (TS.sc) storeExp();
    await Parts.save('table', 'scenes', TS.store);
    await Parts.idle('table');
  }
  async function load() {
    TS.store = (await Parts.load('table', 'scenes')) || { scenes: [], active: null };
    // партия кампании (состав и общий инвентарь) — отдельное хранилище; прежний общий инвентарь стола переносится туда
    await Party.load();
    if (TS.store.stash) {
      if (Party.adopt(TS.store.stash)) await Party.save();
      delete TS.store.stash;
    }
    if (!TS.store.scenes.length) {
      const s = blankScene('Первая сцена');
      TS.store.scenes.push(s);
      TS.store.active = s.id;
    }
    TS.store.scenes.forEach(s => {
      s.drawings = s.drawings || [];
    });
    TS.sc = TS.store.scenes.find(s => s.id === TS.store.active) || TS.store.scenes[0];
    TS.roster = await api.charList();
    await need();
  }
  // история сцены для Ctrl+Z / Ctrl+Y (до 100 шагов, как в Foundry v13): снимок без картинки разведанного;
  // быстрые правки подряд (до сохранения) сливаются в один шаг
  // длинные строки (картинка карты, картинки токенов) в снимках хранятся один раз, в снимке — ссылка «\u0001номер»:
  // иначе 100 шагов истории с картой в несколько мегабайт заняли бы сотни мегабайт памяти
  // строки, на которые больше не ссылается ни один снимок (ушли за 100 шагов, отброшенные повторы), удаляются из пула
  const histStr = { byStr: new Map(), byId: new Map(), next: 0 };
  const sceneSnap = () =>
    JSON.stringify(TS.sc, (k, v) => {
      if (
        k === 'explored' ||
        k === 'expTok' ||
        k === '_ping' ||
        k === '_fx' ||
        k === '_flt' ||
        k === '_hit' ||
        k === '_sun' ||
        k === '_hour' ||
        k === '_roll'
      )
        return undefined;
      if (typeof v === 'string' && v.length > 1500) {
        let i = histStr.byStr.get(v);
        if (i === undefined) {
          i = histStr.next++;
          histStr.byStr.set(v, i);
          histStr.byId.set(i, v);
        }
        return '\u0001' + i;
      }
      return v;
    });
  const sceneParse = j => JSON.parse(j, (k, v) => (typeof v === 'string' && v[0] === '\u0001' ? histStr.byId.get(Number(v.slice(1))) : v));
  function histPrune() {
    const used = new Set();
    // в тексте JSON символ \u0001 записан экранированным
    const scan = j => {
      if (j) for (const m of j.matchAll(/\\u0001(\d+)/g)) used.add(Number(m[1]));
    };
    for (const H of (TS.hists || new Map()).values()) {
      H.back.forEach(scan);
      H.fwd.forEach(scan);
      scan(H.last);
    }
    for (const [i, v] of histStr.byId)
      if (!used.has(i)) {
        histStr.byId.delete(i);
        histStr.byStr.delete(v);
      }
  }
  function histNote() {
    if (!TS.sc) return;
    // история своя у каждой сцены: после перехода на другую сцену и обратно Ctrl+Z продолжает работать
    TS.hists = TS.hists || new Map();
    let H = TS.hists.get(TS.sc.id);
    if (!H) TS.hists.set(TS.sc.id, (H = { sid: TS.sc.id, back: [], fwd: [], last: null }));
    TS.hist = H;
    // подписи шагов (TS.histLab — что сделано: «удаление токена»): для сообщения после Ctrl+Z и Ctrl+Y
    if (!H.bl) H.bl = [];
    if (!H.fl) H.fl = [];
    const j = sceneSnap();
    if (H.last === null) H.last = j;
    else if (j !== H.last) {
      H.back.push(H.last);
      H.bl.push(TS.histLab || '');
      let drop = H.fwd.length > 0;
      if (H.back.length > 100) {
        H.back.shift();
        H.bl.shift();
        drop = true;
      }
      H.fwd = [];
      H.fl = [];
      H.last = j;
      if (drop) histPrune();
    }
    TS.histLab = '';
  }
  function histGo(dir) {
    const H = TS.hist;
    if (!H || H.sid !== TS.sc.id) return toast('Отменять пока нечего');
    clearTimeout(TS.saveT);
    if (TS.manC) TS.sc.fogMask = fog.maskURL();
    Terrain.commit(TS.sc);
    histNote();
    // открытая карточка заметки держит прежний объект заметки: после отмены он уже не на сцене
    if (T.notes && T.notes.shut) T.notes.shut();
    const from = dir < 0 ? H.back : H.fwd,
      to = dir < 0 ? H.fwd : H.back;
    if (!from.length) return toast(dir < 0 ? 'Отменять больше нечего' : 'Повторять нечего');
    to.push(H.last);
    H.last = from.pop();
    const lab = (dir < 0 ? H.bl : H.fl).pop() || '';
    (dir < 0 ? H.fl : H.bl).push(lab);
    const o = sceneParse(H.last),
      prevLog = TS.sc.atkLog || [],
      r0 = Number(TS.sc.expReset) || 0;
    for (const k of Object.keys(TS.sc)) if (!(k in o) && !['explored', 'expTok', '_sun', '_hour', '_roll'].includes(k)) delete TS.sc[k];
    Object.assign(TS.sc, o);
    // урон персонажам записан в их листы: отмена и повтор шага с атакой возвращают и его (как кнопка «Отменить» в журнале)
    T.atkHist(prevLog, TS.sc.atkLog || []);
    // сброс разведанного: отмена возвращает прежнее разведанное, повтор снова сбрасывает
    const r1 = Number(TS.sc.expReset) || 0;
    if (r1 !== r0) {
      const E = r1 < r0 && TS.expUndo && TS.expUndo.get(TS.sc.id + ':' + r0);
      TS.sc.explored = E ? E.explored : null;
      TS.sc.expTok = E ? (E.expTok ? JSON.parse(JSON.stringify(E.expTok)) : undefined) : TS.sc.expTok ? {} : undefined;
      if (TS.sc.expTok === undefined) delete TS.sc.expTok;
      TS.expC = null;
      TS.expBy = null;
    }
    TS.sel = TS.selLight = TS.selDraw = TS.selWall = TS.selSnd = null;
    TS.multi = [];
    TS.drag = null;
    Pop.close();
    // маска тумана из шага истории возвращается на полотно — всегда, даже если в этом шаге туман вручную выключен:
    // иначе мазки остались бы на полотне, а сохранение записало бы «будущую» маску и стерло повтор.
    // Полотно создается заново и читает маску шага (TS.sc.fogMask).
    if (TS.manC) fog.reset();
    TS.dirtyVis = true;
    toast(
      lab
        ? `${dir < 0 ? 'Отменено' : 'Повторено'}: ${lab}`
        : `${dir < 0 ? 'Отменено' : 'Повторено'} (еще ${dir < 0 ? H.back.length : H.fwd.length})`
    );
    panel();
    draw();
    save(true);
  }
  // Большие картинки сцены (карта, картинки токенов, занавес) — в файлы один раз (main.js img:ext): иначе каждое сохранение
  // гоняло бы через IPC всю карту (Кабестан — 15 МБ на каждое движение токена, стол тормозил). Картинка меняется на ссылку,
  // когда файл записан и загружен (без мигания); в браузере (проверки) img:ext нет — картинки остаются как были.
  const BIG_IMG = 256 * 1024,
    bigPend = new Set();
  function bigToFile(sc) {
    if (!(window.api && window.api.imgExt)) return;
    const cur = TS.store.curtain,
      slots = [[sc, 'map'], ...(sc.tokens || []).map(t => [t, 'img']), ...(cur ? [[cur, 'img']] : [])];
    for (const [o, k] of slots) {
      const v = o[k];
      if (typeof v !== 'string' || v.length < BIG_IMG || !v.startsWith('data:image/') || bigPend.has(v)) continue;
      bigPend.add(v);
      window.api
        .imgExt(v)
        .then(ref => {
          if (!ref || ref === v || !ref.startsWith('vttimg://')) return;
          const i = imgX();
          i.onload = () => {
            if (o[k] !== v) return;
            o[k] = ref;
            save(false, true);
            draw();
          };
          i.src = ref;
        })
        .catch(() => {})
        .finally(() => bigPend.delete(v));
    }
  }
  // noHist — сохранить без шага истории (частые служебные правки); если раньше уже ждало обычное сохранение, шаг все равно пишется
  let saveHist = false;
  function save(now, noHist) {
    if (TS.netp) return netSave();
    // перевернутые столы и лавки — низкие стены-укрытия вдоль них
    if (TS.sc && !TS.player) TableProps.flipSync(TS.sc, cell());
    // у каждой двери свой id: по нему игрок открывает дверь через ведущего (двери из UVTT, Картографа и инструмента стен)
    if (TS.sc && !TS.player) for (const w of TS.sc.walls || []) if (w.door && !w.id) w.id = uid();
    // окно игроков у телевизора показывает присланное: свои сцены у него пустые, писать их на диск нельзя
    if (TS.player) return;
    clearTimeout(TS.saveT);
    if (!noHist) saveHist = true;
    TS.saveT = setTimeout(
      () => {
        TS.saveT = null;
        // маска тумана и правки рельефа — до снимка истории: так Ctrl+Z отменяет и мазки кисти
        if (TS.manC && TS.sc) TS.sc.fogMask = fog.maskURL();
        if (TS.sc) Terrain.commit(TS.sc);
        if (saveHist) histNote();
        saveHist = false;
        if (TS.expC && TS.sc && !TS.expLoad && TS.expSid === TS.sc.id) TS.sc.explored = TS.expC.toDataURL('image/png');
        // разведанное каждого токена — сжатой записью в сцене (table-vision.js)
        if (TS.sc) storeExp();
        if (TS.sc) bigToFile(TS.sc);
        Parts.save('table', 'scenes', TS.store);
      },
      now ? 0 : 600
    );
    push();
  }
  // Окну игроков крупные строки (картинка карты, картинки токенов) уходят один раз, дальше — короткой ссылкой «номер»:
  // иначе каждое сохранение гнало бы через IPC мегабайты. Новое окно игроков сообщает о себе — и все отправляется заново.
  const BIG = 4096;
  const bigSent = new Map();
  // номера крупных частей только растут: после «отправить заново» старый номер не получит другое содержимое
  let bigN = 0;
  const packBig = (obj, add) =>
    JSON.parse(
      JSON.stringify(obj, (k, v) => {
        if (typeof v !== 'string' || v.length < BIG) return v;
        let r = bigSent.get(v);
        if (!r) {
          r = '\u0002' + ++bigN;
          bigSent.set(v, r);
          add[r] = v;
        }
        return r;
      })
    );
  // Разведанное и маска тумана меняются часто: в общий пул не попадают (он рос бы без конца). У каждого поля одно место:
  // новое значение уходит целиком и заменяет прежнее, неизменное — меткой SAME.
  const SAME = '\u0002same';
  const slotSent = { explored: null, fogMask: null, terD: null };
  const slot = (k, v) => {
    v = v || null;
    if (v && v === slotSent[k]) return SAME;
    slotSent[k] = v;
    return v;
  };
  const resend = () => {
    bigSent.clear();
    slotSent.explored = slotSent.fogMask = slotSent.terD = null;
  };
  // заглушка API в браузере тоже имеет onAppKey (пустой): окно игроков там сообщает о себе через BroadcastChannel,
  // поэтому слушаем его всегда, когда нет оболочки Electron (нет tablePush) — иначе новое окно получало бы ссылки на картинки без самих картинок
  if (api.onAppKey && api.tablePush)
    api.onAppKey(k => {
      if (k !== 'playerNew') return;
      resend();
      if (TS.sc && !TS.player) push();
    });
  else if (window.BroadcastChannel)
    new BroadcastChannel('vtt-table-hello').onmessage = () => {
      resend();
      if (TS.sc && !TS.player) push();
    };
  // не чаще раза в 150 мс: уже назначенная отправка не откладывается (иначе частые вызовы не дали бы отправить ничего)
  function push() {
    if (TS.netp) return;
    if (TS.pushT) return;
    TS.pushT = setTimeout(() => {
      TS.pushT = null;
      if (!TS.sc || !TS.store) return;
      // окно игроков показывает сцену, куда ведущий «позвал всех», иначе — ту, где сейчас ведущий
      const P = (TS.store.plScene && TS.store.scenes.find(s => s.id === TS.store.plScene)) || TS.sc,
        own = P === TS.sc;
      // игрокам уходит свежее разведанное каждого токена
      if (own) storeExp();
      const big = {},
        // скрытое имя (отметка «Имя скрыто»): игроки видят подставное, настоящее к ним не уходит
        scene = packBig(
          {
            ...P,
            explored: null,
            fogMask: null,
            terD: null,
            tokens: P.tokens.map(t => (t.anon ? { ...t, name: t.anonName || 'Неизвестный' } : t)),
          },
          big
        );
      scene.explored = slot('explored', own && TS.expC && !TS.expLoad && TS.expSid === P.id ? TS.expC.toDataURL('image/png') : P.explored);
      scene.fogMask = slot('fogMask', own ? fog.maskURL() : P.fogMask || null);
      // рельеф (terrain.js): мазки кисти еще не записаны — записать, чтобы игроки видели их сразу
      if (own) Terrain.commit(P);
      scene.terD = slot('terD', P.terD || null);
      const payload = {
        scene,
        curtain: TS.store.curtain || null,
        roll: TS.rollShow || null,
        chars: Object.fromEntries(P.tokens.filter(t => t.charId && TS.chars[t.charId]).map(t => [t.charId, slimChar(TS.chars[t.charId])])),
        // сцены, которые игроки могут выбрать сами (глаз во вкладке «Сцены»), и метка «позвать всех»
        pscenes: TS.store.scenes
          .filter(s => (s.camp || '') === (P.camp || '') && (s.plVis || s === P))
          .map(s => ({ id: s.id, name: s.name })),
        lead: P.id,
        pull: TS.store.plPull || 0,
        // календарь кампании без скрытых событий (table-cal.js)
        cal: TS.calPub || null,
        // игрокам по сети: картинка, полоски, зрение и свет токенов с персонажем без листа (net-main.js playerView)
        pub: pubOf(P.tokens),
      };
      payload.chars = packBig(payload.chars, big);
      payload.pub = packBig(payload.pub, big);
      payload.big = big;
      if (api.tablePush) api.tablePush(payload);
      else if (window.BroadcastChannel) new BroadcastChannel('vtt-table').postMessage(payload);
    }, 150);
  }
  const slimChar = c => ({
    id: c.id,
    name: c.name,
    portrait: c.portrait,
    system: c.system,
    data: c.data,
    token: c.token,
    // спутник: хозяин — права игрока-хозяина на токен спутника (table-state.js myChar, net-main.js playerView)
    ...(c.pet ? { pet: c.pet } : {}),
    items: (c.items || []).filter(i => i.cat === 'Доспехи'),
  });
  const img = src => {
    if (!src) return null;
    if (!TS.imgs[src]) {
      const i = imgX();
      i.onload = () => {
        TS.dirtyVis = true;
        draw();
      };
      i.onerror = () => {
        i._bad = true;
      };
      i.src = src;
      TS.imgs[src] = i;
    }
    // битая картинка тоже «complete», но без размеров: drawImage с ней срывает весь кадр — такие пропускаются
    const im = TS.imgs[src];
    return im.complete && im.naturalWidth > 0 ? im : null;
  };

  const {
    shapePts,
    outlineSegs,
    simplify,
    blockers,
    moveBlockers,
    eyes,
    feet,
    ground,
    seesTok,
    isIn,
    indoorMask,
    tokH,
    span,
    cast,
    cell,
    tc,
    tokVision,
    tokLight,
    computeVis,
    inShape,
    lightSources,
    lightLvl,
    lookAt,
    lightFxOn,
    lightPoly,
    losFresh,
    mk,
    storeExp,
  } = makeVision(T);
  // туман вручную, свет по часу кампании, живые эффекты, окно игроков, импорт UVTT, сводка отряда
  const fog = makeFog(T),
    { fogOn, manMask } = fog,
    // кисть «Рельеф» ведущего (terrain-table.js)
    ter = (T.ter = makeTerrainTool(T)),
    { sceneDark, syncSun, sunLine } = makeSky(T),
    fx = makeFx(T),
    travel = makeTravel(T),
    { hpWord, hpSeg, drawWord, ribbon, curtain, rollPlaque } = makePlayer(T),
    { importUVTT } = makeUvtt(T),
    { partyOverview } = makeParty(T);
  const {
    draw: drawCv,
    drawNow: drawCvNow,
    bbox,
    wallShapePts,
    drawingAt,
    seesToken,
    seesPoint,
    doorMarks,
    doorAt,
    tokenBars,
  } = makeDraw(T);
  // звуки на карте
  const amb = makeAmb(T);
  // поверх полотна — булавки заметок и меню токена: они идут за видом карты при каждой перерисовке
  let notes = null,
    hud = null;
  const draw = (...a) => {
    const r = drawCv(...a);
    if (notes) notes.place();
    if (hud) hud.place();
    firstStep();
    return r;
  };
  // карточка «С чего начать» на пустой сцене: без карты, токенов, рисунков и стен; пропадает с первым из них
  // и пока выбран другой инструмент (чтобы не мешала рисовать)
  function firstStep() {
    const el = TS.root && !TS.player && $('.tb-first', TS.root);
    if (!el || !TS.sc) return;
    const sc = TS.sc,
      empty = !sc.map && !(sc.tokens || []).length && !(sc.drawings || []).length && !(sc.walls || []).length;
    el.hidden = !(empty && TS.tool === 'select');
  }
  // ---------- ввод ----------
  const toWorld = e => {
    const r = TS.cv.getBoundingClientRect();
    return [(e.clientX - r.left - TS.view.x) / TS.view.s, (e.clientY - r.top - TS.view.y) / TS.view.s];
  };

  const { drawTpl, cellsD, pathCells, mSnapPt, snap, tokenAt, lightAt, wallAt, inTpl } = makeRuler(T);
  T.inTpl = inTpl;
  const { onDown, onMove, onUp, onWheel, onKeyUp, onKey, stepTo, moveLimit } = makeInput(T);
  T.moveLimit = moveLimit;
  T.stepTo = stepTo;
  function setTool(t) {
    const was = TS.tool;
    TS.tool = t;
    TS.wallStart = null;
    // инструмент «Звуки» показывает во вкладке «Выбранное» свойства звука вместо токена
    if ((t === 'sound') !== (was === 'sound')) panel();
    if (TS.drag && TS.drag.poly) TS.drag = null;
    const sb = $('.tb-sub', TS.root);
    if (sb) sb.innerHTML = subBar();
    // «Цель» — подрежим группы «Токены»: подсвечена группа
    const grp = t === 'target' ? 'select' : t;
    $$('[data-ttool]', TS.root).forEach(b => b.classList.toggle('on', b.dataset.ttool === grp));
    TS.cv.style.cursor = t === 'select' ? 'default' : 'crosshair';
    draw();
  }

  function subBar() {
    // стены: подпанель горизонтальной полосой под шапкой стола (много полей — столбиком она не помещалась)
    const sbEl = TS.root && $('.tb-sub', TS.root);
    if (sbEl) sbEl.classList.toggle('tb-sub-row', TS.tool === 'walls');
    const sel = (key, list, cur, title) =>
      HTM`<label class="tb-dd" data-tip="${title}"><small>${title}</small><select data-tsel="${key}">${list
        .map(([id, n]) => `<option value="${id}"${cur === id ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
        </label>`;
    const tip = t => `<button type="button" class="tb-ib" data-ttip="1" data-tip="${esc(t)}" aria-label="Подсказка: ${esc(t)}">?</button>`;
    if (TS.tool === 'walls')
      return (
        sel(
          'wall',
          [
            ['seg', 'Отрезки'],
            ['free', 'Кистью'],
            ['rect', 'Прямоугольник'],
            ['circle', 'Круг'],
          ],
          TS.wallMode,
          'Стены'
        ) +
        (G$.TableVision
          ? sel(
              'wkind',
              G$.TableVision.WALL_KINDS.map(([k, n]) => [k, n]),
              TS.wallKind || '',
              'Вид'
            )
          : '') +
        HTM`<label class="tb-dd" data-tip="Низ новых стен; пусто — от пола"><small>Низ</small><input type="number" step="0.5" data-twdef="b" value="${(TS.wallDef || {}).b ?? ''}" placeholder="пол" style="width:4.5rem"></label>\
          <label class="tb-dd" data-tip="Верх новых стен; пусто — до потолка (закрывает все)"><small>Верх</small><input type="number" step="0.5" data-twdef="t" value="${(TS.wallDef || {}).t ?? ''}" placeholder="потолок" style="width:4.5rem"></label>` +
        (TS.sc
          ? `<button type="button" class="tb-ib ico" data-twclear="1" data-tip="Удалить все стены, окна и двери этой сцены (Ctrl+Z возвращает)" aria-label="Удалить все стены">${uiIcon('u-delete')}<span>Удалить все</span></button>`
          : '') +
        tip(
          'Щелкай, чтобы ставить точки стены. «Вид» — что ставится: стена, окно (проход закрыт, обзор открыт), невидимая стена (только проход), дверь или тайная дверь (игроки видят стену, пока ее не открыть). С Ctrl — дверь, с Shift — без привязки к сетке, Esc — закончить. Правый щелчок по стене удаляет ее. Низ и верх задают высоту новых стен. Вид и высоту готовой стены меняют, выбрав ее щелчком в режиме выбора.'
        )
      );
    if (TS.tool === 'fog') return fog.subBar(sel, tip);
    if (TS.tool === 'ter') return ter.subBar(sel, tip);
    // подрежимы группы «Токены»: выбор, цель, линейка
    // у значка без подписи — title с клавишей, если она есть
    const sub = (id, n, ic, on, k, key) =>
      `<button type="button" class="tb-ib ico${on ? ' on' : ''}" data-ttool="${id}" data-tsubm="${k || ''}" data-tip="${esc(n + (key ? ` (${key})` : ''))}" aria-label="${esc(n)}">${uiIcon(ic)}<span>${esc(n)}</span></button>`;
    if (TS.tool === 'select' || TS.tool === 'target')
      return (
        sub('select', 'Выбор и перемещение', 'u-select', TS.tool === 'select', '', 'V') +
        sub('target', 'Цель атаки', 'u-target', TS.tool === 'target', '', 'T над токеном') +
        sub('measure', 'Линейка', 'u-ruler', false, 'line') +
        tip(
          TS.tool === 'target'
            ? 'Щелчок по токену — отметить целью или снять. Клавиша T над токеном делает то же при любом инструменте.'
            : 'Левая кнопка по пустому месту — рамка выбора, Shift — добавить. Правый щелчок по токену — его меню: высота, хиты, бой, состояния.'
        )
      );
    if (TS.tool === 'note') return notes.subBar(tip);
    if (TS.tool === 'sound') return amb.subBar(tip);
    if (TS.tool === 'light' && G$.TableVision)
      return (
        HTM`<div class="tb-nl"><small>Освещение сцены</small><button type="button" class="tb-ib wide" data-tvis="day">${tbIcon('u-day', 'u-day-night')}День</button><button type="button" class="tb-ib wide" data-tvis="night">${tbIcon('u-night', 'u-day-night')}Ночь</button><button type="button" class="tb-ib wide" data-tvis="doors">${tbIcon('u-lock-doors', 'u-door')}Закрыть двери</button><button type="button" class="tb-ib wide" data-tvis="reset" data-tip="Сбросить разведанное: туман снова закроет все, что не видно сейчас">${uiIcon('u-fog-brush')}Сбросить разведанное</button></div>` +
        tip(
          'Щелчок по карте ставит источник света, щелчок по источнику — выбрать и перетащить. Настройки выбранного — во вкладке «Токен» справа.'
        )
      );
    if (TS.tool === 'ping') return tip('Щелчок ставит метку, ее видят все. Shift+щелчок еще и переводит к ней экраны игроков.');
    if (TS.tool === 'vfx') {
      const V = (TS.vfx = TS.vfx || { k: 'burst', el: 'fire', r: 2 });
      return (
        sel('vfxk', Vfx.KINDS, V.k, 'Эффект') +
        `<div class="tb-vel" role="group" aria-label="Стихия">${Object.entries(Vfx.ELEM)
          .map(
            ([k, v]) =>
              `<button type="button" class="tb-ib wide${V.el === k ? ' on' : ''}" data-tvfxel="${k}" aria-pressed="${V.el === k}"><i class="tb-vdot" style="background:${Vfx.DOT[k] || '#888'}"></i>${v[0]}</button>`
          )
          .join('')}</div>` +
        (Vfx.ranged(V.k) || Vfx.hold(V.k)
          ? ''
          : HTM`<label class="tb-dd" data-tip="Радиус в клетках"><small>Радиус</small><input type="number" min="0.5" max="12" step="0.5" data-tvfxr="1" value="${V.r}"></label>`) +
        tip(
          Vfx.ranged(V.k)
            ? 'Протяни от источника до цели. Эффект видят все.'
            : Vfx.hold(V.k)
              ? 'Зажми кнопку и веди мышью: эффект идет за ней. Эффект видят все.'
              : 'Щелчок по карте — эффект в этой точке. Эффект видят все.'
        )
      );
    }
    if (TS.tool === 'break') {
      TS.breakR = TS.breakR || 0.75;
      return (
        HTM`<label class="tb-dd" data-tip="Ширина пролома в клетках"><small>Пролом</small><input type="number" min="0.25" max="6" step="0.25" data-tbreakr="1" value="${TS.breakR}"></label>` +
        tip('Щелчок по стене пробивает в ней проем; объект карты, закрывающий обзор, разбивается. Ctrl+Z — вернуть.')
      );
    }
    if (TS.tool === 'measure')
      return (
        sel(
          'shape',
          [
            ['line', 'Линейка'],
            ['circle', 'Круг'],
            ['square', 'Квадрат'],
            ['cone', 'Конус'],
            ['beam', 'Луч'],
          ],
          TS.mShape,
          'Форма'
        ) +
        sel(
          'snap',
          [
            ['center', 'К центру клетки'],
            ['corner', 'К углу'],
            ['none', 'Без привязки'],
          ],
          TS.mSnap,
          'Привязка'
        ) +
        HTM`<select data-tmlinger="1" data-tip="Сколько держится линейка после отпускания" aria-label="Сколько держится линейка после отпускания">${[
          [0, 'гаснет сразу'],
          [1500, 'держится 1,5 с'],
          [5000, 'держится 5 с'],
          [-1, 'до следующего щелчка'],
        ]
          .map(([v, n]) => `<option value="${v}"${(TS.ui.linger ?? 1500) === v ? ' selected' : ''}>${n}</option>`)
          .join('')}\
          </select>` +
        (TS.mShape !== 'line'
          ? HTM`<label class="chk small" data-tip="Шаблон области остается на карте, его видят и игроки"><input type="checkbox" data-tmk${TS.mKeep ? ' checked' : ''}>\
            <span>Оставлять</span></label><input type="color" data-tst="color" value="${TS.style.color}" data-tip="Цвет шаблона области" aria-label="Цвет шаблона области">`
          : '') +
        ((TS.sc.templates || []).length
          ? `<button type="button" class="tb-ib wide" data-tmclr="1" data-tip="Убрать шаблоны областей с карты">× ${TS.sc.templates.length}</button><button type="button" class="tb-ib wide" data-tmtgt="1" data-tip="Все, кого задевает последний шаблон области, — в цели (T): дальше «Нанести» и групповой бросок идут по ним">Цели</button>`
          : '') +
        tip('Shift — без привязки. Токены в области подсвечиваются.')
      );
    if (TS.tool === 'draw')
      return (
        sel(
          'draw',
          [
            ['free', 'Карандаш'],
            ['line', 'Линия'],
            ['rect', 'Прямоугольник'],
            ['ellipse', 'Эллипс'],
            ['poly', 'Многоугольник'],
            ['text', 'Текст'],
          ],
          TS.drawMode,
          'Рисунок'
        ) +
        HTM`<input type="color" data-tst="color" value="${TS.style.color}" data-tip="Цвет" aria-label="Цвет"><label class="tb-dd" data-tip="Толщина линии">\
          <small>Толщина</small><input type="number" min="1" max="40" data-tst="width" value="${TS.style.width}"></label>
      <details class="tb-menu">\
          <summary>Свойства</summary><div><label class="chk small"><input type="checkbox" data-tst="fill"${TS.style.fill ? ' checked' : ''}\
          >\
          <span>Заливка</span></label><label class="chk small"><input type="checkbox" data-tst="blocks"${TS.style.blocks ? ' checked' : ''}>\
          <span>Перекрывает обзор</span></label><label class="chk small"><input type="checkbox" data-tst="gm"${TS.style.gm ? ' checked' : ''}>\
          <span>Только ведущему</span></label></div></details>` +
        (TS.drawMode === 'poly'
          ? tip('Щелкай, чтобы ставить точки. Двойной щелчок или Enter — замкнуть фигуру, Esc — оставить ее открытой.')
          : '')
      );
    return '';
  }
  const {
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
    markedTargets,
  } = makeAttack(T);
  const { runZones, zonesWhen, zoneClick, inZone, stayDrop, tokMenu, tokAct, groupRoll } = makeZones(T);
  // вещи на карте: на полу и в контейнерах (table-items.js)
  Items.init(T);
  // зоны «по таймеру»: у ведущего, пока стол открыт
  setInterval(() => {
    if (TS.sc && !TS.player && !TS.netp && TS.root && TS.root.isConnected) zonesWhen('timer');
  }, 1000);
  const {
    hpTok,
    injure,
    inCampScene,
    floors,
    floorNext,
    goScene,
    give,
    partyPut,
    partyTake,
    partyMember,
    xpDialog,
    command,
    versus,
    panel,
    centerOn,
    fit,
    addToken,
    tickConds,
    resCharTrack,
    freeCell,
    viewCenter,
    defaultMode,
    initGroup,
    questsHTML,
    clocksHTML,
    tokParts,
  } = makePanels(T);
  // выделение нескольких токенов и действия над группой (table-multi.js)
  const multi = makeMulti(T);
  // правая боковая панель, круговое меню токена, заметки на карте, панель быстрых действий
  const side = makeSide(T);
  hud = makeHud(T);
  notes = makeNotes(T);
  Hotbar.T = T;
  // компактные окна у места действия: атака по цели, настройки токена, быстрые настройки сцены
  const menus = makeMenus(T);
  // окно «Настройки токена» (token-cfg.js)
  const tokCfg = makeTokCfg(T);
  // окно «Календарь» (table-cal.js)
  const tcal = makeTableCal(T);
  // мини-лист у токена (mini-sheet.js)
  const mini = makeMini(T);
  side.loadUi();
  const { onClick, onField } = makeEvents(T);
  // ---------- открыть стол ----------
  const useCamp = id => {
    const was = JSON.stringify([TS.store.camp || '', TS.store.active || '', TS.store.scenes.length]);
    // у каждой кампании свои последняя сцена, «Занавес» и сцена игроков (table-store.js)
    TableStore.switchCamp(TS.store, id);
    let s = TS.store.scenes.find(x => x.id === TS.store.active && inCampScene(x)) || TS.store.scenes.find(inCampScene);
    if (!s) {
      s = blankScene('Первая сцена', TS.store.camp);
      TS.store.scenes.push(s);
    }
    // та же сцена (стол открыли снова): выделенный токен остается выделенным
    const keep = TS.sc && TS.sc.id === s.id && TS.sel && TS.sel.id;
    enterScene(s);
    if (keep) TS.sel = s.tokens.find(t => t.id === keep) || null;
    // какая кампания и сцена открыты — сразу на диск (прежде только в памяти до первой правки: после перезапуска
    // или возврата на вкладку стол открывался на сцене другой кампании или пустой «Первой сцене»)
    if (!TS.netp && !TS.player && was !== JSON.stringify([TS.store.camp || '', TS.store.active || '', TS.store.scenes.length]))
      Parts.save('table', 'scenes', TS.store).catch(() => {});
    needThen();
  };
  // net — стол ведущего у игрока в сетевой игре ({ scene, chars }): свои сцены игрока не загружаются и не сохраняются
  async function open(el, camp, net) {
    TS.root = el;
    // игрок в сетевой игре: права игрока уже при сборке экрана — элементы ведущего не рисуются (can())
    const wasNet = TS.netp;
    TS.player = !!net;
    TS.netp = !!net;
    if (net) {
      // свой стол (до входа в игру) с недописанной правкой — сначала на диск, потом стол ведущего поверх
      if (!wasNet && TS.saveT && TS.store) await flush();
      clearTimeout(TS.saveT);
      TS.saveT = null;
      for (const k of Object.keys(TS.chars)) delete TS.chars[k];
      netTake(net);
      TS.roster = [];
    } else await openLocal(camp);
    TS.sysCache = await api.sysGet('fom2').catch(() => null);
    return build();
  }
  async function openLocal(camp) {
    // недописанное сохранение прошлого открытия пишется сразу, иначе загрузка с диска его потеряла бы
    await flush();
    // ходы и правки игроков сетевой игры — в это окно, к столу в памяти
    if (Net.has('tableHere')) {
      TS.netHere = true;
      Net.send('tableHere', true).catch(() => {});
    }
    // персонажи перечитываются при каждом открытии стола: пока он был закрыт, их могли поменять на листе
    // (очистка на месте: модули стола держат ссылку на этот объект)
    for (const k of Object.keys(TS.chars)) delete TS.chars[k];
    await load();
    // выделение указывает на объекты прошлой загрузки: правки ушли бы мимо сцены. Токен ищется заново по id, остальное снимается
    {
      const sid = TS.sel && TS.sel.id;
      TS.sel = (sid && TS.sc && (TS.sc.tokens || []).find(t => t.id === sid)) || null;
      TS.selLight = TS.selDraw = TS.selWall = null;
      TS.drag = TS.measure = TS.wallStart = null;
      if (Array.isArray(TS.multi))
        TS.multi = TS.multi.map(x => TS.sc && (TS.sc.tokens || []).find(t => t.id === (x && x.id))).filter(Boolean);
    }
    // показ токенов на экране (tv) не переживает повторное открытие стола
    for (const s of TS.store.scenes) for (const t of s.tokens || []) if (t.tv) t.tv.on = false;
    TS.tvList = null;
    TS.tvDate = '';
    if (typeof G$.Lore !== 'undefined') await G$.Lore.ensure();
    if (TS.store.camp && !G$.Lore.book(TS.store.camp)) TableStore.switchCamp(TS.store, '');
    if (camp !== undefined) useCamp(camp);
    else if (!inCampScene(TS.sc)) useCamp(TS.store.camp);
  }
  function build() {
    // случайные таблицы — для зон «бросить по таблице»
    if (G$.RTables && G$.RTables.load) G$.RTables.load().catch(() => {});
    syncSun();
    // левая полоска инструментов (как управление сценой в Foundry): у каждой группы свои подрежимы в строке рядом
    const TL = [
      ['select', 'Токены: выбор, цель, линейка', 'u-select', 'V'],
      ['measure', 'Шаблоны областей: круг, конус, луч', 'u-measure-circle', 'R'],
      ['draw', 'Рисунки и зоны', 'u-draw', 'D'],
      ['walls', 'Стены и двери', 'u-wall', 'W'],
      ['light', 'Свет', 'u-light-source', 'L'],
      ['sound', 'Звуки на карте', 'u-sound-on', 'S'],
      ['fog', 'Туман вручную', 'u-fog-brush', 'F'],
      ['ter', 'Рельеф: высота земли сцены', 'u-elevation', 'H'],
      ['note', 'Заметки на карте', 'u-pin', 'N'],
      ['ping', 'Метка для игроков', 'u-ping', 'G'],
      ['vfx', 'Эффекты: взрыв, волна, луч, струя, брызги', 'u-magic', 'X'],
      ['break', 'Разрушение: пробить стену, разбить объект карты', 'u-damage', 'B'],
    ];
    // слои (как в Roll20): выбирать и двигать можно только объекты активного слоя
    const LAYERS = [
      ['tok', 'Слой токенов: персонажи и существа', 'u-token'],
      ['gm', 'Слой ведущего: игроки его не видят', 'u-lore-secret'],
      ['map', 'Слой карты: предметы и рисунки под токенами', 'map'],
      ['fore', 'Передний план: над токенами (кроны, крыши)', 'u-arrow-up'],
    ];
    // элементы ведущего у игрока не рисуются (права — can() в table-state.js)
    const GM = !TS.player;
    TS.root.innerHTML = HTM`<div class="tb fv tb2${TS.ui.right ? '' : ' no-r'}${TS.ui.left ? ' l-open' : ''}"><section class="tb-c"><canvas class="tb-cv"></canvas><div class="tb-notes"></div>
      <div class="tb-top">\
      <button type="button" class="tb-ib wide tb-scb${TS.ui.snav ? ' on' : ''}" data-tsnav="1" data-tip="Сцены: список для быстрого перехода; правый щелчок по сцене — ее меню" aria-label="Сцены: список для быстрого перехода; правый щелчок по сцене — ее меню">${uiIcon('u-scene')}<span class="tb-scn"></span></button>\
      ${GM ? HTM`<button type="button" class="tb-ib" data-tscq="1" data-tip="Быстрые настройки сцены: темнота, день и ночь, туман, движение" aria-label="Быстрые настройки сцены">${uiIcon('u-settings')}</button>` : ''}
        <span class="tb-fl row gap"></span>
        <span class="sp"></span>
        ${GM ? HTM`<button type="button" class="tb-ib wide${TS.ui.left ? ' on' : ''}" data-tui="left" aria-label="Добавить на сцену">${icon('u-add')}<span>Добавить на сцену</span></button>` : ''}
        ${
          GM
            ? HTM`<label class="tb-ib wide tg" data-tip="Туман для меня: ведущий видит карту под туманом войны, как игроки">\
              <input type="checkbox" id="tbFog"${TS.gmFog ? ' checked' : ''} aria-label="Туман для меня">${icon('fog')}<span>Туман для меня</span></label>`
            : ''
        }
        ${
          GM
            ? HTM`<label class="tb-ib wide tg" data-tip="Глазами игроков: показать карту так, как ее видят игроки">\
              <input type="checkbox" id="tbPrev"${TS.preview ? ' checked' : ''} aria-label="Глазами игроков">${icon('vision')}<span>Глазами игроков</span></label>`
            : ''
        }
        <button type="button" class="tb-ib" data-tfit="1" data-tip="Вписать всю карту в экран" aria-label="Вписать всю карту в экран">${tbIcon('u-fit')}</button>
        ${GM ? HTM`<button type="button" class="tb-ib" data-tov="1" data-tip="Сводка отряда: хиты, защита, восприятие, языки, деньги, свет" aria-label="Сводка отряда">${icon('u-party-overview')}</button>` : ''}
        <button type="button" class="tb-ib${TS.ui.hot === false ? '' : ' on'}" data-thot="1" data-tip="Панель быстрых действий внизу: показать или спрятать" aria-label="Панель быстрых действий">${tbIcon('u-hotbar', 'u-more')}</button>
        ${can('pause') ? HTM`<button type="button" class="tb-ib${TS.sc && TS.sc.paused ? ' on' : ''}" data-tpause="1" data-tip="Пауза игры: игроки не двигают токены и не открывают двери, у всех надпись «Пауза»" aria-label="Пауза игры">${icon('u-pause')}</button>` : ''}
        ${GM ? HTM`<button type="button" class="tb-ib wide${(TS.store.curtain || {}).on ? ' on' : ''}" data-tcurtain="1" aria-label="Занавес">${tbIcon('u-curtain')}<span>Занавес</span></button>` : ''}
        ${GM ? HTM`<button type="button" class="tb-ib wide" data-tplayer="1" aria-label="Окно игроков">${tbIcon('u-player-window', 'export')}<span>Окно игроков</span></button>` : ''}\
      </div>
      <div class="tb-rail" role="toolbar" aria-label="Инструменты карты">${TL.filter(([id]) => can('tool:' + id))
        .map(
          ([id, n, ic, k]) =>
            `<button type="button" class="tb-ib${TS.tool === id ? ' on' : ''}" data-ttool="${id}" data-tip="${n} (${k})" aria-label="${n}">${uiIcon(ic)}</button>`
        )
        .join(
          ''
        )}<span class="tb-rsep"></span><button type="button" class="tb-ib${tcal.isOpen ? ' on' : ''}" data-tcalopen="1" data-tip="Календарь кампании: дата и время, луны, события" aria-label="Календарь">${uiIcon('u-calendar')}</button>\
      ${can('layer') ? HTM`<span class="tb-rsep"></span><small class="tb-rlab">Слои</small>` : ''}${LAYERS.filter(() => can('layer'))
        .map(
          ([id, n, ic]) =>
            `<button type="button" class="tb-ib tb-lay${(TS.layer || 'tok') === id ? ' on' : ''}" data-tlayer="${id}" data-tip="${n}" aria-label="${n}" aria-pressed="${(TS.layer || 'tok') === id}">${uiIcon(ic)}</button>`
        )
        .join('')}\
      </div>
      <div class="tb-sub"></div>
      <aside class="tb-l"${TS.ui.left ? '' : ' hidden'}${TS.ui.lpos ? ` style="left:${TS.ui.lpos[0]}px;top:${TS.ui.lpos[1]}px"` : ''}></aside>
      <div class="tb-hot" role="toolbar" aria-label="Панель быстрых действий"></div>
      <div class="tb-hint"><button type="button" class="tb-hq" aria-describedby="tbHintFull" data-tip="Подсказка по мыши и клавишам" aria-label="Подсказка по мыши и клавишам">?</button><span class="tb-hs muted">${
        GM ? 'Колесо — масштаб, правая кнопка — карта и меню токена' : 'Колесо — масштаб, правая кнопка — карта и меню своего токена'
      }</span>\
      <div class="tb-hf" id="tbHintFull" role="tooltip"><b>Мышь и клавиши</b><ul>\
      <li>${GM ? 'Левая кнопка по пустому месту — рамка выбора (с Shift — добавить).' : 'Левая кнопка по своему токену — выбрать и вести, по чужому — посмотреть.'}</li>\
      <li>Правая кнопка с движением или пробел + мышь — двигать карту, правый щелчок по ${GM ? 'токену' : 'своему токену'} — его меню.</li>\
      <li>Колесо — масштаб. ${keysText()}</li></ul></div></div>\
      <div class="tb-first" hidden><b>Пустая сцена</b><p class="muted">С чего начать:</p><div class="tb-first-b">\
      <button type="button" class="btn sm" data-tmap="1">${icon('map')}Загрузить карту</button>\
      <button type="button" class="btn ghost sm" data-tfirst="add">${icon('u-add')}Добавить токены</button>\
      <button type="button" class="btn ghost sm" data-ttool="draw">${uiIcon('u-draw')}Нарисовать</button></div></div>\
      </section>${side.html()}</div>`;
    TS.cv = $('.tb-cv', TS.root);
    TS.ctx = TS.cv.getContext('2d');
    panel();
    side.sync();
    Hotbar.mount($('.tb-hot', TS.root));
    // панель игроков внизу слева (в сетевой игре)
    Users.mount();
    // список сцен слева сверху
    SNav.mount(T);
    layout();
    TS.dirtyVis = true;
    TS.cv.onpointerdown = onDown;
    window.onpointermove = onMove;
    window.onpointerup = onUp;
    TS.cv.onwheel = onWheel;
    TS.cv.oncontextmenu = e => e.preventDefault();
    // итог броска из окна кубов, брошенный на токен или строку трекера, снимается с хитов
    const dmgOf = e => Number(e.dataTransfer && e.dataTransfer.getData('text/vtt-dmg'));
    // с Shift (или с «+» перед числом) итог лечит, без него — снимается как урон
    const healOf = e => e.shiftKey || /^[+]/.test((e.dataTransfer && e.dataTransfer.getData('text/vtt-dmg')) || '');
    const dmgOver = e => {
      const ty = e.dataTransfer ? [...e.dataTransfer.types] : [];
      if (
        ty.includes('text/vtt-dmg') ||
        ty.includes('text/vtt-char') ||
        ty.includes('text/vtt-mook') ||
        (ty.includes('text/vtt-lore') && !TS.player)
      )
        e.preventDefault();
    };
    TS.cv.ondragover = dmgOver;
    TS.cv.ondrop = async e => {
      const [x, y] = toWorld(e);
      // персонаж или заготовка статиста из «Добавить на сцену» — встает туда, куда брошен
      const cid = e.dataTransfer && e.dataTransfer.getData('text/vtt-char'),
        mk = e.dataTransfer && e.dataTransfer.getData('text/vtt-mook');
      if (cid || mk) {
        e.preventDefault();
        return T.multi.dropAdd(cid, mk, x, y);
      }
      // запись лора из вкладки «Журналы» — заметка на карте со ссылкой на нее (table-notes.js)
      const lr = !TS.player && e.dataTransfer && e.dataTransfer.getData('text/vtt-lore');
      if (lr) {
        e.preventDefault();
        try {
          const o = JSON.parse(lr);
          if (o && o.book && o.page) T.notes.add(x, y, o);
        } catch (er) {
          /* не запись лора */
        }
        return;
      }
      const v = Math.abs(dmgOf(e));
      if (!v) return;
      e.preventDefault();
      const t = tokenAt(x, y);
      if (!t) return toast('Брось итог прямо на токен');
      hpTok(t, healOf(e) ? v : -v);
    };
    // персонаж или заготовка статиста из «Добавить на сцену» тянется на карту
    TS.root.addEventListener('dragstart', e => {
      const j = e.target.closest && e.target.closest('[data-tjopen]');
      if (j && e.dataTransfer && TS.store.camp) {
        const B = G$.Lore && G$.Lore.book(TS.store.camp),
          pg = B && B.pages.find(x => x.id === j.dataset.tjopen);
        e.dataTransfer.setData(
          'text/vtt-lore',
          JSON.stringify({ book: TS.store.camp, page: j.dataset.tjopen, title: (pg && pg.title) || '' })
        );
        e.dataTransfer.effectAllowed = 'copy';
        return;
      }
      const b = e.target.closest && e.target.closest('[data-taddc], [data-tmook], [data-tactor]');
      if (!b || !e.dataTransfer) return;
      const cid = b.dataset.taddc || b.dataset.tactor;
      e.dataTransfer.setData(cid ? 'text/vtt-char' : 'text/vtt-mook', cid || b.dataset.tmook);
      e.dataTransfer.effectAllowed = 'copy';
    });
    TS.root.addEventListener('dragover', e => e.target.closest('[data-tcrow]') && dmgOver(e));
    TS.root.addEventListener('drop', e => {
      const row = e.target.closest('[data-tcrow]'),
        v = row && dmgOf(e);
      if (!v) return;
      e.preventDefault();
      const t = TS.sc.tokens.find(q => q.id === row.dataset.tcrow);
      if (t) hpTok(t, healOf(e) ? Math.abs(v) : -Math.abs(v));
    });
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKeyUp);
    document.addEventListener('keydown', onKey);
    document.addEventListener('keyup', onKeyUp);
    if (!open._blur) {
      open._blur = true;
      window.addEventListener('blur', () => {
        TS.spaceDown = false;
      });
      // вернулись в окно (например, из календаря): час кампании мог смениться
      window.addEventListener('focus', () => TS.root && TS.root.isConnected && !TS.player && syncSun());
    }
    // один наблюдатель на стол: при каждом открытии старый отключается
    if (TS.ro) TS.ro.disconnect();
    TS.cvSz = null;
    TS.ro = new ResizeObserver(() => {
      resized();
      draw();
    });
    TS.ro.observe(TS.cv);
    setTimeout(fit, 30);
    setTool(TS.tool);
    TS.root.onclick = onClick;
    TS.root.oninput = e => onField(e, false);
    TS.root.onchange = e => onField(e, true);
    // блок «Настройки сцены» помнит, свернут ли он (перерисовка панели его не раскрывает заново)
    if (!TS.root._tg) {
      TS.root._tg = true;
      TS.root.addEventListener(
        'toggle',
        e => {
          if (e.target.classList && e.target.classList.contains('tb-scset')) TS.ui.scFold = !e.target.open;
          // разделы панели токена (data-fold): открыт или свернут — помнится, пока открыт стол
          const k = e.target.dataset && e.target.dataset.fold;
          if (k) (TS.ui.fold = TS.ui.fold || {})[k] = e.target.open;
        },
        true
      );
    }
    // стол игрока: рисуется глазами игрока (туман, скрытое, слова вместо хитов), интерфейс — полный, права — игрока
    if (TS.netp) {
      TS.player = true;
      $('.tb', TS.root).classList.add('netp');
      TS.dirtyVis = true;
      panel();
      draw();
    }
  }

  // холст сменил размер (открыли или закрыли панель, окно стало шире или уже): вид стола не трогаем — ни масштаб, ни положение;
  // карта остается на месте на экране, холст просто длиннее или короче (раньше вписанная карта пересчитывалась и «прыгала»)
  function resized() {
    const W = TS.cv.clientWidth,
      H = TS.cv.clientHeight;
    TS.cvSz = { W, H };
  }
  // высота стола — ровно до низа окна: страница не листается, панели листаются внутри себя
  function layout() {
    const tb = TS.root && $('.tb', TS.root);
    if (!tb) return;
    document.body.classList.add('tb-on');
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    const top = tb.getBoundingClientRect().top;
    tb.style.setProperty('--tb-h', Math.max(320, Math.round(innerHeight - top)) + 'px');
    tb.classList.toggle('no-hint', TS.ui.hint === false);
    tb.classList.toggle('no-hot', TS.ui.hot === false);
    // интерфейс гаснет без наведения (настройка стола, по умолчанию выключено)
    tb.classList.toggle('ui-fade', TS.ui.fade === true);
    document.body.classList.add('tb-on');
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }
  if (!layout._on) {
    layout._on = true;
    addEventListener('resize', () => TS.root && TS.root.isConnected && (!TS.player || TS.netp) && layout());
    // страница стола не сдвигается: даже если фокус в поле панели потянул прокрутку окна, она возвращается
    addEventListener('scroll', () => {
      const se = document.scrollingElement;
      if (se && se.scrollTop && document.body.classList.contains('tb-on')) se.scrollTop = 0;
    });
    // шапка окна могла стать выше (перенос строки, вкладки): высота стола пересчитывается
    const hd = document.querySelector('header.top');
    if (hd && typeof ResizeObserver !== 'undefined')
      new ResizeObserver(() => TS.root && TS.root.isConnected && (!TS.player || TS.netp) && layout()).observe(hd);
    // правка персонажа в окне персонажа или на листе: полоски и панель стола обновляются
    document.addEventListener('vtt-char', e => {
      if (!TS.root || !TS.root.isConnected || (TS.player && !TS.netp)) return;
      const d = e.detail || {};
      if (d.char && TS.chars[d.id] && TS.chars[d.id] !== d.char) TS.chars[d.id] = d.char;
      if (!TS.sc || !TS.sc.tokens.some(t => t.charId === d.id)) return;
      TS.dirtyVis = true;
      panel();
      draw();
      push();
    });
    // уход со стола: класс страницы снимается (иначе стол без прокрутки держал бы и другие экраны)
    new MutationObserver(() => {
      if (document.body.classList.contains('tb-on') && !(TS.root && TS.root.isConnected && $('.tb', TS.root))) {
        document.body.classList.remove('tb-on');
        // компактное окно стола не остается поверх другого экрана
        Pop.close();
        // ходы игроков сетевой игры — больше не сюда: в окно, где стол еще открыт (net-main.js net:tableHere)
        if (TS.netHere && Net.has('tableHere')) {
          TS.netHere = false;
          Net.send('tableHere', false).catch(() => {});
        }
      }
    }).observe(document.getElementById('view') || document.body, { childList: true });
  }
  // ---------- стол игрока в сетевой игре (как в Foundry: тот же стол, права игрока) ----------
  // крупные части (картинки) приходят один раз, дальше — ссылкой; разведанное и маска тумана — своим местом
  const netBig = new Map(),
    netSlot = { explored: null, fogMask: null, terD: null },
    netUnpack = o =>
      JSON.parse(JSON.stringify(o), (k, v) => (typeof v === 'string' && v[0] === '\u0002' && netBig.has(v) ? netBig.get(v) : v));
  // присланное ведущим → сцена стола игрока (выделение и вид сохраняются)
  function netTake(p) {
    if (!p || !p.scene) return false;
    for (const [k, v] of Object.entries(p.big || {})) netBig.set(k, v);
    const sc = netUnpack(p.scene);
    for (const k of ['explored', 'fogMask', 'terD']) {
      if (sc[k] === '\u0002same') sc[k] = netSlot[k];
      else netSlot[k] = sc[k] || null;
    }
    sc.drawings = sc.drawings || [];
    sc.tokens = sc.tokens || [];
    sc.walls = sc.walls || [];
    sc.combat = sc.combat || { on: false, list: [] };
    const sid = TS.sel && TS.sel.id,
      prev = TS.sc && TS.sc.id,
      was = TS.sc && TS.sc.combat && TS.sc.combat.on ? TS.sc.combat.active || '' : null;
    TS.store = { scenes: [sc], active: sc.id, camp: '' };
    TS.sc = sc;
    // копии персонажей от ведущего урезаны: помечаются, чтобы не легли на диск поверх своих (main.js char:save)
    const PC = netUnpack(p.chars || {});
    for (const c of Object.values(PC)) if (c && typeof c === 'object') c._netSlim = 1;
    Object.assign(TS.chars, PC);
    TS.sel = (sid && sc.tokens.find(t => t.id === sid)) || null;
    TS.multi = [];
    // снимок присланного: с ним сравниваются правки игрока (netSave)
    TS.netBase = JSON.parse(JSON.stringify({ tokens: sc.tokens, combat: sc.combat }));
    TS.netChp = charHp();
    if (prev !== sc.id) TS.expC = TS.visC = TS.manC = null;
    TS.dirtyVis = true;
    if (sc.combat.on && (sc.combat.active || '') !== was) turnNotice(sc);
    // календарь кампании от ведущего (без скрытых событий) — окну «Календарь»
    tcal.recv(p.cal || null);
    return true;
  }
  // игрок: «Ваш ход» крупно со звуком, «Вы следующий» — подсказкой (по мотивам monks-combat-details)
  function turnNotice(sc) {
    const C = sc.combat,
      a = C.active && sc.tokens.find(t => t.id === C.active);
    if (a && netMine(a)) {
      turnBanner('Твой ход', a.name || '');
      return chime();
    }
    const L = combatOrder(sc),
      i = L.findIndex(x => x.tid === C.active),
      nx = i >= 0 && L.length > 1 ? sc.tokens.find(t => t.id === L[(i + 1) % L.length].tid) : null;
    if (nx && netMine(nx)) toast(`Ты следующий: ${nx.name || 'твой токен'}`);
  }
  function turnBanner(big, small) {
    const host = TS.cv && TS.cv.parentElement;
    if (!host) return;
    const old = host.querySelector('.tb-turn');
    if (old) old.remove();
    const el = document.createElement('div');
    el.className = 'tb-turn';
    el.setAttribute('role', 'status');
    el.innerHTML = HTM`<b>${esc(big)}</b>${small ? `<small>${esc(small)}</small>` : ''}`;
    host.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  // короткий звон без файла (два тона); выключается «Звук хода» и общим выключателем звуков
  function chime() {
    const Q = G$.Qol;
    if ((Q && (Q.get('sfxAll') === false || Q.get('turnSnd') === false)) || navigator.webdriver) return;
    // регулятор «Звуки приложения» (sound.js)
    const k = sfxGain();
    if (!k) return;
    try {
      const ac = new AudioContext(),
        t0 = ac.currentTime;
      [660, 990].forEach((f, i) => {
        const o = ac.createOscillator(),
          g = ac.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.18 * k, t0 + i * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.16 + 0.5);
        o.connect(g).connect(ac.destination);
        o.start(t0 + i * 0.16);
        o.stop(t0 + i * 0.16 + 0.55);
      });
      setTimeout(() => ac.close(), 1200);
    } catch {
      /* без звука */
    }
  }
  // цели других участников (ник → { color, ids }); пустой список убирает
  function netTgts(m) {
    if (!m || !m.name) return;
    TS.netTgtsBy = TS.netTgtsBy || {};
    if ((m.ids || []).length) TS.netTgtsBy[m.name] = { color: m.color || '', ids: m.ids };
    else delete TS.netTgtsBy[m.name];
    if (TS.cv) draw();
  }
  // хиты персонажей на сцене (первая полоса листа): по разнице урон по персонажу-цели уходит ведущему
  function charHp() {
    const o = {};
    for (const t of (TS.sc && TS.sc.tokens) || []) {
      const ch = t.charId && TS.chars[t.charId],
        b = ch && G$.Sys && G$.Sys.bars ? (G$.Sys.bars(ch, () => {}) || [])[0] : null;
      if (b && Number.isFinite(Number(b.v))) o[t.id] = Number(b.v);
    }
    return o;
  }
  // свой персонаж, разрешения, ник и цвет — из состояния сетевой игры
  async function netMe() {
    const s = Net.has('status') ? await Net.send('status').catch(() => null) : null,
      C = (s && s.client) || {};
    TS.net = !!C.on;
    // связь с ведущим потеряна — чужие цели больше не показываются
    if (!C.on) TS.netTgtsBy = {};
    TS.netChar = C.charId || '';
    TS.netPerms = C.perms || {};
    TS.netName = C.name || '';
    TS.netColor = C.color || '';
    owners([...(C.players || []), { charId: TS.netChar, color: TS.netColor }]);
    return C;
  }
  // правки игрока на своей копии сцены → ведущему: свой токен (место, направление, маневр, цель…), урон по чужим — запросом,
  // инициатива своих. Ведущий применяет разрешенное и рассылает стол — остальное само вернется как было
  // net.js PATCH_FIELDS + место, имя и картинка (сверка — tools/tests/unit.js)
  const NET_FIELDS = [
    'x',
    'y',
    'face',
    'man',
    'reload',
    'aimAt',
    'evalAt',
    'tdef',
    'tloc',
    'tgcov',
    'tgcovdr',
    'tgt',
    'tshots',
    'tflank',
    'tschool',
    'tcov',
    'tfk',
    'tfd',
    'tdec',
    'trapid',
    'elev',
    // имя и картинка — ведущий примет только с разрешением «Имя и картинка» (net.js applyPatch)
    'name',
    'img',
    // полоски 2 и 3 своего токена (мана, броня…)
    'b2',
    'b3',
  ];
  let netSaveT = null;
  function netSave() {
    // стол, пришедший посреди перетаскивания: если за 1,5 с не придет свежий, применяется отложенный
    if (TS.netPend && !TS.drag) {
      const d = TS.netPend,
        t0 = Date.now();
      TS.netPend = null;
      setTimeout(() => (TS.netLastT || 0) <= t0 && !TS.drag && netApplyTable(d), 1500);
    }
    clearTimeout(netSaveT);
    netSaveT = setTimeout(() => {
      const B = TS.netBase;
      if (!B || !TS.sc || !Net.has('patch')) return;
      const by = id => B.tokens.find(t => t.id === id),
        same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      for (const t of TS.sc.tokens) {
        const o = by(t.id);
        if (!o) continue;
        if (netMine(t)) {
          const f = {};
          for (const k of NET_FIELDS) if (!same(t[k], o[k])) f[k] = t[k] ?? null;
          // движение запрещено ведущим — место токена не уходит
          if (!netOwn(t)) {
            delete f.x;
            delete f.y;
          }
          if (Object.keys(f).length) Net.send('patch', { sid: TS.sc.id, tokenId: t.id, f });
        } else if (t.hp && o.hp && Number(t.hp.v) !== Number(o.hp.v)) {
          // урон или лечение чужой цели (атака игрока): решает ведущий
          Net.send('patch', { sid: TS.sc.id, tokenId: t.id, hp: Number(t.hp.v) - Number(o.hp.v), log: TS.lastAtk || '' });
        }
      }
      // инициатива своих участников
      const L = (TS.sc.combat && TS.sc.combat.list) || [],
        L0 = (B.combat && B.combat.list) || [];
      for (const r of L) {
        const r0 = L0.find(x => x.tid === r.tid),
          t = TS.sc.tokens.find(q => q.id === r.tid);
        if (r0 && t && netMine(t) && r.init !== r0.init) Net.send('patch', { sid: TS.sc.id, tokenId: t.id, init: r.init });
      }
      // урон или лечение чужого персонажа (у его токена своих хитов нет — они в листе)
      const H0 = TS.netChp || {},
        H1 = charHp();
      for (const [id, v] of Object.entries(H1)) {
        const t = TS.sc.tokens.find(q => q.id === id);
        if (t && !netMine(t) && H0[id] != null && v !== H0[id])
          Net.send('patch', { sid: TS.sc.id, tokenId: id, hp: v - H0[id], log: TS.lastAtk || '' });
      }
      TS.netChp = H1;
      TS.netBase = JSON.parse(JSON.stringify({ tokens: TS.sc.tokens, combat: TS.sc.combat }));
    }, 120);
  }
  // экран «Стол» у игрока в сетевой игре: последний присланный стол ведущего; пока его нет — ожидание
  async function openNet(el) {
    TS.root = el;
    const C = await netMe();
    const last = Net.has('tableLast') ? await Net.send('tableLast').catch(() => null) : null;
    if (!last || !last.scene) {
      el.innerHTML = HTM`<section class="blk tb-netwait"><h2>Стол ведущего</h2><p class="muted">Ведущий ${esc(C.gm || '')} еще не открыл стол. Как только откроет, сцена появится здесь сама.</p></section>`;
      TS.netWait = true;
      return;
    }
    TS.netWait = false;
    // метки ведущего и других игроков — на столе игрока в главном окне
    if (api.onNetMark && !openNet._mk) {
      openNet._mk = true;
      api.onNetMark(m => TS.netp && mark(m));
    }
    return open(el, undefined, last);
  }
  // обновление стола от ведущего: на открытом столе игрока — сразу (не посреди перетаскивания)
  if (api.onNetTable)
    api.onNetTable(d => {
      if (!TS.root || !TS.root.isConnected) return;
      if (TS.netWait) return openNet(TS.root);
      if (!TS.netp) return;
      TS.netLastT = Date.now();
      if (TS.drag) return void (TS.netPend = d);
      netApplyTable(d);
    });
  function netApplyTable(d) {
    netMe().then(() => {
      if (!netTake(d)) return;
      panel();
      draw();
    });
  }
  // ---------- окно игроков ----------
  function openPlayer(el) {
    TS.root = el;
    TS.player = true;
    // сетевая игра у игрока: только присланное ведущим, свой токен можно двигать (ход уходит ведущему)
    TS.net = /[?&]net=1/.test(location.search);
    // свой персонаж и разрешения ведущего (двигать свой токен, токен партии)
    const netMe = () =>
      Net.has('status') &&
      Net.send('status').then(s => {
        TS.netChar = (s.client && s.client.charId) || '';
        TS.netPerms = (s.client && s.client.perms) || {};
        TS.netName = (s.client && s.client.name) || '';
        TS.netColor = (s.client && s.client.color) || '';
        owners([...((s.client && s.client.players) || []), { charId: TS.netChar, color: TS.netColor }]);
      });
    if (TS.net) netMe();
    // метки ведущего и других игроков
    if (TS.net && api.onNetMark && !openPlayer._mk) {
      openPlayer._mk = true;
      api.onNetMark(mark);
    }
    document.body.classList.add('player-mode');
    el.innerHTML = `<canvas class="tb-cv full"></canvas><div class="tb-notes"></div><div class="pl-wait muted" id="plWait">Ждем сцену от ведущего…</div>`;
    // сетевой игрок: панель управления (окно у телевизора ведущего остается без кнопок)
    if (TS.net) netBar(el);
    TS.cv = $('.tb-cv', el);
    TS.ctx = TS.cv.getContext('2d');
    TS.cv.onpointerdown = onDown;
    window.onpointermove = onMove;
    window.onpointerup = onUp;
    TS.cv.onwheel = onWheel;
    TS.cv.oncontextmenu = e => e.preventDefault();
    // один наблюдатель на стол: при каждом открытии старый отключается
    if (TS.ro) TS.ro.disconnect();
    TS.ro = new ResizeObserver(() => draw());
    TS.ro.observe(TS.cv);
    let first = true;
    // крупные строки от ведущего: приходят один раз, дальше — ссылкой
    const bigGot = new Map(),
      slotGot = { explored: null, fogMask: null, terD: null },
      unpack = o => JSON.parse(JSON.stringify(o), (k, v) => (typeof v === 'string' && v[0] === '' && bigGot.has(v) ? bigGot.get(v) : v));
    // выбор сцены игроками: среди сцен, открытых ведущим (глаз); «Позвать всех сюда» отменяет выбор игроков
    let plList = [],
      lastGM = null;
    const pickUI = () => {
      let box = $('.pl-scn', el);
      if (plList.length < 2 && !TS.plPick) {
        if (box) box.remove();
        return;
      }
      if (!box) {
        box = document.createElement('label');
        box.className = 'pl-scn';
        el.appendChild(box);
        box.addEventListener('change', e => pickScene(e.target.value));
      }
      const lead = plList.find(s => s.id === (lastGM && lastGM.lead)) || {};
      box.innerHTML = HTM`<small>Сцена</small><select data-plscn="1" aria-label="Сцена в окне игроков"><option value="">Где все: ${esc(lead.name || '—')}</option>${plList
        .filter(s => s.id !== lead.id)
        .map(s => `<option value="${esc(s.id)}"${TS.plPick && TS.plPick.id === s.id ? ' selected' : ''}>${esc(s.name)}</option>`)
        .join('')}</select>`;
    };
    async function pickScene(id) {
      if (!id) {
        TS.plPick = null;
        if (lastGM) recv(lastGM, true);
        return pickUI();
      }
      const st = await Parts.load('table', 'scenes'),
        scene = st && st.scenes.find(s => s.id === id);
      if (!scene) return;
      TS.plPick = { id, t: Date.now() };
      const cs = await Promise.all(scene.tokens.filter(t => t.charId).map(t => api.charLoad(t.charId))),
        m = {};
      cs.filter(Boolean).forEach(c => (m[c.id] = c));
      recv({ scene, chars: m, curtain: lastGM ? lastGM.curtain : null, local: true });
    }
    const recv = (p, again) => {
      if (p && 'handout' in p) return showHandout(el, p.handout);
      if (!p || !p.scene) return;
      if (TS.net) {
        netMe();
        // своих сцен у игрока по сети нет — выбирать не из чего
        p.pscenes = [];
      }
      for (const [k, v] of Object.entries(p.big || {})) bigGot.set(k, v);
      if (!p.local) {
        if (p.pscenes) plList = p.pscenes;
        if (!again) lastGM = { ...p, scene: unpack(p.scene), chars: unpack(p.chars || {}), big: {} };
        // игроки сами выбрали другую сцену: присланное ведущим ждет, пока они не вернутся или их не позовут
        if (TS.plPick && (p.pull || 0) > TS.plPick.t) TS.plPick = null;
        if (TS.plPick && TS.plPick.id !== p.scene.id) return pickUI();
        if (TS.plPick) TS.plPick = null;
      }
      p.scene = unpack(p.scene);
      p.chars = unpack(p.chars || {});
      // разведанное и маска приходят в своем месте: метка SAME — без изменений
      let expSame = false;
      for (const k of ['explored', 'fogMask', 'terD']) {
        if (p.scene[k] === '\u0002same') {
          p.scene[k] = slotGot[k];
          if (k === 'explored') expSame = true;
        } else {
          if (k === 'explored' && (p.scene[k] || null) === slotGot[k]) expSame = true;
          slotGot[k] = p.scene[k] || null;
        }
      }
      const prevId = TS.sc && TS.sc.id;
      // разведанное токенов от ведущего поменялось: свои канвы читаются заново
      const ek = JSON.stringify(p.scene.expTok || null);
      if (ek !== recv.ek) {
        recv.ek = ek;
        TS.expBy = null;
      }
      TS.sc = p.scene;
      TS.sc.drawings = TS.sc.drawings || [];
      Object.assign(TS.chars, p.chars || {});
      $('#plWait') && $('#plWait').remove();
      if (prevId !== TS.sc.id) {
        TS.expC = TS.visC = TS.manC = null;
      } else fog.recvMask(p.scene.fogMask);
      TS.plEl = el;
      ribbon(el);
      curtain(el, p.curtain);
      rollPlaque(el, p.roll);
      if (!p.local) tcal.recv(p.cal || null);
      pickUI();
      // то же разведанное заново не читается
      if (prevId === TS.sc.id && p.scene.explored && !expSame) {
        const i = imgX();
        // разведанное ведущего заменяет свое: закрытое кистью тумана должно пропасть и здесь
        i.onload = () => {
          if (TS.expC) {
            const x = TS.expC.getContext('2d');
            x.clearRect(0, 0, TS.expC.width, TS.expC.height);
            x.drawImage(i, 0, 0, TS.expC.width, TS.expC.height);
          }
          TS.dirtyVis = true;
          draw();
        };
        i.src = p.scene.explored;
      }
      if (TS.sc._ping && (!TS.pingAt || TS.sc._ping.t !== TS.pingAt.t) && Date.now() - TS.sc._ping.t < 4000) {
        TS.pingAt = { ...TS.sc._ping, t: Date.now() };
        if (TS.sc._ping.focus && TS.cv) {
          TS.view.x = TS.cv.clientWidth / 2 - TS.sc._ping.x * TS.view.s;
          TS.view.y = TS.cv.clientHeight / 2 - TS.sc._ping.y * TS.view.s;
        }
      }
      TS.dirtyVis = true;
      // второй экран следит за токеном (по мотивам monks-common-display): за ходящим в бою или за выбранным ведущим
      const fw = TS.sc.follow === 'active' ? TS.sc.combat && TS.sc.combat.on && TS.sc.combat.active : TS.sc.follow,
        ft = fw && TS.sc.tokens.find(t => t.id === fw && !t.hidden);
      if (ft && TS.cv && !first && prevId === TS.sc.id) {
        const [fx, fy] = tc(ft);
        TS.view.x = TS.cv.clientWidth / 2 - fx * TS.view.s;
        TS.view.y = TS.cv.clientHeight / 2 - fy * TS.view.s;
      }
      if (first || prevId !== TS.sc.id) {
        first = false;
        setTimeout(fit, 20);
      } else draw();
    };
    if (api.onTableData) api.onTableData(recv);
    else if (window.BroadcastChannel) {
      new BroadcastChannel('vtt-table').onmessage = e => recv(e.data);
      // в браузере новое окно игроков само просит отправить все заново (в приложении об этом сообщает оболочка)
      new BroadcastChannel('vtt-table-hello').postMessage(1);
    }
    Parts.load('table', 'scenes').then(s => {
      if (s && !TS.sc && !TS.net) {
        const scene = s.scenes.find(x => x.id === s.active) || s.scenes[0];
        if (scene)
          Promise.all(scene.tokens.filter(t => t.charId).map(t => api.charLoad(t.charId))).then(cs => {
            const m = {};
            cs.filter(Boolean).forEach(c => (m[c.id] = c));
            recv({ scene, chars: m, curtain: s.curtain || null });
          });
      }
    });
    api
      .sysGet('fom2')
      .then(s => {
        TS.sysCache = s;
        draw();
      })
      .catch(() => {});
  }
  // раздаточный материал из лора: картинка и текст поверх стола игроков
  // панель сетевого игрока: весь стол, к своему токену, масштаб, метка, подсказка
  function netBar(el) {
    const bar = document.createElement('div');
    bar.className = 'pl-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Управление столом');
    bar.innerHTML = HTM`<button type="button" data-plb="fit">${icon('u-fit')}<span>Весь стол</span></button><button type="button" data-plb="me">${icon('character')}<span>Мой токен</span></button><button type="button" data-plb="out" data-tip="Мельче (колесо мыши)" aria-label="Мельче">−</button><button type="button" data-plb="in" data-tip="Крупнее (колесо мыши)" aria-label="Крупнее">+</button><button type="button" data-plb="mark">${icon('u-ping')}<span>Метка</span></button><button type="button" data-plb="help" data-tip="Как пользоваться" aria-label="Как пользоваться">?</button><div class="pl-help" hidden><b>Стол ведущего</b><ul><li>Колесо мыши — масштаб, перетаскивание пустого места — сдвиг карты.</li><li>Свой токен перетаскивается мышью, если ведущий это разрешил; сквозь стены не пройти.</li><li>Метка — кнопка «Метка» и щелчок по карте, или двойной щелчок, или Ctrl+щелчок.</li><li>Лист, броски и чат — в главном окне приложения.</li></ul></div>`;
    el.appendChild(bar);
    const zoom = k => {
      if (!TS.cv) return;
      const mx = TS.cv.clientWidth / 2,
        my = TS.cv.clientHeight / 2,
        ns = clampZoom(TS.view.s * k);
      TS.view.x = mx - ((mx - TS.view.x) * ns) / TS.view.s;
      TS.view.y = my - ((my - TS.view.y) * ns) / TS.view.s;
      TS.view.s = ns;
      draw();
    };
    bar.onclick = e => {
      const b = e.target.closest('[data-plb]');
      if (!b) return;
      const k = b.dataset.plb;
      if (k === 'fit') return TS.sc && fit();
      if (k === 'in') return zoom(1.25);
      if (k === 'out') return zoom(1 / 1.25);
      if (k === 'help') return void (bar.querySelector('.pl-help').hidden = !bar.querySelector('.pl-help').hidden);
      if (k === 'mark') {
        TS.markMode = !TS.markMode;
        b.classList.toggle('on', TS.markMode);
        TS.cv.style.cursor = TS.markMode ? 'crosshair' : '';
        return;
      }
      if (k === 'me') {
        const t = TS.sc && (TS.sc.tokens || []).find(x => x.charId && x.charId === TS.netChar);
        if (!t) return toast('Твоего токена на этой сцене нет', 'bad');
        const [cx, cy] = tc(t);
        TS.view.x = TS.cv.clientWidth / 2 - cx * TS.view.s;
        TS.view.y = TS.cv.clientHeight / 2 - cy * TS.view.s;
        draw();
      }
    };
  }
  function showHandout(el, h) {
    let o = $('#handout', el);
    if (o) o.remove();
    if (!h) return;
    o = document.createElement('div');
    o.id = 'handout';
    o.className = 'handout';
    o.innerHTML = HTM`<div class="ho-b"><button type="button" class="x ho-x" data-tip="Закрыть" aria-label="Закрыть">${icon('close')}</button><h2>${esc(h.title || '')}</h2>${h.img ? `<img src="${esc(h.img)}" alt="">` : ''}\
      <div \
      class="ho-t">${cleanHTML(h.html || '')}</div>\
      </div>`;
    o.querySelector('.ho-x').onclick = () => o.remove();
    el.appendChild(o);
  }
  async function handout(h) {
    if (api.tableOpenPlayer) {
      await api.tableOpenPlayer();
      setTimeout(() => api.tablePush({ handout: h }), 1200);
    } else if (window.BroadcastChannel) new BroadcastChannel('vtt-table').postMessage({ handout: h });
  }
  // добавить токен на активную сцену извне (хроника, мастерская токенов), без открытого стола
  async function addExternal(o) {
    // стол открыт (у ведущего): токен идет в открытую сцену, иначе запись с диска потом перезаписал бы открытый стол
    if (TS.sc && TS.store && !TS.player && !TS.netp && TS.root && TS.root.isConnected) {
      const c = cell(),
        n = TS.sc.tokens.length;
      TS.sc.tokens.push({
        id: uid(),
        size: 1,
        x: (2 + (n % 8)) * c,
        y: (2 + Math.floor(n / 8)) * c,
        vision: { dark: 0 },
        light: { dim: 0 },
        ...o,
      });
      save();
      draw();
      // лист нового персонажа: без него у токена нет защит, атак и хитов персонажа
      if (o && o.charId) await needThen();
      return TS.sc.name;
    }
    const st = (await Parts.load('table', 'scenes')) || { scenes: [], active: null };
    if (!st.scenes.length) {
      const s = blankScene('Первая сцена');
      st.scenes.push(s);
      st.active = s.id;
    }
    const s = st.scenes.find(x => x.id === st.active) || st.scenes[0],
      c = (s.grid || {}).size || 70,
      n = s.tokens.length;
    s.tokens = s.tokens || [];
    s.tokens.push({
      id: uid(),
      size: 1,
      x: (2 + (n % 8)) * c,
      y: (2 + Math.floor(n / 8)) * c,
      vision: { dark: 0 },
      light: { dim: 0 },
      ...o,
    });
    await Parts.save('table', 'scenes', st);
    return s.name;
  }
  // выбор картинки токена из библиотеки мастерской токенов
  async function pickLib() {
    const lib = (await api.kvGet('tokens', [])) || [];
    if (!lib.length) {
      toast('Библиотека токенов пуста: собери токен в «Мастерской токенов»', 'bad');
      return null;
    }
    return new Promise(res => {
      const box = G$.Rules.modal(
        HTM`<h2>Библиотека токенов</h2><div class="tk-lib">${lib
          .map(
            t =>
              HTM`<figure class="tk-it"><button type="button" data-tkp="${t.id}"><img src="${t.png}" alt=""></button><figcaption>${esc(t.name)}</figcaption>\
                </figure>`
          )
          .join('')}\
          </div>`
      );
      box.onclick = e => {
        const b = e.target.closest('[data-tkp]');
        if (!b) return;
        $('#mdl').remove();
        res(lib.find(x => x.id === b.dataset.tkp).png);
      };
    });
  }
  // сцена извне, без открытого стола (пробная кампания): добавить и убрать
  // ход токеном, когда стол закрыт (игрок по сети, а ведущий на другом экране): прямо в сохраненных сценах.
  // Сцены в памяти могли устареть (их меняли без открытого стола), поэтому они не записываются поверх диска
  // ход токена по сцене, которая сейчас не открыта: к сетке, сквозь стену нельзя (как stepTo, но без зон —
  // зоны срабатывают только на открытой сцене). Возвращает false, если мешает стена
  function stepOff(s, t, x, y) {
    if (!s || !t) return false;
    const c = (s.grid || {}).size || 70,
      nx = Math.round(x / c) * c,
      ny = Math.round(y / c) * c;
    if (t.charId && Array.isArray(s.walls)) {
      const was = TS.sc;
      try {
        TS.sc = { ...s, grid: { ...(s.grid || {}), size: c }, walls: s.walls || [], drawings: s.drawings || [] };
        const h = (c * (t.size || 1)) / 2,
          ax = t.x + h,
          ay = t.y + h,
          bx = nx + h,
          by = ny + h,
          hit = cast(ax, ay, bx - ax, by - ay, moveBlockers({ ...t, size: t.size || 1 }));
        if (hit && Math.hypot(hit[0] - ax, hit[1] - ay) < Math.hypot(bx - ax, by - ay) - 1) return false;
      } finally {
        TS.sc = was;
      }
    }
    t.x = nx;
    t.y = ny;
    return true;
  }
  // метка на карте из сетевой игры: игрок (у ведущего и других игроков) или ведущий (у игроков)
  // кто каким персонажем играет: [{ charId, color }] → кольца у токенов
  function owners(list) {
    const o = {};
    for (const p of list || []) if (p && p.charId && /^#[0-9a-f]{6}$/i.test(p.color || '')) o[p.charId] = p.color;
    const j = JSON.stringify(o);
    if (j === JSON.stringify(TS.netOwners || {})) return;
    TS.netOwners = Object.keys(o).length ? o : null;
    if (TS.cv && TS.root && TS.root.isConnected) draw();
  }
  function mark(m) {
    if (!m || !Number.isFinite(+m.x) || !Number.isFinite(+m.y)) return;
    // метка с разрешенным сдвигом: экран переходит к ней (своя сцена)
    if (m.pull && TS.cv && TS.sc && (!m.sid || m.sid === TS.sc.id)) {
      TS.view.x = TS.cv.clientWidth / 2 - +m.x * TS.view.s;
      TS.view.y = TS.cv.clientHeight / 2 - +m.y * TS.view.s;
    }
    TS.marks.push({
      x: +m.x,
      y: +m.y,
      sid: String(m.sid || ''),
      name: String(m.name || '').slice(0, 40),
      color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '',
      t: Date.now(),
    });
    if (TS.marks.length > 30) TS.marks.splice(0, TS.marks.length - 30);
    if (TS.cv && TS.root && TS.root.isConnected) draw();
  }
  async function moveExternal(id, x, y, ok, face) {
    const st = await Parts.load('table', 'scenes');
    const s = st && (st.scenes || []).find(q => (q.tokens || []).some(t => t.id === id)),
      t = s && s.tokens.find(q => q.id === id);
    if (!t || !ok(t)) return false;
    // правило движения сцены: остановлено или только в свой ход (поворот на месте разрешен)
    const C = s.combat || {};
    if (
      (Math.abs(x - t.x) > 0.5 || Math.abs(y - t.y) > 0.5) &&
      (s.moveRule === 'none' || (s.moveRule === 'turn' && C.on && C.active && C.active !== t.id))
    )
      return false;
    if (!stepOff(s, t, x, y)) return 'wall';
    if (Number.isFinite(face)) t.face = face;
    await Parts.save('table', 'scenes', st);
    return true;
  }
  async function sceneAdd(name, more = {}) {
    await flush();
    const st = (await Parts.load('table', 'scenes')) || { scenes: [], active: null };
    const s = { ...blankScene(name), ...more };
    st.scenes.push(s);
    if (!st.active) st.active = s.id;
    await Parts.save('table', 'scenes', st);
    return s.id;
  }
  async function sceneDrop(id) {
    await flush();
    const st = await Parts.load('table', 'scenes');
    if (!st || !(st.scenes || []).some(s => s.id === id)) return false;
    st.scenes = st.scenes.filter(s => s.id !== id);
    if (st.active === id) st.active = st.scenes[0] ? st.scenes[0].id : null;
    await Parts.save('table', 'scenes', st);
    return true;
  }
  return {
    open,
    flush,
    openPlayer,
    handout,
    addExternal,
    pickLib,
    sceneAdd,
    sceneDrop,
    moveExternal,
    stepOff,
    mark,
    netTgts,
    owners,
    openNet,
    netOwn,
    reloadMooks: () => multi && multi.reloadMooks && multi.reloadMooks(),
    netMine,
    // функции стола для модулей удобств: напоминания хода, заготовки сцены (save, draw, panel, tc, multi)
    kit: T,
    // рабочий вход для других модулей (бросок, чат, сеть, состояния, папки сохранений): сцена, ее хранилище, персонажи и
    // общее состояние стола. _dbg ниже — только для проверок
    now: () => ({ view: TS.view, sc: TS.sc, chars: TS.chars, store: TS.store, ts: TS }),
    // для проверок: все разделы панелей открыты, список сцен вместе с настройками сцены, все поля трекера
    openAll() {
      TS.ui.fold = new Proxy({}, { get: () => true });
      TS.ui.scBoth = true;
      TS.ui.scView = '';
      TS.ui.initFull = true;
      if (TS.root && TS.root.isConnected) T.panel();
    },
    _dbg: () => ({
      view: TS.view,
      sc: TS.sc,
      chars: TS.chars,
      blockers,
      moveBlockers,
      eyes,
      ground,
      seesTok,
      lightLvl,
      isIn,
      pathCells,
      fx,
      fog,
      sceneDark,
      syncSun,
      hpWord,
      store: TS.store,
      ts: TS,
      draw,
      drawNow: drawCvNow,
      // новое на столе 0.036h: звуки на карте, боевые встречи, компактные окна, значки дверей у игроков, разведанное токенов
      amb,
      enc: Enc,
      pop: Pop,
      menus,
      doorMarks,
      seesPoint,
      storeExp,
      computeVis,
      panel,
      // видит ли кто-то из персонажей точку (по карте видимости)
      seen: (x, y) => {
        TS.dirtyVis = true;
        computeVis();
        return TS.visC.getContext('2d').getImageData(Math.floor(x * TS.FK), Math.floor(y * TS.FK), 1, 1).data[3] > 0;
      },
    }),
  };
})();

export { Table };
