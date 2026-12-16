import { G$ } from './reg.js';
import { $, askOk, askText, toast, uid } from './util.js';
import { MapNest } from './map-nest.js';
import { KINDS } from './mapmaker-data.js';
import { LEVELS } from './mapmaker-levels.js';
// Картограф: нажатия и поля боковой панели (onClick, onField)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из mapmaker.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeMEvents(X) {
  async function onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.mmt) return X.setTool(ds.mmt);
    if (ds.mmrefurn) return X.refurnish();
    if (ds.mmgenfold) {
      X.opt.genOpen = !X.opt.genOpen;
      return X.side();
    }
    if (ds.mmgen === 'undo') return X.undoGen();
    if (ds.mmgen) return X.generate(ds.mmgen === 'again');
    if (ds.mmrenum) return X.renumber();
    if (ds.mmrsel || ds.mmrlink || ds.mmropen) return X.roomAct(ds);
    if (ds.mmpin && X.sel) {
      const it = X.findItem(X.sel);
      if (!it) return;
      if (ds.mmpin === 'open') return G$.go && G$.go('lore', { loreBook: it.book, lorePage: it.page });
      const r = await X.askLorePage();
      if (!r) return;
      X.snapshot();
      Object.assign(it, r);
      X.persist();
      X.paint();
      return X.side();
    }
    if (ds.mmbool && X.sel) {
      X.boolOp = { op: ds.mmbool, id: X.sel };
      const ht =
        ds.mmbool === 'cut'
          ? 'Щелкни по области, которую нужно вырезать из выбранной'
          : 'Щелкни по области, которую нужно слить с выбранной';
      const hb = X.root.querySelector('.mm-hint');
      if (hb) hb.textContent = ht;
      return toast(ht);
    }
    if (ds.mmtplit && X.sel) {
      const r = X.selRect();
      return r && X.saveTpl(...r, X.findItem(X.sel));
    }
    // свой узор: выбранной области — заливкой, иначе — материалом пола
    if (ds.mmupat) {
      const cur = X.sel && X.findItem(X.sel);
      if (cur && cur.t === 'area') {
        const L = X.layerOf(X.sel);
        if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        X.snapshot();
        cur.pat = ds.mmupat;
        X.persist();
        X.paint();
        return X.side();
      }
      X.opt.mat = ds.mmupat;
      return X.setTool('floor');
    }
    // быстрый цвет: выбранному предмету (инструмент «Выбор») или будущему предмету
    if (ds.mmsw) {
      const cur = X.tool === 'select' && X.sel && X.findItem(X.sel);
      if (cur) {
        const L = X.layerOf(X.sel);
        if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
        X.snapshot();
        cur[X.mainOf(cur.t)] = ds.mmsw;
        X.persist();
        X.paint();
        return X.side();
      }
      const k = X.colKey();
      if (!k) return;
      X.opt.col[k] = { ...(X.opt.col[k] || {}), [X.mainOf(X.tool)]: ds.mmsw };
      return X.tools();
    }
    if (ds.mmcreset) {
      delete X.opt.col[X.colKey()];
      return X.tools();
    }
    if (ds.mmtf && X.sel) {
      const cur = X.findItem(X.sel),
        L = X.layerOf(X.sel);
      if (!cur) return;
      if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
      X.snapshot();
      X.transform(cur, ds.mmtf);
      X.persist();
      X.paint();
      return X.side();
    }
    if (ds.mmundo) return X.undoStep(true);
    if (ds.mmredo) return X.undoStep(false);
    if (ds.mmfit) return (X.fit(), X.selBox());
    if (ds.mmback) {
      X.M = null;
      return X.list();
    }
    if (ds.mmspr) {
      X.opt.sprite = ds.mmspr;
      return X.setTool('sprite');
    }
    if (ds.mmcrumb) return X.gotoMap(ds.mmcrumb);
    if (ds.mmnestup) return X.gotoMap(X.M.parent);
    if (ds.mmnest && X.sel) {
      const it = X.findItem(X.sel);
      if (!it) return;
      if (ds.mmnest === 'open') return X.gotoMap(it.child);
      if (ds.mmnest === 'unlink') {
        X.snapshot();
        MapNest.unlink(X.store.maps, X.M.id, it.id);
        X.persist();
        return (X.side(), X.paint());
      }
      if (ds.mmnest === 'link') {
        const cid = ($('[data-mmnestmap]', X.root) || {}).value,
          r = MapNest.link(X.store.maps, X.M.id, it.id, cid);
        if (!r.ok) return toast(r.why, 'bad');
        X.snapshot();
        X.persist();
        toast(`Связано: «${MapNest.byId(X.store.maps, cid).name}»`);
        return (X.side(), X.paint());
      }
      if (ds.mmnest === 'new') {
        const kind = ($('[data-mmnestkind]', X.root) || {}).value || 'battle',
          def = it.name || it.title || X.itemName(it),
          n = await askText('Название вложенной карты', String(def || KINDS[kind].name).slice(0, 60));
        if (n === null || n === undefined) return;
        const m = X.newMap(kind, String(n).trim() || KINDS[kind].name);
        X.store.maps.push(m);
        const r = MapNest.link(X.store.maps, X.M.id, it.id, m.id);
        if (!r.ok) {
          X.store.maps = X.store.maps.filter(x => x !== m);
          return toast(r.why, 'bad');
        }
        X.snapshot();
        X.persist();
        toast(`Создана «${m.name}» и привязана`);
        return (X.side(), X.paint());
      }
      return;
    }
    if (ds.mmasset) {
      X.opt.asset = ds.mmasset;
      X.loadDim(X.opt.asset);
      return X.setTool('asset');
    }
    // ракурс в панели «Ассеты» и у выбранного предмета
    if (ds.mmpv) {
      X.opt.pview = ds.mmpv;
      return X.side();
    }
    if (ds.mmiv && X.sel) {
      const it = X.findItem(X.sel),
        r = it ? await X.nearestAlt(it, ds.mmiv) : null;
      if (!it || !r) return;
      X.snapshot();
      if (!it.pid && X.propAt(it.src)) it.pid = X.propAt(it.src)[0];
      // та же роль: если сейчас картинка набора с тем же номером раздела — берется первая подходящая
      it.src = r.src;
      X.persist();
      X.paint();
      if (!r.exact) toast('Точного варианта нет — подобран ближайший');
      return X.side();
    }
    if (ds.mmswap && X.sel) {
      const it = X.findItem(X.sel);
      if (!it) return;
      X.snapshot();
      it.src = ds.mmswap;
      X.persist();
      X.paint();
      return X.side();
    }
    // текстура: кисть пола, узор новых областей или узор выбранной области
    if (ds.mmtex) {
      if (ds.mmtexk === 'mat') X.opt.mat = ds.mmtex;
      else if (ds.mmtexk === 'apat') X.opt.apat = ds.mmtex;
      else if (ds.mmtexk === 'ipat' && X.sel) {
        const it = X.findItem(X.sel),
          LL = X.layerOf(X.sel);
        if (!it) return;
        if (LL && LL.locked) return toast(`Слой «${LL.name}» закрыт от правки`, 'bad');
        X.snapshot();
        it.pat = ds.mmtex;
        X.persist();
        X.paint();
      }
      if (ds.mmtexk !== 'ipat') X.tools();
      return X.side();
    }
    if (ds.mmlact) {
      if (X.M.active === ds.mmlact && e.detail === 2) {
        const L = X.M.layers.find(x => x.id === ds.mmlact),
          n = await askText('Название слоя', L.name);
        if (n) {
          L.name = String(n).trim() || L.name;
          X.persist();
        }
      }
      X.M.active = ds.mmlact;
      return X.side();
    }
    if (ds.mmlvis) {
      const L = X.M.layers.find(x => x.id === ds.mmlvis);
      L.visible = L.visible === false;
      X.persist();
      X.paint();
      return X.side();
    }
    if (ds.mmllock) {
      const L = X.M.layers.find(x => x.id === ds.mmllock);
      L.locked = !L.locked;
      X.persist();
      return X.side();
    }
    if (ds.mmlup || ds.mmldn) {
      const i = X.M.layers.findIndex(x => x.id === (ds.mmlup || ds.mmldn)),
        j = i + (ds.mmlup ? 1 : -1);
      if (j < 0 || j >= X.M.layers.length) return;
      X.snapshot();
      [X.M.layers[i], X.M.layers[j]] = [X.M.layers[j], X.M.layers[i]];
      X.persist();
      X.paint();
      return X.side();
    }
    if (ds.mmladd) {
      const n = await askText('Название слоя', 'Новый слой');
      if (!n) return;
      X.snapshot();
      const L = {
        id: uid(),
        name: String(n).trim() || 'Слой',
        visible: true,
        locked: false,
        opacity: 1,
        items: [],
        cells: [],
        mat: {},
        elev: {},
      };
      X.M.layers.push(L);
      X.M.active = L.id;
      X.persist();
      return X.side();
    }
    if (ds.mmldel) {
      if (X.M.layers.length < 2) return toast('Хотя бы один слой должен остаться', 'bad');
      const L = X.M.layers.find(x => x.id === ds.mmldel);
      if (
        (L.items.length || (L.cells || []).length || Object.keys(L.mat || {}).length || Object.keys(L.elev || {}).length) &&
        !(await askOk(`Удалить слой «${L.name}» вместе с содержимым?`))
      )
        return;
      X.snapshot();
      X.M.layers = X.M.layers.filter(x => x !== L);
      if (X.M.active === L.id) X.M.active = X.M.layers[X.M.layers.length - 1].id;
      if (X.sel && !X.findItem(X.sel)) X.sel = null;
      X.persist();
      X.paint();
      return X.side();
    }
    const it = X.sel && X.findItem(X.sel);
    if (it && (ds.mmdelit || ds.mmdup || ds.mmup || ds.mmdn)) {
      const L = X.layerOf(X.sel);
      if (L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
      X.snapshot();
      if (ds.mmdelit) {
        L.items = L.items.filter(x => x !== it);
        X.sel = null;
      }
      if (ds.mmdup) {
        const c = JSON.parse(JSON.stringify(it));
        c.id = uid();
        X.moveItem(c, X.M.cell / 2, X.M.cell / 2);
        L.items.push(c);
        X.sel = c.id;
      }
      if (ds.mmup || ds.mmdn) {
        const i = L.items.indexOf(it),
          j = i + (ds.mmup ? 1 : -1);
        if (j >= 0 && j < L.items.length) [L.items[i], L.items[j]] = [L.items[j], L.items[i]];
      }
      X.persist();
      X.paint();
      return X.side();
    }
    if (ds.mmex) return X.exportMap(ds.mmex);
  }
  function onField(e) {
    const t = e.target,
      ds = t.dataset || {},
      num = t.type === 'number' || t.type === 'range';
    // поиск значка: прячем лишние кнопки и пустые категории, без перерисовки панели
    if (ds.mmsq) {
      X.sprQ = t.value;
      return X.sprFilter();
    }
    // раздел текстур в выборе материала
    if (ds.mmtexcat) {
      X.opt.texcat = t.value;
      return X.side();
    }
    // ассеты: группа, стиль, размер при установке
    if (ds.mmpk) {
      X.opt.pkit = t.value;
      return X.side();
    }
    if (ds.mmag || ds.mmas || ds.mmac || ds.mmak || ds.mmav || ds.mmasec) {
      if (ds.mmag) X.opt.agroup = t.value;
      if (ds.mmas) X.opt.astyle = t.value;
      if (ds.mmak) X.opt.akit = t.value;
      if (ds.mmav) X.opt.aview = t.value;
      if (ds.mmasec) X.opt.asec = t.value;
      if (ds.mmac) X.opt.assetCells = Number(t.value) > 0 ? Math.max(0.25, Number(t.value)) : '';
      if (e.type === 'change' && !ds.mmac) X.side();
      return;
    }
    // настройки генератора: только запоминаются; вид (комнаты или пещера) меняет набор полей
    if (ds.mmg) {
      X.opt.gen[ds.mmg] = ds.mmg === 'cw' || ds.mmg === 'rough' || ds.mmg === 'ruin' ? Number(t.value) : t.value;
      // тип уровня подставляет настройки комнат, формы, свет и заброшенность; дальше их можно менять по одному
      if (ds.mmg === 'level' && LEVELS[t.value]) {
        const Lv = LEVELS[t.value],
          near = (v, list) => String(list.map(Number).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)));
        Object.assign(X.opt.gen, Lv.p, {
          hub: Lv.p.hub ? 'on' : '',
          loops: near(Lv.p.loops ?? 0.3, [0, 0.15, 0.3, 0.5]),
          shapes: [...new Set(Lv.p.shapes)],
          ruin: Lv.ruin,
          light: '',
          furn: 'purpose',
        });
        X.side();
      }
      if (ds.mmg === 'kind' && e.type === 'change') X.side();
      return;
    }
    if (ds.mmgs) {
      if (e.type !== 'change') return;
      const S = new Set(X.opt.gen.shapes);
      if (t.checked) S.add(ds.mmgs);
      else if (S.size > 1) S.delete(ds.mmgs);
      else t.checked = true; // хотя бы одна форма комнат
      X.opt.gen.shapes = Object.keys(X.GEN_SHAPES).filter(k => S.has(k));
      return;
    }
    if (ds.mmdl || ds.mmdlown) return e.type === 'change' && X.onLook(t, ds);
    if (ds.mmnums) {
      if (e.type !== 'change') return;
      X.snapshot();
      X.M.nums = t.checked;
      if (X.M.nums && !X.roomsOf().length) X.autoRooms();
      X.persist();
      X.paint();
      X.tools();
      return X.side();
    }
    // заметка комнаты в ключе: один шаг отмены на всю правку поля
    if (ds.mmrn) {
      const it = X.findItem(ds.mmrn);
      if (!it) return;
      if (!t._snap) {
        X.snapshot();
        t._snap = true;
      }
      it.note = t.value;
      return X.persist();
    }
    if (ds.mmo) {
      const v = t.type === 'checkbox' ? t.checked : num ? Number(t.value) : t.value;
      if (ds.mmo === 'dstyle') {
        if (e.type !== 'change') return;
        X.snapshot();
        X.M.dstyle = v;
        delete X.M.dcol; // у нового стиля — его цвета
        X.persist();
        X.paint();
        return X.tools();
      }
      X.opt[ds.mmo] = ds.mmo === 'elev' ? Number(v) : v;
      // смена вида или формы меняет набор полей и цвета вида
      if (e.type === 'change' && ['pmode', 'shape', 'area', 'line', 'label', 'mat', 'smode', 'furn', 'rshape', 'deco'].includes(ds.mmo))
        X.tools();
      return;
    }
    // цвет и ширина до нанесения: запоминаются для этого вида
    if (ds.mmc) {
      const k = X.colKey();
      if (!k) return;
      const c = { ...(X.opt.col[k] || {}) };
      if (ds.mmc === 'w') {
        if (Number(t.value) > 0) c.w = Number(t.value);
        else delete c.w;
      } else c[ds.mmc] = t.value;
      X.opt.col[k] = c;
      const rb = $('[data-mmcreset]', X.root);
      if (rb) rb.disabled = false;
      else if (e.type === 'change') X.tools();
      return;
    }
    // свои цвета подземелья: пол, стены, фон
    if (ds.mmd) {
      if (!t._snap) {
        X.snapshot();
        t._snap = true;
      }
      X.M.dcol = { ...(X.M.dcol || {}), [ds.mmd]: t.value };
      X.persist();
      return X.paint();
    }
    if (ds.mmm) {
      if (e.type !== 'change' && ds.mmm !== 'name' && ds.mmm !== 'tex') return;
      if (ds.mmm === 'name') X.M.name = t.value;
      else if (ds.mmm === 'tex') {
        if (!t._snap) {
          X.snapshot();
          t._snap = true;
        }
        X.M.tex = Number(t.value);
        X.paint();
      } else {
        X.snapshot();
        if (ds.mmm === 'cw') X.M.w = Math.max(4, Math.min(2000, Number(t.value) || 4)) * X.M.cell;
        if (ds.mmm === 'ch') X.M.h = Math.max(4, Math.min(2000, Number(t.value) || 4)) * X.M.cell;
        if (ds.mmm === 'patK') {
          if (Number(t.value) > 0 && Number(t.value) !== 1) X.M.patK = Number(t.value);
          else delete X.M.patK;
        }
        if (ds.mmm === 'grid') {
          X.M.grid.type = t.value;
          X.M.grid.show = t.value !== 'none';
        }
        if (ds.mmm === 'bg') X.M.bg = t.value;
        // масштаб клетки и темп пути: пустое поле — не задано
        if (ds.mmm === 'unit' || ds.mmm === 'pace') {
          if (t.value === '' || !(Number(t.value) > 0)) delete X.M[ds.mmm];
          else X.M[ds.mmm] = Number(t.value);
        }
        if (ds.mmm === 'unitName') X.M.unitName = t.value.trim();
        // рельеф у сцены и высота уровня (terrain.js): по умолчанию сцена плоская, уровень — 1,5 м
        if (ds.mmm === 'ter3d') {
          if (t.checked) X.M.ter3d = true;
          else delete X.M.ter3d;
          // поле высоты уровня показывается только с флажком
          setTimeout(X.side);
        }
        if (ds.mmm === 'lvM') {
          const v = Number(t.value);
          if (v > 0 && v !== 1.5) X.M.lvM = Math.min(100, v);
          else delete X.M.lvM;
        }
        X.paint();
        // эти поля есть и справа, и в строке пути по гексам: перерисовывается другая панель, фокус в этой не теряется
        if (['unit', 'unitName', 'pace'].includes(ds.mmm)) {
          if (t.closest('.mm-side')) X.tools();
          else X.side();
        }
      }
      return X.persist();
    }
    if (ds.mmp && X.sel) {
      const it = X.findItem(X.sel);
      if (!it) return;
      const LL = X.layerOf(X.sel);
      if (LL && LL.locked) return toast(`Слой «${LL.name}» закрыт от правки`, 'bad');
      if (e.type === 'change' || t.type === 'color' || t.type === 'text' || t.type === 'range') {
        if (!t._snap) {
          X.snapshot();
          t._snap = true;
        }
        const v = t.type === 'checkbox' ? t.checked : num || ds.mmp === 'rough' ? Number(t.value) : t.value;
        it[ds.mmp] = v;
        if (ds.mmp === 'rough' && v && !it.seed) it.seed = uid();
        X.persist();
        X.paint();
        if (e.type === 'change' && (t.tagName === 'SELECT' || t.type === 'checkbox')) X.side();
      }
    }
  }
  return { onClick, onField };
}
export { makeMEvents };
