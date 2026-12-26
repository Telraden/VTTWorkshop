import { TS } from './table-state.js';
import { HTM, esc } from './util.js';
// Стол, малые дополнения к панелям (решения автора 26.12.2026 по модулям Foundry), вынесены из больших модулей:
// «Скрыть врагов до первого хода» (Carousel Combat Tracker), связанные потолки (Better Roofs). VTT Workshop © Sardor Isakhodjaev
const Extra = {
  // начался ход: прежний маневр снят; had — уже ходил, игрокам его можно показать в очереди
  turn(ids) {
    for (const t of TS.sc.tokens) if (ids.has(t.id) && !t.reload) delete t.man;
    for (const x of TS.sc.combat.list) if (ids.has(x.tid)) x.had = 1;
  },
  foeHTML: () =>
    `<label class="chk" data-tip="Противник появляется в очереди у игроков, когда походит первый раз. На карте он виден как обычно"><input type="checkbox" data-ts="hideFoe"${TS.sc.hideFoe ? ' checked' : ''}><span>Скрыть врагов до первого хода</span></label>`,
  roofHTML: d =>
    d.roof
      ? HTM`<label class="f" data-tip="Потолки с одним названием открываются вместе: токен вошел под один — видно под всеми">Связан с потолками<input data-td="roofG" value="${esc(d.roofG || '')}" maxlength="40" placeholder="Замок, первый этаж"></label>`
      : '',
};
export { Extra };
