import { TS } from './table-state.js';
import { toast, uid } from './util.js';
// Стол: импорт карт Universal VTT (.dd2vtt, .df2vtt, .uvtt). Файл — JSON: картинка в base64, размер клетки
// (resolution.pixels_per_grid), размер карты и начало (map_size, map_origin), стены (line_of_sight, objects_line_of_sight),
// проемы (portals) и свет (lights). Координаты в файле — в клетках.
// Формат не отличает двери от окон: каждый проем становится дверью. T — доступ к состоянию и функциям стола.
const UVTT_EXT = ['dd2vtt', 'df2vtt', 'uvtt'];
// тип картинки по первым байтам base64
const imgType = b64 => (/^\/9j\//.test(b64) ? 'jpeg' : /^UklGR/.test(b64) ? 'webp' : 'png');
function makeUvtt(T) {
  // разобрать файл в новую сцену; ошибка формата — исключение с понятным текстом
  function sceneOf(j, name) {
    const R = (j && j.resolution) || {},
      g = Math.round(Number(R.pixels_per_grid) || 0),
      ms = R.map_size || {},
      o = R.map_origin || { x: 0, y: 0 };
    if (!g || !(ms.x > 0) || !(ms.y > 0)) throw new Error('В файле нет размера клетки или карты (resolution)');
    // сцена не больше 16384 px по стороне: иначе канвы тумана заняли бы сотни мегабайт
    if (ms.x * g > 16384 || ms.y * g > 16384)
      throw new Error(`Карта слишком большая: ${Math.round(ms.x * g)}×${Math.round(ms.y * g)} px (предел 16384)`);
    const fin = (...a) => a.every(Number.isFinite);
    const px = p => [(Number(p.x) - (Number(o.x) || 0)) * g, (Number(p.y) - (Number(o.y) || 0)) * g],
      s = T.blankScene(name || 'Карта UVTT');
    s.w = Math.round(ms.x * g);
    s.h = Math.round(ms.y * g);
    s.grid.size = g;
    if (typeof j.image === 'string' && j.image)
      s.map = j.image.startsWith('data:') ? j.image : `data:image/${imgType(j.image)};base64,${j.image}`;
    // стены: каждая ломаная — цепочка отрезков
    for (const line of [...(j.line_of_sight || []), ...(j.objects_line_of_sight || [])])
      for (let i = 1; i < (line || []).length; i++) {
        const [x1, y1] = px(line[i - 1] || {}),
          [x2, y2] = px(line[i] || {});
        if (fin(x1, y1, x2, y2)) s.walls.push({ x1, y1, x2, y2 });
      }
    for (const p of j.portals || []) {
      const B = p.bounds || [];
      if (B.length < 2) continue;
      const [x1, y1] = px(B[0]),
        [x2, y2] = px(B[1]);
      if (fin(x1, y1, x2, y2)) s.walls.push({ x1, y1, x2, y2, door: true, open: p.closed === false });
    }
    // свет: радиус в клетках идет в сумрак (цвет из файла не берется — у стола только холодные оттенки)
    for (const l of j.lights || []) {
      if (!l.position) continue;
      const [x, y] = px(l.position);
      if (fin(x, y)) s.lights.push({ id: uid(), x, y, bright: 0, dim: Math.max(0, Number(l.range) || 0) });
    }
    return s;
  }
  // выбрать файл и открыть новую сцену
  async function importUVTT() {
    const f = await api.openText(UVTT_EXT, 'Карта Universal VTT');
    if (!f) return null;
    let s;
    try {
      s = sceneOf(JSON.parse(f.text), f.name.replace(/\.[^.]+$/, ''));
    } catch (e) {
      toast('Не удалось прочитать карту: ' + e.message, 'bad');
      return null;
    }
    if (TS.store.camp) s.camp = TS.store.camp;
    TS.store.scenes.push(s);
    T.goScene(s);
    const doors = s.walls.filter(w => w.door).length;
    toast(
      `Сцена «${s.name}»: стен ${s.walls.length - doors}, дверей ${doors}, света ${s.lights.length}. Окна в этом формате тоже стали дверями.`
    );
    return s;
  }
  return { importUVTT, sceneOf };
}
export { makeUvtt, UVTT_EXT };
