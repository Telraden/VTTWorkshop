import { G$ } from './reg.js';
import { $, askOk, askText, toast, uid } from './util.js';
import { MapNest } from './map-nest.js';
import { KINDS } from './mapmaker-data.js';
import { LEVELS } from './mapmaker-levels.js';
import { clickTable, NEXT } from './click-table.js';
// Картограф: нажатия и поля боковой панели (onClick, onField)
// VTT Workshop © Sardor Isakhodjaev. Вынесено из mapmaker.js (tools/split-inner.js): X — доступ к переменным исходного модуля.
function makeMEvents(X) {
  // нажатия панели: правило «ключ data-* кнопки → обработчик» (click-table.js); новая кнопка — одно правило здесь
  const K = clickTable();
  K.on('mmt', ({ dataset: ds }) => X.setTool(ds.mmt));
  K.on('mmrefurn', () => X.refurnish());
  K.on('mmgenfold', b => {
    X.opt.genOpen = !X.opt.genOpen;
    return X.side();
  });
  K.on('mmgen', b => {
    const ds = b.dataset;
    if (ds.mmgen !== 'undo') return NEXT;
    return X.undoGen();
  });
  K.on('mmgen', ({ dataset: ds }) => X.generate(ds.mmgen === 'again'));
  K.on('mmrenum', () => X.renumber());
  K.on(['mmrsel', 'mmrlink', 'mmropen'], ({ dataset: ds }) => X.roomAct(ds));
  K.on('mmpin', async b => {
    const ds = b.dataset;
    if (!(ds.mmpin && X.sel)) return NEXT;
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
  });
  K.on('mmbool', b => {
    const ds = b.dataset;
    if (!(ds.mmbool && X.sel)) return NEXT;
    X.boolOp = { op: ds.mmbool, id: X.sel };
    const ht =
      ds.mmbool === 'cut' ? 'Щелкни по области, которую нужно вырезать из выбранной' : 'Щелкни по области, которую нужно слить с выбранной';
    const hb = X.root.querySelector('.mm-hint');
    if (hb) hb.textContent = ht;
    return toast(ht);
  });
  K.on('mmtplit', b => {
    const ds = b.dataset;
    if (!(ds.mmtplit && X.sel)) return NEXT;
    const r = X.selRect();
    return r && X.saveTpl(...r, X.findItem(X.sel));
  });
  // свой узор: выбранной области — заливкой, иначе — материалом пола
  K.on('mmupat', b => {
    const ds = b.dataset;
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
  });
  // быстрый цвет: выбранному предмету (инструмент «Выбор») или будущему предмету
  K.on('mmsw', b => {
    const ds = b.dataset;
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
  });
  K.on('mmcreset', b => {
    delete X.opt.col[X.colKey()];
    return X.tools();
  });
  K.on('mmtf', b => {
    const ds = b.dataset;
    if (!(ds.mmtf && X.sel)) return NEXT;
    const cur = X.findItem(X.sel),
      L = X.layerOf(X.sel);
    if (!cur) return;
    if (L && L.locked) return toast(`Слой «${L.name}» закрыт от правки`, 'bad');
    X.snapshot();
    X.transform(cur, ds.mmtf);
    X.persist();
    X.paint();
    return X.side();
  });
  K.on('mmundo', () => X.undoStep(true));
  K.on('mmredo', () => X.undoStep(false));
  K.on('mmfit', () => (X.fit(), X.selBox()));
  K.on('mmback', b => {
    X.M = null;
    return X.list();
  });
  K.on('mmspr', b => {
    const ds = b.dataset;
    X.opt.sprite = ds.mmspr;
    return X.setTool('sprite');
  });
  K.on('mmcrumb', ({ dataset: ds }) => X.gotoMap(ds.mmcrumb));
  K.on('mmnestup', () => X.gotoMap(X.M.parent));
  K.on('mmnest', async b => {
    const ds = b.dataset;
    if (!(ds.mmnest && X.sel)) return NEXT;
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
  });
  K.on('mmasset', b => {
    const ds = b.dataset;
    X.scat.pick(ds.mmasset);
    X.opt.asset = ds.mmasset;
    X.loadDim(X.opt.asset);
    return X.setTool('asset');
  });
  // ракурс в панели «Ассеты» и у выбранного предмета
  K.on('mmpv', b => {
    const ds = b.dataset;
    X.opt.pview = ds.mmpv;
    return X.side();
  });
  K.on('mmiv', async b => {
    const ds = b.dataset;
    if (!(ds.mmiv && X.sel)) return NEXT;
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
  });
  K.on('mmswap', b => {
    const ds = b.dataset;
    if (!(ds.mmswap && X.sel)) return NEXT;
    const it = X.findItem(X.sel);
    if (!it) return;
    X.snapshot();
    it.src = ds.mmswap;
    X.persist();
    X.paint();
    return X.side();
  });
  // текстура: кисть пола, узор новых областей или узор выбранной области
  K.on('mmtex', b => {
    const ds = b.dataset;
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
  });
  K.on('mmlact', async (b, e) => {
    const ds = b.dataset;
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
  });
  K.on('mmlvis', b => {
    const ds = b.dataset;
    const L = X.M.layers.find(x => x.id === ds.mmlvis);
    L.visible = L.visible === false;
    X.persist();
    X.paint();
    return X.side();
  });
  K.on('mmllock', b => {
    const ds = b.dataset;
    const L = X.M.layers.find(x => x.id === ds.mmllock);
    L.locked = !L.locked;
    X.persist();
    return X.side();
  });
  K.on(['mmlup', 'mmldn'], b => {
    const ds = b.dataset;
    const i = X.M.layers.findIndex(x => x.id === (ds.mmlup || ds.mmldn)),
      j = i + (ds.mmlup ? 1 : -1);
    if (j < 0 || j >= X.M.layers.length) return;
    X.snapshot();
    [X.M.layers[i], X.M.layers[j]] = [X.M.layers[j], X.M.layers[i]];
    X.persist();
    X.paint();
    return X.side();
  });
  K.on('mmladd', async b => {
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
  });
  K.on('mmldel', async b => {
    const ds = b.dataset;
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
  });
  K.on(['mmdelit', 'mmdup', 'mmup', 'mmdn'], b => {
    const ds = b.dataset;
    const it = X.sel && X.findItem(X.sel);
    if (!(it && (ds.mmdelit || ds.mmdup || ds.mmup || ds.mmdn))) return NEXT;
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
  });
  K.on('mmex', ({ dataset: ds }) => X.exportMap(ds.mmex));
  function onClick(e) {
    const b = e.target.closest('button');
    if (b) return K.click(e, b);
  }
  // поля панели: то же по ключу data-* поля
  const F = clickTable();
  // поиск значка: прячем лишние кнопки и пустые категории, без перерисовки панели
  F.on('mmsq', t => {
    X.sprQ = t.value;
    return X.sprFilter();
  });
  // раздел текстур в выборе материала
  F.on('mmtexcat', t => {
    X.opt.texcat = t.value;
    return X.side();
  });
  // ассеты: группа, стиль, размер при установке
  F.on('mmpk', t => {
    X.opt.pkit = t.value;
    return X.side();
  });
  F.on(['mmag', 'mmas', 'mmac', 'mmak', 'mmav', 'mmasec'], (t, e) => {
    const ds = t.dataset;
    if (ds.mmag) X.opt.agroup = t.value;
    if (ds.mmas) X.opt.astyle = t.value;
    if (ds.mmak) X.opt.akit = t.value;
    if (ds.mmav) X.opt.aview = t.value;
    if (ds.mmasec) X.opt.asec = t.value;
    if (ds.mmac) X.opt.assetCells = Number(t.value) > 0 ? Math.max(0.25, Number(t.value)) : '';
    if (e.type === 'change' && !ds.mmac) X.side();
    return;
  });
  // настройки генератора: только запоминаются; вид (комнаты или пещера) меняет набор полей
  F.on('mmg', (t, e) => {
    const ds = t.dataset;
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
  });
  F.on('mmgs', (t, e) => {
    const ds = t.dataset;
    if (e.type !== 'change') return;
    const S = new Set(X.opt.gen.shapes);
    if (t.checked) S.add(ds.mmgs);
    else if (S.size > 1) S.delete(ds.mmgs);
    else t.checked = true; // хотя бы одна форма комнат
    X.opt.gen.shapes = Object.keys(X.GEN_SHAPES).filter(k => S.has(k));
    return;
  });
  F.on(['mmdl', 'mmdlown'], (t, e) => {
    const ds = t.dataset;
    return e.type === 'change' && X.onLook(t, ds);
  });
  F.on('mmnums', (t, e) => {
    if (e.type !== 'change') return;
    X.snapshot();
    X.M.nums = t.checked;
    if (X.M.nums && !X.roomsOf().length) X.autoRooms();
    X.persist();
    X.paint();
    X.tools();
    return X.side();
  });
  // заметка комнаты в ключе: один шаг отмены на всю правку поля
  F.on('mmrn', t => {
    const ds = t.dataset;
    const it = X.findItem(ds.mmrn);
    if (!it) return;
    if (!t._snap) {
      X.snapshot();
      t._snap = true;
    }
    it.note = t.value;
    return X.persist();
  });
  F.on('mmo', (t, e) => {
    const ds = t.dataset,
      num = t.type === 'number' || t.type === 'range';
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
    if (
      e.type === 'change' &&
      ['pmode', 'shape', 'area', 'line', 'label', 'mat', 'smode', 'furn', 'rshape', 'deco', 'abrush'].includes(ds.mmo)
    )
      X.tools();
    if (ds.mmo === 'abrush') {
      X.opt.aset = [];
      X.side();
    }
    return;
  });
  // цвет и ширина до нанесения: запоминаются для этого вида
  F.on('mmc', (t, e) => {
    const ds = t.dataset;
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
  });
  // свои цвета подземелья: пол, стены, фон
  F.on('mmd', t => {
    const ds = t.dataset;
    if (!t._snap) {
      X.snapshot();
      t._snap = true;
    }
    X.M.dcol = { ...(X.M.dcol || {}), [ds.mmd]: t.value };
    X.persist();
    return X.paint();
  });
  F.on('mmm', (t, e) => {
    const ds = t.dataset;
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
      if (ds.mmm === 'roof3') {
        if (t.value) X.M.roof3 = t.value;
        else delete X.M.roof3;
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
  });
  F.on('mmp', (t, e) => {
    const ds = t.dataset,
      num = t.type === 'number' || t.type === 'range';
    if (!(ds.mmp && X.sel)) return NEXT;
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
  });
  function onField(e) {
    return F.click(e, e.target);
  }
  return { onClick, onField };
}
export { makeMEvents };
