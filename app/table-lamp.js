import { TS } from './table-state.js';
import { icon } from './util.js';
import { roofOpts } from './map-3d-roof.js';
import { Doors } from './table-doors.js';
// Стол, инструмент «Свет»: что ставит щелчок по пустому месту — просто источник или предмет, который светит (props.js):
// факел, жаровня, костер, фонарь. Свет предмета ставит и убирает flipSync в table-props.js. Здесь же поле «Открывается»
// выбранной двери (w.mv, table-doors.js). VTT Workshop © Sardor Isakhodjaev
const LAMPS = [
  ['', 'Источник', 'Свет без предмета'],
  ['light-torch-stand', 'Факел', 'Факел на подставке'],
  ['light-brazier', 'Жаровня', 'Жаровня с углями'],
  ['light-campfire-small', 'Костер', 'Небольшой костер'],
  ['light-lamppost', 'Фонарь', 'Фонарный столб'],
];
function makeLamp(T) {
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-tlamp]');
    if (!b || !TS.root || !TS.root.contains(b)) return;
    TS.lamp = b.dataset.tlamp;
    TS.root.querySelector('.tb-sub').morphHTML = T.subBar();
  });
  document.addEventListener('change', e => {
    const t = e.target,
      w = TS.selWall;
    if (!t.dataset || t.dataset.twmv === undefined || !w || !w.door || TS.player) return;
    Doors.setMv(w, t.value);
    T.save();
    T.draw();
  });
  return {
    html: () =>
      `<div class="tb-nl" role="group" aria-label="Что ставит щелчок"><small>Поставить</small>${LAMPS.map(
        ([k, n, tip]) =>
          `<button type="button" class="tb-ib wide${(TS.lamp || '') === k ? ' on' : ''}" data-tlamp="${k}" aria-pressed="${(TS.lamp || '') === k}" data-tip="${tip}">${k ? '' : icon('u-plus')}${n}</button>`
      ).join('')}</div>`,
    roofHtml: () =>
      `<label class="f" data-tip="Дом закрыт стенами со всех сторон. Крыша снимается, когда внутри выбранный токен">Крыши домов в 3D<select data-ts="roof3">${roofOpts(TS.sc.roof3)}</select></label>`,
    // предмет со светом в точке карты; null — выбран просто источник
    put(x, y) {
      const t = TS.lamp && T.props.make(TS.lamp, 0, 0);
      if (!t) return null;
      const s = (t.size * T.cell()) / 2;
      Object.assign(t, { x: x - s, y: y - s });
      TS.sc.tokens.push(t);
      TS.dirtyVis = true;
      return t;
    },
  };
}
export { makeLamp };
