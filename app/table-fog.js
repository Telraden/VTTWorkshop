import { TS } from './table-state.js';
import { HTM, imgX } from './util.js';
// Стол: туман вручную — ведущий открывает и закрывает области кистью или прямоугольником, независимо от стен.
// Маска TS.manC — в масштабе канвы тумана (TS.FK), непрозрачное значит «открыто». В сцене хранится картинкой `fogMask`.
// T — доступ к состоянию и функциям стола.
function makeFog(T) {
  const draw = (...a) => T.draw(...a),
    save = (...a) => T.save(...a),
    cell = (...a) => T.cell(...a);
  // туман показан, если включено зрение по стенам или туман вручную
  const fogOn = (sc = TS.sc) => !!(sc && (sc.fog || sc.fogMan));
  // картинка маски кладется в канву целиком, вместо прежнего (закрытое кистью должно закрыться и у игроков)
  // Картинка грузится не сразу: мазки, сделанные до загрузки, запоминаются (TS.manLoad.ops) и после загрузки
  // повторяются поверх нее — иначе загрузка стерла бы их.
  function loadMask(c, url, sid) {
    const i = imgX(),
      L = (TS.manLoad = { c, ops: [] });
    const done = () => TS.manLoad === L && (TS.manLoad = null);
    i.onload = () => {
      if (TS.manLoad !== L || TS.manC !== c || !TS.sc || TS.sc.id !== sid) return done();
      const x = c.getContext('2d');
      x.clearRect(0, 0, c.width, c.height);
      // в натуральном размере: после смены размера сцены открытое остается на своих местах, а не растягивается
      x.drawImage(i, 0, 0);
      done();
      TS.manVer = (TS.manVer || 0) + 1;
      for (const op of L.ops) paintOn(c, op.fn, op.hide);
      if (L.ops.length) TS.manDirty = true;
      TS.dirtyVis = true;
      draw();
    };
    // картинка не прочиталась: мазки уже на полотне, ждать нечего
    i.onerror = done;
    i.src = url;
  }
  const loading = () => !!(TS.manLoad && TS.manLoad.c === TS.manC);
  // сбросить полотно к маске сцены (отмена Ctrl+Z): полотно создается заново и читает TS.sc.fogMask
  function reset() {
    TS.manC = null;
    TS.manLoad = null;
    TS.manSrc = TS.manUrl = (TS.sc && TS.sc.fogMask) || '';
    TS.manDirty = false;
  }
  // маска текущей сцены: создается под размер сцены и один раз читается из сохраненной картинки
  function manMask() {
    const W = Math.ceil(TS.sc.w * TS.FK),
      H = Math.ceil(TS.sc.h * TS.FK);
    if (!TS.manC || TS.manC.width !== W || TS.manC.height !== H) {
      TS.manC = T.mk(W, H);
      TS.manSrc = TS.sc.fogMask || '';
      TS.manUrl = TS.manSrc;
      if (TS.manSrc) loadMask(TS.manC, TS.manSrc, TS.sc.id);
    }
    return TS.manC;
  }
  // окно игроков: пришла другая маска — заменить свою
  function recvMask(url) {
    if (!TS.sc.fogMan || (url || '') === (TS.manSrc || '')) return;
    TS.manSrc = url || '';
    // и сохраняемая маска та же: иначе maskURL() отдавал бы прежнюю (отмена Ctrl+Z не доходила бы до игроков и до файла)
    TS.manUrl = url || '';
    TS.manDirty = false;
    const c = manMask();
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    TS.manLoad = null;
    TS.manVer = (TS.manVer || 0) + 1;
    if (url) loadMask(c, url, TS.sc.id);
  }
  // маска картинкой для сохранения и окна игроков; пересчет только после правки
  function maskURL() {
    if (!TS.manC) return TS.sc.fogMask || null;
    // пока сохраненная маска не загрузилась, полотно неполное: отдается прежняя картинка, мазки попадут в следующее сохранение
    if (loading()) return TS.manUrl || null;
    if (TS.manDirty) {
      TS.manUrl = TS.manC.toDataURL('image/png');
      TS.manDirty = false;
    }
    return TS.manUrl || null;
  }
  // мазок: открыть — рисуем в маску; закрыть — стираем из маски и из разведанного
  function paintOn(c, fn, hide) {
    const x = c.getContext('2d');
    x.save();
    x.setTransform(TS.FK, 0, 0, TS.FK, 0, 0);
    x.globalCompositeOperation = hide ? 'destination-out' : 'source-over';
    x.fillStyle = '#fff';
    x.strokeStyle = '#fff';
    fn(x);
    x.restore();
    // номер правки канвы: по нему разведанное токена пакуется для сохранения заново (table-vision.js, storeExp)
    c._n = (c._n || 0) + 1;
    // номер правки маски: по нему зрение видит, что открытое поменялось (разведанное копится только после правок)
    TS.manVer = (TS.manVer || 0) + 1;
  }
  function paint(fn) {
    const hide = TS.fogBrush.mode === 'hide',
      man = manMask(),
      cs = [man, hide && TS.sc.fog && TS.expC, ...(hide && TS.sc.fog && TS.expBy ? TS.expBy.values() : [])].filter(Boolean);
    for (const c of cs) paintOn(c, fn, hide);
    if (loading()) TS.manLoad.ops.push({ fn, hide });
    TS.manDirty = true;
    TS.dirtyVis = true;
    draw();
  }
  const brushR = () => Math.max(0.25, Number(TS.fogBrush.r) || 1) * cell();
  function stroke(x0, y0, x1, y1) {
    const r = brushR();
    paint(x => {
      x.lineCap = 'round';
      x.lineWidth = r * 2;
      x.beginPath();
      x.moveTo(x0, y0);
      x.lineTo(x1 + 0.01, y1);
      x.stroke();
    });
  }
  const rect = ([ax, ay], [bx, by]) => paint(x => x.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)));
  // открыть или закрыть всю сцену
  function fillAll(open) {
    const m = TS.fogBrush.mode;
    TS.fogBrush.mode = open ? 'reveal' : 'hide';
    // «Открыть все» и «Закрыть все» имеют смысл только с туманом вручную — он включается
    TS.sc.fogMan = true;
    paint(x => x.fillRect(0, 0, TS.sc.w, TS.sc.h));
    TS.fogBrush.mode = m;
    save();
  }
  // мышь в режиме «Туман»: кисть мажет сразу, прямоугольник — по отпусканию
  function down(x, y) {
    if (!TS.sc.fogMan) {
      TS.sc.fogMan = true;
      T.panel();
    }
    if (TS.fogBrush.shape === 'rect') return { fogRect: [x, y], fogTo: null, fogTool: true };
    stroke(x, y, x, y);
    return { fogLast: [x, y], fogTool: true };
  }
  function move(d, x, y) {
    if (d.fogRect) d.fogTo = [x, y];
    else {
      stroke(d.fogLast[0], d.fogLast[1], x, y);
      d.fogLast = [x, y];
    }
    draw();
  }
  function up(d) {
    if (d.fogRect && d.fogTo) rect(d.fogRect, d.fogTo);
    save();
  }
  // подсказка кисти: круг под курсором или рамка прямоугольника
  function drawCursor() {
    if (TS.player || TS.tool !== 'fog') return;
    const c = TS.ctx,
      k = 1 / TS.view.s;
    c.save();
    c.strokeStyle = TS.fogBrush.mode === 'hide' ? '#7fb4ff' : '#5ee8dc';
    c.lineWidth = 2 * k;
    c.setLineDash([6 * k, 4 * k]);
    const d = TS.drag;
    if (d && d.fogRect && d.fogTo) {
      const [ax, ay] = d.fogRect,
        [bx, by] = d.fogTo;
      c.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    } else if (TS.fogCur && TS.fogBrush.shape !== 'rect') {
      c.beginPath();
      c.arc(TS.fogCur[0], TS.fogCur[1], brushR(), 0, 7);
      c.stroke();
    }
    c.restore();
  }
  // строка инструмента «Туман»
  function subBar(sel, tip) {
    const B = TS.fogBrush;
    return (
      sel(
        'fogmode',
        [
          ['reveal', 'Открыть'],
          ['hide', 'Закрыть'],
        ],
        B.mode,
        'Действие'
      ) +
      sel(
        'fogshape',
        [
          ['brush', 'Кисть'],
          ['rect', 'Прямоугольник'],
        ],
        B.shape,
        'Форма'
      ) +
      HTM`<label class="tb-dd" title="Радиус кисти в клетках"><small>Радиус</small><input type="number" min="0.5" max="20" step="0.5" data-tfogr="1" value="${B.r}" style="width:4.5rem"></label>\
        <button type="button" class="tb-ib wide" data-tfogall="1" title="Открыть всю сцену">Открыть все</button>\
        <button type="button" class="tb-ib wide" data-tfogall="0" title="Закрыть всю сцену">Закрыть все</button>` +
      tip(
        'Туман вручную: открывай и закрывай области мышью, стены не нужны. Работает вместе со зрением по стенам и без него (настройки сцены). Закрытое кистью стирается и из разведанного.'
      )
    );
  }
  return { fogOn, manMask, recvMask, reset, maskURL, fillAll, down, move, up, drawCursor, subBar };
}
export { makeFog };
