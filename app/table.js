import { G$, reg } from './reg.js';
import { HTM, $, $$, Parts, cleanHTML, esc, icon, imgX, toast, uid } from './util.js';
import { TS, enterScene } from './table-state.js';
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
// свои имена для обратных ссылок из модулей, подключенных раньше
reg({ Table: () => Table });
// Стол (VTT): сцены с картой и сеткой, токены, линейка, стены и двери, свет, зрение и туман войны, бой и инициатива, окно для игроков.
// VTT Workshop © Sardor Isakhodjaev
const Table = (() => {
  // масштаб канвы тумана относительно карты

  // пробел зажат: мышь двигает карту при любом инструменте

  // что открыто в интерфейсе стола: левая и правая панели, выпадающие блоки

  // части стола вынесены в отдельные модули-фабрики (attack.js, table-*.js); им нужны сцена, персонажи и функции стола — доступ через этот объект
  const T = {
    get blockers() {
      return blockers;
    },
    get moveBlockers() {
      return moveBlockers;
    },
    get eyes() {
      return eyes;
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
  };
  // ---------- данные ----------
  function blankScene(n) {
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
    if (!TS.saveT || !TS.store) return;
    clearTimeout(TS.saveT);
    TS.saveT = null;
    if (TS.expC && TS.sc) TS.sc.explored = TS.expC.toDataURL('image/png');
    if (TS.manC && TS.sc) TS.sc.fogMask = fog.maskURL();
    await Parts.save('table', 'scenes', TS.store);
  }
  async function load() {
    TS.store = (await Parts.load('table', 'scenes')) || { scenes: [], active: null };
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
      if (k === 'explored' || k === '_ping' || k === '_hit' || k === '_sun' || k === '_hour') return undefined;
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
    const j = sceneSnap();
    if (H.last === null) H.last = j;
    else if (j !== H.last) {
      H.back.push(H.last);
      let drop = H.fwd.length > 0;
      if (H.back.length > 100) {
        H.back.shift();
        drop = true;
      }
      H.fwd = [];
      H.last = j;
      if (drop) histPrune();
    }
  }
  function histGo(dir) {
    const H = TS.hist;
    if (!H || H.sid !== TS.sc.id) return toast('Отменять пока нечего');
    clearTimeout(TS.saveT);
    if (TS.manC) TS.sc.fogMask = fog.maskURL();
    histNote();
    const from = dir < 0 ? H.back : H.fwd,
      to = dir < 0 ? H.fwd : H.back;
    if (!from.length) return toast(dir < 0 ? 'Отменять больше нечего' : 'Повторять нечего');
    to.push(H.last);
    H.last = from.pop();
    const o = sceneParse(H.last),
      // атаки по персонажам остаются в журнале: их урон записан в лист, а не в сцену, и снимается кнопкой «Отменить»
      ids = new Set((o.atkLog || []).map(x => x.id)),
      keep = (TS.sc.atkLog || []).filter(x => x.before && !x.undone && !ids.has(x.id));
    for (const k of Object.keys(TS.sc)) if (!(k in o) && !['explored', '_sun', '_hour'].includes(k)) delete TS.sc[k];
    Object.assign(TS.sc, o);
    if (keep.length) TS.sc.atkLog = [...keep, ...(TS.sc.atkLog || [])];
    TS.sel = TS.selLight = TS.selDraw = TS.selWall = null;
    TS.drag = null;
    // маска тумана из шага истории возвращается на полотно — всегда, даже если в этом шаге туман вручную выключен:
    // иначе мазки остались бы на полотне, а сохранение записало бы «будущую» маску и стерло повтор.
    // Полотно создается заново и читает маску шага (TS.sc.fogMask).
    if (TS.manC) fog.reset();
    TS.dirtyVis = true;
    toast(
      `${dir < 0 ? 'Отменено' : 'Повторено'} (еще ${dir < 0 ? H.back.length : H.fwd.length})` +
        (keep.length ? '. Урон персонажам снимается кнопкой «Отменить» в журнале атак' : '')
    );
    panel();
    draw();
    save(true);
  }
  // noHist — сохранить без шага истории (частые служебные правки); если раньше уже ждало обычное сохранение, шаг все равно пишется
  let saveHist = false;
  function save(now, noHist) {
    clearTimeout(TS.saveT);
    if (!noHist) saveHist = true;
    TS.saveT = setTimeout(
      () => {
        TS.saveT = null;
        // маска тумана — до снимка истории: так Ctrl+Z отменяет и мазки кисти
        if (TS.manC && TS.sc) TS.sc.fogMask = fog.maskURL();
        if (saveHist) histNote();
        saveHist = false;
        if (TS.expC && TS.sc) TS.sc.explored = TS.expC.toDataURL('image/png');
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
  const packBig = (obj, add) =>
    JSON.parse(
      JSON.stringify(obj, (k, v) => {
        if (typeof v !== 'string' || v.length < BIG) return v;
        let r = bigSent.get(v);
        if (!r) {
          r = '' + (bigSent.size + 1);
          bigSent.set(v, r);
          add[r] = v;
        }
        return r;
      })
    );
  // Разведанное и маска тумана меняются часто: в общий пул не попадают (он рос бы без конца). У каждого поля одно место:
  // новое значение уходит целиком и заменяет прежнее, неизменное — меткой SAME.
  const SAME = '\u0002same';
  const slotSent = { explored: null, fogMask: null };
  const slot = (k, v) => {
    v = v || null;
    if (v && v === slotSent[k]) return SAME;
    slotSent[k] = v;
    return v;
  };
  const resend = () => {
    bigSent.clear();
    slotSent.explored = slotSent.fogMask = null;
  };
  if (api.onAppKey)
    api.onAppKey(k => {
      if (k !== 'playerNew') return;
      resend();
      if (TS.sc && !TS.player) push();
    });
  else if (window.BroadcastChannel)
    new BroadcastChannel('vtt-table-hello').onmessage = () => {
      resend();
      push();
    };
  // не чаще раза в 150 мс: уже назначенная отправка не откладывается (иначе частые вызовы не дали бы отправить ничего)
  function push() {
    if (TS.pushT) return;
    TS.pushT = setTimeout(() => {
      TS.pushT = null;
      if (!TS.sc || !TS.store) return;
      const big = {},
        scene = packBig({ ...TS.sc, explored: null, fogMask: null }, big);
      scene.explored = slot('explored', TS.expC ? TS.expC.toDataURL('image/png') : TS.sc.explored);
      scene.fogMask = slot('fogMask', fog.maskURL());
      const payload = {
        scene,
        curtain: TS.store.curtain || null,
        chars: Object.fromEntries(
          TS.sc.tokens.filter(t => t.charId && TS.chars[t.charId]).map(t => [t.charId, slimChar(TS.chars[t.charId])])
        ),
      };
      payload.chars = packBig(payload.chars, big);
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
      i.src = src;
      TS.imgs[src] = i;
    }
    return TS.imgs[src].complete ? TS.imgs[src] : null;
  };

  const {
    shapePts,
    outlineSegs,
    simplify,
    blockers,
    moveBlockers,
    eyes,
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
    lightPoly,
    losFresh,
    mk,
  } = makeVision(T);
  // туман вручную, свет по часу кампании, живые эффекты, окно игроков, импорт UVTT, сводка отряда
  const fog = makeFog(T),
    { fogOn, manMask } = fog,
    { sceneDark, syncSun, sunLine } = makeSky(T),
    fx = makeFx(T),
    travel = makeTravel(T),
    { hpWord, drawWord, ribbon, curtain } = makePlayer(T),
    { importUVTT } = makeUvtt(T),
    { partyOverview } = makeParty(T);
  const { draw, bbox, wallShapePts, drawingAt, seesToken } = makeDraw(T);
  // ---------- ввод ----------
  const toWorld = e => {
    const r = TS.cv.getBoundingClientRect();
    return [(e.clientX - r.left - TS.view.x) / TS.view.s, (e.clientY - r.top - TS.view.y) / TS.view.s];
  };

  const { drawTpl, cellsD, pathCells, mSnapPt, snap, tokenAt, lightAt, wallAt } = makeRuler(T);
  const { onDown, onMove, onUp, onWheel, onKeyUp, onKey } = makeInput(T);
  function setTool(t) {
    TS.tool = t;
    TS.wallStart = null;
    if (TS.drag && TS.drag.poly) TS.drag = null;
    const sb = $('.tb-sub', TS.root);
    if (sb) sb.innerHTML = subBar();
    $$('[data-ttool]', TS.root).forEach(b => b.classList.toggle('on', b.dataset.ttool === t));
    TS.cv.style.cursor = t === 'select' ? 'default' : 'crosshair';
    draw();
  }

  function subBar() {
    const sel = (key, list, cur, title) =>
      HTM`<label class="tb-dd" title="${title}"><small>${title}</small><select data-tsel="${key}">${list
        .map(([id, n]) => `<option value="${id}"${cur === id ? ' selected' : ''}>${n}</option>`)
        .join('')}</select>\
        </label>`;
    const tip = t => `<button type="button" class="tb-ib" data-ttip="1" title="${esc(t)}">?</button>`;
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
        HTM`<label class="tb-dd" title="Низ новых стен; пусто — от пола"><small>Низ</small><input type="number" step="0.5" data-twdef="b" value="${(TS.wallDef || {}).b ?? ''}" placeholder="пол" style="width:4.5rem"></label>\
          <label class="tb-dd" title="Верх новых стен; пусто — до потолка (закрывает все)"><small>Верх</small><input type="number" step="0.5" data-twdef="t" value="${(TS.wallDef || {}).t ?? ''}" placeholder="потолок" style="width:4.5rem"></label>` +
        tip(
          'Щелкай, чтобы ставить точки стены. С Ctrl — дверь, с Shift — без привязки к сетке, Esc — закончить. Правый щелчок по стене удаляет ее. Низ и верх задают высоту новых стен: низкая стена (забор, парапет) не закрывает обзор тому, чьи глаза выше. Высоту готовой стены меняют, выбрав ее щелчком в режиме выбора.'
        )
      );
    if (TS.tool === 'fog') return fog.subBar(sel, tip);
    if (TS.tool === 'ping') return tip('Щелчок ставит метку, ее видят все. Shift+щелчок еще и переводит к ней экраны игроков.');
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
        HTM`<select data-tmlinger="1" title="Сколько держится линейка после отпускания">${[
          [0, 'гаснет сразу'],
          [1500, 'держится 1,5 с'],
          [5000, 'держится 5 с'],
          [-1, 'до следующего щелчка'],
        ]
          .map(([v, n]) => `<option value="${v}"${(TS.ui.linger ?? 1500) === v ? ' selected' : ''}>${n}</option>`)
          .join('')}\
          </select>` +
        (TS.mShape !== 'line'
          ? HTM`<label class="chk small" title="Шаблон остается на карте, его видят и игроки"><input type="checkbox" data-tmk${TS.mKeep ? ' checked' : ''}>\
            <span>Оставлять</span></label><input type="color" data-tst="color" value="${TS.style.color}" title="Цвет шаблона">`
          : '') +
        ((TS.sc.templates || []).length
          ? `<button type="button" class="tb-ib wide" data-tmclr="1" title="Убрать шаблоны с карты">× ${TS.sc.templates.length}</button>`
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
        HTM`<input type="color" data-tst="color" value="${TS.style.color}" title="Цвет"><label class="tb-dd" title="Толщина линии">\
          <small>Толщина</small><input type="number" min="1" max="40" data-tst="width" value="${TS.style.width}"></label>
      <details class="tb-menu">\
          <summary title="Свойства рисунка">Свойства</summary><div><label class="chk small"><input type="checkbox" data-tst="fill"${TS.style.fill ? ' checked' : ''}\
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
  const { gurpsTok, targetCalc, engOf, reloadDone, swapMag, targetBox, attack, undoAttack, fateAdjust, atkLogHTML } = makeAttack(T);
  const { runZones, stayDrop, tokMenu, groupRoll } = makeZones(T);
  const {
    hpTok,
    inCampScene,
    floors,
    floorNext,
    goScene,
    give,
    partyPut,
    partyTake,
    xpDialog,
    command,
    versus,
    panel,
    centerOn,
    fit,
    addToken,
    tickConds,
    resCharTrack,
  } = makePanels(T);
  const { onClick, onField } = makeEvents(T);
  // ---------- открыть стол ----------
  const useCamp = id => {
    TS.store.camp = id || '';
    let s = TS.store.scenes.find(x => x.id === TS.store.active && inCampScene(x)) || TS.store.scenes.find(inCampScene);
    if (!s) {
      s = blankScene('Первая сцена');
      if (TS.store.camp) s.camp = TS.store.camp;
      TS.store.scenes.push(s);
    }
    enterScene(s);
    needThen();
  };
  async function open(el, camp) {
    TS.root = el;
    TS.player = false;
    // недописанное сохранение прошлого открытия пишется сразу, иначе загрузка с диска его потеряла бы
    await flush();
    // персонажи перечитываются при каждом открытии стола: пока он был закрыт, их могли поменять на листе
    // (очистка на месте: модули стола держат ссылку на этот объект)
    for (const k of Object.keys(TS.chars)) delete TS.chars[k];
    await load();
    // показ токенов на экране (tv) не переживает повторное открытие стола
    for (const s of TS.store.scenes) for (const t of s.tokens || []) if (t.tv) t.tv.on = false;
    TS.tvList = null;
    TS.tvDate = '';
    if (typeof G$.Lore !== 'undefined') await G$.Lore.ensure();
    if (TS.store.camp && !G$.Lore.book(TS.store.camp)) TS.store.camp = '';
    if (camp !== undefined) useCamp(camp);
    else if (!inCampScene(TS.sc)) useCamp(TS.store.camp);
    TS.sysCache = await api.sysGet('fom2').catch(() => null);
    syncSun();
    const TL = [
      ['select', 'Выбор и перемещение', 'character', 'V'],
      ['measure', 'Линейка и шаблоны', 'map', 'R'],
      ['walls', 'Стены и двери', 'shield', 'W'],
      ['draw', 'Рисование', 'texts', 'D'],
      ['light', 'Свет', 'light', 'L'],
      ['fog', 'Туман вручную', 'u-fog-brush', 'F'],
      ['ping', 'Метка', 'vision', 'P'],
    ];
    TS.root.innerHTML = HTM`<div class="tb fv${TS.ui.right ? '' : ' no-r'}"><section class="tb-c"><canvas class="tb-cv"></canvas>
      <div class="tb-top">\
      <button type="button" class="tb-ib wide${TS.ui.left ? ' on' : ''}" data-tui="left" title="Сцены, настройки сцены, добавить на сцену">${icon('map')}<span \
      class="tb-scn">\
      </span>${icon('chevron')}</button>
        <span class="sp"></span>
        <label class="tb-ib tg" title="Туман войны для ведущего">\
      <input type="checkbox" id="tbFog"${TS.gmFog ? ' checked' : ''}>${icon('fog')}</label>
        <label class="tb-ib tg" title="Смотреть глазами игроков">\
      <input type="checkbox" id="tbPrev"${TS.preview ? ' checked' : ''}>${icon('vision')}</label>
        <button type="button" class="tb-ib" data-tov="1" title="Сводка отряда: хиты, защита, восприятие, языки, деньги, свет">${icon('u-party-overview')}</button>
        <button type="button" class="tb-ib wide${(TS.store.curtain || {}).on ? ' on' : ''}" data-tcurtain="1" title="Занавес: закрыть окно игроков картинкой или экраном с названием сцены">      ${icon('u-curtain')}Занавес</button>
        <span class="tb-fl row gap">\
      </span><button type="button" class="tb-ib" data-tfit="1" title="Показать всю карту">${icon('template')}</button>
        <button type="button" class="tb-ib" data-sndopen="1" title="Звук: обстановка и эффекты">${icon('u-ambience')}</button>
        <button type="button" class="tb-ib \
      wide" data-tplayer="1" title="Открыть окно игроков на втором экране">${icon('export')}Игрокам</button>
        <button type="button" class="tb-ib${TS.ui.right ? ' on' : ''}" \
      data-tui="right" title="Панель токена и боя">${icon('initiative')}</button>\
      </div>
      <div class="tb-rail">${TL.map(
        ([id, n, ic, k]) =>
          `<button type="button" class="tb-ib${TS.tool === id ? ' on' : ''}" data-ttool="${id}" title="${n} (${k})">${icon(ic)}</button>`
      ).join('')}\
      </div>
      \
      <div class="tb-sub">\
      </div>
      <aside class="tb-l"${TS.ui.left ? '' : ' hidden'}></aside>
      <div class="tb-hint muted">Пробел + мышь — двигать карту. Колесо — приблизить или отдалить. \
      Двойной щелчок по двери открывает и закрывает ее. Alt — показать все токены. Ctrl+Z — отменить.</div>\
      </section><aside class="tb-r"></aside></div>`;
    TS.cv = $('.tb-cv', TS.root);
    TS.ctx = TS.cv.getContext('2d');
    panel();
    TS.dirtyVis = true;
    TS.cv.onpointerdown = onDown;
    window.onpointermove = onMove;
    window.onpointerup = onUp;
    TS.cv.onwheel = onWheel;
    TS.cv.oncontextmenu = e => e.preventDefault();
    // итог броска из окна кубов, брошенный на токен или строку трекера, снимается с хитов
    const dmgOf = e => Number(e.dataTransfer && e.dataTransfer.getData('text/vtt-dmg'));
    const dmgOver = e => {
      if (e.dataTransfer && [...e.dataTransfer.types].includes('text/vtt-dmg')) e.preventDefault();
    };
    TS.cv.ondragover = dmgOver;
    TS.cv.ondrop = e => {
      const v = dmgOf(e);
      if (!v) return;
      e.preventDefault();
      const [x, y] = toWorld(e),
        t = tokenAt(x, y);
      if (!t) return toast('Брось итог прямо на токен');
      hpTok(t, -v);
    };
    TS.root.addEventListener('dragover', e => e.target.closest('[data-tcrow]') && dmgOver(e));
    TS.root.addEventListener('drop', e => {
      const row = e.target.closest('[data-tcrow]'),
        v = row && dmgOf(e);
      if (!v) return;
      e.preventDefault();
      const t = TS.sc.tokens.find(q => q.id === row.dataset.tcrow);
      if (t) hpTok(t, -v);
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
    TS.ro = new ResizeObserver(() => draw());
    TS.ro.observe(TS.cv);
    setTimeout(fit, 30);
    setTool(TS.tool);
    TS.root.onclick = onClick;
    TS.root.oninput = e => onField(e, false);
    TS.root.onchange = e => onField(e, true);
  }

  // ---------- окно игроков ----------
  function openPlayer(el) {
    TS.root = el;
    TS.player = true;
    document.body.classList.add('player-mode');
    el.innerHTML = `<canvas class="tb-cv full"></canvas><div class="pl-wait muted" id="plWait">Ждем сцену от ведущего…</div>`;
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
      slotGot = { explored: null, fogMask: null },
      unpack = o => JSON.parse(JSON.stringify(o), (k, v) => (typeof v === 'string' && v[0] === '' && bigGot.has(v) ? bigGot.get(v) : v));
    const recv = p => {
      if (p && 'handout' in p) return showHandout(el, p.handout);
      if (!p || !p.scene) return;
      for (const [k, v] of Object.entries(p.big || {})) bigGot.set(k, v);
      p.scene = unpack(p.scene);
      p.chars = unpack(p.chars || {});
      // разведанное и маска приходят в своем месте: метка SAME — без изменений
      let expSame = false;
      for (const k of ['explored', 'fogMask']) {
        if (p.scene[k] === '\u0002same') {
          p.scene[k] = slotGot[k];
          if (k === 'explored') expSame = true;
        } else {
          if (k === 'explored' && (p.scene[k] || null) === slotGot[k]) expSame = true;
          slotGot[k] = p.scene[k] || null;
        }
      }
      const prevId = TS.sc && TS.sc.id;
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
      if (s && !TS.sc) {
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
  function showHandout(el, h) {
    let o = $('#handout', el);
    if (o) o.remove();
    if (!h) return;
    o = document.createElement('div');
    o.id = 'handout';
    o.className = 'handout';
    o.innerHTML = HTM`<div class="ho-b"><button type="button" class="x ho-x" title="Закрыть">${icon('close')}</button><h2>${esc(h.title || '')}</h2>${h.img ? `<img src="${esc(h.img)}" alt="">` : ''}\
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
  return {
    open,
    flush,
    openPlayer,
    handout,
    addExternal,
    pickLib,
    _dbg: () => ({
      view: TS.view,
      sc: TS.sc,
      chars: TS.chars,
      blockers,
      moveBlockers,
      eyes,
      pathCells,
      fx,
      fog,
      sceneDark,
      syncSun,
      hpWord,
      store: TS.store,
      ts: TS,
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
